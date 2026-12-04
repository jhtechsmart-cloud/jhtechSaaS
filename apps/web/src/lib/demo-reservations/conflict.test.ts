import { describe, expect, it } from "vitest";
import { isReservationConflict } from "./conflict";

describe("isReservationConflict", () => {
  it("겹침 위반·교착은 충돌, 그 외는 아님", () => {
    expect(isReservationConflict("23P01")).toBe(true);
    expect(isReservationConflict("40P01")).toBe(true);
    expect(isReservationConflict("23514")).toBe(false);
    expect(isReservationConflict(undefined)).toBe(false);
  });
});
