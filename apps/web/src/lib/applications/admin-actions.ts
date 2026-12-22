"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { requirePermission, requireApplicationsConsole } from "@/lib/auth/guard";
import {
  listApplicationsPage,
  type ListScope,
  type ApplicationListRow,
} from "./admin-queries";
import { applicationStatusSchema } from "./status-schema";
import { contractEquipmentNotice, type ContractEquipmentNotice } from "./contract-equipment";
import { pageParamsSchema } from "./page-params";
import { nextStatusOnAssign } from "./assign-logic";
import { RESOLVABLE_FIELDS, type ResolvableField } from "./company-match";
import type { ApplicationStatus } from "@/lib/customers/history";

export type ApplicationActionResult = { error: string } | { ok: true; companyId?: string; notice?: ContractEquipmentNotice };

const FAIL = "처리에 실패했습니다(권한이 없거나 대상이 없습니다)";

// 담당 배정 — applications.assign 필요. new면 assigned로, 해제(null)면 assigned→new auto-bump.
export async function assignApplication(
  id: string,
  assigneeId: string | null,
): Promise<ApplicationActionResult> {
  const access = await requirePermission("applications.assign");
  if (access.status === "forbidden") return { error: "권한이 없습니다" };
  const supabase = await createSupabaseServerClient();

  // 현재 status 조회 → auto-bump 판정. (단일테넌트 admin=users.manage라 SELECT 가능.)
  const { data: cur } = await supabase
    .from("applications").select("status").eq("id", id).maybeSingle();
  if (!cur) return { error: "신청을 찾을 수 없습니다" };

  const patch: { assignee_id: string | null; status?: string } = { assignee_id: assigneeId };
  const bumped = nextStatusOnAssign(cur.status as ApplicationStatus, assigneeId);
  if (bumped) patch.status = bumped; // new→assigned(배정) / assigned→new(해제)

  const { data, error } = await supabase
    .from("applications").update(patch).eq("id", id).select("id");
  if (error || !data || data.length === 0) return { error: FAIL };

  await propagateAssigneeToCompany(supabase, id);
  revalidatePath(`/admin/applications/${id}`);
  revalidatePath("/admin/applications");
  return { ok: true };
}

// 견적 담당자 → 연결 고객 담당영업 전파(단방향·fill-if-empty). DEFINER RPC가 권한 게이트+RLS 우회.
// 배정 자체는 이미 성공했으므로 전파 실패는 비치명적(로그만). 채워진 고객 페이지는 재검증.
async function propagateAssigneeToCompany(
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>,
  applicationId: string,
): Promise<void> {
  const { data, error } = await supabase.rpc("sync_company_assignee_from_application", {
    p_application_id: applicationId,
  });
  if (error) {
    console.error("[applications.syncCompanyAssignee]", error);
    return;
  }
  const companyId = data as string | null;
  if (companyId) revalidatePath(`/admin/customers/${companyId}`);
}

// 미배정 신청을 본인 담당으로 가져오기(self-claim) — applications.claim 필요.
// assignee_id IS NULL 가드로 이미 배정된 건은 0행(거짓성공 방지). new면 assigned로 auto-bump.
export async function claimApplication(id: string): Promise<ApplicationActionResult> {
  const access = await requirePermission("applications.claim");
  if (access.status === "forbidden") return { error: "권한이 없습니다" };
  const supabase = await createSupabaseServerClient();

  const { data: cur } = await supabase
    .from("applications").select("status,assignee_id").eq("id", id).maybeSingle();
  if (!cur) return { error: "신청을 찾을 수 없습니다" };
  if (cur.assignee_id) return { error: "이미 다른 담당자가 배정된 신청입니다" };

  const patch: { assignee_id: string; status?: string } = { assignee_id: access.userId };
  const bumped = nextStatusOnAssign(cur.status as ApplicationStatus, access.userId);
  if (bumped) patch.status = bumped; // new→assigned

  // .is(assignee_id,null) = 동시 claim 원자 가드(둘이 동시에 눌러도 한쪽만 1행).
  const { data, error } = await supabase
    .from("applications").update(patch).eq("id", id).is("assignee_id", null).select("id");
  if (error || !data || data.length === 0) return { error: FAIL };

  await propagateAssigneeToCompany(supabase, id);
  revalidatePath(`/admin/applications/${id}`);
  revalidatePath("/admin/applications");
  return { ok: true };
}

