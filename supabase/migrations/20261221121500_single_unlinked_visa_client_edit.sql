-- Verified against production commit_full_workspace SQL on 2026-12-21.
-- Unlinked visa inventory Client may be edited ONE row per CAS save.
-- Historical links, audit, staff authorization, immutable IDs, candidate data,
-- no-deletion and PostgreSQL row positions remain unchanged.
-- This DDL changes only the existing function definition, not business data.
CREATE OR REPLACE FUNCTION safwat_private.commit_full_workspace(expected_revision bigint, incoming jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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

 -- Retain the immutable normalized row identity and permanent Candidate IDs.
 -- Never delete/rebuild the operational tables: pg-safeupdate rejects a blanket
 -- DELETE from an authenticated RPC, and mass recreation risks losing history.
 if count_cases < (select count(*) from public.recruitment_cases) or
    count_visas < (select count(*) from public.visa_records) or
    count_campaigns < (select count(*) from public.campaigns) or
    count_ceo < (select count(*) from public.ceo_cases) then
   raise exception 'The incoming workspace is missing existing records; reload and reconcile before saving'
     using errcode='23514';
 end if;

 -- The persistent row ordinal is part of every normalized business identity.
 -- A reordered list is not a valid replacement for an existing process.
 if exists (
   select 1 from public.recruitment_cases c
   left join jsonb_array_elements(incoming->'recruitmentCases') with ordinality x(value,ord)
     on x.ord=c.row_no
   where x.value is null
     or x.value->>'id' is distinct from c.case_id
     or x.value->>'client' is distinct from c.client
     or x.value->>'createdAt' is distinct from c.data->>'createdAt'
     or x.value->>'candidateProfileId' is distinct from c.candidate_profile_id::text
 ) then
   raise exception 'Existing Candidate IDs or process positions changed; no records saved'
     using errcode='23514';
 end if;
 if exists (
   select 1 from public.visa_records v
   left join jsonb_array_elements(incoming->'visaRecords') with ordinality x(value,ord)
     on x.ord=v.row_no
   where x.value is null
     or x.value->>'id' is distinct from v.visa_id
     or x.value->>'createdAt' is distinct from v.data->>'createdAt'
 ) then
   raise exception 'Existing visa identity or positions changed; no records saved'
     using errcode='23514';
 end if;
 -- A Client edit is an explicitly single-visa operation. Never propagate
 -- a document-level edit to other rows, or allow a candidate-linked visa to
 -- silently change project ownership. All other identities remain immutable.
 if (select count(*) from public.visa_records v
     join jsonb_array_elements(incoming->'visaRecords') with ordinality x(value,ord)
       on x.ord=v.row_no
     where x.value->>'client' is distinct from v.client) > 1 then
   raise exception 'Only one visa Client may change per save; review the edited rows'
     using errcode='23514';
 end if;
 if exists (
   select 1 from public.visa_records v
   join jsonb_array_elements(incoming->'visaRecords') with ordinality x(value,ord)
     on x.ord=v.row_no
   where x.value->>'client' is distinct from v.client
     and (
       nullif(pg_catalog.btrim(x.value->>'client'),'') is null
       or v.linked_case_row_no is not null
       or nullif(v.data->>'linkedRecruitmentCaseId','') is not null
       or nullif(x.value->>'linkedRecruitmentCaseId','') is not null
       or exists(select 1 from public.recruitment_cases c
           where c.data->>'linkedVisaId'=v.visa_id)
       or exists(select 1
         from jsonb_array_elements(incoming->'recruitmentCases') ic(value)
         where ic.value->>'linkedVisaId'=v.visa_id)
     )
 ) then
   raise exception 'Cannot change Client on a linked visa or to an empty value'
     using errcode='23514';
 end if;
 if exists (
   select 1 from public.campaigns c
   left join jsonb_array_elements(incoming->'campaigns') with ordinality x(value,ord)
     on x.ord=c.row_no
   where x.value is null or x.value->>'id' is distinct from c.campaign_id
 ) then
   raise exception 'Existing campaigns were moved or removed; no records saved'
     using errcode='23514';
 end if;
 if exists (
   select 1 from public.ceo_cases c
   left join jsonb_array_elements(incoming->'ceoCases') with ordinality x(value,ord)
     on x.ord=c.row_no
   where x.value is null or x.value->>'id' is distinct from c.ceo_case_id
 ) then
   raise exception 'Existing CEO cases were moved or removed; no records saved'
     using errcode='23514';
 end if;

 -- Upsert by the immutable row position. Only genuinely changed rows are
 -- updated; unchanged 2,201 candidates and 2,671 visas are not destroyed.
 insert into public.recruitment_cases(row_no,data)
 select x.ord::integer,x.value
 from jsonb_array_elements(incoming->'recruitmentCases') with ordinality x(value,ord)
 on conflict(row_no) do update set data=excluded.data
 where public.recruitment_cases.data is distinct from excluded.data;

 insert into public.visa_records(row_no,data)
 select x.ord::integer,x.value
 from jsonb_array_elements(incoming->'visaRecords') with ordinality x(value,ord)
 on conflict(row_no) do update set data=excluded.data
 where public.visa_records.data is distinct from excluded.data;

 insert into public.campaigns(row_no,data)
 select x.ord::integer,x.value
 from jsonb_array_elements(incoming->'campaigns') with ordinality x(value,ord)
 on conflict(row_no) do update set data=excluded.data
 where public.campaigns.data is distinct from excluded.data;

 insert into public.ceo_cases(row_no,data)
 select x.ord::integer,x.value
 from jsonb_array_elements(incoming->'ceoCases') with ordinality x(value,ord)
 on conflict(row_no) do update set data=excluded.data
 where public.ceo_cases.data is distinct from excluded.data;

 -- Recalculate only changed reciprocal links, including links to new cases.
 -- An ambiguous same-client business ID is deliberately left unlinked.
 with verified as (
   select v.row_no as visa_row,
          case when count(c.row_no)=1 then min(c.row_no) else null end as case_row
   from public.visa_records v
   left join public.recruitment_cases c
     on nullif(v.data->>'linkedRecruitmentCaseId','') is not null
    and v.client=c.client
    and c.case_id=v.data->>'linkedRecruitmentCaseId'
    and c.data->>'linkedVisaId'=v.visa_id
   group by v.row_no
 )
 update public.visa_records v set linked_case_row_no=q.case_row
 from verified q
 where v.row_no=q.visa_row
   and v.linked_case_row_no is distinct from q.case_row;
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
$function$
