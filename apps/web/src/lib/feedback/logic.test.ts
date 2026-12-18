import { describe, expect, test } from "vitest";
import { feedbackCreateSchema, feedbackPhotoPathPattern, feedbackReplySchema, isFeedbackManager } from "./logic";

const UID = "11111111-1111-4111-8111-111111111111";
const P = (n: number) => `${UID}/0000000${n}-0000-4000-8000-000000000000.jpg`;

describe("수정요청 담당자 판정", () => {
  test("feedback.manage를 직접 가진 계정만 — 관리자(users.manage) 단독은 아님", () => {
    expect(isFeedbackManager(["feedback.manage"])).toBe(true);
    expect(isFeedbackManager(["users.manage", "feedback.manage"])).toBe(true);
    expect(isFeedbackManager(["users.manage"])).toBe(false);
    expect(isFeedbackManager([])).toBe(false);
  });
});

describe("수정요청 작성 검증", () => {
  test("제목·내용 앞뒤 공백 제거, 비면 거부", () => {
    expect(feedbackCreateSchema.parse({ title: " 오류 ", body: " 내용 ", photos: [] })).toEqual({
      title: "오류",
      body: "내용",
      photos: [],
    });
    expect(feedbackCreateSchema.safeParse({ title: "  ", body: "x", photos: [] }).success).toBe(false);
    expect(feedbackCreateSchema.safeParse({ title: "x", body: "", photos: [] }).success).toBe(false);
  });

  test("사진은 최대 3장", () => {
    expect(feedbackCreateSchema.safeParse({ title: "x", body: "y", photos: [P(1), P(2), P(3)] }).success).toBe(true);
    expect(feedbackCreateSchema.safeParse({ title: "x", body: "y", photos: [P(1), P(2), P(3), P(4)] }).success).toBe(false);
  });

  test("사진 경로는 본인 폴더 + uuid 파일명만", () => {
    const re = feedbackPhotoPathPattern(UID);
    expect(re.test(P(1))).toBe(true);
    expect(re.test(`22222222-2222-4222-8222-222222222222/00000001-0000-4000-8000-000000000000.jpg`)).toBe(false);
    expect(re.test(`${UID}/../x.jpg`)).toBe(false);
    expect(re.test(`${UID}/00000001-0000-4000-8000-000000000000.gif`)).toBe(false);
  });
});

describe("답변 검증", () => {
  test("상태는 3종, 답변은 공백이면 null", () => {
    expect(feedbackReplySchema.parse({ id: UID, status: "done", reply: "  고쳤습니다 " })).toEqual({
      id: UID,
      status: "done",
      reply: "고쳤습니다",
    });
    expect(feedbackReplySchema.parse({ id: UID, status: "in_progress", reply: "  " }).reply).toBeNull();
    expect(feedbackReplySchema.safeParse({ id: UID, status: "closed", reply: "" }).success).toBe(false);
  });
});
