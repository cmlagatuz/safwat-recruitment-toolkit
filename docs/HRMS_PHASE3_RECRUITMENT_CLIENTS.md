# SAFWAT HRMS Phase 3 — Recruitment & Clients, engineering gate

**Development authorized:** 21 December 2026, as the next phase after completed Phase 2 engineering.
**Boundaries:** Approved HRMS v1.0 (106 included / 95 excluded), $0 additional cost, GitHub main as source of truth, Supabase production unchanged until a separate explicit release authorization.
**Disposition:** Phase 3 **in development**. Source and synthetic staging are not a live operational deployment.

## Phase 2 handover

Phase 2 source stabilization, HR-02 Data Quality Review and private schema rehearsal have already shipped/passed engineering checks. The owner has not yet signed off the authenticated HR-02/CLAIRE user-acceptance checklist. That narrowly bounded UAT remains open, and is not approval to auto-merge client aliases or create employees.

## Approved Phase 3 workstreams

1. **Verified client master and alias review (C01):** use `hrms_clients` and `hrms_client_aliases` from Phase 2 staging. Admin approval and documented legal-entity evidence are mandatory. A matching legacy case or visa label is a *suggestion*, not identity. Preserve all original strings and historical links.
2. **Client contacts, branches, projects and sites (C02/C03):** one contact table, one existing `hrms_work_units` hierarchy, all children held by one verified client. Contact information restricted to authorized HR/recruitment staff; never delivered in general client snapshots.
3. **Manpower requisitions (B02/C04):** reuse the Phase 2 `hrms_manpower_requests` header and `hrms_manpower_request_lines` detail. Client ownership, requested position, nationality requirements, positive vacancies, dates, evidence-based transitions and append-only status history. "Requested" is not "arrived" or "employed".
4. **Recruitment agency directory (B05):** one `hrms_recruitment_agencies` directory. Country/status and legal name; no invented ratings, fees or performance scores.
5. **Sourcing and recruitment case selection (B04/B06/B10):** `hrms_sourcing_events` links one approved request line to an existing recruitment **process row**, optionally sourced by an agency. A reviewed alias with matching client and evidence is required before the case association may be created. No duplicate candidate table and no automated applicant transfer.
6. **Interviews (B07):** `hrms_interviews` references a verified sourcing event. Times are stored as `timestamptz` UTC, displayed in Asia/Riyadh. No new calendar integration, video-meeting license, or invented interview occurrence.
7. **Existing offers, visa/compliance, and candidate histories (B08/B09/B11/C05):** reuse existing R-01/R-02/R-05 and document workflows. Do not duplicate their data into new source-of-truth tables or infer employment from a recruitment status.

## Engineering delivered on feature branch

- `public/js/hrms-phase3-core.js`: pure, reusable validation for client creation, alias review, scope-aware project/contacts, requests and position lines, explicit status transitions, agency status, sourcing and interviews; no network or production writes.
- `docs/HRMS_PHASE3_STAGING_EXTENSION.sql`: five additive private tables (contacts, agencies, sourcing events, interviews, request status history) layered on the seven existing Phase 2 staging tables; each owns a distinct responsibility.
- `tests/hrms-phase3-core.test.js`: synthetic role, alias, client isolation, requisition, sourcing, interview, timezone, and no-fake-headcount checks.
- `tests/hrms-phase3-staging.sql` + `hrms-phase3-ephemeral.yml`: independent PostgreSQL 17 synthetics, FK/constraint negatives, RLS/default-deny, same-client aliases, historical-event immutability and transactional rollback.

## Access and security contract

- Supabase Auth and verified staff roles remain authoritative. Browser-provided roles, email or unreviewed client labels are **never** authorization.
- Admin/super-admin unrestricted: canonical client identity review, evidence approval, requisition final approval, full internal audit.
- Recruitment editor: edit only explicitly authorized client scopes, contacts/agency/sourcing/request workflow as permitted by reviewed role matrix; cannot approve canonical alias or final fulfillment.
- Viewer and client-external user: **no write**; external client portal permissions are Phase 6, not Phase 3.
- All new tables are `safwat_private`, RLS enabled, with **no** direct `anon`/`authenticated` table access and no new exposed RPC grants. A future separately reviewed server-verified, per-client scoped RPC layer is required **before any production UI may save**. This is deliberate, not a claim of completed connected functionality.
- Interview and sourcing links must be backed by a reviewed client alias. Historical unresolved cross-client/one-way visa associations are untouched. Recruitment case IDs are not assumed unique across historical processes; normalized row identity is used instead.
- No salary/bank data, payroll, leave, attendance, timesheets, client billing, external invite or commercial services.

## History, retention and recovery

