-- 상품공급계약서 작성·발행 RPC 롤백(테이블은 20261222100000 롤백에서 처리).
drop trigger if exists supply_contracts_enqueue_pdf on public.supply_contracts;
drop function if exists public.supply_contracts_enqueue_pdf();
drop function if exists public.issue_supply_contract(uuid);
drop function if exists public.upsert_supply_contract(uuid, jsonb, uuid);
