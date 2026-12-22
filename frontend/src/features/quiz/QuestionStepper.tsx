"use client";
// ทำข้อสอบทีละข้อ (02 §5.7) · ใช้ร่วมกัน 2 หน้า: ข้อสอบของเอกสาร (QuizPlay) และชุดในคลัง (bank/SetQuizScreen)
// "ข้อ 1 จาก 4" · จุดเลขข้อกดข้ามได้ · แถบชมพู (ตอบแล้วกี่ข้อ)
// ตัวเลือกปุ่มใหญ่ กดแล้ววงรอบตัวอักษร (ถูก-ผิดใช้ "จริง / เท็จ") · ข้อสุดท้ายมีปุ่ม "ส่งคำตอบ" (กดได้เมื่อตอบครบ)
// ไฟล์นี้ดูแลแค่การเลื่อนข้อ · คำตอบเก็บที่ไหน และป้าย/ปุ่มของแต่ละข้อ หน้าที่เรียกเป็นคนส่งมา
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/shared/ui/Button";
import { Icon } from "@/shared/ui/Icon";
import { DOC_MAX, LETTERS, type PlayQuestion } from "./api";

const ENTER = { left: "animate-enter-left", right: "animate-enter-right" } as const;

// ชุดยาวกว่าข้อสอบของเอกสาร (มีได้เฉพาะในคลัง): แถวเลขข้อเลื่อนในตัวเอง ไม่ดันโจทย์ตกจอ · p-1.5 เผื่อกรอบของข้อที่อยู่
const LONG_NAV = "relative max-h-27 overflow-y-auto p-1.5 -m-1.5";

export function QuestionStepper<Q extends PlayQuestion>({
  questions, sub, tags, note, onChoose, submitting, submitError, onSubmit,
}: {
  questions: Q[];
  /** บรรทัดเล็กใต้ "ข้อ 1 จาก 4" */
  sub: string | null;
  /** ป้าย / ปุ่มของข้อนี้ ต่อจาก "ข้อ 1 จาก 4" */
  tags: (q: Q) => ReactNode;
  /** ข้อความใต้ตัวเลือก เช่น บันทึกคำตอบไม่ได้ */
  note?: (q: Q) => ReactNode;
  onChoose: (qid: string, ans: string) => void;
  submitting: boolean;
  submitError: ReactNode;
  onSubmit: () => void;
}) {
  const n = questions.length;
  // เปิดมาที่ข้อแรกที่ยังไม่ได้ตอบ · ตอบครบแล้วเปิดที่ข้อสุดท้าย (ปุ่มส่งอยู่ตรงนั้น)
  const [cur, setCur] = useState(() => {
    const i = questions.findIndex((q) => !q.userAnswer);
    return i === -1 ? questions.length - 1 : i;
  });
  // ทิศที่โจทย์เลื่อนเข้ามา: ข้อถัดไปมาจากขวา ข้อก่อนมาจากซ้าย · null = เพิ่งเปิดหน้า ไม่เลื่อน
  const [from, setFrom] = useState<"left" | "right" | null>(null);
  const at = Math.min(cur, n - 1);
  const go = (i: number) => {
    if (i === at) return;
    setFrom(i > at ? "right" : "left");
    setCur(i);
  };
  const q = questions[at];
  const answered = questions.filter((x) => x.userAnswer).length;
  const last = at === n - 1;
  const done = answered === n;
  const top = useRef<HTMLElement>(null);
  const dots = useRef<HTMLElement>(null);

  // เปลี่ยนข้อแล้วหัวข้อหลุดจอ (กด "ข้อถัดไป" ที่อยู่ล่าง) → เลื่อนกลับมาให้เห็นโจทย์
  useEffect(() => {
    const el = top.current;
    if (el && el.getBoundingClientRect().top < 0) el.scrollIntoView({ block: "start" });
  }, [at]);

  // ชุดยาว: แถวเลขข้อเลื่อนในตัวเอง → เลื่อนให้เห็นเลขของข้อนี้
  useEffect(() => {
    const el = dots.current;
    const dot = el?.children[at] as HTMLElement | undefined;
    if (el && dot && n > DOC_MAX) el.scrollTop = dot.offsetTop - (el.clientHeight - dot.offsetHeight) / 2;
  }, [at, n]);

  return (
    <>
      {/* หัวข้อ + ป้ายของข้อนี้อยู่แถวเดียวกัน เพื่อให้จอ 1280×720 เห็นโจทย์และตัวเลือกแรกโดยไม่ต้องเลื่อน (02 §4.6) */}
      <section ref={top} className="grid gap-3 scroll-mt-4" aria-label="ความคืบหน้า">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <h2 className="text-[1.35rem] mr-1">ข้อ {at + 1} จาก {n}</h2>
          {tags(q)}
        </div>
        {sub && <p className="-mt-2 text-sm text-ink2">{sub}</p>}
        <nav ref={dots} className={`flex flex-wrap gap-1.5${n > DOC_MAX ? ` ${LONG_NAV}` : ""}`} aria-label="ไปที่ข้อ">
          {questions.map((x, i) => (
            <button
              key={x.qid} type="button" onClick={() => go(i)}
              aria-current={i === at ? "step" : undefined}
              aria-label={`ข้อ ${i + 1}${x.userAnswer ? " ตอบแล้ว" : ""}`}
              className={
                "size-10 rounded-full border-2 grid place-items-center font-head font-medium cursor-pointer " +
                "aria-[current=step]:outline-3 aria-[current=step]:outline-ink aria-[current=step]:outline-offset-2 " +
                (x.userAnswer ? "bg-pink border-pink-dk" : "bg-white border-line")
              }
            >
              {i + 1}
            </button>
          ))}
        </nav>
        <div className="relative h-3.5 rounded-full border-2 border-ink bg-white overflow-hidden" aria-hidden="true">
          <b className="absolute inset-y-0 left-0 bg-pink transition-[width] duration-300" style={{ width: `${(answered / n) * 100}%` }} />
        </div>
      </section>

      <article key={q.qid} className={`grid gap-4${from ? ` ${ENTER[from]}` : ""}`} aria-labelledby={`q-${q.qid}`}>
        <p id={`q-${q.qid}`} className="font-head font-medium text-[1.55rem] leading-[1.45] whitespace-pre-line [overflow-wrap:anywhere] max-md:text-[1.35rem]">
          {q.question}
        </p>
        <Choices q={q} onChoose={(ans) => onChoose(q.qid, ans)} />
        {note?.(q)}
      </article>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button onClick={() => go(at - 1)} disabled={at === 0}><Icon name="back" />ข้อก่อน</Button>
        <span className="font-medium text-ink2" aria-live="polite">
          {done ? (last ? "ตอบครบแล้ว ส่งได้เลย" : "ตอบครบแล้ว ส่งได้ที่ข้อสุดท้าย") : `ตอบแล้ว ${answered} จาก ${n} ข้อ`}
        </span>
        {last ? (
          <Button tone="pink" size="lg" disabled={!done || submitting} onClick={onSubmit}>
            {submitting ? "กำลังส่ง…" : done ? `ส่งคำตอบ ${n} ข้อ` : `ยังไม่ได้ตอบ ${n - answered} ข้อ`}
          </Button>
        ) : (
          <Button tone="pink" onClick={() => go(at + 1)}>ข้อถัดไป<Icon name="next" /></Button>
        )}
      </div>
      {submitError}
    </>
  );
}

