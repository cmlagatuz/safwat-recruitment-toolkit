# Safwat: Firebase backend -> Supabase migration (in progress)

## Verified destination (2026-12-17)
- Supabase organization **Safwat Al Khaleej Company**, organization ID `kukmqxsyxvfeewuzugkr`.
- New Supabase project **Safwat Recruitment Toolkit**, project ref `vmpgfvudnkuxqqwgyorh`, region `ap-south-1`.
- Private `visa-pdfs` bucket created, PDF MIME type, 15 MiB per file.
- `workspace_snapshots` and `staff_profiles` created with RLS enabled. **There are deliberately no permissive RLS policies and no application access yet.**
- Verified after creation: **0** workspace snapshots, **0** staff profiles. Production Firebase source records/users have **not** been migrated.
- Reproducible foundation SQL: `supabase/migrations/20261217000000_initialize_safwat_private_backend.sql` (already applied to the project; do not apply twice via an independent migration history tool without reconciling).

## Target architecture
Firebase Hosting **only** (existing GitHub main -> CI -> Hosting pipeline). Supabase Auth for sign-in, approval, viewer/editor/admin roles; Supabase PostgreSQL for application records; private Supabase Storage for visa PDFs. No Firebase RTDB/Auth/Storage in the final application, and no secondary document storage. **Do not switch live users until validation passes.**

## Source-of-truth and preservation
Current Firebase RTDB envelope is at `safwat/databases/main`: `{version,savedAt,updatedBy,data:{meta,recruitmentCases,visaRecords,customStages,...}}`. Preserve all fields, record IDs, Arabic content, client linkage, audit history and Asia/Riyadh date behavior; never fabricate a live export. The current `visaCopyFileName`, `visaCopyOriginalName`, `visaCopyUploadedAt` fields point to browser-selected local folder files, not Firebase Storage. PDF bytes cannot be migrated from RTDB; obtain each original file from the authorized attachment folder. Avoid logging or committing any exports, passport numbers, PDFs, session tokens or credentials.

## Required migration gates (not yet completed)
1. Obtain authorized authenticated **Firebase RTDB export** from the current live project through an approved admin migration session or existing JSON export UI, not a public database endpoint. Also obtain a secure **Firebase Auth user inventory** through an authorized admin path. Merely connecting GitHub/Supabase does not grant Firebase data access.
2. Create and test Supabase Auth onboarding with verified email, admin-approval and disabled-user behavior. Existing Firebase password hashes cannot be assumed portable; use an approved invitation/password-reset transition. Bind privileged role decisions to server-controlled profiles; prevent self-approval.
3. Import exact source data into the new Supabase project (initially JSONB preserving legacy fields). Verify case/visa counts, IDs, linkage, revision, a cryptographic digest of canonical payload and all existing user/role mappings. Keep a source snapshot through cutover verification; no ongoing second backend or secondary storage.
4. Implement revision-safe atomic writes using a server-side RPC/Postgres transaction with compare-and-swap revision, no blind updates. Apply RLS after a verified role model; test cross-client isolation, denied pending users, and viewer/editor/admin paths using authenticated staging accounts. Do not publish an all-staff-readable parent blob if external client portal access is required; use separate client-scoped projections.
5. Upload each *actual* visa PDF into the private `visa-pdfs` bucket; enforce PDF size/type, server-side authorizations and object path ownership, link files to same-client exact visa records, and support expiring signed URLs for staff viewing. Never use public PDF URLs; verify on another device.
6. Replace all Firebase Auth and RTDB calls across the classic scripts and late legacy overlays, update manifest/hash entries and tests, remove Firebase client libraries, retain existing UI/report field semantics. GitHub must be committed before Hosting release.
7. Run `npm run check`, `TZ=Asia/Riyadh npm test`, full Chromium staff workflows, staging security tests, schema/storage advisors and actual count/hash parity. Publish only after authenticated user acceptance, with a short coordinated write freeze and final delta reconciliation. Do not disable Firebase services until checks and successful sign-in are confirmed.

## Status
**Destination foundation only; migration/cutover not completed; no Firebase Hosting production change.** Real source data and account migration require authenticated Firebase administrative access not exposed by GitHub/Supabase connectors. This branch must not be merged as an assertion that the live backend has moved.
