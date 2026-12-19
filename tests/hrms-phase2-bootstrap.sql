-- Disposable PostgreSQL test fixture only; no real company records.
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE SCHEMA IF NOT EXISTS safwat_private;
CREATE TABLE public.candidate_profiles (id uuid PRIMARY KEY);
CREATE TABLE public.recruitment_cases (row_no bigint PRIMARY KEY, candidate_profile_id uuid REFERENCES public.candidate_profiles(id));
-- Supabase public schema is exposed by default, even in a synthetic CI database.
ALTER TABLE public.candidate_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recruitment_cases ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.candidate_profiles,public.recruitment_cases FROM PUBLIC, anon, authenticated;
