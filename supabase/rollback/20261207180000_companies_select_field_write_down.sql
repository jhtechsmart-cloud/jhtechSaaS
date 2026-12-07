-- 롤백: companies_select를 20260604120000(e5a) 정의로 되돌린다(현장 기사 고객 읽기 회수).
drop policy if exists companies_select on public.companies;
create policy companies_select on public.companies
  for select to authenticated using (
    assignee_id = (select auth.uid())
    or (select public.has_permission((select auth.uid()), 'customers.view_all'))
  );
