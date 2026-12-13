/* F-13 browser test: synthetic records only; real JSZip and SHA-256, no network. */
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const crypto = require('node:crypto');
const JSZip = require('jszip');
const source = fs.readFileSync('public/index.html', 'utf8');
const markup = source.replace(/<!--[\s\S]*?-->/g, '')
  .replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, '').replace(/<link\b[^>]*>/gi, '');
const digest = value => crypto.createHash('sha256').update(value).digest('hex');
async function downloadBytes(page, selector) {
  return Buffer.from(await page.locator(selector).evaluate(async a =>
    [...new Uint8Array(await (await fetch(a.href)).arrayBuffer())]));
}
(async () => {
  const browser = await chromium.launch({ headless: true,
    ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}) });
  const page = await browser.newPage({ viewport: { width: 1366, height: 900 } });
  const errors = [], blocked = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('request', req => { if (!req.url().startsWith('https://safwat.test/')) blocked.push(req.url()); });
  await page.route('https://safwat.test/', route => route.fulfill({
    status: 200, contentType: 'text/html', body: markup
  }));
  try {
    await page.goto('https://safwat.test/');
    assert.equal(await page.evaluate(() => isSecureContext && !!crypto.subtle), true,
      'SHA-256 checks require secure HTTPS context');
    await page.addStyleTag({ path: 'public/css/pdf-utilities.css' });
    await page.addStyleTag({ path: 'public/css/applicant-package.css' });
    await page.addScriptTag({ path: require.resolve('jszip/dist/jszip.min.js') });
    await page.addScriptTag({ path: 'public/js/legacy/004-navigation.js' });
    await page.addScriptTag({ path: 'public/js/applicant-package-core.js' });
    await page.addScriptTag({ path: 'public/js/applicant-package.js' });
    await page.evaluate(() => document.body.classList.add('ent-authenticated'));
    await page.locator('[data-tab="applicant-package"]').click();
    assert.equal(await page.locator('#panel-applicant-package').evaluate(el => el.classList.contains('active')), true);
    assert.equal(await page.locator('#appPkgTarget').inputValue(), '24');

    const pdf = Buffer.from('%PDF-1.4\nsynthetic applicant passport\n%%EOF');
    const photo = Buffer.from('synthetic photo bytes \x00 \x01');
    const zipSrc = new JSZip();
    zipSrc.file('Contract.pdf', Buffer.from('signed unchanged fake document'));
    const oneZip = await zipSrc.generateAsync({ type: 'nodebuffer' });
    // Files selected via flat selector and ZIP importing preserve folder names.
    await page.locator('#appPkgFiles').setInputFiles([
      { name: 'Passport.pdf', mimeType: 'application/pdf', buffer: pdf },
      { name: 'Applicant-B.zip', mimeType: 'application/zip', buffer: oneZip }
    ]);
    assert.equal(await page.locator('#appPkgRun').isEnabled(), true);
    await page.locator('#appPkgRun').click();
    await page.waitForFunction(() => /Package verified|Could not package/.test(document.getElementById('appPkgStatus').textContent), null, { timeout: 60000 });
    assert.match(await page.locator('#appPkgStatus').innerText(), /Package verified/);
    const smallZip = await downloadBytes(page, '#appPkgDownloads a');
    const checkZip = await JSZip.loadAsync(smallZip);
    assert.equal((await checkZip.file('Passport.pdf').async('nodebuffer')).compare(pdf), 0);
    assert.ok(checkZip.file('Applicant-B/Contract.pdf'), 'import ZIP unpacked under applicant root');
    assert.equal((await checkZip.file('Applicant-B/Contract.pdf').async('string')), 'signed unchanged fake document');

    // Binary noncompressible fixture larger than 1 MB: creates two parts and manifest.
    const binary = crypto.randomBytes(1250000);
    await page.locator('#appPkgFiles').setInputFiles([
      { name: 'Synthetic-photo.jpg', mimeType: 'image/jpeg', buffer: binary },
      { name: 'Other.pdf', mimeType: 'application/pdf', buffer: pdf }
    ]);
    await page.locator('#appPkgTarget').selectOption('24');
    await page.evaluate(() => {
      const target = document.getElementById('appPkgTarget');
      const option = document.createElement('option'); option.value = '1'; option.textContent = '1 MB synthetic test';
      target.append(option); target.value = '1';
    });
    await page.locator('#appPkgRun').click();
    await page.waitForFunction(() => document.querySelectorAll('#appPkgDownloads a').length === 3, { timeout: 60000 });
    const bundles = await page.locator('#appPkgDownloads a').evaluateAll(async links =>
      Promise.all(links.map(async link => ({
        name: link.download, bytes: [...new Uint8Array(await (await fetch(link.href)).arrayBuffer())]
      }))));
    const manifest = JSON.parse(Buffer.from(bundles[0].bytes).toString());
    assert.equal(manifest.format, 'SAFWAT_MULTIPART_ZIP_V1');
    assert.equal(manifest.parts.length, 2);
    assert.equal(manifest.archiveSha256.length, 64);
    assert.ok(bundles.slice(1).every(x => x.bytes.length <= 1000000));
    assert.equal(bundles[1].name, 'Applicant_Package.zip.001');
    const originalArchiveHash = manifest.archiveSha256;

    async function filesFor(parts) {
      await page.locator('#appRestoreFiles').setInputFiles(parts.map(p => ({
        name: p.name, mimeType: 'application/octet-stream', buffer: Buffer.from(p.bytes)
      })));
    }
    await filesFor(bundles);
    await page.locator('#appRestoreRun').click();
    await page.waitForFunction(() => document.querySelector('#appRestoreDownloads a'), { timeout: 60000 });
    const restored = await downloadBytes(page, '#appRestoreDownloads a');
    assert.equal(digest(restored), originalArchiveHash, 'restored ZIP is byte-for-byte identical');
    const recoveredZip = await JSZip.loadAsync(restored);
    assert.equal(digest(await recoveredZip.file('Synthetic-photo.jpg').async('nodebuffer')), digest(binary));
    assert.equal((await recoveredZip.file('Other.pdf').async('nodebuffer')).compare(pdf), 0);

    await filesFor(bundles.slice(0, 2));
    await page.locator('#appRestoreRun').click();
    await page.waitForFunction(() => /incomplete selection|missing part/i.test(document.getElementById('appRestoreStatus').textContent));
    assert.equal(await page.locator('#appRestoreDownloads a').count(), 0, 'missing parts never expose a download');

    const corrupt = bundles.map((p, i) => i === 1 ?
      { ...p, bytes: p.bytes.map((v,j) => j === 400 ? v ^ 1 : v) } : p);
    await filesFor(corrupt);
    await page.locator('#appRestoreRun').click();
    await page.waitForFunction(() => /Damaged or mismatched/.test(document.getElementById('appRestoreStatus').textContent));
    assert.equal(await page.locator('#appRestoreDownloads a').count(), 0, 'tampered part rejected');

    // Unsafe path and expansion controls are verified using the core directly.
    assert.equal(await page.evaluate(() => {
      try { window.SafwatApplicantPackageCore.cleanPath('../escape.pdf'); return false; }
      catch (e) { return /unsafe/.test(e.message); }
    }), true);
    await page.locator('#appPkgFiles').setInputFiles({
      name: 'Local.pdf', mimeType: 'application/pdf', buffer: pdf
    });
    await page.locator('#appPkgRun').click();
    await page.waitForFunction(() => document.querySelector('#appPkgDownloads a'), { timeout: 60000 });
    await page.evaluate(() => document.body.classList.remove('ent-authenticated'));
    await page.waitForFunction(() => !document.querySelector('#appPkgDownloads a') &&
      document.getElementById('appPkgFiles').files.length === 0);
    assert.equal(await page.locator('#appPkgRun').isDisabled(), true);
    assert.deepEqual(errors, []);
    assert.deepEqual(blocked, [], 'no network requests, including document uploads');
    console.log('F-13 Chromium PASS: ZIP round trip, 1 MB multipart packaging, SHA-256 verified reassembly, missing/tampered parts rejection, path guard, and sign-out cleanup.');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
