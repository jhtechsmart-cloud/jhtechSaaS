import { describe, expect, it } from "vitest";
import { groupStaffByDepartment, staffOptionLabel } from "./staff-groups";

const s = (id: string, department: string | null, position: string | null = null) => ({ id, name: id, position, department });

describe("groupStaffByDepartment", () => {
  it("영업부→기술부→관리부→부서 미지정 순, 그룹 안은 입력 순서 유지", () => {
    const groups = groupStaffByDepartment([s("a", null), s("b", "management"), s("c", "sales"), s("d", "tech"), s("e", "sales")]);
    expect(groups.map((g) => [g.label, g.staff.map((x) => x.id)])).toEqual([
      ["영업부", ["c", "e"]],
      ["기술부", ["d"]],
      ["관리부", ["b"]],
      ["부서 미지정", ["a"]],
    ]);
  });

  it("빈 부서는 제외하고, 모르는 부서 키도 빠뜨리지 않고 미지정에 넣는다", () => {
    const groups = groupStaffByDepartment([s("a", "unknown"), s("b", "sales")]);
    expect(groups.map((g) => g.label)).toEqual(["영업부", "부서 미지정"]);
    expect(groups[1].staff.map((x) => x.id)).toEqual(["a"]);
    expect(groupStaffByDepartment([])).toEqual([]);
  });
});

describe("staffOptionLabel", () => {
  it("직급이 있으면 이름 뒤에 붙이고, 없거나 공백이면 이름만", () => {
    expect(staffOptionLabel(s("김영업", "sales", "과장"))).toBe("김영업 과장");
    expect(staffOptionLabel(s("김영업", "sales", null))).toBe("김영업");
    expect(staffOptionLabel(s("김영업", "sales", "  "))).toBe("김영업");
  });
});
