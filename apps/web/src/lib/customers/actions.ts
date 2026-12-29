"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { PostgrestError } from "@supabase/supabase-js";
import { normalizeBizNo, can } from "@jhtechsaas/shared";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { requireAnyPermission, requireCustomersEdit, requireCustomersDelete } from "@/lib/auth/guard";
import { companyFormSchema, makeCompanyFormSchema, type CompanyFormValues } from "@/lib/customers/schema";
import { hasAnyContact } from "@/lib/customers/validation";
import { getCustomers, customerKpiCounts, type CustomerListRow } from "@/lib/customers/queries";
import { customerListParamsSchema } from "@/lib/customers/list-table";
import { diffEquipment } from "@/lib/customers/equipment-diff";
import { addCompanyEquipmentSchema, toAddRow, type AddCompanyEquipmentInput } from "@/lib/customers/equipment-add";

export type CustomerActionResult = { error: string } | null;

// 보유장비 diff-upsert — 삭제→업데이트→신규 순서로 적용. 에러 시 메시지 반환.
// diff 순수 로직은 equipment-diff.ts(non-server). 여기선 DB 적용만.
async function applyEquipmentDiff(supabase: SupabaseClient, companyId: string, values: CompanyFormValues): Promise<string | null> {
  const { data: existingRows, error: exErr } = await supabase.from("company_equipment").select("id").eq("company_id", companyId);
  if (exErr) return exErr.message;
  const { toDelete, toUpdate, toInsert } = diffEquipment(companyId, (existingRows ?? []).map((r: { id: string }) => r.id), values.equipment);
  if (toDelete.length) {
    const { error } = await supabase.from("company_equipment").delete().in("id", toDelete);
    if (error) return error.message;
  }
  // 제출된 id 중 이 회사 소속 행만 업데이트(cross-company 행 조작 방지).
  // RLS(customers.edit + 부모 company 본인-스코프)도 막지만 company_id 스코프를 앱에서 한 번 더 강제(방어심화).
  const ownedIds = new Set((existingRows ?? []).map((r: { id: string }) => r.id));
  for (const u of toUpdate) {
    const { id, ...rest } = u;
    if (!ownedIds.has(id)) continue; // 타 회사/위조 id는 무시
    const { error } = await supabase
      .from("company_equipment")
      .update(rest)
      .eq("id", id)
      .eq("company_id", companyId);
    if (error) return error.message;
  }
  if (toInsert.length) {
    const { error } = await supabase.from("company_equipment").insert(toInsert);
    if (error) return error.message;
  }
  return null;
}

// 업체 row 변환 — 빈 문자열은 null로 저장(선택 필드 일관성).
function companyRow(v: CompanyFormValues) {
  return {
    name: v.name,
    biz_no: v.biz_no ? normalizeBizNo(v.biz_no) : null,
    ceo: v.ceo || null,
    manager: v.manager || null,
    manager_title: v.manager_title || null,
    phone: v.phone || null,
    email: v.email || null,
    address: v.address || null,
    biz_type: v.biz_type || null,
    biz_item: v.biz_item || null,
    ledger_name: v.ledger_name || null,
    phone1: v.phone1 || null,
    phone2: v.phone2 || null,
    fax: v.fax || null,
    mobile: v.mobile || null,
    address_actual1: v.address_actual1 || null,
    address_actual2: v.address_actual2 || null,
    note: v.note || null,
    // assignee_id는 create/update에서 권한에 따라 별도 처리(여기 미포함).
  };
}

// 23505(unique violation) 여부 확인 — PostgrestError.code는 string 타입으로 정의됨.
function isUniqueViolation(error: PostgrestError): boolean {
  return error.code === "23505";
}

// name_only(회사명 단독 일치)는 차단이 아닌 확인 게이트 — 배너 표시용으로 기존 고객의
// 사업자번호·담당자·주소가 추가로 담긴다(biz_no/name_phone 매치엔 없음).
export type DuplicateHit = {
  company_id: string;
  name: string;
  ceo: string | null;
  match: "biz_no" | "name_phone" | "name_only";
  biz_no?: string | null;
  manager?: string | null;
  address?: string | null;
};

const duplicateHitSchema = z.object({
  company_id: z.guid(),
  name: z.string(),
  ceo: z.string().nullable(),
  match: z.enum(["biz_no", "name_phone", "name_only"]),
  biz_no: z.string().nullable().optional(),
  manager: z.string().nullable().optional(),
  address: z.string().nullable().optional(),
});

