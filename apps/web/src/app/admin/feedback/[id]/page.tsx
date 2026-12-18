import Link from "next/link";
import { z } from "zod";
import { requireAnyConsoleCapability } from "@/lib/auth/guard";
import { getFeedback } from "@/lib/feedback/queries";
import { isFeedbackManager } from "@/lib/feedback/logic";
import { formatKstDateTime } from "@/lib/format/kst-datetime";
import { FeedbackStatusBadge } from "../_components/FeedbackStatusBadge";
import { ReplyForm } from "../_components/ReplyForm";

// 수정요청 상세 — 작성자 본인 또는 담당자만(RLS). 담당자에게는 답변 폼.
export default async function FeedbackDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ created?: string }>;
}) {
  const access = await requireAnyConsoleCapability();
  if (access.status === "forbidden") {
    return <p className="p-6 text-center text-small text-muted">접근 권한이 없습니다</p>;
  }
  const { id } = await params;
  const { created } = await searchParams;
  const fb = z.guid().safeParse(id).success ? await getFeedback(id) : null;
  if (!fb) {
    return (
      <section className="mx-auto w-full max-w-[720px] p-6 text-center">
        <p className="text-body text-text">수정요청을 찾을 수 없습니다</p>
        <Link href="/admin/feedback" className="text-small text-accent hover:underline">
          목록으로
        </Link>
      </section>
    );
  }
  const manager = isFeedbackManager(access.permissions);

  return (
    <section className="mx-auto flex w-full max-w-[720px] flex-col gap-4">
      <Link href="/admin/feedback" className="text-small text-accent hover:underline">
        ← 수정요청 목록
      </Link>
      {created === "1" && (
        <p className="rounded-md bg-active/10 px-4 py-2 text-small text-active">
          수정요청을 등록했습니다. 답변이 달리면 메일로 알려 드립니다.
        </p>
      )}

      <article className="flex flex-col gap-3 rounded-md border border-border bg-surface p-5">
        <div className="flex items-start gap-3">
          <FeedbackStatusBadge status={fb.status} />
          <h1 className="min-w-0 flex-1 text-h2 font-semibold text-text">{fb.title}</h1>
        </div>
        <p className="text-micro text-muted">
          {fb.author_name ?? "-"} · <span className="font-mono tabular-nums">{formatKstDateTime(fb.created_at)}</span>
        </p>
        <p className="whitespace-pre-wrap text-body text-text" data-testid="feedback-body">
          {fb.body}
        </p>
        {fb.photo_urls.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {fb.photo_urls.map((u, i) => (
              <a key={u} href={u} target="_blank" rel="noreferrer" className="block size-32 overflow-hidden rounded-md border border-border">
                {/* eslint-disable-next-line @next/next/no-img-element -- 서명 URL(1시간) */}
                <img src={u} alt={`첨부 사진 ${i + 1}`} className="size-full object-cover" />
              </a>
            ))}
          </div>
        )}
      </article>

      {fb.reply && (
        <article className="flex flex-col gap-2 rounded-md border border-l-4 border-border border-l-accent bg-surface p-5" data-testid="feedback-reply">
          <p className="text-small font-semibold text-text">답변</p>
          <p className="whitespace-pre-wrap text-body text-text">{fb.reply}</p>
          <p className="text-micro text-muted">
            {fb.replier_name ?? "담당자"}
            {fb.replied_at && (
              <>
                {" · "}
                <span className="font-mono tabular-nums">{formatKstDateTime(fb.replied_at)}</span>
              </>
            )}
          </p>
        </article>
      )}
      {!fb.reply && !manager && (
        <p className="rounded-md border border-dashed border-border p-4 text-center text-small text-muted">
          아직 답변이 없습니다. 답변이 달리면 메일로 알려 드립니다.
        </p>
      )}

      {manager && <ReplyForm id={fb.id} initialStatus={fb.status} initialReply={fb.reply} />}
    </section>
  );
}
