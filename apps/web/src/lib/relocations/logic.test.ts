import { describe, expect, it } from "vitest";
import { ReleaseOrderDetailsSchema } from "@jhtechsaas/shared";
import { buildRelocationPrefill, relocationCalendarEvents, relocationDayLabel } from "./logic";

// 장비 이전 일정(2026-11-19 미팅) 순수 로직 — 불러오기 초안 + 캘린더 날짜 펼치기.
describe("buildRelocationPrefill", () => {
  const company = { name: "현대광고", phone: "02-111-2222", address: "서울 본사", address_actual1: "경기 공장" };

  it("출고의뢰서가 있으면 설치주소·장비명·준비사항을 그대로 불러온다", () => {
    const r = buildRelocationPrefill({
      company,
      equipmentLabels: ["보유장비A"],
      releaseOrder: {
        id: "ro-1",
        install_address: "출고 설치주소",
        device_name: "R3",
        contact_phone: "010-1",
        details: ReleaseOrderDetailsSchema.parse({ prep: { transport: ["윙바디"], electricalNote: "380V" } }),
      },
    });
    expect(r.out_address).toBe("출고 설치주소");
    expect(r.device_name).toBe("R3");
    expect(r.contact_phone).toBe("010-1");
    expect(r.release_order_id).toBe("ro-1");
    expect(r.details.prep.transport).toEqual(["윙바디"]);
    expect(r.details.prep.electricalNote).toBe("380V");
  });

  it("출고의뢰서가 없으면 고객 설치주소(없으면 본사)·보유장비 이름을 불러온다", () => {
    const r = buildRelocationPrefill({ company, equipmentLabels: ["A", "B"], releaseOrder: null });
    expect(r.out_address).toBe("경기 공장");
    expect(r.device_name).toBe("A, B");
    expect(r.contact_phone).toBe("02-111-2222");
    expect(r.release_order_id).toBeNull();
    const noActual = buildRelocationPrefill({ company: { ...company, address_actual1: null }, equipmentLabels: [], releaseOrder: null });
    expect(noActual.out_address).toBe("서울 본사");
  });

  it("반입지(새 주소)는 비워 둔다 — 이전할 곳은 사람이 입력", () => {
    expect(buildRelocationPrefill({ company, equipmentLabels: [], releaseOrder: null }).in_address).toBe("");
  });
});

describe("relocationDayLabel", () => {
  it("하루 이전 / 반출일 / 반입일 / 중간일", () => {
    expect(relocationDayLabel("2026-12-10", "2026-12-10", "2026-12-10")).toBe("이전");
    expect(relocationDayLabel("2026-12-10", "2026-12-10", "2026-12-12")).toBe("반출");
    expect(relocationDayLabel("2026-12-12", "2026-12-10", "2026-12-12")).toBe("반입");
    expect(relocationDayLabel("2026-12-11", "2026-12-10", "2026-12-12")).toBe("이전 중");
  });
});

describe("relocationCalendarEvents", () => {
  const row = { id: "r1", company: "현대광고", out_date: "2026-12-10", in_date: "2026-12-12", status: "planned" };

  it("반출일~반입일 매일 1칸씩, 창 [from,to) 안만", () => {
    const ev = relocationCalendarEvents([row], "2026-12-11", "2026-12-20");
    expect(ev.map((e) => [e.date, e.title])).toEqual([
      ["2026-12-11", "현대광고 이전 중"],
      ["2026-12-12", "현대광고 반입"],
    ]);
    expect(ev[0]).toMatchObject({ type: "relocation", hm: null, href: "/admin/relocations/r1" });
    expect(new Set(ev.map((e) => e.id)).size).toBe(2); // 칸마다 고유 id(React key)
  });

  it("취소된 이전은 표시하지 않는다", () => {
    expect(relocationCalendarEvents([{ ...row, status: "canceled" }], "2026-12-01", "2026-12-31")).toEqual([]);
  });
});
