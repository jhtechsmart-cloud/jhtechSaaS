import { describe, expect, it } from "vitest";
import { SupplyContractDetailsSchema, type SupplyContractDetails } from "@jhtechsaas/shared";
import { emptyPaymentRuns, pairDetailLines, renderContractHtml, type ContractHtmlData } from "./contract-html";

// 상품공급계약서 HTML 조립 — 양식 문구·금액·품목·대금표·약관·이스케이프.
const payment = (over: Partial<SupplyContractDetails["payments"]["deposit"]> = {}) => ({
  method: "",
  amount: null,
  date: null,
  note: "",
  ...over,
});

function details(over: Partial<SupplyContractDetails> = {}): SupplyContractDetails {
  return SupplyContractDetailsSchema.parse({
    buyer: {
      name: "(주)선명씨앤피",
      ceo: "이상철",
      address1: "서울특별시 중구 충무로 29, 301호,301-1호,",
      address2: "805호 (초동, 아시아미디어타워)",
      bizNo: "1068662778",
      phone: "02-797-9590",
    },
    amount: { supply: 75_000_000, vat: 7_500_000 },
    items: [
      {
        category: "디지털평판컷팅기",
        model: "멀티컷 JP2516",
        qty: "1set",
        details: ["라우터 툴 (아크릴 커팅용)"],
      },
    ],
    deliveryDate: "2026-09-20",
    payments: {
      deposit: payment({ amount: 24_000_000, date: "2026-09-11" }),
      interim1: payment(),
      interim2: payment(),
      interim3: payment(),
      balance: payment({ amount: 58_500_000, date: "2026-10-13" }),
      vat: payment(),
    },
    specialNotes: ["무상AS 1년 (소모품 제외)"],
    staff: { buyer: "김담당", supplier: "박기사" },
    contractDate: "2026-09-10",
    ...over,
  });
}

function make(over: Partial<SupplyContractDetails> = {}): ContractHtmlData {
  return {
    details: details(over),
    termsVersion: "2026-01",
    assets: {
      font: "data:font/otf;base64,AAAA",
      titleFont: "data:font/otf;base64,BBBB",
      border: "data:image/png;base64,CCCC",
      ornament: "data:image/png;base64,DDDD",
      footerLogo: "data:image/png;base64,EEEE",
    },
  };
}

const count = (hay: string, needle: string) => hay.split(needle).length - 1;

describe("renderContractHtml", () => {
  it("제목·갑 상호(서문/표 + 구매자 블록)·금액(숫자·한글)", () => {
    const html = renderContractHtml(make());
    expect(html).toContain("상품 공급 계약서");
    expect(count(html, "(주)선명씨앤피")).toBeGreaterThanOrEqual(2);
    expect(html).toContain("팔천이백오십만");
    expect(html).toContain("82,500,000");
    expect(html).toContain("75,000,000");
    expect(html).toContain("7,500,000");
    // 사업자번호는 000-00-00000 형식으로
    expect(html).toContain("106-86-62778");
  });

  it("품목 모델명·상세내역·납품예정일", () => {
    const html = renderContractHtml(make());
    expect(html).toContain("멀티컷 JP2516");
    expect(html).toContain("디지털평판컷팅기");
    expect(html).toContain("라우터 툴 (아크릴 커팅용)");
    expect(html).toMatch(/2026<\/span>\s*<span[^>]*>년/);
  });

  it("대금 라벨 6개 + 날짜 없는 행은 '20 년 월 일' 틀", () => {
    const html = renderContractHtml(make());
    for (const label of ["계 약 금", "중도금(1)", "중도금(2)", "중도금(3)", "잔 금", "V . A . T"]) {
      expect(html).toContain(label);
    }
    expect(html).toContain("24,000,000");
    expect(html).toContain("58,500,000");
    // 날짜 없는 대금 행 4개(중도금 3 + VAT)는 연도 자리에 '20 '만
    expect(count(html, "20&nbsp;")).toBe(4);
  });

  it("2쪽 약관(행의 약관 버전) + 입금 계좌 + 공급자 고정 문구", () => {
    const html = renderContractHtml(make());
    expect(html).toContain("제4조(상품의 인도)");
    expect(html).toContain("제14조(관할법원)");
    expect(html).toContain("489701-01-262100");
    expect(html).toContain("李茂職");
    expect(html).toContain("에이스하이엔드타워 1차 705호");
    // 약관의 의도된 이중 공백 보존(pre-wrap)
    expect(html).toContain("상품대금을  2개월");
    expect(html).toContain("white-space: pre-wrap");
    // 제6조 전담 직원 이름
    expect(html).toContain("김담당");
    expect(html).toContain("박기사");
  });

  it("모르는 약관 버전이면 throw(다른 약관으로 조용히 렌더 금지)", () => {
    expect(() => renderContractHtml({ ...make(), termsVersion: "1999-01" })).toThrow();
  });

  it("사용자 입력은 HTML 이스케이프", () => {
    const html = renderContractHtml(
      make({
        specialNotes: ["<script>alert(1)</script>"],
      }),
    );
    expect(html).toContain("&lt;script&gt;");
    expect(html).not.toContain("<script>alert(1)</script>");
  });

  it("자산은 data URI 그대로 임베드, 1쪽 끝에서 쪽 나눔", () => {
    const html = renderContractHtml(make());
    expect(html).toContain("data:font/otf;base64,AAAA");
    expect(html).toContain("data:font/otf;base64,BBBB");
    expect(html).toContain("data:image/png;base64,CCCC");
    expect(html).toContain("data:image/png;base64,DDDD");
    expect(html).toContain("data:image/png;base64,EEEE");
    expect(html).toContain("page-break-after");
  });

  it("빈 납품예정일·금액 없는 대금은 빈칸", () => {
    const html = renderContractHtml(make({ deliveryDate: null }));
    expect(html).not.toContain("NaN");
    expect(html).not.toContain("null");
    expect(html).not.toContain("undefined");
  });
});

