import { describe, expect, it } from "vitest";
import { formatKstDateTime } from "./kst-datetime";

describe("formatKstDateTime", () => {
  it("오전·오후·정오·자정", () => {
    expect(formatKstDateTime("2026-12-04T02:25:00Z")).toBe("2026. 12. 04. 오전 11:25");
    expect(formatKstDateTime("2026-12-04T06:05:00Z")).toBe("2026. 12. 04. 오후 03:05");
    expect(formatKstDateTime("2026-12-04T03:00:00Z")).toBe("2026. 12. 04. 오후 12:00");
    expect(formatKstDateTime("2026-12-03T15:00:00Z")).toBe("2026. 12. 04. 오전 12:00");
  });

  it("연도 경계와 +00:00 형식(DB 값)", () => {
    expect(formatKstDateTime("2026-12-31T15:30:00.123+00:00")).toBe("2027. 01. 01. 오전 12:30");
  });

  it("해석할 수 없는 값은 원문 그대로", () => {
    expect(formatKstDateTime("x")).toBe("x");
  });
});
