"""ส่งออกชุดข้อสอบเป็น Word (app/bank/export_word.py + /export/sets · 07-export-word-design.md)
Firestore ปลอม · ไม่เสียเงิน · อ่านไฟล์ที่ได้กลับด้วย python-docx
"""
import re
import zipfile
from io import BytesIO
from urllib.parse import unquote

import docx
import fitz
import pytest
from docx.oxml.ns import qn
from fastapi.testclient import TestClient

import app.db.documents as dd
import app.jobs.job_service as js
from app.bank import export, export_word
from app.bank import sets_service as sets
from app.main import app
from app.shared.security import get_current_user
from tests.fake_firestore import FakeFirestore, fake_transactional

UID = "test-word"
DOCX_TYPE = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"

MCQ = {"type": "mcq", "question": "ข้อใดเป็นแหล่งโปรตีน", "choices": ["ไข่", "ข้าว", "น้ำตาล", "น้ำมัน"],
       "answer": "ก", "explain": "ไข่มีโปรตีน"}
TF = {"type": "tf", "question": "ปอดแลกเปลี่ยนแก๊ส", "choices": None, "answer": "true", "explain": ""}


@pytest.fixture
def db(monkeypatch):
    fake = FakeFirestore()
    monkeypatch.setattr(dd, "_get_db", lambda: fake)
    monkeypatch.setattr(js, "_transactional", fake_transactional)
    return fake


@pytest.fixture
def client():
    app.dependency_overrides[get_current_user] = lambda: UID
    yield TestClient(app)
    app.dependency_overrides.pop(get_current_user, None)


@pytest.fixture
def set_id(db):
    s = sets.create_set(UID, "ทบทวน ม.2")["setId"]
    sets.add_question(UID, s, MCQ)
    sets.add_question(UID, s, TF)
    return s


def _render(questions, title="ชุด", show_answers=False):
    return export_word.render(title, export.quiz_rows(questions), show_answers)


def _lines(data):
    """ข้อความทีละย่อหน้า (ช่องว่างหน้าตัวเลือกตัดทิ้ง)"""
    return [p.text.replace("\xa0", " ").strip() for p in docx.Document(BytesIO(data)).paragraphs if p.text.strip()]


# ---------------------------------------------------------------- API

def test_default_format_is_still_pdf(client, set_id):
    r = client.post(f"/export/sets/{set_id}", json={"showAnswers": False})
    assert r.status_code == 200 and r.headers["content-type"] == "application/pdf"
    assert r.content[:5] == b"%PDF-"


def test_docx_format_returns_word_file_with_thai_name(client, set_id):
    names = {}
    for show in (False, True):
        r = client.post(f"/export/sets/{set_id}", json={"showAnswers": show, "format": "docx"})
        assert r.status_code == 200 and r.headers["content-type"] == DOCX_TYPE
        assert "ข้อใดเป็นแหล่งโปรตีน" in " ".join(_lines(r.content))
        names[show] = unquote(re.search(r"filename\*=UTF-8''(\S+)", r.headers["content-disposition"]).group(1))
    assert names == {False: "ทบทวน ม.2.docx", True: "ทบทวน ม.2 (เฉลย).docx"}


def test_unknown_format_is_rejected(client, set_id):
    assert client.post(f"/export/sets/{set_id}", json={"format": "xlsx"}).status_code == 422


def test_word_errors_same_as_pdf(client, db):
    empty = sets.create_set(UID, "ว่าง")["setId"]
    r = client.post(f"/export/sets/{empty}", json={"format": "docx"})
    assert r.status_code == 400 and r.json()["detail"]["code"] == "set_empty"
    r = client.post("/export/sets/ไม่มี", json={"format": "docx"})
    assert r.status_code == 404 and r.json()["detail"]["code"] == "set_not_found"


# ---------------------------------------------------------------- เนื้อหา

def test_questions_and_choices_in_order_without_answers():
    assert _lines(_render([MCQ, TF], title="ทบทวน")) == [
        "ทบทวน",
        "1) ข้อใดเป็นแหล่งโปรตีน", "ก. ไข่", "ข. ข้าว", "ค. น้ำตาล", "ง. น้ำมัน",
        "2) ปอดแลกเปลี่ยนแก๊ส", "ก. จริง", "ข. เท็จ",
    ]


def test_answers_on_new_page_at_the_end():
    data = _render([MCQ, TF], show_answers=True)
    assert _lines(data)[-3:] == ["เฉลย", "1. ก", "2. จริง"]
    heading = next(p for p in docx.Document(BytesIO(data)).paragraphs if p.text == "เฉลย")
    assert heading.paragraph_format.page_break_before is True


