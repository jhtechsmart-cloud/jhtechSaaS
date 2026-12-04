import { groupStaffByDepartment, staffOptionLabel, type StaffOption } from "@/lib/users/staff-groups";

// 담당자 <select> 안에 넣는 부서별 선택지(고객 폼·고객 목록 필터 공용).
export function StaffOptions({ staff }: { staff: StaffOption[] }) {
  return groupStaffByDepartment(staff).map((g) => (
    <optgroup key={g.key} label={g.label}>
      {g.staff.map((s) => (
        <option key={s.id} value={s.id}>{staffOptionLabel(s)}</option>
      ))}
    </optgroup>
  ));
}
