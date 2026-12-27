-- SAFWAT HRMS Phase 3 — STAGING EXTENSION (NOT PRODUCTION RELEASE)
-- Apply only after HRMS_PHASE2_STAGING_SCHEMA.sql in isolated synthetic staging.
-- One canonical client / work-unit / manpower-request master; no duplicate
-- recruitment cases, visa data, candidate profiles or employee records.
-- Browser roles remain default-deny until separately approved scoped RPCs.
BEGIN;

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
COMMIT;
