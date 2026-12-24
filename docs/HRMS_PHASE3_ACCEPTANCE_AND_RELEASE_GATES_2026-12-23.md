# SAFWAT HRMS Phase 3 — Engineering completion and release gates

**Date:** 23 December 2026 • **Environment:** existing $0 Safwat HRMS Staging Supabase project only  
**Production:** no HRMS Phase 3 DDL or client-grant deployment is authorized by this document. Keep draft PR #57 separate from live R-01/R-02/R-05 and separate from the Client-correction proposal.

## Implemented engineering

| Workstream | Completion criterion |
|---|---|
| Verified legal clients and alias review | Administrator-only verified legal name, code, evidence; no similarity-based migration; unique approved source alias |
| Client directory | Separate reviewed legal client, contacts, branch/project/site hierarchy; same-client foreign keys |
| Manpower requests | Headers, requested positions/nationalities/quantities, evidence-backed request transitions and append-only events |
| Agencies | One agency master, no invented ranking, fees, or compliance equivalence |
| Sourcing | Existing recruitment **process row** (not name or old reference) and same-client approved case alias/evidence |
| Interviews | Verified sourcing and timezone-aware scheduling; a one-time **completed/cancelled/no-show** decision with original event ID, deciding staff actor, timestamp and evidence (new staged migration) |
| Scoped roles | Server-verified unlimited administrators; explicitly granted editor/viewer membership AND intersected legacy scope, disabled/revoked/signed-out denial |
| Client membership | Immutable approval/revocation episodes with actor and evidence; clean revocation after account disable or client deactivation |
| Save clarity | A server-acknowledged write stays **confirmed** even if the following refresh fails; prevent duplicate saves until a fresh authorized catalog read; bounded server save/refresh wait |
| $0 recovery | PostgreSQL 17 disposable CI schema dump/restore with all 13 private HRMS tables and RLS/grants checks; no paid backup service or extra Supabase project |

## Security inventory

Six exposed functions: `hrms_phase3_catalog`, `hrms_phase3_command`, `hrms_phase3_manage_access`, `hrms_phase3_my_clients`, `hrms_phase3_scoped_catalog`, `hrms_phase3_scoped_command`. Each is a **review-required** `SECURITY DEFINER` RPC in the `public` schema. Their fixed `search_path`, server-side verified Supabase Auth/staff profile and absence of anonymous `EXECUTE` are tested; `authenticated` alone does **not** confer admin rights. Private HRMS tables do not have raw Data API table grants, and all 13 use RLS default deny.

Review finding: Supabase advisory `authenticated_security_definer_function_executable` remains intentional but is **not** dismissed. Require explicit security owner acceptance of all six function bodies, and reevaluate on any subsequent source amendment. Reference: https://supabase.com/docs/guides/database/database-linter?lint=0029_authenticated_security_definer_function_executable .

## Staging and synthetic acceptance

- GitHub checks: `npm run check`, `TZ=Asia/Riyadh npm test`, Firebase rules emulator and Chromium on the PR merge ref.
- Disposable PostgreSQL 17 synthetic actors: approved admin; explicit client-scope editor; read-only viewer; disabled/revoked user; cross-client, forged role, missing/invalid email confirmation; no direct table rights.
- Interview outcome: cannot be entered without reviewed sourcing, evidence or authorized actor; one terminal decision per interview, no overwriting history, and editor cannot decide another client's interview.
- Phase 3 staging Supabase: additive schema and functions only. Zero real Auth users, client master rows, applicants and staff-client memberships; no production personal information copied to staging.
- **No real signed-in GoTrue staff UAT yet.** Simulated JWT SQL and mocked Chromium are development evidence only, never evidence of actual Supabase sign-in or external report permission.

## Final owner/organizational decisions still required

1. **Authenticated UAT identity:** Establish approved test-only staging admin/editor/viewer accounts using the normal Supabase Auth invitation/verification flow. Never send passwords in chat, GitHub or test files. Verify every role's actual API and UI, including revoked access and another-client denial, then deactivate the test accounts.
2. **Legal client registry:** Designated data controller must check documentation for each canonical legal entity and every exact legacy alias separately. Do not silently transfer old recruitment cases, visas or worker assignments.
3. **Contact retention:** Approve an organizational/legal retention schedule and access purpose for client contacts. Until then, do not collect real contact PII in Phase 3.
4. **Six privileged RPCs:** Security owner signs off on exact source, grants, actor checks and test matrix. Keep RLS and minimal private grants.
5. **Production change window:** Capture current revision/record counts/permission grants, verify a restorable production backup within $0, approve additive migration and feature-flag rollback, perform staff UAT and publish the tested GitHub SHA through existing CI/CD.
6. **Separate explicit production approval:** The owner must authorize both (a) the production HRMS schema/role migration and (b) merging the Phase 3 UI into `main` for Firebase release. Phase 2 HR-02/CLAIRE authenticated user acceptance remains independent and should be signed off.

**Never infer active workers, fulfilled vacancies or legal transfers from applicant stage, arrival date or passport number.** Phase 3 is recruitment and client requests, not Phase 4 employee conversion.

## Release exit definition

Phase 3 can be called **operational/live** only when all six gates are signed, production database checks pass, authenticated staff confirms end-to-end same-client and cross-client flows, the published SHA matches GitHub `main`, and release rollback controls have been exercised. A green synthetic CI alone closes **engineering readiness**, not production acceptance.
