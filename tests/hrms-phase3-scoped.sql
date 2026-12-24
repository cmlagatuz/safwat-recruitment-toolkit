-- Synthetic Phase 3 RBAC contract: separate evidence-backed client membership
-- and cross-client leakage denial. All rows rolled back, never real staff.
CREATE OR REPLACE FUNCTION pg_temp.p3_fail(sql text,expected text)
RETURNS void LANGUAGE plpgsql AS $test$
DECLARE code text;
BEGIN
 BEGIN EXECUTE sql;EXCEPTION WHEN OTHERS THEN
   GET STACKED DIAGNOSTICS code=RETURNED_SQLSTATE;
   IF code<>expected THEN RAISE EXCEPTION 'Expected %, got % for %',expected,code,sql;END IF;
   RETURN;
 END;
 RAISE EXCEPTION 'Expected % but query succeeded: %',expected,sql;
END;
$test$;
BEGIN;
-- Actor accounts and profiles are synthetics created under postgres in a
-- disposable CI database, not via a production SQL user-creation bypass.
INSERT INTO auth.users(id,email,email_confirmed_at,role) VALUES
 ('00000000-0000-4000-8000-000000002001','demo.admin@example.test',now(),'authenticated'),
 ('00000000-0000-4000-8000-000000002002','demo.editor@example.test',now(),'authenticated'),
 ('00000000-0000-4000-8000-000000002003','demo.viewer@example.test',now(),'authenticated'),
 ('00000000-0000-4000-8000-000000002004','demo.scoped@example.test',now(),'authenticated'),
 ('00000000-0000-4000-8000-000000002005','demo.disabled@example.test',now(),'authenticated');
INSERT INTO public.staff_profiles(user_id,email,role,approval_status,disabled,client_scopes) VALUES
 ('00000000-0000-4000-8000-000000002001','demo.admin@example.test','admin','approved',false,null),
 ('00000000-0000-4000-8000-000000002002','demo.editor@example.test','editor','approved',false,ARRAY['Legacy A']),
 ('00000000-0000-4000-8000-000000002003','demo.viewer@example.test','viewer','approved',false,ARRAY['Legacy A']),
 ('00000000-0000-4000-8000-000000002004','demo.scoped@example.test','editor','approved',false,ARRAY['Legacy B']),
 ('00000000-0000-4000-8000-000000002005','demo.disabled@example.test','editor','approved',true,null);
SET LOCAL ROLE authenticated;
SELECT pg_catalog.set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000002001"}',true);
DO $t$
DECLARE ca uuid;cb uuid; obj jsonb;
BEGIN
 obj:=public.hrms_phase3_command('client.create',
  '{"clientCode":"SYN-A","legalName":"Synthetic Client A","evidenceRef":"executed-contract-A"}');
 ca:=(obj->>'id')::uuid;
 obj:=public.hrms_phase3_command('client.create',
  '{"clientCode":"SYN-B","legalName":"Synthetic Client B","evidenceRef":"executed-contract-B"}');
 cb:=(obj->>'id')::uuid;
 PERFORM public.hrms_phase3_command('alias.review',
   pg_catalog.jsonb_build_object('clientId',ca,'source','case','legacyLabel','Legacy A',
     'reviewStatus','approved','evidenceRef','legal-proof-A'));
 PERFORM public.hrms_phase3_command('alias.review',
   pg_catalog.jsonb_build_object('clientId',cb,'source','case','legacyLabel','Legacy B',
     'reviewStatus','approved','evidenceRef','legal-proof-B'));
 PERFORM public.hrms_phase3_manage_access('00000000-0000-4000-8000-000000002002',ca,'editor','approved-client-evidence-A');
 PERFORM public.hrms_phase3_manage_access('00000000-0000-4000-8000-000000002003',ca,'viewer','approved-client-evidence-A');
 -- Deliberately assign B member to A to prove source-bound legacy scope DENY.
 PERFORM public.hrms_phase3_manage_access('00000000-0000-4000-8000-000000002004',ca,'editor','wrong-legacy-scope-must-deny');
 -- A different private requisition exists only in B; it must not leak to A.
 PERFORM public.hrms_phase3_command('request.create',
   pg_catalog.jsonb_build_object('clientId',cb,'requestNumber','REQ-B-001','requestedOn','2027-01-01'));
 PERFORM pg_catalog.set_config('phase3.test_client_a',ca::text,true);
 PERFORM pg_catalog.set_config('phase3.test_client_b',cb::text,true);
END;
$t$;

