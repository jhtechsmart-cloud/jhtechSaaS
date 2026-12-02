-- 장비 이전 일정(2026-11-19 미팅). 대시보드 [이전 등록] 버튼으로만 등록(별도 메뉴 없음).
-- 목적 = 이전 일정이 다른 일정(납품·데모)과 겹치지 않게 전 직원이 캘린더로 확인.
-- 반출일·반입일을 따로 받는다(당일 완료가 대부분이지만 최대 5일 사례). 주소도 반출지·반입지 2개.
-- 권한: 조회 = 로그인 직원 전원(데모예약과 동일), 등록·수정 = release_orders.write(출고의뢰서와 같은 양식·담당),
--       삭제 = users.manage(평소엔 status='canceled'로 취소).
create table public.relocations (
  id uuid primary key default gen_random_uuid(),
  company_id uuid references public.companies (id) on delete set null,
  release_order_id uuid references public.release_orders (id) on delete set null, -- 불러온 출고의뢰서(참고용)
  company text not null,
  contact_phone text not null default '',
  device_name text not null default '',
  out_address text not null default '', -- 반출지(기존 설치 장소)
  in_address text not null default '', -- 반입지(새 설치 장소)
  out_date date not null, -- 반출일
  in_date date not null, -- 반입일
  assignee_id uuid references public.profiles (id) on delete set null, -- 담당(보통 영업)
  status text not null default 'planned' check (status in ('planned', 'done', 'canceled')),
  details jsonb not null default '{}', -- 준비사항 체크(출고의뢰서 prep 형식 재사용)
  memo text not null default '',
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint relocations_dates check (in_date >= out_date),
  constraint relocations_company_len check (char_length(company) between 1 and 200),
  constraint relocations_phone_len check (char_length(contact_phone) <= 32),
  constraint relocations_device_len check (char_length(device_name) <= 500),
  constraint relocations_addr_len check (char_length(out_address) <= 500 and char_length(in_address) <= 500),
  constraint relocations_memo_len check (char_length(memo) <= 2000),
  constraint relocations_details_obj check (jsonb_typeof(details) = 'object')
);
create index relocations_dates_idx on public.relocations (out_date, in_date);
create index relocations_company_idx on public.relocations (company_id);

-- 서버 통제값(created_at/created_by/updated_at)은 트리거로 강제 — 클라이언트 입력 무시.
create or replace function public.relocations_before_write()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.created_at := now();
    new.created_by := auth.uid();
  else
    new.created_at := old.created_at;
    new.created_by := old.created_by;
  end if;
  new.updated_at := now();
  return new;
end; $$;
create trigger relocations_biu before insert or update on public.relocations
  for each row execute function public.relocations_before_write();

alter table public.relocations enable row level security;

create policy relocations_select on public.relocations
  for select to authenticated using (true);

create policy relocations_insert on public.relocations
  for insert to authenticated
  with check ((select public.has_permission((select auth.uid()), 'release_orders.write')));

create policy relocations_update on public.relocations
  for update to authenticated
  using ((select public.has_permission((select auth.uid()), 'release_orders.write')))
  with check ((select public.has_permission((select auth.uid()), 'release_orders.write')));

create policy relocations_delete on public.relocations
  for delete to authenticated
  using ((select public.has_permission((select auth.uid()), 'users.manage')));
