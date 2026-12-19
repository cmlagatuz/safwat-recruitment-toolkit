-- PHASE 2 STAGING ONLY. All IDs and labels below are fabricated.
CREATE OR REPLACE FUNCTION pg_temp.expect_failure(statement text, expected_state text)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE got_state text;
BEGIN
  BEGIN
    EXECUTE statement;
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS got_state = RETURNED_SQLSTATE;
    IF got_state <> expected_state THEN
      RAISE EXCEPTION 'Expected SQLSTATE %, got % for synthetic SQL',expected_state,got_state;
    END IF;
    RETURN;
  END;
  RAISE EXCEPTION 'Expected SQLSTATE % but statement succeeded',expected_state;
END;
$$;

DO $$
DECLARE missing integer;
BEGIN
 SELECT count(*) INTO missing FROM pg_class c
 JOIN pg_namespace n ON n.oid=c.relnamespace
 WHERE n.nspname='safwat_private' AND c.relname LIKE 'hrms_%'
 AND c.relkind='r' AND NOT c.relrowsecurity;
 IF missing<>0 THEN RAISE EXCEPTION 'HRMS tables lack RLS';END IF;
 IF EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relname IN ('candidate_profiles','recruitment_cases') AND NOT c.relrowsecurity)
 THEN RAISE EXCEPTION 'Public synthetic stubs lack RLS';END IF;
 IF has_table_privilege('anon','public.candidate_profiles','select')
 OR has_table_privilege('authenticated','public.recruitment_cases','select')
 THEN RAISE EXCEPTION 'Synthetic public recruitment stubs accessible without reviewed role policies';END IF;
 IF (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
     WHERE n.nspname='safwat_private' AND c.relkind='r' AND c.relname LIKE 'hrms_%')<>7
 THEN RAISE EXCEPTION 'Expected exactly 7 single-responsibility HRMS tables';END IF;
 IF has_table_privilege('authenticated','safwat_private.hrms_employees','select')
 OR has_table_privilege('anon','safwat_private.hrms_employees','select')
 OR has_table_privilege('authenticated','safwat_private.hrms_clients','select')
 OR has_table_privilege('authenticated','safwat_private.hrms_assignments','insert')
 THEN RAISE EXCEPTION 'Staged HRMS records exposed to browser roles';END IF;
END$$;

BEGIN;
INSERT INTO safwat_private.hrms_clients(id,client_code,legal_name) VALUES
 ('00000000-0000-4000-8000-000000000101','DEMOA','Synthetic Client A'),
 ('00000000-0000-4000-8000-000000000102','DEMOB','Synthetic Client B');

INSERT INTO safwat_private.hrms_client_aliases(id,client_id,source,legacy_label,normalized_label,review_status,evidence_ref,reviewed_by,reviewed_at)
 VALUES ('00000000-0000-4000-8000-000000000111','00000000-0000-4000-8000-000000000101',
 'case','DEMO CLIENT A','demo client a','approved','synthetic-review-1',
 '00000000-0000-4000-8000-000000000999',now());
-- Unreviewed ambiguity is retained; never silently use it as a canonical FK.
INSERT INTO safwat_private.hrms_client_aliases(id,client_id,source,legacy_label,normalized_label,review_status)
 VALUES ('00000000-0000-4000-8000-000000000112','00000000-0000-4000-8000-000000000102',
 'case',' demo client A ','demo client a','pending');
SELECT pg_temp.expect_failure($x$
 INSERT INTO safwat_private.hrms_client_aliases(client_id,source,legacy_label,normalized_label,review_status,evidence_ref,reviewed_by,reviewed_at)
 VALUES ('00000000-0000-4000-8000-000000000102','case','demo client a','demo client a','approved','synthetic-review-conflict','00000000-0000-4000-8000-000000000999',now())
$x$,'23505');
SELECT pg_temp.expect_failure($x$
 INSERT INTO safwat_private.hrms_client_aliases(source,legacy_label,normalized_label,review_status)
 VALUES ('case','unapproved demo','unapproved demo','approved')
$x$,'23514');

INSERT INTO safwat_private.hrms_work_units(id,client_id,kind,unit_code,display_name)
 VALUES ('00000000-0000-4000-8000-000000000201','00000000-0000-4000-8000-000000000101','site','A-S1','Synthetic site A1');
SELECT pg_temp.expect_failure($x$
 INSERT INTO safwat_private.hrms_work_units(client_id,parent_id,kind,unit_code,display_name)
 VALUES ('00000000-0000-4000-8000-000000000102','00000000-0000-4000-8000-000000000201','site','B-S1','Foreign parent forbidden')
$x$,'23503');

INSERT INTO safwat_private.hrms_manpower_requests(id,request_number,client_id,work_unit_id,requested_on,status)
 VALUES ('00000000-0000-4000-8000-000000000301','RQ-DEMO-01','00000000-0000-4000-8000-000000000101','00000000-0000-4000-8000-000000000201',current_date,'approved');
SELECT pg_temp.expect_failure($x$
 INSERT INTO safwat_private.hrms_manpower_requests(request_number,client_id,work_unit_id,requested_on)
 VALUES ('RQ-DEMO-FOREIGN','00000000-0000-4000-8000-000000000102','00000000-0000-4000-8000-000000000201',current_date)
$x$,'23503');
INSERT INTO safwat_private.hrms_manpower_request_lines(id,request_id,position_title,nationality_requirement,quantity)
 VALUES ('00000000-0000-4000-8000-000000000302','00000000-0000-4000-8000-000000000301','Synthetic technician','DEMO',3);
