# Staff report pagination

The staff workspace uses Supabase RPCs for its initial read. Apply
`supabase/migrations/20261229070000_paged_staff_reports.sql` and then
`supabase/migrations/20261229084500_staff_record_changes.sql` before serving the shell.
Existing read policies, staff approval checks and the HRMS catalog permission
checks remain in effect. A Hosting rollback can leave the functions in place.

- R-00, R-01, R-02, R-03 and R-05 use server-side search, counts and stable page ordering. R-05 returns 25 applicants per page, global search returns up to 20 results and other lists return at most 50 primary rows per request. Rows can include a verified linked record. PDFs are requested separately.
- Overview, Handover and Data Quality use grouped client statistics. Layouts can page those groups locally. Filter choices are distinct values across the permitted set. PROJECT D and assistant previews query the server on demand.
- HR-03 pages the ten display registers in Supabase. The RPC uses the existing authorized catalog on the database server. Form controls still receive lookup keys, labels and the existing limited access-management options.
- Refresh restores the current report, criteria and position within the same verified browser session. A new revision may change which rows occupy a page. A missing or failed RPC shows a retry option. It cannot initialize a writable snapshot.

## Save and export without a workspace snapshot

- Edit and selected-row changes in the staff reports send exact record positions, immutable identity checks, previous values for the edited fields and a patch. Add and spreadsheet paste use server-created identities. Select up to 100 records per request, including linked partners. Client corrections involving linked rows require confirmation and use the existing audited administrator procedure.
- Save changes queues the request in this tab's session storage. The first upload starts about 900 ms after the last submission. Acknowledged requests are removed. Keep the tab open until confirmation. Unsubmitted forms, new tabs, sign-out and closing the browser do not provide draft recovery. A storage failure leaves the form open.
- PostgreSQL checks the current actor and field values inside the transaction, coordinates briefly on the revision row with older writers, and advances the revision on change. It never uses a stale page as a replacement dataset. A private receipt binds each UUID to its actor and payload, so replay after a lost acknowledgement cannot create another row. The receipt contains no candidate field values. Receipt retention must cover the entire retry window.
- Compare latest values in Save activity resolves conflicting fields explicitly. Other records can sync while one request needs review. Sign-out clears the active user's queue.
- Export CSV sends the current filter criteria to the database. The browser streams bounded CSV chunks on browsers supporting a file picker, or downloads a Blob of encoded CSV parts. Workspace revision changes stop the export. HR-03 registers use their separate server authorization and check totals, without a shared workspace revision. HR-03 commands still submit individually to their existing verified endpoints.
- Advanced tools, file attachments, legacy imports and specialized report formats, full backups and the separate CEO/recovery routes retain their own behavior. Explicit Full workspace mode uses the legacy save baseline until refresh. Do not open it while changes are queued.

## Reproduce with synthetic records

Use the normal project dependencies and Chromium, then run from the repo root.

```sh
npm ci --prefix tests/paging --ignore-scripts
node tests/paging/sql.cjs
node tests/paging/changes.cjs
TZ=Asia/Riyadh SAFWAT_SERVER_REPORTS=1 node tests/supabase-full-browser.cjs
TZ=Asia/Riyadh node tests/hrms-phase3-production-browser.cjs
```

The isolated PostgreSQL fixture loads the migration, 2,203 recruitment cases and
2,671 visas. It simulates approval, scoped row policies and HR catalog access.
The browser tests intercept network requests and use synthetic identities.
