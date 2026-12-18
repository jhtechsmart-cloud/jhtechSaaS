-- 롤백: 계약완료 시 보유장비 자동 등록 제거. 이미 자동 등록된 보유장비 행은 남긴다(출처 컬럼만 제거).
drop trigger if exists applications_auto_contract_equipment on public.applications;
drop function if exists public.auto_register_contract_equipment();

create or replace function public.company_equipment_enforce_server_fields()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then new.created_at := now(); new.updated_at := now();
  elsif tg_op = 'UPDATE' then new.created_at := old.created_at; new.updated_at := now();
  end if;
  return new;
end;
$$;

drop index if exists public.company_equipment_source_app_idx;
alter table public.company_equipment drop column if exists source_application_id;
