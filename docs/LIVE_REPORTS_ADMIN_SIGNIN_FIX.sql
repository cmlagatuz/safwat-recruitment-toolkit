-- Repair: report administration RPCs must run as service_role without
-- direct SELECT on auth.users. JWT confirmation and exact profile-email match
-- remain required at the Edge API before any of these service-only RPCs.
-- No existing visa/candidate rows, roles, or report links are modified.
BEGIN;
CREATE OR REPLACE FUNCTION public.safwat_report_create(
 p_slug text,p_display text,p_client_label text,p_password text,p_creator uuid,
 p_approval text,p_public boolean DEFAULT false,p_names boolean DEFAULT false,
 p_identifiers boolean DEFAULT false,p_expires timestamptz DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path TO '' AS $body$
DECLARE rid uuid;
BEGIN
 IF p_slug !~ '^[a-z0-9]+(?:-[a-z0-9]+)*$' OR length(p_slug) NOT BETWEEN 3 AND 85
   OR length(btrim(p_display)) NOT BETWEEN 3 AND 160
   OR length(btrim(p_approval)) NOT BETWEEN 3 AND 250
   OR length(p_password) < 12 OR length(p_password) > 72
   OR p_creator IS NULL OR (p_identifiers AND NOT p_names)
 THEN RAISE EXCEPTION 'Invalid report configuration' USING ERRCODE='22023';END IF;
 IF NOT EXISTS(SELECT 1 FROM public.staff_profiles s
  WHERE s.user_id=p_creator AND s.role IN ('admin','super_admin')
   AND s.approval_status='approved' AND s.disabled=false
   AND s.client_scopes IS NULL)
 THEN RAISE EXCEPTION 'An approved administrator must authorize the report' USING ERRCODE='42501';END IF;
 IF NOT EXISTS(SELECT 1 FROM public.recruitment_cases c WHERE c.client=p_client_label)
   AND NOT EXISTS(SELECT 1 FROM public.visa_records v WHERE v.client=p_client_label)
 THEN RAISE EXCEPTION 'Client label is not an existing verified exact source label' USING ERRCODE='23514';END IF;
 INSERT INTO safwat_reports.shares
 (slug,display_name,exact_client_label,password_hash,created_by,approval_ref,
   public_aggregate,allow_names,allow_identifiers,expires_at)
 VALUES(p_slug,btrim(p_display),p_client_label,
   extensions.crypt(p_password,extensions.gen_salt('bf',10)),
   p_creator,btrim(p_approval),COALESCE(p_public,false),COALESCE(p_names,false),
   COALESCE(p_identifiers,false),p_expires)
 RETURNING id INTO rid;
 RETURN pg_catalog.jsonb_build_object('id',rid,'slug',p_slug,'confirmed',true);
END;
$body$;

CREATE OR REPLACE FUNCTION public.safwat_report_revoke(p_slug text,p_actor uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path TO '' AS $body$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.staff_profiles s
  WHERE s.user_id=p_actor AND s.role IN ('admin','super_admin')
   AND s.approval_status='approved' AND s.disabled=false
   AND s.client_scopes IS NULL)
 THEN RAISE EXCEPTION 'Approved administrator required' USING ERRCODE='42501';END IF;
 UPDATE safwat_reports.shares SET enabled=false,revoked_at=now(),updated_at=now()
 WHERE slug=p_slug AND revoked_at IS NULL;
 DELETE FROM safwat_reports.sessions WHERE share_id IN
   (SELECT id FROM safwat_reports.shares WHERE slug=p_slug);
 RETURN '{"confirmed":true}'::jsonb;
END;
$body$;

CREATE OR REPLACE FUNCTION public.safwat_report_admin_list(p_actor uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path TO '' AS $body$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM public.staff_profiles p
  WHERE p.user_id=p_actor AND p.role IN ('admin','super_admin')
    AND p.approval_status='approved' AND p.disabled=false
    AND p.client_scopes IS NULL)
 THEN RAISE EXCEPTION 'Administrator required' USING ERRCODE='42501';END IF;
 RETURN COALESCE((SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
  'slug',slug,'displayName',display_name,'clientLabel',exact_client_label,
  'publicAggregate',public_aggregate,'allowNames',allow_names,
  'allowIdentifiers',allow_identifiers,'enabled',enabled,
  'expiresAt',expires_at,'revokedAt',revoked_at,'updatedAt',updated_at,
  'approvalRef',approval_ref) ORDER BY created_at DESC)
  FROM safwat_reports.shares),'[]'::jsonb);
END;
$body$;

CREATE OR REPLACE FUNCTION public.safwat_report_rotate(
 p_slug text,p_actor uuid,p_password text)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path TO '' AS $body$
DECLARE sid uuid;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.staff_profiles p
  WHERE p.user_id=p_actor
  AND p.role IN ('admin','super_admin') AND p.approval_status='approved'
  AND p.disabled=false AND p.client_scopes IS NULL)
 THEN RAISE EXCEPTION 'Administrator required' USING ERRCODE='42501';END IF;
 IF length(p_password) NOT BETWEEN 12 AND 72 THEN
  RAISE EXCEPTION 'Password must be 12–72 characters' USING ERRCODE='22023';END IF;
 UPDATE safwat_reports.shares
 SET password_hash=extensions.crypt(p_password,extensions.gen_salt('bf',10)),
     updated_at=now()
 WHERE slug=p_slug AND enabled AND revoked_at IS NULL
 RETURNING id INTO sid;
 IF sid IS NULL THEN RAISE EXCEPTION 'Active report not found' USING ERRCODE='23514';END IF;
 DELETE FROM safwat_reports.sessions WHERE share_id=sid;
 RETURN '{"confirmed":true}'::jsonb;
END;
$body$;
REVOKE ALL ON FUNCTION public.safwat_report_create(text,text,text,text,uuid,text,boolean,boolean,boolean,timestamptz) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.safwat_report_revoke(text,uuid) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.safwat_report_admin_list(uuid) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.safwat_report_rotate(text,uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.safwat_report_create(text,text,text,text,uuid,text,boolean,boolean,boolean,timestamptz) TO service_role;
GRANT EXECUTE ON FUNCTION public.safwat_report_revoke(text,uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.safwat_report_admin_list(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.safwat_report_rotate(text,uuid,text) TO service_role;
COMMIT;
