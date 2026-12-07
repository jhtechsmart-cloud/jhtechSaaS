import { describe, expect, it } from "vitest";
import { suggestChargeForPurchase } from "./charge-suggest";

// 운영 점검 F-01: 보증기간 내(무상 대상)인데 청구 단계가 항상 '유상'으로 미리 선택돼 있던 문제.
const NOW = new Date("2026-12-07T10:00:00+09:00");

describe("suggestChargeForPurchase — 구매일 입력 시 유·무상 자동 제안", () => {
  it("보증기간 내 + 현재 유상 → 무상('보증기간 내')로 제안", () => {
    expect(suggestChargeForPurchase({ charge_type: "paid", free_reason: "" }, "2026-06-01", NOW)).toEqual({
      charge_type: "free",
      free_reason: "보증기간 내",
    });
  });

  it("보증기간 내 + 이미 무상(다른 사유) → 기사 선택 유지", () => {
    expect(
      suggestChargeForPurchase({ charge_type: "free", free_reason: "재방문 (동일 증상)" }, "2026-06-01", NOW),
    ).toEqual({});
  });

  it("보증 만료 + 시스템이 제안한 무상 → 유상으로 되돌림", () => {
    expect(
      suggestChargeForPurchase({ charge_type: "free", free_reason: "보증기간 내" }, "2024-01-01", NOW),
    ).toEqual({ charge_type: "paid", free_reason: "" });
  });

  it("보증 만료 + 기사가 고른 무상(영업 판단) → 유지", () => {
    expect(suggestChargeForPurchase({ charge_type: "free", free_reason: "영업 판단" }, "2024-01-01", NOW)).toEqual(
      {},
    );
  });

  it("보증 만료 + 유상 → 변경 없음", () => {
    expect(suggestChargeForPurchase({ charge_type: "paid", free_reason: "" }, "2024-01-01", NOW)).toEqual({});
  });

  it("구매일 비움·해석 불가 → 변경 없음", () => {
    expect(suggestChargeForPurchase({ charge_type: "paid", free_reason: "" }, "", NOW)).toEqual({});
    expect(suggestChargeForPurchase({ charge_type: "paid", free_reason: "" }, null, NOW)).toEqual({});
  });
});
