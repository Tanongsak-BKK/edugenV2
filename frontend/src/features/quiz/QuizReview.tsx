"use client";
// ผลสอบ + เฉลยทีละข้อ (02 §5.7)
// - ผลสอบ: คะแนนใหญ่ (นับขึ้นเฉพาะตอนเพิ่งส่ง) + ✓/✗ ทีละข้อ + "ถูก 3 ข้อ ผิด 1 ข้อ" · ทำข้อสอบใหม่ / เพิ่มข้อสอบ
// - เฉลยทีละข้อ: ป้าย ✓ ถูก / ✗ ผิด (ไอคอน + คำเสมอ) · คำตอบของคุณ · ข้อที่ผิดบอกคำตอบที่ถูก · เฉลย · เก็บลงคลัง
// - ผลวิเคราะห์จุดอ่อน ใต้กล่องคะแนน (05-plan07 ข้อ 4.5)
// - ประวัติคะแนน (กราฟแท่ง) ต่อจากแถวปุ่ม ก่อนเฉลย · ส่งครั้งเดียว = ป้ายประวัติการส่งแบบเดิม (05-plan07 ข้อ 6.1)
// ใช้ซ้ำตอนกด "ดูข้อที่ทำแล้ว" ระหว่างทำรอบใหม่ (โชว์แค่ข้อที่ส่งแล้ว ไม่มีกล่องคะแนน)
// QuizAnalysis = กด "ดูผลวิเคราะห์ครั้งล่าสุด" ระหว่างยังมีข้อค้าง
// ScoreBox + ReviewList ใช้ร่วมกับหน้าทำข้อสอบจากชุดในคลัง (bank/SetQuizScreen · 06-bank-quiz)
// renderAction = ปุ่มทบทวนท้ายแถวของช่วงที่พลาด (ส่งมาจาก QuizScreen · 05-plan07 ข้อ 5.4)
import type { CSSProperties, ReactNode } from "react";
import { Button, BTN_ROW } from "@/shared/ui/Button";
import { Chip } from "@/shared/ui/Chip";
import { Icon } from "@/shared/ui/Icon";
import { reducedMotion, useCountUp } from "@/shared/ui/motion";
import { AnalysisBox } from "./AnalysisBox";
import {
  answerText, DOC_MAX, isRight, type Analysis, type AnalysisRange, type PlayQuestion, type QuizQuestion, type QuizSubmit,
} from "./api";
import { QuestionChips, SaveButton, VerdictTag } from "./parts";
import { submitLabel } from "./QuizPlay";
import { ScoreChart } from "./ScoreChart";

type Common = {
  questions: QuizQuestion[];
  submits: QuizSubmit[];
  saved: Set<string>;
  onSave: (q: QuizQuestion) => void;
};

/** หน้าผลสอบ (ส่งครบทุกข้อแล้ว) */
export function QuizResult({ questions, submits, analysis, renderAction, saved, onSave, animate, retaking, retakeError, onRetake, canAdd, onAdd }: Common & {
  analysis: Analysis | null;
  /** ปุ่มทบทวนท้ายแถวของช่วงที่พลาด */
  renderAction?: (r: AnalysisRange) => ReactNode;
  /** เพิ่งกดส่ง = เล่นตัวเลขนับขึ้น + ✓/✗ เด้งทีละข้อ */
  animate: boolean;
  retaking: boolean;
  retakeError: ReactNode;
  onRetake: () => void;
  canAdd: boolean;
  onAdd: () => void;
}) {
  const last = submits[submits.length - 1];
  const score = last?.score ?? questions.filter(isRight).length;
  const total = last?.total ?? questions.length;

  return (
    <div className="grid gap-6">
      <ScoreBox title={`ส่งครั้งที่ ${last?.no ?? 1} แล้ว`} score={score} total={total} questions={questions} animate={animate} />

      {analysis && <AnalysisBox analysis={analysis} renderAction={renderAction} />}

      <div className="grid gap-2">
        <div className={BTN_ROW}>
          <Button tone="pink" disabled={retaking} onClick={onRetake}>
            <Icon name="retry" />{retaking ? "กำลังเริ่มใหม่…" : "ทำข้อสอบใหม่"}
          </Button>
          <Button disabled={!canAdd} onClick={onAdd}>
            <Icon name="plus" />{canAdd ? "เพิ่มข้อสอบ" : "ข้อสอบครบทั้งสองชนิดแล้ว"}
          </Button>
        </div>
        {retakeError}
      </div>

      {submits.length >= 2 ? <ScoreChart submits={submits} /> : <History submits={submits} />}

      <section className="mt-3">
        <h2 className="mb-2.5">เฉลยทีละข้อ</h2>
        <ReviewList questions={questions} foot={(q) => <SaveFoot q={q} saved={saved} onSave={onSave} />} />
      </section>
    </div>
  );
}

