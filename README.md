# Safwat Recruitment Toolkit

Browser-based recruitment, visa reporting and document tools for Safwat. Firebase Authentication and Realtime Database provide the existing shared workspace; file tools use browser file access.

## Enterprise workspace redesign — 3 December 2026

The completed redesign connects the current-record overview, searchable candidate/visa inspectors, Pipeline table and stage board, read-only Operations and PROJECT D reports, split document review and existing administration. Graphite is the default; Midnight and Light remain available. The same Firebase backend, record formats, tool IDs, approval process and revision-checked save path are retained.

See [the design and acceptance record](docs/REDESIGN.md) for Unslop attribution, per-module behavior, scope definitions, synthetic screenshots, session cleanup, test coverage and limitations. The GitHub release workflow now exercises the entire production script order with a network-isolated synthetic fixture in addition to focused browser and emulator tests. Authenticated production acceptance and actual RTDB-rule parity remain separate from those synthetic checks.

## GitHub → Firebase automatic releases

GitHub `main` is the source of truth. After any push to `main`, `.github/workflows/checks.yml` runs the project checks, Firebase rules emulator tests and browser smoke tests. If all pass and the Firebase deploy credential exists, the same workflow publishes the committed `public/` directory to the live Firebase Hosting project and verifies that the live `index.html` matches the release. Pull requests are checked but **never deployed to production**. A failing check or absent credential blocks deployment.

**One-time credential setup and production rollout guidance:** [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md). RTDB rules are deliberately excluded from automatic Hosting deployments; use [docs/SECURITY_ROLLOUT.md](docs/SECURITY_ROLLOUT.md) for matched application-and-rules releases.

## Modules

| Module | Purpose |
| --- | --- |
| R-00 Database | Import, administration, data health and backups |
| R-01 Visa Report | Visa inventory, candidate assignments, filters and exports |
| R-02 Recruitment Pipeline | Candidate progress, salary details and bulk editing |
| **R-03 Operations (new)** | Client delivery snapshots, follow-up queue, visa deadlines and CSV summaries |
| **R-05 Client Status Center** | Authenticated client-grouped recruitment and visa progress with redacted snapshot reports |
| **R-04 Toolkit Guide (new)** | Searchable directory of tools visible to your account |
| F-01 | Offer-letter generation |
| F-10 | Batch PDF offer signing with signature and stamp images |
| F-02–F-06 | Extract, sort, rename, create folders and list files |
| F-07–F-09 | PDF merging, conversion workflow and Word-file cleanup |
| **F-11–F-12** | Local PDF optimization and page resizing (A4/presets/custom) |
| **F-13** | Applicant ZIP package optimization, email-size splitting and SHA-256-verified restoration |
| CLAIRE | Existing assistant, local query engine and save-status interface |

## R-05 Client Status Center

Open the authenticated Client Status Center to select one client and review recruitment stages, linked visa inventory status and explicitly recorded milestones. Candidate names are included automatically in authenticated staff reports; verify recipients before sharing. Copy an aggregate-only status summary, download an offline client-specific HTML snapshot or print/save a PDF. Snapshots are dated and are not live externally hosted links. The **aggregate** report remains minimized; the **detailed client tracker HTML** includes passport numbers and same-client linked MOFA application numbers by default, and the explicitly recorded Medical Date and Medical Status, but excludes other visa numbers, salaries, contacts, other medical records, case IDs and source attachments. Only share with verified, authorized recipients over an approved secure channel. No new account role, Firebase rule, database write or external upload is introduced. **Do not invite external customers as ordinary Firebase viewers**: the current rules still give approved viewers access to the full shared database. A real live external portal requires separately scoped server-enforced access and authenticated staging. See [Client Status Portal specification](docs/CLIENT_STATUS_PORTAL.md).

### R-05 client HTML export and internal live status access

R-05's detailed HTML download uses a readable 18-column, horizontal-scroll
layout and 3-letter client prefixes (e.g. `GUF-001` for GULF UNION FOODS COMPANY).
It includes SVP/QVP, Medical Date and Medical Status, Biometrics, Deployment Date and Team Member fields. Names,
passport numbers and explicitly linked MOFA application numbers are included
automatically in the detailed HTML, with no privacy checkbox.
Verify the recipient before sharing; sensitive Medical Date and Medical Status
are included as explicitly requested. Medical expiry, other medical records,
other visa identifiers and source documents are not exported.

