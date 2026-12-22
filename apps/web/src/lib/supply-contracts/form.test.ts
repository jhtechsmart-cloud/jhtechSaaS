import { describe, expect, it } from "vitest";
import { buildSupplyContractPrefill, type SupplyContractDetails } from "@jhtechsaas/shared";
import { mergeQuoteReload, paymentsMismatch, paymentsSum } from "./form";

// 계약서 작성 폼 순수 로직 — 대금 합계 검증·견적 재불러오기 병합.
function base(): SupplyContractDetails {
  const { details } = buildSupplyContractPrefill({
    company: null,
    application: { company: "갑 상사" },
    quote: null,
    today: "2026-12-22",
  });
  return { ...details, amount: { supply: 75_000_000, vat: 7_500_000 } };
}

describe("paymentsSum / paymentsMismatch", () => {
  it("계약금+잔금 = 총액이면 불일치 아님", () => {
    const d = base();
    d.payments.deposit.amount = 24_000_000;
    d.payments.balance.amount = 58_500_000;
    expect(paymentsSum(d)).toBe(82_500_000);
    expect(paymentsMismatch(d)).toBe(false);
  });
  it("계약금만 입력하면 불일치", () => {
    const d = base();
    d.payments.deposit.amount = 24_000_000;
    expect(paymentsMismatch(d)).toBe(true);
  });
  it("금액이 전부 비어 있으면 불일치 아님", () => {
    const d = base();
    expect(paymentsSum(d)).toBe(0);
    expect(paymentsMismatch(d)).toBe(false);
  });
});

describe("mergeQuoteReload", () => {
  it("갑·대금·특기사항·담당·계약일은 보존하고 품목·금액·납기만 교체", () => {
    const cur = base();
    cur.buyer.name = "수정한 갑";
    cur.payments.deposit.amount = 1000;
    cur.specialNotes = ["특기"];
    cur.staff = { buyer: "홍", supplier: "김" };
    cur.contractDate = "2026-12-01";
    const re = base();
    re.items = [{ category: "프린터", model: "NEW", qty: "2set", details: ["a"] }];
    re.amount = { supply: 1, vat: 2 };
    re.deliveryDate = "2027-01-10";
    re.buyer.name = "덮이면 안 됨";
    const m = mergeQuoteReload(cur, re);
    expect(m.buyer.name).toBe("수정한 갑");
    expect(m.payments.deposit.amount).toBe(1000);
    expect(m.specialNotes).toEqual(["특기"]);
    expect(m.staff).toEqual({ buyer: "홍", supplier: "김" });
    expect(m.contractDate).toBe("2026-12-01");
    expect(m.items[0].model).toBe("NEW");
    expect(m.amount).toEqual({ supply: 1, vat: 2 });
    expect(m.deliveryDate).toBe("2027-01-10");
  });
});
