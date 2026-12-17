-- Application RPC adapters over the normalized, non-redundant tables.
-- All workspaces read through approved Supabase Auth / RLS.
-- Full-document save remains a single transaction with compare-and-swap revision.
begin;
create or replace function public.safwat_workspace_load()
returns jsonb language plpgsql stable security invoker set search_path=''
as $fn$
declare result jsonb;
begin
 if not safwat_private.authorized('read',null) then
  raise exception 'Account is not approved to access Safwat' using errcode='42501';
 end if;
 select jsonb_build_object(
  'version',s.revision,
  'savedAt',s.updated_at,
  'data',jsonb_build_object(
   'recruitmentCases',(select coalesce(jsonb_agg(data order by row_no),'[]'::jsonb) from public.recruitment_cases),
   'visaRecords',(select coalesce(jsonb_agg(data order by row_no),'[]'::jsonb) from public.visa_records),
   'campaigns',(select coalesce(jsonb_agg(data order by row_no),'[]'::jsonb) from public.campaigns),
   'ceoCases',(select coalesce(jsonb_agg(data order by row_no),'[]'::jsonb) from public.ceo_cases),
   'customStages',s.custom_stages,
   'meta',s.meta || jsonb_build_object('audit',
    (select coalesce(jsonb_agg(data order by row_no),'[]'::jsonb) from public.audit_events))
  )) into result
 from public.workspace_state s where s.id=1;
 if result is null then raise exception 'Safwat workspace is uninitialized' using errcode='P0001'; end if;
 return result;
end;
$fn$;
revoke all on function public.safwat_workspace_load() from public, anon;
grant execute on function public.safwat_workspace_load() to authenticated;

create or replace function safwat_private.commit_full_workspace(
 expected_revision bigint, incoming jsonb)
