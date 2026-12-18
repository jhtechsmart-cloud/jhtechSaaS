import type { ApplicationStatus } from "@/lib/customers/history";

// 계약완료(delivered) 전환 시 DB 트리거(auto_register_contract_equipment)가 견적 장비를 보유장비로 등록한다.
// 그 결과를 상태 변경 직후 사용자에게 알리는 문구 — 전환 전후 '이 의뢰 출처 보유장비 수'로 판정한다.
export type ContractEquipmentNotice = { tone: "success" | "warning"; text: string };

export function contractEquipmentNotice(p: {
  from: ApplicationStatus;
  to: ApplicationStatus;
  before: number;
  after: number;
}): ContractEquipmentNotice | null {
  if (p.to !== "delivered" || p.from === "delivered") return null;
  if (p.before > 0) return null; // 이미 등록된 의뢰(재전환) — 트리거도 다시 등록하지 않음
  if (p.after > 0) return { tone: "success", text: `견적서의 장비 ${p.after}대를 고객 보유장비로 자동 등록했습니다.` };
  return { tone: "warning", text: "보유장비를 자동 등록하지 못했습니다. 고객 등록 여부와 발행 견적서의 장비 선택(직접입력 제외)을 확인하고, 필요하면 고객 정보에서 직접 등록하세요." };
}
