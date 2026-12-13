/* F-11/F-12: real pdf-lib with synthetic local PDFs; no external requests. */
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { PDFDocument, degrees } = require('pdf-lib');

const source = fs.readFileSync('public/index.html', 'utf8');
const markup = source.replace(/<!--[\s\S]*?-->/g, '')
  .replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, '')
  .replace(/<link\b[^>]*>/gi, '');

async function createPdf() {
  const pdf = await PDFDocument.create();
  const a = pdf.addPage([612, 792]);
  a.drawText('Synthetic local recruitment document', { x: 40, y: 730, size: 12 });
  const b = pdf.addPage([792, 612]);
  b.drawText('Landscape synthetic document', { x: 60, y: 560, size: 12 });
  return Buffer.from(await pdf.save({ useObjectStreams: false }));
}
async function downloadBytes(page, selector) {
  return Buffer.from(await page.locator(selector).evaluate(async a => {
    const r = await fetch(a.href);
    return [...new Uint8Array(await r.arrayBuffer())];
  }));
}
(async () => {
  const browser = await chromium.launch({ headless: true,
    ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}) });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [], blocked = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/*', route => { blocked.push(route.request().url()); route.abort(); });
  try {
    await page.setContent(markup);
    await page.addStyleTag({ path: 'public/css/pdf-utilities.css' });
    await page.evaluate(() => document.body.classList.add('ent-authenticated'));
    await page.addScriptTag({ path: require.resolve('pdf-lib/dist/pdf-lib.min.js') });
    await page.addScriptTag({ path: 'public/js/legacy/004-navigation.js' });
    await page.addScriptTag({ path: 'public/js/pdf-utilities-core.js' });
    await page.addScriptTag({ path: 'public/js/pdf-utilities.js' });
    assert.ok(await page.locator('[data-tab="pdf-compress"]').count(), 'compression sidebar entry exists');
    assert.ok(await page.locator('[data-tab="pdf-resize"]').count(), 'resize sidebar entry exists');
    await page.locator('[data-tab="pdf-compress"]').click();
    assert.ok(await page.locator('#panel-pdf-compress').evaluate(el => el.classList.contains('active')));
    const original = await createPdf();
    await page.locator('#pdfCompressFile').setInputFiles({ name: 'Synthetic.pdf', mimeType: 'application/pdf', buffer: original });
    assert.equal(await page.locator('#pdfCompressRun').isEnabled(), true);
    await page.locator('#pdfCompressRun').click();
    await page.waitForFunction(() => !document.getElementById('pdfCompressDownload').hidden);
    assert.match(await page.locator('#pdfCompressStatus').innerText(), /Ready/);
    const compressed = await downloadBytes(page, '#pdfCompressDownload');
    assert.equal((await PDFDocument.load(compressed)).getPageCount(), 2, 'compression retains both pages');
    assert.ok(compressed.length <= original.length, 'lossless mode never returns a larger PDF');
    assert.equal(await page.locator('#pdfCompressDownload').getAttribute('download'), 'Synthetic_lossless.pdf');
    assert.equal(original.subarray(0, 5).toString(), '%PDF-', 'original remains untouched');
    await page.locator('#pdfCompressMode').selectOption('custom');
    assert.equal(await page.locator('#pdfCompressCustomMB').isVisible(), true);
    await page.locator('#pdfCompressCustomMB').fill('0');
    await page.locator('#pdfCompressRun').click();
    await page.waitForFunction(() => /between 0.01 and 100/.test(document.getElementById('pdfCompressStatus').textContent));
    assert.equal(await page.locator('#pdfCompressResult').isVisible(), false, 'invalid target has no download');
    await page.locator('#pdfCompressCustomMB').fill('1');
    await page.locator('#pdfCompressRun').click();
    await page.waitForFunction(() => !document.getElementById('pdfCompressDownload').hidden);
    assert.match(await page.locator('#pdfCompressStatus').innerText(), /target was met/i);

    await page.locator('[data-tab="pdf-resize"]').click();
    await page.locator('#pdfResizeFile').setInputFiles({ name: 'Two-pages.pdf', mimeType: 'application/pdf', buffer: original });
    assert.equal(await page.locator('#pdfResizePreset').inputValue(), 'A4');
    await page.locator('#pdfResizeRun').click();
    await page.waitForFunction(() => !document.getElementById('pdfResizeDownload').hidden);
    const out = await downloadBytes(page, '#pdfResizeDownload');
    const doc = await PDFDocument.load(out);
    assert.equal(doc.getPageCount(), 2);
    assert.ok(Math.abs(doc.getPages()[0].getWidth() - 595.2756) < .25, 'portrait A4 width');
    assert.ok(Math.abs(doc.getPages()[0].getHeight() - 841.8898) < .25, 'portrait A4 height');
    assert.ok(Math.abs(doc.getPages()[1].getWidth() - 841.8898) < .25, 'landscape A4 width');
    assert.ok(Math.abs(doc.getPages()[1].getHeight() - 595.2756) < .25, 'landscape A4 height');
    assert.equal(await page.locator('#pdfResizeDownload').getAttribute('download'), 'Two-pages_resized.pdf');
    assert.match(await page.locator('#pdfResizeStatus').innerText(), /without cropping or rasterization/);

    await page.locator('#pdfResizePreset').selectOption('Custom');
    assert.equal(await page.locator('#pdfResizeCustomWrap').isVisible(), true);
    await page.locator('#pdfResizeUnit').selectOption('in');
    await page.locator('#pdfResizeWidth').fill('6');
    await page.locator('#pdfResizeHeight').fill('9');
    await page.locator('#pdfResizeOrientation').selectOption('portrait');
    await page.locator('#pdfResizeRun').click();
    await page.waitForFunction(() => !document.getElementById('pdfResizeDownload').hidden);
    const sized = await PDFDocument.load(await downloadBytes(page, '#pdfResizeDownload'));
    assert.ok(Math.abs(sized.getPages()[0].getWidth() - 432) < .25);
    assert.ok(Math.abs(sized.getPages()[0].getHeight() - 648) < .25);
    assert.ok(Math.abs(sized.getPages()[1].getWidth() - 432) < .25, 'forced portrait on landscape source');
    // Digitally signed content must be refused rather than silently invalidated.
    await page.locator('#pdfCompressFile').setInputFiles({ name: 'Signed.pdf', mimeType: 'application/pdf',
      buffer: Buffer.concat([original, Buffer.from('\n/ByteRange [0 2 4 6]\n')]) });
    await page.locator('[data-tab="pdf-compress"]').click();
    await page.locator('#pdfCompressRun').click();
    await page.waitForFunction(() => /Digitally signed PDFs/.test(document.getElementById('pdfCompressStatus').textContent));
    assert.equal(await page.locator('#pdfCompressResult').isVisible(), false);
    await page.locator('#pdfCompressFile').setInputFiles({ name: 'Form.pdf', mimeType: 'application/pdf',
      buffer: Buffer.concat([original, Buffer.from('\n/AcroForm\n')]) });
    await page.locator('#pdfCompressRun').click();
    await page.waitForFunction(() => /Interactive PDF forms/.test(document.getElementById('pdfCompressStatus').textContent));
    assert.equal(await page.locator('#pdfCompressResult').isVisible(), false);
    await page.locator('#pdfCompressFile').setInputFiles({ name: 'Safe.pdf', mimeType: 'application/pdf', buffer: original });
    await page.locator('#pdfCompressRun').click();
    await page.waitForFunction(() => !document.getElementById('pdfCompressDownload').hidden);
    await page.evaluate(() => document.body.classList.remove('ent-authenticated'));
    await page.waitForFunction(() => document.getElementById('pdfCompressFile').files.length === 0);
    assert.equal(await page.locator('#pdfCompressResult').isVisible(), false, 'output cleared after sign-out');
    assert.equal(await page.locator('#pdfCompressDownload').getAttribute('href'), null, 'blob link revoked after sign-out');
    assert.equal(await page.locator('#pdfCompressRun').isDisabled(), true);

    assert.deepEqual(errors, [], 'no uncaught PDF utility errors');
    assert.deepEqual(blocked, [], 'no files or other data transmitted through network requests');
    console.log('PDF utilities Chromium PASS: local-only lossless optimize, best-effort target, A4 automatic portrait/landscape, custom inches, signed/forms refusal, download and sign-out cleanup.');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
