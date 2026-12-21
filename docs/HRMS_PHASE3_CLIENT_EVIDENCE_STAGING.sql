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
