-- SAFWAT Super Admin Client correction workflow: normalizes unassigned source
-- Clients and automatically records reason for verified unrestricted Super Admins.
-- Preserves CAS, row IDs, linked-partner verification, deployed restrictions,
-- immutable audit event and original workspace-save guards.
-- This replaces only the existing audited RPC, not any recruitment/visa rows.
DO $preflight$
BEGIN
 IF to_regprocedure('public.safwat_reallocate_clients(bigint,jsonb,text,text)') IS NULL
 THEN RAISE EXCEPTION 'Expected Client correction RPC missing'; END IF;
END;
$preflight$;
CREATE OR REPLACE FUNCTION public.safwat_reallocate_clients(
  p_expected_revision bigint, p_records jsonb, p_new_client text, p_reason text
) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path TO ''
SET statement_timeout TO '30s'
AS $reallocate$
DECLARE
 actor uuid := (SELECT auth.uid());
 active_role text;
 original_revision bigint;
 label text := pg_catalog.btrim(p_new_client);
 justification text := pg_catalog.btrim(p_reason);
 item jsonb; k text; row_num integer; old_name text; identity text; expected_name text;
 record jsonb; v_row integer; c_row integer; counter integer; partner_client text;
 visa_rows integer[] := ARRAY[]::integer[]; case_rows integer[] := ARRAY[]::integer[];
 modifications jsonb := '[]'::jsonb;
 batch_token uuid := pg_catalog.gen_random_uuid();
 next_audit integer;
 linked_id text; ref_id text;
