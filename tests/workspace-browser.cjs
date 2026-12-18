/* Real Chromium, actual app markup/styles and legacy navigation/filter/table handlers.
   The fixture serves synthetic records only and blocks every external request. */
const { chromium } = require('playwright');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const path = require('node:path');
const source = fs.readFileSync('public/index.html', 'utf8');
const html = source.replace(/<!--[\s\S]*?-->/g, '').replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, '');
const legacy = fs.readFileSync('public/js/legacy/005-shared-helpers-for-report-dashboards-r-01-r-02.js', 'utf8');
function between(text, start, end) {
  const a = text.indexOf(start), b = text.indexOf(end, a + start.length);
  assert(a >= 0 && b > a, 'The tested legacy handler boundaries must still exist');
  return text.slice(a, b);
}
(async () => {
  const browser = await chromium.launch({ headless: true, ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}) });
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
    const page = await context.newPage(), errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/*', route => route.request().url() === 'http://safwat.test/' ? route.fulfill({ contentType: 'text/html', body: html }) : route.abort());
    await page.goto('http://safwat.test/');
    for (const [, href] of source.matchAll(/<link[^>]*href="(\/css\/[^"?]+)(?:\?[^"\s]*)?"/g)) await page.addStyleTag({ path: 'public' + href });
    await page.addScriptTag({ path: 'public/js/toolkit-core.js' });
    const navigation = fs.readFileSync('public/js/legacy/004-navigation.js', 'utf8');
    await page.addScriptTag({ content: between(navigation, '/* ---------- navigation', '/* ---------- FSA support') });
    await page.evaluate(() => {
      document.body.classList.add('ent-authenticated', 'ent-is-super-admin');
      document.documentElement.classList.add('ent-super-confirmed');
      document.getElementById('entAuthGate').classList.remove('open');
      const common = { client: 'Synthetic Client A', nationality: 'TEST', recruitmentType: 'LOCAL_TRANSFER', position: 'Synthetic role', updatedAt: '2026-01-01', passport: 'PRIVATE-SYNTHETIC-PASSPORT' };
      window.DB = {
        recruitmentCases: [
          { ...common, id: 'RC-001', name: 'Zayd Synthetic', stage: 'MEDICAL ON PROGRESS', basicSalary: 2000, foodAllowance: 300, totalSalary: 2300, dateOfferSigned: '2026-01-02' },
          { ...common, id: 'RC-002', name: 'Amina Synthetic', stage: 'Deployed', linkedVisaId: 'VR-003' },
          { ...common, id: 'RC-003', name: '<img src=x onerror=alert(1)>', stage: 'CUSTOM REVIEW' },
          { ...common, id: 'RC-004', name: 'Closed Synthetic', stage: 'REJECTED' },
          { ...common, id: 'RC-005', name: 'نور التجربة', stage: '', client: 'Synthetic Client B' },
          ...Array.from({ length: 35 }, (_, i) => ({ ...common, id: 'RC-' + (100 + i), name: 'Review Synthetic ' + String(i).padStart(2, '0'), stage: 'CLIENT CLEARANCE' }))
        ],
        visaRecords: [
          { id: 'VR-001', fullName: 'Visa Synthetic One', client: 'Synthetic Client A', statusVisa: 'UNUSED', expirationDate: '2026-01-03', passport: 'PRIVATE-SYNTHETIC-VISA' },
          { id: 'VR-002', fullName: 'Visa Synthetic Two', client: 'Synthetic Client B', statusVisa: ' unused ', candidateVisaExpiration: '2026-01-04' },
          { id: 'VR-003', fullName: 'Amina Synthetic', client: 'Synthetic Client A', statusVisa: 'USED', linkedRecruitmentCaseId: 'RC-002', arrivalDate: '2026-01-05' },
          { id: 'VR-004', fullName: 'Allocated Synthetic', client: 'Synthetic Client A', statusVisa: 'ALLOCATED' }
        ], meta: { version: 1 }
      };
      window.before = JSON.stringify(window.DB);
      window.EntRbac = { myRecord: { role: 'admin' } };
      window.openCaseForm = id => { window.lastExistingForm = { kind: 'case', id }; };
      window.openVisaForm = id => { window.lastExistingForm = { kind: 'visa', id }; };
      const candidateButton = document.createElement('button'); candidateButton.id = 'entAddCandidateBtn'; candidateButton.textContent = 'Add candidate'; candidateButton.onclick = () => { window.addOpened = true; };
      document.getElementById('pipelineAddBtn').before(candidateButton); document.getElementById('pipelineAddBtn').style.display = 'none';
      document.getElementById('pipelineDashboard').style.display = 'block'; document.getElementById('pipelineNoDbNotice').style.display = 'none';
      document.getElementById('visaDashboard').style.display = 'block'; document.getElementById('visaNoDbNotice').style.display = 'none';
      window.saveStatus = { dbLoaded: true, cloudReady: true, lastWrittenVersion: null, saving: false, queued: false, unsavedChanges: false };
      window.saveCallbacks = [];
      window.CLAIRE = { status: () => window.saveStatus, on: (event, cb) => { if (event === 'saved') window.saveCallbacks.push(cb); }, open: tab => { window.openedClaire = tab; } };
      window.fireSaved = outcome => window.saveCallbacks.forEach(cb => cb({ outcome }));
    });
    await page.addScriptTag({ content: [
      'const esc = SafwatCore.escapeHtml; const RECRUITMENT_TYPE_LABELS = { LOCAL_TRANSFER: "Local Transfer" }; let selectedVisaIds = new Set();',
      between(legacy, 'function stageCategory(stage)', '/* Ordered pipeline milestones'),
      between(legacy, 'function getPipelineFilteredBase(excludeKeys)', 'function populateSelectPreserving('),
      between(legacy, 'function getVisaFilteredBase(excludeKeys)', 'function refreshVisaFilterOptions()'),
      between(legacy, 'let selectedCaseIds = new Set();', "document.getElementById('pipelineBulkDeleteBtn').addEventListener"),
      between(legacy, 'function renderVisaMainTable(rows)', "document.getElementById('visaBulkDeleteBtn').addEventListener"),
      between(legacy, "document.querySelector('#pipelineMainTable tbody').addEventListener('click'", "document.getElementById('pipelineAddBtn').addEventListener"),
      between(legacy, "document.querySelector('#visaMainTable tbody').addEventListener('click'", "document.getElementById('visaAddBtn').addEventListener"),
      'function downloadCsv(name, headers, rows) { window.exported = { name, headers, rows }; }',
      between(legacy, "document.getElementById('pipelineExportBtn').addEventListener", "document.getElementById('pipelinePrintBtn').addEventListener"),
      between(legacy, "document.getElementById('visaExportBtn').addEventListener", "document.getElementById('visaPrintBtn').addEventListener"),
      'window._entFullPipelineRender = () => renderPipelineMainTable(getPipelineFiltered()); window._entFullVisaRender = () => renderVisaMainTable(getVisaFiltered()); _entFullPipelineRender(); _entFullVisaRender();'
    ].join('\n') });
    await page.addScriptTag({ path: 'public/js/operations.js' });
    await page.addScriptTag({ path: 'public/js/appearance.js' });
    await page.addScriptTag({ path: 'public/js/hrms-handover-core.js' });
    await page.addScriptTag({ path: 'public/js/workspace.js' });

    // Counts are normalized, preserve custom/unknown stages, and route to exact
    // filtered records through the legacy render and export getters.
    assert.deepEqual(await page.locator('#wsOverviewMetrics strong').allTextContents(), ['38', '2', '1', '38']);
    assert.equal(await page.locator('#wsStages [data-ws-stage="(Unspecified)"]').count(), 1);
    assert.equal(await page.locator('body').getAttribute('data-appearance'), 'light');
    const hrScreens = process.env.SAFWAT_SCREENSHOT_DIR || '/tmp/safwat-redesign'; fs.mkdirSync(hrScreens, { recursive: true });
    await page.screenshot({path: path.join(hrScreens,'hr-overview-light.png')});
    await page.locator('#wsHandoverNav').click();
    await page.screenshot({path: path.join(hrScreens,'hr-handover-light.png')});
    assert.deepEqual(await page.locator('#wsHandoverMetrics strong').allTextContents(), ['1','1','1','1']);
    await page.locator('#wsHandoverSearch').fill('no match');
    assert.match(await page.locator('#wsHandoverRows').innerText(), /No clients match/);
    await page.locator('#wsHandoverSearch').fill('synthetic');
    await page.locator('#wsHandoverMissing').check();
    await page.locator('#wsHandoverRows button').click();
    assert.deepEqual(await page.evaluate(() => getPipelineFiltered().map(r => r.id)), ['RC-002']);
    await page.locator('#wsPipelineScope button').click();
    await page.locator('[data-tab="home"]').click();

    await page.locator('#wsOverviewMetrics button').filter({ hasText: 'Active candidates' }).click();
    assert.equal(await page.evaluate(() => getPipelineFiltered().length), 38);
    assert.equal(await page.locator('#pipelineMainTable tbody tr').count(), 38);
    await page.locator('#pipelineExportBtn').click();
    assert.equal(await page.evaluate(() => window.exported.rows.length), 38);
    assert.equal(await page.evaluate(() => window.exported.rows.some(r => r[0] === 'RC-002' || r[0] === 'RC-004')), false);
    await page.locator('#wsPipelineScope button').click();
    assert.equal(await page.evaluate(() => getPipelineFiltered().length), 40);
    await page.locator('[data-tab="home"]').click();
    await page.locator('#wsStages [data-ws-stage="CLIENT CLEARANCE"]').click();
    assert.equal(await page.evaluate(() => getPipelineFiltered().length), 35);
    await page.locator('#wsBoardToggle').click();
    assert.equal(await page.locator('#pipelineMainTable').isVisible(), false);
    assert.equal(await page.locator('#wsBoard .ws-board-column').count(), 1);
    assert.equal(await page.locator('#wsBoard .ws-board-record').count(), 30);
    await page.locator('#wsBoard button').filter({ hasText: 'View all 35' }).click();
    assert.equal(await page.locator('#pipelineMainTable').isVisible(), true);
    assert.equal(await page.locator('#pipelineMainTable tbody tr').count(), 35);
    await page.locator('[data-tab="home"]').click();
    await page.locator('#wsOverviewMetrics button').filter({ hasText: 'Available visa slots' }).click();
    assert.equal(await page.evaluate(() => getVisaFiltered().length), 2);
    await page.locator('#visaExportBtn').click();
    assert.deepEqual(await page.evaluate(() => window.exported.rows.map(r => r[0])), ['VR-001', 'VR-002']);
    await page.locator('[data-ws-visa-status="USED"]').click();
    assert.deepEqual(await page.evaluate(() => getVisaFiltered().map(r => r.id)), ['VR-003']);
    await page.locator('#visaMainTable [data-ws-inspect]').click();
    assert.match(await page.locator('#panel-visa .ws-copy-body').innerText(), /RC-002/);
    assert.equal(await page.locator('#wsRecordDialog').evaluate(el => el.open), false, 'visa row never opens a modal');
    assert.equal(await page.locator('#panel-visa .ws-copy-pane .ws-record-actions button').first().isVisible(), true);
    assert.equal(await page.locator('#visaMainTable thead th').nth(3).isVisible(), false, 'visa copy view hides wide columns');
    await page.locator('#panel-visa .ws-copy-pane .ws-record-actions button').first().click();
    assert.deepEqual(await page.evaluate(() => window.lastExistingForm), { kind: 'visa', id: 'VR-003' });
    await page.locator('#panel-visa .ws-table-tools button').filter({ hasText: 'Copy view' }).click();
    await page.locator('#visaMainTable [data-ws-inspect="VR-003"]').click();
    assert.match(await page.locator('#panel-visa .ws-copy-body').innerText(), /RC-002/);
    await page.locator('#panel-visa .ws-copy-head button').click();
    assert.equal(await page.locator('#visaMainTable thead th').nth(3).isVisible(), true);


    // Global search returns authorized loaded records only, never passport-query
    // matches, and escapes candidate strings. Closed dialogs clear query/results.
    await page.keyboard.press('Control+k');
    await page.locator('#wsSearch').fill('PRIVATE-SYNTHETIC');
    assert.equal(await page.locator('#wsResults [data-ws-result-kind="pipeline"], #wsResults [data-ws-result-kind="visa"]').count(), 0);
    await page.locator('#wsSearch').fill('RC-003');
    await page.locator('#wsSearch').press('Enter');
    assert.equal(await page.locator('#wsRecordDialog').evaluate(el => el.open), true);
    assert.equal(await page.locator('#wsRecordBody img, #wsRecordTitle img').count(), 0);
    assert.match(await page.locator('#wsRecordTitle').textContent(), /<img/);
    // Native close dispatch is queued after `open` changes. Wait for the actual
    // cleanup listener before checking the privacy postcondition.
    await page.waitForFunction(() => !document.getElementById('wsSearchDialog').open
      && document.getElementById('wsSearch').value === ''
      && document.getElementById('wsResults').childElementCount === 0
      && document.getElementById('wsSearchStatus').textContent === '', null, { timeout: 5000 });
    assert.equal(await page.locator('#wsSearch').inputValue(), '');
    await page.locator('#wsRecordClose').click();
    await page.locator('#wsFind').click();
    await page.locator('#wsSearch').fill('RC-001');
    await page.locator('#wsSearch').press('Enter');
    assert.match(await page.locator('#wsRecordBody').innerText(), /Food allowance\s*300/i);
    assert.match(await page.locator('#wsRecordBody').innerText(), /Offer signed\s*2026-01-02/i);
    assert.doesNotMatch(await page.locator('#wsRecordBody').innerText(), /PRIVATE-SYNTHETIC/);
    await page.evaluate(() => { window.EntRbac.myRecord.role = 'viewer'; document.body.classList.add('ent-role-viewer'); });
    await page.waitForFunction(() => document.getElementById('wsRecordEdit').hidden);
    assert.doesNotMatch(await page.locator('#wsRecordBody').innerText(), /Food allowance|2300/i);
    await page.evaluate(() => { document.querySelector('[data-tab="pipeline"]').hidden = true; });
    await page.waitForFunction(() => !document.getElementById('wsRecordDialog').open);
    await page.waitForFunction(() => document.getElementById('wsHandoverNav').hidden);
    assert.equal(await page.locator('#wsHandoverRows').textContent(), '');
    await page.locator('#wsFind').click();
    await page.locator('#wsSearch').fill('RC-001');
    assert.equal(await page.locator('#wsResults [data-ws-result-kind="pipeline"]').count(), 0);
    await page.keyboard.press('Escape');
    await page.evaluate(() => { document.querySelector('[data-tab="pipeline"]').hidden = false; window.EntRbac.myRecord.role = 'admin'; document.body.classList.remove('ent-role-viewer'); });

    // Current add handler, read-only inspection, sorting and column controls keep
    // the original checkbox nodes/selections and original order intact.
    await page.locator('[data-tab="home"]').click();
    await page.locator('#wsAddCandidate').click();
    assert.equal(await page.evaluate(() => window.addOpened), true);
    await page.evaluate(() => window._entFullPipelineRender());
    await page.locator('#pipelineMainTable input.case-row-check[data-id="RC-001"]').check();
    assert.equal(await page.locator('#pipelineBulkCount').textContent(), '1 selected');
    await page.locator('#ws-pipeline-sort').selectOption('name-desc');
    assert.equal(await page.locator('#pipelineMainTable input.case-row-check[data-id="RC-001"]').isChecked(), true);
    assert.equal(await page.locator('#pipelineBulkCount').textContent(), '1 selected');
    await page.locator('#ws-pipeline-sort').selectOption('');
    assert.equal(await page.locator('#pipelineMainTable tbody tr').first().getAttribute('data-ws-record-id'), 'RC-001');
    assert.equal(await page.locator('#pipelineMainTable th.ws-passport').isVisible(), false);
    await page.locator('#ws-pipeline-passports').check();
    assert.equal(await page.locator('#pipelineMainTable th.ws-passport').isVisible(), true);
    await page.locator('#panel-pipeline .ws-columns summary').click();
    await page.locator('#panel-pipeline .ws-column-options label').filter({ hasText: /^Nationality$/ }).locator('input').uncheck();
    assert.equal(await page.locator('#pipelineMainTable th').filter({ hasText: /^Nationality$/ }).isVisible(), false);
    await page.locator('#panel-pipeline .ws-columns summary').click();
    await page.locator('#pipelineMainTable [data-ws-inspect="RC-001"]').click();
    assert.match(await page.locator('#panel-pipeline .ws-copy-body').innerText(), /RC-001/);
    assert.equal(await page.locator('#wsRecordDialog').evaluate(el => el.open), false, 'candidate row never opens a popup');
    await page.locator('#panel-pipeline .ws-copy-head button').click();
    assert.equal(await page.locator('#pipelineMainTable input.case-row-check[data-id="RC-001"]').isChecked(), true);

    // Copy view switches the wide table into a compact name list and an inline
    // record inspector. Existing edit routing and selection remain intact.
    await page.locator('#panel-pipeline .ws-table-tools button').filter({ hasText: 'Copy view' }).click();
    assert.equal(await page.locator('#panel-pipeline .ws-copy-layout').evaluate(el => el.classList.contains('ws-copy-active')), true);
    assert.equal(await page.locator('#pipelineMainTable thead th').nth(3).isVisible(), false, 'wide columns hidden in copy view');
    await page.locator('#pipelineMainTable [data-ws-inspect="RC-001"]').click();
    assert.match(await page.locator('#panel-pipeline .ws-copy-body').innerText(), /RC-001/);
    assert.equal(await page.locator('#wsRecordDialog').evaluate(el => el.open), false, 'details stay inline');
    assert.equal(await page.locator('#pipelineMainTable input.case-row-check[data-id="RC-001"]').isChecked(), true, 'selection preserved');
    await page.locator('#panel-pipeline .ws-copy-head button').click();
    assert.equal(await page.locator('#pipelineMainTable thead th').nth(3).isVisible(), true, 'full table restored');

    // Save text is taken from the existing coordinator, with explicit pending and
    // failed states; a connected network is never described as a successful save.
    assert.equal(await page.locator('#wsSync').textContent(), 'Cloud connected');
    await page.evaluate(() => { window.saveStatus.saving = true; window.saveStatus.unsavedChanges = true; window.fireSaved('queued'); });
    assert.equal(await page.locator('#wsSync').textContent(), 'Saving changes');
    await page.evaluate(() => { window.saveStatus.saving = false; window.fireSaved('error: Another user saved first.'); });
    assert.equal(await page.locator('#wsSync').textContent(), 'Save conflict — review');
    await page.evaluate(() => { window.saveStatus.unsavedChanges = false; window.saveStatus.lastWrittenVersion = 9; window.fireSaved('written v9'); });
    assert.equal(await page.locator('#wsSync').textContent(), 'Cloud revision 9');
    await page.locator('#wsSync').click();
    assert.equal(await page.evaluate(() => window.openedClaire), 'status');

    // All theme/viewport combinations preserve page containment, visible focus
    // targets and a dismissible, keyboard-trapped mobile navigation drawer.
    await page.locator('[data-tab="home"]').click();
    for (const mode of ['dark', 'black', 'light']) {
      await page.locator('[data-appearance-picker]').first().selectOption(mode);
      for (const width of [1440, 1280, 1024, 768, 390]) {
        await page.setViewportSize({ width, height: 1000 });
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, mode + ' ' + width + ' has no page overflow');
        assert.equal(await page.locator('#wsFind').isVisible(), true);
        if (width <= 800) {
          await page.locator('#wsMenu').click();
          assert.equal(await page.evaluate(() => document.querySelector('main').inert), true);
          await page.keyboard.press('Escape');
          assert.equal(await page.locator('#wsMenu').getAttribute('aria-expanded'), 'false');
          assert.equal(await page.evaluate(() => document.activeElement.id), 'wsMenu');
          assert.equal(await page.evaluate(() => document.getElementById('wsSidebar').inert), true);
        }
      }
    }
    await page.locator('[data-appearance-picker]').first().selectOption('dark');
    const artifactDir = process.env.SAFWAT_SCREENSHOT_DIR || '/tmp/safwat-redesign'; fs.mkdirSync(artifactDir, { recursive: true });
    await page.screenshot({ path: path.join(artifactDir, 'overview-390.png') });
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.screenshot({ path: path.join(artifactDir, 'overview-1440.png') });
    await page.locator('#wsCollapse').click();
    assert.equal(await page.locator('#wsCollapse').getAttribute('aria-expanded'), 'false');
    await page.locator('#wsCollapse').click();
    await page.locator('#wsOverviewMetrics button').filter({ hasText: 'Follow-ups due' }).click();
    assert.equal(await page.locator('#opsType').inputValue(), 'follow-up');
    assert.match(await page.locator('#opsCount').textContent(), /38 actions/);
    await page.locator('[data-tab="home"]').click();
    await page.locator('#wsClients button').filter({ hasText: 'Synthetic Client B' }).click();
    assert.equal(await page.locator('#opsClient').inputValue(), 'Synthetic Client B');

    await page.locator('#wsFind').click();
    await page.locator('#wsSearch').fill('Synthetic');
    await page.evaluate(() => document.body.classList.remove('ent-authenticated'));
    await page.waitForFunction(() => !document.getElementById('wsSearchDialog').open);
    assert.equal(await page.locator('#wsResults button').count(), 0);
    assert.equal(await page.locator('#wsStages').textContent(), '');
    assert.equal(await page.locator('#wsHandoverRows').textContent(), '');
    assert.equal(await page.locator('#wsHandoverSearch').inputValue(), '');
    assert.equal(await page.locator('#wsClients').textContent(), '');
    assert.equal(await page.locator('#wsRecordBody').textContent(), '');
    assert.equal(await page.locator('#wsPipelineScope').textContent(), '');
    assert.equal(await page.locator('#wsVisaScope').textContent(), '');
    assert.equal(await page.locator('#opsSearch').inputValue(), '');
    assert.equal(await page.locator('#opsClient').inputValue(), '');
    assert.equal(await page.evaluate(() => JSON.stringify(window.DB) === window.before), true);
    assert.equal(await page.evaluate(() => Object.values(localStorage).some(v => /Synthetic|RC-001|PRIVATE-SYNTHETIC/.test(v))), false);
    assert.deepEqual(errors, []);
    console.log('Workspace redesign passed: normalized overview counts, exact scopes and legacy CSVs, custom stages, bounded board/table switching, authorized record search, escaped details, live permission downgrade, edit/add routing, sorting with selection, column privacy, truthful save states, all 15 theme/viewport combinations, mobile keyboard navigation, no DB mutations, no sensitive storage, and sign-out clearing.');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
