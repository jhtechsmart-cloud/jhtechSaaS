"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { SupplyContractDetailsSchema } from "@jhtechsaas/shared";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { requireQuotesWrite } from "@/lib/auth/guard";

export type SupplyContractSaveResult = { error: string } | { id: string };
export type SupplyContractActionResult = { error: string } | null;

// RPC가 raise한 안내(P0001)·권한거부(42501)·검증오류(22023)만 사용자에게 노출, 그 외는 일반 문구로 마스킹.
function raisedMessage(error: { code?: string; message?: string }, fallback: string): string {
  const raised = error.code === "P0001" || error.code === "42501" || error.code === "22023";
  return raised ? (error.message || fallback).slice(0, 200) : fallback;
}

// 계약서 임시저장 — 권한·행 스코프는 RPC가 최종 검증, 액션에서도 가드 재호출(직접 POST 대비).
export async function saveSupplyContractAction(
  applicationId: string,
  details: unknown,
  quoteId?: string,
): Promise<SupplyContractSaveResult> {
  const access = await requireQuotesWrite();
  if (access.status === "forbidden") return { error: "계약서 작성 권한이 없습니다." };
  if (!z.guid().safeParse(applicationId).success) return { error: "잘못된 요청입니다." };
  if (quoteId !== undefined && !z.guid().safeParse(quoteId).success) return { error: "잘못된 요청입니다." };
  const parsed = SupplyContractDetailsSchema.safeParse(details);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "입력값을 확인하세요." };

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("upsert_supply_contract", {
    p_application_id: applicationId,
    p_details: parsed.data,
    ...(quoteId ? { p_quote_id: quoteId } : {}),
  });
  if (error) {
    console.error("[supply-contracts.save] RPC 실패", error);
    return { error: raisedMessage(error, "계약서를 저장하지 못했습니다.") };
  }
  if (typeof data !== "string" || !data) return { error: "계약서를 저장하지 못했습니다." };
  revalidatePath(`/admin/applications/${applicationId}`);
  return { id: data };
}

// 계약서 발행 — draft→issued. RPC가 PDF 잡을 등록한다.
export async function issueSupplyContractAction(
  applicationId: string,
  contractId: string,
): Promise<SupplyContractActionResult> {
  const access = await requireQuotesWrite();
  if (access.status === "forbidden") return { error: "계약서 발행 권한이 없습니다." };
  if (!z.guid().safeParse(contractId).success || !z.guid().safeParse(applicationId).success) {
    return { error: "잘못된 요청입니다." };
  }
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("issue_supply_contract", { p_id: contractId });
  if (error) {
    console.error("[supply-contracts.issue] RPC 실패", error);
    return { error: raisedMessage(error, "계약서를 발행하지 못했습니다.") };
  }
  revalidatePath(`/admin/applications/${applicationId}`, "layout");
  return null;
}

// PDF 준비 여부(폴링용) — 발행 후 워커가 비동기로 만든다. RLS가 행 스코프를 통제.
export async function isSupplyContractPdfReady(contractId: string): Promise<boolean> {
  const access = await requireQuotesWrite();
  if (access.status === "forbidden") return false;
  if (!z.guid().safeParse(contractId).success) return false;
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.from("supply_contracts").select("pdf_url, status").eq("id", contractId).maybeSingle();
  const row = data as { pdf_url?: string | null; status?: string } | null;
  return !!row && row.status === "issued" && !!row.pdf_url;
}

// 발행본 PDF 서명 URL(5분). 버킷 정책이 행 스코프를 한 번 더 막는다.
export async function getSupplyContractPdfUrl(contractId: string): Promise<string | null> {
  const access = await requireQuotesWrite();
  if (access.status === "forbidden") return null;
  if (!z.guid().safeParse(contractId).success) return null;
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.from("supply_contracts").select("pdf_url, status").eq("id", contractId).maybeSingle();
  const row = data as { pdf_url?: string | null; status?: string } | null;
  if (!row || row.status !== "issued" || !row.pdf_url) return null;
  const { data: signed } = await supabase.storage.from("supply-contracts").createSignedUrl(row.pdf_url, 300);
  return signed?.signedUrl ?? null;
}
