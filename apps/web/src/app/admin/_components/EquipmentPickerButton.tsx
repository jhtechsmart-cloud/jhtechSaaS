"use client";
import { useState } from "react";
import type { PickerItem } from "@/lib/equipment/picker-filter";
import { EquipmentPickerModal } from "./EquipmentPickerModal";

// 기존 장비 <select> 자리의 트리거 — 미선택 = accent 채움 "장비 선택", 선택 후 = accent 테두리 "(장비명 ·) 장비 변경".
export function EquipmentPickerButton({
  catalog,
  value,
  onChange,
  clearLabel,
  hideClear,
  disabled,
  showName = false,
  hasSelection,
  className = "",
}: {
  catalog: PickerItem[];
  value: string;
  onChange: (id: string) => void; // 선택 id(해제 시 "")
  clearLabel?: string;
  hideClear?: boolean; // 선택 해제 버튼 숨김(견적: 줄 삭제는 × 버튼 담당)
  disabled?: boolean;
  showName?: boolean; // 버튼에 선택된 장비명도 표시(장비명이 다른 곳에 안 보이는 화면용)
  hasSelection?: boolean; // 카탈로그 id 없이 이름만 있는 옛 줄도 '변경' 표기로 취급
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const selected = value ? catalog.find((c) => c.id === value) : undefined;
  const changed = hasSelection ?? !!selected;
  const label = changed ? (showName && selected ? `${selected.name} · 변경` : "장비 변경") : "장비 선택";
  return (
    <>
      <button
        type="button"
        aria-label="장비 선택"
        aria-haspopup="dialog"
        disabled={disabled}
        onClick={() => setOpen(true)}
        className={`max-w-[18rem] truncate rounded-md border px-3 py-1.5 text-small font-semibold disabled:opacity-50 ${
          changed ? "border-accent bg-surface text-accent hover:bg-accent-soft" : "border-accent bg-accent text-white hover:opacity-90"
        } ${className}`}
      >
        {label}
      </button>
      {open && (
        <EquipmentPickerModal
          catalog={catalog}
          value={value}
          clearLabel={clearLabel}
          hideClear={hideClear}
          onClose={() => setOpen(false)}
          onSelect={(id) => {
            onChange(id);
            setOpen(false);
          }}
        />
      )}
    </>
  );
}
