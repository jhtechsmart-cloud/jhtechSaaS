-- 서비스 리포트 목록 검색용 computed field — 사용 부품 이름(parts jsonb [{name,qty,price}])을 공백으로 이은 텍스트.
-- PostgREST는 jsonb 안쪽을 ilike 할 수 없으므로, 테이블 행을 받는 함수를 가상 컬럼처럼 필터(or=(service_report_parts_text.ilike.%x%))에 쓴다.
-- ⚠️ STORED generated column 금지 — 발행본 동결 트리거가 BEFORE에서 to_jsonb(old)/(new)를 비교하는데
--    generated column은 BEFORE 트리거 시점에 아직 계산되지 않아 승인·완료가 깨질 수 있다. 동결 화이트리스트도 손대지 않는다.
-- security invoker + stable: 호출자의 RLS가 행 단위로 그대로 적용된다(이 함수는 이미 읽을 수 있는 행의 텍스트만 만든다).
create or replace function public.service_report_parts_text(r public.service_reports)
returns text
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(string_agg(p.value ->> 'name', ' '), '')
  from jsonb_array_elements(
    case when jsonb_typeof(r.parts) = 'array' then r.parts else '[]'::jsonb end
  ) as p(value)
$$;

revoke all on function public.service_report_parts_text(public.service_reports) from public, anon;
grant execute on function public.service_report_parts_text(public.service_reports) to authenticated, service_role;
