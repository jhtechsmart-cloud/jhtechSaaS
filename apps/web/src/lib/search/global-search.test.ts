import { describe, expect, test } from "vitest";
import {
  cleanQuery,
  searchDomains,
  buildApplicationSearchOr,
  buildCustomerSearchOr,
  buildServiceRequestSearchOr,
  buildServiceReportSearchOr,
} from "./global-search";

describe("cleanQuery — 검색어 정리", () => {
  test("빈 값·공백·메타문자만 있으면 null", () => {
    expect(cleanQuery(undefined)).toBeNull();
    expect(cleanQuery("")).toBeNull();
    expect(cleanQuery("   ")).toBeNull();
    expect(cleanQuery(",()%_*\\")).toBeNull();
    expect(cleanQuery('"')).toBeNull();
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

describe("고객 검색 조건", () => {
  test("글자 검색은 이름·장부명·대표자·담당자만", () => {
    expect(buildCustomerSearchOr("REQ-2026")).toBe(
      "name.ilike.%REQ-2026%,ledger_name.ilike.%REQ-2026%,ceo.ilike.%REQ-2026%,manager.ilike.%REQ-2026%",
    );
  });

  test("하이픈 넣은 사업자번호·전화번호는 숫자로 비교", () => {
    expect(buildCustomerSearchOr("823-12-34567")).toContain("search_digits.ilike.%8231234567%");
  });

  test("9자리 이하 숫자는 장부번호 일치도 본다", () => {
    expect(buildCustomerSearchOr("1234")).toContain("ledger_no.eq.1234");
    expect(buildCustomerSearchOr("8231234567")).not.toContain("ledger_no");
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

  test("숫자 10자리 사업자번호는 하이픈 넣어 저장된 행(3-2-5)도 찾는다", () => {
    expect(buildServiceRequestSearchOr("8231234567")).toBe(
      "contact_company.ilike.%8231234567%,seq_no.ilike.%8231234567%,biz_no.ilike.%8231234567%,biz_no.eq.823-12-34567",
    );
  });

  test("접수번호(REQ-·SR-) 검색은 숫자만 떼어 사업자번호로 찾지 않는다(엉뚱한 결과 방지)", () => {
    expect(buildApplicationSearchOr("REQ-2026")).toBe(
      "company.ilike.%REQ-2026%,seq_no.ilike.%REQ-2026%,biz_no.ilike.%REQ-2026%",
    );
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
