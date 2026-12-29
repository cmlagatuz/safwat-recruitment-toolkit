'use strict';
const assert=require('node:assert/strict');
const calls=[],writes=[];
exports.install=async page=>{
 const db=await require('./setup.cjs')();
 await page.exposeFunction('readVersion',async()=>(await db.query('select revision::int v from workspace_state')).rows[0].v);
 await page.exposeFunction('recordRpc',async(name,args)=>{
   assert.ok(['safwat_project_d','safwat_save_operations','safwat_analysis_page','safwat_staff_tool','safwat_save_changes','safwat_export_page','safwat_change_review'].includes(name));
   if(name==='safwat_save_changes'&&args.request.changes[0].patch.notes==='Conflicting value'){
     const id=args.request.changes[0].rowNo;
     await db.query("update visa_records set data=data||jsonb_build_object('notes','Remote value') where row_no=$1",[id]);
   }
   if(args.request)writes.push(args.request);
   try{
     const data=(await db.query('select '+name+'($1) p',[args.request||args.spec])).rows[0].p;
     if(args.request&&writes.length===1)return {error:{message:'Simulated lost receipt'}};
     return {data};
   }catch(e){if(e.code!=='P4090')console.error(e.message,e.where);return {error:{message:e.message,code:e.code}};}
 });
 await page.exposeFunction('readReport',async spec=>{
   const result=(await db.query('select safwat_report_page($1) p',[spec])).rows[0].p;
   calls.push([spec.section,result.rows.length]);
   return result;
 });
 page.on('pageerror',e=>console.log('Error',e.message.slice(0,180),e.stack?.split('\n')[1]));
};
exports.test=async(page,errors)=>{
 const open=key=>page.locator('#wsSidebar [data-tab="'+key+'"]').click();
 const ready=()=>page.waitForFunction(()=>window.SafwatServer?.ready);
 const reload=async()=>{
   await page.evaluate(()=>sessionStorage.setItem('synthetic-restore','1'));
   await page.reload({waitUntil:'load'});
   await page.waitForFunction(()=>window.__finishSessionRead);
   await page.evaluate(()=>window.__finishSessionRead());
   await page.waitForFunction(()=>document.body.classList.contains('ent-authenticated'));
 };
 await page.waitForTimeout(2500);
 await page.locator('#sfTheme').click();
 await page.waitForTimeout(500);
 await page.waitForFunction(()=>document.querySelector('#sfRatio').textContent.includes('2,671'));
 for(const key of ['visa','pipeline','client-status']){
   await open(key);await ready();
   if(key==='client-status'){
     await page.locator('.sr-projects button').filter({hasText:'DEMO CLIENT'}).click();
     await ready();
   }
   if(key!=='client-status'){
     assert.equal(await page.locator('.rc-stat').count(),key==='visa'?6:7);
     assert.ok(await page.locator('.sr-metrics').evaluate(el=>el.scrollWidth<=el.clientWidth));
     const report=page.locator('.rc-report');
     await report.getByText('Copy view',{exact:true}).click();
     await page.waitForSelector('.rc-content .sr-details');
     await report.getByText('Full table',{exact:true}).click();
     await report.getByText('View Data',{exact:true}).click();
     assert.equal(await page.locator('.rc-sheet tbody tr').count(),50);
     await page.locator('.rc-sheet').getByText('Close',{exact:true}).click();
     if(key==='pipeline'){
       await report.getByText('Stage board',{exact:true}).click();
       await page.waitForSelector('.rc-board button');
       await page.keyboard.press('Escape');
       await report.getByText('Manage Cases (R-03)',{exact:true}).click();
       await page.locator('.pd-body').getByText('0 records',{exact:true}).waitFor();
       await page.keyboard.press('Escape');
     }
   }
   const n=key==='client-status'?25:50;
   await page.waitForFunction(n=>document.querySelectorAll('.sr-table tbody tr').length===n,n);
   if(key==='client-status'){
     await page.locator('.sr-rule select').first().selectOption('nationality');
     await page.locator('.sr-rule select').last().selectOption('FILIPINO');
     await page.waitForTimeout(500);await ready();
     await page.locator('.sr-table').evaluate(t=>t.parentElement.scrollIntoView({block:'start'}));
     assert.ok(await page.locator('.sr-table tr th:last-child').evaluate(th=>getComputedStyle(th).position==='sticky'));
   }
   const search=page.locator('.sr-filters input[type=search]');
   await search.fill('missing');
   await search.fill(key==='visa'?'TEST':'SYNTHETIC');
   await page.waitForTimeout(780);
   await page.locator('[data-pages=server] .v-pagination__next button').click();
   await page.waitForFunction(n=>document.querySelector('[data-pages=server] span')?.textContent.startsWith((n+1)+'–'),n);
   const read=()=>page.evaluate(()=>({search:document.querySelector('.sr-filters input').value,first:document.querySelector('.sr-table tbody tr')?.innerText,top:document.querySelector('.sr-scroll').scrollTop}));
   await page.locator('.sr-scroll').evaluate(el=>el.scrollTop=148);
   assert.ok(await page.evaluate(()=>document.querySelector('.sr-filters').getBoundingClientRect().bottom < document.querySelector('.sr-table th').getBoundingClientRect().top));
   const before=await read();assert.equal(before.top,148);
   await reload();await ready();await page.waitForTimeout(2200);
   assert.deepEqual(await read(),before);
   assert.equal(await page.evaluate(()=>window.__supabaseTest.fullLoads),0);
 }
 await page.locator('.sr-table tbody tr').first().getByText('View',{exact:true}).click();
 await page.waitForSelector('.sr-details');
 for(const key of ['handover','data-quality','operations','guide','pdf-resize','home']){
   await open(key);await ready();assert.equal(await page.evaluate(()=>window.__supabaseTest.fullLoads),0);
 }
 await page.locator('#wsExecutive').click();
 await page.waitForSelector('.pd-kpi');
 assert.equal(await page.locator('.pd-kpi').count(),10);
 assert.equal(await page.locator('.sr-dialog .sr-projects').count(),0);
 await page.locator('.pd-period [data-range=year]').click();
 await page.waitForSelector('.pd-kpi');
 await reload();await ready();
 await page.waitForSelector('.pd-period [data-range=year][aria-pressed=true]');
 await page.locator('.pd-period [data-range=all]').click();
 await page.waitForSelector('.pd-kpi');
 await page.locator('.pd-kpi').first().click();
 await page.waitForSelector('.pd-details tbody tr');
 assert.equal(await page.locator('.pd-details tbody tr').count(),25);
 await page.locator('.pd-details button').first().click();
 await page.locator('.pd-report [aria-label=Breakdown]').selectOption('nationality');
 await page.waitForSelector('.pd-bar');
 await page.locator('.sr-dialog[open]').getByText('Client leaderboard',{exact:true}).click();
 await page.locator('.sr-dialog[open] table').getByText('DEMO CLIENT',{exact:true}).waitFor();
 await page.locator('.sr-dialog[open]').getByText('Close',{exact:true}).click();
 assert.equal(await page.evaluate(()=>window.__supabaseTest.fullLoads),0);
 assert.ok(calls.every(([,n])=>n<=50));assert.deepEqual(errors,[]);
 await open('visa');await ready();
 const edit=async(field,value)=>{
   await page.locator('.sr-table tbody tr').first().getByText('Edit',{exact:true}).click();
   await page.locator('.sr-editor [name='+field+']').fill(value);
   await page.locator('.sr-editor').getByText('Save changes',{exact:true}).click();
 };
 const confirmed=n=>page.waitForFunction(n=>document.getElementById('changeStatus').textContent==='Saved · '+n,n);
 await edit('notes','Local edit');
 await open('pipeline');await ready();
 await confirmed(43);
 assert.equal(writes.length,2);assert.deepEqual(writes[0],writes[1]);
 assert.deepEqual(writes[0].changes[0].patch,{notes:'Local edit'});
 await page.context().setOffline(true);
 await edit('position','New job');
 await page.waitForTimeout(1150);
 assert.equal(writes.length,2);
 await page.context().setOffline(false);
 await confirmed(44);
 assert.deepEqual(writes[2].changes[0].patch,{position:'NEW JOB'});
 await page.waitForTimeout(550);await ready();
 await page.locator('.sr-table thead input').check();
 await page.getByText('Bulk Edit (50)',{exact:true}).click();
 await page.locator('.sr-form label').filter({hasText:'Agency'}).locator('[type=checkbox]').check();
 await page.locator('.sr-form [name=agency]').fill('Demo Agency');
 await page.getByText('Save selected',{exact:true}).click();
 await confirmed(45);assert.equal(writes[3].changes.length,50);
 await open('client-status');await ready();
 await page.locator('.sr-projects button').filter({hasText:'DEMO CLIENT'}).click();await ready();
 await page.locator('.sr-table tbody tr').first().getByText('View',{exact:true}).click();
 await page.locator('.sr-scroll .sr-tools').getByText('Edit',{exact:true}).click();
 await page.locator('.sr-editor [name=notes]').fill('Tracker edit');
 await page.locator('.sr-editor').getByText('Save changes',{exact:true}).click();await confirmed(46);
 await page.waitForTimeout(800);await ready();
 await page.getByText('Back to applicants',{exact:true}).click();await ready();
 await page.locator('.sr-filters input[type=search]').fill('CASE2203');
 await page.waitForTimeout(900);await ready();
 await page.evaluate(()=>{window.showSaveFilePicker=undefined;});
 const pending=page.waitForEvent('download');
 await page.locator('.sr-tools').getByText('Export CSV').click();
 const download=await pending;
 const csv=require('node:fs').readFileSync(await download.path(),'utf8');
 assert.match(csv,/CASE2203/);assert.equal(csv.trim().split('\n').length,2);
 assert.equal(await page.evaluate(()=>window.__supabaseTest.fullLoads),0);
 assert.deepEqual(errors,[]);
 assert.equal(await page.locator('#entDbDiagBanner.ent-visible,#entDbLoadBanner.ent-visible').count(),0);
 await open('visa');await ready();
 await edit('notes','Conflicting value');
 await page.waitForFunction(()=>document.querySelector('#changeStatus').textContent.includes('review'));
 await page.locator('#changeStatus').click();
 await page.getByText('Compare latest values',{exact:true}).click();
 await page.locator('.sr-queue label').filter({hasText:'Remote value'}).waitFor();
 await page.getByText('Apply reviewed choices',{exact:true}).click();
 assert.equal(await page.evaluate(()=>window.SafwatChanges.pending()),false);
 await page.waitForTimeout(650);await ready();
 await edit('notes','Retained after reload');
 await reload();await confirmed(47);await ready();
 assert.equal(await page.evaluate(()=>window.__supabaseTest.fullLoads),0);
 assert.equal(writes.at(-1).changes[0].patch.notes,'Retained after reload');
 assert.equal(await page.getByText('Full workspace',{exact:true}).count(),0);
 await page.locator('#wsBackups').click();
 await page.locator('.sr-dialog[open]').getByText('Create snapshot now').click();
 await page.locator('.sr-dialog[open]').getByText('Complete ZIP').waitFor();
 // Use an in-memory test response to check the real browser disk writer.
 await page.evaluate(()=>{
   window.SafwatSupabase.config={url:'https://safwat.test'};
   window.showSaveFilePicker=undefined;
 });
 await page.route('**/functions/v1/staff-files',route=>{
   assert.equal(route.request().headers().authorization,'Bearer synthetic');
   assert.equal(route.request().postDataJSON().format,'json');
   return route.fulfill({contentType:'application/octet-stream',body:'{"sample":true}SAFWAT-FILE-DONE-v1'});
 });
 const transfer=page.waitForEvent('download');
 await page.locator('.sr-dialog[open]').getByText('Records JSON').click();
 assert.equal(require('node:fs').readFileSync(await (await transfer).path(),'utf8'),'{"sample":true}');
 await page.locator('.sr-dialog[open]').getByText('Close',{exact:true}).click();
 assert.equal(await page.evaluate(()=>window.__supabaseTest.fullLoads),0);
 assert.equal(await page.evaluate(()=>window.__supabaseTest.writes),0);
 await open('client-status');await ready();
 await page.locator('.sr-projects button').filter({hasText:'DEMO CLIENT'}).click();await ready();
 const r05=page.locator('.sr-client-host');
 await r05.getByText('Add Applicant',{exact:true}).click();
 assert.equal(await page.locator('dialog.sr-editor [name=client]').inputValue(),'DEMO CLIENT');
 await page.locator('dialog.sr-editor').getByText('Cancel',{exact:true}).click();
 await r05.getByText('Bulk Edit by Passport',{exact:true}).click();
 await page.locator('.sr-dialog textarea').fill('CASE1 CASE3');
 await page.locator('.sr-dialog[open]').getByText('Review matches',{exact:true}).click();
 await page.locator('.sr-editor').getByText('Edit 2 records',{exact:true}).waitFor();
 await page.locator('.sr-editor').getByText('Cancel',{exact:true}).click();
 await r05.getByText('Quick Edit / Excel Update',{exact:true}).click();
 await page.locator('.sr-dialog select').selectOption('agency');
 await page.locator('.sr-dialog textarea').fill('CASE1\tAgency X\nCASE3\tAgency Y');
 await page.locator('.sr-dialog[open]').getByText('Review matches',{exact:true}).click();
 await page.locator('.sr-dialog[open]').getByText('Save changes',{exact:true}).click();
 await confirmed(48);
 assert.equal(writes.at(-1).changes.length,2);
 assert.deepEqual(writes.at(-1).changes.map(c=>c.patch),[{agency:'Agency X'},{agency:'Agency Y'}]);
 await open('pipeline');await ready();
 const pipeline=page.locator('.rc-report');
 await pipeline.getByText('View Data',{exact:true}).click();
 await page.locator('.rc-sheet tbody [name=agency]').first().fill('Sheet edit');
 await page.locator('.rc-sheet').getByText('Save',{exact:true}).click();
 await confirmed(49);
 assert.equal(writes.at(-1).changes.length,1);
 assert.deepEqual(writes.at(-1).changes[0].patch,{agency:'Sheet edit'});
 await open('database');await ready();
 await page.locator('.sr-host .sr-tools').getByText('Audit log',{exact:true}).click();
 await page.locator('.sr-dialog[open]').getByText(/events/).waitFor();
 assert.equal(await page.evaluate(()=>window.__supabaseTest.fullLoads),0);
 await page.locator('.sr-dialog[open]').getByText('Close',{exact:true}).click();
 await page.evaluate(()=>window.firebase.auth().signOut());
 await page.waitForSelector('#entAuthGate.open');
 assert.equal(await page.locator('.sr-host').count(),0);
 console.log('Paged staff route passed',calls.length,'bounded responses, no workspace snapshot');
};
