-- Production-safe Phase 3 release candidate. Created from verified staging SQL without any production profile modification.
-- Zero business rows/backfills, zero staff role mutations, no Phase 4 employee tables.
-- Contact insertion is server-blocked until a separately approved retention policy is recorded.
-- This file must pass synthetic prod-profile privilege preservation and normal CI before release.
BEGIN;
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='90s';
DO $phase3_preflight$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_class WHERE oid='public.staff_profiles'::regclass)
  OR NOT has_table_privilege('authenticated','public.staff_profiles','SELECT')
 THEN RAISE EXCEPTION 'Staff profile read access unavailable; abort HRMS migration';END IF;
 IF (SELECT count(*) FROM information_schema.columns WHERE table_schema='public'
     AND table_name='staff_profiles' AND column_name IN
      ('user_id','email','role','approval_status','disabled','client_scopes'))<>6
 THEN RAISE EXCEPTION 'Production staff profile contract differs from tested schema';END IF;
 IF to_regclass('public.recruitment_cases') IS NULL
   OR to_regclass('public.candidate_profiles') IS NULL
 THEN RAISE EXCEPTION 'Core recruitment identity schema unavailable';END IF;
 IF EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
     WHERE n.nspname='safwat_private' AND c.relkind='r' AND c.relname LIKE 'hrms_%')
 THEN RAISE EXCEPTION 'Phase 3 HRMS tables already installed; do not reapply blindly';END IF;
END;
$phase3_preflight$;


-- Section 1: docs/HRMS_PHASE2_STAGING_SCHEMA.sql
-- SAFWAT HRMS — PHASE 2 EPHEMERAL STAGING SCHEMA, NOT A PRODUCTION MIGRATION.
-- Requires public.candidate_profiles(id uuid) and public.recruitment_cases(row_no bigint)
-- from the existing schema. CI creates minimum synthetic stubs for these relations.
-- Not applied to Supabase production; no live data inserted or backfilled.
-- Canonical client/project/person/assignment concerns are each owned once.

CREATE SCHEMA IF NOT EXISTS safwat_private;

CREATE TABLE safwat_private.hrms_clients (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_code text NOT NULL UNIQUE CHECK(client_code = upper(client_code) AND length(btrim(client_code)) BETWEEN 2 AND 32),
  legal_name text NOT NULL CHECK(length(btrim(legal_name)) > 0),
  status text NOT NULL DEFAULT 'active' CHECK(status IN ('active','inactive')),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Keep both raw source labels. Normalization proposes a match; only a reviewer
-- with recorded evidence can approve legal-client equivalence.
CREATE TABLE safwat_private.hrms_client_aliases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id uuid REFERENCES safwat_private.hrms_clients(id) ON DELETE RESTRICT,
  source text NOT NULL CHECK(source IN ('case','visa','manual')),
  legacy_label text NOT NULL CHECK(length(btrim(legacy_label)) > 0),
  normalized_label text NOT NULL CHECK(length(btrim(normalized_label)) > 0),
  review_status text NOT NULL DEFAULT 'pending'
    CHECK(review_status IN ('pending','approved','conflict','rejected')),
  evidence_ref text,
  reviewed_by uuid,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK(review_status <> 'approved' OR (client_id IS NOT NULL AND
    nullif(btrim(evidence_ref),'') IS NOT NULL AND reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL))
);
CREATE UNIQUE INDEX hrms_approved_alias_per_source
 ON safwat_private.hrms_client_aliases(source,normalized_label)
 WHERE review_status = 'approved';
CREATE INDEX hrms_aliases_client_id_idx ON safwat_private.hrms_client_aliases(client_id);

-- Branches/projects/sites are related location-like units with one owner, not
-- three overlapping directories. Parent must belong to the same client.
CREATE TABLE safwat_private.hrms_work_units (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id uuid NOT NULL REFERENCES safwat_private.hrms_clients(id) ON DELETE RESTRICT,
  parent_id uuid,
  kind text NOT NULL CHECK(kind IN ('branch','project','site')),
  unit_code text NOT NULL CHECK(length(btrim(unit_code)) > 0),
  display_name text NOT NULL CHECK(length(btrim(display_name)) > 0),
  status text NOT NULL DEFAULT 'active' CHECK(status IN ('active','inactive')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(client_id,unit_code),
  UNIQUE(id,client_id),
  FOREIGN KEY(parent_id,client_id) REFERENCES safwat_private.hrms_work_units(id,client_id) ON DELETE RESTRICT,
  CHECK(parent_id IS NULL OR parent_id <> id)
);
CREATE INDEX hrms_work_units_client_idx ON safwat_private.hrms_work_units(client_id);

CREATE TABLE safwat_private.hrms_manpower_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_number text NOT NULL UNIQUE CHECK(length(btrim(request_number)) > 0),
  client_id uuid NOT NULL REFERENCES safwat_private.hrms_clients(id) ON DELETE RESTRICT,
  work_unit_id uuid,
  requested_on date NOT NULL,
  status text NOT NULL DEFAULT 'draft'
    CHECK(status IN ('draft','submitted','approved','cancelled','fulfilled')),
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY(work_unit_id,client_id) REFERENCES safwat_private.hrms_work_units(id,client_id) ON DELETE RESTRICT,
  UNIQUE(id,client_id)
);
CREATE INDEX hrms_requests_client_idx ON safwat_private.hrms_manpower_requests(client_id);

CREATE TABLE safwat_private.hrms_manpower_request_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL REFERENCES safwat_private.hrms_manpower_requests(id) ON DELETE RESTRICT,
  position_title text NOT NULL CHECK(length(btrim(position_title)) > 0),
  nationality_requirement text,
  quantity integer NOT NULL CHECK(quantity > 0),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX hrms_request_lines_parent_idx ON safwat_private.hrms_manpower_request_lines(request_id);

-- Workforce employee/assignment tables are Phase 4 and intentionally excluded from this Phase 3 production migration.
-- Zero default browser access. All HRMS tables have defense-in-depth RLS;
-- separate, minimized RPC and verified grants are prerequisites to any launch.
ALTER TABLE safwat_private.hrms_clients ENABLE ROW LEVEL SECURITY;
ALTER TABLE safwat_private.hrms_client_aliases ENABLE ROW LEVEL SECURITY;
ALTER TABLE safwat_private.hrms_work_units ENABLE ROW LEVEL SECURITY;
ALTER TABLE safwat_private.hrms_manpower_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE safwat_private.hrms_manpower_request_lines ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE safwat_private.hrms_clients,
 safwat_private.hrms_client_aliases,
 safwat_private.hrms_work_units,
 safwat_private.hrms_manpower_requests,
 safwat_private.hrms_manpower_request_lines
 FROM PUBLIC, anon, authenticated;


-- Section 2: docs/HRMS_PHASE3_STAGING_EXTENSION.sql
-- SAFWAT HRMS Phase 3 — STAGING EXTENSION (NOT PRODUCTION RELEASE)
-- Apply only after HRMS_PHASE2_STAGING_SCHEMA.sql in isolated synthetic staging.
-- One canonical client / work-unit / manpower-request master; no duplicate
-- recruitment cases, visa data, candidate profiles or employee records.
-- Browser roles remain default-deny until separately approved scoped RPCs.

CREATE TABLE safwat_private.hrms_client_contacts (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 client_id uuid NOT NULL REFERENCES safwat_private.hrms_clients(id) ON DELETE RESTRICT,
 contact_name text NOT NULL CHECK (length(btrim(contact_name)) BETWEEN 1 AND 180),
 job_title text,
 email text CHECK (email IS NULL OR (length(email)<=240 AND position('@' in email)>1)),
 phone text CHECK (phone IS NULL OR length(btrim(phone)) BETWEEN 6 AND 60),
 status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive')),
 created_at timestamptz NOT NULL DEFAULT now(),
 CHECK (nullif(btrim(coalesce(email,'')),'') IS NOT NULL OR phone IS NOT NULL)
);
CREATE INDEX hrms_contacts_client_idx ON safwat_private.hrms_client_contacts(client_id);

CREATE TABLE safwat_private.hrms_recruitment_agencies (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 agency_code text NOT NULL UNIQUE CHECK (agency_code=upper(agency_code) AND length(btrim(agency_code)) BETWEEN 2 AND 32),
 legal_name text NOT NULL CHECK (length(btrim(legal_name))>0),
 country text NOT NULL CHECK (length(btrim(country))>0),
 status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive')),
 created_at timestamptz NOT NULL DEFAULT now()
);

-- Sourcing references the existing request line and existing process row ID.
-- No duplicate candidate/passport/client columns. A process can only be linked
-- after explicit case-source alias approval and evidence; no fuzzy mapping.
CREATE TABLE safwat_private.hrms_sourcing_events (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 request_line_id uuid NOT NULL REFERENCES safwat_private.hrms_manpower_request_lines(id) ON DELETE RESTRICT,
 agency_id uuid REFERENCES safwat_private.hrms_recruitment_agencies(id) ON DELETE RESTRICT,
 case_row_no bigint REFERENCES public.recruitment_cases(row_no) ON DELETE RESTRICT,
 client_mapping_evidence_ref text,
 status text NOT NULL DEFAULT 'proposed'
   CHECK(status IN ('proposed','verified','rejected')),
 created_at timestamptz NOT NULL DEFAULT now(),
 created_by uuid,
 CHECK (case_row_no IS NULL OR nullif(btrim(coalesce(client_mapping_evidence_ref,'')),'') IS NOT NULL),
 CHECK (status<>'verified' OR case_row_no IS NOT NULL)
);
CREATE UNIQUE INDEX hrms_sourcing_line_case_unique
 ON safwat_private.hrms_sourcing_events(request_line_id,case_row_no)
 WHERE case_row_no IS NOT NULL;
CREATE INDEX hrms_sourcing_agency_idx ON safwat_private.hrms_sourcing_events(agency_id) WHERE agency_id IS NOT NULL;

CREATE FUNCTION safwat_private.hrms_phase3_guard_sourcing()
RETURNS trigger LANGUAGE plpgsql SET search_path TO '' AS $body$
DECLARE req_client uuid;
DECLARE legacy_client text;
BEGIN
 IF TG_OP='UPDATE' AND
  (NEW.request_line_id IS DISTINCT FROM OLD.request_line_id OR
   NEW.case_row_no IS DISTINCT FROM OLD.case_row_no OR
   NEW.agency_id IS DISTINCT FROM OLD.agency_id OR
   NEW.client_mapping_evidence_ref IS DISTINCT FROM OLD.client_mapping_evidence_ref)
 THEN RAISE EXCEPTION 'Sourcing identity is immutable; create a new sourced episode' USING ERRCODE='23514'; END IF;
 SELECT r.client_id INTO req_client
 FROM safwat_private.hrms_manpower_request_lines l
 JOIN safwat_private.hrms_manpower_requests r ON r.id=l.request_id
 WHERE l.id=NEW.request_line_id;
 IF req_client IS NULL THEN RAISE EXCEPTION 'Unknown requisition' USING ERRCODE='23503'; END IF;
 IF NEW.agency_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM safwat_private.hrms_recruitment_agencies a
    WHERE a.id=NEW.agency_id AND a.status='active'
 ) THEN RAISE EXCEPTION 'Sourcing agency must be active' USING ERRCODE='23514'; END IF;
 IF NEW.case_row_no IS NOT NULL THEN
   -- to_jsonb handles the minimal synthetic CI case row without a data column:
   -- such a stub has no reviewed client and MUST be denied.
   SELECT pg_catalog.to_jsonb(c)->'data'->>'client' INTO legacy_client
   FROM public.recruitment_cases c WHERE c.row_no=NEW.case_row_no;
   IF legacy_client IS NULL OR NOT EXISTS (
      SELECT 1 FROM safwat_private.hrms_client_aliases a
      WHERE a.source='case' AND a.review_status='approved'
       AND a.client_id=req_client
       AND a.normalized_label=pg_catalog.lower(pg_catalog.btrim(
            pg_catalog.regexp_replace(legacy_client,E'\\s+',' ','g')))
       AND a.evidence_ref=NEW.client_mapping_evidence_ref
   ) THEN
    RAISE EXCEPTION 'Case and requisition need approved same-client alias evidence'
      USING ERRCODE='23514';
   END IF;
 END IF;
 RETURN NEW;
