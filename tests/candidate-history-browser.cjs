/* R-05 Candidate History / Reprocessing: synthetic, network-isolated Chromium acceptance. */
'use strict';
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const source=fs.readFileSync('public/index.html','utf8');
const markup=source.replace(/<!--[\s\S]*?-->/g,'')
  .replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi,'')
  .replace(/<link\b[^>]*>/gi,'');
const identity='11111111-1111-4111-8111-111111111111';
const records={
 recruitmentCases:[
  {id:'RC-001',name:'SYNTHETIC PERSON',client:'DEMO ALPHA',passport:'PASSPORT-A',
   nationality:'FILIPINO',position:'TECHNICIAN',createdAt:'2025-01-01T00:00:00Z',
   requestDate:'2025-01-01',stage:'COMPLETED',candidateProfileId:identity,linkedVisaId:'VR-OLD'},
  {id:'RC-002',name:'SYNTHETIC PERSON',client:'DEMO ALPHA',passport:'PASSPORT-B',
   nationality:'FILIPINO',position:'TECHNICIAN',createdAt:'2026-12-01T00:00:00Z',
   requestDate:'2026-12-01',stage:'MEDICAL ON PROGRESS',candidateProfileId:identity,linkedVisaId:'VR-NEW'},
  {id:'RC-003',name:'FOREIGN CLIENT RECORD',client:'DEMO BETA',passport:'PASSPORT-OTHER',
   nationality:'FILIPINO',position:'DRIVER',createdAt:'2024-01-01T00:00:00Z',
   requestDate:'2024-01-01',stage:'DEPLOYED',candidateProfileId:identity}
 ],
 visaRecords:[
  {id:'VR-OLD',client:'DEMO ALPHA',linkedRecruitmentCaseId:'RC-001',statusVisa:'USED'},
  {id:'VR-NEW',client:'DEMO ALPHA',linkedRecruitmentCaseId:'RC-002',statusVisa:'ALLOCATED'}
 ]
};
(async()=>{
 const browser=await chromium.launch({headless:true});
 const page=await browser.newPage({viewport:{width:1280,height:900}});
 const errors=[],external=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',route=>{external.push(route.request().url());route.abort();});
 await page.route('https://safwat.test/',route=>route.fulfill({status:200,contentType:'text/html',body:markup}));
 try{
  await page.goto('https://safwat.test/',{waitUntil:'domcontentloaded'});
  for(const css of ['public/css/client-status.css','public/css/client-documentation.css',
      'public/css/candidate-history.css'])await page.addStyleTag({path:css});
  for(const script of ['public/js/toolkit-core.js','public/js/legacy/004-navigation.js',
     'public/js/client-status-core.js','public/js/client-status.js',
     'public/js/client-documentation-core.js','public/js/visa-pdf-core.js',
     'public/js/candidate-history-core.js','public/js/client-documentation.js'
  ])await page.addScriptTag({path:script});
  await page.evaluate(value=>{window.DB=value;document.body.classList.add('ent-authenticated');},records);
  await page.locator('[data-tab="client-status"]').click();
  await page.locator('.cs-project').filter({hasText:'DEMO ALPHA'}).click();
  await page.locator('#ctRows [data-ct-ordinal="0"]').click();
  const card=page.locator('.ct-candidate-history');
  assert.equal(await card.count(),1);
  assert.match(await card.innerText(),/2 recorded processes/);
  assert.match(await card.innerText(),/VR-OLD/);
  assert.match(await card.innerText(),/VR-NEW/);
  assert.doesNotMatch(await card.innerText(),/DEMO BETA|FOREIGN CLIENT RECORD/);
  assert.equal(await card.locator('.ct-new-process').count(),0,
    'pre-cutover interface may not create a Supabase process through Firebase');
  await card.locator('.ct-history-open').click();
  assert.match(await page.locator('#ctProfileSubtitle').innerText(),/Applicant 002/);
  assert.match(await page.locator('.ct-candidate-history').innerText(),/RC-002/);
  await page.evaluate(()=>{
    window.DB.recruitmentCases=window.DB.recruitmentCases.filter(x=>x.client==='DEMO ALPHA');
    window.SafwatBackendMode='supabase';
    window.SafwatSupabase={candidateHistory:async()=>({
      candidateId:'11111111-1111-4111-8111-111111111111',candidateReference:'CAN-000001'})};
    window.firebase={auth:()=>({currentUser:{uid:'staff-synthetic',emailVerified:true,isAnonymous:false}})};
    window.EntRbac={myRecord:{uid:'staff-synthetic',role:'editor'}};
    window._entStartNewProcess=(source)=>{window.__newProcessSource=source.id;return true;};
  });
  await page.locator('#ctClose').click();
  await page.locator('#ctRefresh').click();
  await page.locator('#ctRows [data-ct-ordinal="1"]').click();
  await page.waitForFunction(()=>document.querySelector('.ct-candidate-id')?.textContent.includes('CAN-000001'));
  assert.match(await page.locator('.ct-candidate-id').innerText(),/CAN-000001/);
  const newBtn=page.locator('.ct-new-process');
  assert.equal(await newBtn.isVisible(),true);
  await newBtn.click();
  assert.equal(await page.evaluate(()=>window.__newProcessSource),'RC-002');
  await page.evaluate(()=>document.body.classList.remove('ent-authenticated'));
  await page.waitForFunction(()=>!document.querySelector('.ct-candidate-history'));
  assert.deepEqual(errors,[]);
  assert.deepEqual(external,[],'history must not exfiltrate applicant data');
  console.log('Candidate History Chromium PASS: 2 processes, distinct visas, scope isolation, secure staged new-process action and sign-out cleanup.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
