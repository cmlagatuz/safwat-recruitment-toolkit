-- Permit an authenticated editor to roll back only their own unreferenced
-- freshly uploaded visa PDF if the revision-checked DB save fails.
-- Referenced documents remain protected, and staff cannot delete each other's files.
create policy "safwat editors clean unreferenced own PDF" on storage.objects
for delete to authenticated
using (
 bucket_id='visa-pdfs'
 and owner_id=(select auth.uid())::text
 and safwat_private.visa_storage_permitted(name,'edit')
 and not exists (
  select 1 from public.visa_records v where v.data->>'visaCopyStoragePath'=storage.objects.name
 )
);