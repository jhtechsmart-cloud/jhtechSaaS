-- #12 견적서 PDF 읽기를 조회 전용 계정(applications.view_all)에도 허용.
-- 견적 행(quotes_select)은 view_all에게 이미 보이는데 PDF 파일만 quotes.write를 요구해,
-- 조회 전용 계정은 견적 상세에서 '견적서 확인'을 눌러도 열 수 없었다.
-- 쓰기(INSERT/UPDATE/DELETE)는 그대로 service_role(워커) 전용 — 정책 없음.
drop policy if exists "quote_pdfs_read" on storage.objects;
create policy "quote_pdfs_read" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'quote-pdfs'
    and (
      (select public.has_permission((select auth.uid()), 'quotes.write'))
      or (select public.has_permission((select auth.uid()), 'applications.view_all'))
    )
  );