@pytest.mark.parametrize("text", ["a<b และ b<c", "List<int> คืออะไร", "R&D คืออะไร", "เขียน &lt; ใน HTML"])
def test_special_characters_as_typed(text):
    lines = _lines(_render([{**MCQ, "question": text, "choices": [text, "ข้าว"]}], title=text))
    assert lines[:3] == [text, f"1) {text}", f"ก. {text}"]


def test_multi_line_question_keeps_line_breaks():
    assert _lines(_render([{**TF, "question": "บรรทัดแรก\nบรรทัดสอง\r\nบรรทัดสาม"}]))[1] == \
        "1) บรรทัดแรก\nบรรทัดสอง\nบรรทัดสาม"


def test_invisible_control_characters_do_not_break_the_file():
    lines = _lines(_render([{**TF, "question": "ก่อน\x00กลาง\x0bหลัง\x1f"}], title="ชุด\x02"))
    assert lines[:2] == ["ชุด", "1) ก่อนกลางหลัง"]


def test_question_stays_on_same_page_as_its_choices():
    paras = [p for p in docx.Document(BytesIO(_render([MCQ, TF]))).paragraphs if p.text.strip()][1:]
    assert [bool(p.paragraph_format.keep_with_next) for p in paras] == \
        [True, True, True, True, False, True, True, False]


# ---------------------------------------------------------------- ฟอนต์

def test_font_and_size_set_for_thai_and_english():
    """Word แยกฟอนต์/ขนาดของตัวไทย (cs) ออกจากตัวอังกฤษ ตั้งไม่ครบ = ตัวไทยเป็นฟอนต์อื่น"""
    d = docx.Document(BytesIO(_render([MCQ], title="ชุด")))
    rpr = d.styles["Normal"].element.rPr
    fonts = rpr.find(qn("w:rFonts"))
    assert {fonts.get(qn(f"w:{a}")) for a in ("ascii", "hAnsi", "cs", "eastAsia")} == {"TH Sarabun New"}
    assert rpr.find(qn("w:sz")).get(qn("w:val")) == rpr.find(qn("w:szCs")).get(qn("w:val")) == "32"   # 16 pt
    title = d.paragraphs[0].runs[0]._r.rPr
    assert title.find(qn("w:sz")).get(qn("w:val")) == title.find(qn("w:szCs")).get(qn("w:val")) == "36"   # 18 pt


def test_embedded_font_decodes_back_to_the_original_file():
    with zipfile.ZipFile(BytesIO(_render([MCQ]))) as z:
        table = z.read("word/fontTable.xml").decode()
        key = re.search(r'w:name="TH Sarabun New".*?w:fontKey="\{(.*?)\}"', table, re.S).group(1)
        data = bytearray(z.read("word/fonts/font1.odttf"))
        assert "embedTrueTypeFonts" in z.read("word/settings.xml").decode()
    mask = bytes.fromhex(key.replace("-", ""))[::-1]
    for i in range(32):
        data[i] ^= mask[i % 16]
    assert bytes(data) == export_word.FONT_FILE.read_bytes()


def test_font_copy_names_match_inside_the_file():
    """ชื่อเต็มในไฟล์ฟอนต์ต้องเป็น "TH Sarabun New" ไม่งั้น Word ไม่ใช้ฟอนต์ที่ฝัง"""
    raw = export_word.FONT_FILE.read_bytes()
    assert "TH Sarabun New".encode("utf-16-be") in raw
    assert fitz.Font(fontbuffer=raw).name.startswith("TH Sarabun New")
    original = (export_word.FONT_FILE.parent / "THSarabunNew.ttf").read_bytes()
    assert raw != original


def test_page_number_a4_and_no_library_author():
    d = docx.Document(BytesIO(_render([MCQ], title="ชุด")))
    s = d.sections[0]
    assert (round(s.page_width.mm), round(s.page_height.mm), round(s.left_margin.mm)) == (210, 297, 18)
    footer = s.footer._element.xml
    assert "หน้า " in footer and "PAGE" in footer
    assert d.core_properties.title == "ชุด" and d.core_properties.author == "EduGen"


def test_very_long_title_does_not_break_the_file():
    title = "ก" * 300                                             # ช่องชื่อเอกสารของ Word รับ 255 ตัว
    assert _lines(_render([MCQ], title=title))[0] == title
