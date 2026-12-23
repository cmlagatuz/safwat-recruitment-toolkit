-- SAFWAT HRMS Phase 3: explicit per-client staff grants, STAGING ONLY.
-- Does not change existing production client_scopes or staff roles.
BEGIN;
CREATE TABLE safwat_private.hrms_staff_client_access (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 staff_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
 client_id uuid NOT NULL REFERENCES safwat_private.hrms_clients(id) ON DELETE RESTRICT,
 access_level text NOT NULL CHECK(access_level IN ('viewer','editor')),
 approved_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
 approved_at timestamptz NOT NULL DEFAULT now(),
 evidence_ref text NOT NULL CHECK(length(btrim(evidence_ref)) BETWEEN 3 AND 250),
 revoked_by uuid REFERENCES auth.users(id) ON DELETE RESTRICT,
 revoked_at timestamptz,
 revoke_evidence_ref text,
 CHECK ((revoked_at IS NULL AND revoked_by IS NULL AND revoke_evidence_ref IS NULL)
     OR (revoked_at IS NOT NULL AND revoked_by IS NOT NULL
        AND length(btrim(coalesce(revoke_evidence_ref,''))) BETWEEN 3 AND 250))
);
CREATE UNIQUE INDEX hrms_staff_client_single_active
 ON safwat_private.hrms_staff_client_access(staff_id,client_id) WHERE revoked_at IS NULL;
CREATE INDEX hrms_staff_client_lookup
 ON safwat_private.hrms_staff_client_access(staff_id,client_id,revoked_at);
ALTER TABLE safwat_private.hrms_staff_client_access ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON safwat_private.hrms_staff_client_access FROM PUBLIC,anon,authenticated;

-- Verify employee status from Supabase Auth + approved profile; nothing from
-- editable JWT user_metadata, client-provided email/role, or a UI-only check.
CREATE FUNCTION safwat_private.hrms_phase3_verified_actor()
RETURNS TABLE(actor_id uuid,actor_role text,legacy_scopes text[])
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $body$
BEGIN
 RETURN QUERY
 SELECT p.user_id,p.role,p.client_scopes
 FROM public.staff_profiles p JOIN auth.users a ON a.id=p.user_id
 WHERE p.user_id=auth.uid() AND p.approval_status='approved'
 AND p.disabled=false AND a.email_confirmed_at IS NOT NULL
 AND pg_catalog.lower(pg_catalog.btrim(a.email))=
     pg_catalog.lower(pg_catalog.btrim(p.email))
 AND p.role IN ('viewer','editor','admin','super_admin');
 IF NOT FOUND THEN RAISE EXCEPTION 'Verified approved staff session required' USING ERRCODE='42501';END IF;
END;
$body$;

-- Explicit grant AND any existing legacy client scope must both permit the
-- reviewed canonical client. No unreviewed label, country or display-name guess.
CREATE FUNCTION safwat_private.hrms_phase3_scope(p_client uuid,p_need_write boolean)
RETURNS uuid LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $body$
DECLARE who uuid; role_name text; scopes text[]; code text;
BEGIN
 SELECT a.actor_id,a.actor_role,a.legacy_scopes INTO who,role_name,scopes
 FROM safwat_private.hrms_phase3_verified_actor() a;
 IF who IS NULL OR (p_need_write AND role_name='viewer')
 THEN RAISE EXCEPTION 'Client access not permitted' USING ERRCODE='42501';END IF;
 IF NOT EXISTS (SELECT 1 FROM safwat_private.hrms_clients c
   WHERE c.id=p_client AND c.status='active')
 THEN RAISE EXCEPTION 'Client is unverified or inactive' USING ERRCODE='42501';END IF;
 IF role_name IN ('admin','super_admin') AND scopes IS NULL THEN RETURN who;END IF;
 IF NOT EXISTS (
  SELECT 1 FROM safwat_private.hrms_staff_client_access m
  WHERE m.staff_id=who AND m.client_id=p_client AND m.revoked_at IS NULL
   AND (m.access_level='editor' OR NOT p_need_write)
 ) THEN RAISE EXCEPTION 'Client membership not approved' USING ERRCODE='42501';END IF;
 IF scopes IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM safwat_private.hrms_client_aliases alias
  WHERE alias.client_id=p_client AND alias.review_status='approved'
    AND alias.legacy_label = ANY(scopes)
 ) THEN RAISE EXCEPTION 'Existing staff client scope has no verified canonical mapping'
      USING ERRCODE='42501';END IF;
 RETURN who;
