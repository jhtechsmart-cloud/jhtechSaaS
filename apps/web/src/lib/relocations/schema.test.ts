import { describe, expect, it } from "vitest";
import { ReleaseOrderDetailsSchema } from "@jhtechsaas/shared";
import { relocationPayloadSchema } from "./schema";

const base = {
  company_id: null,
  release_order_id: null,
  company: "현대광고",
  out_date: "2026-12-10",
  in_date: "2026-12-10",
  details: { prep: ReleaseOrderDetailsSchema.parse({}).prep },
};

describe("relocationPayloadSchema", () => {
  it("하루 이전(반출일=반입일) 허용, 빈 칸은 기본값", () => {
    const r = relocationPayloadSchema.parse(base);
    expect(r.out_address).toBe("");
    expect(r.memo).toBe("");
  });
  it("반입일이 반출일보다 빠르면 거부(반입일 칸에 메시지)", () => {
    const r = relocationPayloadSchema.safeParse({ ...base, in_date: "2026-12-09" });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0].path).toEqual(["in_date"]);
  });
  it("회사명 공백만이면 거부", () => {
    expect(relocationPayloadSchema.safeParse({ ...base, company: "   " }).success).toBe(false);
  });
  it("날짜 형식이 아니면 거부", () => {
    expect(relocationPayloadSchema.safeParse({ ...base, out_date: "12/10" }).success).toBe(false);
  });
});
