"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { SupplyContractDetails } from "@jhtechsaas/shared";
import { issueSupplyContractAction, saveSupplyContractAction } from "@/lib/supply-contracts/actions";
import { reloadContractFromQuoteAction } from "@/lib/supply-contracts/reload-action";
import { mergeQuoteReload } from "@/lib/supply-contracts/form";
import type { SupplyContractFormData } from "@/lib/supply-contracts/queries";
import { AmountSection } from "./contract/AmountSection";
import { BuyerSection } from "./contract/BuyerSection";
import { ContractPdfButton } from "./contract/ContractPdfButton";
import { ContractVersionList } from "./contract/ContractVersionList";
import { ItemsSection } from "./contract/ItemsSection";
import { NotesStaffSection } from "./contract/NotesStaffSection";
import { useContractPdfReady } from "./contract/useContractPdfReady";
import { PaymentsSection } from "./contract/PaymentsSection";

// 상품공급계약서 작성 폼 — 상태·저장 흐름만 담당(검증·변환은 lib/supply-contracts, 섹션은 contract/).
// 발행본은 잠금, [수정(새 버전)]으로 풀어 저장하면 RPC가 다음 버전 draft를 만든다.
export function SupplyContractForm({ applicationId, data }: { applicationId: string; data: SupplyContractFormData }) {
  const router = useRouter();
  const [details, setDetails] = useState<SupplyContractDetails>(data.details);
  const [editing, setEditing] = useState(false);
  const [truncated, setTruncated] = useState(data.truncated);
  const [reloadQuoteId, setReloadQuoteId] = useState<string | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const isIssued = data.status === "issued";
  const locked = isIssued && !editing;
  const latestIssued = data.versions.find((v) => v.status === "issued");

  const pdf = useContractPdfReady(latestIssued?.id ?? null, latestIssued?.pdfReady ?? false);

  const patch = (p: Partial<SupplyContractDetails>) => setDetails((d) => ({ ...d, ...p }));

  async function save(): Promise<string | null> {
    const res = await saveSupplyContractAction(applicationId, details, reloadQuoteId);
    if ("error" in res) {
      setError(res.error);
      return null;
    }
    return res.id;
  }

  function onSaveDraft() {
    setError(null);
    setNotice(null);
    startTransition(async () => {
      const id = await save();
      if (!id) return;
      // 발행본에서 새 버전을 만든 경우 → 서버 상태(새 draft 버전)로 폼을 다시 연다.
      if (isIssued) router.refresh();
      else setNotice("임시저장되었습니다.");
    });
  }

  function onIssue() {
    setError(null);
    setNotice(null);
    startTransition(async () => {
      const id = await save();
      if (!id) return;
      const res = await issueSupplyContractAction(applicationId, id);
      if (res?.error) {
        setError(res.error);
        return;
      }
      router.refresh();
    });
  }

  function onReload() {
    if (!window.confirm("견적 기준으로 품목·금액·납품예정일을 다시 채웁니다. 현재 입력한 해당 값은 사라집니다. 계속할까요?")) return;
    setError(null);
    startTransition(async () => {
      const res = await reloadContractFromQuoteAction(applicationId);
      if ("error" in res) {
        setError(res.error);
        return;
      }
      setDetails((d) => mergeQuoteReload(d, res.details));
      setTruncated(res.truncated);
      setReloadQuoteId(res.quoteId);
      setNotice("견적 내용을 불러왔습니다. 저장해야 반영됩니다.");
    });
  }

  return (
    <div className="flex flex-col gap-6">
      {isIssued && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-accent-ring/40 bg-mint px-4 py-3 text-small text-accent-2" data-testid="contract-issued-banner">
          <span>
            발행됨 (V{data.version}){data.seqNo ? ` · ${data.seqNo}` : ""}. {editing ? "수정 중 — 저장하면 새 버전이 만들어집니다." : "발행본은 잠겨 있습니다."}
          </span>
          <span className="flex items-center gap-2">
            {latestIssued && <ContractPdfButton applicationId={applicationId} contractId={latestIssued.id} ready={pdf.ready} timedOut={pdf.timedOut} />}
            {!editing && (
              <button type="button" onClick={() => setEditing(true)} className="rounded-full border border-accent px-5 py-2 text-small font-semibold text-accent hover:bg-surface" data-testid="contract-edit">
                수정(새 버전)
              </button>
            )}
          </span>
        </div>
      )}
      {data.quoteChangedSinceContract && !locked && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface-2 px-4 py-3 text-small text-text" data-testid="contract-quote-changed">
          <span>견적이 다시 발행되어 계약서와 다릅니다.</span>
          <button type="button" onClick={onReload} disabled={pending} className="rounded-full border border-accent px-4 py-1.5 text-small font-semibold text-accent hover:bg-mint disabled:opacity-50">
            견적에서 다시 불러오기
          </button>
        </div>
      )}
      {truncated && <div className="rounded-xl border border-border bg-surface-2 px-4 py-3 text-small text-text" data-testid="contract-truncated">견적 옵션이 많아 6줄까지만 채웠습니다. 내용을 확인하세요.</div>}
      {error && <div className="rounded-xl border border-coral/40 bg-coral-soft px-4 py-3 text-small text-coral-text" role="alert">{error}</div>}
      {notice && <div className="rounded-xl border border-accent-ring/40 bg-mint px-4 py-3 text-small text-accent-2" data-testid="contract-feedback">{notice}</div>}

      <fieldset disabled={locked || pending} className="flex min-w-0 flex-col gap-6 border-0 p-0">
        <BuyerSection buyer={details.buyer} onChange={(p) => patch({ buyer: { ...details.buyer, ...p } })} />
        <AmountSection amount={details.amount} onChange={(amount) => patch({ amount })} />
        <ItemsSection items={details.items} onChange={(items) => patch({ items })} />
        <PaymentsSection details={details} onChange={(payments) => patch({ payments })} />
        <NotesStaffSection details={details} onChange={patch} />
      </fieldset>

      {!locked && (
        <div className="flex flex-wrap items-center gap-2 border-t border-border pt-4">
          <button type="button" onClick={onSaveDraft} disabled={pending} data-testid="contract-save" className="rounded-full border border-accent px-6 py-2 text-small font-semibold text-accent hover:bg-mint disabled:opacity-50">
            {isIssued ? "새 버전으로 저장" : "임시저장"}
          </button>
          {!isIssued && (
            <button type="button" onClick={onIssue} disabled={pending} data-testid="contract-issue" className="rounded-full bg-accent px-6 py-2 text-small font-semibold text-white disabled:opacity-50">
              발행 + PDF 생성
            </button>
          )}
        </div>
      )}

      <ContractVersionList
        applicationId={applicationId}
        versions={data.versions}
        latestIssuedId={latestIssued?.id ?? null}
        latestReady={pdf.ready}
        latestTimedOut={pdf.timedOut}
      />
    </div>
  );
}
