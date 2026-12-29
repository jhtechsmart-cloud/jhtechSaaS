import { UNCATEGORIZED_LABEL, type EquipmentGroupKey } from "./option-groups";

// 장비 선택 모달의 검색·분류 필터 순수 로직 — 견적 장비 선택·보유장비 선택 공용.

export interface PickerItem {
  id: string;
  name: string;
  model?: string | null;
  image?: string | null; // 대표 사진 storage 경로(photos[0]) — 모달 썸네일
  categoryGroup?: EquipmentGroupKey | null;
}

export interface PickerFilter {
  query: string; // 장비명·모델명 부분일치(대소문자 무시)
  top: string | null; // 대분류 탭(null=전체, UNCATEGORIZED_LABEL=미분류)
  sub: string | null; // 소분류 칩(null=전체)
}

export const topOf = (it: PickerItem): string => it.categoryGroup?.top ?? UNCATEGORIZED_LABEL;

export function filterPickerItems<T extends PickerItem>(items: readonly T[], f: PickerFilter): T[] {
  const q = f.query.trim().toLowerCase();
  return items.filter((it) => {
    if (f.top !== null && topOf(it) !== f.top) return false;
    if (f.sub !== null && it.categoryGroup?.sub !== f.sub) return false;
    if (!q) return true;
    return it.name.toLowerCase().includes(q) || (it.model ?? "").toLowerCase().includes(q);
  });
}

/** 분류 탭 목록 — 대분류를 분류 정렬순으로, 미분류가 있으면 마지막. */
export function pickerTopTabs(items: readonly PickerItem[]): string[] {
  const order = new Map<string, number>();
  let hasUncategorized = false;
  for (const it of items) {
    const g = it.categoryGroup;
    if (!g) {
      hasUncategorized = true;
      continue;
    }
    // 대분류 정렬키 = 그 대분류 항목들 중 최소 order
    const cur = order.get(g.top);
    if (cur === undefined || g.order < cur) order.set(g.top, g.order);
  }
  const tops = [...order.entries()].sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0], "ko")).map(([t]) => t);
  return hasUncategorized ? [...tops, UNCATEGORIZED_LABEL] : tops;
}

/** 선택한 대분류 아래 소분류 칩(정렬순). 대분류 직속뿐이면 빈 배열. */
export function pickerSubChips(items: readonly PickerItem[], top: string | null): string[] {
  if (top === null) return [];
  const order = new Map<string, number>();
  for (const it of items) {
    const g = it.categoryGroup;
    if (g && g.top === top && g.sub) order.set(g.sub, g.order);
  }
  return [...order.entries()].sort((a, b) => a[1] - b[1]).map(([s]) => s);
}

/** ↑↓ 이동 — 양 끝에서 멈춤(순환 안 함). 빈 목록은 -1. */
export function moveActiveIndex(cur: number, delta: 1 | -1, length: number): number {
  if (length === 0) return -1;
  return Math.min(length - 1, Math.max(0, cur + delta));
}
