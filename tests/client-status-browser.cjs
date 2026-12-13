/* R-05 Chromium: isolated original HTML, local JS and synthetic client records.
   No Firebase requests, no real applicant data. */
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const source = fs.readFileSync('public/index.html', 'utf8');
const markup = source.replace(/<!--[\s\S]*?-->/g, '')
  .replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, '')
  .replace(/<link\b[^>]*>/gi, '');

const fixture = {
  recruitmentCases: [
    { id: 'C-001', client: 'Alpha Demo', name: 'Alpha Private Name',
      stage: 'DEPLOYED', position: 'Technician', nationality: 'FILIPINO',
      linkedVisaId: 'V-001', updatedAt: '2026-12-01',
      dateOfferSigned: '2026-10-12', dateArrivalKsa: '2026-11-24',
      passport: 'PRIVATE-PASSPORT-ALPHA', basicSalary: 9999 },
    { id: 'C-002', client: 'Alpha Demo', name: 'Second Private Name',
      stage: 'MEDICAL ON PROGRESS', position: 'Nurse', nationality: 'INDIAN',
      linkedVisaId: 'V-002', updatedAt: '2026-12-02' },
    { id: 'C-003', client: 'Beta Demo', name: 'Other Client Secret',
      stage: 'OFFER SIGNING', linkedVisaId: 'V-002',
      passport: 'PRIVATE-PASSPORT-BETA' }
  ],
  visaRecords: [
    { id: 'V-001', client: 'Alpha Demo', statusVisa: 'USED',
      linkedRecruitmentCaseId: 'C-001', visaDocumentNumber: 'PRIVATE-VISA-DOCUMENT' },
    { id: 'V-002', client: 'Beta Demo', statusVisa: 'UNUSED',
      linkedRecruitmentCaseId: 'C-003' }
  ]
};
(async () => {
  let phase = 'starting';
  const watchdog = setTimeout(() => {
    console.error('R-05 browser test watchdog timed out during: ' + phase);
    process.exit(1);
  }, 65000);
  const mark = value => { phase = value; console.log('R-05 checkpoint: ' + value); };
  mark('browser launch');
  const browser = await chromium.launch({ headless: true,
    ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}) });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [], blocked = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/*', route => { blocked.push(route.request().url()); route.abort(); });
  try {
    mark('loading HTML');
    await page.setContent(markup);
    await page.addStyleTag({ path: 'public/css/client-status.css' });
    await page.addStyleTag({ path: 'public/css/client-documentation.css' });
    await page.addStyleTag({ path: 'public/css/client-portal-v2.css' });
    await page.addScriptTag({ path: 'public/js/toolkit-core.js' });
    await page.addScriptTag({ path: 'public/js/legacy/004-navigation.js' });
    await page.addScriptTag({ path: 'public/js/client-status-core.js' });
    await page.addScriptTag({ path: 'public/js/client-status.js' });
    await page.addScriptTag({ path: 'public/js/client-documentation-core.js' });
    await page.addScriptTag({ path: 'public/js/client-documentation.js' });
    assert.ok(await page.locator('[data-tab="client-status"]').count());
    await page.evaluate(data => {
      window.DB = data;
      document.body.classList.add('ent-authenticated');
    }, fixture);
    mark('opening status tab');
    await page.locator('[data-tab="client-status"]').click();
    assert.equal(await page.locator('#panel-client-status').evaluate(el => el.classList.contains('active')), true);
    assert.equal(await page.locator('.cs-project').count(), 2);
    assert.equal(await page.locator('#ctDirectory').isVisible(), true);
    assert.equal(await page.locator('#ctProject').isVisible(), false);
    mark('selecting first client');
    await page.locator('.cs-project').filter({ hasText: 'Alpha Demo' }).click();
    await page.locator('#ctOverview > summary').click(); // expand optional legacy aggregate
    assert.equal(await page.locator('#ctDirectory').isVisible(), false);
    assert.equal(await page.locator('#ctProject').isVisible(), true);
    assert.match(await page.locator('.ct-bluehead').innerText(), /Applicants/);
    assert.equal(await page.locator('#ctRows tr').count(),2);
    assert.match(await page.locator('#csStatus').innerText(), /Alpha Demo only/);
    assert.equal(await page.locator('#csRows tr').count(), 2);
    assert.equal(await page.locator('#csRows tr').first().locator('td').nth(1).innerText(), 'Hidden');
    assert.match(await page.locator('#csMetrics').textContent(), /Applicants/);
    assert.equal(await page.locator('#csRows').innerText().then(s => s.includes('Other Client Secret')), false);
    assert.match(await page.locator('#csRows tr').nth(1).innerText(), /Not linked/, 'foreign-client visa must not join');

    // Capture the downloaded snapshot without sending any data across the network.
    await page.evaluate(() => {
      const original = URL.createObjectURL.bind(URL);
      URL.createObjectURL = blob => {
        const value = original(blob);
        window.__clientStatusDownload = value;
        return value;
      };
    });
    mark('download client HTML snapshot');
    await page.locator('#csExport').click();
    mark('read redacted snapshot');
    const html = await page.evaluate(async () => await (await fetch(window.__clientStatusDownload)).text());
    assert.match(html, /Alpha Demo/);
    assert.doesNotMatch(html, /Alpha Private Name|Second Private Name|Other Client Secret/);
    assert.doesNotMatch(html, /PRIVATE-PASSPORT|PRIVATE-VISA-DOCUMENT|9999/);
    assert.doesNotMatch(html, /<script/i);
    assert.match(html, /Snapshot|snapshot/);

    mark('toggle candidate names');
    await page.locator('#csNames').check();
    assert.match(await page.locator('#csRows').innerText(), /Alpha Private Name/);
    await page.locator('#csExport').click();
    const named = await page.evaluate(async () => await (await fetch(window.__clientStatusDownload)).text());
    assert.match(named, /Alpha Private Name/);
    assert.doesNotMatch(named, /Other Client Secret|PRIVATE-PASSPORT|PRIVATE-VISA-DOCUMENT/);

    await page.locator('#csRowSearch').fill('Nurse');
    assert.equal(await page.locator('#csRows tr').count(), 1);
    // Printing must represent every candidate for the selected client, not just the screen's page/filters.
    await page.evaluate(() => {
      window.__printCount = 0;
      window.print = () => { window.__printCount = document.querySelectorAll('#csRows tr').length; };
    });
    mark('print full report');
    await page.locator('#csPrint').click();
    assert.equal(await page.evaluate(() => window.__printCount), 2);
    await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
    assert.equal(await page.locator('#csRows tr').count(), 1);

    // Changing the selected client must never preserve the former client's candidate content.
    await page.locator('#csClient').selectOption('Beta Demo');
    assert.equal(await page.locator('#csRows tr').count(), 1);
    assert.equal(await page.locator('#ctRows tr').count(), 1);
    assert.match(await page.locator('#csRows').innerText(), /Other Client Secret/);
    assert.doesNotMatch(await page.locator('#csRows').innerText(), /Alpha Private Name/);

    mark('sign-out cleanup');
    await page.evaluate(() => document.body.classList.remove('ent-authenticated'));
    await page.waitForFunction(() => document.querySelectorAll('#csRows tr').length === 0);
    assert.equal(await page.locator('#csSummary').isVisible(), false);
    assert.equal(await page.locator('.cs-project').count(), 0);
    mark('final assertions');
    assert.deepEqual(errors, [], 'no uncaught exceptions');
    assert.deepEqual(blocked, [], 'client report never makes a network request');
    console.log('R-05 Chromium PASS: directory, scope isolation, redacted and named reports, filtered UI, full print and session cleanup.');
  } finally { clearTimeout(watchdog); await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
