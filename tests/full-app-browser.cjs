/* Loads every production script and stylesheet in its original order. Local
   vendor builds + an in-memory Firebase double prevent all external traffic.
   This covers script integration, not real Firebase staging acceptance. */
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { installMockFirebase } = require('./helpers/mock-firebase.cjs');
const sourceRoot = path.resolve(process.env.SAFWAT_SOURCE_ROOT || process.cwd());
const screenshotDir = process.env.SAFWAT_SCREENSHOT_DIR || '/tmp/safwat-full-app';
const baseline = process.env.SAFWAT_CAPTURE_BASELINE === '1';
const prefix = baseline ? 'before' : 'after';
const publicRoot = path.join(sourceRoot, 'public');
const syntheticEmail = 'carl.fixture@example.test';
const date = new Date(), today = date.toISOString().slice(0,10);
const day = offset => new Date(date.getTime() + offset * 86400000).toISOString().slice(0,10);
const stages = ['PENDING OFFER LETTER', 'OFFER SIGNING', 'MEDICAL ON PROGRESS', 'SVP/QVP ON PROGRESS', 'FOR BIOMETRICS APPOINTMENT', 'FOR VISA', 'Visa Issued', 'FOR DEPLOYMENT', 'DEPLOYED', 'CLIENT CLEARANCE', 'ON HOLD', 'REJECTED'];
const cases = Array.from({ length: 48 }, (_, i) => ({
  id: 'RC-' + String(i + 1).padStart(6,'0'), name: ['Amina Demo','Yusuf Demo','Mara Demo','نور التجربة','Rafi Demo','Lina Demo'][i % 6] + ' ' + (i+1),
  nationality: ['FILIPINO','INDIAN','EGYPTIAN'][i % 3], position: ['ELECTRICIAN','RECEPTIONIST','PIPEFITTER','DOCUMENT CONTROLLER'][i % 4],
  client: ['Demo Gulf Services','Demo East Logistics','Demo Hospitality'][i % 3], agency: 'Synthetic Recruitment Agency',
  recruitmentType: i % 4 === 0 ? 'LOCAL_TRANSFER' : 'OVERSEAS_SOURCED', stage: stages[i % stages.length],
  passport: 'SYNTHETIC-PASSPORT-' + (i + 1), basicSalary: 1800, foodAllowance: 300, housingAllowance: 0, transportationAllowance: 0, specialAllowance: 0, totalSalary: 2100,
  requestDate: day(-32), createdAt: day(-32) + 'T06:00:00Z', updatedAt: day(i % 5 === 0 ? -18 : -2) + 'T06:00:00Z',
  dateOfferSent: i % stages.length > 1 ? day(-24) : null, dateOfferSigned: i % stages.length > 2 ? day(-22) : null,
  dateMedicalResult: i % stages.length > 4 ? day(-16) : null, dateArrivalKsa: i % stages.length === 8 ? day(-4) : null, dateWorkStarted: i % stages.length === 8 ? day(-2) : null,
  linkedVisaId: i < 18 ? 'VR-' + String(i + 1).padStart(6,'0') : null, notes: 'Synthetic acceptance record — no real person or client.'
}));
const visas = Array.from({ length: 24 }, (_, i) => ({
  id: 'VR-' + String(i + 1).padStart(6,'0'), fullName: i < 18 ? cases[i].name : '', passport: i < 18 ? cases[i].passport : '',
  nationality: ['FILIPINO','INDIAN','EGYPTIAN'][i % 3], visaCategory: ['ELECTRICIAN','RECEPTIONIST','PIPEFITTER'][i % 3],
  client: ['Demo Gulf Services','Demo East Logistics','Demo Hospitality'][i % 3], companyName: 'Synthetic Company', sponsor: i % 3 ? 'SAFWAT' : 'CLIENT',
  sponsorId: 'SYNTHETIC-SPONSOR', crNumber: 'SYNTHETIC-CR', visaDocumentNumber: 'DEMO-VISA-' + (i+1), registeredAgencyName: 'Synthetic Recruitment Agency',
  statusVisa: i >= 18 ? 'UNUSED' : i % 4 === 0 ? 'USED' : 'ALLOCATED', expirationDate: day(i % 5 === 0 ? 5 : 120),
  candidateVisaExpiration: i < 18 ? day(i % 4 === 0 ? 80 : 24) : null,
  arrivalDate: i % 4 === 0 && i < 18 ? day(-4) : null, createdAt: day(-30), updatedAt: day(-2),
  linkedRecruitmentCaseId: i < 18 ? cases[i].id : null
}));
const db = { recruitmentCases: cases, visaRecords: visas, customStages: ['CLIENT CLEARANCE'], meta: { version: 1, schemaVersion: 3, createdAt: day(-40) + 'T06:00:00Z', savedAt: day(-1) + 'T06:00:00Z', audit: [], security: { encrypted: false } } };
const fixture = { uid: 'synthetic-admin', email: syntheticEmail, displayName: 'Carl Fixture Administrator', tree: {
  '.info': { connected: true, serverTimeOffset: 0 },
  safwat: { users: { 'synthetic-admin': { uid: 'synthetic-admin', email: syntheticEmail, displayName: 'Carl Fixture Administrator', role: 'admin', disabled: false, emailVerified: true } },
    pendingUsers: { 'synthetic-pending': { uid: 'synthetic-pending', email: 'pending.fixture@example.test', displayName: 'Synthetic Pending Account', status: 'pending', requestedAt: Date.now() - 60000 } }, config: { approvalRequired: false }, databases: { main: { version: 7, savedAt: db.meta.savedAt, updatedBy: 'fixture-seed', updatedByName: 'Synthetic fixture', data: db } }, presence: {}, locks: {} }
} };
const vendorFiles = [
  [/\/jszip@/, 'jszip/dist/jszip.min.js'], [/\/pizzip\//, 'pizzip/dist/pizzip.js'],
  [/\/docxtemplater\//, 'docxtemplater/build/docxtemplater.js'], [/\/file-saver@/, 'file-saver/dist/FileSaver.min.js'],
  [/\/papaparse@/, 'papaparse/papaparse.min.js'], [/\/pdf-lib@/, 'pdf-lib/dist/pdf-lib.min.js'],
  [/\/xlsx@/, 'xlsx/dist/xlsx.full.min.js'], [/\/chart\.js@/, 'chart.js/dist/chart.umd.js']
];
const packageFile = relative => path.join(process.cwd(), 'node_modules', relative);
function contrast(first, second) {
  const luminance = color => color.match(/[\d.]+/g).slice(0,3).map(Number).map(n => n / 255).map(n => n <= .04045 ? n / 12.92 : ((n + .055) / 1.055) ** 2.4).reduce((sum,n,i) => sum + n * [.2126,.7152,.0722][i], 0);
  const values = [luminance(first),luminance(second)].sort((a,b) => b-a); return (values[0]+.05)/(values[1]+.05);
}
(async () => {
  fs.mkdirSync(screenshotDir, { recursive: true });
  const browser = await chromium.launch({ headless: true, ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}) });
  const errors = [], warnings = [], blocked = [], loaded = [], layoutFailures=[];
  let page;
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' });
    await context.addInitScript(installMockFirebase, fixture);
    await context.route('**/*', async route => {
      const url = new URL(route.request().url());
      if (url.origin === 'https://safwat.test') {
        const rel = url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname).replace(/^\/+/, '');
        const local = path.resolve(publicRoot, rel);
        if (!local.startsWith(publicRoot + path.sep) || !fs.existsSync(local) || !fs.statSync(local).isFile()) return route.fulfill({ status: 404, body: 'Missing synthetic fixture asset' });
        const ext = path.extname(local), mime = ({ '.html':'text/html', '.js':'text/javascript', '.css':'text/css', '.png':'image/png', '.svg':'image/svg+xml' })[ext] || 'application/octet-stream';
        loaded.push(rel); return route.fulfill({ contentType: mime, body: fs.readFileSync(local) });
      }
      if (url.hostname === 'www.gstatic.com' && url.pathname.includes('/firebasejs/')) return route.fulfill({ contentType: 'text/javascript', body: '/* Firebase is replaced by the isolated in-memory test double. */' });
      const vendor = vendorFiles.find(([pattern]) => pattern.test(url.pathname));
      if (vendor) {
        const local = packageFile(vendor[1]);
        if (!fs.existsSync(local)) throw new Error('Missing test vendor: ' + vendor[1]);
        return route.fulfill({ contentType: 'text/javascript', body: fs.readFileSync(local) });
      }
      if (url.hostname === 'fonts.googleapis.com') return route.fulfill({ contentType: 'text/css', body: '/* System font fallback in isolated acceptance. */' });
      blocked.push(url.origin + url.pathname); return route.abort();
    });
    page = await context.newPage();
    page.setDefaultTimeout(12000);
    const readable = async (selector, label) => {
      const colors=await page.locator(selector).evaluate(el=>({color:getComputedStyle(el).color,background:getComputedStyle(el).backgroundColor}));
      assert.ok(contrast(colors.color,colors.background)>=4.5,label+': readable primary button contrast '+JSON.stringify(colors));
    };
    const contained = async label => {
      await page.evaluate(() => new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
      const layout=await page.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth,overflow:[...document.body.querySelectorAll('*')].filter(el=>{const r=el.getBoundingClientRect();return r.width>0&&r.left>=0&&r.right>innerWidth+1&&!el.closest('table,.rowlist');}).slice(0,12).map(el=>({tag:el.tagName,id:el.id,class:el.className,width:el.getBoundingClientRect().width,right:el.getBoundingClientRect().right}))}));
      if (layout.scroll>layout.width) layoutFailures.push({label,...layout});
    };
    page.on('pageerror', error => errors.push(error.stack || error.message));
    page.on('console', message => { if (['error','warning'].includes(message.type())) warnings.push(message.text()); });
    page.on('dialog', dialog => dialog.dismiss());
    console.log('Full-app fixture: loading production scripts');
    await page.goto('https://safwat.test/', { waitUntil: 'load', timeout: 20000 });
    console.log('Full-app fixture: scripts loaded');
    await page.waitForSelector('#entAuthPrimary');
    await page.waitForFunction(() => window.EntAuth?.authInstance);
    assert.equal(await page.locator('.app').evaluate(el => getComputedStyle(el).visibility), 'hidden', 'protected app remains hidden before authorization');
    if (!baseline) for (const mode of ['light','black','dark']) {
      await page.evaluate(mode => { const picker = document.querySelector('[data-appearance-picker]'); picker.value = mode; picker.dispatchEvent(new Event('change',{bubbles:true})); }, mode);
      const colors = await page.locator('#entAuthPrimary').evaluate(el => ({ color: getComputedStyle(el).color, background: getComputedStyle(el).backgroundColor }));
      assert.ok(contrast(colors.color,colors.background) >= 4.5, mode + ': sign-in primary text has readable contrast');
    }
    await page.screenshot({ path: path.join(screenshotDir, prefix + '-signin-desktop.png') });
    await page.setViewportSize({ width:390, height:844 });
    await page.screenshot({ path: path.join(screenshotDir, prefix + '-signin-mobile.png') });
    await page.setViewportSize({ width:1440, height:1000 });
    await page.locator('#entAuthEmail').fill(syntheticEmail);
    await page.locator('#entAuthPassword').fill('fixture-password-never-sent');
    await page.locator('#entAuthPrimary').click();
    console.log('Full-app fixture: submitted synthetic sign-in');
    await page.waitForFunction(() => document.body.classList.contains('ent-authenticated') && window.DB?.recruitmentCases?.length === 48, null, { timeout: 20000 });
    console.log('Full-app fixture: authorized database loaded');
    await page.waitForFunction(() => window.CLAIRE && window.Session?.role === 'admin');
    const initialDifference = await page.evaluate(() => { const persisted=window.__safwatMock.read('safwat/databases/main/data'), db=window.DB; return { status: window.CLAIRE.status(), changedKeys: Object.keys(db).filter(key=>JSON.stringify(db[key])!==JSON.stringify(persisted[key])), audit: db.meta?.audit?.map(item=>item.action || item.event || item.type) }; });
    console.log('Initial synthetic load:', JSON.stringify(initialDifference));
    // Commit the legacy loader's normalizations through its actual coordinator.
    // This mutation remains entirely inside the in-memory test backend.
    assert.equal(await page.evaluate(() => window.dbSave()), true, 'initial normalized snapshot saves through the real coordinator');
    await page.waitForFunction(() => { const state=window.CLAIRE.status(); return !state.unsavedChanges && !state.saving && !state.queued; });
    await page.waitForFunction(() => localStorage.getItem('claire.met') === '1');
    await page.waitForSelector('#claireChip.show', { state:'hidden' });
    while (await page.locator('.ent-toast-close').count()) await page.locator('.ent-toast-close').first().click();
    await page.locator('[data-tab="home"]').click();
    await page.evaluate(() => window.scrollTo(0,0));
    if (!baseline) await page.waitForSelector('#wsOverviewMetrics button');
    await page.screenshot({ path: path.join(screenshotDir, prefix + '-overview-desktop.png') });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.evaluate(() => window.scrollTo(0,0));
    await page.screenshot({ path: path.join(screenshotDir, prefix + '-overview-mobile.png') });
    await page.setViewportSize({ width: 1440, height: 1000 });
    if (baseline) {
      console.log('Baseline full-script synthetic sign-in and overview captured.');
      return;
    }
    assert.equal(await page.evaluate(() => window.EntRbac?.myRecord?.role), 'admin', 'authoritative gate exposes server-verified role to approved controls');
    assert.equal(await page.locator('.sidebar [data-tab="pipeline"] svg').count(), 1, 'new icon is attached to real navigation');
    assert.equal(await page.locator('#wsClaire').isVisible(), true, 'existing CLAIRE is available from sidebar');
    assert.equal(await page.locator('#wsExecutive').isVisible(), true, 'existing executive report is available from sidebar');
    await page.locator('[data-tab="pipeline"]').click();
    await page.waitForSelector('#pipelineMainTable [data-ws-inspect]');
    assert.equal(await page.locator('#pipelineMainTable tbody tr').count(), 48);
    await page.evaluate(() => window.scrollTo(0,0));
    await page.screenshot({ path: path.join(screenshotDir, 'after-pipeline-desktop.png') });
    await page.setViewportSize({ width:390, height:844 });
    await page.evaluate(() => window.scrollTo(0,0));
    await contained('mobile pipeline contains its wide tables');
    await page.screenshot({ path: path.join(screenshotDir, 'after-pipeline-mobile.png') });
    await page.setViewportSize({ width:1440, height:1000 });
    await page.locator('#pipelineMainTable [data-ws-inspect]').first().click();
    assert.match(await page.locator('#panel-pipeline .ws-copy-body').textContent(), /RC-000001/);
    assert.equal(await page.locator('#wsRecordDialog').evaluate(el => el.open), false, 'candidate details render in red zone');
    await page.screenshot({ path: path.join(screenshotDir, 'after-candidate-detail.png') });
    await page.locator('#panel-pipeline .ws-copy-pane .ws-record-actions button').first().click();
    console.log('Full-app fixture: candidate edit requested');
    await page.waitForSelector('#rcOverlay.open');
    assert.equal(await page.locator('#rc_name').inputValue(), 'Amina Demo 1');
    await readable('#rc_save','Candidate editor');
    assert.equal(await page.locator('#modalOverlay').isVisible(), false, 'only the current case editor opens');
    await page.locator('#rcClose').click();
    console.log('Full-app fixture: candidate editor verified');
    await page.locator('#wsBoardToggle').click();
    assert.equal(await page.locator('#pipelineMainTable').isVisible(), false);
    assert.equal(await page.locator('#wsBoard .ws-board-record').count(), 48);
    await page.locator('#wsBoardToggle').click();
    await page.locator('[data-tab="visa"]').click();
    console.log('Full-app fixture: visa report opened');
    await page.waitForSelector('#visaMainTable [data-ws-inspect]');
    assert.equal(await page.locator('#visaMainTable tbody tr').count(), 24);
    await page.waitForSelector('#vupbBody table.vupb', { timeout: 10000 });
    assert.equal(await page.locator('#vupbBody table.vupb').isVisible(), true, 'Visa Usage Per Block table is visible');
    assert.equal(await page.locator('#vupbSection').isVisible(), true, 'Visa Usage section stays visible in R-01');
    console.log('Visa expiration mount diagnostics:', JSON.stringify(await page.evaluate(() => {
      const section = document.getElementById('vexpSection'), base = document.getElementById('visaExpiryTable');
      const card = base?.closest('.card');
      return { section: section ? { hidden: section.hidden, display: getComputedStyle(section).display, inline: section.style.display, height: section.getBoundingClientRect().height, parent: section.parentElement?.id || section.parentElement?.className, html: section.outerHTML.slice(0, 220) } : null,
        base: base ? { display: getComputedStyle(base).display, parent: base.parentElement?.className } : null,
        card: card ? { display: getComputedStyle(card).display, height: card.getBoundingClientRect().height, containsSection: card.contains(section) } : null,
        allCards: [...document.querySelectorAll('#panel-visa .card')].length,
        vupbVisible: !!document.querySelector('#vupbBody table.vupb') && getComputedStyle(document.querySelector('#vupbBody table.vupb')).display !== 'none' };
    })));
    await page.waitForFunction(() => {
      const section = document.getElementById('vexpSection');
      return section && section.getBoundingClientRect().height > 0 && getComputedStyle(section).display !== 'none';
    }, null, { timeout: 10000 });
    assert.equal(await page.locator('#vexpSection').isVisible(), true, 'Grouped upcoming expirations are preserved');
    const visaSticky = await page.evaluate(() => {
      const table = document.getElementById('visaMainTable');
      const list = table.closest('.rowlist');
      const name = table.tBodies[0].rows[0].cells[1], header = table.tHead.rows[0].cells[1];
      const before = name.getBoundingClientRect().left;
      list.scrollLeft = Math.min(600, list.scrollWidth - list.clientWidth);
      const after = name.getBoundingClientRect().left;
      const headerSticky = getComputedStyle(header).position === 'sticky';
      return { before, after, delta: Math.abs(before - after), headerSticky, scroll: list.scrollLeft };
    });
    assert.equal(visaSticky.headerSticky, true, 'Visa name header stays sticky');
    assert.ok(visaSticky.scroll > 0 && visaSticky.delta <= 2, 'Visa name column stays visible on horizontal scroll: ' + JSON.stringify(visaSticky));
    await page.evaluate(() => window.scrollTo(0,0));
    await page.screenshot({ path: path.join(screenshotDir, 'after-visa-desktop.png') });
    await page.setViewportSize({ width:390, height:844 });
    await page.evaluate(() => window.scrollTo(0,0));
    await contained('mobile visa report contains its wide tables');
    await page.screenshot({ path: path.join(screenshotDir, 'after-visa-mobile.png') });
    await page.setViewportSize({ width:1440, height:1000 });
    await page.locator('#visaMainTable [data-ws-inspect]').first().click();
    assert.match(await page.locator('#panel-visa .ws-copy-body').textContent(), /VR-000001/);
    assert.equal(await page.locator('#wsRecordDialog').evaluate(el => el.open), false, 'visa details render in red zone');
    await page.locator('#panel-visa .ws-copy-pane .ws-record-actions button').first().click();
    console.log('Full-app fixture: visa edit requested');
    await page.waitForSelector('#modalOverlay', { state: 'visible' });
    assert.equal(await page.locator('#vf_fullName').inputValue(), 'Amina Demo 1');
    await readable('#vf_saveBtn','Visa editor');
    await page.locator('#modalCloseBtn').click();
    console.log('Full-app fixture: visa editor verified');
    await page.locator('[data-tab="operations"]').click();
    await page.waitForSelector('#opsQueue button');
    await page.evaluate(() => window.scrollTo(0,0));
    await page.screenshot({ path: path.join(screenshotDir, 'after-operations-desktop.png') });
    await page.locator('#wsExecutive').click();
    await page.waitForSelector('#ceoDashOv.open');
    await page.waitForSelector('#executiveWorkspace');
    await page.screenshot({ path: path.join(screenshotDir, 'after-executive-desktop.png') });
    await page.setViewportSize({ width:390, height:844 });
    await page.screenshot({ path: path.join(screenshotDir, 'after-executive-mobile.png') });
    await page.setViewportSize({ width:1440, height:1000 });
    // Close through the existing dashboard handler.
    await page.locator('#ceoDashClose').click();
    await page.locator('#wsClaire').click();
    await page.waitForSelector('#clairePanel.open');
    assert.equal(await page.locator('#clairePanel').isVisible(), true);
    await page.screenshot({ path: path.join(screenshotDir, 'after-claire-desktop.png') });
    await page.evaluate(() => window.CLAIRE.close());
    await page.locator('[data-tab="offer"]').click();
    assert.equal(await page.locator('#wsOfferPreview').isDisabled(), true);
    await page.evaluate(() => window.scrollTo(0,0));
    await page.screenshot({ path: path.join(screenshotDir, 'after-offer-desktop.png') });
    await page.locator('[data-tab="offer-signing"]').click();
    assert.equal(await page.locator('#osExport').isDisabled(), true);
    await page.evaluate(() => window.scrollTo(0,0));
    await page.screenshot({ path: path.join(screenshotDir, 'after-signing-desktop.png') });
    await page.locator('[data-tab="home"]').click();
    for (const mode of ['dark','black','light']) {
      console.log('Full-app fixture: checking seven modules in '+mode+' at five widths');
      await page.locator('[data-appearance-picker]').first().selectOption(mode);
      for (const width of [1440,1280,1024,768,390]) {
        await page.setViewportSize({ width, height: 1000 });
        for (const key of ['home','pipeline','visa','operations','offer','offer-signing','guide']) {
          await page.evaluate(() => window.scrollTo(0,0));
          if (width<=800) await page.locator('#wsMenu').click();
          await page.locator('[data-tab="'+key+'"]').click();
          await page.evaluate(() => window.scrollTo(0,0));
          await contained(mode+' '+width+' '+key);
        }
      }
    }
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.locator('[data-appearance-picker]').first().selectOption('dark');
    // Exercise a live role change through the real profile listener. No classes
    // or authorization globals are supplied by this test.
    assert.equal(await page.locator('#wsAccounts').isVisible(), true, 'approved administrators have an account approvals entry');
    await page.locator('#wsAccounts').click();
    await page.waitForSelector('.ent-account-requests-section');
    assert.match(await page.locator('#entApprovalsList').textContent(), /pending.fixture@example.test/);
    await readable('#entApprovalsBulkApprove','Account approvals');
    const changeRole = role => page.evaluate(role => { const path='safwat/users/synthetic-admin'; window.__safwatMock.seed(path,{...window.__safwatMock.read(path),role}); }, role);
    await changeRole('viewer');
    await page.waitForFunction(() => window.EntRbac?.myRecord?.role === 'viewer' && window.Session?.role === 'viewer');
    const approvalAfterDowngrade = await page.evaluate(() => ({ open: document.getElementById('entApprovalsPanel').classList.contains('open'), oldAccount: document.getElementById('entApprovalsList').textContent.includes('pending.fixture@example.test') }));
    console.log('Actual profile downgrade:', JSON.stringify(approvalAfterDowngrade));
    if (approvalAfterDowngrade.open) await page.locator('[data-close="entApprovalsPanel"]').click();
    await changeRole('admin');
    await page.waitForFunction(() => window.EntRbac?.myRecord?.role === 'admin');
    await page.locator('[data-tab="pipeline"]').click();
    await page.locator('#pipelineMainTable [data-ws-inspect]').first().click();
    assert.match(await page.locator('#panel-pipeline .ws-copy-body').textContent(), /Employment and allowances/);
    await changeRole('viewer');
    await page.waitForFunction(() => window.EntRbac?.myRecord?.role === 'viewer' && document.querySelector('#panel-pipeline .ws-copy-pane .ws-record-actions button')?.hidden);
    assert.doesNotMatch(await page.locator('#panel-pipeline .ws-copy-body').textContent(), /Employment and allowances/);
    for (const id of ['wsAccounts','wsHealth','wsBackups']) assert.equal(await page.locator('#'+id).isVisible(), false, id+': administrator proxy disappears on live downgrade');
    const refused = await page.evaluate(async () => { const before=JSON.stringify(window.DB), writes=window.__safwatMock.writes.length; const result=await window.CLAIRE.do('case.update',{id:'RC-000001',patch:{name:'Forbidden fixture edit'}}); return {result,unchanged:before===JSON.stringify(window.DB),writesUnchanged:writes===window.__safwatMock.writes.length}; });
    assert.equal(refused.result.code,'forbidden'); assert.equal(refused.unchanged,true); assert.equal(refused.writesUnchanged,true);
    await page.locator('#panel-pipeline .ws-copy-head button').click();
    await changeRole('admin');
    await page.waitForFunction(() => window.EntRbac?.myRecord?.role === 'admin');
    // Populate real findings and the undo journal before sign-out so cleanup
    // assertions cannot pass merely because those stores were never used.
    const actionProbe=await page.evaluate(async()=>{const db=window.DB,uid=firebase.auth().currentUser.uid,classes=document.body.className;const action=await window.CLAIRE.do('case.update',{id:'RC-000048',patch:{linkedVisaId:'SYNTHETIC-MISSING-VISA'}});return {action,sameDb:db===window.DB,uidBefore:uid,uidAfter:firebase.auth().currentUser?.uid,classesBefore:classes,classesAfter:document.body.className,journal:window.CLAIRE.journal().length,persisted:window.__safwatMock.read('safwat/databases/main/data').recruitmentCases.find(row=>row.id==='RC-000048').linkedVisaId};});
    console.log('Actual CLAIRE mutation:',JSON.stringify({...actionProbe,action:{ok:actionProbe.action.ok,code:actionProbe.action.code,journalId:actionProbe.action.journalId}}));
    const action=actionProbe.action;
    assert.equal(action.ok,true,'synthetic CLAIRE action persists and enters the journal: '+JSON.stringify(action));
    assert.equal(actionProbe.persisted,'SYNTHETIC-MISSING-VISA','the real save coordinator persisted the action into the isolated backend');
    assert.equal(actionProbe.uidAfter,actionProbe.uidBefore,'own sync echo belongs to the same verified session');
    assert.ok(await page.evaluate(() => window.CLAIRE.journal().length) > 0);
    assert.ok(await page.evaluate(() => window.CLAIRE.scan()) > 0);
    await page.locator('#wsSignOut').click();
    await page.waitForFunction(() => !document.body.classList.contains('ent-authenticated'));
    assert.equal(await page.locator('.app').evaluate(el => getComputedStyle(el).visibility), 'hidden');
    assert.equal(await page.locator('#wsRecordBody').textContent(), '');
    assert.equal(await page.locator('#panel-pipeline .ws-copy-body').textContent(), '', 'inline details clear on sign-out');
    assert.equal(await page.locator('#panel-visa .ws-copy-body').textContent(), '', 'visa details clear on sign-out');
    assert.equal(await page.locator('#wsOverviewMetrics').textContent(), '');
    assert.equal(await page.evaluate(() => window.CLAIRE.findings().length), 0, 'CLAIRE findings clear on sign-out');
    assert.equal(await page.evaluate(() => window.CLAIRE.journal().length), 0, 'CLAIRE action journal clears on sign-out');
    assert.equal(await page.locator('#clairePanel').evaluate(el => el.classList.contains('open')), false, 'previous assistant findings are closed');
    assert.deepEqual(approvalAfterDowngrade,{open:false,oldAccount:false},'administrator account requests close and purge on live role downgrade');
    const expectedScripts = [...fs.readFileSync(path.join(publicRoot,'index.html'),'utf8').matchAll(/<script[^>]*src="(\/js\/[^"?]+)(?:\?[^"\s]*)?"/g)].map(m => m[1].slice(1));
    assert.deepEqual(expectedScripts.filter(script => !loaded.includes(script)), [], 'all local production scripts were loaded');
    const expectedStyles = [...fs.readFileSync(path.join(publicRoot,'index.html'),'utf8').matchAll(/<link[^>]*href="(\/css\/[^"?]+)(?:\?[^"\s]*)?"/g)].map(m=>m[1].slice(1));
    assert.deepEqual(expectedStyles.filter(style=>!loaded.includes(style)),[],'all local production stylesheets were loaded');
    assert.deepEqual(blocked,[],'all external dependencies are explicitly fulfilled locally or rejected');
    assert.deepEqual(layoutFailures,[],'real report charts and tables remain contained on mobile');
    assert.deepEqual(errors.map(error=>error.split('\n')[0]), [], 'all production scripts and theme cycles complete without uncaught errors');
    console.log('Full application synthetic acceptance passed: original script order, actual sign-in gate and cloud loader, navigation/icons, candidate and visa tables/details, stage board, Operations, PROJECT D, CLAIRE, document workspaces, 105 module/theme/viewport combinations, real profile downgrade, committed action journal, and sign-out. External network was blocked.');
  } catch (error) {
    if (page) {
      await page.screenshot({ path: path.join(screenshotDir, prefix + '-failure.png') }).catch(() => {});
      console.error('Fixture diagnostics:', JSON.stringify({ errors:errors.map(error=>error.split('\n').slice(0,4).join('\n')), warnings: warnings.slice(-30), blocked, state: await page.evaluate(() => ({ auth: document.body.className, db: window.DB ? { candidates: window.DB.recruitmentCases?.length, visas: window.DB.visaRecords?.length } : null, role: window.EntRbac?.myRecord?.role, gates: [...document.querySelectorAll('[id$="Gate"].open')].map(el => el.id) })).catch(() => null) }, null, 2));
    }
    throw error;
  } finally {
    fs.writeFileSync(path.join(screenshotDir, prefix + '-diagnostics.json'), JSON.stringify({ fixture: 'Synthetic only; Firebase replaced in memory; no external requests allowed.', sourceRoot, loaded, blocked, errors, warnings }, null, 2));
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
