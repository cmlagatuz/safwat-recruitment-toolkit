# 2026-12-19 — Supabase timeout repair and Firebase release safeguard

## Confirmed incident
- PostgREST authenticated calls to `public.safwat_workspace_load()` repeatedly failed with SQLSTATE **57014** (statement timeout). Supabase's `authenticated` role has a baseline **8s** limit; the full-workspace RPC has 1,210 observed calls averaging approximately 1.07s and a successful peak near 7.93s, leaving little headroom.
- Main GitHub CI at `ee699c42c65b4ea474439db19170efd2a8f3a2b1` passed unit, rules and Chromium but stopped at the **read-only Firebase source cutover guard**. The previous frozen baseline was Firebase version **629**. Do not bypass this gate just to deploy UI repairs.

## Production database correction
- Applied **the existing-function scoped** migration `safwat_workspace_rpc_timeout_reliability` to the production Supabase project `vmpgfvudnkuxqqwgyorh`.
- `public.safwat_workspace_load()` and `public.safwat_workspace_save(bigint,jsonb)` now each use `SET statement_timeout = '30s'`. No global role changes, RLS/policy modifications, user grants, record writes, new paid capacity or background jobs.
- Both remain **SECURITY INVOKER**. A read-only verified-owner session simulation using the original `authenticated` role loaded revision **11** and **2,203** recruitment cases successfully, without changing revision.
- **Further live logs** showed repeated 57014 timeouts on the browser API after the function-only correction. Supabase authenticated PostgREST has its own 8-second outer request limit. A second bounded migration changed the **authenticated** role timeout to 30 seconds, issued `NOTIFY pgrst, 'reload config'`, and retained the separate anonymous role's 3-second timeout. Role configuration confirmed `authenticated=30s` and `anon=3s`; this is a bounded stopgap, not a replacement for future query profiling. No RLS, service-role, user grant or business data changed. A real browser read/edit and upload acceptance check is still necessary.

## Source drift audit (read-only)
- Workflow `Safwat Firebase source read-only drift audit` successfully accessed Firebase using the existing GitHub secret. It printed only section/chunk hashes, counts and summary metadata—not applicant values.
- Firebase source version **631**, last saved **2026-12-19 08:48:29 UTC**, has **2,202 cases, 2,671 visas, 5 campaigns, 22 CEO cases** and **2,000 rolling audit entries**; its source digest is **4dc57f30a8694d757f2a5f3803c33f9ed732ebe82dfd26e7883a1a883b27234e**.
- Target Supabase at the incident inspection: revision **11**, **2,203 cases, 2,671 visas** and **2,003 audit rows**. These are not identical counts, so source parity is unproven; do not update the frozen expected Firebase revision/digest simply to unblock CI.
- Reconcile newer Firebase updates with Supabase *and* protect the extra Supabase candidate, using per-record approved identity and change history, under a coordinated write freeze. Compare the exact resulting snapshot and link integrity before setting the new release baseline. Do not import whole Firebase JSON over Supabase, remap permanent IDs, delete extra target rows, or modify real staff access.
- **Production Firebase Hosting remains NOT deployed** for the R-05/visa repairs merged in commit `ee699c4`. CI release gate remains in force.

## Zero-cost policy
Keep GitHub-first Firebase Hosting, existing Supabase Free projects and no billing/add-ons. This repair did not require an upgrade.

## Additional R-05 code repair
The earlier Add Applicant button called the R-02 editor while leaving its visible mount in the hidden R-05 profile. Its project-page Create action now mounts the editor in the selected visible R-05 project, presets the current client, allows cancelling without creating records, and restores the shared editor to the normal profile slot. Full Supabase browser regression includes this click path.

## 12:12 UTC: verified v631 source-to-target reconciliation
- The read-only GitHub Actions audit revalidated a stable Firebase source revision **631** with the exact canonical SHA-256 `4dc57f30a8694d757f2a5f3803c33f9ed732ebe82dfd26e7883a1a883b27234e` before and after reading. No Firebase data changed.
- All 2,202 legacy recruitment business records match the corresponding first 2,202 Supabase records **exactly** after excluding the intentional permanent `candidateProfileId` field. A 2,203rd, newer Supabase-only case remains untouched.
- All 2,671 visa records match except target records **1568, 1793, 2562**, which have newer private PDF references, and **29 visa records (1782–1811 excluding 1793)**, whose only business differences are `expirationDate` and `updatedAt`. The 29 records' identities and other **32 fields** are identical, confirmed by per-field aggregate, identity-bound SHA-256 comparisons without outputting candidate details. The older Firebase records were updated **December 2–7**, but Supabase's newer edits were made **December 19, 2026, 09:41:41 UTC**; the 29 latest target expirationDate values are explicitly blank, retained as later edits rather than overwritten with old legacy values.
- This proves an intentional **target-superset reconciliation**, **not raw exact snapshot equality**. No physical PDFs, permanent Candidate IDs, changed expiration dates or new applicant were overwritten, removed or imported. Firebase remains read-only source history; Supabase remains authoritative for business writes.
- Freeze guard has been re-pinned to **v631 and its exact digest** only **after** this documented difference analysis. It still blocks all further Firebase changes, cross-read version races, missing records and digest discrepancies. This is not disabling the guard. This reconciled snapshot can safely permit code-only Hosting deployment when all GitHub checks pass; subsequent Firebase source edits require a new forensic audit and separately reviewed pin.
- GitHub CI and Firebase Hosting release and authenticated real-browser acceptance must be confirmed separately. Never claim a live deployment based only on merged code.
