import { Suspense } from "react";
import { requireCustomersEdit } from "@/lib/auth/guard";
import { listAssignableStaff } from "@/lib/customers/queries";
import { firstPhotoPath } from "@/lib/equipment/images";
import { listCategoryTree, listEquipment } from "@/lib/equipment/queries";
import type { Equipment } from "@jhtechsaas/shared";
import { NewCustomerClient } from "./NewCustomerClient";
import { signOut } from "@/app/login/actions";
import { resolveEquipmentGroup, type EquipmentGroupKey } from "@/lib/equipment/option-groups";

type CatalogItem = Pick<Equipment, "id" | "name" | "model"> & { categoryGroup?: EquipmentGroupKey | null; image?: string | null };

// 서버 컴포넌트 — 담당자·카탈로그 fetch 후 클라이언트 래퍼에 전달.
// mode 읽기(useSearchParams)는 클라이언트 컴포넌트에서 수행.
// ⚠️ admin/layout은 equipment.manage 전용 가드 → customers.edit 별도 확인 필수.
export default async function NewCustomerPage() {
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

  const [staff, equipmentAll, categoryNodes] = await Promise.all([
    listAssignableStaff(),
    listEquipment(),
    listCategoryTree(),
  ]);

  // active 장비만 카탈로그로 제공
  const catalog: CatalogItem[] = equipmentAll
    .filter((e) => e.status === "active")
    .map((e) => ({
      id: e.id,
      name: e.name,
      model: e.model ?? null,
      categoryGroup: resolveEquipmentGroup(e.category_id, categoryNodes), // 선택 모달 분류 그룹
      image: firstPhotoPath(e.photos), // 선택 모달 썸네일
    }));

  return (
    <section className="flex flex-col gap-4">
      {/* Suspense: useSearchParams가 동작하려면 필요(App Router) */}
      <Suspense fallback={<div className="h-8 w-32 animate-pulse rounded-md bg-surface-2" />}>
        <NewCustomerClient staff={staff} catalog={catalog} />
      </Suspense>
    </section>
  );
}
