-- Synthetic recovery rehearsal: never seed or dump production records.
INSERT INTO public.candidate_profiles(id) VALUES ('00000000-0000-4000-8000-000000000401');
INSERT INTO public.recruitment_cases(row_no,candidate_profile_id) VALUES(1,'00000000-0000-4000-8000-000000000401');
INSERT INTO safwat_private.hrms_clients(id,client_code,legal_name) VALUES
('00000000-0000-4000-8000-000000000101','DEMOA','Synthetic Client A'),
('00000000-0000-4000-8000-000000000102','DEMOB','Synthetic Client B');
INSERT INTO safwat_private.hrms_client_aliases(client_id,source,legacy_label,normalized_label,review_status,evidence_ref,reviewed_by,reviewed_at)
 VALUES ('00000000-0000-4000-8000-000000000101','case','DEMO CLIENT A','demo client a','approved','synthetic-reviewed','00000000-0000-4000-8000-000000000999',now());
INSERT INTO safwat_private.hrms_work_units(id,client_id,kind,unit_code,display_name)
 VALUES ('00000000-0000-4000-8000-000000000201','00000000-0000-4000-8000-000000000101','site','A-S1','Synthetic site A1');
INSERT INTO safwat_private.hrms_manpower_requests(id,request_number,client_id,work_unit_id,requested_on,status)
 VALUES ('00000000-0000-4000-8000-000000000301','RQ-DEMO-01','00000000-0000-4000-8000-000000000101','00000000-0000-4000-8000-000000000201',current_date,'approved');
INSERT INTO safwat_private.hrms_manpower_request_lines(request_id,position_title,quantity)
 VALUES ('00000000-0000-4000-8000-000000000301','Synthetic technician',3);
INSERT INTO safwat_private.hrms_employees(id,employee_number,candidate_profile_id,onboarding_case_row_no,employment_status,verified_by,verified_at)
 VALUES ('00000000-0000-4000-8000-000000000402','EMP-DEMO-001','00000000-0000-4000-8000-000000000401',1,'active','00000000-0000-4000-8000-000000000999',now());
INSERT INTO safwat_private.hrms_assignments(employee_id,kind,client_id,work_unit_id,position_title,effective_from,status)
 VALUES ('00000000-0000-4000-8000-000000000402','client','00000000-0000-4000-8000-000000000101',
 '00000000-0000-4000-8000-000000000201','Synthetic technician',current_date,'active');
