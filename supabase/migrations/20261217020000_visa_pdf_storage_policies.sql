-- R-05 PDF objects live in Supabase Storage itself; no duplicate documents table.
-- The path is visas/{internal_visa_row_no}/{randomized_pdf_filename}.pdf
-- Storage is private; SQL authorization checks staff approval, role, email and client scope.
begin;
create policy "safwat staff read linked visa pdf" on storage.objects
for select to authenticated
using (
 bucket_id='visa-pdfs' and name ~* '^visas/[0-9]{1,9}/[A-Za-z0-9._-]{1,160}\.pdf$'
 and exists (
  select 1 from public.visa_records v
  where v.row_no=case
    when split_part(storage.objects.name,'/',2) ~ '^[0-9]{1,9}$'
    then split_part(storage.objects.name,'/',2)::integer else null end
   and safwat_private.authorized('read',v.client)
 )
);
create policy "safwat editors upload linked visa pdf" on storage.objects
for insert to authenticated
with check (
 bucket_id='visa-pdfs' and name ~* '^visas/[0-9]{1,9}/[A-Za-z0-9._-]{1,160}\.pdf$'
 and exists (
  select 1 from public.visa_records v
  where v.row_no=case
    when split_part(storage.objects.name,'/',2) ~ '^[0-9]{1,9}$'
    then split_part(storage.objects.name,'/',2)::integer else null end
    and v.linked_case_row_no is not null
    and safwat_private.authorized('edit',v.client)
 )
);
create policy "safwat editors update linked visa pdf" on storage.objects
for update to authenticated
using (
 bucket_id='visa-pdfs' and exists (
  select 1 from public.visa_records v
  where v.row_no=case when split_part(storage.objects.name,'/',2) ~ '^[0-9]{1,9}$'
    then split_part(storage.objects.name,'/',2)::integer else null end
  and v.linked_case_row_no is not null
  and safwat_private.authorized('edit',v.client)
 )
)
with check (
 bucket_id='visa-pdfs' and name ~* '^visas/[0-9]{1,9}/[A-Za-z0-9._-]{1,160}\.pdf$'
 and exists (
  select 1 from public.visa_records v
  where v.row_no=case when split_part(storage.objects.name,'/',2) ~ '^[0-9]{1,9}$'
    then split_part(storage.objects.name,'/',2)::integer else null end
  and v.linked_case_row_no is not null
  and safwat_private.authorized('edit',v.client)
 )
);
-- Do not grant DELETE to an editor by default; admins can clean orphan files
-- after ensuring live references are updated.
create policy "safwat admins delete visa pdf" on storage.objects
for delete to authenticated
using (
 bucket_id='visa-pdfs' and exists (
  select 1 from public.visa_records v
  where v.row_no=case when split_part(storage.objects.name,'/',2) ~ '^[0-9]{1,9}$'
    then split_part(storage.objects.name,'/',2)::integer else null end
  and safwat_private.authorized('admin',v.client)
 )
);
commit;