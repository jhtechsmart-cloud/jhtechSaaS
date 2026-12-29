import type { CategoryNode } from "./category-tree";

// 장비 선택 드롭다운(<optgroup>) 그룹화 순수 로직 — 견적 장비 선택·고객 보유장비 선택 공용.
// 서버가 장비마다 categoryGroup(라벨+정렬키)을 계산해 내려주고, 클라는 groupEquipmentOptions로 묶기만 한다.

export const UNCATEGORIZED_LABEL = "미분류";

/** 클라 직렬화 가능한 그룹 키 — label은 표시용, order는 대분류→소분류 정렬키. */
export interface EquipmentGroupKey {
  label: string;
  order: number;
  top: string; // 대분류명(모달 분류 탭용)
  sub: string | null; // 소분류명(대분류 직속이면 null)
}

export interface EquipmentOptionGroup<T> {
  label: string;
  items: T[];
}

// sort_order가 이 값 미만이라는 가정으로 (대분류 sort × 이 값 + 소분류 sort) 단일 숫자 키를 만든다.
const ORDER_STRIDE = 100_000;

export function resolveEquipmentGroup(
  categoryId: string | null | undefined,
  nodes: CategoryNode[],
): EquipmentGroupKey | null {
  if (!categoryId) return null;
  const node = nodes.find((n) => n.id === categoryId);
  if (!node) return null;
  if (node.parent_id === null) return { label: node.name, order: node.sort_order * ORDER_STRIDE, top: node.name, sub: null };
  const parent = nodes.find((n) => n.id === node.parent_id);
  if (!parent) return { label: node.name, order: node.sort_order, top: node.name, sub: null };
  return { label: `${parent.name} › ${node.name}`, order: parent.sort_order * ORDER_STRIDE + node.sort_order + 1,
    top: parent.name,
    sub: node.name,
  };
}

export function groupEquipmentOptions<T extends { name: string; categoryGroup?: EquipmentGroupKey | null }>(
  items: readonly T[],
): EquipmentOptionGroup<T>[] {
  const map = new Map<string, { order: number; items: T[] }>();
  const uncategorized: T[] = [];
  for (const it of items) {
    const g = it.categoryGroup;
    if (!g) {
      uncategorized.push(it);
      continue;
    }
    const cur = map.get(g.label);
    if (cur) cur.items.push(it);
    else map.set(g.label, { order: g.order, items: [it] });
  }
  const byName = (a: T, b: T) => a.name.localeCompare(b.name, "ko");
  const groups = [...map.entries()]
    .sort((a, b) => a[1].order - b[1].order || a[0].localeCompare(b[0], "ko"))
    .map(([label, v]) => ({ label, items: [...v.items].sort(byName) }));
  if (uncategorized.length > 0) groups.push({ label: UNCATEGORIZED_LABEL, items: uncategorized.sort(byName) });
  return groups;
}
