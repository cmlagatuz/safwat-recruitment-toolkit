# SAFWAT HRMS — Strict Zero-Cost Development Policy
**Owner directive, 19 December 2026:** The Safwat Toolkit/HRMS must run on the **$0 coverage only**. Zero additional fees is a hard requirement throughout Phase 2 and all subsequent approved phases.

## Confirmed platform state
- **Supabase organization:** Safwat Al Khaleej Company (`kukmqxsyxvfeewuzugkr`), **Free** plan.
- **Production:** Safwat Recruitment Toolkit (`vmpgfvudnkuxqqwgyorh`), unchanged.
- **Staging:** Safwat HRMS Staging (`xrcdzupcjydowwdilmlh`), `ap-south-1`, second active Free project. Supabase's actual management cost quote before creation was **USD $0/month**. Its `ACTIVE_HEALTHY` status and both project memberships were checked afterward.
- **GitHub:** the existing repository and CI/CD workflow; **do not enable chargeable Actions usage**, larger paid runners, GitHub subscriptions or new billed services.
- **Firebase:** existing Hosting, via GitHub-to-Firebase CI/CD. Do not enable paid Firebase services or make Hosting-only changes.
- **Production Supabase:** stay on Free; do not enable Pro-only leaked-password protection, PITR, paid compute, add-ons, external branch compute or billing.

The Free project quote does not promise infinite compute, bandwidth, file storage, authentication capacity or CI minutes. Monitor quotas, use synthetic test data, avoid unnecessary runs, and reduce/defer features when free allocations become limiting. Ask before *any* action that requires a payment method or charges; without owner approval no such action should be taken.

## Cost-constrained approved features
The owner-approved HRMS v1.0 scope (106 included, 95 deferred) remains the functional target **subject to zero cost**. Cost-conditional items such as **R06 Outlook/Microsoft 365 integration** and **P08 WhatsApp Business notifications** do **not** authorize Microsoft licenses, Meta/WhatsApp message charges, API vendor subscriptions, third-party metered connectors or paid middleware. Implement only if legal, reliable, secure and genuinely free on the existing accounts. Otherwise mark **deferred, blocked by $0 rule**; preserve native in-app notification and free email/pending approval workflows where available.

Excluded/deferred: payroll, attendance, leave, client invoicing, paid OCR/AI, SMS, native apps, paid government integrations, paid e-signature, hosted cron/queue or purchased support products.

## Staging evidence and security
- 2026-12-19: free staging PostgreSQL 17 accepted `docs/HRMS_PHASE2_STAGING_SCHEMA.sql`: seven private RLS HRMS tables with default-deny browser permissions, reviewed aliases and FK restrictions for identity, projects, requisitions and assignment transfers.
- Real staging database completed `tests/hrms-phase2-staging.sql` successfully with synthetic candidates, workers, clients and blocked cross-client/duplicate/forged operations; rollback left zero HRMS rows.
- Supabase advisor initially flagged synthetic `public` stubs with RLS off. Fixed both with RLS enabled and revoked browser privileges; final staging advisor showed only nine informational **RLS on/no policy** advisories, intentional for unexposed, default-deny staging tables. No production data transferred.
- This does **not** constitute production role-based RLS/RPC approval or successful owner UAT; separate authorization is required for any release.

## Hard release controls
1. Check cost, project/plan, free usage and any billing risk before any resource creation or integration. No nonzero price accepted without a new instruction; current owner direction forbids added fees.
2. Reuse existing services and tools. No purchased domain, SMS, WhatsApp API credits, paid security feature, Pro plan, automatic billing plan, add-on or service account with new billing privileges.
3. Keep real employee/passport/visa records only in the authorized production environment and avoid copying them to staging or source control.
4. Stage changes in a feature branch; `main` deploys automatically. **Never merge draft PR #47 or perform production SQL without separate explicit owner production authorization.**
5. If free limits or integrations make a requirement impossible, do not pretend it works. Mark only that feature blocked/deferred and keep the rest of the approved project on the $0 path.
