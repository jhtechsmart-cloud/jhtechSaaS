"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { ReleaseOrderDetailsSchema } from "@jhtechsaas/shared";
import { requirePermission } from "@/lib/auth/guard";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { buildListSearchOr } from "@/lib/customers/queries";
import { buildRelocationPrefill, type RelocationPrefill } from "./logic";
import { relocationPayloadSchema, relocationStatusSchema, type RelocationPayload } from "./schema";

// 장비 이전 일정 서버 액션 — 등록·수정 권한 = release_orders.write(출고의뢰서와 같음). 전부 세션 클라(RLS).
const requireRelocationWrite = () => requirePermission("release_orders.write");

export type RelocationActionResult = { error: string } | { ok: true; id: string };

export interface RelocationPickerCompany {
  id: string;
  name: string;
  biz_no: string | null;
  ceo: string | null;
  phone: string | null;
  address: string | null;
  assignee_name: string | null;
}

// 고객 검색 — A/S 대행 접수 피커와 같은 검색 규칙. companies RLS 상속(영업은 내 담당 고객만).
export async function searchCompaniesForRelocation(q: string): Promise<RelocationPickerCompany[]> {
  const access = await requireRelocationWrite();
  if (access.status === "forbidden") return [];
  const query = q.trim();
  if (query.length < 2) return [];
  const or = buildListSearchOr(query);
  if (!or) return [];
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("companies_list")
    .select("id,name,biz_no,ceo,phone,address,assignee_name")
    .or(or)
    .order("name")
    .limit(10);
  if (error) {
    console.error("[relocations.search]", error);
    return [];
  }
  return (data ?? []) as RelocationPickerCompany[];
}

// 고객 선택 시 초안 — 그 고객의 최신 발행 출고의뢰서가 있으면 우선, 없으면 고객 정보·보유장비.
export async function getRelocationPrefillAction(companyId: string): Promise<RelocationPrefill | null> {
  const access = await requireRelocationWrite();
  if (access.status === "forbidden") return null;
  if (!z.guid().safeParse(companyId).success) return null;
  const supabase = await createSupabaseServerClient();
  const [companyRes, equipRes, roRes] = await Promise.all([
    supabase.from("companies").select("name, phone, address, address_actual1").eq("id", companyId).maybeSingle(),
    supabase
      .from("company_equipment")
      .select("label, equipment:equipment_id(name)")
      .eq("company_id", companyId)
      .order("created_at", { ascending: true }),
    supabase
      .from("release_orders")
      .select("id, install_address, device_name, contact_phone, details, applications!inner(company_id)")
      .eq("applications.company_id", companyId)
      .eq("status", "issued")
      .order("issued_at", { ascending: false })
      .limit(1),
  ]);
  if (companyRes.error || !companyRes.data) {
    if (companyRes.error) console.error("[relocations.prefill.company]", companyRes.error);
    return null;
  }
  if (equipRes.error) console.error("[relocations.prefill.equipment]", equipRes.error);
  if (roRes.error) console.error("[relocations.prefill.release_order]", roRes.error);
  const equipmentLabels = (equipRes.data ?? [])
    .map((r) => (r.equipment as { name?: string | null } | null)?.name ?? (r.label as string | null) ?? "")
    .filter(Boolean);
  const ro = roRes.data?.[0];
  return buildRelocationPrefill({
    company: companyRes.data,
    equipmentLabels,
    releaseOrder: ro
      ? {
          id: ro.id as string,
          install_address: ro.install_address as string | null,
          device_name: ro.device_name as string | null,
          contact_phone: ro.contact_phone as string | null,
          details: ReleaseOrderDetailsSchema.parse(ro.details ?? {}),
        }
      : null,
  });
}

function firstIssue(e: z.ZodError): string {
  return e.issues[0]?.message ?? "입력값을 확인하세요";
}

export async function createRelocationAction(payload: RelocationPayload): Promise<RelocationActionResult> {
  const access = await requireRelocationWrite();
  if (access.status === "forbidden") return { error: "이전 일정 등록 권한이 없습니다" };
  const parsed = relocationPayloadSchema.safeParse(payload);
  if (!parsed.success) return { error: firstIssue(parsed.error) };
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("relocations")
    .insert({ ...parsed.data, assignee_id: access.userId })
    .select("id")
    .single();
  if (error || !data) {
    console.error("[relocations.create]", error);
    return { error: "이전 일정 저장에 실패했습니다" };
  }
  revalidatePath("/admin/dashboard");
  return { ok: true, id: data.id as string };
}

export async function updateRelocationAction(id: string, payload: RelocationPayload): Promise<RelocationActionResult> {
  const access = await requireRelocationWrite();
  if (access.status === "forbidden") return { error: "이전 일정 수정 권한이 없습니다" };
  if (!z.guid().safeParse(id).success) return { error: "잘못된 요청입니다" };
  const parsed = relocationPayloadSchema.safeParse(payload);
  if (!parsed.success) return { error: firstIssue(parsed.error) };
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.from("relocations").update(parsed.data).eq("id", id).select("id");
  if (error || !data?.length) {
    if (error) console.error("[relocations.update]", error);
    return { error: "이전 일정 저장에 실패했습니다" };
  }
  revalidatePath("/admin/dashboard");
  revalidatePath(`/admin/relocations/${id}`);
  return { ok: true, id };
}

// 상태 변경(예정·완료·취소) — 취소하면 캘린더에서 사라진다(행은 남김).
export async function setRelocationStatusAction(id: string, status: string): Promise<RelocationActionResult> {
  const access = await requireRelocationWrite();
  if (access.status === "forbidden") return { error: "이전 일정 수정 권한이 없습니다" };
  const st = relocationStatusSchema.safeParse(status);
  if (!z.guid().safeParse(id).success || !st.success) return { error: "잘못된 요청입니다" };
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.from("relocations").update({ status: st.data }).eq("id", id).select("id");
  if (error || !data?.length) {
    if (error) console.error("[relocations.status]", error);
    return { error: "상태 변경에 실패했습니다" };
  }
  revalidatePath("/admin/dashboard");
  revalidatePath(`/admin/relocations/${id}`);
  return { ok: true, id };
}
