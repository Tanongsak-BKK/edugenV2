// ไอคอนในสติกเกอร์หน้าแรก: ผลัดกันเล่นทีละใบ วนรอบละ 10 วิ (04 "ปรับหน้าตา" ข้อ 6)
// สรุป = บรรทัดเขียนใหม่ · ข้อสอบ = ขีด ✓ · ถาม-ตอบ = จุดสามจุดเด้ง · โน้ต = ดินสอขยับเขียน
// รูปทรงเดียวกับ shared/ui/Icon.tsx แต่แยกเส้นออกเป็นชิ้น จะได้ขยับเฉพาะส่วน · แก้รูปที่นั่นต้องแก้ที่นี่ด้วย
import type { ReactNode } from "react";

export type StickerName = "sum" | "quiz" | "qa" | "note";

/** ใบแรกเริ่มหลังสติกเกอร์เด้งเข้าครบ · ใบถัดไปห่างกัน 2.5 วิ (4 ใบ = 10 วิ เท่าความยาวรอบใน globals.css) */
const START: Record<StickerName, number> = { sum: 1.6, quiz: 4.1, qa: 6.6, note: 9.1 };

const LINE = "[stroke-dasharray:1_3] animate-stk-write";

export function StickerIcon({ name }: { name: StickerName }) {
  // หน่วงของชิ้นย่อยในใบเดียวกัน (วินาที)
  const at = (extra = 0) => ({ animationDelay: `${START[name] + extra}s` });
  const shapes: Record<StickerName, ReactNode> = {
    sum: <>
      <path d="M7 3h7l5 5v13H7z" /><path d="M14 3v5h5" />
      <path d="M10 12h6" pathLength={1} className={LINE} style={at()} />
      <path d="M10 16h6" pathLength={1} className={LINE} style={at(0.35)} />
    </>,
    quiz: <>
      <rect x="3.5" y="3.5" width="17" height="17" rx="3.5" />
      <path d="m8 12.5 3 3 5-6.5" pathLength={1} className={LINE} style={at()} />
    </>,
    qa: <>
      <path d="M4 5h16v11H10l-6 4.5z" />
      {[8.5, 12, 15.5].map((x, i) => (
        <path key={x} d={`M${x} 10.5h.01`} strokeWidth={3.2} className="animate-stk-type" style={at(i * 0.14)} />
      ))}
    </>,
    note: <g className="[transform-origin:4px_20px] animate-stk-scribble" style={at()}>
      <path d="M4 20h4L19.5 8.5l-4-4L4 16z" /><path d="m13.5 6.5 4 4" />
    </g>,
  };
  return (
    <svg className="flex-none overflow-visible" width={24} height={24} viewBox="0 0 24 24"
      fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round"
      aria-hidden="true" focusable="false">
      {shapes[name]}
    </svg>
  );
}
