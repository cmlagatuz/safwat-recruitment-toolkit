# PROJECT NEXUS — official CRM PDF batch export (F-14)

## Scope and entry point

In the authenticated SAFWAHR Workspace, open **Documents → PROJECT NEXUS** immediately after F-01 Offer Letter Creation. This $0 tool exports existing official documents; it does not recreate, sign, approve, send, edit or delete offers. It leaves F-01 and F-10 unchanged.

The original CRM grid CSV contains offer data and record identifiers, not signed print URLs. The CRM generates a record-specific signed System Documents URL when Print Templates is invoked. The owner confirmed there is no supported direct-link API or integration documentation available and approved background-only processing with no visible tabs/windows. Nexus never calculates, forges, logs, or reuses the signed link.

## Staff workflow

1. Sign in to CRM normally in the same desktop Edge/Chrome profile as Workspace. Keep one Job Offers Excel Grid open; it may be a separate popup.
2. Download the current v2.2.2 connector ZIP from PROJECT NEXUS. Replace the existing unpacked folder contents and click **Reload** for PROJECT NEXUS at `edge://extensions` or `chrome://extensions`. First installations use **Load unpacked** and the folder with manifest.json only if permitted by company IT. The extension identity and permissions are unchanged.
3. Reconnect Workspace and click **Import from CRM**. The loaded grid is read directly; no Export/diskette click or CSV download is needed. Manual CSV import remains available. Pending offers are selected by default.
4. On a signed-in idle CRM main tab in the same browser window as Workspace, click the extension icon to designate AUTO, then return to Workspace. Optionally click **Test export (no download)** to request and verify the first selected official PDF, discarding test bytes without saving a local file. This verifies CRM retrieval, not the browser's file-save path. **Download sample PDF** explicitly saves one actual PDF if needed. Neither test is mandatory.
5. Click **Export selected offers as ZIP** for 2–110 pending offers. It includes every selected offer, including a tested one. Leave Workspace open and the reserved CRM tab (BUSY) untouched. The final ZIP contains `JO-number - Candidate Name.pdf` entries and saves once all selected PDFs are verified. Actual download confirmation is required before a row says Completed.
6. Transient native-link stalls use bounded automatic recovery. If interrupted by tab activation, closure, movement, sign-in expiry or exhausted recovery, follow the pause message. Verified PDFs remain in local memory for up to 30 minutes while paused. Check Downloads before retrying an interrupted actual save. No partial archive is represented as complete.

## Implementation and boundaries

- The explicitly designated existing inactive CRM tab verifies the exact record GUID, actual Offer No. and English candidate name, and invokes the native ribbon action to obtain its fresh authentic System Documents URL. The extension checks the original record and exact native link; it does not derive signing parameters, read cookies, open additional visible export tabs/windows, edit records, or bypass browser/CRM restrictions.
- The signed print page is requested using the existing session by a browser-managed offscreen extension document. Its form must have Job Offer Template selected, Word unchecked, matching action, native submit button, and supported POST form encoding. Submit actual server-supplied form fields once, without fabricated view state. Accept only the verified generated PDF at the exact CRM host/path reached from that form. Verify MIME, start/end markers, and 20 MB per-file bound. Preserve original bytes; PDF content is not recreated or cryptographically validated.
- Only one PDF generation/transfer runs at a time, with at most one next-record native link capture overlapped. Stored ZIP entries avoid redundant whole compressed copies. Max 110 pending offers, 5 MB CSV, 180 MB total PDF bytes per ZIP. CRC32 and UTF-8 filenames. No partial ZIP on failure; no automatic retries of ambiguous document generation POSTs. An optional readiness check uses exactly the first selected offer and creates no archive or browser download; a sample PDF uses the existing download confirmation path.
- No CSV, PDF, signing token, credential or applicant details are uploaded to Firebase/Supabase or outside CRM. Only needed row metadata and status cross the local Workspace–extension bridge. The extension does not persist the documents. Cancellation, Workspace disconnect and expiry terminate the job; an already-started CRM request or actual file save may still finish. Existing downloads are never overwritten.

## Development

Source: `public/js/project-nexus-core.js`, `public/js/project-nexus.js`, `public/css/project-nexus.css`, `public/nexus/connector/`. The manifest public key is solely for stable unpacked extension identity. On core changes copy to connector/core.js and regenerate the deterministic package with `python scripts/package-project-nexus.py`. Download via GitHub-first Firebase Hosting CI. Installed extension requires manual reload.

Tests: `tests/project-nexus.test.js`, `tests/project-nexus-runner.test.js` (110-entry CRC/archive), `tests/project-nexus-browser.cjs` (Workspace and direct signed form) and `tests/project-nexus-extension-browser.cjs` (actual unpacked extension, local synthetic HTTPS CRM, one pilot plus full ZIP with zero new visible tabs). Never use actual CRM candidate data, signed URLs or credentials in tests or CI.
