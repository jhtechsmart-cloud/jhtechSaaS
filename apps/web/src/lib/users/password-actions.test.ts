import { beforeEach, describe, expect, it, vi } from "vitest";

// 관리자 임시 비밀번호 재설정 — 본인 계정은 거부(#198).
// admin API로 본인 비밀번호를 바꾸면 본인 세션이 무효화돼 임시 비번을 보기 전에 잠긴다.
const SELF_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_ID = "22222222-2222-4222-8222-222222222222";

const updateUserById = vi.fn();
const profileUpdate = vi.fn();

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/env", () => ({ getPublicEnv: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createSupabaseServerClient: vi.fn() }));
vi.mock("@/lib/auth/guard", () => ({
  requirePermission: vi.fn(async () => ({ status: "ok", userId: SELF_ID, permissions: ["users.manage"] })),
}));
vi.mock("@/lib/supabase/admin", () => ({
  createSupabaseAdminClient: () => ({
    auth: { admin: { updateUserById } },
    from: () => ({ update: () => ({ eq: profileUpdate }) }),
  }),
}));

import { resetUserPasswordAction } from "./password-actions";

describe("resetUserPasswordAction", () => {
  beforeEach(() => {
    updateUserById.mockReset().mockResolvedValue({ error: null });
    profileUpdate.mockReset().mockResolvedValue({ error: null });
  });

  it("본인 계정이면 거부하고 비밀번호를 바꾸지 않는다", async () => {
    const res = await resetUserPasswordAction(SELF_ID);
    expect(res).toEqual({ error: expect.stringContaining("계정 설정") });
    expect(updateUserById).not.toHaveBeenCalled();
  });

  it("다른 계정이면 임시 비밀번호를 발급한다", async () => {
    const res = await resetUserPasswordAction(OTHER_ID);
    expect(res).toMatchObject({ ok: true });
    expect(updateUserById).toHaveBeenCalledWith(OTHER_ID, expect.objectContaining({ password: expect.any(String) }));
  });
});
