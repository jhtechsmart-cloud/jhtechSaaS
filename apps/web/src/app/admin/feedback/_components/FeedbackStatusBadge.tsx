import { FEEDBACK_STATUS_LABEL, type FeedbackStatus } from "@jhtechsaas/shared";

// 수정요청 상태 배지 — 접수(코랄=처리 필요)·처리 중(파랑)·처리 완료(민트). DESIGN.md 배지 3톤 체계.
const TONE: Record<FeedbackStatus, string> = {
  open: "bg-danger/10 text-danger",
  in_progress: "bg-info-soft text-info",
  done: "bg-active/10 text-active",
};

export function FeedbackStatusBadge({ status }: { status: FeedbackStatus }) {
  return (
    <span
      data-testid="feedback-status"
      className={`inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-micro font-medium ${TONE[status]}`}
    >
      {FEEDBACK_STATUS_LABEL[status]}
    </span>
  );
}
