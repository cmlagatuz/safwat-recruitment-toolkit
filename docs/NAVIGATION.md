# Toolkit navigation map

This is an authenticated single-page application. A search-engine sitemap would not describe its tool panels or enforce access. The in-app **R-04 Toolkit Guide** is the user-facing directory; this table is the developer map.

| Menu | Panel ID | Purpose |
| --- | --- | --- |
| Overview | `panel-home` | Current-record metrics, stage scopes, deadlines and client delivery |
| R-00 Database | `panel-database` | Administration, imports, backups, health |
| R-01 Visa Report | `panel-visa` | Inventory, assignments, expiry reporting |
| R-02 Recruitment Pipeline | `panel-pipeline` | Candidate stages and recruitment details |
| R-03 Operations | `panel-operations` | Client summaries, follow-ups and deadlines |
| R-05 Client Status Center | `panel-client-status` | Client directory → detailed documentation tracker → individual applicant profile; privacy-safe snapshots |
| HR-01 Deployment Handover | `panel-handover` | Read-only deployment-stage case aggregates by client, date gaps and Pipeline drill-through |
| R-04 Toolkit Guide | `panel-guide` | Search by name, task or code and filter permission-aware tiles by category |
| F-01 Offer Letter Creation | `panel-offer` | Template-driven offer letters |
| F-14 PROJECT NEXUS | `panel-nexus` | Import the loaded CRM offer grid directly or from CSV; export official PDFs using the local connector |
| F-10 Offer Signing | `panel-offer-signing` | Batch PDF signature/stamp placement and export |
| F-02 Extract Files by Type | `panel-extract` | File extraction |
| F-03 Sort Files into Folders | `panel-sort` | File organization |
| F-04 Batch Rename | `panel-rename` | Batch renaming |
| F-05 Create Folders from List | `panel-mkfolders` | Folder creation |
| F-06 List Files / Folders | `panel-list` | Directory listings |
| F-07 Merge PDFs by Folder | `panel-merge` | PDF merging |
| F-08 Word / PDF Conversion | `panel-convert` | Conversion workflow |
| F-09 Delete Word Files | `panel-delete` | Existing destructive-file confirmation workflow |
| F-11 Compress PDF (Lossless) | `panel-pdf-compress` | Local lossless PDF optimization, optional target in MB |
| F-12 Resize PDF Pages | `panel-pdf-resize` | Local A4/preset/custom PDF page resizing with scale-to-fit |
| F-13 Applicant Package Optimizer | `panel-applicant-package` | Lossless ZIP packing, bounded email-size parts and verified reconstruction |

The guide invokes existing navigation buttons, excludes hidden/disabled buttons and rechecks visibility on click. It does not assign roles or grant permissions. Supabase RLS and server-side authorized projection are the primary cloud access boundary; legacy Firebase rules are retained for recovery. Desktop File System Access restrictions still apply.

The legacy layers also create auxiliary screens (account management, health, CEO reports, record editors and CLAIRE) dynamically. Their code is catalogued in [MODULE_MAP.md](MODULE_MAP.md); they are not separate URLs.

## Home and tool search

A fresh sign-in opens Overview. Refresh reopens the active page after staff approval and navigation permission checks. Each tab keeps its own page identifier in its current history entry. This includes the Pipeline board, sidebar tools, PROJECT D and CLAIRE sections, and the authorized Recruitment & Clients tab. A missing or unavailable destination falls back to Overview (Clients for HR-03). Leaving R-05 clears its old project or applicant hash so it cannot override a later page. While in R-05 the existing staff deep link takes priority.

Sign-out clears the current navigation entry. The refresh feature saves no record data, credentials, searches, drafts or file handles. Editing and confirmation dialogs stay closed.

Overview metrics, stages and clients route through existing sidebar controls and session-only record scopes. The top-bar search lists enabled, visible tools and permitted record results, excluding passport matching. Search results, derived scopes and recent tools clear at sign-out. Mobile navigation uses a focus-contained, dismissible sidebar.

PROJECT D (`wsExecutive`) and CLAIRE (`wsClaire`) invoke their existing dynamic views. Account, health and backup links invoke the existing administrative controls and follow their current role visibility. These proxy buttons do not grant access. See [REDESIGN.md](REDESIGN.md) for workflow and scope definitions.

## Production appearance and navigation

On the Supabase route, the authenticated session opens Overview. The shell opts out of the old R-01 redirect timers and click interception. Its existing role-based controls still govern access. The Firebase recovery page retains its original behavior.

- The moon or sun switches between Light and Graphite. Open the initials menu for Midnight, profile details and available administration actions.
- The bell opens Operations. New uses the existing Add Candidate control. The revision or warning button opens CLAIRE save details.
- The dial compares Used, Allocated or Unused slots against **all** accessible visa records, including expired and cancelled slots in the denominator. The three shares may total less than 100%. The Report button opens R-01. Metric bars show current proportions, with follow-ups measured against active cases.
- HR-03 opens the separate Recruitment & Clients workspace at `/hrms/clients`.
- The visual reference was [Halvo](https://demo.codeandchill.store/halvo/#/home). The implementation uses original CSS and JavaScript, generated office artwork and the local Urbanist variable font from Fontsource under the [SIL Open Font License](../public/fonts/Urbanist-OFL.txt). The existing Arabic fallback is retained.

### Restoring a staff session

The workspace and HR-03 load a themed SAFWAHR mark before their forms. The workspace waits for the Supabase session result and account gate. HR-03 waits for its verified user and catalog check. The loading screen cannot grant access. If the check stalls, it offers a refresh message. Signing out shows the sign-in form again.

The R-01 filter strip follows the report width as the sidebar moves. At narrow widths the strip scrolls horizontally. R-01 and R-02 keep table headers below the filter controls during nested scrolling.
