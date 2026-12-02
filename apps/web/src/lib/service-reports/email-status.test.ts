import { describe, expect, it } from "vitest";
import { toFieldEmailStatus } from "./email-status";

// 현장 완료 화면 — 테스트 모드(가짜 발송기)로 처리된 메일을 '발송됨'으로 보여주면 안 된다.
describe("toFieldEmailStatus", () => {
  it("기록 없음 → skipped(승인 후 사무실 발송 안내)", () => {
    expect(toFieldEmailStatus(undefined)).toBe("skipped");
  });
  it("sent + simulated → simulated(실제 미발송)", () => {
    expect(toFieldEmailStatus({ status: "sent", simulated: true })).toBe("simulated");
  });
  it("sent + 실발송 → sent", () => {
    expect(toFieldEmailStatus({ status: "sent", simulated: false })).toBe("sent");
  });
  it("failed·pending은 그대로", () => {
    expect(toFieldEmailStatus({ status: "failed", simulated: null })).toBe("failed");
    expect(toFieldEmailStatus({ status: "pending", simulated: null })).toBe("pending");
  });
});
