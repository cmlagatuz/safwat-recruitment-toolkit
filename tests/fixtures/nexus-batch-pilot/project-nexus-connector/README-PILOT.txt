PROJECT NEXUS — 2.1.0 FAST EXPORT / CRM GUARD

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
2. Select two pending offers and export a ZIP. Confirm the original PDFs
   and expected filenames. This unlocks up to 110 pending offers in the
   connector session; the gate is retained for acceptance of this update.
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

v2.2.0 direct import: keep one Job Offers Excel Grid open in the same Edge window. In Nexus click Import from CRM, then in the grid click Export or the diskette beside Arial within 90 seconds. Only loaded grid rows and the four required columns are sent to the authenticated Workspace session. This replaces the native download click only while explicitly armed; Export All, CRM Save and ordinary unarmed downloads are unchanged. Manual CSV remains available. Transient native-link stalls automatically reset the reserved existing tab and resume the unfinished offer up to two additional recovery cycles. Sign-in loss, a changed/active/closed tab or exhausted recovery still requires user attention. The four-second verified CRM ribbon stability guard is unchanged.