For continuously updated **internal** status, use **Copy internal live link**
inside a selected R-05 project; approved staff can access the same hosted
project view after sign-in. **Refresh records** updates from the loaded cloud
data, and the view also refreshes when the existing toolkit sync changes the
client's records. This is not an external sharing grant. Downloaded HTML remains
a dated offline copy. Client access needs the separately protected, server-side
projection described in [docs/R05_LIVE_CLIENT_PORTAL.md](docs/R05_LIVE_CLIENT_PORTAL.md);
do not share staff credentials or invite clients as ordinary staff viewers.

### R-05 — Detailed applicant documentation and profile

**Visa PDFs (local attachment backend):** An editor/admin can open an applicant whose case is linked to exactly one same-client R-01 visa and choose **Upload Visa PDF** in the Visa Information card. Select the original R-00 attachments folder when prompted. Only nonempty PDFs up to 15 MB with a PDF header are accepted. The PDF is written to that folder, and its filename/original filename/timestamp are saved on the linked visa record only after a confirmed database save; old files are not automatically deleted. **View Visa PDF** opens an in-app preview from that same local folder. Viewer-role staff can view when they have access to the folder; only editors/admins upload. Folder access is cleared upon sign-out. This does **not** upload PDF bytes to Firebase or make them available automatically across computers.

The live R-05 table has a Visa PDF column. The downloaded detailed client HTML has **Visa PDF** before **Last Record Activity**. Its **View Visa PDF** link opens that candidate's authenticated staff profile, and then the user must choose the same original attachments folder to view the file. The report never embeds visa PDF bytes, local file paths, or public download tokens, and external clients cannot use the link without a separately authorized staff account. Do not promise externally shared cloud PDF viewing based on this local-only flow. A portable client-facing PDF portal needs paid Firebase Storage (Blaze), robust server-enforced account/client/role authorization and a separately approved coordinated rules/backend deployment.


Inside the existing authenticated Client Status Center, select a client card to open a dedicated Visa Tracker-style Applicants page with a blue heading, alternating table rows, green/amber/blue status pills, horizontal scrolling and 23 applicant columns plus View. Select **View** for a separate applicant profile page with Passport, Medical, Additional, Visa, Flight and read-only Remarks sections; use breadcrumbs/back controls to navigate between views. Search or filter by stage, use View for a read-only individual applicant profile, and review actual recorded timeline dates. Authenticated staff see selected-client recorded identifiers, medical dates and notes immediately; switching clients or signing out clears the previous view. A separate detailed HTML export is client-scoped and includes names, passport and linked MOFA application numbers by default, but excludes visa numbers, unrelated medical records and source documents. Absent data is labeled **Not recorded**; no new applicant data or the external Visa Tracker's records are imported. **No public sharing link is created**; external access needs server-scoped client permissions. More details: [docs/CLIENT_STATUS_PORTAL.md](docs/CLIENT_STATUS_PORTAL.md).

## Local PDF utilities (F-11 and F-12)

**F-11 — Compress PDF (Lossless):** Select a PDF under File utilities, then choose Automatic (default) or a preferred maximum of 1, 2, 3, 5, 10 MB or custom MB. The app reorganizes PDF objects without rasterizing text or reducing image resolution. Lossless compression cannot guarantee a chosen file-size target: already optimized PDFs may not become smaller. The tool retains the unmodified original if no smaller result is possible and explicitly warns when a target cannot be met.

**F-12 — Resize PDF Pages:** Select A4 (default), A3, A5, A6, B5, US Letter, Legal, Tabloid, Executive or Custom. Choose automatic source orientation, portrait or landscape; for Custom, enter width and height in millimeters, centimeters or inches. Pages are uniformly scaled and centered to fit without intentional cropping. PDF text remains text and images are not resampled; changing page size does not necessarily reduce megabytes.

Both tools run entirely in the authenticated browser session with the already bundled pdf-lib library. They do not upload selected files or write to RTDB. Sign-out removes local file selections and download links. Scans requiring image recompression, digitally signed PDFs, interactive forms, PDFs with embedded attachments and unsupported/encrypted files are deliberately not rewritten to avoid document-integrity damage. Always preview a resized output before submitting or printing it.

## F-13 — Lossless applicant packages and email-size parts

