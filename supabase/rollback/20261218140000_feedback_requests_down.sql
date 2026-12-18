-- 롤백: 수정요청(20261218140000). ⚠️ 수정요청 데이터·사진 메타데이터 삭제됨(버킷 객체는 대시보드에서 별도 정리).
drop policy if exists feedback_photos_insert on storage.objects;
drop policy if exists feedback_photos_select on storage.objects;
drop policy if exists feedback_photos_delete on storage.objects;
delete from public.email_log where kind = 'feedback_notice';
alter table public.email_log drop constraint email_log_kind_check;
alter table public.email_log
  add constraint email_log_kind_check check (kind in ('customer', 'approval_notice'));
alter table public.email_log drop column if exists feedback_id;
delete from public.jobs where type = 'feedback_notice';
drop table if exists public.feedback_requests;
drop function if exists public.feedback_requests_notify();
drop function if exists public.feedback_requests_enforce();
drop function if exists public.is_feedback_manager();
drop function if exists public.is_active_staff();
