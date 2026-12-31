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
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'nexus-mv3-')),extension=path.resolve('public/nexus/connector');let browserProcess,socket,server;
  try{
    const rows=[{id:'12345678-1234-4234-9234-123456789abc',ref:'JO00001',name:'Synthetic One',status:'0'},{id:'22345678-1234-4234-9234-123456789abc',ref:'JO00002',name:'Synthetic ليلى',status:'0'},{id:'42345678-1234-4234-9234-123456789abc',ref:'JO00003',name:'Synthetic Three',status:'0'}];
    const gridRows=Array.from({length:112},(_,i)=>({id:(i+1).toString(16).padStart(8,'0')+'-1234-4234-9234-123456789abc',ref:'JO'+String(i+1).padStart(5,'0'),name:'Synthetic Grid '+i,status:i<110?'0':'1'}));
    const gridURL='https://dev.excp.sa:5555/Safwat/WebResources/new_ExcelGridV3New?data=synthetic';
    const docs='https://dev.excp.sa:8002',pdfs=new Map(),posts=[],records=[],signedGets=[],requests=[];
    for(const row of rows){const pdf=await PDFDocument.create();pdf.addPage().drawText('Synthetic offer '+row.ref);pdfs.set(row.ref,Buffer.from(await pdf.save()));}
    const signed=row=>docs+'/GenerateDocument.aspx?id='+encodeURIComponent('{'+row.id+'}')+'&orglcid=1033&orgname=Safwat&typename=new_joboffer&UID=32345678-1234-4234-9234-123456789abc&Time=1798630323900&Sign=synthetic-'+row.ref;
    const viewer=row=>docs+'/PDFFiles/PDFFileSynthetic'+row.ref+'.pdf';
    cp.execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-keyout',path.join(dir,'key.pem'),'-out',path.join(dir,'cert.pem'),'-days','1','-subj','/CN=synthetic-nexus'],{stdio:'ignore'});
    const send=(res,status,type,body,headers={})=>{res.writeHead(status,{'Content-Type':type,'Cache-Control':'no-store',...headers});res.end(body);};
    server=https.createServer({key:fs.readFileSync(path.join(dir,'key.pem')),cert:fs.readFileSync(path.join(dir,'cert.pem'))},async(req,res)=>{
      const url=new URL(req.url,'https://'+req.headers.host),host=url.hostname;requests.push([host,url.pathname,req.method]);
      if(host==='safwahr-workspace.web.app'&&url.pathname==='/workspace'){
        return send(res,200,'text/html; charset=utf-8',`<meta charset="utf-8"><button id="import">Import from CRM</button><button id="test">Test export</button><button id="pilot">Pilot</button><button id="stage">Batch</button><pre id="report"></pre><script>const p=chrome.runtime.connect('egligjmopdjfmnebpamlbfbnedacaekd',{name:'safwat-nexus-v1'});p.onMessage.addListener(m=>{document.getElementById('report').textContent+=JSON.stringify(m)+'\\n';});p.postMessage({type:'ping'});document.getElementById('import').onclick=()=>p.postMessage({type:'grid-import-read',requestId:1});document.getElementById('test').onclick=()=>p.postMessage({type:'stage',pilot:true,checkOnly:true,rows:[${JSON.stringify(rows[0])}]});document.getElementById('pilot').onclick=()=>p.postMessage({type:'stage',pilot:true,rows:[${JSON.stringify(rows[0])}]});document.getElementById('stage').onclick=()=>p.postMessage({type:'stage',pilot:false,rows:${JSON.stringify(rows)}});</script>`);
      }
      if(host!=='dev.excp.sa')return send(res,404,'text/plain','blocked');
      if(url.pathname==='/Safwat/WebResources/new_ExcelGridV3New'){
        // Exact observed split grid structure and labels, no credentials or
        // candidate data. Native downloads would leave visible fixture evidence.
        const headers=['','isupdated','ID','Job Offer Number','Job Offer Link','Candidate Ar Name','Candidate En Name',...Array.from({length:29},(_,i)=>'Other '+i),'Contract Status'];
        const body=gridRows.map(r=>'<tr>'+headers.map((h,i)=>'<td>'+({2:r.id,3:r.ref.toLowerCase(),6:r.name,36:r.status==='0'?'<input type="hidden" value="true">Active':'<input type="hidden" value="false">Inactive'}[i]||'')+'</td>').join('')+'</tr>').join('');
        return send(res,200,'text/html; charset=utf-8',`<meta charset="utf-8"><button id="download" onclick="DownloadExcell();">Export</button><div class="jexcel-toolbar"><i class="jexcel-toolbar-item material-icons" onclick="DownloadExcell();">save</i></div><div class="jexcel"><div class="jexcel-header"><table><thead><tr></tr><tr>${headers.map(x=>'<td>'+x+'</td>').join('')}</tr></thead></table></div><div class="jexcel-content"><table><tbody>${body}</tbody></table></div></div><script>window.nativeCalls=0;function DownloadExcell(){window.nativeCalls++;window.location.href='/fixture-native-export.csv';}</script>`);
      }
      if(url.pathname==='/fixture-native-export.csv')return send(res,200,'text/csv','unexpected,download',{'Content-Disposition':'attachment; filename="unexpected.csv"'});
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
    // Launch full Chromium natively. Playwright's managed pages emulate
    // focus even in inactive tabs; a real MV3 visibility gate must instead
    // see the browser's genuine visibility state. CDP here controls only
    // the local synthetic fixture (never the user's Edge).
    const args=[`--user-data-dir=${profile}`,'--remote-debugging-port=0','--no-sandbox','--no-first-run','--no-default-browser-check','--disable-dev-shm-usage',
      `--disable-extensions-except=${extension}`,`--load-extension=${extension}`,`--host-resolver-rules=MAP dev.excp.sa 127.0.0.1:${port}, MAP safwahr-workspace.web.app 127.0.0.1:${port}, MAP * ~NOTFOUND`,'--no-proxy-server','--ignore-certificate-errors','about:blank'];
    if(!process.env.DISPLAY)args.unshift('--headless=new');
    browserProcess=cp.spawn(executable,args,{stdio:['ignore','ignore','ignore']});
    const delay=ms=>new Promise(r=>setTimeout(r,ms));
    async function until(read,accept,timeout=15000){const end=Date.now()+timeout;let value;while(Date.now()<end){value=await read();if(accept(value))return value;await delay(150);}throw Error('Synthetic browser condition timed out: '+JSON.stringify(value).slice(0,900));}
    const debugFile=path.join(profile,'DevToolsActivePort');
    await until(()=>fs.existsSync(debugFile),Boolean);
    const [debugPort,debugPath]=fs.readFileSync(debugFile,'utf8').trim().split('\n');
    socket=new WebSocket('ws://127.0.0.1:'+debugPort+debugPath);
    await new Promise((resolve,reject)=>{socket.addEventListener('open',resolve,{once:true});socket.addEventListener('error',reject,{once:true});});
    let seq=0;const pending=new Map();
    socket.addEventListener('message',event=>{const reply=JSON.parse(event.data),task=pending.get(reply.id);if(!task)return;pending.delete(reply.id);clearTimeout(task.timer);if(reply.error)task.reject(Error(reply.error.message));else task.resolve(reply.result);});
    function cdp(method,params={},sessionId){return new Promise((resolve,reject)=>{const id=++seq,timer=setTimeout(()=>{pending.delete(id);reject(Error('CDP timeout: '+method));},15000);pending.set(id,{resolve,reject,timer});socket.send(JSON.stringify({id,method,params,...(sessionId?{sessionId}:{})}));});}
    const getTargets=async()=>(await cdp('Target.getTargets')).targetInfos;
    const attach=async target=>(await cdp('Target.attachToTarget',{targetId:target,flatten:true})).sessionId;
    async function evalIn(session,expression){const r=await cdp('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true},session);if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value;}
    await cdp('Browser.setDownloadBehavior',{behavior:'default'});
    const workerTarget=await until(async()=>(await getTargets()).find(t=>t.type==='service_worker'&&t.url.endsWith('/bridge.js')),Boolean);
    const worker=await attach(workerTarget.targetId);
    const initial=(await getTargets()).find(t=>t.type==='page'&&t.url==='about:blank');
    assert.ok(initial,'Synthetic Workspace tab exists');
    const page=await attach(initial.targetId);
    await cdp('Page.navigate',{url:'https://safwahr-workspace.web.app/workspace'},page);
    await until(()=>evalIn(page,"document.getElementById('report')?.textContent||''"),value=>value.includes('"type":"ready"'));
    // The real CRM opens its grid in a different Edge window. Reproduce that
    // topology with an actual Chromium popup and actual unpacked extension.
    const gridSetup=await evalIn(worker,`(async()=>{
      const [workspace]=await chrome.tabs.query({active:true,lastFocusedWindow:true});
      const popup=await chrome.windows.create({url:${JSON.stringify(gridURL)},type:'popup',focused:false});
      const [grid]=await chrome.tabs.query({windowId:popup.id});
      return {workspace:workspace.id,workspaceWindow:workspace.windowId,grid:grid.id,gridWindow:popup.id};
    })()`);
    assert.notEqual(gridSetup.workspaceWindow,gridSetup.gridWindow);
    await until(()=>evalIn(worker,`chrome.tabs.get(${gridSetup.grid})`),t=>t.status==='complete'&&t.url===gridURL);
    const downloadsBefore=await evalIn(worker,"chrome.downloads.search({}).then(items=>items.length)");
    await evalIn(page,"document.getElementById('import').click();true");
    const data=await until(()=>evalIn(page,"document.getElementById('report').textContent"),s=>s.includes('"type":"grid-imported"')||s.includes('"type":"grid-import-error"'));
    const imported=data.trim().split('\n').map(JSON.parse).find(m=>m.type==='grid-imported'||m.type==='grid-import-error');
    assert.equal(imported.type,'grid-imported',JSON.stringify({type:imported.type,reason:imported.reason}));
    assert.equal(imported.requestId,1);assert.deepEqual(imported.rows,gridRows);
    assert.equal(imported.rows.filter(r=>r.status==='0').length,110);
    assert.equal(imported.rows.filter(r=>r.status==='1').length,2);
    assert.equal(await evalIn(worker,"chrome.downloads.search({}).then(items=>items.length)"),downloadsBefore);
    assert.equal(requests.some(r=>r[1]==='/fixture-native-export.csv'),false);
    await evalIn(worker,`chrome.windows.remove(${gridSetup.gridWindow})`);
    await evalIn(worker,`chrome.windows.update(${gridSetup.workspaceWindow},{focused:true})`);
    console.log('Actual MV3 cross-window one-click import: 112 rows, 110 pending, 2 rejected, no native export request and zero additional downloads.');
    const crmURL=require('../public/js/project-nexus-core.js').recordUrl(rows[0]);
    const setup=await evalIn(worker,`(async()=>{
      // Workspace URL is intentionally not exposed to the connector; the fixture starts with exactly one active tab.
      const [workspace]=await chrome.tabs.query({active:true,lastFocusedWindow:true});
      const tab=await chrome.tabs.create({windowId:workspace.windowId,url:${JSON.stringify(crmURL)},active:true});
      await chrome.storage.session.set({nexusPilotTab:{id:tab.id,windowId:tab.windowId,url:${JSON.stringify(crmURL)},at:Date.now()}});
      return {workspace:workspace.id,crm:tab.id};
    })()`);
    await until(()=>evalIn(worker,`chrome.tabs.get(${setup.crm})`),t=>t.status==='complete'&&t.url===crmURL);
    await evalIn(worker,`chrome.tabs.update(${setup.workspace},{active:true})`);
    await until(()=>evalIn(worker,`(async()=>{const t=await chrome.tabs.get(${setup.crm});const [probe]=await chrome.scripting.executeScript({target:{tabId:t.id},func:()=>document.hidden});return {active:t.active,hidden:probe.result};})()`),value=>!value.active&&value.hidden===true);
    const baseline=(await getTargets()).filter(t=>t.type==='page').map(t=>t.targetId).sort();
    async function run(button,expected,checkOnly=false){
      await evalIn(page,`document.getElementById('report').textContent='';document.querySelector(${JSON.stringify(button)}).click();true`);
      const reportText=await until(()=>evalIn(page,"document.getElementById('report').textContent"),value=>value.includes('"type":"done"'),100000);
      const report=reportText.trim().split('\n').map(JSON.parse);
      console.log('Actual MV3 progress:',report.filter(x=>x.type==='progress'||x.type==='done').map(x=>[x.state||x.type,x.reason]));
      if(!report.find(x=>x.type==='done').ok){
        console.error('Synthetic requests:',requests);
        console.error('Synthetic download files:',fs.readdirSync(downloads,{recursive:true}));
        console.error('Synthetic download metadata:',await evalIn(worker,"chrome.downloads.search({}).then(items=>items.map(d=>({state:d.state,exists:d.exists,filename:d.filename,fileSize:d.fileSize})))"));
      }
      assert.equal(report.find(x=>x.type==='done').ok,true,'Connector did not confirm actual local download');
      assert.equal(report.filter(x=>x.state===(checkOnly?'verified':'completed')).length,expected);
      if(checkOnly){assert.ok(!report.some(x=>x.state==='completed'||x.type==='saving'||x.type==='packaging'));assert.match(report.find(x=>x.type==='done').reason,/No file downloaded/);}
      assert.deepEqual((await getTargets()).filter(t=>t.type==='page').map(t=>t.targetId).sort(),baseline,'No additional visible CRM/connector/PDF tabs permitted');
    }
    // First job in a fresh session is a three-offer ZIP, without any prior test.
    await run('#stage',3);
    const beforeCheck=await evalIn(worker,"chrome.downloads.search({}).then(items=>items.length)");
    assert.equal(beforeCheck,downloadsBefore+1);
    await run('#test',1,true);
    assert.equal(await evalIn(worker,"chrome.downloads.search({}).then(items=>items.length)"),beforeCheck);
    console.log('Actual MV3 direct 3-offer ZIP in fresh session; optional readiness verifies one official PDF with zero extra downloads.');
    await run('#pilot',1);
    assert.ok(records.includes('JO00003'));assert.deepEqual(signedGets,['JO00001','JO00002','JO00003','JO00001','JO00001']);assert.deepEqual(posts,signedGets);
    const list=fs.readdirSync(downloads,{recursive:true}).map(String);console.log('Synthetic Downloads:',list);
    const pilot=list.find(n=>n.endsWith('JO00001 - Synthetic One.pdf')),zipPath=list.find(n=>n.endsWith('.zip'));
    assert.ok(pilot&&zipPath,'Pilot and complete ZIP must be saved');
    assert.deepEqual(fs.readFileSync(path.join(downloads,pilot)),pdfs.get('JO00001'));
    const zip=await JSZip.loadAsync(fs.readFileSync(path.join(downloads,zipPath)),{checkCRC32:true});
    assert.deepEqual(Object.keys(zip.files).sort(),rows.map(r=>r.ref+' - '+r.name+'.pdf').sort());for(const row of rows)assert.deepEqual(await zip.file(row.ref+' - '+row.name+'.pdf').async('nodebuffer'),pdfs.get(row.ref));
    console.log('Actual MV3 offscreen record → signed form POST → official PDF bytes → single verified ZIP, zero visible extra tabs.');
  } finally {if(socket)socket.close();if(browserProcess){browserProcess.kill('SIGTERM');await Promise.race([new Promise(r=>browserProcess.once('exit',r)),new Promise(r=>setTimeout(r,1500))]);}if(server)await new Promise(r=>server.close(r));fs.rmSync(dir,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exit(1);});
