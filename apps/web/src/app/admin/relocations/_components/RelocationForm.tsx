"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { addCustomCheckItem, RELEASE_OPTIONS } from "@jhtechsaas/shared";
import { toggleArrayValue } from "@/lib/release-orders/form";
import { CheckGroup, SectionHead, TextField } from "@/components/release-form-controls";
import { CompanyPicker } from "@/app/admin/service-requests/new/CompanyPicker";
import {
  createRelocationAction,
  getRelocationPrefillAction,
  searchCompaniesForRelocation,
  setRelocationStatusAction,
  updateRelocationAction,
} from "@/lib/relocations/actions";
import type { RelocationFormValue, RelocationPrep } from "@/lib/relocations/logic";
import { RELOCATION_STATUS_LABEL, type RelocationStatus } from "@/lib/relocations/schema";

// 장비 이전 일정 등록·수정(2026-11-19 미팅). 출고의뢰서와 같은 양식 조각 + 모바일 1열.
// 고객을 고르면 출고의뢰서(있으면)·고객 정보로 초안을 채우고, 모든 칸은 직접 고칠 수 있다.
function DateField({ label, value, onChange, disabled }: { label: string; value: string; onChange: (v: string) => void; disabled?: boolean }) {
  return (
    <div>
      <label className="mb-1 block text-micro text-muted">{label}</label>
      <input
        type="date"
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        disabled={disabled}
        className="w-full rounded-full border border-border bg-surface px-3 py-2 text-small text-text outline-none focus:border-accent-ring disabled:opacity-50"
      />
    </div>
  );
}

