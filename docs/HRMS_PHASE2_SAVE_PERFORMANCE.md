# SAFWAT HRMS Phase 2 — faster connection and revision-safe saving

**Prepared:** 20 December 2026 (Asia/Riyadh). **Owner report:** HR-02 and workspace load successfully, but database connection and saves feel slow. **Budget:** existing $0 Supabase Free and Firebase Hosting only. No new databases, paid compute, cache products, or external telemetry services.

## Verified production diagnosis (read-only)

Supabase `extensions.pg_stat_statements` showed approximately **2,000** `safwat_workspace_load` RPC calls, mean **1,236.5 ms** of database execution, maximum **28,053.2 ms**, total **2,472,912.1 ms**. The `safwat_workspace_save` RPC showed **20** calls, mean **4,439.4 ms**, max **13,566.6 ms**. These are historical database timings, **not** measured end-to-end browser or post-release guarantees.

- The legacy-compatible bridge previously re-downloaded ~2,200 cases + ~2,670 visas on its **15-second** synchronization poll, even when the workspace revision did not change. A notification callback could trigger another full RPC.
- The normal `SafwatPersistence.commit` path read a full workspace immediately before its revision-checked transaction, and the transaction re-read the full workspace once more. Both were redundant once a verified actor-scoped server envelope had been loaded. The server's atomic `expected_revision` CAS is always the authority.
- The wrapper `public.safwat_workspace_save` contained a correlated `NOT EXISTS` over the **entire JSON case array for each existing case**, duplicating candidate identity checks that `safwat_private.commit_full_workspace` already performs via row ordinals. This is a potential quadratic scan.
- On login and staff permission checks, Supabase Auth `getUser()` and the RLS-protected staff profile SELECT ran serially, adding network round trips.

## Client and bridge fixes (zero new permissions)

1. Add `SafwatSupabase.workspaceRevision()` using `public.workspace_state`'s **existing RLS-protected SELECT** on `id=1`. No new RPC, RLS grant, local persistence, public data or secret; a missing authorized row fails closed.
2. Every 15 seconds, check the scalar revision. If **unchanged**, update connection evidence only after a genuine RLS-authenticated response. If **changed**, fetch the entire authorized workspace **once** and notify existing listeners using that accepted envelope. The active session/epoch guard prevents stale account callbacks; failed checks never report connected.
3. Reuse the confirmed actor-scoped envelope only for **CAS save proposal**; stale expected revisions are still rejected atomically in production, all historical protected visa links are restored/validated before any submission, and authentication/session changes purge cached evidence. Ordinary explicit refreshes retain normal full-read behavior. Same-revision notifications reuse the committed envelope without another RPC.
4. Run authenticated `getUser()` and the separate staff-profile read **concurrently**, using the locally stored session ID only as an indexed lookup hint. Both returned identities must match, and server RLS/RPC still owns permissions. No role or identity metadata is trusted for authorization.
5. Add `preconnect` to the existing Supabase and free pinned CDN origins; retain the unchanged frontend/vendor stack.

## Minimal server wrapper optimization — staging verified

Remove only the duplicated correlated JSON scan from `public.safwat_workspace_save`; preserve the function's public signature, SECURITY INVOKER behavior, 30-second timeout, validation and delegation to **the existing unchanged** `safwat_private.commit_full_workspace`.

That existing inner function already checks before any write: authenticated unrestricted editor/admin, entire expected schema, all existing record counts, original row ordinals, immutable Candidate Profile IDs, case/visa/client/createdAt identities, valid link history, audit append-only rules, and row-locked CAS revision. No table, policy, FK, staff privilege, trigger or data format changes are proposed. Do **not** optimize by deleting the CAS lock or bypassing client RLS.

The proposed wrapper was executed within the real free-tier staging project using `tests/hrms-phase2-supabase-cas-contract.sql`. The staging test checked the original RPC load/save/reload, 7 synthetic roles, stale CAS, forged Candidate IDs, forged case IDs, forged client, zero-visa destruction, scoped viewer/editor denial and no-JWT denial, then rolled back all synthetic writes; post-check staging employees, clients, Auth users, operational workspace fixtures all remained **zero**.

**Production DDL applied and verified, 20 December 2026:** The narrow existing-function replacement was recorded by Supabase as migration `20261220123849_optimize_safwat_workspace_save_validation`, now checked into [the versioned migration](../supabase/migrations/20261220123849_optimize_safwat_workspace_save_validation.sql). A precondition checked the exact old SQL hash `4406f4830207e55693d27882b2a4d077` plus the existing SECURITY INVOKER, timeout and grants; the initially attempted textual-array guard failed closed and made **no change**, and was corrected using exact Postgres `proconfig` array elements before the successful migration. Post-apply function hash: `eb442d235a43694f57376fdac32956b0`. `SECURITY INVOKER`, `search_path=''`, timeout `30s`, and execute grants to postgres/authenticated/service_role are unchanged. Production revision `21` and counts 2,203 cases/profiles, 2,671 visas, 1,217 normalized links, two staff profiles and zero HRMS employee tables were unchanged by the function deployment. No live staff/candidate save was triggered merely as a benchmark.