/** "ดูข้อที่ทำแล้ว" ระหว่างทำรอบใหม่ */
export function QuizDone({ questions, submits, saved, onSave, onBack }: Common & { onBack: () => void }) {
  return (
    <div className="grid gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2>ข้อที่ส่งแล้ว {questions.length} ข้อ</h2>
        <Button tone="pink" onClick={onBack}><Icon name="back" />กลับไปทำข้อสอบ</Button>
      </div>
      <ReviewList questions={questions} foot={(q) => <SaveFoot q={q} saved={saved} onSave={onSave} />} />
      <History submits={submits} />
      <div><Button onClick={onBack}><Icon name="back" />กลับไปทำข้อสอบ</Button></div>
    </div>
  );
}

/** "ดูผลวิเคราะห์ครั้งล่าสุด" ระหว่างยังมีข้อที่ยังไม่ส่ง (หน้าผลสอบไม่โชว์ตอนนั้น) */
export function QuizAnalysis({ analysis, renderAction, onBack }: {
  analysis: Analysis;
  renderAction?: (r: AnalysisRange) => ReactNode;
  onBack: () => void;
}) {
  return (
    <div className="grid gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="font-medium text-ink2">ยังมีข้อที่ยังไม่ส่ง ผลนี้มาจากการส่งครั้งล่าสุด</p>
        <Button tone="pink" onClick={onBack}><Icon name="back" />กลับไปทำข้อสอบ</Button>
      </div>
      <AnalysisBox analysis={analysis} renderAction={renderAction} />
    </div>
  );
}

// ---------------------------------------------------------------- ชิ้นย่อย

/** กล่องคะแนน: เลขใหญ่ + ✓/✗ ทีละข้อ (ชุดยาวในคลังไม่โชว์ ✓/✗ ดูได้ในเฉลย) + "ถูก 3 ข้อ ผิด 1 ข้อ" */
export function ScoreBox({ title, score, total, questions, animate }: {
  title: string; score: number; total: number; questions: PlayQuestion[];
  /** เพิ่งกดส่ง = เล่นตัวเลขนับขึ้น + ✓/✗ เด้งทีละข้อ */
  animate: boolean;
}) {
  const right = questions.filter(isRight).length;
  // ผู้ใช้ตั้งลดการเคลื่อนไหว = โชว์ผลทันที (ไม่หน่วงเวลา)
  const play = animate && !reducedMotion();
  const shown = useCountUp(score, play);

  return (
    <section className="grid grid-cols-[auto_1fr] gap-7 items-center px-8 py-7 rounded-5xl bg-pink-tint border-[2.5px] border-pink-dk shadow-edge-6 shadow-pink-dk max-md:grid-cols-1 max-md:gap-2.5 max-md:px-6">
      <p className="relative justify-self-start font-head font-semibold text-[4.2rem] leading-none whitespace-nowrap max-md:text-[3.4rem] max-md:has-[svg]:my-3">
        <span aria-hidden="true">{shown}<small className="text-[1.6rem] font-medium">/{total}</small></span>
        <span className="sr-only">ได้ {score} จาก {total} คะแนน</span>
        {total > 0 && score === total && <FullMarkRing animate={play} />}
      </p>
      <div className="grid gap-2">
        <h2 className="font-head font-medium text-md">{title}</h2>
        {questions.length <= DOC_MAX && (
          <ol className="flex flex-wrap gap-x-3 gap-y-2" aria-label="ผลทีละข้อ">
            {questions.map((q, i) => <MarkDot key={q.qid} no={i + 1} ok={isRight(q)} animate={play} />)}
          </ol>
        )}
        <p className="font-medium">ถูก {right} ข้อ ผิด {questions.length - right} ข้อ</p>
      </div>
    </section>
  );
}