export function RelocationForm({
  id,
  initial,
  status,
  canWrite,
}: {
  id: string | null; // null = 새 등록
  initial: RelocationFormValue;
  status: RelocationStatus;
  canWrite: boolean;
}) {
  const router = useRouter();
  const [v, setV] = useState<RelocationFormValue>(initial);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, startTransition] = useTransition();
  const [prefilling, setPrefilling] = useState(false);
  const locked = !canWrite || status === "canceled";

  const set = (patch: Partial<RelocationFormValue>) => setV((cur) => ({ ...cur, ...patch }));
  const setPrep = (patch: Partial<RelocationPrep>) => setV((cur) => ({ ...cur, prep: { ...cur.prep, ...patch } }));

  async function pickCompany(companyId: string) {
    setPrefilling(true);
    const p = await getRelocationPrefillAction(companyId);
    setPrefilling(false);
    if (!p) {
      setMsg({ ok: false, text: "고객 정보를 불러오지 못했습니다. 직접 입력해 주세요." });
      return;
    }
    setV((cur) => ({ ...cur, ...p, company_id: companyId, prep: p.details.prep }));
    setMsg({ ok: true, text: p.release_order_id ? "출고의뢰서 내용을 불러왔습니다." : "고객 정보를 불러왔습니다." });
  }

  function save() {
    setMsg(null);
    const payload = {
      company_id: v.company_id,
      release_order_id: v.release_order_id,
      company: v.company,
      contact_phone: v.contact_phone,
      device_name: v.device_name,
      out_address: v.out_address,
      in_address: v.in_address,
      out_date: v.out_date,
      in_date: v.in_date,
      memo: v.memo,
      details: { prep: v.prep },
    };
    startTransition(async () => {
      const res = id ? await updateRelocationAction(id, payload) : await createRelocationAction(payload);
      if ("error" in res) {
        setMsg({ ok: false, text: res.error });
        return;
      }
      if (!id) {
        router.push(`/admin/relocations/${res.id}?saved=1`);
        return;
      }
      setMsg({ ok: true, text: "저장했습니다." });
      router.refresh();
    });
  }

  function changeStatus(next: RelocationStatus) {
    if (!id) return;
    // 취소는 캘린더에서 바로 사라지고(목록 메뉴 없음) 다시 찾기 어렵다 — 한 번 더 확인.
    if (next === "canceled" && !window.confirm("이 이전 일정을 취소할까요? 대시보드 캘린더에서 사라집니다.")) return;
    setMsg(null);
    startTransition(async () => {
      const res = await setRelocationStatusAction(id, next);
      if ("error" in res) setMsg({ ok: false, text: res.error });
      else router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-5">
      {!id && canWrite && (
        <section>
          <SectionHead title="고객 불러오기" right={<span className="text-micro text-muted">선택 — 출고의뢰서가 있으면 그 내용을 채웁니다</span>} />
          <CompanyPicker
            search={searchCompaniesForRelocation}
            newCustomerHref="/admin/customers/new"
            onSelect={(c) => void pickCompany(c.id)}
          />
          {prefilling && <p className="mt-1 text-micro text-muted">불러오는 중…</p>}
        </section>
      )}

      <section>
        <SectionHead title="이전 정보" />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <TextField label="회사명" value={v.company} disabled={locked} onChange={(x) => set({ company: x })} />
          <TextField label="연락처" value={v.contact_phone} disabled={locked} onChange={(x) => set({ contact_phone: x })} />
          <div className="sm:col-span-2">
            <TextField label="장비" value={v.device_name} disabled={locked} onChange={(x) => set({ device_name: x })} placeholder="예: R3, JU-9060" />
          </div>
          <DateField label="반출일" value={v.out_date} disabled={locked} onChange={(x) => set({ out_date: x, in_date: v.in_date < x ? x : v.in_date })} />
          <DateField label="반입일" value={v.in_date} disabled={locked} onChange={(x) => set({ in_date: x })} />
          <div className="sm:col-span-2">
            <TextField label="반출 주소(기존 설치 장소)" value={v.out_address} disabled={locked} onChange={(x) => set({ out_address: x })} />
          </div>
          <div className="sm:col-span-2">
            <TextField label="반입 주소(새 설치 장소)" value={v.in_address} disabled={locked} onChange={(x) => set({ in_address: x })} />
          </div>
        </div>
      </section>

      <section>
        <SectionHead title="기본 준비사항 체크" />
        <div className="grid grid-cols-1 gap-3 sm:auto-rows-fr sm:grid-cols-2">
          <CheckGroup label="운송차량" options={RELEASE_OPTIONS.transport} selected={v.prep.transport} disabled={locked} onToggle={(x) => setPrep({ transport: toggleArrayValue(v.prep.transport, x) })} note={{ value: v.prep.transportNote, onChange: (x) => setPrep({ transportNote: x }) }} />
          <CheckGroup label="전기 관련 사전준비" options={RELEASE_OPTIONS.electrical} selected={v.prep.electrical} disabled={locked} onToggle={(x) => setPrep({ electrical: toggleArrayValue(v.prep.electrical, x) })} note={{ value: v.prep.electricalNote, onChange: (x) => setPrep({ electricalNote: x }) }} onAdd={(x) => setPrep({ electrical: addCustomCheckItem(v.prep.electrical, x) })} />
          <CheckGroup label="입고 관련 준비물" options={RELEASE_OPTIONS.inboundItems} selected={v.prep.inboundItems} disabled={locked} onToggle={(x) => setPrep({ inboundItems: toggleArrayValue(v.prep.inboundItems, x) })} note={{ value: v.prep.inboundNote, onChange: (x) => setPrep({ inboundNote: x }) }} />
          <CheckGroup label="기타 준비물" options={RELEASE_OPTIONS.otherPrep} selected={v.prep.otherPrep} disabled={locked} onToggle={(x) => setPrep({ otherPrep: toggleArrayValue(v.prep.otherPrep, x) })} note={{ value: v.prep.otherPrepNote, onChange: (x) => setPrep({ otherPrepNote: x }) }} onAdd={(x) => setPrep({ otherPrep: addCustomCheckItem(v.prep.otherPrep, x) })} />
        </div>
      </section>

      <section>
        <SectionHead title="메모" en="MEMO" />
        <textarea
          aria-label="메모"
          value={v.memo}
          disabled={locked}
          onChange={(e) => set({ memo: e.target.value })}
          maxLength={2000}
          rows={3}
          placeholder="이전 비용·특이사항 등"
          className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-small text-text outline-none focus:border-accent-ring disabled:opacity-50"
        />
      </section>

      {canWrite && (
        <div className="flex flex-wrap items-center gap-2">
          {status !== "canceled" && (
            <button
              type="button"
              data-testid="relocation-save"
              onClick={save}
              disabled={pending}
              className="rounded-full bg-accent px-5 py-2 text-small font-semibold text-white disabled:opacity-50"
            >
              {pending ? "저장 중…" : id ? "저장" : "이전 일정 등록"}
            </button>
          )}
          {id && status === "planned" && (
            <>
              <button type="button" onClick={() => changeStatus("done")} disabled={pending} className="rounded-full border border-border px-4 py-2 text-small font-medium text-text disabled:opacity-50">
                {RELOCATION_STATUS_LABEL.done} 처리
              </button>
              <button type="button" onClick={() => changeStatus("canceled")} disabled={pending} className="rounded-full border border-border px-4 py-2 text-small font-medium text-coral-text disabled:opacity-50">
                이전 취소
              </button>
            </>
          )}
          {id && status !== "planned" && (
            <button type="button" onClick={() => changeStatus("planned")} disabled={pending} className="rounded-full border border-border px-4 py-2 text-small font-medium text-text disabled:opacity-50">
              예정으로 되돌리기
            </button>
          )}
          {msg && (
            <span data-testid="relocation-feedback" className={`text-small ${msg.ok ? "text-accent" : "text-coral-text"}`}>
              {msg.text}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
