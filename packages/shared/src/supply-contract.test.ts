import { describe, expect, it } from "vitest";
import {
  SupplyContractDetailsSchema,
  buildSupplyContractPrefill,
  contractTotals,
  suggestVat,
  splitAddress,
  PAYMENT_KEYS,
  type SupplyContractDetails,
} from "./supply-contract";
import { getContractTerms, CURRENT_TERMS_VERSION } from "./supply-contract-terms";

const EQ = "11111111-1111-1111-1111-111111111111";
const company = {
  name: "(주)테스트",
  ceo: "홍길동",
  address: "서울시 구로구 구로동 235-2 에이스하이엔드타워 1차 705호",
  biz_no: "123-45-67890",
  phone: "02-1234-5678",
};
const application = { company: "신청사", contact_phone: "010-1111-2222", phone: "031-000-0000" };
const line = (name: string, extra: object = {}) => ({ name, unitPrice: 0, quantity: 1, ...extra });
const baseQuote = (items: ReturnType<typeof line>[], options: ReturnType<typeof line>[]) => ({
  supply_price: 75_000_000,
  tax_price: 7_500_000,
  delivery_date: "2027-01-15",
  items,
  options,
});

describe("contractTotals / suggestVat", () => {
  it("총액·한글 금액", () => {
    expect(contractTotals({ supply: 75_000_000, vat: 7_500_000 })).toMatchObject({
      total: 82_500_000,
      totalKorean: "팔천이백오십만",
    });
    expect(contractTotals({ supply: 25_000_000, vat: 2_500_000 }).totalKorean).toBe("이천칠백오십만");
    expect(contractTotals({ supply: 1_234_567_890, vat: 0 }).total).toBe(1_234_567_890);
  });
  it("부가세 제안은 round", () => {
    expect(suggestVat(75_000_000)).toBe(7_500_000);
    expect(suggestVat(15)).toBe(2);
  });
});

describe("splitAddress", () => {
  it("짧으면 한 줄", () => expect(splitAddress("서울시 구로구")).toEqual(["서울시 구로구", ""]));
  it("공백 경계에서 2줄", () => {
    const [a, b] = splitAddress(company.address, 20);
    expect(a.length).toBeLessThanOrEqual(20);
    expect(`${a} ${b}`).toBe(company.address);
  });
});

