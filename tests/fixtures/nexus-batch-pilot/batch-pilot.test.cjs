const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const core=require('./project-nexus-connector/core.js'),signedPage=require('./project-nexus-connector/signed-page.js');
const source=fs.readFileSync(path.join(__dirname,'project-nexus-connector/bridge.js'),'utf8'),runnerSource=fs.readFileSync(path.join(__dirname,'project-nexus-connector/tab-runner.js'),'utf8');
const row={id:'12345678-1234-4234-9234-123456789abc',ref:'JO00001',name:'Synthetic Candidate',status:'0'};
const uid='22345678-1234-4234-9234-123456789abc',other='32345678-1234-4234-9234-123456789abc';
const raw='https://dev.excp.sa:8002/GenerateDocument.aspx?id={'+row.id+'}&orglcid=1033&orgname=Safwat&typename=new_joboffer&UID={'+uid+'}&Time='+Date.now()+'&Sign=synthetic';
const url=new URL(raw).href,sessionUrl=url.replace(/&Time=.*$/,''),workspaceUrl='https://safwahr-workspace.web.app/workspace',extension='chrome-extension://synthetic/',startUrl='https://dev.excp.sa:5555/Safwat/main.aspx#list';
function event(){const listeners=[];return {addListener(fn){listeners.push(fn);},async fire(...a){await Promise.all(listeners.map(fn=>fn(...a)));}};}
function makePort(name,sender){return {name,sender,messages:[],onMessage:event(),onDisconnect:event(),postMessage(m){this.messages.push(m);},disconnect(){}};}
function boot(shared,tab,links=[],failure=false,nativeSession=false,gridTabs=null,gridResult={rows:[{...row,ignored:"unnecessary"}]},gridAfter=null){
  const external=event(),internal=event(),click=event(),updated=event(),removed=event();let bg,opens=0,badge='',calls=0,queries=0,downloads=0,gridInjection=[];
  const runner=job=>({async run(row,verified){calls++;verified('Native command');if(typeof failure==='function'){const error=failure(calls,row);if(error)throw error;}else if(failure)throw Error('Native link not returned');return (nativeSession?sessionUrl:url).replace('12345678-1234-4234-9234-123456789abc',row.id);},async recover(){return true;},async close(){return true;}});runner.isCRM=raw=>raw===startUrl;
  const chrome={
    runtime:{onConnectExternal:external,onConnect:internal,getURL:x=>extension+x,getManifest:()=>({version:'2.2.2'})},
    storage:{session:{async get(key){return {[key]:shared[key]};},async set(values){Object.assign(shared,values);},async remove(key){delete shared[key];}}},
    action:{onClicked:click,async setBadgeText({text}){badge=text;},async setBadgeBackgroundColor(){},async setTitle(){}},
    tabs:{onRemoved:removed,onUpdated:updated,async get(id){if(gridTabs&&id!==99)return gridAfter||gridTabs.find(t=>t.id===id);assert.equal(id,99);return {...tab};},async query(filter){queries++;if(gridTabs&&Object.keys(filter).length===0)return gridTabs;assert.deepEqual(Array.from(filter.url),['https://dev.excp.sa/GenerateDocument.aspx*']);return links.map(url=>({url,status:'complete'}));}},
    scripting:{async executeScript(spec){gridInjection.push(spec);return [{frameId:0,result:gridResult}];}},
    offscreen:{hasDocument:async()=>false,async createDocument(){opens++;bg=makePort('nexus-background',{url:extension+'offscreen.html'});await internal.fire(bg);},async closeDocument(){}},downloads:{async download(){downloads++;return 333;},async search(){return [{state:'complete',exists:true,filename:'PROJECT NEXUS - 2 Offer Letters - 2026-12-30T12-00-00-000Z.zip'}];},async cancel(){}}
  };
  vm.runInNewContext(source,{chrome,URL,Date,Promise,setTimeout:(fn,ms)=>setTimeout(fn,ms===5000?1:ms),clearTimeout,importScripts(){},SafwatNexus:core,SafwatNexusSignedPage:signedPage,SafwatNexusTabRunner:runner,SafwatNexusReadGrid:()=>{}});
  const p=makePort('safwat-nexus-v1',{url:workspaceUrl,tab:{id:10,windowId:7}});
  return {p,async connect(){await external.fire(p);},click:()=>click.fire({...tab}),get badge(){return badge;},get opens(){return opens;},get bg(){return bg;},get calls(){return calls;},get queries(){return queries;},get downloads(){return downloads;},get injections(){return gridInjection;},connectInternal:port=>internal.fire(port)};
}
const tab={id:99,windowId:7,url:startUrl,active:true};
test('one-click direct import reads a unique CRM grid in another browser window, returns reduced rows and never arms native export',async()=>{
 const gridUrl='https://dev.excp.sa:5555/Safwat/WebResources/new_ExcelGridV3New?data=synthetic';
 const grid={id:55,windowId:88,status:'complete',url:gridUrl};
 const b=boot({},tab,[],false,false,[grid]);await b.connect();
 await b.p.onMessage.fire({type:'grid-import-read',requestId:7});
 assert.equal(b.injections.length,1);assert.equal(b.injections[0].target.tabId,55);assert.deepEqual(Array.from(b.injections[0].target.frameIds),[0]);
 assert.equal(typeof b.injections[0].func,'function');assert.equal(b.injections[0].files,undefined);
 const msg=b.p.messages.at(-1);assert.equal(msg.type,'grid-imported');assert.equal(msg.requestId,7);assert.deepEqual(JSON.parse(JSON.stringify(msg.rows)),[row]);assert.equal(b.opens,0);
 // Old arming messages cannot install any listener.
 await b.p.onMessage.fire({type:'grid-import-arm'});assert.equal(b.injections.length,1);
 for(const tabs of [[],[grid,{...grid,id:56,windowId:7}],[{...grid,url:'https://other.invalid/Safwat/WebResources/new_ExcelGridV3New'}],[{...grid,status:'loading'}]]){
   const fail=boot({},tab,[],false,false,tabs);await fail.connect();await fail.p.onMessage.fire({type:'grid-import-read',requestId:8});
   assert.equal(fail.injections.length,0);assert.equal(fail.p.messages.at(-1).type,'grid-import-error');
 }
 const changed=boot({},tab,[],false,false,[grid],{rows:[row]},{...grid,url:gridUrl+'2'});
 await changed.connect();await changed.p.onMessage.fire({type:'grid-import-read',requestId:9});
 assert.equal(changed.p.messages.at(-1).type,'grid-import-error');
 for(const rows of [[{...row,status:'unknown'}],[row,row]]){
   const invalid=boot({},tab,[],false,false,[grid],{rows});await invalid.connect();await invalid.p.onMessage.fire({type:'grid-import-read',requestId:10});
   assert.equal(invalid.p.messages.at(-1).type,'grid-import-error');
 }
});
test('QUICK needs no toolbar designation; one fresh matching open link goes to trusted offscreen only',async()=>{
 const b=boot({},tab,[url,url]);await b.connect();await b.p.onMessage.fire({type:'stage',pilot:true,rows:[row]});
 assert.ok(b.p.messages.some(m=>m.reason?.startsWith('QUICK:')));assert.equal(b.opens,1);assert.equal(b.queries,1);assert.equal(b.calls,0);
 await b.bg.onMessage.fire({type:'request-signed',index:0});assert.equal(b.bg.messages.find(m=>m.type==='signed').url,url);
 assert.ok(!JSON.stringify(b.p.messages).includes('Sign='));
});
test('QUICK refuses stale, other-record, and ambiguous fresh native links',async()=>{
 const stale=url.replace(/Time=\d+/,'Time='+String(Date.now()-360000)),wrong=url.replace(row.id,other);
 for(const links of [[],[stale],[wrong],[sessionUrl],[url,url.replace('Sign=synthetic','Sign=other')]]){
   const b=boot({},tab,links);await b.connect();await b.p.onMessage.fire({type:'stage',pilot:true,rows:[row]});assert.equal(b.p.messages[0].state,'failed');assert.equal(b.opens,0);
 }
});
test('AUTO explicitly forces a fresh native link and never falls back to existing links',async()=>{
 for(const failure of [false,true]){
  const shared={},idle={...tab};const a=boot(shared,idle,[url]);await a.click();assert.equal(a.badge,'AUTO');idle.active=false;
  const b=boot(shared,idle,[url],failure);await b.connect();await b.p.onMessage.fire({type:'stage',pilot:true,rows:[row]});
  assert.ok(b.p.messages.some(m=>m.reason?.startsWith('AUTO:')));assert.equal(b.queries,0);assert.equal(b.opens,1);
  await b.bg.onMessage.fire({type:'request-signed',index:0});
  await new Promise(r=>setTimeout(r,0));assert.equal(b.calls,1);
  const result=b.bg.messages.find(m=>m.type==='signed');if(failure)assert.equal(result.error,'Native link not returned');else assert.equal(result.url,url);
  assert.equal(b.queries,0);assert.equal(shared.nexusPilotTab,undefined);
 }
});
const r2={...row,id:other,ref:'JO00002',name:'Another Synthetic Candidate'},r3={...row,id:'42345678-1234-4234-9234-123456789abc',ref:'JO00003',name:'Third Synthetic Candidate'};
test('fresh connector permits 110 pending offers without a pilot, while requiring an explicitly designated tab',async()=>{
 const b=boot({},tab,[url]);await b.connect();await b.p.onMessage.fire({type:'stage',pilot:false,rows:[row,r2]});assert.match(b.p.messages[0].reason,/Designate/);assert.equal(b.opens,0);
 const shared={},idle={...tab},a=boot(shared,idle);await a.click();idle.active=false;
 const c=boot(shared,idle);await c.connect();
 const rows=Array.from({length:110},(_,i)=>({...row,id:(i+1).toString(16).padStart(8,'0')+'-1234-4234-9234-123456789abc',ref:'JO'+String(i+1).padStart(5,'0')}));
 await c.p.onMessage.fire({type:'stage',pilot:false,rows});assert.equal(c.opens,1);assert.equal(c.bg.messages.find(m=>m.type==='job').rows.length,110);assert.equal(c.downloads,0);
});
test('two verified native PDFs are sequential; completed ZIP confirms saved rows and restores AUTO',async()=>{
 const shared={},idle={...tab},a=boot(shared,idle);await a.click();idle.active=false;
 const b=boot(shared,idle);await b.connect();await b.p.onMessage.fire({type:'stage',pilot:false,rows:[row,r2]});
 assert.equal(b.opens,1);assert.equal(b.bg.messages.find(m=>m.type==='job').pilot,false);
 await b.bg.onMessage.fire({type:'request-signed',index:1});assert.equal(b.calls,0);
 await b.bg.onMessage.fire({type:'request-signed',index:0});await new Promise(r=>setTimeout(r,0));assert.equal(b.calls,1);
 await b.bg.onMessage.fire({type:'request-signed',index:1});assert.equal(b.calls,1);
 await b.bg.onMessage.fire({type:'progress',index:0,state:'collected'});
 await b.bg.onMessage.fire({type:'request-signed',index:1});await new Promise(r=>setTimeout(r,0));assert.equal(b.calls,2);
 assert.equal(b.bg.messages.find(m=>m.type==='signed'&&m.index===1).url,url.replace(row.id,r2.id));
 await b.bg.onMessage.fire({type:'progress',index:1,state:'collected'});
 assert.equal(shared.nexusTwoZipPassed,undefined);
 await b.bg.onMessage.fire({type:'archive',count:2,url:'blob:'+extension+'zip',filename:'PROJECT NEXUS - 2 Offer Letters - 2026-12-30T12-00-00-000Z.zip'});
 for(let n=0;n<20&&!b.p.messages.some(m=>m.type==='done');n++)await new Promise(r=>setTimeout(r,0));
 assert.equal(shared.nexusTwoZipPassed,undefined);assert.equal(shared.nexusPilotTab.id,99);
 assert.equal(b.p.messages.filter(m=>m.state==='completed').length,2);
 await b.p.onMessage.fire({type:'stage',pilot:false,rows:[row,r2,r3]});assert.equal(b.opens,2);
});
test('readiness requires AUTO, validates one native PDF, never downloads and re-arms the original tab',async()=>{
 const missing=boot({},tab,[url]);await missing.connect();
 await missing.p.onMessage.fire({type:'stage',pilot:true,checkOnly:true,rows:[row]});
 assert.match(missing.p.messages[0].reason,/Designate/);assert.equal(missing.queries,0);assert.equal(missing.opens,0);
 for(const mode of ['verified','archive','premature']){
   const shared={},idle={...tab},a=boot(shared,idle);await a.click();idle.active=false;
   const b=boot(shared,idle);await b.connect();
   await b.p.onMessage.fire({type:'stage',pilot:false,checkOnly:true,rows:[row,r2]});
   assert.equal(b.opens,0);assert.match(b.p.messages.at(-1).reason,/Invalid readiness/);
   await b.p.onMessage.fire({type:'stage',pilot:true,checkOnly:true,rows:[row]});
   assert.equal(b.bg.messages.find(m=>m.type==='job').checkOnly,true);
   if(mode!=='premature'){
     await b.bg.onMessage.fire({type:'request-signed',index:0});await new Promise(r=>setTimeout(r,0));
     await b.bg.onMessage.fire({type:'progress',index:0,state:'collected'});
   }
   await b.bg.onMessage.fire(mode==='archive'?{type:'archive',count:1,url:'blob:'+extension+'pdf',filename:core.filename(row)}:{type:'verified',count:1});
   for(let n=0;n<20&&!b.p.messages.some(m=>m.type==='done');n++)await new Promise(r=>setTimeout(r,0));
   assert.equal(b.downloads,0);assert.ok(!b.p.messages.some(m=>m.state==='completed'));
   const result=b.p.messages.find(m=>m.type==='done');assert.equal(result.ok,mode==='verified');
   if(mode==='verified'){
     assert.ok(b.p.messages.some(m=>m.state==='verified'));assert.match(result.reason,/No file downloaded/);assert.equal(shared.nexusPilotTab.id,99);
     await b.p.onMessage.fire({type:'stage',pilot:false,rows:[row,r2,r3]});assert.equal(b.opens,2);
   }
 }
});
test('batch rejects non-pending records and counts beyond pilot limit',async()=>{
 const shared={},idle={...tab};const a=boot(shared,idle);await a.click();idle.active=false;
 const b=boot(shared,idle);await b.connect();await b.p.onMessage.fire({type:'stage',pilot:false,rows:[row,{...r2,status:'1'}]});assert.match(b.p.messages[0].reason,/pending/);assert.equal(b.opens,0);
});
test('native anchor click captures a signed link from another accessible same-origin frame and restores both hooks',async()=>{
 const current=new URL(core.recordUrl(row)),original=function(){throw Error('unexpected real popup');};
 const child={location:current,open:original,frames:[]},window={location:current,open:original,frames:[child]};
 const listeners=new Set();let anchors=0,spans=0;
 const anchor={getAttribute(){return null;},closest(){return null;},contains:e=>e===anchor,querySelector:()=>({click(){spans++;}}),click(){anchors++;for(const cb of listeners)cb({target:anchor});child.open(url);}};
 const doc={readyState:'complete',hidden:true,addEventListener(type,fn){listeners.add(fn);},removeEventListener(type,fn){listeners.delete(fn);},getElementById(id){return id==='contentIFrame0'?{contentDocument:{readyState:'complete',getElementById:id=>({value:id==='new_number_i'?row.ref:row.name})}}:id.includes('printx.Form')?{querySelector:()=>anchor}:null;}};
 const runner=vm.runInNewContext(runnerSource+'\nSafwatNexusTabRunner',{window,document:doc,location:current,Date,URL,setTimeout,SafwatNexus:core});
 const result=await runner.inspectAndPrint(row,true);assert.equal(result.url,url);assert.equal(anchors,1);assert.equal(spans,0);assert.equal(window.open,original);assert.equal(child.open,original);assert.equal(listeners.size,0);
});
test('one idle CRM tab processes two records, never activates or creates tabs, then restores original URL',async()=>{
 const events=()=>{const ls=new Set();return{ls,addListener(fn){ls.add(fn);},removeListener(fn){ls.delete(fn);}}};
 let current={id:99,windowId:7,active:false,status:'complete',url:core.recordUrl(row)},updates=[],prints=[],clock=0;
 const chrome={tabs:{onCreated:events(),onActivated:events(),async get(){return {...current};},async update(id,change){assert.equal(id,99);assert.deepEqual(Object.keys(change),['url']);updates.push(change.url);current.url=change.url;},async reload(){throw Error('unexpected reload');}},
 scripting:{async executeScript({args,world}){const [r,invoke]=args;assert.equal(new URL(current.url).searchParams.get('id').replace(/[{}]/g,''),r.id);if(invoke){assert.equal(world,'MAIN');prints.push(r.id);return [{result:{url:url.replace(row.id,r.id)}}];}return [{result:{ready:true}}];}}};
 const runner=vm.runInNewContext(runnerSource+'\nSafwatNexusTabRunner',{chrome,URL,Date:{now:()=>clock},setTimeout(fn,ms){if(ms>=10000)return setTimeout(fn,ms);clock+=ms;queueMicrotask(fn);},clearTimeout,SafwatNexus:core});
 const job={target:{id:99,windowId:7,url:current.url}};const session=runner(job);
 assert.equal(await session.run(row,()=>{}),url);
 assert.equal(await session.run(r2,()=>{}),url.replace(row.id,r2.id));
 assert.deepEqual(prints,[row.id,r2.id]);assert.deepEqual(updates,[core.recordUrl(r2)]);
 assert.equal(await session.close(),true);assert.deepEqual(updates,[core.recordUrl(r2),core.recordUrl(row)]);
 assert.equal(chrome.tabs.onCreated.ls.size,0);assert.equal(chrome.tabs.onActivated.ls.size,0);
});
test('stale same-ID outer shell is recovered once, then actual form identity is checked before native print',async()=>{
 const events=()=>({addListener(){},removeListener(){}});let clock=0,matched=false,prints=0,reloads=0,updates=[];
 let current={id:99,windowId:7,active:false,status:'complete',url:core.recordUrl(row)+'#stale'};
 const chrome={tabs:{onCreated:events(),onActivated:events(),async get(){return {...current};},async update(id,{url}){current.url=url;updates.push(url);},async reload(){reloads++;matched=true;}},
 scripting:{async executeScript({args}){assert.equal(args[0].id,row.id);if(args[1]){assert.equal(matched,true);prints++;return [{result:{url}}];}return [{result:matched?{ready:true}:{reason:'Offer No. differs from CSV'}}];}}};
 const runner=vm.runInNewContext(runnerSource+'\nSafwatNexusTabRunner',{chrome,URL,Date:{now:()=>clock},setTimeout(fn,ms){if(ms>=10000)return setTimeout(fn,ms);clock+=ms;queueMicrotask(fn);},clearTimeout,SafwatNexus:core});
 const job={target:{id:99,windowId:7,url:current.url}};const session=runner(job);
 assert.equal(await session.run(row,()=>{}),url);assert.equal(prints,1);assert.equal(reloads,1);assert.deepEqual(updates,[core.recordUrl(row)]);
});
test('new record cannot print until tab load has finished and the same document has remained ready for four seconds',async()=>{
 const events=()=>({addListener(){},removeListener(){}});
 let clock=0,printedAt=-1,firstReady=-1,probeCount=0;
 const current={id:99,windowId:7,active:false,url:core.recordUrl(row)};
 const chrome={tabs:{onCreated:events(),onActivated:events(),async get(){return {...current,status:clock<2000?'loading':'complete'};},async update(){throw Error('no navigation expected');},async reload(){throw Error('no reload expected');}},
 scripting:{async executeScript({args,target}){assert.ok(clock>=2000,'no scripts run before tab is loaded');if(args[1]){printedAt=clock;assert.equal(target.documentIds[0],'document-b');return [{result:{url}}];}probeCount++;if(clock<3000)return [{result:{reason:'Waiting for CRM shell and form to complete loading'}}];
 if(clock<4500)return [{documentId:'document-a',result:{ready:true}}];
 if(firstReady<0)firstReady=clock;return [{documentId:'document-b',result:{ready:true}}];}}};
 const runner=vm.runInNewContext(runnerSource+'\nSafwatNexusTabRunner',{chrome,URL,Date:{now:()=>clock},setTimeout(fn,ms){if(ms>=10000)return setTimeout(fn,ms);clock+=ms;queueMicrotask(fn);},clearTimeout,SafwatNexus:core});
 const session=runner({target:{id:99,windowId:7,url:current.url}});
 assert.equal(await session.run(row,()=>{}),url);assert.ok(probeCount>4);assert.ok(printedAt>=firstReady+4000);
});
test('matching record inputs alone do not authorize native print while its document or ribbon remains loading',async()=>{
 const current=new URL(core.recordUrl(row));let disabled=false,clicks=0;
 const anchor={getAttribute(){return disabled?'true':null;},closest(){return null;},click(){clicks++;}};
 const form={readyState:'loading',getElementById:id=>({value:id==='new_number_i'?row.ref:row.name})};
 const doc={readyState:'complete',getElementById:id=>id==='contentIFrame0'?{contentDocument:form}:{querySelector:()=>anchor}};
 const runner=vm.runInNewContext(runnerSource+'\nSafwatNexusTabRunner',{document:doc,location:current,URL});
 assert.match((await runner.inspectAndPrint(row,true)).reason,/complete loading/);form.readyState='complete';disabled=true;
 assert.match((await runner.inspectAndPrint(row,true)).reason,/become enabled/);assert.equal(clicks,0);
 disabled=false;assert.equal((await runner.inspectAndPrint(row,false)).ready,true);
});
test('only the AUTO command may pass an exact five-field native session link',async()=>{
 assert.equal(core.popupUrl(sessionUrl,row),null);assert.equal(signedPage.forRow(sessionUrl,row),null);assert.equal(signedPage.freshForRow(sessionUrl,row),null);
 assert.equal(core.popupUrl(sessionUrl,row,true),sessionUrl);assert.equal(signedPage.nativeForRow(sessionUrl,row),sessionUrl);
 for(const bad of [sessionUrl+'&Time=1234567890123',sessionUrl+'&Sign=synthetic',sessionUrl+'&extra=1',sessionUrl+'&id='+row.id,sessionUrl.replace(row.id,other),sessionUrl.replace('Safwat','Other'),sessionUrl.replace(uid,'not-a-guid'),sessionUrl.replace(':8002',':5555')]){
  assert.equal(core.popupUrl(bad,row,true),null);assert.equal(signedPage.nativeForRow(bad,row),null);
 }
 const shared={},idle={...tab},a=boot(shared,idle);await a.click();idle.active=false;
 const b=boot(shared,idle,[sessionUrl],false,true);await b.connect();await b.p.onMessage.fire({type:'stage',pilot:false,rows:[row,r2]});
 await b.bg.onMessage.fire({type:'request-signed',index:0});await new Promise(r=>setTimeout(r,0));
 const captured=b.bg.messages.find(m=>m.type==='signed');assert.equal(captured.url,sessionUrl);assert.equal(captured.native,true);
 assert.equal(b.queries,0);assert.ok(!JSON.stringify(b.p.messages).includes('GenerateDocument.aspx'));
});
test('native Print Templates captures the observed five-field link and rejects incomplete signature or wrong record',async()=>{
 const current=new URL(core.recordUrl(row)),original=()=>{throw Error('Unexpected real window');};
 const window={location:current,open:original,frames:[]},listeners=new Set();let nativeLink=sessionUrl,clicks=0;
 const anchor={getAttribute(){return null;},closest(){return null;},contains:e=>e===anchor,click(){clicks++;for(const cb of listeners)cb({target:anchor});window.open(nativeLink);}};
 const doc={readyState:'complete',hidden:true,addEventListener(t,fn){listeners.add(fn);},removeEventListener(t,fn){listeners.delete(fn);},getElementById:id=>id==='contentIFrame0'?{contentDocument:{readyState:'complete',getElementById:id=>({value:id==='new_number_i'?row.ref:row.name})}}:{querySelector:()=>anchor}};
 const runner=vm.runInNewContext(runnerSource+'\nSafwatNexusTabRunner',{window,document:doc,location:current,Date,URL,setTimeout});
 assert.equal((await runner.inspectAndPrint(row,true)).url,sessionUrl);
 nativeLink=sessionUrl+'&Time=1234567890123';assert.match((await runner.inspectAndPrint(row,true)).reason,/unexpected parameters/);
 nativeLink=sessionUrl.replace(row.id,other);assert.match((await runner.inspectAndPrint(row,true)).reason,/record or organization mismatch/);
 assert.equal(window.open,original);assert.equal(clicks,3);assert.equal(listeners.size,0);
});
test('both exact native form variants preserve PDF bytes and ZIP filenames; unproved links and wrong forms fail before POST',async()=>{
 const printSource=fs.readFileSync(path.join(__dirname,'project-nexus-connector/print.js'),'utf8'),zip=require('./project-nexus-connector/zip.js'),JSZip=require('./stored-zip-reader.cjs');
 let formUrl='',wrongAction=false,requests=[],posts=0;
 const f={method:'post',enctype:'application/x-www-form-urlencoded',getAttribute:n=>n==='action'?(wrongAction?formUrl.replace(uid,other):formUrl):null};
 const s={form:f,name:'template',value:'job',selectedOptions:[{text:'Job Offer Template'}],options:[{text:'Job Offer Template'}]},w={form:f,checked:false},b={form:f,name:'download',type:'submit',hasAttribute(){return false;}};
 class Parser{parseFromString(){return {getElementById:id=>({MainContent_ddlSysDocs:s,MainContent_chkWord:w,MainContent_btnDownload:b})[id]};}}
 class Form{constructor(form,submitter){assert.equal(form,f);assert.equal(submitter,b);return [['__VIEWSTATE','state'],['template','job'],['download','Download']];}}
 const print=vm.runInNewContext(printSource+'\nSafwatNexusPrint',{URL,URLSearchParams,Blob,AbortSignal,DOMParser:Parser,FormData:Form,fetch:()=>{throw Error('No real fetch');}});
 const response=(url,body,mime)=>({url,ok:true,headers:new Headers({'content-type':mime}),body:new Blob([body]).stream()});
 const fake=async(raw,opts)=>{requests.push(raw);if(opts.method==='POST'){posts++;assert.equal(opts.body.get('__VIEWSTATE'),'state');assert.equal(opts.body.get('template'),'job');return response('https://dev.excp.sa:8002/PDFFiles/PDFFileSynthetic'+posts+'.pdf','%PDF-1.4\nSynthetic '+posts+'\n%%EOF','application/pdf');}formUrl=raw;return response(raw,'form','text/html');};
 await assert.rejects(print(sessionUrl,row,core,undefined,fake),/not valid/);assert.equal(requests.length,0);
 let transferReady=0;const a=await print(url,row,core,undefined,fake,false,()=>{assert.equal(posts,1);transferReady++;}),next=sessionUrl.replace(row.id,r2.id),bpdf=await print(next,r2,core,undefined,fake,true,()=>{assert.equal(posts,2);transferReady++;});assert.equal(transferReady,2);
 assert.equal(posts,2);assert.equal(await a.text(),'%PDF-1.4\nSynthetic 1\n%%EOF');assert.equal(await bpdf.text(),'%PDF-1.4\nSynthetic 2\n%%EOF');
 const archive=await zip([{name:core.filename(row),blob:a},{name:core.filename(r2),blob:bpdf}]),extracted=await JSZip.loadAsync(await archive.arrayBuffer(),{checkCRC32:true});
 assert.deepEqual(Object.keys(extracted.files),[core.filename(row),core.filename(r2)]);assert.equal(await extracted.file(core.filename(r2)).async('string'),await bpdf.text());
 wrongAction=true;await assert.rejects(print(next,r2,core,undefined,fake,true,()=>{throw Error('Prefetch must not start for an unverified form');}),/did not preserve/);assert.equal(posts,2);
});

