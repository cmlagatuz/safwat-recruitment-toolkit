-- Verify exact synthetic structural restoration and default-deny policy.
DO $$
DECLARE n integer;
BEGIN
 IF (SELECT count(*) FROM safwat_private.hrms_clients)<>2
 OR (SELECT count(*) FROM safwat_private.hrms_client_aliases)<>1
 OR (SELECT count(*) FROM safwat_private.hrms_work_units)<>1
 OR (SELECT count(*) FROM safwat_private.hrms_manpower_requests)<>1
 OR (SELECT count(*) FROM safwat_private.hrms_manpower_request_lines)<>1
 OR (SELECT count(*) FROM safwat_private.hrms_employees)<>1
 OR (SELECT count(*) FROM safwat_private.hrms_assignments)<>1
 THEN RAISE EXCEPTION 'Restored HRMS counts differ from synthetic seed';END IF;
 IF (SELECT count(*) FROM public.candidate_profiles)<>1
 OR (SELECT count(*) FROM public.recruitment_cases)<>1
 THEN RAISE EXCEPTION 'Source candidate relationships lost during restore';END IF;
 SELECT count(*) INTO n
 FROM safwat_private.hrms_assignments a
 JOIN safwat_private.hrms_clients c ON c.id=a.client_id
 JOIN safwat_private.hrms_employees e ON e.id=a.employee_id
 JOIN public.candidate_profiles p ON p.id=e.candidate_profile_id;
 IF n<>1 THEN RAISE EXCEPTION 'Restored assignment/candidate FK graph inconsistent';END IF;
 IF has_table_privilege('authenticated','safwat_private.hrms_employees','select')
 OR has_table_privilege('anon','safwat_private.hrms_employees','select')
 THEN RAISE EXCEPTION 'Restored HRMS table unexpectedly exposed';END IF;
 IF (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
     WHERE n.nspname='safwat_private' AND c.relkind='r'
     AND c.relname LIKE 'hrms_%' AND c.relrowsecurity)<>7
 THEN RAISE EXCEPTION 'Restored HRMS row-level security missing';END IF;
END$$;
SELECT 'Synthetic backup and recovery rehearsal PASS (no production data)' AS recovery_result;
