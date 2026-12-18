import Link from "next/link";
import { requireAnyConsoleCapability } from "@/lib/auth/guard";
import { FeedbackForm } from "../_components/FeedbackForm";

// 수정요청 작성 — 콘솔에 들어오는 모든 직원.
export default async function NewFeedbackPage() {
  const access = await requireAnyConsoleCapability();
  if (access.status === "forbidden") {
    return <p className="p-6 text-center text-small text-muted">접근 권한이 없습니다</p>;
  }
  return (
    <section className="mx-auto flex w-full max-w-[720px] flex-col gap-4">
      <div>
        <Link href="/admin/feedback" className="text-small text-accent hover:underline">
          ← 수정요청 목록
        </Link>
        <h1 className="mt-1 text-h1 font-semibold text-text">수정요청 작성</h1>
        <p className="text-small text-muted">등록하면 담당자에게 메일로 알림이 갑니다.</p>
      </div>
      <FeedbackForm userId={access.userId} />
    </section>
  );
}
