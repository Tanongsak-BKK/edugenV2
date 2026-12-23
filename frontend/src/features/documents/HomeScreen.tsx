"use client";
// หน้าแรก (02 §5.2): หัวเรื่อง + สติกเกอร์ 4 เครื่องมือ · สลับ ไฟล์ PDF / พิมพ์เอง · เอกสารล่าสุด 3 ชิ้น
// กดอัปโหลด / สร้างเอกสาร → สภาพ "รออัปโหลด" ในหน้าเดียวกัน (02 §5.3 ส่งไฟล์ผ่านที่อยู่หน้าไม่ได้)
// เสร็จแล้วพาไปหน้าสรุปสภาพ "ยังไม่สรุป" (สร้างเอกสารกับสรุปแยกกัน · 02 §7 ข้อ 1)
import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type DragEvent } from "react";
import { errorCode } from "@/shared/api/client";
import { useAuth } from "@/shared/auth/AuthProvider";
import { whenShort } from "@/shared/format";
import { Button, ButtonLink } from "@/shared/ui/Button";
import { Icon } from "@/shared/ui/Icon";
import { Mark } from "@/shared/ui/Mark";
import { FieldError } from "@/shared/ui/Notice";
import { BIG_BLUE, BigIcon } from "@/shared/ui/StatusBox";
import {
  createFromPdf, createFromText, docKeys, MAX_PDF_BYTES, MAX_TEXT_CHARS, useDocumentList, type DocCreated,
} from "./api";
import { FileBadge, StatusChips } from "./labels";
import { StickerIcon, type StickerName } from "./StickerIcon";
import { uploadErrorView } from "./uploadErrors";
import { UploadDone, UploadFailed, UploadRunning, type UploadKind } from "./UploadWait";

type Job =
  | { phase: "run"; kind: UploadKind; name: string; startedAt: number; finished: boolean }
  | { phase: "done"; created: DocCreated }
  | { phase: "error"; kind: UploadKind; name: string; error: unknown; run: () => Promise<DocCreated> };

// เหตุที่กด "ลองอีกครั้ง" แล้วอาจหาย (เน็ต · ฐานข้อมูล · เซิร์ฟเวอร์) · เหตุอื่นต้องเปลี่ยนไฟล์/ข้อความก่อน
const RETRYABLE = new Set(["network", "save_failed", "db_unavailable"]);

// สติกเกอร์ 4 เครื่องมือ: เด้งเข้ามาทีละอันครั้งเดียวตอนเปิดหน้า เอียงไม่เท่ากัน (--r) ช้ากว่ากันทีละนิด
// เด้งเข้าครบแล้วลอยขึ้นลงเบา ๆ ตลอด (float = รอบไม่เท่ากัน ใบจึงไม่ขึ้นลงพร้อมกัน) · ไอคอนผลัดกันเล่นอยู่ใน StickerIcon
// tone = พื้น + ขอบ + เงา (สีเข้มของเครื่องมือ) · edge = ขอบกล่องไอคอนขาว
const STICKERS: { icon: StickerName; label: string; tone: string; edge: string; motion: string; float: string }[] = [
  { icon: "sum", label: "สรุป", tone: "bg-sun border-sun-dk shadow-sun-dk", edge: "border-sun-dk", motion: "[--r:-4deg] [animation-delay:.5s]", float: "[animation-duration:3.6s] [animation-delay:1.1s]" },
  { icon: "quiz", label: "ข้อสอบ", tone: "bg-pink border-pink-dk shadow-pink-dk", edge: "border-pink-dk", motion: "[--r:3deg] [animation-delay:.62s]", float: "[animation-duration:4.3s] [animation-delay:1.7s]" },
  { icon: "qa", label: "ถาม-ตอบ", tone: "bg-sky border-sky-dk shadow-sky-dk", edge: "border-sky-dk", motion: "[--r:2deg] [animation-delay:.74s]", float: "[animation-duration:4s] [animation-delay:2.3s]" },
  { icon: "note", label: "โน้ต", tone: "bg-mint border-mint-dk shadow-mint-dk", edge: "border-mint-dk", motion: "[--r:-3deg] [animation-delay:.86s]", float: "[animation-duration:4.7s] [animation-delay:1.4s]" },
];

