/* Real unpacked MV3 connector and local, network-isolated HTTPS CRM fixture.
   No live CRM or applicant data. Offscreen requests do not depend on Playwright
   page routing. Chromium's resolver sends all allowed hostnames to localhost. */
const {chromium}=require('playwright');
const {PDFDocument}=require('pdf-lib');
const JSZip=require('jszip');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),https=require('node:https'),cp=require('node:child_process');
(async()=>{
  const executable=process.env.CHROMIUM_PATH||[chromium.executablePath(),'/usr/lib/chromium/chromium'].find(p=>fs.existsSync(p));
  if(!executable||!fs.existsSync(executable)){
    if(process.env.CI)throw Error('Full Chromium is required for the actual MV3 connector test.');
    console.log('Full Chromium not present locally; MV3 acceptance runs in GitHub CI.');return;
  }
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'nexus-mv3-')),extension=path.resolve('public/nexus/connector');let context,server;
  try{
    const rows=[{id:'12345678-1234-4234-9234-123456789abc',ref:'JO00001',name:'Synthetic One',status:'0'},{id:'22345678-1234-4234-9234-123456789abc',ref:'JO00002',name:'Synthetic ليلى',status:'0'}];
    const docs='https://dev.excp.sa:8002',pdfs=new Map(),posts=[],records=[],signedGets=[],requests=[];
    for(const row of rows){const pdf=await PDFDocument.create();pdf.addPage().drawText('Synthetic offer '+row.ref);pdfs.set(row.ref,Buffer.from(await pdf.save()));}
    const signed=row=>docs+'/GenerateDocument.aspx?id='+encodeURIComponent('{'+row.id+'}')+'&orglcid=1033&orgname=Safwat&typename=new_joboffer&UID=32345678-1234-4234-9234-123456789abc&Time=1798630323900&Sign=synthetic-'+row.ref;
    const viewer=row=>docs+'/PDFFiles/PDFFileSynthetic'+row.ref+'.pdf';
    cp.execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-keyout',path.join(dir,'key.pem'),'-out',path.join(dir,'cert.pem'),'-days','1','-subj','/CN=synthetic-nexus'],{stdio:'ignore'});
    const send=(res,status,type,body,headers={})=>{res.writeHead(status,{'Content-Type':type,'Cache-Control':'no-store',...headers});res.end(body);};
    server=https.createServer({key:fs.readFileSync(path.join(dir,'key.pem')),cert:fs.readFileSync(path.join(dir,'cert.pem'))},async(req,res)=>{
      const url=new URL(req.url,'https://'+req.headers.host),host=url.hostname;requests.push([host,url.pathname,req.method]);
      if(host==='safwahr-workspace.web.app'&&url.pathname==='/workspace'){
        return send(res,200,'text/html; charset=utf-8',`<meta charset="utf-8"><button id="pilot">Pilot</button><button id="stage">Batch</button><pre id="report"></pre><script>const p=chrome.runtime.connect('egligjmopdjfmnebpamlbfbnedacaekd',{name:'safwat-nexus-v1'});p.onMessage.addListener(m=>{document.getElementById('report').textContent+=JSON.stringify(m)+'\\n';});p.postMessage({type:'ping'});document.getElementById('pilot').onclick=()=>p.postMessage({type:'stage',pilot:true,rows:[${JSON.stringify(rows[0])}]});document.getElementById('stage').onclick=()=>p.postMessage({type:'stage',pilot:false,rows:${JSON.stringify(rows)}});</script>`);
      }
      if(host!=='dev.excp.sa')return send(res,404,'text/plain','blocked');
      const row=rows.find(r=>r.id===url.searchParams.get('id')?.replace(/[{}]/g,'').toLowerCase());
      if(url.pathname==='/Safwat/main.aspx'&&row){
        records.push(row.ref);
        return send(res,200,'text/html; charset=utf-8',`<title>Recruitment: Visas Details - Microsoft Dynamics 365</title><div id="new_joboffer|NoRelationship|Form|printx.Form.new_joboffer.MainTab.Management.printx"><a style="display:inline-block;padding:10px" onclick="return false"><span>Print Templates</span></a></div><iframe id="contentIFrame0" src="/fixture-candidate?id=${row.id}"></iframe><script>document.querySelector('div').addEventListener('click',()=>window.open(${JSON.stringify(signed(row))},'_blank'));</script>`);
      }
      if(url.pathname==='/fixture-candidate'&&row)return send(res,200,'text/html; charset=utf-8',`<input id="new_number_i" value="${row.ref.toLowerCase()}" readonly><input id="new_englishname_i" value="${row.name}">`);
      if(url.pathname==='/GenerateDocument.aspx'&&row&&url.searchParams.get('Sign')==='synthetic-'+row.ref){
        if(req.method==='POST'){
          let body='';for await(const chunk of req)body+=chunk;const form=new URLSearchParams(body);
          if(form.get('MainContent$ddlSysDocs')!=='job'||form.get('MainContent$btnDownload')!=='Download'||form.get('__VIEWSTATE')!=='synthetic-state'||form.has('MainContent$chkWord'))return send(res,400,'text/plain','wrong form');
          posts.push(row.ref);
          if(row===rows[0])return send(res,303,'text/plain','',{Location:viewer(row)});
          return send(res,200,'text/html',`<script>window.location.href='${viewer(row)}';</script>`);
        }
        signedGets.push(row.ref);
        return send(res,200,'text/html',`<title>System Documents</title><form method="post"><input type="hidden" name="__VIEWSTATE" value="synthetic-state"><select name="MainContent$ddlSysDocs" id="MainContent_ddlSysDocs"><option value="job">Job Offer Template</option></select><input type="checkbox" name="MainContent$chkWord" id="MainContent_chkWord"><input type="submit" name="MainContent$btnDownload" id="MainContent_btnDownload" value="Download"></form>`);
      }
      for(const r of rows)if(url.pathname===new URL(viewer(r)).pathname)return send(res,200,'application/pdf',pdfs.get(r.ref));
      send(res,404,'text/plain','not found');
    });
    await new Promise(r=>server.listen(0,'127.0.0.1',r));const port=server.address().port;
    const profile=path.join(dir,'profile'),downloads=path.join(dir,'downloads');fs.mkdirSync(path.join(profile,'Default'),{recursive:true});fs.mkdirSync(downloads);
    fs.writeFileSync(path.join(profile,'Default','Preferences'),JSON.stringify({download:{default_directory:downloads,prompt_for_download:false}}));
    context=await chromium.launchPersistentContext(profile,{executablePath:executable,headless:!process.env.DISPLAY,ignoreDefaultArgs:['--disable-extensions','--disable-backgrounding-occluded-windows','--disable-renderer-backgrounding','--disable-background-timer-throttling'],args:[`--disable-extensions-except=${extension}`,`--load-extension=${extension}`,`--host-resolver-rules=MAP dev.excp.sa 127.0.0.1:${port}, MAP safwahr-workspace.web.app 127.0.0.1:${port}, MAP * ~NOTFOUND`,'--no-proxy-server','--ignore-certificate-errors'],acceptDownloads:true,downloadsPath:downloads});
    const page=context.pages()[0]||await context.newPage();
    page.on('pageerror',e=>console.error('Synthetic page error:',e.message));
    // Restore normal Chrome download handling after Playwright initializes its
    // synthetic GUID-based download storage; the profile already selects a
    // local download directory. Extension filenames must be honored normally.
    const cdp=await context.newCDPSession(page);await cdp.send('Browser.setDownloadBehavior',{behavior:'default'});
    // Synthetic test only: configure the explicitly nominated existing CRM tab
    // in extension session storage (equivalent to the real toolbar AUTO click).
    // No real browser/user session is accessed. Activate Workspace before jobs.
    const crmPage=await context.newPage();
    // Playwright's default per-page focus emulation obscures real tab
    // visibility. Disable it and Chromium backgrounding overrides solely
    // in the isolated browser fixture; do not modify the CRM DOM or guard.
    const crmCDP=await context.newCDPSession(crmPage);
    await crmCDP.send('Emulation.setFocusEmulationEnabled',{enabled:false});
    await cdp.send('Emulation.setFocusEmulationEnabled',{enabled:false});
    await crmPage.goto(require('../public/js/project-nexus-core.js').recordUrl(rows[0]));
    const worker=context.serviceWorkers().find(w=>w.url().endsWith('/bridge.js'))||await context.waitForEvent('serviceworker',{timeout:15000});
    await worker.evaluate(async url=>{
      const [tab]=await chrome.tabs.query({url});
      if(!tab)throw Error('Synthetic CRM tab not found');
      await chrome.storage.session.set({nexusPilotTab:{id:tab.id,windowId:tab.windowId,url:tab.url,at:Date.now()}});
    },crmPage.url());
    await page.bringToFront();
    await page.goto('https://safwahr-workspace.web.app/workspace');
    await page.bringToFront();
    await crmCDP.send('Emulation.setFocusEmulationEnabled',{enabled:false});
    await crmPage.waitForFunction(()=>document.hidden===true,{},{timeout:10000});
    await page.waitForFunction(()=>document.getElementById('report').textContent.includes('"type":"ready"'),{},{timeout:15000});
    const opened=[];context.on('page',p=>opened.push(p));
    async function run(button,expected){
      await page.locator('#report').evaluate(e=>e.textContent='');
      await page.locator(button).click();
      await page.waitForFunction(()=>document.getElementById('report').textContent.includes('"type":"done"'),{},{timeout:100000});
      const report=(await page.locator('#report').innerText()).trim().split('\n').map(JSON.parse);
      console.log('Actual MV3 progress:',report.filter(x=>x.type==='progress'||x.type==='done').map(x=>[x.state||x.type,x.reason]));
      if(!report.find(x=>x.type==='done').ok){
        console.error('Synthetic requests:',requests);
        console.error('Synthetic download files:',fs.readdirSync(downloads,{recursive:true}));
        const worker=context.serviceWorkers().find(w=>w.url().endsWith('/bridge.js'));
        if(worker)console.error('Synthetic download metadata:',await worker.evaluate(async()=> (await chrome.downloads.search({})).map(d=>({state:d.state,exists:d.exists,filename:d.filename,fileSize:d.fileSize}))));
      }
      assert.equal(report.find(x=>x.type==='done').ok,true,'Connector did not confirm actual local download');
      assert.equal(report.filter(x=>x.state==='completed').length,expected);
      assert.equal(opened.length,0,'No additional visible CRM/connector/PDF tabs permitted');
    }
    await run('#pilot',1);await run('#stage',2);
    assert.ok(records.includes('JO00002'));assert.deepEqual(signedGets,['JO00001','JO00001','JO00002']);assert.deepEqual(posts,signedGets);
    const list=fs.readdirSync(downloads,{recursive:true}).map(String);console.log('Synthetic Downloads:',list);
    const pilot=list.find(n=>n.endsWith('JO00001 - Synthetic One.pdf')),zipPath=list.find(n=>n.endsWith('.zip'));
    assert.ok(pilot&&zipPath,'Pilot and complete ZIP must be saved');
    assert.deepEqual(fs.readFileSync(path.join(downloads,pilot)),pdfs.get('JO00001'));
    const zip=await JSZip.loadAsync(fs.readFileSync(path.join(downloads,zipPath)),{checkCRC32:true});
    assert.deepEqual(Object.keys(zip.files).sort(),rows.map(r=>r.ref+' - '+r.name+'.pdf').sort());for(const row of rows)assert.deepEqual(await zip.file(row.ref+' - '+row.name+'.pdf').async('nodebuffer'),pdfs.get(row.ref));
    console.log('Actual MV3 offscreen record → signed form POST → official PDF bytes → single verified ZIP, zero visible extra tabs.');
  } finally {if(context)await context.close();if(server)await new Promise(r=>server.close(r));fs.rmSync(dir,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exit(1);});
