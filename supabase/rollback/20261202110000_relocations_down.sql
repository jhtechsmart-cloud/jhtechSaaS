-- 롤백: 장비 이전 일정 테이블 제거(데이터 함께 삭제됨).
drop table if exists public.relocations;
drop function if exists public.relocations_before_write();
