# R-05 Candidate History & Reprocessing — Supabase migration

**Implemented on the Supabase migration branch; not yet enabled on live Firebase Hosting.**

## Design

A **candidate** is a permanent identity; a **recruitment case** is one separate processing attempt. One candidate may have many recruitment cases. Each case independently keeps its client, employer, stage, dated medical/SVP/biometrics milestones, notes, salary, visa association and document history.

Exactly **one new business table** was required: `public.candidate_profiles` (candidate UUID, sequential human-readable candidate number, creation timestamp and creator). All personal and application data remains in existing `recruitment_cases`; visas remain in `visa_records`; events remain in `audit_events`; PDFs remain in private Supabase Storage. No duplicate candidate/visa/document/audit tables.

`recruitment_cases.data.candidateProfileId` is the permanent identifier. A stored, indexed generated UUID column on `recruitment_cases` carries a **real foreign key** to `candidate_profiles.id`. Multiple cases may refer to the same profile. The API exposes a human-readable `CAN-000001` reference via a secure RPC, not by guessing from passports.

## Safe initial migration

The December 17 dataset had **2,201** distinct recruitment case records, **57** missing passports and no repeated valid passport value after normalization. No person linkage was inferable with certainty; the entire dataset was backfilled **one permanent identity per existing case**, creating **2,201** candidate profiles, with **no automatic merges**. Zero older cases or visa references were changed except adding the new foreign-key identity metadata on each case.

If a process is started via regular R-02 addition, the database creates a new candidate profile automatically. If started via R-05 **Start New Process** for a verified candidate, it retains that Candidate ID while generating a distinct new process ID. This is a deliberate workflow choice, not a name/passport comparison.

## R-05 behavior

The applicant profile displays **Candidate History & Reprocessing** with the permanent ID, process count, distinct dated process rows, stage, client, case reference and linked visa. A history item opens its own R-05 case. The history is **not** a copy of the milestone timeline, which still belongs to each case.

An approved editor can choose **Start New Process** after Supabase Auth cutover. The existing R-02 form opens as a blank application with only the current name, nationality, passport, birth date and client suggested for review. **No medical/visa/status/stamping/deployment data is carried over.** The user must confirm new details and save normally.

Within the duplicate-warning UI, an intentional same-candidate repeat using the same passport is treated as expected. A competing duplicate assigned to a **different** Candidate ID still warns; the persistent link is enforced by SQL.

Historical records **must not be auto-merged** based on passport, name, birth date, nationality or phone. If staff notice a possible repeat for a record lacking a confirmed link, they must request an approved administrator correction.

## Roles and privacy

- Staff must be email-verified, approved and active.
- Candidate profiles are readable only when the user is authorized to see at least one associated recruitment case.
- The history RPC returns **only rows in clients permitted by existing RLS**, never a cross-client roster. The pre-cutover R-05 history helper is limited to the selected client.
- An admin-only, revision-checked `safwat_relink_candidate_process` RPC can link a historic process to another existing Candidate ID or split a mistakenly shared identity into a new one. It requires an explicit correction reason (minimum 10 characters), updates the original case metadata, adds an immutable audit entry and increments the global revision.
- Normal workspace saves reject lost/changed Candidate IDs or removal of existing process history. A unique client/case-ID/creation-time index ensures the precise historical case cannot be confused with the existing duplicate business ID.
- Public/anonymous access to these tables and operations remains denied; no service-role key is sent to browsers.

## Verification

- 2,201 candidate profiles; 2,201 source cases; all source case IDs and 1,216 verified visa FKs preserved; zero empty profile IDs; no automatic multi-process groups.
- SQL transactional new process linked to an existing candidate: **2** processes under one ID, history RPC returned **2**, no additional person created. Rollback preserved counts.
- SQL transactional normal new case: creates exactly **1** new identity. Rolled back.
- SQL transactional admin relink: created one audit event and advanced revision by 1. Rolled back.
- Changing a historic Candidate ID through ordinary `safwat_workspace_save` returned PostgreSQL **23514** and was rejected.
- Synthetic UI tests: `tests/candidate-history.test.js` and `tests/candidate-history-browser.cjs`; browser command wired into GitHub CI. Confirm final CI result before approval.
- Supabase security advisor returned no findings. A just-created FK index may be reported as **unused** until real application queries occur; this is informational.

## Pending full cutover

This feature is staged inside **PR #33**. Current production still runs Firebase Auth/RTDB, and Supabase has **zero staff Auth accounts**. The feature should only be enabled after the rest of the approved Supabase-only backend migration, real user approvals, final Firebase source delta reconciliation, private visa PDF migration, Chromium acceptance, and GitHub main→Firebase Hosting release.
