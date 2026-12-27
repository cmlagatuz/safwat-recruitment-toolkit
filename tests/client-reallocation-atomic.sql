\set ON_ERROR_STOP on
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE SCHEMA IF NOT EXISTS auth;
CREATE SCHEMA IF NOT EXISTS safwat_private;
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
 SELECT NULLIF(pg_catalog.current_setting('request.jwt.claim.sub',true),'')::uuid
$$;
CREATE TABLE auth.users(id uuid PRIMARY KEY,email_confirmed_at timestamptz);
CREATE TABLE public.staff_profiles(
 user_id uuid PRIMARY KEY REFERENCES auth.users(id),role text NOT NULL,
 approval_status text NOT NULL,disabled boolean NOT NULL DEFAULT false,
 client_scopes text[]
);
CREATE TABLE public.workspace_state(id smallint PRIMARY KEY,revision bigint NOT NULL,updated_at timestamptz);
CREATE TABLE public.recruitment_cases(
 row_no integer PRIMARY KEY,data jsonb NOT NULL,
 case_id text GENERATED ALWAYS AS (data->>'id') STORED,
 client text GENERATED ALWAYS AS (data->>'client') STORED
);
CREATE TABLE public.visa_records(
 row_no integer PRIMARY KEY,data jsonb NOT NULL,
 visa_id text GENERATED ALWAYS AS (data->>'id') STORED,
 client text GENERATED ALWAYS AS (data->>'client') STORED,
 linked_case_row_no integer
);
CREATE TABLE public.audit_events(row_no integer PRIMARY KEY,data jsonb NOT NULL,
 event_id text GENERATED ALWAYS AS (data->>'id') STORED);
CREATE FUNCTION safwat_private.authorized(p_action text,p_client text)
 RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT EXISTS(SELECT 1 FROM public.staff_profiles p WHERE p.user_id=auth.uid()
    AND p.approval_status='approved' AND NOT p.disabled
    AND p.role IN ('admin','super_admin','editor'))
 $$;
INSERT INTO auth.users VALUES
 ('00000000-0000-4000-8000-000000000001',now()),
 ('00000000-0000-4000-8000-000000000002',now()),
 ('00000000-0000-4000-8000-000000000003',now());
INSERT INTO public.staff_profiles(user_id,role,approval_status,disabled,client_scopes) VALUES
 ('00000000-0000-4000-8000-000000000001','super_admin','approved',false,NULL),
 ('00000000-0000-4000-8000-000000000002','editor','approved',false,NULL),
 ('00000000-0000-4000-8000-000000000003','admin','approved',false,ARRAY['SOURCE']);
SELECT pg_catalog.set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
INSERT INTO public.workspace_state VALUES(1,20,now());
INSERT INTO public.visa_records(row_no,data)
 SELECT n,pg_catalog.jsonb_build_object('id','VR-'||pg_catalog.lpad(n::text,6,'0'),
 'client','SOURCE','statusVisa','UNUSED','createdAt','2026-12-01T00:00:00Z')
 FROM pg_catalog.generate_series(1,100) n;
INSERT INTO public.recruitment_cases(row_no,data)
 SELECT n,pg_catalog.jsonb_build_object('id','RC-'||pg_catalog.lpad(n::text,6,'0'),
 'client','SOURCE','stage','PENDING','candidateProfileId',
 '00000000-0000-4000-8000-'||pg_catalog.lpad(n::text,12,'0'))
 FROM pg_catalog.generate_series(1,100) n;
INSERT INTO public.visa_records(row_no,data) VALUES
 (101,'{"id":"VR-DEST","client":"TARGET","statusVisa":"UNUSED"}'),
 (102,'{"id":"VR-LINK","client":"SOURCE","linkedRecruitmentCaseId":"RC-LINK"}');
INSERT INTO public.recruitment_cases(row_no,data) VALUES
 (101,'{"id":"RC-DEST","client":"TARGET","stage":"PENDING"}'),
 (102,'{"id":"RC-LINK","client":"SOURCE","stage":"PENDING","linkedVisaId":"VR-LINK"}'),
 (103,'{"id":"RC-DEPLOYED","client":"SOURCE","stage":"DEPLOYED"}');
