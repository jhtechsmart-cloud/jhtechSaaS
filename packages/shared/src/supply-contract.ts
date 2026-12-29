// 상품공급계약서 — 입력 데이터 형태(Zod)·견적 기반 자동채움·금액 계산.
// 화면(web)·PDF(worker) 공용. 견적서 SUPPLIER 상수와 별개로 계약서 전용 공급자 문구를 둔다.

import { z } from "zod";
import { numberToKoreanAmount } from "./korean-amount";
import type { QuoteLine } from "./quote-calc";

export const PAYMENT_KEYS = ["deposit", "interim1", "interim2", "interim3", "balance", "vat"] as const;
export type PaymentKey = (typeof PAYMENT_KEYS)[number];

export const PAYMENT_LABELS: Record<PaymentKey, string> = {
  deposit: "계약금",
  interim1: "중도금(1)",
  interim2: "중도금(2)",
  interim3: "중도금(3)",
  balance: "잔금",
  vat: "V.A.T",
};

export const MAX_DETAIL_LINES = 6;
export const MAX_ITEMS = 3;
export const MAX_SPECIAL_NOTES = 3;

// 입력 길이 상한 — 스키마와 화면 입력칸(maxLength)이 같은 값을 쓰도록 한 곳에서 관리.
export const CONTRACT_LIMITS = {
  buyerName: 100,
  ceo: 50,
  address: 80,
  phone: 30,
  category: 40,
  model: 60,
  qty: 10,
  detail: 45,
  payMethod: 20,
  payNote: 30,
  specialNote: 60,
  staff: 20,
  moneyDigits: 13,
} as const;

// 공급자(을) 고정 문구 — 계약서 1쪽 우하단 서명란.
export const CONTRACT_SUPPLIER = {
  lines: [
    "(주) 재현테크",
    "서울시 구로구 구로동 235-2",
    "에이스하이엔드타워 1차 705호",
    "대표이사 李茂職",
    "(印)",
  ],
} as const;

export const CONTRACT_BANK_LINE = "예 금 주 : (주)재현테크 / 은 행 명 : 국 민 은 행 / 계좌번호 : 489701-01-262100";

const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "날짜 형식은 YYYY-MM-DD");
const won = z.number().int().min(0);

const PaymentSchema = z.object({
  method: z.string().max(CONTRACT_LIMITS.payMethod),
  amount: won.nullable(),
  date: dateStr.nullable(),
  note: z.string().max(CONTRACT_LIMITS.payNote),
});

export const SupplyContractDetailsSchema = z
  .object({
    buyer: z.object({
      name: z.string().trim().min(1, "상호를 입력하세요").max(CONTRACT_LIMITS.buyerName),
      ceo: z.string().max(CONTRACT_LIMITS.ceo),
      address1: z.string().max(CONTRACT_LIMITS.address),
      address2: z.string().max(CONTRACT_LIMITS.address),
      bizNo: z.string().regex(/^(\d{10})?$/, "사업자등록번호는 숫자 10자리"),
      phone: z.string().max(CONTRACT_LIMITS.phone),
    }),
    amount: z.object({ supply: won, vat: won }),
    items: z
      .array(
        z.object({
          category: z.string().max(CONTRACT_LIMITS.category),
          model: z.string().max(CONTRACT_LIMITS.model),
          qty: z.string().max(CONTRACT_LIMITS.qty),
          details: z.array(z.string().max(CONTRACT_LIMITS.detail)),
        }),
      )
      .min(1)
      .max(MAX_ITEMS),
    deliveryDate: dateStr.nullable(),
    payments: z.object({
      deposit: PaymentSchema,
      interim1: PaymentSchema,
      interim2: PaymentSchema,
      interim3: PaymentSchema,
      balance: PaymentSchema,
      vat: PaymentSchema,
    }),
    specialNotes: z.array(z.string().max(CONTRACT_LIMITS.specialNote)).max(MAX_SPECIAL_NOTES),
    staff: z.object({ buyer: z.string().max(CONTRACT_LIMITS.staff), supplier: z.string().max(CONTRACT_LIMITS.staff) }),
    contractDate: dateStr,
  })
  .superRefine((v, ctx) => {
    const total = v.items.reduce((n, it) => n + it.details.length, 0);
    if (total > MAX_DETAIL_LINES) {
      ctx.addIssue({
        code: "custom",
        path: ["items"],
        message: `상세내역은 모두 합쳐 ${MAX_DETAIL_LINES}줄까지 입력할 수 있습니다`,
      });
    }
  });

export type SupplyContractDetails = z.infer<typeof SupplyContractDetailsSchema>;

// 부가세 제안값 — 견적 엔진(quote-calc)과 동일하게 round.
export function suggestVat(supply: number): number {
  return Math.round(supply * 0.1);
}

export function contractTotals(amount: { supply: number; vat: number }): {
  supply: number;
  vat: number;
  total: number;
  totalKorean: string;
} {
  const total = amount.supply + amount.vat;
  return { supply: amount.supply, vat: amount.vat, total, totalKorean: numberToKoreanAmount(total) };
}

