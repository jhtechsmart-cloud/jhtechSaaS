"use client";
import { useState } from "react";
import type { PickerItem } from "@/lib/equipment/picker-filter";
import { EquipmentPickerModal } from "./EquipmentPickerModal";

// "+ 장비 추가" — 빈 줄을 먼저 만들지 않고 바로 장비 선택 모달을 연다(1클릭).
// 장비를 고르면 onAdd(id)로 채워진 새 줄을 추가하고, 닫기(ESC/✕/바깥)는 아무 것도 추가하지 않는다.
export function AddEquipmentButton({
  catalog,
  onAdd,
  disabled,
}: {
  catalog: PickerItem[];
  onAdd: (id: string) => void;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        disabled={disabled}
        aria-haspopup="dialog"
        className="mt-2 self-start text-small font-medium text-accent hover:underline"
      >
        + 장비 추가
      </button>
      {open && (
        <EquipmentPickerModal
          catalog={catalog}
          value=""
          hideClear
          onClose={() => setOpen(false)}
          onSelect={(id) => {
            if (id) onAdd(id);
            setOpen(false);
          }}
        />
      )}
    </>
  );
}