UPDATE public.visa_records SET linked_case_row_no=102 WHERE row_no=102;
\i supabase/migrations/20261224060000_atomic_client_reallocation.sql
-- As administrator, 100 visa rows are corrected by one call/revision.
DO $fixture$
DECLARE items jsonb;out jsonb;
BEGIN
 SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
  'kind','visa','rowNo',v.row_no,'id',v.visa_id,'fromClient',v.client) ORDER BY v.row_no)
 INTO items FROM public.visa_records v WHERE v.row_no<=100;
 out:=public.safwat_reallocate_clients(20,items,'TARGET','Correct original visa allocation after reviewed job order');
 IF (out->>'confirmed')::boolean IS DISTINCT FROM true OR (out->>'changed')::integer<>100
  OR (out->>'visaCount')::integer<>100 OR (out->>'revision')::integer<>21
 THEN RAISE EXCEPTION '100-visa atomic correction did not confirm: %',out;END IF;
END;
$fixture$;
DO $fixture$
BEGIN
 IF (SELECT count(*) FROM public.visa_records WHERE client='TARGET')<>101
    OR (SELECT count(*) FROM public.recruitment_cases WHERE client='SOURCE')<>102
    OR (SELECT revision FROM public.workspace_state WHERE id=1)<>21
    OR (SELECT count(*) FROM public.audit_events)<>1
 THEN RAISE EXCEPTION 'Visa-only correction touched cases or lost audit';END IF;
END;$fixture$;
-- Old revision never produces an ambiguous second write.
DO $fixture$
DECLARE items jsonb;
BEGIN
 SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('kind','case','rowNo',row_no,
  'id',case_id,'fromClient',client)) INTO items FROM public.recruitment_cases WHERE row_no<=100;
 BEGIN
  PERFORM public.safwat_reallocate_clients(20,items,'TARGET','Stale attempt must not save');
  RAISE EXCEPTION 'Stale workspace revision was accepted';
 EXCEPTION WHEN serialization_failure THEN NULL;END;
END;$fixture$;
-- 100 separate recruitment PROCESS allocations preserve permanent IDs and stages.
DO $fixture$
DECLARE items jsonb;out jsonb;
BEGIN
 SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
  'kind','case','rowNo',c.row_no,'id',c.case_id,'fromClient',c.client) ORDER BY c.row_no)
 INTO items FROM public.recruitment_cases c WHERE c.row_no<=100;
 out:=public.safwat_reallocate_clients(21,items,'TARGET','Correct synthetic recruitment process allocation');
 IF (out->>'changed')::integer<>100 OR (out->>'caseCount')::integer<>100
 THEN RAISE EXCEPTION '100-case correction invalid';END IF;
 IF (SELECT count(*) FROM public.recruitment_cases WHERE client='TARGET')<>101
  OR (SELECT count(*) FROM public.visa_records WHERE client='TARGET')<>101
  OR (SELECT count(*) FROM public.recruitment_cases WHERE data->>'candidateProfileId' IS NOT NULL AND row_no<=100)<>100
  OR (SELECT count(*) FROM public.audit_events)<>2
 THEN RAISE EXCEPTION 'Case correction affected visa records or candidate IDs';END IF;
END;$fixture$;
-- Paired visa + case correction preserves reciprocal linkage.
DO $fixture$
DECLARE items jsonb;out jsonb;
BEGIN
 SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('kind',kind,
   'rowNo',row_no,'id',id,'fromClient','SOURCE')) INTO items
 FROM (VALUES('visa',102,'VR-LINK'),('case',102,'RC-LINK')) q(kind,row_no,id);
 out:=public.safwat_reallocate_clients(22,items,'TARGET','Both ends of verified synthetic linked allocation');
 IF (out->>'changed')::integer<>2
  OR (SELECT linked_case_row_no FROM public.visa_records WHERE row_no=102)<>102
  OR (SELECT client FROM public.visa_records WHERE row_no=102)<>'TARGET'
  OR (SELECT client FROM public.recruitment_cases WHERE row_no=102)<>'TARGET'
 THEN RAISE EXCEPTION 'Linked pair was not changed atomically';END IF;
