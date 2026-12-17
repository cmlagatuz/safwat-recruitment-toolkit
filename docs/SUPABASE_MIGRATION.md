# Safwat Firebase -> Supabase-only backend migration

**Latest state: 2026-12-17 — relational database implemented; live cutover is NOT complete.**
Authoritative design evidence: [SUPABASE_SCHEMA_REVIEW.md](SUPABASE_SCHEMA_REVIEW.md).

## Destination and non-overlapping service responsibilities

- **Supabase organization:** Safwat Al Khaleej Company (`kukmqxsyxvfeewuzugkr`).
- **Supabase project:** Safwat Recruitment Toolkit, ref `vmpgfvudnkuxqqwgyorh`, `ap-south-1`.
- **Final backend:** Supabase Authentication + PostgreSQL + private Supabase Storage.
- **Hosting only:** Firebase Hosting, deployed from tested GitHub `main`.
- **No second database or file bucket.** The initial JSONB `workspace_snapshots` source was removed *after* an exact transactional reconstruction/validation.

## Completed

1. Imported the user-provided 2026-12-17 R-00 database JSON, source SHA-256 `ec13485bdc485dfc1837b2c2177d1746ab97eba7ccc527426e869785e3f1d493`, size 6,542,929 bytes.
2. Created seven distinct RLS-protected application tables initially: `staff_profiles`, `recruitment_cases`, `visa_records`, `campaigns`, `ceo_cases`, `audit_events`, `workspace_state`. Counts: 0, 2,201, 2,671, 5, 22, 2,000, 1 respectively.
3. Verified byte-matched source snapshot and exact JSONB source-to-relational roundtrip in one database transaction. Preserved case and visa entry order, historical and Arabic fields, all 2,000 audit events, one duplicate case ID and three visas with blank clients. Dropped the old snapshot after passing parity.
4. Validated and materialized 1,216 unambiguous same-client reciprocal visa→recruitment foreign keys. Kept nine broken links from each direction and one inconsistent reverse reference for manual review.
5. Established a single private `visa-pdfs` Storage bucket (15 MiB PDF limit). File paths use **globally unique stable visa IDs** rather than array ordinals. Role/client/approval RLS controls read, upload, replacement and safe delete/rollback. No public document links, no duplicate `visa_documents` table.
6. Configured Supabase Auth pending-profile creation on signup, server-controlled approval/roles, optional client scoping. No account self-approval. Existing Firebase credentials never copied.
7. Implemented protected `safwat_workspace_load()` and revision-CAS atomic `safwat_workspace_save()` RPCs for the legacy data contract. SQL writers are restricted to verified, approved, unrestricted editors/admins.
8. Added **staged** browser adapter `public/js/supabase-backend.js` for Supabase sign-in/signup, approval, full workspace RPC, private PDF upload/view, and one-time login transition. Its unit tests are in `tests/supabase-backend.test.js`. **The adapter is not yet loaded by the production HTML.**
9. Destination audit: `get_advisors` returned no security or performance findings. Unauthenticated SQL access denied. Authenticated sessions without an approved profile saw zero operational rows. No synthetic production user created.

## Initial Supabase leadership roles (2026-12-17)
Supabase Auth URL settings were configured in the connected Edge session on 2026-12-17: Site URL `https://safwat-recruitment-toolkit.web.app`, redirect allowlist `https://safwat-recruitment-toolkit.web.app/**`, email signups/provider enabled, email confirmation ON, and anonymous sign-ins/manual linking OFF. No Auth users were created. The user designated `c.lagatuz@safwahr.com` as the only **Super Administrator** and `b.cruz@safwahr.com` as **Administrator**. The reserved role activation on verified email, owner protections, hierarchical audit-only staff settings RPC, and zero-password onboarding are implemented. No actual Supabase Auth users or confirmation emails exist yet, and production Auth is not switched. Supabase Auth confirmation **must be ON** prior to real signup. See [SUPABASE_ADMIN_ACTIVATION.md](SUPABASE_ADMIN_ACTIVATION.md).

