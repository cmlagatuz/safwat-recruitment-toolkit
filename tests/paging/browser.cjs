'use strict';
const assert=require('node:assert/strict');
const calls=[];
exports.install=async page=>{
 const db=await require('./setup.cjs')();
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
 await page.waitForFunction(()=>document.querySelector('#sfRatio').textContent.includes('2,671'));
 for(const key of ['visa','pipeline','client-status']){
   await open(key);await ready();
   if(key==='client-status'){
     await page.locator('.sr-projects button').filter({hasText:'DEMO CLIENT'}).click();
     await ready();
   }
   const n=key==='client-status'?25:50;
   await page.waitForFunction(n=>document.querySelectorAll('.sr-table tbody tr').length===n,n);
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
 await page.waitForSelector('.sr-dialog .sr-projects button');
 await page.locator('.sr-dialog').getByText('Close',{exact:true}).click();
 assert.equal(await page.evaluate(()=>window.__supabaseTest.fullLoads),0);
 assert.ok(calls.every(([,n])=>n<=50));assert.deepEqual(errors,[]);
 await open('visa');await ready();
 await page.locator('.sr-tools').getByText('Full workspace',{exact:true}).click();
 await page.waitForFunction(()=>window.DB?.recruitmentCases?.length===8);
 assert.equal(await page.evaluate(()=>window.__supabaseTest.writes),0);
 await page.evaluate(()=>window.firebase.auth().signOut());
 await page.waitForSelector('#entAuthGate.open');
 assert.equal(await page.locator('.sr-host').count(),0);
 console.log('Paged staff route passed',calls.length,'bounded responses, no workspace snapshot until explicit entry');
};