// สติกเกอร์: จอปกติเป็นก้อนสูง ไอคอนบนคำล่าง · จอแคบ/ซูม 150% เป็นแถวเตี้ย ไอคอน+คำบรรทัดเดียว ให้กล่องอัปโหลดขึ้นมาใกล้จอแรก
// เอาเมาส์ชี้ (ชี้ที่ช่องนอกซึ่งอยู่นิ่ง กันสั่นตรงขอบ): หมุนกลับมาตั้งตรง + ยกขึ้น · เอาเมาส์ออกแล้วเอียงกลับ · ระหว่างชี้หยุดลอย
const STK =
  "h-full transition-[rotate,translate,box-shadow] duration-300 ease-[cubic-bezier(.3,1.6,.5,1)] " +
  "motion-safe:group-hover:[rotate:calc(var(--r)*-1)] motion-safe:group-hover:-translate-y-1.5 motion-safe:group-hover:shadow-edge-8 " +
  "grid gap-2 justify-items-start p-4 border-[2.5px] rounded-3xl shadow-edge-6 font-head font-medium text-lg " +
  "opacity-0 [transform:rotate(var(--r))] animate-stick " +
  "max-md:grid-cols-[auto_1fr] max-md:items-center max-md:px-2.5 max-md:py-2 max-md:text-[.95rem] max-md:rounded-xl max-md:shadow-edge-4";

// สลับ ไฟล์ PDF / พิมพ์เอง
const SEG = "inline-flex gap-2.5 mb-4";
// สลับแล้วเนื้อหาเลื่อนเข้ามาจากฝั่งของปุ่มที่กด (แบบเดียวกับหน้าเข้าสู่ระบบ)
const ENTER: Record<UploadKind, string> = { pdf: "animate-enter-left", text: "animate-enter-right" };

// เอกสารล่าสุด: เลื่อนขึ้นมาทีละแถว
const ROW_DELAY = ["[animation-delay:.08s]", "[animation-delay:.16s]", "[animation-delay:.24s]"];

const sleep = (ms: number) => new Promise((r) => window.setTimeout(r, ms));
const isPdfName = (name: string) => /\.pdf$/i.test(name.trim());

