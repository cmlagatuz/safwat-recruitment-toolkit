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

## Remaining Phase 3 gates (not completed)

1. Finish **server-enforced** scoped RPCs, minimal staff grants and GoTrue authenticated admin/editor/viewer/cross-client negative tests against synthetic staging.
2. Implement connected Phase 3 internal UI with verified role gating, per-field authorization, candidate/requisition linking, revision conflict protection and explicit saved/failed feedback. No preview masquerading as saved data.
3. Review legal client master/aliases with the owner using actual evidence in restricted production context; **no automatic production alias matches**.
4. Stage and verify interview, agency, request and sourcing browser CRUD workflows; record both unit and SQL coverage plus accessibility, empty/error states.
5. Obtain owner authenticated Phase 2 HR-02/CLAIRE UAT, Phase 3 UAT and a **specific production schema/roles and merge authorization** before running any production migration or publishing this Phase 3 UI.
6. Add retention notice, backups, safe free-tier capacity check, and a reversible feature flag for the eventual controlled launch.

**The current branch does not deploy or create production HRMS entities, and does not mark Phase 3 complete.**
