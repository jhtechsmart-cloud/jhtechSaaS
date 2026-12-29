import { beforeEach, describe, expect, it, vi } from "vitest";

const C = "11111111-1111-4111-8111-111111111111";
const E = "22222222-2222-4222-8222-222222222222";
const h = vi.hoisted(() => ({ insert: vi.fn(), equipment: { data: { id: "x" } as { id: string } | null, error: null as unknown }, access: "ok" as "ok" | "forbidden" }));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("@/lib/auth/guard", () => ({
  requireCustomersEdit: vi.fn(async () => ({ status: h.access, userId: "u", permissions: [] })),
  requireAnyPermission: vi.fn(),
  requireCustomersDelete: vi.fn(),
}));
vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: async () => ({
    from: (t: string) =>
      t === "equipment"
        ? { select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: async () => h.equipment }) }) }) }
        : { insert: h.insert },
  }),
}));

import { addCompanyEquipmentAction } from "./actions";

const input = { company_id: C, equipment_id: E, serial_no: "SN-1", purchased_at: "2026-12-24", install_address: "서울", note: "" };

beforeEach(() => {
  h.insert.mockReset();
  h.insert.mockResolvedValue({ error: null });
  h.equipment.data = { id: E };
  h.access = "ok";
});

describe("addCompanyEquipmentAction", () => {
  it("정상 — 1행 INSERT(빈 note는 null, label null)", async () => {
    expect(await addCompanyEquipmentAction(input)).toBeNull();
    expect(h.insert).toHaveBeenCalledWith({
      company_id: C, equipment_id: E, label: null, serial_no: "SN-1", purchased_at: "2026-12-24", install_address: "서울", note: null,
    });
  });
  it("권한 없으면 INSERT 안 함", async () => {
    h.access = "forbidden";
    expect(await addCompanyEquipmentAction(input)).toEqual({ error: "권한이 없습니다." });
    expect(h.insert).not.toHaveBeenCalled();
  });
  it("검증 실패(잘못된 날짜)면 INSERT 안 함", async () => {
    const r = await addCompanyEquipmentAction({ ...input, purchased_at: "2026-02-30" });
    expect(r?.error).toContain("설치일");
    expect(h.insert).not.toHaveBeenCalled();
  });
  it("비활성·없는 장비는 거부", async () => {
    h.equipment.data = null;
    expect(await addCompanyEquipmentAction(input)).toEqual({ error: "선택한 장비를 찾을 수 없습니다." });
    expect(h.insert).not.toHaveBeenCalled();
  });
  it("DB 오류는 일반 문구로", async () => {
    h.insert.mockResolvedValue({ error: { message: "boom" } });
    expect(await addCompanyEquipmentAction(input)).toEqual({ error: "보유장비를 추가하지 못했습니다." });
  });
});
