"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { FEEDBACK_STATUS_LABEL } from "@jhtechsaas/shared";
import { replyFeedbackAction } from "@/lib/feedback/actions";
import { FEEDBACK_STATUSES, type FeedbackStatusKey } from "@/lib/feedback/logic";

// 담당자 답변 폼 — 처리 상태 + 답변. 답변 내용이 바뀌면 작성자에게 알림 메일(DB 트리거 → 워커).
export function ReplyForm({
  id,
  initialStatus,
  initialReply,
}: {
  id: string;
  initialStatus: FeedbackStatusKey;
  initialReply: string | null;
}) {
  const router = useRouter();
  const [status, setStatus] = useState<FeedbackStatusKey>(initialStatus === "open" ? "done" : initialStatus);
  const [reply, setReply] = useState(initialReply ?? "");
  const [msg, setMsg] = useState<{ tone: "ok" | "err"; text: string } | null>(null);
  const [pending, startTransition] = useTransition();

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    startTransition(async () => {
      const res = await replyFeedbackAction({ id, status, reply });
      if ("error" in res) {
        setMsg({ tone: "err", text: res.error });
        return;
      }
      const changed = reply.trim() !== (initialReply ?? "").trim() && reply.trim() !== "";
      setMsg({ tone: "ok", text: changed ? "저장했습니다. 작성자에게 답변 알림 메일이 발송됩니다." : "저장했습니다." });
      router.refresh();
    });
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-3 rounded-md border border-accent/30 bg-surface p-5">
      <h2 className="text-body font-semibold text-text">답변 · 처리 상태</h2>
      <label className="flex items-center gap-2 text-small">
        <span className="text-muted">처리 상태</span>
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value as FeedbackStatusKey)}
          className="rounded-md border border-border px-2 py-1.5 text-small"
          aria-label="처리 상태"
        >
          {FEEDBACK_STATUSES.map((s) => (
            <option key={s} value={s}>
              {FEEDBACK_STATUS_LABEL[s]}
            </option>
          ))}
        </select>
      </label>
      <textarea
        value={reply}
        onChange={(e) => setReply(e.target.value)}
        maxLength={5000}
        rows={5}
        aria-label="답변"
        placeholder="예: 수정했습니다. 새로고침 후 다시 확인해 주세요."
        className="rounded-md border border-border px-3 py-2 text-body"
      />
      {msg && <p className={`text-small ${msg.tone === "ok" ? "text-active" : "text-danger"}`}>{msg.text}</p>}
      <div className="flex justify-end">
        <button
          type="submit"
          disabled={pending}
          className="rounded-md bg-accent px-5 py-2 text-small font-medium text-white disabled:opacity-50"
        >
          {pending ? "저장 중…" : "답변 저장"}
        </button>
      </div>
    </form>
  );
}
