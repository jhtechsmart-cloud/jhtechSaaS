-- 롤백: 견적서 PDF 읽기를 다시 quotes.write 전용으로.
drop policy if exists "quote_pdfs_read" on storage.objects;
create policy "quote_pdfs_read" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'quote-pdfs'
    and (select public.has_permission((select auth.uid()), 'quotes.write'))
  );