SELECT pg_catalog.set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000002002"}',true);
DO $t$
DECLARE ca uuid; cb uuid; docs jsonb; response jsonb;
BEGIN
 ca:=pg_catalog.current_setting('phase3.test_client_a')::uuid;
 cb:=pg_catalog.current_setting('phase3.test_client_b')::uuid;
 docs:=public.hrms_phase3_my_clients();
 IF docs->>'role'<>'editor' OR pg_catalog.jsonb_array_length(docs->'clients')<>1
  OR docs->'clients'->0->>'id'<>ca::text
 THEN RAISE EXCEPTION 'Editor membership scope not constrained';END IF;
 docs:=public.hrms_phase3_scoped_catalog(ca);
 IF pg_catalog.jsonb_array_length(docs->'clients')<>1 OR
    pg_catalog.jsonb_array_length(docs->'requests')<>0 OR
    pg_catalog.jsonb_array_length(docs->'requestLines')<>0
 THEN RAISE EXCEPTION 'Editor sees foreign client data';END IF;
 response:=public.hrms_phase3_scoped_command(ca,'request.create',
    '{"requestNumber":"REQ-A-001","requestedOn":"2027-01-01"}');
 IF response->>'confirmed'<>'true' THEN RAISE EXCEPTION 'Editor save not confirmed';END IF;
 docs:=public.hrms_phase3_scoped_catalog(ca);
 IF pg_catalog.jsonb_array_length(docs->'requests')<>1 THEN
   RAISE EXCEPTION 'Editor write not persisted in allowed client';END IF;
END;
$t$;
SELECT pg_temp.p3_fail('SELECT public.hrms_phase3_scoped_catalog(current_setting(''phase3.test_client_b'')::uuid)','42501');
SELECT pg_temp.p3_fail(
 'SELECT public.hrms_phase3_scoped_command(current_setting(''phase3.test_client_b'')::uuid,''request.create'',''{"requestNumber":"INJECT-B","requestedOn":"2027-01-01"}''::jsonb)','42501');
SELECT pg_temp.p3_fail(
 'SELECT public.hrms_phase3_scoped_command(current_setting(''phase3.test_client_a'')::uuid,''client.create'',''{}''::jsonb)','42501');

SELECT pg_catalog.set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000002003"}',true);
DO $t$
DECLARE docs jsonb;
BEGIN
 docs:=public.hrms_phase3_scoped_catalog(pg_catalog.current_setting('phase3.test_client_a')::uuid);
 IF pg_catalog.jsonb_array_length(docs->'requests')<>1 THEN RAISE EXCEPTION 'Scoped viewer cannot read';END IF;
END;
$t$;
SELECT pg_temp.p3_fail(
 'SELECT public.hrms_phase3_scoped_command(current_setting(''phase3.test_client_a'')::uuid,''contact.create'',''{"name":"Bad","email":"demo@example.test"}''::jsonb)','42501');

SELECT pg_catalog.set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000002004"}',true);
SELECT pg_temp.p3_fail('SELECT public.hrms_phase3_scoped_catalog(current_setting(''phase3.test_client_a'')::uuid)','42501');

SELECT pg_catalog.set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000002005"}',true);
SELECT pg_temp.p3_fail('SELECT public.hrms_phase3_my_clients()','42501');

SELECT pg_catalog.set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000002001"}',true);
SELECT public.hrms_phase3_manage_access(
 '00000000-0000-4000-8000-000000002002',
 pg_catalog.current_setting('phase3.test_client_a')::uuid,
 'revoke','revocation-synthetic-evidence');
SELECT pg_catalog.set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000002002"}',true);
SELECT pg_temp.p3_fail('SELECT public.hrms_phase3_scoped_catalog(current_setting(''phase3.test_client_a'')::uuid)','42501');
DO $t$
BEGIN
 IF pg_catalog.jsonb_array_length(public.hrms_phase3_my_clients()->'clients')<>0
 THEN RAISE EXCEPTION 'Revoked client grant still visible';END IF;
END;
$t$;

SELECT pg_catalog.set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000002001"}',true);
SELECT public.hrms_phase3_manage_access(
 '00000000-0000-4000-8000-000000002002',
 pg_catalog.current_setting('phase3.test_client_a')::uuid,
 'editor','second synthetic review after revocation');
-- Deactivation and client closure must never make access revocation
-- impossible. These are only synthetic records, rolled back below.
RESET ROLE;
UPDATE public.staff_profiles SET disabled=true
 WHERE user_id='00000000-0000-4000-8000-000000002002';
SET LOCAL ROLE authenticated;
SELECT pg_catalog.set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000002001"}',true);
SELECT public.hrms_phase3_manage_access(
 '00000000-0000-4000-8000-000000002002',
 pg_catalog.current_setting('phase3.test_client_a')::uuid,
 'revoke','disabled-user-revocation-evidence');
-- Granting fresh access to that disabled user still fails.
SELECT pg_temp.p3_fail(
 'SELECT public.hrms_phase3_manage_access(''00000000-0000-4000-8000-000000002002'',current_setting(''phase3.test_client_a'')::uuid,''editor'',''should-be-denied'')','42501');
RESET ROLE;
UPDATE public.staff_profiles SET disabled=false
 WHERE user_id='00000000-0000-4000-8000-000000002002';
SET LOCAL ROLE authenticated;
SELECT pg_catalog.set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000002001"}',true);
SELECT public.hrms_phase3_manage_access(
 '00000000-0000-4000-8000-000000002002',
 pg_catalog.current_setting('phase3.test_client_a')::uuid,
 'editor','third grant strictly synthetic');
