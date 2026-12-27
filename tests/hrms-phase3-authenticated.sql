-- Phase 3 authorized PostgREST RPC contract. Synthetic actor identities ONLY.
-- Supabase Auth verifies JWT signatures in production; here claims are simulated
-- in disposable Postgres 17 for the role/permission matrix.
CREATE OR REPLACE FUNCTION pg_temp.expect_sqlstate(statement text,expected text)
RETURNS void LANGUAGE plpgsql AS $test$
DECLARE code text;
BEGIN
 BEGIN EXECUTE statement;
 EXCEPTION WHEN OTHERS THEN
  GET STACKED DIAGNOSTICS code=RETURNED_SQLSTATE;
  IF code<>expected THEN RAISE EXCEPTION 'Expected %, got %',expected,code;END IF;
  RETURN;
 END;
 RAISE EXCEPTION 'Expected SQLSTATE % but accepted statement',expected;
END;
$test$;

BEGIN;
INSERT INTO auth.users(id,email,email_confirmed_at,role) VALUES
 ('00000000-0000-4000-8000-000000001001','synthetic.admin@example.test',now(),'authenticated'),
 ('00000000-0000-4000-8000-000000001002','synthetic.viewer@example.test',now(),'authenticated'),
 ('00000000-0000-4000-8000-000000001003','synthetic.unverified@example.test',null,'authenticated'),
 ('00000000-0000-4000-8000-000000001004','synthetic.scoped@example.test',now(),'authenticated');
INSERT INTO public.staff_profiles(user_id,email,role,approval_status,disabled,client_scopes) VALUES
 ('00000000-0000-4000-8000-000000001001','synthetic.admin@example.test','admin','approved',false,null),
 ('00000000-0000-4000-8000-000000001002','synthetic.viewer@example.test','viewer','approved',false,null),
 ('00000000-0000-4000-8000-000000001003','synthetic.unverified@example.test','admin','approved',false,null),
 ('00000000-0000-4000-8000-000000001004','synthetic.scoped@example.test','admin','approved',false,ARRAY['DEMO']);
ALTER TABLE public.recruitment_cases ADD COLUMN data jsonb NOT NULL DEFAULT '{}'::jsonb;
INSERT INTO public.candidate_profiles(id) VALUES('00000000-0000-4000-8000-000000001101');
INSERT INTO public.recruitment_cases(row_no,candidate_profile_id,data) VALUES
 (901,'00000000-0000-4000-8000-000000001101','{"client":"Synthetic Verified Client"}');

-- Test endpoint availability without claiming browser-level signed GoTrue access.
SET LOCAL ROLE authenticated;
SELECT pg_catalog.set_config('request.jwt.claims',
 '{"sub":"00000000-0000-4000-8000-000000001001"}',true);