END;
$body$;
REVOKE ALL ON FUNCTION safwat_private.hrms_phase3_verified_actor() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION safwat_private.hrms_phase3_scope(uuid,boolean) FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.hrms_phase3_manage_access(
 p_user_id uuid,p_client_id uuid,p_level text,p_evidence_ref text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $body$
DECLARE actor uuid; rec uuid; staff_role text;
BEGIN
 actor:=safwat_private.hrms_phase3_verified_admin();
 IF p_user_id=actor THEN
   RAISE EXCEPTION 'Cannot approve own client access' USING ERRCODE='42501';END IF;
 IF NULLIF(pg_catalog.btrim(coalesce(p_evidence_ref,'')),'') IS NULL OR length(p_evidence_ref)>250
 THEN RAISE EXCEPTION 'Evidence reference required' USING ERRCODE='22023';END IF;
 IF p_level NOT IN ('viewer','editor','revoke') THEN
  RAISE EXCEPTION 'Unknown client permission' USING ERRCODE='22023';END IF;
 -- A revocation removes access; it must remain possible when the target is
 -- disabled, unapproved, reassigned to another role, or client is inactive.
 -- The existing active membership establishes the target/client pair.
 IF p_level='revoke' THEN
  UPDATE safwat_private.hrms_staff_client_access
  SET revoked_by=actor,revoked_at=now(),revoke_evidence_ref=pg_catalog.btrim(p_evidence_ref)
  WHERE staff_id=p_user_id AND client_id=p_client_id AND revoked_at IS NULL
  RETURNING id INTO rec;
  IF rec IS NULL THEN RAISE EXCEPTION 'No active client grant to revoke' USING ERRCODE='23514';END IF;
  RETURN pg_catalog.jsonb_build_object('id',rec,'action','revoke','confirmed',true);
 END IF;
 -- A new grant still requires a currently approved verified editor/viewer
 -- and an active verified client: no user reactivation or role promotion.
 SELECT p.role INTO staff_role FROM public.staff_profiles p
 JOIN auth.users a ON a.id=p.user_id
 WHERE p.user_id=p_user_id AND p.approval_status='approved' AND p.disabled=false
 AND a.email_confirmed_at IS NOT NULL
 AND pg_catalog.lower(pg_catalog.btrim(a.email))=pg_catalog.lower(pg_catalog.btrim(p.email))
 AND p.role IN ('viewer','editor');
 IF staff_role IS NULL THEN RAISE EXCEPTION 'Target must be an approved verified editor or viewer'
   USING ERRCODE='42501';END IF;
 IF p_level='editor' AND staff_role<>'editor' THEN
   RAISE EXCEPTION 'Viewer cannot receive editor permission' USING ERRCODE='42501';END IF;
 IF NOT EXISTS (SELECT 1 FROM safwat_private.hrms_clients c WHERE c.id=p_client_id AND c.status='active')
 THEN RAISE EXCEPTION 'Verified active client required' USING ERRCODE='23514';END IF;
 INSERT INTO safwat_private.hrms_staff_client_access
  (staff_id,client_id,access_level,approved_by,evidence_ref)
  VALUES(p_user_id,p_client_id,p_level,actor,pg_catalog.btrim(p_evidence_ref))
  RETURNING id INTO rec;
 RETURN pg_catalog.jsonb_build_object('id',rec,'action',p_level,'confirmed',true);
END;
$body$;

CREATE FUNCTION public.hrms_phase3_my_clients()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $body$
DECLARE who uuid; r text; scopes text[];
BEGIN
 SELECT a.actor_id,a.actor_role,a.legacy_scopes INTO who,r,scopes
 FROM safwat_private.hrms_phase3_verified_actor() a;
 RETURN pg_catalog.jsonb_build_object('role',r,'clients',(
  SELECT COALESCE(pg_catalog.jsonb_agg(
   pg_catalog.jsonb_build_object('id',c.id,'client_code',c.client_code,
     'legal_name',c.legal_name,'status',c.status) ORDER BY c.client_code),'[]'::jsonb)
  FROM safwat_private.hrms_clients c
  WHERE c.status='active'
   AND ((r IN ('admin','super_admin') AND scopes IS NULL)
    OR (EXISTS (
      SELECT 1 FROM safwat_private.hrms_staff_client_access m
      WHERE m.client_id=c.id AND m.staff_id=who AND m.revoked_at IS NULL)
     AND (scopes IS NULL OR EXISTS(
       SELECT 1 FROM safwat_private.hrms_client_aliases a
       WHERE a.client_id=c.id AND a.review_status='approved' AND a.legacy_label=ANY(scopes)))))
 ));
END;
$body$;

CREATE FUNCTION public.hrms_phase3_scoped_catalog(p_client_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $body$
BEGIN
 PERFORM safwat_private.hrms_phase3_scope(p_client_id,false);
 RETURN pg_catalog.jsonb_build_object(
  'clients',(SELECT COALESCE(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(t)),'[]'::jsonb)
    FROM (SELECT id,client_code,legal_name,status FROM safwat_private.hrms_clients
      WHERE id=p_client_id) t),
  'aliases','[]'::jsonb,
  'contacts',(SELECT COALESCE(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(t)),'[]'::jsonb)
    FROM (SELECT id,client_id,contact_name,job_title,email,phone,status,created_at
      FROM safwat_private.hrms_client_contacts WHERE client_id=p_client_id) t),
  'workUnits',(SELECT COALESCE(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(t)),'[]'::jsonb)
    FROM safwat_private.hrms_work_units t WHERE t.client_id=p_client_id),
  'requests',(SELECT COALESCE(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(t)),'[]'::jsonb)
    FROM safwat_private.hrms_manpower_requests t WHERE t.client_id=p_client_id),
  'requestLines',(SELECT COALESCE(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(l)),'[]'::jsonb)
    FROM safwat_private.hrms_manpower_request_lines l
    JOIN safwat_private.hrms_manpower_requests r ON r.id=l.request_id
    WHERE r.client_id=p_client_id),
  'agencies',(SELECT COALESCE(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(t)),'[]'::jsonb)
    FROM (SELECT id,agency_code,legal_name,country,status
      FROM safwat_private.hrms_recruitment_agencies WHERE status='active') t),
  'sourcing',(SELECT COALESCE(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(s)),'[]'::jsonb)
    FROM safwat_private.hrms_sourcing_events s
    JOIN safwat_private.hrms_manpower_request_lines l ON l.id=s.request_line_id
    JOIN safwat_private.hrms_manpower_requests r ON r.id=l.request_id
    WHERE r.client_id=p_client_id),
  'interviews',(SELECT COALESCE(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(i)),'[]'::jsonb)
    FROM safwat_private.hrms_interviews i
    JOIN safwat_private.hrms_sourcing_events s ON s.id=i.sourcing_event_id
    JOIN safwat_private.hrms_manpower_request_lines l ON l.id=s.request_line_id
    JOIN safwat_private.hrms_manpower_requests r ON r.id=l.request_id
    WHERE r.client_id=p_client_id),
  'requestHistory',(SELECT COALESCE(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(h)),'[]'::jsonb)
    FROM safwat_private.hrms_request_status_events h
    JOIN safwat_private.hrms_manpower_requests r ON r.id=h.request_id
    WHERE r.client_id=p_client_id)
 );
