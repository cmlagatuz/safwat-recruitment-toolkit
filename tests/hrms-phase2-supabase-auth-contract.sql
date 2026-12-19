-- SAFWAT Phase 2: Actual Supabase Postgres role/JWT claim rehearsal (STAGING ONLY).
-- All email addresses use reserved .invalid and all IDs are fabricated.
-- No production data, login secrets, or live user tokens. Entire script ROLLBACKs.
-- This exercises database authorization under simulated signed-claim context,
-- but is NOT a substitute for an actual Auth-issued browser session.
BEGIN;
CREATE TABLE public.staff_profiles (
 user_id uuid PRIMARY KEY REFERENCES auth.users(id),
 email text NOT NULL,
 role text NOT NULL CHECK(role IN ('viewer','editor','admin','super_admin')),
 approval_status text NOT NULL,
 disabled boolean NOT NULL DEFAULT false,
 client_scopes text[]
);
ALTER TABLE public.staff_profiles ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.staff_profiles FROM PUBLIC, anon, authenticated;

-- Mirror the actual SAFWAT authorization contract with a synthetic email
-- replacing the one real-company owner address. No user_metadata role trust.
CREATE OR REPLACE FUNCTION safwat_private.authorized(operation text, requested_client text DEFAULT NULL)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $authz$
 SELECT exists(
   SELECT 1 FROM public.staff_profiles p
   JOIN auth.users u ON u.id=p.user_id
   WHERE p.user_id=(select auth.uid())
     AND u.email_confirmed_at IS NOT NULL
     AND lower(btrim(u.email))=lower(btrim(p.email))
     AND p.approval_status='approved' AND p.disabled=false
     AND (CASE operation
        WHEN 'read' THEN p.role IN ('viewer','editor','admin','super_admin')
        WHEN 'edit' THEN p.role IN ('editor','admin','super_admin')
        WHEN 'admin' THEN p.role IN ('admin','super_admin')
        WHEN 'super_admin' THEN p.role='super_admin'
           AND lower(btrim(u.email))='owner@safwat-hrms.test.invalid'
        ELSE false END)
     AND (requested_client IS NULL OR p.client_scopes IS NULL
       OR requested_client=ANY(p.client_scopes))
 );
$authz$;
REVOKE ALL ON FUNCTION safwat_private.authorized(text,text) FROM PUBLIC,anon;
GRANT USAGE ON SCHEMA safwat_private TO authenticated;
GRANT EXECUTE ON FUNCTION safwat_private.authorized(text,text) TO authenticated;

-- The existing entire-workspace writer must be unrestricted, unlike read access.
CREATE OR REPLACE FUNCTION safwat_private.hrms_test_can_save()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $authz$
 SELECT safwat_private.authorized('edit',NULL)
   AND EXISTS(SELECT 1 FROM public.staff_profiles p
      WHERE p.user_id=(select auth.uid()) AND p.client_scopes IS NULL);
$authz$;
REVOKE ALL ON FUNCTION safwat_private.hrms_test_can_save() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION safwat_private.hrms_test_can_save() TO authenticated;

-- Synthetic JWT/role fixture; the actual HRMS private tables stay inaccessible.
CREATE TABLE public.hrms_access_fixture(client text NOT NULL PRIMARY KEY, note text NOT NULL);
INSERT INTO public.hrms_access_fixture VALUES
 ('DEMO-A','synthetic'),('DEMO-B','synthetic');
ALTER TABLE public.hrms_access_fixture ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.hrms_access_fixture FROM PUBLIC, anon, authenticated;
GRANT SELECT,UPDATE(note) ON public.hrms_access_fixture TO authenticated;
CREATE POLICY hrms_test_select ON public.hrms_access_fixture FOR SELECT TO authenticated
 USING (safwat_private.authorized('read',client));
CREATE POLICY hrms_test_update ON public.hrms_access_fixture FOR UPDATE TO authenticated
 USING (safwat_private.hrms_test_can_save())
 WITH CHECK (safwat_private.hrms_test_can_save());

-- Synthetic auth users do not carry real email credentials or passwords.
INSERT INTO auth.users (id,aud,role,email,email_confirmed_at,raw_user_meta_data,raw_app_meta_data)
SELECT ('00000000-0000-4000-8000-00000000090' || gs.n)::uuid,
 'authenticated','authenticated',
 CASE gs.n WHEN 1 THEN 'owner@safwat-hrms.test.invalid'
 ELSE 'test-actor-'||gs.n::text||'@safwat-hrms.test.invalid' END,
 CASE WHEN gs.n=8 THEN NULL ELSE NOW() END,
 CASE WHEN gs.n=9 THEN '{"role":"super_admin"}'::jsonb ELSE '{}'::jsonb END,
 '{}'::jsonb