- Requests have status transitions requiring evidence and authorized roles. The new status event ledger is append-only; updates/deletes fail. Existing recruitment candidate history remains in its original source.
- Contacts and agencies are **inactivated** instead of routinely deleted; identity and history records are not silently erased. A formal legal retention period for restricted contact information must be approved before enabling production collection; no invented retention window is applied.
- Production remains on its current schema. Staging rollback is the isolated database snapshot/transaction rollback (verified against synthetic data). For a future production release, take a verified schema/backup snapshot, record migration checksum and grants, use additive migrations, and disable the feature with an application flag if UAT fails—never delete the existing candidate or visa records to roll back.
- $0 limit is absolute. Existing staging Supabase Free/PostgreSQL and standard GitHub CI only; avoid paid storage, addons, scheduled jobs, Microsoft/WhatsApp charges.

## Implemented staging progress (21 December 2026)

- The existing $0 **Supabase HRMS Staging** project now has 12 distinct RLS-protected private HRMS tables (seven Phase 2 + five Phase 3), verified zero stored business rows, and zero created Auth users or staff. Three additive staging migrations are recorded in this project. No production SQL/table/role change.
- `docs/HRMS_PHASE3_AUTHENTICATED_API_STAGING.sql` supplies one verified-unrestricted-administrator catalog RPC and one atomic command RPC; it checks real Supabase Auth users, email confirmation, approved staff profile, immutable actor and unrestricted role **on the server**. Only `authenticated` may call these RPCs; `anon` cannot. Neither role receives raw table access. Scoped editors and external clients remain denied until a separate verified client-scope design.
- `docs/HRMS_PHASE3_CLIENT_EVIDENCE_STAGING.sql` stores verified legal-client identity evidence, recorded approving actor and verification time on the canonical master. No auto-generated alias mapping.
- `public/hrms-phase3-staging.html`, `public/js/hrms-phase3-staging.js`, `public/css/hrms-phase3-staging.css`: isolated staging-only administration UI for clients, aliases, contacts, projects, requests, positions, agencies, sourcing and interviews. Explicit Save uses the Phase 3 server RPC and visible confirmations; rejected writes retain the entered draft. The UI is **not linked to the live workspace** or an entitlement available to ordinary staff.
- `tests/hrms-phase3-authenticated.sql` verifies simulated approved admin CRUD/catalog and viewer, unverified, client-scoped and missing-JWT denials; the independent PostgreSQL 17 job runs against synthetic data and rolls back all test records.
- `tests/hrms-phase3-browser.cjs` exercises the actual staged form controls with a network-isolated mock and checks confirmed server saves, same-client ownership, failed writes retaining a draft, sign-out and revoked access. This proves UI behavior, **not** a signed-in GoTrue production/staging acceptance.

## Remaining Phase 3 gates (not completed)

1. The server-enforced **client-scoped editor** RPC, field-level grants and real GoTrue admin/editor/viewer/cross-client authenticated test identities must be approved, implemented and tested before making Phase 3 operational for the whole recruitment team. The current staging RPC is **admin-only** and safely denies other staff.
2. The staged staff page requires a real approved staging test account and authenticated acceptance. It has no active users yet. Until then synthetic claims and mocked browser tests are **not** proof of real signed GoTrue UAT.
3. Review and approve legal client identity/alias evidence with a designated data controller. No similarity-based auto-merge, no employee conversion, and no historic cross-client visa relink.
4. Supply an approved data retention policy for client contacts, backup/recovery, free-tier capacity readback, and a reversible production feature flag. A live portal, agency self-service and external invitations are not in this Phase 3 release.
5. Obtain owner authenticated Phase 2 HR-02/CLAIRE sign-off, Phase 3 staff UAT, and **specific production schema/roles plus main-merge authorization** before any production migration or publication. Production recruitment/visa records remain unchanged by this staging development.

**The current PR remains draft and does not deploy Phase 3 to the live Toolkit. Phase 3 engineering implementation is in progress, not complete.**


## Scoped access engineering extension — 21 December 2026

The owner authorized continued Phase 3 development; this does **not** constitute consent to impersonate employees, change real production staff/client access, import private personnel files or activate paid integrations.

