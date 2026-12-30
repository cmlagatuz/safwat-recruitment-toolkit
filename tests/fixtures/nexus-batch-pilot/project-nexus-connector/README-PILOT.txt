PROJECT NEXUS — BATCH ACCEPTANCE PILOT
The existing QUICK EXPORT AUTO path successfully downloaded one official
PDF from the live CRM without creating a visible tab. Native Print Templates
capture, verified PDF fetching and ZIP byte handling are retained.
This connector is still awaiting live two-offer and 110-offer acceptance.
The diagnostic confirmed the CRM also emits a five-parameter native session
link. Accept it only from the exact newly invoked native command, verify
its original form/server response, and never construct or reuse it.

1. Replace the previously unpacked pilot with this extracted folder; Edge
   Extensions > Reload. Use the same extension ID; no new permissions.
2. In the already-open, signed-in idle CRM main tab (no unsaved form),
   click the connector icon so AUTO appears, then return to Workspace.
3. Select exactly two pending offers and choose Export 2 selected offers
   as ZIP. The connector uses one existing inactive tab, verifies each
   actual record and requests a new native signed document. It restores
   the starting page after the run when safe.
4. Only after Edge confirms both PDFs packed and saved in one ZIP, the
   connector unlocks larger batches (up to 110 pending offers). It reuses
   the designation automatically if the initial tab is restored and idle;
   if not, designate again. Select pending and verify the count.
5. Keep Workspace open. Do not interact with the designated CRM tab
   during the run. If CRM navigation/identity/printing fails, stop with
   a reason; incomplete ZIPs are not downloaded. No CRM records edited,
   no candidate files uploaded, no credentials or signatures stored.
