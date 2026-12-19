-- SAFWAT HRMS — PHASE 2 EPHEMERAL STAGING SCHEMA, NOT A PRODUCTION MIGRATION.
-- Requires public.candidate_profiles(id uuid) and public.recruitment_cases(row_no bigint)
-- from the existing schema. CI creates minimum synthetic stubs for these relations.
-- Not applied to Supabase production; no live data inserted or backfilled.
-- Canonical client/project/person/assignment concerns are each owned once.
BEGIN;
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

-- Employee identity is distinct from each recruitment process. No automatic
-- employee conversion from a recruitment stage/arrival/date.
CREATE TABLE safwat_private.hrms_employees (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_number text NOT NULL UNIQUE CHECK(length(btrim(employee_number)) > 0),
  candidate_profile_id uuid UNIQUE REFERENCES public.candidate_profiles(id) ON DELETE RESTRICT,
  onboarding_case_row_no bigint REFERENCES public.recruitment_cases(row_no) ON DELETE RESTRICT,
  employer_code text NOT NULL DEFAULT 'SAFWAT' CHECK(employer_code = 'SAFWAT'),
  employment_status text NOT NULL DEFAULT 'pending_verification'
    CHECK(employment_status IN ('pending_verification','probation','active','demobilized','exited')),
  verified_by uuid,
  verified_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK(employment_status = 'pending_verification' OR (verified_by IS NOT NULL AND verified_at IS NOT NULL))
);
CREATE INDEX hrms_employees_candidate_idx ON safwat_private.hrms_employees(candidate_profile_id)
 WHERE candidate_profile_id IS NOT NULL;

-- A transfer closes an episode and creates a new assignment. Do not edit the
-- old episode in place or infer employment changes from client changes.
CREATE TABLE safwat_private.hrms_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id uuid NOT NULL REFERENCES safwat_private.hrms_employees(id) ON DELETE RESTRICT,
  kind text NOT NULL CHECK(kind IN ('internal','client')),
  client_id uuid REFERENCES safwat_private.hrms_clients(id) ON DELETE RESTRICT,
  work_unit_id uuid,
  request_line_id uuid REFERENCES safwat_private.hrms_manpower_request_lines(id) ON DELETE RESTRICT,
  position_title text NOT NULL CHECK(length(btrim(position_title)) > 0),
  effective_from date NOT NULL,
  effective_to date,
  status text NOT NULL DEFAULT 'planned'
    CHECK(status IN ('planned','active','ended','cancelled')),
  recorded_at timestamptz NOT NULL DEFAULT now(),
  CHECK(effective_to IS NULL OR effective_to >= effective_from),
  CHECK((kind = 'internal' AND client_id IS NULL AND work_unit_id IS NULL AND request_line_id IS NULL)
     OR (kind = 'client' AND client_id IS NOT NULL)),
  FOREIGN KEY(work_unit_id,client_id) REFERENCES safwat_private.hrms_work_units(id,client_id) ON DELETE RESTRICT
);
CREATE INDEX hrms_assignments_employee_idx ON safwat_private.hrms_assignments(employee_id,effective_from);
CREATE INDEX hrms_assignments_client_idx ON safwat_private.hrms_assignments(client_id)
 WHERE client_id IS NOT NULL;
-- Provisional single-active-assignment business invariant (review before live rollout).
CREATE UNIQUE INDEX hrms_one_active_assignment_per_employee
 ON safwat_private.hrms_assignments(employee_id) WHERE status = 'active';

