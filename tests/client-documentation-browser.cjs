/* R-05 full documentation tracker: synthetic and network-isolated Chromium acceptance. */
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const source = fs.readFileSync('public/index.html','utf8');
const markup = source.replace(/<!--[\s\S]*?-->/g,'')
  .replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi,'').replace(/<link\b[^>]*>/gi,'');
const fixture = {
  recruitmentCases: [
    { id:'RC-001', name:'SECRET ALPHA NAME', client:'Construction Demo', position:'MASON',
      nationality:'FILIPINO', stage:'VISA ON PROGRESS', passport:'PASSPORT-SECRET-111',
      linkedVisaId:'VR-001', policeClearanceStatus:'Completed', tasheerStatus:'Processing',
      mofaStatus:'Pending', medicalFitDate:'2026-08-01', medicalExpiryDate:'2026-04-30',
      dateOfBirth:'1995-01-01', dateOfferSent:'2026-10-01', probableFlightDate:'2027-01-01',
      updatedAt:'2026-12-11' },
    { id:'RC-002', name:'SECRET SECOND NAME', client:'Construction Demo', position:'DRIVER',
      nationality:'INDIAN', stage:'MEDICAL ON PROGRESS', passport:'PASSPORT-SECRET-222',
      linkedVisaId:'VR-002' },
    { id:'RC-003', name:'FOREIGN CLIENT SECRET', client:'Restaurant Demo', position:'COOK',
      nationality:'BANGLADESHI', passport:'PASSPORT-OTHER', stage:'DEPLOYED',
      linkedVisaId:'VR-002' }
  ],
  visaRecords: [
    { id:'VR-001', client:'Construction Demo', statusVisa:'ALLOCATED',
      linkedRecruitmentCaseId:'RC-001', candidateVisaDate:'2026-11-20',
      candidateVisaExpiration:'2027-02-20', visaNumber:'VISA-SECRET-123',
      mofaApplicationNumber:'MOFA-SECRET-112' },
    { id:'VR-002', client:'Restaurant Demo', statusVisa:'USED',
      linkedRecruitmentCaseId:'RC-003', visaNumber:'OTHER CLIENT VISA' }
  ]
};
(async () => {
  const browser = await chromium.launch({headless:true,
    ...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{})});
  const page = await browser.newPage({viewport:{width:1440,height:900}});
  const errors=[], external=[];
  page.on('pageerror', e=>errors.push(e.message));
  await page.route('**/*',route=>{external.push(route.request().url());route.abort();});
  await page.route('https://safwat.test/',route=>route.fulfill({status:200,contentType:'text/html',body:markup}));
  try {
    await page.goto('https://safwat.test/',{waitUntil:'domcontentloaded'});
    await page.addStyleTag({path:'public/css/client-status.css'});
    await page.addStyleTag({path:'public/css/client-documentation.css'});
    await page.addStyleTag({path:'public/css/client-portal-v2.css'});
    await page.addScriptTag({path:'public/js/toolkit-core.js'});
    await page.addScriptTag({path:'public/js/legacy/004-navigation.js'});
    await page.addScriptTag({path:'public/js/client-status-core.js'});
    await page.addScriptTag({path:'public/js/client-status.js'});
    await page.addScriptTag({path:'public/js/client-documentation-core.js'});
    await page.addScriptTag({path:'public/js/client-documentation.js'});
    await page.evaluate(data=>{
      window.DB=data;
      document.body.classList.add('ent-authenticated');
    },fixture);
    await page.locator('[data-tab="client-status"]').click();
    assert.equal(await page.locator('#ctDirectory').isVisible(),true);
    assert.equal(await page.locator('#ctProject').isVisible(),false);
    await page.locator('.cs-project').filter({hasText:'Construction Demo'}).click();
    assert.equal(await page.locator('#ctDirectory').isVisible(),false);
    assert.equal(await page.locator('#ctProject').isVisible(),true);
    assert.match(page.url(),/#r05\/project\/Construction%20Demo$/);
    assert.match(await page.locator('.ct-bluehead').innerText(),/Applicants/);
    assert.equal(await page.locator('.ct-table-scroll').evaluate(el=>el.scrollWidth>el.clientWidth),true);
    const firstRowCount = await page.locator('#ctRows tr').count();
    if (firstRowCount !== 2) {
      console.error('R-05 tracker diagnostics:', await page.evaluate(() => ({
        selected: document.getElementById('csClient')?.value,
        status: document.getElementById('ctStatus')?.textContent,
        summaryVisible: !document.getElementById('csSummary')?.hidden,
        trackerPresent: !!document.getElementById('ctTracker'),
        authenticated: document.body.classList.contains('ent-authenticated'),
        derivedReportCount: window.SafwatDocumentationCore?.tracking(window.DB,{client:'Construction Demo'})?.rows?.length
      })), errors);
    }
    assert.equal(firstRowCount,2);
    assert.equal(await page.locator('#ctColumns th').count(),21,'20 reference data columns plus View');
    const initial=await page.locator('#ctRows').innerText();
    assert.match(initial,/Applicant 001/);
    assert.match(initial,/••••/);
    assert.match(initial,/Completed/);
    assert.match(initial,/Processing/);
    assert.match(initial,/Not linked/);
    assert.match(initial,/SECRET ALPHA NAME/,'authorized applicant names are visible in staff view');
    assert.doesNotMatch(initial,/PASSPORT-SECRET-111|FOREIGN CLIENT SECRET/);
    await page.locator('#ctRows [data-ct-ordinal="0"]').click();
    assert.equal(await page.locator('#ctProfile').isVisible(),true);
    assert.equal(await page.locator('#ctProject').isVisible(),false);
    for (const heading of ['Passport Details','Medical Information','Additional Information',
      'Visa Information','Flight Information','Remark','Recorded milestones']) {
      assert.match(await page.locator('#ctProfileBody').innerText(),new RegExp(heading));
    }
    assert.match(page.url(),/\/applicant\/0$/);
    assert.doesNotMatch(await page.locator('#ctProfileBody').innerText(),/Expired/,'private medical status must remain hidden until reveal');
    assert.doesNotMatch(await page.locator('#ctProfileBody').innerText(),/PASSPORT-SECRET-111/);
    await page.goBack();
    await page.waitForFunction(()=>!document.querySelector('#ctProject').hidden);
    assert.equal(await page.locator('#ctProfile').isVisible(),false);
    await page.locator('#ctRows [data-ct-ordinal="0"]').click();
    assert.equal(await page.locator('#ctProfile').isVisible(),true);
    await page.locator('#ctClose').click();
    assert.equal(await page.locator('#ctProfile').isVisible(),false);
    await page.locator('#ctReveal').check();
    assert.match(await page.locator('#ctRows').innerText(),/PASSPORT-SECRET-111/);
    assert.match(await page.locator('#ctRows').innerText(),/VISA-SECRET-123/);
    await page.locator('#ctRows [data-ct-ordinal="0"]').click();
    assert.match(await page.locator('#ctProfileBody').innerText(),/PASSPORT-SECRET-111/);
    assert.match(await page.locator('#ctProfileBody').innerText(),/Expired/,'valid recorded medical expiry is shown after reveal');
    await page.locator('#ctClose').click();

    await page.evaluate(()=>{
      const original=URL.createObjectURL.bind(URL);
      URL.createObjectURL=blob=>{
        const u=original(blob);window.__trackerUrl=u;return u;
      };
    });
    await page.locator('#ctDownload').click();
    const redacted=await page.evaluate(async()=>await(await fetch(window.__trackerUrl)).text());
    assert.match(redacted,/Construction Demo/);
    assert.match(redacted,/Police Clearance/);
    assert.match(redacted,/Applicant Reference/);
    assert.match(redacted,/Visa Issued Date/);
    assert.match(redacted,/Last Record Activity/);
    assert.match(redacted,/class="table-scroll"/);
    assert.match(redacted,/class="status ongoing">Ongoing/);
    assert.doesNotMatch(redacted,/Expected visa stamping|Visa inventory status|Manpower status/i);
    assert.doesNotMatch(redacted,/PASSPORT-SECRET|VISA-SECRET|MOFA-SECRET|SECRET ALPHA NAME|FOREIGN CLIENT SECRET|2026-08-01|2026-04-30/);
    assert.doesNotMatch(redacted,/<script|<iframe|<img/i);

    // Exercise the downloaded HTML as a document, not only a string:
    // header cells must be wide enough to read and fit within a local
    // horizontal scroll region on desktop and mobile without clipped text.
    const offline=await browser.newPage({viewport:{width:1280,height:860}});
    try {
      await offline.setContent(redacted,{waitUntil:'domcontentloaded'});
      assert.equal(await offline.locator('thead th').count(),17);
      const wide=await offline.evaluate(()=>{
        const box=document.querySelector('.table-scroll');
        const table=box.querySelector('table');
        const name=table.querySelectorAll('thead th')[1];
        const ref=table.querySelectorAll('thead th')[0];
        const rect=box.getBoundingClientRect();
        return {width:table.getBoundingClientRect().width,
          viewport:window.innerWidth,scrollWidth:box.scrollWidth,
          clientWidth:box.clientWidth,left:rect.left,right:rect.right,
          nameWidth:name.getBoundingClientRect().width,
          referenceWidth:ref.getBoundingClientRect().width};
      });
      assert.ok(wide.scrollWidth>wide.clientWidth,'offline report scrolls, not compresses every column');
      assert.ok(wide.nameWidth>=178 && wide.referenceWidth>=110,
        'candidate and reference columns have legible widths: '+JSON.stringify(wide));
      await offline.setViewportSize({width:390,height:800});
      const narrow=await offline.evaluate(()=>{
        const box=document.querySelector('.table-scroll').getBoundingClientRect();
        const sc=document.querySelector('.table-scroll');
        return {left:box.left,right:box.right,viewport:innerWidth,
          scrollWidth:sc.scrollWidth,clientWidth:sc.clientWidth};
      });
      assert.ok(narrow.left>=-1 && narrow.right<=narrow.viewport+1,
        'report does not overflow phone viewport: '+JSON.stringify(narrow));
      assert.ok(narrow.scrollWidth>narrow.clientWidth,'mobile report retains horizontal scrolling');
      assert.match(await offline.locator('thead').innerText(),/Passport #/);
      assert.match(await offline.locator('tbody').innerText(),/Ongoing/);
    }finally{await offline.close();}


    await page.locator('#csNames').check();
    assert.match(await page.locator('#ctRows').innerText(),/SECRET ALPHA NAME/);
    assert.equal(await page.locator('#ctReveal').isChecked(),true);
    assert.match(await page.locator('#ctProjectTitle').innerText(),/Construction Demo/);
    await page.locator('#ctDownload').click();
    const named=await page.evaluate(async()=>await(await fetch(window.__trackerUrl)).text());
    assert.match(named,/SECRET ALPHA NAME/);
    assert.doesNotMatch(named,/FOREIGN CLIENT SECRET|PASSPORT-SECRET|VISA-SECRET/);
    // Staff can deliberately include passport and MOFA application numbers in
    // an offline file, independently of the on-screen identifier reveal.
    assert.equal(await page.locator('#ctExportDocs').isChecked(),false);
    await page.locator('#ctExportDocs').check();
    await page.locator('#ctDownload').click();
    const approved=await page.evaluate(async()=>await(await fetch(window.__trackerUrl)).text());
    assert.match(approved,/PASSPORT-SECRET-111/);
    assert.match(approved,/MOFA-SECRET-112/);
    assert.match(approved,/SECRET ALPHA NAME/);
    assert.doesNotMatch(approved,/FOREIGN CLIENT SECRET|PASSPORT-OTHER|VISA-SECRET-123/);
    await page.locator('#ctExportDocs').uncheck();
    await page.locator('#ctDownload').click();
    const redactedAgain=await page.evaluate(async()=>await(await fetch(window.__trackerUrl)).text());
    assert.doesNotMatch(redactedAgain,/PASSPORT-SECRET-111|MOFA-SECRET-112/);

    // An internal live link is only a route within the approved staff app; it
    // never publishes a guest token or fetches the entire DB for a customer.
    await page.evaluate(()=>{
      Object.defineProperty(navigator,'clipboard',{configurable:true,
        value:{writeText:async text=>{window.__staffLink=text;}}});
    });
    await page.locator('#ctCopyInternal').click();
    assert.equal(await page.evaluate(()=>window.__staffLink),
      'https://safwat.test/#r05/project/Construction%20Demo');
    // The hosted staff view refreshes from the latest in-memory cloud state.
    await page.evaluate(()=>{
      window.DB.recruitmentCases[0].tasheerStatus='Completed';
    });
    await page.locator('#ctRefresh').click();
    assert.match(await page.locator('#ctRows').innerText(),/Completed/);
    assert.match(await page.locator('#csStatus').innerText(),/latest records loaded/);


    await page.locator('#ctFilter').selectOption('MEDICAL ON PROGRESS');
    assert.equal(await page.locator('#ctRows tr').count(),1);
    await page.locator('#ctFilter').selectOption('');
    await page.locator('#ctSearch').fill('MASON');
    assert.equal(await page.locator('#ctRows tr').count(),1);
    await page.locator('#ctSearch').fill('');

    await page.locator('#ctBackToDirectory').click();
    assert.equal(await page.locator('#ctDirectory').isVisible(),true);
    await page.locator('.cs-project').filter({hasText:'Restaurant Demo'}).click();
    assert.equal(await page.locator('#ctProject').isVisible(),true);
    assert.equal(await page.locator('#ctReveal').isChecked(),false,'identifiers reset on client change');
    assert.equal(await page.locator('#ctExportDocs').isChecked(),false,'recipient document consent resets on client change');
    assert.equal(await page.locator('#ctReveal').isChecked(),false,'sensitive display resets on client change');
    assert.equal(await page.locator('#ctRows tr').count(),1);
    assert.doesNotMatch(await page.locator('#ctRows').innerText(),/SECRET ALPHA NAME|PASSPORT-SECRET-111/);
    await page.locator('#ctRows [data-ct-ordinal="0"]').click();
    assert.doesNotMatch(await page.locator('#ctProfileBody').innerText(),/SECRET ALPHA NAME/);
    await page.evaluate(()=>document.body.classList.remove('ent-authenticated'));
    await page.waitForFunction(()=>document.querySelectorAll('#ctRows tr').length===0);
    assert.equal(await page.locator('#ctProfile').isVisible(),false);
    assert.equal(await page.locator('#ctReveal').isChecked(),false);
    assert.equal(await page.locator('#ctExportDocs').isChecked(),false);
    assert.equal(await page.locator('#ctProfileBody').innerText(),'');
    assert.deepEqual(errors,[],'no page exceptions');
    assert.deepEqual(external,[],'no applicant data sent to a server');
    console.log('R-05 documentation Chromium PASS: tracker, protected IDs, individual profile, explicit client boundaries, redacted exports and sign-out cleanup.');
  } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
