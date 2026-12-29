"use client";
import { useEffect, useRef } from "react";
import type { RecipientConfirm } from "@/lib/quotes/recipient-confirm";

// 견적 발행 전 수신처 확인 팝업 — 담당자·직책이 비었을 때만 뜬다. [취소]가 기본 포커스(실수 발행 방지), ESC=취소.
export function RecipientConfirmModal({
  info,
  customerId,
  onCancel,
  onConfirm,
}: {
  info: RecipientConfirm;
  customerId: string | null; // 연결 고객이면 수정 페이지 링크
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const cancelRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    cancelRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCancel();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      prev?.focus();
    };
  }, [onCancel]);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-4" onClick={onCancel}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="견적서 수신처 확인"
        onClick={(e) => e.stopPropagation()}
        className="flex w-full max-w-lg flex-col gap-4 rounded-t-2xl bg-surface p-5 shadow-card sm:rounded-2xl"
      >
        <h2 className="text-h2 font-semibold text-text">견적서 수신처 확인</h2>
        <p className="text-body text-text">{info.message}</p>
        {/* PDF 수신처 줄과 같은 모양 — 회사명·담당자 굵게, '귀하'만 작게 */}
        <div className="rounded-md border border-border bg-surface-2 px-4 py-3 text-right" data-testid="recipient-preview">
          <span className="text-body font-bold text-text">{info.company}</span>
          {info.contact && <span className="ml-1.5 text-body font-bold text-text">{info.contact}님</span>}
          <span className="ml-1.5 text-small text-muted">귀하</span>
        </div>
        {info.linked && customerId && (
          <p className="text-small text-muted">
            담당자 정보는{" "}
            <a href={`/admin/customers/${customerId}/edit`} target="_blank" rel="noreferrer" className="text-accent underline">
              고객 관리
            </a>
            에서 추가할 수 있습니다.
          </p>
        )}
        <div className="flex justify-end gap-2">
          <button ref={cancelRef} type="button" onClick={onCancel} className="min-h-10 rounded-md border border-border px-4 text-small font-medium text-muted hover:text-text">
            취소
          </button>
          <button type="button" onClick={onConfirm} className="min-h-10 rounded-md bg-accent px-4 text-small font-semibold text-white hover:opacity-90">
            이대로 발행
          </button>
        </div>
      </div>
    </div>
  );
}
