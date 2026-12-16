# R-05 live status updates: authorized staff vs external clients

## Working in-app link (this change)

The R-05 project screen now has **Copy internal live link**. It copies
`https://safwat-recruitment-toolkit.web.app/#r05/project/<encoded-client>`.
The existing toolkit Firebase Authentication and approved staff role gate must succeed
before the route displays information. It is **not** a permission token and must not be
sent to customers who do not have a Safwat staff account.

The open project view reads already loaded `window.DB` source arrays (the same
cloud-synchronized data used by R-02/R-01). A **Refresh records** button rebuilds the
screen immediately. When the staff page is visible and active, a 20-second local
change detector compares the selected client's loaded records and refreshes that
screen after the toolkit's normal cloud sync has applied changes. The detector
does *not* fetch, publish, expose or write raw data. If disconnected, information
can be stale; users can refresh the toolkit after reconnecting. Status timestamps
in offline downloads represent the moment the copy was generated.

The **Download client tracker** action remains a self-contained offline HTML
snapshot: its fixed, hash-pinned inline script only filters the existing table locally; no network requests or bearer credentials. It includes
passport numbers and explicitly linked MOFA application numbers by default,
so verify that the recipient is authorized and use a secure transfer channel.
Once downloaded, it does **not** update, even if the original records change.
Sending it once cannot turn it into a cloud-controlled live page. Newly downloaded copies support exact, case-insensitive single/multiple passport lookup and additive field/value filters (all selected criteria must match). Offline filters use only the 18 displayed, approved columns. The authenticated R-05 table also offers additional staff-only criteria from the selected client. Filters do not change stored records or the report disclosure scope.

## Why a customer-facing live link is not automatically enabled

`database.rules.json` grants approved, verified internal viewer/editor/admin
users read access to *all* shared data at `safwat/databases/$dbname`. A JavaScript
client filter, query string, secret link, or hash route **cannot limit this read**.
Inviting a customer as a normal viewer would expose other customers' records.
Nor can an offline HTML download safely embed the authenticated staff session.

Do not publish public data snapshots under Firebase Hosting or commit live
applicant data to GitHub. Do not assume an obscure URL is an access control.

## Implementation required for a real recipient-specific live customer portal

1. Define verified customer email addresses and explicit legal client/project
   assignments (stable client IDs, not case-sensitive free-text labels).
   Approve precisely which fields each customer role may see: names,
   passport number, MOFA application number, medical/clearance and visas.
2. Implement a **server-generated minimized projection** from existing recruitment
   and explicitly same-client linked visa records. Do not serve the entire
   `safwat/databases/$dbname/data` node or trust `?client=...` from the browser
   for authorization. Validate links, enforce only selected field allowlists,
   and attach a projection revision/updatedAt timestamp. Reject ambiguous records.
3. Create dedicated Firebase Auth recipient identities and server-controlled
   `clientGrants/{uid}/{stableClientId}` (admin-only writes), including
   verification, disabled/revoked status, optional expiry, and audit logging.
   Guest/client roles **must not** become normal `safwat/users` viewer roles.
4. Serve the hosted customer page through a server-authorized API or a separate
   RTDB/Firestore projection path with **server-side client-specific read rules**
   and no ancestor wildcard read permission. Enforce least privilege and
   read-only access. A subscription to that projection supports near-real-time
   updates without emailing HTML each week.
5. Verify with a separate staging Firebase project, at least two fake clients,
   a revoked recipient, forged client URL IDs, an unverified recipient, anonymous
   access, an internal staff account, cross-client linked-visa conflicts, and
   logout/session expiry. Verify that neither a crafted URL nor developer tools
   can read another client's document. Audit payloads and hosting cache headers.
6. Check the cost/plan of any Cloud Functions or serverless projection mechanism,
   obtain user approval for external recipients and any paid resources, back up
   deployed database rules, and follow `docs/SECURITY_ROLLOUT.md` for coordinated
   authenticated staging/production activation. The regular GitHub Hosting
   action only deploys `public/`, not database rules or new server functions.

**Status (13 December 2026):** The internal staff live link and the formatted
client-specific offline export are implemented in the R-05 feature branch.
The external recipient portal remains blocked from production until server-side
projection, recipient grants, staging security verification and user-approved
sharing policy have been implemented. Never describe the offline HTML as live.
