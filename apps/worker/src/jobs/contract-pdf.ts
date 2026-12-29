import type { SupabaseClient } from "@supabase/supabase-js";
import { CURRENT_TERMS_VERSION, SupplyContractDetailsSchema } from "@jhtechsaas/shared";
import { renderContractHtml, type ContractHtmlData } from "./contract-html";
import { buildContractPdf } from "./render-contract-pdf";
import {
  getContractBorderDataUri,
  getContractFooterLogoDataUri,
  getContractOrnamentDataUri,
  getContractTitleFontDataUri,
  getFontDataUri,
} from "./assets";

// 계약서 PDF에 들어가는 번들 자산 묶음(하니스와 공용).
export async function loadContractAssets(): Promise<ContractHtmlData["assets"]> {
  return {
    font: await getFontDataUri(),
    titleFont: await getContractTitleFontDataUri(),
    border: await getContractBorderDataUri(),
    ornament: await getContractOrnamentDataUri(),
    footerLogo: await getContractFooterLogoDataUri(),
  };
}

// 발행된 상품공급계약서 → PDF 생성 → supply-contracts 버킷 `<id>.pdf` 업로드 → pdf_url 기록.
export async function processContractPdfJob(
  supabase: SupabaseClient,
  payload: Record<string, unknown>,
): Promise<void> {
  const id = typeof payload.supply_contract_id === "string" ? payload.supply_contract_id : null;
  if (!id) throw new Error("payload.supply_contract_id 누락");

  const { data: row, error } = await supabase
    .from("supply_contracts")
    .select("status, details, terms_version, pdf_url")
    .eq("id", id)
    .single();
  if (error || !row) throw new Error(`계약서 조회 실패: ${error?.message ?? "없음"}`);
  const r = row as { status: string; details: unknown; terms_version: string | null; pdf_url: string | null };

  // 발행본만 PDF 대상. 이미 PDF가 기록됐으면(재시도·중복 잡) 다시 만들지 않는다.
  if (r.status !== "issued") return;
  if (r.pdf_url) return;

  // DB RPC는 개수·키만 검사하므로 여기서 스키마 전체 검증 — 금액이 깨졌으면 NaN을 찍지 말고 잡 실패로.
  const details = SupplyContractDetailsSchema.parse(r.details);
  const html = renderContractHtml({
    details,
    termsVersion: r.terms_version ?? CURRENT_TERMS_VERSION,
    assets: await loadContractAssets(),
  });
  const pdf = await buildContractPdf(html);

  const path = `${id}.pdf`;
  // upsert: 같은 경로 원자적 교체(remove 후 upload는 사이에 파일이 없는 창이 생김). 워커는 service_role이라 스토리지 RLS 무관.
  const up = await supabase.storage
    .from("supply-contracts")
    .upload(path, pdf, { contentType: "application/pdf", upsert: true });
  if (up.error) throw new Error(`PDF 업로드 실패: ${up.error.message}`);
  // pdf_url이 비어 있을 때만 기록(동시 잡이 먼저 썼으면 그대로 둔다 — 경로가 같아 내용도 같은 발행본).
  const { error: uErr } = await supabase
    .from("supply_contracts")
    .update({ pdf_url: path })
    .eq("id", id)
    .is("pdf_url", null);
  if (uErr) throw new Error(`pdf_url 기록 실패: ${uErr.message}`);
}
