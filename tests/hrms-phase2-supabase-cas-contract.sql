-- PHASE 2: real Supabase-hosted PostgreSQL and production-equivalent RPC
-- synthetic CAS/authorization contract. ALL writes ROLLBACK; never production.
BEGIN;
ALTER TABLE public.recruitment_cases ADD COLUMN data jsonb;
ALTER TABLE public.recruitment_cases ADD COLUMN case_id text GENERATED ALWAYS AS(data->>'id') STORED;
ALTER TABLE public.recruitment_cases ADD COLUMN client text GENERATED ALWAYS AS(data->>'client') STORED;
CREATE TABLE public.visa_records (
 row_no integer PRIMARY KEY, data jsonb NOT NULL,
 visa_id text GENERATED ALWAYS AS(data->>'id') STORED,
 client text GENERATED ALWAYS AS(data->>'client') STORED,
 linked_case_row_no integer REFERENCES public.recruitment_cases(row_no)
);
CREATE TABLE public.campaigns (
 row_no integer PRIMARY KEY,data jsonb NOT NULL,
 campaign_id text GENERATED ALWAYS AS(data->>'id') STORED,
 client text GENERATED ALWAYS AS(data->>'client') STORED);
CREATE TABLE public.ceo_cases (
 row_no integer PRIMARY KEY,data jsonb NOT NULL,
 ceo_case_id text GENERATED ALWAYS AS(data->>'id') STORED,
 client text GENERATED ALWAYS AS(data->>'client') STORED);
CREATE TABLE public.audit_events (
 row_no integer PRIMARY KEY,data jsonb NOT NULL,
 event_id text GENERATED ALWAYS AS(data->>'id') STORED);
