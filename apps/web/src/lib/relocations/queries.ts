import "server-only";
import { z } from "zod";
import { ReleaseOrderDetailsSchema } from "@jhtechsaas/shared";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { RelocationDetails } from "./logic";
import type { RelocationStatus } from "./schema";

export type RelocationRow = {
  id: string;
  company_id: string | null;
  release_order_id: string | null;
  company: string;
  contact_phone: string;
  device_name: string;
  out_address: string;
  in_address: string;
  out_date: string;
  in_date: string;
  status: RelocationStatus;
  memo: string;
  details: RelocationDetails;
  assignee_name: string | null;
  updated_at: string;
};

// 이전 일정 1건 — 조회는 직원 전원(RLS). 없거나 잘못된 id면 null.
export async function getRelocation(id: string): Promise<RelocationRow | null> {
  if (!z.guid().safeParse(id).success) return null;
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("relocations")
    .select(
      "id, company_id, release_order_id, company, contact_phone, device_name, out_address, in_address, out_date, in_date, status, memo, details, updated_at, assignee:assignee_id(name)",
    )
    .eq("id", id)
    .maybeSingle();
  if (error) console.error("[relocations.get]", error);
  if (!data) return null;
  const d = data as Record<string, unknown>;
  // details jsonb → 출고의뢰서 prep 스키마로 정규화(빠진 키는 기본값).
  const prep = ReleaseOrderDetailsSchema.parse({ prep: (d.details as { prep?: unknown } | null)?.prep ?? {} }).prep;
  return {
    ...(d as unknown as Omit<RelocationRow, "details" | "assignee_name">),
    details: { prep },
    assignee_name: (d.assignee as { name?: string | null } | null)?.name ?? null,
  };
}
