-- Disposable PostgreSQL only; NEVER apply this fixture to Supabase production.
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE service_role NOLOGIN BYPASSRLS;
CREATE SCHEMA auth;
CREATE TABLE auth.users(id uuid PRIMARY KEY,email text,email_confirmed_at timestamptz);
CREATE TABLE public.staff_profiles(user_id uuid PRIMARY KEY,email text,role text,approval_status text,
 disabled boolean,client_scopes text[]);
CREATE TABLE public.recruitment_cases(row_no bigint PRIMARY KEY,case_id text,client text,data jsonb);
CREATE TABLE public.visa_records(row_no bigint PRIMARY KEY,visa_id text,client text,
 linked_case_row_no bigint,data jsonb);
CREATE TABLE public.workspace_state(id smallint PRIMARY KEY,revision bigint,updated_at timestamptz);
CREATE SCHEMA extensions;
CREATE EXTENSION pgcrypto WITH SCHEMA extensions;
GRANT USAGE ON SCHEMA extensions TO service_role;
GRANT USAGE ON SCHEMA auth TO service_role;
-- Reproduce production's restricted Auth schema: the service role may use
-- Auth HTTP getUser(), but must NOT directly SELECT auth.users through SQL.
REVOKE ALL ON auth.users FROM service_role;
GRANT SELECT ON public.staff_profiles,public.recruitment_cases,
 public.visa_records,public.workspace_state TO service_role;
