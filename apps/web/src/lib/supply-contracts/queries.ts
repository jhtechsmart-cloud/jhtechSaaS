import "server-only";
import { z } from "zod";
import {
  buildSupplyContractPrefill,
  SupplyContractDetailsSchema,
  type QuoteLine,
  type SupplyContractDetails,
} from "@jhtechsaas/shared";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { requireQuotesWrite } from "@/lib/auth/guard";
import { canAccessContractScope } from "./form";
import { todayKst } from "@/lib/format/kst";

type SupabaseServer = Awaited<ReturnType<typeof createSupabaseServerClient>>;

export type SupplyContractVersion = {
  id: string;
  version: number;
  status: "draft" | "issued";
  issuedAt: string | null;
  pdfReady: boolean;
};

export type SupplyContractFormData = {
  applicationId: string;
  companyName: string;
  contractId: string | null;
  status: "new" | "draft" | "issued";
  version: number;
  seqNo: string | null;
  details: SupplyContractDetails;
  truncated: boolean;
  versions: SupplyContractVersion[]; // 최신순
  latestIssuedQuoteId: string | null;
  quoteChangedSinceContract: boolean;
};

// 견적 jsonb 줄 — 외부 데이터라 Zod로 좁힌다(잘못된 줄은 버림).
const QuoteLineLoose = z.object({
  name: z.string(),
  unitPrice: z.number(),
  quantity: z.number(),
  kind: z.enum(["included", "extra"]).optional(),
  equipmentId: z.string().optional(),
});

function parseLines(raw: unknown): QuoteLine[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((r) => {
    const p = QuoteLineLoose.safeParse(r);
    return p.success ? [p.data] : [];
  });
}

type IssuedQuote = {
  id: string;
  supply_price: number | string;
  tax_price: number | string;
  delivery_date: string | null;
  items: unknown;
  options: unknown;
};

async function fetchLatestIssuedQuote(supabase: SupabaseServer, applicationId: string): Promise<IssuedQuote | null> {
  const { data } = await supabase
    .from("quotes")
    .select("id, supply_price, tax_price, delivery_date, items, options")
    .eq("application_id", applicationId)
    .eq("status", "issued")
    .order("version", { ascending: false })
    .limit(1)
    .maybeSingle();
  return (data as IssuedQuote | null) ?? null;
}

// 견적 장비 id → 분류명(자기 category 이름 그대로).
async function fetchCategoryNames(supabase: SupabaseServer, equipmentIds: string[]): Promise<Record<string, string>> {
  if (equipmentIds.length === 0) return {};
  const { data: eqs } = await supabase.from("equipment").select("id, category_id").in("id", equipmentIds);
  const eqRows = (eqs ?? []) as { id: string; category_id: string | null }[];
  const catIds = [...new Set(eqRows.flatMap((e) => (e.category_id ? [e.category_id] : [])))];
  if (catIds.length === 0) return {};
  const { data: cats } = await supabase.from("equipment_category").select("id, name").in("id", catIds);
  const nameById = new Map(((cats ?? []) as { id: string; name: string }[]).map((c) => [c.id, c.name]));
  const out: Record<string, string> = {};
  for (const e of eqRows) {
    const n = e.category_id ? nameById.get(e.category_id) : undefined;
    if (n) out[e.id] = n;
  }
  return out;
}

type AppRow = {
  assignee_id: string | null;
  company: string;
  phone: string | null;
  address: string | null;
  biz_no: string | null;
  company_id: string | null;
};

// 의뢰·연결 고객·최신 발행 견적으로 자동채움 계산.
async function buildPrefill(supabase: SupabaseServer, app: AppRow, quote: IssuedQuote | null) {
  let company: { name: string; ceo: string | null; address: string | null; biz_no: string | null; phone: string | null } | null = null;
  if (app.company_id) {
    const { data } = await supabase
      .from("companies")
      .select("name, ceo, address, biz_no, phone")
      .eq("id", app.company_id)
      .maybeSingle();
    company = (data as typeof company) ?? null;
  }
  const items = quote ? parseLines(quote.items) : [];
  const options = quote ? parseLines(quote.options) : [];
  const eqIds = [...new Set(items.flatMap((l) => (l.equipmentId ? [l.equipmentId] : [])))];
  const categoryByEquipmentId = await fetchCategoryNames(supabase, eqIds);
  return buildSupplyContractPrefill({
    company,
    application: { company: app.company, phone: app.phone, address: app.address, biz_no: app.biz_no },
    quote: quote
      ? {
          // numeric(14,2)는 문자열로 올 수 있어 Number() 변환.
          supply_price: Number(quote.supply_price),
          tax_price: Number(quote.tax_price),
          delivery_date: quote.delivery_date,
          items,
          options,
        }
      : null,
    categoryByEquipmentId,
    today: todayKst(),
  });
}

