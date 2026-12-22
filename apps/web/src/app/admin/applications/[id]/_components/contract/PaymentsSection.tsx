"use client";
import { CONTRACT_LIMITS as L, PAYMENT_KEYS, PAYMENT_LABELS, contractTotals, type PaymentKey, type SupplyContractDetails } from "@jhtechsaas/shared";
import { SectionHead } from "@/components/release-form-controls";
import { paymentsMismatch, paymentsSum } from "@/lib/supply-contracts/form";
import { CellInput, MoneyField } from "./fields";

type Payments = SupplyContractDetails["payments"];

// 대금 지급 6행 표 — 합계가 총액과 다르면 경고만(저장·발행은 막지 않는다).
export function PaymentsSection({ details, onChange }: { details: SupplyContractDetails; onChange: (p: Payments) => void }) {
  const set = (k: PaymentKey, patch: Partial<Payments[PaymentKey]>) =>
    onChange({ ...details.payments, [k]: { ...details.payments[k], ...patch } });
  const mismatch = paymentsMismatch(details);
  return (
    <section>
      <SectionHead title="대금 지급" en="PAYMENT" />
      <div className="overflow-x-auto rounded-2xl border border-border">
        <table className="w-full min-w-[640px] text-small">
          <thead className="bg-surface-2 text-micro text-muted">
            <tr>
              <th className="px-3 py-2 text-left font-semibold">구분</th>
              <th className="px-3 py-2 text-left font-semibold">방법</th>
              <th className="px-3 py-2 text-right font-semibold">금액</th>
              <th className="px-3 py-2 text-left font-semibold">일자</th>
              <th className="px-3 py-2 text-left font-semibold">비고</th>
            </tr>
          </thead>
          <tbody>
            {PAYMENT_KEYS.map((k) => {
              const p = details.payments[k];
              const label = PAYMENT_LABELS[k];
              return (
                <tr key={k} className="border-t border-border">
                  <th scope="row" className="px-3 py-1.5 text-left font-medium text-text">{label}</th>
                  <td className="px-2 py-1.5"><CellInput label={`${label} 방법`} maxLength={L.payMethod} value={p.method} onChange={(v) => set(k, { method: v })} /></td>
                  <td className="px-2 py-1.5"><MoneyField hideLabel label={`${label} 금액`} value={p.amount} onChange={(v) => set(k, { amount: v })} /></td>
                  <td className="px-2 py-1.5"><CellInput type="date" label={`${label} 일자`} value={p.date ?? ""} onChange={(v) => set(k, { date: v === "" ? null : v })} /></td>
                  <td className="px-2 py-1.5"><CellInput label={`${label} 비고`} maxLength={L.payNote} value={p.note} onChange={(v) => set(k, { note: v })} /></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="mt-2 flex items-center justify-between text-small">
        {mismatch ? (
          <span className="text-coral-text" role="alert" data-testid="payments-warning">
            대금 합계가 총액과 다릅니다 (합계 {paymentsSum(details).toLocaleString("ko-KR")} / 총액 {contractTotals(details.amount).total.toLocaleString("ko-KR")})
          </span>
        ) : (
          <span />
        )}
        <span className="tabular-nums text-muted">입력 합계 {paymentsSum(details).toLocaleString("ko-KR")}</span>
      </div>
    </section>
  );
}
