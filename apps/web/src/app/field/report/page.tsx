import { Suspense } from "react";
import Link from "next/link";
import { requireServiceReportsWrite } from "@/lib/auth/guard";
import { followUpSeedAction, getReportAction } from "@/lib/service-reports/actions";
import { isOthersDraft } from "@/lib/service-reports/draft-owner";
import { ReportWizard } from "../_components/ReportWizard";

// 리포트 작성 화면 — ?id 있으면 draft 이어쓰기(발행본이면 완료 화면), ?parent 있으면 후속 방문 리포트(#285 #D),
// 둘 다 없으면 새 작성.
export const dynamic = "force-dynamic";

export default async function ReportPage({
  searchParams,
}: {
  searchParams: Promise<{ id?: string; parent?: string }>;
}) {
  const { id, parent } = await searchParams;
  let initial = null;
  if (id) {
    const res = await getReportAction(id);
    if (res.ok) initial = res.data;
  }
  // 남이 작성 중인 리포트 — 저장·서명은 작성자만 가능하므로 마법사를 열지 않는다
  // (열면 단계마다 '저장 실패', 서명 시 '서명 업로드 실패'가 반복됨).
  if (initial) {
    const g = await requireServiceReportsWrite();
    if (g.status === "ok" && isOthersDraft(initial, g.userId)) {
      return (
        <main className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
          <p className="text-body font-semibold text-text">다른 직원이 작성 중인 리포트입니다</p>
          <p className="text-small text-muted">작성 중인 리포트는 처음 작성한 사람만 이어서 쓸 수 있습니다.</p>
          <Link href="/field" className="text-small text-accent underline">
            현장 콘솔로
          </Link>
        </main>
      );
    }
  }
  // 후속 시드는 새 작성일 때만(이어쓰기 중인 draft가 우선 — 이미 저장된 부모 링크가 있다).
  const follow = !id && parent ? await followUpSeedAction(parent) : null;
  if (follow && !follow.ok) {
    return (
      <main className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
        <p className="text-body font-semibold text-text">후속 리포트를 시작할 수 없습니다</p>
        <p className="text-small text-muted">{follow.error}</p>
        <Link href="/field" className="text-small text-accent underline">
          현장 콘솔로
        </Link>
      </main>
    );
  }
  return (
    <Suspense>
      <ReportWizard initial={initial} followUp={follow?.ok ? follow.data : null} />
    </Suspense>
  );
}
