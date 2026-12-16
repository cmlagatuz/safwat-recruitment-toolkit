# Client Status Center (R-05) — recruitment and visa reporting

## Objective and reference

An authorized Safwat staff member needs a place to review one client's recruitment and visa status and send a clear update to an internal colleague or an approved customer. The supplied Visa Tracker reference was inspected in connected Microsoft Edge: its company profile and both project listings, Construction (6 applicant rows) and Resturant (3 applicant rows). Both project listings display the same 20 data columns: UID, name, passport number and dates, medical fit/expiry dates, police clearance, Tasheer, MOFA, stamping dates, visa number/expiry, training/finger, manpower status, flight dates and agency/office, plus an individual applicant View action. Both individual applicant detail pages were subsequently inspected in the connected Edge browser. Their visible sections are Passport Details (number, birth/issue/expiry), Medical Information (fit/expiry and training/finger), Additional Information (police clearance, Tasheer, MOFA, office), Visa Information (expected/actual stamping, visa number/expiry, manpower), Flight Information (probable and confirmed dates) and Remark (a text-entry form). Reference applicant values, documents and credentials are not imported or reproduced in this repository.

Safwat already stores recruitment cases in R-02, visa records in R-01, daily summaries in R-03 and executive reports in PROJECT D. R-05 reuses these data sources without adding another database.

## Delivered: internal, authenticated client snapshots

The read-only R-05 workspace displays a searchable directory of **clients** with candidate totals, deployed counts and visa record counts. Choosing a single client shows:

- Candidate totals: all, active, deployed, closed (using the existing SafwatCore.state categorization); visa records, unused, allocated and used; and cases with explicitly recorded arrival dates.
- Exact recorded recruitment-stage counts, without inferring stage history. Missing stages remain "Not recorded".
- Visa inventory statuses from the existing statusVisa field. A USED visa does not establish embassy approval, issuance or an employee's arrival.
- Applicant rows with temporary display references, candidate names, position, nationality, current stage, linked visa record status, last update and milestone dates only when actually stored.
- Milestone date sources: dateOfferSent, dateOfferSigned, dateMedicalResult, dateVisaIssued, dateArrivalKsa and dateWorkStarted. Missing/invalid dates mean "not recorded".
- A linked visa is shown only with an explicit linkedVisaId or linkedRecruitmentCaseId and only when the candidate and visa records have exactly the same selected client. Names/passports are never used to infer a relationship.

Names are included automatically in authenticated staff reports and downloaded client snapshots. The **aggregate** export excludes passport identifiers, visa document numbers, salary, contacts, notes, original documents and sensitive medical details; the separate **detailed** HTML export includes passport and explicitly linked MOFA application numbers by default and the requested Medical Date and Medical Status, but excludes other visa numbers,
medical fit/expiry records, salary, notes and attachments. Staff may copy an **aggregate-only** status summary, download a self-contained HTML snapshot, or print/save as PDF. All exports are dated snapshots, never live links, and involve no RTDB writes or external uploads.

The on-screen applicant table previews up to 100 filtered records. The downloadable HTML report and print operation include all applicant records for the chosen client. No cross-client export is supported.

## Updated 18-column client HTML export (December 2026)

The **Download client tracker (.html)** action creates an offline HTML report with
large, fixed-width columns in a horizontally scrollable table, dark readable
headers, zebra rows, Arabic-compatible wrapping, and print styling. The ordered
columns are: Applicant Reference, Name, Passport Number, Position, SVP/QVP,
Nationality, Medical Date, Medical Status, Police Clearance, Tasheer,
MOFA Application Number, Biometrics, Visa Issued Date, Candidate Visa Expiry,
Deployment Date, Team Member, Recruitment Stage, Last Record Activity.

The report excludes the previous Expected Visa Stamping, Probable Flight,
Visa Inventory Status and Manpower Status columns. MOFA Application Number is the explicitly
linked visa's **application number**, not the former MOFA status. Visa Issued
Date displays the previously labeled candidate visa date from the matching visa
record; it does not invent issuance if no linked visa date exists.

Applicant Reference is a presentational 3-letter acronym of the first three
meaningful words of the selected client's name (excluding a terminal corporate
suffix), followed by the 001-based sorted applicant ordinal. For example,
`GULF UNION FOODS COMPANY` generates `GUF-001`, `GUF-002`, etc. These labels
are **not permanent database keys**; adding/removing cases may change the ordinal.
The report uses only exact-client recruitment cases and explicitly same-client
linked visa records.

