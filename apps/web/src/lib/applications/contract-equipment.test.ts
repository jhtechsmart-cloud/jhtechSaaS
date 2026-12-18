import { describe, expect, test } from "vitest";
import { contractEquipmentNotice } from "./contract-equipment";

describe("계약완료 전환 후 보유장비 자동 등록 안내", () => {
  test("새로 등록된 대수를 알린다", () => {
    expect(contractEquipmentNotice({ from: "quote_sent", to: "delivered", before: 0, after: 3 })).toEqual({
      tone: "success",
      text: "견적서의 장비 3대를 고객 보유장비로 자동 등록했습니다.",
    });
  });

  test("등록되지 않았으면 이유와 대처를 안내한다", () => {
    expect(contractEquipmentNotice({ from: "quote_sent", to: "delivered", before: 0, after: 0 })).toEqual({
      tone: "warning",
      text: "보유장비를 자동 등록하지 못했습니다. 고객 등록 여부와 발행 견적서의 장비 선택(직접입력 제외)을 확인하고, 필요하면 고객 정보에서 직접 등록하세요.",
    });
  });

  test("이미 등록돼 있던 의뢰(계약완료 재전환)·다른 상태 변경은 안내 없음", () => {
    expect(contractEquipmentNotice({ from: "collecting", to: "delivered", before: 2, after: 2 })).toBeNull();
    expect(contractEquipmentNotice({ from: "delivered", to: "collecting", before: 2, after: 2 })).toBeNull();
    expect(contractEquipmentNotice({ from: "delivered", to: "delivered", before: 0, after: 0 })).toBeNull();
  });
});
