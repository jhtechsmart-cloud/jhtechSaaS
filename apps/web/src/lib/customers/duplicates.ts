import "server-only";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { normalizeCompanyName } from "./validation";
import { fetchAllPages } from "@/lib/supabase/fetch-all";

export type DupCompany = { id: string; name: string; biz_no: string | null; ceo: string | null };
export type DupGroup = { key: string; kind: "biz_no" | "name" | "no_biz"; companies: DupCompany[] };

// view_all 권한 전제(호출 측 requireCustomersViewAll 가드). 전 고객을 사업자번호·회사명으로
// 그룹핑해 중복 의심군만 반환(읽기 전용 — 병합은 범위 밖). 회사명 정규화는 등록 시 실시간 검증과
// 동일 규칙(normalizeCompanyName)을 재사용해 기준을 단일화한다.
export async function getDuplicateGroups(): Promise<DupGroup[]> {
  const supabase = await createSupabaseServerClient();
  // 1,000행 상한(max_rows)을 넘는 전 고객을 나눠 받는다(안 그러면 이름순 1,000번째 이후 중복을 못 찾음).
  const { data, error } = await fetchAllPages((from, to) =>
    supabase.from("companies").select("id,name,biz_no,ceo").order("name").order("id").range(from, to),
  );
  // 신뢰 소스 페이지 — 장애를 "중복 없음"으로 위장하면 안 됨(빈 배열 반환 금지). 던져서 에러 바운더리로.
  // (data가 null/빈 배열인 정상 빈 결과와는 구분 — 그건 그대로 빈 그룹 반환.)
  if (error) {
    console.error("[customers.duplicates]", error);
    throw new Error(`중복 고객 조회 실패: ${error.message}`);
  }
  const rows = data ?? [];

  const byBiz = new Map<string, DupCompany[]>();
  const byName = new Map<string, DupCompany[]>();
  const noBiz: DupCompany[] = [];

  for (const c of rows) {
    if (c.biz_no) {
      const g = byBiz.get(c.biz_no) ?? [];
      g.push(c);
      byBiz.set(c.biz_no, g);
    } else {
      noBiz.push(c);
    }
    const nk = normalizeCompanyName(c.name);
    const gn = byName.get(nk) ?? [];
    gn.push(c);
    byName.set(nk, gn);
  }

  const groups: DupGroup[] = [];
  for (const [key, companies] of byBiz) {
    if (companies.length > 1) groups.push({ key, kind: "biz_no", companies });
  }
  for (const [key, companies] of byName) {
    if (companies.length > 1) groups.push({ key, kind: "name", companies });
  }
  if (noBiz.length > 0) {
    groups.push({ key: "(사업자번호 없음)", kind: "no_biz", companies: noBiz });
  }
  return groups;
}
