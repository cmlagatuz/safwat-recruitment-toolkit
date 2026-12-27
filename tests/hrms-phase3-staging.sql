-- Phase 3 synthetic-only PostgreSQL 17 acceptance. No real candidate/client data.
CREATE OR REPLACE FUNCTION pg_temp.phase3_expect_failure(stmt text, expected_state text)
RETURNS void LANGUAGE plpgsql AS $body$
DECLARE state text;
BEGIN
 BEGIN EXECUTE stmt;
 EXCEPTION WHEN OTHERS THEN
   GET STACKED DIAGNOSTICS state = RETURNED_SQLSTATE;
   IF state<>expected_state THEN
     RAISE EXCEPTION 'Expected SQLSTATE %; got %',expected_state,state;
   END IF;
   RETURN;
 END;
 RAISE EXCEPTION 'Expected error % but statement succeeded',expected_state;
END;
$body$;

DO $body$
DECLARE found integer;
BEGIN
 SELECT count(*) INTO found FROM pg_class c
 JOIN pg_namespace n ON n.oid=c.relnamespace
 WHERE n.nspname='safwat_private' AND c.relkind='r' AND c.relname LIKE 'hrms_%';
 IF found<>12 THEN RAISE EXCEPTION 'Expected 12 non-redundant private HRMS entities, got %',found;END IF;
 IF EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='safwat_private' AND c.relkind='r'
       AND c.relname LIKE 'hrms_%' AND NOT c.relrowsecurity)
 THEN RAISE EXCEPTION 'Private HRMS entity lacks RLS';END IF;
 IF has_table_privilege('anon','safwat_private.hrms_client_contacts','select')
 OR has_table_privilege('authenticated','safwat_private.hrms_recruitment_agencies','select')
 OR has_table_privilege('authenticated','safwat_private.hrms_sourcing_events','insert')
 OR has_table_privilege('authenticated','safwat_private.hrms_interviews','select')
 OR has_table_privilege('authenticated','safwat_private.hrms_request_status_events','delete')
 THEN RAISE EXCEPTION 'Unreviewed browser permissions on Phase 3 entities';END IF;
END;
$body$;

BEGIN;
-- Minimal synthetic recruitment process includes the raw case client label.
-- This ALTER is a transactional TEST fixture only; it is rolled back below.
ALTER TABLE public.recruitment_cases ADD COLUMN data jsonb NOT NULL DEFAULT '{}'::jsonb;
INSERT INTO public.candidate_profiles(id) VALUES('00000000-0000-4000-8000-000000000501');
INSERT INTO public.recruitment_cases(row_no,candidate_profile_id,data)
VALUES(901,'00000000-0000-4000-8000-000000000501','{"client":"Demo Client A"}');
INSERT INTO safwat_private.hrms_clients(id,client_code,legal_name) VALUES
 ('00000000-0000-4000-8000-000000000101','DEMO-A','Synthetic Legal Client A'),
 ('00000000-0000-4000-8000-000000000102','DEMO-B','Synthetic Legal Client B');
INSERT INTO safwat_private.hrms_client_aliases(id,source,legacy_label,normalized_label,review_status,client_id,evidence_ref,reviewed_by,reviewed_at)
VALUES('00000000-0000-4000-8000-000000000601','case','Demo Client A','demo client a','approved',
 '00000000-0000-4000-8000-000000000101','synthetic-proof-1','00000000-0000-4000-8000-000000000999',now());

INSERT INTO safwat_private.hrms_client_contacts(id,client_id,contact_name,email)
 VALUES('00000000-0000-4000-8000-000000000201','00000000-0000-4000-8000-000000000101','Synthetic Contact','synthetic@example.test');
SELECT pg_temp.phase3_expect_failure($s$
 INSERT INTO safwat_private.hrms_client_contacts(client_id,contact_name)
 VALUES('00000000-0000-4000-8000-000000000101','No contact method')
$s$,'23514');
INSERT INTO safwat_private.hrms_work_units(id,client_id,kind,unit_code,display_name)
 VALUES('00000000-0000-4000-8000-000000000202','00000000-0000-4000-8000-000000000101','project','PROJECT-A','Synthetic Project A');
INSERT INTO safwat_private.hrms_manpower_requests(id,request_number,client_id,work_unit_id,requested_on,status)
VALUES('00000000-0000-4000-8000-000000000301','RQ-SYN-01','00000000-0000-4000-8000-000000000101',
'00000000-0000-4000-8000-000000000202',current_date,'approved');
INSERT INTO safwat_private.hrms_manpower_request_lines(id,request_id,position_title,nationality_requirement,quantity)
 VALUES('00000000-0000-4000-8000-000000000302','00000000-0000-4000-8000-000000000301','Synthetic Technician','PH',4);