function recoveryFixture({hangProbe=false,hangNative=false,badNative=false,allHang=false}={}){
 const event=()=>({addListener(){},removeListener(){}});let clock=0,doc=1,reloads=0,prints=[],updates=[],hung=false,probeHangs=0;
 let current={id:99,windowId:7,active:false,status:'complete',url:core.recordUrl(row)};
 const chrome={tabs:{onCreated:event(),onActivated:event(),async get(){return {...current};},async update(id,{url}){updates.push(url);current.url=url;doc++;},async reload(){reloads++;doc++;}},
 scripting:{async executeScript({args,target}){
  const [r,invoke]=args;
  assert.equal(new URL(current.url).searchParams.get('id').replace(/[{}]/g,''),r.id);
  if(!invoke&&(allHang||hangProbe&&!hung)){hung=true;probeHangs++;return new Promise(()=>{});}
  if(invoke){
   assert.equal(target.documentIds[0],'doc-'+doc);prints.push(doc);
   if(hangNative&&!hung){hung=true;return new Promise(()=>{});}
   if(badNative)return [{documentId:'doc-'+doc,result:{url:sessionUrl.replace(row.id,other),retryable:true}}];
   return [{documentId:'doc-'+doc,result:{url:sessionUrl.replace(row.id,r.id)}}];
  }
  return [{documentId:'doc-'+doc,result:{ready:true}}];
 }}};
 const runner=vm.runInNewContext(runnerSource+'\nSafwatNexusTabRunner',{chrome,URL,Date:{now:()=>clock},setTimeout(fn,ms){if(ms>=10000)return setTimeout(fn,1);clock+=ms;queueMicrotask(fn);},clearTimeout,SafwatNexus:core});
 const job={target:{id:99,windowId:7,url:current.url}},session=runner(job),reasons=[];
 return {session,job,reasons,prints,updates,get reloads(){return reloads;},get probeHangs(){return probeHangs;},run:r=>session.run(r,s=>reasons.push(s))};
}
test('a hanging read-only verification is time-bounded and recovers with a new record document',async()=>{
 const f=recoveryFixture({hangProbe:true});assert.equal(await f.run(row),sessionUrl);
 assert.equal(f.reloads,1);assert.equal(f.probeHangs,1);assert.deepEqual(f.prints,[2]);assert.match(f.reasons[0],/recovery attempt 2 of 3/);
});
test('a hanging MAIN print invocation cannot authorize a PDF; recovery requires a fresh document',async()=>{
 const f=recoveryFixture({hangNative:true});assert.equal(await f.run(row),sessionUrl);
 assert.equal(f.reloads,1);assert.deepEqual(f.prints,[1,2]);assert.match(f.reasons[1],/recovery attempt 2 of 3/);
});
test('transient recovery is capped at three attempts and mismatching links never retry',async()=>{
 const f=recoveryFixture({allHang:true});await assert.rejects(f.run(row),/verification timed out/);
 assert.equal(f.probeHangs,3);assert.equal(f.reloads,2);assert.equal(f.prints.length,0);
 const bad=recoveryFixture({badNative:true});await assert.rejects(bad.run(row),/verified signed link/);
 assert.equal(bad.reloads,0);assert.equal(bad.prints.length,1);
});
test('background recovery refreshes only the owned original CRM tab after exhausted attempts',async()=>{
 const f=recoveryFixture({allHang:true});await assert.rejects(f.run(row),/verification timed out/);
 assert.equal(await f.session.recover(row,()=>{}),true);
 assert.equal(f.reloads,3);assert.equal(f.prints.length,0);
 assert.equal(await f.session.close(),true);
});
test('cancel during a recovery does not reload or print again',async()=>{
 const f=recoveryFixture({hangProbe:true});
 await assert.rejects(f.session.run(row,reason=>{if(reason.includes('recovery attempt'))f.job.cancelled=true;}),/cancelled/);
 assert.equal(f.reloads,0);assert.equal(f.prints.length,0);
});
test('110-row offscreen ZIP retains the first 59 PDFs across a transient native-link timeout',async()=>{
 const offscreenSource=fs.readFileSync(path.join(__dirname,'project-nexus-connector/offscreen.js'),'utf8');
 const zip=require('./project-nexus-connector/zip.js'),JSZip=require('./stored-zip-reader.cjs');
 const rows=Array.from({length:110},(_,i)=>({id:('00000000'+(i+1).toString(16)).slice(-8)+'-1234-4234-9234-123456789abc',ref:'JO'+String(i+1).padStart(5,'0'),name:'Synthetic Candidate '+(i+1),status:'0'}));
 const listeners=new Set(),disconnect=new Set(),states=[],requested=[],pdfs=[];let archive,finished,failed,recovery;
 const done=new Promise(resolve=>{finished=resolve;});
 // Exercise the actual runner with the same long-run failure position, and
 // wire its redacted progress and final link to the actual offscreen job.
 let clock=0,doc=1,failedProbe=false,reloads=0,cur={id:99,windowId:7,active:false,status:'complete',url:core.recordUrl(rows[0])};
 const events=()=>({addListener(){},removeListener(){}});
 const chromeRunner={tabs:{onCreated:events(),onActivated:events(),async get(){return {...cur};},async update(id,{url}){cur.url=url;doc++;},async reload(){reloads++;doc++;}},
 scripting:{async executeScript({args,target}){const [r,invoke]=args;
   assert.equal(new URL(cur.url).searchParams.get('id').replace(/[{}]/g,''),r.id);
   if(!invoke&&r.id===rows[59].id&&!failedProbe){failedProbe=true;return new Promise(()=>{});}
   if(invoke){assert.equal(target.documentIds[0],'doc-'+doc);return [{documentId:'doc-'+doc,result:{url:sessionUrl.replace(row.id,r.id)}}];}
   return [{documentId:'doc-'+doc,result:{ready:true}}];
 }}};
 const runner=vm.runInNewContext(runnerSource+'\nSafwatNexusTabRunner',{chrome:chromeRunner,URL,Date:{now:()=>clock},setTimeout(fn,ms){if(ms>=10000)return setTimeout(fn,1);clock+=ms;queueMicrotask(fn);},clearTimeout,SafwatNexus:core});
 const run=runner({target:{id:99,windowId:7,url:cur.url}});
 const fire=m=>{for(const cb of [...listeners])cb(m);};
 const port={onMessage:{addListener:fn=>listeners.add(fn),removeListener:fn=>listeners.delete(fn)},onDisconnect:{addListener:fn=>disconnect.add(fn)},
 postMessage(m){
   if(m.type==='request-signed'){
     requested.push(m.index);
     run.run(rows[m.index],reason=>{
       if(reason.includes('recovery attempt')){recovery=m.index;assert.equal(pdfs.length,59);}
       fire({type:'signed-progress',index:m.index});
     }).then(url=>fire({type:'signed',index:m.index,url,native:true}),e=>fire({type:'signed',index:m.index,error:e.message}));
   }else if(m.type==='progress')states.push(m);
   else if(m.type==='archive'){assert.equal(m.count,110);finished();}
   else if(m.type==='failed'){failed=m.reason;finished();}
 }};
 const timers=new Set(),makeTimer=(fn,ms)=>{const t=setTimeout(fn,ms);timers.add(t);return t;},clearTimer=t=>{clearTimeout(t);timers.delete(t);};
 class LocalURL extends URL{static createObjectURL(blob){archive=blob;return 'blob:synthetic';}static revokeObjectURL(){}}
 try{
  vm.runInNewContext(offscreenSource,{SafwatNexus:core,SafwatNexusPrint:async(url,r,c,signal,fetcher,native)=>{
    assert.equal(native,true);assert.ok(c.popupUrl(url,r,true));pdfs.push(r.id);
    return new Blob(['%PDF-1.4\n'+r.ref+'\n%%EOF'],{type:'application/pdf'});
  },SafwatNexusZip:zip,chrome:{runtime:{connect:()=>port}},AbortController,Date,URL:LocalURL,
  setTimeout:makeTimer,clearTimeout:clearTimer,setInterval:()=>123,clearInterval(){}});
  fire({type:'job',rows,pilot:false});
  await done;
  assert.equal(failed,undefined);assert.equal(recovery,59);assert.equal(reloads,1);
  assert.equal(pdfs.length,110);assert.equal(new Set(pdfs).size,110);assert.deepEqual(requested,rows.map((_,i)=>i));
  assert.equal(states.filter(s=>s.state==='collected').length,110);
  assert.equal(states.filter(s=>s.state==='cancelled'||s.state==='failed').length,0);
  const extracted=await JSZip.loadAsync(await archive.arrayBuffer(),{checkCRC32:true});
  assert.equal(Object.keys(extracted.files).length,110);
  for(const r of rows)assert.equal(await extracted.file(core.filename(r)).async('string'),'%PDF-1.4\n'+r.ref+'\n%%EOF');
 }finally{fire({type:'release'});for(const t of timers)clearTimeout(t);}
});

