import { z } from "zod";

// 수정요청 — 순수 로직(검증·판정). DB 트리거·RLS가 최종 강제하고, 여기선 사용자에게 친절한 오류를 먼저 준다.

export const FEEDBACK_MAX_PHOTOS = 3;
export const FEEDBACK_PHOTO_MAX_BYTES = 5 * 1024 * 1024;

// 담당자 = feedback.manage "명시" 보유. can()은 users.manage를 자동 통과시키므로 쓰지 않는다
// (사용자 결정: 답변·알림은 지정한 담당자 계정만 — DB is_feedback_manager()와 같은 규칙).
export function isFeedbackManager(permissions: readonly string[]): boolean {
  return permissions.includes("feedback.manage");
}

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
export function feedbackPhotoPathPattern(userId: string): RegExp {
  return new RegExp(`^${userId}/${UUID}\\.(jpg|jpeg|png|webp)$`);
}

export const feedbackCreateSchema = z.object({
  title: z.string().trim().min(1, "제목을 입력하세요").max(200, "제목은 200자까지입니다"),
  body: z.string().trim().min(1, "내용을 입력하세요").max(5000, "내용은 5000자까지입니다"),
  photos: z.array(z.string()).max(FEEDBACK_MAX_PHOTOS, `사진은 최대 ${FEEDBACK_MAX_PHOTOS}장입니다`),
});
export type FeedbackCreateInput = z.infer<typeof feedbackCreateSchema>;

export const FEEDBACK_STATUSES = ["open", "in_progress", "done"] as const;
export type FeedbackStatusKey = (typeof FEEDBACK_STATUSES)[number];

export const feedbackReplySchema = z.object({
  id: z.guid(),
  status: z.enum(FEEDBACK_STATUSES),
  reply: z
    .string()
    .max(5000, "답변은 5000자까지입니다")
    .transform((s) => s.trim() || null),
});
export type FeedbackReplyInput = z.infer<typeof feedbackReplySchema>;
