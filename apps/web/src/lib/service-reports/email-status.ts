import { displayMailStatus } from "@/lib/email/display-status";
import type { EmailStatus } from "./types";

// 현장 완료 화면용 고객 메일 상태 — 최신 '고객' 메일 기록 1건 → 표시 상태.
// 기록 없음 = 'skipped'(승인 후 사무실에서 수동 발송). sent+simulated = 'simulated'(테스트 모드, 실제 미발송).
export function toFieldEmailStatus(row: { status?: string | null; simulated?: boolean | null } | undefined): EmailStatus {
  if (!row?.status) return "skipped";
  return displayMailStatus(row.status, row.simulated) as EmailStatus;
}
