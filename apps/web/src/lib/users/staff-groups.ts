import { DEPARTMENTS, parseDepartment } from "./department";

// 담당자 선택 목록의 부서별 묶음(순수 함수) — 드롭다운 optgroup 표시용.
export type StaffOption = { id: string; name: string; position: string | null; department: string | null };
export type StaffGroup = { key: string; label: string; staff: StaffOption[] };

// 부서 순서는 DEPARTMENTS(영업부 먼저) 그대로, 부서 없는·모르는 값은 맨 아래 '부서 미지정'. 빈 그룹은 제외.
export function groupStaffByDepartment(staff: StaffOption[]): StaffGroup[] {
  const groups: StaffGroup[] = [
    ...DEPARTMENTS.map((d) => ({
      key: d.key,
      label: d.label,
      staff: staff.filter((s) => parseDepartment(s.department) === d.key),
    })),
    { key: "none", label: "부서 미지정", staff: staff.filter((s) => parseDepartment(s.department) === null) },
  ];
  return groups.filter((g) => g.staff.length > 0);
}

// 이름 + 직급(동명이인 구분).
export function staffOptionLabel(s: StaffOption): string {
  return [s.name, s.position?.trim()].filter(Boolean).join(" ");
}