- `docs/HRMS_PHASE3_SCOPED_ACCESS_STAGING.sql` adds **one** auditable private `hrms_staff_client_access` membership table; each grant or revocation records the verifying administrator, evidence and timestamp. This is not a duplicate HRMS employee/client identity. Approved editors and viewers can see only explicit client memberships, intersected with any earlier text-based staff scope; neither client names nor matching strings alone create access.
- Six exposed Phase 3 RPCs exist in isolated staging: administrator catalogue/commands; client membership admin approvals; approved membership selection; per-client scoped catalogue and per-client editor commands. All verify the Supabase Auth and approved staff profile on the server. Anonymous execution and private-table browser grants remain denied.
- `public/hrms-phase3-staging.html` and `public/js/hrms-phase3-staging.js` now offer a client selector for approved scoped editors/viewers. Viewer write controls, unrestricted alias/agency/client master creation by editors, and cross-client catalogues are blocked. A revoked/stale actor clears private UI state. Admins may review client assignments with evidence through a dedicated form.
- `tests/hrms-phase3-scoped.sql` tests synthetic editor/viewer/disabled/stale/no membership, cross-client access refusal, legacy scope intersection and revocation history; all tests run under a transaction and roll back. `tests/hrms-phase3-scoped-browser.cjs` checks real form event handlers with simulated network denial, write acknowledgment and account reset; synthetic browser passes must not be described as signed GoTrue acceptance.
- Existing staging Supabase now has **13** RLS-protected HRMS tables and no stored Auth users, staff, client grants, client master records or requisitions. There are no production Phase 3 changes, no external client accounts, and no employee conversion.

**Outstanding:** real signed-in staging acceptance using independently established approved test accounts; legal-client alias/evidence approvals; privacy/retention and production rollback review; explicit production authorization. A reader role cannot be promoted through the client membership endpoint. The only future role-dependent views are already restricted by server verification, not the browser.

## 23 December 2026 — Access revocation and recovery hardening

Engineering continued on **the existing draft PR #57**, entirely within the approved Phase 3 staging scope and $0 infrastructure.

**Access removal correction:** Previously `hrms_phase3_manage_access(..., 'revoke', ...)` validated the target as a currently enabled editor/viewer and required the client to remain active *before* recording revocation. This could prevent cleanup after an employee's access was disabled, their staff status changed, or a verified client was inactivated. The function now executes an evidence-backed revocation of an **existing active membership** after first verifying the currently signed-in unrestricted administrator and the revocation evidence. It does **not** reactivate the user, reinstate a client, grant a permission or bypass the approval gates on **new** memberships. Attempting to revoke a nonexistent/already-revoked membership fails. The historical grant episode remains in the private table with `revoked_by`, `revoked_at` and `revoke_evidence_ref`.

- Source: `docs/HRMS_PHASE3_SCOPED_ACCESS_STAGING.sql`; additive correction applied to the **existing synthetic-only staging project** using `docs/HRMS_PHASE3_ACCESS_REVOCATION_STAGING.sql`. This is **not** a production migration.
- Tests: `tests/hrms-phase3-scoped.sql` now covers three preserved grant/revocation episodes; denial of a fresh grant to a disabled user or inactive client; denial of duplicate revoke; and denial of any viewer-initiated revocation, in addition to all previous editor/viewer/cross-client/legacy-scope checks. Synthetic SQL is transactional and rolls back all test records.
- Real staging SQL readback verifies the revocation branch precedes target-state validation, the function remains SECURITY DEFINER with a fixed search path and no anonymous EXECUTE privilege, and staging remains at **zero Auth users, zero verified client rows, zero client grant episodes**. A direct anonymous request was explicitly denied in a rolled-back transaction.
- `.github/workflows/hrms-phase3-ephemeral.yml` now also executes `pg_dump` and `pg_restore` against a **second disposable CI database** and verifies **13 restored RLS private HRMS tables**, zero synthetic Auth users and memberships, and anonymous revocation denial. This uses no additional cloud project, backup service or paid add-on.

**Security and budget review:** Supabase staging security advisor still reports 6 intentionally authenticated callable SECURITY DEFINER RPCs (require formal release review), and 21 informational default-deny RLS-without-policy notices; no new `anon` table grant is introduced. Performance advisor identifies non-indexed foreign keys, to be reviewed with real query patterns before expanding indexes. These notices should not be suppressed by disabling RLS or opening private tables. Production read-only baseline observed on 23 Dec: **2,250 recruitment cases, 2,671 visa records, two staff profiles and zero Phase 3 production tables**. The staging environment retains no actual personnel records.

**Still required before Phase 3 release:** (1) approved real signed-in Supabase GoTrue admin/editor/viewer testing (staging has no identity accounts; synthetic claims are not an authenticated UAT), (2) designated data controller's evidence-backed client/alias mapping decisions and contact retention policy, (3) review/approval of the six intentional privileged RPCs, (4) final user-facing HR-02/CLAIRE owner acceptance and documented production rollback/feature-flag gates, and (5) **specific separate owner authorization for any production HRMS DDL, permission grant, GitHub main merge or Firebase deployment**. The Phase 3 PR remains draft; do not merge or deploy it to production automatically. No client identities are inferred from similar labels and no employee records are created.
