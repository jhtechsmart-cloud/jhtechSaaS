"use client";
import { useState } from "react";
import type { PickerItem } from "@/lib/equipment/picker-filter";
import { EquipmentPickerModal } from "./EquipmentPickerModal";

// 기존 장비 <select> 자리의 트리거 — 선택된 장비명(없으면 "장비 선택…")을 보여주고 클릭하면 모달을 연다.
export function EquipmentPickerButton({
  catalog,
  value,
  onChange,
  clearLabel,
  disabled,
  className = "",
}: {
  catalog: PickerItem[];
  value: string;
  onChange: (id: string) => void; // 선택 id(해제 시 "")
  clearLabel: string;
  disabled?: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const selected = value ? catalog.find((c) => c.id === value) : undefined;
  return (
    <>
      <button
        type="button"
        aria-label="장비 선택"
        aria-haspopup="dialog"
        disabled={disabled}
        onClick={() => setOpen(true)}
        className={`max-w-[16rem] truncate rounded-md border border-border bg-surface px-2 py-1 text-left text-body text-text disabled:opacity-50 ${className}`}
      >
        {selected ? selected.name : "장비 선택…"}
      </button>
      {open && (
        <EquipmentPickerModal
          catalog={catalog}
          value={value}
          clearLabel={clearLabel}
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
