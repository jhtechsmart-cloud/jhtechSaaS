"use client";
import { CONTRACT_LIMITS as L, MAX_SPECIAL_NOTES, type SupplyContractDetails } from "@jhtechsaas/shared";
import { SectionHead } from "@/components/release-form-controls";
import { CellInput, Field } from "./fields";

// 납품예정일 · 특기사항(최대 3줄) · 전담 직원 · 계약일.
export function NotesStaffSection({
  details, onChange,
}: { details: SupplyContractDetails; onChange: (patch: Partial<SupplyContractDetails>) => void }) {
  const notes = details.specialNotes;
  return (
    <>
      <section>
        <SectionHead title="납품예정일" en="DELIVERY" />
        <div className="max-w-xs">
          <Field type="date" label="납품예정일" value={details.deliveryDate ?? ""} onChange={(v) => onChange({ deliveryDate: v === "" ? null : v })} />
        </div>
      </section>
      <section>
        <SectionHead title="특기사항" en="SPECIAL NOTES" right={<span className="text-small tabular-nums text-muted">{notes.length}/{MAX_SPECIAL_NOTES}</span>} />
        <div className="flex flex-col gap-1.5">
          {notes.map((n, i) => (
            <div key={i} className="flex items-center gap-2">
              <div className="min-w-0 flex-1">
                <CellInput label={`특기사항 ${i + 1}`} maxLength={L.specialNote} value={n} onChange={(v) => onChange({ specialNotes: notes.map((x, k) => (k === i ? v : x)) })} />
              </div>
              <button type="button" className="rounded-full border border-border px-3 py-1 text-small text-muted hover:bg-mint-hover" aria-label={`특기사항 ${i + 1} 삭제`} onClick={() => onChange({ specialNotes: notes.filter((_, k) => k !== i) })}>삭제</button>
            </div>
          ))}
        </div>
        <button type="button" className="mt-2 rounded-full border border-border px-3 py-1 text-small text-muted hover:bg-mint-hover disabled:opacity-40" disabled={notes.length >= MAX_SPECIAL_NOTES} onClick={() => onChange({ specialNotes: [...notes, ""] })}>
          특기사항 추가
        </button>
      </section>
      <section>
        <SectionHead title="전담 직원 · 계약일" en="STAFF" />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Field label="전담 직원 (갑)" maxLength={L.staff} value={details.staff.buyer} onChange={(v) => onChange({ staff: { ...details.staff, buyer: v } })} />
          <Field label="전담 직원 (을)" maxLength={L.staff} value={details.staff.supplier} onChange={(v) => onChange({ staff: { ...details.staff, supplier: v } })} />
          <Field type="date" label="계약일" value={details.contractDate} onChange={(v) => onChange({ contractDate: v })} />
        </div>
      </section>
    </>
  );
}