SVP/QVP shows Completed only from a valid `dateSvpResult`; Ongoing only from
a valid `dateSvpOutset` or explicit `SVP/QVP ON PROGRESS` stage; an appointment
stage displays Scheduled. Otherwise it says Not recorded. Police Clearance and
Tasheer use colored capsules: green Completed, blue Ongoing, amber Pending,
or gray for unknown, retaining unrecognized source values without inventing
completion.

Client reports automatically display candidate names, Passport Number and linked
MOFA Application Number; the name and document-number checkboxes have been removed. No
on-screen reveal control is necessary for authenticated staff. Verify the
intended recipient and approved secure transfer channel **before** sending
this HTML, which can be opened offline without authentication. Medical Date (recorded `dateMedicalOutset`) and Medical Status (explicit
`medicalStatus`) are now included by the owner's instruction. Medical Fit Date,
medical expiry, result dates and other private medical fields, source IDs, visa
numbers, salaries, source files, case notes and unapproved client records
remain excluded from the download. Medical Status is never inferred from stage
or milestones; its supported recorded values are Completed, Reiterate and Unfit.
The R-05 authenticated tracker shares these header labels, omits Probable Flight,
and uses color-coded capsules for medical status and recorded recruitment stage.

## Live internal updates versus external client links

R-05 now has a **Copy internal live link** button for the selected client and a
**Refresh records** button. The same authenticated staff web app can reopen
that project URL instead of sending weekly HTML files. While an approved staff
session remains active, the view examines its already-loaded cloud-synced data
every 20 seconds and updates the active selected client when records change.
It does not add Firebase reads or change database rules. Offline HTML still
cannot sync after downloading.

The existing whole-database staff read grant means a client-facing live portal
is **not** authorized by the internal URL. A customer-specific live link needs
server-enforced scopes, a minimized projection, verified guest accounts and
coordinated authenticated staging/rules rollout. See
[the implementation and authorization plan](R05_LIVE_CLIENT_PORTAL.md).
No external client recipients have been granted access by this change.

## Agent / Office column and View action layout

Long registered agency names and license references must remain legible and selectable in the R-05 internal applicant table. The agency value is displayed in a fixed-width, line-wrapping column (not clipped or replaced by an ellipsis); the final Actions column is a separately sized, right-pinned cell with an opaque theme-consistent background and a fully accessible **View** control. Scrolling the wide table never transfers the agency text into the Actions column. A synthetic long-license regression in `tests/client-theme-browser.cjs` checks agency/action cell boundaries and that the View button remains the pointer target at the right edge and on desktop/phone in each theme. No data or source/export field changes are required.

## Theme-aware presentation and accessibility

R-05 must follow the toolkit's appearance selector in **Graphite** (`dark`), **Midnight** (`black`) and **Light** (`light`) without a separate theme toggle. Its cards, report surfaces, controls, table headers and alternating rows, detail sections, labels, status notes and aggregate metrics inherit the shared workspace palette, ensuring each foreground matches its own background. The blue Applicants banner is preserved. Semantic Completed/Processing/Pending/Expired chips receive complementary light/dark palettes, rather than applying a light background with dark-mode inherited text. A visa-only client displays a contextual empty-applicant message rather than an apparently broken blank grid.

An isolated Chromium check, `tests/client-theme-browser.cjs`, loads the real CSS cascade and switches all three appearance modes in the same authenticated synthetic session. It checks computed foreground/background contrast (4.5:1 for sampled ordinary text), project directory, applicant tracker, expanded aggregate report, individual profile, empty state, privacy and mobile horizontal scrolling. It runs as a required workflow check. No recipient-sharing, data schema, raw applicant identifiers, access or export policy has changed.

## Updated presentation: Visa Tracker-style directory, table and applicant page

R-05 now uses **three distinct internal views** instead of showing the directory, report table and applicant dialog simultaneously. The directory has selectable client cards. Selecting a card opens a dedicated Applicants page with a blue gradient header, 20 reference-aligned data columns plus View, pale sticky table headings, alternating white/gray rows, horizontal scrolling, semantically color-coded status pills, search/stage filtering and page controls. The *View* action opens a full-screen-in-workspace applicant profile, not a modal, with the same six information groups observed in the reference and an additional timeline containing only source-recorded dated events. Breadcrumbs and project/back navigation are available, with history fragments (`#r05`, `#r05/project/<encoded-client>` and `/applicant/<row-index>`) for internal navigation. These fragments are **not sharing links or authorization tokens**; external client access remains unavailable.

