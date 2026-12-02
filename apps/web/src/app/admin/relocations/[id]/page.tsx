import Link from "next/link";
import { can } from "@jhtechsaas/shared";
import { requireAnyConsoleCapability } from "@/lib/auth/guard";
import { getRelocation } from "@/lib/relocations/queries";
import { RELOCATION_STATUS_LABEL } from "@/lib/relocations/schema";
import { RelocationForm } from "../_components/RelocationForm";

// 이전 일정 상세 — 직원 전원 열람(모바일 1열), 출고의뢰서 작성 권한자만 수정·완료·취소.
export default async function RelocationDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ saved?: string }>;
}) {
  const access = await requireAnyConsoleCapability();
  if (access.status === "forbidden") {
    return (
      <div className="flex flex-col items-center gap-2 rounded-md border border-border bg-surface p-10">
        <p className="text-h2 font-semibold text-text">접근 권한이 없습니다</p>
      </div>
    );
  }
  const { id } = await params;
  const { saved } = await searchParams;
  const r = await getRelocation(id);
  if (!r) {
    return (
      <div className="flex flex-col items-center gap-2 rounded-md border border-border bg-surface p-10">
        <p className="text-h2 font-semibold text-text">이전 일정을 찾을 수 없습니다</p>
        <Link href="/admin/dashboard" className="text-small text-accent underline">
          대시보드로
        </Link>
      </div>
    );
  }
  const canWrite = can(access.permissions, "release_orders.write");
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-4">
      <Link href="/admin/dashboard" className="text-small text-muted hover:text-text">
        ← 대시보드
      </Link>
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-h1 font-semibold text-text">{r.company} 이전</h1>
        <span data-testid="relocation-status" className="rounded-full bg-surface-2 px-2.5 py-0.5 text-micro font-semibold text-muted">
          {RELOCATION_STATUS_LABEL[r.status]}
        </span>
        {r.assignee_name && <span className="text-small text-muted">담당 {r.assignee_name}</span>}
      </div>
      {saved && (
        <p data-testid="relocation-saved" className="rounded-md bg-mint px-3 py-2 text-small font-medium text-accent">
          이전 일정을 등록했습니다. 대시보드 캘린더에 표시됩니다.
        </p>
      )}
      <RelocationForm
        key={r.updated_at}
        id={r.id}
        status={r.status}
        canWrite={canWrite}
        initial={{
          company_id: r.company_id,
          release_order_id: r.release_order_id,
          company: r.company,
          contact_phone: r.contact_phone,
          device_name: r.device_name,
          out_address: r.out_address,
          in_address: r.in_address,
          out_date: r.out_date,
          in_date: r.in_date,
          memo: r.memo,
          prep: r.details.prep,
        }}
      />
    </div>
  );
}
