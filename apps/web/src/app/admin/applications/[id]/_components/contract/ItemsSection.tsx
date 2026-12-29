"use client";
import { CONTRACT_LIMITS as L, MAX_DETAIL_LINES, MAX_ITEMS, type SupplyContractDetails } from "@jhtechsaas/shared";
import { SectionHead } from "@/components/release-form-controls";
import { CellInput, Field } from "./fields";

type Item = SupplyContractDetails["items"][number];

const BTN = "rounded-full border border-border px-3 py-1 text-small text-muted hover:bg-mint-hover disabled:opacity-40";

// 품목(최대 3행) + 상세내역(전 품목 합쳐 6줄) — 남은 줄 수를 항상 보여준다.
export function ItemsSection({ items, onChange }: { items: Item[]; onChange: (items: Item[]) => void }) {
  const used = items.reduce((n, it) => n + it.details.length, 0);
  const patch = (i: number, p: Partial<Item>) => onChange(items.map((it, k) => (k === i ? { ...it, ...p } : it)));
  const setLine = (i: number, j: number, v: string) => patch(i, { details: items[i].details.map((d, k) => (k === j ? v : d)) });
  return (
    <section>
      <SectionHead
        title="품목"
        en="ITEMS"
        right={<span className="text-small tabular-nums text-muted" data-testid="contract-lines-left">상세내역 {used}/{MAX_DETAIL_LINES}</span>}
      />
      <div className="flex flex-col gap-3">
        {items.map((it, i) => (
          <div key={i} className="rounded-2xl border border-border p-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <Field label={`품목 ${i + 1} 분류`} maxLength={L.category} value={it.category} onChange={(v) => patch(i, { category: v })} />
              <Field label={`품목 ${i + 1} 모델`} maxLength={L.model} value={it.model} onChange={(v) => patch(i, { model: v })} />
              <Field label={`품목 ${i + 1} 수량`} maxLength={L.qty} value={it.qty} onChange={(v) => patch(i, { qty: v })} />
            </div>
            <div className="mt-3 flex flex-col gap-1.5">
              {it.details.map((d, j) => (
                <div key={j} className="flex items-center gap-2">
                  <div className="min-w-0 flex-1">
                    <CellInput label={`품목 ${i + 1} 상세 ${j + 1}`} maxLength={L.detail} value={d} onChange={(v) => setLine(i, j, v)} />
                  </div>
                  <button type="button" className={BTN} aria-label={`품목 ${i + 1} 상세 ${j + 1} 삭제`} onClick={() => patch(i, { details: it.details.filter((_, k) => k !== j) })}>삭제</button>
                </div>
              ))}
            </div>
            <div className="mt-2 flex gap-2">
              <button type="button" className={BTN} disabled={used >= MAX_DETAIL_LINES} onClick={() => patch(i, { details: [...it.details, ""] })}>
                상세 줄 추가 ({used}/{MAX_DETAIL_LINES})
              </button>
              {items.length > 1 && (
                <button type="button" className={BTN} onClick={() => onChange(items.filter((_, k) => k !== i))}>품목 삭제</button>
              )}
            </div>
          </div>
        ))}
      </div>
      <button
        type="button"
        className={`${BTN} mt-2`}
        disabled={items.length >= MAX_ITEMS}
        onClick={() => onChange([...items, { category: "", model: "", qty: "1set", details: [] }])}
      >
        품목 추가 ({items.length}/{MAX_ITEMS})
      </button>
    </section>
  );
}
