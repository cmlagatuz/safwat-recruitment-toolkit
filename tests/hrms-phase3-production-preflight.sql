-- Synthetic representation of existing production staff profiles. NOT for production.
-- This fixture specifically ensures the Phase 3 migration cannot revoke the
-- already-working authenticated self-profile SELECT access.
CREATE TABLE public.staff_profiles (
 user_id uuid PRIMARY KEY REFERENCES auth.users(id),
 email text NOT NULL,display_name text,role text NOT NULL,
 approval_status text NOT NULL DEFAULT 'pending',
 disabled boolean NOT NULL DEFAULT false,
 created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
 client_scopes text[]
);
ALTER TABLE public.staff_profiles ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.staff_profiles TO authenticated;
CREATE POLICY staff_self_read ON public.staff_profiles FOR SELECT TO authenticated
 USING (user_id=auth.uid());
INSERT INTO auth.users(id,email,email_confirmed_at) VALUES
 ('00000000-0000-4000-8000-000000001001','admin@synthetic.test',now()),
 ('00000000-0000-4000-8000-000000001002','viewer@synthetic.test',now());
INSERT INTO public.staff_profiles(user_id,email,role,approval_status,disabled,client_scopes) VALUES
 ('00000000-0000-4000-8000-000000001001','admin@synthetic.test','super_admin','approved',false,NULL),
 ('00000000-0000-4000-8000-000000001002','viewer@synthetic.test','viewer','approved',false,NULL);
