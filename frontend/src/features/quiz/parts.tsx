// ชิ้นเล็กที่หน้าทำข้อสอบและหน้าผลสอบใช้ร่วมกัน
import { useState } from "react";
import { Button } from "@/shared/ui/Button";
import { Chip } from "@/shared/ui/Chip";
import { Icon } from "@/shared/ui/Icon";
import { DIFF_TH, TYPE_TH, type Difficulty, type QuizType } from "./api";

/** ป้ายชนิด / ระดับ (+ "ประยุกต์" เฉพาะข้อประยุกต์) · ข้อในคลังไม่ได้เก็บระดับ = ไม่มีป้ายระดับ */
export function QuestionChips({ q }: { q: { type: QuizType; mode: string | null; difficulty?: Difficulty } }) {
  return (
    <>
      <Chip color="pink">{TYPE_TH[q.type]}</Chip>
      {q.mode === "applied" && <Chip>ประยุกต์</Chip>}
      {q.difficulty && <Chip>{DIFF_TH[q.difficulty] ?? q.difficulty}</Chip>}
    </>
  );
}

/** สีของป้ายผล ถูก / ผิด (ไอคอน + คำเสมอ ไม่ใช้สีอย่างเดียว) */
export const VERDICT = {
  ok: { cls: "text-good bg-good-tint border-good", icon: "check" },
  no: { cls: "text-bad bg-bad-tint border-bad", icon: "x" },
} as const;

/** ป้าย ✓ ถูก / ✗ ผิด / ✗ พลาด / ✓ ทำได้ดี */
export function VerdictTag({ ok, word }: { ok: boolean; word: string }) {
  const v = VERDICT[ok ? "ok" : "no"];
  return (
    <span className={`inline-flex items-center gap-1 pl-2 pr-3 py-0.5 rounded-full border-2 font-head font-semibold whitespace-nowrap ${v.cls}`}>
      <Icon name={v.icon} size={20} stroke={3} />{word}
    </span>
  );
}

const POP = "animate-mark-in [&_path]:[stroke-dasharray:30] [&_path]:[stroke-dashoffset:30] [&_path]:animate-mark-draw";

/** ปุ่ม "เก็บลงคลัง" · เก็บแล้วยังกดได้ (เก็บลงชุดอื่นเพิ่ม ป๊อปอัปบอกเองว่าชุดไหนมีแล้ว) */
export function SaveButton({ saved, onClick }: { saved: boolean; onClick: () => void }) {
  // ✓ เด้งเฉพาะตอนเพิ่งเก็บ · เปิดมาแล้วเก็บไว้ก่อน = ไม่เด้ง (ใส่ key ตามข้อถ้าปุ่มเดียวใช้หลายข้อ)
  const [before] = useState(saved);
  return (
    <Button size="sm" tone={saved ? "mint" : "plain"} onClick={onClick}>
      <Icon key={saved ? "on" : "off"} name={saved ? "check" : "save"} size={20} className={saved && !before ? POP : undefined} />
      {saved ? "เก็บแล้ว" : "เก็บลงคลัง"}
    </Button>
  );
}
