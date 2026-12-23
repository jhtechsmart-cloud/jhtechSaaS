import { describe, expect, it } from "vitest";
import { filterPickerItems, moveActiveIndex, pickerSubChips, pickerTopTabs, type PickerItem } from "./picker-filter";
import { resolveEquipmentGroup } from "./option-groups";
import type { CategoryNode } from "./category-tree";

const cats: CategoryNode[] = [
  { id: "p", parent_id: null, name: "프린터", sort_order: 1 },
  { id: "c", parent_id: null, name: "커팅기", sort_order: 2 },
  { id: "uv", parent_id: "p", name: "UV", sort_order: 2 },
  { id: "sol", parent_id: "p", name: "솔벤트", sort_order: 1 },
];
const mk = (id: string, name: string, model: string | null, cat: string | null): PickerItem => ({
  id, name, model, categoryGroup: resolveEquipmentGroup(cat, cats),
});
const items = [
  mk("1", "UV 3300S", "UV-3300S", "uv"),
  mk("2", "솔벤트기", "Sol-1", "sol"),
  mk("3", "플래스십", "SG1625", "c"),
  mk("4", "기타장비", null, null),
];
const none = { query: "", top: null, sub: null };

describe("filterPickerItems", () => {
  it("필터 없으면 전부", () => expect(filterPickerItems(items, none)).toHaveLength(4));
  it("장비명·모델명 부분일치, 대소문자 무시", () => {
    expect(filterPickerItems(items, { ...none, query: "sg16" }).map((i) => i.id)).toEqual(["3"]);
    expect(filterPickerItems(items, { ...none, query: " uv " }).map((i) => i.id)).toEqual(["1"]);
    expect(filterPickerItems(items, { ...none, query: "기타" }).map((i) => i.id)).toEqual(["4"]);
  });
  it("대분류·소분류·미분류 필터와 검색 결합", () => {
    expect(filterPickerItems(items, { ...none, top: "프린터" }).map((i) => i.id)).toEqual(["1", "2"]);
    expect(filterPickerItems(items, { query: "", top: "프린터", sub: "UV" }).map((i) => i.id)).toEqual(["1"]);
    expect(filterPickerItems(items, { ...none, top: "미분류" }).map((i) => i.id)).toEqual(["4"]);
    expect(filterPickerItems(items, { query: "sol", top: "커팅기", sub: null })).toEqual([]);
  });
});

describe("탭·칩", () => {
  it("대분류 정렬순 + 미분류 마지막", () => expect(pickerTopTabs(items)).toEqual(["프린터", "커팅기", "미분류"]));
  it("소분류 칩은 정렬순, 전체·직속뿐이면 빈 배열", () => {
    expect(pickerSubChips(items, "프린터")).toEqual(["솔벤트", "UV"]);
    expect(pickerSubChips(items, "커팅기")).toEqual([]);
    expect(pickerSubChips(items, null)).toEqual([]);
  });
});

describe("moveActiveIndex", () => {
  it("끝에서 멈추고 빈 목록은 -1", () => {
    expect(moveActiveIndex(0, -1, 3)).toBe(0);
    expect(moveActiveIndex(2, 1, 3)).toBe(2);
    expect(moveActiveIndex(0, 1, 3)).toBe(1);
    expect(moveActiveIndex(0, 1, 0)).toBe(-1);
  });
});
