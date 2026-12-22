"use client";
// ตัวช่วยการเคลื่อนไหวที่ใช้หลายหน้า (04 "ปรับหน้าตา" ข้อ 5) · ผู้ใช้ตั้ง "ลดการเคลื่อนไหว" = โชว์ผลสุดท้ายทันที
import { useEffect, useRef, useState, type CSSProperties } from "react";

export function reducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** ตัวเลขนับขึ้นถึง target ภายใน 0.8 วิ (ครั้งแรกจาก 0 · เลขเปลี่ยนทีหลังนับต่อจากเลขเดิม) · ไม่เล่น = โชว์ตัวเลขจริงทันที */
export function useCountUp(target: number, run: boolean): number {
  const [n, setN] = useState(() => (run ? 0 : target));
  const shown = useRef(0);
  useEffect(() => {
    if (!run) return;
    let raf = 0;
    const from = shown.current;
    const t0 = performance.now();
    const tick = (now: number) => {
      const p = Math.min(1, Math.max(0, now - t0) / 800);
      shown.current = Math.round(from + (target - from) * (1 - (1 - p) ** 3));
      setN(shown.current);
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, run]);
  return run ? n : target;
}

/** ตัวเลขนับขึ้นตอนเปิดหน้า · จองความกว้างเท่าเลขจริงไว้ ข้อความข้าง ๆ ไม่ขยับ · ผู้อ่านหน้าจอได้ยินเลขจริงเลย */
export function CountUp({ value }: { value: number }) {
  const [run] = useState(() => !reducedMotion());
  const n = useCountUp(value, run);
  return (
    <span className="inline-grid">
      <span aria-hidden="true" className="invisible [grid-area:1/1]">{value}</span>
      <span aria-hidden="true" className="text-right [grid-area:1/1]">{n}</span>
      <span className="sr-only">{value}</span>
    </span>
  );
}

/** หน่วงให้แถวในรายการเลื่อนขึ้นทีละแถว (ใช้คู่กับ animate-enter-up) · แถวที่ 9 เป็นต้นไปขึ้นพร้อมกัน ไม่ให้รอนาน */
export function rowDelay(i: number): CSSProperties {
  return { animationDelay: `${Math.min(i, 8) * 60}ms` };
}
