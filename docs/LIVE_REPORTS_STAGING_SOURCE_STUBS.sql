-- STAGING ONLY. Existing isolated HRMS staging has NO real business records.
-- Adds shape-compatible, empty stubs to run live-report source filters without
-- altering the production recruitment/visa tables or copying candidate data.
DO $body$
BEGIN
 IF (SELECT count(*) FROM public.recruitment_cases)<>0 OR
    (SELECT count(*) FROM auth.users)<>0 THEN
  RAISE EXCEPTION 'Refuse report staging stub on populated project';
 END IF;
END;$body$;
ALTER TABLE public.recruitment_cases
 ADD COLUMN IF NOT EXISTS case_id text,
 ADD COLUMN IF NOT EXISTS client text,
 ADD COLUMN IF NOT EXISTS data jsonb NOT NULL DEFAULT '{}'::jsonb;
CREATE TABLE IF NOT EXISTS public.visa_records(
 row_no bigint PRIMARY KEY, visa_id text, client text, linked_case_row_no bigint,
 data jsonb NOT NULL DEFAULT '{}'::jsonb
);
CREATE TABLE IF NOT EXISTS public.workspace_state(
 id smallint PRIMARY KEY, revision bigint NOT NULL, updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.visa_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workspace_state ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.visa_records,public.workspace_state FROM PUBLIC,anon,authenticated;
INSERT INTO public.workspace_state(id,revision) VALUES(1,0) ON CONFLICT DO NOTHING;
