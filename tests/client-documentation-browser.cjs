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
      dateMedicalOutset:'2026-11-01', medicalStatus:'Completed', confirmedFlightDate:'2026-12-24',
      dateOfBirth:'1995-01-01', dateOfferSent:'2026-10-01', probableFlightDate:'2027-01-01',
      updatedAt:'2026-12-11' },
    { id:'RC-002', name:'SECRET SECOND NAME', client:'Construction Demo', position:'DRIVER',
      nationality:'INDIAN', stage:'MEDICAL ON PROGRESS', passport:'PASSPORT-SECRET-222',
      linkedVisaId:'VR-002', dateMedicalOutset:'2026-11-19', medicalStatus:'Reiterate' },
    { id:'RC-003', name:'FOREIGN CLIENT SECRET', client:'Restaurant Demo', position:'COOK',
      nationality:'BANGLADESHI', passport:'PASSPORT-OTHER', stage:'DEPLOYED',
      medicalStatus:'Unfit',
      linkedVisaId:'VR-002' }
  ],
  visaRecords: [
    { id:'VR-001', client:'Construction Demo', statusVisa:'ALLOCATED',
      linkedRecruitmentCaseId:'RC-001', candidateVisaDate:'2026-11-20',
      candidateVisaExpiration:'2027-02-20', visaNumber:'VISA-SECRET-123',
      mofaApplicationNumber:'MOFA-SECRET-112',visaDocumentNumber:'VISA-DOC-EXAMPLE-001',
      sponsorId:'SPONSOR-EXAMPLE-001',visaCategory:'MASON',
      visaCopyFileName:'visa-test.pdf',visaCopyOriginalName:'visa-test.pdf' },
    { id:'VR-002', client:'Restaurant Demo', statusVisa:'USED',
      linkedRecruitmentCaseId:'RC-003', visaNumber:'OTHER CLIENT VISA',
      sponsorId:'FOREIGN SPONSOR SECRET',visaDocumentNumber:'FOREIGN VISA DOC SECRET' }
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
  // Serve the safe same-origin logo from the fixture; privacy assertions still
  // reject all other network requests containing candidate data.
  await page.route('https://safwat.test/images/safwahr-workspace-logo.svg',route=>
    route.fulfill({status:200,contentType:'image/svg+xml',body:fs.readFileSync('public/images/safwahr-workspace-logo.svg')}));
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
    await page.addScriptTag({path:'public/js/visa-pdf-core.js'});
    await page.addScriptTag({path:'public/js/client-documentation.js'});
    await page.addStyleTag({path:'public/css/client-bulk.css'});
    await page.addScriptTag({path:'public/js/client-bulk-core.js'});
    await page.addScriptTag({path:'public/js/client-bulk.js'});
    await page.addStyleTag({path:'public/css/client-quick.css'});
    await page.addScriptTag({path:'public/js/client-quick-core.js'});
    await page.addScriptTag({path:'public/js/client-quick.js'});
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
    assert.equal(await page.locator('#ctAddApplicant').isVisible(),false,'a read-only fixture has no edit access');
    await page.evaluate(()=>{
      window.firebase={auth:()=>({currentUser:{uid:'staff-fixture',emailVerified:true,isAnonymous:false}})};
      window.EntRbac={myRecord:{uid:'staff-fixture',role:'editor'}};
      window._entEditCase=id=>{window.__editorOpened=id==null?'NEW':id;};
      window.openVisaForm=id=>{window.__visaEditorOpened=id;};
    });
    await page.locator('#ctRefresh').click();
    assert.equal(await page.locator('#ctAddApplicant').isVisible(),true);
    await page.locator('#ctAddApplicant').click();
    assert.equal(await page.evaluate(()=>window.__editorOpened),'NEW');
    await page.waitForFunction(()=>!document.querySelector('.cm-toolbar')?.hidden);
    await page.locator('#cmOpen').click();
    await page.locator('#cmPaste').fill('| PASSPORT-SECRET-111 |\n| ---- |\n| PASSPORT-SECRET-222 |\n| PASSPORT-SECRET-111 |\n| PASSPORT-OTHER |');
    await page.locator('#cmFind').click();
    assert.match(await page.locator('#cmSummary').innerText(),/2 matched; 1 not found/);
    assert.match(await page.locator('#cmWarnings').innerText(),/Duplicate pasted values/);
    assert.equal(await page.locator('#cmMatches tbody tr').count(),2);
    assert.doesNotMatch(await page.locator('#cmMatches').innerText(),/FOREIGN CLIENT SECRET/);
    await page.locator('#cmFieldRows .cm-field-key').selectOption('tasheerStatus');
    await page.locator('#cmFieldRows .cm-field-value').selectOption('Completed');
    await page.evaluate(()=>{
      window._entCloudMode=true;
      window.SafwatPersistence={versionFor:()=>1,signature:db=>JSON.stringify(db)};
      window.dbSave=async()=>true;
    });
    await page.locator('#cmPreviewButton').click();
    assert.match(await page.locator('#cmPreviewResult').innerText(),/2 selected; 2 candidates and 2 individual values/);
    await page.locator('#cmApply').click();
    await page.waitForFunction(()=>document.getElementById('cmOverlay').hidden);
    assert.deepEqual(await page.evaluate(()=>window.DB.recruitmentCases.filter(c=>c.client==='Construction Demo').map(c=>c.tasheerStatus)),['Completed','Completed']);
    assert.equal(await page.locator('#cmPaste').inputValue(),'','pasted passport values clear after confirmed save');
    assert.match(await page.locator('#csStatus').innerText(),/Saved 2 changes/);
    // Restore the synthetic fixture so the pre-existing documentation tests
    // continue to assert their unchanged recorded values.
    await page.evaluate(()=>{
      window.DB.recruitmentCases[0].tasheerStatus='Processing';
      delete window.DB.recruitmentCases[1].tasheerStatus;
    });
    await page.locator('#ctRefresh').click();
    await page.locator('#cqOpen').click();
    await page.locator('#cqPaste').fill('Passport Number\tTasheer\nPASSPORT-SECRET-111\tCompleted\nPASSPORT-SECRET-222\tPending');
    await page.locator('#cqPreview').click();
    await page.waitForFunction(()=>!document.getElementById('cqApply').disabled);
    assert.match(await page.locator('#cqPreviewResult').innerText(),/2 applicants matched; 2 candidates and 2 field values/);
    await page.locator('#cqApply').click();
    await page.waitForFunction(()=>document.getElementById('cqOverlay').hidden);
    assert.deepEqual(await page.evaluate(()=>window.DB.recruitmentCases.filter(c=>c.client==='Construction Demo').map(c=>c.tasheerStatus)),['Completed','Pending']);
    assert.equal(await page.locator('#cqPaste').inputValue(),'','confirmed Quick Edit clears local pasted data');
    await page.evaluate(()=>{
      window.DB.recruitmentCases[0].tasheerStatus='Processing';
      delete window.DB.recruitmentCases[1].tasheerStatus;
    });
    await page.locator('#ctRefresh').click();
    await page.locator('#cqOpen').click();
    await page.locator('#cqPaste').fill('Passport Number\tTasheer\nPASSPORT-OTHER\tCompleted');
    await page.locator('#cqPreview').click();
    assert.match(await page.locator('#cqStatus').innerText(),/not found in this client/i);
    assert.equal(await page.locator('#cqApply').isDisabled(),true,'cross-client spreadsheet edits cannot save');
    await page.locator('#cqClose').click();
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
    assert.equal(await page.locator('#ctColumns th').count(),22,'20 live reference columns, Visa PDF, plus View');
    const liveHeaders=await page.locator('#ctColumns').innerText();
    for(const title of ['Passport Number','Medical Date','Medical Status','MOFA Application Number',
      'Biometrics','Deployment Date','Team Member','Recruitment Stage'])
      assert.match(liveHeaders,new RegExp(title),'missing live header '+title);
    assert.doesNotMatch(liveHeaders,/Medical Fit Date|Medical Expiry|Expected Visa Stamping|Work Started|Probable Flight|Passport No\.|Training \/ Finger|Agent \/ Office/);
    assert.equal(await page.locator('#ctRows .ct-stage-pill').count(),2,
      'each live applicant recruitment stage has a colored capsule');
    assert.match(await page.locator('#ctRows .ct-status-good').first().innerText(),/Completed/);
    assert.equal(await page.locator('#ctRows .ct-status-wait').filter({hasText:'Reiterate'}).count(),1,
      'Medical Reiterate is an amber capsule');
    const initial=await page.locator('#ctRows').innerText();
    assert.match(initial,/RC-001/,'recorded applicant identifier is immediately visible to staff');
    assert.match(initial,/PASSPORT-SECRET-111/);
    assert.match(initial,/VISA-SECRET-123/);
    assert.match(initial,/Completed/);
    assert.match(initial,/Processing/);
    assert.match(initial,/Not linked/);
    assert.match(initial,/SECRET ALPHA NAME/,'authorized applicant names are visible in staff view');
    assert.equal(await page.locator('#ctRows [data-ct-pdf-ordinal="0"]').count(),1,
      'linked PDF exposes a View Visa PDF button');
    assert.equal(await page.locator('#ctRows [data-ct-pdf-ordinal="1"]').count(),0,
      'other client visa cannot supply this candidate with a PDF');
    assert.doesNotMatch(initial,/FOREIGN CLIENT SECRET|PASSPORT-OTHER/);
    await page.locator('#ctRows [data-ct-ordinal="0"]').click();
    assert.equal(await page.locator('#ctProfile').isVisible(),true);
    assert.equal(await page.locator('#ctProject').isVisible(),false);
    assert.equal(await page.locator('#ctEditApplicant').isVisible(),true);
    assert.equal(await page.locator('#ctEditVisa').isVisible(),true);
    await page.locator('#ctEditApplicant').click();
    assert.equal(await page.evaluate(()=>window.__editorOpened?.id),'RC-001');
    assert.equal(await page.evaluate(()=>window.__editorOpened?.client),'Construction Demo',
      'R-05 passes the exact selected client case rather than an ambiguous ID');
    await page.locator('#ctEditVisa').click();
    assert.equal(await page.evaluate(()=>window.__visaEditorOpened),'VR-001');
    for (const heading of ['Passport Details','Medical Information','Additional Information',
      'Visa Information','Flight Information','Remark','Recorded milestones']) {
      assert.match(await page.locator('#ctProfileBody').innerText(),new RegExp(heading));
    }
    assert.match(page.url(),/\/applicant\/0$/);
    assert.doesNotMatch(await page.locator('#ctProfileBody').innerText(),/Medical Expiry|Expected Stamping Date|Probable Flight Date|Work Started|Medical validity/);
    assert.match(await page.locator('#ctProfileBody').innerText(),/Medical Status/);
    assert.match(await page.locator('#ctProfileBody').innerText(),/Medical Date/);
    assert.match(await page.locator('#ctProfileBody').innerText(),/Medical Result/);
    assert.doesNotMatch(await page.locator('#ctProfileBody').innerText(),/Medical Fit Date/);
    assert.match(await page.locator('#ctProfileBody').innerText(),/01-Aug-2026/,
      'legacy Medical Fit Date is displayed under the single Medical Result label');
    assert.match(await page.locator('#ctProfileBody').innerText(),/Deployment Date/);
    assert.match(await page.locator('#ctProfileBody').innerText(),/Biometrics/);
    assert.match(await page.locator('#ctProfileBody').innerText(),/PASSPORT-SECRET-111/);
    const visaCard=page.locator('#ctProfileBody .ct-detail-card').filter({hasText:'Visa Information'});
    const visaLabels=await visaCard.locator('dt').allTextContents();
    const categoryAt=visaLabels.indexOf('Visa Category');
    assert.ok(categoryAt>=2,'Visa Category must follow the new fields');
    assert.deepEqual(visaLabels.slice(categoryAt-2,categoryAt),
      ['Visa Document Number','Sponsor ID'],'requested fields precede Visa Category');
    assert.equal(visaLabels.includes('Manpower Status'),false);
    const visaValues=await visaCard.locator('dd').allTextContents();
    assert.equal(visaValues[categoryAt-2].trim(),'VISA-DOC-EXAMPLE-001');
    assert.equal(visaValues[categoryAt-1].trim(),'SPONSOR-EXAMPLE-001');
    assert.equal(visaValues[categoryAt].trim(),'MASON');
    assert.doesNotMatch(await page.locator('#ctProfileBody').innerText(),/FOREIGN SPONSOR SECRET|FOREIGN VISA DOC SECRET/);
    assert.equal(await page.locator('#ctProfileBody').getByRole('button',{name:'Upload Visa PDF'}).isVisible(),true);
    assert.equal(await page.locator('#ctProfileBody').getByRole('button',{name:'View Visa PDF'}).isVisible(),true);
    await page.evaluate(()=>{
      const files=new Map([['visa-test.pdf',new Uint8Array(new TextEncoder().encode('%PDF-1.4\n%%EOF'))]]);
      window.__pdfFiles=files;
      window.ATTACHMENTS_DIR_HANDLE={
        name:'Synthetic secure folder',
        async getFileHandle(name,options){
          if(!files.has(name)&&!options?.create){
            const e=new Error('File not found');e.name='NotFoundError';throw e;
          }
          return {name,
            async getFile(){return new File([files.get(name)],name,{type:'application/pdf'});},
            async createWritable(){return {
              async write(bytes){files.set(name,new Uint8Array(bytes));},
              async close(){}
            };}
          };
        },
        async removeEntry(name){files.delete(name);}
      };
    });
    await page.locator('#ctProfileBody').getByRole('button',{name:'View Visa PDF'}).click();
    await page.waitForFunction(()=>document.getElementById('ctPdfDialog').open);
    assert.match(await page.locator('#ctPdfFrame').getAttribute('src'),/^blob:/);
    await page.locator('#ctPdfClose').click();
    assert.equal(await page.locator('#ctPdfDialog').evaluate(el=>el.open),false);
    assert.equal(await page.locator('#ctPdfFrame').getAttribute('src'),null,
      'preview URL released upon dialog close');
    await page.locator('#ctVisaPdfInput').setInputFiles({
      name:'replacement-visa.pdf',mimeType:'application/pdf',
      buffer:Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF')
    });
    await page.waitForFunction(()=>window.DB.visaRecords.find(v=>v.id==='VR-001').visaCopyFileName!=='visa-test.pdf');
    assert.equal(await page.evaluate(()=>window.DB.visaRecords.find(v=>v.id==='VR-001').visaCopyOriginalName),
      'replacement-visa.pdf','same R-01 linked visa record updated');
    await page.goBack();
    await page.waitForFunction(()=>!document.querySelector('#ctProject').hidden);
    assert.equal(await page.locator('#ctProfile').isVisible(),false);
    await page.locator('#ctRows [data-ct-ordinal="0"]').click();
    assert.equal(await page.locator('#ctProfile').isVisible(),true);
    await page.locator('#ctClose').click();
    assert.equal(await page.locator('#ctProfile').isVisible(),false);
    for(const id of ['#ctReveal','#ctProfileReveal','#csNames'])
      assert.equal(await page.locator(id).count(),0,id+' obsolete checkbox removed');
    assert.match(await page.locator('#ctRows').innerText(),/PASSPORT-SECRET-111/);
    assert.match(await page.locator('#ctRows').innerText(),/VISA-SECRET-123/);
    await page.locator('#ctRows [data-ct-ordinal="0"]').click();
    assert.match(await page.locator('#ctProfileBody').innerText(),/PASSPORT-SECRET-111/);
    assert.doesNotMatch(await page.locator('#ctProfileBody').innerText(),/Manpower Status|Medical Fit Date|Medical Expiry|Expected Stamping Date|Probable Flight Date|Work Started|Medical validity/);
    await page.locator('#ctClose').click();

    await page.evaluate(()=>{
      const original=URL.createObjectURL.bind(URL);
      URL.createObjectURL=blob=>{
        const u=original(blob);window.__trackerUrl=u;return u;
      };
    });
    await page.locator('#ctDownload').click();
    const snapshot=await page.evaluate(async()=>await(await fetch(window.__trackerUrl)).text());
    assert.match(snapshot,/Construction Demo/);
    assert.match(snapshot,/Police Clearance/);
    assert.match(snapshot,/Applicant Reference/);
    assert.match(snapshot,/Visa Issued Date/);
    for(const title of ['Passport Number','Medical Date','Medical Status',
      'MOFA Application Number','Biometrics','Deployment Date','Team Member','Recruitment Stage'])
      assert.match(snapshot,new RegExp(title));
    assert.doesNotMatch(snapshot,/>Probable Flight<|>Passport #<|>MOFA App #</);
    assert.match(snapshot,/2026-11-01/,'authorized Medical Date is included');
    assert.match(snapshot,/class="status done">Completed/);
    assert.match(snapshot,/class="status pending">Reiterate/);
    assert.match(snapshot,/class="status ongoing stage">MEDICAL ON PROGRESS/);
    assert.match(snapshot,/Last Record Activity/);
    assert.match(snapshot,/View Visa PDF/);
    assert.match(snapshot,/safwat-recruitment-toolkit\.web\.app/);
    assert.doesNotMatch(snapshot,/replacement-visa\.pdf|visa-test\.pdf|%PDF-1\.4/);
    assert.match(snapshot,/class="table-scroll"/);
    assert.match(snapshot,/class="status ongoing">Ongoing/);
    assert.doesNotMatch(snapshot,/Expected visa stamping|Visa inventory status|Manpower status/i);
    assert.match(snapshot,/PASSPORT-SECRET-111/,'passport included without a checkbox');
    assert.match(snapshot,/MOFA-SECRET-112/,'linked MOFA application included without a checkbox');
    assert.match(snapshot,/SECRET ALPHA NAME/,'names included without a checkbox');
    assert.doesNotMatch(snapshot,/Withheld|VISA-SECRET-123|FOREIGN CLIENT SECRET|2026-08-01|2026-04-30|SPONSOR-EXAMPLE-001|VISA-DOC-EXAMPLE-001|FOREIGN SPONSOR SECRET|FOREIGN VISA DOC SECRET/);
    assert.equal(await page.locator('#ctExportDocs').count(),0,'obsolete document opt-in must be removed');
    assert.doesNotMatch(await page.locator('#ctTracker').innerText(),/Include passport numbers and MOFA application numbers|Leave unchecked for snapshot reports/);
    assert.doesNotMatch(snapshot,/<iframe|<img/i);
    assert.equal([...snapshot.matchAll(/<script>/g)].length,1);

    // Exercise the downloaded HTML as a document, not only a string:
    // header cells must be wide enough to read and fit within a local
    // horizontal scroll region on desktop and mobile without clipped text.
    const offline=await browser.newPage({viewport:{width:1280,height:860}});
    const offlineRequests=[],offlineErrors=[];
    offline.on('pageerror',error=>offlineErrors.push(error.message));
    offline.on('request',request=>offlineRequests.push(request.url()));
    await offline.route(/^https?:\/\//,route=>route.abort());
    try {
      // Open an actual local HTML file just as a report recipient does.
      const os=require('node:os'),path=require('node:path'),{pathToFileURL}=require('node:url');
      const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'safwat-report-'));
      try{
        const file=path.join(tmp,'report.html');fs.writeFileSync(file,snapshot);
        await offline.goto(pathToFileURL(file).href,{waitUntil:'domcontentloaded'});
      }finally{fs.rmSync(tmp,{recursive:true,force:true});}
      assert.equal(await offline.locator('#reportFilters').isVisible(),true,'hash-pinned script must run in the offline file');
      assert.equal(await offline.locator('tbody tr:visible').count(),2);
      const passport=offline.locator('.tracker-passports');
      await passport.fill('passport-secret-111');
      assert.equal(await offline.locator('tbody tr:visible').count(),1);
      assert.match(await offline.locator('tbody tr:visible').innerText(),/SECRET ALPHA NAME/);
      await passport.fill('passport-secret-111, PASSPORT-SECRET-222\nPASSPORT-OTHER');
      assert.equal(await offline.locator('tbody tr:visible').count(),2);
      assert.match(await offline.locator('#reportFilterCount').innerText(),/Showing 2 of 2/);
      const field=offline.locator('.tracker-field').first();
      const value=offline.locator('.tracker-value').first();
      await field.selectOption('medicalStatus');await value.selectOption('Completed');
      assert.equal(await offline.locator('tbody tr:visible').count(),1);
      await offline.locator('.tracker-add-filter').click();
      await offline.locator('.tracker-field').nth(1).selectOption('position');
      await offline.locator('.tracker-value').nth(1).selectOption('DRIVER');
      assert.equal(await offline.locator('tbody tr:visible').count(),0);
      assert.equal(await offline.locator('#reportFilterEmpty').isVisible(),true);
      await offline.locator('.tracker-remove-filter').nth(1).click();
      assert.equal(await offline.locator('tbody tr:visible').count(),1);
      await offline.locator('.tracker-clear-filter').click();
      assert.equal(await offline.locator('tbody tr:visible').count(),2);
      assert.equal(await passport.inputValue(),'');
      assert.doesNotMatch(await field.innerText(),/Medical Fit Date|Medical Expiry Date|MOFA Processing Status/);
      assert.deepEqual(offlineErrors,[]);
      assert.deepEqual(offlineRequests.filter(url=>!url.startsWith('file:')),[]);

      assert.equal(await offline.locator('thead th').count(),19);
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
      assert.match(await offline.locator('thead').innerText(),/Passport Number/);
      assert.match(await offline.locator('thead').innerText(),/Medical Status/);
    assert.match(await offline.locator('thead').innerText(),/Visa PDF/);
    assert.equal(await offline.locator('.visa-pdf-link').count(),1,
      'offline client report offers a staff-only link but embeds no original PDF');
      assert.doesNotMatch(await offline.locator('thead').innerText(),/Probable Flight/);
      assert.equal(await offline.locator('tbody .status.stage').count(),2);
      assert.match(await offline.locator('tbody').innerText(),/Ongoing/);
    }finally{await offline.close();}


    assert.equal(await page.locator('#csNames').count(),0);
    assert.match(await page.locator('#ctRows').innerText(),/SECRET ALPHA NAME/);
    assert.equal(await page.locator('#ctReveal').count(),0);
    assert.match(await page.locator('#ctProjectTitle').innerText(),/Construction Demo/);
    await page.locator('#ctDownload').click();
    const named=await page.evaluate(async()=>await(await fetch(window.__trackerUrl)).text());
    assert.match(named,/SECRET ALPHA NAME/);
    assert.match(named,/PASSPORT-SECRET-111|MOFA-SECRET-112/);
    assert.doesNotMatch(named,/FOREIGN CLIENT SECRET|PASSPORT-OTHER|VISA-SECRET-123/);
    // Names and identifiers require no additional checkbox.
    assert.match(await page.locator('#ctTracker').innerText(),/Download client tracker/);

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


    const passports=page.locator('#ctCriteria .tracker-passports');
    await passports.fill('passport-secret-111');
    assert.equal(await page.locator('#ctRows tr').count(),1);
    assert.match(await page.locator('#ctRows').innerText(),/SECRET ALPHA NAME/);
    await passports.fill('PASSPORT-SECRET-111\nPASSPORT-SECRET-222; PASSPORT-OTHER');
    assert.equal(await page.locator('#ctRows tr').count(),2);
    await page.locator('#ctCriteria .tracker-field').first().selectOption('medicalStatus');
    await page.locator('#ctCriteria .tracker-value').first().selectOption('Reiterate');
    assert.equal(await page.locator('#ctRows tr').count(),1);
    assert.match(await page.locator('#ctRows').innerText(),/SECRET SECOND NAME/);
    await page.locator('#ctCriteria .tracker-add-filter').click();
    await page.locator('#ctCriteria .tracker-field').nth(1).selectOption('position');
    await page.locator('#ctCriteria .tracker-value').nth(1).selectOption('MASON');
    assert.equal(await page.locator('#ctRows tr').count(),0);
    assert.equal(await page.locator('#ctEmpty').isVisible(),true);
    await page.locator('#ctCriteria .tracker-remove-filter').nth(1).click();
    await page.locator('#ctRefresh').click();
    assert.equal(await page.locator('#ctRows tr').count(),1,'refresh preserves chosen criteria');
    await page.locator('#ctCriteria .tracker-clear-filter').click();
    assert.equal(await page.locator('#ctRows tr').count(),2);
    assert.equal(await passports.inputValue(),'');
    await page.locator('#ctFilter').selectOption('MEDICAL ON PROGRESS');
    assert.equal(await page.locator('#ctRows tr').count(),1);
    await page.locator('#ctFilter').selectOption('');
    await page.locator('#ctSearch').fill('MASON');
    assert.equal(await page.locator('#ctRows tr').count(),1);
    await page.locator('#ctSearch').fill('');

    await passports.fill('PASSPORT-SECRET-111');
    await page.locator('#ctBackToDirectory').click();
    assert.equal(await page.locator('#ctDirectory').isVisible(),true);
    await page.locator('.cs-project').filter({hasText:'Restaurant Demo'}).click();
    assert.equal(await passports.inputValue(),'','search clears on client change');
    assert.equal(await page.locator('#ctProject').isVisible(),true);
    assert.match(await page.locator('#ctRows').innerText(),/FOREIGN CLIENT SECRET|PASSPORT-OTHER/,'selected client details visible immediately');
    assert.equal(await page.locator('#ctRows tr').count(),1);
    assert.equal(await page.locator('#ctRows .ct-status-bad').filter({hasText:'Unfit'}).count(),1,
      'medical Unfit is a red capsule');
    assert.equal(await page.locator('#ctRows .ct-status-good').filter({hasText:'DEPLOYED'}).count(),1,
      'deployed recruitment stage uses green capsule');
    assert.doesNotMatch(await page.locator('#ctRows').innerText(),/SECRET ALPHA NAME|PASSPORT-SECRET-111/);
    await page.locator('#ctRows [data-ct-ordinal="0"]').click();
    assert.doesNotMatch(await page.locator('#ctProfileBody').innerText(),/SECRET ALPHA NAME|SPONSOR-EXAMPLE-001|VISA-DOC-EXAMPLE-001/);
    await page.evaluate(()=>document.body.classList.remove('ent-authenticated'));
    await page.waitForFunction(()=>document.querySelectorAll('#ctRows tr').length===0);
    assert.equal(await page.locator('#ctProfile').isVisible(),false);
    assert.equal(await page.locator('#ctReveal').count(),0);
    assert.equal(await page.locator('#ctProfileBody').innerText(),'');
    assert.equal(await passports.inputValue(),'');
    assert.equal(await page.locator('#ctCriteria .tracker-value option').count(),1);
    assert.deepEqual(errors,[],'no page exceptions');
    assert.deepEqual(external,[],'no applicant data sent to a server');
    console.log('R-05 documentation Chromium PASS: names and identifiers immediate, no privacy controls, client isolation, staff-only view and sign-out cleanup.');
  } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
