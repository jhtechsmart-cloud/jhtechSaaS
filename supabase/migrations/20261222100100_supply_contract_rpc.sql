-- 상품공급계약서 작성·발행 RPC + 발행 시 PDF 잡 등록.
-- SECURITY DEFINER 가 RLS 를 우회하므로 quotes.write + 의뢰 행 스코프를 함수 안에서 명시 검사한다.
-- (견적 상태값은 draft/issued 뿐 — 'quote_sent' 는 의뢰 상태이므로 '발행 견적' = quotes.status='issued'.)

-- 발행(draft→issued) 전환 시 contract_pdf 잡 1건. jobs 는 RLS 정책 0개라 DEFINER 필수.
create or replace function public.supply_contracts_enqueue_pdf()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'issued' and old.status is distinct from 'issued' then
    insert into public.jobs (type, payload)
    values ('contract_pdf', jsonb_build_object('supply_contract_id', new.id));
  end if;
  return null; -- AFTER 트리거
end;
$$;
revoke all on function public.supply_contracts_enqueue_pdf() from public, anon, authenticated;

create trigger supply_contracts_enqueue_pdf
  after update on public.supply_contracts
  for each row execute function public.supply_contracts_enqueue_pdf();

-- 계약서 작성/갱신. 최신 버전이 draft 면 제자리 수정, 없거나 발행본이면 새 draft 버전.
create or replace function public.upsert_supply_contract(
  p_application_id uuid,
  p_details jsonb,
  p_quote_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_app public.applications;
  v_latest public.supply_contracts;
  v_quote_id uuid;
  v_item jsonb;
  v_lines int := 0;
  v_id uuid;
begin
  if not public.has_permission(v_uid, 'quotes.write') then
    raise exception '계약서 작성 권한이 없습니다' using errcode = 'insufficient_privilege';
  end if;

  -- 의뢰 행 잠금: 같은 의뢰의 동시 저장이 같은 버전을 만들지 않도록 직렬화.
  select * into v_app from public.applications where id = p_application_id for update;
  if not found then
    raise exception '존재하지 않는 의뢰입니다: %', p_application_id;
  end if;
  if not (v_app.assignee_id = v_uid or public.has_permission(v_uid, 'applications.view_all')) then
    raise exception '이 의뢰에 접근 권한이 없습니다' using errcode = 'insufficient_privilege';
  end if;

  -- details 형태 검증(서버 상한). 위반은 22023(invalid_parameter_value).
  if jsonb_typeof(p_details) is distinct from 'object' then
    raise exception '계약서 내용 형식이 올바르지 않습니다' using errcode = '22023';
  end if;
  if octet_length(p_details::text) > 50000 then
    raise exception '계약서 내용이 너무 큽니다(최대 50KB)' using errcode = '22023';
  end if;
  if jsonb_typeof(p_details -> 'items') is distinct from 'array'
     or jsonb_array_length(p_details -> 'items') not between 1 and 3 then
    raise exception '품목은 1~3행이어야 합니다' using errcode = '22023';
  end if;
  for v_item in select * from jsonb_array_elements(p_details -> 'items') loop
    if jsonb_typeof(v_item) is distinct from 'object' then
      raise exception '품목 형식이 올바르지 않습니다' using errcode = '22023';
    end if;
    if jsonb_typeof(v_item -> 'details') = 'array' then
      v_lines := v_lines + jsonb_array_length(v_item -> 'details');
    elsif v_item -> 'details' is not null and jsonb_typeof(v_item -> 'details') <> 'null' then
      raise exception '상세내역 형식이 올바르지 않습니다' using errcode = '22023';
    end if;
  end loop;
  if v_lines > 6 then
    raise exception '상세내역은 전 품목 합계 6줄까지 입력할 수 있습니다(현재 %줄)', v_lines using errcode = '22023';
  end if;
  if jsonb_typeof(p_details -> 'specialNotes') is distinct from 'array'
     or jsonb_array_length(p_details -> 'specialNotes') > 3 then
    raise exception '특기사항은 3줄까지 입력할 수 있습니다' using errcode = '22023';
  end if;
  if jsonb_typeof(p_details -> 'payments') is distinct from 'object'
     or not (p_details -> 'payments' ?& array['deposit', 'interim1', 'interim2', 'interim3', 'balance', 'vat']) then
    raise exception '대금 지급 6행(deposit, interim1, interim2, interim3, balance, vat)이 모두 필요합니다' using errcode = '22023';
  end if;

  -- 최신 발행 견적이 하나도 없으면 작성 불가.
  if not exists (select 1 from public.quotes where application_id = p_application_id and status = 'issued') then
    raise exception '발행된 견적이 있어야 계약서를 만들 수 있습니다';
  end if;

  select * into v_latest from public.supply_contracts
    where application_id = p_application_id order by version desc limit 1;

  -- 견적 결정: 지정값(같은 의뢰의 발행 견적만) > 기존/직전 버전 값 > 최신 발행 견적.
  if p_quote_id is not null then
    if not exists (
      select 1 from public.quotes
      where id = p_quote_id and application_id = p_application_id and status = 'issued'
    ) then
      raise exception '같은 의뢰의 발행된 견적만 지정할 수 있습니다' using errcode = '22023';
    end if;
    v_quote_id := p_quote_id;
  else
    v_quote_id := v_latest.quote_id;
    if v_quote_id is null then
      select id into v_quote_id from public.quotes
        where application_id = p_application_id and status = 'issued'
        order by version desc limit 1;
    end if;
  end if;

  if v_latest.id is not null and v_latest.status = 'draft' then
    update public.supply_contracts set
      quote_id = v_quote_id, company_id = v_app.company_id, details = p_details
    where id = v_latest.id
    returning id into v_id;
  else
    insert into public.supply_contracts (application_id, version, quote_id, company_id, details, created_by)
    values (p_application_id, coalesce(v_latest.version, 0) + 1, v_quote_id, v_app.company_id, p_details, v_uid)
    returning id into v_id;
  end if;
  return v_id;
end;
$$;
revoke all on function public.upsert_supply_contract(uuid, jsonb, uuid) from public, anon;
grant execute on function public.upsert_supply_contract(uuid, jsonb, uuid) to authenticated;

-- 발행: draft 만. issued_at·terms_version 은 BEFORE UPDATE 트리거가 강제하지만 의도를 명시한다.
create or replace function public.issue_supply_contract(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_row public.supply_contracts;
begin
  if not public.has_permission(v_uid, 'quotes.write') then
    raise exception '계약서 발행 권한이 없습니다' using errcode = 'insufficient_privilege';
  end if;
  select * into v_row from public.supply_contracts where id = p_id for update;
  if not found then
    raise exception '존재하지 않는 계약서입니다: %', p_id;
  end if;
  if not public.can_access_supply_contract(v_row.application_id) then
    raise exception '이 의뢰에 접근 권한이 없습니다' using errcode = 'insufficient_privilege';
  end if;
  if v_row.status <> 'draft' then
    raise exception '작성 중인 계약서만 발행할 수 있습니다';
  end if;
  update public.supply_contracts
    set status = 'issued', issued_at = now(), terms_version = '2026-01'
    where id = p_id;
end;
$$;
revoke all on function public.issue_supply_contract(uuid) from public, anon;
grant execute on function public.issue_supply_contract(uuid) to authenticated;
