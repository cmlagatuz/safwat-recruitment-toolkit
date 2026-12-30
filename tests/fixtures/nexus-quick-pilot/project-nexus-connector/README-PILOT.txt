PROJECT NEXUS — QUICK EXPORT PILOT (single PDF only)
The official PDF request code is unchanged from the confirmed direct pilot.
This is not the production batch release.

QUICK path: no toolbar designation needed.
- Open Print Templates for the selected CRM offer so its fresh System
  Documents page is already open (leave it open; do not click Download).
- In Workspace select the same offer and click Test first selected PDF
  within five minutes. The pilot locates exactly one matching native link
  and saves the official PDF. It never opens or navigates a tab.
- Final message explicitly says QUICK pilot PDF saved.

AUTO path: the next test for eliminating the manual Print Templates step.
- Once, designate an idle signed-in CRM main.aspx tab in the same Edge
  window as Workspace (do not use any unsaved form); click the extension
  until AUTO appears. Return to Workspace and select one offer. Click
  Test first selected PDF. No separate System Documents page is needed.
- The pilot reuses the existing tab without activating it, verifies the
  record and invokes the native ribbon anchor once. The temporary hooks
  cover accessible same-origin CRM frames and are removed after the test.
  It returns the existing tab to its starting URL if safe.
- AUTO always requires a new signed link, never falls back to an open old
  one. On success, final message says AUTO pilot PDF saved. On failure,
  report the detailed native-link error. Batch is still disabled.
