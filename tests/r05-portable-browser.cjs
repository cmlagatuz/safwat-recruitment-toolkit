'use strict';
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {PDFDocument}=require('pdf-lib');
const core=require('../public/js/supabase-client-documentation-core.js');
const tinyImage='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO/6E94AAAAASUVORK5CYII=';
(async()=>{
  const browser=await chromium.launch({headless:true});
  try{
    const db={
      recruitmentCases:[
        {id:'RC-000001',client:'SYNTHETIC CLIENT',name:'SYNTHETIC APPLICANT',passport:'SYNTHETIC-PASSPORT',
          nationality:'INDIAN',position:'TECHNICIAN',linkedVisaId:'VR-000001',stage:'Visa Issued',
          trainingFingerStatus:'Completed',policeClearanceStatus:'Ongoing'},
        {id:'RC-000002',client:'OTHER CLIENT',name:'MUST NOT APPEAR',passport:'UNAUTHORIZED',
          linkedVisaId:'VR-000002'}
      ],
      visaRecords:[
        {id:'VR-000001',client:'SYNTHETIC CLIENT',linkedRecruitmentCaseId:'RC-000001',
          visaCategory:'Temporary Work',mofaApplicationNumber:'FAKE-654321',
          visaCopyStoragePath:'visas/VR-000001/synthetic.pdf'},
        {id:'VR-000002',client:'OTHER CLIENT',linkedRecruitmentCaseId:'RC-000002',
          visaCopyStoragePath:'visas/VR-000002/private.pdf'}
      ]
    };
    const html=core.exportHtml(db,{client:'SYNTHETIC CLIENT',pdfPagesByOrdinal:{0:[tinyImage],1:[tinyImage]}});
    const page=await browser.newPage();
    const requests=[];page.on('request',req=>requests.push(req.url()));
    await page.setContent(html,{waitUntil:'load'});
    assert.equal(await page.locator('thead th[data-tracker-key="visaCategory"]').count(),1);
    assert.equal(await page.locator('td .status.done').count()>=2,true);
    assert.equal(await page.locator('td .visa-pdf-link').count(),1);
    assert.equal(await page.locator('object,iframe,details.visa-pdf-detail').count(),0);
    await page.locator('td .visa-pdf-link').click();
    await page.waitForFunction(()=>{
      const preview=document.querySelector('.visa-preview');
      return preview&&getComputedStyle(preview).display==='flex';
    });
    assert.equal(await page.locator('.visa-preview img').count(),1);
    await page.waitForFunction(()=>document.querySelector('.visa-preview img').complete);
    assert.equal(await page.locator('.visa-preview img').evaluate(img=>img.naturalWidth>0),true,
      'embedded visa page image must display without external PDF browser plugin');
    assert.doesNotMatch(await page.locator('body').innerText(),/MUST NOT APPEAR|UNAUTHORIZED/);
    assert.equal(requests.filter(u=>/^https?:/i.test(u)).length,0,
      'portable HTML must not fetch remote PDF bytes or require network');
    await page.locator('.visa-preview-close').click();
    await page.waitForFunction(()=>getComputedStyle(document.querySelector('.visa-preview')).display==='none');
    // Render an actual, synthetic PDF with the pinned patched PDF.js engine.
    // CDN routes serve local npm files: CI never needs a live external web call.
    const pdf=await PDFDocument.create();
    const pdfPage=pdf.addPage([440,620]);
    pdfPage.drawText('SYNTHETIC VISA TEST ONLY',{x:45,y:560,size:16});
    const bytes=await pdf.save();
    const renderPage=await browser.newPage();
    await renderPage.route(url=>url.href.startsWith('https://cdn.jsdelivr.net/npm/pdfjs-dist@6.5.438/legacy/build/pdf'),route=>{
      const worker=route.request().url().endsWith('/pdf.worker.min.mjs');
      const location=require.resolve(worker?'pdfjs-dist/legacy/build/pdf.worker.min.mjs':'pdfjs-dist/legacy/build/pdf.min.mjs');
      return route.fulfill({status:200,body:fs.readFileSync(location),
        contentType:'text/javascript',headers:{'access-control-allow-origin':'*'}});
    });
    await renderPage.setContent('<!doctype html><html><body></body></html>');
    await renderPage.addScriptTag({path:path.resolve(__dirname,'../public/js/visa-pdf-renderer.js')});
    const rendered=await renderPage.evaluate(async data=>{
      const blob=new Blob([new Uint8Array(data)],{type:'application/pdf'});
      return window.SafwatVisaPdfRenderer.render(blob,{maxPages:5});
    },Array.from(bytes));
    assert.equal(rendered.length,1);
    assert.match(rendered[0],/^data:image\/jpeg;base64,/);
    console.log('R-05 portable HTML preview browser PASS: offline View opens and real PDF.js engine rasterizes synthetic PDF without plugins.');
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
