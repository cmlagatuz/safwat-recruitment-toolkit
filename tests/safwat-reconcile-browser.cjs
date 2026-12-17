/* Isolated Chromium acceptance for the one-time dual-admin reconciliation route.
 * Never connects to real Supabase/Firebase; all records are synthetic.
 */
'use strict';
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root=path.resolve('public');
(async()=>{
 const browser=await chromium.launch({headless:true});
 const page=await browser.newPage();
 const errors=[],outbound=[];
 page.on('pageerror',e=>errors.push(String(e.message)));
 await page.addInitScript(()=>{
  const UUID='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const user={uid:'test-firebase-admin',email:'c.lagatuz@safwahr.com',emailVerified:true,getIdToken:async()=> 'synthetic'};
  const sb={id:UUID,email:user.email,email_confirmed_at:'2026-12-17T00:00:00Z'};
  const profile={user_id:UUID,role:'super_admin',approval_status:'approved',disabled:false,email_verified:true,client_scopes:null};
  const baseCase={id:'RC-001',client:'SYNTHETIC',createdAt:'2026-12-16',candidateProfileId:'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',name:'SYNTHETIC-OLD'};
  let targetData={recruitmentCases:[baseCase],visaRecords:[{id:'VR-001',client:'SYNTHETIC',createdAt:'2026-12-16',statusVisa:'UNUSED'}],campaigns:[],ceoCases:[],customStages:[],meta:{audit:[]}};
  const legacyCase={id:'RC-002',client:'SYNTHETIC',createdAt:'2026-12-17',name:'SYNTHETIC-NEW'};
  const sourceData={...JSON.parse(JSON.stringify(targetData)),recruitmentCases:[
    {id:baseCase.id,client:baseCase.client,createdAt:baseCase.createdAt,name:baseCase.name},legacyCase
   ],visaRecords:[{id:'VR-001',client:'SYNTHETIC',createdAt:'2026-12-16',statusVisa:'ALLOCATED'}]};
  let sourceRevision=628,targetRevision=1,writes=0;
  window.__scenario={get writes(){return writes;},get sourceRevision(){return sourceRevision;},bumpSource(){sourceRevision++;}};
  window.firebase={
    initializeApp:()=>({}),auth:()=>({
      currentUser:user,
      onAuthStateChanged:(cb)=>{Promise.resolve().then(()=>cb(user));return()=>{};}
    }),
    database:()=>({ref:p=>({once:async()=>({val:()=>{
      if(p==='safwat/databases/main')return {version:sourceRevision,data:sourceData};
      if(p==='safwat/databases/main/version')return sourceRevision;
      if(p==='safwat/users/'+user.uid)return {role:'admin',disabled:false};
      throw Error('Unexpected Firebase path '+p);
    }})})})
  };
  window.SafwatSupabase={
    currentUser:async()=>sb,profile:async()=>profile,
    loadWorkspace:async()=>({version:targetRevision,data:JSON.parse(JSON.stringify(targetData))}),
    saveWorkspace:async(input,expected)=>{
      if(expected!==targetRevision)throw Error('Stale revision');
      targetData=JSON.parse(JSON.stringify(input));
      targetData.recruitmentCases.forEach(c=>{
        if(!c.candidateProfileId)c.candidateProfileId='cccccccc-cccc-4ccc-8ccc-cccccccccccc';
      });
      targetRevision++;writes++;
      return{version:targetRevision};
    }
  };
 });
 await page.route('**/*',route=>{
  const u=new URL(route.request().url());
  if(u.origin==='https://safwat.test'){
    if(u.pathname==='/js/supabase-backend.js')return route.fulfill({contentType:'text/javascript',body:'/* synthetic Supabase */'});
    const file=path.resolve(root,u.pathname.slice(1));if(!file.startsWith(root+path.sep)||!fs.existsSync(file))return route.fulfill({status:404,body:'not found'});
    const type=path.extname(file)==='.js'?'text/javascript':'text/html';return route.fulfill({contentType:type,body:fs.readFileSync(file)});
  }
  if(u.hostname==='www.gstatic.com'&&u.pathname.includes('firebasejs'))return route.fulfill({contentType:'text/javascript',body:'/* synthetic Firebase */'});
  outbound.push(u.hostname);return route.abort();
 });
 try{
  await page.goto('https://safwat.test/supabase-reconcile.html',{waitUntil:'load'});
  const start=page.locator('#state');await assertVisible('Both administrator accounts verified',start);
  await page.locator('#inspect').click();
  await assertVisible('Comparison complete',start);
  assert.match(await page.locator('#metrics').innerText(),/New cases\s*1/);
  assert.match(await page.locator('#metrics').innerText(),/Updated visas\s*1/);
  assert.equal(await page.evaluate(()=>window.__scenario.writes),0,'No write during comparison');
  page.on('dialog',dialog=>dialog.accept());
  await page.locator('#apply').click();
  await assertVisible('Supabase reconciliation completed',start);
  assert.equal(await page.evaluate(()=>window.__scenario.writes),1,'One atomic Supabase save');
  assert.deepEqual(outbound,[],'No real external service calls');
  assert.deepEqual(errors,[],'No unhandled page errors');
  console.log('Safwat synthetic dual-admin reconciliation: PASS');
 }finally{await browser.close();}
 async function assertVisible(message,locator){
  await page.waitForFunction(text=>document.getElementById('state').textContent.includes(text),message,{timeout:10000});
  assert.match(await locator.innerText(),new RegExp(message));
 }
})().catch(e=>{console.error(e);process.exitCode=1;});