// 상태 변경 — applications.status 필요. 자유전이(4상태). 0행이면 거짓성공 대신 에러.
export async function updateApplicationStatus(
  id: string,
  status: string,
): Promise<ApplicationActionResult> {
  const access = await requirePermission("applications.status");
  if (access.status === "forbidden") return { error: "권한이 없습니다" };
  const parsed = applicationStatusSchema.safeParse(status);
  if (!parsed.success) return { error: "유효하지 않은 상태입니다" };
  const supabase = await createSupabaseServerClient();
  // 담당자 미배정이면 상태 변경 차단(UI 가드의 서버 짝 — 직접 POST 방어).
  const { data: cur } = await supabase
    .from("applications").select("assignee_id,status").eq("id", id).maybeSingle();
  if (!cur) return { error: "신청을 찾을 수 없습니다" };
  if (!cur.assignee_id) return { error: "담당자를 먼저 배정해주세요" };
  // 계약완료 전환이면 DB 트리거가 견적 장비를 보유장비로 등록한다 — 전후 대수로 결과를 안내.
  const from = applicationStatusSchema.safeParse(cur.status);
  const toContract = from.success && parsed.data === "delivered" && from.data !== "delivered";
  const before = toContract ? await countContractEquipment(id) : null;
  const { data, error } = await supabase
    .from("applications").update({ status: parsed.data }).eq("id", id).select("id");
  if (error || !data || data.length === 0) return { error: FAIL };
  revalidatePath(`/admin/applications/${id}`);
  revalidatePath("/admin/applications");
  if (!toContract || !from.success || before === null) return { ok: true };
  const after = await countContractEquipment(id);
  if (after === null) return { ok: true }; // 조회 실패면 추측 안내 대신 침묵(상태 변경은 이미 성공)
  const notice = contractEquipmentNotice({ from: from.data, to: parsed.data, before, after });
  return notice ? { ok: true, notice } : { ok: true };
}

// 이 의뢰 출처로 자동 등록된 보유장비 수. 고객 담당이 아닌 영업은 RLS상 보유장비를 못 봐 0으로 오판하므로
// 서버 전용 클라이언트로 센다 — 호출 전에 사용자 세션으로 의뢰 접근(RLS)을 이미 확인했고, 숫자만 반환한다.
async function countContractEquipment(applicationId: string): Promise<number | null> {
  const { count, error } = await createSupabaseAdminClient()
    .from("company_equipment")
    .select("id", { count: "exact", head: true })
    .eq("source_application_id", applicationId);
  if (error) {
    console.error("[applications.contractEquipment]", error);
    return null;
  }
  return count ?? 0;
}

