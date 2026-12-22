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


# ---------------------------------------------------------------- ส่งคำตอบ POST /bank/sets/{setId}/attempts

def _set_with_questions(*bodies):
    """สร้างชุด → (setId, [qId ตามลำดับ])"""
    s = sets.create_set(UID, "ชุด")["setId"]
    return s, [sets.add_question(UID, s, b)["qId"] for b in bodies]


def _submit(client, set_id, answers):
    return client.post(f"/bank/sets/{set_id}/attempts", json={"answers": answers})


def test_submit_scores_and_remembers(db, client):
    s, (mcq, tf) = _set_with_questions(MCQ, TF)
    before = datetime.datetime.now(datetime.timezone.utc)
    r = _submit(client, s, {mcq: "ข", tf: "true"})
    assert r.status_code == 200

    got = r.json()["set"]["lastAttempt"]
    assert (got["score"], got["total"]) == (1, 2)
    at = datetime.datetime.fromisoformat(got["at"].replace("Z", "+00:00"))
    assert before <= at <= datetime.datetime.now(datetime.timezone.utc)
    assert _seen_by_web(client, s) == (got, got)


def test_submit_returns_same_shape_as_the_set_page(db, client):
    """หน้าผลใช้ข้อชุดนี้แสดงเฉลย จึงต้องได้เหมือน GET ทุกช่อง"""
    s, (mcq, tf) = _set_with_questions(MCQ, TF)
    body = _submit(client, s, {mcq: "ก", tf: "false"}).json()
    assert body == client.get(f"/bank/sets/{s}/questions").json()
    assert [q["qId"] for q in body["items"]] == [mcq, tf]


def test_submit_again_replaces_the_score(db, client):
    s, (mcq, tf) = _set_with_questions(MCQ, TF)
    _submit(client, s, {mcq: "ก", tf: "true"})
    _submit(client, s, {mcq: "ข", tf: "false"})
    row, _ = _seen_by_web(client, s)
    assert (row["score"], row["total"]) == (0, 2)


def test_submit_writes_only_last_attempt(db, client):
    """updatedAt ต้องไม่ขยับ ("แก้ล่าสุด" ในหน้าคลัง) · ข้อในชุดไม่เปลี่ยน"""
    s, (mcq,) = _set_with_questions(MCQ)
    q_ref = _set_ref(db, s).collection("questions").document(mcq)
    old_set, old_q = _set_ref(db, s).get().to_dict(), q_ref.get().to_dict()
    assert _submit(client, s, {mcq: "ก"}).status_code == 200
    new_set = _set_ref(db, s).get().to_dict()
    assert set(new_set.pop("lastAttempt")) == {"score", "total", "at"}
    assert new_set == old_set and q_ref.get().to_dict() == old_q


def test_submit_uses_the_latest_answer_key(db, client):
    """แก้เฉลยจากอีกแท็บระหว่างทำ = ตรวจตามฉบับล่าสุด"""
    s, (mcq,) = _set_with_questions(MCQ)
    sets.update_question(UID, s, mcq, {**MCQ, "answer": "ข"})
    body = _submit(client, s, {mcq: "ข"}).json()
    assert body["set"]["lastAttempt"]["score"] == 1 and body["items"][0]["answer"] == "ข"


@pytest.mark.parametrize("change,status,code", [
    (lambda a, m, t: {m: a[m]}, 409, "set_changed"),                       # มีข้อเพิ่มมาระหว่างทำ
    (lambda a, m, t: {**a, "ลบไปแล้ว": "ก"}, 409, "set_changed"),            # ข้อที่ทำถูกลบไป
    (lambda a, m, t: {**a, m: None}, 400, "incomplete"),
    (lambda a, m, t: {**a, t: ""}, 400, "incomplete"),
    (lambda a, m, t: {**a, m: "จ"}, 400, "bad_answer"),                     # มีแค่ 4 ตัวเลือก
    (lambda a, m, t: {**a, t: "ก"}, 400, "bad_answer"),
    (lambda a, m, t: {}, 400, "bad_request"),
    (lambda a, m, t: ["ก"], 400, "bad_request"),
])
def test_rejected_submit_keeps_the_old_score(db, client, change, status, code):
    s, (mcq, tf) = _set_with_questions(MCQ, TF)
    _set_ref(db, s).update({"lastAttempt": {"score": 2, "total": 2, "at": AT}})
    r = _submit(client, s, change({mcq: "ก", tf: "true"}, mcq, tf))
    assert (r.status_code, r.json()["detail"]["code"]) == (status, code)
    assert _set_ref(db, s).get().to_dict()["lastAttempt"] == {"score": 2, "total": 2, "at": AT}


def test_body_without_answers(db, client):
    s, _ = _set_with_questions(MCQ)
    for body in ({}, [], "ก"):
        r = client.post(f"/bank/sets/{s}/attempts", json=body)
        assert (r.status_code, r.json()["detail"]["code"]) == (400, "bad_request")


def test_submit_to_empty_missing_or_other_users_set(db, client):
    empty = sets.create_set(UID, "ว่าง")["setId"]
    other = sets.create_set("test-other", "ของคนอื่น")["setId"]
    q = sets.add_question("test-other", other, MCQ)["qId"]
    for set_id, answers, want in ((empty, {"x": "ก"}, (400, "set_empty")),
                                  ("ไม่มี", {"x": "ก"}, (404, "set_not_found")),
                                  (other, {q: "ก"}, (404, "set_not_found"))):
        r = _submit(client, set_id, answers)
        assert (r.status_code, r.json()["detail"]["code"]) == want
    assert not _set_ref(db, other).get().exists


def test_set_deleted_while_grading_is_not_recreated(db, client, monkeypatch):
    s, (mcq,) = _set_with_questions(MCQ)
    real = sets.list_questions

    def read_then_deleted(uid, set_id):
        out = real(uid, set_id)
        sets.delete_set(uid, set_id)
        return out
    monkeypatch.setattr(sets, "list_questions", read_then_deleted)
    r = _submit(client, s, {mcq: "ก"})
    assert (r.status_code, r.json()["detail"]["code"]) == (404, "set_not_found")
    assert db.paths(("users", UID, "bankSets", s)) == []


def test_write_failure_is_reported(db, client, monkeypatch):
    s, (mcq,) = _set_with_questions(MCQ)

    def boom(*a):
        raise RuntimeError("ล่ม")
    monkeypatch.setattr(js, "_in_transaction", boom)
    r = _submit(client, s, {mcq: "ก"})
    assert (r.status_code, r.json()["detail"]["code"]) == (500, "save_failed")
