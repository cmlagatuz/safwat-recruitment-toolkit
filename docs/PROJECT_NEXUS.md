# PROJECT NEXUS — official CRM PDF batch export (F-14)

## Scope and entry point

In the authenticated SAFWAHR Workspace, open **Documents → PROJECT NEXUS**, immediately after F-01 Offer Letter Creation. F-01 and F-10 remain unchanged. This $0 tool also appears in Toolkit Guide and workspace search. It exports existing official documents; it does not recreate their contents or sign, approve, send, change or delete records.

The examined CRM grid exports data, not PDF offers. The CRM's supported UI sequence is individual `new_joboffer` record → Print Templates → System Documents → Job Offer Template → Download (Word checkbox off). The document window is at the CRM's HTTPS port 8002, and its URL includes record ID, Time and Sign. A link for one offer cannot be repurposed for another; the connector never computes, copies into logs or reuses a signature.

## First-time staff setup

1. Sign in to the CRM normally, using the same desktop Edge/Chrome profile as the Workspace.
2. From PROJECT NEXUS, download the versioned local connector ZIP and extract it. When permitted by company IT, open `edge://extensions` or `chrome://extensions`, enable Developer mode and load the unpacked folder containing `manifest.json`. If the employer blocks unpacked extensions, request the employer's approval; do not bypass its security policies.
3. Reload the Workspace and open PROJECT NEXUS. The approved session automatically detects the explicitly permitted connector ID; Check connection retries manually. CSV import does not require the connector. The connector is not installed automatically.
4. In the CRM's offer grid, Export All to CSV. Import that original file in PROJECT NEXUS. Review the candidate list. The exact exported columns used are ID, Job Offer Number, Candidate En Name and Contract Status. Code 0 (pending) is selected initially; 1 (rejected) and other/unknown values require deliberate selection.
5. Use **Test first selected PDF** for the initial end-to-end check; review the one-item queue and press **Start PDF export** in the local extension tab. After verifying the PDF, choose **Export remaining selected PDFs**. Already-confirmed rows are skipped during the same Workspace session, avoiding a duplicate pilot. Keep both tabs and your CRM session open. Do not manually download other CRM documents during the run.
6. View the PDFs in your browser Downloads folder under `PROJECT NEXUS`. They are named `JO-number - Candidate Name.pdf`, with safe Windows filenames; existing files are not overwritten. Review the original official PDF before commencing a large batch.
7. Review each row's status in the Workspace. A cancelled or failed item may have triggered an unconfirmed native browser download; inspect Downloads before retrying. If browser settings require a download-location prompt or block the CRM popup, follow your organization's approved browser configuration, not a bypass.

## Boundaries

- Max 500 offer rows / 5 MB CSV per batch. Only the required record identifiers, offer numbers, English names and contract-status codes are passed in memory to the local extension. No CSV, PDF, password, cookie, signing token, applicant records or credentials are uploaded to Firebase/Supabase or any other service.
- The explicitly installed Manifest V3 connector accepts messages only from the two existing production workspace origins and workspace paths. It requires a separate local confirmation, has no storage/cookie permission and uses a single serial job. Its host access is limited to the existing CRM host; code further checks the exact ports and paths. Browser permission declarations permit the UI automation and local downloads; browser-extension administration remains subject to company IT policy.
- Records must match the validated GUID, title/offer number and current English name. The popup must originate from the newly opened record, identify the same record and expected entity, and expose the observed template controls. The connector checks exact signed popup URL correlation using browser download metadata, PDF type/filename evidence and complete browser download status. It does not bypass CRM authentication, certificates or browser policies.
- If CRM access expires, the record/name differs, CRM controls change, a signed popup cannot be identified, download metadata is insufficient, the user cancels or the Workspace disconnects, the serial batch stops rather than proceeding or guessing. A native request already started can still finish; it is never deleted automatically. Completed downloads are local user files. Browser download metadata is not a cryptographic or document-content validation.
- Live CRM discovery verified the structure and selectors of existing record and System Documents pages, but not a native PDF file download from this new connector. The test suite uses synthetic records and mocked browser extension events; an authenticated one-record UAT is required before production batch use. The connector's ability to correlate native CRM download metadata must be confirmed in that UAT. It is not an official third-party CRM API or guaranteed compatible with future CRM releases.

## Development

Source: `public/js/project-nexus-core.js`, `public/js/project-nexus.js`, `public/css/project-nexus.css`, `public/nexus/connector/`. The public key in manifest.json is solely for stable unpacked extension identity; no private signing key is kept. On core changes, copy to connector/core.js and regenerate the deterministic ZIP with `python scripts/package-project-nexus.py`. ZIP ships with hosting and is not a browser-store package. An installed copy must be updated manually if the connector changes.

Tests: `tests/project-nexus.test.js`, `tests/project-nexus-runner.test.js`, `tests/project-nexus-browser.cjs`. Never use actual applicant data or signed URLs in tests, commits or CI.
