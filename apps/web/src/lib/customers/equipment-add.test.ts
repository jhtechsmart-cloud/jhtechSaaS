import { describe, expect, it } from "vitest";
import { addCompanyEquipmentSchema, toAddRow } from "./equipment-add";

const C = "11111111-1111-4111-8111-111111111111";
const E = "22222222-2222-4222-8222-222222222222";
const ok = { company_id: C, equipment_id: E, serial_no: " SN-1 ", purchased_at: "2026-12-24", install_address: "", note: "" };

describe("addCompanyEquipmentSchema", () => {
  it("정상 입력은 trim되고 통과", () => {
    const r = addCompanyEquipmentSchema.safeParse(ok);
    expect(r.success).toBe(true);
    if (r.success) expect(r.data.serial_no).toBe("SN-1");
  });
  it("장비 id·고객 id는 uuid여야 함", () => {
    expect(addCompanyEquipmentSchema.safeParse({ ...ok, equipment_id: "" }).success).toBe(false);
    expect(addCompanyEquipmentSchema.safeParse({ ...ok, company_id: "x" }).success).toBe(false);
  });
  it("설치일은 빈 값 또는 실존 날짜만", () => {
    expect(addCompanyEquipmentSchema.safeParse({ ...ok, purchased_at: "" }).success).toBe(true);
    expect(addCompanyEquipmentSchema.safeParse({ ...ok, purchased_at: "2026-02-30" }).success).toBe(false);
    expect(addCompanyEquipmentSchema.safeParse({ ...ok, purchased_at: "26-1-1" }).success).toBe(false);
  });
  it("길이 제한(일련번호 100·주소 500·메모 2000)", () => {
    expect(addCompanyEquipmentSchema.safeParse({ ...ok, serial_no: "a".repeat(101) }).success).toBe(false);
    expect(addCompanyEquipmentSchema.safeParse({ ...ok, install_address: "a".repeat(501) }).success).toBe(false);
    expect(addCompanyEquipmentSchema.safeParse({ ...ok, note: "a".repeat(2001) }).success).toBe(false);
  });
});

describe("toAddRow", () => {
  it("빈 값은 null, label은 항상 null", () => {
    const v = addCompanyEquipmentSchema.parse({ ...ok, purchased_at: "" });
    expect(toAddRow(v)).toEqual({
      company_id: C, equipment_id: E, label: null, serial_no: "SN-1", purchased_at: null, install_address: null, note: null,
    });
  });
});