// RPC 실행 결과 — 오류 여부와 매치를 구분(게이트는 fail-closed, 자문 조회는 fail-open에 사용).
async function runDuplicateRpc(
  supabase: SupabaseClient,
  input: { bizNo: string; name: string; phone: string; excludeId?: string },
): Promise<{ error: boolean; hit: DuplicateHit | null }> {
  const { data, error } = await supabase.rpc("check_company_duplicate", {
    p_biz_no: input.bizNo || "",
    p_name: input.name || "",
    p_phone: input.phone || "",
    p_exclude_id: input.excludeId ?? null,
  });
  if (error) { console.error("[customers.checkDuplicate]", error); return { error: true, hit: null }; }
  if (data == null) return { error: false, hit: null };
  const parsed = duplicateHitSchema.safeParse(data);
  return { error: false, hit: parsed.success ? parsed.data : null };
}

// 대표 연락처 하나 — 중복 조회 phone 인자로 사용(휴대폰 우선).
function representativeContact(v: { mobile: string; phone1: string; phone: string }): string {
  return v.mobile || v.phone1 || v.phone || "";
}

// 클라이언트(CompanyForm) 실시간 중복 조회 — fail-open(오류 시 null=미차단, 저장 게이트는 아님).
export async function checkCustomerDuplicate(input: {
  bizNo: string; name: string; phone: string; excludeId?: string;
}): Promise<DuplicateHit | null> {
  const access = await requireCustomersEdit();
  if (access.status === "forbidden") return null;
  if (input.excludeId !== undefined && !z.guid().safeParse(input.excludeId).success) return null;
  const supabase = await createSupabaseServerClient();
  const res = await runDuplicateRpc(supabase, input);
  return res.hit;
}

// 등록 후 복귀 허용 경로(#281 A/S 대행 접수에서 "고객 등록" 이탈 → 등록 직후 그 고객으로 접수 계속). 화이트리스트만.
const RETURN_TO_ALLOWED = new Set(["/admin/service-requests/new"]);

// 업체 신규 등록. id는 클라에서 미리 생성한 UUID(uuid()). 장비 저장 실패 시 보상 삭제.
// returnTo(선택): 화이트리스트 경로면 `${returnTo}?company=<id>`로 복귀, 아니면 기본(편집 화면).
export async function createCustomer(
  id: string,
  values: CompanyFormValues,
  returnTo?: string,
): Promise<CustomerActionResult> {
  const access = await requireCustomersEdit();
  if (access.status === "forbidden") return { error: "권한이 없습니다." };
  if (!z.guid().safeParse(id).success) return { error: "잘못된 요청입니다." };
  const parsed = companyFormSchema.safeParse(values);
  if (!parsed.success) return { error: "입력값을 확인하세요." };
  const v = parsed.data;

  // 담당자: view_all 보유자만 폼에서 지정 가능('미배정' 선택은 null 그대로), 그 외는 본인(생성자)으로 강제.
  // (안 하면 영업이 만든 고객이 미배정으로 남아 본인 스코프 SELECT에서 사라짐.)
  const canViewAll = can(access.permissions, "customers.view_all");
  const assigneeId = canViewAll ? v.assignee_id || null : access.userId;

  const supabase = await createSupabaseServerClient();
  // 서버 최종 중복 차단(실시간 조회와 저장 사이 경합 방지). 대표 연락처 하나로 판정.
  // fail-closed: RPC 오류 시 중복 없음으로 간주하지 않고 저장을 중단(DB 백스톱은 biz_no unique뿐 — name+phone은 여기가 유일한 방어선).
  const dupRes = await runDuplicateRpc(supabase, { bizNo: v.biz_no, name: v.name, phone: representativeContact(v) });
  if (dupRes.error) return { error: "중복 확인 중 오류가 발생했습니다. 잠시 후 다시 시도하세요." };
  if (dupRes.hit && dupRes.hit.match !== "name_only") return { error: `이미 등록된 업체입니다: ${dupRes.hit.name}` };
  // 동명(name_only)은 차단이 아닌 확인 게이트 — 확인 플래그 없으면 거부(화면 우회 방지, fail-closed).
  if (dupRes.hit && !v.name_only_confirmed) {
    return { error: `동일한 업체명이 이미 등록돼 있습니다: ${dupRes.hit.name}. 동명의 다른 회사가 맞으면 확인 체크 후 다시 저장하세요.` };
  }
  const { error } = await supabase.from("companies").insert({ id, ...companyRow(v), assignee_id: assigneeId });
  if (error) {
    if (isUniqueViolation(error)) return { error: "이미 등록된 사업자번호입니다." };
    console.error("[customers.create] insert 실패", error);
    return { error: "저장하지 못했습니다." };
  }
  const eqErr = await applyEquipmentDiff(supabase, id, v);
  if (eqErr) {
    // 보상 삭제: 장비 저장 실패 시 방금 생성한 업체 row 제거(고아 방지 + 동일 id 재시도 가능).
    console.error("[customers.create] 장비 저장 실패, 보상 삭제", eqErr);
    await supabase.from("companies").delete().eq("id", id);
    return { error: "보유장비를 저장하지 못했습니다." };
  }
  revalidatePath("/admin/customers");
  if (returnTo && RETURN_TO_ALLOWED.has(returnTo)) redirect(`${returnTo}?company=${id}`);
  redirect(`/admin/customers/${id}/edit`);
}