END;$fixture$;
-- Rejected changes cannot partially commit or advance revision.
DO $fixture$
DECLARE item jsonb;
BEGIN
 item:='[{"kind":"case","rowNo":103,"id":"RC-DEPLOYED","fromClient":"SOURCE"}]'::jsonb;
 BEGIN
  PERFORM public.safwat_reallocate_clients(23,item,'TARGET','Synthetic deployed transfer not permitted');
  RAISE EXCEPTION 'Deployed correction accepted';
 EXCEPTION WHEN check_violation THEN NULL;END;
 IF (SELECT revision FROM public.workspace_state WHERE id=1)<>23 OR (SELECT count(*) FROM public.audit_events)<>3
 THEN RAISE EXCEPTION 'Failed correction advanced revision or added audit';END IF;
 item:='[{"kind":"case","rowNo":101,"id":"RC-DEST","fromClient":"SOURCE"}]'::jsonb;
 BEGIN
  PERFORM public.safwat_reallocate_clients(23,item,'SOURCE','Forged original client attempt');
  RAISE EXCEPTION 'Forged case Client accepted';
 EXCEPTION WHEN serialization_failure THEN NULL;END;
 item:='[{"kind":"visa","rowNo":102,"id":"VR-LINK","fromClient":"TARGET"}]'::jsonb;
 BEGIN
  PERFORM public.safwat_reallocate_clients(23,item,'SOURCE','Unpaired linked visa correction');
  RAISE EXCEPTION 'Unpaired link accepted';
 EXCEPTION WHEN check_violation THEN NULL;END;
END;$fixture$;
-- A plain editor and a client-scoped administrator never gain permission.
SELECT pg_catalog.set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',true);
DO $fixture$
BEGIN
 BEGIN
 PERFORM public.safwat_reallocate_clients(23,
  '[{"kind":"case","rowNo":103,"id":"RC-DEPLOYED","fromClient":"SOURCE"}]',
  'TARGET','Forbidden editor reallocation attempt');
 RAISE EXCEPTION 'Editor gained transfer privilege';
 EXCEPTION WHEN insufficient_privilege THEN NULL;END;
END;$fixture$;
SELECT pg_catalog.set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000003',true);
DO $fixture$
BEGIN
 BEGIN
 PERFORM public.safwat_reallocate_clients(23,
  '[{"kind":"case","rowNo":103,"id":"RC-DEPLOYED","fromClient":"SOURCE"}]',
  'TARGET','Forbidden scoped-admin reallocation');
 RAISE EXCEPTION 'Scoped admin gained transfer privilege';
 EXCEPTION WHEN insufficient_privilege THEN NULL;END;
END;$fixture$;
SELECT pg_catalog.set_config('request.jwt.claim.sub','',true);
DO $fixture$
BEGIN
 BEGIN
 PERFORM public.safwat_reallocate_clients(23,
  '[{"kind":"case","rowNo":103,"id":"RC-DEPLOYED","fromClient":"SOURCE"}]',
  'TARGET','Forbidden anonymous reallocation');
 RAISE EXCEPTION 'Anonymous actor gained correction privileges';
 EXCEPTION WHEN insufficient_privilege THEN NULL;END;
END;$fixture$;
DO $fixture$
BEGIN
 IF (SELECT count(*) FROM public.audit_events)<>3
    OR (SELECT count(*) FROM public.visa_records)<>102
    OR (SELECT count(*) FROM public.recruitment_cases)<>103
    OR (SELECT sum(pg_catalog.jsonb_array_length(data->'records')) FROM public.audit_events)<>202
 THEN RAISE EXCEPTION 'Audit/event/identity invariants failed after synthetic batches';END IF;
