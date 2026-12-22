-- Synthetic two-client link/password proof. Keep no test clients in database.
DO $b$BEGIN
 IF has_table_privilege('service_role','auth.users','SELECT') THEN
   RAISE EXCEPTION 'Test incorrectly grants service_role Auth users access';
 END IF;
 IF has_function_privilege('anon',
  'public.safwat_report_unlock(text,text,text)','execute')
 THEN RAISE EXCEPTION 'Anonymous report unlock RPC exposed';END IF;
 IF has_schema_privilege('anon','safwat_reports','usage')
 THEN RAISE EXCEPTION 'Anon can use private report schema';END IF;
END;$b$;
BEGIN;
INSERT INTO auth.users(id,email,email_confirmed_at) VALUES
 ('00000000-0000-4000-8000-000000000001','admin@example.test',now());
INSERT INTO public.staff_profiles(user_id,email,role,approval_status,disabled,client_scopes) VALUES
 ('00000000-0000-4000-8000-000000000001','admin@example.test','super_admin','approved',false,null);
INSERT INTO public.recruitment_cases(row_no,case_id,client,data) VALUES
 (1,'CASE-A','CLIENT ALPHA','{"name":"A"}'),(2,'CASE-B','CLIENT BETA','{"name":"B"}');
-- A third verified client appears AFTER the first 1,000 recruitment rows.
-- Regression: the previous API .limit(5001) returned only its first 1,000.
INSERT INTO public.recruitment_cases(row_no,case_id,client,data)
 SELECT n+2,'SYNTH-'||n,
  CASE WHEN n=1100 THEN 'CLIENT END OF REPORT' ELSE 'CLIENT ALPHA' END,
  '{}'::jsonb FROM generate_series(1,1100) AS n;
INSERT INTO public.workspace_state(id,revision,updated_at) VALUES(1,42,now());
SET LOCAL ROLE service_role;
DO $b$
DECLARE result jsonb; tok text; denied jsonb; fingerprint text;
BEGIN
 fingerprint:=repeat('a',64);
 denied:=public.safwat_report_source_clients('00000000-0000-4000-8000-000000000001');
 IF pg_catalog.jsonb_array_length(denied)<>3
 OR NOT (denied @> '["CLIENT ALPHA","CLIENT BETA","CLIENT END OF REPORT"]'::jsonb)
 THEN RAISE EXCEPTION 'Source-client list omitted a label after first 1,000 records';END IF;
 result:=public.safwat_report_create('client-alpha','Synthetic Client Alpha',
   'CLIENT ALPHA','long unique synthetic password',
   '00000000-0000-4000-8000-000000000001',
   'internal-approved-A',true,true,false,NULL);
 IF result->>'confirmed'<>'true' THEN RAISE EXCEPTION 'Report creation failed';END IF;
 IF public.safwat_report_admin_list('00000000-0000-4000-8000-000000000001') IS NULL
 THEN RAISE EXCEPTION 'Report list missing under service_role';END IF;
 result:=public.safwat_report_scope('client-alpha',NULL,true);
 IF result->>'authorized'<>'true' OR result->>'aggregateOnly'<>'true'
   OR result->>'identifiers'<>'false'
 THEN RAISE EXCEPTION 'Public aggregate permissions invalid';END IF;
 result:=public.safwat_report_scope('client-alpha','wrong',false);
 IF result->>'authorized'<>'false' THEN RAISE EXCEPTION 'Unauthorized private access';END IF;
 denied:=public.safwat_report_unlock('client-alpha','wrong',fingerprint);
 IF denied->>'authorized'<>'false' THEN RAISE EXCEPTION 'Invalid PIN accepted';END IF;
 result:=public.safwat_report_unlock('client-alpha','long unique synthetic password',fingerprint);
 tok:=result->>'sessionToken';
 IF result->>'authorized'<>'true' OR tok IS NULL OR length(tok)<>64
 THEN RAISE EXCEPTION 'Valid password was denied';END IF;
 result:=public.safwat_report_scope('client-alpha',tok,false);
 IF result->>'authorized'<>'true' OR result->>'client'<>'CLIENT ALPHA'
 THEN RAISE EXCEPTION 'Private scope incorrect';END IF;
 denied:=public.safwat_report_admin_list('00000000-0000-4000-8000-000000000001');
 IF pg_catalog.jsonb_array_length(denied)<>1 OR denied::text LIKE '%password_hash%'
 THEN RAISE EXCEPTION 'Admin list exposes secret or lost report';END IF;
 PERFORM public.safwat_report_rotate('client-alpha','00000000-0000-4000-8000-000000000001',
   'replacement synthetic password');
 result:=public.safwat_report_scope('client-alpha',tok,false);
 IF result->>'authorized'<>'false' THEN RAISE EXCEPTION 'Password rotation retained old session';END IF;
 result:=public.safwat_report_unlock('client-alpha','replacement synthetic password',fingerprint);
 tok:=result->>'sessionToken';
 IF result->>'authorized'<>'true' THEN RAISE EXCEPTION 'Replacement password failed';END IF;
 result:=public.safwat_report_scope('client-beta',tok,false);
 IF result->>'authorized'<>'false' THEN RAISE EXCEPTION 'Token crossed a tenant';END IF;
 PERFORM public.safwat_report_revoke('client-alpha','00000000-0000-4000-8000-000000000001');
 result:=public.safwat_report_scope('client-alpha',tok,false);
 IF result->>'authorized'<>'false' THEN RAISE EXCEPTION 'Revoked access remains active';END IF;
END;
$b$;
ROLLBACK;
DO $b$
BEGIN
 IF (SELECT count(*) FROM safwat_reports.shares)<>0 OR
  (SELECT count(*) FROM safwat_reports.sessions)<>0 OR
  (SELECT count(*) FROM safwat_reports.access_attempts)<>0
 THEN RAISE EXCEPTION 'Synthetic reporting data was retained';END IF;
END;$b$;
SELECT 'Password gate, client-bound session, public aggregate permission, revoke and rollback PASS' AS test_result;