// 업체 정보 수정. 0행 업데이트 = 동시 삭제 감지.
export async function updateCustomer(id: string, values: CompanyFormValues): Promise<CustomerActionResult> {
  const access = await requireCustomersEdit();
  if (access.status === "forbidden") return { error: "권한이 없습니다." };
  if (!z.guid().safeParse(id).success) return { error: "잘못된 요청입니다." };

  const supabase = await createSupabaseServerClient();
  // 클라(그런더링 리졸버)를 신뢰하지 않으므로 서버도 원본을 조회해 동일 그런더링 규칙으로 재검증한다
  // (사업자번호 미변경 시 체크섬 생략, 대표자·주소·연락처는 원본이 비어 있었으면 빈 값 허용).
  const { data: orig, error: origErr } = await supabase
    .from("companies")
    .select("biz_no,ceo,address,mobile,phone1,phone")
    .eq("id", id)
    .maybeSingle();
  if (origErr) {
    console.error("[customers.update] 원본 조회 실패", origErr);
    return { error: "저장하지 못했습니다." };
  }
  if (!orig) return { error: "이미 삭제되었거나 없는 항목입니다." };
  const editSchema = makeCompanyFormSchema({
    bizNo: orig.biz_no ?? "",
    ceo: orig.ceo ?? "",
    address: orig.address ?? "",
    hasContact: hasAnyContact({ mobile: orig.mobile ?? "", phone1: orig.phone1 ?? "", phone: orig.phone ?? "" }),
  });
  const parsed = editSchema.safeParse(values);
  if (!parsed.success) return { error: "입력값을 확인하세요." };
  const v = parsed.data;

  // view_all 보유자만 assignee_id 변경 가능. 그 외는 patch에 미포함 → 기존 담당 유지.
  // (안 하면 영업이 본인 고객을 타인에게 재배정/유실시킬 수 있음.)
  const canViewAll = can(access.permissions, "customers.view_all");
  const patch = canViewAll
    ? { ...companyRow(v), assignee_id: v.assignee_id || null }
    : companyRow(v);

  // 서버 최종 중복 차단(실시간 조회와 저장 사이 경합 방지). 자기 자신은 제외.
  // fail-closed: RPC 오류 시 중복 없음으로 간주하지 않고 저장을 중단(DB 백스톱은 biz_no unique뿐 — name+phone은 여기가 유일한 방어선).
  const dupRes = await runDuplicateRpc(supabase, { bizNo: v.biz_no, name: v.name, phone: representativeContact(v), excludeId: id });
  if (dupRes.error) return { error: "중복 확인 중 오류가 발생했습니다. 잠시 후 다시 시도하세요." };
  if (dupRes.hit && dupRes.hit.match !== "name_only") return { error: `이미 등록된 업체입니다: ${dupRes.hit.name}` };
  // 동명(name_only)은 차단이 아닌 확인 게이트 — 확인 플래그 없으면 거부(화면 우회 방지, fail-closed).
  if (dupRes.hit && !v.name_only_confirmed) {
    return { error: `동일한 업체명이 이미 등록돼 있습니다: ${dupRes.hit.name}. 동명의 다른 회사가 맞으면 확인 체크 후 다시 저장하세요.` };
  }
  const { data, error } = await supabase.from("companies").update(patch).eq("id", id).select("id");
  if (error) {
    if (isUniqueViolation(error)) return { error: "이미 등록된 사업자번호입니다." };
    console.error("[customers.update] update 실패", error);
    return { error: "저장하지 못했습니다." };
  }
  if (!data || data.length === 0) return { error: "이미 삭제되었거나 없는 항목입니다." };
  const eqErr = await applyEquipmentDiff(supabase, id, v);
  if (eqErr) { console.error("[customers.update] 장비 저장 실패", eqErr); return { error: "보유장비를 저장하지 못했습니다." }; }
  revalidatePath("/admin/customers");
  revalidatePath(`/admin/customers/${id}`);
  // 저장 후 상세 페이지로 복귀(수정 폼 개편 UX — 도착 화면에서 저장 토스트).
  redirect(`/admin/customers/${id}`);
}

