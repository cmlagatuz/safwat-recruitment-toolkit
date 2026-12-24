-- SAFWAT HRMS Phase 3 staging-only corrective access-control function.
-- Revocation after staff disable/client inactivation remains possible.
-- No production rollout, real user, applicant write or client grant.
BEGIN;
CREATE OR REPLACE FUNCTION public.hrms_phase3_manage_access(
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

REVOKE ALL ON FUNCTION public.hrms_phase3_manage_access(uuid,uuid,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.hrms_phase3_manage_access(uuid,uuid,text,text) TO authenticated;
COMMIT;
