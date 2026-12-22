"""ทำข้อสอบจากชุดในคลัง (docs/redesign/06-bank-quiz-design.md)
Firestore ปลอม · ไม่เสียเงิน

ช่อง lastAttempt {score, total, at} ในแฟ้มชุด = ผลครั้งล่าสุด · ไม่มีช่อง = ยังไม่เคยทำ
"""
import datetime

import pytest
from fastapi.testclient import TestClient

import app.db.documents as dd
import app.jobs.job_service as js
from app.bank import sets_service as sets
from app.main import app
from app.shared.security import get_current_user
from tests.fake_firestore import FakeFirestore, fake_transactional

UID = "test-bank"
AT = datetime.datetime(2026, 12, 22, 7, 30, tzinfo=datetime.timezone.utc)

MCQ = {"type": "mcq", "question": "ข้อใดเป็นแหล่งโปรตีน", "choices": ["ไข่", "ข้าว", "น้ำตาล", "น้ำมัน"],
       "answer": "ก", "explain": "ไข่มีโปรตีน"}
TF = {"type": "tf", "question": "ตับสร้างน้ำดี", "answer": "true", "explain": ""}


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


def _set_ref(db, set_id):
    return db.collection("users").document(UID).collection("bankSets").document(set_id)


def _seen_by_web(client, set_id):
    """lastAttempt ที่หน้าเว็บได้รับ: หน้าคลัง และ หน้าชุด"""
    row = next(s for s in client.get("/bank/sets").json()["items"] if s["setId"] == set_id)
    page = client.get(f"/bank/sets/{set_id}/questions").json()["set"]
    return row["lastAttempt"], page["lastAttempt"]


# ---------------------------------------------------------------- ช่อง lastAttempt ในแฟ้มชุด

def test_set_never_attempted_shows_null(db, client):
    """ชุดเก่าและชุดที่เพิ่งสร้างไม่มีช่องนี้ → null ไม่พัง"""
    s = sets.create_set(UID, "ชุดเก่า")["setId"]
    assert "lastAttempt" not in _set_ref(db, s).get().to_dict()
    assert _seen_by_web(client, s) == (None, None)


def test_stored_attempt_reaches_the_web(db, client):
    s = sets.create_set(UID, "ชุด")["setId"]
    _set_ref(db, s).update({"lastAttempt": {"score": 8, "total": 10, "at": AT}})
    row, page = _seen_by_web(client, s)
    assert row == page
    assert (row["score"], row["total"]) == (8, 10)
    assert datetime.datetime.fromisoformat(row["at"].replace("Z", "+00:00")) == AT


def test_editing_the_set_keeps_the_attempt(db, client):
    """แก้ / เพิ่ม / ลบข้อ / เปลี่ยนชื่อ = คะแนนเดิมยังอยู่ (เป็นผลของตอนที่ทำ)"""
    s = sets.create_set(UID, "ชุด")["setId"]
    q = sets.add_question(UID, s, MCQ)["qId"]
    _set_ref(db, s).update({"lastAttempt": {"score": 1, "total": 1, "at": AT}})

    added = sets.add_question(UID, s, TF)["qId"]
    sets.update_question(UID, s, q, {**MCQ, "answer": "ข"})
    sets.delete_question(UID, s, added)
    renamed = client.patch(f"/bank/sets/{s}", json={"title": "ใหม่"}).json()

    assert renamed["lastAttempt"]["score"] == 1
    row, page = _seen_by_web(client, s)
    assert row == page == renamed["lastAttempt"]