describe("buildSupplyContractPrefill", () => {
  it("고객 연결", () => {
    const { details } = buildSupplyContractPrefill({
      company,
      application,
      quote: baseQuote([line("장비A", { equipmentId: EQ })], []),
      today: "2026-12-22",
    });
    expect(details.buyer).toMatchObject({ name: "(주)테스트", ceo: "홍길동", bizNo: "1234567890", phone: "02-1234-5678" });
    expect(`${details.buyer.address1} ${details.buyer.address2}`.trim()).toBe(company.address);
    expect(details.amount).toEqual({ supply: 75_000_000, vat: 7_500_000 });
    expect(details.deliveryDate).toBe("2027-01-15");
    expect(details.contractDate).toBe("2026-12-22");
    expect(Object.keys(details.payments)).toEqual([...PAYMENT_KEYS]);
    for (const k of PAYMENT_KEYS) {
      expect(details.payments[k]).toEqual({ method: "", amount: null, date: null, note: "" });
    }
    expect(SupplyContractDetailsSchema.safeParse(details).success).toBe(true);
  });

  it("고객 미연결", () => {
    const { details } = buildSupplyContractPrefill({ company: null, application, quote: null, today: "2026-12-22" });
    expect(details.buyer.name).toBe("신청사");
    expect(details.buyer.phone).toBe("010-1111-2222");
  });

  it("잘못된 사업자번호는 빈 값", () => {
    const { details } = buildSupplyContractPrefill({
      company: { ...company, biz_no: "123" },
      application,
      quote: null,
      today: "2026-12-22",
    });
    expect(details.buyer.bizNo).toBe("");
  });

  it("장비 1 + 포함 2 + 추가 1", () => {
    const { details, truncated } = buildSupplyContractPrefill({
      company,
      application,
      quote: baseQuote(
        [line("장비A", { equipmentId: EQ })],
        [line("포함1", { kind: "included" }), line("추가1", { kind: "extra" }), line("포함2", { kind: "included" }), line("할인")],
      ),
      categoryByEquipmentId: { [EQ]: "프린터" },
      today: "2026-12-22",
    });
    expect(details.items).toEqual([
      { category: "프린터", model: "장비A", qty: "1set", details: ["포함1", "포함2", "추가1"] },
    ]);
    expect(truncated).toBe(false);
  });

  it("옵션 8개면 6줄로 자르고 truncated", () => {
    const opts = Array.from({ length: 8 }, (_, i) => line(`옵션${i}`, { kind: "included" }));
    const { details, truncated } = buildSupplyContractPrefill({
      company,
      application,
      quote: baseQuote([line("장비A", { equipmentId: EQ })], opts),
      today: "2026-12-22",
    });
    expect(details.items[0].details).toHaveLength(6);
    expect(truncated).toBe(true);
    expect(SupplyContractDetailsSchema.safeParse(details).success).toBe(true);
  });

  it("장비 줄 0개면 첫 줄 이름", () => {
    const { details } = buildSupplyContractPrefill({
      company,
      application,
      quote: baseQuote([line("직접입력 장비")], []),
      today: "2026-12-22",
    });
    expect(details.items).toEqual([{ category: "", model: "직접입력 장비", qty: "1set", details: [] }]);
  });

  it("quote null", () => {
    const { details } = buildSupplyContractPrefill({ company, application, quote: null, today: "2026-12-22" });
    expect(details.amount).toEqual({ supply: 0, vat: 0 });
    expect(details.items).toEqual([{ category: "", model: "", qty: "1set", details: [] }]);
  });

  it("너무 긴 값은 스키마 상한으로 잘려 첫 저장이 통과", () => {
    const long = "가".repeat(200);
    const { details } = buildSupplyContractPrefill({
      company: { ...company, name: long, address: "나".repeat(300) },
      application,
      quote: baseQuote([line(long, { equipmentId: EQ })], [line(long, { kind: "included" })]),
      categoryByEquipmentId: { [EQ]: long },
      today: "2026-12-22",
    });
    expect(details.items[0].model).toHaveLength(60);
    expect(details.items[0].category).toHaveLength(40);
    expect(details.items[0].details[0]).toHaveLength(45);
    expect(details.buyer.address2.length).toBeLessThanOrEqual(80);
    expect(SupplyContractDetailsSchema.safeParse(details).success).toBe(true);
  });

  it("장비 4개면 3행 + truncated", () => {
    const items = Array.from({ length: 4 }, (_, i) => line(`장비${i}`, { equipmentId: EQ }));
    const { details, truncated } = buildSupplyContractPrefill({ company, application, quote: baseQuote(items, []), today: "2026-12-22" });
    expect(details.items).toHaveLength(3);
    expect(truncated).toBe(true);
  });
});

describe("자동채움 자르기", () => {
  it("상한 경계의 이모지는 서로게이트 쌍을 쪼개지 않는다", () => {
    const name = "가".repeat(99) + "😀"; // UTF-16 길이 101
    const { details } = buildSupplyContractPrefill({ company: { ...company, name }, application, quote: null, today: "2026-12-22" });
    expect(details.buyer.name).toBe("가".repeat(99));
    expect(SupplyContractDetailsSchema.safeParse(details).success).toBe(true);
  });
});

describe("SupplyContractDetailsSchema", () => {
  const ok = (): SupplyContractDetails =>
    buildSupplyContractPrefill({ company, application, quote: null, today: "2026-12-22" }).details;

  it("상세내역 합계 7줄 거부", () => {
    const d = ok();
    d.items = [
      { category: "", model: "a", qty: "1set", details: ["1", "2", "3", "4"] },
      { category: "", model: "b", qty: "1set", details: ["5", "6", "7"] },
    ];
    const r = SupplyContractDetailsSchema.safeParse(d);
    expect(r.success).toBe(false);
    expect(JSON.stringify(r.error?.issues)).toContain("6줄");
  });
  it("품목 4행 거부", () => {
    const d = ok();
    d.items = Array.from({ length: 4 }, () => ({ category: "", model: "a", qty: "1set", details: [] }));
    expect(SupplyContractDetailsSchema.safeParse(d).success).toBe(false);
  });
  it("특기사항 4줄 거부", () => {
    const d = ok();
    d.specialNotes = ["a", "b", "c", "d"];
    expect(SupplyContractDetailsSchema.safeParse(d).success).toBe(false);
  });
});

describe("약관", () => {
  it("2026-01 판", () => {
    const t = getContractTerms(CURRENT_TERMS_VERSION);
    expect(t.articles).toHaveLength(11);
    expect(t.articles[0].title).toBe("제4조(상품의 인도)");
    expect(t.articles[10].title).toBe("제14조(관할법원)");
    expect(t.closing).toContain("1부씩 보관한다");
  });
  it("미지 버전은 throw", () => {
    expect(() => getContractTerms("x")).toThrow();
  });
});