**Source of truth:** [Staging CAS contract](../tests/hrms-phase2-supabase-cas-contract.sql). The earlier redundant function remains in the original historical migration for controlled restoration if a regression is ever established. No other production SQL changes have been made.

## Acceptance checklist

- Unit: denied/missing revision, only one scalar read, no full RPC on unchanged poll, full fetch on changed revision, CAS stale-write rejection, staff roles and account isolation.
- Supabase Chromium: all R-00 through R-05, positive save acknowledgements, overdue-visa nonmutations and no hidden background writes, 15-second idle cycle now calling `workspaceRevision` instead of `loadWorkspace`.
- Staging SQL: real RLS/CAS owner/admin/editor/scoped/viewer/pending/no-JWT negative matrix and immutable identity checks.
- Main GitHub release: static/unit, Firebase emulator, Chromium, exact live versioned JS + HTML parity, frozen Firebase source.
- Production read-only postcheck: counts and links are unchanged by code/DDL, staff grants unchanged, no new HRMS tables, no actual staff or candidate data copied to staging.
- Real user acceptance: owner measures perceived first connection and a genuine approved save with ordinary work after deployment; no synthetic edits to a real applicant purely for testing. No claim of an actual post-release latency benchmark without that measurement.

**Explicit exclusions:** no automatic worker conversion, payroll, attendance, leave, paid security features, client billing, paid Gov API integrations, increased Supabase tier or cross-client data export. Historical 9 cross-client + 1 one-way visa links remain preserved, not auto-reconciled.

## 20 December 2026 — R-01 save spinner incident follow-up

The owner reported an R-01 Edit Visa Record pending **more than four minutes** in an authenticated Edge session, with the top bar and CLAIRE both saying **Saving**. Read-only production observations at 13:28 UTC: workspace revision 21, last recorded update 12:23 UTC (15:23 Asia/Riyadh), no active database save queries, and the same 20 historical `safwat_workspace_save` PostgREST RPC executions. This establishes **no confirmed save** for the reported attempt; it does not by itself prove whether the missing request was stalled in GoTrue, in transport, or in browser application code.

Code investigation found an unnecessary `getSession()` → `getUser()` + separate staff profile query **before every** full-workspace save, even though the server's `safwat_private.commit_full_workspace` independently validates approved unrestricted editor/admin permissions, immutable identity and revision-locked CAS. A stalled frontend auth preflight could prevent any RPC from reaching Postgres. The CLAIRE save coordinator had no deadline and automatically retried failures without distinguishing an unknown completion.

### Source-level correction

- A revision-checked `safwat_workspace_save` now calls the existing server-enforced RPC **directly**, with no duplicate GoTrue/profile preflight. This is **not** a server permission relaxation; no SQL function, grants, RLS, or staff role was modified.
- The browser supplies an AbortSignal to the **save** RPC with a 35-second abort. The coordinator independently caps the overall save attempt at 45 seconds, including auth/network delays. Because the request could have committed before acknowledgement, it reports `SAVE_UNCERTAIN` instead of `Saved`, retains unsaved memory and the editor, and **never automatically retries** an uncertain Supabase write.
- After a failed or uncertain attempt, the CLAIRE status pane offers **Check revision & retry**. This rechecks the RLS-protected database revision. It may submit the draft only on deliberate user action if the same actor, draft object and known server revision are unchanged; any revision change blocks the write with explicit export-and-reconcile guidance.
- The workspace save indicator now distinguishes **Save not confirmed — review** from actual saving; a prior in-flight write cannot leave the loading spinner indefinitely or silently queue another retry.
- R-01's legacy visual validator now treats `Full Name` as optional only for an unassigned `UNUSED` visa inventory record. A visa switched to `USED` still flags missing candidate identity; no fabricated name, guessed link or server-side validity rule was introduced.
- SHA256 asset manifest entries and versioned HTML for both changed classic legacy assets were updated. The GitHub-to-Firebase deployment gate now checks their live script bytes, in addition to the Supabase backend and workspace files.

### Test and release boundaries

Local/synthetic Node harness exercises an indefinitely unresolved save, the 45-second failure path, **no blind replay**, stale-revision rejection and failed-save UI. Supabase backend tests assert direct call to server-enforced RPC without client profile traffic and server denial for viewers. Chromium exercises R-01's unused-visa name validation without touching production data. Existing complete unit, Firebase emulator and Chromium checks must all pass before main deployment. After source release, an actual signed-in user's normal save is needed to verify perceived latency; **do not** claim measured improvement from a synthetic test.

The affected Edge tab was already loaded with the older save code before deployment and cannot be modified retroactively. The owner should preserve the pending draft, use the existing local R-00 JSON backup where possible and only then reload the updated workspace. Do not auto-reconcile the historical quarantined visa links or restart the outstanding submission without comparing the authoritative revision.