test('bridge automatically resets twice after transient stalls, then resumes the exact unfinished row without AUTO',async()=>{
 const shared={},idle={...tab,status:'complete'},a=boot(shared,idle);await a.click();idle.active=false;
 const b=boot(shared,idle,[],n=>{if([2,3].includes(n)){const e=Error('CRM verification timed out');e.retryable=true;return e;}},true);
 await b.connect();await b.p.onMessage.fire({type:'stage',pilot:false,rows:[row,r2]});
 const tick=()=>new Promise(r=>setTimeout(r,5));
 await b.bg.onMessage.fire({type:'request-signed',index:0});await tick();
 await b.bg.onMessage.fire({type:'progress',index:0,state:'collected'});
 for(let attempt=1;attempt<=2;attempt++){
   await b.bg.onMessage.fire({type:'request-signed',index:1});await tick();
   assert.equal(b.bg.messages.filter(m=>m.type==='signed').at(-1).retryable,true);
   await b.bg.onMessage.fire({type:'paused',index:1,count:1,reason:'CRM verification timed out'});await tick();
   assert.equal(b.bg.messages.filter(m=>m.type==='resume').length,attempt);
   assert.equal(b.bg.messages.filter(m=>m.type==='resume').at(-1).index,1);
   assert.equal(b.badge,'BUSY');
 }
 await b.bg.onMessage.fire({type:'request-signed',index:0});await tick();assert.equal(b.calls,3);
 await b.bg.onMessage.fire({type:'request-signed',index:1});await tick();assert.equal(b.calls,4);
 await b.bg.onMessage.fire({type:'progress',index:1,state:'collected'});
 await b.bg.onMessage.fire({type:'archive',count:2,url:'blob:'+extension+'zip',filename:'PROJECT NEXUS - 2 Offer Letters - 2026-12-30T12-00-00-000Z.zip'});
 await tick();assert.equal(b.p.messages.filter(m=>m.state==='completed').length,2);assert.equal(shared.nexusTwoZipPassed,undefined);
});
test('per-record recovery is bounded when CRM remains unresponsive',async()=>{
 const shared={},idle={...tab,status:'complete'},a=boot(shared,idle);await a.click();idle.active=false;
 const b=boot(shared,idle,[],n=>{if(n>1){const e=Error('CRM verification timed out');e.retryable=true;return e;}},true);
 await b.connect();await b.p.onMessage.fire({type:'stage',pilot:false,rows:[row,r2]});
 const tick=()=>new Promise(r=>setTimeout(r,5));
 await b.bg.onMessage.fire({type:'request-signed',index:0});await tick();
 await b.bg.onMessage.fire({type:'progress',index:0,state:'collected'});
 for(let attempt=1;attempt<=3;attempt++){
   await b.bg.onMessage.fire({type:'request-signed',index:1});await tick();
   await b.bg.onMessage.fire({type:'paused',index:1,count:1,reason:'CRM verification timed out'});await tick();
 }
 assert.equal(b.bg.messages.filter(m=>m.type==='resume').length,2);assert.equal(b.badge,'PAUSE');
 assert.ok(b.p.messages.some(m=>m.reason?.startsWith('Paused: 1 PDFs retained')));
 assert.equal(b.p.messages.filter(m=>m.state==='cancelled').length,0);
});

