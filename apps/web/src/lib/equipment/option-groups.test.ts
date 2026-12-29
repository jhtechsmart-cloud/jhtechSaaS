import { describe, expect, it } from "vitest";
import { groupEquipmentOptions, resolveEquipmentGroup, UNCATEGORIZED_LABEL } from "./option-groups";
import type { CategoryNode } from "./category-tree";

const cats: CategoryNode[] = [
  { id: "top-cut", parent_id: null, name: "커팅기", sort_order: 2 },
  { id: "top-print", parent_id: null, name: "프린터", sort_order: 1 },
  { id: "uv", parent_id: "top-print", name: "UV 프린터", sort_order: 2 },
  { id: "sol", parent_id: "top-print", name: "솔벤트", sort_order: 1 },
];

describe("resolveEquipmentGroup", () => {
  it("소분류 = '대분류 › 소분류' 라벨, 정렬키는 대분류→소분류 순", () => {
    const g = resolveEquipmentGroup("uv", cats)!;
    expect(g.label).toBe("프린터 › UV 프린터");
    const s = resolveEquipmentGroup("sol", cats)!;
    expect(s.order).toBeLessThan(g.order);
  });

  it("자식 없는 대분류 직속 장비는 대분류명만", () => {
    expect(resolveEquipmentGroup("top-cut", cats)!.label).toBe("커팅기");
  });

  it("분류 없음·존재하지 않는 id는 null", () => {
    expect(resolveEquipmentGroup(null, cats)).toBeNull();
    expect(resolveEquipmentGroup("nope", cats)).toBeNull();
  });
});

describe("groupEquipmentOptions", () => {
  const item = (id: string, name: string, cat: string | null) => ({
    id,
    name,
    categoryGroup: resolveEquipmentGroup(cat, cats),
  });

  it("분류 정렬순으로 그룹, 그룹 내 이름순, 미분류는 마지막", () => {
    const groups = groupEquipmentOptions([
      item("1", "Z장비", "top-cut"),
      item("2", "나 프린터", "uv"),
      item("3", "미분류장비", null),
      item("4", "가 프린터", "uv"),
      item("5", "솔벤트기", "sol"),
    ]);
    expect(groups.map((g) => g.label)).toEqual(["프린터 › 솔벤트", "프린터 › UV 프린터", "커팅기", UNCATEGORIZED_LABEL]);
    expect(groups[1].items.map((i) => i.name)).toEqual(["가 프린터", "나 프린터"]);
  });

  it("모든 항목을 id 그대로 보존(누락·중복 없음)", () => {
    const input = [item("1", "A", "uv"), item("2", "B", null)];
    expect(groupEquipmentOptions(input).flatMap((g) => g.items.map((i) => i.id)).sort()).toEqual(["1", "2"]);
  });

  it("categoryGroup 필드가 없는 항목도 미분류로", () => {
    const g = groupEquipmentOptions([{ id: "1", name: "A" }]);
    expect(g).toHaveLength(1);
    expect(g[0].label).toBe(UNCATEGORIZED_LABEL);
  });
});
