# SAFWAT HRMS — Phase 2 Technical Acceptance & Owner Release Gate

**Prepared 19 December 2026.** Owner-approved v1.0 scope remains **106 included / 95 excluded-deferred**. The strict **$0 additional-fees policy** remains binding. This is an engineering acceptance checkpoint, **not authorization to deploy**.

## Source and application changes (draft PR #47)

- Correct CLAIRE save baselines on sign-out, role change, database replacement and remote CAS acknowledgement without masking real dirty/conflict states.
- Prevent legacy sponsor/visa-expiry/date/link scripts from silently changing records on Supabase page load, while preserving deliberate authorized edits.
- Add **HR-02 Data Quality Review** restricted to verified unrestricted administrators; reviewed client-label groups, candidate-ID and historic link counts, no automatic rewrite, client merge or report leakage.
- Preserve existing R-00 through R-05, tools and exports. Preserve SAFWAT as employer and multiple recruitment processes/assignment histories.

## Verified production read-only baseline (no writes by this work)

| Integrity control | Latest reviewed evidence |
| --- | --- |
| Recruitment cases | **2,202** |
| Permanent candidate profiles | **2,202**, unique Candidate numbers |
| Visa records | **2,671** |
| Verified normalized case/visa associations | **1,216**, zero orphan FKs |
| Raw historical cross-client pairs | **9** case-side |
| Quarantined visa-side raw associations | **10** directional references: 9 cross-client, 1 one-way |
| Workspace revision | **4** at most recent read-only checkpoint; may advance with legitimate staff edits |
| Canonical legal client labels | **NOT approved** from raw names; 33 case-label / 48 visa-label raw variants were previously observed |

Historical exceptions are **preserved, not auto-fixed**. No candidate/visa ID, staff role, employment status, PDF or RTDB source was modified.

## Real $0 Supabase staging acceptance

- Supabase Free org **Safwat Al Khaleej Company**. Two Free projects only: original production and synthetic-only **Safwat HRMS Staging**, \`ap-south-1\`. Project cost quoted **USD $0/month** by Supabase management before activation; both projects verified active and healthy.
- Seven single-purpose private HRMS tables instantiated **only in staging**, all seven RLS enabled with default-deny grants. No HRMS table has authenticated/anonymous browser SELECT or INSERT permission before endpoint design and reviewed policies.
- \`tests/hrms-phase2-staging.sql\`: synthetic employee-to-candidate source validation, immutable employee number, sponsor fixed to SAFWAT, cross-client project/request/assignment constraints, transfers as history, duplicate active assignment rejection and transactional rollback **PASS**.
- \`tests/hrms-phase2-supabase-auth-contract.sql\`: nine synthetic confirmed/unconfirmed/pending/rejected/disabled/scoped roles and attempts to elevate via user-editable metadata, simulated JWT claims under actual Supabase PostgreSQL \`authenticated\` role. RLS scope boundaries, no-JWT and anonymous denial, privilege minimization and rollback **PASS**.
- \`tests/hrms-phase2-supabase-cas-contract.sql\`: recreated production-version \`safwat_workspace_load\`, \`safwat_workspace_save\`, \`safwat_private.authorized\`, \`safwat_private.commit_full_workspace\` in a rollback-only real staging transaction. **Two synthetic client datasets**, seven staff/authorization scenarios, actual read→save→reload at incremented revision, stale-CAS conflict, Candidate ID protection, all-visa-deletion rejection and client-scoped read/write denial **PASS**.
- CI \`.github/workflows/hrms-phase2-ephemeral.yml\` now runs the same authorization/CAS contracts in a disposable PostgreSQL 17 container using a synthetic-only Auth facade and includes a complete **pg_dump/pg_restore synthetic recovery rehearsal**. Latest expanded SQL workflow: [GitHub Actions #50464571092](https://github.com/cmlagatuz/safwat-recruitment-toolkit/actions/runs/50464571092), **PASS**.
- **Post-rollback readback:** 0 staging employees, 0 assignments, 0 canonical clients, 0 synthetic Auth users, 0 candidate case fixtures, 7 private tables. No live candidate/person data has entered staging or GitHub.

**Important distinction:** PostgreSQL sessions used simulated JWT claims with synthetic rows in \`auth.users\`. This exercises real RLS and production-version RPC logic but is **not proof of a GoTrue-issued signed login**. A real owner/staff authenticated browser UAT remains an owner-intervention gate; do not overstate test coverage.

## Legacy and UI regression evidence

- GitHub static tests, unit tests, Firebase rules emulator, and synthetic Chromium checks cover CLAIRE, Supabase load/save states and no unsolicited writes, account isolation, HR-02 admin role downgrade/sign-out cleanup, candidate editing and R-01/R-05 reports.
- Full application exact-head run on latest docs/CI change must be **green before requesting merge**, see PR #47 checks; the prior complete application run [#50463055223](https://github.com/cmlagatuz/safwat-recruitment-toolkit/actions/runs/50463055223) passed.
- Branch PR merge and Firebase production deployment job remain deliberately skipped.

## Open decisions / acceptance gates (owner intervention only)

1. **Explicit production release approval:** authorize merging [draft PR #47](https://github.com/cmlagatuz/safwat-recruitment-toolkit/pull/47) into \`main\`, which **automatically deploys Firebase Hosting**. No Supabase production DDL, no changes to staff grants/credentials, no historical client relinking, no billing or feature expansion are included.
2. **Authenticated UAT:** owner signs into the normal toolkit in their own browser (never share passwords/tokens) and verifies role, loading and save status; after authorized release check HR-02 and R-00–R-05. Browser tab currently displays sign-in, so owner must authenticate independently. For write-path confirmation, use an approved nonproduction synthetic route; never edit a real applicant merely for testing.
3. **Historical exception decisions:** 9 cross-client and 1 one-way raw associations require owner/data-controller approval if/when resolved. Preserve current untouched values pending that review. Any canonical client mapping waits for reviewed evidence, not an automatic fuzzy merge.
4. **Future production employee schema:** the private seven-table design is **staging only**. Do not execute its SQL in production without separate later migration approval and a verified rollback strategy.
5. **Zero fees:** no Pro-only leaked-password protection, paid government integrations, SMS, WhatsApp charges, Microsoft licenses, PITR or extra compute. Use existing free quotas; if exhausted, defer the affected feature.

**Engineering status:** Source fix, synthetic CI, genuine Supabase PostgreSQL authorization and CAS rehearsals, client-scope negatives, data-integrity review and backup/rollback are complete. **Production acceptance is waiting solely on owner authenticated UAT and the separate release authorization; do not claim a live Phase 2 deployment.**
