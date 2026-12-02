# Synthetic redesign acceptance screenshots

Captured in Chromium with invented people, clients and documents. These are not production records. Before captures use main `13ab07c7c6937cff10a3cfdec19d08a7a301a01f`; after captures use this pull request. The same in-memory Firebase fixture loads the real production script/style order, and external network access is blocked. External fonts use the system fallback.

| View | Before | After |
| --- | --- | --- |
| Sign in, desktop | [Before](before-signin-desktop.png) | [After](after-signin-desktop.png) |
| Sign in, mobile | [Before](before-signin-mobile.png) | [After](after-signin-mobile.png) |
| Overview, desktop | [Before](before-overview-desktop.png) | [After](after-overview-desktop.png) |
| Overview, mobile | [Before](before-overview-mobile.png) | [After](after-overview-mobile.png) |

## Connected workspaces

| View | Desktop | Mobile |
| --- | --- | --- |
| Recruitment Pipeline | [Table and controls](after-pipeline-desktop.png) | [Mobile filters](after-pipeline-mobile.png) |
| Visa inventory | [Inventory](after-visa-desktop.png) | [Mobile inventory](after-visa-mobile.png) |
| PROJECT D | [Executive overview](after-executive-desktop.png) | [Mobile executive view](after-executive-mobile.png) |

- [Candidate inspector](after-candidate-detail.png)
- [Operations](after-operations-desktop.png)
- [CLAIRE](after-claire-desktop.png)
- [Offer creation workspace](after-offer-desktop.png)
- [Actual merged DOCX text review](after-offer-merged-text.png) — populated by the dedicated document-engine fixture; Word layout is verified in the generated DOCX.
- [PDF signing workspace](after-signing-desktop.png)

Reproduce the full-script captures with `SAFWAT_SCREENSHOT_DIR=/tmp/safwat-captures TZ=Asia/Riyadh node tests/full-app-browser.cjs`. For before captures, also set `SAFWAT_SOURCE_ROOT` to a checkout of the baseline revision and `SAFWAT_CAPTURE_BASELINE=1`. The baseline mode captures only existing sign-in/overview behavior; it is never enabled by CI acceptance.

See [REDESIGN.md](../../REDESIGN.md) for methods, definitions, coverage and limits. A screenshot does not establish production deployment or real Firebase authorization.
