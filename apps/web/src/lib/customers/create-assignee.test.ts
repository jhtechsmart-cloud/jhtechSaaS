import { beforeEach, describe, expect, it, vi } from "vitest";

// 새 고객 담당영업 저장 규칙 — 화면에서 고른 '미배정'이 등록자 본인으로 바뀌어 저장되던 문제.
const SELF = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const ID = "33333333-3333-4333-8333-333333333333";

const h = vi.hoisted(() => ({ insert: vi.fn(), permissions: [] as string[] }));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("@/lib/auth/guard", () => ({
  requireCustomersEdit: vi.fn(async () => ({ status: "ok", userId: SELF, permissions: h.permissions })),
}));
vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: async () => ({
    rpc: async () => ({ data: [], error: null }),
    from: () => ({
      insert: h.insert,
      select: () => ({ eq: async () => ({ data: [], error: null }) }),
    }),
  }),
}));

import { createCustomer } from "./actions";
import { companyFormSchema } from "./schema";

const values = (assignee_id: string) =>
  companyFormSchema.parse({
    name: "테스트상사",
    biz_no: "",
    biz_no_none: true,
    ceo: "홍길동",
    phone: "01012345678",
    address: "서울시 중구 1",
    assignee_id,
    equipment: [],
  });

async function savedAssignee(permissions: string[], assignee: string) {
  h.permissions = permissions;
  await createCustomer(ID, values(assignee));
  expect(h.insert).toHaveBeenCalledTimes(1);
  return h.insert.mock.calls[0][0].assignee_id;
}

describe("createCustomer 담당영업", () => {
  beforeEach(() => {
    h.insert.mockReset().mockResolvedValue({ error: null });
  });

  it("전체조회 권한자가 '미배정'을 고르면 미배정(null)으로 저장", async () => {
    expect(await savedAssignee(["customers.edit", "customers.view_all"], "")).toBeNull();
  });

  it("관리자(users.manage)도 '미배정'이면 null", async () => {
    expect(await savedAssignee(["users.manage"], "")).toBeNull();
  });

  it("전체조회 권한자가 고른 담당자는 그대로 저장", async () => {
    expect(await savedAssignee(["customers.edit", "customers.view_all"], OTHER)).toBe(OTHER);
  });

  it("전체조회 권한이 없으면 무엇을 보내든 등록자 본인", async () => {
    expect(await savedAssignee(["customers.edit"], "")).toBe(SELF);
    h.insert.mockClear();
    expect(await savedAssignee(["customers.edit"], OTHER)).toBe(SELF);
  });
});
