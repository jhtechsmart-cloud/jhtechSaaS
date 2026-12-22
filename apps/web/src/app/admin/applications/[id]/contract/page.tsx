import Link from "next/link";
import { requireQuotesWrite } from "@/lib/auth/guard";
import { signOut } from "@/app/login/actions";
import { loadSupplyContractForForm } from "@/lib/supply-contracts/queries";
import { SupplyContractForm } from "../_components/SupplyContractForm";

// 상품공급계약서 작성 — quotes.write 가드 + 행 스코프(RLS) 적재 후 폼 렌더. 접근 불가 의뢰는 '찾을 수 없음'.
export default async function SupplyContractPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const access = await requireQuotesWrite();
  if (access.status === "forbidden") {
    return (
      <main className="flex min-h-dvh flex-col items-center justify-center gap-3 p-6">
        <p className="text-h2 font-semibold text-text">접근 권한이 없습니다</p>
        <p className="text-small text-muted">계약서 작성 권한(quotes.write)이 필요합니다.</p>
        <form action={signOut}>
          <button className="text-small text-accent underline">로그아웃</button>
        </form>
      </main>
    );
  }

  const data = await loadSupplyContractForForm(id);
  if (!data) {
    return (
      <div className="flex flex-col gap-3">
        <p className="text-body text-text">의뢰를 찾을 수 없습니다.</p>
        <Link href="/admin/applications" className="text-small text-accent">← 목록으로</Link>
      </div>
    );
  }

  return (
    <section className="mx-auto flex w-full max-w-[1000px] flex-col gap-4">
      <Link href={`/admin/applications/${id}`} className="text-small text-muted hover:text-text">
        ← 의뢰로
      </Link>
      <h1 className="text-h1 font-semibold text-text">상품공급계약서 — {data.companyName}</h1>
      {/* key: 발행 잠금·새 버전 진입 때만 폼을 새로 시작. 신규→임시저장(같은 버전)은 재마운트하면 저장 안내가 사라지므로 제외 */}
      <SupplyContractForm key={`${data.status === "issued" ? "issued" : "open"}:${data.version}`} applicationId={id} data={data} />
    </section>
  );
}