test('offscreen pause at 72/110 preserves original bytes; resume only the unfinished index, with no partial ZIP or duplicate PDF request',async()=>{
 const offscreenSource=fs.readFileSync(path.join(__dirname,'project-nexus-connector/offscreen.js'),'utf8');
 const zip=require('./project-nexus-connector/zip.js'),JSZip=require('./stored-zip-reader.cjs');
 const rows=Array.from({length:110},(_,i)=>({id:('00000000'+(i+1).toString(16)).slice(-8)+'-1234-4234-9234-123456789abc',ref:'JO'+String(i+1).padStart(5,'0'),name:'Synthetic Candidate '+(i+1),status:'0'}));
 let archive,failed,paused=0,finished;const requested=[],pdfs=[],states=[],listeners=new Set();
 const done=new Promise(resolve=>finished=resolve),fire=m=>{for(const cb of [...listeners])cb(m);};
 const port={onMessage:{addListener:fn=>listeners.add(fn),removeListener:fn=>listeners.delete(fn)},onDisconnect:{addListener(){}},
 postMessage(m){
   if(m.type==='request-signed'){
     const i=m.index;requested.push(i);
     if(i===72&&paused<2)queueMicrotask(()=>fire({type:'signed',index:i,error:'CRM record verification timed out.',retryable:true}));
     else queueMicrotask(()=>fire({type:'signed',index:i,url:sessionUrl.replace(row.id,rows[i].id),native:true}));
   }else if(m.type==='progress')states.push(m);
   else if(m.type==='paused'){
     assert.equal(m.index,72);assert.equal(m.count,72);assert.equal(pdfs.length,72);assert.equal(archive,undefined);
     paused++;queueMicrotask(()=>{fire({type:'resume',index:71});fire({type:'resume',index:72});});
   }else if(m.type==='archive'){assert.equal(m.count,110);finished();}
   else if(m.type==='failed'){failed=m.reason;finished();}
 }};
 class LocalURL extends URL{static createObjectURL(blob){archive=blob;return 'blob:synthetic';}static revokeObjectURL(){}}
 vm.runInNewContext(offscreenSource,{SafwatNexus:core,SafwatNexusPrint:async(url,r,c,signal,fetcher,native)=>{
   assert.ok(c.popupUrl(url,r,native));pdfs.push(r.id);return new Blob(['%PDF-1.4\n'+r.ref+'\n%%EOF']);
 },SafwatNexusZip:zip,chrome:{runtime:{connect:()=>port}},AbortController,Date,URL:LocalURL,setTimeout,clearTimeout,setInterval:()=>123,clearInterval(){}});
 fire({type:'job',rows,pilot:false});await done;fire({type:'release'});
 assert.equal(failed,undefined);assert.equal(paused,2);assert.equal(pdfs.length,110);
 assert.equal(new Set(pdfs).size,110);assert.equal(requested.filter(i=>i===72).length,3);assert.equal(requested.length,112);
 assert.equal(states.filter(s=>s.state==='collected').length,110);assert.ok(!states.some(s=>s.state==='cancelled'||s.state==='failed'));
 const extracted=await JSZip.loadAsync(await archive.arrayBuffer(),{checkCRC32:true});
 assert.equal(Object.keys(extracted.files).length,110);
 for(const r of rows)assert.equal(await extracted.file(core.filename(r)).async('string'),'%PDF-1.4\n'+r.ref+'\n%%EOF');
});

