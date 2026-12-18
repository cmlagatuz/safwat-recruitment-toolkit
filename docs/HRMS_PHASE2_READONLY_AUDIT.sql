-- SAFWAT HRMS Phase 2 — READ-ONLY metadata/integrity audit
-- Safe: aggregate counts and schema metadata only. Do not SELECT names,
-- passport numbers, client labels, staff emails or private JSON contents.
-- Production write access is NOT authorized by this file.
BEGIN READ ONLY;
SELECT (SELECT max(revision) FROM public.workspace_state) AS workspace_revision,
       (SELECT count(*) FROM public.recruitment_cases) AS recruitment_cases,
       (SELECT count(*) FROM public.candidate_profiles) AS candidate_profiles,
       (SELECT count(*) FROM public.visa_records) AS visa_records,
       (SELECT count(*) FROM public.staff_profiles) AS staff_profiles,
       (SELECT count(*) FROM public.recruitment_cases WHERE candidate_profile_id IS NULL) AS cases_without_profile,
       (SELECT count(*) FROM (SELECT candidate_number FROM public.candidate_profiles GROUP BY candidate_number HAVING count(*) > 1) d) AS duplicate_candidate_numbers,
       (SELECT count(*) FROM (SELECT case_id FROM public.recruitment_cases WHERE case_id IS NOT NULL GROUP BY case_id HAVING count(*) > 1) d) AS duplicate_case_business_ids,
       (SELECT count(*) FROM public.visa_records WHERE linked_case_row_no IS NOT NULL) AS normalized_visa_links,
       (SELECT count(*) FROM public.visa_records v WHERE v.linked_case_row_no IS NOT NULL
         AND NOT EXISTS (SELECT 1 FROM public.recruitment_cases c WHERE c.row_no = v.linked_case_row_no)) AS orphaned_visa_links,
       (SELECT count(DISTINCT lower(btrim(client))) FROM public.recruitment_cases WHERE nullif(btrim(client),'') IS NOT NULL) AS recruitment_client_labels,
       (SELECT count(DISTINCT lower(btrim(client))) FROM public.visa_records WHERE nullif(btrim(client),'') IS NOT NULL) AS visa_client_labels;
SELECT t.table_name, c.relrowsecurity AS rls_enabled,
       (SELECT count(*) FROM pg_policies p WHERE p.schemaname = 'public' AND p.tablename = t.table_name) AS rls_policy_count
FROM information_schema.tables t
JOIN pg_class c ON c.relname = t.table_name AND c.relnamespace = 'public'::regnamespace
WHERE t.table_schema = 'public' AND t.table_type = 'BASE TABLE'
ORDER BY t.table_name;
SELECT tc.table_name AS source_table, tc.constraint_name, ccu.table_name AS referenced_table
FROM information_schema.table_constraints tc
JOIN information_schema.constraint_column_usage ccu
  ON ccu.constraint_name = tc.constraint_name AND ccu.constraint_schema = tc.constraint_schema
WHERE tc.table_schema = 'public' AND tc.constraint_type = 'FOREIGN KEY'
ORDER BY tc.table_name, tc.constraint_name;
COMMIT;