F-13 is a browser-only ZIP packaging tool for recruitment handoffs. Select a parent folder containing applicant subfolders, or multiple ordinary ZIPs (or individual files). Top-level ZIP sources are unpacked and rebuilt as one compressed ZIP; applicant folder paths are preserved. The output is a standard ZIP containing byte-for-byte original documents, including digitally signed PDFs and photographs. Each restored file is checked against its original SHA-256 hash before downloads are exposed. No network upload, database write, image resampling or document transformation occurs.

Compression uses the existing bundled JSZip DEFLATE engine (standard or maximum setting), **not zpaqfranz**. zpaqfranz is a native executable and is not bundled or executed by this web application; no compression ratio is guaranteed. An archive at or below the selected limit downloads as a single `Applicant_Package.zip`. Larger archives are divided into numbered `.zip.001`, `.zip.002`, etc., plus `Applicant_Package.sfmanifest.json`. Each part is at most 20, 24 (default), 25 or 30 MB. The 24 MB default allows room for typical email encoding overhead under the stated 35 MB message cap, but each email's full size must be checked in the actual email system. Splitting does not change total bytes, and all parts must be sent; generally one attachment per email.

Operations can open F-13 and select the manifest and **all** numbered parts together to verify each SHA-256 digest, reconstruct the original ZIP, verify its whole-archive digest and ZIP CRC, and download a normal ZIP that extracts in Windows. Missing, extra, mismatched, modified or corrupt parts are rejected. Input is bounded to 160 MB, 1,500 files, 220 MB uncompressed and 250 parts to reduce browser memory risk. This is a transport fragmentation format, not PKZIP split-volume or a directly extractable `.001`; the recipient must reassemble the pieces using F-13 first. Authentication/session changes revoke output links. Use approved secure transmission for applicant documents; fragmentation is not encryption.

## Run locally

From the repository root:

```sh
npm start
```

Open `http://localhost:8080`. This serves `public/` using Python 3. No build or runtime npm installation is required. The application still loads its existing Firebase/document/chart libraries from CDNs. Use desktop Chrome or Edge for File System Access features. Do not open `index.html` directly as a file; local assets use root-relative URLs.

**The extracted legacy scripts contain production Firebase project configuration** (start with `public/js/legacy/002-initfirebaseearly.js` and inspect other legacy defaults). For development with real app scripts, use a separate Firebase project and test accounts/data. Firebase web configuration is not an authorization boundary; deployed RTDB rules enforce access. The isolated browser smoke test blocks all network access and does not connect to Firebase.

## Operations workflow

1. Sign in and load the existing database.
2. Select **R-03 Operations** under Reports & Dashboards.
3. Set a client, follow-up threshold (default 14 days) and expiry horizon (default 30 days), then refresh.
4. Review client totals and the priority-sorted action queue. Search supports multiple words across name, ID, passport, client, agency, status and reason.
5. Open read-only record details, export the filtered queue, export the client summary, or print the client summary. Edit records through the existing Visa Report/Pipeline screens.

The workspace uses the already-loaded database and performs **no writes**. Refresh when returning to the tab or after edits/cloud updates. It clears derived records when the existing authenticated-session class is removed.

### Metric definitions

- **Active:** all candidate stages except recognized deployed and closed stages. Unknown/custom stages remain active.
- **Deployed:** DEPLOYED, ACTIVE, TRANSFERRED or DEPLOYED APPLICANTS.
- **Closed:** UNFIT, WITHDRAWN/BACKOUT, WITHDRAWN, WITHDRAWED APPLICATION, BACKOUT, REJECTED, CANCELLED/CANCELED, TERMINATED, AWOL and END OF SERVICE.
- **Deployment rate:** deployed candidates divided by all candidates in the selected client. This is not job-order fulfillment.
- **Follow-up:** an active candidate whose most recent valid update/creation/request date is at least the selected number of calendar days old. This is not time in stage.
- **Expiry alerts:** recorded Qiwa and candidate-entry expiry dates are evaluated separately. Qiwa alerts exclude used slots; entry alerts exclude records with a valid arrival date. Cancelled/expired visa records are excluded. Expired dates and dates exactly on the horizon are included. Two alerts can refer to one visa.
- Analysis uses the current **Asia/Riyadh** date. No legal validity duration is inferred.
- Summaries describe current records, not historical period activity. No candidate counts are presented as requested vacancies.

