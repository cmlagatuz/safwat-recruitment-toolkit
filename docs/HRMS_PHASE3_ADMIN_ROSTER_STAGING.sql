-- Phase 3 staging-only administrator roster and access audit.
-- This broadens only an existing admin-verified RPC's result; it does NOT
-- grant staff directory access to anonymous/editor/viewer users.
BEGIN;
CREATE OR REPLACE FUNCTION public.hrms_phase3_catalog()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $catalog$
BEGIN
 PERFORM safwat_private.hrms_phase3_verified_admin();
 RETURN pg_catalog.jsonb_build_object(
  'clients',(SELECT COALESCE(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(t) ORDER BY t.client_code),'[]'::jsonb)
    FROM safwat_private.hrms_clients t),
  'aliases',(SELECT COALESCE(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(t) ORDER BY t.created_at),'[]'::jsonb)
    FROM safwat_private.hrms_client_aliases t),
  'contacts',(SELECT COALESCE(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(t) ORDER BY t.created_at),'[]'::jsonb)
    FROM safwat_private.hrms_client_contacts t),
  'workUnits',(SELECT COALESCE(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(t) ORDER BY t.created_at),'[]'::jsonb)
    FROM safwat_private.hrms_work_units t),
  'requests',(SELECT COALESCE(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(t) ORDER BY t.created_at),'[]'::jsonb)
    FROM safwat_private.hrms_manpower_requests t),
  'requestLines',(SELECT COALESCE(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(t) ORDER BY t.created_at),'[]'::jsonb)
    FROM safwat_private.hrms_manpower_request_lines t),
  'agencies',(SELECT COALESCE(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(t) ORDER BY t.created_at),'[]'::jsonb)
    FROM safwat_private.hrms_recruitment_agencies t),
  'sourcing',(SELECT COALESCE(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(t) ORDER BY t.created_at),'[]'::jsonb)
    FROM safwat_private.hrms_sourcing_events t),
  'interviews',(SELECT COALESCE(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(t) ORDER BY t.created_at),'[]'::jsonb)
    FROM safwat_private.hrms_interviews t),
  'requestHistory',(SELECT COALESCE(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(t) ORDER BY t.recorded_at),'[]'::jsonb)
    FROM safwat_private.hrms_request_status_events t),
  -- This catalogue is guarded by hrms_phase3_verified_admin() above. Expose
  -- only the minimum staff identity needed to choose a reviewed recipient,
  -- never password hashes, auth tokens or mutable user metadata.
  'staff',(SELECT COALESCE(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(t) ORDER BY t.email),'[]'::jsonb)
    FROM (SELECT p.user_id AS id,p.email,p.role,p.approval_status,p.disabled
      FROM public.staff_profiles p JOIN auth.users a ON a.id=p.user_id
      WHERE p.role IN ('editor','viewer')
        OR EXISTS(SELECT 1 FROM safwat_private.hrms_staff_client_access m WHERE m.staff_id=p.user_id)
      ORDER BY p.email LIMIT 500) t),
  'memberships',(SELECT COALESCE(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(t) ORDER BY t.approved_at DESC),'[]'::jsonb)
    FROM (SELECT id,staff_id,client_id,access_level,approved_by,approved_at,evidence_ref,
       revoked_by,revoked_at,revoke_evidence_ref
      FROM safwat_private.hrms_staff_client_access ORDER BY approved_at DESC LIMIT 500) t)
 );
END;
$catalog$;

REVOKE ALL ON FUNCTION public.hrms_phase3_catalog() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.hrms_phase3_catalog() TO authenticated;
COMMIT;