// ---------------------------------------------------------------- ตัวเลือก

const CHOICE =
  "group mb-1 bg-white border-2 border-line rounded-2xl shadow-edge-4 shadow-line cursor-pointer font-medium " +
  "transition-[translate,box-shadow,background-color] duration-[80ms] " +
  "[&:hover:not([aria-pressed=true])]:bg-wash active:translate-y-0.75 active:shadow-edge-1 " +
  "aria-pressed:bg-pink-tint aria-pressed:border-pink-dk aria-pressed:shadow-pink-dk";

function Choices({ q, onChoose }: { q: PlayQuestion; onChoose: (ans: string) => void }) {
  const mine = (q.userAnswer ?? "").toLowerCase();

  if (q.type === "tf") {
    return (
      <div className="grid grid-cols-2 gap-3" role="group" aria-label="ตัวเลือก">
        {([["true", "จริง"], ["false", "เท็จ"]] as const).map(([v, label]) => (
          <button key={v} type="button" aria-pressed={mine === v} onClick={() => onChoose(v)}
            className={`${CHOICE} flex items-center justify-center gap-2 min-h-21 p-2 font-head text-[1.35rem]`}>
            <Icon name="check" size={26} stroke={3} className="hidden group-aria-pressed:block" />
            {label}
          </button>
        ))}
      </div>
    );
  }

  return (
    <div className="grid gap-3" role="group" aria-label="ตัวเลือก">
      {(q.choices ?? []).map((text, j) => {
        const letter = LETTERS[j];
        return (
          <button key={letter} type="button" aria-pressed={mine === letter.toLowerCase()} onClick={() => onChoose(letter)}
            className={`${CHOICE} grid grid-cols-[48px_1fr] gap-3.5 items-center min-h-16.5 py-2 pl-2.5 pr-4.5 text-left text-lg`}>
            <span className="relative size-11 grid place-items-center rounded-full border-2 border-line bg-white font-head font-medium text-lg group-aria-pressed:bg-pink group-aria-pressed:border-pink-dk">
              {letter}
              {/* วงรอบตัวอักษร ขีดเองตอนเลือก (02 §4.5) */}
              <svg viewBox="0 0 62 62" aria-hidden="true" className="absolute -inset-2.25 size-15.5 overflow-visible pointer-events-none">
                <ellipse
                  cx="31" cy="31" rx="27" ry="24" transform="rotate(-8 31 31)"
                  className="fill-none stroke-ink [stroke-width:3] [stroke-linecap:round] [stroke-dasharray:170] [stroke-dashoffset:170] transition-[stroke-dashoffset] duration-[450ms] ease-out group-aria-pressed:[stroke-dashoffset:0]"
                />
              </svg>
            </span>
            <span className="[overflow-wrap:anywhere]">{text}</span>
          </button>
        );
      })}
    </div>
  );
}
