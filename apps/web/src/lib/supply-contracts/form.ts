// 상품공급계약서 작성 폼 순수 로직 — 저장 권위는 서버 RPC, 여기선 표시·병합만 담당.
import { contractTotals, PAYMENT_KEYS, type SupplyContractDetails } from "@jhtechsaas/shared";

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
