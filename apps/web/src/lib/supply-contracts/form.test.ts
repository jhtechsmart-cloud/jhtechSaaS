import { describe, expect, it } from "vitest";
import { SupplyContractDetailsSchema, buildSupplyContractPrefill, type SupplyContractDetails } from "@jhtechsaas/shared";
import { contractIssueMessage, mergeQuoteReload, paymentsMismatch, paymentsSum, withAutoPaymentVat } from "./form";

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

describe("contractIssueMessage", () => {
  it("영어 기본 메시지는 항목명이 붙은 한국어로 바뀐다", () => {
    const d = base();
    d.specialNotes = ["가".repeat(61)];
    const r = SupplyContractDetailsSchema.safeParse(d);
    expect(r.success).toBe(false);
    if (!r.success) expect(contractIssueMessage(r.error.issues[0])).toBe("특기사항이(가) 너무 깁니다. 길이를 줄여 주세요.");
  });
  it("한글 커스텀 메시지는 그대로 둔다", () => {
    const d = base();
    d.buyer.name = "";
    const r = SupplyContractDetailsSchema.safeParse(d);
    if (!r.success) expect(contractIssueMessage(r.error.issues[0])).toBe("상호를 입력하세요");
  });
});

describe("withAutoPaymentVat", () => {
  it("계약금·중도금·잔금 합계의 10%(반올림)로 V.A.T 행을 채운다", () => {
    const d = base();
    d.payments.deposit.amount = 20_000_000;
    d.payments.interim1.amount = 5_000_005;
    d.payments.balance.amount = 50_000_000;
    const p = withAutoPaymentVat(d.payments);
    expect(p.vat.amount).toBe(7_500_001); // round(75,000,005 × 0.1)
    expect(p.deposit.amount).toBe(20_000_000);
  });
  it("공급가 기준 대금 + 자동 VAT = 총액이면 불일치 경고가 없다", () => {
    const d = base();
    d.payments.deposit.amount = 25_000_000;
    d.payments.balance.amount = 50_000_000;
    d.payments = withAutoPaymentVat(d.payments);
    expect(paymentsMismatch(d)).toBe(false);
  });
  it("위쪽 금액이 모두 비면 V.A.T 금액도 비운다(지급방식·일자·비고는 유지)", () => {
    const d = base();
    d.payments.vat = { method: "현금", amount: 1_000, date: "2027-01-01", note: "메모" };
    const p = withAutoPaymentVat(d.payments);
    expect(p.vat).toEqual({ method: "현금", amount: null, date: "2027-01-01", note: "메모" });
  });
});
