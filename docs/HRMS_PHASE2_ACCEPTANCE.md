# SAFWAT HRMS — Phase 2 technical acceptance, updated 20 December 2026

**Engineering disposition:** **Complete and released for the Phase 2 web/stabilization scope.** **Owner full authenticated UAT:** **still open**. This distinction is deliberate. The HRMS employee/client relational schema was staged for later phases; it has **not** been migrated to production. Owner-approved HRMS v1.0 remains **106 included / 95 excluded or deferred**, under the strict **$0 additional-fees** requirement. Detailed evidence and remaining gates: [Phase 2 closeout](HRMS_PHASE2_CLOSEOUT_2026-12-20.md).

## Application release and checks

- [PR #47](https://github.com/cmlagatuz/safwat-recruitment-toolkit/pull/47), merged **19 December 2026** (merge commit `13d9b50872cf06275fa48270c7a779852a0289b5`), implements the agreed Phase 2 save-baseline isolation, protections against unattended Supabase sponsor/expiry/link writes, and restricted read-only administrator HR-02 Data Quality Review.
- The [latest verified production GitHub-to-Firebase workflow #50593880671](https://github.com/cmlagatuz/safwat-recruitment-toolkit/actions/runs/50593880671) on `main` `05fc9001bd296e3267390ee203a083de0db220a0` passed unit/static, Firebase emulator security-rule, Chromium regression and Hosting deployment/live-source parity. The deployed Supabase HTML includes the HR-02 navigation, review core and UI script. This establishes source deployment and synthetic regression, **not** an actual signed-in owner browser acceptance.
- The [expanded PostgreSQL synthetic SQL / pg_dump-restore CI #50464571092](https://github.com/cmlagatuz/safwat-recruitment-toolkit/actions/runs/50464571092) passed original production-version RPC/CAS, nine simulated JWT roles, seven operational actor scenarios, cross-client negatives, history/immutability and rollback.

## Fresh read-only production parity — 20 December 2026

| Check | Verified |
| --- | ---: |
| Supabase workspace revision at read | 19 |
| Recruitment cases | 2,203 |
| Permanent candidate profiles | 2,203 |
| Visa records | 2,671 |
| Staff profile count | 2 |
| Cases missing candidate profile FK | 0 |
| Duplicate candidate numbers | 0 |
| Normalized verified visa links | 1,217 |
| Orphaned normalized visa links | 0 |
| Production private HRMS tables | 0 |
| Public tables with RLS | 8 of 8 |
| Public RLS policies | 8 |
| Raw case-side visa references | 1,226 |
| Cross-client raw case-side visa references | 9 |
| Raw visa-side case references | 1,227 |
| Quarantined visa-side raw references | 10 |
| Missing / ambiguous raw case references | 0 / 0 |

Compared with the 19 December checkpoint, there is **one additional** recruitment case, candidate profile and normalized visa link; the visa total is unchanged. This review did not establish the operator or reason for those legitimate-looking changes. Do not roll them back, infer a duplicate or silently rewrite relationships. The historic **9 cross-client + 1 one-way** exception group is preserved.

## Real free-tier staging state — 20 December 2026

Both existing Safwat Supabase projects were `ACTIVE_HEALTHY`: production `vmpgfvudnkuxqqwgyorh`, isolated staging `xrcdzupcjydowwdilmlh` (ap-south-1). The staging readback found exactly **seven HRMS tables**, **seven RLS-enabled**, **zero** rows in each table, **zero Auth users** and **zero** anonymous/authenticated browser table grants. Historical verified staging exercises remain: [staging contract](../tests/hrms-phase2-staging.sql), [synthetic role matrix](../tests/hrms-phase2-supabase-auth-contract.sql), [CAS contract](../tests/hrms-phase2-supabase-cas-contract.sql), and CI [backup/restore](../.github/workflows/hrms-phase2-ephemeral.yml).

**No live migration or employee provisioning:** zero new HRMS tables exist in production, and this review made no SQL writes, staff-role changes, employee conversions, client merges, historical relinks, Firebase source-rule edits, or new paid integrations. Actual authentication through Supabase GoTrue, as opposed to simulated JWT claims in Postgres, is **not verified** for staging. The connector did not expose the owner's signed-in browser session.

## Phase 2 connection/save performance follow-up — 20 December 2026

- Diagnosed repetitive 15-second full RPC refresh and duplicate full-payload reads before optimistic saves; new bridge performs RLS-verified scalar revision checks and reuses the session-scoped confirmed CAS envelope with no reduction to server version guarantees.
- Existing Supabase Auth verification and staff profile checks now run concurrently, with a verified UID match required.
- Applied and read back versioned **function-only** production Supabase migration `20261220123849_optimize_safwat_workspace_save_validation`. The duplicate candidate-JSON scan was removed; existing private row-locked CAS, immutable IDs, historical links, privileges, owner, SECURITY INVOKER and timeout remain intact.
- Latest database readback after the function change: revision 21, 2,203 cases/profiles, 2,671 visas, 1,217 normalized verified links, 2 staff, zero new HRMS production tables; no data writes or staff permission changes in this change.
- [Technical performance review](HRMS_PHASE2_SAVE_PERFORMANCE.md) documents staged rollback-only negative tests. No verified user-perceived post-release timing has yet been claimed.

## Outstanding acceptance and decisions — do not confuse with an engineering defect

1. **Owner authenticated UAT (intervention required):** confirm HR-02 is accessible only to the unrestricted admin/super-admin, and that review counts load without editing. In the owner's authorized browser, verify CLAIRE starts clean after a fresh read and preserves real dirty/conflict feedback after a safe nonproduction test; sign-out/account change clears the old baseline. Never change a live applicant simply to exercise test coverage. The owner confirmed the recently released R-05 fixes, but not this complete HR-02/CLAIRE checklist.
2. **Later data-controller decisions:** 9 historic reciprocal cross-client visa pairs and 1 one-way reference, and canonical client aliases, require evidence-based review before any relinking or canonical mapping. Do not auto-merge by name, passport or similarity.
3. **Future production HRMS schema/roles:** Phase 3/4 must use a separately approved versioned, reversible production DDL and authorization plan, with additional client-request and employee UAT. Nothing in Phase 2 authorizes these changes.
4. **$0 restriction:** no paid Microsoft 365, WhatsApp/SMS, paid APIs, Supabase Pro/paid compute/PITR, or other paid services. The only current production Supabase issue at warning severity is [leaked-password protection disabled](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection), a Pro-plan feature; document and defer rather than purchase it.

**Closure verdict:** Engineering and technical staging for Phase 2 complete; the stabilized web features are already live. Full owner sign-off remains a bounded authenticated UAT gate, not permission to skip the review or introduce the next phase's production schema.
