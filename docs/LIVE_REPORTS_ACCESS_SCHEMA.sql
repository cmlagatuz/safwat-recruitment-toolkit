-- SAFWAT R-05 secure live reports: source-controlled migration.
-- WARNING: do not apply to production without passing external-read isolation
-- and password/session tests. Does not modify original recruitment/visa records.
-- Client mapping deliberately requires an EXACT existing approved client label.
-- Project-level reports need separately verified project memberships (not inferred).
BEGIN;
CREATE SCHEMA IF NOT EXISTS safwat_reports;
REVOKE ALL ON SCHEMA safwat_reports FROM PUBLIC,anon,authenticated;
GRANT USAGE ON SCHEMA safwat_reports TO service_role;

CREATE TABLE safwat_reports.shares (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 slug text NOT NULL UNIQUE CHECK(slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$' AND length(slug) BETWEEN 3 AND 85),
 display_name text NOT NULL CHECK(length(btrim(display_name)) BETWEEN 3 AND 160),
 exact_client_label text NOT NULL CHECK(length(btrim(exact_client_label)) BETWEEN 2 AND 180),
 password_hash text NOT NULL,
 allow_names boolean NOT NULL DEFAULT false,
 allow_identifiers boolean NOT NULL DEFAULT false,
 public_aggregate boolean NOT NULL DEFAULT false,
 enabled boolean NOT NULL DEFAULT true,
 expires_at timestamptz,
 created_by uuid NOT NULL,
 approval_ref text NOT NULL CHECK(length(btrim(approval_ref)) BETWEEN 3 AND 250),
 created_at timestamptz NOT NULL DEFAULT now(),
 revoked_at timestamptz,
 updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK (NOT allow_identifiers OR allow_names),
 CHECK (expires_at IS NULL OR expires_at > created_at)
);
CREATE TABLE safwat_reports.access_attempts (
 share_id uuid NOT NULL REFERENCES safwat_reports.shares(id) ON DELETE CASCADE,
 fingerprint text NOT NULL CHECK(length(fingerprint)=64),
 failures integer NOT NULL DEFAULT 0 CHECK(failures>=0),
 window_started timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(share_id,fingerprint)
);
CREATE TABLE safwat_reports.sessions (
 token_sha256 text PRIMARY KEY CHECK(length(token_sha256)=64),
 share_id uuid NOT NULL REFERENCES safwat_reports.shares(id) ON DELETE CASCADE,
 expires_at timestamptz NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX report_sessions_scope_idx ON safwat_reports.sessions(share_id,expires_at);
ALTER TABLE safwat_reports.shares ENABLE ROW LEVEL SECURITY;
ALTER TABLE safwat_reports.access_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE safwat_reports.sessions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA safwat_reports FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE,DELETE ON ALL TABLES IN SCHEMA safwat_reports TO service_role;

-- Authentication and verified email are checked by the Edge Function via
-- auth.getUser(JWT), which also requires profile.email to match Auth email.
-- These SECURITY INVOKER RPCs re-check approved administrator, disabled flag
-- and unrestricted client scope without requiring service_role SELECT on
-- the protected auth.users table. No broad auth.users grants are made.
-- This is a service-only RPC called *after* Edge Function verifies the
-- Supabase JWT with getUser() and checks approved, enabled admin staff.
CREATE FUNCTION public.safwat_report_create(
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

-- Strong password is never stored or returned. Excessive guessing is rate-
-- limited per share + opaque network fingerprint (hash computed on server).
CREATE FUNCTION public.safwat_report_unlock(p_slug text,p_password text,p_fingerprint text)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path TO '' AS $body$
DECLARE sh safwat_reports.shares%ROWTYPE; attempts integer; started timestamptz;
  token text; until_at timestamptz;
BEGIN
 IF p_slug IS NULL OR p_password IS NULL OR p_fingerprint !~ '^[0-9a-f]{64}$'
 THEN RAISE EXCEPTION 'Invalid report access request' USING ERRCODE='22023';END IF;
 SELECT * INTO sh FROM safwat_reports.shares WHERE slug=p_slug AND enabled AND revoked_at IS NULL
   AND (expires_at IS NULL OR expires_at>now());
 IF NOT FOUND THEN RETURN '{"authorized":false}'::jsonb;END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(sh.id::text||p_fingerprint));
 DELETE FROM safwat_reports.sessions WHERE expires_at<now()-interval '1 day';
 DELETE FROM safwat_reports.access_attempts WHERE window_started<now()-interval '7 days';
 INSERT INTO safwat_reports.access_attempts(share_id,fingerprint)
  VALUES(sh.id,p_fingerprint) ON CONFLICT DO NOTHING;
 SELECT failures,window_started INTO attempts,started
 FROM safwat_reports.access_attempts WHERE share_id=sh.id AND fingerprint=p_fingerprint FOR UPDATE;
 IF started<now()-interval '15 minutes' THEN
   attempts:=0;
   UPDATE safwat_reports.access_attempts SET failures=0,window_started=now()
   WHERE share_id=sh.id AND fingerprint=p_fingerprint;
 END IF;
 IF attempts>=5 THEN RETURN '{"authorized":false,"retryLater":true}'::jsonb;END IF;
 IF sh.password_hash<>extensions.crypt(p_password,sh.password_hash) THEN
  UPDATE safwat_reports.access_attempts SET failures=failures+1
   WHERE share_id=sh.id AND fingerprint=p_fingerprint;
  RETURN '{"authorized":false}'::jsonb;
 END IF;
 DELETE FROM safwat_reports.access_attempts WHERE share_id=sh.id AND fingerprint=p_fingerprint;
 token:=pg_catalog.encode(extensions.gen_random_bytes(32),'hex');
 until_at:=least(now()+interval '30 minutes',COALESCE(sh.expires_at,now()+interval '30 minutes'));
 INSERT INTO safwat_reports.sessions(token_sha256,share_id,expires_at)
 VALUES(pg_catalog.encode(extensions.digest(token,'sha256'),'hex'),sh.id,until_at);
 RETURN pg_catalog.jsonb_build_object('authorized',true,'sessionToken',token,
    'expiresAt',until_at,'slug',sh.slug,'client',sh.display_name);
END;
$body$;

CREATE FUNCTION public.safwat_report_scope(p_slug text,p_token text,p_public boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path TO '' AS $body$
DECLARE sh safwat_reports.shares%ROWTYPE;
BEGIN
 SELECT * INTO sh FROM safwat_reports.shares
 WHERE slug=p_slug AND enabled AND revoked_at IS NULL
 AND (expires_at IS NULL OR expires_at>now());
 IF NOT FOUND THEN RETURN '{"authorized":false}'::jsonb;END IF;
 IF p_public IS DISTINCT FROM true THEN
  IF p_token IS NULL OR p_token !~ '^[0-9a-f]{64}$' OR NOT EXISTS(
   SELECT 1 FROM safwat_reports.sessions s
   WHERE s.share_id=sh.id AND s.expires_at>now()
   AND s.token_sha256=pg_catalog.encode(extensions.digest(p_token,'sha256'),'hex')
  ) THEN RETURN '{"authorized":false}'::jsonb; END IF;
 ELSIF NOT sh.public_aggregate THEN RETURN '{"authorized":false}'::jsonb;
 END IF;
 RETURN pg_catalog.jsonb_build_object('authorized',true,'client',sh.exact_client_label,
  'displayName',sh.display_name,'slug',sh.slug,
  'aggregateOnly',p_public,'names',NOT p_public AND sh.allow_names,
  'identifiers',NOT p_public AND sh.allow_identifiers);
END;
$body$;

CREATE FUNCTION public.safwat_report_revoke(p_slug text,p_actor uuid)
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

CREATE FUNCTION public.safwat_report_admin_list(p_actor uuid)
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

CREATE FUNCTION public.safwat_report_rotate(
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

-- The Edge Function is the ONLY caller. No public/anonymous function execution
-- or raw table grant. Never place a service_role key in a browser or GitHub.
REVOKE ALL ON FUNCTION public.safwat_report_create(text,text,text,text,uuid,text,boolean,boolean,boolean,timestamptz) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.safwat_report_unlock(text,text,text) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.safwat_report_scope(text,text,boolean) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.safwat_report_revoke(text,uuid) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.safwat_report_admin_list(uuid) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.safwat_report_source_clients(uuid) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.safwat_report_rotate(text,uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.safwat_report_create(text,text,text,text,uuid,text,boolean,boolean,boolean,timestamptz) TO service_role;
GRANT EXECUTE ON FUNCTION public.safwat_report_unlock(text,text,text) TO service_role;
GRANT EXECUTE ON FUNCTION public.safwat_report_scope(text,text,boolean) TO service_role;
GRANT EXECUTE ON FUNCTION public.safwat_report_revoke(text,uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.safwat_report_admin_list(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.safwat_report_source_clients(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.safwat_report_rotate(text,uuid,text) TO service_role;
COMMIT;
