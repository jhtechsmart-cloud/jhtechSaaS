import { describe, expect, test } from "vitest";
import { addDaysKst, kstDateHm, kstDateOf, kstHmOf, todayKst } from "./kst";

describe("kstDateOf / kstHmOf", () => {
  test("UTC ISO → KST 날짜·시각 (+9h)", () => {
    // 2026-07-01 05:00 UTC = 2026-07-01 14:00 KST
    expect(kstDateOf("2026-07-01T05:00:00+00:00")).toBe("2026-07-01");
    expect(kstHmOf("2026-07-01T05:00:00+00:00")).toBe("14:00");
  });

  test("UTC 저녁 → KST 다음날 새벽(날짜 밀림 처리)", () => {
    expect(kstDateOf("2026-07-01T16:30:00Z")).toBe("2026-07-02");
    expect(kstHmOf("2026-07-01T16:30:00Z")).toBe("01:30");
  });

  test("오프셋 없는 입력은 null(로컬타임 오해석 가드)", () => {
    expect(kstDateOf("2026-07-01T05:00:00")).toBeNull();
    expect(kstHmOf("잘못된값")).toBeNull();
  });
});

describe("todayKst", () => {
  test("UTC 15:30(=KST 다음날 00:30) 기준 날짜가 하루 앞선다", () => {
    expect(todayKst(new Date("2026-07-01T15:30:00Z"))).toBe("2026-07-02");
  });
});

describe("addDaysKst", () => {
  test("월말 넘김", () => {
    expect(addDaysKst("2026-06-30", 1)).toBe("2026-07-01");
  });
  test("음수(이전 달)", () => {
    expect(addDaysKst("2026-07-01", -1)).toBe("2026-06-30");
  });
});

// 견적 버전 이력 '발급일시' — UTC 문자열을 그대로 잘라 9시간 이르게 보이던 버그(운영 점검 BUG-2) 회귀 방지.
describe("kstDateHm", () => {
  test("DB(UTC) 시각을 KST 'YYYY-MM-DD · HH:mm'로", () => {
    // 운영 실측: 상단 17:08 / 버전표 08:08 로 어긋났던 값
    expect(kstDateHm("2026-12-07T08:08:41.123+00:00")).toBe("2026-12-07 · 17:08");
  });
  test("UTC 15시 이후는 KST 다음날", () => {
    expect(kstDateHm("2026-12-07T15:30:00Z")).toBe("2026-12-08 · 00:30");
  });
  test("해석 불가 입력은 원문 그대로(화면이 깨지지 않게)", () => {
    expect(kstDateHm("잘못된값")).toBe("잘못된값");
  });
});