test('pipeline authorizes only one link ahead of currently transferring PDF, never two ahead',async()=>{
 const shared={},idle={...tab,status:'complete'},a=boot(shared,idle);await a.click();idle.active=false;
 const b=boot(shared,idle);await b.connect();await b.p.onMessage.fire({type:'stage',pilot:false,rows:[row,r2,r3]});
 const tick=()=>new Promise(r=>setTimeout(r,1));
 await b.bg.onMessage.fire({type:'request-signed',index:0});await tick();
 await b.bg.onMessage.fire({type:'progress',index:0,state:'downloading'});
 await b.bg.onMessage.fire({type:'request-signed',index:1});await tick();assert.equal(b.calls,2);
 await b.bg.onMessage.fire({type:'progress',index:1,state:'downloading'});
 await b.bg.onMessage.fire({type:'request-signed',index:2});await tick();assert.equal(b.calls,2);
 await b.bg.onMessage.fire({type:'progress',index:0,state:'collected'});
 await b.bg.onMessage.fire({type:'request-signed',index:2});await tick();assert.equal(b.calls,3);
});
test('visible CRM cannot invoke native print even when identity matches',async()=>{
 const current=new URL(core.recordUrl(row));let clicks=0;
 const anchor={getAttribute(){return null;},closest(){return null;},click(){clicks++;}};
 const doc={hidden:false,readyState:'complete',getElementById:id=>id==='contentIFrame0'?{contentDocument:{readyState:'complete',getElementById:id=>({value:id==='new_number_i'?row.ref:row.name})}}:{querySelector:()=>anchor}};
 const runner=vm.runInNewContext(runnerSource+'\nSafwatNexusTabRunner',{document:doc,location:current,URL});
 const result=await runner.inspectAndPrint(row,true);assert.equal(result.needsUser,true);assert.equal(clicks,0);
});
test('activation or closure pauses ownership without navigating, reloading or printing',async()=>{
 const events=()=>{const ls=new Set();return {addListener:fn=>ls.add(fn),removeListener:fn=>ls.delete(fn),fire:value=>{for(const fn of ls)fn(value);}};};
 const onActivated=events(),onRemoved=events();let touches=0;
 const chrome={tabs:{onCreated:events(),onActivated,onRemoved,async get(){return {id:99,windowId:7,active:false,status:'complete',url:core.recordUrl(row)};},async update(){touches++;},async reload(){touches++;}},scripting:{async executeScript(){touches++;}}};
 const runner=vm.runInNewContext(runnerSource+'\nSafwatNexusTabRunner',{chrome,URL,Date,setTimeout,clearTimeout,SafwatNexus:core});
 for(const fire of [()=>onActivated.fire({tabId:99}),()=>onRemoved.fire(99)]){
   const s=runner({target:{id:99,windowId:7,url:core.recordUrl(row)}});fire();
   await assert.rejects(s.run(row,()=>{}),e=>e.needsUser===true&&!e.retryable);assert.equal(await s.close(),false);
 }
 assert.equal(touches,0);
});
test('user interruption pauses exact unfinished row and cannot auto-resume before explicit AUTO designation',async()=>{
 const shared={},idle={...tab,status:'complete'},a=boot(shared,idle);await a.click();idle.active=false;
 const b=boot(shared,idle,[],n=>{if(n===2){const e=Error('Reserved CRM tab was activated');e.needsUser=true;return e;}});
 await b.connect();await b.p.onMessage.fire({type:'stage',pilot:false,rows:[row,r2]});
 const tick=()=>new Promise(r=>setTimeout(r,5));
 await b.bg.onMessage.fire({type:'request-signed',index:0});await tick();
 await b.bg.onMessage.fire({type:'progress',index:0,state:'collected'});
 await b.bg.onMessage.fire({type:'request-signed',index:1});await tick();assert.equal(b.bg.messages.filter(m=>m.type==='signed').at(-1).needsUser,true);
 await b.bg.onMessage.fire({type:'paused',index:1,count:1,reason:'Reserved CRM tab was activated',needsUser:true});await tick();
 assert.equal(b.bg.messages.filter(m=>m.type==='resume').length,0);assert.equal(b.badge,'PAUSE');
 assert.ok(b.p.messages.some(m=>m.type==='paused'&&m.count===1));
 idle.active=true;await b.click();idle.active=false;await b.bg.onMessage.fire({type:'keepalive'});await tick();
 assert.equal(b.bg.messages.filter(m=>m.type==='resume').at(-1).index,1);assert.equal(b.badge,'BUSY');
});
test('offscreen overlaps next native link with one PDF transfer (no concurrent PDF POSTs) and pause retains completed bytes',async()=>{
 const script=fs.readFileSync(path.join(__dirname,'project-nexus-connector/offscreen.js'),'utf8'),zip=require('./project-nexus-connector/zip.js');
 const rows=[row,r2,r3],listeners=new Set(),requested=[],calls=[],paused=[],states=[];let inFlight=0,max=0,releaseFirst,firstRequest,archive,finished,fail;
 const firstPdf=new Promise(r=>releaseFirst=r),nextRequested=new Promise(r=>firstRequest=r),done=new Promise(r=>finished=r);
 const fire=m=>{for(const cb of [...listeners])cb(m);};
 let interrupted=false;
 const port={onMessage:{addListener:fn=>listeners.add(fn),removeListener:fn=>listeners.delete(fn)},onDisconnect:{addListener(){}},postMessage(m){
   if(m.type==='request-signed'){
     const i=m.index;requested.push(i);
     if(i===1&&!interrupted){interrupted=true;firstRequest();queueMicrotask(()=>fire({type:'signed',index:i,error:'CRM tab activated',needsUser:true}));}
     else queueMicrotask(()=>fire({type:'signed',index:i,url:sessionUrl.replace(row.id,rows[i].id),native:true}));
   }else if(m.type==='progress')states.push(m);
   else if(m.type==='paused'){paused.push(m);assert.equal(m.count,1);assert.equal(m.needsUser,true);queueMicrotask(()=>fire({type:'resume',index:1}));}
   else if(m.type==='archive')finished();
   else if(m.type==='failed'){fail=m.reason;finished();}
 }};
 class LocalURL extends URL{static createObjectURL(blob){archive=blob;return 'blob:synthetic';}static revokeObjectURL(){}}
 vm.runInNewContext(script,{SafwatNexus:core,SafwatNexusPrint:async(url,r,c,signal,fetcher,native,transferReady)=>{calls.push(r.ref);inFlight++;max=Math.max(max,inFlight);transferReady();if(r===row||r.id===row.id)await firstPdf;inFlight--;return new Blob(['%PDF-1.4\n'+r.ref+'\n%%EOF']);},SafwatNexusZip:zip,chrome:{runtime:{connect:()=>port}},AbortController,Date,URL:LocalURL,setTimeout,clearTimeout,setInterval:()=>123,clearInterval(){}});
 fire({type:'job',rows,pilot:false});await nextRequested;
 // Row 2's link is requested while row 1 is still transferring.
 assert.equal(inFlight,1);assert.deepEqual(calls,[row.ref]);assert.deepEqual(requested,[0,1]);
 releaseFirst();await done;fire({type:'release'});
 assert.equal(fail,undefined);assert.equal(max,1);assert.equal(paused.length,1);assert.deepEqual(calls,rows.map(r=>r.ref));assert.deepEqual(requested,[0,1,1,2]);
 assert.equal(states.filter(s=>s.state==='collected').length,3);assert.ok(archive.size>0);
});
