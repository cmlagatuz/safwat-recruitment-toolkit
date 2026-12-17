# Safwat normalized database — relationship review and implementation

Reviewed and implemented 2026-12-17. Supabase organization **Safwat Al Khaleej Company**, project `vmpgfvudnkuxqqwgyorh`. Branch: `chatgpt/supabase-backend-foundation-20261217`. **Not a live Hosting cutover.**

## Design principle: one authoritative table per job

| Table | Sole responsibility | Imported rows | Relationship |
| --- | --- | ---: | --- |
| `staff_profiles` | Approved Safwat role, email and client scope | 0 | `user_id` FK → Supabase `auth.users.id` |
| `candidate_profiles` | Permanent person identity (not a recruitment case) | 2,201 | `recruitment_cases.candidate_profile_id` FK → candidate_profiles.id |
| `recruitment_cases` | R-02/R-05 applicant progress and fields | 2,201 | Stable source ordinal; duplicate legacy business IDs retained |
| `visa_records` | R-01 visa allocation, identifiers, attached PDF reference | 2,671 | Optional verified `linked_case_row_no` FK → `recruitment_cases.row_no` |
| `campaigns` | Recruitment campaign planning | 5 | Separate campaign ID; client text retained |
| `ceo_cases` | CEO exception/problem cases | 22 | Separate CEO case ID; client text retained |
| `audit_events` | Historical and subsequent audit events | 2,000 | Append-only; admin read |
| `workspace_state` | One revision counter, custom stages, metadata | 1 | Singleton; no duplicate operational records |

**Not added:** a redundant `applicants` table, second `visa_documents` table, generic `user_roles` table, a duplicate client table, or a duplicate agency table. This export contains client/agency labels attached to records, **not** a separately managed authoritative client/agency directory. Creating such tables and auto-splitting names would introduce speculative identity merges.

Native `storage.buckets`/`storage.objects` hold visa PDFs and their technical metadata in the *single private* `visa-pdfs` bucket. The visa record owns its active PDF path `visaCopyStoragePath`. Use **stable visa IDs**, not array row numbers, in object paths, e.g. `visas/VR-000001/visa-<opaque>.pdf`. Storage bucket is private, PDF only, 15 MiB limit. No second storage provider.

Each operational row retains its original variable legacy fields in **one JSONB `data` column**, with indexed/generated identity and client columns. This is a transitional hybrid relational model: independent entities are separated, link identity is enforced where possible, and no historic fields are dropped. Once the application uses this schema, consider selectively typing frequently queried fields, **not** copying data into second tables.

## Source relationship analysis (actual 2026-12-17 export)

- 2,201 recruitment cases; 2,671 visas; 5 campaigns; 22 CEO cases; 3 custom stages; 2,000 source audit events.
- 1,225 applicant-side `linkedVisaId` references, of which 1,216 resolve unambiguously to the same-client visa and point back.
- 1,226 visa-side `linkedRecruitmentCaseId` references, of which 1,216 resolve unambiguously and reciprocate.
- **1,216 verified two-way links** materialized as real foreign keys.
- **9 missing/invalid applicant→visa references** and **9 missing/invalid visa→applicant references**; one additional visa reverse link disagrees with the applicant. None silently remapped.
- **One duplicate business applicant ID** `RC-001152` occurs twice within the same client; these are **two distinct non-identical records**, so `case_id` is deliberately not unique. `row_no` preserves each source entry and original array order.
- Three visa records have a blank `client`; preserved without filling from guesses. Scoped users cannot access them without an explicit authorized administrative resolution.
- All 2,671 visa `visa_id` values are unique, so `visa_id` is globally constrained unique; PDF keys do not shift when array order changes.
- Three existing visa entries carry local-only `visaCopyFileName`/original-name/timestamp metadata. **Zero PDF bytes** exist in the export, so no live PDFs were transferred.
- Existing legacy field aliases (including old salary and medical fields) remain intact. Do not conflate empty/missing values or automatically deduplicate cross-client people.

## Lossless import validation

The supplied JSON was validated at 6,542,929 bytes with SHA-256
`ec13485bdc485dfc1837b2c2177d1746ab97eba7ccc527426e869785e3f1d493`.
The initial private Supabase snapshot contained its entire JSONB source.

The normalization migration populated all seven tables **inside one transaction**, reconstructed the original nested JSONB in exact array order (including all audit objects, stage list and metadata) and required `IS NOT DISTINCT FROM` equality to succeed. The entire migration would roll back on any mismatch. It verified exactly 1,216 mutual valid links, then **dropped `workspace_snapshots`** after parity. No duplicate snapshot or second storage remains in Supabase.

