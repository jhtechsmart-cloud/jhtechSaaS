-- 현장 기사(service_reports.write)에게 고객 명부 읽기 허용 (운영 점검 BUG-3, 2026-12-07)
--
-- 왜: 20260604120000(e5a)에서 companies_select를 "본인 담당 OR customers.view_all"로 좁힐 때
--   현장 앱이 빠졌다. 기술부는 고객 담당자도 아니고 전체조회 권한도 없어 /field 1단계 고객 검색이
--   항상 0건 → A/S 신청 연결·보유장비·보증 판정·과거 이력이 모두 막히고, 기사가 직접 입력하다
--   사업자번호를 빠뜨리면 확정 시 같은 회사가 고객 명부에 새로 생긴다.
--   보유장비(company_equipment_select)는 20260720190000에서 같은 이유로 이미 열었다.
--
-- 결정: 사용자 선택 = 고객 읽기 규칙에 리포트 작성 권한자 추가(검색 전용 함수 대신).
-- ⚠️ 읽기만 연다. INSERT/UPDATE/DELETE 정책은 그대로(customers.edit / customers.delete).

drop policy if exists companies_select on public.companies;
create policy companies_select on public.companies
  for select to authenticated using (
    assignee_id = (select auth.uid())
    or (select public.has_permission((select auth.uid()), 'customers.view_all'))
    or (select public.has_permission((select auth.uid()), 'service_reports.write'))
  );
