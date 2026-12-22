# SAFWA HR live Reports at safwahr-workspace.web.app

## Owner-approved change

On 22 December 2026 the owner selected the **password-protected live client report plus optional public aggregate summary** and requested the new `safwahr-workspace.web.app` hostname, with `/reports/` rather than `/tracker/`. This is a new reporting system, not a renamed copy of the old static HTML.

**Firebase site ID** `safwahr-workspace` was created in the existing Firebase project by main-merged PR #59, GitHub Action #50983434098, and the original site was verified intact. A Hosting site existing **does not mean its content has yet been deployed**. Do not claim an accessible /reports page until the separate hosting deployment checks succeed.

## URLs

- Internal SAFWAT staff workspace: `https://safwahr-workspace.web.app/workspace`.
- Recipient password-protected report: `https://safwahr-workspace.web.app/reports/{approved-client-slug}`.
- Optional public aggregate: `https://safwahr-workspace.web.app/reports/{approved-client-slug}/summary` (only if opted-in by an approved admin).
- Internal admin report manager: `https://safwahr-workspace.web.app/reports/manage.html` (existing Supabase staff email/password; clients do not use this).
- `/reports/` is a privacy-safe landing page; it never enumerates client names.

The old `safwat-recruitment-toolkit.web.app` site remains intact as a fallback through phased migration. Do **not** change the Firebase project ID; Firebase Hosting site IDs and project IDs are different.

## Client experience

- Client gets a single permanent, branded URL and a **12–72-character strong password** delivered by a separate channel. No account or SAFWAT internal user role.
- Authorized data loads on demand from existing Supabase production case/visa records and refreshes every **120 seconds** only while the page is active. Manual refresh is available.
- The page clearly displays last database revision/update time, disconnected/stale state, stage counts, applicant rows with recorded facts only, search, and CSV export of permitted columns. It never reports success on a timed-out read.
- A short-lived 30-minute memory-only report session is scoped by a cryptographic token hash to **one share**; refresh/reopen later may require password again. Link and password can be revoked immediately by admin. No tokens or database credentials in the URL or browser storage.
- Public aggregate is **off by default**. If explicitly opted in it returns zero candidate rows, no free-text stage labels, and suppresses cohorts under five. It never shows names, passports, MOFA, dates, medical outcomes, documents or identifiers.
- Detailed recipient view excludes salary, bank, notes, IDs not included in the allowlist and PDF document content. Candidate **names** are off by default. Passport and MOFA values are off by default and enabled only by deliberate separate admin approval. Even authorized recipient views do not retrieve private visa PDFs.
- The existing staff-only R-05 Download HTML remains a dated **offline snapshot**. Do not label that file live; staff can instead create a secure client report link in the new admin manager.

## Scope rules and project limitation

Existing source `public.recruitment_cases` and `public.visa_records` use exact free-text `client` columns; the live report access record requires an **explicit exact label** selected and approved by an unrestricted staff administrator. No fuzzy/automatic entity merge, passport-based matching, or cross-client visa document join.

**There is no reliable project identifier on existing production recruitment cases today.** The first release serves verified **client-wide** reporting only. A URL containing a project name does **not** create a project filter, and admins must not issue a project-specific link claiming narrower scope. Actual project sub-report links require reviewed record-to-project assignments, an approved server-side project filter and separate cross-project tests. Existing Phase 3 HRMS draft PR #57 does not automatically grant these external client shares.

## Security design

- Firebase Hosting is static transport only. No live client data, passwords, full database JSON or signed document blobs are deployed to Hosting, GitHub or HTML.
- All external reads use Supabase Edge Function `safwat-live-reports`, with a pinned Supabase JS SDK, service credential restricted to server-side runtime, **exact server-side** client filter and strict field allowlist. This function has `verify_jwt=false` solely because it performs its own password-bound session and verified signed-in admin JWT controls; no Edge secret is included in browser assets.
- `safwat_reports.shares`, `access_attempts` and `sessions` have RLS enabled, no direct public/anon/authenticated grants, and service-role-only RPC execution. Passwords are bcrypt-hashed, never retrievable; session tokens are stored as SHA-256 hashes.
- Brute-force mitigation includes five failed attempts per share/fingerprint per 15 minutes. This is **not** claimed to defeat distributed IP-spoofed attacks; operational monitoring and eventual stronger abuse controls are required before exposing sensitive identifiers to broad audiences.
- Admin create, list, revoke and rotate verify an existing, approved, enabled unrestricted administrator through Supabase Auth `getUser` and staff profile. Rotation kills prior sessions. Admin cannot grant a client share by URL only.
- Static reports CSP restricts scripts to same origin, network connections to production Supabase, blocks framing and disallows caching; client strings only render via textContent, and CSV cells neutralize formulas.
- All external-report data is read-only; no write, no recruitment process mutations or HRMS employee conversion from report links.

