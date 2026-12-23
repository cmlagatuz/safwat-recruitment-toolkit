# Safwat client correction and R-02/R-05 applicant workflow

Status: **Client reassignment is proposed, not deployed or authorized as a production database operation**. The R-02 Edit entry-point repair and R-05 selected-project batch addition are implemented for synthetic PR acceptance.

## Why ordinary Client edits currently fail

Production Supabase `safwat_private.commit_full_workspace` rejects any change to the Client field of an existing recruitment case, regardless of whether a linked visa has been disconnected. This is an intentional immutable-identity safeguard. The existing single-unlinked-visa Client correction exception covers only *visa inventory rows*, and **does not** give permission to edit a case's Client through the general save function. Frontend attempts otherwise create a dirty draft which will be rejected.

## Recommended one-case Change Client wizard

Expose a dedicated **Change Client** button next to Edit Applicant in R-02 and R-05. Do not silently loosen the ordinary case editor or re-use the single-visa mutation exception.

1. Staff chooses one exact recruitment **process row**, with a visible permanent Candidate ID and existing Client. Search by case reference, candidate and passport, but never rely on those fields as unique mutation keys. The chosen canonical row ordinal is authoritative.
2. Choose an existing **verified** destination client, with no fuzzy alias matching. Require a reason, source evidence/reference and pre-change preview: Candidate ID, process ID, original Client, target Client and every linked visa/reference that may block the operation.
3. Check **both directions** of recruitment/visa links (including quarantine/historical one-way references), and reject if any unresolved association exists. Do not automatically unlink a historical link; offer a separate explicit reviewed unlink with its own audit event if appropriate.
4. Distinguish **data correction** from **new recruitment process** and **deployed worker transfer**. Only a verified mistake on an appropriate unlinked, non-deployed case may be corrected in place. A genuine new recruitment process receives a new RC process ID under the same permanent Candidate ID. A real employee transfer closes the previous assignment episode and opens a new one; never rewrite employment history.
5. An authorized server RPC performs a **single-row, revision-guarded transaction**, checks verified unrestricted actor and legal-client approval, compares the expected original Client and current link status, updates only that row, records immutable before/after/reason/actor/timestamp evidence, and returns new revision plus affected-row proof. Never update all matching Client strings or all applicants in the same project.
6. On conflict/timeout, keep form open, never label it Saved, and display verified server status before retry. View complete correction history in the applicant's R-05 Candidate History. Allow authorized reversal only by a separate audited correction event, never deletion of history.

**Approval gates:** owner sign-off on correction vs transfer policy, legal client aliases, staff approval matrix, audited migration/RPC tests against synthetic PostgreSQL, an authenticated GoTrue staged acceptance, explicit production SQL authorization, and a matched GitHub/Firebase release. No live client/case/visa data, HRMS role or production schema was changed by the present PR.

## R-02 Edit improvement (staging PR)

- The pipeline Edit button now includes the original source-row position. The capture handler passes the exact in-memory source record to the shared case editor; duplicate old RC references cannot silently edit the first matching unrelated record. Older controls without this hint retain the original ambiguity guard.
- If the user lacks a verified editing session, the table shows a persistent entry notice in addition to the existing toast.
- An ordinary edit to an existing process with a changed Client now stops **before local mutation or a rejected CAS**, with a plain explanation. All other allowed fields remain editable.
- The record editor still requires an authorized user and uses the existing revision-CAS write and save event lifecycle.

## R-05 batch applicant creation (staging PR)

- R-05 project has a **Batch Add Applicants** action for verified editor/admin staff, next to Add Applicant. It reuses the existing R-02 Excel/paste importer and generates the template with the selected exact client.
- The project Client is locked by the import context. Files with conflicting Client values are rejected rather than rewritten. Blank imported Client is filled only after the project scope is verified. Each nonblank row needs a name; no silently skipped candidate rows.
- Review up to **100** new cases in one batch. Block passports duplicated inside the imported batch or in current cases for the selected project; repeated processes must use Candidate History instead.
- Import uses one existing authorized workspace CAS save, not a save per row. The button locks after submitting. On an unconfirmed/rejected write, the form explicitly warns against a duplicate retry until server revision is checked. Never call a false/undefined/timeout result Saved.
- The existing R-05 project refreshes only after the confirmed save event. No staff permission grants, external report access, new cloud storage or paid services.

## Verification

The reviewed changes require the real-surface Chromium acceptance test `tests/supabase-full-browser.cjs`, unit checks, Firebase rules emulator and synthetic Supabase save fixtures. This branch is separate from draft Phase 3 PR #57. Production remains unchanged until CI passes and the appropriate release is explicitly authorized.