export function HomeScreen() {
  const { session, askLogin } = useAuth();
  const router = useRouter();
  const qc = useQueryClient();

  const [mode, setMode] = useState<UploadKind>("pdf");
  const [switched, setSwitched] = useState(false); // เคยกดสลับแล้ว (เปิดหน้าครั้งแรกไม่ต้องเลื่อนข้าง)
  const [text, setText] = useState("");
  const [over, setOver] = useState(false);
  const [pickError, setPickError] = useState<string | null>(null);
  const [job, setJob] = useState<Job | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  // หน้ายังเปิดอยู่ไหม (ออกจากหน้าระหว่างรอ = ไม่ต้องพาไปไหนต่อ)
  // ต้องตั้ง true ใน effect ด้วย เพราะโหมด dev ของ React จำลองถอด-ใส่หน้า 1 รอบ
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; };
  }, []);

  const start = async (kind: UploadKind, name: string, run: () => Promise<DocCreated>) => {
    const startedAt = Date.now();
    setJob({ phase: "run", kind, name, startedAt, finished: false });
    window.scrollTo({ top: 0 }); // หน้ารอเริ่มจากบนสุด (กดปุ่มตอนเลื่อนลงมาแล้ว หัวข้อจะหลุดจอ)
    try {
      const created = await run();
      void qc.invalidateQueries({ queryKey: docKeys.list });
      if (!alive.current) return;
      setJob({ phase: "run", kind, name, startedAt, finished: true }); // ติ๊กครบทุกขั้น
      await sleep(700);
      if (!alive.current) return;
      setJob({ phase: "done", created });
      await sleep(1800);
      if (alive.current) router.push(`/docs/${created.docId}/summary`);
    } catch (error) {
      if (alive.current) setJob({ phase: "error", kind, name, error, run });
    }
  };

  const switchTo = (m: UploadKind) => {
    if (m === mode) return;
    setSwitched(true);
    setMode(m);
  };

  // ---------- PDF
  const takeFile = (file: File | undefined | null) => {
    if (!file) return;
    if (!session) return askLogin("create");
    if (!isPdfName(file.name)) return setPickError("เลือกได้เฉพาะไฟล์ PDF");
    if (file.size > MAX_PDF_BYTES) return setPickError("ไฟล์ใหญ่เกิน 50 MB");
    setPickError(null);
    void start("pdf", file.name, () => createFromPdf(file));
  };

  const choose = () => {
    if (!session) return askLogin("create");
    fileInput.current?.click();
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    takeFile(e.dataTransfer.files?.[0]);
  };

  // ---------- พิมพ์เอง
  const tooLong = text.length > MAX_TEXT_CHARS;
  const createText = () => {
    if (!session) return askLogin("create");
    if (!text.trim() || tooLong) return;
    void start("text", "ข้อความที่พิมพ์", () => createFromText(text));
  };

  // ---------- สภาพรออัปโหลด / เสร็จ / พัง (แทนทั้งหน้า)
  if (job?.phase === "run") {
    return <UploadRunning kind={job.kind} name={job.name} startedAt={job.startedAt} finished={job.finished} />;
  }
  if (job?.phase === "done") {
    return <UploadDone docId={job.created.docId} topicCount={job.created.topicCount} />;
  }
  if (job?.phase === "error") {
    const view = uploadErrorView(job.error, job.kind, job.name);
    const again = RETRYABLE.has(errorCode(job.error)) || errorCode(job.error).startsWith("http_5");
    const back = () => { setMode(job.kind); setJob(null); };
    return (
      <UploadFailed
        {...view}
        actions={<>
          {again && (
            <Button tone="blue" onClick={() => void start(job.kind, job.name, job.run)}>
              <Icon name="retry" />ลองอีกครั้ง
            </Button>
          )}
          <Button tone={again ? "plain" : "blue"} onClick={back}>{job.kind === "pdf" ? "เลือกไฟล์ใหม่" : "แก้ข้อความ"}</Button>
          <ButtonLink href="/docs">ไปเอกสารของฉัน</ButtonLink>
        </>}
      />
    );
  }

  return (
    <main className="overflow-x-clip">
      <section className="wrap max-w-hero grid grid-cols-[1fr_300px] gap-10 items-center pt-14 max-md:grid-cols-1 max-md:gap-6 max-md:pt-8">
        <div>
          <h1 className="animate-enter-up text-[2.9rem] leading-tight max-w-[15ch] max-md:text-[2.3rem]">อัปโหลดชีท แล้วได้ทั้ง<Mark delay={400}>สรุป</Mark>และ<Mark color="pink" delay={660}>ข้อสอบ</Mark></h1>
          <p className="animate-enter-up [animation-delay:.12s] mt-4.5 text-xl max-w-[44ch] text-ink2">ใช้ไฟล์ PDF หรือพิมพ์เนื้อหาเองก็ได้ EduGen แบ่งเนื้อหาเป็นเรื่อง สรุปพร้อมเลขหน้า ออกข้อสอบ และตอบคำถามจากเอกสารของคุณ</p>
        </div>
        <div className="grid grid-cols-2 gap-x-4 gap-y-5.5 max-md:grid-cols-4 max-md:gap-2.5 max-sm:grid-cols-2 max-sm:gap-y-4" aria-hidden="true">
          {STICKERS.map((k) => (
            <div key={k.icon} className="group cursor-default">
              <div className={`h-full animate-float group-hover:[animation-play-state:paused] ${k.float}`}>
                <div className={`${STK} ${k.tone} ${k.motion}`}>
                  <span className={`size-11 rounded-lg grid place-items-center bg-white border-2 max-md:size-8.5 max-md:rounded-sm ${k.edge}`}>
                    <StickerIcon name={k.icon} />
                  </span>
                  {k.label}
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="animate-enter-up [animation-delay:.24s] max-w-hero mx-auto mt-11 px-7 max-md:mt-8 max-md:px-4.5" aria-label="สร้างเอกสารใหม่">
        <div className={SEG} role="tablist" aria-label="วิธีใส่เนื้อหา">
          <Button size="sm" role="tab" aria-selected={mode === "pdf"} onClick={() => switchTo("pdf")}><Icon name="file" />ไฟล์ PDF</Button>
          <Button size="sm" role="tab" aria-selected={mode === "text"} onClick={() => switchTo("text")}><Icon name="type" />พิมพ์เอง</Button>
        </div>

        <div key={mode} className={switched ? ENTER[mode] : undefined}>
        {mode === "pdf" ? (
          <div
            className={
              "grid grid-cols-[auto_1fr_auto] gap-7 items-center px-9 py-8.5 border-3 rounded-5xl transition-[scale,background-color,border-color] duration-300 ease-[cubic-bezier(.3,1.6,.5,1)] " +
              "max-md:grid-cols-1 max-md:justify-items-start max-md:p-6.5 " +
              (over ? "bg-blue-tint border-blue border-solid motion-safe:scale-[1.015]" : "border-dashed border-line")
            }
            onDragOver={(e) => { e.preventDefault(); if (!over) setOver(true); }}
            onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false); }}
            onDrop={onDrop}
          >
            {/* ลากไฟล์มาเหนือกล่อง: กล่องขยายนิดหนึ่ง ลูกศรเด้งขึ้น */}
            <BigIcon icon="upload" className={`${BIG_BLUE} [&>svg]:transition-[translate] [&>svg]:duration-300 [&>svg]:ease-[cubic-bezier(.3,2.2,.5,1)]${over ? " motion-safe:[&>svg]:-translate-y-2" : ""}`} />
            <div>
              <b className="block font-head font-medium text-[1.35rem]">ลากไฟล์ PDF มาวางตรงนี้</b>
              <p className="text-ink2">อ่านทั้งข้อความและรูปในไฟล์</p>
              {pickError && <FieldError className="mt-2">{pickError}</FieldError>}
            </div>
            <Button tone="blue" size="lg" onClick={choose}>เลือกไฟล์ PDF</Button>
            <input
              ref={fileInput}
              type="file"
              accept="application/pdf,.pdf"
              hidden
              onChange={(e) => { takeFile(e.target.files?.[0]); e.target.value = ""; }}
            />
          </div>
        ) : (
          <div className="grid gap-3 p-6.5 border-3 border-line rounded-5xl">
            <label htmlFor="doctext"><b className="font-head font-medium text-[1.2rem]">พิมพ์หรือวางเนื้อหา</b></label>
            <textarea
              id="doctext" rows={7}
              className="w-full bg-white px-4 py-3.5 border-2 border-line rounded-xl text-md leading-[1.7] resize-y focus:border-blue focus:outline-3 focus:outline-blue-tint focus:outline-offset-0" value={text} placeholder="เช่น เนื้อหาบทเรียนที่จดมาจากห้องเรียน"
              onChange={(e) => setText(e.target.value)} aria-describedby="doctext-note" />
            {tooLong && (
              <FieldError>ข้อความยาวเกิน 750,000 ตัวอักษร (ตอนนี้ {text.length.toLocaleString("th-TH")} ตัวอักษร)</FieldError>
            )}
            <div className="flex flex-wrap justify-between items-center gap-4">
              <p className="text-ink2" id="doctext-note">นับเป็นเอกสาร 1 ชิ้น สร้างแล้วแก้เนื้อหาไม่ได้</p>
              <Button tone="blue" size="lg" disabled={!text.trim() || tooLong} onClick={createText}>สร้างเอกสาร</Button>
            </div>
          </div>
        )}
        </div>
      </section>

      {session ? <RecentDocs /> : <div className="h-20" />}
    </main>
  );
}

