-- 상품공급계약서 롤백. 버킷은 객체가 있으면 삭제 불가하므로 남긴다(비어 있을 때만 수동 삭제).
drop policy if exists supply_contracts_pdf_read on storage.objects;
drop table if exists public.supply_contracts;
drop function if exists public.supply_contracts_before_insert();
drop function if exists public.supply_contracts_before_update();
drop function if exists public.can_access_supply_contract(uuid);
drop sequence if exists public.supply_contract_seq;
-- 버킷 'supply-contracts' 는 의도적으로 유지: 객체가 있으면 FK로 삭제 실패. 비었다면 아래 수동 실행.
-- delete from storage.buckets where id = 'supply-contracts';
