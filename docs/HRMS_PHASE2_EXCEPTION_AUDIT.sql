-- SAFWAT HRMS Phase 2 — aggregate-only historical association audit.
-- No candidate/visa names, passports, raw business identifiers, or client labels.
-- Source JSON remains preserved. This report DOES NOT relink historical cases.
BEGIN READ ONLY;
WITH case_raw AS (
 SELECT c.row_no,c.client,nullif(btrim(c.data->>'linkedVisaId'),'') raw_visa_id
 FROM public.recruitment_cases c
), case_joined AS (
 SELECT c.*,v.row_no visa_row_no,v.client visa_client,v.linked_case_row_no
 FROM case_raw c LEFT JOIN public.visa_records v ON v.visa_id=c.raw_visa_id
 WHERE c.raw_visa_id IS NOT NULL
)
SELECT count(*) case_raw_links,
 count(*) FILTER(WHERE visa_row_no IS NULL) missing_visa,
 count(*) FILTER(WHERE visa_row_no IS NOT NULL AND lower(btrim(client)) <> lower(btrim(visa_client))) cross_client_raw_links,
 count(*) FILTER(WHERE visa_row_no IS NOT NULL AND lower(btrim(client))=lower(btrim(visa_client))
   AND linked_case_row_no IS DISTINCT FROM row_no) same_client_not_recipient,
 count(*) FILTER(WHERE linked_case_row_no=row_no) verified_normalized_pairs
FROM case_joined;
WITH visa_raw AS(
 SELECT v.row_no,v.client,nullif(btrim(v.data->>'linkedRecruitmentCaseId'),'') raw_case_id,v.linked_case_row_no,
   (SELECT count(*) FROM public.recruitment_cases c WHERE c.case_id=v.data->>'linkedRecruitmentCaseId') match_count,
   (SELECT count(*) FROM public.recruitment_cases c WHERE c.case_id=v.data->>'linkedRecruitmentCaseId'
      AND lower(btrim(c.client))=lower(btrim(v.client))) same_client_count
 FROM public.visa_records v
)
SELECT count(*) FILTER(WHERE raw_case_id IS NOT NULL) raw_visa_case_references,
 count(*) FILTER(WHERE raw_case_id IS NOT NULL AND linked_case_row_no IS NULL) quarantined_visa_references,
 count(*) FILTER(WHERE raw_case_id IS NOT NULL AND match_count=0) missing_case_references,
 count(*) FILTER(WHERE raw_case_id IS NOT NULL AND match_count>1) ambiguous_business_id_references,
 count(*) FILTER(WHERE raw_case_id IS NOT NULL AND match_count=1 AND same_client_count=0) cross_client_visa_references
FROM visa_raw;
COMMIT;