/** เอกสารล่าสุด 3 ชิ้น · ยังไม่มี / โหลดไม่ได้ = ซ่อนทั้งส่วน (หน้าเอกสารของฉันมีสภาพพังเต็ม) */
function RecentDocs() {
  const list = useDocumentList(true);
  const all = list.data?.pages.flatMap((p) => p.items) ?? [];
  const items = all.slice(0, 3);
  const more = all.length > items.length || list.hasNextPage;
  if (!items.length) return <div className="h-20" />;
  return (
    <section className="wrap max-w-hero mt-14 pb-20" aria-labelledby="recent-h">
      <div className="animate-enter-up flex items-baseline justify-between gap-4 mb-2">
        <h2 id="recent-h">เอกสารล่าสุด</h2>
        <Link className="font-medium underline underline-offset-4" href="/docs">ดูทั้งหมด</Link>
      </div>
      <ul>
        {items.map((d, i) => {
          const when = whenShort(d.updatedAt);
          const glue = /^(วันนี้|เมื่อวาน)/.test(when) ? "" : " ";
          return (
            <li key={d.docId} className={`animate-enter-up ${ROW_DELAY[i]}`}>
              <Link
                className="grid grid-cols-[56px_1fr_auto] gap-4 items-center px-2 py-3.5 border-b-2 border-soft rounded-md hover:bg-wash"
                href={`/docs/${d.docId}/summary`}
              >
                <FileBadge type={d.sourceType} />
                <span>
                  <b className="block font-head font-medium text-lg [overflow-wrap:anywhere]">{d.fileName}</b>
                  <small className="text-ink2 text-sm">{d.sourceType === "pdf" ? `${d.pageCount} หน้า` : "พิมพ์เอง"} ใช้ล่าสุด{glue}{when}</small>
                </span>
                <span className="flex flex-wrap gap-2 justify-end max-md:hidden"><StatusChips doc={d} /></span>
              </Link>
            </li>
          );
        })}
      </ul>
      {/* มีมากกว่าที่โชว์: ปุ่มท้ายรายการ กันเข้าใจว่ามีแค่ 3 ชิ้น · ยังโหลดไม่หมด (ทีละ 30) = ไม่รู้จำนวนจริง จึงไม่บอกเลข */}
      {more && (
        <div className="animate-enter-up [animation-delay:.32s] flex justify-center mt-5.5">
          <ButtonLink href="/docs">{list.hasNextPage ? "ดูทั้งหมด" : `ดูทั้งหมด ${all.length} เอกสาร`}</ButtonLink>
        </div>
      )}
    </section>
  );
}