INSERT INTO safwat_private.hrms_recruitment_agencies(id,agency_code,legal_name,country)
VALUES('00000000-0000-4000-8000-000000000401','SYN-PH-01','Synthetic Agency','Philippines');

-- No inferred sourcing relationship from matching dates/positions/names.
SELECT pg_temp.phase3_expect_failure($s$
 INSERT INTO safwat_private.hrms_sourcing_events(request_line_id,agency_id,case_row_no,client_mapping_evidence_ref,status)
 VALUES('00000000-0000-4000-8000-000000000302',
 '00000000-0000-4000-8000-000000000401',901,'made-up-evidence','verified')
$s$,'23514');

INSERT INTO safwat_private.hrms_sourcing_events
 (id,request_line_id,agency_id,case_row_no,client_mapping_evidence_ref,status)
VALUES('00000000-0000-4000-8000-000000000701',
 '00000000-0000-4000-8000-000000000302',
 '00000000-0000-4000-8000-000000000401',901,'synthetic-proof-1','verified');
SELECT pg_temp.phase3_expect_failure($s$
 INSERT INTO safwat_private.hrms_sourcing_events(request_line_id,agency_id,case_row_no,client_mapping_evidence_ref,status)
 VALUES('00000000-0000-4000-8000-000000000302',
 '00000000-0000-4000-8000-000000000401',901,'synthetic-proof-1','verified')
$s$,'23505');

-- A client transfer in the source case cannot silently retain the association.
UPDATE public.recruitment_cases SET data='{"client":"Demo Client B"}'::jsonb WHERE row_no=901;
SELECT pg_temp.phase3_expect_failure($s$
 UPDATE safwat_private.hrms_sourcing_events SET status='proposed'
 WHERE id='00000000-0000-4000-8000-000000000701'
$s$,'23514');
UPDATE public.recruitment_cases SET data='{"client":"Demo Client A"}'::jsonb WHERE row_no=901;

INSERT INTO safwat_private.hrms_interviews
(id,sourcing_event_id,starts_at,duration_minutes,status)
VALUES('00000000-0000-4000-8000-000000000801','00000000-0000-4000-8000-000000000701','2027-01-05 08:00:00+00',30,'scheduled');
SELECT pg_temp.phase3_expect_failure($s$
 INSERT INTO safwat_private.hrms_interviews(sourcing_event_id,starts_at,duration_minutes,status)
 VALUES('00000000-0000-4000-8000-000000000701','2027-01-05 08:00:00+00',30,'scheduled')
$s$,'23505');
SELECT pg_temp.phase3_expect_failure($s$
 INSERT INTO safwat_private.hrms_interviews(sourcing_event_id,starts_at,duration_minutes)
 VALUES('00000000-0000-4000-8000-000000000701','2027-01-05 09:00:00+00',3)
$s$,'23514');

INSERT INTO safwat_private.hrms_request_status_events
(id,request_id,from_status,to_status,evidence_ref,recorded_by)
VALUES('00000000-0000-4000-8000-000000000901',
 '00000000-0000-4000-8000-000000000301',
 'submitted','approved','synthetic-request-approval','00000000-0000-4000-8000-000000000999');
SELECT pg_temp.phase3_expect_failure($s$
 UPDATE safwat_private.hrms_request_status_events SET evidence_ref='rewrite'
 WHERE id='00000000-0000-4000-8000-000000000901'
$s$,'23514');
SELECT pg_temp.phase3_expect_failure($s$
 DELETE FROM safwat_private.hrms_request_status_events
 WHERE id='00000000-0000-4000-8000-000000000901'
$s$,'23514');
DO $body$
BEGIN
 IF (SELECT count(*) FROM safwat_private.hrms_sourcing_events)<>1 OR
    (SELECT count(*) FROM safwat_private.hrms_interviews)<>1 OR
    (SELECT count(*) FROM safwat_private.hrms_request_status_events)<>1
 THEN RAISE EXCEPTION 'Staging source/interview/history not isolated';END IF;
END;
$body$;
ROLLBACK;
DO $body$
BEGIN
 IF (SELECT count(*) FROM safwat_private.hrms_client_contacts)<>0 OR
 (SELECT count(*) FROM safwat_private.hrms_recruitment_agencies)<>0 OR
 (SELECT count(*) FROM safwat_private.hrms_sourcing_events)<>0 OR
 (SELECT count(*) FROM safwat_private.hrms_interviews)<>0 OR
 (SELECT count(*) FROM safwat_private.hrms_request_status_events)<>0 OR
 (SELECT count(*) FROM safwat_private.hrms_clients)<>0
 THEN RAISE EXCEPTION 'Phase 3 synthetic data survived transaction rollback';END IF;
END;
$body$;
SELECT 'Phase 3 private entities, approved aliases, cross-client negatives, immutable history and rollback PASS' AS result;
