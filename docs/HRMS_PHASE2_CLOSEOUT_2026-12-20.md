# SAFWAT HRMS Phase 2 — verified engineering closeout

**Checked:** 20 December 2026, Asia/Riyadh.  
**Stage:** Phase 2 stabilization and safe schema rehearsal.  
**Disposition:** Engineering complete; production web stabilization released; owner authenticated HR-02/CLAIRE sign-off remains open.  
**Costs:** No new chargeable resources, subscriptions, paid add-ons or plan changes authorized or used during this closeout.

## Definition of done against the approved locked v1.0

| Phase 2 deliverable | Evidence | Status |
| --- | --- | --- |
| Stabilize CLAIRE dirty/save/revision state | Source in merged PR #47; synthetic CAS/save/session regression tests | Complete — source live |
| Prevent unintended visa/sponsor/date/link writes on Supabase load | Merged PR #47 guarded legacy scripts, Supabase synthetic browser no-autowrite regression | Complete — source live |
| Read-only administrator Data Quality Review (HR-02) | `public/js/hrms-data-quality.js`, `hrms-client-review-core.js`, current Supabase shell | Complete — source live; owner UAT unverified |
| Production count/RLS/RPC metadata audit | Read-only Supabase SQL on 20 Dec; zero missing candidate or orphan visa links | Complete at recorded revision 19 |
| Preserve historical anomalies, avoid guessed linking | Current 9 case-side cross-client / 10 quarantined visa-side references | Complete — deliberately unresolved business decisions |
| Stage additive HRMS client/employee/assignment schema safely | Seven RLS-enabled private single-purpose tables on existing Free staging | Complete — staging only |
| Nine-actor RLS, seven-actor load/save/CAS and negative tests | Real staging synthetic JWT-role SQL; [ephemeral CI](https://github.com/cmlagatuz/safwat-recruitment-toolkit/actions/runs/50464571092) | Complete for simulated claims; not signed GoTrue UAT |
| Backup, restore, rollback and zero fixture residue | Synthetic `pg_dump/pg_restore`, readback: zero staged HRMS rows/Auth users | Complete |
| Production source release through GitHub/Firebase | PR #47 merged 19 Dec, [main deployment #50593880671](https://github.com/cmlagatuz/safwat-recruitment-toolkit/actions/runs/50593880671) successful | Complete |
| Owner authenticated end-to-end HR-02/CLAIRE browser review | No accessible owner session for this review; owner explicitly confirmed newer R-05 fixes only | **Needs owner participation** |
| Production HRMS employee/client schema and new permissions | **Not part of Phase 2 release**; Phase 3/4 will require approved migration and UAT | Intentionally deferred |

## Latest data and drift

Production's 20 December 2026 read-only SQL reported workspace revision **19**, **2,203 cases**, **2,203 unique permanent candidate profiles**, **2,671 visas**, **1,217 normalized case/visa links** and **zero normalized link orphans**; eight of eight public tables had RLS enabled. The previous checkpoint had **2,202** cases/profiles, **2,671** visas and **1,216** normalized links. One case/profile/link appears to have been added since the last checkpoint; actor, business purpose and applicant identity were not inspected. Treat this as observed baseline drift, **not** proof of corruption or authorization to undo anything.

Historical raw links remain **1,226 case-side**, including **nine** cross-client pairs, and **1,227 visa-side**, including **ten** references quarantined from normalized FKs (nine cross-client + one one-way). This phase neither repaired nor deleted these. Staff account count remains **2**, with no grants changed in this review.

The existing staging Free project `xrcdzupcjydowwdilmlh` is healthy: **seven protected HRMS tables / seven with RLS / zero rows / zero Auth users / zero browser table grants**. The production project `vmpgfvudnkuxqqwgyorh` contains **zero** new HRMS tables. No applicant payloads, names, passport details, salaries or credentials were copied from production to staging or checked into GitHub.

## 20 December 2026 performance follow-up (post-closeout)

The owner confirmed HR-02 and the existing system load, but reported slow initial connection and saves. Performance investigation found 15-second full-database refreshes, repeated full reads before and after CAS saves, sequential Auth/profile checks, and a redundant quadratic pre-save JSON identity scan. The authorized Phase 2 repair is documented in [save-performance audit](HRMS_PHASE2_SAVE_PERFORMANCE.md).

The production function-only change was recorded as Supabase migration `20261220123849_optimize_safwat_workspace_save_validation`. After migration, revision **21**, case/profile count **2,203**, visa count **2,671**, normalized links **1,217**, staff profiles **2**, and HRMS production tables **0** remained unchanged. Original security-definer=false, grants, 30s timeout, and SQL owner remain unchanged. The faster frontend bridge is separately delivered via GitHub/Firebase CI; use its confirmed release run, not this database readback alone, to claim the site is updated.

**Acceptance boundary:** staged CAS, account/privacy and Chromium checks are engineering evidence. The user's actual connection and save timing after release remains to be observed; do not claim it meets a measured speed target before user acceptance.

## Remaining human acceptance

The owner's earlier confirmation that the latest R-05 functionality works is noted as **R-05 acceptance only**. The remaining minimal Phase 2 sign-off requires a normal owner session in the deployed Toolkit, confirming: (1) HR-02 Data Quality Review appears under the verified Super Administrator role and shows read-only counts; (2) CLAIRE has no fabricated clean/save claim after cloud hydration; (3) a permitted synthetic, nonproduction save/reload or CAS conflict retains honest dirty/failure states; (4) sign-out and account switches clear prior candidate data and revision state. The connected browser tab could not be accessed in this run. Do not ask for credentials, create test employees in production, or impersonate owners.

## Separate future production release gates

Phase 3 starts with reviewed canonical client alias decisions and requests/projects; Phase 4 is where approved employee identity and assignment episodes become usable, following future DDL/RPC approvals. Do not conflate recruitment status **Deployed** with an active employment record. There must remain a single SAFWAT legal-employer employee master, separate recruitment processes and historical client assignments. No attendance, leave, payroll, client billing, salary/banking tables, unrestricted customer R-05 portal or paid integration may be introduced.

The production security advisor currently flags [leaked-password protection disabled](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection). As Supabase documents the feature as Pro-only, it remains a known **$0 policy** constraint; do not enable billing or claim the warning resolved.

## Evidence and maintenance

- [Phase 2 acceptance matrix](HRMS_PHASE2_ACCEPTANCE.md) and [historical technical plan](HRMS_PHASE2_STABILIZATION.md).
- [Staging schema](HRMS_PHASE2_STAGING_SCHEMA.sql) and [read-only metadata audit](HRMS_PHASE2_READONLY_AUDIT.sql) / [historical exception audit](HRMS_PHASE2_EXCEPTION_AUDIT.sql).
- [CI PostgreSQL authorization, CAS and recovery tests](../.github/workflows/hrms-phase2-ephemeral.yml).
- [Merged release source #47](https://github.com/cmlagatuz/safwat-recruitment-toolkit/pull/47); [latest successful verified main Hosting release](https://github.com/cmlagatuz/safwat-recruitment-toolkit/actions/runs/50593880671).

**No Phase 3/4 implementation or production HRMS DDL is included in this document-only closeout.**
