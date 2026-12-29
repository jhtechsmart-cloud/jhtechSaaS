import type { ReportTabKey } from "./report-tabs";

// 서비스 리포트 목록 검색(업체명·증상) 순수 헬퍼 — 필터는 서버(Supabase 쿼리)에서 건다(300건 창 밖도 검색).
// 증상 검색 = 고장 분류(faults text[], 고정 사전 항목) 부분일치 + 진단(diagnosis)·조치 내용(action_text)·후속 메모(follow_memo) ilike
//            + 사용 부품 이름(DB computed field service_report_parts_text — parts jsonb는 직접 ilike 불가).
// 배열 원소는 SQL로 부분일치가 불가능하므로 사전 항목에서 검색어를 포함한 항목을 골라 `ov`(겹침)로 건다.

const MAX_TERM_LEN = 50;

/** ilike 와일드카드(%·_·\)만 제거 — 업체명의 괄호 등 일반 문자는 보존("(주)" 검색 가능). */
export function sanitizeCompanyTerm(raw: string | null | undefined): string {
  return (raw ?? "").replace(/[%_\\]/g, "").trim().slice(0, MAX_TERM_LEN);
}

/** PostgREST or() 문자열에 넣는 값 — 구분자(, ( ) ")·와일드카드까지 제거. */
export function sanitizeSymptomTerm(raw: string | null | undefined): string {
  return (raw ?? "").replace(/[,()"%_*\\]/g, "").trim().slice(0, MAX_TERM_LEN);
}

/** 사전 항목 중 검색어를 포함하는 것(대소문자 무시). */
export function matchFaultItems(term: string, faultItems: readonly string[]): string[] {
  const t = term.toLowerCase();
  if (!t) return [];
  return faultItems.filter((f) => f.toLowerCase().includes(t));
}

/** or() 필터 문자열. 검색어가 비면 null. 배열 리터럴은 항목을 큰따옴표로 감싼다(항목 내 괄호·쉼표 보호). */
export function buildSymptomOr(raw: string | null | undefined, faultItems: readonly string[]): string | null {
  const term = sanitizeSymptomTerm(raw);
  if (!term) return null;
  const parts = [
    `diagnosis.ilike.%${term}%`,
    `action_text.ilike.%${term}%`,
    `follow_memo.ilike.%${term}%`,
    `service_report_parts_text.ilike.%${term}%`,
  ];
  const matched = matchFaultItems(term, faultItems).map((f) => f.replace(/["\\]/g, ""));
  if (matched.length > 0) parts.push(`faults.ov.{${matched.map((f) => `"${f}"`).join(",")}}`);
  return parts.join(",");
}

/** 목록 URL — 탭·기간·검색어를 모두 보존(빈 값은 생략). */
export function buildReportListHref(p: {
  tab: ReportTabKey;
  period: "all" | "month";
  q?: string;
  sym?: string;
}): string {
  const sp = new URLSearchParams();
  sp.set("tab", p.tab);
  if (p.tab === "completed" && p.period === "month") sp.set("period", "month");
  const q = (p.q ?? "").trim();
  const sym = (p.sym ?? "").trim();
  if (q) sp.set("q", q);
  if (sym) sp.set("sym", sym);
  return `/admin/service-reports?${sp.toString()}`;
}
