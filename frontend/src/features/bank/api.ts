// เรื่องคลังข้อสอบ: /bank/sets… + /export/sets… (หลังบ้าน app/bank/sets_service.py · export.py · 03 รอบ ฉ)
// - ป๊อปอัป "เก็บข้อนี้ลงชุดไหน" (แท็บข้อสอบ): listSets(check) · createSet · addFromQuiz
// - หน้าคลัง /bank: listSets · createSet · renameSet · deleteSet · ส่งออก PDF / Word
// - หน้าชุด /bank/[setId]: getSet · addManual · updateQuestion · deleteQuestion · ส่งออก PDF / Word
// - หน้าทำข้อสอบ /bank/[setId]/quiz: useSetQuiz · submitAttempt (06-bank-quiz)
// ลบชุด = ข้อในชุดหายด้วย · ลบเอกสาร ข้อในคลังไม่หาย
import { useQuery } from "@tanstack/react-query";
import { api, apiFile } from "@/shared/api/client";

export type BankSet = {
  setId: string;
  title: string;
  questionCount: number;
  /** "จาก N เอกสาร" */
  docCount: number;
  /** "เพิ่มเอง M ข้อ" */
  manualCount: number;
  createdAt: string | null;
  updatedAt: string | null;
  /** ผลทำข้อสอบจากชุดครั้งล่าสุด · null = ยังไม่เคยทำ */
  lastAttempt: { score: number; total: number; at: string } | null;
  /** มีเฉพาะตอนถามด้วย ?docId=&qid= · true = ข้อนี้อยู่ในชุดแล้ว */
  hasQuestion?: boolean | null;
};

export type BankQuestionType = "mcq" | "tf";

/** ข้อในชุด (GET /bank/sets/{setId}/questions) */
export type BankQuestion = {
  qId: string;
  type: BankQuestionType;
  question: string;
  /** ปรนัย 2–6 ตัว · ถูก/ผิด = null */
  choices: string[] | null;
  /** ปรนัย ก–ฉ · ถูก/ผิด "true" / "false" */
  answer: string;
  explain: string;
  order: number;
  /** source / applied · เพิ่มเอง = null */
  mode: string | null;
  /** เก็บจากข้อสอบของเอกสาร · null = เพิ่มเอง */
  source: { docId: string | null; fileName: string | null } | null;
  createdAt: string | null;
  updatedAt: string | null;
};

export type SetDetail = { set: BankSet; items: BankQuestion[] };

/** ข้อที่ผู้ใช้กรอกเอง (เพิ่ม / แก้) */
export type QuestionDraft = {
  type: BankQuestionType;
  question: string;
  choices: string[] | null;
  answer: string;
  explain: string;
};

// เพดานของหลังบ้าน (sets_service.py)
export const SET_TITLE_MAX = 200;
export const QUESTION_TEXT_MAX = 5000;
export const CHOICE_TEXT_MAX = 1000;
export const EXPLAIN_MAX = 5000;
export const MIN_CHOICES = 2;
export const MAX_CHOICES = 6;
export const CHOICE_LETTERS = ["ก", "ข", "ค", "ง", "จ", "ฉ"];

/** "12 ข้อ จาก 2 เอกสาร และเพิ่มเอง 1 ข้อ" (02 §5.10) */
export function countLine(s: BankSet): string {
  if (s.questionCount === 0) return "ยังไม่มีข้อสอบ";
  const parts = [`${s.questionCount} ข้อ`];
  if (s.docCount > 0) parts.push(`จาก ${s.docCount} เอกสาร`);
  if (s.manualCount > 0) parts.push(s.docCount > 0 ? `และเพิ่มเอง ${s.manualCount} ข้อ` : "เพิ่มเองทั้งหมด");
  return parts.join(" ");
}

/** "ล่าสุด 8/10" · ยังไม่เคยทำ หรือชุดว่าง = null */
export function lastScore(s: BankSet): string | null {
  if (!s.lastAttempt || s.questionCount === 0) return null;
  return `ล่าสุด ${s.lastAttempt.score}/${s.lastAttempt.total}`;
}

/** ชนิดไฟล์ที่ส่งออกได้ (07-export-word) */
export type ExportFormat = "pdf" | "docx";

const withoutExt = (name: string, format: ExportFormat) =>
  name.toLowerCase().endsWith(`.${format}`) ? name.slice(0, -format.length - 1) : name;

/** ชื่อไฟล์ที่ตั้งให้ ไม่รวมนามสกุล (หลังบ้านตั้งแบบนี้ · export.py _file_response) */
export function exportBaseName(title: string, showAnswers: boolean, format: ExportFormat): string {
  return `${withoutExt(title.trim(), format)}${showAnswers ? " (เฉลย)" : ""}`;
}

