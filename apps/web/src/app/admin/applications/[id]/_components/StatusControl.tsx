"use client";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { useRouter } from "next/navigation";
import { APPLICATION_STATUSES, APPLICATION_STATUS_META } from "@/lib/application-status";
import type { ApplicationStatus } from "@/lib/customers/history";
import { updateApplicationStatus } from "@/lib/applications/admin-actions";

export function StatusControl({
  id, current, hasAssignee,
}: {
  id: string;
  current: ApplicationStatus;
  hasAssignee: boolean;
}) {
  const router = useRouter();
  const [status, setStatus] = useState<ApplicationStatus>(current);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  // 담당자 미배정이면 상태 변경 불가 — 먼저 배정하도록 안내(워크플로 강제).
  if (!hasAssignee) {
    return <p className="text-small text-muted">담당자를 먼저 배정해주세요.</p>;
  }

  // 값이 바뀌어야(dirty) 변경 버튼을 스틸블루로 강조 — 평소엔 고스트(연한 테두리).
  const dirty = status !== current;

  function apply() {
    setError(null);
    startTransition(async () => {
      const res = await updateApplicationStatus(id, status);
      if ("error" in res) setError(res.error);
      else {
        // 계약완료 전환 시 보유장비 자동 등록 결과 — 상태가 바뀌면 부모가 key로 이 컴포넌트를
        // 새로 마운트하므로 로컬 state 대신 전역 토스트로 알린다.
        if (res.notice) toast[res.notice.tone](res.notice.text, { duration: 8000 });
        router.refresh();
      }
    });
  }

  return (
    <div className="flex items-center gap-2">
      <select
        value={status}
        onChange={(e) => setStatus(e.target.value as ApplicationStatus)}
        className="rounded-md border border-border bg-surface px-2.5 py-1.5 text-small text-text"
      >
        {APPLICATION_STATUSES.map((s) => (
          <option key={s} value={s}>{APPLICATION_STATUS_META[s].label}</option>
        ))}
      </select>
      <button
        onClick={apply}
        disabled={pending || !dirty}
        className={`rounded-md px-2.5 py-1.5 text-small font-medium ${
          dirty
            ? "bg-accent text-white"
            : "border border-border bg-transparent text-muted"
        }`}
      >
        {pending ? "변경 중…" : "변경"}
      </button>
      {error && <p className="text-small text-danger">{error}</p>}
    </div>
  );
}
