"use client";
import { useEffect, useRef, useState } from "react";
import { isSupplyContractPdfReady } from "@/lib/supply-contracts/actions";

// 계약서 PDF 버튼 — 발행 직후엔 워커가 아직 PDF를 안 만들었다. 준비될 때까지 폴링(2.5s, 최대 ~60초).
// 링크는 클릭 시점에 서명URL을 발급하는 라우트(`?v=<계약서 id>`).
const POLL_MS = 2500;
const MAX_ATTEMPTS = 24;

export function ContractPdfButton({ applicationId, contractId, initialReady }: { applicationId: string; contractId: string; initialReady: boolean }) {
  const [ready, setReady] = useState(initialReady);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    if (ready) return;
    let attempts = 0;
    timer.current = setInterval(async () => {
      attempts += 1;
      try {
        if (await isSupplyContractPdfReady(contractId)) {
          setReady(true);
          if (timer.current) clearInterval(timer.current);
          return;
        }
      } catch {
        // 순단은 다음 틱에 재시도
      }
      if (attempts >= MAX_ATTEMPTS && timer.current) clearInterval(timer.current);
    }, POLL_MS);
    return () => {
      if (timer.current) clearInterval(timer.current);
    };
  }, [ready, contractId]);

  if (ready) {
    return (
      <a
        href={`/admin/applications/${applicationId}/contract/pdf?v=${contractId}`}
        target="_blank"
        rel="noopener noreferrer"
        className="rounded-full bg-accent px-5 py-2 text-small font-semibold text-white"
        data-testid="contract-pdf-link"
      >
        계약서 PDF 보기
      </a>
    );
  }
  return (
    <span className="rounded-full border border-border bg-surface px-5 py-2 text-small text-muted" data-testid="contract-pdf-pending">
      PDF 생성 중…
    </span>
  );
}
