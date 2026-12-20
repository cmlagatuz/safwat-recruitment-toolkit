# SAFWAT HRMS Phase 2 — stabilization and architecture (staging only)

> **Dated addendum — 20 December 2026:** The historical notes below describe the development/staging gate as it stood on 19 December. PR #47 has **since merged** and the verified web source is live. Its stabilization and HR-02 changes passed the main release; the proposed seven-table HRMS schema remains **staging-only**. Latest production counts are 2,203 cases/profiles, 2,671 visas and 1,217 normalized links (no orphans); existing 9 cross-client / 1 one-way raw exceptions are preserved. See [the verified Phase 2 closeout](HRMS_PHASE2_CLOSEOUT_2026-12-20.md). Owner authenticated HR-02/CLAIRE UAT remains separately unverified; this historical document is not a fresh mandate to merge PR #47 again.

**Owner authorization:** 19 Dec 2026, "proceed", interpreted as authorization to begin Phase 2 development under the locked v1.0 scope. This is **not** authorization to merge to `main`, release Firebase Hosting, mutate production personnel data, alter production roles, enable paid services, or apply SQL migrations to production. Keep all changes on a review branch and draft PR until separate release approval.

## Fresh read-only Supabase audit — 19 December 2026

Project: `vmpgfvudnkuxqqwgyorh`; Supabase Auth/Postgres is primary, Firebase is Hosting and frozen historical recovery source.

- `workspace_state.revision=2`, `meta.schemaVersion=4`.
- 2,202 `recruitment_cases`; 2,202 `candidate_profiles`; 2,671 `visa_records`; two approved staff profiles (counts only, not a login test).
- All 2,202 cases link to a candidate profile. All 2,202 profile numbers are unique. Existing candidates can have multiple recruitment processes: **do not equate a case to an employee**.
- 1,216 visas with normalized case foreign keys, zero orphaned normalized visa FK targets.
- One duplicated historical recruitment *business case ID* remains; preserve the two distinct cases and row-based identities.
- 33 distinct nonblank case client labels and 48 visa client labels under casefold/trim comparison. These are *label counts*, not a verified count of unique client organizations; do not deduplicate automatically.
- Eight `public` tables all show RLS enabled and eight SELECT policies. This alone does **not** prove API/RPC/field-level authorization; audit SQL grants, private functions, and roles before exposing new data.
- Current public FKs: `recruitment_cases.candidate_profile_id -> candidate_profiles.id`, `visa_records.linked_case_row_no -> recruitment_cases.row_no`; no canonical client, employee, project/site or assignment tables yet. One private Storage bucket exists. A read-only transaction under `authenticated` without a JWT returned **zero** case, visa, candidate and staff rows; this validates the no-JWT boundary, not actual cross-client authorization.
- Security advisor: leaked-password protection disabled (Supabase documentation notes a paid-plan requirement); configuration/cost approval required before enabling. Performance advisor: `candidate_profiles_created_by_fk_idx` unused (informational, not a deletion instruction).
- Known historical exception register from prior cutover: nine reciprocal cross-client visa link pairs and one one-way same-client link, protected in source compatibility layer. **No relinking, guessed matching, mass data repair or silent deletion**. Do not infer duplicate people from repeated passport strings.
- Historical missing PDF bytes and additional staff registration remain deferred under owner instructions.

Read-only SQL audit template: `docs/HRMS_PHASE2_READONLY_AUDIT.sql`. Always compare newer counts before preparing a migration.

## Logical entities — no production DDL in this phase

Keep existing tables as owners of existing candidate, recruitment, visa, staff, workspace and audit fields. Do **not** add multiple tables with the same job or duplicate full case/visa/person JSON across modules.

| Canonical responsibility | Proposed entity | Critical constraints and links |
|---|---|---|
| One client identity | `clients` | UUID PK, canonical display name, verified active/inactive state, immutable stable code; no automatic legacy-text overwrite |
| Reviewed historical labels | `client_aliases` | Alias + source + client FK; evidence, mapping approval and ambiguity flag; unique normalized alias only **after** conflict review |
| Client operational sites | `client_projects`, `work_sites` | Client FK, optional project parent, site ownership and effective dates |
| Client manpower requisitions | `manpower_requests` and request lines | Client/project/site FK, nationality and position requirements, approved request status and request history |
| Legal SAFWAT workforce | `employees` | Unique employee number, employer fixed to SAFWAT, optional unique candidate_profile FK, verification evidence and approval; internal/client-deployed type is an **assignment**, not duplicated employee tables |
| Verified assignments and transfers | `employee_assignments` | Employee/client/project/site FKs, effective dates, historical status, requested/approved by, no silent overwrite of old episodes |
| Restricted review and history | `hr_approval_events` (or compatible unified audited events) | Actor/action/time/evidence, append-only reviewed transitions, no payroll amounts |
| Restricted documents | Supabase private Storage + `document_records` | Owner type/key, MIME, bucket/key, encrypted transport, minimal metadata, signed-time-limited fetch after server-enforced scope |

Validate each name and relation against actual schema, indexing, RLS, SQL grants, existing audit capability and owner workflows before deciding the physical schema. Prefer one common approval event ledger if it meets distinct audit requirements. No created table is approved merely because this document mentions it.