END;
$body$;
CREATE TRIGGER hrms_sourcing_client_guard BEFORE INSERT OR UPDATE
 ON safwat_private.hrms_sourcing_events
 FOR EACH ROW EXECUTE FUNCTION safwat_private.hrms_phase3_guard_sourcing();

-- Interviews reference an approved sourcing event, not a second independently
-- editable candidate/requisition/client association.
CREATE TABLE safwat_private.hrms_interviews (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 sourcing_event_id uuid NOT NULL REFERENCES safwat_private.hrms_sourcing_events(id) ON DELETE RESTRICT,
 starts_at timestamptz NOT NULL,
 duration_minutes integer NOT NULL CHECK (duration_minutes BETWEEN 10 AND 240),
 status text NOT NULL DEFAULT 'scheduled'
   CHECK(status IN ('scheduled','completed','cancelled','no_show')),
 created_at timestamptz NOT NULL DEFAULT now(),
 created_by uuid,
 UNIQUE(sourcing_event_id,starts_at)
);
CREATE INDEX hrms_interviews_start_idx ON safwat_private.hrms_interviews(starts_at);

CREATE FUNCTION safwat_private.hrms_phase3_guard_interview()
RETURNS trigger LANGUAGE plpgsql SET search_path TO '' AS $body$
BEGIN
 IF NOT EXISTS (
  SELECT 1 FROM safwat_private.hrms_sourcing_events s
  WHERE s.id=NEW.sourcing_event_id
  AND s.case_row_no IS NOT NULL AND s.status='verified'
 ) THEN RAISE EXCEPTION 'Interview needs a verified same-client sourcing link' USING ERRCODE='23514'; END IF;
 IF TG_OP='UPDATE' AND (NEW.sourcing_event_id IS DISTINCT FROM OLD.sourcing_event_id)
 THEN RAISE EXCEPTION 'Interview source cannot be reassigned' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END;
$body$;
CREATE TRIGGER hrms_interview_sourcing_guard BEFORE INSERT OR UPDATE
 ON safwat_private.hrms_interviews
 FOR EACH ROW EXECUTE FUNCTION safwat_private.hrms_phase3_guard_interview();

-- Separate, append-only request status/approval history (not another request
-- master). Server-authorized RPC will set verified recorded_by in Phase 3 UAT.
CREATE TABLE safwat_private.hrms_request_status_events (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 request_id uuid NOT NULL REFERENCES safwat_private.hrms_manpower_requests(id) ON DELETE RESTRICT,
 from_status text NOT NULL CHECK (from_status IN ('draft','submitted','approved','cancelled','fulfilled')),
 to_status text NOT NULL CHECK (to_status IN ('draft','submitted','approved','cancelled','fulfilled')),
 evidence_ref text,
 recorded_by uuid NOT NULL,
 recorded_at timestamptz NOT NULL DEFAULT now(),
 CHECK (from_status<>to_status),
 CHECK (to_status NOT IN ('approved','fulfilled') OR nullif(btrim(coalesce(evidence_ref,'')),'') IS NOT NULL)
);
CREATE INDEX hrms_request_events_history_idx ON safwat_private.hrms_request_status_events(request_id,recorded_at);
CREATE FUNCTION safwat_private.hrms_phase3_immutable_events()
RETURNS trigger LANGUAGE plpgsql SET search_path TO '' AS $body$
BEGIN
 RAISE EXCEPTION 'Historical events cannot be updated or deleted' USING ERRCODE='23514';
END;
$body$;
CREATE TRIGGER hrms_request_history_immutable BEFORE UPDATE OR DELETE
 ON safwat_private.hrms_request_status_events
 FOR EACH ROW EXECUTE FUNCTION safwat_private.hrms_phase3_immutable_events();

REVOKE ALL ON FUNCTION safwat_private.hrms_phase3_guard_sourcing() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION safwat_private.hrms_phase3_guard_interview() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION safwat_private.hrms_phase3_immutable_events() FROM PUBLIC,anon,authenticated;

ALTER TABLE safwat_private.hrms_client_contacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE safwat_private.hrms_recruitment_agencies ENABLE ROW LEVEL SECURITY;
ALTER TABLE safwat_private.hrms_sourcing_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE safwat_private.hrms_interviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE safwat_private.hrms_request_status_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE
 safwat_private.hrms_client_contacts,
 safwat_private.hrms_recruitment_agencies,
 safwat_private.hrms_sourcing_events,
 safwat_private.hrms_interviews,
 safwat_private.hrms_request_status_events
 FROM PUBLIC,anon,authenticated;


-- Section 3: docs/HRMS_PHASE3_AUTHENTICATED_API_STAGING.sql
-- SAFWAT HRMS Phase 3, authenticated admin-only API (staging / draft only).
-- Direct private-table Data API grants remain REVOKED.
-- Upgrade to scoped editor workflow only after reviewed UUID/client-scope mapping.

-- Reuse production public.staff_profiles unmodified. Its existing RLS and authenticated self-read grant are essential to staff login.
CREATE FUNCTION safwat_private.hrms_phase3_verified_admin()
RETURNS uuid LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $actor$
DECLARE who uuid;
BEGIN
 who:=auth.uid();
 IF who IS NULL OR NOT EXISTS (
  SELECT 1 FROM public.staff_profiles p
  JOIN auth.users a ON a.id=p.user_id
  WHERE p.user_id=who AND p.approval_status='approved' AND p.disabled=false
   AND p.role IN ('admin','super_admin') AND p.client_scopes IS NULL
   AND a.email_confirmed_at IS NOT NULL
   AND pg_catalog.lower(pg_catalog.btrim(a.email))=
       pg_catalog.lower(pg_catalog.btrim(p.email))
 ) THEN
  RAISE EXCEPTION 'Approved unrestricted verified administrator required'
    USING ERRCODE='42501';
 END IF;
 RETURN who;
END;
$actor$;
REVOKE ALL ON FUNCTION safwat_private.hrms_phase3_verified_admin()
 FROM PUBLIC,anon,authenticated;

-- Catalog is intentionally admin-only until canonical clients & client-scopes
-- are verified. Untrusted clients receive no access, not a global HRMS list.
CREATE FUNCTION public.hrms_phase3_catalog()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $catalog$
BEGIN
 PERFORM safwat_private.hrms_phase3_verified_admin();
 RETURN pg_catalog.jsonb_build_object(
  'clients',(SELECT COALESCE(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(t) ORDER BY t.client_code),'[]'::jsonb)
    FROM safwat_private.hrms_clients t),
  'aliases',(SELECT COALESCE(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(t) ORDER BY t.created_at),'[]'::jsonb)
    FROM safwat_private.hrms_client_aliases t),
  'contacts',(SELECT COALESCE(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(t) ORDER BY t.created_at),'[]'::jsonb)
    FROM safwat_private.hrms_client_contacts t),
  'workUnits',(SELECT COALESCE(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(t) ORDER BY t.created_at),'[]'::jsonb)
    FROM safwat_private.hrms_work_units t),
  'requests',(SELECT COALESCE(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(t) ORDER BY t.created_at),'[]'::jsonb)
    FROM safwat_private.hrms_manpower_requests t),
  'requestLines',(SELECT COALESCE(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(t) ORDER BY t.created_at),'[]'::jsonb)
    FROM safwat_private.hrms_manpower_request_lines t),
  'agencies',(SELECT COALESCE(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(t) ORDER BY t.created_at),'[]'::jsonb)
    FROM safwat_private.hrms_recruitment_agencies t),
  'sourcing',(SELECT COALESCE(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(t) ORDER BY t.created_at),'[]'::jsonb)
    FROM safwat_private.hrms_sourcing_events t),
  'interviews',(SELECT COALESCE(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(t) ORDER BY t.created_at),'[]'::jsonb)
    FROM safwat_private.hrms_interviews t),
  'requestHistory',(SELECT COALESCE(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(t) ORDER BY t.recorded_at),'[]'::jsonb)
    FROM safwat_private.hrms_request_status_events t)
 );
END;
$catalog$;

-- A single transaction-backed command per explicit user action. Never use
-- legacy whole-workspace saves for Phase 3 records.
CREATE FUNCTION public.hrms_phase3_command(p_entity text,p_data jsonb)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path TO '' AS $cmd$
DECLARE actor uuid; rec_id uuid; req_id uuid; cid uuid; line_id uuid;
       prior text; target text; evidence text; amount integer;
