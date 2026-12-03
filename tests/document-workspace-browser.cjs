/* Real local document engines with synthetic files. Every network request is blocked. */
const { chromium } = require('playwright');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const PizZip = require('pizzip');
const JSZip = require('jszip');
const { PDFDocument } = require('pdf-lib');
const path = require('node:path');

const source = fs.readFileSync('public/index.html', 'utf8');
const markup = source.replace(/<!--[\s\S]*?-->/g, '').replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, '').replace(/<link\b[^>]*>/gi, '');
function template() {
  const zip = new PizZip();
  zip.file('[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
  zip.file('_rels/.rels', '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
  zip.file('word/document.xml', '<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Offer for {Name_EN}</w:t></w:r></w:p><w:p><w:r><w:t>Position: {Position}</w:t></w:r></w:p><w:p><w:r><w:t>Salary: {Salary} SAR. Food allowance: {Food} SAR.</w:t></w:r></w:p><w:p><w:r><w:br w:type="page"/></w:r></w:p><w:p><w:r><w:t>Terms reviewed by {Name_EN}</w:t></w:r></w:p><w:sectPr/></w:body></w:document>');
  return zip.generate({ type: 'nodebuffer' });
}
async function setup(browser, folders) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  await page.route('**/*', route => route.abort());
  const errors = []; page.on('pageerror', error => errors.push(error.message));
  await page.setContent(markup);
  for (const [, href] of source.matchAll(/<link[^>]*href="(\/css\/[^"?]+)(?:\?[^"\s]*)?"/g)) await page.addStyleTag({ path: 'public' + href });
  await page.evaluate(folders => {
    Object.defineProperty(window, 'showDirectoryPicker', { configurable: true, value: folders ? async () => { window.__pickerCalls = (window.__pickerCalls || 0) + 1; return window.__folder; } : undefined });
    window.saveAs = async (blob, name) => { window.__saved = { name, bytes: Array.from(new Uint8Array(await blob.arrayBuffer())) }; };
    document.body.classList.add('ent-authenticated');
    document.body.dataset.appearance = 'dark';
    document.getElementById('entAuthGate').classList.remove('open');
  }, folders);
  for (const name of ['pizzip/dist/pizzip.js', 'docxtemplater/build/docxtemplater.js', 'papaparse/papaparse.js', 'jszip/dist/jszip.min.js', 'pdf-lib/dist/pdf-lib.min.js']) await page.addScriptTag({ path: require.resolve(name) });
  for (const file of ['public/js/legacy/004-navigation.js', 'public/js/offer-signing-core.js', 'public/js/offer-signing.js', 'public/js/document-workspace.js']) await page.addScriptTag({ path: file });
  return { page, errors };
}
(async () => {
  const browser = await chromium.launch({ headless: true, ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}) });
  try {
    const { page, errors } = await setup(browser, true);
    await page.locator('[data-tab="offer"]').click();
    assert.equal(await page.locator('#panel-offer .dw-layout').count(), 1);
    assert.ok(await page.locator('#wsOfferPreview').isDisabled());
    await page.locator('#offerTemplate').setInputFiles({ name: 'Synthetic.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', buffer: template() });
    await page.locator('#offerCsv').setInputFiles({ name: 'Synthetic.csv', mimeType: 'text/csv', buffer: Buffer.from('Name_EN,Position,Salary,Food\nSynthetic Rami,Welder,1800,300\nليلى Example,"<img src=x onerror=alert(1)>",4500,300') });
    await page.waitForFunction(() => !document.getElementById('wsOfferPreview').disabled);
    assert.equal(await page.locator('#wsOfferCandidate option').count(), 2);
    await page.locator('#wsOfferPreview').click();
    assert.match(await page.locator('#wsOfferText').innerText(), /Salary: 1800 SAR\. Food allowance: 300 SAR/);
    assert.match(await page.locator('#dwOfferPageLabel').innerText(), /1 of 2/);
    if (process.env.SAFWAT_SCREENSHOT_DIR) {
      fs.mkdirSync(process.env.SAFWAT_SCREENSHOT_DIR, { recursive: true });
      await page.screenshot({ path: path.join(process.env.SAFWAT_SCREENSHOT_DIR, 'offer-review-desktop.png'), fullPage: true });
    }
    await page.locator('#dwOfferNext').click();
    assert.match(await page.locator('#wsOfferText').innerText(), /Terms reviewed by Synthetic Rami/);
    assert.ok(await page.locator('#dwOfferNext').isDisabled());
    await page.locator('#wsOfferZoom').selectOption('1.5');
    assert.equal(await page.locator('#wsOfferText').evaluate(el => el.style.fontSize), '1.5rem');
    await page.locator('#wsOfferCandidate').selectOption('1');
    assert.equal(await page.locator('#wsOfferText').innerText(), '');
    await page.locator('#wsOfferPreview').click();
    assert.match(await page.locator('#wsOfferText').innerText(), /ليلى Example/);
    assert.match(await page.locator('#wsOfferText').innerText(), /<img src=x onerror=alert\(1\)>/);
    assert.equal(await page.locator('#wsOfferText img').count(), 0);
    await page.locator('.dw-source-fields summary').click();
    assert.match(await page.locator('#dwOfferFields').innerText(), /4500/);
    await page.locator('#offerRowsTable .offerRowChk[data-i="0"]').uncheck();
    await page.waitForFunction(() => document.getElementById('wsOfferCandidate').options.length === 1);
    await page.locator('#offerGenerateBtn').click();
    await page.waitForFunction(() => window.__saved?.name === 'Offer_Letters.zip');
    const exported = await page.evaluate(() => window.__saved);
    const letters = await JSZip.loadAsync(Buffer.from(exported.bytes));
    assert.deepEqual(Object.keys(letters.files), ['ليلى Example.docx']);
    const generated = new PizZip(await letters.file('ليلى Example.docx').async('nodebuffer'));
    assert.match(generated.file('word/document.xml').asText(), /4500/);
    assert.ok(!generated.file('word/document.xml').asText().includes('{Name_EN}'));

    // A completed ZIP from the previous approved session must not download after revocation,
    // even when a new session has already opened before the async compression finishes.
    await page.evaluate(() => {
      window.__saved = null;
      window.__zipGenerate = JSZip.prototype.generateAsync;
      JSZip.prototype.generateAsync = function (...args) {
        return window.__zipGenerate.apply(this, args).then(blob => new Promise(resolve => {
          window.__releaseZip = () => { resolve(blob); queueMicrotask(() => { window.__zipReleased = true; }); };
        }));
      };
    });
    await page.locator('#offerGenerateBtn').click();
    await page.waitForFunction(() => typeof window.__releaseZip === 'function');
    await page.evaluate(() => document.body.classList.remove('ent-authenticated'));
    await page.waitForFunction(() => offerRows === null);
    await page.evaluate(() => { document.body.classList.add('ent-authenticated'); JSZip.prototype.generateAsync = window.__zipGenerate; window.__releaseZip(); });
    await page.waitForFunction(() => window.__zipReleased === true);
    assert.equal(await page.evaluate(() => window.__saved), null);
    assert.equal(await page.locator('#offerLog').innerText(), 'Waiting for a template and data file…');

    // A delayed parse from an older session must neither replace new data nor relabel its UI.
    await page.evaluate(() => { window.__papaParse = Papa.parse; Papa.parse = (_file, options) => { window.__oldCsv = options; }; });
    await page.locator('#offerCsv').setInputFiles({ name: 'Old-session.csv', mimeType: 'text/csv', buffer: Buffer.from('Name_EN\nObsolete person') });
    await page.waitForFunction(() => !!window.__oldCsv);
    await page.evaluate(() => document.body.classList.remove('ent-authenticated'));
    await page.waitForFunction(() => document.getElementById('offerCsv').files.length === 0);
    await page.evaluate(() => { document.body.classList.add('ent-authenticated'); Papa.parse = window.__papaParse; });
    await page.locator('#offerTemplate').setInputFiles({ name: 'Current.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', buffer: template() });
    await page.locator('#offerCsv').setInputFiles({ name: 'Current.csv', mimeType: 'text/csv', buffer: Buffer.from('Name_EN,Position,Salary,Food\nCurrent synthetic,Welder,1800,300') });
    await page.waitForFunction(() => !document.getElementById('wsOfferPreview').disabled);
    await page.evaluate(() => window.__oldCsv.complete({ data: [{ Name_EN: 'Obsolete person' }], meta: { fields: ['Name_EN'] } }));
    assert.equal(await page.locator('#wsOfferCandidate option').innerText(), 'Current synthetic');
    assert.equal(await page.evaluate(() => offerRows[0].Name_EN), 'Current synthetic');

    await page.locator('[data-tab="offer-signing"]').click();
    assert.ok(await page.locator('#dwPdfEmpty').isVisible());
    const doc = await PDFDocument.create(); doc.addPage([595, 842]); doc.addPage([595, 842]);
    const pdf = Buffer.from(await doc.save());
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRkcAAAAASUVORK5CYII=', 'base64');
    await page.locator('#osPdfs').setInputFiles({ name: 'Synthetic.pdf', mimeType: 'application/pdf', buffer: pdf });
    await page.locator('#osSignature').setInputFiles({ name: 'Synthetic-signature.png', mimeType: 'image/png', buffer: png });
    await page.waitForFunction(() => document.getElementById('osSignatureName').textContent === 'Synthetic-signature.png');
    await page.locator('#osStamp').setInputFiles({ name: 'Synthetic-stamp.png', mimeType: 'image/png', buffer: png });
    await page.waitForFunction(() => document.getElementById('osStampName').textContent === 'Synthetic-stamp.png');
    await page.locator('#osPage').fill('2');
    await page.locator('#osConfirm').check(); await page.locator('#osPreview').click();
    await page.waitForFunction(() => !!document.getElementById('wsPdfFrame').getAttribute('src'));
    assert.match(await page.locator('#wsPdfFrame').getAttribute('src'), /^blob:.*#page=2&zoom=page-width$/);
    await page.locator('#dwPdfZoom').selectOption('125');
    assert.match(await page.locator('#wsPdfFrame').getAttribute('src'), /zoom=125$/);
    await page.locator('#os-signature-x').fill('39');
    await page.waitForFunction(() => !document.getElementById('wsPdfFrame').hasAttribute('src'));
    assert.ok(await page.locator('#dwPdfEmpty').isVisible());
    assert.ok(await page.locator('#dwPdfZoom').isDisabled());
    await page.evaluate(() => { const a = document.getElementById('osPreviewLink'); a.href = 'https://example.invalid/private.pdf'; a.hidden = false; });
    assert.equal(await page.locator('#wsPdfFrame').getAttribute('src'), null);

    await page.locator('[data-tab="merge"]').click();
    assert.equal(await page.locator('#panel-merge .dw-workflow li').count(), 4);
    await page.locator('#mergeKeepOriginals').uncheck();
    assert.ok(await page.locator('#dwMergeWarning').isVisible());
    page.once('dialog', dialog => dialog.dismiss());
    await page.locator('#mergeBtn').click();
    assert.equal(await page.evaluate(() => window.__pickerCalls || 0), 0);
    await page.locator('[data-tab="delete"]').click();
    await page.evaluate(() => {
      window.__removed = [];
      window.__folder = { name: 'Synthetic', async *entries() { yield ['Test.docx', { kind: 'file' }]; yield ['Keep.pdf', { kind: 'file' }]; }, async removeEntry(name) { window.__removed.push(name); } };
    });
    await page.locator('#deleteScanBtn').click();
    await page.waitForFunction(() => document.getElementById('deleteCount').textContent === '1');
    assert.ok(await page.locator('#deleteConfirmBtn').isDisabled());
    await page.locator('#deleteConfirmInput').fill('DELETE');
    await page.locator('#deleteConfirmBtn').click();
    assert.deepEqual(await page.evaluate(() => window.__removed), ['Test.docx']);

    await page.evaluate(() => {
      renameRootHandle = { synthetic: true }; renamePairs = [{ current: 'Private.docx' }]; listResult = ['Private.pdf'];
      document.body.classList.remove('ent-authenticated');
    });
    await page.waitForFunction(() => offerRows === null && offerTemplateBuf === null && renameRootHandle === null && !renamePairs.length && !listResult.length);
    assert.equal(await page.locator('#wsOfferText').innerText(), '');
    assert.equal(await page.locator('#dwOfferFields tbody tr').count(), 0);
    assert.equal(await page.locator('#wsOfferCandidate option').count(), 0);
    assert.equal(await page.locator('#wsPdfFrame').getAttribute('src'), null);
    assert.ok(await page.locator('#offerGenerateBtn').isDisabled());
    await page.evaluate(() => {
      document.body.classList.add('ent-authenticated');
      // Simulate a completed file callback from the discarded session.
      offerRows = [{ Name_EN: 'Previous session' }]; offerSelected = [true];
      logTo('offerLog', 'Late file callback');
    });
    await page.waitForFunction(() => offerRows === null);
    assert.equal(await page.locator('#wsOfferCandidate option').count(), 0);
    assert.deepEqual(errors, []);

    const unsupported = await setup(browser, false);
    await unsupported.page.locator('[data-tab="extract"]').click();
    assert.ok(await unsupported.page.locator('#extractBtn').isDisabled());
    assert.match(await unsupported.page.locator('#dwAccess-extract').innerText(), /unavailable in this browser/);
    for (const width of [1440, 1280, 1024, 768, 390]) {
      await unsupported.page.setViewportSize({ width, height: 1000 });
      await unsupported.page.evaluate(() => {
        document.querySelectorAll('.panel').forEach(panel => panel.classList.remove('active'));
        document.getElementById('panel-offer').classList.add('active');
      });
      assert.ok(await unsupported.page.locator('#wsOfferPreview').isVisible());
      const size = await unsupported.page.locator('.dw-offer-layout').boundingBox();
      const main = await unsupported.page.locator('main').boundingBox();
      assert.ok(size.width <= main.width + 1, 'Offer editor fits available width at ' + width);
    }
    assert.deepEqual(unsupported.errors, []);
    console.log('Document workspace Chromium PASS: actual DOCX merge/text sections/Arabic/escaping/export, source fields and zoom, stale parse and in-flight ZIP revocation, existing signed-PDF preview and invalidation, destructive confirmation, unsupported browser guidance, responsive layout and sign-out cleanup.');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
