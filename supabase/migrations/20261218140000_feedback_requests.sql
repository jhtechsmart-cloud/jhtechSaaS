-- 수정요청(feedback_requests) — 직원이 프로그램 버그·불편을 올리고 담당자가 답변 (2026-12-18, 사용자 결정)
--
-- 결정:
--   - 열람 = 작성자 본인 글 + 담당자(feedback.manage를 "직접" 보유)는 전체.
--     ⚠️ users.manage 자동 통과 없음 — 사용자 결정 "담당자 = Seonje 계정만". has_permission()은 슈퍼를 통과시키므로
--     전용 함수 is_feedback_manager()로 명시 키만 검사한다(관리자 전원에게 메일이 가는 것도 방지).
--   - 사진 최대 3장(feedback-photos 비공개 버킷, 경로 `<작성자 uid>/<uuid>.<ext>`).
--   - 알림 = jobs(feedback_notice) → 워커가 하이웍스 메일. 새 요청 → 담당자, 답변 → 작성자.
-- 서버 통제: 작성자·작성자명·상태·답변·시각은 트리거가 강제(클라 값 무시). 원문(제목·내용·사진)은 등록 후 불변.

create table public.feedback_requests (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(btrim(title)) between 1 and 200),
  body text not null check (length(btrim(body)) between 1 and 5000),
  photos text[] not null default '{}' check (coalesce(array_length(photos, 1), 0) <= 3),
  status text not null default 'open' check (status in ('open', 'in_progress', 'done')),
  reply text check (reply is null or length(reply) <= 5000),
  replied_by uuid references public.profiles (id) on delete set null,
  replied_at timestamptz,
  created_by uuid references public.profiles (id) on delete set null,
  author_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index feedback_requests_created_idx on public.feedback_requests (created_at desc);
create index feedback_requests_author_idx on public.feedback_requests (created_by, created_at desc);
create index feedback_requests_open_idx on public.feedback_requests (status) where status <> 'done';

-- 담당자 판정 — 활성 + feedback.manage 명시 보유(슈퍼 통과 없음).
create or replace function public.is_feedback_manager()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles p
     where p.id = (select auth.uid()) and p.is_active and 'feedback.manage' = any (p.permissions)
  );
$$;
revoke execute on function public.is_feedback_manager() from public, anon;
grant execute on function public.is_feedback_manager() to authenticated, service_role;

-- 활성 직원 판정(작성·사진 업로드 자격) — 비활성 계정의 남은 세션 차단.
create or replace function public.is_active_staff()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.is_active);
$$;
revoke execute on function public.is_active_staff() from public, anon;
grant execute on function public.is_active_staff() to authenticated, service_role;

create or replace function public.feedback_requests_enforce()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_path text;
begin
  if tg_op = 'INSERT' then
    if v_uid is not null then new.created_by := v_uid; end if;
    select p.name into new.author_name from public.profiles p where p.id = new.created_by;
    new.status := 'open';
    new.reply := null; new.replied_by := null; new.replied_at := null;
    new.created_at := now(); new.updated_at := now();
    new.title := btrim(new.title); new.body := btrim(new.body);
    foreach v_path in array coalesce(new.photos, '{}') loop
      if new.created_by is null
         or v_path !~ ('^' || new.created_by::text
                       || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|jpeg|png|webp)$') then
        raise exception '사진 경로가 올바르지 않습니다' using errcode = '22023';
      end if;
    end loop;
  else
    -- 원문·작성자는 불변, 답변이 바뀌면 답변자·시각은 서버가 기록
    new.id := old.id; new.title := old.title; new.body := old.body; new.photos := old.photos;
    new.created_by := old.created_by; new.author_name := old.author_name; new.created_at := old.created_at;
    new.updated_at := now();
    if new.reply is distinct from old.reply then
      new.reply := nullif(btrim(new.reply), '');
      new.replied_by := coalesce(v_uid, new.replied_by); -- 로그인 사용자면 본인 강제, 서버(service_role)는 지정값
      new.replied_at := now();
    else
      new.replied_by := old.replied_by; new.replied_at := old.replied_at;
    end if;
  end if;
  return new;
end;
$$;
revoke execute on function public.feedback_requests_enforce() from public, anon, authenticated;

create trigger feedback_requests_enforce
  before insert or update on public.feedback_requests
  for each row execute function public.feedback_requests_enforce();

-- 알림 잡 등록 — jobs는 RLS 정책 0이라 DEFINER 트리거로만. 실패해도 요청 저장은 막지 않는다(경고만).
create or replace function public.feedback_requests_notify()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  begin
    if tg_op = 'INSERT' then
      insert into public.jobs (type, payload)
      values ('feedback_notice', jsonb_build_object('feedback_id', new.id, 'kind', 'new'));
    elsif new.reply is not null and new.reply is distinct from old.reply then
      insert into public.jobs (type, payload)
      values ('feedback_notice', jsonb_build_object('feedback_id', new.id, 'kind', 'reply', 'replied_at', new.replied_at));
    end if;
  exception when others then
    raise warning '[feedback_requests_notify] id=% %', new.id, sqlerrm;
  end;
  return null;
end;
$$;
revoke execute on function public.feedback_requests_notify() from public, anon, authenticated;

create trigger feedback_requests_notify
  after insert or update of reply on public.feedback_requests
  for each row execute function public.feedback_requests_notify();

alter table public.feedback_requests enable row level security;

create policy feedback_requests_select on public.feedback_requests
  for select to authenticated
  using (created_by = (select auth.uid()) or (select public.is_feedback_manager()));

create policy feedback_requests_insert on public.feedback_requests
  for insert to authenticated
  with check (created_by = (select auth.uid()) and (select public.is_active_staff()));

create policy feedback_requests_update on public.feedback_requests
  for update to authenticated
  using ((select public.is_feedback_manager()))
  with check ((select public.is_feedback_manager()));
-- DELETE 정책 없음(기록 보존).

grant select, insert, update on public.feedback_requests to authenticated;
grant all on public.feedback_requests to service_role;

-- email_log: 수정요청 알림 연결 + 종류 확장(일반 조회 정책은 kind='customer'만 → 개인 메일 주소 비노출 유지)
alter table public.email_log
  add column feedback_id uuid references public.feedback_requests (id) on delete set null;
create index email_log_feedback_idx on public.email_log (feedback_id) where feedback_id is not null;
alter table public.email_log drop constraint email_log_kind_check;
alter table public.email_log
  add constraint email_log_kind_check check (kind in ('customer', 'approval_notice', 'feedback_notice'));

-- 사진 버킷(비공개, 5MB, 이미지만)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('feedback-photos', 'feedback-photos', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy feedback_photos_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'feedback-photos'
    and name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|jpeg|png|webp)$'
    and split_part(name, '/', 1) = (select auth.uid())::text
    and (select public.is_active_staff())
  );

create policy feedback_photos_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'feedback-photos'
    and (split_part(name, '/', 1) = (select auth.uid())::text or (select public.is_feedback_manager()))
  );

-- 삭제 = 본인 폴더 + 아직 요청에 첨부되지 않은 파일만(제출 전 취소·실패 정리용, 제출된 증거 사진은 보존)
create policy feedback_photos_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'feedback-photos'
    and split_part(name, '/', 1) = (select auth.uid())::text
    and not exists (select 1 from public.feedback_requests f where storage.objects.name = any (f.photos))
  );
