-- Visa file keys must NOT use array ordinals: inserting a visa shifts those.
-- Visa IDs are globally unique in the verified source export. Stable object path:
-- visas/{visa_id}/{randomized_filename}.pdf
begin;
alter table public.visa_records
  add constraint visa_records_stable_visa_id_unique unique (visa_id);
create or replace function safwat_private.visa_storage_permitted(
 object_path text, operation text)
returns boolean language sql stable security definer set search_path=''
as $f$
 select object_path ~* '^visas/[A-Za-z0-9_-]{3,64}/[A-Za-z0-9._-]{1,160}\.pdf$'
 and operation in ('read','edit','admin')
 and exists (
   select 1 from public.visa_records v
   where v.visa_id=split_part(object_path,'/',2)
     and (operation <> 'edit' or v.linked_case_row_no is not null)
     and safwat_private.authorized(operation,v.client)
 );
$f$;
revoke all on function safwat_private.visa_storage_permitted(text,text)
  from public,anon;
grant execute on function safwat_private.visa_storage_permitted(text,text)
  to authenticated;

drop policy if exists "safwat staff read linked visa pdf" on storage.objects;
drop policy if exists "safwat editors upload linked visa pdf" on storage.objects;
drop policy if exists "safwat editors update linked visa pdf" on storage.objects;
drop policy if exists "safwat admins delete visa pdf" on storage.objects;

create policy "safwat read visa PDF by stable visa id" on storage.objects
 for select to authenticated
 using (bucket_id='visa-pdfs' and
   safwat_private.visa_storage_permitted(name,'read'));
create policy "safwat upload visa PDF by stable visa id" on storage.objects
 for insert to authenticated
 with check (bucket_id='visa-pdfs' and
   safwat_private.visa_storage_permitted(name,'edit'));
create policy "safwat replace visa PDF by stable visa id" on storage.objects
 for update to authenticated
 using (bucket_id='visa-pdfs' and
   safwat_private.visa_storage_permitted(name,'edit'))
 with check (bucket_id='visa-pdfs' and
   safwat_private.visa_storage_permitted(name,'edit'));
create policy "safwat admin remove visa PDF by stable visa id" on storage.objects
 for delete to authenticated
 using (bucket_id='visa-pdfs' and
   safwat_private.visa_storage_permitted(name,'admin'));
commit;