-- 상품공급계약서 — 의뢰별 버전 관리 문서. 채번·발행본 동결·RLS·PDF 버킷.
-- 출고의뢰서(release_orders) 최종 형태를 미러하되, 동결은 화이트리스트 비교 방식.
create table public.supply_contracts (
  id uuid primary key default gen_random_uuid(),
  seq_no text not null,
  version int not null default 1,
  application_id uuid not null references public.applications (id) on delete cascade,
  quote_id uuid references public.quotes (id) on delete set null,
  company_id uuid references public.companies (id) on delete set null,
  status text not null default 'draft' check (status in ('draft', 'issued')),
  details jsonb not null default '{}',
  terms_version text,
  pdf_url text,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  issued_at timestamptz,
  constraint supply_contracts_app_version_key unique (application_id, version)
);
create index supply_contracts_app_version_idx on public.supply_contracts (application_id, version desc);

-- 계약번호 전역 시퀀스(버전 간 공유되는 번호의 원천).
create sequence if not exists public.supply_contract_seq;

-- 의뢰 행 스코프 헬퍼 — 배정 본인 또는 applications.view_all. (quotes.write 단독으론 전 행 조회 불가)
create or replace function public.can_access_supply_contract(p_application_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.has_permission(auth.uid(), 'applications.view_all')
    or exists (
      select 1 from public.applications a
      where a.id = p_application_id and a.assignee_id = auth.uid()
    );
$$;
revoke all on function public.can_access_supply_contract(uuid) from public, anon;
grant execute on function public.can_access_supply_contract(uuid) to authenticated;

-- BEFORE INSERT — 같은 의뢰의 기존 버전이 있으면 seq_no 공유, 없으면 KST 일자 + 비잘림 채번.
create or replace function public.supply_contracts_before_insert()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_existing text;
  v bigint;
begin
  select seq_no into v_existing from public.supply_contracts
    where application_id = new.application_id
    order by version limit 1;
  if v_existing is not null then
    new.seq_no := v_existing; -- 버전 간 계약번호 공유
  else
    v := nextval('public.supply_contract_seq');
    new.seq_no := 'CON-' || to_char((now() at time zone 'Asia/Seoul'), 'YYYYMMDD')
      || '-' || case when v >= 100000 then v::text else lpad(v::text, 5, '0') end;
  end if;
  new.created_at := now();
  -- 신규 행은 항상 draft — 발행은 draft→issued 전환 UPDATE로만(직접 INSERT 발행 차단).
  new.status := 'draft';
  new.issued_at := null;
  new.terms_version := null;
  new.pdf_url := null;
  -- 사용자 세션이면 작성자를 본인으로 강제(위조 차단). service_role/postgres(auth.uid() null)만 전달값 유지.
  if auth.uid() is not null then
    new.created_by := auth.uid();
  end if;
  return new;
end; $$;
create trigger supply_contracts_bi before insert on public.supply_contracts
  for each row execute function public.supply_contracts_before_insert();

-- BEFORE UPDATE — seq_no·created_at·application_id·version 상시 동결.
-- 발행본은 화이트리스트(pdf_url·issued_at) 외 전부 동결(새 컬럼은 기본 동결).
-- FK on delete set null 로 인한 quote_id/company_id/created_by 의 "값 → NULL" 전환만 예외 허용.
create or replace function public.supply_contracts_before_update()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_allowed text[] := '{pdf_url,issued_at}';
  v_new jsonb;
  v_old jsonb;
begin
  new.seq_no := old.seq_no;
  new.created_at := old.created_at;
  new.application_id := old.application_id;
  new.version := old.version;

  if old.status = 'draft' and new.status = 'issued' then
    -- 발행 전환: 발행 시각·약관 버전은 서버가 강제(직접 UPDATE로 약관 없이 발행 불가).
    new.issued_at := now();
    new.terms_version := coalesce(new.terms_version, '2026-01');
  end if;

  if old.status = 'issued' then
    v_new := to_jsonb(new) - v_allowed;
    v_old := to_jsonb(old) - v_allowed;
    -- FK SET NULL 연쇄: 값 → NULL 은 비교에서 제외(old 값으로 치환).
    if new.quote_id is null then v_new := v_new || jsonb_build_object('quote_id', v_old -> 'quote_id'); end if;
    if new.company_id is null then v_new := v_new || jsonb_build_object('company_id', v_old -> 'company_id'); end if;
    if new.created_by is null then v_new := v_new || jsonb_build_object('created_by', v_old -> 'created_by'); end if;
    if v_new is distinct from v_old then
      raise exception '발행된 계약서는 수정할 수 없습니다(pdf_url만 갱신 가능)';
    end if;
  end if;
  return new;
end; $$;
create trigger supply_contracts_bu before update on public.supply_contracts
  for each row execute function public.supply_contracts_before_update();

alter table public.supply_contracts enable row level security;

create policy supply_contracts_select on public.supply_contracts
  for select to authenticated using (
    (select public.can_access_supply_contract(application_id))
  );
create policy supply_contracts_insert on public.supply_contracts
  for insert to authenticated with check (
    (select public.has_permission((select auth.uid()), 'quotes.write'))
    and (select public.can_access_supply_contract(application_id))
  );
create policy supply_contracts_update on public.supply_contracts
  for update to authenticated using (
    (select public.has_permission((select auth.uid()), 'quotes.write'))
    and (select public.can_access_supply_contract(application_id))
  ) with check (
    (select public.has_permission((select auth.uid()), 'quotes.write'))
    and (select public.can_access_supply_contract(application_id))
  );
create policy supply_contracts_delete on public.supply_contracts
  for delete to authenticated using (
    (select public.has_permission((select auth.uid()), 'users.manage'))
  );

-- 계약서 PDF 버킷(비공개). 객체명 = <계약 id>.pdf. 쓰기는 워커 service_role, 읽기는 행 스코프 보유자만.
insert into storage.buckets (id, name, public) values ('supply-contracts', 'supply-contracts', false)
  on conflict (id) do nothing;
create policy supply_contracts_pdf_read on storage.objects
  for select to authenticated using (
    bucket_id = 'supply-contracts'
    and exists (
      select 1 from public.supply_contracts sc
      where storage.objects.name = sc.id::text || '.pdf'
        and public.can_access_supply_contract(sc.application_id)
    )
  );
