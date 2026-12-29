import { can } from "@jhtechsaas/shared";
import { notFound } from "next/navigation";
import { requireCustomersEdit } from "@/lib/auth/guard";
import { getCompany, listAssignableStaff } from "@/lib/customers/queries";
import { firstPhotoPath } from "@/lib/equipment/images";
import { listCategoryTree, listEquipment } from "@/lib/equipment/queries";
import { updateCustomer } from "@/lib/customers/actions";
import type { Equipment } from "@jhtechsaas/shared";
import type { CompanyFormValues } from "@/lib/customers/schema";
import { CompanyForm } from "../../_components/CompanyForm";
import { signOut } from "@/app/login/actions";
import { resolveEquipmentGroup, type EquipmentGroupKey } from "@/lib/equipment/option-groups";

// Next.js 16: params는 Promise
export default async function EditCustomerPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  const registeredRaw = sp.registered;
  const registered =
    registeredRaw === "new" ? "new" : registeredRaw === "existing" ? "existing" : null;

  // customers.edit 권한 확인 — layout은 equipment.manage 전용이므로 페이지 레벨에서 재검사.
  const access = await requireCustomersEdit();
  if (access.status === "forbidden") {
    return (
      <main className="flex min-h-dvh flex-col items-center justify-center gap-3 p-6">
        <p className="text-h2 font-semibold text-text">접근 권한이 없습니다</p>
        <p className="text-small text-muted">
          고객 관리 권한(customers.edit)이 필요합니다. 관리자에게 문의하세요.
        </p>
        <form action={signOut}>
          <button className="text-small text-accent underline">로그아웃</button>
        </form>
      </main>
    );
  }

  const [company, staff, equipmentAll, categoryNodes] = await Promise.all([
    getCompany(id),
    listAssignableStaff(),
    listEquipment(),
    listCategoryTree(),
  ]);

  // 업체가 없으면 404
  if (!company) notFound();

  // active 장비만 카탈로그로 제공
  const catalog: (Pick<Equipment, "id" | "name" | "model"> & { categoryGroup: EquipmentGroupKey | null; image: string | null })[] = equipmentAll
    .filter((e) => e.status === "active")
    .map((e) => ({
      id: e.id,
      name: e.name,
      model: e.model ?? null,
      categoryGroup: resolveEquipmentGroup(e.category_id, categoryNodes), // 선택 모달 분류 그룹
      image: firstPhotoPath(e.photos), // 선택 모달 썸네일
    }));

  // DB row → CompanyFormValues 변환
  const ceRaw = (company as { company_equipment?: unknown[] }).company_equipment ?? [];
  const equipmentValues = (ceRaw as Array<Record<string, unknown>>).map((r) => ({
    id: (r.id as string) ?? "",
    equipment_id: (r.equipment_id as string) ?? "",
    label: (r.label as string) ?? "",
    serial_no: (r.serial_no as string) ?? "",
    purchased_at: (r.purchased_at as string) ?? "",
    install_address: (r.install_address as string) ?? "",
  }));

  const cs = (k: string) => ((company as Record<string, unknown>)[k] as string | null) ?? "";
  const companyValues: CompanyFormValues = {
    name: (company as { name: string }).name,
    biz_no: cs("biz_no"),
    // 기존 저장값에 사업자번호가 없으면 '없음' 예외로 간주(회귀 방지 — 저장 시점엔 없었으므로 재제출 시 재검증 통과).
    biz_no_none: cs("biz_no").trim() === "",
    // 동명 확인은 저장 시마다 새로 판단 — 초기값 항상 false(폼 전용, DB 미저장).
    name_only_confirmed: false,
    ceo: cs("ceo"),
    manager: cs("manager"),
    manager_title: cs("manager_title"),
    phone: cs("phone"),
    email: cs("email"),
    address: cs("address"),
    biz_type: cs("biz_type"),
    biz_item: cs("biz_item"),
    ledger_name: cs("ledger_name"),
    phone1: cs("phone1"),
    phone2: cs("phone2"),
    fax: cs("fax"),
    mobile: cs("mobile"),
    address_actual1: cs("address_actual1"),
    address_actual2: cs("address_actual2"),
    note: cs("note"),
    assignee_id: cs("assignee_id"),
    equipment: equipmentValues,
  };

  return (
    <section className="flex flex-col gap-4">
      <CompanyForm
        mode="edit"
        id={id}
        ledgerNo={typeof (company as Record<string, unknown>).ledger_no === "number" ? ((company as Record<string, unknown>).ledger_no as number) : null}
        onSubmit={updateCustomer}
        staff={staff}
        catalog={catalog}
        company={companyValues}
        registered={registered}
        canDelete={can(access.permissions, "customers.delete")}
      />
    </section>
  );
}
