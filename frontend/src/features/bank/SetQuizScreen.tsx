"use client";
// ทำข้อสอบจากชุดในคลัง /bank/[setId]/quiz (06-bank-quiz)
// - โหลดข้อล่าสุดทุกครั้งที่เริ่มทำ → ทำทีละข้อ (QuestionStepper ตัวเดียวกับข้อสอบของเอกสาร) → ส่ง → คะแนน + เฉลย
// - คำตอบที่เลือกอยู่บนจอเท่านั้น ออกก่อนส่ง = หาย · หลังบ้านจำแค่คะแนนครั้งล่าสุด (set.lastAttempt)
// - ข้อในชุดเปลี่ยนระหว่างทำ (แก้จากอีกแท็บ) = ยังไม่คิดคะแนน ให้โหลดชุดล่าสุดแล้วเริ่มใหม่
// - สภาพ: กำลังโหลด · ไม่พบชุด · พัง + ลองใหม่ · ชุดว่าง · กำลังทำ · ส่งไม่สำเร็จ (คำตอบยังอยู่) · ผล
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useParams } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { errorCode } from "@/shared/api/client";
import { errorText } from "@/shared/api/errors";
import { Button, BTN_ROW, ButtonLink } from "@/shared/ui/Button";
import { Icon } from "@/shared/ui/Icon";
import { FieldError } from "@/shared/ui/Notice";
import { EmptyState } from "@/shared/ui/StatusBox";
import { QuestionChips } from "@/features/quiz/parts";
import { QuestionStepper } from "@/features/quiz/QuestionStepper";
import { ReviewList, ScoreBox } from "@/features/quiz/QuizReview";
import { bankKeys, submitAttempt, useSetQuiz, type BankQuestion, type SetDetail } from "./api";
import { SetLoadError, SetLoading, SetShell } from "./parts";

type Answers = Record<string, string>;

const KEPT = "คำตอบที่เลือกไว้ยังอยู่ กดส่งใหม่ได้";
const SUBMIT_ERROR: Record<string, string> = {
  network: `เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ ${KEPT}`,
  server: `เซิร์ฟเวอร์ขัดข้อง ${KEPT}`,
  save_failed: `บันทึกคะแนนไม่สำเร็จ ${KEPT}`,
  list_failed: `ตรวจคำตอบไม่สำเร็จ ${KEPT}`,
  set_not_found: "ไม่พบชุดนี้แล้ว อาจถูกลบไประหว่างที่ทำ",
};

/** ส่งไม่ได้เพราะข้อในชุดไม่ใช่ชุดเดิมแล้ว: เพิ่ม/ลบข้อ · ลบจนหมด · แก้จนตัวเลือกที่ตอบไม่มีแล้ว */
const CHANGED = ["set_changed", "set_empty", "bad_answer"];

/** ข้อในคลังใช้ชื่อ qId แต่ชิ้นของหน้าข้อสอบใช้ qid → แปลงที่นี่ที่เดียว */
const withAnswers = (items: BankQuestion[], answers: Answers) =>
  items.map((q) => ({ ...q, qid: q.qId, userAnswer: answers[q.qId] ?? null }));

export function SetQuizScreen() {
  const { setId } = useParams<{ setId: string }>();
  // ทำอีกครั้ง / โหลดชุดล่าสุด = รอบใหม่ โหลดข้อใหม่และล้างคำตอบ
  const [round, setRound] = useState(1);
  const quiz = useSetQuiz(setId, round);
  const again = () => { setRound((r) => r + 1); window.scrollTo({ top: 0 }); };

  const title = quiz.data?.set.title;
  useEffect(() => {
    if (title) document.title = `ทำข้อสอบ ${title} | คลังข้อสอบ | EduGen`;
  }, [title]);

  let body: ReactNode;
  if (quiz.isPending) body = <SetLoading />;
  else if (quiz.isError) body = <SetLoadError error={quiz.error} onRetry={() => void quiz.refetch()} />;
  else if (quiz.data.items.length === 0) {
    body = (
      <EmptyState tint="plain" icon="save" title="ชุดนี้ยังไม่มีข้อสอบ" headingLevel={1}
        action={<ButtonLink tone="blue" href={`/bank/${setId}`}>กลับไปหน้าชุด</ButtonLink>}>
        <p>เพิ่มข้อสอบลงชุดนี้ก่อน แล้วค่อยกลับมาทำ</p>
      </EmptyState>
    );
  } else body = <Round key={round} detail={quiz.data} onAgain={again} />;

  return <SetShell backHref={`/bank/${setId}`} backLabel="กลับไปหน้าชุด">{body}</SetShell>;
}

