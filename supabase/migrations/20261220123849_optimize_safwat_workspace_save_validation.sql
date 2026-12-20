-- SAFWAT Phase 2: audited function-only write-performance optimization.
-- Applied to production Supabase as migration 20261220123849.
-- No table/schema/role/record modifications, no new RLS or EXECUTE grants.
-- Existing inner private CAS RPC continues enforcing all business invariants.
BEGIN;
DO $guard$
DECLARE original record;
BEGIN
 SELECT md5(pg_get_functiondef(p.oid)) body_hash,
        p.prosecdef elevated, p.proconfig config, p.proacl::text grants,
        pg_get_userbyid(p.proowner) owner_name
 INTO original FROM pg_proc p
 WHERE p.oid='public.safwat_workspace_save(bigint,jsonb)'::regprocedure;
 IF original.body_hash IS DISTINCT FROM '4406f4830207e55693d27882b2a4d077'
    OR original.elevated IS DISTINCT FROM false
    OR cardinality(original.config) <> 2
    OR original.config[1] IS DISTINCT FROM 'search_path=""'
    OR original.config[2] IS DISTINCT FROM 'statement_timeout=30s'
    OR original.grants IS DISTINCT FROM '{postgres=X/postgres,authenticated=X/postgres,service_role=X/postgres}'
    OR original.owner_name IS DISTINCT FROM 'postgres'
 THEN RAISE EXCEPTION 'Safwat save RPC contract has changed; abort optimization';
 END IF;
END;
$guard$;
CREATE OR REPLACE FUNCTION public.safwat_workspace_save(expected_revision bigint, incoming jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER
SET search_path TO ''
SET statement_timeout TO '30s'
AS $fn$
BEGIN
 IF incoming IS NULL OR jsonb_typeof(incoming->'recruitmentCases') <> 'array' THEN
  RAISE EXCEPTION 'Invalid recruitment cases data' USING ERRCODE='22023';
 END IF;
 -- The unchanged guarded inner function performs identity, history,
 -- no-deletion, role-scope and row-locked optimistic-concurrency checks.
 RETURN safwat_private.commit_full_workspace(expected_revision,incoming);
END;
$fn$;
DO $verify$
DECLARE actual record;
BEGIN
 SELECT p.prosecdef elevated,p.proconfig config,p.proacl::text grants,
        pg_get_userbyid(p.proowner) owner_name
 INTO actual FROM pg_proc p
 WHERE p.oid='public.safwat_workspace_save(bigint,jsonb)'::regprocedure;
 IF actual.elevated IS DISTINCT FROM false
    OR cardinality(actual.config) <> 2
    OR actual.config[1] IS DISTINCT FROM 'search_path=""'
    OR actual.config[2] IS DISTINCT FROM 'statement_timeout=30s'
    OR actual.grants IS DISTINCT FROM '{postgres=X/postgres,authenticated=X/postgres,service_role=X/postgres}'
    OR actual.owner_name IS DISTINCT FROM 'postgres'
 THEN RAISE EXCEPTION 'Safwat save security or timeout contract drifted';
 END IF;
END;
$verify$;
COMMIT;
