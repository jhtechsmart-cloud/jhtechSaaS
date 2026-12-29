"use client";
import { contractTotals, suggestVat, type SupplyContractDetails } from "@jhtechsaas/shared";
import { SectionHead } from "@/components/release-form-controls";
import { MoneyField } from "./fields";

type Amount = SupplyContractDetails["amount"];

// 계약 금액 — 공급가 입력 → [VAT 10% 적용]으로 제안(직접 수정 가능). 총액·한글은 실시간.
export function AmountSection({ amount, onChange }: { amount: Amount; onChange: (a: Amount) => void }) {
  const t = contractTotals(amount);
  return (
    <section>
      <SectionHead title="계약 금액" en="AMOUNT" />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <MoneyField label="공급가" value={amount.supply} onChange={(v) => onChange({ ...amount, supply: v ?? 0 })} />
        {/* self-start: 총액 상자 높이로 격자 행이 늘어나도 VAT 칸이 아래로 밀리지 않게(공급가와 같은 높이 유지) */}
        <div className="flex items-end gap-2 self-start">
          <div className="min-w-0 flex-1">
            <MoneyField label="VAT" value={amount.vat} onChange={(v) => onChange({ ...amount, vat: v ?? 0 })} />
          </div>
          <button
            type="button"
            onClick={() => onChange({ ...amount, vat: suggestVat(amount.supply) })}
            className="shrink-0 rounded-full border border-accent px-3 py-2 text-small font-semibold text-accent hover:bg-mint"
          >
            VAT 10% 적용
          </button>
        </div>
        <div className="rounded-xl border border-border bg-surface-2 px-3 py-2">
          <div className="text-micro text-muted">총액 (공급가 + VAT)</div>
          <div className="text-body font-bold tabular-nums text-text" data-testid="contract-total">{t.total.toLocaleString("ko-KR")}</div>
          <div className="text-micro text-muted" data-testid="contract-total-korean">일금 {t.totalKorean}원</div>
        </div>
      </div>
    </section>
  );
}