BEGIN
 IF actor IS NULL OR NOT safwat_private.authorized('edit',NULL) THEN
  RAISE EXCEPTION 'A verified approved administrator is required' USING ERRCODE='42501';
 END IF;
 SELECT p.role INTO active_role FROM public.staff_profiles p
 JOIN auth.users a ON a.id=p.user_id
 WHERE p.user_id=actor AND p.approval_status='approved' AND p.disabled=false
   AND p.client_scopes IS NULL AND a.email_confirmed_at IS NOT NULL;
 IF active_role NOT IN ('admin','super_admin') OR active_role IS NULL THEN
  RAISE EXCEPTION 'Only unrestricted approved administrators may correct Client allocations' USING ERRCODE='42501';
 END IF;
 IF p_records IS NULL OR pg_catalog.jsonb_typeof(p_records)<>'array'
  OR pg_catalog.jsonb_array_length(p_records) NOT BETWEEN 1 AND 200
  OR pg_catalog.pg_column_size(p_records)>70000
  OR p_new_client IS NULL OR label='' OR pg_catalog.length(label)>160
 THEN RAISE EXCEPTION 'Select 1–200 exact records and an existing Client' USING ERRCODE='22023';END IF;
 -- A verified unrestricted Super Administrator needs no extra approval
 -- form: record the reason automatically while retaining server-side audit.
 IF active_role='super_admin' AND (justification IS NULL OR justification='') THEN
  justification:='Super Administrator bulk Client allocation (automatic audit)';
 END IF;
 IF justification IS NULL OR pg_catalog.length(justification) NOT BETWEEN 8 AND 500 THEN
  RAISE EXCEPTION 'Correction reason is required for non-Super Admins (8–500 characters)' USING ERRCODE='22023';
 END IF;
 IF NOT EXISTS (
  SELECT 1 FROM public.visa_records v WHERE v.client=label
  UNION ALL
  SELECT 1 FROM public.recruitment_cases c WHERE c.client=label
 ) THEN RAISE EXCEPTION 'Choose an existing exact Client label; new legal Client names require verification' USING ERRCODE='22023';END IF;
 SELECT revision INTO original_revision FROM public.workspace_state WHERE id=1 FOR UPDATE;
 IF original_revision IS DISTINCT FROM p_expected_revision THEN
  RAISE EXCEPTION 'Workspace revision changed; refresh before correcting any Client' USING ERRCODE='40001';
 END IF;

 FOR item IN SELECT value FROM pg_catalog.jsonb_array_elements(p_records) AS t(value) LOOP
  k:=item->>'kind'; identity:=item->>'id'; expected_name:=item->>'fromClient';
  IF pg_catalog.jsonb_typeof(item)<>'object' OR k NOT IN ('visa','case')
     OR (item->>'rowNo') !~ '^[1-9][0-9]{0,6}$'
     OR NULLIF(identity,'') IS NULL OR expected_name IS NULL
  THEN RAISE EXCEPTION 'Each selected record must have a canonical kind, row position, ID and original Client' USING ERRCODE='22023';END IF;
  row_num:=(item->>'rowNo')::integer;
  IF k='visa' THEN
   IF row_num=ANY(visa_rows) THEN RAISE EXCEPTION 'Duplicate visa row in selection' USING ERRCODE='23514';END IF;
   SELECT v.data,v.visa_id,v.client INTO record,ref_id,old_name
     FROM public.visa_records v WHERE v.row_no=row_num FOR UPDATE;
   visa_rows:=pg_catalog.array_append(visa_rows,row_num);
  ELSE
   IF row_num=ANY(case_rows) THEN RAISE EXCEPTION 'Duplicate recruitment process in selection' USING ERRCODE='23514';END IF;
   SELECT c.data,c.case_id,c.client INTO record,ref_id,old_name
     FROM public.recruitment_cases c WHERE c.row_no=row_num FOR UPDATE;
   case_rows:=pg_catalog.array_append(case_rows,row_num);
   -- A deployment belongs to a historical assignment episode, not a
   -- clerical allocation; it must use a separate reviewed transfer process.
   IF pg_catalog.upper(pg_catalog.btrim(record->>'stage'))='DEPLOYED'
     THEN RAISE EXCEPTION 'A deployed candidate requires a reviewed assignment-transfer process; no Client changed' USING ERRCODE='23514';END IF;
  END IF;
  IF record IS NULL OR ref_id IS DISTINCT FROM identity
     OR COALESCE(pg_catalog.btrim(old_name),'') IS DISTINCT FROM pg_catalog.btrim(expected_name) THEN
   RAISE EXCEPTION 'Selected % row % has changed identity or Client; reload before retry',k,row_num USING ERRCODE='40001';
  END IF;
  IF old_name=label THEN
   RAISE EXCEPTION 'Selected % row % already belongs to the destination Client; remove it from selection',k,row_num USING ERRCODE='23514';
  END IF;
  modifications:=modifications||pg_catalog.jsonb_build_array(
   pg_catalog.jsonb_build_object('kind',k,'rowNo',row_num,'id',identity,'fromClient',old_name,'toClient',label));
 END LOOP;

 -- Any historical forward/reverse linkage requires BOTH exact rows in this
 -- one transaction. Never detach, guess a match, or repair quarantined links.
 FOREACH row_num IN ARRAY visa_rows LOOP
  SELECT v.data,v.visa_id,v.client,v.linked_case_row_no
    INTO record,identity,old_name,c_row FROM public.visa_records v WHERE v.row_no=row_num;
  IF c_row IS NOT NULL THEN
   IF NOT c_row=ANY(case_rows) THEN RAISE EXCEPTION 'Linked visa % needs its exact recruitment case included',identity USING ERRCODE='23514';END IF;
   SELECT c.client INTO partner_client FROM public.recruitment_cases c WHERE c.row_no=c_row;
   IF COALESCE(pg_catalog.btrim(partner_client),'') IS DISTINCT FROM COALESCE(pg_catalog.btrim(old_name),'') THEN RAISE EXCEPTION 'Historical cross-client link requires manual reconciliation' USING ERRCODE='23514';END IF;
  END IF;
  linked_id:=NULLIF(record->>'linkedRecruitmentCaseId','');
  IF linked_id IS NOT NULL THEN
   SELECT pg_catalog.count(*),pg_catalog.min(c.row_no),pg_catalog.min(c.client)
     INTO counter,c_row,partner_client FROM public.recruitment_cases c WHERE c.case_id=linked_id;
   IF counter<>1 OR NOT c_row=ANY(case_rows) OR COALESCE(pg_catalog.btrim(partner_client),'') IS DISTINCT FROM COALESCE(pg_catalog.btrim(old_name),'')
   THEN RAISE EXCEPTION 'Visa % has a missing, ambiguous, or unselected recruitment linkage',identity USING ERRCODE='23514';END IF;
  END IF;
  FOR c_row,partner_client IN SELECT c.row_no,c.client FROM public.recruitment_cases c
    WHERE c.data->>'linkedVisaId'=identity LOOP
   IF NOT c_row=ANY(case_rows) OR COALESCE(pg_catalog.btrim(partner_client),'') IS DISTINCT FROM COALESCE(pg_catalog.btrim(old_name),'')
   THEN RAISE EXCEPTION 'Visa % has a reverse recruitment link that was not safely included',identity USING ERRCODE='23514';END IF;
  END LOOP;
 END LOOP;
 FOREACH row_num IN ARRAY case_rows LOOP
  SELECT c.data,c.case_id,c.client INTO record,identity,old_name
    FROM public.recruitment_cases c WHERE c.row_no=row_num;
  linked_id:=NULLIF(record->>'linkedVisaId','');
  IF linked_id IS NOT NULL THEN
   SELECT pg_catalog.count(*),pg_catalog.min(v.row_no),pg_catalog.min(v.client)
     INTO counter,v_row,partner_client FROM public.visa_records v WHERE v.visa_id=linked_id;
   IF counter<>1 OR NOT v_row=ANY(visa_rows) OR COALESCE(pg_catalog.btrim(partner_client),'') IS DISTINCT FROM COALESCE(pg_catalog.btrim(old_name),'')
   THEN RAISE EXCEPTION 'Recruitment process % has a missing, ambiguous, or unselected visa',identity USING ERRCODE='23514';END IF;
  END IF;
  FOR v_row,partner_client IN SELECT v.row_no,v.client FROM public.visa_records v
   WHERE v.linked_case_row_no=row_num OR v.data->>'linkedRecruitmentCaseId'=identity LOOP
   IF NOT v_row=ANY(visa_rows) OR COALESCE(pg_catalog.btrim(partner_client),'') IS DISTINCT FROM COALESCE(pg_catalog.btrim(old_name),'')
   THEN RAISE EXCEPTION 'Recruitment process % has a reverse visa link not included',identity USING ERRCODE='23514';END IF;
  END LOOP;
 END LOOP;
 FOREACH row_num IN ARRAY visa_rows LOOP
  UPDATE public.visa_records v
   SET data=pg_catalog.jsonb_set(v.data,'{client}',pg_catalog.to_jsonb(label))
   WHERE v.row_no=row_num;
 END LOOP;
 FOREACH row_num IN ARRAY case_rows LOOP
  UPDATE public.recruitment_cases c
   SET data=pg_catalog.jsonb_set(c.data,'{client}',pg_catalog.to_jsonb(label))
   WHERE c.row_no=row_num;
 END LOOP;
 -- One immutable historical audit event per batch; identifiers and original
 -- Clients are recorded, but not full passports, names or source documents.
 SELECT COALESCE(pg_catalog.max(row_no),0)+1 INTO next_audit FROM public.audit_events;
 INSERT INTO public.audit_events(row_no,data) VALUES(next_audit,
  pg_catalog.jsonb_build_object(
   'id',batch_token::text,'type','client.reallocation','entity','workspace',
   'at',pg_catalog.now(),'actorId',actor::text,'actorRole',active_role,
   'reason',justification,'expectedRevision',original_revision,
   'resultRevision',original_revision+1,'records',modifications));
 UPDATE public.workspace_state SET revision=original_revision+1,updated_at=pg_catalog.now() WHERE id=1;
 RETURN pg_catalog.jsonb_build_object('confirmed',true,'batchId',batch_token,
  'revision',original_revision+1,'visaCount',pg_catalog.array_length(visa_rows,1),
  'caseCount',pg_catalog.array_length(case_rows,1),'changed',pg_catalog.jsonb_array_length(modifications));
END;
$reallocate$;
REVOKE ALL ON FUNCTION public.safwat_reallocate_clients(bigint,jsonb,text,text)
 FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.safwat_reallocate_clients(bigint,jsonb,text,text)
 TO authenticated;
