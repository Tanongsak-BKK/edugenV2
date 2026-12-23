import os
import re
import pathlib
from io import BytesIO
from urllib.parse import quote
from xml.sax.saxutils import escape
from fastapi import APIRouter, HTTPException, Body, Depends
from fastapi.responses import StreamingResponse
from typing import List, Dict, Any, Tuple
from app.shared.security import get_current_user
from app.bank.models import ExportOpts
from app.bank import export_word
from app.bank import sets_service as sets

try:
    from reportlab.lib.pagesizes import A4
    from reportlab.pdfbase import pdfmetrics
    from reportlab.pdfbase.ttfonts import TTFont
    from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, PageBreak
    from reportlab.lib.styles import ParagraphStyle
    from reportlab.lib.units import mm
except ImportError:
    A4 = None

router = APIRouter()

MEDIA_TYPES = {
    "pdf": "application/pdf",
    "docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
}

# Issue 2: Use __file__-based path instead of os.getcwd() — reliable on Azure App Service
# app/bank/export.py → ย้อนขึ้น 3 ชั้น (bank → app → โฟลเดอร์โปรเจกต์) เพื่อหาโฟลเดอร์ fonts/
_PROJECT_ROOT = pathlib.Path(__file__).resolve().parent.parent.parent

def _load_th_font():
    font_dir = _PROJECT_ROOT / "fonts"
    f1 = font_dir / "THSarabunNew.ttf"
    try:
        if f1.exists():
            pdfmetrics.registerFont(TTFont("THSarabunNew", str(f1)))
            return "THSarabunNew"
        else:
            print("❌ ไม่พบฟอนต์:", f1)
    except Exception as e:
        print("Font load error:", e)
    return "Helvetica"

def _para(text: str, style):
    """ข้อความ 1 ย่อหน้าใน PDF · Paragraph อ่าน < > & เป็นแท็ก (a<b = พังทั้งไฟล์ · List<int> = คำหาย) จึงต้องแปลงก่อนเสมอ"""
    return Paragraph(escape(text), style)


def _mcq_lines(ch: List[str]):
    """ใส่ตัวอักษรกำกับหน้าตัวเลือก (ก. ข. ค. ...)

    ถ้าตัวเลือกมีตัวอักษรกำกับมาแล้ว (เช่น "ก) ..." หรือ "ก. ...") จะตัดของเดิมทิ้ง
    แล้วใส่ใหม่ตามลำดับจริง เพื่อให้เรียงถูกเสมอ

    หมายเหตุ: ต้องเช็คตัวคั่น ) หรือ . ด้วย ไม่ใช่เช็คแค่ตัวอักษรตัวแรก
    เพราะคำไทยจำนวนมากขึ้นต้นด้วย ก ข ค ง จ ฉ (เช่น "การ", "ความ", "งาน", "จำนวน")
    ซึ่งจะทำให้ระบบเข้าใจผิดว่ามีตัวอักษรกำกับอยู่แล้ว
    """
    labels = ["ก", "ข", "ค", "ง", "จ", "ฉ"]
    items = [c for c in (ch or []) if str(c).strip()][:6]

    # รูปแบบตัวอักษรกำกับที่ยอมรับ: "ก) ", "ก.", "ก ) " ฯลฯ
    label_prefix = re.compile(r"^[" + "".join(labels) + r"]\s*[).]\s*")

    out = []
    for i, t in enumerate(items):
        cleaned = label_prefix.sub("", (t or "").strip())
        out.append(f"{labels[i]}. {cleaned}")
    return out


def quiz_rows(questions: List[Dict[str, Any]]) -> List[Tuple[str, List[str], str]]:
    """เนื้อหาที่ PDF กับ Word ใช้ร่วมกัน: [(โจทย์, ตัวเลือกที่ใส่ ก. ข. แล้ว, เฉลย)]"""
    rows = []
    for q in questions:
        answer = str(q.get("answer", "")).strip()
        if (q.get("type", "mcq") or "").lower() == "tf":
            choices = ["ก. จริง", "ข. เท็จ"]
            # ข้อถูก/ผิดแสดงเป็นคำ อ่านเข้าใจกว่าตัวอักษร ก/ข
            answer = "จริง" if answer.lower() in ["true", "จริง"] else "เท็จ"
        else:
            choices = _mcq_lines(q.get("choices") or [])
        rows.append((str(q.get("question", "")).strip(), choices, answer))
    return rows


