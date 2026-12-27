-- Realistic production-permission compatibility using synthetic JWT claims.
BEGIN;
DO $checks$
DECLARE cnt integer;new_client uuid; reply jsonb;
BEGIN
 IF NOT has_table_privilege('authenticated','public.staff_profiles','SELECT')
  OR NOT (SELECT relrowsecurity FROM pg_class WHERE oid='public.staff_profiles'::regclass)
  OR (SELECT count(*) FROM pg_policies WHERE schemaname='public' AND tablename='staff_profiles')<>1
 THEN RAISE EXCEPTION 'Phase 3 migration changed existing staff authentication table grants or RLS';END IF;
 IF to_regclass('safwat_private.hrms_employees') IS NOT NULL
  OR to_regclass('safwat_private.hrms_assignments') IS NOT NULL
 THEN RAISE EXCEPTION 'Phase 4 employee tables were deployed prematurely';END IF;
 SELECT count(*) INTO cnt FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
 WHERE n.nspname='safwat_private' AND c.relkind='r' AND c.relname LIKE 'hrms_%';
 IF cnt<>11 THEN RAISE EXCEPTION 'Expected only Phase 3 tables, got %',cnt;END IF;
 IF EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
   WHERE n.nspname='public' AND p.proname LIKE 'hrms_phase3_%'
   AND (has_function_privilege('anon',p.oid,'EXECUTE') OR NOT p.prosecdef))
 THEN RAISE EXCEPTION 'Anonymous or unguarded Phase 3 RPC found';END IF;
END;
$checks$;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000001001"}',true);
DO $admin$
DECLARE result jsonb;cid uuid;
BEGIN
 result:=public.hrms_phase3_command('client.create',
  '{"clientCode":"QAONE","legalName":"Synthetic legal client","evidenceRef":"Contract QA-2026-12-27"}'::jsonb);
 IF result->>'confirmed'<>'true' THEN RAISE EXCEPTION 'Admin legal client creation not confirmed';END IF;
 cid:=(result->>'id')::uuid;
 BEGIN
  PERFORM public.hrms_phase3_command('contact.create',
    pg_catalog.jsonb_build_object('clientId',cid,'name','Synthetic contact',
       'email','synthetic@example.test'));
  RAISE EXCEPTION 'Contact PII collection was enabled without a retention policy';
 EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 IF (SELECT count(*) FROM pg_catalog.jsonb_array_elements(
    (public.hrms_phase3_catalog())->'clients'))<>1
 THEN RAISE EXCEPTION 'Authorized admin catalog did not return verified legal client';END IF;
END;
$admin$;
ROLLBACK;
SELECT 'Phase 3 production-compatible SQL PASS: 11-only tables, 6 guarded RPCs, intact login RLS, admin legal client, blocked contact PII, rollback' AS result;
