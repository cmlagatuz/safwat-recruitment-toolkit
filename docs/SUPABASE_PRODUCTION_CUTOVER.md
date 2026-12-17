# Safwat Supabase production cutover — verified state 2026-12-17

**Supabase is the target database.** The legacy application homepage remains on Firebase Auth/RTDB until the controlled cutover, so do not characterize it as migrated. Firebase Hosting remains the static web host under GitHub-to-Firebase CI/CD.

## Authoritative project and launch route
- Supabase organization: Safwat Al Khaleej Company; project ref `vmpgfvudnkuxqqwgyorh`.
- Staff Supabase entry: https://safwat-recruitment-toolkit.web.app/supabase-workspace.html.
- Legacy live homepage: https://safwat-recruitment-toolkit.web.app/.
- No service-role or other secret in any public asset.

## Verified database counts and relationships
- `auth.users`: 1; sole verified, active, approved `super_admin`: `c.lagatuz@safwahr.com`. The owner account was genuinely email-confirmed by Supabase. Do not require a new account signup.
- `candidate_profiles` 2,201, `recruitment_cases` 2,201, `visa_records` 2,671, `campaigns` 5, `ceo_cases` 22, `audit_events` 2,000, and `workspace_state` revision 1. `staff_profiles` has one approved Super Administrator.
- The full baseline was normalized from the owner's 2026-12-17 JSON export without losing variable fields; 1,216 verified same-client reciprocal recruitment↔visa links; one duplicated historic applicant business ID remains two distinct cases by design.
- A privileged owner **RLS read/atomic CAS save** and a synthetic new-case plus permanent candidate-ID creation both passed inside rolled-back SQL transactions; no production data or identity rows were changed.
- Private `visa-pdfs` bucket exists, PDF MIME only (15 MiB), but has **zero actual objects**. Three historic PDF filename references have no actual bytes in the source JSON.

## User and data security
- Supabase Auth and DB policies authorize verified approved staff with role/client restrictions. Pending users see zero records. Only a verified owner can protect or change admin-level accounts. Existing staff Firebase passwords cannot be copied to Supabase; staff must register/invite and obtain approved roles.
- Private Storage PDF links are never public, and uploaded original filenames are not authorization.
- Supabase Auth password breach protection was reported **disabled** by the advisory; enable via dashboard when available: https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection.

## Migration code — historical files, already applied
The ten `supabase/migrations/20261217*.sql` files under GitHub `main` are the **audited applied migration history**, mirrored from previously deployed Supabase changes. **Do not replay** the original snapshot conversion (`20261217010000_normalize_safwat_business_relations.sql`) on this project; its source `workspace_snapshots` relation was intentionally deleted after parity. The migrations were not executed a second time when committing them.

## Final no-data-loss cutover requirements
1. Verify fresh LIVE Firebase `safwat/databases/main` and staff role registry against the import. `scripts/audit-live-rtdb.cjs` and the one-time sanitized GitHub Actions audit retrieve only aggregate counts, revision and SHA-256. Do not log/export passports or candidate data.
2. **Never overwrite Supabase with a raw legacy Firebase JSON envelope.** Existing `candidateProfileId` values were generated on Supabase. A raw reimport would create new permanent IDs for existing cases. Only a controlled reconciler preserving each existing identity, record ordinal and unique visa path may import verified deltas; refuse guessed or ambiguous mappings. Audit revision must be stable at time of cutover.
3. Migrate/invite all authorized existing staff to Supabase Auth and validate owner/admin/editor/viewer, email confirmation, denied unauthorized access, client restrictions and session revocation. Preserve Firebase accounts until complete.
4. Make all staff workflows from the legacy homepage (R-00 through R-05, editing/bulk and Excel, client reports, operations, utilities, linked visas/PDFs and sign-out) use the new Supabase adapter, **not Firebase Auth/RTDB**. Synthetic browser tests are necessary but a real verified-owner Supabase browser acceptance is also required.
5. Authorized staff must re-upload the physical three local visa PDFs to `visa-pdfs`; the original export contained filenames only.
6. Coordinate a brief Firebase write freeze, compare the final source revision/hash and Supabase case/visa/identity link counts, then publish the Supabase-powered application via tested GitHub `main` to Firebase Hosting. Monitor real owner read/edit and staff access before decommissioning Firebase database.

Source of truth: `AGENTS.md`, `docs/SUPABASE_SCHEMA_REVIEW.md`, `docs/CANDIDATE_HISTORY.md`, and `docs/SUPABASE_ADMIN_ACTIVATION.md`. Draft PR #33 contains unfinished legacy UI features and must **not** be merged blindly into current `main`.