## Authorization and API

- Supabase Auth is the only planned authentication provider. `auth.users` on signup triggers a `staff_profiles` row with **viewer / pending / disabled=false**; unverified or pending accounts never gain database access.
- Email confirmation, admin approval, disabled status and `viewer/editor/admin` role are evaluated **server-side**. Client-scope list is embedded in the one `staff_profiles` table (NULL means approved internal access to all clients). A new user cannot approve themself.
- RLS applies to **every public table**. Applicant, visa, campaign and CEO rows are readable only for approved users with matching client scope. Audit events are admin-only. Write access through the atomic workspace RPC is limited to approved unscoped editor/admin profiles.
- `public.safwat_workspace_load()` is a SECURITY INVOKER RPC that returns a legacy-compatible envelope built from authoritative tables with RLS filtering; `public.safwat_workspace_save(expected_revision,incoming)` delegates to a private function that validates the user, uses a locked compare-and-swap revision, updates all business entities transactionally, re-establishes reciprocal foreign keys, and appends previously unseen audit IDs. No direct public-table write grants.
- The private Storage policies check approved staff + client scope and the **stable visa ID**; uploads additionally require a verified same-client applicant–visa link. Editor upload rollback can delete only the editor's own still-unreferenced object. No public document URLs.
- JS adapter `public/js/supabase-backend.js` implements Supabase Auth, RPC load/save, 15 MiB signed-PDF validation, upload/link, private download, and admin staff approval operations. It is **staged only** and not yet loaded by `public/index.html`.

## Verification done and still required

Verified on destination database: case/visa/campaign/CEO/audit row counts, 3 custom stages, 1,216 verified FKs, one duplicate case ID preserved, three blank-client visas preserved, snapshot removed, RLS enabled and restricted access. Simulated unauthenticated access was rejected and an authenticated session without an approved profile saw zero operational records. Supabase security and performance advisors: **no findings** at this checkpoint.

**Blocked for live cutover:** Supabase project has **zero Auth users** and zero staff profiles. The uploaded JSON does **not** include the Firebase Auth user directory or approval role mappings. There are no physical visa PDF files. A verified migration of staff account approvals and new login flow, real-browser workflow testing, re-export/final delta reconciliation, and main-branch GitHub CI + Firebase Hosting release remain required. Keep the existing Firebase live backend unchanged until all these gates pass.


### Additional transactional acceptance (no permanent test users)

- An approved synthetic editor was created **inside a SQL transaction**, then used the RLS-protected `safwat_workspace_load()` and `safwat_workspace_save(1,...)` entry points. Load succeeded; atomic save returned next revision `2`. The test transaction was **rolled back**, and a subsequent query confirmed revision `1`, 0 Auth users, 0 staff profiles, and the original 2,201/2,671/2,000 counts.
- A synthetic viewer restricted to the **AMERICANA** client was also tested inside a rolled-back transaction: exactly **1,359** recruitment records, **781** visa records and **3** campaign records were visible; 0 audit events, only the test user's own staff profile. These counts matched privileged same-client counts, proving other clients were excluded by actual PostgreSQL RLS.
- An authenticated session with no approved profile was denied both the read RPC and write RPC with `42501`. Anonymous access to tables was rejected by SQL grants.
- These are database-level acceptance tests, **not** a substitute for the real user/login, browser/UI and PDF bytes tests required before live cutover.


## 2026-12-17 Addendum — Candidate History (one new responsibility)
The schema now contains **8 application tables**. A new `candidate_profiles` table stores only permanent Candidate IDs and sequential references; it does not duplicate applicant or visa data. The 2,201 existing cases each received a unique Candidate ID, with zero automatic matches by passport or name. Historical cases now have a generated, indexed `candidate_profile_id` foreign key and normal saves cannot silently change existing Candidate IDs. Repeat applications can deliberately reuse a verified Candidate ID while keeping independent recruitment and visa rows. Details and the staged R-05 interface are documented in [CANDIDATE_HISTORY.md](CANDIDATE_HISTORY.md).


## Initial Staff Leadership authorization (2026-12-17)
Safwat application roles now include **super_admin**, strictly reserved for the verified main owner email. Bryan's verified email receives **admin**, with privileges for ordinary viewer/editor account approvals only; administration of admin-level accounts and the owner is restricted to the sole super admin. This extends the existing single `staff_profiles` role table — **no redundant roles table added**. Direct table writes are removed in favor of an audited role-management RPC. See [SUPABASE_ADMIN_ACTIVATION.md](SUPABASE_ADMIN_ACTIVATION.md). Activation requires a genuine Supabase email confirmation, not a generic signup request.
