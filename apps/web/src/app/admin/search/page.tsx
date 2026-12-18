import Link from "next/link";
import { requireAnyConsoleCapability } from "@/lib/auth/guard";
import { cleanQuery, searchDomains, type SearchDomain } from "@/lib/search/global-search";
import { globalSearch, SEARCH_LIMIT, type SearchGroup } from "@/lib/search/queries";
import { APPLICATION_STATUS_META } from "@/lib/application-status";
import { STATUS_META, type RequestStatus } from "@/lib/request-status";
import { SERVICE_REPORT_STATUS_LABEL, type ServiceReportStatus } from "@/lib/service-reports/status";

// 관리자 상단 통합 검색 결과 — 고객·견적 의뢰·A/S 신청·서비스 리포트를 묶음별로.
// 권한 없는 영역은 조회하지 않고(사이드바 노출 조건과 동일), 조회 자체도 RLS를 따른다.
const DOMAIN_LABEL: Record<SearchDomain, string> = {
  customers: "고객",
  applications: "견적 의뢰",
  service_requests: "A/S 신청",
  service_reports: "서비스 리포트",
};

function statusLabel(domain: SearchDomain, status: string | null): string | null {
  if (!status) return null;
  if (domain === "applications") return APPLICATION_STATUS_META[status as keyof typeof APPLICATION_STATUS_META]?.label ?? null;
  if (domain === "service_requests") return STATUS_META[status as RequestStatus]?.label ?? null;
  if (domain === "service_reports") return SERVICE_REPORT_STATUS_LABEL[status as ServiceReportStatus] ?? null;
  return null;
}

export default async function AdminSearchPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const access = await requireAnyConsoleCapability();
  if (access.status === "forbidden") return null; // 레이아웃이 이미 403 패널을 그린다

  const sp = await searchParams;
  // q가 여러 번 오면 첫 값 — 상단 검색창(useSearchParams.get)과 같은 규칙
  const raw = Array.isArray(sp.q) ? (sp.q[0] ?? "") : (sp.q ?? "");
  const q = cleanQuery(raw);
  const domains = searchDomains(access.permissions);
  const groups: SearchGroup[] = q ? await globalSearch(q, domains) : [];
  const shown = groups.reduce((n, g) => n + g.hits.length, 0);
  const more = groups.some((g) => g.overflow);
  const failed = groups.some((g) => g.error);

  return (
    <section className="flex flex-col gap-5">
      <div>
        <h1 className="text-h1 font-semibold text-text">통합 검색</h1>
        <p className="mt-0.5 text-small text-muted">
          {q
            ? `“${q}” 검색 결과 ${shown}건${more ? " 이상" : ""}${failed ? " (일부 영역 조회 실패)" : ""}`
            : "업체명, 접수번호(REQ-·SR-), 사업자번호, 장비명으로 찾을 수 있습니다."}
        </p>
      </div>

      {q && domains.length === 0 && (
        <p className="rounded-md border border-border bg-surface p-6 text-small text-muted">검색할 수 있는 메뉴 권한이 없습니다.</p>
      )}

      {groups.map((g) => (
        <div key={g.domain} className="rounded-md border border-border bg-surface" data-testid={`search-group-${g.domain}`}>
          <div className="flex items-center justify-between border-b border-border px-4 py-2.5">
            <h2 className="text-body font-semibold text-text">
              {DOMAIN_LABEL[g.domain]} <span className="font-mono tabular-nums text-muted">{g.hits.length}{g.overflow ? "+" : ""}</span>
            </h2>
            {g.overflow && g.domain === "customers" && q && (
              <Link href={`/admin/customers?q=${encodeURIComponent(q)}`} className="text-small text-accent hover:underline">
                고객 목록에서 전체 보기
              </Link>
            )}
          </div>
          {g.error ? (
            <p className="px-4 py-3 text-small text-danger">검색 중 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.</p>
          ) : g.hits.length === 0 ? (
            <p className="px-4 py-3 text-small text-muted">결과 없음</p>
          ) : (
            <ul className="divide-y divide-border">
              {g.hits.map((h) => {
                const st = statusLabel(g.domain, h.status);
                return (
                  <li key={h.id}>
                    <Link href={h.href} className="flex items-center gap-3 px-4 py-2.5 hover:bg-surface-2">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-body font-medium text-text">{h.title}</span>
                        {h.sub && <span className="block truncate font-mono text-small tabular-nums text-muted">{h.sub}</span>}
                      </span>
                      {st && <span className="shrink-0 rounded-full bg-surface-2 px-2.5 py-0.5 text-small text-muted">{st}</span>}
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
          {g.overflow && g.domain !== "customers" && (
            <p className="border-t border-border px-4 py-2 text-small text-muted">
              최근 {SEARCH_LIMIT}건만 표시합니다. 검색어를 더 구체적으로 입력해 주세요.
            </p>
          )}
        </div>
      ))}
    </section>
  );
}
