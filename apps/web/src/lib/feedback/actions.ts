"use server";
import { revalidatePath } from "next/cache";
import { requireAnyConsoleCapability } from "@/lib/auth/guard";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { readImageMeta } from "@/lib/users/image-meta";
import {
  FEEDBACK_PHOTO_MAX_BYTES,
  feedbackCreateSchema,
  feedbackPhotoPathPattern,
  feedbackReplySchema,
  isFeedbackManager,
} from "./logic";

// 수정요청 서버 액션 — 작성 = 콘솔에 들어오는 모든 직원, 답변 = 담당자(feedback.manage 명시 보유).
// 전부 세션 클라(RLS·트리거가 작성자·상태·답변자를 강제). 알림 메일은 DB 트리거 → 워커.

export type FeedbackActionResult = { error: string } | { ok: true; id: string };

const firstIssue = (e: { issues: { message: string }[] }) => e.issues[0]?.message ?? "입력값을 확인하세요";

export async function createFeedbackAction(input: unknown): Promise<FeedbackActionResult> {
  const access = await requireAnyConsoleCapability();
  if (access.status === "forbidden") return { error: "권한이 없습니다" };
  const parsed = feedbackCreateSchema.safeParse(input);
  if (!parsed.success) return { error: firstIssue(parsed.error) };
  const { title, body, photos } = parsed.data;

  const re = feedbackPhotoPathPattern(access.userId);
  if (photos.some((p) => !re.test(p)) || new Set(photos).size !== photos.length) {
    return { error: "사진 경로가 올바르지 않습니다 — 사진을 다시 올려 주세요" };
  }
  const supabase = await createSupabaseServerClient();

  // 업로드된 실제 바이트를 서버가 확인(이름만 바꾼 파일·과대 파일 차단). 실패한 파일은 정리.
  for (const path of photos) {
    const dl = await supabase.storage.from("feedback-photos").download(path);
    if (dl.error || !dl.data) return { error: "올린 사진을 확인하지 못했습니다 — 다시 올려 주세요" };
    const buf = Buffer.from(await dl.data.arrayBuffer());
    if (buf.byteLength > FEEDBACK_PHOTO_MAX_BYTES || !readImageMeta(buf)) {
      await supabase.storage.from("feedback-photos").remove([path]);
      return { error: "이미지 파일(5MB 이하 JPG·PNG·WEBP)만 첨부할 수 있습니다" };
    }
  }

  const { data, error } = await supabase
    .from("feedback_requests")
    .insert({ title, body, photos, created_by: access.userId })
    .select("id")
    .single();
  if (error || !data) {
    console.error("[feedback.create]", error);
    return { error: "수정요청 등록에 실패했습니다" };
  }
  revalidatePath("/admin/feedback");
  return { ok: true, id: (data as { id: string }).id };
}

export async function replyFeedbackAction(input: unknown): Promise<FeedbackActionResult> {
  const access = await requireAnyConsoleCapability();
  if (access.status === "forbidden" || !isFeedbackManager(access.permissions)) return { error: "권한이 없습니다" };
  const parsed = feedbackReplySchema.safeParse(input);
  if (!parsed.success) return { error: firstIssue(parsed.error) };
  const { id, status, reply } = parsed.data;
  if (status === "done" && !reply) return { error: "처리 완료로 바꿀 때는 답변을 남겨 주세요" };

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("feedback_requests")
    .update({ status, reply })
    .eq("id", id)
    .select("id");
  if (error || !data || data.length === 0) {
    console.error("[feedback.reply]", error);
    return { error: "답변 저장에 실패했습니다" };
  }
  revalidatePath("/admin/feedback");
  revalidatePath(`/admin/feedback/${id}`);
  return { ok: true, id };
}