CREATE TABLE public.workspace_state (
 id smallint PRIMARY KEY DEFAULT 1,revision bigint NOT NULL DEFAULT 1,
 meta jsonb NOT NULL,custom_stages jsonb NOT NULL DEFAULT '[]'::jsonb,
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.staff_profiles (
 user_id uuid PRIMARY KEY REFERENCES auth.users(id),email text NOT NULL,
 role text NOT NULL CHECK(role IN ('viewer','editor','admin','super_admin')),
 approval_status text NOT NULL,disabled boolean NOT NULL DEFAULT false,
 client_scopes text[]
);
ALTER TABLE public.visa_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ceo_cases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workspace_state ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_profiles ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.recruitment_cases,public.candidate_profiles,
 public.visa_records,public.campaigns,public.ceo_cases,public.audit_events,
 public.workspace_state,public.staff_profiles FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.safwat_workspace_load()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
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
$function$
;

-- The original public wrapper performed a quadratic JSON array existence scan
-- for every candidate. commit_full_workspace already checks every immutable
-- row ordinal, candidate UUID, client and creation timestamp, with CAS locking.
-- Keep the original invoker permission and delegate one authoritative check.
CREATE OR REPLACE FUNCTION public.safwat_workspace_save(expected_revision bigint, incoming jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql SECURITY INVOKER
 SET search_path TO ''
 SET statement_timeout TO '30s'
AS $function$
BEGIN
 IF incoming IS NULL OR jsonb_typeof(incoming->'recruitmentCases')<>'array' THEN
   RAISE EXCEPTION 'Invalid recruitment cases data' USING ERRCODE='22023';
 END IF;
 RETURN safwat_private.commit_full_workspace(expected_revision,incoming);
END;
$function$
;

CREATE OR REPLACE FUNCTION safwat_private.authorized(operation text, requested_client text DEFAULT NULL::text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select exists (
  select 1 from public.staff_profiles p
  join auth.users u on u.id=p.user_id
  where p.user_id=(select auth.uid())
    and u.email_confirmed_at is not null
    and lower(btrim(u.email))=lower(btrim(p.email))
    and p.approval_status='approved'
    and p.disabled=false
    and (case operation
      when 'read' then p.role in ('viewer','editor','admin','super_admin')
      when 'edit' then p.role in ('editor','admin','super_admin')
      when 'admin' then p.role in ('admin','super_admin')
      when 'super_admin' then p.role='super_admin'
        and lower(btrim(u.email))='owner@safwat-hrms.test.invalid'
      else false end)
    and (requested_client is null
      or p.client_scopes is null or requested_client=any(p.client_scopes))
 );
$function$
;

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
     or x.value->>'client' is distinct from v.client
     or x.value->>'createdAt' is distinct from v.data->>'createdAt'
 ) then
   raise exception 'Existing visa identity or positions changed; no records saved'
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
;

-- Reproduce Safwat's current restrictive read architecture; writes are via
-- revision-checked SECURITY DEFINER RPC, not direct browser table writes.
GRANT USAGE ON SCHEMA safwat_private TO authenticated;
REVOKE ALL ON FUNCTION safwat_private.authorized(text,text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION safwat_private.commit_full_workspace(bigint,jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION safwat_private.authorized(text,text),
  safwat_private.commit_full_workspace(bigint,jsonb) TO authenticated;
REVOKE ALL ON FUNCTION public.safwat_workspace_load(),public.safwat_workspace_save(bigint,jsonb)
  FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.safwat_workspace_load(),public.safwat_workspace_save(bigint,jsonb)
  TO authenticated;
GRANT SELECT ON public.recruitment_cases,public.candidate_profiles,
 public.visa_records,public.campaigns,public.ceo_cases,public.audit_events,
 public.workspace_state,public.staff_profiles TO authenticated;
CREATE POLICY hrms_test_case_select ON public.recruitment_cases FOR SELECT TO authenticated
 USING(safwat_private.authorized('read',client));
CREATE POLICY hrms_test_visa_select ON public.visa_records FOR SELECT TO authenticated
 USING(safwat_private.authorized('read',client));
CREATE POLICY hrms_test_campaign_select ON public.campaigns FOR SELECT TO authenticated
 USING(safwat_private.authorized('read',client));
CREATE POLICY hrms_test_ceo_select ON public.ceo_cases FOR SELECT TO authenticated
 USING(safwat_private.authorized('read',client));
CREATE POLICY hrms_test_audit_select ON public.audit_events FOR SELECT TO authenticated
 USING(safwat_private.authorized('admin',NULL));
CREATE POLICY hrms_test_state_select ON public.workspace_state FOR SELECT TO authenticated
 USING(safwat_private.authorized('read',NULL));
CREATE POLICY hrms_test_staff_select ON public.staff_profiles FOR SELECT TO authenticated
 USING (user_id=auth.uid() OR safwat_private.authorized('admin',NULL));
CREATE POLICY hrms_test_candidate_select ON public.candidate_profiles FOR SELECT TO authenticated
 USING (EXISTS(SELECT 1 FROM public.recruitment_cases c
    WHERE c.candidate_profile_id=candidate_profiles.id
      AND safwat_private.authorized('read',c.client)));
INSERT INTO auth.users(id,aud,role,email,email_confirmed_at)
SELECT ('00000000-0000-4000-8000-00000000091'||n)::uuid,
 'authenticated','authenticated',
 CASE WHEN n=1 THEN 'owner@safwat-hrms.test.invalid'
 ELSE 'staff-'||n::text||'@safwat-hrms.test.invalid' END,
 CASE WHEN n=6 THEN NULL ELSE NOW() END
FROM generate_series(1,7) n;
INSERT INTO public.staff_profiles(user_id,email,role,approval_status,disabled,client_scopes)
SELECT ('00000000-0000-4000-8000-00000000091'||n)::uuid,
 CASE WHEN n=1 THEN 'owner@safwat-hrms.test.invalid'
 ELSE 'staff-'||n::text||'@safwat-hrms.test.invalid' END,
 CASE n WHEN 1 THEN 'super_admin' WHEN 2 THEN 'admin' WHEN 3 THEN 'editor'
 WHEN 4 THEN 'viewer' WHEN 5 THEN 'viewer' WHEN 6 THEN 'viewer' ELSE 'editor' END,
 CASE WHEN n=5 THEN 'pending' ELSE 'approved' END,
 FALSE,CASE WHEN n IN(3,4) THEN ARRAY['DEMO-A']::text[] ELSE NULL::text[] END
FROM generate_series(1,7) n;
INSERT INTO public.candidate_profiles(id)
 VALUES ('00000000-0000-4000-8000-000000000921'),('00000000-0000-4000-8000-000000000922');
INSERT INTO public.recruitment_cases(row_no,candidate_profile_id,data)
 VALUES(1,'00000000-0000-4000-8000-000000000921',
 '{"id":"RC-DEMO-001","client":"DEMO-A","name":"Synthetic Person A","candidateProfileId":"00000000-0000-4000-8000-000000000921","createdAt":"2026-12-19T00:00:00Z","stage":"Visa Issued","linkedVisaId":"V-DEMO-001"}'::jsonb),
 (2,'00000000-0000-4000-8000-000000000922',
 '{"id":"RC-DEMO-002","client":"DEMO-B","name":"Synthetic Person B","candidateProfileId":"00000000-0000-4000-8000-000000000922","createdAt":"2026-12-19T00:00:00Z","stage":"Visa Issued","linkedVisaId":"V-DEMO-002"}'::jsonb);
INSERT INTO public.visa_records(row_no,data,linked_case_row_no)
 VALUES(1,'{"id":"V-DEMO-001","client":"DEMO-A","createdAt":"2026-12-19T00:00:00Z","linkedRecruitmentCaseId":"RC-DEMO-001","statusVisa":"UNUSED"}'::jsonb,1),
 (2,'{"id":"V-DEMO-002","client":"DEMO-B","createdAt":"2026-12-19T00:00:00Z","linkedRecruitmentCaseId":"RC-DEMO-002","statusVisa":"UNUSED"}'::jsonb,2);
INSERT INTO public.workspace_state(id,revision,meta,custom_stages)
 VALUES(1,1,'{"schemaVersion":4,"audit":[]}'::jsonb,'[]'::jsonb);
DO $verify$
BEGIN
 IF has_function_privilege('anon','public.safwat_workspace_load()','EXECUTE')
   OR has_function_privilege('anon','public.safwat_workspace_save(bigint,jsonb)','EXECUTE')
   THEN RAISE EXCEPTION 'Anonymous RPC grants leaked'; END IF;
 IF has_table_privilege('authenticated','public.recruitment_cases','UPDATE')
   OR has_table_privilege('authenticated','public.workspace_state','UPDATE')
   THEN RAISE EXCEPTION 'Browser direct table mutation exposed'; END IF;
END;$verify$;
SET LOCAL ROLE authenticated;
DO $verify$
DECLARE payload jsonb; loaded jsonb; ret jsonb; actual bigint;
BEGIN
 PERFORM set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000911","role":"authenticated"}',true);
 loaded:=public.safwat_workspace_load();
 IF (loaded->>'version')::int<>1 OR jsonb_array_length(loaded#>'{data,recruitmentCases}')<>2
   THEN RAISE EXCEPTION 'Owner initial RPC load failed'; END IF;
 payload:=jsonb_set(loaded->'data','{recruitmentCases,0,stage}','"Synthetic Updated"'::jsonb);
 ret:=public.safwat_workspace_save(1,payload);
 IF (ret->>'version')::int<>2
    OR (public.safwat_workspace_load()#>>'{data,recruitmentCases,0,stage}')<>'Synthetic Updated'
   THEN RAISE EXCEPTION 'Acknowledged CAS edit/reload failed'; END IF;
 SELECT revision INTO actual FROM public.workspace_state WHERE id=1;
 IF actual<>2 THEN RAISE EXCEPTION 'Revision not atomically committed'; END IF;
 BEGIN
   PERFORM public.safwat_workspace_save(1,payload);
   RAISE EXCEPTION 'Stale CAS unexpectedly accepted';
 EXCEPTION WHEN SQLSTATE '40001' THEN NULL; END;
 IF (SELECT revision FROM public.workspace_state WHERE id=1)<>2
   THEN RAISE EXCEPTION 'CAS conflict mutated revision'; END IF;
 BEGIN
   PERFORM public.safwat_workspace_save(2,jsonb_set(payload,'{recruitmentCases,0,candidateProfileId}','"00000000-0000-4000-8000-000000000999"'::jsonb));
   RAISE EXCEPTION 'Forged Candidate ID accepted';
 EXCEPTION WHEN SQLSTATE '23514' THEN NULL; END;
 BEGIN
   PERFORM public.safwat_workspace_save(2,jsonb_set(payload,'{recruitmentCases,0,id}','"IMPOSTOR-CASE"'::jsonb));
   RAISE EXCEPTION 'Forged process ID accepted after removing redundant wrapper scan';
 EXCEPTION WHEN SQLSTATE '23514' THEN NULL; END;
 BEGIN
   PERFORM public.safwat_workspace_save(2,jsonb_set(payload,'{recruitmentCases,0,client}','"OTHER CLIENT"'::jsonb));
   RAISE EXCEPTION 'Forged client accepted after removing redundant wrapper scan';
 EXCEPTION WHEN SQLSTATE '23514' THEN NULL; END;
 BEGIN
   PERFORM public.safwat_workspace_save(2,jsonb_set(payload,'{visaRecords}','[]'::jsonb));
   RAISE EXCEPTION 'Removing all visas was accepted';
 EXCEPTION WHEN SQLSTATE '22023' THEN NULL; END;
 IF (SELECT revision FROM public.workspace_state WHERE id=1)<>2
   OR (SELECT count(*) FROM public.recruitment_cases)<>2
   OR (SELECT count(*) FROM public.visa_records)<>2
   THEN RAISE EXCEPTION 'Rejected mutations changed business data';END IF;

 -- Scoped editor sees assigned client but cannot save the entire workspace.
 PERFORM set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000913","role":"authenticated"}',true);
 loaded:=public.safwat_workspace_load();
 IF jsonb_array_length(loaded#>'{data,recruitmentCases}')<>1
   OR loaded#>>'{data,recruitmentCases,0,client}'<>'DEMO-A'
   OR jsonb_array_length(loaded#>'{data,visaRecords}')<>1
   OR loaded#>>'{data,visaRecords,0,client}'<>'DEMO-A'
   OR jsonb_array_length(loaded#>'{data,meta,audit}')<>0
  THEN RAISE EXCEPTION 'Scoped editor exposed other client or admin-only audit';END IF;
 BEGIN
   PERFORM public.safwat_workspace_save(2,payload);
   RAISE EXCEPTION 'Scoped editor changed global workspace';
 EXCEPTION WHEN SQLSTATE '42501' THEN NULL; END;

 -- Viewer is read-only.
 PERFORM set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000914","role":"authenticated"}',true);
 loaded:=public.safwat_workspace_load();
 IF jsonb_array_length(loaded#>'{data,recruitmentCases}')<>1
    OR loaded#>>'{data,recruitmentCases,0,client}'<>'DEMO-A'
    OR jsonb_array_length(loaded#>'{data,visaRecords}')<>1
    OR loaded#>>'{data,visaRecords,0,client}'<>'DEMO-A'
    OR loaded#>>'{data,recruitmentCases,0,name}'<>'Synthetic Person A'
  THEN RAISE EXCEPTION 'Scoped viewer can see another client or cannot read own client';END IF;
 BEGIN
   PERFORM public.safwat_workspace_save(2,payload);
   RAISE EXCEPTION 'Viewer changed workspace';
 EXCEPTION WHEN SQLSTATE '42501' THEN NULL; END;
 FOR actual IN 915..916 LOOP
   PERFORM set_config('request.jwt.claims',
      jsonb_build_object('sub','00000000-0000-4000-8000-000000000'||actual::text,'role','authenticated')::text,true);
   BEGIN
      PERFORM public.safwat_workspace_load();
      RAISE EXCEPTION 'Pending/unconfirmed actor read workspace';
   EXCEPTION WHEN SQLSTATE '42501' THEN NULL; END;
 END LOOP;
 -- Approved unrestricted editor saves only when revision matches.
 PERFORM set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000917","role":"authenticated"}',true);
 ret:=public.safwat_workspace_save(2,payload);
 IF (ret->>'version')::int<>3 THEN RAISE EXCEPTION 'Unrestricted editor cannot CAS-save';END IF;
 PERFORM set_config('request.jwt.claims','{"role":"authenticated"}',true);
 BEGIN
   PERFORM public.safwat_workspace_load();
   RAISE EXCEPTION 'No-JWT SQL role read workspace';
 EXCEPTION WHEN SQLSTATE '42501' THEN NULL; END;
END;$verify$;
ROLLBACK;
SELECT 'PASS: actual SAFWAT RPC CAS, reload, 7 staged roles, scope, pending, no JWT, rejected edits and rollback' AS staging_cas_contract;
