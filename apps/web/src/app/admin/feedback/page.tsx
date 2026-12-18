import Link from "next/link";
import { requireAnyConsoleCapability } from "@/lib/auth/guard";
import { signOut } from "@/app/login/actions";
import { listFeedback } from "@/lib/feedback/queries";
import { isFeedbackManager } from "@/lib/feedback/logic";
import { formatKstDateTime } from "@/lib/format/kst-datetime";
import { FeedbackStatusBadge } from "./_components/FeedbackStatusBadge";

// 수정요청 목록 — 직원은 내가 올린 요청, 담당자(feedback.manage)는 전체(미처리 먼저).
export default async function FeedbackListPage() {
  const access = await requireAnyConsoleCapability();
  if (access.status === "forbidden") {
    return (
      <main className="flex min-h-dvh flex-col items-center justify-center gap-3 p-6">
        <p className="text-h2 font-semibold text-text">접근 권한이 없습니다</p>
        <form action={signOut}>
          <button className="text-small text-accent underline">로그아웃</button>
        </form>
      </main>
    );
  }
  const manager = isFeedbackManager(access.permissions);
  const items = await listFeedback(access.userId, manager);
  // 담당자 화면은 처리할 것부터(접수 → 처리 중 → 완료, 각 최신순)
  const order = { open: 0, in_progress: 1, done: 2 } as const;
  const sorted = manager ? [...items].sort((a, b) => order[a.status] - order[b.status]) : items;
  const pendingCount = items.filter((i) => i.status !== "done").length;

  return (
    <section className="mx-auto flex w-full max-w-[920px] flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-h1 font-semibold text-text">수정요청</h1>
          <p className="text-small text-muted">
            {manager
              ? `직원들이 올린 버그·불편 사항 · 미처리 ${pendingCount}건`
              : "프로그램을 쓰다 생긴 오류나 불편한 점을 남겨 주세요. 답변이 달리면 메일로 알려 드립니다."}
          </p>
        </div>
        <Link href="/admin/feedback/new" className="rounded-md bg-accent px-4 py-2 text-small font-medium text-white">
          + 수정요청 작성
        </Link>
      </div>

      {sorted.length === 0 ? (
        <p className="rounded-md border border-border bg-surface p-6 text-center text-small text-muted">
          {manager ? "아직 올라온 수정요청이 없습니다." : "아직 남긴 수정요청이 없습니다."}
        </p>
      ) : (
        <ul className="flex flex-col gap-2" data-testid="feedback-list">
          {sorted.map((f) => (
            <li key={f.id}>
              <Link
                href={`/admin/feedback/${f.id}`}
                className="flex items-center gap-3 rounded-md border border-border bg-surface p-4 hover:bg-surface-2"
              >
                <FeedbackStatusBadge status={f.status} />
                <span className="min-w-0 flex-1 truncate text-body font-medium text-text">{f.title}</span>
                {f.photo_count > 0 && <span className="text-micro text-muted">사진 {f.photo_count}</span>}
                {manager && <span className="text-micro text-muted">{f.author_name ?? "-"}</span>}
                <span className="font-mono text-micro tabular-nums text-muted">{formatKstDateTime(f.created_at)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