RESET ROLE;
UPDATE safwat_private.hrms_clients SET status='inactive'
 WHERE id=pg_catalog.current_setting('phase3.test_client_a')::uuid;
SET LOCAL ROLE authenticated;
SELECT pg_catalog.set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000002001"}',true);
SELECT public.hrms_phase3_manage_access(
 '00000000-0000-4000-8000-000000002002',
 pg_catalog.current_setting('phase3.test_client_a')::uuid,
 'revoke','inactive-client-revocation-evidence');
-- Grant to inactive client must remain impossible.
SELECT pg_temp.p3_fail(
 'SELECT public.hrms_phase3_manage_access(''00000000-0000-4000-8000-000000002002'',current_setting(''phase3.test_client_a'')::uuid,''editor'',''should-be-denied'')','23514');
SELECT pg_temp.p3_fail(
 'SELECT public.hrms_phase3_manage_access(''00000000-0000-4000-8000-000000002002'',current_setting(''phase3.test_client_a'')::uuid,''revoke'',''already-revoked'')','23514');
-- A viewer (including one with a previous client membership) cannot
-- manufacture a revocation. It still requires a verified administrator.
SELECT pg_catalog.set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000002003"}',true);
SELECT pg_temp.p3_fail(
 'SELECT public.hrms_phase3_manage_access(''00000000-0000-4000-8000-000000002002'',current_setting(''phase3.test_client_a'')::uuid,''revoke'',''viewer-denied'')','42501');

-- Inspector role restored only inside synthetic PostgreSQL CI fixture.
RESET ROLE;
DO $t$
BEGIN
 IF (SELECT count(*) FROM safwat_private.hrms_staff_client_access
     WHERE staff_id='00000000-0000-4000-8000-000000002002'
       AND revoked_at IS NOT NULL
       AND revoked_by='00000000-0000-4000-8000-000000002001'
       AND revoke_evidence_ref IS NOT NULL)<>3
 THEN RAISE EXCEPTION 'Revoked history must retain three independently evidenced episodes';END IF;
 IF EXISTS (SELECT 1 FROM safwat_private.hrms_staff_client_access
    WHERE staff_id='00000000-0000-4000-8000-000000002002'
      AND revoked_at IS NULL)
 THEN RAISE EXCEPTION 'Revocation leaves active grant';END IF;
END;
$t$;

DO $t$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM safwat_private.hrms_staff_client_access
   WHERE staff_id='00000000-0000-4000-8000-000000002002' AND revoked_at IS NOT NULL)
 THEN RAISE EXCEPTION 'Prior revoked episode was overwritten';END IF;
END;
$t$;

-- Release security preflight: all six exposed Phase 3 RPCs may be invoked
-- only by GoTrue-authenticated users, and each is guarded by a fixed search
-- path and audited server-side session/profile authorization.
-- SECURITY DEFINER warnings are intentional but must remain tightly scoped.
DO $rpc_acl$
DECLARE fn regprocedure; rec pg_proc%ROWTYPE;
BEGIN
 FOREACH fn IN ARRAY ARRAY[
   'public.hrms_phase3_catalog()'::regprocedure,
   'public.hrms_phase3_command(text,jsonb)'::regprocedure,
   'public.hrms_phase3_manage_access(uuid,uuid,text,text)'::regprocedure,
   'public.hrms_phase3_my_clients()'::regprocedure,
   'public.hrms_phase3_scoped_catalog(uuid)'::regprocedure,
   'public.hrms_phase3_scoped_command(uuid,text,jsonb)'::regprocedure
 ] LOOP
   SELECT * INTO rec FROM pg_proc WHERE oid=fn::oid;
   IF NOT rec.prosecdef OR NOT ('search_path=""'=ANY(rec.proconfig)) THEN
     RAISE EXCEPTION 'Phase 3 RPC has unsafe executor/search_path: %',fn;
   END IF;
   IF has_function_privilege('anon',fn,'EXECUTE')
     OR NOT has_function_privilege('authenticated',fn,'EXECUTE') THEN
     RAISE EXCEPTION 'Phase 3 RPC exposed to anonymous actor or unavailable to authorized users: %',fn;
   END IF;
 END LOOP;
 -- Never grant Data API callers raw HRMS table access, even when RLS is
 -- enabled; session-checked RPCs are the only staging browser interface.
 IF EXISTS(
   SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
   WHERE n.nspname='safwat_private' AND c.relname LIKE 'hrms_%'
     AND c.relkind='r'
     AND (has_table_privilege('anon',c.oid,'SELECT,INSERT,UPDATE,DELETE')
       OR has_table_privilege('authenticated',c.oid,'SELECT,INSERT,UPDATE,DELETE'))
 ) THEN RAISE EXCEPTION 'Raw HRMS private table grant exposed';END IF;
END;
$rpc_acl$;

ROLLBACK;
SELECT 'Phase 3 scoped editor/viewer, explicit membership, legacy-scope intersection, revoked history and cross-client denial PASS' AS result;