// 고객 상세에서 보유장비 1건 추가(카탈로그 장비) — INSERT 1행. 수정 폼의 diff-upsert 경로(id 보존)와 별개.
// 권한 = customers.edit(기존 고객 수정과 동일). 행 스코프는 RLS(부모 고객 담당/전체조회)가 최종 강제.
export async function addCompanyEquipmentAction(input: AddCompanyEquipmentInput): Promise<CustomerActionResult> {
  const access = await requireCustomersEdit();
  if (access.status === "forbidden") return { error: "권한이 없습니다." };
  const parsed = addCompanyEquipmentSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "입력값을 확인하세요." };
  const v = parsed.data;

  const supabase = await createSupabaseServerClient();
  // 비활성·삭제된 장비는 추가 불가(클라 카탈로그는 active만이지만 서버도 확인)
  const { data: eq, error: eqErr } = await supabase.from("equipment").select("id").eq("id", v.equipment_id).eq("status", "active").maybeSingle();
  if (eqErr) {
    console.error("[customers.addEquipment] 장비 조회 실패", eqErr);
    return { error: "보유장비를 추가하지 못했습니다." };
  }
  if (!eq) return { error: "선택한 장비를 찾을 수 없습니다." };
  const { error } = await supabase.from("company_equipment").insert(toAddRow(v));
  if (error) {
    console.error("[customers.addEquipment] insert 실패", error);
    return { error: "보유장비를 추가하지 못했습니다." };
  }
  revalidatePath(`/admin/customers/${v.company_id}`);
  return null;
}

// 업체 삭제. company_equipment는 FK cascade로 자동 삭제.
export async function deleteCustomer(id: string): Promise<CustomerActionResult> {
  const access = await requireCustomersDelete();
  if (access.status === "forbidden") return { error: "권한이 없습니다." };
  if (!z.guid().safeParse(id).success) return { error: "잘못된 요청입니다." };
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.from("companies").delete().eq("id", id).select("id");
  if (error) { console.error("[customers.delete] delete 실패", error); return { error: "삭제하지 못했습니다." }; }
  if (!data || data.length === 0) return { error: "이미 삭제되었거나 없는 항목입니다." };
  revalidatePath("/admin/customers");
  redirect("/admin/customers");
}

// 견적 신청에서 고객 자동 등록 — upsert_company_from_application RPC 위임.
export async function registerFromApplication(applicationId: string): Promise<{ error: string } | { company_id: string; created: boolean }> {
  const access = await requireCustomersEdit();
  if (access.status === "forbidden") return { error: "권한이 없습니다." };
  if (!z.guid().safeParse(applicationId).success) return { error: "잘못된 요청입니다." };
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("upsert_company_from_application", { p_application_id: applicationId });
  if (error) { console.error("[customers.registerFromApp]", error); return { error: "고객 등록에 실패했습니다." }; }
  // 외부(RPC) 응답은 직접 신뢰 금지 — Zod로 형태 검증(CLAUDE.md).
  const parsed = z.object({ company_id: z.guid(), created: z.boolean() }).safeParse(data);
  if (!parsed.success) { console.error("[customers.registerFromApp] RPC 응답 형식 오류", data); return { error: "고객 등록 응답이 올바르지 않습니다." }; }
  return parsed.data;
}

// 견적 신청 검색 서버 액션 — ApplicationPicker(클라이언트)에서 호출.
// queries.ts는 server-only라 직접 import 불가 → server action으로 래핑.
export async function searchApplicationsAction(query: string): Promise<{ error: string } | unknown[]> {
  // 페이지 진입 권한(customers.edit)과 맞춤. 검색 범위는 RPC가 판정: view_all=전체, edit=본인이 볼 수 있는 의뢰만.
  const access = await requireAnyPermission(["customers.view_all", "customers.edit"]);
  if (access.status === "forbidden") return { error: "권한이 없습니다." };
  const { searchApplicationsForCustomer } = await import("@/lib/customers/queries");
  return searchApplicationsForCustomer(query);
}


// 고객 목록 테이블 — 클라(TanStack Query)가 호출. 가드 + zod 검증(직접 POST 방어).
export async function fetchCustomers(raw: unknown): Promise<{ rows: CustomerListRow[]; total: number }> {
  const access = await requireCustomersEdit();
  if (access.status === "forbidden") return { rows: [], total: 0 };
  const parsed = customerListParamsSchema.safeParse(raw ?? {});
  if (!parsed.success) return { rows: [], total: 0 };
  return getCustomers({ ...parsed.data, userId: access.userId });
}

export async function fetchCustomerKpis(): Promise<{ total: number; trading: number; unassigned: number; recent: number }> {
  const access = await requireCustomersEdit();
  if (access.status === "forbidden") return { total: 0, trading: 0, unassigned: 0, recent: 0 };
  return customerKpiCounts();
}
