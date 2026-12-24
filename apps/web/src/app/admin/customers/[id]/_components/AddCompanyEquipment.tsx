"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { buttonVariants } from "@/components/ui/button";
import { addCompanyEquipmentAction } from "@/lib/customers/actions";
import type { PickerItem } from "@/lib/equipment/picker-filter";
import { EquipmentPickerModal } from "@/app/admin/_components/EquipmentPickerModal";

// 고객 상세 보유장비 탭의 "장비 추가" — 페이지 이동 없이 ① 장비 선택 모달 → ② 추가정보 입력 → 저장 → 목록 갱신.
export function AddCompanyEquipment({
  companyId,
  catalog,
  defaultAddress,
}: {
  companyId: string;
  catalog: PickerItem[];
  defaultAddress: string; // 설치 주소 초기값(고객 주소) — 수정 가능
}) {
  const [step, setStep] = useState<"closed" | "pick" | "details">("closed");
  const [picked, setPicked] = useState<PickerItem | null>(null);
  return (
    <>
      <button type="button" onClick={() => setStep("pick")} className={buttonVariants({ size: "sm" })} aria-haspopup="dialog">
        + 장비 추가
      </button>
      {step === "pick" && (
        <EquipmentPickerModal
          catalog={catalog}
          value=""
          hideClear
          onClose={() => setStep("closed")}
          onSelect={(id) => {
            const it = catalog.find((c) => c.id === id);
            if (!it) return;
            setPicked(it);
            setStep("details");
          }}
        />
      )}
      {step === "details" && picked && (
        <DetailsModal
          companyId={companyId}
          item={picked}
          defaultAddress={defaultAddress}
          onBack={() => setStep("pick")}
          onClose={() => setStep("closed")}
        />
      )}
    </>
  );
}

function DetailsModal({
  companyId,
  item,
  defaultAddress,
  onBack,
  onClose,
}: {
  companyId: string;
  item: PickerItem;
  defaultAddress: string;
  onBack: () => void;
  onClose: () => void;
}) {
  const router = useRouter();
  const [serial, setSerial] = useState("");
  const [date, setDate] = useState("");
  const [address, setAddress] = useState(defaultAddress);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const firstRef = useRef<HTMLInputElement>(null);

  // 열릴 때 일련번호 칸 포커스 · 닫힐 때 직전 포커스 복귀 · ESC 닫기
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    firstRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      prev?.focus();
    };
  }, [onClose]);

  function save(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      const res = await addCompanyEquipmentAction({
        company_id: companyId,
        equipment_id: item.id,
        serial_no: serial,
        purchased_at: date,
        install_address: address,
        note,
      });
      if (res?.error) {
        setError(res.error);
        return;
      }
      router.refresh(); // 상세 화면 목록·KPI에 바로 반영
      onClose();
    });
  }

  const input = "min-h-10 w-full rounded-md border border-border bg-surface px-3 text-body text-text";
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-4" onClick={onClose}>
      <form
        role="dialog"
        aria-modal="true"
        aria-label="보유장비 정보 입력"
        onSubmit={save}
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[90dvh] w-full max-w-lg flex-col gap-4 overflow-y-auto rounded-t-2xl bg-surface p-5 shadow-card sm:rounded-2xl"
      >
        <div>
          <h2 className="text-h2 font-semibold text-text">보유장비 정보 입력</h2>
          <p className="mt-1 text-body font-medium text-accent">
            {item.name}
            {item.model ? <span className="ml-1.5 font-mono text-small text-muted">{item.model}</span> : null}
          </p>
        </div>
        <label className="flex flex-col gap-1 text-small font-medium text-text">
          일련번호 (S/N)
          <input ref={firstRef} value={serial} onChange={(e) => setSerial(e.target.value)} maxLength={100} placeholder="예: SN-12345" className={`${input} font-mono tabular-nums`} />
        </label>
        <label className="flex flex-col gap-1 text-small font-medium text-text">
          설치일 (보증 시작일)
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={`${input} font-mono`} />
          <span className="text-micro font-normal text-muted">설치일부터 1년이 무상 보증 기간입니다.</span>
        </label>
        <label className="flex flex-col gap-1 text-small font-medium text-text">
          설치 주소
          <input value={address} onChange={(e) => setAddress(e.target.value)} maxLength={500} placeholder="장비가 설치된 주소" className={input} />
        </label>
        <label className="flex flex-col gap-1 text-small font-medium text-text">
          메모 (선택)
          <textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={2000} rows={3} className={`${input} py-2`} />
        </label>
        {error && <p className="text-small text-danger">{error}</p>}
        <div className="flex items-center justify-between gap-2">
          <button type="button" onClick={onBack} disabled={pending} className="min-h-10 px-2 text-small text-muted underline disabled:opacity-50">
            ← 장비 다시 선택
          </button>
          <div className="flex gap-2">
            <button type="button" onClick={onClose} disabled={pending} className="min-h-10 rounded-md border border-border px-4 text-small font-medium text-muted hover:text-text disabled:opacity-50">
              취소
            </button>
            <button type="submit" disabled={pending} className="min-h-10 rounded-md bg-accent px-4 text-small font-semibold text-white hover:opacity-90 disabled:opacity-50">
              {pending ? "저장 중…" : "저장"}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