END;
$body$;

-- Scoped editor writes only to *pre-verified* client. Unknown/forged
-- operations are rejected before data access; no global agency/client writes.
CREATE FUNCTION public.hrms_phase3_scoped_command(
 p_client_id uuid,p_entity text,p_data jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $body$
DECLARE who uuid; rec uuid; req uuid; req_client uuid; prev text; target text; evidence text;
  source_line uuid;
BEGIN
 who:=safwat_private.hrms_phase3_scope(p_client_id,true);
 IF p_data IS NULL OR pg_catalog.jsonb_typeof(p_data)<>'object'
   OR pg_catalog.pg_column_size(p_data)>50000
 THEN RAISE EXCEPTION 'Invalid request payload' USING ERRCODE='22023';END IF;
 evidence:=NULLIF(pg_catalog.btrim(p_data->>'evidenceRef'),'');
 CASE p_entity
 WHEN 'contact.create' THEN
  IF NULLIF(pg_catalog.btrim(p_data->>'name'),'') IS NULL OR
    (NULLIF(pg_catalog.btrim(p_data->>'email'),'') IS NULL AND
     NULLIF(pg_catalog.btrim(p_data->>'phone'),'') IS NULL)
  THEN RAISE EXCEPTION 'Contact details required' USING ERRCODE='22023';END IF;
  INSERT INTO safwat_private.hrms_client_contacts(client_id,contact_name,job_title,email,phone)
   VALUES(p_client_id,p_data->>'name',NULLIF(p_data->>'jobTitle',''),
     NULLIF(p_data->>'email',''),NULLIF(p_data->>'phone','')) RETURNING id INTO rec;
 WHEN 'workUnit.create' THEN
  IF (p_data->>'kind') NOT IN ('branch','project','site') OR
    NULLIF(pg_catalog.btrim(p_data->>'unitCode'),'') IS NULL OR
    NULLIF(pg_catalog.btrim(p_data->>'displayName'),'') IS NULL
  THEN RAISE EXCEPTION 'Valid work unit required' USING ERRCODE='22023';END IF;
  INSERT INTO safwat_private.hrms_work_units(client_id,parent_id,kind,unit_code,display_name)
   VALUES(p_client_id,NULLIF(p_data->>'parentId','')::uuid,p_data->>'kind',
     p_data->>'unitCode',p_data->>'displayName') RETURNING id INTO rec;
 WHEN 'request.create' THEN
  IF (p_data->>'requestNumber') !~ '^[A-Z0-9][A-Z0-9-]{1,31}$'
  THEN RAISE EXCEPTION 'Valid requisition reference required' USING ERRCODE='22023';END IF;
  INSERT INTO safwat_private.hrms_manpower_requests
    (client_id,request_number,work_unit_id,requested_on)
   VALUES(p_client_id,p_data->>'requestNumber',NULLIF(p_data->>'workUnitId','')::uuid,
     (p_data->>'requestedOn')::date) RETURNING id INTO rec;
 WHEN 'line.create' THEN
  req:=(p_data->>'requestId')::uuid;
  IF NOT EXISTS (SELECT 1 FROM safwat_private.hrms_manpower_requests
       WHERE id=req AND client_id=p_client_id AND status='draft')
   OR NULLIF(pg_catalog.btrim(p_data->>'positionTitle'),'') IS NULL
   OR (p_data->>'quantity')::integer<1
  THEN RAISE EXCEPTION 'Draft requisition and positive quantity required' USING ERRCODE='23514';END IF;
  INSERT INTO safwat_private.hrms_manpower_request_lines
   (request_id,position_title,nationality_requirement,quantity)
   VALUES(req,p_data->>'positionTitle',NULLIF(p_data->>'nationalityRequirement',''),
    (p_data->>'quantity')::integer) RETURNING id INTO rec;
 WHEN 'request.transition' THEN
  req:=(p_data->>'requestId')::uuid;
  target:=p_data->>'to';
  SELECT status INTO prev FROM safwat_private.hrms_manpower_requests
   WHERE id=req AND client_id=p_client_id FOR UPDATE;
  IF prev IS NULL OR NOT ((prev='draft' AND target IN ('submitted','cancelled'))
    OR (prev='submitted' AND target IN ('draft','cancelled')))
  THEN RAISE EXCEPTION 'Only local draft/submission/cancel transitions permitted' USING ERRCODE='42501';END IF;
  IF target='submitted' AND NOT EXISTS(SELECT 1 FROM safwat_private.hrms_manpower_request_lines WHERE request_id=req)
  THEN RAISE EXCEPTION 'At least one position is required' USING ERRCODE='23514';END IF;
  UPDATE safwat_private.hrms_manpower_requests SET status=target WHERE id=req;
  INSERT INTO safwat_private.hrms_request_status_events
    (request_id,from_status,to_status,evidence_ref,recorded_by)
   VALUES(req,prev,target,evidence,who) RETURNING id INTO rec;
 WHEN 'sourcing.create' THEN
  source_line:=(p_data->>'requestLineId')::uuid;
  IF NOT EXISTS (
    SELECT 1 FROM safwat_private.hrms_manpower_request_lines l
    JOIN safwat_private.hrms_manpower_requests r ON r.id=l.request_id
    WHERE l.id=source_line AND r.client_id=p_client_id
  ) THEN RAISE EXCEPTION 'Requisition line belongs to a different client' USING ERRCODE='42501';END IF;
  INSERT INTO safwat_private.hrms_sourcing_events
   (request_line_id,agency_id,case_row_no,client_mapping_evidence_ref,status,created_by)
   VALUES(source_line,NULLIF(p_data->>'agencyId','')::uuid,
    NULLIF(p_data->>'caseRowNo','')::bigint,evidence,
    COALESCE(p_data->>'status','proposed'),who) RETURNING id INTO rec;
 WHEN 'interview.create' THEN
  IF NOT EXISTS (
   SELECT 1 FROM safwat_private.hrms_sourcing_events s
   JOIN safwat_private.hrms_manpower_request_lines l ON l.id=s.request_line_id
   JOIN safwat_private.hrms_manpower_requests r ON r.id=l.request_id
   WHERE s.id=(p_data->>'sourcingEventId')::uuid AND r.client_id=p_client_id AND s.status='verified'
  ) THEN RAISE EXCEPTION 'Verified same-client sourcing required' USING ERRCODE='42501';END IF;
  INSERT INTO safwat_private.hrms_interviews(sourcing_event_id,starts_at,duration_minutes,created_by)
   VALUES((p_data->>'sourcingEventId')::uuid,(p_data->>'startsAt')::timestamptz,
    (p_data->>'durationMinutes')::integer,who) RETURNING id INTO rec;
 ELSE RAISE EXCEPTION 'Administrator approval required' USING ERRCODE='42501';
 END CASE;
 RETURN pg_catalog.jsonb_build_object('id',rec,'entity',p_entity,'confirmed',true);
END;
$body$;

REVOKE ALL ON FUNCTION public.hrms_phase3_manage_access(uuid,uuid,text,text) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.hrms_phase3_my_clients() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.hrms_phase3_scoped_catalog(uuid) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.hrms_phase3_scoped_command(uuid,text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.hrms_phase3_manage_access(uuid,uuid,text,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.hrms_phase3_my_clients() TO authenticated;
GRANT EXECUTE ON FUNCTION public.hrms_phase3_scoped_catalog(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.hrms_phase3_scoped_command(uuid,text,jsonb) TO authenticated;
COMMIT;