describe("pairDetailLines", () => {
  it("연속한 두 줄이 모두 18자 이하면 한 행에 2열", () => {
    expect(pairDetailLines(["짧은 줄 A", "짧은 줄 B", "아주 긴 상세 내역 줄입니다 열여덟자를 넘어요", "C"])).toEqual([
      ["짧은 줄 A", "짧은 줄 B"],
      ["아주 긴 상세 내역 줄입니다 열여덟자를 넘어요"],
      ["C"],
    ]);
  });
  it("긴 줄 다음 짧은 줄 2개는 짝지음, 홀수 끝은 단독", () => {
    expect(pairDetailLines(["123456789012345678", "1234567890123456789", "a", "b", "c"])).toEqual([
      ["123456789012345678"],
      ["1234567890123456789"],
      ["a", "b"],
      ["c"],
    ]);
  });
});

describe("대금표 빈 칸 사선", () => {
  const slashCount = (html: string) => (html.match(/class="pay-slash"/g) ?? []).length;

  it("지급방식·금액이 모두 빈 연속 행을 하나로 묶는다(샘플처럼 중도금1~3 = 사선 1줄)", () => {
    const d = details();
    expect(emptyPaymentRuns(d.payments)).toEqual([
      [1, 3], // 중도금(1)~(3)
      [5, 5], // V.A.T
    ]);
    expect(slashCount(renderContractHtml(make()))).toBe(2);
  });

  it("지급방식이나 금액 중 하나라도 있으면 그 행은 사선 없음", () => {
    const base = details().payments;
    const payments = {
      ...base,
      interim2: { ...base.interim2, method: "현금" }, // 방식만
      vat: { ...base.vat, amount: 7_500_000 }, // 금액만
    };
    expect(emptyPaymentRuns(payments)).toEqual([
      [1, 1],
      [3, 3],
    ]);
  });

  it("일자·비고만 있는 행은 비어 있는 것으로 본다", () => {
    const base = details().payments;
    const payments = { ...base, interim1: { ...base.interim1, date: "2026-09-30", note: "메모" } };
    expect(emptyPaymentRuns(payments)[0]).toEqual([1, 3]);
  });

  it("6행이 모두 채워지면 사선이 없다", () => {
    const filled = { method: "현금", amount: 1, date: null, note: "" };
    const html = renderContractHtml(
      make({
        payments: {
          deposit: filled, interim1: filled, interim2: filled,
          interim3: filled, balance: filled, vat: filled,
        },
      }),
    );
    expect(slashCount(html)).toBe(0);
  });
});
