import { judgeWarranty } from "@jhtechsaas/shared";
import type { ReportPayload } from "./types";

// 시스템이 자동 제안할 때 쓰는 무상 사유 — 기사가 직접 고른 사유와 구분하는 표식이기도 하다.
const WARRANTY_REASON = "보증기간 내";

type Charge = Pick<ReportPayload, "charge_type" | "free_reason">;

// 구매(설치)일이 정해질 때 보증 판정에 맞춰 유·무상을 제안한다(운영 점검 F-01).
// 기사가 직접 고른 값은 덮어쓰지 않는다:
//  - 보증기간 내: 이미 무상이면(사유 무관) 그대로, 유상이면 무상('보증기간 내')으로.
//  - 보증 만료: 시스템이 제안한 무상('보증기간 내')만 유상으로 되돌리고, 다른 사유의 무상은 유지.
export function suggestChargeForPurchase(
  current: Charge,
  purchasedAt: string | null | undefined,
  now: Date,
): Partial<Charge> {
  const w = judgeWarranty(purchasedAt, now);
  if (!w) return {};
  if (w.inWarranty) {
    return current.charge_type === "free" ? {} : { charge_type: "free", free_reason: WARRANTY_REASON };
  }
  return current.charge_type === "free" && current.free_reason === WARRANTY_REASON
    ? { charge_type: "paid", free_reason: "" }
    : {};
}
