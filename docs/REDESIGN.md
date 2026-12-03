# Enterprise workspace redesign

Implementation and acceptance record, 3 December 2026 (Asia/Riyadh), [PR #4](https://github.com/cmlagatuz/safwat-recruitment-toolkit/pull/4).

## Purpose and release route

This completes the existing `enhancement/enterprise-workspace-redesign` work on the Firebase-hosted Safwat Recruitment Toolkit. The inherited branch had an unfinished document-workspace reference that failed the asset check. This change supplies that module and completes the connected recruitment, reporting, document and administration experience.

The application remains a static, classic-script application served from `public/`. Its Firebase project, Authentication, database paths, record schemas, record IDs, existing approval process and revision-checked save coordinator remain in place. No production account or recruitment data is used in tests. No RTDB rules change is part of this release.

Production is released only by the existing **Toolkit checks and Firebase Hosting release** workflow after the merged `main` revision passes static/unit, rules-emulator and Chromium gates. A source change or screenshot alone is not deployment evidence. The final pull request and workflow run are the release record.

## Design direction and attribution

The direction is a recruitment control room: disciplined, precise and composed, with the density of a personnel register. The identity comes from real recruitment stages, visa deadlines, client delivery and record milestones. It does not depend on ornamental charts or simulated activity.

The review applied the nine-pass **Unslop** methodology by **Damir Sokolovsky (@heydamir)**, licensed **CC BY 4.0**. The method and its spacing, color, icons, copy, typography, layout, detail, visualization, motion and RTL guidance were read before implementation. The implementation adapts that methodology to this existing application; it is not an installed dependency or copied replacement application.

- Method: [Unslop](https://github.com/heydamir/unslop)
- Instructions: [skills/unslop/SKILL.md](https://github.com/heydamir/unslop/blob/main/skills/unslop/SKILL.md)
- License: [Creative Commons Attribution 4.0](https://creativecommons.org/licenses/by/4.0/)

| Pass | Applied decision |
| --- | --- |
| Spacing | Shared control rhythm, readable table padding, compact/comfortable density, consistent panel insets and bounded mobile overlays |
| Color | Graphite by default, Midnight and Light retained; muted surfaces, restrained focus accent, semantic warning/error/success states |
| Icons | One small line-icon system on the actual navigation controls; text remains visible or available as the accessible name |
| Copy | Direct task labels, actual scope and metric definitions, honest save state, explanatory empty and unsupported-browser states |
| Typography | IBM Plex Sans with Arabic support and system fallbacks; restrained headings, tabular values and less uppercase chrome |
| Layout | Persistent sidebar on desktop, compact rail, keyboard-contained mobile drawer, task toolbar, tables and split document workspaces |
| Details | Focus rings, current-navigation semantics, selection feedback, passport privacy, modal cleanup and session boundaries |
| Visualizations | Clickable current-stage distribution, client register and scoped executive breakdowns linked to their actual records |
| Motion | Brief state transitions, no decorative CLAIRE animation, explicit reduced-motion support |

Graphite and Midnight use light primary buttons with dark text; Light uses dark primary buttons with light text. Explicit final selectors resolve legacy dark-theme overrides, including the sign-in button. Navigation remains quiet, including the destructive-file module's navigation item; its actual destructive action retains its confirmation workflow.

## Workspace behavior

### Overview and navigation

The overview reports loaded candidate and visa records, with the Riyadh date and a snapshot/refresh explanation. Active candidates, unused visa slots, deployed candidates and overdue follow-ups open matching records. Stage bars and client links apply a visible session-only scope to the existing Pipeline or Visa Report. Priority rows state the recorded deadline or age that caused the alert.

The shell preserves the existing tool IDs and buttons. Recruitment, reports, documents, file utilities and administration have coherent groups. PROJECT D, CLAIRE and administration links invoke their existing controls; they do not assign permissions. The sidebar, compact rail, mobile drawer, Escape handling and focus restoration are covered by browser acceptance. The bottom account strip remains available, with its actual height accounted for in page and CLAIRE positioning.

Global search includes tools and authorized candidate/visa results. Record results are limited to a manageable set and exclude passport matching. Search terms and derived results stay in memory and clear when access ends. Tool visibility and authorization are rechecked when an action is used.

### Recruitment Pipeline and Visa Report

The Pipeline keeps its real table, native filters, selection, bulk workflows and exports. Candidate and visa tables and their CSV actions appear immediately after the metric row, before retained supporting charts. New table controls provide density, column visibility, session-only passport visibility and sorting of displayed rows without discarding selections. A stage board is an alternate view of the same filtered records. Each stage shows a bounded set of cards with a route back to all matching table records.

Record links open a read-only inspector with linked records, recorded milestone dates and permitted edit entry points. Candidate editing uses the actual current legacy editor, including the later override; it does not bypass that editor with an older form. Salary fields are shown only to verified editors/administrators. A live downgrade removes privileged actions. Passport values are hidden by default and reset when the session ends.

The milestone rail uses existing fields such as `dateOfferSent`, `dateOfferSigned`, `dateMedicalOutset`, `dateMedicalResult`, `dateSvpOutset`, `dateSvpResult`, `dateBioOutset`, `dateBioResult`, `dateArrivalKsa`, `dateArrivedAccommodation` and `dateWorkStarted`. Missing events are not invented. The rail describes recorded milestones, not a reconstructed audit history.

Visa views preserve allocation, candidate links, expiry reporting, inspection, editing and exports. Qiwa deadlines and candidate-entry deadlines keep their separate meanings. New scopes compose with the real filter functions so the existing table and export path receive the same scoped records.

### Operations and PROJECT D

Operations remains read-only and uses the existing core definitions: current records, selectable follow-up age and deadline horizon, record details, client summaries, CSV and print. No overview or reporting visualization writes to the database.

PROJECT D adds current-record breakdowns by recorded stage, nationality, agency and profession, plus a sortable client register and paginated record inspection. Its selected candidate cohort follows the existing period/filter controls through a read-only scope bridge. Follow-ups over 60 days and Qiwa alerts within 30 days remain all-date exceptions under applicable filters, and the interface and exports explicitly say so. These are intentionally different from Operations' configurable thresholds.

Deployment share means deployed/started candidates divided by selected candidates. It is not job-order fulfillment. Future work-start dates do not count as completed. No historical trend, vacancy target or arbitrary green/amber/red client health score is manufactured from the present snapshot. The older arbitrary health panels are suppressed, and actual scope and definitions remain visible.

Client pages show 25 rows, distribution pages 12 groups and record dialogs 50 rows; exports include the complete matching result. Arabic, CSV formula neutralization, same-size data updates and future-date exclusions have explicit coverage.

### Documents and file utilities

F-01 is a split workspace for the existing DOCX template and CSV flow. It previews the selected record's actual Docxtemplater-merged text, including Arabic fields and explicit template page breaks, with zoom and record navigation. This is a text review, not an exact Microsoft Word layout renderer. Generated DOCX files and the existing ZIP naming/export behavior remain the authority for final document layout.

F-10 presents the existing locally generated PDF Blob preview beside placement controls, with page and zoom choices. The owner-approved defaults remain unchanged: signature left/top/width/height **38/68/21/8%** and stamp **40/74/28/4.6%**. A single PDF exports directly and batches export a ZIP; all output filenames retain `_approved`. Preview state is invalidated when inputs change. These are visible image marks, not certificate-backed digital signatures.

F-02–F-09 retain their original file engines and permissions while adding concise task guidance and clear browser capability states. Folder access still depends on the browser's File System Access support and the user's picker approval. Word cleanup keeps its typed destructive confirmation; PDF merge explicitly confirms deleting input files when that option is enabled. No new remote conversion service is introduced.

Selected document files, previews, filenames, file-system handles and derived document content clear on sign-out. Async template/CSV/ZIP completion checks the original session and input revision, preventing an old task from restoring a preview or downloading output after a new session begins.

### CLAIRE and account gates

CLAIRE has a quiet text control and readable conversation, status, findings and activity views. The workspace save indicator reads actual save state and revision feedback. A completed request is not labeled a confirmed saved revision prematurely.

Chat history, local indexes, action closures, last-query plans, findings and undo records are cleared across access loss. Public query paths, deferred replies, save/undo callbacks and speech callbacks check their session. Query history is no longer written to session storage, and the old chat key is removed even when chat is disabled. Caller-supplied context cannot promote a viewer for a kernel action.

The existing optional external AI integration is not newly enabled. It defaults off, including when browser storage is unavailable; direct AI calls also respect that setting and current authorization. Existing explicit opt-in controls remain. The test suite uses an in-memory model double and performs no external model request. The pre-existing offline database cache/backups are separate, retained features; this work does not claim to remove all legacy browser persistence.

The account gates retain sign-in, registration, email verification, waiting for approval, rejection, disabled access, loading, error and retry behavior. Full-script acceptance exposed an existing missing `EntRbac` initializer: the authoritative gate now creates the shared role adapter, clears it on reset and fills it only from the server-confirmed record. This fixes permitted editing/approval visibility without adding a grant or changing a real account. The isolated auth fixture no longer creates that adapter artificially.

## Code boundaries

| File | Responsibility |
| --- | --- |
| `appearance.css`, `workspace.css`, `workspace.js` | Appearance, shell, overview, scopes, board, table controls, search and inspectors |
| `enterprise-finish.css`, `interface-polish.js` | Shared final presentation, existing-control decoration, keyboard/dialog integration and presentation cleanup |
| `executive-workspace.css/js` | Read-only executive distributions, client register and record inspection |
| `document-workspace.css/js` | Local document review, utility guidance and session cleanup around the retained engines |
| Legacy `004` | Cancellation/session boundaries for existing F-01 file reads and exports |
| Legacy `015` | Initialize the authoritative shared role adapter; preserve account requests through shared approval renders and clear them on downgrade |
| Legacy `070` | Preserve candidate stages, wait for confirmed saves and scope editor outcomes to the current form, authorization and database |
| Legacy `073/075/078` | Remove arbitrary status decoration, expose read-only scope, fix current/empty data precedence and clear derived executive state |
| Legacy `098/100/101/102` | Session boundaries for CLAIRE UI, actions, queries, cached results and callbacks |
| Legacy `103` | Update raw Chart.js option objects during theme changes, avoiding recursive resolved-option proxies |

All 103 legacy script entries and 67 legacy stylesheet entries remain in their original relative order. Intentional legacy changes are reviewed and reflected in `asset-manifest.json`; the structural guard remains enabled. There is no framework migration, runtime package installation or alternate deployment platform. The existing branch's Vercel Git-preview opt-out remains in place.

## Acceptance and evidence

The browser acceptance fixtures contain only invented people, clients, document contents and files. External requests are blocked. The full-app fixture serves the unmodified production HTML, all application scripts/styles in production order, local builds of the existing vendor libraries and an in-memory Firebase double. It exercises the real auth entry point and loader; it is not a connection to production Firebase.

Required local/CI checks:

```sh
npm run check
TZ=Asia/Riyadh npm test
tests/rules/node_modules/.bin/firebase emulators:exec \
  --project demo-safwat-security --only database 'npm --prefix tests/rules test'
```

In an environment whose Firebase Node WebSocket transport intercepts localhost with `HTTP_PROXY`, use `env -u HTTP_PROXY -u http_proxy npm --prefix tests/rules test` only for that emulator child command. `NO_PROXY` alone does not affect that transport. This environment adjustment produced **20/20 passing rules tests** without changing rules or assertions.

CI runs the existing smoke, CEO, auth and PDF-signing suites, plus dedicated workspace, executive, document, session-privacy, CLAIRE-engine, CLAIRE-kernel and full-app acceptance. The integrated layout matrix covers **1440, 1280, 1024, 768 and 390 px** in **Graphite, Midnight and Light**, across Overview, Pipeline, Visa Report, Operations, F-01, F-10 and Guide: **105 actual navigation states** without horizontal page overflow. PROJECT D has its own 15-state matrix. Tests cover click-through behavior, role limits, actual local document engines, downloads, keyboard access, data scope and session/race cleanup rather than visual snapshots alone.

Final local acceptance: **114 application JavaScript files parsed; all referenced local assets present; 31/31 unit/structure tests; 20/20 emulator tests; all 11 Chromium suites passed**. The full-script run recorded zero uncaught page errors, zero console warnings and zero unexpected external dependency requests. In addition to sign-out/downgrade, it verifies that an ordinary authorized CLAIRE action persists successfully and keeps its undo entry when the existing realtime loader echoes that write as a new local database object.

The screenshot evidence is in [redesign/screenshots](redesign/screenshots). Before captures use main revision `13ab07c7c6937cff10a3cfdec19d08a7a301a01f` with the same synthetic fixture. After captures use the redesigned application. System font fallback is used in isolated captures because external font requests are blocked. Screenshots document appearance, not live production records or security certification.

## Candidate edit round trip (follow-up)

Staff work this loop many times a day: find a candidate in a filtered list, inspect, edit, save and continue from the same place. The follow-up integrates the supplied M365 review patch against `ff769fd`, then closes additional races found during integration. It keeps the existing editor (`070`), its duplicate guard and the revision-checked coordinator.

- **Stage integrity.** The v3.3.0 editor offered a fixed stage list, so records in stages such as `FOR VISA`, custom stages or case variants opened with a blank stage and were saved as blank. The editor now offers the fixed list, the application's seed and custom stages and the record's exact stored value. An unrelated edit also preserves blank, whitespace, null and absent stage values; it does not silently assign a default or repair historical records.
- **Truthful save.** Save is disabled while its request is pending, including when the same candidate is reopened. Only the coordinator's explicit `true` confirms success. A resolved `false`, missing confirmation, rejection or `SAVE_CONFLICT` leaves the entries available and explains the outcome. The real conflict regression compares the entire backend envelope with the other user's newer revision to verify that it remains unchanged.
- **Draft and session boundaries.** Each form opening and save request has its own identity. Completing an earlier request cannot close a reopened form or discard entries typed while the request was pending. Overlapping saves for different candidates remain isolated. Opaque context tokens invalidate on access loss, role/identity changes and unrelated database replacements; a registered realtime echo of the same submitted snapshot preserves normal success handling. Queued announcements, row markers, focus and scroll callbacks recheck that context before changing the interface.
- **Return to place.** After Save, Cancel or Escape, the same filters remain, page and list scroll positions are restored (only clamped when the list became shorter), and focus returns to the edited row. A record that no longer matches the filter is announced and focus moves to the workspace heading. The row is marked *Saved*, *Saving…* or the failure reason in text. Opening another editor, changing navigation or interacting with the list cancels stale restoration so it cannot steal focus or undo the staff member's next action.
- **Initial focus.** Opening the editor normally focuses Name. If staff select a different field before that queued callback runs, their chosen field keeps focus. A controlled-frame regression separates field selection from text insertion to verify that late autofocus cannot send a phone edit into Name; it also checks ordinary initial focus and a second editor opened before an old return callback finishes.
- **Presentation.** The inspector shows stage, client and ID under the title with *Edit candidate* in view. Times are shown in Riyadh time, and SAR amounts with separators (stored values unchanged). The editor uses the shared surfaces and type in all three themes, has dialog semantics, Escape and focus containment, a sticky action bar and a full-screen mobile layout. The duplicated Position field is hidden (both inputs remain and stay synchronized).
- **Stable scrolling and theme switching.** The legacy sticky strip compacted from approximately 622px to 304px at 390px width. Browser scroll anchoring repeatedly moved the page back across its sticky threshold. Follow-up CI also exposed the same loop on desktop: a native Edit button moved every frame as the page alternated between 294px and 408px and the strip between 73px and 167px. Disabling anchoring within the Pipeline panel at every width stops that oscillation while preserving compaction and native pointer entry. The strip surface and compact KPI labels use the current theme, overriding a cached inline background that made Light unreadable after switching from Graphite. Long KPI labels wrap within their own cells instead of painting across the adjacent count.

The four candidate suites share `tests/helpers/candidate-fixture.cjs`. They load the actual production HTML, scripts and styles in order, real local vendor packages and the existing synthetic Auth/RTDB double. A missing vendor fails before browser launch; external requests remain blocked. There are no startup retries or assertion retries.

Initial integration acceptance on 3 December 2026 passed **114 application scripts, 31/31 unit/structure tests, 20/20 Firebase emulator tests and all 15 Chromium suites**, using Playwright 1.56.1 and Chromium Headless 141.0.7390.37 (build 1194). It includes the actual PDF/DOCX document engines, full-app 105-state matrix, six candidate theme/viewport combinations and the focused session regressions. The subsequent release gates exposed initial-layout measurement races, the desktop anchoring loop and a delayed initial-focus callback that could redirect a field edit; their reproductions and corrections are recorded in [PR #7](https://github.com/cmlagatuz/safwat-recruitment-toolkit/pull/7). GitHub checks and the resulting Hosting/live-asset verification remain separate release evidence.

| Regression | Coverage |
| --- | --- |
| `candidate-roundtrip-browser.cjs` | Real persisted stage edits and revision conflict; duplicate submit, false/rejected saves, pointer/keyboard filtered-list journey, Cancel/Escape/reopen, filter exit and sign-out |
| `candidate-save-session-browser.cjs` | Empty/custom/case/Arabic stage values, explicit success, overlapping requests, same-record reopen, in-flight drafts, same-UID reauthentication, real role downgrade/restoration and database replacement |
| `candidate-workspace-session-browser.cjs` | Deterministic queued-callback cases: access loss/restore, UID/role/database changes, newer editors, deliberate field/list interaction and ordinary initial focus; no stale announcements, markers, scrolling or redirected text entry |
| `candidate-mobile-browser.cjs` | Graphite/Midnight/Light at 390px and 1440px: sticky thresholds at both widths, native desktop Edit, nested table clicks, current-theme KPI contrast, mobile control access, visible keyboard focus, Tab wrapping and Escape return |

Against unchanged `ff769fd`, the stage regression fails because `FOR VISA` opens as an empty selection, and the mobile regression fails on the original oscillation (approximately 162px ↔ 501px). The queued-callback regression failed against the supplied, unhardened patch on post-sign-out scrolling. The mobile label-containment assertion also failed before the wrapping correction. With the previous `f4d71c2` workspace script, the controlled initial-focus regression leaves Phone empty and appends `0533333333` to Name instead; ordinary untouched Name autofocus still passes. These negative controls establish that the tests detect the defects they cover. The original full-app 105-state matrix and the actual PDF/DOCX document suites remain required release gates.

Existing historical blank stages are not repaired by this release. Add-candidate, bulk-edit and visa-editor save notifications remain a separate follow-up. No production records, accounts, RTDB rules, F-10 placement defaults, classic-script order or existing redesign screenshot files are changed.

Selected synthetic acceptance captures are in [redesign/candidate-roundtrip](redesign/candidate-roundtrip):

| Capture | What to review |
| --- | --- |
| [Light mobile Pipeline](redesign/candidate-roundtrip/after-candidate-pipeline-light-mobile.png) | Current theme surface, contained KPI labels and directly operable list |
| [Graphite mobile editor](redesign/candidate-roundtrip/after-candidate-editor-graphite-mobile.png) | Full-height form, focus indication and reachable Save/Cancel |
| [Light desktop editor](redesign/candidate-roundtrip/after-candidate-editor-light-desktop.png) | Shared typography/surfaces, grouped fields and sticky actions |
| [Midnight desktop inspector](redesign/candidate-roundtrip/after-candidate-inspector-midnight-desktop.png) | Candidate identity, summary and top edit action |

## Practical limits and rollback

Synthetic browser and emulator checks do not establish actual deployed RTDB-rule parity or real email delivery. The separate real-account staging procedure in [SECURITY_ROLLOUT.md](SECURITY_ROLLOUT.md) still governs those claims. Existing browser-specific file access and PDF-viewer behavior also require the staff member's supported browser and picker permissions.

For a release regression, revert the redesign pull request through GitHub and let the same gated `main` workflow republish the previous source. Do not restore only `index.html`, modify Hosting independently or roll back database records for a presentation issue. This release has no data migration to reverse.