END;$fixture$;
-- Patch the original guarded RPC, without modifying unrelated application tables.
\\i supabase/migrations/20261227112000_superadmin_direct_client_correction.sql
-- Reproduce 50 real-world unassigned visa slots: 49 omitted Client keys
-- and one explicit empty Client. All are synthetic and rolled back.
SELECT pg_catalog.set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
INSERT INTO public.visa_records(row_no,data)
 SELECT 300+n,pg_catalog.jsonb_build_object('id','VR-UNASSIGNED-'||n,
 'statusVisa','ALLOCATED','sponsorId','TEST-SPONSOR')
 FROM pg_catalog.generate_series(1,50) n;
UPDATE public.visa_records SET data=data||'{"client":""}'::jsonb WHERE row_no=301;
DO $superadmin$
DECLARE items jsonb; outcome jsonb; audit jsonb;
BEGIN
 IF (SELECT count(*) FROM public.visa_records WHERE row_no BETWEEN 301 AND 350 AND (client IS NULL OR client=''))<>50
 THEN RAISE EXCEPTION 'Synthetic blank-Client fixture incorrect';END IF;
 SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
   'kind','visa','rowNo',v.row_no,'id',v.visa_id,'fromClient','') ORDER BY v.row_no)
 INTO items FROM public.visa_records v WHERE v.row_no BETWEEN 301 AND 350;
 outcome:=public.safwat_reallocate_clients(23,items,'TARGET',NULL);
 IF outcome->>'confirmed'<>'true' OR (outcome->>'changed')::integer<>50
    OR (outcome->>'revision')::integer<>24
 THEN RAISE EXCEPTION 'Super Admin unassigned batch was not confirmed: %',outcome;END IF;
 IF (SELECT count(*) FROM public.visa_records WHERE row_no BETWEEN 301 AND 350
      AND client='TARGET' AND data->>'sponsorId'='TEST-SPONSOR')<>50
   OR (SELECT count(*) FROM public.recruitment_cases WHERE client='TARGET')<>101
 THEN RAISE EXCEPTION 'Unassigned Client correction altered unrelated source fields or cases';END IF;
 IF (SELECT count(*) FROM public.audit_events)<>4
 THEN RAISE EXCEPTION 'Missing immutable audit event for Super Admin direct allocation';END IF;
 SELECT data INTO audit FROM public.audit_events ORDER BY row_no DESC LIMIT 1;
 IF audit->>'actorRole'<>'super_admin'
    OR audit->>'reason' NOT LIKE 'Super Administrator%'
    OR pg_catalog.jsonb_array_length(audit->'records')<>50
    OR (SELECT count(*) FROM pg_catalog.jsonb_array_elements(audit->'records') AS t(item)
       WHERE t.item->>'fromClient' IS DISTINCT FROM '')<>0
 THEN RAISE EXCEPTION 'Unexpected automatic audit or missing original Client evidence';END IF;
END;
$superadmin$;
-- A verified but non-super administrator must still provide a reason.
UPDATE public.staff_profiles SET client_scopes=NULL
 WHERE user_id='00000000-0000-4000-8000-000000000003';
SELECT pg_catalog.set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000003',true);
DO $admin$
BEGIN
 BEGIN
  PERFORM public.safwat_reallocate_clients(24,
   '[{"kind":"visa","rowNo":301,"id":"VR-UNASSIGNED-1","fromClient":"TARGET"}]'::jsonb,
   'SOURCE',NULL);
  RAISE EXCEPTION 'Ordinary admin bypassed mandatory correction reason';
 EXCEPTION WHEN invalid_parameter_value THEN NULL;END;
 IF (SELECT revision FROM public.workspace_state WHERE id=1)<>24
   OR (SELECT count(*) FROM public.audit_events)<>4
 THEN RAISE EXCEPTION 'Denied admin attempt modified live revision/audit';END IF;
END;
$admin$;
ROLLBACK;
SELECT 'Atomic Client corrections simulated: 100 visa, 100 cases, linked pair, stale CAS, deployed guard, viewer/scoped/anonymous denial, audit PASS' AS result;