def _render_pdf_quiz(title: str, questions: List[Dict[str, Any]], opts: ExportOpts) -> bytes:
    if A4 is None:
        raise HTTPException(500, "reportlab ยังไม่ได้ติดตั้ง (pip install reportlab)")
    buf = BytesIO()
    font_name = _load_th_font()
    style_normal = ParagraphStyle("Normal", fontName=font_name, fontSize=16, leading=20)
    style_title = ParagraphStyle("Title", fontName=font_name, fontSize=18, leading=22, spaceAfter=8)
    doc = SimpleDocTemplate(
        buf,
        pagesize=A4,
        leftMargin=18 * mm,
        rightMargin=18 * mm,
        topMargin=16 * mm,
        bottomMargin=16 * mm,
    )
    story = [_para(title or "แบบทดสอบ", style_title), Spacer(1, 6)]
    rows = quiz_rows(questions)
    for idx, (qtext, chs, _) in enumerate(rows, start=1):
        story.append(_para(f"{idx}) {qtext}", style_normal))
        for line in chs:
            story.append(_para("\u00a0" * 3 + line, style_normal))
        story.append(Spacer(1, 6))

    # เฉลยแยกไว้หน้าสุดท้าย ไม่แทรกใต้แต่ละข้อ
    # เพื่อให้ครูตัดหน้าเฉลยทิ้งแล้วนำข้อสอบไปแจกได้ทันที
    if opts.showAnswers and questions:
        story.append(PageBreak())
        story.append(_para("เฉลย", style_title))
        story.append(Spacer(1, 6))
        for idx, (_, _, ans) in enumerate(rows, start=1):
            story.append(_para(f"{idx}. {ans}", style_normal))

    def _on_page(canvas, doc):
        # ใช้ฟอนต์ที่โหลดไว้แล้วตอนต้น ไม่ต้องลงทะเบียนซ้ำทุกหน้า
        canvas.setFont(font_name, 12 if font_name != "Helvetica" else 10)
        canvas.drawRightString(A4[0] - 18 * mm, 12 * mm, f"หน้า {doc.page}")
        
    doc.build(story, onFirstPage=_on_page, onLaterPages=_on_page)
    buf.seek(0)
    return buf.read()

def _file_response(title: str, bundle: List[Dict[str, Any]], opts: ExportOpts):
    """สร้างไฟล์ตามชนิดที่เลือก (PDF / Word) + ชื่อไฟล์"""
    if opts.format == "docx":
        data = export_word.render(title, quiz_rows(bundle), opts.showAnswers)
    else:
        data = _render_pdf_quiz(title, bundle, opts)
    # ชื่อชุดที่พิมพ์นามสกุลมาเอง ตัดออกก่อน กันได้ "ชุด.pdf.pdf"
    base = re.sub(rf"\.{opts.format}$", "", title.strip(), flags=re.IGNORECASE)
    # แยกชื่อไฟล์ให้ชัด ครูมักดาวน์โหลดทั้งสองแบบ ถ้าชื่อซ้ำจะทับกันในเครื่อง
    if opts.showAnswers:
        base = f"{base} (เฉลย)"
    fallback = re.sub(r"[^A-Za-z0-9_.-]+", "_", base) or "quiz"
    utf8_name = quote(f"{base}.{opts.format}".encode("utf-8"))
    content_disp = f'attachment; filename="{fallback}.{opts.format}"; filename*=UTF-8\'\'{utf8_name}'
    return StreamingResponse(
        BytesIO(data),
        media_type=MEDIA_TYPES[opts.format],
        headers={"Content-Disposition": content_disp},
    )


@router.post("/sets/{setId}")
def export_set(setId: str, opts: ExportOpts = Body(...), uid: str = Depends(get_current_user)):
    """ส่งออกชุดในคลังเป็น PDF หรือ Word (02 B6 · 07) · ชื่อไฟล์ไทยอยู่ใน filename*= (หน้าเว็บต้องอ่านตัวนี้ก่อน = บั๊ก 1)"""
    try:
        title, bundle = sets.export_bundle(uid, setId)
    except sets.BankError as e:
        raise HTTPException(e.status, {"code": e.code, "message": e.message})
    return _file_response(title, bundle, opts)