## Verification status (not interchangeable)

- Automated synthetic Postgres 17 password, session binding, tenant cross-check, grants, revoke, rotate, rollback and schema tests: `.github/workflows/live-reports-staging.yml`.
- Standalone report and report-manager Chromium tests with mock API/password failures, row privacy, connection reset, manual refresh and mobile responsiveness: `tests/live-reports-browser.cjs`, `tests/live-reports-admin-browser.cjs`.
- **Isolated staging** has only empty source-compatible table shapes and the three RLS-protected report-access tables. No real employee, applicant, password, recipient share or staff account is seeded. Staging Edge Function is live only to prove anonymous denial; it has no reports.
- GitHub Actions Edge smoke `live-reports-edge-smoke.yml` verifies anonymous and public queries for a nonexistent report are denied. A successful *denial* is not proof of real authenticated staff or recipient UAT.
- Before production link issue, review Supabase advisor warnings, verify actual staff admin login, password creation/unlock/rotation/revoke, cross-client record isolation, exact allowlist, idle refresh behavior, origin headers, free-tier monthly invocation budget and cleanup of transient access attempt records.

## Controlled release / rollback

1. Review all source code and latest GitHub CI (unit, rules, Chromium, SQL, deployed staging-edge anonymous denial). Do not merge a failing PR.
2. Back up live Supabase schema and confirm current case/visa/staff counts. Apply **additive** `docs/LIVE_REPORTS_ACCESS_SCHEMA.sql`; no original recruitment or visa rows are to be updated.
3. Deploy `supabase/functions/safwat-live-reports` from the same reviewed commit with `verify_jwt=false`, then verify anonymous denied access while **no shares exist**. This backend release is separate from GitHub Hosting.
4. Merge approved reports PR into `main` after backend validation. The original GitHub→Firebase CI deploys the old site from GitHub; the `deploy-safwahr-site.yml` workflow runs **only after** that main CI succeeds and deploys specifically to the second site. It checks exact hosted `/workspace`, `/reports/<synthetic>`, JS and admin page bytes against the same main SHA.
5. On operational launch, an approved unrestricted admin uses `/reports/manage.html` to select a verified client, attach internal recipient approval evidence, generate a strong password and issue one link. Password and link travel separately. Keep public summary and identifiers off unless deliberately approved.
6. If backend / live verification fails, do not send client links; disable/revoke shares and leave old workspace available. Do **not** delete existing recruitment, visa, candidate, employee or authentication tables as a rollback.

**Budget:** reuse two existing Supabase Free projects (staging and production), existing Firebase Hosting project/site, GitHub Actions and free-tier Edge Functions. No purchase, billing switch, new Firebase project, Cloud Functions paid plan, SMS or WhatsApp provider is authorized.

## 22 December — Exact client source enumeration and report pagination repair

Production read-only counts established that recruitment cases (2,245 rows) have 34 distinct nonblank client labels, visa records (2,671 rows) have 48, with **50** exact labels across both. The original report manager did two `.select('client').limit(5001)` reads, but PostgREST capped the actual responses to 1,000 rows each: only **43** distinct clients appeared in the combined first-1,000-row coverage, leaving **7** verifiable existing client labels absent. Screenshot scrolling was not the sole issue. At least one client also has 1,359 recruitment cases, so the external report reader needed the same fix to avoid partial applicant exports.

- `public.safwat_report_source_clients(p_actor)` is a **service-role-only SECURITY INVOKER** SQL RPC that verifies the approved unrestricted administrator and returns SQL `UNION` exact labels from the complete recruitment/visa source tables. This RPC does not read `auth.users`, require elevated direct table permissions for clients, or merge arbitrary aliases. Only the Edge function's verified administrator list action calls it.
- The read-only Edge report projection pages client-filtered data in 1,000-row `row_no` order and rejects reports with more than 5,000 source rows rather than silently truncating. The client-facing disclosure allowlist and password gate remain unchanged.
- The administrator interface now supports typed client search with a visible full/matching client count. It still submits the exact saved source label, not a title-derived/fuzzy value.
- SQL regression includes an exact client label placed past synthetic row 1,000. Browser regression verifies 50 options, searching, and preservation of the selected authorized client.
- Existing source records, visa links, staff permissions, previous report shares and old Firebase site are untouched. The source-label selector is not a replacement for separately reviewed canonical legal identities under HRMS Phase 3. Previously unrecorded clients or clients with no source records are not automatically generated.
