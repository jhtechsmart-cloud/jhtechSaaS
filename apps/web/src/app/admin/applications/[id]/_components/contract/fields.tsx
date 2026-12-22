"use client";
// 계약서 폼 공용 입력 — 라벨 연결(htmlFor/id)로 e2e·접근성 모두 getByLabel 가능.
import { useId } from "react";
import { CONTRACT_LIMITS } from "@jhtechsaas/shared";

// 쉼표 포함 표시 길이 상한(13자리 → 쉼표 4개) — 자릿수 초과 입력을 화면에서 막는다.
const MONEY_INPUT_MAX = CONTRACT_LIMITS.moneyDigits + Math.floor((CONTRACT_LIMITS.moneyDigits - 1) / 3);

const INPUT =
  "w-full rounded-full border border-border bg-surface px-3 py-2 text-small text-text outline-none focus:border-accent-ring disabled:opacity-50";

export function Field({
  label, value, onChange, placeholder, type = "text", mono, maxLength,
}: {
  label: string; value: string; onChange: (v: string) => void; placeholder?: string; type?: "text" | "date"; mono?: boolean; maxLength?: number;
}) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-micro text-muted">{label}</label>
      <input
        id={id}
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        maxLength={maxLength}
        className={`${INPUT} ${mono || type === "date" ? "tabular-nums" : ""}`}
      />
    </div>
  );
}

// 금액 입력 — 천단위 쉼표 표시, 숫자만 받는다. 빈 칸 = null.
export function MoneyField({
  label, value, onChange, hideLabel,
}: {
  label: string; value: number | null; onChange: (v: number | null) => void; hideLabel?: boolean;
}) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className={hideLabel ? "sr-only" : "mb-1 block text-micro text-muted"}>{label}</label>
      <input
        id={id}
        inputMode="numeric"
        maxLength={MONEY_INPUT_MAX}
        value={value === null ? "" : value.toLocaleString("ko-KR")}
        onChange={(e) => {
          const digits = e.target.value.replace(/\D/g, "");
          onChange(digits === "" ? null : Number(digits));
        }}
        className={`${INPUT} text-right tabular-nums`}
      />
    </div>
  );
}

// 소형 입력(표 안) — 라벨은 화면에서 숨기고 스크린리더·테스트용으로만 둔다.
export function CellInput({
  label, value, onChange, type = "text", placeholder, maxLength,
}: {
  label: string; value: string; onChange: (v: string) => void; type?: "text" | "date"; placeholder?: string; maxLength?: number;
}) {
  const id = useId();
  return (
    <>
      <label htmlFor={id} className="sr-only">{label}</label>
      <input
        id={id}
        type={type}
        value={value}
        placeholder={placeholder}
        maxLength={maxLength}
        onChange={(e) => onChange(e.target.value)}
        className={`${INPUT} ${type === "date" ? "tabular-nums" : ""}`}
      />
    </>
  );
}
