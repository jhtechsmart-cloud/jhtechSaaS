import type { SupplyContractVersion } from "@/lib/supply-contracts/queries";
import { ContractPdfButton } from "./ContractPdfButton";

// 버전 목록(최신순) — 발행본은 PDF 열람 링크.
export function ContractVersionList({ applicationId, versions }: { applicationId: string; versions: SupplyContractVersion[] }) {
  if (versions.length === 0) return null;
  return (
    <section data-testid="contract-versions">
      <h2 className="mb-2 text-body font-bold text-text">버전 이력</h2>
      <ul className="flex flex-col gap-1.5">
        {versions.map((v) => (
          <li key={v.id} className="flex items-center justify-between rounded-xl border border-border bg-surface px-3 py-2 text-small">
            <span className="text-text">
              <span className="font-semibold tabular-nums">V{v.version}</span>
              <span className="ml-2 text-muted">{v.status === "issued" ? "발행" : "임시저장"}</span>
            </span>
            {v.status === "issued" && <ContractPdfButton applicationId={applicationId} contractId={v.id} initialReady={v.pdfReady} />}
          </li>
        ))}
      </ul>
    </section>
  );
}