BEGIN
 actor:=safwat_private.hrms_phase3_verified_admin();
 IF p_data IS NULL OR pg_catalog.jsonb_typeof(p_data)<>'object'
    OR pg_catalog.pg_column_size(p_data)>50000
 THEN RAISE EXCEPTION 'Invalid Phase 3 request payload' USING ERRCODE='22023';END IF;
 evidence:=NULLIF(pg_catalog.btrim(p_data->>'evidenceRef'),'');
 CASE p_entity
 WHEN 'client.create' THEN
  IF evidence IS NULL OR pg_catalog.length(evidence)>250
     OR NULLIF(pg_catalog.btrim(p_data->>'legalName'),'') IS NULL
     OR (p_data->>'clientCode') !~ '^[A-Z0-9][A-Z0-9-]{1,31}$'
  THEN RAISE EXCEPTION 'Verified legal client name, code and evidence required' USING ERRCODE='22023';END IF;
  INSERT INTO safwat_private.hrms_clients(client_code,legal_name)
    VALUES(p_data->>'clientCode',pg_catalog.btrim(p_data->>'legalName'))
    RETURNING id INTO rec_id;
  -- No fabricated implicit alias; admin must approve each source alias separately.
 WHEN 'alias.review' THEN
  target:=p_data->>'reviewStatus';
  IF target NOT IN ('pending','approved','conflict','rejected')
    OR (p_data->>'source') NOT IN ('case','visa','manual')
    OR NULLIF(pg_catalog.btrim(p_data->>'legacyLabel'),'') IS NULL
  THEN RAISE EXCEPTION 'Invalid source, alias or review decision' USING ERRCODE='22023';END IF;
  cid:=NULLIF(p_data->>'clientId','')::uuid;
  IF target='approved' AND (cid IS NULL OR evidence IS NULL)
  THEN RAISE EXCEPTION 'Approved alias needs client and evidence' USING ERRCODE='23514';END IF;
  -- Accept only explicit reviewed mapping; never infer identity from spelling.
  INSERT INTO safwat_private.hrms_client_aliases(
    client_id,source,legacy_label,normalized_label,review_status,
    evidence_ref,reviewed_by,reviewed_at)
  VALUES(cid,p_data->>'source',pg_catalog.btrim(p_data->>'legacyLabel'),
    pg_catalog.lower(pg_catalog.btrim(
       pg_catalog.regexp_replace(p_data->>'legacyLabel',E'\\s+',' ','g'))),
    target,evidence,actor,pg_catalog.now()) RETURNING id INTO rec_id;
 WHEN 'workUnit.create' THEN
  cid:=(p_data->>'clientId')::uuid;
  IF NOT EXISTS(SELECT 1 FROM safwat_private.hrms_clients
      WHERE id=cid AND status='active')
     OR NULLIF(pg_catalog.btrim(p_data->>'displayName'),'') IS NULL
     OR NULLIF(pg_catalog.btrim(p_data->>'unitCode'),'') IS NULL
     OR (p_data->>'kind') NOT IN ('branch','project','site')
  THEN RAISE EXCEPTION 'Verified client, work-unit code and valid kind required' USING ERRCODE='23514';END IF;
  INSERT INTO safwat_private.hrms_work_units
   (client_id,parent_id,kind,unit_code,display_name)
  VALUES(cid,NULLIF(p_data->>'parentId','')::uuid,p_data->>'kind',
   p_data->>'unitCode',p_data->>'displayName') RETURNING id INTO rec_id;
 WHEN 'contact.create' THEN
  cid:=(p_data->>'clientId')::uuid;
  IF NULLIF(pg_catalog.btrim(p_data->>'name'),'') IS NULL
    OR (NULLIF(pg_catalog.btrim(p_data->>'email'),'') IS NULL
         AND NULLIF(pg_catalog.btrim(p_data->>'phone'),'') IS NULL)
  THEN RAISE EXCEPTION 'Contact name and method required' USING ERRCODE='22023';END IF;
  INSERT INTO safwat_private.hrms_client_contacts
  (client_id,contact_name,job_title,email,phone)
  VALUES(cid,p_data->>'name',NULLIF(p_data->>'jobTitle',''),
   NULLIF(p_data->>'email',''),NULLIF(p_data->>'phone',''))
  RETURNING id INTO rec_id;
 WHEN 'agency.create' THEN
  IF (p_data->>'agencyCode') !~ '^[A-Z0-9][A-Z0-9-]{1,31}$'
   OR NULLIF(pg_catalog.btrim(p_data->>'legalName'),'') IS NULL
   OR NULLIF(pg_catalog.btrim(p_data->>'country'),'') IS NULL
  THEN RAISE EXCEPTION 'Agency code, legal name and country required' USING ERRCODE='22023'; END IF;
  INSERT INTO safwat_private.hrms_recruitment_agencies
   (agency_code,legal_name,country)
  VALUES(p_data->>'agencyCode',p_data->>'legalName',p_data->>'country')
  RETURNING id INTO rec_id;
 WHEN 'request.create' THEN
  cid:=(p_data->>'clientId')::uuid;
  IF NOT EXISTS(SELECT 1 FROM safwat_private.hrms_clients WHERE id=cid AND status='active')
    OR (p_data->>'requestNumber') !~ '^[A-Z0-9][A-Z0-9-]{1,31}$'
  THEN RAISE EXCEPTION 'Active reviewed client and request reference required' USING ERRCODE='23514';END IF;
  INSERT INTO safwat_private.hrms_manpower_requests
   (request_number,client_id,work_unit_id,requested_on)
  VALUES(p_data->>'requestNumber',cid,
   NULLIF(p_data->>'workUnitId','')::uuid,(p_data->>'requestedOn')::date)
  RETURNING id INTO rec_id;
 WHEN 'line.create' THEN
  req_id:=(p_data->>'requestId')::uuid;
  amount:=(p_data->>'quantity')::integer;
  IF NOT EXISTS(SELECT 1 FROM safwat_private.hrms_manpower_requests WHERE id=req_id AND status='draft')
      OR NULLIF(pg_catalog.btrim(p_data->>'positionTitle'),'') IS NULL OR amount<1
  THEN RAISE EXCEPTION 'Draft request, position and positive quantity required' USING ERRCODE='23514';END IF;
  INSERT INTO safwat_private.hrms_manpower_request_lines
   (request_id,position_title,nationality_requirement,quantity)
  VALUES(req_id,p_data->>'positionTitle',NULLIF(p_data->>'nationalityRequirement',''),amount)
  RETURNING id INTO rec_id;
 WHEN 'request.transition' THEN
  req_id:=(p_data->>'requestId')::uuid;
  target:=p_data->>'to';
  SELECT status INTO prior FROM safwat_private.hrms_manpower_requests WHERE id=req_id FOR UPDATE;
  IF prior IS NULL OR
   NOT ((prior='draft' AND target IN ('submitted','cancelled'))
    OR (prior='submitted' AND target IN ('draft','approved','cancelled'))
    OR (prior='approved' AND target IN ('fulfilled','cancelled')))
  THEN RAISE EXCEPTION 'Invalid or stale manpower request transition' USING ERRCODE='23514';END IF;
  IF target IN ('approved','fulfilled') AND evidence IS NULL
  THEN RAISE EXCEPTION 'Approval/fulfillment requires evidence' USING ERRCODE='23514';END IF;
  IF target='submitted' AND NOT EXISTS
    (SELECT 1 FROM safwat_private.hrms_manpower_request_lines WHERE request_id=req_id)
  THEN RAISE EXCEPTION 'Add position lines before submission' USING ERRCODE='23514';END IF;
  -- Fulfillment MUST be separately verified against actual Phase 4 active
  -- assignments, not a client-provided count or recruitment stage/date.
  IF target='fulfilled'
  THEN RAISE EXCEPTION 'Fulfillment requires later verified employee assignments' USING ERRCODE='23514';END IF;
  UPDATE safwat_private.hrms_manpower_requests SET status=target WHERE id=req_id;
  INSERT INTO safwat_private.hrms_request_status_events
  (request_id,from_status,to_status,evidence_ref,recorded_by)
  VALUES(req_id,prior,target,evidence,actor) RETURNING id INTO rec_id;
 WHEN 'sourcing.create' THEN
  line_id:=(p_data->>'requestLineId')::uuid;
  IF NOT EXISTS (SELECT 1 FROM safwat_private.hrms_manpower_request_lines WHERE id=line_id)
  THEN RAISE EXCEPTION 'Existing requisition line required' USING ERRCODE='23503';END IF;
  INSERT INTO safwat_private.hrms_sourcing_events
   (request_line_id,agency_id,case_row_no,client_mapping_evidence_ref,status,created_by)
  VALUES(line_id,NULLIF(p_data->>'agencyId','')::uuid,
    NULLIF(p_data->>'caseRowNo','')::bigint,evidence,
    COALESCE(p_data->>'status','proposed'),actor)
  RETURNING id INTO rec_id;
 WHEN 'interview.create' THEN
  IF (p_data->>'durationMinutes')::integer NOT BETWEEN 10 AND 240
  THEN RAISE EXCEPTION 'Interview duration invalid' USING ERRCODE='23514';END IF;
  INSERT INTO safwat_private.hrms_interviews
   (sourcing_event_id,starts_at,duration_minutes,created_by)
  VALUES((p_data->>'sourcingEventId')::uuid,
    (p_data->>'startsAt')::timestamptz,
    (p_data->>'durationMinutes')::integer,actor)
  RETURNING id INTO rec_id;
 ELSE
  RAISE EXCEPTION 'Unsupported Phase 3 operation' USING ERRCODE='22023';
 END CASE;
 RETURN pg_catalog.jsonb_build_object('id',rec_id,'entity',p_entity,'confirmed',true);
END;
$cmd$;

