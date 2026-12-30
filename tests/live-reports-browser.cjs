'use strict';
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const origin='https://safwahr-workspace.web.app';
const api='https://vmpgfvudnkuxqqwgyorh.supabase.co/functions/v1/safwat-live-reports';
(async()=>{
 const browser=await chromium.launch({headless:true});
 const page=await browser.newPage();
 const errs=[];page.on('pageerror',e=>errs.push(e.message));
 let accessCount=0,caseReads=0,issueForbidden=false;
 const detailed={slug:'client-alpha',displayName:'Synthetic Alpha Project',revision:25,
  updatedAt:'2026-12-21T05:00:00Z',summary:{candidates:1,visas:1,deployed:0,stages:[{label:'Medical Ongoing',count:1}]},
  rows:[{reference:'AAA-001',name:'TEST APPLICANT',passport:'SYN-001',
   position:'Technician',nationality:'Pakistan',stage:'Medical Ongoing',
   medicalDate:'2026-12-10',medicalStatus:'Ongoing',mofaApplication:'SYN-MOFA'}]};
 const aggregated={...detailed,aggregateOnly:true,rows:[]};
 await page.route(origin+'/**',require('./report-assets.cjs'));
 await page.route(api,async route=>{
  const req=route.request(),body=req.postDataJSON();
  accessCount++;
  let status=200,data={};
  if(body.action==='unlock'){
   if(body.password==='safe synthetic password')data={authorized:true,sessionToken:'SYNTHETIC-SESSION',client:'Synthetic Alpha Project'};
   else {status=403;data={error:'Invalid link or password'}}
  }else if(body.action==='data'){
   if(body.slug!=='client-alpha') {status=403;data={error:'Client not allowed'}}
   else if(body.public===true)data=aggregated;
   else if(body.sessionToken==='SYNTHETIC-SESSION'&&!issueForbidden){caseReads++;data=detailed}
   else{status=403;data={error:'Report access revoked'}}
  }else{status=400;data={error:'Invalid action'}}
  await route.fulfill({status,contentType:'application/json',
   headers:{'Access-Control-Allow-Origin':origin},
   body:JSON.stringify(data)});
 });
 await page.goto(origin+'/reports/client-alpha');
 await page.locator('#reportPassword').waitFor();
 assert.equal(await page.locator('#reportData').isVisible(),false,'Never show data before PIN');
 assert.equal(accessCount,0,'No database query before unlock');
 await page.locator('#reportPassword').fill('wrong but long');
 await page.locator('#unlockBtn').click();
 await page.waitForFunction(()=>document.querySelector('#accessMessage')?.textContent.includes('Invalid link'));
 assert.equal(await page.locator('#reportData').isVisible(),false,'Wrong password still locked');
 await page.locator('#reportPassword').fill('safe synthetic password');
 await page.locator('#unlockBtn').click();
 await page.waitForFunction(()=>document.querySelector('#reportData')?.hidden===false);
 assert.equal(await page.locator('#reportTitle').innerText(),'Synthetic Alpha Project');
 assert.match(await page.locator('#tableRows').innerText(),/TEST APPLICANT/);
 assert.match(await page.locator('#tableRows').innerText(),/SYN-MOFA/);
 assert.equal(caseReads,1);
 await page.setViewportSize({width:390,height:844});
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 await page.locator('#filter').fill('no applicant');
 assert.equal(await page.locator('#tableRows tr').count(),0);
 await page.locator('#filter').fill('technician');
 assert.equal(await page.locator('#tableRows tr').count(),1);
 assert.equal(await page.locator('#stageList progress').count(),1);
 await page.setViewportSize({width:1280,height:900});
 await page.locator('#refreshBtn').click();
 await page.waitForFunction(()=>document.querySelector('#notice')?.textContent.includes('Connected'));
 assert.equal(caseReads,2,'Manual refresh reads latest approved scope');
 issueForbidden=true;
 await page.locator('#refreshBtn').click();
 await page.waitForFunction(()=>document.querySelector('#reportData')?.hidden===true);
 assert.equal(await page.locator('#tableRows').innerText(),'','Revocation clears previously visible data');
 assert.equal(await page.evaluate(()=>Boolean(localStorage.getItem('reportToken'))),false);
 await page.goto(origin+'/reports/client-alpha/summary');
 await page.waitForFunction(()=>document.querySelector('#publicSummary')?.hidden===false);
 assert.equal(await page.locator('#accessCard').isVisible(),false,'Public summary has no password gate');
 assert.equal(await page.locator('#tableRows').innerText(),'','Never render private rows on public summary');
 assert.doesNotMatch(await page.locator('#publicSummary').innerText(),/TEST APPLICANT|SYN-MOFA|SYN-001/);
 assert.deepEqual(errs,[]);
 await page.setViewportSize({width:390,height:844});
 assert.equal(await page.locator('#publicSummary').isVisible(),true);
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 console.log('SAFWA reports Chromium PASS: password gate, rejection, refresh, revoke, public aggregate-only and phone.');
 await browser.close();
})().catch(e=>{console.error(e);process.exit(1)});