const APP_COLUMNS = "assignee_id, company, phone, address, biz_no, company_id";

// 작성 폼 데이터 — 계약서 행이 없으면 견적 기반 자동채움, 있으면 최신 버전 값.
// 의뢰 접근 불가(RLS가 행을 안 줌) → null.
export async function loadSupplyContractForForm(applicationId: string): Promise<SupplyContractFormData | null> {
  if (!z.guid().safeParse(applicationId).success) return null;
  const supabase = await createSupabaseServerClient();
  const { data: appData } = await supabase.from("applications").select(APP_COLUMNS).eq("id", applicationId).maybeSingle();
  if (!appData) return null;
  const app = appData as AppRow;
  // 계약서 스코프(배정 본인 OR view_all) — 의뢰는 보여도(claim 풀 등) 계약서는 못 본다.
  const access = await requireQuotesWrite();
  if (access.status === "forbidden" || !canAccessContractScope(app.assignee_id, access.userId, access.permissions)) return null;

  const quote = await fetchLatestIssuedQuote(supabase, applicationId);

  const { data: rows } = await supabase
    .from("supply_contracts")
    .select("id, seq_no, version, status, details, pdf_url, issued_at, quote_id")
    .eq("application_id", applicationId)
    .order("version", { ascending: false });
  const all = (rows ?? []) as {
    id: string;
    seq_no: string;
    version: number;
    status: "draft" | "issued";
    details: unknown;
    pdf_url: string | null;
    issued_at: string | null;
    quote_id: string | null;
  }[];
  const latest = all[0] ?? null;
  const versions: SupplyContractVersion[] = all.map((r) => ({
    id: r.id,
    version: r.version,
    status: r.status,
    issuedAt: r.issued_at,
    pdfReady: r.status === "issued" && !!r.pdf_url,
  }));

  const latestIssuedQuoteId = quote?.id ?? null;
  const quoteChangedSinceContract = !!latest && latestIssuedQuoteId !== latest.quote_id;

  // 저장본이 있고 파싱되면 그것을, 아니면(없음·구형 깨짐) 자동채움.
  const stored = latest ? SupplyContractDetailsSchema.safeParse(latest.details) : null;
  let details: SupplyContractDetails;
  let truncated = false;
  if (stored?.success) {
    details = stored.data;
  } else {
    const pre = await buildPrefill(supabase, app, quote);
    details = pre.details;
    truncated = pre.truncated;
  }

  return {
    applicationId,
    companyName: app.company,
    contractId: latest?.id ?? null,
    status: latest ? latest.status : "new",
    version: latest?.version ?? 1,
    seqNo: latest?.seq_no ?? null,
    details,
    truncated,
    versions,
    latestIssuedQuoteId,
    quoteChangedSinceContract,
  };
}

// [견적에서 다시 불러오기] — 최신 발행 견적 기준 자동채움(호출측이 items/amount/deliveryDate만 사용).
export async function loadContractPrefillFromQuote(
  applicationId: string,
): Promise<{ details: SupplyContractDetails; truncated: boolean; quoteId: string } | { error: string }> {
  if (!z.guid().safeParse(applicationId).success) return { error: "잘못된 요청입니다." };
  const supabase = await createSupabaseServerClient();
  const { data: appData } = await supabase.from("applications").select(APP_COLUMNS).eq("id", applicationId).maybeSingle();
  if (!appData) return { error: "의뢰를 찾을 수 없거나 접근 권한이 없습니다." };
  // 계약서 스코프(배정 본인 OR view_all) — 폼 로드와 같은 가드.
  const access = await requireQuotesWrite();
  if (access.status === "forbidden" || !canAccessContractScope((appData as AppRow).assignee_id, access.userId, access.permissions)) {
    return { error: "의뢰를 찾을 수 없거나 접근 권한이 없습니다." };
  }
  const quote = await fetchLatestIssuedQuote(supabase, applicationId);
  if (!quote) return { error: "발행된 견적이 있어야 계약서를 만들 수 있습니다" };
  const pre = await buildPrefill(supabase, appData as AppRow, quote);
  return { details: pre.details, truncated: pre.truncated, quoteId: quote.id };
}
