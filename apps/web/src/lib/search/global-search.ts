// 관리자 상단 통합 검색 — 순수 헬퍼(Supabase 의존 없음, 단위테스트 대상).
// 실제 조회는 queries.ts가 사용자 권한(RLS)으로 수행한다. 여기서는 "무엇을 어떤 조건으로 찾을지"만 정한다.
import { can, type PermissionKey } from "@jhtechsaas/shared";

export type SearchDomain = "customers" | "applications" | "service_requests" | "service_reports";

const MAX_LEN = 50;

/** 검색어 정리 — PostgREST .or()·ilike 메타문자(,()%_*\") 제거로 필터 주입·파싱 오류 차단. 비면 null. */
export function cleanQuery(q: string | undefined | null): string | null {
  const cleaned = (q ?? "").replace(/[,()%_*\\"]/g, "").trim().slice(0, MAX_LEN);
  return cleaned === "" ? null : cleaned;
}

// 검색 대상별 권한 = 사이드바 메뉴 노출 조건과 동일(layout.tsx). 메뉴에 없는 영역은 검색에도 안 나온다.
const DOMAIN_PERMS: [SearchDomain, PermissionKey[]][] = [
  ["customers", ["customers.edit", "customers.view_all"]],
  ["applications", ["applications.view_all", "applications.assign", "applications.status", "applications.claim"]],
  ["service_requests", ["service_requests.view_all", "service_requests.status", "service_requests.claim", "service_requests.create"]],
  [
    "service_reports",
    ["service_reports.write", "service_reports.view", "service_reports.view_all", "service_reports.approve", "service_reports.complete"],
  ],
];

export function searchDomains(perms: readonly string[]): SearchDomain[] {
  return DOMAIN_PERMS.filter(([, keys]) => keys.some((k) => can(perms as PermissionKey[], k))).map(([d]) => d);
}

// 사업자번호는 저장 형식(하이픈 유무)이 섞여 있어, 숫자·하이픈·공백만으로 된 검색어(숫자 3자리 이상)는
// 숫자만으로도 한 번 더 찾는다. 'REQ-2026' 같은 접수번호 검색이 사업자번호 '2026' 포함 건까지 끌어오지 않게 제한.
// 반대 방향(숫자 10자리로 검색 → 하이픈 넣어 저장된 옛 행)도 찾도록 10자리면 3-2-5 형식을 추가한다.
function withDigits(parts: string[], col: string, q: string): string {
  const digits = q.replace(/\D/g, "");
  if (/^[\d\s-]+$/.test(q) && digits.length >= 3 && digits !== q) parts.push(`${col}.ilike.%${digits}%`);
  if (/^\d{10}$/.test(q)) parts.push(`${col}.eq.${q.slice(0, 3)}-${q.slice(3, 5)}-${q.slice(5)}`);
  return parts.join(",");
}

/** 고객(companies_list) — 고객 목록 검색(buildListSearchOr)과 같은 칸을 보되, 숫자 비교는
 *  숫자·하이픈만 입력했을 때로 제한('REQ-2026'이 연락처에 2026이 든 고객을 끌어오지 않게). */
export function buildCustomerSearchOr(q: string): string {
  const parts = [`name.ilike.%${q}%`, `ledger_name.ilike.%${q}%`, `ceo.ilike.%${q}%`, `manager.ilike.%${q}%`];
  const digits = q.replace(/\D/g, "");
  if (/^[\d\s-]+$/.test(q) && digits.length >= 3) parts.push(`search_digits.ilike.%${digits}%`);
  if (/^\d{1,9}$/.test(q)) parts.push(`ledger_no.eq.${q}`);
  return parts.join(",");
}

/** q는 cleanQuery를 거친 값이어야 한다. */
export function buildApplicationSearchOr(q: string): string {
  return withDigits([`company.ilike.%${q}%`, `seq_no.ilike.%${q}%`, `biz_no.ilike.%${q}%`], "biz_no", q);
}

export function buildServiceRequestSearchOr(q: string): string {
  return withDigits([`contact_company.ilike.%${q}%`, `seq_no.ilike.%${q}%`, `biz_no.ilike.%${q}%`], "biz_no", q);
}

export function buildServiceReportSearchOr(q: string): string {
  return withDigits(
    [`customer_name.ilike.%${q}%`, `seq_no.ilike.%${q}%`, `device_name.ilike.%${q}%`, `customer_biz_no.ilike.%${q}%`],
    "customer_biz_no",
    q,
  );
}