The Applicant profile's Remark section is **read-only** for this release. It shows existing case notes immediately to authenticated staff; it never creates an unverified remark or writes directly to RTDB. Staff must use the existing R-02 candidate editor to update notes. The reference site's Submit Remark behavior is not copied because Safwat has no audited project-specific remarks subsystem or client-grant policy.

The table shows staff-authorized candidate names, personal identifiers, birth/medical dates and linked visa identifiers immediately. Switching clients or signing out clears the previous view. There are no reveal or include-names checkboxes; both export types remain client-scoped, minimized, self-contained and explicitly dated. Missing field values are displayed as blanks/Not recorded, never simulated Completed badges; an Expired badge is calculated only from a valid medical expiry date relative to Asia/Riyadh. No new applicant fields, data migration, or client-project memberships are written.

## R-05 Level 2 and Level 3: detailed tracker and applicant profile

**Level 1 — Client cards** are the existing internal directory. These are based on Safwat's plain-text client field and are NOT a one-to-one import of Visa Tracker's Construction/Resturant projects; no reference applicant information is imported or copied.

**Level 2 — Detailed applicant documentation** is now a horizontally scrolling, filterable, 25-rows-per-page table with the reference columns. Each row provides a View action. Columns show only fields actually stored in the selected client's existing recruitment case or explicitly linked visa record. Existing supported fields include name, passport, position, nationality, recruitment stage, visa inventory status, candidate visa date/expiry, agency, recorded arrivals, offer/medical-result milestones, Qiwa dates and the MOFA application number. Optional future fields such as date of birth, passport issue/expiry, medical fit/expiry, police clearance, Tasheer, MOFA status, training/finger status, manpower, stamping expectation and flight dates appear as **Not recorded** until real fields are saved in Safwat. The tracker does not auto-write those fields or infer progress from unrelated stages or the existence of an application reference.

**Level 3 — Individual applicant profile** opens a built-in read-only dialog scoped to the active client. It groups applicant/recruitment, passport/clearance, visa processing and mobilization fields, plus a timeline made only from valid recorded dates. It is not an audited history of every stage transition. Visa matching uses only exact existing case↔visa IDs within the selected client, not passport/name guesses. Wrong-client, inconsistent and ambiguous matches are excluded.

**Private view vs shareable output:** On-screen passport, birth, personal medical dates, visa numbers and internal IDs are restricted until the authorized staff member explicitly selects *Reveal personal identifiers*. Candidate names follow the already-existing recipient names checkbox. The reveal preference resets when clients change and on sign-out. The downloadable detailed HTML is reconstructed separately from a 17-column allowlist. It includes the selected client's passport numbers and explicitly same-client linked MOFA application numbers by default, but never other visa numbers, medical dates, raw record IDs, notes, attachments or salaries. Candidate names are included only if explicitly selected. Existing R-05 aggregate snapshots and copy-summary continue to work; the new detailed report is a dated offline HTML file, not a public URL.

The existing client-status Print / Save as PDF deliberately hides the internal detailed tracker and any private applicant profile from its output. R-01 and R-02 remain the data-editing sources of truth; missing optional fields require a future reviewed schema/editor extension before staff can record them centrally.

## Field definitions and limits

**Source:** existing authenticated in-memory recruitmentCases and visaRecords arrays; R-05 does not independently fetch data from Firebase. Refresh after staff edits, saves and cloud updates. Use Asia/Riyadh for the report generation timestamp.

**Client:** the existing case/visa client plain-text field. Empty/unassigned values are excluded from client-ready reports. Spelling variants and aliases are not silently merged.

**Project:** the current toolkit does not have a stable separate project ID or dedicated project membership table. R-05 client cards are not equivalent to the reference website's projects. Creating true multi-project client workspaces needs an explicit future schema/design decision.

**Last update:** updatedAt with createdAt/requestDate fallback, which describes record activity, not time spent in the displayed stage. Do not invent history from one current-stage value.

**Sharing:** A downloaded HTML file can be attached to an email and opened offline; its detailed tracker includes a fixed, hash-pinned local table-filter script but uses no network resources or authentication grant. Aggregate reports remain script-free. PDF can be produced through the browser print function. The sender remains responsible for checking the recipient and approved disclosure scope.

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


## 2026-12-15 — Editing entry points

