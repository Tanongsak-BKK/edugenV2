"use client";
// ทำข้อสอบของเอกสาร (02 §5.7): ตัวทำทีละข้อ (QuestionStepper) + ล่างสุด "ส่งไปแล้ว" / จำนวนข้อ / "เพิ่มข้อสอบ"
// แสดงเฉพาะข้อที่ยังไม่ส่ง · ข้อที่ส่งแล้วดูได้จาก "ดูข้อที่ทำแล้ว"
import type { ReactNode } from "react";
import { errorText } from "@/shared/api/errors";
import { whenShort } from "@/shared/format";
import { Button } from "@/shared/ui/Button";
import { Chip } from "@/shared/ui/Chip";
import { Icon } from "@/shared/ui/Icon";
import { FieldError } from "@/shared/ui/Notice";
import { PER_TYPE_MAX, type QuizQuestion, type QuizSubmit } from "./api";
import { QuestionChips, SaveButton } from "./parts";
import { QuestionStepper } from "./QuestionStepper";

// เหตุที่บันทึกคำตอบไม่ได้ (ต่อท้าย "ยังไม่ได้บันทึกคำตอบข้อนี้")
const ANSWER_ERROR: Record<string, string> = {
  network: "เชื่อมต่อเซิร์ฟเวอร์ไม่ได้",
  question_locked: "ข้อนี้ส่งไปแล้ว",
  unknown_question: "ไม่พบข้อนี้แล้ว",
  bad_answer: "คำตอบไม่ถูกต้อง",
  server: "เซิร์ฟเวอร์ขัดข้อง",
};

export function QuizPlay({
  questions, all, submits, sub, saved, answerError, onChoose, onSave,
  submitting, submitError, onSubmit, canAdd, onAdd, onShowDone, onShowAnalysis,
}: {
  /** ข้อในรอบนี้ (ยังไม่ส่ง) */
  questions: QuizQuestion[];
  /** ทุกข้อของเอกสาร (นับ "ปรนัย 6/15") */
  all: QuizQuestion[];
  submits: QuizSubmit[];
  /** บรรทัดเล็กใต้ "ข้อ 1 จาก 4" เช่น "ชุดใหม่ ขอ 5 ข้อ ได้มา 4 ข้อ" */
  sub: string | null;
  saved: Set<string>;
  answerError: { qid: string; code: string } | null;
  onChoose: (qid: string, ans: string) => void;
  onSave: (q: QuizQuestion) => void;
  submitting: boolean;
  submitError: ReactNode;
  onSubmit: () => void;
  canAdd: boolean;
  onAdd: () => void;
  onShowDone: () => void;
  /** มีผลวิเคราะห์ของการส่งครั้งล่าสุด = โชว์ปุ่ม "ดูผลวิเคราะห์ครั้งล่าสุด" */
  onShowAnalysis?: () => void;
}) {
  const lockedCount = all.length - questions.length;
  const count = (t: "mcq" | "tf") => all.filter((x) => x.type === t).length;

  return (
    <div className="grid gap-4.5">
      <QuestionStepper
        questions={questions}
        sub={sub}
        tags={(q) => (
          <>
            <QuestionChips q={q} />
            <span className="ml-auto"><SaveButton key={q.qid} saved={saved.has(q.qid)} onClick={() => onSave(q)} /></span>
          </>
        )}
        note={(q) => answerError?.qid === q.qid && (
          <FieldError>ยังไม่ได้บันทึกคำตอบข้อนี้ ({errorText(answerError.code, ANSWER_ERROR)}) ลองเลือกอีกครั้ง</FieldError>
        )}
        onChoose={onChoose}
        submitting={submitting}
        submitError={submitError}
        onSubmit={onSubmit}
      />

      <div className="grid gap-3 mt-6 pt-5 border-t-2 border-soft">
        {submits.length > 0 && (
          <div className="flex flex-wrap items-center gap-2.5">
            <b className="font-head font-medium">ส่งไปแล้ว</b>
            {submits.slice(-3).map((s) => <Chip key={s.no}>{submitLabel(s)}</Chip>)}
            {lockedCount > 0 && <Button size="sm" onClick={onShowDone}>ดูข้อที่ทำแล้ว {lockedCount} ข้อ</Button>}
            {onShowAnalysis && <Button size="sm" onClick={onShowAnalysis}>ดูผลวิเคราะห์ครั้งล่าสุด</Button>}
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2.5">
          <b className="font-head font-medium">ข้อสอบของเอกสารนี้</b>
          <Chip>ปรนัย {count("mcq")}/{PER_TYPE_MAX}</Chip>
          <Chip>ถูก/ผิด {count("tf")}/{PER_TYPE_MAX}</Chip>
          <Button size="sm" className="ml-auto" disabled={!canAdd} onClick={onAdd}>
            <Icon name="plus" size={20} />{canAdd ? "เพิ่มข้อสอบ" : "ครบทั้งสองชนิดแล้ว"}
          </Button>
        </div>
      </div>
    </div>
  );
}

/** "ครั้งที่ 1 ได้ 3/4 (7 ธ.ค.)" */
export function submitLabel(s: QuizSubmit): string {
  const when = whenShort(s.at);
  return `ครั้งที่ ${s.no} ได้ ${s.score}/${s.total}${when ? ` (${when})` : ""}`;
}
