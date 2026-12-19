# Phase 2 Firebase Hosting release hold — 19 December 2026

**Status:** Code already merged to `main` as `13d9b50872cf06275fa48270c7a779852a0289b5`. All unit, emulator, browser and PostgreSQL checks passed, including the three owner-requested fixes. **Production Firebase Hosting deployment did NOT complete.** GitHub Actions [50470473687](https://github.com/cmlagatuz/safwat-recruitment-toolkit/actions/runs/50470473687) failed CLOSED at `scripts/verify-firebase-cutover-source.cjs`, before Firebase deployment.

## Read-only diagnosis (no personnel data exported)

- Verified frozen Firebase legacy source expected version **629**, SHA256 `fc96f1931a377aaa2f0adc8ed722332fb7962df05d8e697d04b54d1e3ad293d5`.
- Actual legacy Firebase source: version **631**, stable before/after GET, digest `4dc57f30a8694d757f2a5f3803c33f9ed732ebe82dfd26e7883a1a883b27234e`. Archived content actually changed, not only version.
- All archived business section counts still exactly match: 2,202 recruitment cases, 2,671 visas, 5 campaigns and 22 CEO cases.
- Read-only, aggregate-only comparison with primary Supabase: ordered and unordered case and visa ID-list hashes match exactly. **All 54** non-Candidate-ID recruitment case fields have matching aggregate fingerprints; **32 of 44** comparable visa fields match. Twelve visa fields differ: candidate visa dates/expiry, name/passport, visa status/number, last activity and legacy PDF metadata. A `visaCopyStoragePath` field is present only on the Supabase primary side.
- These differences cannot be assumed to be archive-side corruption: legitimate post-cutover Supabase saves and a historic Firebase archive edit may both contribute. No records were copied, relinked, overwritten or printed. Historic 9 cross-client and 1 one-way association exceptions remain protected.
- Production Supabase remained primary, with unchanged record counts and 1,216 normalized same-client associations; no production Supabase schema migration took place.
- Read-only Action evidence: [source diagnosis](https://github.com/cmlagatuz/safwat-recruitment-toolkit/actions/runs/50471672373).

## Approval boundary

Never rewrite archived Firebase from Supabase or vice versa automatically. The original source-freeze check is doing its job and must not be silently disabled.

For the owner's requested immediate **code-only Firebase Hosting release**, request explicit consent to an exception **pinned exactly** to the currently verified archived source (version 631 + digest `4dc57f30a8694d757f2a5f3803c33f9ed732ebe82dfd26e7883a1a883b27234e`). Preserve the older 629 digest as immutable historical evidence. Keep a stable read-before/read-after check, exact counts, version+digest gate, and no database writes; any later Firebase archive drift remains a hard failure. The residual discrepancy remains subject to separate staff review.

Alternative: hold the Hosting release until a staff-authorized, row-level reconciliation validates all 12 differing visa fields and source changes. Do not attempt this automatically or use real applicant edits as tests.

**Owner has approved the Phase 2 deployment after three fixes, but has NOT yet specifically approved overriding the original 629 source-freeze gate after discovering genuine archive drift.** The deployment is stopped at that approval boundary. Strict **$0 additional fees** continue.
