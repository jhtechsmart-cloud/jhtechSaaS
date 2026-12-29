"use client";
import { useEffect, useState } from "react";
import { isSupplyContractPdfReady } from "@/lib/supply-contracts/actions";

// 발행 직후엔 워커가 PDF를 아직 안 만들었다. 준비될 때까지 폴링(2.5s, 최대 ~60초) — 초과하면 timedOut.
const POLL_MS = 2500;
const MAX_ATTEMPTS = 24;

export function useContractPdfReady(contractId: string | null, initialReady: boolean): { ready: boolean; timedOut: boolean } {
  const [ready, setReady] = useState(initialReady);
  const [timedOut, setTimedOut] = useState(false);

  useEffect(() => {
    if (ready || !contractId) return;
    let attempts = 0;
    const timer = setInterval(async () => {
      attempts += 1;
      try {
        if (await isSupplyContractPdfReady(contractId)) {
          setReady(true);
          clearInterval(timer);
          return;
        }
      } catch {
        // 순단은 다음 틱에 재시도
      }
      if (attempts >= MAX_ATTEMPTS) {
        setTimedOut(true);
        clearInterval(timer);
      }
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [ready, contractId]);

  return { ready, timedOut };
}
