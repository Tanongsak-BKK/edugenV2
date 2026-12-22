// ชิ้นที่หน้าชุด (SetScreen) และหน้าทำข้อสอบจากชุด (SetQuizScreen) ใช้ร่วมกัน: โครงหน้า · กำลังโหลด · โหลดไม่ได้
import Link from "next/link";
import type { ReactNode } from "react";
import { errorCode } from "@/shared/api/client";
import { errorText } from "@/shared/api/errors";
import { Button, ButtonLink } from "@/shared/ui/Button";
import { Icon } from "@/shared/ui/Icon";
import { Skeleton } from "@/shared/ui/Skeleton";
import { EmptyState, ErrorState } from "@/shared/ui/StatusBox";

/** โครงหน้า + ลิงก์ย้อนกลับบนสุด */
export function SetShell({ backHref, backLabel, children }: { backHref: string; backLabel: string; children: ReactNode }) {
  return (
    <main className="pt-5.5 pb-30 overflow-x-clip">
      <div className="wrap max-w-page grid gap-5.5">
        <div className="pt-4">
          <Link className="inline-flex items-center gap-1 justify-self-start py-1 pr-2 font-medium hover:underline hover:underline-offset-4" href={backHref}>
            <Icon name="back" size={20} />{backLabel}
          </Link>
        </div>
        {children}
      </div>
    </main>
  );
}

export function SetLoading() {
  return (
    <div className="grid gap-3" aria-busy="true" aria-label="กำลังโหลดชุดข้อสอบ">
      <Skeleton height={44} width="55%" />
      <Skeleton height={24} width="30%" />
      {[0, 1, 2].map((i) => <Skeleton key={i} height={150} className="mt-4" />)}
    </div>
  );
}

/** ไม่พบชุด (ถูกลบ / ไม่ใช่ของบัญชีนี้) หรือดึงมาไม่สำเร็จ + ลองใหม่ */
export function SetLoadError({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  if (errorCode(error) === "set_not_found") {
    return (
      <EmptyState tint="plain" icon="find" title="ไม่พบชุดข้อสอบนี้" headingLevel={1}
        action={<ButtonLink tone="blue" href="/bank">ไปคลังข้อสอบ</ButtonLink>}>
        <p>ชุดนี้อาจถูกลบไปแล้ว หรือลิงก์นี้ไม่ใช่ชุดของบัญชีที่เข้าสู่ระบบอยู่</p>
      </EmptyState>
    );
  }
  return (
    <ErrorState tag="โหลดชุดข้อสอบไม่สำเร็จ" title="เปิดชุดข้อสอบนี้ไม่ได้ตอนนี้" headingLevel={1}
      actions={<Button tone="blue" onClick={onRetry}><Icon name="retry" />ลองใหม่</Button>}>
      <p>ข้อสอบในชุดยังอยู่ครบ แค่ดึงมาไม่สำเร็จ · {errorText(error)}</p>
    </ErrorState>
  );
}
