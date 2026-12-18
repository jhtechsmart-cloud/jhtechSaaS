-- 계약완료 자동 등록 보유장비의 구입일 보강 (2026-12-18, 사용자 요청)
--
-- 왜: 견적에 납품일이 없으면 구입일이 비어, 서비스 리포트에서 보증기간 내/외 판정이 안 됐다.
-- 변경: 구입일 = 견적 납품일, 없으면 계약완료로 바꾼 날(KST). 함수 본문은 20261218100000 기준에서 이 부분만 다르다.
-- 백필: 이미 자동 등록됐는데 구입일이 빈 행 → 등록된 날(KST) = 계약완료 전환일.

create or replace function public.auto_register_contract_equipment()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_company uuid;
  v_biz text;
  v_items jsonb;
  v_delivery date;
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  v_note text;
  v_line jsonb;
  v_eq uuid;
  v_qty int;
begin
  begin
    -- ① 직접 연결 ② 견적요청에서 고객등록 ③ 사업자번호
    v_company := new.company_id;
    if v_company is null then
      select id into v_company from public.companies where source_application_id = new.id;
    end if;
    if v_company is null then
      v_biz := nullif(regexp_replace(coalesce(new.biz_no, ''), '\D', '', 'g'), '');
      if v_biz is not null then
        select id into v_company from public.companies where biz_no = v_biz;
      end if;
    end if;
    if v_company is null then return null; end if;

    if exists (select 1 from public.company_equipment where source_application_id = new.id) then
      return null;
    end if;

    select q.items, q.delivery_date into v_items, v_delivery
      from public.quotes q
     where q.application_id = new.id and q.status = 'issued'
     order by q.version desc
     limit 1;
    if v_items is null or jsonb_typeof(v_items) <> 'array' then return null; end if;

    v_note := '견적 ' || coalesce(new.seq_no, '') || ' 계약완료 시 자동 등록';

    for v_line in select * from jsonb_array_elements(v_items) loop
      continue when jsonb_typeof(v_line) <> 'object';
      continue when coalesce(v_line ->> 'equipmentId', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
      v_eq := (v_line ->> 'equipmentId')::uuid;
      continue when not exists (select 1 from public.equipment where id = v_eq);
      -- 수량만큼(대당 1행 — 시리얼이 대마다 다름). 비정상 큰 수량은 20대로 상한.
      v_qty := least(greatest(coalesce((v_line ->> 'quantity')::int, 1), 1), 20);
      insert into public.company_equipment (company_id, equipment_id, purchased_at, note, source_application_id)
      select v_company, v_eq, coalesce(v_delivery, v_today), v_note, new.id from generate_series(1, v_qty);
    end loop;
  exception when others then
    raise warning '[auto_register_contract_equipment] app=% %', new.id, sqlerrm;
  end;
  return null;
end;
$$;
revoke execute on function public.auto_register_contract_equipment() from public, anon, authenticated;

update public.company_equipment
   set purchased_at = (created_at at time zone 'Asia/Seoul')::date
 where source_application_id is not null
   and purchased_at is null;