## Files and checks

- `public/index.html`: HTML shell and ordered asset references.
- `public/js/legacy/`: 103 extracted classic-script blocks, in original execution order.
- `public/css/legacy/`: 67 extracted stylesheets, in original cascade order.
- `public/js/toolkit-guide.js`: searchable in-app navigation directory.
- [Module map](docs/MODULE_MAP.md), [navigation map](docs/NAVIGATION.md) and [asset manifest](docs/asset-manifest.json): code ownership, tool panels and extraction checksums.
- `public/js/toolkit-core.js`: tested date, CSV, escaping, database validation and operations calculations.
- `public/js/operations.js`, `public/css/operations.css`: new UI, kept separate from the legacy file.
- `tests/core.test.js`: dependency-free regression tests.
- `tests/browser-smoke.cjs`: optional isolated browser integration test using Playwright.
- `docs/REVIEW.md`: findings, limitations and the next implementation priorities.

Node.js 20+:

```sh
npm run check
npm test
```

The check recursively parses all application JavaScript files and checks local asset paths. Structural tests verify the extracted blocks against their original checksums and order, and ensure every static tool tab has a panel. GitHub Actions runs these checks in the Riyadh timezone. To run the optional browser test, install Playwright in your development environment and its Chromium browser, then run `node tests/browser-smoke.cjs`. `CHROMIUM_PATH` can point to an existing compatible Chromium executable.

## PROJECT NEXUS (F-14)

Documents → PROJECT NEXUS prepares and batch exports official CRM PDFs with a separately installed local Edge/Chrome connector. See [setup, security boundaries and acceptance](docs/PROJECT_NEXUS.md). No new paid service, cloud data storage or CRM credential is required.

## Data compatibility and deployment

The shared JSON loader now rejects missing record arrays, missing/duplicate IDs and invalid metadata instead of silently treating corrupt input as an empty database. It preserves unknown top-level extension fields. Back up existing data before importing. Date helpers accept Date objects, ISO dates/timestamps and day-first numeric dates; unsupported date strings return null for review rather than locale guessing.

The common CSV helper and new Operations exports neutralize spreadsheet formulas, support quoted/newline values and include a UTF-8 BOM for Arabic names. Some legacy exporters have independent serializers and still need consolidation.

Firebase Hosting continues to serve `public/` using `firebase.json`; publish the **whole directory**, including `js/` and `css/`. Review on a staging Firebase project before deploying. This branch includes replacement RTDB rules and matching application changes; release them together after staging validation. No live rules, production data, existing roles or hosting settings have been changed during development.

## RTDB security and rollout

The deployed rules were supplied and reviewed on 9 November 2026. The replacement rules and compatibility changes are included in this draft. Follow [SECURITY_ROLLOUT.md](docs/SECURITY_ROLLOUT.md) for emulator tests and coordinated staging/deployment. No production secrets or data are needed for testing.

## Security update (9 November 2026)

The supplied production rules have now been reviewed. The draft includes `database.rules.json`, emulator tests, approved-account dashboard access, owner-checked presence/locks, and revision-checked saves that preserve in-flight edits. Read [the rollout guide](docs/SECURITY_ROLLOUT.md) before deploying: the matching app and rules must be tested and released together. The first admin must already exist through a trusted Console/Admin SDK action; anonymous dashboard access is intentionally removed. Live Firebase has not been changed.

## Working with the split source

The HTML no longer contains inline script or style blocks. Historical HTML comments moved to `docs/LEGACY_NOTES.md`. Extraction preserves each legacy block byte-for-byte, with checksums recorded in the manifest. The total feature code still exists: reducing the HTML size is an organization change, not a claim that the codebase has been fully rewritten or optimized.

Edit the relevant JS/CSS file directly. Keep the numeric ordering and classic script semantics: legacy globals, inline event handlers and patch wrappers depend on them. Do not add `async`, `defer` or `type="module"` to these scripts without a separate tested migration. Do not upload only `index.html`; deploy the entire `public/` directory.

For a feature, start with the [module map](docs/MODULE_MAP.md) or search `rg "functionName|elementId" public/js public/css public/index.html`. Run `npm run check` and `npm test` before committing. The extraction checks intentionally flag changes to preserved legacy files; a reviewed functional edit should also update that file's manifest checksum and regression tests.