DO $check$
DECLARE c uuid; r uuid; l uuid; a uuid; src uuid; interview_id uuid; doc jsonb; result jsonb;
BEGIN
 doc:=public.hrms_phase3_catalog();
 IF pg_catalog.jsonb_array_length(doc->'clients')<>0
 THEN RAISE EXCEPTION 'Initial Phase 3 catalog not empty';END IF;
 result:=public.hrms_phase3_command('client.create',
  '{"clientCode":"SYN-ADMIN","legalName":"Synthetic Verified Client","evidenceRef":"signed-contract-reference"}'::jsonb);
 c:=(result->>'id')::uuid;
 doc:=public.hrms_phase3_catalog();
 IF NOT EXISTS (
  SELECT 1 FROM pg_catalog.jsonb_array_elements(doc->'clients') v(value)
  WHERE v.value->>'id'=c::text
   AND v.value->>'verification_evidence_ref'='signed-contract-reference'
   AND v.value->>'verified_by'='00000000-0000-4000-8000-000000001001'
   AND v.value->>'verified_at' IS NOT NULL
 ) THEN RAISE EXCEPTION 'Client identity evidence or actor not persisted in authorized catalog';END IF;
 IF result->>'confirmed'<>'true' THEN RAISE EXCEPTION 'No server confirmation';END IF;
 PERFORM public.hrms_phase3_command('alias.review',
  pg_catalog.jsonb_build_object('clientId',c,'source','case',
   'legacyLabel','Synthetic Verified Client','reviewStatus','approved','evidenceRef','synthetic-approved-identity'));
 PERFORM public.hrms_phase3_command('contact.create',
  pg_catalog.jsonb_build_object('clientId',c,'name','Synthetic Contact','email','contact@example.test'));
 result:=public.hrms_phase3_command('agency.create',
  '{"agencyCode":"SYN-AGENCY","legalName":"Synthetic Staffing","country":"Philippines"}'::jsonb);
 a:=(result->>'id')::uuid;
 result:=public.hrms_phase3_command('request.create',
   pg_catalog.jsonb_build_object('clientId',c,'requestNumber','SYN-RQ-001','requestedOn','2027-01-05'));
 r:=(result->>'id')::uuid;
 result:=public.hrms_phase3_command('line.create',
  pg_catalog.jsonb_build_object('requestId',r,'positionTitle','Synthetic Electrician',
    'nationalityRequirement','Philippines','quantity',3));
 l:=(result->>'id')::uuid;
 PERFORM public.hrms_phase3_command('request.transition',
  pg_catalog.jsonb_build_object('requestId',r,'to','submitted'));
 PERFORM public.hrms_phase3_command('request.transition',
  pg_catalog.jsonb_build_object('requestId',r,'to','approved','evidenceRef','approved-decision'));
 result:=public.hrms_phase3_command('sourcing.create',
  pg_catalog.jsonb_build_object('requestLineId',l,'caseRowNo',901,'agencyId',a,
   'evidenceRef','synthetic-approved-identity','status','verified'));
 src:=(result->>'id')::uuid;
 result:=public.hrms_phase3_command('interview.create',
  pg_catalog.jsonb_build_object('sourcingEventId',src,
   'startsAt','2027-01-07T10:00:00+03:00','durationMinutes',30));
 IF result->>'confirmed'<>'true' THEN RAISE EXCEPTION 'Interview save not confirmed';END IF;
 interview_id:=(result->>'id')::uuid;
 BEGIN
  PERFORM public.hrms_phase3_command('interview.transition',
    pg_catalog.jsonb_build_object('interviewId',interview_id,'to','completed'));
  RAISE EXCEPTION 'Evidence-free interview decision allowed';
 EXCEPTION WHEN invalid_parameter_value THEN NULL;END;
 result:=public.hrms_phase3_command('interview.transition',
   pg_catalog.jsonb_build_object('interviewId',interview_id,'to','completed',
     'evidenceRef','verified-synthetic-interview-outcome'));
 IF result->>'confirmed'<>'true' OR (result->>'id')::uuid<>interview_id
 THEN RAISE EXCEPTION 'Outcome not confirmed for same interview';END IF;
 BEGIN
  PERFORM public.hrms_phase3_command('interview.transition',
    pg_catalog.jsonb_build_object('interviewId',interview_id,'to','cancelled',
      'evidenceRef','duplicate-outcome-rejected'));
  RAISE EXCEPTION 'Second terminal interview decision allowed';
 EXCEPTION WHEN check_violation THEN NULL;END;
 doc:=public.hrms_phase3_catalog();
 IF NOT EXISTS(SELECT 1 FROM pg_catalog.jsonb_array_elements(doc->'interviews') j(value)
     WHERE j.value->>'id'=interview_id::text
       AND j.value->>'status'='completed'
       AND j.value->>'outcome_by'='00000000-0000-4000-8000-000000001001'
       AND j.value->>'outcome_at' IS NOT NULL
       AND j.value->>'outcome_evidence_ref'='verified-synthetic-interview-outcome')
 THEN RAISE EXCEPTION 'Authorized admin catalog lacks immutable interview outcome history';END IF;
 IF pg_catalog.jsonb_array_length(doc->'clients')<>1 OR
    pg_catalog.jsonb_array_length(doc->'requestLines')<>1 OR
    pg_catalog.jsonb_array_length(doc->'agencies')<>1 OR
    pg_catalog.jsonb_array_length(doc->'sourcing')<>1 OR
    pg_catalog.jsonb_array_length(doc->'interviews')<>1 OR
    pg_catalog.jsonb_array_length(doc->'requestHistory')<>2
 THEN RAISE EXCEPTION 'Phase 3 admin source/agency/requisition/interview round-trip incomplete';END IF;
 -- Employment is NOT inferred from approved request or recruitment status.
 BEGIN
  PERFORM public.hrms_phase3_command('request.transition',
   pg_catalog.jsonb_build_object('requestId',r,'to','fulfilled','evidenceRef','unverified-guess'));
  RAISE EXCEPTION 'Falsely permitted workforce fulfillment';
 EXCEPTION WHEN check_violation THEN NULL;END;
END;
$check$;

-- Server remains administrator-only even for forged client-scope admin claims.
SELECT pg_catalog.set_config('request.jwt.claims',
 '{"sub":"00000000-0000-4000-8000-000000001002"}',true);
SELECT pg_temp.expect_sqlstate('SELECT public.hrms_phase3_catalog()','42501');
SELECT pg_temp.expect_sqlstate(
 'SELECT public.hrms_phase3_command(''interview.transition'',''{"interviewId":"00000000-0000-4000-8000-000000001999","to":"cancelled","evidenceRef":"forged-viewer-decision"}''::jsonb)','42501');
SELECT pg_temp.expect_sqlstate(
 'SELECT public.hrms_phase3_command(''agency.create'',''{"agencyCode":"BADDATA","legalName":"Fake","country":"PH"}''::jsonb)','42501');

SELECT pg_catalog.set_config('request.jwt.claims',
 '{"sub":"00000000-0000-4000-8000-000000001003"}',true);
SELECT pg_temp.expect_sqlstate('SELECT public.hrms_phase3_catalog()','42501');

SELECT pg_catalog.set_config('request.jwt.claims',
 '{"sub":"00000000-0000-4000-8000-000000001004"}',true);
SELECT pg_temp.expect_sqlstate('SELECT public.hrms_phase3_catalog()','42501');
SELECT pg_catalog.set_config('request.jwt.claims','{}',true);
SELECT pg_temp.expect_sqlstate('SELECT public.hrms_phase3_catalog()','42501');
ROLLBACK;
-- No persisted test actor, request, client, candidate or data.
SELECT 'Phase 3 authenticated admin RPC, browser-role restrictions and atomic synthetic workflow PASS' AS result;