returns jsonb language plpgsql volatile security definer set search_path=''
as $fn$
declare current_revision bigint;
declare next_revision bigint;
declare count_cases integer;
declare count_visas integer;
declare count_campaigns integer;
declare count_ceo integer;
declare actor_email text;
declare actor_role text;
declare new_audit_count integer;
declare next_event_no integer;
begin
 if not safwat_private.authorized('edit',null)
    or exists (select 1 from public.staff_profiles p
      where p.user_id=(select auth.uid()) and p.client_scopes is not null) then
  raise exception 'An approved unrestricted editor or admin is required'
    using errcode='42501';
 end if;
 if incoming is null or jsonb_typeof(incoming) <> 'object'
   or jsonb_typeof(incoming->'recruitmentCases') <> 'array'
   or jsonb_typeof(incoming->'visaRecords') <> 'array'
   or jsonb_typeof(incoming->'campaigns') <> 'array'
   or jsonb_typeof(incoming->'ceoCases') <> 'array'
   or jsonb_typeof(incoming->'customStages') <> 'array'
   or jsonb_typeof(incoming->'meta') <> 'object'
   or (incoming ? 'users') or (incoming ? 'staffProfiles')
   or pg_catalog.pg_column_size(incoming) > 50000000 then
  raise exception 'Invalid Safwat database payload' using errcode='22023';
 end if;
 select p.email,p.role into actor_email,actor_role
 from public.staff_profiles p where p.user_id=(select auth.uid());
 select s.revision into current_revision from public.workspace_state s
 where s.id=1 for update;
 if current_revision is null then raise exception 'Uninitialized workspace' using errcode='P0001'; end if;
 if current_revision <> expected_revision then
  raise exception 'Another staff member saved first; reload before retrying'
    using errcode='40001';
 end if;
 count_cases:=jsonb_array_length(incoming->'recruitmentCases');
 count_visas:=jsonb_array_length(incoming->'visaRecords');
 count_campaigns:=jsonb_array_length(incoming->'campaigns');
 count_ceo:=jsonb_array_length(incoming->'ceoCases');
 -- Prevent accidental all-record deletion in the normal save path.
 if count_cases=0 or count_visas=0 then
  raise exception 'Refusing to erase the operational database with empty arrays'
    using errcode='22023';
 end if;
 -- Detach verified FKs while rebuilding by input ordinal. Legacy string links
 -- remain in data; matching FKs are then rebuilt atomically and only if reciprocal.
 delete from public.visa_records;
 delete from public.recruitment_cases;
 delete from public.campaigns;
 delete from public.ceo_cases;
 insert into public.recruitment_cases(row_no,data)
 select ord::integer,value from
 jsonb_array_elements(incoming->'recruitmentCases') with ordinality x(value,ord);
 insert into public.visa_records(row_no,data)
 select ord::integer,value from
 jsonb_array_elements(incoming->'visaRecords') with ordinality x(value,ord);
 insert into public.campaigns(row_no,data)
 select ord::integer,value from
 jsonb_array_elements(incoming->'campaigns') with ordinality x(value,ord);
 insert into public.ceo_cases(row_no,data)
 select ord::integer,value from
 jsonb_array_elements(incoming->'ceoCases') with ordinality x(value,ord);
 with verified as (
  select v.row_no visa_row,min(c.row_no) case_row,count(*) matches
  from public.visa_records v join public.recruitment_cases c
   on v.client=c.client and c.case_id=v.data->>'linkedRecruitmentCaseId'
   and c.data->>'linkedVisaId'=v.visa_id
  where nullif(v.data->>'linkedRecruitmentCaseId','') is not null
  group by v.row_no
 )
 update public.visa_records v set linked_case_row_no=q.case_row
 from verified q where v.row_no=q.visa_row and q.matches=1;
 -- Keep old audit entries immutable. Append only previously unseen IDs from
 -- the incoming client log. Actor/time are server-verified for new entries.
 if incoming->'meta' ? 'audit' and jsonb_typeof(incoming->'meta'->'audit')='array' then
  select count(*) into new_audit_count
  from jsonb_array_elements(incoming->'meta'->'audit') a(value)
  where nullif(a.value->>'id','') is not null
   and not exists(select 1 from public.audit_events e
    where e.event_id=a.value->>'id');
  if new_audit_count > 30 then
   raise exception 'Too many unexpected audit entries in one save' using errcode='22023';
  end if;
  select coalesce(max(row_no),0) into next_event_no from public.audit_events;
  insert into public.audit_events(row_no,data)
  select next_event_no+row_number() over (order by a.ord),
   a.value||jsonb_build_object('actor',actor_email,'role',actor_role,
    'at',pg_catalog.to_char(pg_catalog.clock_timestamp() at time zone 'UTC',
      'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
  from jsonb_array_elements(incoming->'meta'->'audit') with ordinality a(value,ord)
  where nullif(a.value->>'id','') is not null
   and not exists(select 1 from public.audit_events e where e.event_id=a.value->>'id');
 end if;
 next_revision:=current_revision+1;
 update public.workspace_state set
  revision=next_revision,
  meta=(incoming->'meta') - 'audit',
  custom_stages=incoming->'customStages',
  updated_at=pg_catalog.now()
 where id=1;
 return jsonb_build_object('version',next_revision,
  'recruitmentCases',count_cases,'visaRecords',count_visas,
  'campaigns',count_campaigns,'ceoCases',count_ceo);
end;
$fn$;
revoke all on function safwat_private.commit_full_workspace(bigint,jsonb)
 from public, anon;
grant execute on function safwat_private.commit_full_workspace(bigint,jsonb)
 to authenticated;

-- Exposed wrapper uses invoker privileges, calls a strictly authorized
-- private function. Privileged implementation is NOT in exposed public schema.
create or replace function public.safwat_workspace_save(
 expected_revision bigint,incoming jsonb)
returns jsonb language sql volatile security invoker set search_path=''
as $fn$
 select safwat_private.commit_full_workspace(expected_revision,incoming);
$fn$;
revoke all on function public.safwat_workspace_save(bigint,jsonb) from public,anon;
grant execute on function public.safwat_workspace_save(bigint,jsonb) to authenticated;

commit;