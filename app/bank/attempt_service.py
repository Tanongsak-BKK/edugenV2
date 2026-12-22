"""ทำข้อสอบจากชุดในคลัง (06-bank-quiz-design)

ตรวจคำตอบทั้งชุดครั้งเดียว แล้วจำผลครั้งล่าสุดไว้ในแฟ้มชุด
users/{uid}/bankSets/{setId}.lastAttempt = {score, total, at}

- ทำใหม่ = ทับของเก่า · ไม่เก็บคำตอบรายข้อ · ไม่เรียก AI
- เขียนช่องเดียว ไม่แตะ updatedAt ("แก้ล่าสุด" ในหน้าคลังหมายถึงแก้ชุด ไม่ใช่ทำข้อสอบ)
- ส่วนจัดการชุดและข้อ (สร้าง แก้ ลบ อ่าน) อยู่ใน sets_service.py
"""
from typing import Dict

from app.bank import sets_service as sets
from app.jobs import job_service
from app.quiz import doc_quiz


def _score(items, answers: Dict) -> int:
    """จำนวนข้อที่ถูก · รูปคำตอบใช้กติกาเดียวกับข้อสอบของเอกสาร"""
    right = 0
    for q in items:
        try:
            answer = doc_quiz._valid_answer(q, answers[q["qId"]])
        except doc_quiz.QuizError as e:
            raise sets.BankError(e.code, e.message, e.status)
        if answer is None:
            raise sets.BankError("incomplete", "ตอบให้ครบทุกข้อก่อนส่ง", 400)
        right += answer.lower() == str(q.get("answer") or "").lower()
    return right


def submit(uid: str, set_id: str, body) -> Dict:
    """ส่งคำตอบ {answers: {qId: คำตอบ}} → {set, items} รูปเดียวกับ sets.list_questions
    ข้อที่ส่งมาต้องตรงกับข้อในชุดตอนนี้พอดี (มีข้อถูกเพิ่ม / ลบระหว่างทำ = set_changed)"""
    answers = body.get("answers") if isinstance(body, dict) else None
    if not isinstance(answers, dict) or not answers:
        raise sets.BankError("bad_request", "ต้องส่ง {answers: {รหัสข้อ: คำตอบ}}", 400)

    page = sets.list_questions(uid, set_id)
    items = page["items"]
    if not items:
        raise sets.BankError("set_empty", "ชุดนี้ยังไม่มีข้อสอบ", 400)
    if set(answers) != {q["qId"] for q in items}:
        raise sets.BankError("set_changed", "ข้อในชุดนี้เปลี่ยนไประหว่างที่ทำ", 409)

    attempt = {"score": _score(items, answers), "total": len(items), "at": doc_quiz._utcnow()}
    db = sets._db()
    ref = sets._set_ref(db, uid, set_id)

    def body_tx(tx):
        if not ref.get(transaction=tx).exists:      # ชุดถูกลบระหว่างตรวจ
            raise sets._not_set()
        tx.update(ref, {"lastAttempt": attempt})

    sets._wrap(lambda: job_service._in_transaction(db, body_tx), "บันทึกคะแนน")
    return {"set": {**page["set"], "lastAttempt": attempt}, "items": items}