## Client mapping procedure

1. Export **counts and hashed identifiers only** from production for baseline; any label-level review must stay within an approved restricted internal environment.
2. Casefold/trim and Unicode-normalize labels only to **propose** groups. A matching label is not authorization to rewrite foreign keys or client names.
3. A designated internal approver selects the canonical client and records evidence for each alias; keep ambiguous labels unresolved, especially case vs visa aliases.
4. Stage compatibility views/projections that resolve *approved* mappings while preserving raw `client` text and existing R-01/R-02/R-05 exports and filters.
5. Roll back only the new mapping rows/pointers and new app feature flag if staged validation fails; never destroy historical case records, passport/visa history, or Candidate IDs.

## Save indicator stabilization — source correction staged, production acceptance pending

Current scripts: `public/js/legacy/098-clairestep1.js` (`CLAIRE.status()`, `lastSig`, `watchRemote` and queued persistence), `public/js/workspace.js` (`refreshSync()`), `public/js/persistence.js`, `public/js/supabase-firebase-bridge.js`, and cloud loader `public/js/legacy/011-cloudfirstv250.js`.

The header `Supabase connected` is only last successful authenticated **read**, while the workspace pill `Unsaved changes` compares mutable `window.DB` against CLAIRE's last signature. It can arise from real unsaved edits, load-time canonicalization, remote object replacement or a stale baseline. Source review reproduced a session-lifecycle defect: CLAIRE retained its previous actor/DB signature and revision when the UI reset on sign-out. A revision-checked pending write could also resolve after the user or database changed. An independent Chromium acceptance uncovered a second critical cause: three legacy visa scripts (`055` sponsor sweep, `056` expiry sweep, `088` visa date/link pair sync) could mutate Supabase records **automatically when staff opened the workspace**, producing unwanted revision increments and false "Unsaved changes" status. The feature-branch patch disables those **background** legacy mutations on the Supabase bridge while retaining their existing Firebase-only behavior and explicit authorized staff editing. The CLAIRE patch tracks signature by actor and DB instance, drops old pending status on session changes, checks late acknowledgements against the original actor, exposes the actual loaded revision separately from a confirmed write, and preserves dirty/conflict warnings. The full Supabase synthetic browser now verifies zero auto-writes at current schema 4 after idle refresh, unchanged expired visa/sponsor/date fields, a true unsaved edit, signout cleanup and an admin-only HR-02 view. **The owner's actual live session remains unobserved and must not be declared production-fixed before UAT.** No label is forced to "Saved" without an acknowledged matching cloud revision.

Required synthetic and authenticated staging acceptance:
- First approved Supabase load: revision source, baseline signature after sanitization, no spontaneous dirty status after hydration, no legacy Firebase connection.
- Edited fields: dirty -> queued -> saving -> server-confirmed persisted revision; write failure and stale-CAS conflict must remain visible and preserve local edits.
- A remote refresh during a local edit must not overwrite the local draft or reset the dirty flag.
- Session switch/sign-out must clear PII and the prior account's revision/baseline; reconnect re-verifies the current session and scope.
- Client-scoped viewer cannot write; signed out/pending/rejected staff cannot read workspace records.
- Use only synthetic data in test logs and screenshots. Compare exact persisted values after reload; *do not test writes using a live applicant*.

Do not merge a cosmetic label workaround that masks unsaved work. Stabilization is only complete after a demonstrated root-cause fix plus a browser round trip and confirmed server CAS acknowledgement.

## Stage/release gates

1. Approved v1.0 scope remains fixed (effective 106 included IDs, 95 excluded/deferred). Never add payroll, attendance, leave, billing, public client access or external government integrations.
2. Set up an isolated synthetic staging database/project, inspect Supabase API grants and all privileged functions (RLS on tables alone is insufficient), record export scope and backup/recovery strategy.
3. Write and dry-run additive, versioned migrations on staging only; preserve old rows and stable candidate identities, review historical anomalies one by one.
4. Run read-only parity checks, foreign-key/uniqueness/idempotency/revision CAS tests, role escalation and cross-client negative tests. Rehearse restore using sanitized synthetic records.
5. Run `npm run check`, `TZ=Asia/Riyadh npm test`, and all Chromium and legacy Firebase emulator regression suites. Existing test gates are not proof of new Supabase authorization until separate negative tests pass.
6. Explicit owner UAT and **separate production release approval** are required before any PR merge to `main` (automatically deploys Firebase), live SQL migration, permissions change, service activation or external invitation. Protect the frozen Firebase historical source.

## Implemented on draft PR #47 (no production changes)

