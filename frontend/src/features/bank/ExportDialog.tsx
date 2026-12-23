"use client";
// ป๊อปอัปส่งออก PDF / Word (02 §5.10 · 07-export-word · ใช้ทั้งหน้าคลังและหน้าชุด)
// - เลือกชนิดไฟล์: PDF (ค่าเริ่ม) / Word
// - เลือก "ข้อสอบอย่างเดียว" / "ข้อสอบพร้อมเฉลย" 
// - ชื่อไฟล์: ตั้งให้ ("ชื่อชุด.pdf" / "ชื่อชุด (เฉลย).docx") พิมพ์แก้เองได้ ยกเว้นนามสกุล · ไม่เปลี่ยนชื่อชุด
// - ได้ไฟล์แล้วดาวน์โหลดทันที · ไม่ได้แก้ชื่อ = ใช้ชื่อจาก filename*= ของหลังบ้าน (ชื่อไทยไม่เพี้ยน = แก้บั๊ก 1)
// - ทั้งสองชนิด: เฉลยรวมไว้หน้าสุดท้าย (ตัดออกก่อนแจกได้) · ไม่มีคำอธิบายเฉลยในไฟล์
import { useMutation } from "@tanstack/react-query";
import { useId, useRef, useState, type MouseEvent } from "react";
import { errorText } from "@/shared/api/errors";
import { Button } from "@/shared/ui/Button";
import { Dialog, DialogActions } from "@/shared/ui/Dialog";
import { Icon } from "@/shared/ui/Icon";
import { ErrorBox } from "@/shared/ui/Notice";
import { useToast } from "@/shared/ui/Toast";
import { exportBaseName, exportSet, SET_TITLE_MAX, typedFileName, type ExportFormat } from "./api";

export type ExportTarget = { setId: string; title: string };

const EXPORT_ERROR: Record<string, string> = {
  set_empty: "ชุดนี้ยังไม่มีข้อสอบ เพิ่มข้อก่อนแล้วค่อยส่งออก",
  set_not_found: "ไม่พบชุดนี้แล้ว อาจถูกลบไป",
  list_failed: "อ่านข้อในชุดไม่สำเร็จ ลองใหม่อีกครั้ง",
  network: "เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ ตรวจสอบอินเทอร์เน็ตแล้วกดใหม่",
  server: "สร้างไฟล์ไม่สำเร็จ เซิร์ฟเวอร์ขัดข้อง กดใหม่อีกครั้ง",
};

type Option<V> = { value: V; title: string; hint: string };

const FORMATS: Option<ExportFormat>[] = [
  { value: "pdf", title: "PDF", hint: "พิมพ์แจกได้เลย" },
  { value: "docx", title: "Word", hint: "แก้ไขต่อได้" },
];

const KINDS: Option<boolean>[] = [
  { value: false, title: "ข้อสอบอย่างเดียว", hint: "แจกนักเรียนทำ" },
  { value: true, title: "ข้อสอบพร้อมเฉลย", hint: "เฉลยรวมไว้หน้าสุดท้าย" },
];

/** ให้เบราว์เซอร์ดาวน์โหลดไฟล์ที่ได้จาก API */
function download(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function ExportDialog({ target, onClose }: { target: ExportTarget | null; onClose: () => void }) {
  return (
    <Dialog open={target !== null} onClose={onClose} title={<>ส่งออก “{target?.title}”</>}>
      {target && <Body key={target.setId} target={target} onClose={onClose} />}
    </Dialog>
  );
}

function Body({ target, onClose }: { target: ExportTarget; onClose: () => void }) {
  const { showToast } = useToast();
  const [format, setFormat] = useState<ExportFormat>("pdf");
  const [showAnswers, setShowAnswers] = useState(false);
  const [typed, setTyped] = useState<string | null>(null);      // null = ยังไม่ได้แก้ชื่อ ใช้ชื่อที่ตั้งให้
  const autoName = exportBaseName(target.title, showAnswers, format);

  const run = useMutation({
    mutationFn: () => exportSet(target.setId, showAnswers, format),
    onSuccess: ({ blob, fileName }) => {
      const finalName = typedFileName(typed ?? "", format) || fileName || `${autoName}.${format}`;
      download(blob, finalName);
      showToast(`ดาวน์โหลด “${finalName}” แล้ว`);
      onClose();
    },
  });

  return (
    <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); if (!run.isPending) run.mutate(); }}>
      <Tiles legend="ชนิดไฟล์" name="export-format" options={FORMATS} value={format}
        onPick={(v) => { setFormat(v); run.reset(); }} />
      <Tiles legend="เฉลย" name="export-kind" options={KINDS} value={showAnswers}
        onPick={(v) => { setShowAnswers(v); run.reset(); }} />

      <FileNameField value={typed ?? autoName} placeholder={autoName} ext={`.${format}`}
        onChange={(v) => setTyped(v === autoName ? null : v)}
        onBlur={() => { if (typed !== null && !typed.trim()) setTyped(null); }} />

      {run.isError && <ErrorBox>ส่งออกไม่สำเร็จ · {errorText(run.error, EXPORT_ERROR)}</ErrorBox>}

      <DialogActions>
        <Button onClick={onClose}>ยกเลิก</Button>
        <Button tone="blue" type="submit" disabled={run.isPending}>
          <Icon name="download" />{run.isPending ? "กำลังสร้างไฟล์…" : `ดาวน์โหลด ${format === "pdf" ? "PDF" : "Word"}`}
        </Button>
      </DialogActions>
    </form>
  );
}

