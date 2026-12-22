-- Add-only server-side source label lookup. Existing recruitment cases,
-- visas and report shares are read without modification. No public RPC access.
BEGIN;
-- Server-only read of all EXACT recorded client labels. No truncation at
-- PostgREST's row ceiling, no fuzzy alias reconciliation and no raw records.
CREATE FUNCTION public.safwat_report_source_clients(p_actor uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path TO '' AS $body$
BEGIN
 IF NOT EXISTS (
   SELECT 1 FROM public.staff_profiles s
   WHERE s.user_id=p_actor AND s.role IN ('admin','super_admin')
     AND s.approval_status='approved' AND s.disabled=false
     AND s.client_scopes IS NULL
 ) THEN RAISE EXCEPTION 'Approved administrator required' USING ERRCODE='42501';END IF;
 RETURN COALESCE((
  SELECT pg_catalog.jsonb_agg(src.client ORDER BY src.client)
  FROM (
   SELECT client FROM public.recruitment_cases
     WHERE client IS NOT NULL AND pg_catalog.btrim(client)<>''
   UNION
   SELECT client FROM public.visa_records
     WHERE client IS NOT NULL AND pg_catalog.btrim(client)<>''
  ) AS src
 ), '[]'::jsonb);
END;
$body$;

REVOKE ALL ON FUNCTION public.safwat_report_source_clients(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.safwat_report_source_clients(uuid) TO service_role;
COMMIT;