SELECT pg_temp.expect_failure($x$
 INSERT INTO safwat_private.hrms_manpower_request_lines(request_id,position_title,quantity)
 VALUES ('00000000-0000-4000-8000-000000000301','Impossible negative headcount',0)
$x$,'23514');

INSERT INTO public.candidate_profiles(id) VALUES ('00000000-0000-4000-8000-000000000401'),('00000000-0000-4000-8000-000000000403');
INSERT INTO public.recruitment_cases(row_no,candidate_profile_id) VALUES(1,'00000000-0000-4000-8000-000000000401'),(2,'00000000-0000-4000-8000-000000000403');
SELECT pg_temp.expect_failure($x$
 INSERT INTO safwat_private.hrms_employees(employee_number,candidate_profile_id,onboarding_case_row_no,employment_status,verified_by,verified_at)
 VALUES ('EMP-DEMO-FORGED','00000000-0000-4000-8000-000000000403',1,'active','00000000-0000-4000-8000-000000000999',now())
$x$,'23514');
INSERT INTO safwat_private.hrms_employees(id,employee_number,candidate_profile_id,onboarding_case_row_no,employment_status,verified_by,verified_at)
 VALUES ('00000000-0000-4000-8000-000000000402','EMP-DEMO-001','00000000-0000-4000-8000-000000000401',1,'active','00000000-0000-4000-8000-000000000999',now());
SELECT pg_temp.expect_failure($x$
 INSERT INTO safwat_private.hrms_employees(employee_number,candidate_profile_id)
 VALUES ('EMP-DEMO-002','00000000-0000-4000-8000-000000000401')
$x$,'23505');
SELECT pg_temp.expect_failure($x$
 INSERT INTO safwat_private.hrms_employees(employee_number,employment_status)
 VALUES ('EMP-DEMO-003','active')
$x$,'23514');
SELECT pg_temp.expect_failure($x$
 INSERT INTO safwat_private.hrms_employees(employee_number,employer_code)
 VALUES ('EMP-DEMO-004','OTHER-EMPLOYER')
$x$,'23514');

SELECT pg_temp.expect_failure($x$
 UPDATE safwat_private.hrms_employees SET employee_number='EMP-CHANGED' WHERE id='00000000-0000-4000-8000-000000000402'
$x$,'23514');

INSERT INTO safwat_private.hrms_assignments(id,employee_id,kind,client_id,work_unit_id,position_title,effective_from,status)
 VALUES ('00000000-0000-4000-8000-000000000501','00000000-0000-4000-8000-000000000402','client',
 '00000000-0000-4000-8000-000000000101','00000000-0000-4000-8000-000000000201','Synthetic technician',current_date,'active');
SELECT pg_temp.expect_failure($x$
 INSERT INTO safwat_private.hrms_assignments(employee_id,kind,client_id,position_title,effective_from,status)
 VALUES ('00000000-0000-4000-8000-000000000402','client','00000000-0000-4000-8000-000000000102','Overlapping active',current_date,'active')
$x$,'23505');
SELECT pg_temp.expect_failure($x$
 INSERT INTO safwat_private.hrms_assignments(employee_id,kind,client_id,work_unit_id,position_title,effective_from,status)
 VALUES ('00000000-0000-4000-8000-000000000402','client',
 '00000000-0000-4000-8000-000000000102','00000000-0000-4000-8000-000000000201','Wrong client site',current_date,'planned')
$x$,'23503');
SELECT pg_temp.expect_failure($x$
 INSERT INTO safwat_private.hrms_assignments(employee_id,kind,client_id,request_line_id,position_title,effective_from,status)
 VALUES ('00000000-0000-4000-8000-000000000402','client','00000000-0000-4000-8000-000000000102',
 '00000000-0000-4000-8000-000000000302','Forged client request line',current_date,'planned')
$x$,'23514');
-- A transfer must retain the ended historical episode and create a new one.
UPDATE safwat_private.hrms_assignments SET status='ended', effective_to=current_date
 WHERE id='00000000-0000-4000-8000-000000000501';
INSERT INTO safwat_private.hrms_assignments(id,employee_id,kind,client_id,position_title,effective_from,status)
 VALUES ('00000000-0000-4000-8000-000000000502','00000000-0000-4000-8000-000000000402',
 'client','00000000-0000-4000-8000-000000000102','Synthetic transfer',current_date,'active');
SELECT pg_temp.expect_failure($x$
 UPDATE safwat_private.hrms_assignments SET client_id='00000000-0000-4000-8000-000000000102'
 WHERE id='00000000-0000-4000-8000-000000000501'
$x$,'23514');
DO $$
BEGIN
 IF (SELECT count(*) FROM safwat_private.hrms_assignments
     WHERE employee_id='00000000-0000-4000-8000-000000000402')<>2
 THEN RAISE EXCEPTION 'Historical assignment episode lost';END IF;
 IF (SELECT count(*) FROM safwat_private.hrms_assignments
     WHERE employee_id='00000000-0000-4000-8000-000000000402' AND status='active')<>1
 THEN RAISE EXCEPTION 'Employee has multiple active assignments';END IF;
END$$;
ROLLBACK;
-- Rollback restores the complete empty staging baseline.
DO $$
BEGIN
 IF (SELECT count(*) FROM safwat_private.hrms_employees)<>0 OR
    (SELECT count(*) FROM safwat_private.hrms_assignments)<>0 OR
    (SELECT count(*) FROM safwat_private.hrms_clients)<>0
 THEN RAISE EXCEPTION 'Transactional rollback left synthetic records';END IF;
END$$;
SELECT 'HRMS Phase 2 ephemeral PostgreSQL constraints, default-deny and rollback PASS' AS staging_result;
