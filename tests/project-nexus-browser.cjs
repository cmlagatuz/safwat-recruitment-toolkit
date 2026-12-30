/* Synthetic browser acceptance of workspace integration. No network or live CRM data. */
const {chromium}=require('playwright');
const fs=require('node:fs');
const assert=require('node:assert/strict');
(async()=>{
  const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{})});
  try{
    const page=await browser.newPage({viewport:{width:1280,height:900}});
    const source=fs.readFileSync('public/supabase-full.html','utf8');
    const markup=source.replace(/<!--[\s\S]*?-->/g,'').replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi,'').replace(/<link\b[^>]*>/gi,'');
    const errors=[];page.on('pageerror',e=>errors.push(e.message));await page.route('**/*',r=>r.abort());
    await page.setContent(markup);
    for(const [,href] of source.matchAll(/<link[^>]*href="(\/css\/[^"?]+)(?:\?[^"\s]*)?"/g)) await page.addStyleTag({path:'public'+href});
    await page.evaluate(()=>{
      document.documentElement.removeAttribute('data-sf-start');
      document.body.classList.remove('ent-authenticated');
      document.querySelectorAll('.panel').forEach(p=>p.classList.toggle('active',p.id==='panel-nexus'));
      window.__connectorMessages=[];window.__connectorConnections=0;
      window.__installMockConnector=()=>{
        window.chrome=window.chrome||{};window.chrome.runtime={connect(){window.__connectorConnections++;let listeners=[],disconnects=[];window.__nexusEmit=m=>listeners.forEach(fn=>fn(m));return {onMessage:{addListener(fn){listeners.push(fn);}},onDisconnect:{addListener(fn){disconnects.push(fn);}},postMessage(m){window.__connectorMessages.push(m);if(m.type==='ping')queueMicrotask(()=>window.__nexusEmit({type:'ready'}));if(m.type==='stage')queueMicrotask(()=>window.__nexusEmit({type:'staged',count:m.rows.length}));},disconnect(){disconnects.forEach(fn=>fn());}}}};
      };
    });
    await page.addScriptTag({path:require.resolve('papaparse/papaparse.js')});
    for(const p of ['public/js/legacy/004-navigation.js','public/js/project-nexus-core.js','public/js/project-nexus.js','public/js/toolkit-guide.js'])await page.addScriptTag({path:p});
    // Regression: initial shell is locked; approval arrives AFTER Nexus loads.
    assert.ok(await page.locator('#nexusCsv').isDisabled());assert.ok(await page.locator('#nexusConnect').isDisabled());
    await page.evaluate(()=>{document.getElementById('entAuthGate').classList.remove('open');document.body.classList.add('ent-authenticated');});
    await page.waitForFunction(()=>!document.getElementById('nexusCsv').disabled&&!document.getElementById('nexusConnect').disabled);
    assert.equal(await page.locator('#panel-nexus').isVisible(),true);
    const csv='ID,Job Offer Number,Candidate En Name,Contract Status,JO Status,Basic Salary\n12345678-1234-4234-9234-123456789abc,jo00001,"Synthetic, One",0,6,500\n22345678-1234-4234-9234-123456789abc,JO00002,"<img src=x> ليلى",1,6,900\n32345678-1234-4234-9234-123456789abc,JO00003,Synthetic Three,0,6,1000';
    await page.locator('#nexusCsv').setInputFiles({name:'synthetic.csv',mimeType:'text/csv',buffer:Buffer.from(csv)});
    await page.waitForFunction(()=>document.getElementById('nexusTotal').textContent==='3');
    assert.equal(await page.locator('#nexusSelected').innerText(),'2');assert.equal(await page.locator('#nexusRejected').innerText(),'1');assert.equal(await page.locator('#nexusRows img').count(),0);
    assert.equal(await page.locator('#nexusRun').isDisabled(),true);
    await page.locator('#nexusFilter').selectOption('Pending');assert.equal(await page.locator('#nexusRows tr').count(),2);
    await page.locator('#nexusFilter').selectOption('all');
    // Installing the connector is optional for import. A later visit detects it
    // automatically, without clearing the already imported queue.
    await page.evaluate(()=>window.__installMockConnector());
    await page.locator('[data-tab="guide"]').click();
    await page.locator('[data-tab="nexus"]').click();
    await page.waitForFunction(()=>!document.getElementById('nexusPilot').disabled);
    assert.equal(await page.evaluate(()=>window.__connectorConnections),1);
    await page.locator('#nexusPilot').click();
    const staged=await page.evaluate(()=>window.__connectorMessages.find(m=>m.type==='stage'));
    assert.deepEqual(staged.rows,[{id:'12345678-1234-4234-9234-123456789abc',ref:'JO00001',name:'Synthetic, One',status:'0'}]);
    await page.evaluate(()=>{window.__nexusEmit({type:'progress',index:0,state:'completed'});window.__nexusEmit({type:'done'});});
    assert.equal(await page.locator('#nexusProgress').getAttribute('value'),'1');assert.match(await page.locator('#nexusProgressText').innerText(),/1 \/ 2 selected PDFs confirmed/);
    assert.match(await page.locator('#nexusRun').innerText(),/Export 1 remaining/);
    await page.locator('#nexusRun').click();
    const remaining=await page.evaluate(()=>window.__connectorMessages.filter(m=>m.type==='stage').at(-1));
    assert.deepEqual(remaining.rows,[{id:'32345678-1234-4234-9234-123456789abc',ref:'JO00003',name:'Synthetic Three',status:'0'}]);
    await page.evaluate(()=>{window.__nexusEmit({type:'progress',index:0,state:'completed'});window.__nexusEmit({type:'done'});});
    assert.match(await page.locator('#nexusProgressText').innerText(),/2 \/ 2 selected PDFs confirmed/);
    assert.ok(await page.locator('#nexusRun').isDisabled());
    // Explicitly selected rejected rows remain possible, and cancellation works.
    await page.locator('#nexusRows input[aria-label="Select JO00002"]').check();
    await page.locator('#nexusRun').click();await page.locator('#nexusCancel').click();
    assert.equal(await page.evaluate(()=>window.__connectorMessages.some(m=>m.type==='cancel')),true);
    await page.evaluate(()=>document.body.classList.remove('ent-authenticated'));
    await page.waitForFunction(()=>document.getElementById('nexusTotal').textContent==='0');
    assert.equal(await page.locator('#nexusCsv').inputValue(),'');
    assert.ok(await page.locator('#nexusRun').isDisabled());
    await page.evaluate(()=>document.body.classList.add('ent-authenticated'));
    await page.waitForFunction(()=>!document.getElementById('nexusCsv').disabled);
    await page.locator('[data-tab="guide"]').click();await page.locator('#guideSearch').fill('PROJECT NEXUS');
    await page.getByRole('button',{name:/PROJECT NEXUS/}).last().click();
    assert.equal(await page.locator('#panel-nexus').isVisible(),true);
    await page.setViewportSize({width:390,height:844});
    assert.equal(await page.locator('#panel-nexus .nx-stats').evaluate(e=>getComputedStyle(e).gridTemplateColumns.split(' ').length),2);
    assert.deepEqual(errors,[]);
    console.log('PROJECT NEXUS: workspace CSV, pending selection, sanitized rendering, confirmed progress, cancellation, sign-out cleanup, guide and responsive grid passed.');
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
