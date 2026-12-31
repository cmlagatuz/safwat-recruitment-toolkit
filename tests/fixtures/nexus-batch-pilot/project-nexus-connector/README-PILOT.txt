PROJECT NEXUS — 2.2.2 OPTIONAL EXPORT READINESS / DIRECT BATCH

The owner reported a complete live export of all 110 selected offers
using the preceding 2.0.6 pause/resume pilot. This update overlaps the
next exact-record native link capture with the current PDF transfer.
Only one native link capture and one PDF transfer are active at a time.
Earlier verified bytes are retained during a pause; no extra visible tabs.

UPDATE: Download the ZIP, close/cancel any current Nexus batch, extract
the folder, and replace the files in your existing unpacked connector
folder. Edge Extensions > Reload. The existing ID and permissions are
unchanged. For first installation, use Edge Extensions > Developer mode
> Load unpacked (only if permitted by company IT) and choose the extracted
folder containing manifest.json. Edge does not provide a general one-click
installation of a self-hosted CRX on unmanaged Windows.

1. Click the extension icon in one signed-in idle CRM main tab so AUTO
   appears, then return to Workspace (same Edge window).
2. Optional: select an offer and click Test export (no download). Nexus
   retrieves and verifies the first selected official PDF and discards
   the test bytes. Download sample PDF tests the actual local file save.
   Neither test is required before exporting 2–110 pending offers.
3. Select the pending offers, click Export as ZIP, leave Workspace open.
   BUSY indicates the tab is reserved. Do not close, move or activate it.
   Other tabs remain usable. The extension cannot lock browser tabs.
4. If the reserved CRM tab is activated or closed, the interrupted work
   pauses. Keep the existing Workspace page and Edge open. Open/refresh a
   signed-in idle CRM tab, click AUTO, then return here. Resume continues
   at the first unfinished offer. No additional ZIP is created.
5. Three bounded attempts handle transient CRM loading/link failures, followed
   by a safe fresh-session retry when possible. If recovery is exhausted,
   the batch pauses. Completed PDFs stay in memory up to 30 minutes while
   waiting; closing/reloading Workspace or Edge, cancellation or expiry
   releases them. No disk cache. No partial ZIP, no repeated uncertain PDF POST,
   no new windows, no CRM record changes, no credential/signature storage.

v2.2.1 one-click direct import: keep exactly one Job Offers Excel Grid open anywhere in the same Edge browser profile, including its separate popup window. Click Import from CRM in Nexus. No CRM Export/diskette click, native export handler, event interception, or CSV file. Only the loaded grid rows and four required columns are read; the connector does not change records. The manual CSV fallback remains. Transient native-link stalls automatically reset the reserved existing tab and resume the unfinished offer up to two additional recovery cycles. PDF export reservation and guard are unchanged.
