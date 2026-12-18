-- 계약완료 시 견적 장비 → 고객 보유장비 자동 등록 (2026-12-18, 사용자 결정)
--
-- 왜: 고객이 장비를 사도 보유장비가 비어 있어 A/S 접수·보증 판정·이력 연결이 안 됐다(수동 등록 의존).
-- 결정: 의뢰 상태가 '계약완료'(delivered)로 바뀌는 순간, 마지막 발행 견적의 "장비 목록에서 고른" 품목
--   (items[].equipmentId)만 수량만큼 등록. 직접입력 줄·옵션(options)은 제외. 시리얼은 비움, 구매일=견적 납품일.
-- 규칙:
--   - 고객 해석 = ①applications.company_id ②companies.source_application_id(견적요청→고객등록)
--     ③사업자번호 숫자 일치(companies.biz_no는 10자리 고유). 못 찾으면 등록 없음.
--   - 멱등 = company_equipment.source_application_id(출처 의뢰). 이미 있으면 다시 등록하지 않음
--     (계약완료→수금중→계약완료 왕복에도 1회).
--   - 실패해도 상태 변경은 막지 않는다(warning만) — 보조 기능이 영업 흐름을 멈추면 안 됨.
--   - SECURITY DEFINER: company_equipment INSERT 정책은 customers.manage라 담당 영업이 바꿔도 등록되게.
--     입력은 전부 서버 데이터(발행 견적·의뢰)라 클라 값 주입 경로 없음.

alter table public.company_equipment
  add column source_application_id uuid references public.applications (id) on delete set null;
create index company_equipment_source_app_idx on public.company_equipment (source_application_id)
  where source_application_id is not null;

-- 출처 의뢰는 등록 후 불변(수정 화면 diff-upsert가 보내지 않아도 서버가 지킨다).
-- 단 의뢰 삭제 시 FK ON DELETE SET NULL이 보내는 null은 허용 — 막으면 의뢰 삭제 자체가 FK 위반으로 실패한다.
-- (원 의뢰 행이 이미 없을 때만 null 허용 → 의뢰가 살아 있는데 앱이 출처를 지우는 건 여전히 차단)
create or replace function public.company_equipment_enforce_server_fields()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then new.created_at := now(); new.updated_at := now();
  elsif tg_op = 'UPDATE' then
    new.created_at := old.created_at; new.updated_at := now();
    if new.source_application_id is distinct from old.source_application_id
       and not (new.source_application_id is null
                and not exists (select 1 from public.applications where id = old.source_application_id)) then
      new.source_application_id := old.source_application_id;
    end if;
  end if;
  return new;
end;
$$;

create or replace function public.auto_register_contract_equipment()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_company uuid;
  v_biz text;
  v_items jsonb;
  v_delivery date;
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
      select v_company, v_eq, v_delivery, v_note, new.id from generate_series(1, v_qty);
    end loop;
  exception when others then
    raise warning '[auto_register_contract_equipment] app=% %', new.id, sqlerrm;
  end;
  return null;
end;
$$;
revoke execute on function public.auto_register_contract_equipment() from public, anon, authenticated;

create trigger applications_auto_contract_equipment
  after update of status on public.applications
  for each row
  when (new.status = 'delivered' and old.status is distinct from 'delivered')
  execute function public.auto_register_contract_equipment();
