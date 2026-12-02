import Link from "next/link";
import { requirePermission } from "@/lib/auth/guard";
import { todayKst } from "@/lib/format/kst";
import { emptyRelocationForm } from "@/lib/relocations/logic";
import { RelocationForm } from "../_components/RelocationForm";

// 이전 일정 등록 — 대시보드 [이전 등록] 버튼으로만 진입(별도 메뉴 없음). 권한 = 출고의뢰서 작성.
export default async function NewRelocationPage() {
  const access = await requirePermission("release_orders.write");
  if (access.status === "forbidden") {
    return (
      <div className="flex flex-col items-center gap-2 rounded-md border border-border bg-surface p-10">
        <p className="text-h2 font-semibold text-text">접근 권한이 없습니다</p>
        <p className="text-small text-muted">이전 일정 등록은 출고의뢰서 작성 권한이 필요합니다.</p>
      </div>
    );
  }
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-4">
      <Link href="/admin/dashboard" className="text-small text-muted hover:text-text">
        ← 대시보드
      </Link>
      <div>
        <h1 className="text-h1 font-semibold text-text">이전 일정 등록</h1>
        <p className="mt-0.5 text-small text-muted">
          장비 이전 일정을 등록하면 대시보드 캘린더에 반출일부터 반입일까지 표시됩니다.
        </p>
      </div>
      <RelocationForm id={null} initial={emptyRelocationForm(todayKst())} status="planned" canWrite />
    </div>
  );
}