/**
 * ช่องชื่อไฟล์ · นามสกุลสีเทาติดท้ายชื่อ แก้ไม่ได้
 * กดตรงไหนในกล่องครั้งแรก = เคอร์เซอร์ไปท้ายชื่อ · กดซ้ำในชื่อ = ไปตรงที่กด (แก้คำตรงกลางได้)
 */
function FileNameField({ value, placeholder, ext, onChange, onBlur }: {
  value: string; placeholder: string; ext: string; onChange: (v: string) => void; onBlur: () => void;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);

  const onMouseDown = (e: MouseEvent) => {
    const el = input.current;
    if (!el || (document.activeElement === el && e.target === el)) return;
    e.preventDefault();
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
    el.scrollLeft = el.scrollWidth;       // ชื่อยาวกว่าช่อง: เลื่อนให้เห็นท้ายชื่อ
  };

  return (
    <div className="grid gap-1.5">
      <label htmlFor={id} className="justify-self-start text-ink2 text-sm">ชื่อไฟล์ที่จะได้ (แก้ได้)</label>
      <div
        className={
          "flex items-center px-3.5 py-3 rounded-md bg-white border-2 border-line font-medium cursor-text " +
          "focus-within:border-blue focus-within:outline-3 focus-within:outline-blue focus-within:outline-offset-3"
        }
        onMouseDown={onMouseDown}
      >
        <Icon name="file" />
        {/* ตัวหนังสือที่มองไม่เห็นดันช่องให้กว้างเท่าชื่อ นามสกุลจึงติดท้ายชื่อเสมอ */}
        <span className="grid min-w-0 ml-2.5">
          <span aria-hidden="true" className="[grid-area:1/1] invisible overflow-hidden whitespace-pre pr-0.5">{value || placeholder}</span>
          <input
            ref={input} id={id} size={1} value={value} placeholder={placeholder} title={value} maxLength={SET_TITLE_MAX}
            autoComplete="off" spellCheck={false}
            onChange={(e) => onChange(e.target.value)} onBlur={onBlur}
            className="[grid-area:1/1] w-full min-w-0 p-0 bg-transparent text-ellipsis outline-none focus-visible:outline-none"
          />
        </span>
        <span className="shrink-0 text-line select-none">{ext}</span>
      </div>
    </div>
  );
}

/** แถวตัวเลือก 2 กล่อง เลือกได้ 1 */
function Tiles<V extends string | boolean>({ legend, name, options, value, onPick }: {
  legend: string; name: string; options: Option<V>[]; value: V; onPick: (v: V) => void;
}) {
  return (
    <fieldset>
      <legend className="mb-1.5 text-ink2 text-sm">{legend}</legend>
      <div className="grid grid-cols-2 gap-3">
        {options.map((o) => (
          <label key={String(o.value)} className="relative block">
            <input
              type="radio" name={name} value={String(o.value)} checked={value === o.value}
              onChange={() => onPick(o.value)} className="peer absolute opacity-0 size-0"
            />
            <span
              className={
                "grid gap-0.5 h-full px-4 py-2.5 mb-1 bg-white border-2 border-line rounded-2xl shadow-edge-4 shadow-line cursor-pointer " +
                "peer-checked:bg-blue-tint peer-checked:border-blue peer-checked:shadow-blue " +
                "peer-focus-visible:outline-3 peer-focus-visible:outline-blue peer-focus-visible:outline-offset-3"
              }
            >
              <b className="font-head font-medium text-lg flex items-center gap-2">
                {value === o.value && <Icon name="check" size={20} stroke={3} />}
                {o.title}
              </b>
              <small className="text-sm font-medium text-ink2">{o.hint}</small>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