// 의뢰 통째 삭제 — 관리자(users.manage) 전용. 의뢰 행 삭제 시 견적·출고의뢰서는 FK CASCADE로
// 함께 제거되며, storage(신청사진·견적PDF·출고의뢰서PDF)는 행이 사라지기 전에 경로를 모아 정리한다.
// ⚠️ 비가역. 발행 견적/출고의뢰서가 있어도 삭제(UI에서 건수 경고 후 진행).
export async function deleteApplicationAction(id: string): Promise<ApplicationActionResult> {
  const access = await requirePermission("users.manage");
  if (access.status === "forbidden") return { error: "의뢰 삭제 권한이 없습니다." };
  if (!z.guid().safeParse(id).success) return { error: "잘못된 요청입니다." };

  const supabase = await createSupabaseServerClient();

  // 삭제 전 storage 경로 수집(행이 cascade로 사라지기 전에).
  const { data: app } = await supabase.from("applications").select("fields").eq("id", id).maybeSingle();
  if (!app) return { error: "의뢰를 찾을 수 없습니다." };

  // ① 신청 사진(customer-uploads) — fields.photos 값들.
  const photos = (app.fields as { photos?: Record<string, unknown> } | null)?.photos ?? {};
  const photoPaths = Object.values(photos).filter((p): p is string => typeof p === "string" && p.length > 0);
  // ② 견적 PDF(quote-pdfs) — 전 버전.
  const { data: quotes } = await supabase.from("quotes").select("pdf_url").eq("application_id", id);
  const quotePdfs = (quotes ?? [])
    .map((q) => (q as { pdf_url?: string | null }).pdf_url)
    .filter((p): p is string => typeof p === "string" && p.length > 0);
  // ③ 출고의뢰서 PDF(release-orders) — 전 버전.
  const { data: ros } = await supabase.from("release_orders").select("pdf_url").eq("application_id", id);
  const roPdfs = (ros ?? [])
    .map((r) => (r as { pdf_url?: string | null }).pdf_url)
    .filter((p): p is string => typeof p === "string" && p.length > 0);

  // ④ 상품공급계약서 PDF(supply-contracts) — 전 버전.
  const { data: contracts } = await supabase.from("supply_contracts").select("pdf_url").eq("application_id", id);
  const contractPdfs = (contracts ?? [])
    .map((r) => (r as { pdf_url?: string | null }).pdf_url)
    .filter((p): p is string => typeof p === "string" && p.length > 0);

  // storage 정리(best-effort — 실패해도 행 삭제는 진행, 고아 파일만 남음).
  if (photoPaths.length > 0) await supabase.storage.from("customer-uploads").remove(photoPaths).catch(() => {});
  if (quotePdfs.length > 0) await supabase.storage.from("quote-pdfs").remove(quotePdfs).catch(() => {});
  if (roPdfs.length > 0) await supabase.storage.from("release-orders").remove(roPdfs).catch(() => {});
  if (contractPdfs.length > 0) await supabase.storage.from("supply-contracts").remove(contractPdfs).catch(() => {});

  // 의뢰 행 삭제 → quotes·release_orders는 ON DELETE CASCADE로 함께 제거. 0행이면 권한·동시삭제로 실패.
  const { data, error } = await supabase.from("applications").delete().eq("id", id).select("id");
  if (error || !data || data.length === 0) {
    console.error("[applications.delete]", error);
    return { error: "의뢰를 삭제하지 못했습니다." };
  }

  revalidatePath("/admin/applications", "layout");
  redirect("/admin/applications");
}

// 클라 목록 패널이 더보기·탭·검색 시 호출. 권한 가드 + 파라미터 검증 후 페이지 반환.
export async function fetchApplicationsPage(opts: {
  scope: ListScope;
  q?: string;
  offset: number;
  limit: number;
}): Promise<{ rows: ApplicationListRow[]; hasMore: boolean }> {
  const access = await requireApplicationsConsole();
  if (access.status === "forbidden") return { rows: [], hasMore: false };
  // 직접 POST 방어 — 음수 offset·거대 limit·임의 scope 거부.
  const parsed = pageParamsSchema.safeParse(opts);
  if (!parsed.success) return { rows: [], hasMore: false };
  return listApplicationsPage(parsed.data);
}

// 미등록 고객 등록 — customers.edit 필요(RPC 내부에서도 재검증). 반환 company_id로 즉시 P-F 링크.
export async function registerCustomerFromApplication(
  id: string,
): Promise<ApplicationActionResult> {
  const access = await requirePermission("customers.edit");
  if (access.status === "forbidden") return { error: "권한이 없습니다" };
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("upsert_company_from_application", {
    p_application_id: id,
  });
  if (error) {
    console.error("[applications.registerCustomer]", error);
    return { error: "고객 등록에 실패했습니다" };
  }
  const companyId = (data as { company_id?: string } | null)?.company_id;
  revalidatePath(`/admin/applications/${id}`);
  return { ok: true, companyId };
}

// ── 견적요청 ↔ 기존 고객 연결 + 필드별 선택 교정 ──────────────────────────────
// use='application' → 요청값을 고객DB에 반영 / use='company' → 고객DB값으로 요청 교정.
export type FieldResolution = { field: ResolvableField; use: "application" | "company" };

const resolutionSchema = z.object({
  field: z.enum(RESOLVABLE_FIELDS),
  use: z.enum(["application", "company"]),
});

