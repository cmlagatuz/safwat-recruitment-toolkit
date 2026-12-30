# Staff report pagination

> **Rollout status, 30 December 2026.** The owner restored Hosting version `476d64`. Its staff workspace matches `161b7b9`. The paged staff UI described below and its optional browser test mode apply to the superseded frontend at `ef18b81`. The rollback leaves the database migrations and server functions in place. The standalone `/reports` pages have their own interface and access controls.

The staff workspace uses Supabase RPCs for its initial read. Apply
`supabase/migrations/20261229070000_paged_staff_reports.sql` followed by
`supabase/migrations/20261229084500_staff_record_changes.sql` and
`supabase/migrations/20261229120000_workspace_tools.sql`. Deploy the staff-files Edge function before serving the shell.
Existing read policies, staff approval checks and the HRMS catalog permission
checks remain in effect. A Hosting rollback can leave the functions in place.

- R-00, R-01, R-02, R-03 and R-05 use server-side search, counts and stable page ordering. R-05 returns 25 applicants per page, global search returns up to 20 results and other lists return at most 50 primary rows per request. Rows can include a verified linked record. PDFs are requested separately.
- Overview, Handover and Data Quality use grouped client statistics. Layouts can page those groups locally. Filter choices are distinct values across the permitted set. PROJECT D and assistant searches query the server on demand.
- HR-03 pages the ten display registers in Supabase. The RPC uses the existing authorized catalog on the database server. Form controls still receive lookup keys, labels and the existing limited access-management options.
- Refresh restores the current report, criteria and position within the same verified browser session. A new revision may change which rows occupy a page. A missing or failed RPC shows a retry option. It cannot initialize a writable snapshot.

## Save and export without a workspace snapshot

- Edit and selected-row changes in the staff reports send exact record positions, immutable identity checks, previous values for the edited fields and a patch. Add and spreadsheet paste use server-created identities. Select up to 100 records per request, including linked partners. Client corrections involving linked rows require confirmation and use the existing audited administrator procedure.
- Save changes queues the request in this tab's session storage. The first upload starts about 900 ms after the last submission. Acknowledged requests are removed. Keep the tab open until confirmation. Unsubmitted forms, new tabs, sign-out and closing the browser do not provide draft recovery. A storage failure leaves the form open.
- PostgreSQL checks the current actor and field values inside the transaction, coordinates briefly on the revision row with older writers, and advances the revision on change. It never uses a stale page as a replacement dataset. A private receipt binds each UUID to its actor and payload, so replay after a lost acknowledgement cannot create another row. The receipt contains no candidate field values. Receipt retention must cover the entire retry window.
- Compare latest values in Save activity resolves conflicting fields explicitly. Other records can sync while one request needs review. Sign-out clears the active user's queue.
- Export CSV sends the current filter criteria to the database. The browser writes bounded CSV chunks directly to the selected file or temporary browser storage. Workspace revision changes stop the export. HR-03 registers use their separate server authorization and check totals, without a shared workspace revision. HR-03 commands still submit individually to their existing verified endpoints.

## Full Workspace layout and server tools

There is one staff view. Do not re-enable the old full snapshot adapter on the paged route. The older standalone database and reconciliation URLs redirect to the staff workspace. The read bridge rejects legacy snapshot reads and writes. A page, filtered report or lookup can never become a replacement save baseline.

- Client Status uses the project cards, Applicants header, project selector, stage, passport and combined filters, and sticky View action. Add or paste applicants within a project. Bulk Edit by Passport and Quick Edit / Excel Update require one exact match per passport in the selected project. Excel updates use pasted columns, with a limit of 100 records per request. Imports are additive. No automatic duplicate overwrite or automatic passport linking.
- View opens the existing record and its confirmed partner. Staff can view prior candidate processes and attach a private visa PDF. The server verifies both records, the prior path and ownership of the uploaded object. Unlinking a visa with a private file or attaching an already linked visa to a different candidate is refused.
- PROJECT D includes client, agency, stage, deployment month and CR groupings. The assistant searches records and lists priority actions. Reports use the current permission policies and at most 50 results per page. The staff UI does not provide the legacy offline database or direct bulk replacement.
- The staff-files function validates the bearer token with Supabase Auth, then calls the RPCs and private Storage with that same user's authorization. Configure the gateway for handler authentication (verify_jwt=false). Only the two Firebase sites and their firebaseapp.com aliases are allowed browser origins. No service-role credential is needed. Excel, printable HTML, tracker packages and archives stream from the server. A missing final marker aborts the disk write. The HTML report supports browser Print / Save PDF. Local utilities for user-selected documents remain on device.
- Administrators with unrestricted access can take a server snapshot. The five most recent distinct snapshots are retained. These contain the canonical workspace including audit, campaigns, executive cases and candidate identities, plus the ten operational HR-03 registers. Authentication, access assignments, security settings, unrelated files and discarded uploads are outside a workspace backup. HR-03 changes can produce a new snapshot at the same recruitment revision.
- Snapshots reference private objects. Download Complete ZIP for a self-contained copy with all referenced visa PDFs while the objects are available. Records JSON stores references only. Missing files, revision changes during a report, interrupted requests, runtime limits or ZIP32 size limits stop delivery. There is no automatic restore. Verify any recovery in isolation before replacing live records.

## Reproduce with synthetic records

Use the normal project dependencies and Chromium, then run from the repo root.

```sh
npm ci --prefix tests/paging --ignore-scripts
node tests/paging/sql.cjs
node tests/paging/changes.cjs
node tests/paging/tools.cjs
node tests/paging/files.cjs
TZ=Asia/Riyadh SAFWAT_SERVER_REPORTS=1 node tests/supabase-full-browser.cjs
TZ=Asia/Riyadh node tests/hrms-phase3-production-browser.cjs
```

The isolated PostgreSQL fixture loads the migration, 2,203 recruitment cases and
2,671 visas. It simulates approval, scoped row policies and HR catalog access.
The browser tests intercept network requests and use synthetic identities.