- `public/js/legacy/098-clairestep1.js` and `public/js/workspace.js`: actor/DB-scoped revision signatures, safe sign-out/account transitions, late-save acknowledgement isolation and honest status text; cache-busted HTML script/style URLs and updated extracted asset checksum.
- `public/js/legacy/055-sponsorandeditfixv2911.js`, `056-autoexpirev2912.js` and `088-safwatv450.js`: suppress unattended sponsor, expiration and date/visa-link repairs **only** in Supabase mode to prevent unintended saves on read; explicit authorized edits and original Firebase behavior remain. Browser regression covers overdue visa/date/sponsor fixture values and zero saves on hydration. Asset manifest hashes and HTML cache keys are updated.
- `public/js/hrms-client-review-core.js`: pure client-label grouping and count-only data integrity models. Automatic alias merging, person merging and historical link mutation remain forbidden.
- `public/js/hrms-data-quality.js` and HR-02 panel in the full Supabase shell: admin-only, read-only client label review with private search, quarantined link summary and session/downgrade cleanup.
- `docs/HRMS_PHASE2_STAGING_SCHEMA.sql`: **proposal, not a live migration**; seven private single-responsibility tables for verified client identities/aliases, work units, requisitions/lines, employee master identity and assignment history, with default-deny grants, RLS, immutable identity/history guards and cross-client FK checks.
- `.github/workflows/hrms-phase2-ephemeral.yml`: synthetic PostgreSQL 17 constraints and negative tests, rollback, full synthetic backup/restore and referential integrity readback; no real personnel data or external database credentials. Earlier run #50397228975 passed before the expanded immutable identity tests; final run evidence is required for the final commit.
- `docs/HRMS_PHASE2_READONLY_AUDIT.sql` and `docs/HRMS_PHASE2_EXCEPTION_AUDIT.sql`: reproducible aggregate-only production audits. Exact fresh anomalous link counts: 1,225 case-side raw references (9 cross-client); 1,226 visa-side raw references (10 quarantined: 9 cross-client, 1 one-way); 1,216 linked verified FKs, none orphaned. No raw ID or passport logged.
- `docs/HRMS_TRANSFORMATION.md`: revised to the locked 106/95 owner feature scope, removing outdated attendance/payroll development assumptions.

## Remaining explicit approval/acceptance boundaries

1. **Supabase staging project: created and verified for $0.** Safwat organization remains Free with two active projects: production `vmpgfvudnkuxqqwgyorh` and staging `xrcdzupcjydowwdilmlh`. Management quoted **USD $0/month** for the second project. The staging project runs only synthetic data, and the proposed seven-table private HRMS schema plus `tests/hrms-phase2-staging.sql` completed a real PostgreSQL 17 default-deny/foreign-key/rollback acceptance. All seven HRMS tables have RLS enabled, no anonymous/authenticated grants, and zero durable HRMS rows after rollback. Public synthetic candidate and case stubs have also been explicitly secured with RLS and revoked browser grants. Still required: production-equivalent Supabase Auth/RPC synthetic identities, approved super admin/admin/scoped viewer, pending/rejected/no JWT and cross-client negative reads/writes before release.
2. **Owner authenticated UAT:** after stage checks, verify real save/reload, stale CAS conflict, account switch, role downgrade, sign-out, HR-02 and R-00 to R-05 in an approved session. Do not run writes against actual applicant records as substitutes for a staging test.
3. **Review real client aliases and 9+1 protected historic links** in an internal restricted workflow; avoid guessed matching, do not ship automatic consolidation. Request specific reviewer decisions only for unresolved cases.
4. **Production release:** separate explicit approval for any production Supabase DDL, staff/client grants, Firebase `main` merge (auto deploy), live data mutations or service plan upgrade.
5. **Leaked-password protection:** existing advisory remains. Official Supabase documentation says it requires **Pro**; Free plan cannot silently enable a paid setting. Keep the issue documented for separately approved account/security work.

**Status:** All work so far is limited to the feature branch, read-only production SQL, synthetic CI and the draft PR. No production deployment, Supabase write or real-record import.

## $0-only delivery policy

As instructed by the owner on 19 December 2026, development must use existing Free allocations only. **No additional fees, automatic usage upgrades, paid project/branch compute, add-on, subscription, payment method activation, or paid third-party integration.** Cost-dependent selected features (Microsoft 365, WhatsApp Business, SMS, paid AI, Pro-only security features, paid government API access) must be held and not simulated as fully functional. Verify actual $0 pricing before activating any new service, prefer local tests and synthetic fixtures, check existing free quotas, and stop at the approval boundary if no zero-cost implementation exists. Staging exists at $0/month; monitor quotas and avoid any data copy from production. See `docs/HRMS_ZERO_COST_POLICY.md`.


## Final Phase 2 technical acceptance — 19 December 2026

Full acceptance matrix is `docs/HRMS_PHASE2_ACCEPTANCE.md`. The real $0 Supabase staging project passed both the **nine-actor simulated JWT + RLS authorization matrix** and the **seven-actor, two-client original production-version Supabase load/save/CAS SQL** with rollback. The same SQL contracts are now included in the disposable PostgreSQL 17 GitHub CI checks and its synthetic backup/restore test. All staging synthetic actor and worker rows were verified absent after rollback. This completes the technical staging goals without additional fees; it does not replace a real signed GoTrue login. Existing authenticated owner tab currently shows the sign-in screen and cannot be used to test owner live acceptance without the owner's own sign-in. Protected historic visa association exceptions require reviewed evidence before any future edits. No main merge or production DDL until separate explicit owner approval.