// 요청 필드 ↔ companies 컬럼 매핑(이름만 다름).
const COMPANY_COLUMN: Record<ResolvableField, string> = {
  company: "name", ceo: "ceo", biz_no: "biz_no", phone: "phone", email: "email", address: "address",
};

// 연결 + 선택 교정 — customers.edit 필요. 자동 덮어쓰기 없음(전달된 resolutions만 적용).
// 고객 측 스코프: 남의 담당 고객에 연결 금지(무담당·본인 담당·customers.view_all만 허용,
// create_manual_quote RPC의 스코프 규칙과 동일). 의뢰 측은 RLS applications_update가 보호.
export async function linkApplicationToCompany(
  applicationId: string,
  companyId: string,
  resolutions: FieldResolution[],
): Promise<ApplicationActionResult> {
  const access = await requirePermission("customers.edit");
  if (access.status === "forbidden") return { error: "권한이 없습니다" };
  if (!z.guid().safeParse(applicationId).success || !z.guid().safeParse(companyId).success) {
    return { error: "잘못된 요청입니다" };
  }
  const parsedRes = z.array(resolutionSchema).max(RESOLVABLE_FIELDS.length).safeParse(resolutions ?? []);
  if (!parsedRes.success) return { error: "잘못된 요청입니다" };

  const supabase = await createSupabaseServerClient();
  const [{ data: app }, { data: company }] = await Promise.all([
    supabase.from("applications").select("id,company,ceo,biz_no,phone,email,address").eq("id", applicationId).maybeSingle(),
    supabase.from("companies").select("id,name,ceo,biz_no,phone,email,address,assignee_id").eq("id", companyId).maybeSingle(),
  ]);
  if (!app) return { error: "의뢰를 찾을 수 없습니다" };
  if (!company) return { error: "고객을 찾을 수 없습니다" };

  const { can } = await import("@jhtechsaas/shared");
  const assignee = (company as { assignee_id: string | null }).assignee_id;
  if (assignee && assignee !== access.userId && !can(access.permissions, "customers.view_all")) {
    return { error: "다른 담당자의 고객입니다(연결 권한 없음)" };
  }

  const appRow = app as Record<string, string | null>;
  const companyRow = company as Record<string, string | null>;

  // 교정 패치 구성 — 빈 원본값은 적용하지 않는다(반대편 데이터를 실수로 비우는 것 방지).
  const companyPatch: Record<string, string> = {};
  const appPatch: Record<string, string> = {};
  const { normalizeBizNo } = await import("@jhtechsaas/shared");
  for (const r of parsedRes.data) {
    if (r.use === "application") {
      const raw = (appRow[r.field] ?? "").trim();
      if (!raw) continue;
      companyPatch[COMPANY_COLUMN[r.field]] = r.field === "biz_no" ? normalizeBizNo(raw) : raw;
    } else {
      const raw = (companyRow[COMPANY_COLUMN[r.field]] ?? "").trim();
      if (!raw) continue;
      appPatch[r.field] = raw;
    }
  }

  // 고객DB 반영(있을 때만) — biz_no unique 충돌은 한국어 안내.
  if (Object.keys(companyPatch).length > 0) {
    const { error } = await supabase.from("companies").update(companyPatch).eq("id", companyId);
    if (error) {
      if (error.code === "23505") return { error: "이미 다른 고객이 쓰는 사업자번호입니다" };
      console.error("[applications.linkCompany] companies update", error);
      return { error: "고객 정보 반영에 실패했습니다" };
    }
  }

  // 의뢰 교정 + 연결(company_id) — 한 번의 UPDATE. RLS(자기 배정 또는 applications.assign) 통과 필요.
  const { data: updated, error: appErr } = await supabase
    .from("applications")
    .update({ ...appPatch, company_id: companyId })
    .eq("id", applicationId)
    .select("id");
  if (appErr || !updated || updated.length === 0) {
    if (appErr) console.error("[applications.linkCompany] applications update", appErr);
    return { error: "의뢰 연결에 실패했습니다(권한이 없거나 대상이 없습니다)" };
  }

  revalidatePath(`/admin/applications/${applicationId}`);
  revalidatePath("/admin/applications", "layout");
  revalidatePath(`/admin/customers/${companyId}`);
  return { ok: true, companyId };
}
