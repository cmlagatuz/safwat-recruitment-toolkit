/* Actual unpacked MV3 connector in a fresh Chromium profile against synthetic
   CRM pages. No live candidate data or network: routes and host mapping block
   all real CRM/workspace traffic. Requires full Chromium (CI installs it). */
const {chromium}=require('playwright');
const {PDFDocument}=require('pdf-lib');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
(async()=>{
  const executable=process.env.CHROMIUM_PATH||chromium.executablePath();
  if(!fs.existsSync(executable)){
    if(process.env.CI)throw Error('Full Chromium is required for the actual MV3 connector test.');
    console.log('Full Chromium not present locally; MV3 acceptance runs in GitHub CI.');return;
  }
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'nexus-mv3-')),extension=path.resolve('public/nexus/connector');let context;
  try{
    const pdf=await PDFDocument.create();pdf.addPage().drawText('Synthetic offer JO00001');const bytes=Buffer.from(await pdf.save());
    const row={id:'12345678-1234-4234-9234-123456789abc',ref:'JO00001',name:'Synthetic One',status:'0'};
    const origin='https://dev.excp.sa:5555',docs='https://dev.excp.sa:8002';
    const signed=docs+'/GenerateDocument.aspx?id='+encodeURIComponent('{'+row.id+'}')+'&typename=new_joboffer&Time=synthetic&Sign=synthetic';
    const viewer=docs+'/PDFFiles/PDFFileSynthetic0001.pdf';let postbacks=0,viewerRequests=0;
    context=await chromium.launchPersistentContext(dir,{executablePath:executable,headless:true,ignoreDefaultArgs:['--disable-extensions'],args:[`--disable-extensions-except=${extension}`,`--load-extension=${extension}`,'--host-resolver-rules=MAP dev.excp.sa 127.0.0.1, MAP safwahr-workspace.web.app 127.0.0.1','--no-proxy-server'],acceptDownloads:true});
    await context.route('**/*',async route=>{
      const req=route.request(),u=req.url();
      if(u.startsWith('chrome-extension://'))return route.continue();
      if(u==='https://safwahr-workspace.web.app/workspace')return route.fulfill({contentType:'text/html',body:`<button id="stage">Stage test</button><pre id="report"></pre><script>const p=chrome.runtime.connect('egligjmopdjfmnebpamlbfbnedacaekd',{name:'safwat-nexus-v1'});p.onMessage.addListener(m=>{document.getElementById('report').textContent+=JSON.stringify(m)+'\\n';});p.postMessage({type:'ping'});document.getElementById('stage').onclick=()=>p.postMessage({type:'stage',rows:[${JSON.stringify(row)}]});</script>`});
      if(u.startsWith(origin+'/Safwat/main.aspx'))return route.fulfill({contentType:'text/html',body:`<title>Job Offer: JO00001</title><div id="new_joboffer|NoRelationship|Form|printx.Form.new_joboffer.MainTab.Management.printx"><a style="display:inline-block;padding:10px" onclick="return false"><span>Print Templates</span></a></div><iframe id="contentIFrame0" srcdoc="&lt;input id='new_englishname_i' value='Synthetic One'&gt;"></iframe><script>document.querySelector('div').addEventListener('click',()=>window.open('${signed}','_blank'));</script>`});
      if(u===signed){
        if(req.method()==='POST'){postbacks++;return route.fulfill({status:303,headers:{location:viewer},body:''});}
        return route.fulfill({contentType:'text/html',body:'<title>System Documents</title><form method="post"><select id="MainContent_ddlSysDocs"><option>Job Offer Template</option></select><input type="checkbox" id="MainContent_chkWord"><input type="submit" id="MainContent_btnDownload" value="Download"></form>'});
      }
      if(u===viewer){viewerRequests++;return route.fulfill({contentType:'application/pdf',headers:{'Content-Disposition':'inline'},body:bytes});}
      return route.abort();
    });
    const page=await context.newPage();await page.goto('https://safwahr-workspace.web.app/workspace');
    await page.waitForFunction(()=>document.getElementById('report').textContent.includes('"type":"ready"'),{},{timeout:15000});
    const opened=context.waitForEvent('page',{timeout:15000});await page.locator('#stage').click();const dashboard=await opened;
    await dashboard.waitForFunction(()=>document.getElementById('start')&&!document.getElementById('start').disabled,{},{timeout:15000});await dashboard.locator('#start').click();
    await page.waitForFunction(()=>document.getElementById('report').textContent.includes('"type":"done"'),{},{timeout:180000});
    const report=(await page.locator('#report').innerText()).trim().split('\n').map(JSON.parse);
    console.log('Actual MV3 progress:',report.filter(x=>x.type==='progress').map(x=>[x.state,x.reason]));
    assert.ok(report.some(x=>x.state==='completed'),'Connector did not confirm its actual local PDF download.');assert.equal(postbacks,1);assert.ok(viewerRequests>=1);
    console.log('Actual MV3 ribbon → signed popup → same-window PDF → local download verified.');
  } finally {if(context)await context.close();fs.rmSync(dir,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exit(1);});
