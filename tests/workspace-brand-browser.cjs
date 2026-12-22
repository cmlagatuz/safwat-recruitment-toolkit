'use strict';
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
(async()=>{
 const logo=fs.readFileSync('public/images/safwahr-workspace-logo.svg','utf8');
 const css=fs.readFileSync('public/css/hrms-workspace.css','utf8');
 const source=fs.readFileSync('public/supabase-full.html','utf8');
 const brand=source.match(/<div class="brand">[\s\S]*?<\/div>/)?.[0];
 assert.ok(brand,'Actual sidebar markup is available');
 const browser=await chromium.launch({headless:true});
 try {
  const page=await browser.newPage({viewport:{width:1280,height:900}});
  const markup=brand.replace('/images/safwahr-workspace-logo.svg','data:image/svg+xml,'+encodeURIComponent(logo));
  await page.setContent('<!doctype html><html><head><title>HR Workspace</title><style>'+css+
   '</style></head><body data-appearance="light" class="ent-authenticated">'+
   '<aside class="sidebar" style="width:200px;padding:15px;background:#fff">'+markup+'</aside></body></html>');
  const img=page.locator('.sidebar .brand .ws-brand-logo');
  await img.waitFor();
  await page.waitForFunction(()=>{const img=document.querySelector('.ws-brand-logo');return img.complete&&img.naturalWidth>0});
  for(const theme of ['light','midnight','graphite']){
   await page.locator('body').evaluate((el,v)=>el.setAttribute('data-appearance',v),theme);
   const metrics=await img.evaluate(el=>({width:el.getBoundingClientRect().width,
    height:el.getBoundingClientRect().height,display:getComputedStyle(el).display,
    naturalWidth:el.naturalWidth}));
   assert.equal(metrics.display,'block');
   assert.equal(metrics.width,44);
   assert.equal(metrics.height,44);
   assert.ok(metrics.naturalWidth>0);
  }
  await page.setViewportSize({width:375,height:812});
  assert.equal(await img.isVisible(),true);
  assert.equal(await page.locator('.brand h1').innerText(),'HR Workspace');
  assert.equal(await page.locator('.brand .stamp').count(),0);
  console.log('Workspace brand browser PASS: orange uploaded logo in sidebar, mobile and three themes.');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
