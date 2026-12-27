-- Disposable PostgreSQL test fixture only; no real company records.
-- Test roles already exist in the shared disposable Postgres 17 cluster.
-- This second database must not recreate cluster-wide roles.
CREATE SCHEMA IF NOT EXISTS safwat_private;
CREATE TABLE public.candidate_profiles (id uuid PRIMARY KEY);
CREATE TABLE public.recruitment_cases (row_no bigint PRIMARY KEY, candidate_profile_id uuid REFERENCES public.candidate_profiles(id));
-- Supabase public schema is exposed by default, even in a synthetic CI database.
ALTER TABLE public.candidate_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recruitment_cases ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.candidate_profiles,public.recruitment_cases FROM PUBLIC, anon, authenticated;

-- Synthetic Supabase Auth facade for disposable PostgreSQL CI only.
-- The live Supabase staging project has its real 'auth' schema; never apply
-- this bootstrap there or to production.
CREATE SCHEMA auth;
CREATE TABLE auth.users (
  id uuid PRIMARY KEY,
  aud varchar, role varchar, email varchar,
  email_confirmed_at timestamptz,
  raw_user_meta_data jsonb, raw_app_meta_data jsonb
);
CREATE FUNCTION auth.uid() RETURNS uuid
LANGUAGE sql STABLE AS $auth$
 SELECT NULLIF((NULLIF(current_setting('request.jwt.claims',true),'')::jsonb->>'sub'),'')::uuid;
$auth$;
GRANT USAGE ON SCHEMA auth TO authenticated;
GRANT EXECUTE ON FUNCTION auth.uid() TO authenticated;
