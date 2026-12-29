"use server";
import { SupplyContractDetailsSchema, type SupplyContractDetails } from "@jhtechsaas/shared";
import { requireQuotesWrite } from "@/lib/auth/guard";
import { loadContractPrefillFromQuote } from "./queries";

export type ContractReloadResult =
  | { error: string }
  | { details: SupplyContractDetails; truncated: boolean; quoteId: string };

// [견적에서 다시 불러오기] — queries.ts는 server-only라 클라가 직접 못 부른다. 권한 가드 후 위임만 한다.
export async function reloadContractFromQuoteAction(applicationId: string): Promise<ContractReloadResult> {
  const access = await requireQuotesWrite();
  if (access.status === "forbidden") return { error: "계약서 작성 권한이 없습니다." };
  const res = await loadContractPrefillFromQuote(applicationId);
  if ("error" in res) return res;
  // 직렬화 경계를 넘기 전 스키마로 한 번 더 확인.
  const parsed = SupplyContractDetailsSchema.safeParse(res.details);
  if (!parsed.success) return { error: "견적 내용을 계약서에 채우지 못했습니다." };
  return { details: parsed.data, truncated: res.truncated, quoteId: res.quoteId };
}