- R-05 adds **Add Applicant**, **Edit Applicant** and **Edit Linked Visa** controls for verified editors/admins. Candidate actions reuse the existing R-02 editor; visa action opens the linked R-01 form only for a same-client explicitly linked visa. Client selection prepopulates new candidate forms. Viewer accounts remain read-only.
- R-02 stable row Edit action now routes to the current candidate form without depending on table header text. Existing recruitment case editor now includes previously missing recorded passport/birth dates, medical/formality fields, flight milestones and internal remarks without overwriting absent optional fields on unrelated edits.
- Validate with tests and Firebase CI; multi-passport search, bulk editing and Excel update are separate planned releases.


## 2026-12-15 — Multi-passport bulk editor (second release)

- The R-05 client project has an editor/admin-only **Bulk Edit by Passport** button. Paste line-separated, comma-separated, tab-separated or Markdown-table passport numbers. Matching is case-insensitive and exact within the selected client, over all existing recruitment cases rather than only visible pages. Invalid/duplicate/unmatched/ambiguous passports are distinguished; only uniquely matched candidates are selected. Staff can manually deselect/reselect matched applicants.
- Review multiple field-level changes including candidate stage, agency, Police Clearance, Tasheer, medical, SVP/QVP, biometrics and mobilization dates. Linked-visa status and issuance/expiry dates are edited only when an unambiguous same-client explicit visa link exists. Individual passport and MOFA application numbers are never mass-overwritten. Blank value never clears a field; **Clear value** is explicit. Start with up to 200 candidates and 10 fields per batch.
- The pure bulk core validates patches, previews old/new values and preserves all untouched records/fields; the UI applies a validated group through **one** existing `dbSave()` call, only after confirming the authenticated role, selected client and cloud revision have not changed. It shows success only for `true` save confirmation and rolls back the in-memory changes when confirmation fails. No new database collection, external API, guest access or RTDB rule changes.
- Synthetic tests assert parsing, per-client isolation, ambiguous duplicate matching, field validation, rollback, linked visas and a real Chromium paste/search/preview/save interaction. Full GitHub checks and main-to-Firebase deploy evidence are mandatory before declaring the feature live.


## 2026-12-15 — Quick Edit / Excel Update (third release)

- The R-05 client toolbar adds **Quick Edit / Excel Update** to the approved staff's Bulk Edit controls. Paste a real Excel tabular range or CSV, or choose an XLSX/XLS/XLSM/CSV/TSV file for local browser parsing. A downloadable CSV template includes Passport Number, Police Clearance, Tasheer, Medical Fit Date and Recruitment Stage. The importer recognizes R-05 field registry keys and labels; unique passport per row is matched **only within the chosen client**.
- Each nonblank cell becomes a candidate-specific change. Blank means unchanged and `[CLEAR]` is the only clearing instruction. Unknown columns, duplicate passports, invalid dates/stages, missing or ambiguous candidates, cross-client matches and unsafe visa linkages reject the entire preview, never create candidates or silently skip rejected rows. Up to 200 distinct applicants per update.
- Preview the exact candidate IDs, fields and before/after values before a single existing revision-checked cloud `dbSave()` call. A summary audit entry is saved with the batch (no passport numbers in the audit). Failed persistence restores the in-memory changes and rejects the confirmation, retaining the input for correction. Uploaded file bytes and pasted values are not sent to a new service, and clear on close, success or session loss.
- Uses existing XLSX browser vendor when available; otherwise paste the spreadsheet from Excel. No RTDB rules or client access changes; release requires all PR checks and main Firebase Hosting verification.


## 2026-12-15 — R-05 Edit Applicant profile action fix

- Root cause addressed: legacy candidate datalist generation assumed every recruitment case and visa inventory item was an object. A null/sparse item in the full shared database could throw during the Edit Applicant click, leaving the R-05 profile apparently unchanged without an error. The editor now filters malformed unrelated slots, safely returns success/failure, and reports initialization problems. R-05 also shows a visible error message when the editor cannot open rather than silently ignoring the click.
- The R-05 profile sends the exact selected case object into the existing authorized editor, and the save path uses that object reference rather than a globally ambiguous ID-only lookup. This prevents unrelated client records being opened/modified if imports reuse an applicant ID. Existing role checks, revision-checked dbSave, stage/salary logic and client/visa data are preserved.
- Full production-script Chromium checks exercise the actual R-05 profile button, exact case identity, null visa inventory and duplicate cross-client record IDs. No DB migration, rules, production records or accounts are changed. Release only after full GitHub CI and Firebase Hosting live verification.
