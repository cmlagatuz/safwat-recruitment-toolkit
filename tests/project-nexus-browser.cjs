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
      window.__connectorMessages=[];window.__connectorConnections=0;window.__nexusStageMode='accept';
      window.__installMockConnector=(version='2.2.2')=>{
        window.chrome=window.chrome||{};window.chrome.runtime={connect(){window.__connectorConnections++;let listeners=[],disconnects=[];window.__nexusEmit=m=>listeners.forEach(fn=>fn(m));return {onMessage:{addListener(fn){listeners.push(fn);}},onDisconnect:{addListener(fn){disconnects.push(fn);}},postMessage(m){window.__connectorMessages.push(m);if(m.type==='ping')queueMicrotask(()=>window.__nexusEmit({type:'ready',version}));if(m.type==='stage'&&window.__nexusStageMode==='accept')queueMicrotask(()=>window.__nexusEmit({type:'staged',count:m.rows.length}));if(m.type==='stage'&&window.__nexusStageMode==='reject')queueMicrotask(()=>window.__nexusEmit({type:'error',reason:'Designate a CRM tab for the pilot.'}));},disconnect(){disconnects.forEach(fn=>fn());}}}};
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
    await page.evaluate(()=>window.__installMockConnector('1.0.0'));
    await page.locator('[data-tab="guide"]').click();
    await page.locator('[data-tab="nexus"]').click();
    await page.waitForFunction(()=>document.getElementById('nexusConnection').textContent.includes('needs an update'));
    assert.ok(await page.locator('#nexusPilot').isDisabled());assert.ok(await page.locator('#nexusCsv').isEnabled());
    await page.evaluate(()=>window.__installMockConnector());
    await page.locator('#nexusConnect').click();
    await page.waitForFunction(()=>!document.getElementById('nexusPilot').disabled);
    assert.equal(await page.evaluate(()=>window.__connectorConnections),2);
    assert.equal(await page.locator('#nexusTotal').innerText(),'3');
    await page.locator('#nexusDirectImport').click();
    assert.ok(await page.locator('#nexusCsv').isDisabled());
    assert.match(await page.locator('#nexusImportStatus').innerText(),/No export click needed/);
    const first=await page.evaluate(()=>window.__connectorMessages.findLast(m=>m.type==='grid-import-read').requestId);
    await page.locator('#nexusImportCancel').click();
    assert.equal(await page.locator('#nexusTotal').innerText(),'3');
    await page.locator('#nexusDirectImport').click();
    const second=await page.evaluate(()=>window.__connectorMessages.findLast(m=>m.type==='grid-import-read').requestId);
    assert.notEqual(first,second);
    await page.evaluate(requestId=>window.__nexusEmit({type:'grid-imported',requestId,rows:[]}),first);
    assert.match(await page.locator('#nexusImportStatus').innerText(),/No export click needed/);
    await page.evaluate(requestId=>window.__nexusEmit({type:'grid-imported',requestId,rows:[
      {id:'12345678-1234-4234-9234-123456789abc',ref:'JO00001',name:'Synthetic, One',status:'0'},
      {id:'22345678-1234-4234-9234-123456789abc',ref:'JO00002',name:'Synthetic Two',status:'1'},
      {id:'32345678-1234-4234-9234-123456789abc',ref:'JO00003',name:'Synthetic Three',status:'0'}
    ]}),second);
    assert.equal(await page.locator('#nexusTotal').innerText(),'3');
    assert.equal(await page.locator('#nexusCsv').inputValue(),'');
    assert.match(await page.locator('#nexusImportStatus').innerText(),/No CSV file created/);
    await page.locator('#nexusTest').click();
    const ready=await page.evaluate(()=>window.__connectorMessages.find(m=>m.type==='stage'));
    assert.equal(ready.checkOnly,true);assert.equal(ready.pilot,true);assert.equal(ready.rows.length,1);
    assert.ok(await page.locator('#nexusRun').isDisabled());
    await page.evaluate(()=>{window.__nexusEmit({type:'progress',index:0,state:'collected'});window.__nexusEmit({type:'progress',index:0,state:'verified'});window.__nexusEmit({type:'done',ok:true,reason:'Export readiness passed. No file downloaded.'});});
    assert.match(await page.locator('#nexusProgressText').innerText(),/Readiness check passed.*No file downloaded/);
    assert.match(await page.locator('#nexusRows').innerText(),/Verified — no file saved/);
    assert.equal(await page.locator('#nexusSelected').innerText(),'2');assert.ok(await page.locator('#nexusRun').isEnabled());
    await page.locator('#nexusPilot').click();
    const staged=await page.evaluate(()=>window.__connectorMessages.findLast(m=>m.type==='stage'));
    assert.equal(staged.checkOnly,undefined);
    assert.deepEqual(staged.rows,[{id:'12345678-1234-4234-9234-123456789abc',ref:'JO00001',name:'Synthetic, One',status:'0'}]);
    await page.evaluate(()=>{window.__nexusEmit({type:'progress',index:0,state:'completed'});window.__nexusEmit({type:'done'});});
    assert.equal(await page.locator('#nexusProgress').getAttribute('value'),'1');assert.match(await page.locator('#nexusProgressText').innerText(),/1 \/ 1 saved in final download/);
    assert.match(await page.locator('#nexusRun').innerText(),/Export 2 selected offers as ZIP/);
    // Rejected stages must not remain Queued. The imported CSV remains intact.
    await page.evaluate(()=>window.__nexusStageMode='reject');
    await page.locator('#nexusPilot').click();
    await page.waitForFunction(()=>document.getElementById('nexusRows').textContent.includes('Failed — Designate a CRM tab for the pilot.'));
    assert.ok(await page.locator('#nexusPilot').isEnabled());
    assert.equal(await page.locator('#nexusTotal').innerText(),'3');
    // A missing acknowledgement cannot strand the queue indefinitely.
    await page.clock.install();
    await page.evaluate(()=>window.__nexusStageMode='silent');
    await page.locator('#nexusPilot').click();
    await page.clock.fastForward(16000);
    await page.waitForFunction(()=>document.getElementById('nexusRows').textContent.includes('Failed — Connector did not acknowledge the queue.'));
    assert.ok(await page.locator('#nexusPilot').isDisabled());
    assert.equal(await page.locator('#nexusTotal').innerText(),'3');
    await page.evaluate(()=>window.__nexusStageMode='accept');
    await page.locator('#nexusConnect').click();
    await page.waitForFunction(()=>!document.getElementById('nexusPilot').disabled);
    await page.locator('#nexusRun').click();
    const remaining=await page.evaluate(()=>window.__connectorMessages.filter(m=>m.type==='stage').at(-1));
    assert.equal(remaining.pilot,false);assert.deepEqual(remaining.rows.map(r=>r.ref),['JO00001','JO00003']);
    await page.evaluate(()=>{window.__nexusEmit({type:'progress',index:0,state:'collected'});window.__nexusEmit({type:'paused',count:1,total:2,reason:'Paused: 1 PDF retained. Designate AUTO.'});});
    assert.match(await page.locator('#nexusProgressText').innerText(),/1 \/ 2 PDFs prepared; 0 \/ 2 saved.*Paused/);
    assert.match(await page.locator('#nexusConnection').innerText(),/1 PDF retained/);
    assert.ok(await page.locator('#nexusRun').isDisabled());
    await page.evaluate(()=>{window.__nexusEmit({type:'resuming',count:1,total:2});window.__nexusEmit({type:'progress',index:1,state:'collected'});});
    assert.match(await page.locator('#nexusConnection').innerText(),/Resuming from offer 2 of 2/);
    assert.match(await page.locator('#nexusProgressText').innerText(),/2 \/ 2 PDFs prepared; 0 \/ 2 saved/);
    await page.evaluate(()=>{window.__nexusEmit({type:'progress',index:0,state:'completed'});window.__nexusEmit({type:'progress',index:1,state:'completed'});window.__nexusEmit({type:'done',ok:true});});
    assert.match(await page.locator('#nexusProgressText').innerText(),/2 \/ 2 saved in final download/);
    assert.ok(await page.locator('#nexusRun').isEnabled());
    // Workspace enforces the current connector's pending-only ZIP gate.
    await page.locator('#nexusRows input[aria-label="Select JO00002"]').check();
    assert.ok(await page.locator('#nexusRun').isDisabled());
    await page.locator('#nexusRows input[aria-label="Select JO00002"]').uncheck();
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
    // Test the real capture script against the observed jExcel DOM shape.
    const grid=await browser.newPage();
    const gridURL='https://dev.excp.sa:5555/Safwat/WebResources/new_ExcelGridV3New?data=synthetic';
    await grid.route('**/*',route=>route.fulfill({contentType:'text/html',body:`<button id="download" onclick="DownloadExcell();">Export</button><button id="download" onclick="downloadAll();">Export All</button><button id="Savebtn" onclick="SaveExcellData();">Save</button><div class="jexcel-toolbar"><i class="jexcel-toolbar-item material-icons" onclick="DownloadExcell();">save</i></div><div class="jexcel"><div class="jexcel-header"><table><thead><tr></tr><tr><td>ID</td><td>Job Offer Number</td><td>Candidate En Name</td><td>Contract Status</td><td>Private unrelated field</td></tr></thead></table></div><div class="jexcel-content"><table><tbody><tr><td>12345678-1234-4234-9234-123456789abc</td><td>jo00001</td><td>Synthetic One</td><td><input type="hidden" value="0">Active</td><td>Not imported</td></tr><tr><td>22345678-1234-4234-9234-123456789abc</td><td>jo00002</td><td>Synthetic Two</td><td><input type="hidden" value="1">Inactive</td><td>Not imported</td></tr></tbody></table></div></div><script>window.downloads=0;window.saves=0;function DownloadExcell(){downloads++;}function downloadAll(){downloads++;}function SaveExcellData(){saves++;}window.messages=[];window.chrome=window.chrome||{};window.chrome.runtime={connect(){return {onMessage:{addListener(fn){window.arm=()=>fn({type:'arm'});}},onDisconnect:{addListener(fn){window.disarm=fn;}},postMessage(m){messages.push(m);}}}};</script>`}));
    await grid.goto(gridURL);await grid.addScriptTag({path:'public/nexus/connector/grid-import.js'});
    const snapshot=await grid.evaluate(()=>({result:window.SafwatNexusReadGrid(),downloads:window.downloads,saves:window.saves}));
    assert.equal(snapshot.downloads,0);assert.equal(snapshot.saves,0);
    assert.deepEqual(snapshot.result.rows.map(r=>r.status),['0','1']);assert.ok(!JSON.stringify(snapshot.result).includes('Not imported'));
    // Displayed labels are used regardless of the hidden field representation.
    await grid.evaluate(()=>document.querySelector('input[type=hidden]').value='true');
    assert.equal((await grid.evaluate(()=>window.SafwatNexusReadGrid())).rows[0].status,'0');
    await grid.evaluate(()=>document.querySelector('.jexcel-content tbody tr td:nth-child(4)').textContent='Unexpected');
    assert.match((await grid.evaluate(()=>window.SafwatNexusReadGrid())).error,/unrecognized/);
    await grid.evaluate(()=>document.querySelector('.jexcel-content tbody tr td:nth-child(4)').textContent='Active');
    // Native controls are not intercepted or touched by import. They still
    // work normally if deliberately clicked (synthetic counter only).
    await grid.getByRole('button',{name:'Export',exact:true}).click();
    assert.equal(await grid.evaluate(()=>downloads),1);
    await grid.locator('i.jexcel-toolbar-item').click();
    assert.equal(await grid.evaluate(()=>downloads),2);
    await grid.close();
    console.log('PROJECT NEXUS: read-only grid snapshot without clicks or downloads; native export unchanged.');
    // Chromium validates the actual generated-PDF fetch, including rejection of
    // an HTML login/error page or truncated file. No live CRM requests.
    const popup=await browser.newPage();
    const signed='https://dev.excp.sa:8002/GenerateDocument.aspx?id=%7B12345678-1234-4234-9234-123456789abc%7D&orglcid=1033&orgname=Safwat&typename=new_joboffer&UID=22345678-1234-4234-9234-123456789abc&Time=synthetic&Sign=synthetic';
    const viewer='https://dev.excp.sa:8002/PDFFiles/PDFFileSynthetic.pdf';
    let gets=0,response='pdf';
    await popup.route('**/*',async route=>{
      const req=route.request();if(req.url()===signed)return route.fulfill({contentType:'text/html',body:'<button>Print</button>'});
      if(req.url()!==viewer)return route.abort();assert.equal(req.method(),'GET');gets++;
      if(response==='html')return route.fulfill({contentType:'text/html',body:'<html>Not a PDF</html>'});
      if(response==='corrupt')return route.fulfill({contentType:'application/pdf',body:'not a PDF'});
      return route.fulfill({contentType:'application/pdf',body:'%PDF-1.4\n%%EOF'});
    });
    await popup.goto(signed);await popup.addScriptTag({path:'public/nexus/connector/viewer.js'});
    let bytes=await popup.evaluate(async url=>await (await window.SafwatNexusViewer(url)).text(),viewer);assert.equal(bytes,'%PDF-1.4\n%%EOF');assert.equal(gets,1);
    response='html';await assert.rejects(popup.evaluate(url=>window.SafwatNexusViewer(url),viewer),/instead of a PDF/);assert.equal(gets,2);
    response='corrupt';await assert.rejects(popup.evaluate(url=>window.SafwatNexusViewer(url),viewer),/not a complete PDF/);assert.equal(gets,3);
    await popup.close();console.log('PROJECT NEXUS: Chromium generated PDF retrieval, original bytes and fail-closed responses passed.');
    const direct=await browser.newPage(),row={id:'12345678-1234-4234-9234-123456789abc',ref:'JO00001',name:'Synthetic One',status:'0'};
    let formMode='valid',postCount=0;
    await direct.route('**/*',async route=>{
      const req=route.request();
      if(req.url()===signed){
        if(req.method()==='POST'){
          postCount++;
          const values=new URLSearchParams(req.postData());
          assert.equal(values.get('__VIEWSTATE'),'state');assert.equal(values.get('template'),'job');assert.equal(values.get('download'),'Download');assert.equal(values.has('word'),false);
          return route.fulfill({contentType:'text/html',body:'<script>window.location.href="'+viewer+'";</script>'});
        }
        return route.fulfill({contentType:'text/html',body:'<form method="post"><input type="hidden" name="__VIEWSTATE" value="state"><select name="template" id="MainContent_ddlSysDocs"><option value="job">Job Offer Template</option></select><input type="checkbox" name="word" id="MainContent_chkWord" '+(formMode==='word'?'checked':'')+'><input type="submit" name="download" id="MainContent_btnDownload" value="Download"></form>'});
      }
      if(req.url()===viewer)return route.fulfill({contentType:'application/pdf',body:'%PDF-1.4\nOfficial synthetic bytes\n%%EOF'});
      return route.abort();
    });
    await direct.goto(signed);await direct.addScriptTag({path:'public/nexus/connector/core.js'});await direct.addScriptTag({path:'public/nexus/connector/print.js'});
    const val=await direct.evaluate(async ({signed,row})=>await (await window.SafwatNexusPrint(signed,row,window.SafwatNexus)).text(),{signed,row});
    assert.equal(val,'%PDF-1.4\nOfficial synthetic bytes\n%%EOF');assert.equal(postCount,1);
    formMode='word';await assert.rejects(direct.evaluate(({signed,row})=>window.SafwatNexusPrint(signed,row,window.SafwatNexus),{signed,row}),/template or download form changed/);assert.equal(postCount,1);
    await direct.close();console.log('PROJECT NEXUS: direct signed-form submission and original bytes verified; unsafe Word selection rejected without POST.');
  } finally {await browser.close();}
  // Headless Chromium treats background tabs as visible. Test the real MV3
  // reservation/visibility behavior in a virtual desktop in CI.
  if(process.env.CI&&!process.env.DISPLAY)require('node:child_process').execFileSync('xvfb-run',['-a',process.execPath,'tests/project-nexus-extension-browser.cjs'],{stdio:'inherit'});
  else require('node:child_process').execFileSync(process.execPath,['tests/project-nexus-extension-browser.cjs'],{stdio:'inherit'});
  require('node:child_process').execFileSync(process.execPath,['tests/fixtures/nexus-batch-pilot/native-link-browser.cjs'],{stdio:'inherit'});
})().catch(e=>{console.error(e);process.exit(1);});
