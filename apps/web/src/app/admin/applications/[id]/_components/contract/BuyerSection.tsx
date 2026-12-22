"use client";
import { CONTRACT_LIMITS as L, type SupplyContractDetails } from "@jhtechsaas/shared";
import { SectionHead } from "@/components/release-form-controls";
import { Field } from "./fields";

type Buyer = SupplyContractDetails["buyer"];

// 계약자(갑) — 자동채움 후 모두 수정 가능.
export function BuyerSection({ buyer, onChange }: { buyer: Buyer; onChange: (patch: Partial<Buyer>) => void }) {
  return (
    <section>
      <SectionHead title="계약자 (갑)" en="BUYER" />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Field label="상호" maxLength={L.buyerName} value={buyer.name} onChange={(v) => onChange({ name: v })} />
        <Field label="대표자" maxLength={L.ceo} value={buyer.ceo} onChange={(v) => onChange({ ceo: v })} />
        <Field label="사업자등록번호" value={buyer.bizNo} onChange={(v) => onChange({ bizNo: v.replace(/\D/g, "").slice(0, 10) })} mono placeholder="숫자 10자리" />
        <div className="sm:col-span-2">
          <Field label="주소 1" maxLength={L.address} value={buyer.address1} onChange={(v) => onChange({ address1: v })} />
        </div>
        <Field label="연락처" maxLength={L.phone} value={buyer.phone} onChange={(v) => onChange({ phone: v })} mono />
        <div className="sm:col-span-3">
          <Field label="주소 2" maxLength={L.address} value={buyer.address2} onChange={(v) => onChange({ address2: v })} />
        </div>
      </div>
    </section>
  );
}
