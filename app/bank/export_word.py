"""สร้างไฟล์ Word (.docx) ของชุดข้อสอบ · ออกแบบ docs/redesign/07-export-word-design.md

หน้าตาตาม PDF (export.py): A4 · TH Sarabun New · เลขหน้ามุมขวาล่าง · เฉลยขึ้นหน้าใหม่ท้ายไฟล์
ฝังฟอนต์ไว้ในไฟล์ เครื่องที่ไม่มี TH Sarabun New จึงเห็นเหมือนกัน
"""
import datetime
import pathlib
import re
import uuid
from io import BytesIO
from typing import List, Tuple

import docx
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.opc.packuri import PackURI
from docx.opc.part import Part
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Mm, Pt

FONT_NAME = "TH Sarabun New"
# สำเนาของ THSarabunNew.ttf ที่แก้ชื่อข้างในให้ตรงกัน (fonts/README.md) · ไฟล์เดิมฝังแล้ว Word ไม่ยอมใช้
FONT_FILE = pathlib.Path(__file__).resolve().parent.parent.parent / "fonts" / "THSarabunNew-Word.ttf"

BODY_PT, TITLE_PT, FOOTER_PT = 16, 18, 12

# ตัวอักษรที่มองไม่เห็นซึ่งไฟล์ Word (XML) รับไม่ได้ มักติดมาจาก PDF · เว้น \t กับ \n ไว้
_BAD_CHARS = re.compile("[\x00-\x08\x0b\x0c\x0e-\x1f\ud800-\udfff\ufffe\uffff]")

_REL_FONT = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/font"
_TYPE_FONT = "application/vnd.openxmlformats-officedocument.obfuscatedFont"


def render(title: str, rows: List[Tuple[str, List[str], str]], show_answers: bool) -> bytes:
    """rows = [(โจทย์, ตัวเลือกที่ใส่ ก. ข. แล้ว, เฉลย)] จาก export.quiz_rows"""
    title = _clean(title) or "แบบทดสอบ"
    doc = docx.Document()
    _setup_page(doc)
    _setup_font(doc)
    _setup_info(doc, title)

    _title(doc, title)
    for no, (question, choices, _) in enumerate(rows, start=1):
        lines = [f"{no}) {question}", *choices]
        for i, line in enumerate(lines):
            p = doc.add_paragraph(_clean(line))
            last = i == len(lines) - 1
            p.paragraph_format.keep_with_next = not last      # ข้อเดียวกันอยู่หน้าเดียวกัน
            p.paragraph_format.space_after = Pt(6 if last else 0)
            if i:
                p.paragraph_format.left_indent = Mm(6)

    if show_answers and rows:
        _title(doc, "เฉลย").paragraph_format.page_break_before = True
        for no, (_, _, answer) in enumerate(rows, start=1):
            doc.add_paragraph(_clean(f"{no}. {answer}"))

    _embed_font(doc)
    out = BytesIO()
    doc.save(out)
    return out.getvalue()


def _clean(text: str) -> str:
    text = str(text or "").replace("\r\n", "\n").replace("\r", "\n")
    return _BAD_CHARS.sub("", text).strip()


def _title(doc, text: str):
    p = doc.add_paragraph()
    p.paragraph_format.space_after = Pt(8)
    p.paragraph_format.keep_with_next = True
    _set_size(p.add_run(text)._r.get_or_add_rPr(), TITLE_PT)
    return p


# ---------------------------------------------------------------- ตั้งค่าเอกสาร

def _setup_page(doc) -> None:
    s = doc.sections[0]
    s.page_width, s.page_height = Mm(210), Mm(297)
    s.left_margin = s.right_margin = Mm(18)
    s.top_margin = s.bottom_margin = Mm(16)
    s.footer_distance = Mm(8)

    p = s.footer.paragraphs[0]
    p.alignment = WD_ALIGN_PARAGRAPH.RIGHT
    _set_size(p.add_run("หน้า ")._r.get_or_add_rPr(), FOOTER_PT)
    field = OxmlElement("w:fldSimple")      # Word เติมเลขหน้าให้เอง
    field.set(qn("w:instr"), "PAGE")
    number = p.add_run("1")._r
    _set_size(number.get_or_add_rPr(), FOOTER_PT)
    field.append(number)
    p._p.append(field)


def _setup_font(doc) -> None:
    """Word แยกฟอนต์กับขนาดของตัวไทย (cs) ออกจากตัวอังกฤษ ต้องตั้งทั้งคู่"""
    style = doc.styles["Normal"]
    style.paragraph_format.space_after = Pt(0)
    style.paragraph_format.line_spacing = 1.0      # ค่าตั้งต้นของไลบรารีคือ 1.15 ห่างกว่า PDF
    rpr = style.element.get_or_add_rPr()
    fonts = rpr.get_or_add_rFonts()
    fonts.attrib.clear()
    for part in ("ascii", "hAnsi", "eastAsia", "cs"):
        fonts.set(qn(f"w:{part}"), FONT_NAME)
    _set_size(rpr, BODY_PT)
    lang = OxmlElement("w:lang")
    lang.set(qn("w:val"), "en-US")
    lang.set(qn("w:bidi"), "th-TH")         # ให้ Word ตัดบรรทัดแบบคำไทย
    rpr.append(lang)


def _set_size(rpr, pt: int) -> None:
    for tag in ("w:sz", "w:szCs"):
        for old in rpr.findall(qn(tag)):
            rpr.remove(old)
        el = OxmlElement(tag)
        el.set(qn("w:val"), str(pt * 2))    # หน่วยเป็นครึ่งพอยต์
        rpr.append(el)


def _setup_info(doc, title: str) -> None:
    info = doc.core_properties
    info.title = title[:255]                # ช่องนี้รับได้ไม่เกิน 255 ตัว
    info.author = info.last_modified_by = "EduGen"
    info.comments = ""
    info.created = info.modified = datetime.datetime.now(datetime.timezone.utc)


# ---------------------------------------------------------------- ฝังฟอนต์

def _embed_font(doc) -> None:
    """ใส่ไฟล์ฟอนต์ลงในไฟล์ Word ตามมาตรฐาน docx: 32 ไบต์แรกต้องสลับค่าด้วยกุญแจที่เขียนไว้ใน fontTable.xml"""
    if not FONT_FILE.exists():
        print("❌ ไม่พบฟอนต์สำหรับ Word:", FONT_FILE)
        return
    key = str(uuid.uuid4()).upper()
    mask = bytes.fromhex(key.replace("-", ""))[::-1]
    data = bytearray(FONT_FILE.read_bytes())
    for i in range(32):
        data[i] ^= mask[i % 16]

    table = next(r.target_part for r in doc.part.rels.values() if r.reltype.endswith("/fontTable"))
    font = Part(PackURI("/word/fonts/font1.odttf"), _TYPE_FONT, bytes(data), doc.part.package)
    rel_id = table.relate_to(font, _REL_FONT)
    entry = (f'<w:font w:name="{FONT_NAME}">'
             f'<w:embedRegular r:id="{rel_id}" w:fontKey="{{{key}}}"/></w:font></w:fonts>')
    table._blob = table.blob.replace(b"</w:fonts>", entry.encode("utf-8"))

    settings = doc.settings.element
    flag = OxmlElement("w:embedTrueTypeFonts")
    zoom = settings.find(qn("w:zoom"))      # ลำดับช่องใน settings.xml ตายตัว: ต้องอยู่ต่อจาก zoom
    if zoom is not None:
        zoom.addnext(flag)
    else:
        settings.insert(0, flag)
