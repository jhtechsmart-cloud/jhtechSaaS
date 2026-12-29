// 상품공급계약서 작성 폼 순수 로직 — 저장 권위는 서버 RPC, 여기선 표시·병합만 담당.
import { can, contractTotals, PAYMENT_KEYS, suggestVat, type SupplyContractDetails } from "@jhtechsaas/shared";

// 입력된 대금 금액의 합(빈 칸은 0).
export function paymentsSum(details: SupplyContractDetails): number {
  return PAYMENT_KEYS.reduce((n, k) => n + (details.payments[k].amount ?? 0), 0);
}

// 금액이 1개 이상 입력됐는데 합이 총액(공급가+VAT)과 다르면 true.
export function paymentsMismatch(details: SupplyContractDetails): boolean {
  const any = PAYMENT_KEYS.some((k) => details.payments[k].amount !== null);
  if (!any) return false;
  return paymentsSum(details) !== contractTotals(details.amount).total;
}

// 대금 표의 V.A.T 행 자동 계산 — 계약금·중도금·잔금은 공급가 기준 금액, V.A.T 행 = 그 합계의 10%(견적 엔진과 같은 반올림).
// 위쪽 금액이 하나도 없으면 V.A.T 금액도 비운다. 지급방식·일자·비고는 손대지 않는다.
export function withAutoPaymentVat(
  payments: SupplyContractDetails["payments"],
): SupplyContractDetails["payments"] {
  const baseKeys = PAYMENT_KEYS.filter((k) => k !== "vat");
  const any = baseKeys.some((k) => payments[k].amount !== null);
  const baseSum = baseKeys.reduce((n, k) => n + (payments[k].amount ?? 0), 0);
  return { ...payments, vat: { ...payments.vat, amount: any ? suggestVat(baseSum) : null } };
}

// [견적에서 다시 불러오기] — 품목·금액·납기만 교체하고 나머지(갑·대금·특기사항·담당·계약일)는 현재 값 유지.
export function mergeQuoteReload(
  current: SupplyContractDetails,
  reloaded: SupplyContractDetails,
): SupplyContractDetails {
  return {
    ...current,
    items: reloaded.items,
    amount: reloaded.amount,
    deliveryDate: reloaded.deliveryDate,
  };
}

// 계약서 접근 스코프 — 배정 본인 OR applications.view_all(슈퍼 권한 포함). 의뢰 열람(claim 풀 등)보다 좁다.
export function canAccessContractScope(
  assigneeId: string | null,
  userId: string,
  permissions: readonly string[],
): boolean {
  return can(permissions, "applications.view_all") || (assigneeId !== null && assigneeId === userId);
}

// 입력 항목 경로 → 화면 이름. Zod 기본(영어) 메시지에 항목명을 붙여 한국어로 안내할 때 쓴다.
const FIELD_LABELS: Record<string, string> = {
  buyer: "계약자", name: "상호", ceo: "대표자", address1: "주소 1", address2: "주소 2", bizNo: "사업자등록번호",
  phone: "연락처", amount: "계약 금액", supply: "공급가", vat: "VAT", items: "품목", category: "분류",
  model: "모델", qty: "수량", details: "상세내역", deliveryDate: "납품예정일", payments: "대금 지급",
  deposit: "계약금", interim1: "중도금(1)", interim2: "중도금(2)", interim3: "중도금(3)", balance: "잔금",
  method: "지급방식", date: "일자", note: "비고", specialNotes: "특기사항", staff: "전담 직원",
  supplier: "전담 직원(을)", contractDate: "계약일",
};

// Zod 이슈 1건 → 한국어 안내. 커스텀(한글) 메시지는 그대로, 기본(영어) 메시지는 항목명 + 일반 문구로 바꾼다.
export function contractIssueMessage(
  issue: { message: string; path: ReadonlyArray<PropertyKey>; code?: string } | undefined,
): string {
  if (!issue) return "입력값을 확인하세요.";
  if (/[가-힣]/.test(issue.message)) return issue.message;
  const names = issue.path
    .filter((seg): seg is string => typeof seg === "string")
    .map((seg) => FIELD_LABELS[seg] ?? seg);
  const where = names.length ? names.join(" › ") : "입력값";
  return issue.code === "too_big" ? `${where}이(가) 너무 깁니다. 길이를 줄여 주세요.` : `${where}을(를) 확인하세요.`;
}