/** เฉลยทีละข้อ · foot = ป้าย / ปุ่มท้ายข้อ */
export function ReviewList<Q extends PlayQuestion>({ questions, foot }: { questions: Q[]; foot: (q: Q) => ReactNode }) {
  return (
    <ol className="border-t-2 border-soft">
      {questions.map((q, i) => {
        const ok = isRight(q);
        return (
          <li key={q.qid} className="grid gap-2 py-5 px-1 border-b-2 border-soft">
            <div className="grid grid-cols-[40px_1fr_auto] gap-3 items-start">
              <span className="size-9.5 grid place-items-center rounded-full border-2 border-line font-head font-medium">{i + 1}</span>
              <p className="font-head font-medium text-[1.12rem] whitespace-pre-line [overflow-wrap:anywhere]">{q.question}</p>
              <VerdictTag ok={ok} word={ok ? "ถูก" : "ผิด"} />
            </div>
            <div className="grid gap-1.5 pl-13 max-md:pl-0">
              <p>คำตอบของคุณ: <Answer q={q} value={q.userAnswer} /></p>
              {!ok && <p>คำตอบที่ถูก: <Answer q={q} value={q.answer} /></p>}
              {q.explain && (
                <p className="px-3.5 py-2.5 rounded-lg bg-wash whitespace-pre-line [overflow-wrap:anywhere]">
                  <b className="font-head font-medium">เฉลย</b> {q.explain}
                </p>
              )}
              <div className="flex flex-wrap items-center gap-2.5 mt-1">
                {foot(q)}
              </div>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

/** ท้ายข้อในข้อสอบของเอกสาร: ป้ายชนิด/ระดับ + "เก็บลงคลัง" */
function SaveFoot({ q, saved, onSave }: { q: QuizQuestion } & Pick<Common, "saved" | "onSave">) {
  return <><QuestionChips q={q} /><SaveButton saved={saved.has(q.qid)} onClick={() => onSave(q)} /></>;
}

function Answer({ q, value }: { q: PlayQuestion; value: string | null }) {
  const a = answerText(q, value);
  return <b className="font-semibold">{a.letter ? `${a.letter} ` : ""}{a.text}</b>;
}

function History({ submits }: { submits: QuizSubmit[] }) {
  if (submits.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-2.5">
      <b className="font-head font-medium">ประวัติการส่ง</b>
      {submits.map((s) => <Chip key={s.no}>{submitLabel(s)}</Chip>)}
    </div>
  );
}

/** ได้คะแนนเต็ม = วงปากการอบคะแนน (แบบเดียวกับวงรอบคำตอบที่เลือก) · เพิ่งส่ง = ขีดเองหลังเลขนับจบ */
function FullMarkRing({ animate }: { animate: boolean }) {
  return (
    <svg viewBox="0 0 120 90" preserveAspectRatio="none" aria-hidden="true"
      className="absolute -left-5.5 -top-4 w-[calc(100%+44px)] h-[calc(100%+32px)] overflow-visible pointer-events-none">
      <path d="M18 15C44 -2 117 -2 117 40C117 80 100 89 60 89C18 89 3 76 3 44C3 12 46 -3 94 8" pathLength={100}
        className={
          "fill-none stroke-ink [stroke-width:3] [stroke-linecap:round] [stroke-dasharray:100] " +
          (animate ? "[stroke-dashoffset:100] animate-ring" : "[stroke-dashoffset:0]")
        } />
    </svg>
  );
}

/** ✓ / ✗ ของแต่ละข้อในกล่องคะแนน · เพิ่งส่ง = เด้งทีละข้อ แล้วขีดเครื่องหมาย */
function MarkDot({ no, ok, animate }: { no: number; ok: boolean; animate: boolean }) {
  const style = animate ? ({ "--d": `${300 + Math.min(no - 1, 20) * 110}ms` } as CSSProperties) : undefined;
  return (
    <li className="grid justify-items-center gap-0.5 font-head font-medium text-sm leading-tight text-center" style={style}>
      <span
        className={
          "size-12 grid place-items-center rounded-full border-[2.5px] " +
          (ok ? "bg-mint border-ink" : "bg-white border-bad text-bad") +
          (animate ? " animate-mark-in" : "")
        }
      >
        <Icon
          name={ok ? "check" : "x"} size={26} stroke={3.2}
          className={animate ? "[&_path]:[stroke-dasharray:30] [&_path]:[stroke-dashoffset:30] [&_path]:animate-mark-draw" : undefined}
        />
      </span>
      <span>ข้อ {no}<br />{ok ? "ถูก" : "ผิด"}</span>
    </li>
  );
}
