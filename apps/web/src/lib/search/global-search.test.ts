import { describe, expect, test } from "vitest";
import {
  cleanQuery,
  searchDomains,
  buildApplicationSearchOr,
  buildServiceRequestSearchOr,
  buildServiceReportSearchOr,
} from "./global-search";

describe("cleanQuery — 검색어 정리", () => {
  test("빈 값·공백·메타문자만 있으면 null", () => {
    expect(cleanQuery(undefined)).toBeNull();
    expect(cleanQuery("")).toBeNull();
    expect(cleanQuery("   ")).toBeNull();
    expect(cleanQuery(",()%_*\\")).toBeNull();
  });

  test("PostgREST 메타문자(,()%_*\\) 제거 — 필터 주입 차단, 하이픈·한글 보존", () => {
    expect(cleanQuery(" 대한,사인(%) ")).toBe("대한사인");
    expect(cleanQuery("REQ-2026")).toBe("REQ-2026");
  });

  test("50자 초과는 잘라냄", () => {
    expect(cleanQuery("가".repeat(80))).toBe("가".repeat(50));
  });
});

describe("searchDomains — 권한별 검색 대상(사이드바 노출 조건과 동일)", () => {
  test("관리자(users.manage)는 4개 전부", () => {
    expect(searchDomains(["users.manage"])).toEqual(["customers", "applications", "service_requests", "service_reports"]);
  });

  test("기사(service_reports.write)는 서비스 리포트만", () => {
    expect(searchDomains(["service_reports.write"])).toEqual(["service_reports"]);
  });

  test("영업 프리셋 일부 권한 — 고객·견적·A/S 신청·리포트 조회", () => {
    expect(
      searchDomains(["customers.edit", "applications.claim", "service_requests.create", "service_reports.view"]),
    ).toEqual(["customers", "applications", "service_requests", "service_reports"]);
  });

  test("권한이 없으면 빈 목록", () => {
    expect(searchDomains([])).toEqual([]);
  });
});

describe("검색 조건(.or) 생성", () => {
  test("견적 의뢰 — 회사명·접수번호·사업자번호, 숫자 3자리 이상이면 하이픈 없는 숫자로도", () => {
    expect(buildApplicationSearchOr("대한")).toBe("company.ilike.%대한%,seq_no.ilike.%대한%,biz_no.ilike.%대한%");
    expect(buildApplicationSearchOr("123-45-67890")).toBe(
      "company.ilike.%123-45-67890%,seq_no.ilike.%123-45-67890%,biz_no.ilike.%123-45-67890%,biz_no.ilike.%1234567890%",
    );
  });

  test("A/S 신청 — 업체명·접수번호·사업자번호", () => {
    expect(buildServiceRequestSearchOr("대한")).toBe(
      "contact_company.ilike.%대한%,seq_no.ilike.%대한%,biz_no.ilike.%대한%",
    );
    expect(buildServiceRequestSearchOr("12")).toBe("contact_company.ilike.%12%,seq_no.ilike.%12%,biz_no.ilike.%12%");
  });

  test("서비스 리포트 — 고객명·리포트번호·장비명·사업자번호", () => {
    expect(buildServiceReportSearchOr("XTRA")).toBe(
      "customer_name.ilike.%XTRA%,seq_no.ilike.%XTRA%,device_name.ilike.%XTRA%,customer_biz_no.ilike.%XTRA%",
    );
    expect(buildServiceReportSearchOr("119-25")).toBe(
      "customer_name.ilike.%119-25%,seq_no.ilike.%119-25%,device_name.ilike.%119-25%,customer_biz_no.ilike.%119-25%,customer_biz_no.ilike.%11925%",
    );
  });
});
