# Client Status Center (R-05) — recruitment and visa reporting

## Objective and reference

An authorized Safwat staff member needs a place to review one client's recruitment and visa status and send a clear update to an internal colleague or an approved customer. The supplied Visa Tracker reference was inspected through its signed-in company-level profile in Edge. It presents a company name and project cards, each with an applicant count. Individual project and applicant pages were not navigated, so their fields and timeline behavior are not verified.

Safwat already stores recruitment cases in R-02, visa records in R-01, daily summaries in R-03 and executive reports in PROJECT D. R-05 reuses these data sources without adding another database.

## Delivered: internal, authenticated client snapshots

The read-only R-05 workspace displays a searchable directory of **clients** with candidate totals, deployed counts and visa record counts. Choosing a single client shows:

- Candidate totals: all, active, deployed, closed (using the existing SafwatCore.state categorization); visa records, unused, allocated and used; and cases with explicitly recorded arrival dates.
- Exact recorded recruitment-stage counts, without inferring stage history. Missing stages remain "Not recorded".
- Visa inventory statuses from the existing statusVisa field. A USED visa does not establish embassy approval, issuance or an employee's arrival.
- Applicant rows with temporary display references, optionally candidate names, position, nationality, current stage, linked visa record status, last update and milestone dates only when actually stored.
- Milestone date sources: dateOfferSent, dateOfferSigned, dateMedicalResult, dateVisaIssued, dateArrivalKsa and dateWorkStarted. Missing/invalid dates mean "not recorded".
- A linked visa is shown only with an explicit linkedVisaId or linkedRecruitmentCaseId and only when the candidate and visa records have exactly the same selected client. Names/passports are never used to infer a relationship.

Names are hidden by default. The sender can explicitly include them for an approved recipient. The export never includes passport identifiers, visa document numbers, salary, contacts, notes, original documents or sensitive medical details. Staff may copy an **aggregate-only** status summary, download a self-contained HTML snapshot, or print/save as PDF. All exports are dated snapshots, never live links, and involve no RTDB writes or external uploads.

The on-screen applicant table previews up to 100 filtered records. The downloadable HTML report and print operation include all applicant records for the chosen client. No cross-client export is supported.

## Field definitions and limits

**Source:** existing authenticated in-memory recruitmentCases and visaRecords arrays; R-05 does not independently fetch data from Firebase. Refresh after staff edits, saves and cloud updates. Use Asia/Riyadh for the report generation timestamp.

**Client:** the existing case/visa client plain-text field. Empty/unassigned values are excluded from client-ready reports. Spelling variants and aliases are not silently merged.

**Project:** the current toolkit does not have a stable separate project ID or dedicated project membership table. R-05 client cards are not equivalent to the reference website's projects. Creating true multi-project client workspaces needs an explicit future schema/design decision.

**Last update:** updatedAt with createdAt/requestDate fallback, which describes record activity, not time spent in the displayed stage. Do not invent history from one current-stage value.

**Sharing:** A downloaded HTML file can be attached to an email and opened offline; it uses no scripts, network resources or authentication grant. PDF can be produced through the browser print function. The sender remains responsible for checking the recipient and approved disclosure scope.

## Workflow

1. Sign into Safwat using an approved staff account and ensure the shared database is loaded.
2. Open R-05 Client Status Center, refresh from the loaded records and choose one client.
3. Review recruitment stages, visa inventory status, applicants, explicitly recorded milestones and missing dates. Correct any inconsistent source data through R-01 or R-02, not from this read-only report.
4. Leave "Include candidate names" unchecked for aggregate/anonymized client updates unless names are approved for the recipient.
5. Copy a totals-only reply, download the client-specific standalone HTML report, or print/save it as PDF. Treat this as a dated snapshot, not a live status link.

## Security boundary: live external links are NOT implemented

The current Firebase RTDB rules grant approved, verified internal viewer/editor/admin users access to the **whole** shared database at safwat/databases/$dbname. Under RTDB cascading read permissions, a child rule cannot revoke a parent-granted read. A client selector in JavaScript does not enforce data isolation. **Never invite an external client as an ordinary Safwat viewer or share a URL that reads the full DB.**

A future live client-project portal must follow a separate, controlled rollout:

1. Create stable client IDs and optional project IDs, mapping current free-text names explicitly. Do not migrate or alter live records in this R-05 change.
2. Construct a separate **minimized, server-generated client/project reporting projection** containing only approved fields, not raw recruitmentCases or visaRecords.
3. Use verified, recipient-bound authentication and server-enforced client/project grants. A passed client name or project ID in the URL must not control authorization.
4. Add staff approval, recipient verification, expiry, explicit revocation, an access audit and published-snapshot version/freshness indicators. Do not expose passports or personnel documents in links, logs or analytics.
5. Stage the authenticated app together with RTDB rules or approved API controls. Follow docs/SECURITY_ROLLOUT.md; Hosting-only CI does not publish the required rules.
6. Test cross-client isolation, revoked and expired grants, unauthorized and disabled users, malicious parameters, anonymous visitors and unchanged staff functionality with synthetic data. Deploy only after documented authenticated staging acceptance.

The live public/share-link feature remains blocked until that backend and access-control acceptance is performed. Use R-05 client-only snapshots for now.

## Source and acceptance

- public/js/client-status-core.js: pure report generator, explicit joins and sanitized HTML.
- public/js/client-status.js and public/css/client-status.css: authenticated client directory, status, privacy controls, printing and local export.
- tests/client-status.test.js: grouping, confidentiality, explicit cross-client isolation, milestone dates and HTML escaping.
- tests/client-status-browser.cjs: synthetic network-isolated Chromium acceptance through actual UI entry points.
- public/index.html, public/js/toolkit-guide.js: authenticated sidebar and guide.

Run npm run check, TZ=Asia/Riyadh npm test, all Chromium suites and Firebase emulator tests in the GitHub workflow. Confirm PR, successful main CI and live asset parity before declaring R-05 deployed. This feature does not change account roles, RTDB rules, production records or credential storage.
