# Staff report pagination

The staff workspace uses Supabase RPCs for its initial read. Apply
`supabase/migrations/20261229070000_paged_staff_reports.sql` before serving
the new shell. The migration adds only functions and their execution grants.
Existing read policies, staff approval checks and the HRMS catalog permission
checks remain in effect. A Hosting rollback can leave the functions in place.

- R-00, R-01, R-02, R-03 and R-05 use server-side search, counts and stable page ordering. R-05 returns 25 applicants per page, global search returns up to 20 results and other lists return at most 50 primary rows per request. Rows can include a verified linked record. PDFs are requested separately.
- Overview, Handover and Data Quality use grouped client statistics. Layouts can page those groups locally. Filter choices are distinct values across the permitted set. PROJECT D and assistant previews query the server on demand.
- HR-03 pages the ten display registers in Supabase. The RPC uses the existing authorized catalog on the database server. Form controls still receive lookup keys, labels and the existing limited access-management options.
- Refresh restores the current report, criteria and position within the same verified browser session. A new revision may change which rows occupy a page. A missing or failed RPC shows a retry option. It cannot initialize a writable snapshot.

## Full workspace

Editing, bulk tools, complete exports, backup and advanced analysis still need a
complete verified baseline. These actions load the full database on explicit
entry and stay in full mode until refresh or sign-out. Save changes before
refreshing. Never pass a report page to the save or import path. The separate
legacy CEO route and recovery tools retain their snapshot behavior.

## Reproduce with synthetic records

Use the normal project dependencies and Chromium, then run from the repo root.

```sh
npm ci --prefix tests/paging --ignore-scripts
node tests/paging/sql.cjs
TZ=Asia/Riyadh SAFWAT_SERVER_REPORTS=1 node tests/supabase-full-browser.cjs
TZ=Asia/Riyadh node tests/hrms-phase3-production-browser.cjs
```

The isolated PostgreSQL fixture loads the migration, 2,203 recruitment cases and
2,671 visas. It simulates approval, scoped row policies and HR catalog access.
The browser tests intercept network requests and use synthetic identities.
