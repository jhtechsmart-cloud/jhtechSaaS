import { describe, expect, it } from "vitest";
import {
  buildReportListHref,
  buildSymptomOr,
  matchFaultItems,
  sanitizeCompanyTerm,
  sanitizeSymptomTerm,
} from "./report-search";

const ITEMS = ["헤드 노즐 막힘", "데드노즐·헤드 단선", "헤드 스트라이크(찍힘·긁힘)", "UV LED 출력 저하"];

describe("report-search", () => {
  it("업체명은 와일드카드만 제거하고 괄호는 보존", () => {
    expect(sanitizeCompanyTerm(" (주)재%현_테크 ")).toBe("(주)재현테크");
    expect(sanitizeCompanyTerm(null)).toBe("");
  });

  it("증상 검색어는 or() 구분자를 제거", () => {
    expect(sanitizeSymptomTerm('헤드,(막힘)"%')).toBe("헤드막힘");
  });

  it("사전 항목 부분일치(대소문자 무시)", () => {
    expect(matchFaultItems("헤드", ITEMS)).toEqual(["헤드 노즐 막힘", "데드노즐·헤드 단선", "헤드 스트라이크(찍힘·긁힘)"]);
    expect(matchFaultItems("uv led", ITEMS)).toEqual(["UV LED 출력 저하"]);
    expect(matchFaultItems("", ITEMS)).toEqual([]);
  });

  it("or 필터 = 진단 ilike + 항목 겹침(큰따옴표 인용)", () => {
    expect(buildSymptomOr("노즐", ITEMS)).toBe(
      'diagnosis.ilike.%노즐%,action_text.ilike.%노즐%,follow_memo.ilike.%노즐%,service_report_parts_text.ilike.%노즐%,faults.ov.{"헤드 노즐 막힘","데드노즐·헤드 단선"}',
    );
  });

  it("or 구분자·와일드카드가 든 검색어도 컬럼 필터를 깨지 않음(sanitize 후 5컬럼 모두 동일 값)", () => {
    const r = buildSymptomOr('a,b(c)"d%e_f*g\\h', ITEMS)!;
    expect(r).not.toMatch(/[()"*\\]/);
    expect(r.split(",")).toHaveLength(4); // 쉼표는 필터 구분자뿐(검색어 안의 쉼표 제거됨)
    expect(r).toContain("service_report_parts_text.ilike.%abcdefgh%");
  });
  it("사전에 없는 검색어는 진단만, 빈 검색어는 null", () => {
    expect(buildSymptomOr("소음", ITEMS)).toBe(
      "diagnosis.ilike.%소음%,action_text.ilike.%소음%,follow_memo.ilike.%소음%,service_report_parts_text.ilike.%소음%",
    );
    expect(buildSymptomOr("  ", ITEMS)).toBeNull();
  });

  it("URL 빌더는 탭·기간·검색어를 보존하고 빈 값은 생략", () => {
    expect(buildReportListHref({ tab: "all", period: "all" })).toBe("/admin/service-reports?tab=all");
    expect(buildReportListHref({ tab: "completed", period: "month", q: " 삼성 ", sym: "헤드" })).toBe(
      "/admin/service-reports?tab=completed&period=month&q=%EC%82%BC%EC%84%B1&sym=%ED%97%A4%EB%93%9C",
    );
  });
});
