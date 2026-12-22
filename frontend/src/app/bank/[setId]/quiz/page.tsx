// /bank/[setId]/quiz  ทำข้อสอบจากชุดในคลัง (06-bank-quiz · ต้องเข้าสู่ระบบ)
import { SetQuizScreen } from "@/features/bank/SetQuizScreen";
import { RequireAuth } from "@/shared/auth/RequireAuth";

export default function SetQuizPage() {
  return (
    <RequireAuth>
      <SetQuizScreen />
    </RequireAuth>
  );
}