-- Prevent forged employee conversion to an unrelated candidate process.
-- Always use the already-normalized candidate UUID and row-based case identity.
CREATE FUNCTION safwat_private.hrms_verify_employee_source()
RETURNS trigger LANGUAGE plpgsql SET search_path TO '' AS $hrms$
BEGIN
 IF NEW.onboarding_case_row_no IS NOT NULL AND
   (NEW.candidate_profile_id IS NULL OR NOT EXISTS (
     SELECT 1 FROM public.recruitment_cases c WHERE c.row_no=NEW.onboarding_case_row_no
       AND c.candidate_profile_id=NEW.candidate_profile_id
   )) THEN
   RAISE EXCEPTION 'Employee candidate identity does not match onboarding process'
     USING ERRCODE='23514';
 END IF;
 IF TG_OP='UPDATE' AND (NEW.employee_number IS DISTINCT FROM OLD.employee_number
   OR NEW.candidate_profile_id IS DISTINCT FROM OLD.candidate_profile_id
   OR NEW.employer_code IS DISTINCT FROM OLD.employer_code) THEN
   RAISE EXCEPTION 'Permanent employee identity cannot be changed by a general edit'
     USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END;
$hrms$;
CREATE TRIGGER hrms_employee_source_guard
BEFORE INSERT OR UPDATE ON safwat_private.hrms_employees
FOR EACH ROW EXECUTE FUNCTION safwat_private.hrms_verify_employee_source();

-- Assignment request lines are owned by a client request; a worker cannot be
-- silently allocated to another client's approved requisition.
CREATE FUNCTION safwat_private.hrms_verify_assignment_line()
RETURNS trigger LANGUAGE plpgsql SET search_path TO '' AS $hrms$
BEGIN
 IF NEW.request_line_id IS NOT NULL AND NOT EXISTS (
   SELECT 1 FROM safwat_private.hrms_manpower_request_lines l
   JOIN safwat_private.hrms_manpower_requests r ON r.id=l.request_id
   WHERE l.id=NEW.request_line_id AND r.client_id=NEW.client_id
 ) THEN
   RAISE EXCEPTION 'Assignment request line and client must agree'
     USING ERRCODE='23514';
 END IF;
 IF TG_OP='UPDATE' AND (NEW.employee_id IS DISTINCT FROM OLD.employee_id
   OR NEW.kind IS DISTINCT FROM OLD.kind OR NEW.client_id IS DISTINCT FROM OLD.client_id
   OR NEW.work_unit_id IS DISTINCT FROM OLD.work_unit_id
   OR NEW.request_line_id IS DISTINCT FROM OLD.request_line_id
   OR NEW.position_title IS DISTINCT FROM OLD.position_title
   OR NEW.effective_from IS DISTINCT FROM OLD.effective_from) THEN
   RAISE EXCEPTION 'Assignments are historical episodes; create a new episode for transfers'
     USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END;
$hrms$;
CREATE TRIGGER hrms_assignment_client_guard
BEFORE INSERT OR UPDATE ON safwat_private.hrms_assignments
FOR EACH ROW EXECUTE FUNCTION safwat_private.hrms_verify_assignment_line();

-- Internal trigger functions have no callable API role privileges.
REVOKE ALL ON FUNCTION safwat_private.hrms_verify_employee_source() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION safwat_private.hrms_verify_assignment_line() FROM PUBLIC, anon, authenticated;

-- Zero default browser access. All HRMS tables have defense-in-depth RLS;
-- separate, minimized RPC and verified grants are prerequisites to any launch.
ALTER TABLE safwat_private.hrms_clients ENABLE ROW LEVEL SECURITY;
ALTER TABLE safwat_private.hrms_client_aliases ENABLE ROW LEVEL SECURITY;
ALTER TABLE safwat_private.hrms_work_units ENABLE ROW LEVEL SECURITY;
ALTER TABLE safwat_private.hrms_manpower_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE safwat_private.hrms_manpower_request_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE safwat_private.hrms_employees ENABLE ROW LEVEL SECURITY;
ALTER TABLE safwat_private.hrms_assignments ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE safwat_private.hrms_clients,
 safwat_private.hrms_client_aliases,
 safwat_private.hrms_work_units,
 safwat_private.hrms_manpower_requests,
 safwat_private.hrms_manpower_request_lines,
 safwat_private.hrms_employees,
 safwat_private.hrms_assignments
 FROM PUBLIC, anon, authenticated;
COMMIT;