/** 1 รอบ: ทำ → ส่ง → ผล */
function Round({ detail, onAgain }: { detail: SetDetail; onAgain: () => void }) {
  const { set, items } = detail;
  const qc = useQueryClient();
  const [answers, setAnswers] = useState<Answers>({});

  const send = useMutation({
    mutationFn: (a: Answers) => submitAttempt(set.setId, a),
    onSuccess: (d) => {
      qc.setQueryData(bankKeys.one(set.setId), d);
      void qc.invalidateQueries({ queryKey: bankKeys.sets });
      window.scrollTo({ top: 0 });
    },
    onError: (err) => {
      // ที่จำไว้ของหน้าชุด / หน้าคลังเก่าแล้ว
      if ([...CHANGED, "set_not_found"].includes(errorCode(err))) void qc.invalidateQueries({ queryKey: bankKeys.all });
    },
  });

  const heading = <h1 className="text-3xl [overflow-wrap:anywhere]">{set.title}</h1>;

  if (send.isSuccess) {
    // ใช้ข้อที่หลังบ้านส่งกลับ (ฉบับที่ใช้ตรวจ) กับคำตอบที่ส่งไปจริง
    const graded = withAnswers(send.data.items, send.variables);
    const result = send.data.set.lastAttempt;
    return (
      <>
        {heading}
        <ScoreBox title="ผลครั้งนี้" score={result?.score ?? 0} total={result?.total ?? graded.length} questions={graded} animate />
        <div className={BTN_ROW}>
          <Button tone="pink" onClick={onAgain}><Icon name="retry" />ทำอีกครั้ง</Button>
          <ButtonLink href={`/bank/${set.setId}`}>กลับไปหน้าชุด</ButtonLink>
        </div>
        <section className="mt-3">
          <h2 className="mb-2.5">เฉลยทีละข้อ</h2>
          <ReviewList questions={graded} foot={(q) => <QuestionChips q={q} />} />
        </section>
      </>
    );
  }

  return (
    <>
      {heading}
      <div className="grid gap-4.5">
        <QuestionStepper
          questions={withAnswers(items, answers)}
          sub="ถ้าออกจากหน้านี้ก่อนส่ง คำตอบที่เลือกไว้จะหาย"
          tags={(q) => <QuestionChips q={q} />}
          onChoose={(qId, ans) => setAnswers((a) => ({ ...a, [qId]: ans }))}
          submitting={send.isPending}
          submitError={send.isError ? <SubmitError error={send.error} onReload={onAgain} /> : null}
          onSubmit={() => send.mutate(answers)}
        />
      </div>
    </>
  );
}

function SubmitError({ error, onReload }: { error: unknown; onReload: () => void }) {
  if (!CHANGED.includes(errorCode(error))) return <FieldError>{errorText(error, SUBMIT_ERROR)}</FieldError>;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <FieldError>ข้อในชุดนี้เปลี่ยนไประหว่างที่ทำ ยังไม่ได้คิดคะแนน ต้องเริ่มทำใหม่</FieldError>
      <Button onClick={onReload}><Icon name="retry" />โหลดชุดล่าสุด</Button>
    </div>
  );
}
