// 관리자 상단 통합 검색 — 서버 조회. 사용자 세션 클라이언트(RLS)로만 조회하므로
// 영업은 본인 담당 건만, 기사는 볼 수 있는 리포트만 나온다(service_role 사용 금지).
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { buildListSearchOr } from "@/lib/customers/queries";
import {
  buildApplicationSearchOr,
  buildServiceReportSearchOr,
  buildServiceRequestSearchOr,
  type SearchDomain,
} from "./global-search";

export const SEARCH_LIMIT = 10;

export type SearchHit = { id: string; href: string; title: string; sub: string; status: string | null };
export type SearchGroup = { domain: SearchDomain; hits: SearchHit[]; overflow: boolean };

type Row = Record<string, unknown>;
const s = (v: unknown) => (typeof v === "string" ? v : "");

// limit+1로 가져와 초과 여부 판정
function finish(domain: SearchDomain, rows: Row[] | null, map: (r: Row) => SearchHit): SearchGroup {
  const all = rows ?? [];
  return { domain, hits: all.slice(0, SEARCH_LIMIT).map(map), overflow: all.length > SEARCH_LIMIT };
}

async function searchOne(domain: SearchDomain, q: string): Promise<SearchGroup> {
  const supabase = await createSupabaseServerClient();
  const n = SEARCH_LIMIT + 1;
  switch (domain) {
    case "customers": {
      const or = buildListSearchOr(q);
      if (!or) return { domain, hits: [], overflow: false };
      const { data, error } = await supabase
        .from("companies_list")
        .select("id,name,biz_no,ceo,region")
        .or(or)
        .order("name")
        .limit(n);
      if (error) console.error("[search.customers]", error);
      return finish(domain, data as Row[] | null, (r) => ({
        id: s(r.id),
        href: `/admin/customers/${s(r.id)}`,
        title: s(r.name),
        sub: [s(r.biz_no), s(r.ceo), s(r.region)].filter(Boolean).join(" · "),
        status: null,
      }));
    }
    case "applications": {
      const { data, error } = await supabase
        .from("applications")
        .select("id,seq_no,company,status,created_at")
        .or(buildApplicationSearchOr(q))
        .order("created_at", { ascending: false })
        .limit(n);
      if (error) console.error("[search.applications]", error);
      return finish(domain, data as Row[] | null, (r) => ({
        id: s(r.id),
        href: `/admin/applications/${s(r.id)}`,
        title: s(r.company) || "(업체명 없음)",
        sub: s(r.seq_no),
        status: s(r.status) || null,
      }));
    }
    case "service_requests": {
      const { data, error } = await supabase
        .from("service_requests")
        .select("id,seq_no,contact_company,status,created_at")
        .or(buildServiceRequestSearchOr(q))
        .order("created_at", { ascending: false })
        .limit(n);
      if (error) console.error("[search.service_requests]", error);
      return finish(domain, data as Row[] | null, (r) => ({
        id: s(r.id),
        href: `/admin/service-requests/${s(r.id)}`,
        title: s(r.contact_company) || "(업체명 없음)",
        sub: s(r.seq_no),
        status: s(r.status) || null,
      }));
    }
    case "service_reports": {
      const { data, error } = await supabase
        .from("service_reports")
        .select("id,seq_no,customer_name,device_name,status,created_at")
        .or(buildServiceReportSearchOr(q))
        .order("created_at", { ascending: false })
        .limit(n);
      if (error) console.error("[search.service_reports]", error);
      return finish(domain, data as Row[] | null, (r) => ({
        id: s(r.id),
        href: `/admin/service-reports/${s(r.id)}`,
        title: s(r.customer_name) || "(고객명 없음)",
        sub: [s(r.seq_no), s(r.device_name)].filter(Boolean).join(" · "),
        status: s(r.status) || null,
      }));
    }
  }
}

/** 권한이 있는 영역만 병렬 조회. q는 cleanQuery를 거친 값. */
export async function globalSearch(q: string, domains: SearchDomain[]): Promise<SearchGroup[]> {
  return Promise.all(domains.map((d) => searchOne(d, q)));
}
