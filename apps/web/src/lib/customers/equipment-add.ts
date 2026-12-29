import { z } from "zod";

// 고객 상세에서 보유장비 1건 추가 — 입력 검증 + DB 행 변환(순수). 카탈로그 장비만(직접입력 label은 수정 폼 담당).
// 컬럼 제약: serial_no ≤100, install_address ≤500, note ≤2000, purchased_at date.
const isRealDate = (s: string): boolean => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
};

export const addCompanyEquipmentSchema = z.object({
  company_id: z.guid(),
  equipment_id: z.guid(),
  serial_no: z.string().trim().max(100, "일련번호는 100자 이내로 입력하세요"),
  purchased_at: z.string().refine((s) => s === "" || isRealDate(s), "설치일을 올바른 날짜로 입력하세요"),
  install_address: z.string().trim().max(500, "설치 주소는 500자 이내로 입력하세요"),
  note: z.string().trim().max(2000, "메모는 2000자 이내로 입력하세요"),
});

export type AddCompanyEquipmentInput = z.input<typeof addCompanyEquipmentSchema>;

/** 검증된 값 → company_equipment INSERT 행(빈 문자열은 null). label은 항상 null(equipment_id만). */
export function toAddRow(v: z.output<typeof addCompanyEquipmentSchema>) {
  return {
    company_id: v.company_id,
    equipment_id: v.equipment_id,
    label: null,
    serial_no: v.serial_no || null,
    purchased_at: v.purchased_at || null,
    install_address: v.install_address || null,
    note: v.note || null,
  };
}