## Candidate History addition (2026-12-17)
One additional identity-only table `candidate_profiles` now holds 2,201 stable candidate IDs (8 application tables total). A case has a real identity foreign key, repeat cases may share one verified ID, and R-05 history and guarded reprocessing were added to PR #33. Existing visa links and all historic records remain intact. SQL sandbox tests passed; UI and real Supabase staff acceptance depend on the remaining backend cutover. See [CANDIDATE_HISTORY.md](CANDIDATE_HISTORY.md).

## 2026-12-17 browser-native Supabase workspace (staged)

A new **/supabase-workspace.html** route loads /js/supabase-backend.js and /js/supabase-workspace.js. It contains no Firebase SDK or Firebase RTDB API; it signs staff in with Supabase Auth, gates on verified and approved server profiles, loads the existing normalized database through RLS-protected RPC, lists R-01 and R-02 records with client search, edits selected fields via revision-checked atomic RPC, privately uploads/previews visa PDFs through Supabase Storage, clears local screen state on sign-out, and manages approvals through the audited server RPC. Test: tests/supabase-workspace.test.js.

**This is not the legacy app migration or production home route.** It remains a draft feature, not accessible on Firebase Hosting until GitHub main deploys. It cannot be accepted with zero actual staff Auth users or an unreconciled live Firebase database. Existing R-00/R-05/utility workflows still need parity before replacing public/index.html. The original live Firebase Auth + RTDB are preserved to avoid locking out staff.

## Outstanding production blockers

- **No Supabase Auth users** (0) and no approved staff profiles (0). The uploaded R-00 database export does not contain the Firebase Authentication identity directory or the existing role/approval registry. Need secure authorized Firebase staff inventory and matching Supabase Auth onboarding/reset invitations; the account owner must activate and approve a verified administrator before cutover. Never silently promote the first signer.
- Three historic visa records refer to files only in user-selected local folders. Actual PDF bytes are missing from the JSON. Reupload those PDFs from authorized staff folders to private Supabase Storage.
- The classic public UI and late-loaded legacy scripts still use Firebase Auth/RTDB for live staff. Stage and verify their conversion to the Supabase adapter end-to-end (R-00 through R-05, exports, quick/bulk edits, sign-out isolation, account approval and PDF upload). Remove Firebase SDKs only when all workflows pass.
- A new live Firebase export for final **delta reconciliation** is required, since staff could have edited Firebase after the December 17 export. Compare counts and IDs; pause writes briefly during controlled final cutover, then let Supabase be the only backend.
- Run `npm run check`, `TZ=Asia/Riyadh npm test`, Chromium workflows, active-role RLS/Storage tests, then merge after CI and verify exact Firebase Hosting deployment. **No manual Firebase-only Hosting change.**

## Safety and operating rules

Do not claim the live website uses Supabase yet. Preserve current Firebase data/accounts until a verified live session demonstrates data parity. Do not put source JSON, passports, credentials or PDFs into the Git repository. No StarApple account/project access is involved. Do not create redundant data tables or introduce an additional document storage service.

## Migration SQL

1. `supabase/migrations/20261217000000_initialize_safwat_private_backend.sql`: destination foundation.
2. `supabase/migrations/20261217010000_normalize_safwat_business_relations.sql`: **live-source-specific**, exact verified data conversion and removal of the old snapshot.
3. `supabase/migrations/20261217020000_visa_pdf_storage_policies.sql`: initial path policies (superseded by item 5).
4. `supabase/migrations/20261217030000_workspace_rpc_cas.sql`: protected RPCs.
5. `supabase/migrations/20261217040000_stable_visa_pdf_paths.sql`: stable globally unique visa ID paths and policies.
6. `supabase/migrations/20261217050000_pdf_upload_rollback.sql`: editor own-object cleanup on failed record commit.

**Important:** These migrations have already been applied to the Safwat Supabase project. The conversion migration expects the original imported snapshot and is not a blank-project seed script. Do not replay it against the already-normalized live project.

7. `supabase/migrations/20261217060000_candidate_identity_history.sql`: identity-only table, safe one-to-one backfill, RLS, history RPC, guarded writes and audited correction.
8. `supabase/migrations/20261217070000_candidate_profile_creator_fk_index.sql`: creator FK index.
9. `supabase/migrations/20261217080000_unique_process_identity.sql`: exact source identity uniqueness for corrections.
