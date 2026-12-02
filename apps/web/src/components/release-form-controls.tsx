"use client";
import { useState } from "react";
import { checkItemsWithExtras } from "@jhtechsaas/shared";

// 출고의뢰서·이전 일정 공용 입력 조각(체크 칩·체크 그룹·설치 토글·텍스트 칸·섹션 제목).
// 두 양식이 같은 모양·같은 동작(직접 추가 포함)을 쓰도록 한 곳에 둔다.

// 체크박스 칩 한 줄.
export function Check({ on, label, onClick, disabled }: { on: boolean; label: string; onClick: () => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-small transition disabled:opacity-50 ${
        on ? "border-accent bg-mint font-semibold text-accent-2" : "border-border bg-surface text-muted hover:bg-mint-hover"
      }`}
    >
      <span className={`inline-flex h-3.5 w-3.5 items-center justify-center rounded-[3px] text-[9px] text-white ${on ? "bg-accent" : "border border-border bg-surface"}`}>
        {on ? "✓" : ""}
      </span>
      {label}
    </button>
  );
}

// 설치 토글 박스(체크 + 메모 한 줄) — 컴프레서·건조기(·옛 문서의 링블로워).
export function InstallBox({
  label,
  value,
  onChange,
  disabled,
}: {
  label: string;
  value: { install: boolean; note: string };
  onChange: (v: { install: boolean; note: string }) => void;
  disabled?: boolean;
}) {
  return (
    <div className="rounded-xl border border-border bg-surface p-3">
      <Check on={value.install} label={label} disabled={disabled} onClick={() => onChange({ ...value, install: !value.install })} />
      <input aria-label={`${label} 메모`} value={value.note} disabled={disabled} onChange={(e) => onChange({ ...value, note: e.target.value })} placeholder="메모" className="mt-2 w-full rounded-full border border-border bg-surface px-3 py-1.5 text-small outline-none focus:border-accent-ring disabled:opacity-50" />
    </div>
  );
}

// 체크박스 그룹(고정 항목 → details 배열 토글).
// note를 주면 박스 맨 아래에 특이사항 한 줄 입력이 붙는다(mt-auto로 하단 고정 —
// 부모 grid의 auto-rows-fr과 함께 4박스 등높이 + 특이사항 줄맞춤).
export function CheckGroup({
  label,
  options,
  selected,
  onToggle,
  disabled,
  auto,
  note,
  onAdd,
}: {
  label: string;
  options: readonly string[];
  selected: string[];
  onToggle: (v: string) => void;
  disabled?: boolean;
  auto?: boolean;
  note?: { value: string; onChange: (v: string) => void };
  // 직접 추가 입력(전기 관련·기타 준비물만) — 추가한 항목은 체크된 칩으로 붙고, 체크 해제하면 사라진다.
  onAdd?: (v: string) => void;
}) {
  const [draft, setDraft] = useState("");
  const submitDraft = () => {
    if (!onAdd || !draft.trim()) return;
    onAdd(draft);
    setDraft("");
  };
  return (
    <div className={`flex h-full flex-col rounded-xl border border-border p-3 ${auto ? "bg-mint/40" : "bg-surface"}`}>
      <div className="mb-2 text-small font-semibold text-text">
        {label}
        {auto && <span className="ml-1.5 rounded-full bg-mint px-1.5 py-0.5 text-micro font-semibold text-accent">설문 연동</span>}
      </div>
      <div className="flex flex-wrap gap-2">
        {checkItemsWithExtras(options, selected).map((o) => (
          <Check key={o} on={selected.includes(o)} label={o} onClick={() => onToggle(o)} disabled={disabled} />
        ))}
      </div>
      {onAdd && !disabled && (
        <div className="flex items-center gap-1.5 pt-2">
          <input
            aria-label={`${label} 직접 추가`}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                e.preventDefault();
                submitDraft();
              }
            }}
            maxLength={50}
            placeholder="항목 직접 추가"
            className="w-full rounded-full border border-dashed border-border bg-surface px-3 py-1.5 text-small text-text outline-none focus:border-accent-ring"
          />
          <button
            type="button"
            onClick={submitDraft}
            className="shrink-0 rounded-full border border-border px-3 py-1.5 text-small font-medium text-text hover:bg-mint-hover"
          >
            추가
          </button>
        </div>
      )}
      {note && (
        <div className="mt-auto flex items-center gap-1.5 pt-2.5">
          <span className="shrink-0 text-micro font-semibold text-muted">특이사항</span>
          <input
            aria-label={`${label} 특이사항`}
            value={note.value}
            onChange={(e) => note.onChange(e.target.value)}
            disabled={disabled}
            maxLength={500}
            placeholder="특이사항 입력"
            className="w-full rounded-full border border-border bg-surface px-3 py-1.5 text-small text-text outline-none focus:border-accent-ring disabled:opacity-50"
          />
        </div>
      )}
    </div>
  );
}

// 자유입력 텍스트 필드.
export function TextField({ label, value, onChange, disabled, placeholder }: { label: string; value: string; onChange: (v: string) => void; disabled?: boolean; placeholder?: string }) {
  return (
    <div>
      <label className="mb-1 block text-micro text-muted">{label}</label>
      <input
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        disabled={disabled}
        placeholder={placeholder}
        className="w-full rounded-full border border-border bg-surface px-3 py-2 text-small text-text outline-none focus:border-accent-ring disabled:opacity-50"
      />
    </div>
  );
}

export function SectionHead({ title, en, right }: { title: string; en?: string; right?: React.ReactNode }) {
  return (
    <div className="mb-3 flex items-center gap-2">
      <span className="h-4 w-1 rounded-full bg-accent" />
      <h2 className="text-body font-bold text-text">{title}</h2>
      {en && <span className="text-micro font-semibold tracking-wide text-muted">{en}</span>}
      {right && <span className="ml-auto">{right}</span>}
    </div>
  );
}
