/* Full legacy R-00–R-05 Supabase migration acceptance; synthetic isolated browser. */
'use strict';
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve('public');
const vendor=[
 [/\/jszip@/,'jszip/dist/jszip.min.js'],[/\/pizzip\//,'pizzip/dist/pizzip.js'],
 [/\/docxtemplater\//,'docxtemplater/build/docxtemplater.js'],[/\/file-saver@/,'file-saver/dist/FileSaver.min.js'],
 [/\/papaparse@/,'papaparse/papaparse.min.js'],[/\/pdf-lib@/,'pdf-lib/dist/pdf-lib.min.js'],
 [/\/xlsx@/,'xlsx/dist/xlsx.full.min.js'],[/\/chart\.js@/,'chart.js/dist/chart.umd.js']
];
(async()=>{
 const browser=await chromium.launch({headless:true});
 const page=await browser.newPage({viewport:{width:1366,height:900}});
 page.setDefaultTimeout(18000);
 const server=process.env.SAFWAT_SERVER_REPORTS==='1';
 const large=process.env.SAFWAT_LARGE_REPORTS==='1';
 const pageErrors=[],forbidden=[];
 page.on('pageerror',e=>pageErrors.push(e.message));
 await page.addInitScript(({large,server})=>{
   const uuid='11111111-1111-4111-8111-111111111111',mail='admin@example.invalid';
   const user={id:uuid,email:mail,email_confirmed_at:'2026-12-17T00:00:00Z',user_metadata:{full_name:'Synthetic Admin'}};
   const profile={user_id:uuid,email:mail,display_name:'Synthetic Admin',role:'super_admin',approval_status:'approved',
     disabled:false,client_scopes:null,email_verified:true};
   const cases=Array.from({length:8},(_,i)=>({
     id:'RC-'+String(i+1).padStart(6,'0'),client:'DEMO CLIENT',
     name:'SYNTHETIC CANDIDATE '+i,position:'TEST POSITION',
     passport:'SYNTHETIC-'+i,nationality:'FILIPINO',stage:i===7?'DEPLOYED':'PENDING OFFER LETTER',
     dateArrivalKsa:i===7?'2026-12-17':'',
     candidateProfileId:'22222222-2222-4222-8222-'+String(i+1).padStart(12,'0'),
     createdAt:'2026-12-17T00:00:00Z',updatedAt:'2026-12-17T00:00:00Z',
     requestDate:'2026-12-17'
   }));
   const visas=[{id:'VR-000001',client:'DEMO CLIENT',visaCategory:'ENGINEER',visaDocumentNumber:'DOC-SHARED-001',fullName:'SYNTHETIC CANDIDATE 0',
     sponsorId:'FAKE-123',visaDocumentNumber:'FAKE-789',passport:'SYNTHETIC-0',
     linkedRecruitmentCaseId:'RC-000001',statusVisa:'UNUSED',expirationDate:'2025-01-01',
     candVisaIssuance:'2026-12-01',createdAt:'2026-12-17T00:00:00Z'}];
   cases[0].linkedVisaId='VR-000001';
   cases[1].linkedVisaId='VR-000002';
   visas.push({id:'VR-000002',client:'OTHER CLIENT',visaCategory:'QUARANTINE TEST',visaDocumentNumber:'DOC-SHARED-001',passport:'SYNTHETIC-1',linkedRecruitmentCaseId:'RC-000002',statusVisa:'UNUSED',createdAt:'2026-12-17T00:00:00Z'});
   if(large){
     for(let i=9;i<=2203;i++){
       cases.push({...cases[2],id:'RC-'+String(i).padStart(6,'0'),passport:'CASE'+i,client:i%2?'DEMO CLIENT':'OTHER CLIENT',name:'SYNTHETIC '+i,candidateProfileId:'22222222-2222-4222-8222-'+String(i).padStart(12,'0')});
     }
     for(let i=3;i<=2671;i++){
       visas.push({...visas[1],linkedRecruitmentCaseId:null,id:'VR-'+String(i).padStart(6,'0'),fullName:'TEST VISA '+i,passport:'TEST'+i,nationality:'FILIPINO',gender:'MALE',visaDocumentNumber:'BLOCK-'+Math.floor(i/12),client:i%2?'DEMO CLIENT':'OTHER CLIENT'});
     }
   }
   const restoring=sessionStorage.getItem('synthetic-restore')==='1';
   let initialRead;
   if(restoring){
     sessionStorage.removeItem('synthetic-restore');
     initialRead=new Promise(resolve=>{window.__finishSessionRead=resolve;});
     window.__loginFrames=0;
     const sample=()=>{
       const gate=document.getElementById('entAuthGate');
       if(gate?.getClientRects().length && getComputedStyle(gate).visibility==='visible')window.__loginFrames++;
       if(!document.body?.classList.contains('ent-authenticated'))requestAnimationFrame(sample);
     };
     requestAnimationFrame(sample);
     if(!large)for(let i=3;i<=45;i++)visas.push({id:'VR-'+String(i).padStart(6,'0'),client:'DEMO CLIENT',statusVisa:'UNUSED',visaCategory:'ENGINEER',createdAt:'2026-12-17T00:00:00Z'});
   }
   let signedIn=restoring,revision=1,failWorkspace=false,fullLoads=0,revisionChecks=0;
   let db={recruitmentCases:cases,visaRecords:visas,campaigns:[],ceoCases:[],customStages:[],meta:{version:1,schemaVersion:4,audit:[],createdAt:'2026-12-17T00:00:00Z'}};
   window.__supabaseTest={setFailWorkspace:v=>failWorkspace=v,get writes(){return this.saved.length;},saved:[],get currentVersion(){return revision;},get fullLoads(){return fullLoads;},get revisionChecks(){return revisionChecks;}};
   window.SafwatSupabase={
     currentUser:async()=>{await initialRead;return signedIn?user:null;},profile:async()=>signedIn?profile:null,
     client:async()=>({auth:{
       getSession:async()=>({data:{session:{access_token:'synthetic'}}}),
       refreshSession:async()=>({data:{session:{access_token:'synthetic'}}}),
       resend:async()=>({error:null}),updateUser:async()=>({error:null})
     }}),
     signIn:async()=>{signedIn=true;return profile;},signOut:async()=>{signedIn=false;},
     signUp:async()=>({}),resetPassword:async()=>true,
     workspaceRevision:async()=>{revisionChecks++;if(failWorkspace)throw Error('Synthetic revision unavailable');return revision;},
     loadWorkspace:async()=>{fullLoads++;if(failWorkspace)throw Error('Synthetic workspace unavailable');if(!signedIn)throw Error('Not authorized');return{version:revision,data:JSON.parse(JSON.stringify(db))};},
     saveWorkspace:async(data,expected)=>{if(!signedIn||expected!==revision)throw Error('Stale Supabase revision');
       const originalIds=db.recruitmentCases.map(c=>c.candidateProfileId);
       if(originalIds.some((id,i)=>data.recruitmentCases[i]?.candidateProfileId!==id))throw Error('Candidate identity changed');
       db=JSON.parse(JSON.stringify(data));revision++;window.__supabaseTest.saved.push(db);return{version:revision};},
     pendingStaff:async()=>[],updateStaff:async()=>({}),candidateHistory:async()=>({processes:[]})
   };
   if(server){
     window.SafwatSupabase.reportPage=spec=>window.readReport(spec);
     window.SafwatSupabase.workspaceRevision=()=>window.readVersion();
     const original=window.SafwatSupabase.client;
     window.SafwatSupabase.client=async()=>({...await original(),rpc(name,args){
       if(name!=='safwat_save_changes')return window.recordRpc(name,args);
       return {abortSignal:()=>window.recordRpc(name,args)};
     }});
   }
 },{large,server});
 if(server)await require('./paging/browser.cjs').install(page);
 await page.route('**/*',route=>{
   const url=new URL(route.request().url());
   if(url.origin==='https://safwat.test'){
     const rel=url.pathname.slice(1)||'supabase-full.html';
     if(rel==='js/supabase-backend.js')return route.fulfill({contentType:'text/javascript',body:'/* Synthetic Supabase backend installed in pre-script */'});
     const file=path.resolve(root,rel),mime=({'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png'})[path.extname(file)]||'application/octet-stream';
     if(!file.startsWith(root+path.sep)||!fs.existsSync(file))return route.fulfill({status:404,body:'Missing test asset'});
     return route.fulfill({contentType:mime,body:fs.readFileSync(file)});
   }
   const match=vendor.find(([p])=>p.test(url.pathname));
   if(match){const file=path.resolve('node_modules',match[1]);if(fs.existsSync(file))return route.fulfill({contentType:'text/javascript',body:fs.readFileSync(file)});}
   if(url.hostname==='fonts.googleapis.com')return route.fulfill({contentType:'text/css',body:''});
   forbidden.push(url.href);return route.abort();
 });
 try{
   await page.goto('https://safwat.test/supabase-full.html',{waitUntil:'load',timeout:25000});
   await page.waitForFunction(()=>!!window.EntAuth?.authInstance);
   assert.equal(await page.locator('.app').evaluate(el=>getComputedStyle(el).visibility),'hidden');
   await page.waitForSelector('#entAuthGate .sf-credit img:visible');
   const credit = page.locator('#entAuthGate .sf-credit');
   assert.equal(await credit.getAttribute('href'),'https://starappleapps.com/');
   assert.match(await credit.innerText(), /Powered by/);
   assert.equal(await credit.locator('img:visible').getAttribute('src'),'/images/starapple-light.png');
   await page.locator('#entAuthEmail').fill('admin@example.invalid');
   await page.locator('#entAuthPassword').fill('synthetic-password');
   await page.locator('#entAuthPrimary').click();
   await page.waitForFunction(()=>document.body.classList.contains('ent-authenticated'));
   if(server)return await require('./paging/browser.cjs').test(page,pageErrors);
   await page.waitForFunction(n=>window.DB?.recruitmentCases?.length===n,large?2203:8);
   assert.equal(await page.evaluate(()=>window.EntRbac?.myRecord?.role),'admin');
   await page.waitForFunction(()=>document.getElementById('entVerifiedRoleStatus')?.textContent.includes('Super Administrator'));
   assert.equal(await page.locator('#entRoleSelect').isVisible(),false,'Legacy self-role editor must be hidden');
   assert.equal(await page.locator('#entRoleSelect').inputValue(),'admin','Server role alias must not be stale Viewer');
   assert.equal(await page.locator('#entAuditClear').isDisabled(),true,'Audit history must not be cleared via old local button');
   assert.equal(await page.evaluate(()=>window.EntSync?.status),'disconnected','Retired Firebase sync must not claim connectivity');
   await page.waitForFunction(()=>document.getElementById('entSyncText')?.textContent==='Supabase connected');
   assert.equal(await page.locator('#entRolePill').evaluate(el=>el.firstChild.textContent),'Role: Super Administrator');
   assert.equal(await page.locator('#entRolePill .ent-super-badge').count(),1);
   if(large){
     const pause=ms=>page.waitForTimeout(ms);
     const active=key=>page.locator('#wsSidebar [data-tab="'+key+'"]').click();
     for(const key of ['visa','pipeline','client-status']){
       await active(key);
       const tracker=key==='client-status', pager=tracker?'tracker':key;
       const filter=tracker?'ctFilter':key+'FilterClient', search=tracker?'ctSearch':key+'Search';
       if(tracker){
         await page.locator('.cs-project').filter({hasText:'DEMO CLIENT'}).first().click();
         await page.locator('#ctCriteria .tracker-field').selectOption('nationality');
         await page.locator('#ctCriteria .tracker-value').selectOption('FILIPINO');
       }
       await page.locator('#'+filter).selectOption(tracker?'PENDING OFFER LETTER':'DEMO CLIENT');
       await page.locator('#'+search).fill(key==='visa'?'TEST':'SYNTHETIC');
       await pause(1100);
       const bar=page.locator('[data-pages="'+pager+'"]');
       if(key==='visa'){
         await page.locator('#vupbStatus').selectOption('UNUSED');
         await page.locator('#vupbSearch').fill('BLOCK');
         await pause(400);
         const count=await page.locator('#vupbBody tbody tr').count();
         assert.ok(count>0&&count<=50);
       }
       await bar.locator('.v-pagination__next button').click();
       await pause(550);
       const box=tracker?'.ct-table-scroll':'#panel-'+key+' .rowlist:has(#'+key+'MainTable)';
       await page.locator(box).evaluate(el=>{
         el.scrollIntoView({block:'center',behavior:'instant'});
         el.scrollTo({top:310,left:180,behavior:'instant'});
       });
       await pause(400);
       const state=()=>page.evaluate(({box,filter,search,pager})=>{
         const el=document.querySelector(box);
         return {x:el?.scrollLeft,y:el?.scrollTop,doc:scrollY,filter:document.getElementById(filter)?.value,
          search:document.getElementById(search)?.value,range:document.querySelector('[data-pages="'+pager+'"]>span')?.textContent,
          first:el?.querySelector('tbody tr')?.innerText.slice(0,68),rows:el?.querySelectorAll('tbody tr').length,
          criterion:document.querySelector('.tracker-value')?.value};
       },{box,filter,search,pager});
       const before=await state();
       assert.ok(before.y>0&&before.x>0&&before.doc>0);
       assert.equal(before.rows,tracker?25:50);
       assert.match(before.range,tracker?/^26–50/:/^51–100/);
       await reloadSession();
       await pause(3900);
       const after=await state();
       if(key==='visa'){
         assert.equal(await page.locator('#vupbStatus').inputValue(),'UNUSED');
         assert.equal(await page.locator('#vupbSearch').inputValue(),'BLOCK');
       }
       assert.equal(await page.evaluate(()=>sessionStorage.getItem('safwat.reload:'+location.pathname)),null);
       assert.ok(Math.abs(before.doc-after.doc)<8);
       assert.deepEqual({...after,doc:0},{...before,doc:0});
       assert.equal(await page.evaluate(()=>window.__supabaseTest.writes),0);
     }
     await page.locator('.tracker-passports').fill('CASE45');
     await reloadSession();
     await page.waitForFunction(()=>document.querySelector('.tracker-passports')?.value==='CASE45');
     assert.equal(await page.locator('#ctRows tr').count(),1);
     await active('operations');
     await page.locator('#opsClient').selectOption('DEMO CLIENT');
     await page.locator('#opsSearch').fill('SYNTHETIC');
     await reloadSession();
     await page.waitForFunction(()=>document.getElementById('opsSearch').value==='SYNTHETIC');
     assert.equal(await page.locator('#opsClient').inputValue(),'DEMO CLIENT');
     // R-00 is intentionally absent from navigation for some profiles.
     if(await page.locator('#wsSidebar [data-tab="database"]').isVisible()){
       await active('database');
       await page.locator('#entHealthPanel [data-tab=control]').click();
       await page.locator('#hpSearch').fill('TEST');
       await reloadSession();
       await page.waitForFunction(()=>document.getElementById('hpSearch')?.value==='TEST');
       await pause(2500);
       assert.equal(await page.locator('#hpSearch').inputValue(),'TEST');
     }
     assert.equal(await page.evaluate(()=>window.__supabaseTest.writes),0);
     await page.evaluate(()=>window.firebase.auth().signOut());
     await page.waitForSelector('#entAuthGate.open');
     assert.equal(await page.evaluate(()=>sessionStorage.getItem('safwat.reload:'+location.pathname)),null);
     assert.deepEqual(pageErrors,[]);
     console.log('Large report refresh PASS: 2,671 visas, 2,203 candidates, filters, scrolling, pages and sign-out');
     return;
   }

   // Observe mutations across the legacy 3s timer and the bridge's 15s
   // server-profile refresh. A snapshot at a single instant cannot detect flicker.
   await page.evaluate(()=>{
     const pill=document.getElementById('entRolePill');
     window.__roleMutations=[];
     window.__roleObserver=new MutationObserver(records=>window.__roleMutations.push(...records.map(r=>r.type)));
     window.__roleObserver.observe(pill,{childList:true,subtree:true,characterData:true});
     window._entApplyUxPolish?.();
   });
   const initialFullLoads=await page.evaluate(()=>window.__supabaseTest.fullLoads);
   await page.waitForTimeout(16000);
   assert.ok(await page.evaluate(()=>window.__supabaseTest.revisionChecks)>0,
     '15-second poll must use an authenticated scalar revision request');
   assert.equal(await page.evaluate(()=>window.__supabaseTest.fullLoads),initialFullLoads,
     'Unchanged revision must not re-download the full workspace on a timer');
   assert.equal(await page.locator('.panel.active').getAttribute('id'),'panel-home','No legacy R-01 timer overrides Overview');
   await page.locator('.sf-segment button[value="UNUSED"]').click();
   assert.equal(await page.locator('#sfRatio').innerText(),'2 of 2 slots');
   assert.equal(await page.locator('#sfPercent').innerText(),'100%');
   await page.locator('#sfTheme').click();
   assert.equal(await page.locator('body').getAttribute('data-appearance'),'dark');
   const mark = page.locator('#wsSidebar .sf-credit img:visible');
   assert.equal(await mark.getAttribute('src'),'/images/starapple-dark.png');
   assert.equal(await mark.evaluate(el=>el.naturalWidth>0),true);
   assert.equal(await page.locator('#wsSidebar .sf-status').count(),0);
   await page.locator('#sfProfile').click();
   assert.equal(await page.locator('#entRolePill').isVisible(),true);
   await page.locator('#sfAccount select[data-appearance-picker]').selectOption('black');
   assert.equal(await mark.getAttribute('src'),'/images/starapple-dark.png');
   await page.keyboard.press('Escape');
   await page.locator('#sfTheme').click();
   assert.equal(await page.locator('body').getAttribute('data-appearance'),'light');
   assert.equal(await mark.getAttribute('src'),'/images/starapple-light.png');
   await page.locator('#wsSidebar [data-tab="guide"]').click();
   const tiles=page.locator('#guideTools button:visible');
   assert.ok(await tiles.count()>10);
   assert.equal(await tiles.first().evaluate(el=>el.getBoundingClientRect().top===el.nextElementSibling.getBoundingClientRect().top),true);
   await page.locator('#guideGroups').getByText('Documents',{exact:true}).click();
   assert.equal(await tiles.count(),3);
   assert.deepEqual(await tiles.locator('.guide-title').allTextContents(),['Offer Letter Creation','PROJECT NEXUS','Offer Signing']);
   await page.locator('#guideSearch').fill('visa');
   assert.equal(await page.locator('#guideTools .guide-empty').isVisible(),true);
   await page.locator('#guideGroups').getByText('All tools').click();
   await page.locator('#guideSearch').fill('R-01 expiry');
   assert.equal(await tiles.count(),1);
   assert.match(await tiles.innerText(),/Visa Report/);
   await page.setViewportSize({width:390,height:844});
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'Guide fits a phone');
   await tiles.press('Enter');
   await page.waitForSelector('#panel-visa.active');
   await page.setViewportSize({width:1366,height:900});
   await page.locator('#wsSidebar [data-tab="home"]').click();
   await page.locator('#wsCollapse').click();
   await page.waitForFunction(()=>document.getElementById('wsSidebar').offsetWidth<100);
   await page.locator('#wsCollapse').click();
   await page.waitForFunction(()=>document.getElementById('wsSidebar').offsetWidth>240);
   await page.setViewportSize({width:390,height:844});
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'Overview fits a phone');
   await page.locator('#wsMenu').click();
   await page.locator('#wsSidebar [data-tab="home"]').click();
   await page.setViewportSize({width:1366,height:900});
   await page.locator('.ws-launch[data-ws-open="visa"]').click();
   await page.waitForSelector('#panel-visa.active');
   const idleSaveStatus=await page.evaluate(()=>window.CLAIRE?.status?.());
   assert.ok(idleSaveStatus?.dbLoaded,'Approved Supabase load should initialize save coordinator');
   assert.equal(idleSaveStatus.loadedRevision,await page.evaluate(()=>window.__supabaseTest.currentVersion),
     'Save indicator reflects the actual authenticated RPC revision, not a hardcoded fixture number');
   assert.equal(await page.evaluate(()=>window.__supabaseTest.writes),0,
     'A current-schema authenticated workspace load and idle refresh must not perform unsolicited writes');
   assert.equal(await page.evaluate(()=>window.DB.visaRecords[0].statusVisa),'UNUSED',
     'An expired recorded visa is not silently altered on Supabase hydration');
   assert.equal(await page.evaluate(()=>window.DB.visaRecords[0].sponsor),undefined,
     'An absent historical sponsor is not backfilled automatically on Supabase');
   assert.equal(await page.evaluate(()=>window.DB.visaRecords[0].candidateVisaDate),undefined,
     'A historical visa date pair must not be silently synchronized on Supabase');
   assert.equal(idleSaveStatus.baselineVerified,true,'Approved Supabase load has a verified baseline');
   assert.equal(idleSaveStatus.lastWrittenVersion,null,'A server read is not a session write');
   assert.equal(idleSaveStatus.unsavedChanges,false,'An untouched authenticated workspace should not show Unsaved changes after initial load and refresh');
   await page.evaluate(()=>{window.DB.recruitmentCases[0]._syntheticUncommittedTest=true;});
   assert.equal(await page.evaluate(()=>window.CLAIRE.status().unsavedChanges),true,'An actual uncommitted local edit must remain flagged');
   await page.evaluate(()=>{delete window.DB.recruitmentCases[0]._syntheticUncommittedTest;});
   assert.equal(await page.evaluate(()=>window.CLAIRE.status().unsavedChanges),false,'Reverted local edit must clear dirty status');
   assert.deepEqual(await page.evaluate(()=>{window.__roleObserver.disconnect();return window.__roleMutations;}),[],'Verified role and SUPER badge must remain unchanged through legacy timers and repeated profile refresh');
   const pathToWorkspace='safwat/databases/main';
   await page.evaluate(async p=>{
     window.__supabaseTest.setFailWorkspace(true);
     try{await window.SafwatSupabaseBridge.read(p,true);}catch(e){}
   },pathToWorkspace);
   await page.waitForFunction(()=>document.getElementById('entSyncText')?.textContent==='Supabase unavailable');
   await page.evaluate(async p=>{
     window.__supabaseTest.setFailWorkspace(false);
     await window.SafwatSupabaseBridge.read(p,true);
   },pathToWorkspace);
   await page.waitForFunction(()=>document.getElementById('entSyncText')?.textContent==='Supabase connected');
   const cfg=page.locator('#entFbConfig');
   if(await cfg.count())assert.equal(await cfg.isVisible(),false,'Firebase config / force push must not appear in Supabase Settings');

   assert.equal(await page.evaluate(()=>window.DB.recruitmentCases[0].linkedVisaId),'VR-000001');
   assert.equal(await page.evaluate(()=>window.DB.recruitmentCases[1].linkedVisaId),'[Link requires review]');
   assert.equal(await page.evaluate(()=>window.DB.visaRecords[1].linkedRecruitmentCaseId),'[Link requires review]');
   assert.equal(await page.evaluate(()=>window.SafwatSupabaseBridge.protectedLinkCount()),2);
   assert.equal(await page.evaluate(()=>window.DB.recruitmentCases[0].candidateProfileId),'22222222-2222-4222-8222-000000000001');
   await page.waitForFunction(()=>!document.getElementById('wsDataQualityNav').hidden);
   await page.locator('#wsDataQualityNav').click();
   await page.waitForFunction(()=>document.querySelectorAll('#wsQualityMetrics strong').length===6);
   assert.deepEqual(await page.locator('#wsQualityMetrics strong').allTextContents(),['8','2','8','2','2','0'],
     'Admin-only HR-02 counts remain based on authorized, protected records');
   await page.locator('#wsQualitySearch').fill('other');
   assert.equal(await page.locator('#wsQualityRows tr').count(),1);
   assert.match(await page.locator('#wsQualityRows').innerText(),/OTHER CLIENT/);
   assert.doesNotMatch(await page.locator('#panel-data-quality').innerText(),/SYNTHETIC-0|SYNTHETIC-1|FAKE-123/,
     'Data quality review does not leak passports or sponsor IDs');
   await page.locator('#wsQualitySearch').fill('');
   // This is a presentation gate; server-enforced client RLS and RPC checks
   // remain authoritative even if a malicious browser tampers with this UI.
   await page.evaluate(()=>{ window.EntRbac.myRecord.verifiedRole='viewer'; document.body.classList.toggle('synthetic-role-transition'); });
   await page.waitForFunction(()=>document.getElementById('wsDataQualityNav').hidden && document.querySelectorAll('#wsQualityMetrics strong').length===0);
   assert.equal(await page.locator('#wsQualitySearch').inputValue(),'','Role downgrade clears the previous admin-only search');
   await page.evaluate(()=>{ window.EntRbac.myRecord.verifiedRole='super_admin'; document.body.classList.toggle('synthetic-role-transition'); });
   await page.waitForFunction(()=>!document.getElementById('wsDataQualityNav').hidden);
   await page.locator('#wsSidebar [data-tab="visa"]').click();
   await page.waitForSelector('#panel-visa.active');
   // Regress the live Supabase route, not just an isolated form. Retired
   // Firebase locks must never block R-01 or show a phantom Force override.
   await page.evaluate(()=>{
     window.EntLocks.remoteLocks['VR-000001']={
       uid:'synthetic-other-actor',name:'Other test user',
       since:0,expires:Date.now()+60000
     };
     window.openVisaForm('VR-000001');
   });
   await page.waitForFunction(()=>document.getElementById('modalOverlay')?.style.display==='flex');
   assert.equal(await page.locator('#modalOverlay .ent-lock-banner').count(),0,
     'Supabase visa editor must not display abandoned Firebase locks');
   assert.equal(await page.locator('#entLockForceBtn').count(),0,
     'Supabase revision protection replaces Force override');
   assert.equal(await page.locator('#vf_fullName').isEnabled(),true,
     'A verified administrator can edit without phantom legacy lock');
   // Keep the currently open verified R-01 form, without a second open,
   // to test the UNUSED/USED visual requirement without any real write.
   await page.locator('#vf_fullName').fill('');
   await page.locator('#vf_linkedCase').selectOption('');
   await page.locator('#vf_statusVisa').selectOption('UNUSED');
   assert.equal(await page.locator('#vf_fullName').evaluate(el=>el.classList.contains('ent-field-error')),false,
     'Unassigned UNUSED inventory visa needs no candidate name');
   await page.locator('#vf_statusVisa').selectOption('USED');
   assert.equal(await page.locator('#vf_fullName').evaluate(el=>el.classList.contains('ent-field-error')),true,
     'USED visa still needs a candidate name');
   await page.locator('#vf_statusVisa').selectOption('UNUSED');
   assert.equal(await page.locator('#vf_fullName').evaluate(el=>el.classList.contains('ent-field-error')),false);
   await page.evaluate(()=>window.closeModal());

   // Recreate the reported production failure: a prior rejected local draft
   // changed the Client, while the original Supabase visa identity is intact.
   // Opening the R-01 editor must recover the verified Client WITHOUT writing
   // until the user explicitly saves their other form changes.
   await page.evaluate(()=>{
     window.DB.visaRecords.find(v=>v.id==='VR-000001').client='MISTAKEN CLIENT';
     window.openVisaForm('VR-000001');
   });
   await page.waitForFunction(()=>document.getElementById('modalOverlay')?.style.display==='flex');
   assert.equal(await page.locator('#vf_client').inputValue(),'MISTAKEN CLIENT');
   assert.equal(await page.locator('#vf_client').isEditable(),true,'Existing visa Client must be editable');
   assert.match(await page.locator('[data-safwat-client-edit]').innerText(),/this visa only/i);
   await page.locator('#vf_client').fill('DEMO CLIENT');
   assert.equal(await page.evaluate(()=>window.__supabaseTest.writes),0,'Form open must not silently save');
   await page.locator('#vf_notes').fill('Synthetic visa note after Client recovery');
   await page.locator('#vf_saveBtn').click();
   await page.waitForFunction(()=>window.__supabaseTest.writes>0);
   assert.equal(await page.evaluate(()=>window.__supabaseTest.saved.at(-1).visaRecords.find(v=>v.id==='VR-000001').client),
     'DEMO CLIENT','Server CAS must receive the original Client');
   assert.equal(await page.evaluate(()=>window.__supabaseTest.saved.at(-1).visaRecords.find(v=>v.id==='VR-000001').notes),
     'Synthetic visa note after Client recovery','Other edited visa fields must be persisted');
   await page.evaluate(()=>window.closeModal());

   // Both visas share one document number. Editing Client on one visible row
   // must NOT modify the other, and Save must persist only explicitly edited
   // fields (including no date rewrites).
   await page.locator('#vdViewBtn').click();
   await page.waitForFunction(()=>document.querySelectorAll('#vdGrid tbody tr').length===2);
   await page.waitForTimeout(1100); // ensure Phase 3 auto-fill hook is installed
   const clients=page.locator('#vdGrid tbody tr [data-f="client"]');
   assert.deepEqual(await clients.evaluateAll(nodes=>nodes.map(n=>n.value)),['DEMO CLIENT','OTHER CLIENT']);
   await clients.nth(1).fill('ONE ROW ONLY');
   await clients.nth(1).press('Tab');
   assert.deepEqual(await clients.evaluateAll(nodes=>nodes.map(n=>n.value)),['DEMO CLIENT','ONE ROW ONLY'],
     'Client must never autofill across rows sharing a document');
   await clients.nth(1).fill('OTHER CLIENT');
   const categories=page.locator('#vdGrid tbody tr [data-f="visaCategory"]');
   await categories.nth(1).fill('SECOND-ROW-ONLY');
   const beforeGrid=await page.evaluate(()=>window.__supabaseTest.writes);
   await page.locator('#vdSave').click();
   await page.waitForTimeout(1400);
   console.log('R01 grid save diagnostic (synthetic only):',JSON.stringify(await page.evaluate(()=>({
     writes:window.__supabaseTest.writes,
     state:window.CLAIRE?.status?.(),
     changed:[...document.querySelectorAll('#vdGrid [data-edited]')].map(e=>({field:e.dataset.f,rec:e.closest('tr')?.dataset.rec,value:e.value})),
     second:window.DB.visaRecords[1]?.visaCategory
   }))));
   await page.waitForFunction(n=>window.__supabaseTest.writes>n,beforeGrid);
   const snapshot=await page.evaluate(()=>window.__supabaseTest.saved.at(-1).visaRecords.map(
     v=>({id:v.id,client:v.client,category:v.visaCategory})));
   assert.deepEqual(snapshot,[
     {id:'VR-000001',client:'DEMO CLIENT',category:'ENGINEER'},
     {id:'VR-000002',client:'OTHER CLIENT',category:'SECOND-ROW-ONLY'}
   ],'Only edited visa row must change in the confirmed cloud save');
   await page.locator('#vdClose').click();

   await page.locator('[data-tab="client-status"]').first().click();
   await page.waitForSelector('.cs-project');
   await page.locator('.cs-project').filter({hasText:'DEMO CLIENT'}).first().click();
   // R-05 new applicant must open within the currently visible project.
   const countBeforeAdd=await page.evaluate(()=>window.DB.recruitmentCases.length);
   await page.waitForSelector('#ctAddApplicant:visible');
   await page.locator('#ctAddApplicant').click();
   await page.waitForSelector('#ctProject #ctInlineEditor #rcOverlay.open');
   assert.equal(await page.locator('#ctProject #rc_client').inputValue(),'DEMO CLIENT');
   await page.locator('#rc_name').fill('SYNTHETIC UNSAVED ADD DRAFT');
   assert.equal(await page.locator('#rc_name').inputValue(),'SYNTHETIC UNSAVED ADD DRAFT');
   await page.locator('#ctAddApplicant').click();
   await page.waitForFunction(()=>!document.getElementById('rcOverlay').classList.contains('open'));
   assert.equal(await page.locator('#ctProfile #ctInlineEditor').count(),1,
     'shared form mount returns to R-05 applicant profile');
   assert.equal(await page.evaluate(()=>window.DB.recruitmentCases.length),countBeforeAdd,
     'cancelled candidate must not be persisted');

   // R-05 Batch Add must be available only to a verified editor on a
   // selected project. It must not silently import candidates for others.
   await page.waitForSelector('#ctBatchAddApplicants:visible');
   await page.locator('#ctBatchAddApplicants').click();
   await page.waitForFunction(()=>document.querySelector('#modalOverlay')?.style.display==='flex');
   assert.match(await page.locator('#modalTitle').innerText(),/Batch Add Applicants.*DEMO CLIENT/);
   await page.locator('input[name="bac_mode"][value="paste"]').check();
   const bad='Name\tNationality\tPosition\tClient\tPassport\nBATCH OTHER\tEGYPTIAN\tTEST\tOTHER CLIENT\tSYN-PASS-001';
   await page.locator('#bac_pasteArea').fill(bad);
   await page.locator('#bac_previewBtn').click();
   assert.match(await page.locator('#bac_previewSummary').innerText(),/Client differs/);
   assert.equal(await page.locator('#bac_confirmBtn').isDisabled(),true);
   assert.equal(await page.evaluate(()=>window.DB.recruitmentCases.length),countBeforeAdd,
     'cross-client pasted row never mutates the database');
   const correct='Name\tNationality\tPosition\tClient\tPassport\nSYNTHETIC BATCH ONE\tFILIPINO\tWELDER\tDEMO CLIENT\tBATCH001\nSYNTHETIC BATCH TWO\tEGYPTIAN\tTECHNICIAN\t\tBATCH002';
   await page.locator('#bac_pasteArea').fill(correct);
   await page.locator('#bac_previewBtn').click();
   assert.match(await page.locator('#bac_previewSummary').innerText(),/2 candidate\(s\) recognized/);
   assert.equal(await page.locator('#bac_confirmBtn').isEnabled(),true);
   await page.locator('#bac_confirmBtn').click();
   await page.waitForFunction(()=>document.querySelector('#modalOverlay')?.style.display==='none',{},{timeout:15000});
   await page.waitForFunction(()=>window.DB.recruitmentCases.filter(c=>/^SYNTHETIC BATCH/.test(c.name)).length===2);
   const imported=await page.evaluate(()=>window.DB.recruitmentCases.filter(c=>/^SYNTHETIC BATCH/.test(c.name)).map(c=>({client:c.client,passport:c.passport})));
   assert.deepEqual(imported,[{client:'DEMO CLIENT',passport:'BATCH001'},{client:'DEMO CLIENT',passport:'BATCH002'}]);
   assert.equal(await page.evaluate(()=>window.DB.recruitmentCases.length),countBeforeAdd+2,
     'batch import is one confirmed two-row addition, not duplicate retries');

   await page.locator('#ctRows [data-ct-ordinal]').first().click();
   await page.waitForSelector('#ctEditApplicant:visible');
   await page.locator('#ctEditApplicant').click();
   await page.waitForSelector('#rcOverlay.open');
   await page.locator('#rc_name').fill('UNSAVED SYNTHETIC DRAFT');
   // The real system refreshes its server-verified profile object. A new
   // profile object for the SAME verified person is not an authorization loss.
   await page.evaluate(()=>{window.EntRbac.myRecord={...window.EntRbac.myRecord};});
   await page.waitForTimeout(5700);
   assert.equal(await page.locator('#rcOverlay.open').count(),1,
     'R-05 editor must remain open beyond the reported five-second auto-close');
   assert.equal(await page.locator('#rc_name').inputValue(),'UNSAVED SYNTHETIC DRAFT');
   await page.locator('#ctEditApplicant').click();
   await page.waitForFunction(()=>!document.getElementById('rcOverlay').classList.contains('open'));

   // Fake real transferred-byte reports and confirm 100 only after the save.
   await page.evaluate(()=>{
     window.SafwatSupabase.uploadAndLinkVisa=async(data,rev,id,file,report)=>{
       report('verifying',0);report('uploading',0);report('uploading',70);
       await new Promise(resolve=>{window.__resolveVisaUpload=resolve;});
       report('linking',97);report('saved',100);
       return {commit:{version:rev+1},storagePath:'visas/VR-000001/synthetic.pdf'};
     };
   });
   await page.locator('#ctVisaPdfInput').setInputFiles({
     name:'synthetic-visa.pdf',mimeType:'application/pdf',
     buffer:Buffer.from('%PDF-1.4\\nSynthetic staging-only test document\\n')
   });
   await page.waitForSelector('#ctPdfUploadProgress:not([hidden])');
   assert.match(await page.locator('#ctPdfUploadProgress').innerText(),/Uploading PDF/);
   assert.equal(await page.locator('#ctPdfUploadProgress [role="progressbar"]').getAttribute('aria-valuenow'),'70',
     'Upload progress follows the transferred bytes, not fabricated completion');
   assert.match(await page.locator('#ctPdfUploadGlobal').innerText(),/70%/);
   await page.evaluate(()=>window.__resolveVisaUpload());
   await page.waitForFunction(()=>document.querySelector('#ctPdfUploadProgress [role="progressbar"]')?.getAttribute('aria-valuenow')==='100');
   await page.waitForFunction(()=>document.getElementById('ctPdfUploadProgress')?.hidden===true);
   assert.match(await page.locator('#ctPdfStatus').innerText(),/uploaded to Supabase and linked/);
   const previewDir='/tmp/safwat-hrms-synthetic';fs.mkdirSync(previewDir,{recursive:true});
   await page.locator('[data-tab="home"]').first().click();
   await page.locator('#sfProfile').click();
   await page.locator('#sfAccount [data-appearance-picker]').selectOption('light');
   assert.equal(await page.locator('#entRolePill').evaluate(el=>el.scrollWidth<=el.clientWidth+1),true,'Verified role is fully visible');
   await page.keyboard.press('Escape');
   await page.screenshot({path:path.join(previewDir,'overview-light-desktop.png'),animations:'disabled'});
   for(const tab of ['home','pipeline','visa','operations','client-status','handover']){
     await page.locator('[data-tab="'+tab+'"]').first().click();
     assert.equal(await page.evaluate(()=>document.body.classList.contains('ent-authenticated')),true,'Authorization remained active: '+tab);
   }
   assert.deepEqual(await page.locator('#wsHandoverMetrics strong').allTextContents(),['1','1','0','1']);
   await page.screenshot({path:path.join(previewDir,'handover-light-desktop.png')});
   await page.setViewportSize({width:390,height:844});
   await page.waitForFunction(()=>document.getElementById('wsSidebar').getBoundingClientRect().right<=1);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'Handover mobile page contains its table');
   await page.screenshot({path:path.join(previewDir,'handover-light-mobile.png')});
   await page.setViewportSize({width:1366,height:900});
   await page.locator('#wsHandoverRows button').click();
   assert.equal(await page.evaluate(()=>getPipelineFiltered().length),1);
   await page.locator('#wsPipelineScope button').click();
   // R-00 is deliberately hidden by an existing navigation patch on some viewports.
   const r00=page.locator('[data-tab="database"]').first();
   if(await r00.isVisible())await r00.click();
   else assert.equal(await r00.count(),1,'R-00 remains registered in the full application');
   assert.deepEqual(forbidden.filter(u=>/firebaseio\.com|firebasedatabase\.app|identitytoolkit\.googleapis\.com/.test(u)),[]);
   assert.equal(pageErrors.length,0,'Unexpected full-app script errors: '+pageErrors.slice(0,5).join('; '));
   await page.evaluate(()=>window.firebase.auth().signOut());
   await page.waitForFunction(()=>!document.body.classList.contains('ent-authenticated')&&!window.DB);
   assert.equal(await page.evaluate(()=>window.DB),null);
   assert.equal(await page.locator('#sfTotals').textContent(),'');
   assert.equal(await page.locator('#sfRatio').textContent(),'');
   assert.equal(await page.locator('#sfGreeting').textContent(),'Recruitment overview');
   assert.equal(await page.evaluate(()=>window.CLAIRE.status().dbLoaded),false,'Signed-out CLAIRE must not claim an authorized database');
   assert.equal(await page.evaluate(()=>window.CLAIRE.status().baselineVerified),false,'Sign-out invalidates the prior save baseline');
   await page.waitForFunction(()=>document.getElementById('wsDataQualityNav').hidden && document.querySelectorAll('#wsQualityMetrics strong').length===0);
   assert.equal(await page.locator('#wsQualitySearch').inputValue(),'','HR-02 sensitive search is cleared on signout');
   await page.waitForFunction(()=>document.getElementById('entVerifiedRoleStatus')?.textContent.includes('Sign in'));
   await page.waitForFunction(()=>document.getElementById('entRolePill')?.textContent==='Role: —'&&document.getElementById('entSyncText')?.textContent==='Supabase signed out');

   // Exercise a true page refresh while the synthetic session check is held.
   // The login screen must remain hidden from the very first browser paint.
   // Start the returning staff session at a real phone viewport. A transform
   // on the app would trap the reduced-motion drawer behind its backdrop.
   await page.emulateMedia({reducedMotion:'reduce'});
   await page.setViewportSize({width:390,height:844});
   async function reloadSession(hash){
     // An explicit URL simulates a fresh entry. Otherwise keep the real
     // browser history state so this is a true refresh of the current page.
     await page.evaluate(hash=>{
       if (hash !== undefined) history.replaceState(null,'',location.pathname+hash);
       sessionStorage.setItem('synthetic-restore','1');
     },hash);
     await page.reload({waitUntil:'load'});
     await page.waitForFunction(()=>window.EntAuth?.authInstance && window.__finishSessionRead);
     assert.equal(await page.locator('#entAuthGate').isVisible(),false);
     assert.equal(await page.locator('.app').isVisible(),false);
     assert.equal(await page.evaluate(()=>document.body.classList.contains('ent-authenticated')),false);
     await page.evaluate(()=>window.__finishSessionRead());
     await page.waitForFunction(n=>window.DB?.visaRecords?.length===n,large?2671:45);
     assert.equal(await page.evaluate(()=>window.__loginFrames),0,'No login frame on an authenticated reload');
   }
   await reloadSession('#r05/project/DEMO%20CLIENT/applicant/0');
   await page.waitForSelector('#panel-client-status.active #ctProfile');
   assert.equal(await page.evaluate(()=>window.__supabaseTest.writes),0);
   await page.locator('#wsMenu').click();
   await page.locator('#wsSidebar [data-tab="guide"]').click();
   assert.equal(new URL(page.url()).hash,'','Leaving an applicant clears the old deep link');
   await page.locator('#guideSearch').fill('visa');
   assert.deepEqual(await page.evaluate(()=>JSON.parse(JSON.stringify(history.state.safwatView))),{page:'guide',board:false});
   await reloadSession();
   await page.waitForSelector('#panel-guide.active #guideTools button:visible');
   await page.waitForFunction(()=>document.getElementById('guideSearch').value==='visa');
   await reloadSession('');
   await page.waitForSelector('#panel-home.active');
   await page.waitForFunction(()=>document.querySelector('#sfRatio')?.textContent.includes('45 slots'));
   await page.locator('#wsMenu').click();
   await page.waitForSelector('#wsMenu[aria-expanded="true"]');
   await page.locator('#wsSidebar [data-tab="home"]').click();
   await page.setViewportSize({width:1366,height:900});
   await page.emulateMedia({reducedMotion:'no-preference'});
   await page.locator('#wsSidebar [data-tab="visa"]').click();
   await reloadSession();
   await page.waitForSelector('#panel-visa.active #visaMainTable tbody tr:nth-child(10)');
   await page.waitForSelector("#vupbSection");
   for (const collapsed of [false,true]){
     if(collapsed) await page.locator('#wsCollapse').click();
     await page.waitForFunction(collapsed=>collapsed===document.body.classList.contains('ws-rail')&&
        (!collapsed||document.getElementById('wsSidebar').offsetWidth===84),collapsed);
     // Late report cards and the rail transition can shift the list.
     // Recreate the exact overlap before measuring either header.
     await page.waitForFunction(()=>{
       const list=document.getElementById('visaMainTable').closest('.rowlist');
       const shift=list.getBoundingClientRect().top-46;
       if(Math.abs(shift)>2){
         window.scrollBy({top:shift,behavior:'instant'});
         return false;
       }
       if(list.scrollLeft<100||list.scrollTop<50){
         list.scrollLeft=200;list.scrollTop=90;
         return false;
       }
       const bar=document.getElementById('entStickyVisaBar')?.getBoundingClientRect();
       const panel=document.getElementById('panel-visa').getBoundingClientRect();
       const cell=document.querySelector('#visaMainTable thead th:nth-child(2)').getBoundingClientRect();
       return bar?.height>0 && Math.abs(bar.left-panel.left)<2 && Math.abs(bar.width-panel.width)<2 &&
          cell.top>=bar.bottom && cell.top<bar.bottom+15 && cell.left>panel.left && cell.left<panel.left+130;
     });
     // Refresh can rebuild the KPI row between a locator lookup and evaluation.
     await page.waitForFunction(()=>{
       const number=document.querySelector('#entStickyKpiRow .ent-sk-num');
       return number && getComputedStyle(number).fontFamily.includes('Urbanist');
     });
   }
   assert.equal(await page.evaluate(()=>window.__supabaseTest.writes),0);
   await page.locator('#wsSidebar [data-tab="pipeline"]').click();
   await page.locator('#wsBoardToggle').click();
   await reloadSession();
   await page.waitForSelector('#panel-pipeline.active #wsBoard:not([hidden])');
   await page.locator('#wsDataQualityNav').click();
   await reloadSession();
   await page.waitForSelector('#panel-data-quality.active');
   await page.locator('#wsSidebar [data-tab="pdf-resize"]').click();
   await reloadSession();
   await page.waitForSelector('#panel-pdf-resize.active');
   // A history entry is not authority to click an arbitrary control.
   await page.evaluate(()=>history.replaceState({safwatView:{page:'wsSignOut',drawer:'wsSignOut'}},''));
   await reloadSession();
   await page.waitForSelector('#panel-home.active');
   assert.equal(await page.evaluate(()=>window.__supabaseTest.writes),0);
   await page.evaluate(()=>window.firebase.auth().signOut());
   await page.waitForSelector('#entAuthGate.open');
   assert.equal(await page.evaluate(()=>history.state?.safwatView),undefined);
   assert.equal(await page.locator('#entStickyVisaBar').isVisible(),false);
   assert.deepEqual(pageErrors,[]);
   console.log('Supabase full legacy UI synthetic PASS: no Firebase SDK, approved sign-in, R-00–R-05 navigation, server profile and signout.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
