/* Scope bridge + real PROJECT D modules in Chromium. Synthetic data; all network blocked. */
const { chromium } = require('playwright');
const fs = require('node:fs');
const assert = require('node:assert/strict');

(async () => {
  const browser = await chromium.launch({ headless: true, ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}) });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    await page.route('**/*', route => route.abort());
    const errors = []; page.on('pageerror', error => errors.push(error.message));
    const drillFields = ['exDrillHeads', 'exDrillRows', 'exDrillTitle', 'exDrillScope', 'exDrillStatus'];
    async function assertClosedInspection(trigger) {
      // Native close removes the open state and restores focus before its queued
      // close event runs. Wait for the production handler's actual data purge.
      await page.waitForFunction(ids => {
        const dialog = document.getElementById('executiveRecordDialog');
        return dialog && !dialog.open && ids.every(id => document.getElementById(id)?.textContent === '');
      }, drillFields, { timeout: 3000 });
      assert.equal(await page.locator('#executiveRecordDialog').evaluate(dialog => dialog.open), false);
      assert.equal(await page.locator('#exDrillRows').innerText(), '', 'Closed record inspection clears sensitive DOM');
      assert.deepEqual(await page.evaluate(ids => ids.map(id => document.getElementById(id).textContent), drillFields), ['', '', '', '', ''], 'Closed inspection clears rows, headings, title, scope and status');
      if (trigger) assert.equal(await trigger.evaluate(node => node === document.activeElement), true, 'Return keyboard focus to the group');
    }
    const source = fs.readFileSync('public/index.html', 'utf8');
    await page.setContent(source.replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, ''));
    for (const [, href] of source.matchAll(/<link[^>]*href="(\/css\/[^"?]+)(?:\?[^\"]*)?"/g)) await page.addStyleTag({ path: 'public' + href });
    if (!source.includes('/css/executive-workspace.css')) await page.addStyleTag({ path: 'public/css/executive-workspace.css' });
    await page.addScriptTag({ path: 'public/js/toolkit-core.js' });
    await page.addScriptTag({ path: 'public/js/appearance.js' });
    await page.evaluate(() => {
      document.getElementById('entAuthGate').classList.remove('open');
      document.getElementById('ceoDashOv').classList.add('open');
      document.getElementById('ceoDashBody').innerHTML = '<div class="ceo-tile" data-proj="OTHER">Independent detailed reports</div>';
      const today = SafwatCore.today();
      window.DB = { recruitmentCases: [
        { id: 'C-OLD', client: 'Client Alpha', stage: 'MEDICAL', name: 'Synthetic follow-up', updatedAt: '2020-01-01', nationality: 'Philippines' },
        { id: 'C-FUTURE', client: 'client alpha', stage: '<img src=x onerror=alert(1)>', name: 'Synthetic future', dateWorkStarted: '2999-01-01', updatedAt: today, agency: 'Agency A' },
        { id: 'C-DEPLOYED', client: 'Client Beta', stage: 'DEPLOYED', name: 'Synthetic deployed', dateWorkStarted: '2020-01-01' },
        { id: 'C-CLOSED', client: 'Client Beta', stage: 'UNRESPONSIVE', name: 'Synthetic closed', updatedAt: today },
        { id: 'C-ARABIC', client: '=SUM(1,1)', stage: 'مراجعة خاصة', name: 'مرشح تجريبي', updatedAt: today, nationality: 'Egypt' },
        { id: 'C-UNSPECIFIED', client: '', stage: '', name: 'Synthetic unspecified', updatedAt: today },
        { id: 'C-TODAY', client: 'Client Alpha', stage: 'VISA ISSUED', name: 'Synthetic work start', dateWorkStarted: today, updatedAt: today, position: 'Coordinator' }
      ], visaRecords: [
        { id: 'V-TODAY', client: 'Client Alpha', statusVisa: 'ALLOCATED', expirationDate: today },
        { id: 'V-EXPIRED', client: 'Client Beta', statusVisa: 'UNUSED', expirationDate: '2020-01-01' },
        { id: 'V-USED', client: 'Client Beta', statusVisa: 'USED', expirationDate: '2020-01-01' },
        { id: 'V-FUTURE', client: 'Client Beta', statusVisa: 'UNUSED', expirationDate: '2999-01-01' },
        { id: 'V-INVALID', client: 'Client Alpha', statusVisa: 'ALLOCATED', expirationDate: '2026-99-99' }
      ] };
      window.beforeExecutive = JSON.stringify(DB);
    });
    await page.addScriptTag({ path: 'public/js/legacy/075-ceoexecutivelayerv371.js' });
    await page.addScriptTag({ path: 'public/js/executive-workspace.js' });
    assert.equal(await page.locator('#executiveWorkspace').count(), 0, 'No analysis before the authoritative approved-session marker');
    await page.evaluate(() => document.body.classList.add('ent-authenticated'));
    await page.waitForSelector('#executiveWorkspace .ex-bar-row');
    assert.match(await page.locator('.ex-brief').innerText(), /7 candidate records/);
    assert.equal(await page.locator('#executiveWorkspace img').count(), 0);
    assert.match(await page.locator('.ex-bars').innerText(), /مراجعة خاصة/);
    assert.match(await page.locator('.ex-bars').innerText(), /\(Unspecified\)/);
    const clientRow = name => page.locator('.ex-clients tbody tr').filter({ has: page.locator('.ex-client-name', { hasText: name }) });
    assert.deepEqual(await clientRow('Client Alpha').locator('td').allTextContents(), ['1', '3', '2', '1', '33.3%', '1', '1']);
    assert.equal(await clientRow('Client Beta').locator('td').last().innerText(), '1', 'Used, invalid and far-future visas are excluded from Qiwa alerts');
    await page.locator('[data-ex-sort="name"]').click();
    assert.equal(await page.locator('[data-ex-sort="name"]').locator('..').getAttribute('aria-sort'), 'ascending');
    await page.locator('[data-ex-sort="name"]').click();
    assert.equal(await page.locator('[data-ex-sort="name"]').locator('..').getAttribute('aria-sort'), 'descending');
    const maliciousGroup = page.locator('.ex-bar-row').filter({ hasText: '<img src=x onerror=alert(1)>' });
    await maliciousGroup.focus(); await page.keyboard.press('Enter');
    assert.equal(await page.locator('#executiveRecordDialog').evaluate(dialog => dialog.open), true);
    assert.match(await page.locator('#exDrillRows').innerText(), /C-FUTURE/);
    assert.equal(await page.locator('#executiveRecordDialog img').count(), 0);
    await page.keyboard.press('Escape');
    await assertClosedInspection(maliciousGroup);
    // Bound the regression to this lifecycle race: each reopen must show real
    // records, and both native Escape and the existing Close button must purge them.
    for (let cycle = 0; cycle < 6; cycle++) {
      await maliciousGroup.click();
      assert.equal(await page.locator('#executiveRecordDialog').evaluate(dialog => dialog.open), true);
      assert.match(await page.locator('#exDrillRows').innerText(), /C-FUTURE/);
      if (cycle % 2 === 0) await page.keyboard.press('Escape');
      else await page.locator('#exDrillClose').click();
      await assertClosedInspection(maliciousGroup);
    }
    await page.locator('#xdToggleFilters').click();
    await page.locator('#xdFilter-client').selectOption('Client Alpha');
    await page.waitForFunction(() => document.querySelector('.ex-brief')?.textContent.includes('3 candidate records'));
    await page.locator('#xdRange [data-r="Y"]').click();
    await page.waitForFunction(() => document.querySelector('.ex-brief')?.textContent.includes('1 candidate records'));
    assert.equal(await clientRow('Client Alpha').locator('td').nth(1).innerText(), '1');
    assert.equal(await clientRow('Client Alpha').locator('[data-ex-kind="followups"]').innerText(), '1', 'Follow-ups retain their documented all-date scope');
    await clientRow('Client Alpha').locator('[data-ex-kind="followups"]').click();
    assert.match(await page.locator('#exDrillScope').innerText(), /All dates/);
    assert.match(await page.locator('#exDrillRows').innerText(), /C-OLD/);
    await page.locator('#exDrillClose').click();
    await assertClosedInspection();
    await page.locator('#xdFocus').click();
    assert.equal(await page.locator('.ceo-tile').isVisible(), false);
    assert.equal(await page.locator('#executiveWorkspace').isVisible(), true, 'New analysis remains available in existing Focus view');
    await page.locator('#exDimension').selectOption('position');
    assert.match(await page.locator('.ex-bars').innerText(), /Coordinator/);
    await page.locator('#xdReset').click();
    await page.waitForFunction(() => document.querySelector('.ex-brief')?.textContent.includes('7 candidate records'));
    await page.locator('#exDimension').selectOption('stage');
    const exported = page.waitForEvent('download'); await page.locator('#exExportClients').click();
    const csv = fs.readFileSync(await (await exported).path(), 'utf8');
    assert.match(csv, /Reporting period,All time/);
    assert.match(csv, /'\=SUM\(1,1\)/, 'Spreadsheet formulas are neutralized');
    assert.match(csv, /Client Alpha,3,2,1,33.3%,1,1/);
    assert.match(csv, /current-record cohort/);
    assert.equal(await page.evaluate(() => JSON.stringify(DB) === beforeExecutive), true, 'Analysis, sorting, exports and inspection never mutate records');
    // Same-length edits are reflected by the existing refresh entry point.
    await page.evaluate(() => { DB.recruitmentCases[0].stage = 'DEPLOYED'; window._entCEOExecRefresh(); });
    await page.waitForFunction(() => document.querySelector('.ex-clients tbody')?.textContent.includes('66.7%'));
    assert.equal(await clientRow('Client Alpha').locator('[data-ex-kind="followups"]').innerText(), '0');
    // Rendering is bounded, while every custom group, client and drill record remains reachable.
    await page.evaluate(() => {
      for (let i = 0; i < 70; i++) DB.recruitmentCases.push({ id: 'P-' + i, client: 'Page Client', stage: 'PAGE STAGE', name: 'Pagination candidate ' + i, updatedAt: SafwatCore.today() });
      for (let i = 0; i < 30; i++) DB.recruitmentCases.push({ id: 'CUSTOM-' + i, client: 'Custom Client ' + i, stage: 'Custom Stage ' + i, name: 'Custom candidate ' + i, updatedAt: SafwatCore.today() });
      window.beforeExecutive = JSON.stringify(DB); window._entCEOExecRefresh();
    });
    await page.waitForFunction(() => document.querySelector('.ex-brief')?.textContent.includes('107 candidate records'));
    assert.equal(await page.locator('.ex-bar-row').count(), 12);
    assert.equal(await page.locator('.ex-clients tbody tr').count(), 25);
    await page.locator('[data-ex-group-page="1"]').click();
    assert.match(await page.locator('.ex-distribution .ex-pagination').innerText(), /Groups 13–24/);
    await page.locator('[data-ex-group-page="-1"]').click();
    await page.locator('.ex-bar-row').filter({ hasText: 'PAGE STAGE' }).click();
    assert.equal(await page.locator('#exDrillRows tr').count(), 50);
    await page.locator('#exDrillNext').click();
    assert.equal(await page.locator('#exDrillRows tr').count(), 20);
    assert.match(await page.locator('#exDrillStatus').innerText(), /51–70 of 70/);
    const allRows = page.waitForEvent('download'); await page.locator('#exDrillExport').click();
    const detailCSV = fs.readFileSync(await (await allRows).path(), 'utf8');
    assert.match(detailCSV, /P-0,/); assert.match(detailCSV, /P-69,/);
    await page.locator('#exDrillClose').click();
    await assertClosedInspection();
    await page.locator('[data-ex-client-page="1"]').click();
    assert.match(await page.locator('#exClientStatus').innerText(), /Clients 26–35 of 35/);
    for (const theme of ['dark', 'black', 'light']) {
      await page.locator('[aria-label="Dashboard color theme"]').selectOption(theme);
      for (const width of [1440, 1280, 1024, 768, 390]) {
        await page.setViewportSize({ width, height: 1000 });
        assert.equal(await page.locator('#executiveWorkspace').evaluate(node => node.scrollWidth <= node.clientWidth + 1), true, theme + ' at ' + width + ' keeps horizontal table scroll contained');
        if ((theme === 'dark' && width === 1440) || (theme === 'black' && width === 390) || (theme === 'light' && width === 1280)) await page.screenshot({ path: '/tmp/safwat-executive-' + theme + '-' + width + '.png' });
      }
    }
    assert.equal(await page.evaluate(() => JSON.stringify(DB) === beforeExecutive), true);
    await page.locator('.ex-bar-row').filter({ hasText: 'PAGE STAGE' }).click();
    await page.evaluate(() => document.body.classList.remove('ent-authenticated'));
    await page.waitForFunction(() => !document.getElementById('executiveWorkspace') && !document.getElementById('executiveRecordDialog'));
    assert.equal(await page.locator('#executiveWorkspace, #executiveRecordDialog').count(), 0, 'Access loss clears derived records and the open inspector');
    assert.deepEqual(errors, []);
    console.log('Executive redesign passed: exact period/filter scope; case-insensitive clients; custom/Arabic stages; honest deployment and Qiwa definitions; sortable client register; repeated Escape/button close-and-reopen with sensitive DOM purge and focus return; local safe CSV; pagination without record loss; same-length refresh; three themes at five widths; read-only records; authorization cleanup.');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