GitHub Actions runs unit/structure checks, isolated Firebase rules tests and an isolated browser smoke test with synthetic data. Full authenticated staging regression remains required before merging/deploying the draft.

Verified on GitHub Actions on 9 November 2026: 16 unit/structure tests, 17 Firebase emulator tests, and the isolated Chromium smoke test pass ([run](https://github.com/cmlagatuz/safwat-recruitment-toolkit/actions/runs/42610307070)). The browser test covers synthetic Operations/Guide workflows; it does not replace authenticated regression of the legacy application.

## Interactive workspace (9 November 2026)

The new Home screen brings task launchers, a daily workflow and session-only recent tools together. Use **Find a tool** in the top bar to search available workspaces; press Down to focus results, use arrow keys to move, Enter to open, and Escape to close. Hidden or disabled navigation tools are excluded. On smaller screens, the menu button opens the scrollable sidebar; select a tool, tap outside or press Escape to close it.

The neutral graphite presentation layer updates typography, cards, inputs, focus states and sign-in styling across the toolkit. Animations respect reduced-motion preferences; the existing dark-mode setting remains supported. Recent tools clear on sign-out and are not stored. No candidate data or Firebase settings are changed by this UI update.

Source: `public/js/workspace.js` and `public/css/workspace.css`. The existing tool handlers remain in place. Browser smoke coverage includes Home launchers, tool search, hidden-tool exclusion, recent tools, mobile navigation and sign-out clearing. Full authenticated testing remains necessary for legacy workflows.

## Dark appearance and PROJECT D

Use **Theme** in the workspace or CEO dashboard header: **Graphite** (default), **Midnight** (near-black), or **Light**. Your choice is saved in this browser and applies to both screens. Existing dark-mode controls remain compatible.

PROJECT D now has expandable **Filters**, a **Focus view**, **Export summary**, keyboard-accessible exception drill-downs and visible metric definitions. The fixed 85% target has been removed, future dates no longer count as completed events in executive KPIs, and mixed-case filters work correctly. See [the dashboard review](docs/PROJECT_D_REVIEW.md) for changes and scope limitations. No Firebase configuration changes are required for this appearance/dashboard update.

## F-10 Offer Signing

Open Documents → Offer Signing. Select the PDFs, attach separate authorized PNG/JPEG signature and stamp images, and review the standard placement and page number. Prepare a preview for each template before exporting. Single files download as `original_approved.pdf`; batches download as `Signed_Offers.zip` with original filenames plus `_approved`. Duplicate names are rejected; unreadable or rotated PDFs are reported and skipped. The files and images are processed locally, never intentionally uploaded or persisted, and cleared on sign-out. Visual marks are not cryptographic digital signatures. Do not edit already certificate-signed offers without understanding signature invalidation. The standard preset uses signature left/top/width/height 38/68/21/8 percent and stamp 40/74/28/4.6 percent. Matching fields show `(default)` beside the value; restore defaults to reset them. Different templates require manual placement review.


### R-05 bulk update by passport (2026-12-15)

Approved editors/admins can paste multiple passport numbers into **Bulk Edit by Passport** on a selected R-05 client, review exact client-scoped matches, exclusions and ambiguities, select/deselect candidates, choose up to 10 fields and preview old/new values before applying the validated batch. The first release limits confirmed bulk saves to 200 applicants. Only R-02 candidate fields and explicitly linked same-client R-01 visa details are eligible. Passport and MOFA number overwrites, client reassignment and salary bulk changes are not in this tool. It reuses the existing revision-checked `dbSave` coordinator and never changes a live database solely because a list was pasted. Downloaded HTML snapshots remain independent read-only files.


### R-05 Quick Edit and Excel import (2026-12-15)

Editors/admins can update **different values for different applicants** through the R-05 Quick Edit / Excel Update tool. Paste a table from Excel with `Passport Number` and any supported R-05 field headers, or load a local XLSX/CSV file and preview all field-level differences. Empty cells are ignored; use `[CLEAR]` intentionally to clear a field. Unknown headings, invalid values, duplicate/missing passports, client mismatches and visa link ambiguities block the entire update. No new applicant is created on import; successful changes pass through the existing shared database save coordinator. The CSV template is generated locally. The feature does not publish uploaded workbook contents or send them to another service.
