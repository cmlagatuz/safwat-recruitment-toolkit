# SAFWAT HRMS Phase 2 — stabilization and architecture (staging only)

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
- Current public FKs: `recruitment_cases.candidate_profile_id -> candidate_profiles.id`, `visa_records.linked_case_row_no -> recruitment_cases.row_no`; no canonical client, employee, project/site or assignment tables yet. One private Storage bucket exists.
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

## Save indicator stabilization — source investigation, not yet accepted as fixed

Current scripts: `public/js/legacy/098-clairestep1.js` (`CLAIRE.status()`, `lastSig`, `watchRemote` and queued persistence), `public/js/workspace.js` (`refreshSync()`), `public/js/persistence.js`, `public/js/supabase-firebase-bridge.js`, and cloud loader `public/js/legacy/011-cloudfirstv250.js`.

The header `Supabase connected` is only last successful authenticated **read**, while the workspace pill `Unsaved changes` compares mutable `window.DB` against CLAIRE's last signature. It can arise from real unsaved edits, load-time canonicalization, remote object replacement or a stale baseline. No cause has been definitively established for the owner's prior session; **never replace it with "Saved" without an acknowledged matching cloud revision**.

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

**Phase 2 outcome at this checkpoint:** database baseline and architecture work started; save-status cause, stage migration implementation and authenticated UAT remain open. Production is unchanged.
