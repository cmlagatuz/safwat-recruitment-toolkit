# R-05 portable Visa View, column order and upload progress — 2026-12-20

## Problem and correction
- The detailed client HTML previously embedded data-URI PDFs inside a `<details><object type="application/pdf">` viewer, causing `PDF preview unsupported in this browser` in some Edge/Chrome/Firefox/Safari configurations and an oversized expanding dropdown.
- New exports render authorized, explicitly linked private visa PDFs to JPEG page images **before** the report is downloaded. HTML contains images and CSS-only direct **View** links to an accessible, closable overlay; no PDF plugin, login, network connection, iframe, or remote PDF is needed by a recipient. R-05 live Visa View also renders PDF pages to a scrollable canvas-derived image viewer, with an authenticated link to download the original PDF.
- The report is an **offline snapshot**, not a live external portal. Anyone receiving it can view its embedded visa pages. Verify client scope and recipient authorization before sharing. Existing restricted candidate/visa joins are unchanged.
- PDF rasterization uses pinned, patched Apache-2.0 PDF.js **6.5.438** on the staff browser. The library script may be fetched from a CDN when preparing the report, but source PDF bytes are not sent to the CDN. The downloaded HTML uses zero external scripts and contains no Storage URLs, JWTs, auth credentials, or SDK calls. Original PDF objects and signatures remain unchanged in Supabase.
- Limit 15 MB per uploaded visa, 30 preview pages per visa, combined source PDFs at most 45 MB, and embedded images at most approximately 45 MB. When processing is unavailable or the limit is exceeded, the report shows **Not available in this copy**, never a misleading View link.

## Requested R-05 table order
Nationality immediately before Position; MOFA Application Number immediately after Police Clearance; SVP/QVP before Biometrics; Visa Category added. Visa issued remains green. Biometrics now receives Completed/Ongoing/Pending colored capsules in the live and detailed portable view.

## Measured upload progress
- Standard Supabase Storage SDK upload does not expose upload byte events. An authenticated, private Storage REST upload uses `XMLHttpRequest.upload.progress` with the existing publishable project key and verified employee session JWT. No service-role key, public bucket, signed public URL, RLS change or paid feature was introduced.
- The bar starts at 0; the first 95% is based strictly on bytes transferred, then 97% represents the actual verified database-linking phase, and 100% appears only after the RLS-authorized version-checked save confirms success. There is no timer-based fabricated percentage. A failed upload never reaches 100. An SDK fallback for non-XHR runtimes remains indeterminate rather than inventing progress.
- UI leaves 100 visible briefly before clearing; the global notice includes the same numeric stage.

## Verification gates
- `npm run check`, `TZ=Asia/Riyadh npm test`, isolated browser tests including `tests/r05-portable-browser.cjs`, full Supabase Chromium workflow and Firebase emulator.
- GitHub `main` deployment must pass its Firebase source-immutability guard, publish Hosting, compare live workspace HTML, then compare live R-05 backend, renderer, client-documentation core, and CSS byte-for-byte.
- Synthetic PDF/image previews only in tests; no real applicant records or documents in GitHub.
- All work remains within existing $0 Supabase Free, Firebase Hosting, GitHub Actions and free PDF.js library capacity.
