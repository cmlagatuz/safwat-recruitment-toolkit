/* Supabase-only staff route: synthetic isolated Chromium sign-in, editing and sign-out. */
'use strict';
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const raw=fs.readFileSync('public/supabase-workspace.html','utf8');
const markup=raw.replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi,'').replace(/<link\b[^>]*>/gi,'');
(async()=>{
 const browser=await chromium.launch({headless:true});
 const page=await browser.newPage({viewport:{width:1200,height:800}});
 const errors=[],blocked=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',route=>{blocked.push(route.request().url());route.abort();});
 await page.route('https://safwat.test/',route=>route.fulfill({status:200,contentType:'text/html',body:markup}));
 try{
  await page.goto('https://safwat.test/',{waitUntil:'domcontentloaded'});
  await page.evaluate(()=>{
   const user={id:'11111111-1111-4111-8111-111111111111',email:'verified@example.invalid'};
   const profile={...user,user_id:user.id,role:'super_admin',approval_status:'approved',email_verified:true,disabled:false,client_scopes:null};
   let authorized=false;
   let doc={version:1,data:{
    recruitmentCases:[{id:'RC-001',name:'SYNTHETIC PERSON',client:'DEMO CLIENT',passport:'SYN-PASSPORT',recruitmentStage:'MEDICAL',position:'TECHNICIAN',createdAt:'2026-12-17T00:00:00.000Z',candidateProfileId:'22222222-2222-4222-8222-222222222222'}],
    visaRecords:[{id:'VR-001',client:'DEMO CLIENT',visaDocumentNumber:'SYN-VISA-1',statusVisa:'UNUSED',linkedRecruitmentCaseId:'RC-001'}],
    campaigns:[],ceoCases:[],customStages:[],meta:{audit:[]}
   }};
   window.__writes=[];
   window.SafwatSupabase={
    currentUser:async()=>authorized?user:null,
    profile:async()=>authorized?profile:null,
    signIn:async()=>{authorized=true;return profile;},
    signUp:async()=>({message:'Verify email'}),
    resetPassword:async()=>true,
    signOut:async()=>{authorized=false;return true;},
    loadWorkspace:async()=>JSON.parse(JSON.stringify(doc)),
    saveWorkspace:async(incoming,expected)=>{
      if(expected!==doc.version)throw Error('stale revision');
      window.__writes.push(JSON.parse(JSON.stringify(incoming)));
      doc={version:doc.version+1,data:JSON.parse(JSON.stringify(incoming))};
      return {version:doc.version};
    },
    candidateHistory:async(candidateId)=>{
      window.__historyCalls=(window.__historyCalls||0)+1;
      return {candidateId,candidateReference:'CAN-000001',processes:[{
        caseId:'RC-001',client:'DEMO CLIENT',name:'SYNTHETIC PERSON',
        position:'TECHNICIAN',createdAt:'2026-12-17T00:00:00.000Z',stage:'MEDICAL'
      }]};
    },
    pendingStaff:async()=>[],
    updateStaff:async()=>({}),
    viewVisaPdf:async()=>new Blob(['%PDF-1.4'],{type:'application/pdf'}),
    uploadAndLinkVisa:async()=>{throw Error('Not tested in this scenario');}
   };
  });
  await page.addScriptTag({path:'public/js/supabase-workspace.js'});
  await page.locator('#email').fill('verified@example.invalid');
  await page.locator('#password').fill('synthetic-password');
  await page.locator('#loginButton').click();
  await page.waitForFunction(()=>!document.getElementById('workspace').hidden);
  assert.equal(await page.locator('#nCases').textContent(),'1');
  assert.equal(await page.locator('#nVisas').textContent(),'1');
  assert.match(await page.locator('#tbody').innerText(),/SYNTHETIC PERSON/);
  await page.locator('#tbody button').filter({hasText:'Candidate History'}).click();
  assert.equal(await page.locator('#historyDialog').isVisible(),true);
  await page.waitForFunction(()=>document.getElementById('historyContent').textContent.includes('CAN')===false &&
    document.getElementById('historyTitle').textContent.includes('CAN-000001'));
  assert.match(await page.locator('#historyContent').innerText(),/RC-001/);
  assert.equal(await page.evaluate(()=>window.__historyCalls),1);
  assert.equal(await page.locator('#historyContent button').count(),2);
  await page.locator('#historyClose').click();
  assert.equal(await page.locator('#historyDialog').isVisible(),false);
  await page.locator('#tbody button').first().click();
  await page.locator('#editDialog [name="position"]').fill('ENGINEER');
  await page.locator('#saveEdit').click();
  await page.waitForFunction(()=>document.getElementById('editDialog').open===false);
  assert.equal(await page.evaluate(()=>window.__writes.length),1);
  assert.equal(await page.evaluate(()=>window.__writes[0].recruitmentCases[0].position),'ENGINEER');
  assert.equal(await page.locator('#revision').textContent(),'2');
  await page.locator('#tbody button').filter({hasText:'Candidate History'}).first().click();
  await page.waitForFunction(()=>document.getElementById('historyTitle').textContent.includes('CAN-000001'));
  await page.locator('#historyContent button').filter({hasText:'Start new process'}).click();
  assert.equal(await page.locator('#reprocessDialog').isVisible(),true);
  assert.equal(await page.locator('#newPosition').inputValue(),'');
  assert.equal(await page.locator('#newName').inputValue(),'SYNTHETIC PERSON');
  assert.equal(await page.locator('#newClient').inputValue(),'DEMO CLIENT');
  await page.locator('#newPosition').fill('SECOND NEW POSITION');
  page.once('dialog',d=>d.accept());
  await page.locator('#createProcess').click();
  await page.waitForFunction(()=>document.getElementById('reprocessDialog').open===false);
  await page.waitForFunction(()=>document.getElementById('nCases').textContent==='2');
  assert.equal(await page.evaluate(()=>window.__writes.length),2);
  const created=await page.evaluate(()=>window.__writes[1].recruitmentCases[1]);
  assert.equal(created.candidateProfileId,'22222222-2222-4222-8222-222222222222');
  assert.equal(created.position,'SECOND NEW POSITION');
  assert.equal(created.client,'DEMO CLIENT');
  assert.equal(created.passport,'SYN-PASSPORT');
  assert.equal(created.passportNumber,undefined);
  assert.equal(created.linkedVisaId,undefined);
  assert.equal(created.stage,undefined);
  assert.equal(created.medicalStatus,undefined);
  assert.equal(await page.locator('#nCases').textContent(),'2');
  assert.equal(await page.locator('#revision').textContent(),'3');
  await page.locator('#visasTab').click();
  assert.match(await page.locator('#tbody').innerText(),/SYN-VISA-1/);
  await page.locator('#adminTab').click();
  assert.equal(await page.locator('#adminArea').isVisible(),true);
  await page.locator('#logout').click();
  await page.waitForFunction(()=>!document.getElementById('login').hidden);
  assert.equal(await page.locator('#tbody tr').count(),0);
  assert.equal(await page.locator('#historyDialog').isVisible(),false);
  assert.equal(await page.locator('#historyContent').textContent(),'');
  assert.equal(await page.evaluate(()=>document.getElementById('account').textContent),'');
  assert.deepEqual(errors,[]);
  assert.deepEqual(blocked,[]);
  console.log('Supabase-only staff route Chromium PASS: authenticated workspace, R-02 edit CAS, R-01 records, admin view, candidate history RPC, separate new-process CAS, and sign-out cleanup.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
