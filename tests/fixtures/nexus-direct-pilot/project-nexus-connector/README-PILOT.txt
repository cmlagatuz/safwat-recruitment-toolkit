PROJECT NEXUS — DIRECT PDF PILOT
One PDF only. This is a temporary non-production test.

1. Replace/reload the unpacked connector using this extracted folder.
   The extension has the same ID and numeric version 2.0.1 to work with
   the current Workspace. The Edge display name is DIRECT PDF PILOT.
2. In an already-open CRM offer, use the native Print Templates action.
   When the actual System Documents page opens (GenerateDocument.aspx),
   DO NOT press Download. Click the NEXUS DIRECT PDF PILOT extension
   icon on that signed page until the LINK badge appears.
3. Return to PROJECT NEXUS, select the same ONE offer, then click
   Test first selected PDF within five minutes. Keep the signed page
   open. There is no need to designate an idle CRM main page.
4. The pilot uses the actual signed link and submits the CRM native
   selected Job Offer Template form directly, then saves the verified
   original PDF in Downloads / PROJECT NEXUS. No tabs are navigated or
   created by the connector. No manual PDF Save step should be required.
5. ZIP is deliberately disabled. If the CRM rejects the request,
   the row reports the exact failing stage; no automatic retry is made.

The raw signed link is not stored in extension session storage or sent to
Workspace: only a local fingerprint and tab ID are retained until the
one-off test. No credentials, documents or applicant data are uploaded.
This does not solve automatic generation of fresh signed links for the
remaining offers; that requires the native approved CRM action to work.