// 주소를 공백 경계에서 2줄로 나눈다. 한 줄에 max자 이하로 최대한 채운다.
export function splitAddress(address: string, max = 40): [string, string] {
  const text = address.trim();
  if (text.length <= max) return [text, ""];
  // max자 안에서 마지막 공백 위치(없으면 max에서 강제 분리)
  const cut = text.lastIndexOf(" ", max);
  const at = cut > 0 ? cut : max;
  return [text.slice(0, at).trim(), text.slice(at).trim()];
}

export type ContractPrefillInput = {
  company: {
    name: string;
    ceo: string | null;
    address: string | null;
    biz_no: string | null;
    phone: string | null;
  } | null;
  application: {
    company: string;
    contact_phone?: string | null;
    phone?: string | null;
    address?: string | null;
    biz_no?: string | null;
  };
  quote: {
    supply_price: number;
    tax_price: number;
    delivery_date: string | null;
    items: QuoteLine[];
    options: QuoteLine[];
  } | null;
  categoryByEquipmentId?: Record<string, string>; // 장비 id → 분류명(품목명 첫 줄)
  today: string; // YYYY-MM-DD (KST, 호출측 주입)
};

// 사업자번호 — 숫자만 남겨 정확히 10자리일 때만 채택.
function normalizeBizNo(raw: string | null | undefined): string {
  const digits = (raw ?? "").replace(/\D/g, "");
  return digits.length === 10 ? digits : "";
}

// 자동채움 값이 스키마 상한을 넘어 첫 저장부터 실패하지 않도록 자른다.
// Zod max는 UTF-16 길이 기준 — 길이로 자르되 끝이 서로게이트 쌍의 앞절반이면 그 글자를 버린다.
const clamp = (v: string, max: number) => {
  const cut = v.slice(0, max);
  const last = cut.charCodeAt(cut.length - 1);
  return cut.length === max && last >= 0xd800 && last <= 0xdbff ? cut.slice(0, -1) : cut;
};

const emptyPayment = () => ({ method: "", amount: null, date: null, note: "" });

export function buildSupplyContractPrefill(input: ContractPrefillInput): {
  details: SupplyContractDetails;
  truncated: boolean;
} {
  const { company, application, quote, categoryByEquipmentId, today } = input;

  const [rawAddr1, rawAddr2] = splitAddress(company?.address ?? application.address ?? "");
  const address1 = clamp(rawAddr1, 80);
  const address2 = clamp(rawAddr2, 80);
  const buyer = company
    ? {
        name: clamp(company.name, 100),
        ceo: clamp(company.ceo ?? "", 50),
        address1,
        address2,
        bizNo: normalizeBizNo(company.biz_no),
        phone: clamp(company.phone ?? "", 30),
      }
    : {
        name: clamp(application.company, 100),
        ceo: "",
        address1,
        address2,
        bizNo: normalizeBizNo(application.biz_no),
        phone: clamp(application.contact_phone ?? application.phone ?? "", 30),
      };

  let truncated = false;
  // 상세내역 후보 = 포함옵션 먼저, 추가옵션 다음. kind 없는 줄(할인·직접입력)은 제외.
  const optionNames = quote
    ? [
        ...quote.options.filter((o) => o.kind === "included"),
        ...quote.options.filter((o) => o.kind === "extra"),
      ].map((o) => clamp(o.name, 45))
    : [];

  let items: SupplyContractDetails["items"];
  const equipmentLines = quote ? quote.items.filter((l) => l.equipmentId) : [];
  if (equipmentLines.length > 0) {
    if (equipmentLines.length > MAX_ITEMS) truncated = true;
    items = equipmentLines.slice(0, MAX_ITEMS).map((l) => ({
      category: clamp((l.equipmentId && categoryByEquipmentId?.[l.equipmentId]) || "", 40),
      model: clamp(l.name, 60),
      qty: `${l.quantity}set`,
      details: [],
    }));
    // 옵션은 견적 전체에 걸린 것이라 첫 행에 모은다(6줄 상한).
    if (optionNames.length > MAX_DETAIL_LINES) truncated = true;
    items[0].details = optionNames.slice(0, MAX_DETAIL_LINES);
  } else {
    const model = quote?.items[0]?.name ?? quote?.options[0]?.name ?? "";
    items = [{ category: "", model: clamp(model, 60), qty: "1set", details: [] }];
  }

  const details: SupplyContractDetails = {
    buyer,
    amount: { supply: quote?.supply_price ?? 0, vat: quote?.tax_price ?? 0 },
    items,
    deliveryDate: quote?.delivery_date ?? null,
    payments: {
      deposit: emptyPayment(),
      interim1: emptyPayment(),
      interim2: emptyPayment(),
      interim3: emptyPayment(),
      balance: emptyPayment(),
      vat: emptyPayment(),
    },
    specialNotes: [],
    staff: { buyer: "", supplier: "" },
    contractDate: today,
  };
  return { details, truncated };
}