-- Do not grant direct table access or permit public/anonymous RPC execution.
REVOKE ALL ON FUNCTION public.hrms_phase3_catalog() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.hrms_phase3_command(text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.hrms_phase3_catalog() TO authenticated;
GRANT EXECUTE ON FUNCTION public.hrms_phase3_command(text,jsonb) TO authenticated;


-- Section 4: docs/HRMS_PHASE3_CLIENT_EVIDENCE_STAGING.sql
-- Phase 3 staging additive verified-client evidence patch.
-- Existing Phase 3 synthetic staging contains zero clients. This migration
-- does not modify any recruitment cases, applicants, visas or old client names.
ALTER TABLE safwat_private.hrms_clients
 ADD COLUMN verification_evidence_ref text NOT NULL
   CHECK(length(pg_catalog.btrim(verification_evidence_ref)) BETWEEN 1 AND 250),
 ADD COLUMN verified_by uuid NOT NULL,
 ADD COLUMN verified_at timestamptz NOT NULL DEFAULT pg_catalog.now();
CREATE OR REPLACE FUNCTION public.hrms_phase3_command(p_entity text,p_data jsonb)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path TO '' AS $cmd$
DECLARE actor uuid; rec_id uuid; req_id uuid; cid uuid; line_id uuid;
       prior text; target text; evidence text; amount integer;
BEGIN
 actor:=safwat_private.hrms_phase3_verified_admin();
 IF p_data IS NULL OR pg_catalog.jsonb_typeof(p_data)<>'object'
    OR pg_catalog.pg_column_size(p_data)>50000
 THEN RAISE EXCEPTION 'Invalid Phase 3 request payload' USING ERRCODE='22023';END IF;
 evidence:=NULLIF(pg_catalog.btrim(p_data->>'evidenceRef'),'');
 CASE p_entity
 WHEN 'client.create' THEN
  IF evidence IS NULL OR pg_catalog.length(evidence)>250
     OR NULLIF(pg_catalog.btrim(p_data->>'legalName'),'') IS NULL
     OR (p_data->>'clientCode') !~ '^[A-Z0-9][A-Z0-9-]{1,31}$'
  THEN RAISE EXCEPTION 'Verified legal client name, code and evidence required' USING ERRCODE='22023';END IF;
  INSERT INTO safwat_private.hrms_clients(client_code,legal_name,verification_evidence_ref,verified_by,verified_at)
    VALUES(p_data->>'clientCode',pg_catalog.btrim(p_data->>'legalName'),evidence,actor,pg_catalog.now())
    RETURNING id INTO rec_id;
  -- No fabricated implicit alias; admin must approve each source alias separately.
 WHEN 'alias.review' THEN
  target:=p_data->>'reviewStatus';
  IF target NOT IN ('pending','approved','conflict','rejected')
    OR (p_data->>'source') NOT IN ('case','visa','manual')
    OR NULLIF(pg_catalog.btrim(p_data->>'legacyLabel'),'') IS NULL
  THEN RAISE EXCEPTION 'Invalid source, alias or review decision' USING ERRCODE='22023';END IF;
  cid:=NULLIF(p_data->>'clientId','')::uuid;
  IF target='approved' AND (cid IS NULL OR evidence IS NULL)
  THEN RAISE EXCEPTION 'Approved alias needs client and evidence' USING ERRCODE='23514';END IF;
  -- Accept only explicit reviewed mapping; never infer identity from spelling.
  INSERT INTO safwat_private.hrms_client_aliases(
    client_id,source,legacy_label,normalized_label,review_status,
    evidence_ref,reviewed_by,reviewed_at)
  VALUES(cid,p_data->>'source',pg_catalog.btrim(p_data->>'legacyLabel'),
    pg_catalog.lower(pg_catalog.btrim(
       pg_catalog.regexp_replace(p_data->>'legacyLabel',E'\\s+',' ','g'))),
    target,evidence,actor,pg_catalog.now()) RETURNING id INTO rec_id;
 WHEN 'workUnit.create' THEN
  cid:=(p_data->>'clientId')::uuid;
  IF NOT EXISTS(SELECT 1 FROM safwat_private.hrms_clients
      WHERE id=cid AND status='active')
     OR NULLIF(pg_catalog.btrim(p_data->>'displayName'),'') IS NULL
     OR NULLIF(pg_catalog.btrim(p_data->>'unitCode'),'') IS NULL
     OR (p_data->>'kind') NOT IN ('branch','project','site')
  THEN RAISE EXCEPTION 'Verified client, work-unit code and valid kind required' USING ERRCODE='23514';END IF;
  INSERT INTO safwat_private.hrms_work_units
   (client_id,parent_id,kind,unit_code,display_name)
  VALUES(cid,NULLIF(p_data->>'parentId','')::uuid,p_data->>'kind',
   p_data->>'unitCode',p_data->>'displayName') RETURNING id INTO rec_id;
 WHEN 'contact.create' THEN
  cid:=(p_data->>'clientId')::uuid;
  IF NULLIF(pg_catalog.btrim(p_data->>'name'),'') IS NULL
    OR (NULLIF(pg_catalog.btrim(p_data->>'email'),'') IS NULL
         AND NULLIF(pg_catalog.btrim(p_data->>'phone'),'') IS NULL)
  THEN RAISE EXCEPTION 'Contact name and method required' USING ERRCODE='22023';END IF;
  INSERT INTO safwat_private.hrms_client_contacts
  (client_id,contact_name,job_title,email,phone)
  VALUES(cid,p_data->>'name',NULLIF(p_data->>'jobTitle',''),
   NULLIF(p_data->>'email',''),NULLIF(p_data->>'phone',''))
  RETURNING id INTO rec_id;
 WHEN 'agency.create' THEN
  IF (p_data->>'agencyCode') !~ '^[A-Z0-9][A-Z0-9-]{1,31}$'
   OR NULLIF(pg_catalog.btrim(p_data->>'legalName'),'') IS NULL
   OR NULLIF(pg_catalog.btrim(p_data->>'country'),'') IS NULL
  THEN RAISE EXCEPTION 'Agency code, legal name and country required' USING ERRCODE='22023'; END IF;
  INSERT INTO safwat_private.hrms_recruitment_agencies
   (agency_code,legal_name,country)
  VALUES(p_data->>'agencyCode',p_data->>'legalName',p_data->>'country')
  RETURNING id INTO rec_id;
 WHEN 'request.create' THEN
  cid:=(p_data->>'clientId')::uuid;
  IF NOT EXISTS(SELECT 1 FROM safwat_private.hrms_clients WHERE id=cid AND status='active')
    OR (p_data->>'requestNumber') !~ '^[A-Z0-9][A-Z0-9-]{1,31}$'
  THEN RAISE EXCEPTION 'Active reviewed client and request reference required' USING ERRCODE='23514';END IF;
  INSERT INTO safwat_private.hrms_manpower_requests
   (request_number,client_id,work_unit_id,requested_on)
  VALUES(p_data->>'requestNumber',cid,
   NULLIF(p_data->>'workUnitId','')::uuid,(p_data->>'requestedOn')::date)
  RETURNING id INTO rec_id;
 WHEN 'line.create' THEN
  req_id:=(p_data->>'requestId')::uuid;
  amount:=(p_data->>'quantity')::integer;
  IF NOT EXISTS(SELECT 1 FROM safwat_private.hrms_manpower_requests WHERE id=req_id AND status='draft')
      OR NULLIF(pg_catalog.btrim(p_data->>'positionTitle'),'') IS NULL OR amount<1
  THEN RAISE EXCEPTION 'Draft request, position and positive quantity required' USING ERRCODE='23514';END IF;
  INSERT INTO safwat_private.hrms_manpower_request_lines
   (request_id,position_title,nationality_requirement,quantity)
  VALUES(req_id,p_data->>'positionTitle',NULLIF(p_data->>'nationalityRequirement',''),amount)
  RETURNING id INTO rec_id;
 WHEN 'request.transition' THEN
  req_id:=(p_data->>'requestId')::uuid;
  target:=p_data->>'to';
  SELECT status INTO prior FROM safwat_private.hrms_manpower_requests WHERE id=req_id FOR UPDATE;
  IF prior IS NULL OR
   NOT ((prior='draft' AND target IN ('submitted','cancelled'))
    OR (prior='submitted' AND target IN ('draft','approved','cancelled'))
    OR (prior='approved' AND target IN ('fulfilled','cancelled')))
  THEN RAISE EXCEPTION 'Invalid or stale manpower request transition' USING ERRCODE='23514';END IF;
  IF target IN ('approved','fulfilled') AND evidence IS NULL
  THEN RAISE EXCEPTION 'Approval/fulfillment requires evidence' USING ERRCODE='23514';END IF;
  IF target='submitted' AND NOT EXISTS
    (SELECT 1 FROM safwat_private.hrms_manpower_request_lines WHERE request_id=req_id)
  THEN RAISE EXCEPTION 'Add position lines before submission' USING ERRCODE='23514';END IF;
  -- Fulfillment MUST be separately verified against actual Phase 4 active
  -- assignments, not a client-provided count or recruitment stage/date.
  IF target='fulfilled'
  THEN RAISE EXCEPTION 'Fulfillment requires later verified employee assignments' USING ERRCODE='23514';END IF;
  UPDATE safwat_private.hrms_manpower_requests SET status=target WHERE id=req_id;
  INSERT INTO safwat_private.hrms_request_status_events
  (request_id,from_status,to_status,evidence_ref,recorded_by)
  VALUES(req_id,prior,target,evidence,actor) RETURNING id INTO rec_id;
 WHEN 'sourcing.create' THEN
  line_id:=(p_data->>'requestLineId')::uuid;
  IF NOT EXISTS (SELECT 1 FROM safwat_private.hrms_manpower_request_lines WHERE id=line_id)
  THEN RAISE EXCEPTION 'Existing requisition line required' USING ERRCODE='23503';END IF;
  INSERT INTO safwat_private.hrms_sourcing_events
   (request_line_id,agency_id,case_row_no,client_mapping_evidence_ref,status,created_by)
  VALUES(line_id,NULLIF(p_data->>'agencyId','')::uuid,
    NULLIF(p_data->>'caseRowNo','')::bigint,evidence,
    COALESCE(p_data->>'status','proposed'),actor)
  RETURNING id INTO rec_id;
 WHEN 'interview.create' THEN
  IF (p_data->>'durationMinutes')::integer NOT BETWEEN 10 AND 240
  THEN RAISE EXCEPTION 'Interview duration invalid' USING ERRCODE='23514';END IF;
  INSERT INTO safwat_private.hrms_interviews
   (sourcing_event_id,starts_at,duration_minutes,created_by)
  VALUES((p_data->>'sourcingEventId')::uuid,
    (p_data->>'startsAt')::timestamptz,
    (p_data->>'durationMinutes')::integer,actor)
  RETURNING id INTO rec_id;
 ELSE
  RAISE EXCEPTION 'Unsupported Phase 3 operation' USING ERRCODE='22023';
 END CASE;
 RETURN pg_catalog.jsonb_build_object('id',rec_id,'entity',p_entity,'confirmed',true);
END;
$cmd$;
-- Preserve exact privileges while replacing the already approved function.
REVOKE ALL ON FUNCTION public.hrms_phase3_command(text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.hrms_phase3_command(text,jsonb) TO authenticated;


-- Section 5: docs/HRMS_PHASE3_SCOPED_ACCESS_STAGING.sql
-- SAFWAT HRMS Phase 3: explicit per-client staff grants, STAGING ONLY.
-- Does not change existing production client_scopes or staff roles.

CREATE TABLE safwat_private.hrms_staff_client_access (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 staff_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
 client_id uuid NOT NULL REFERENCES safwat_private.hrms_clients(id) ON DELETE RESTRICT,
 access_level text NOT NULL CHECK(access_level IN ('viewer','editor')),
 approved_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
 approved_at timestamptz NOT NULL DEFAULT now(),
 evidence_ref text NOT NULL CHECK(length(btrim(evidence_ref)) BETWEEN 3 AND 250),
 revoked_by uuid REFERENCES auth.users(id) ON DELETE RESTRICT,
 revoked_at timestamptz,
 revoke_evidence_ref text,
 CHECK ((revoked_at IS NULL AND revoked_by IS NULL AND revoke_evidence_ref IS NULL)
     OR (revoked_at IS NOT NULL AND revoked_by IS NOT NULL
        AND length(btrim(coalesce(revoke_evidence_ref,''))) BETWEEN 3 AND 250))
);
CREATE UNIQUE INDEX hrms_staff_client_single_active
 ON safwat_private.hrms_staff_client_access(staff_id,client_id) WHERE revoked_at IS NULL;
CREATE INDEX hrms_staff_client_lookup
 ON safwat_private.hrms_staff_client_access(staff_id,client_id,revoked_at);
ALTER TABLE safwat_private.hrms_staff_client_access ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON safwat_private.hrms_staff_client_access FROM PUBLIC,anon,authenticated;

-- Verify employee status from Supabase Auth + approved profile; nothing from
-- editable JWT user_metadata, client-provided email/role, or a UI-only check.
CREATE FUNCTION safwat_private.hrms_phase3_verified_actor()
RETURNS TABLE(actor_id uuid,actor_role text,legacy_scopes text[])
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $body$
BEGIN
 RETURN QUERY
 SELECT p.user_id,p.role,p.client_scopes
 FROM public.staff_profiles p JOIN auth.users a ON a.id=p.user_id
 WHERE p.user_id=auth.uid() AND p.approval_status='approved'
 AND p.disabled=false AND a.email_confirmed_at IS NOT NULL
 AND pg_catalog.lower(pg_catalog.btrim(a.email))=
     pg_catalog.lower(pg_catalog.btrim(p.email))
 AND p.role IN ('viewer','editor','admin','super_admin');
 IF NOT FOUND THEN RAISE EXCEPTION 'Verified approved staff session required' USING ERRCODE='42501';END IF;
END;
$body$;

-- Explicit grant AND any existing legacy client scope must both permit the
-- reviewed canonical client. No unreviewed label, country or display-name guess.
CREATE FUNCTION safwat_private.hrms_phase3_scope(p_client uuid,p_need_write boolean)
RETURNS uuid LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $body$
DECLARE who uuid; role_name text; scopes text[]; code text;
BEGIN
 SELECT a.actor_id,a.actor_role,a.legacy_scopes INTO who,role_name,scopes
 FROM safwat_private.hrms_phase3_verified_actor() a;
 IF who IS NULL OR (p_need_write AND role_name='viewer')
 THEN RAISE EXCEPTION 'Client access not permitted' USING ERRCODE='42501';END IF;
 IF NOT EXISTS (SELECT 1 FROM safwat_private.hrms_clients c
   WHERE c.id=p_client AND c.status='active')
 THEN RAISE EXCEPTION 'Client is unverified or inactive' USING ERRCODE='42501';END IF;
 IF role_name IN ('admin','super_admin') AND scopes IS NULL THEN RETURN who;END IF;
 IF NOT EXISTS (
  SELECT 1 FROM safwat_private.hrms_staff_client_access m
  WHERE m.staff_id=who AND m.client_id=p_client AND m.revoked_at IS NULL
   AND (m.access_level='editor' OR NOT p_need_write)
 ) THEN RAISE EXCEPTION 'Client membership not approved' USING ERRCODE='42501';END IF;
 IF scopes IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM safwat_private.hrms_client_aliases alias
  WHERE alias.client_id=p_client AND alias.review_status='approved'
    AND alias.legacy_label = ANY(scopes)
 ) THEN RAISE EXCEPTION 'Existing staff client scope has no verified canonical mapping'
      USING ERRCODE='42501';END IF;
 RETURN who;
END;
$body$;
REVOKE ALL ON FUNCTION safwat_private.hrms_phase3_verified_actor() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION safwat_private.hrms_phase3_scope(uuid,boolean) FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.hrms_phase3_manage_access(
 p_user_id uuid,p_client_id uuid,p_level text,p_evidence_ref text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $body$
DECLARE actor uuid; rec uuid; staff_role text;
BEGIN
 actor:=safwat_private.hrms_phase3_verified_admin();
 IF p_user_id=actor THEN
   RAISE EXCEPTION 'Cannot approve own client access' USING ERRCODE='42501';END IF;
 IF NULLIF(pg_catalog.btrim(coalesce(p_evidence_ref,'')),'') IS NULL OR length(p_evidence_ref)>250
 THEN RAISE EXCEPTION 'Evidence reference required' USING ERRCODE='22023';END IF;
 IF p_level NOT IN ('viewer','editor','revoke') THEN
  RAISE EXCEPTION 'Unknown client permission' USING ERRCODE='22023';END IF;
 -- A revocation removes access; it must remain possible when the target is
 -- disabled, unapproved, reassigned to another role, or client is inactive.
 -- The existing active membership establishes the target/client pair.
 IF p_level='revoke' THEN
  UPDATE safwat_private.hrms_staff_client_access
  SET revoked_by=actor,revoked_at=now(),revoke_evidence_ref=pg_catalog.btrim(p_evidence_ref)
  WHERE staff_id=p_user_id AND client_id=p_client_id AND revoked_at IS NULL
  RETURNING id INTO rec;
  IF rec IS NULL THEN RAISE EXCEPTION 'No active client grant to revoke' USING ERRCODE='23514';END IF;
  RETURN pg_catalog.jsonb_build_object('id',rec,'action','revoke','confirmed',true);
 END IF;
 -- A new grant still requires a currently approved verified editor/viewer
 -- and an active verified client: no user reactivation or role promotion.
 SELECT p.role INTO staff_role FROM public.staff_profiles p
 JOIN auth.users a ON a.id=p.user_id
 WHERE p.user_id=p_user_id AND p.approval_status='approved' AND p.disabled=false
 AND a.email_confirmed_at IS NOT NULL
 AND pg_catalog.lower(pg_catalog.btrim(a.email))=pg_catalog.lower(pg_catalog.btrim(p.email))
 AND p.role IN ('viewer','editor');
 IF staff_role IS NULL THEN RAISE EXCEPTION 'Target must be an approved verified editor or viewer'
   USING ERRCODE='42501';END IF;
 IF p_level='editor' AND staff_role<>'editor' THEN
   RAISE EXCEPTION 'Viewer cannot receive editor permission' USING ERRCODE='42501';END IF;
 IF NOT EXISTS (SELECT 1 FROM safwat_private.hrms_clients c WHERE c.id=p_client_id AND c.status='active')
 THEN RAISE EXCEPTION 'Verified active client required' USING ERRCODE='23514';END IF;
 INSERT INTO safwat_private.hrms_staff_client_access
  (staff_id,client_id,access_level,approved_by,evidence_ref)
  VALUES(p_user_id,p_client_id,p_level,actor,pg_catalog.btrim(p_evidence_ref))
  RETURNING id INTO rec;
 RETURN pg_catalog.jsonb_build_object('id',rec,'action',p_level,'confirmed',true);
END;
$body$;

CREATE FUNCTION public.hrms_phase3_my_clients()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $body$
DECLARE who uuid; r text; scopes text[];
BEGIN
 SELECT a.actor_id,a.actor_role,a.legacy_scopes INTO who,r,scopes
 FROM safwat_private.hrms_phase3_verified_actor() a;
 RETURN pg_catalog.jsonb_build_object('role',r,'clients',(
  SELECT COALESCE(pg_catalog.jsonb_agg(
   pg_catalog.jsonb_build_object('id',c.id,'client_code',c.client_code,
     'legal_name',c.legal_name,'status',c.status) ORDER BY c.client_code),'[]'::jsonb)
  FROM safwat_private.hrms_clients c
  WHERE c.status='active'
   AND ((r IN ('admin','super_admin') AND scopes IS NULL)
    OR (EXISTS (
      SELECT 1 FROM safwat_private.hrms_staff_client_access m
      WHERE m.client_id=c.id AND m.staff_id=who AND m.revoked_at IS NULL)
     AND (scopes IS NULL OR EXISTS(
       SELECT 1 FROM safwat_private.hrms_client_aliases a
       WHERE a.client_id=c.id AND a.review_status='approved' AND a.legacy_label=ANY(scopes)))))
 ));
END;
$body$;

CREATE FUNCTION public.hrms_phase3_scoped_catalog(p_client_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $body$
BEGIN
 PERFORM safwat_private.hrms_phase3_scope(p_client_id,false);
 RETURN pg_catalog.jsonb_build_object(
  'clients',(SELECT COALESCE(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(t)),'[]'::jsonb)
    FROM (SELECT id,client_code,legal_name,status FROM safwat_private.hrms_clients
      WHERE id=p_client_id) t),
  'aliases','[]'::jsonb,
  'contacts',(SELECT COALESCE(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(t)),'[]'::jsonb)
    FROM (SELECT id,client_id,contact_name,job_title,email,phone,status,created_at
      FROM safwat_private.hrms_client_contacts WHERE client_id=p_client_id) t),
  'workUnits',(SELECT COALESCE(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(t)),'[]'::jsonb)
    FROM safwat_private.hrms_work_units t WHERE t.client_id=p_client_id),
  'requests',(SELECT COALESCE(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(t)),'[]'::jsonb)
    FROM safwat_private.hrms_manpower_requests t WHERE t.client_id=p_client_id),
  'requestLines',(SELECT COALESCE(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(l)),'[]'::jsonb)
    FROM safwat_private.hrms_manpower_request_lines l
    JOIN safwat_private.hrms_manpower_requests r ON r.id=l.request_id
    WHERE r.client_id=p_client_id),
  'agencies',(SELECT COALESCE(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(t)),'[]'::jsonb)
    FROM (SELECT id,agency_code,legal_name,country,status
      FROM safwat_private.hrms_recruitment_agencies WHERE status='active') t),
  'sourcing',(SELECT COALESCE(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(s)),'[]'::jsonb)
    FROM safwat_private.hrms_sourcing_events s
    JOIN safwat_private.hrms_manpower_request_lines l ON l.id=s.request_line_id
    JOIN safwat_private.hrms_manpower_requests r ON r.id=l.request_id
    WHERE r.client_id=p_client_id),
  'interviews',(SELECT COALESCE(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(i)),'[]'::jsonb)
    FROM safwat_private.hrms_interviews i
    JOIN safwat_private.hrms_sourcing_events s ON s.id=i.sourcing_event_id
    JOIN safwat_private.hrms_manpower_request_lines l ON l.id=s.request_line_id
    JOIN safwat_private.hrms_manpower_requests r ON r.id=l.request_id
    WHERE r.client_id=p_client_id),
  'requestHistory',(SELECT COALESCE(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(h)),'[]'::jsonb)
    FROM safwat_private.hrms_request_status_events h
    JOIN safwat_private.hrms_manpower_requests r ON r.id=h.request_id
    WHERE r.client_id=p_client_id)
 );
