/* Shared synthetic candidate fixture. Every production script and stylesheet is
   loaded in order, with the existing Firebase double and real local vendor
   packages. Missing vendors fail before launch; external traffic is blocked. */
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { installMockFirebase } = require('./mock-firebase.cjs');

const email = 'roundtrip.fixture@example.test';
const day = offset => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
// FOR VISA was missing from the v3.3.0 editor list, CLIENT CLEARANCE is a custom
// stage and the mixed-case value differs from the editor's upper-case entry.
const stages = ['PENDING OFFER LETTER', 'FOR VISA', 'CLIENT CLEARANCE', 'For Skills Verification Appointment', 'MEDICAL ON PROGRESS', 'DEPLOYED'];
const cases = Array.from({ length: 60 }, (_, i) => ({
  id: 'RC-' + String(i + 1).padStart(6, '0'), name: (i % 7 === 3 ? 'نور التجربة ' : 'Demo Candidate ') + (i + 1),
  nationality: ['FILIPINO', 'INDIAN'][i % 2], position: 'ELECTRICIAN', client: ['Demo Client North', 'Demo Client South'][i % 2],
  agency: 'Synthetic Agency', recruitmentType: 'OVERSEAS_SOURCED', stage: stages[i % stages.length], passport: 'SYNTHETIC-P-' + (i + 1),
  basicSalary: 1800, foodAllowance: 300, housingAllowance: 0, transportationAllowance: 0, specialAllowance: 0, totalSalary: 2100,
  requestDate: day(-30), createdAt: day(-30) + 'T06:00:00Z', updatedAt: day(-3) + 'T06:00:00Z', notes: 'Synthetic record only.'
}));
const db = { recruitmentCases: cases, visaRecords: [], customStages: ['CLIENT CLEARANCE'], meta: { version: 1, schemaVersion: 3, createdAt: day(-40) + 'T06:00:00Z', savedAt: day(-1) + 'T06:00:00Z', audit: [], security: { encrypted: false } } };
const fixture = { uid: 'roundtrip-admin', email, displayName: 'Round Trip Fixture', tree: {
  '.info': { connected: true, serverTimeOffset: 0 },
  safwat: { users: { 'roundtrip-admin': { uid: 'roundtrip-admin', email, displayName: 'Round Trip Fixture', role: 'admin', disabled: false, emailVerified: true } },
    pendingUsers: {}, config: { approvalRequired: false }, databases: { main: { version: 3, savedAt: db.meta.savedAt, updatedBy: 'fixture', updatedByName: 'Synthetic fixture', data: db } }, presence: {}, locks: {} }
} };
const vendors = [[/\/jszip@/, 'jszip/dist/jszip.min.js'], [/\/pizzip\//, 'pizzip/dist/pizzip.js'], [/\/docxtemplater\//, 'docxtemplater/build/docxtemplater.js'], [/\/file-saver@/, 'file-saver/dist/FileSaver.min.js'], [/\/papaparse@/, 'papaparse/papaparse.min.js'], [/\/pdf-lib@/, 'pdf-lib/dist/pdf-lib.min.js'], [/\/xlsx@/, 'xlsx/dist/xlsx.full.min.js'], [/\/chart\.js@/, 'chart.js/dist/chart.umd.js']];

async function createCandidateFixture(options = {}) {
  const sourceRoot = path.resolve(options.sourceRoot || process.env.SAFWAT_SOURCE_ROOT || process.cwd());
  const publicRoot = path.join(sourceRoot, 'public');
  const vendorFiles = vendors.map(([pattern, relative]) => {
    const bases = [path.join(process.cwd(), 'node_modules'), ...String(process.env.NODE_PATH || '').split(path.delimiter).filter(Boolean)];
    const file = bases.map(base => path.join(base, relative)).find(file => fs.existsSync(file));
    if (!file) throw new Error('Missing required test vendor: ' + relative);
    return [pattern, file];
  });
  const ownsBrowser = !options.browser;
  const browser = options.browser || await chromium.launch({ headless: true, ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}) });
  const context = await browser.newContext({ viewport: options.viewport || { width: 1440, height: 900 }, reducedMotion: 'reduce', timezoneId: 'Asia/Riyadh' });
  const errors = [], blocked = [];
  const state = { browser, context, page: null, errors, blocked, signIn, newPage, close };
  await context.addInitScript(installMockFirebase, options.fixture || fixture);
  if (options.theme) await context.addInitScript(theme => { localStorage.setItem('safwat.workspace.appearance', theme); }, options.theme);
  await context.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin === 'https://safwat.test') {
      const local = path.resolve(publicRoot, url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname).replace(/^\/+/, ''));
      if (!local.startsWith(publicRoot + path.sep) || !fs.existsSync(local) || !fs.statSync(local).isFile()) return route.fulfill({ status: 404, body: 'Missing synthetic fixture asset' });
      return route.fulfill({ contentType: { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml' }[path.extname(local)] || 'application/octet-stream', body: fs.readFileSync(local) });
    }
    if (url.hostname === 'www.gstatic.com' && url.pathname.includes('/firebasejs/')) return route.fulfill({ contentType: 'text/javascript', body: '/* Existing in-memory Firebase double. */' });
    const vendor = vendorFiles.find(([pattern]) => pattern.test(url.pathname));
    if (vendor) return route.fulfill({ contentType: 'text/javascript', body: fs.readFileSync(vendor[1]) });
    if (url.hostname === 'fonts.googleapis.com') return route.fulfill({ contentType: 'text/css', body: '/* System font fallback for isolated acceptance. */' });
    blocked.push(url.href); return route.abort();
  });
  async function newPage() {
    const page = await context.newPage();
    state.page = page; page.setDefaultTimeout(12000);
    page.on('pageerror', error => errors.push(error.message));
    page.on('dialog', dialog => dialog.dismiss());
    await page.goto('https://safwat.test/', { waitUntil: 'load', timeout: 20000 });
    await page.waitForFunction(() => window.EntAuth?.authInstance, null, { timeout: 15000 });
    return page;
  }
  async function signIn(page = state.page) {
    const identity = options.fixture || fixture;
    // The sign-in gate schedules email autofocus after opening. Let it finish
    // before Playwright types the password, including after reauthentication.
    await page.waitForFunction(() => window.EntAuth?.ready && document.activeElement?.id === 'entAuthEmail');
    await page.locator('#entAuthEmail').fill(identity.email);
    await page.locator('#entAuthPassword').fill('fixture-password-never-sent');
    await page.locator('#entAuthPrimary').click();
    const expectedCount = identity.tree.safwat.databases.main.data.recruitmentCases.length;
    await page.waitForFunction(count => document.body.classList.contains('ent-authenticated') && window.DB?.recruitmentCases?.length === count && window.Session?.role === 'admin', expectedCount, { timeout: 20000 });
    // The first snapshot can arrive before EntSync attaches to main. Confirm
    // the coordinator has adopted this session and revision before asking it
    // to normalize the fixture. A scope change cancels pending writes by design.
    await page.waitForFunction(() => {
      if (window.EntRbac?.myRecord?.role !== 'admin' || window.EntSync?.status !== 'connected' ||
          window.EntSync.dbRef?.key !== 'main') return false;
      const state = window.CLAIRE?.status();
      return state?.baselineVerified && state.cloudReady && !state.saving && !state.queued &&
        state.loadedRevision === window.__safwatMock.read('safwat/databases/main').version;
    });
    const saveCheck=await page.evaluate(async()=>{ const start=window.DB; const ok=await window.dbSave(); return {ok, status:window.CLAIRE.status(),sameDb:window.DB===start, baselineVersion:window.SafwatPersistence.versionFor(window.DB,'safwat/databases/main'), savedAt:window.DB?.meta?.savedAt}; });
    assert.equal(saveCheck.ok,true,'fixture normalization confirmed by actual save coordinator: '+JSON.stringify(saveCheck));
    await page.waitForFunction(() => { const value = window.CLAIRE.status(); return !value.saving && !value.queued; });
    while (await page.locator('.ent-toast-close').count()) await page.locator('.ent-toast-close').first().click();
  }
  async function close() { await context.close(); if (ownsBrowser) await browser.close(); }
  try { await newPage(); return state; }
  catch (error) { await close(); throw error; }
}
module.exports = { createCandidateFixture, fixture };
