# Safwat Supabase staff authorization — approved initial leadership

**Role rules configured on 2026-12-17 in the Safwat Al Khaleej Company Supabase project** `vmpgfvudnkuxqqwgyorh`. Supabase Auth was configured in the connected Edge session with the production Site URL and redirect allowlist, email provider/signups enabled, email confirmation ON, and anonymous sign-ins/manual linking OFF. **Application roles are not Supabase Dashboard organization membership.** The final website is still on Firebase Auth until the cutover gates pass.

## Approved designated accounts

| Exact verified work email | App role upon verified-email activation | Scope |
| --- | --- | --- |
| `c.lagatuz@safwahr.com` | `super_admin` — Super Administrator | Unrestricted all-client and all-workspace access; overall staff management |
| `b.cruz@safwahr.com` | `admin` — Administrator | Unrestricted all-client recruitment/visa operations, reporting, audit visibility and everyday staff approval |

There is **only one Super Administrator seat** in the application. Bryan can manage viewers/editors, but **cannot** promote an admin, change his own rank, modify another admin, or disable/demote the owner. The Super Administrator can manage all non-owner staff, including administrators, and approve/reject/disable accounts, set roles and client scopes. Direct authenticated role UPDATE is revoked. All changes use server-side, audited `safwat_manage_staff` RPC.

The applicant/visa CRUD, audit, sensitive PDF and Candidate History permissions use `safwat_private.authorized`. `super_admin` passes the existing `read`, `edit` and `admin` checks and adds an exclusive `super_admin` action. Neither role can bypass row-level controls by editing its own JWT/user_metadata: authorization comes only from the server-controlled profile table and verified `auth.users` identity.

## Zero-password, fail-closed activation

The database initially has **0 Supabase Auth users** and therefore **0 staff profiles**. No temporary passwords or fake accounts were created. The server trigger creates any new signup as **viewer/pending** regardless of submitted metadata. An **email-confirmation change from unverified to verified** on the authoritative Supabase Auth user promotes **only** the two exactly matched work email addresses to the designated approved roles.

Important safety property: If Supabase Auth is misconfigured to pre-confirm email addresses *on insertion*, the reserved accounts remain **viewer/pending**. They cannot accidentally get administrator privileges without genuine email confirmation or manual identity review. Verify Supabase Auth > Email provider > **Confirm email ON**, plus correct production redirect URL, *before* issuing real onboarding signups/invitations.

User experience after the app is integrated: the owner and Bryan each register using the specified work address and a password only they know, click their own Supabase confirmation link, then sign in. The confirmation transition grants the pre-approved role. Do **not** request their passwords, login links, OTPs, service keys, access tokens or password hashes in chat.

This is **application** Super Administrator access. It does **not** automatically make the user the Supabase **organization/project owner** in the Supabase Dashboard. Dashboard organizational membership must be managed independently through Supabase's own team controls.

## Verifications performed against actual Safwat destination

All synthetic tests ran inside SQL transactions ending in `ROLLBACK`, leaving **0 actual Auth users, 0 staff profiles**, original workspace revision `1`, and all application records intact.

- New owner and Bryan identities started as viewer/pending. A subsequent `email_confirmed_at` update assigned the sole **super_admin** and **admin** roles with `approved` status and unrestricted client scopes.
- A profile inserted **already pre-confirmed** remained viewer/pending, confirming safe failure if email confirmation is bypassed.
- The verified Super Administrator passed `authorized('super_admin')` and granted an administrator role via `safwat_manage_staff`. The role change created an audit entry and a new workspace revision **within the transaction only**.
- The verified Administrator passed `authorized('admin')`, not `authorized('super_admin')`, and could approve a restricted editor.
- Attempts by Bryan to disable the Super Administrator and to promote a new admin were **both rejected**. Direct `UPDATE` permission for authenticated staff role columns was confirmed **false**; the update RLS policy was removed.
- Final Supabase security advisors returned **0 security findings**. A newly created candidate identity creator index has an informational unused-index warning; not a security issue.

## Access matrix

| Operation | Viewer | Editor | Administrator (Bryan) | Super Administrator |
| --- | :---: | :---: | :---: | :---: |
| View authorized records and documents | ✓ | ✓ | ✓ | ✓ |
| Edit recruitment/visa records, upload visa PDFs | — | ✓ | ✓ | ✓ |
| Audit and all-client reports | — | — | ✓ | ✓ |
| Approve/suspend viewer or editor accounts | — | — | ✓ | ✓ |
| Assign administrator role | — | — | — | ✓ |
| Modify another administrator | — | — | — | ✓ |
| Modify or demote the Super Administrator | — | — | — | — |
| Full internal system governance | — | — | — | ✓ |

## Pending before live activation

- New Supabase sign-in/approval UI integrated with the 2026-12-17 React/classic JS workspace.
- **Real** email verification for these two accounts (no Auth users exist yet).
- Existing Firebase user account inventory and role migration, plus original visa PDFs.
- Complete backend cutover, final Firebase delta reconciliation, full CI / browser acceptance and GitHub `main` -> Firebase Hosting release. No premature disablement of Firebase services.

Source migration: `supabase/migrations/20261217090000_reserved_safwat_administrators.sql`. Staged browser adapter: `public/js/supabase-backend.js` with regression tests. PR #33 remains draft.