END;
$body$;

-- Scoped editor writes only to *pre-verified* client. Unknown/forged
-- operations are rejected before data access; no global agency/client writes.
CREATE FUNCTION public.hrms_phase3_scoped_command(
 p_client_id uuid,p_entity text,p_data jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $body$
DECLARE who uuid; rec uuid; req uuid; req_client uuid; prev text; target text; evidence text;
  source_line uuid;
BEGIN
 who:=safwat_private.hrms_phase3_scope(p_client_id,true);
 IF p_data IS NULL OR pg_catalog.jsonb_typeof(p_data)<>'object'
   OR pg_catalog.pg_column_size(p_data)>50000
 THEN RAISE EXCEPTION 'Invalid request payload' USING ERRCODE='22023';END IF;
 evidence:=NULLIF(pg_catalog.btrim(p_data->>'evidenceRef'),'');
 CASE p_entity
 WHEN 'contact.create' THEN
  IF NULLIF(pg_catalog.btrim(p_data->>'name'),'') IS NULL OR
    (NULLIF(pg_catalog.btrim(p_data->>'email'),'') IS NULL AND
     NULLIF(pg_catalog.btrim(p_data->>'phone'),'') IS NULL)
  THEN RAISE EXCEPTION 'Contact details required' USING ERRCODE='22023';END IF;
  INSERT INTO safwat_private.hrms_client_contacts(client_id,contact_name,job_title,email,phone)
   VALUES(p_client_id,p_data->>'name',NULLIF(p_data->>'jobTitle',''),
     NULLIF(p_data->>'email',''),NULLIF(p_data->>'phone','')) RETURNING id INTO rec;
 WHEN 'workUnit.create' THEN
  IF (p_data->>'kind') NOT IN ('branch','project','site') OR
    NULLIF(pg_catalog.btrim(p_data->>'unitCode'),'') IS NULL OR
    NULLIF(pg_catalog.btrim(p_data->>'displayName'),'') IS NULL
  THEN RAISE EXCEPTION 'Valid work unit required' USING ERRCODE='22023';END IF;
  INSERT INTO safwat_private.hrms_work_units(client_id,parent_id,kind,unit_code,display_name)
   VALUES(p_client_id,NULLIF(p_data->>'parentId','')::uuid,p_data->>'kind',
     p_data->>'unitCode',p_data->>'displayName') RETURNING id INTO rec;
 WHEN 'request.create' THEN
  IF (p_data->>'requestNumber') !~ '^[A-Z0-9][A-Z0-9-]{1,31}$'
  THEN RAISE EXCEPTION 'Valid requisition reference required' USING ERRCODE='22023';END IF;
  INSERT INTO safwat_private.hrms_manpower_requests
    (client_id,request_number,work_unit_id,requested_on)
   VALUES(p_client_id,p_data->>'requestNumber',NULLIF(p_data->>'workUnitId','')::uuid,
     (p_data->>'requestedOn')::date) RETURNING id INTO rec;
 WHEN 'line.create' THEN
  req:=(p_data->>'requestId')::uuid;
  IF NOT EXISTS (SELECT 1 FROM safwat_private.hrms_manpower_requests
       WHERE id=req AND client_id=p_client_id AND status='draft')
   OR NULLIF(pg_catalog.btrim(p_data->>'positionTitle'),'') IS NULL
   OR (p_data->>'quantity')::integer<1
  THEN RAISE EXCEPTION 'Draft requisition and positive quantity required' USING ERRCODE='23514';END IF;
  INSERT INTO safwat_private.hrms_manpower_request_lines
   (request_id,position_title,nationality_requirement,quantity)
   VALUES(req,p_data->>'positionTitle',NULLIF(p_data->>'nationalityRequirement',''),
    (p_data->>'quantity')::integer) RETURNING id INTO rec;
 WHEN 'request.transition' THEN
  req:=(p_data->>'requestId')::uuid;
  target:=p_data->>'to';
  SELECT status INTO prev FROM safwat_private.hrms_manpower_requests
   WHERE id=req AND client_id=p_client_id FOR UPDATE;
  IF prev IS NULL OR NOT ((prev='draft' AND target IN ('submitted','cancelled'))
    OR (prev='submitted' AND target IN ('draft','cancelled')))
  THEN RAISE EXCEPTION 'Only local draft/submission/cancel transitions permitted' USING ERRCODE='42501';END IF;
  IF target='submitted' AND NOT EXISTS(SELECT 1 FROM safwat_private.hrms_manpower_request_lines WHERE request_id=req)
  THEN RAISE EXCEPTION 'At least one position is required' USING ERRCODE='23514';END IF;
  UPDATE safwat_private.hrms_manpower_requests SET status=target WHERE id=req;
  INSERT INTO safwat_private.hrms_request_status_events
    (request_id,from_status,to_status,evidence_ref,recorded_by)
   VALUES(req,prev,target,evidence,who) RETURNING id INTO rec;
 WHEN 'sourcing.create' THEN
  source_line:=(p_data->>'requestLineId')::uuid;
  IF NOT EXISTS (
    SELECT 1 FROM safwat_private.hrms_manpower_request_lines l
    JOIN safwat_private.hrms_manpower_requests r ON r.id=l.request_id
    WHERE l.id=source_line AND r.client_id=p_client_id
  ) THEN RAISE EXCEPTION 'Requisition line belongs to a different client' USING ERRCODE='42501';END IF;
  INSERT INTO safwat_private.hrms_sourcing_events
   (request_line_id,agency_id,case_row_no,client_mapping_evidence_ref,status,created_by)
   VALUES(source_line,NULLIF(p_data->>'agencyId','')::uuid,
    NULLIF(p_data->>'caseRowNo','')::bigint,evidence,
    COALESCE(p_data->>'status','proposed'),who) RETURNING id INTO rec;
 WHEN 'interview.create' THEN
  IF NOT EXISTS (
   SELECT 1 FROM safwat_private.hrms_sourcing_events s
   JOIN safwat_private.hrms_manpower_request_lines l ON l.id=s.request_line_id
   JOIN safwat_private.hrms_manpower_requests r ON r.id=l.request_id
   WHERE s.id=(p_data->>'sourcingEventId')::uuid AND r.client_id=p_client_id AND s.status='verified'
  ) THEN RAISE EXCEPTION 'Verified same-client sourcing required' USING ERRCODE='42501';END IF;
  INSERT INTO safwat_private.hrms_interviews(sourcing_event_id,starts_at,duration_minutes,created_by)
   VALUES((p_data->>'sourcingEventId')::uuid,(p_data->>'startsAt')::timestamptz,
    (p_data->>'durationMinutes')::integer,who) RETURNING id INTO rec;
 ELSE RAISE EXCEPTION 'Administrator approval required' USING ERRCODE='42501';
 END CASE;
 RETURN pg_catalog.jsonb_build_object('id',rec,'entity',p_entity,'confirmed',true);
END;
$body$;

REVOKE ALL ON FUNCTION public.hrms_phase3_manage_access(uuid,uuid,text,text) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.hrms_phase3_my_clients() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.hrms_phase3_scoped_catalog(uuid) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.hrms_phase3_scoped_command(uuid,text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.hrms_phase3_manage_access(uuid,uuid,text,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.hrms_phase3_my_clients() TO authenticated;
GRANT EXECUTE ON FUNCTION public.hrms_phase3_scoped_catalog(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.hrms_phase3_scoped_command(uuid,text,jsonb) TO authenticated;


-- Section 6: docs/HRMS_PHASE3_ACCESS_REVOCATION_STAGING.sql
-- SAFWAT HRMS Phase 3 staging-only corrective access-control function.
-- Revocation after staff disable/client inactivation remains possible.
-- No production rollout, real user, applicant write or client grant.

CREATE OR REPLACE FUNCTION public.hrms_phase3_manage_access(
 p_user_id uuid,p_client_id uuid,p_level text,p_evidence_ref text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $body$
DECLARE actor uuid; rec uuid; staff_role text;
BEGIN
 actor:=safwat_private.hrms_phase3_verified_admin();
 IF p_user_id=actor THEN
   RAISE EXCEPTION 'Cannot approve own client access' USING ERRCODE='42501';END IF;
 IF NULLIF(pg_catalog.btrim(coalesce(p_evidence_ref,'')),'') IS NULL OR length(p_evidence_ref)>250
 THEN RAISE EXCEPTION 'Evidence reference required' USING ERRCODE='22023';END IF;
 IF p_level NOT IN ('viewer','editor','revoke') THEN
  RAISE EXCEPTION 'Unknown client permission' USING ERRCODE='22023';END IF;
 -- A revocation removes access; it must remain possible when the target is
 -- disabled, unapproved, reassigned to another role, or client is inactive.
 -- The existing active membership establishes the target/client pair.
 IF p_level='revoke' THEN
  UPDATE safwat_private.hrms_staff_client_access
  SET revoked_by=actor,revoked_at=now(),revoke_evidence_ref=pg_catalog.btrim(p_evidence_ref)
  WHERE staff_id=p_user_id AND client_id=p_client_id AND revoked_at IS NULL
  RETURNING id INTO rec;
  IF rec IS NULL THEN RAISE EXCEPTION 'No active client grant to revoke' USING ERRCODE='23514';END IF;
  RETURN pg_catalog.jsonb_build_object('id',rec,'action','revoke','confirmed',true);
 END IF;
 -- A new grant still requires a currently approved verified editor/viewer
 -- and an active verified client: no user reactivation or role promotion.
 SELECT p.role INTO staff_role FROM public.staff_profiles p
 JOIN auth.users a ON a.id=p.user_id
 WHERE p.user_id=p_user_id AND p.approval_status='approved' AND p.disabled=false
 AND a.email_confirmed_at IS NOT NULL
 AND pg_catalog.lower(pg_catalog.btrim(a.email))=pg_catalog.lower(pg_catalog.btrim(p.email))
 AND p.role IN ('viewer','editor');
 IF staff_role IS NULL THEN RAISE EXCEPTION 'Target must be an approved verified editor or viewer'
   USING ERRCODE='42501';END IF;
 IF p_level='editor' AND staff_role<>'editor' THEN
   RAISE EXCEPTION 'Viewer cannot receive editor permission' USING ERRCODE='42501';END IF;
 IF NOT EXISTS (SELECT 1 FROM safwat_private.hrms_clients c WHERE c.id=p_client_id AND c.status='active')
 THEN RAISE EXCEPTION 'Verified active client required' USING ERRCODE='23514';END IF;
 INSERT INTO safwat_private.hrms_staff_client_access
  (staff_id,client_id,access_level,approved_by,evidence_ref)
  VALUES(p_user_id,p_client_id,p_level,actor,pg_catalog.btrim(p_evidence_ref))
  RETURNING id INTO rec;
 RETURN pg_catalog.jsonb_build_object('id',rec,'action',p_level,'confirmed',true);
END;
$body$;

REVOKE ALL ON FUNCTION public.hrms_phase3_manage_access(uuid,uuid,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.hrms_phase3_manage_access(uuid,uuid,text,text) TO authenticated;


-- Section 7: docs/HRMS_PHASE3_INTERVIEW_OUTCOME_STAGING.sql
-- Phase 3 interview lifecycle staging-only patch; no production changes.
-- A scheduled interview gets one terminal outcome with actor, time and evidence.
-- Reschedule via a separate interview episode; do not overwrite the history.

ALTER TABLE safwat_private.hrms_interviews
 ADD COLUMN outcome_by uuid REFERENCES auth.users(id) ON DELETE RESTRICT,
 ADD COLUMN outcome_at timestamptz,
 ADD COLUMN outcome_evidence_ref text,
 ADD CONSTRAINT hrms_interview_terminal_evidence CHECK (
 (status='scheduled' AND outcome_by IS NULL AND outcome_at IS NULL AND outcome_evidence_ref IS NULL)
 OR (status IN ('completed','cancelled','no_show') AND outcome_by IS NOT NULL AND outcome_at IS NOT NULL
 AND pg_catalog.length(pg_catalog.btrim(coalesce(outcome_evidence_ref,''))) BETWEEN 3 AND 250));
CREATE OR REPLACE FUNCTION public.hrms_phase3_command(p_entity text,p_data jsonb)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path TO '' AS $cmd$
DECLARE actor uuid; rec_id uuid; req_id uuid; cid uuid; line_id uuid;
       prior text; target text; evidence text; amount integer;
BEGIN
 actor:=safwat_private.hrms_phase3_verified_admin();
 IF p_entity='contact.create' THEN RAISE EXCEPTION 'Contact collection is disabled until an authorized retention policy is approved' USING ERRCODE='42501';END IF;

 IF p_data IS NULL OR pg_catalog.jsonb_typeof(p_data)<>'object'
    OR pg_catalog.pg_column_size(p_data)>50000
 THEN RAISE EXCEPTION 'Invalid Phase 3 request payload' USING ERRCODE='22023';END IF;
 evidence:=NULLIF(pg_catalog.btrim(p_data->>'evidenceRef'),'');
 CASE p_entity
 WHEN 'client.create' THEN
  IF evidence IS NULL OR pg_catalog.length(evidence)>250
     OR NULLIF(pg_catalog.btrim(p_data->>'legalName'),'') IS NULL
     OR (p_data->>'clientCode') !~ '^[A-Z0-9][A-Z0-9-]{1,31}$'
  THEN RAISE EXCEPTION 'Verified legal client name, code and evidence required' USING ERRCODE='22023';END IF;
  INSERT INTO safwat_private.hrms_clients(client_code,legal_name,verification_evidence_ref,verified_by,verified_at)
    VALUES(p_data->>'clientCode',pg_catalog.btrim(p_data->>'legalName'),evidence,actor,pg_catalog.now())
    RETURNING id INTO rec_id;
  -- No fabricated implicit alias; admin must approve each source alias separately.
 WHEN 'alias.review' THEN
  target:=p_data->>'reviewStatus';
  IF target NOT IN ('pending','approved','conflict','rejected')
    OR (p_data->>'source') NOT IN ('case','visa','manual')
    OR NULLIF(pg_catalog.btrim(p_data->>'legacyLabel'),'') IS NULL
  THEN RAISE EXCEPTION 'Invalid source, alias or review decision' USING ERRCODE='22023';END IF;
  cid:=NULLIF(p_data->>'clientId','')::uuid;
  IF target='approved' AND (cid IS NULL OR evidence IS NULL)
  THEN RAISE EXCEPTION 'Approved alias needs client and evidence' USING ERRCODE='23514';END IF;
  -- Accept only explicit reviewed mapping; never infer identity from spelling.
  INSERT INTO safwat_private.hrms_client_aliases(
    client_id,source,legacy_label,normalized_label,review_status,
    evidence_ref,reviewed_by,reviewed_at)
  VALUES(cid,p_data->>'source',pg_catalog.btrim(p_data->>'legacyLabel'),
    pg_catalog.lower(pg_catalog.btrim(
       pg_catalog.regexp_replace(p_data->>'legacyLabel',E'\\s+',' ','g'))),
    target,evidence,actor,pg_catalog.now()) RETURNING id INTO rec_id;
 WHEN 'workUnit.create' THEN
  cid:=(p_data->>'clientId')::uuid;
  IF NOT EXISTS(SELECT 1 FROM safwat_private.hrms_clients
      WHERE id=cid AND status='active')
     OR NULLIF(pg_catalog.btrim(p_data->>'displayName'),'') IS NULL
     OR NULLIF(pg_catalog.btrim(p_data->>'unitCode'),'') IS NULL
     OR (p_data->>'kind') NOT IN ('branch','project','site')
  THEN RAISE EXCEPTION 'Verified client, work-unit code and valid kind required' USING ERRCODE='23514';END IF;
  INSERT INTO safwat_private.hrms_work_units
   (client_id,parent_id,kind,unit_code,display_name)
  VALUES(cid,NULLIF(p_data->>'parentId','')::uuid,p_data->>'kind',
   p_data->>'unitCode',p_data->>'displayName') RETURNING id INTO rec_id;
 WHEN 'contact.create' THEN
  cid:=(p_data->>'clientId')::uuid;
  IF NULLIF(pg_catalog.btrim(p_data->>'name'),'') IS NULL
    OR (NULLIF(pg_catalog.btrim(p_data->>'email'),'') IS NULL
         AND NULLIF(pg_catalog.btrim(p_data->>'phone'),'') IS NULL)
  THEN RAISE EXCEPTION 'Contact name and method required' USING ERRCODE='22023';END IF;
  INSERT INTO safwat_private.hrms_client_contacts
  (client_id,contact_name,job_title,email,phone)
  VALUES(cid,p_data->>'name',NULLIF(p_data->>'jobTitle',''),
   NULLIF(p_data->>'email',''),NULLIF(p_data->>'phone',''))
  RETURNING id INTO rec_id;
 WHEN 'agency.create' THEN
  IF (p_data->>'agencyCode') !~ '^[A-Z0-9][A-Z0-9-]{1,31}$'
   OR NULLIF(pg_catalog.btrim(p_data->>'legalName'),'') IS NULL
   OR NULLIF(pg_catalog.btrim(p_data->>'country'),'') IS NULL
  THEN RAISE EXCEPTION 'Agency code, legal name and country required' USING ERRCODE='22023'; END IF;
  INSERT INTO safwat_private.hrms_recruitment_agencies
   (agency_code,legal_name,country)
  VALUES(p_data->>'agencyCode',p_data->>'legalName',p_data->>'country')
  RETURNING id INTO rec_id;
 WHEN 'request.create' THEN
  cid:=(p_data->>'clientId')::uuid;
  IF NOT EXISTS(SELECT 1 FROM safwat_private.hrms_clients WHERE id=cid AND status='active')
    OR (p_data->>'requestNumber') !~ '^[A-Z0-9][A-Z0-9-]{1,31}$'
  THEN RAISE EXCEPTION 'Active reviewed client and request reference required' USING ERRCODE='23514';END IF;
  INSERT INTO safwat_private.hrms_manpower_requests
   (request_number,client_id,work_unit_id,requested_on)
  VALUES(p_data->>'requestNumber',cid,
   NULLIF(p_data->>'workUnitId','')::uuid,(p_data->>'requestedOn')::date)
  RETURNING id INTO rec_id;
 WHEN 'line.create' THEN
  req_id:=(p_data->>'requestId')::uuid;
  amount:=(p_data->>'quantity')::integer;
  IF NOT EXISTS(SELECT 1 FROM safwat_private.hrms_manpower_requests WHERE id=req_id AND status='draft')
      OR NULLIF(pg_catalog.btrim(p_data->>'positionTitle'),'') IS NULL OR amount<1
  THEN RAISE EXCEPTION 'Draft request, position and positive quantity required' USING ERRCODE='23514';END IF;
  INSERT INTO safwat_private.hrms_manpower_request_lines
   (request_id,position_title,nationality_requirement,quantity)
  VALUES(req_id,p_data->>'positionTitle',NULLIF(p_data->>'nationalityRequirement',''),amount)
  RETURNING id INTO rec_id;
 WHEN 'request.transition' THEN
  req_id:=(p_data->>'requestId')::uuid;
  target:=p_data->>'to';
  SELECT status INTO prior FROM safwat_private.hrms_manpower_requests WHERE id=req_id FOR UPDATE;
  IF prior IS NULL OR
   NOT ((prior='draft' AND target IN ('submitted','cancelled'))
    OR (prior='submitted' AND target IN ('draft','approved','cancelled'))
    OR (prior='approved' AND target IN ('fulfilled','cancelled')))
  THEN RAISE EXCEPTION 'Invalid or stale manpower request transition' USING ERRCODE='23514';END IF;
  IF target IN ('approved','fulfilled') AND evidence IS NULL
  THEN RAISE EXCEPTION 'Approval/fulfillment requires evidence' USING ERRCODE='23514';END IF;
  IF target='submitted' AND NOT EXISTS
    (SELECT 1 FROM safwat_private.hrms_manpower_request_lines WHERE request_id=req_id)
  THEN RAISE EXCEPTION 'Add position lines before submission' USING ERRCODE='23514';END IF;
  -- Fulfillment MUST be separately verified against actual Phase 4 active
  -- assignments, not a client-provided count or recruitment stage/date.
  IF target='fulfilled'
  THEN RAISE EXCEPTION 'Fulfillment requires later verified employee assignments' USING ERRCODE='23514';END IF;
  UPDATE safwat_private.hrms_manpower_requests SET status=target WHERE id=req_id;
  INSERT INTO safwat_private.hrms_request_status_events
  (request_id,from_status,to_status,evidence_ref,recorded_by)
  VALUES(req_id,prior,target,evidence,actor) RETURNING id INTO rec_id;
 WHEN 'sourcing.create' THEN
  line_id:=(p_data->>'requestLineId')::uuid;
  IF NOT EXISTS (SELECT 1 FROM safwat_private.hrms_manpower_request_lines WHERE id=line_id)
  THEN RAISE EXCEPTION 'Existing requisition line required' USING ERRCODE='23503';END IF;
  INSERT INTO safwat_private.hrms_sourcing_events
   (request_line_id,agency_id,case_row_no,client_mapping_evidence_ref,status,created_by)
  VALUES(line_id,NULLIF(p_data->>'agencyId','')::uuid,
    NULLIF(p_data->>'caseRowNo','')::bigint,evidence,
    COALESCE(p_data->>'status','proposed'),actor)
  RETURNING id INTO rec_id;
 WHEN 'interview.transition' THEN
 target:=p_data->>'to';
 IF target IS NULL OR target NOT IN ('completed','cancelled','no_show')
 OR evidence IS NULL OR pg_catalog.length(evidence) NOT BETWEEN 3 AND 250
 THEN RAISE EXCEPTION 'Interview decision and evidence (3-250 characters) required' USING ERRCODE='22023';END IF;
 UPDATE safwat_private.hrms_interviews i
 SET status=target,outcome_by=actor,outcome_at=pg_catalog.now(),outcome_evidence_ref=evidence
 WHERE i.id=(p_data->>'interviewId')::uuid AND i.status='scheduled'
 RETURNING i.id INTO rec_id;
 IF rec_id IS NULL THEN RAISE EXCEPTION 'Interview not found or already decided' USING ERRCODE='23514';END IF;
 WHEN 'interview.create' THEN
  IF (p_data->>'durationMinutes')::integer NOT BETWEEN 10 AND 240
  THEN RAISE EXCEPTION 'Interview duration invalid' USING ERRCODE='23514';END IF;
  INSERT INTO safwat_private.hrms_interviews
   (sourcing_event_id,starts_at,duration_minutes,created_by)
  VALUES((p_data->>'sourcingEventId')::uuid,
    (p_data->>'startsAt')::timestamptz,
    (p_data->>'durationMinutes')::integer,actor)
  RETURNING id INTO rec_id;
 ELSE
  RAISE EXCEPTION 'Unsupported Phase 3 operation' USING ERRCODE='22023';
 END CASE;
 RETURN pg_catalog.jsonb_build_object('id',rec_id,'entity',p_entity,'confirmed',true);
END;
$cmd$;
CREATE OR REPLACE FUNCTION public.hrms_phase3_scoped_command(
 p_client_id uuid,p_entity text,p_data jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $body$
DECLARE who uuid; rec uuid; req uuid; req_client uuid; prev text; target text; evidence text;
  source_line uuid;
BEGIN
 who:=safwat_private.hrms_phase3_scope(p_client_id,true);
 IF p_entity='contact.create' THEN RAISE EXCEPTION 'Contact collection is disabled until an authorized retention policy is approved' USING ERRCODE='42501';END IF;

 IF p_data IS NULL OR pg_catalog.jsonb_typeof(p_data)<>'object'
   OR pg_catalog.pg_column_size(p_data)>50000
 THEN RAISE EXCEPTION 'Invalid request payload' USING ERRCODE='22023';END IF;
 evidence:=NULLIF(pg_catalog.btrim(p_data->>'evidenceRef'),'');
 CASE p_entity
 WHEN 'contact.create' THEN
  IF NULLIF(pg_catalog.btrim(p_data->>'name'),'') IS NULL OR
    (NULLIF(pg_catalog.btrim(p_data->>'email'),'') IS NULL AND
     NULLIF(pg_catalog.btrim(p_data->>'phone'),'') IS NULL)
  THEN RAISE EXCEPTION 'Contact details required' USING ERRCODE='22023';END IF;
  INSERT INTO safwat_private.hrms_client_contacts(client_id,contact_name,job_title,email,phone)
   VALUES(p_client_id,p_data->>'name',NULLIF(p_data->>'jobTitle',''),
     NULLIF(p_data->>'email',''),NULLIF(p_data->>'phone','')) RETURNING id INTO rec;
 WHEN 'workUnit.create' THEN
  IF (p_data->>'kind') NOT IN ('branch','project','site') OR
    NULLIF(pg_catalog.btrim(p_data->>'unitCode'),'') IS NULL OR
    NULLIF(pg_catalog.btrim(p_data->>'displayName'),'') IS NULL
  THEN RAISE EXCEPTION 'Valid work unit required' USING ERRCODE='22023';END IF;
  INSERT INTO safwat_private.hrms_work_units(client_id,parent_id,kind,unit_code,display_name)
   VALUES(p_client_id,NULLIF(p_data->>'parentId','')::uuid,p_data->>'kind',
     p_data->>'unitCode',p_data->>'displayName') RETURNING id INTO rec;
 WHEN 'request.create' THEN
  IF (p_data->>'requestNumber') !~ '^[A-Z0-9][A-Z0-9-]{1,31}$'
  THEN RAISE EXCEPTION 'Valid requisition reference required' USING ERRCODE='22023';END IF;
  INSERT INTO safwat_private.hrms_manpower_requests
    (client_id,request_number,work_unit_id,requested_on)
   VALUES(p_client_id,p_data->>'requestNumber',NULLIF(p_data->>'workUnitId','')::uuid,
     (p_data->>'requestedOn')::date) RETURNING id INTO rec;
 WHEN 'line.create' THEN
  req:=(p_data->>'requestId')::uuid;
  IF NOT EXISTS (SELECT 1 FROM safwat_private.hrms_manpower_requests
       WHERE id=req AND client_id=p_client_id AND status='draft')
   OR NULLIF(pg_catalog.btrim(p_data->>'positionTitle'),'') IS NULL
   OR (p_data->>'quantity')::integer<1
  THEN RAISE EXCEPTION 'Draft requisition and positive quantity required' USING ERRCODE='23514';END IF;
  INSERT INTO safwat_private.hrms_manpower_request_lines
   (request_id,position_title,nationality_requirement,quantity)
   VALUES(req,p_data->>'positionTitle',NULLIF(p_data->>'nationalityRequirement',''),
    (p_data->>'quantity')::integer) RETURNING id INTO rec;
 WHEN 'request.transition' THEN
  req:=(p_data->>'requestId')::uuid;
  target:=p_data->>'to';
  SELECT status INTO prev FROM safwat_private.hrms_manpower_requests
   WHERE id=req AND client_id=p_client_id FOR UPDATE;
  IF prev IS NULL OR NOT ((prev='draft' AND target IN ('submitted','cancelled'))
    OR (prev='submitted' AND target IN ('draft','cancelled')))
  THEN RAISE EXCEPTION 'Only local draft/submission/cancel transitions permitted' USING ERRCODE='42501';END IF;
  IF target='submitted' AND NOT EXISTS(SELECT 1 FROM safwat_private.hrms_manpower_request_lines WHERE request_id=req)
  THEN RAISE EXCEPTION 'At least one position is required' USING ERRCODE='23514';END IF;
  UPDATE safwat_private.hrms_manpower_requests SET status=target WHERE id=req;
  INSERT INTO safwat_private.hrms_request_status_events
    (request_id,from_status,to_status,evidence_ref,recorded_by)
   VALUES(req,prev,target,evidence,who) RETURNING id INTO rec;
 WHEN 'sourcing.create' THEN
  source_line:=(p_data->>'requestLineId')::uuid;
  IF NOT EXISTS (
    SELECT 1 FROM safwat_private.hrms_manpower_request_lines l
    JOIN safwat_private.hrms_manpower_requests r ON r.id=l.request_id
    WHERE l.id=source_line AND r.client_id=p_client_id
  ) THEN RAISE EXCEPTION 'Requisition line belongs to a different client' USING ERRCODE='42501';END IF;
  INSERT INTO safwat_private.hrms_sourcing_events
   (request_line_id,agency_id,case_row_no,client_mapping_evidence_ref,status,created_by)
   VALUES(source_line,NULLIF(p_data->>'agencyId','')::uuid,
    NULLIF(p_data->>'caseRowNo','')::bigint,evidence,
    COALESCE(p_data->>'status','proposed'),who) RETURNING id INTO rec;
 WHEN 'interview.transition' THEN
 target:=p_data->>'to';
 IF target IS NULL OR target NOT IN ('completed','cancelled','no_show')
 OR evidence IS NULL OR pg_catalog.length(evidence) NOT BETWEEN 3 AND 250
 THEN RAISE EXCEPTION 'Interview decision and evidence (3-250 characters) required' USING ERRCODE='22023';END IF;
 SELECT i.status INTO prev FROM safwat_private.hrms_interviews i
 JOIN safwat_private.hrms_sourcing_events s ON s.id=i.sourcing_event_id
 JOIN safwat_private.hrms_manpower_request_lines l ON l.id=s.request_line_id
 JOIN safwat_private.hrms_manpower_requests r ON r.id=l.request_id
 WHERE i.id=(p_data->>'interviewId')::uuid AND r.client_id=p_client_id
 FOR UPDATE OF i;
 IF prev IS DISTINCT FROM 'scheduled' THEN RAISE EXCEPTION 'Interview not scheduled for this approved client' USING ERRCODE='42501';END IF;
 UPDATE safwat_private.hrms_interviews
 SET status=target,outcome_by=who,outcome_at=pg_catalog.now(),outcome_evidence_ref=evidence
 WHERE id=(p_data->>'interviewId')::uuid AND status='scheduled'
 RETURNING id INTO rec;
 IF rec IS NULL THEN RAISE EXCEPTION 'Interview decision is stale' USING ERRCODE='23514';END IF;
 WHEN 'interview.create' THEN
  IF NOT EXISTS (
   SELECT 1 FROM safwat_private.hrms_sourcing_events s
   JOIN safwat_private.hrms_manpower_request_lines l ON l.id=s.request_line_id
   JOIN safwat_private.hrms_manpower_requests r ON r.id=l.request_id
   WHERE s.id=(p_data->>'sourcingEventId')::uuid AND r.client_id=p_client_id AND s.status='verified'
  ) THEN RAISE EXCEPTION 'Verified same-client sourcing required' USING ERRCODE='42501';END IF;
  INSERT INTO safwat_private.hrms_interviews(sourcing_event_id,starts_at,duration_minutes,created_by)
   VALUES((p_data->>'sourcingEventId')::uuid,(p_data->>'startsAt')::timestamptz,
    (p_data->>'durationMinutes')::integer,who) RETURNING id INTO rec;
 ELSE RAISE EXCEPTION 'Administrator approval required' USING ERRCODE='42501';
 END CASE;
 RETURN pg_catalog.jsonb_build_object('id',rec,'entity',p_entity,'confirmed',true);
END;
$body$;
REVOKE ALL ON FUNCTION public.hrms_phase3_command(text,jsonb) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.hrms_phase3_scoped_command(uuid,text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.hrms_phase3_command(text,jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.hrms_phase3_scoped_command(uuid,text,jsonb) TO authenticated;


-- Section 8: docs/HRMS_PHASE3_ADMIN_ROSTER_STAGING.sql
-- Phase 3 staging-only administrator roster and access audit.
-- This broadens only an existing admin-verified RPC's result; it does NOT
-- grant staff directory access to anonymous/editor/viewer users.

CREATE OR REPLACE FUNCTION public.hrms_phase3_catalog()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $catalog$
BEGIN
 PERFORM safwat_private.hrms_phase3_verified_admin();
 RETURN pg_catalog.jsonb_build_object(
  'clients',(SELECT COALESCE(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(t) ORDER BY t.client_code),'[]'::jsonb)
    FROM safwat_private.hrms_clients t),
  'aliases',(SELECT COALESCE(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(t) ORDER BY t.created_at),'[]'::jsonb)
    FROM safwat_private.hrms_client_aliases t),
  'contacts',(SELECT COALESCE(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(t) ORDER BY t.created_at),'[]'::jsonb)
    FROM safwat_private.hrms_client_contacts t),
  'workUnits',(SELECT COALESCE(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(t) ORDER BY t.created_at),'[]'::jsonb)
    FROM safwat_private.hrms_work_units t),
  'requests',(SELECT COALESCE(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(t) ORDER BY t.created_at),'[]'::jsonb)
    FROM safwat_private.hrms_manpower_requests t),
  'requestLines',(SELECT COALESCE(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(t) ORDER BY t.created_at),'[]'::jsonb)
    FROM safwat_private.hrms_manpower_request_lines t),
  'agencies',(SELECT COALESCE(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(t) ORDER BY t.created_at),'[]'::jsonb)
    FROM safwat_private.hrms_recruitment_agencies t),
  'sourcing',(SELECT COALESCE(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(t) ORDER BY t.created_at),'[]'::jsonb)
    FROM safwat_private.hrms_sourcing_events t),
  'interviews',(SELECT COALESCE(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(t) ORDER BY t.created_at),'[]'::jsonb)
    FROM safwat_private.hrms_interviews t),
  'requestHistory',(SELECT COALESCE(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(t) ORDER BY t.recorded_at),'[]'::jsonb)
    FROM safwat_private.hrms_request_status_events t),
  -- This catalogue is guarded by hrms_phase3_verified_admin() above. Expose
  -- only the minimum staff identity needed to choose a reviewed recipient,
  -- never password hashes, auth tokens or mutable user metadata.
  'staff',(SELECT COALESCE(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(t) ORDER BY t.email),'[]'::jsonb)
    FROM (SELECT p.user_id AS id,p.email,p.role,p.approval_status,p.disabled
      FROM public.staff_profiles p JOIN auth.users a ON a.id=p.user_id
      WHERE p.role IN ('editor','viewer')
        OR EXISTS(SELECT 1 FROM safwat_private.hrms_staff_client_access m WHERE m.staff_id=p.user_id)
      ORDER BY p.email LIMIT 500) t),
  'memberships',(SELECT COALESCE(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(t) ORDER BY t.approved_at DESC),'[]'::jsonb)
    FROM (SELECT id,staff_id,client_id,access_level,approved_by,approved_at,evidence_ref,
       revoked_by,revoked_at,revoke_evidence_ref
      FROM safwat_private.hrms_staff_client_access ORDER BY approved_at DESC LIMIT 500) t)
 );