FROM generate_series(1,9) AS gs(n);

INSERT INTO public.staff_profiles(user_id,email,role,approval_status,disabled,client_scopes)
SELECT ('00000000-0000-4000-8000-00000000090'||gs.n)::uuid,
 CASE gs.n WHEN 1 THEN 'owner@safwat-hrms.test.invalid'
 ELSE 'test-actor-'||gs.n::text||'@safwat-hrms.test.invalid' END,
 CASE gs.n WHEN 1 THEN 'super_admin' WHEN 2 THEN 'admin'
 WHEN 3 THEN 'editor' WHEN 5 THEN 'viewer' WHEN 6 THEN 'viewer'
 WHEN 7 THEN 'editor' WHEN 8 THEN 'viewer' WHEN 9 THEN 'viewer'
 ELSE 'viewer' END,
 CASE gs.n WHEN 5 THEN 'pending' WHEN 6 THEN 'rejected' ELSE 'approved' END,
 gs.n=7,
 CASE WHEN gs.n IN(4,9) THEN ARRAY['DEMO-A']::text[]
      WHEN gs.n=3 THEN NULL::text[] ELSE NULL::text[] END
FROM generate_series(1,9) gs(n);
-- editor (3) unrestricted, viewer (4) scoped A, spoofing viewer (9) scoped A.

DO $verify$
DECLARE t record; visible_count integer; can_write boolean; is_admin boolean;
BEGIN
 IF has_table_privilege('anon','public.hrms_access_fixture','SELECT')
   THEN RAISE EXCEPTION 'Anonymous can access private fixture'; END IF;
 IF has_table_privilege('authenticated','safwat_private.hrms_employees','SELECT')
   OR has_table_privilege('authenticated','safwat_private.hrms_clients','SELECT')
   THEN RAISE EXCEPTION 'Private HRMS table permissions leaked'; END IF;
END;
$verify$;
SET LOCAL ROLE authenticated;
DO $verify$
DECLARE t record; visible_count integer; can_write boolean; is_admin boolean; is_super boolean;
BEGIN
 FOR t IN SELECT * FROM (VALUES
   (1,2,true,true,true),   -- verified owner
   (2,2,true,true,false),  -- admin
   (3,2,true,false,false), -- editor
   (4,1,false,false,false),-- scoped viewer A
   (5,0,false,false,false),-- pending
   (6,0,false,false,false),-- rejected
   (7,0,false,false,false),-- disabled editor
   (8,0,false,false,false),-- unconfirmed
   (9,1,false,false,false) -- self-reported super admin in user_metadata: ignored
 ) AS scenario(n,expected_visible,expected_can_write,expected_admin,expected_super) LOOP
  PERFORM set_config('request.jwt.claims',
     jsonb_build_object('sub','00000000-0000-4000-8000-00000000090'||t.n::text,
                        'role','authenticated')::text,true);
  SELECT count(*) INTO visible_count FROM public.hrms_access_fixture;
  SELECT safwat_private.hrms_test_can_save(),
         safwat_private.authorized('admin',NULL),
         safwat_private.authorized('super_admin',NULL)
    INTO can_write,is_admin,is_super;
  IF visible_count<>t.expected_visible OR can_write IS DISTINCT FROM t.expected_can_write
     OR is_admin IS DISTINCT FROM t.expected_admin OR is_super IS DISTINCT FROM t.expected_super THEN
   RAISE EXCEPTION 'Authorization contract failed for synthetic role %: visible %, save %, admin %, super %',
      t.n,visible_count,can_write,is_admin,is_super;
  END IF;
  IF t.n=4 AND (SELECT count(*) FROM public.hrms_access_fixture WHERE client='DEMO-B')<>0
   THEN RAISE EXCEPTION 'Client A viewer can see Client B'; END IF;
  IF t.n=3 AND NOT safwat_private.authorized('edit','DEMO-B')
   THEN RAISE EXCEPTION 'Approved unrestricted editor denied editing'; END IF;
 END LOOP;
 -- No authenticated JWT claims is not an approved person.
 PERFORM set_config('request.jwt.claims','{"role":"authenticated"}',true);
 IF (SELECT count(*) FROM public.hrms_access_fixture)<>0
   OR safwat_private.authorized('read',NULL) THEN
   RAISE EXCEPTION 'Authenticated SQL role without JWT user is permitted';END IF;
END;
$verify$;
ROLLBACK;
SELECT 'PASS: synthetic Supabase JWT role matrix 9 actors, RLS client isolation, no JWT/anon, ownership and rollback' AS staging_auth_contract;