/** ชื่อที่ผู้ใช้พิมพ์เอง → ชื่อไฟล์ · ตัวที่ Windows ไม่ยอมให้ใช้กลายเป็น _ · ไม่เหลืออะไรเลย = "" */
export function typedFileName(typed: string, format: ExportFormat): string {
  const base = withoutExt(typed.trim(), format).replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_").replace(/[. ]+$/, "");
  return base && `${base}.${format}`;
}

// ---------------------------------------------------------------- คำขอ

const setPath = (setId: string) => `/bank/sets/${encodeURIComponent(setId)}`;

/** รายชื่อชุด (เรียงตามวันที่สร้าง) · ส่ง docId + qid มา = บอกว่าชุดไหนมีข้อนี้แล้ว */
export function listSets(check?: { docId: string; qid: string }): Promise<{ items: BankSet[] }> {
  const q = check ? `?docId=${encodeURIComponent(check.docId)}&qid=${encodeURIComponent(check.qid)}` : "";
  return api<{ items: BankSet[] }>(`/bank/sets${q}`);
}

export function createSet(title: string): Promise<BankSet> {
  return api<BankSet>("/bank/sets", { method: "POST", json: { title } });
}

export function renameSet(setId: string, title: string): Promise<BankSet> {
  return api<BankSet>(setPath(setId), { method: "PATCH", json: { title } });
}

export function deleteSet(setId: string): Promise<{ ok: boolean; setId: string }> {
  return api(setPath(setId), { method: "DELETE" });
}

export function getSet(setId: string): Promise<SetDetail> {
  return api<SetDetail>(`${setPath(setId)}/questions`);
}

/** เก็บข้อจากข้อสอบของเอกสาร (หลังบ้านก๊อปข้อตามที่จอแสดง) · โจทย์คล้ายข้อในชุด = duplicate 409 */
export function addFromQuiz(setId: string, src: { docId: string; qid: string }): Promise<BankQuestion> {
  return api<BankQuestion>(`${setPath(setId)}/questions`, { method: "POST", json: src });
}

/** เพิ่มข้อเอง · ผิดรูป = bad_question 400 · โจทย์คล้ายข้อในชุด = duplicate 409 */
export function addManual(setId: string, q: QuestionDraft): Promise<BankQuestion> {
  return api<BankQuestion>(`${setPath(setId)}/questions`, { method: "POST", json: q });
}

/** แก้ข้อ (ที่มา / ลำดับคงเดิม) */
export function updateQuestion(setId: string, qId: string, q: QuestionDraft): Promise<BankQuestion> {
  return api<BankQuestion>(`${setPath(setId)}/questions/${encodeURIComponent(qId)}`, { method: "PATCH", json: q });
}

export function deleteQuestion(setId: string, qId: string): Promise<{ ok: boolean; qId: string }> {
  return api(`${setPath(setId)}/questions/${encodeURIComponent(qId)}`, { method: "DELETE" });
}

/** ส่งคำตอบทั้งชุด {qId: คำตอบ} · ได้ชุด + ข้อฉบับที่ใช้ตรวจ (คะแนนอยู่ใน set.lastAttempt) · ข้อในชุดเปลี่ยน = set_changed 409 */
export function submitAttempt(setId: string, answers: Record<string, string>): Promise<SetDetail> {
  return api<SetDetail>(`${setPath(setId)}/attempts`, { method: "POST", json: { answers } });
}

/** ส่งออก PDF / Word · ชื่อไฟล์อ่านจาก filename*= ก่อน (แก้บั๊ก 1) · ชุดว่าง = set_empty 400 */
export function exportSet(setId: string, showAnswers: boolean, format: ExportFormat): Promise<{ blob: Blob; fileName: string | null }> {
  return apiFile(`/export/sets/${encodeURIComponent(setId)}`, { method: "POST", json: { showAnswers, format } });
}

// ---------------------------------------------------------------- ที่จำ + hook

// ไม่ขึ้นต้นด้วย "documents" · invalidate ["bank"] = ทุกอย่างของคลังโหลดใหม่
export const bankKeys = {
  all: ["bank"] as const,
  sets: ["bank", "sets", "all"] as const,
  setsFor: (docId: string, qid: string) => ["bank", "sets", "for", docId, qid] as const,
  one: (setId: string) => ["bank", "set", setId] as const,
};

export function useSets() {
  return useQuery({ queryKey: bankKeys.sets, queryFn: () => listSets() });
}

export function useSet(setId: string) {
  return useQuery({ queryKey: bankKeys.one(setId), queryFn: () => getSet(setId) });
}

/**
 * ข้อสำหรับทำข้อสอบ 1 รอบ: โหลดใหม่ทุกรอบ แล้วไม่โหลดซ้ำระหว่างทำ (โจทย์ไม่ขยับ)
 * key ไม่ขึ้นต้นด้วย "bank" เพื่อไม่ให้การรีเฟรชคลังมาเปลี่ยนข้อกลางคัน
 */
export function useSetQuiz(setId: string, round: number) {
  return useQuery({ queryKey: ["bankQuiz", setId, round], queryFn: () => getSet(setId), staleTime: Infinity, gcTime: 0 });
}