END;
$catalog$;

REVOKE ALL ON FUNCTION public.hrms_phase3_catalog() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.hrms_phase3_catalog() TO authenticated;

DO $phase3_postflight$
DECLARE n integer;
BEGIN
 SELECT count(*) INTO n FROM pg_class c JOIN pg_namespace ns ON ns.oid=c.relnamespace
 WHERE ns.nspname='safwat_private' AND c.relkind='r' AND c.relname LIKE 'hrms_%';
 IF n<>11 THEN RAISE EXCEPTION 'Expected 11 Phase 3-only HRMS tables; observed %',n;END IF;
 IF to_regclass('safwat_private.hrms_employees') IS NOT NULL
   OR to_regclass('safwat_private.hrms_assignments') IS NOT NULL
 THEN RAISE EXCEPTION 'Phase 4 worker tables are prohibited in Phase 3';END IF;
 IF NOT has_table_privilege('authenticated','public.staff_profiles','SELECT')
 THEN RAISE EXCEPTION 'Existing staff sign-in permission changed';END IF;
 IF EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace ns ON ns.oid=c.relnamespace
     WHERE ns.nspname='safwat_private' AND c.relkind='r' AND c.relname LIKE 'hrms_%'
     AND (NOT c.relrowsecurity OR has_table_privilege('anon',c.oid,'SELECT,INSERT,UPDATE,DELETE')
       OR has_table_privilege('authenticated',c.oid,'SELECT,INSERT,UPDATE,DELETE')))
 THEN RAISE EXCEPTION 'Private HRMS RLS/grants validation failed';END IF;
 IF (SELECT count(*) FROM pg_proc p JOIN pg_namespace ns ON ns.oid=p.pronamespace
  WHERE ns.nspname='public' AND p.proname LIKE 'hrms_phase3_%')<>6
 THEN RAISE EXCEPTION 'Expected exactly six Phase 3 server APIs';END IF;
 IF EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace ns ON ns.oid=p.pronamespace
  WHERE ns.nspname='public' AND p.proname LIKE 'hrms_phase3_%'
  AND (has_function_privilege('anon',p.oid,'EXECUTE')
    OR NOT p.prosecdef OR NOT ('search_path=""'=ANY(p.proconfig))))
 THEN RAISE EXCEPTION 'Phase 3 API security contract failed';END IF;
END;
$phase3_postflight$;
COMMIT;
