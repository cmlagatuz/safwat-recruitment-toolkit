const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const core=require('./project-nexus-connector/core.js'),signedPage=require('./project-nexus-connector/signed-page.js');
const source=fs.readFileSync(path.join(__dirname,'project-nexus-connector/bridge.js'),'utf8'),runnerSource=fs.readFileSync(path.join(__dirname,'project-nexus-connector/tab-runner.js'),'utf8');
const row={id:'12345678-1234-4234-9234-123456789abc',ref:'JO00001',name:'Synthetic Candidate',status:'0'};
const uid='22345678-1234-4234-9234-123456789abc',other='32345678-1234-4234-9234-123456789abc';
const raw='https://dev.excp.sa:8002/GenerateDocument.aspx?id={'+row.id+'}&orglcid=1033&orgname=Safwat&typename=new_joboffer&UID={'+uid+'}&Time='+Date.now()+'&Sign=synthetic';
const url=new URL(raw).href,workspaceUrl='https://safwahr-workspace.web.app/workspace',extension='chrome-extension://synthetic/',startUrl='https://dev.excp.sa:5555/Safwat/main.aspx#list';
function event(){const listeners=[];return {addListener(fn){listeners.push(fn);},async fire(...a){await Promise.all(listeners.map(fn=>fn(...a)));}};}
function makePort(name,sender){return {name,sender,messages:[],onMessage:event(),onDisconnect:event(),postMessage(m){this.messages.push(m);},disconnect(){}};}
function boot(shared,tab,links=[],failure=false){
  const external=event(),internal=event(),click=event(),updated=event(),removed=event();let bg,opens=0,badge='',calls=0,queries=0;
  const runner=job=>({async run(row,verified){calls++;verified('Native command');if(failure)throw Error('Native link not returned');return url.replace('12345678-1234-4234-9234-123456789abc',row.id);},async close(){return true;}});runner.isCRM=raw=>raw===startUrl;
  const chrome={
    runtime:{onConnectExternal:external,onConnect:internal,getURL:x=>extension+x,getManifest:()=>({version:'2.0.1'})},
    storage:{session:{async get(key){return {[key]:shared[key]};},async set(values){Object.assign(shared,values);},async remove(key){delete shared[key];}}},
    action:{onClicked:click,async setBadgeText({text}){badge=text;},async setBadgeBackgroundColor(){},async setTitle(){}},
    tabs:{onRemoved:removed,onUpdated:updated,async get(id){assert.equal(id,99);return {...tab};},async query(filter){queries++;assert.deepEqual(Array.from(filter.url),['https://dev.excp.sa/GenerateDocument.aspx*']);return links.map(url=>({url,status:'complete'}));}},
    offscreen:{hasDocument:async()=>false,async createDocument(){opens++;bg=makePort('nexus-background',{url:extension+'offscreen.html'});await internal.fire(bg);},async closeDocument(){}},downloads:{async download(){return 333;},async search(){return [{state:'complete',exists:true,filename:'PROJECT NEXUS - 2 Offer Letters - 2026-12-30T12-00-00-000Z.zip'}];},async cancel(){}}
  };
  vm.runInNewContext(source,{chrome,URL,Date,Promise,setTimeout,importScripts(){},SafwatNexus:core,SafwatNexusSignedPage:signedPage,SafwatNexusTabRunner:runner});
  const p=makePort('safwat-nexus-v1',{url:workspaceUrl,tab:{id:10,windowId:7}});
  return {p,async connect(){await external.fire(p);},click:()=>click.fire({...tab}),get badge(){return badge;},get opens(){return opens;},get bg(){return bg;},get calls(){return calls;},get queries(){return queries;}};
}
const tab={id:99,windowId:7,url:startUrl,active:true};
test('QUICK needs no toolbar designation; one fresh matching open link goes to trusted offscreen only',async()=>{
 const b=boot({},tab,[url,url]);await b.connect();await b.p.onMessage.fire({type:'stage',pilot:true,rows:[row]});
 assert.ok(b.p.messages.some(m=>m.reason?.startsWith('QUICK:')));assert.equal(b.opens,1);assert.equal(b.queries,1);assert.equal(b.calls,0);
 await b.bg.onMessage.fire({type:'request-signed',index:0});assert.equal(b.bg.messages.find(m=>m.type==='signed').url,url);
 assert.ok(!JSON.stringify(b.p.messages).includes('Sign='));
});
test('QUICK refuses stale, other-record, and ambiguous fresh native links',async()=>{
 const stale=url.replace(/Time=\d+/,'Time='+String(Date.now()-360000)),wrong=url.replace(row.id,other);
 for(const links of [[],[stale],[wrong],[url,url.replace('Sign=synthetic','Sign=other')]]){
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
test('ZIP requires an explicitly designated tab and successful two-offer ZIP before any larger batch',async()=>{
 const b=boot({},tab,[url]);await b.connect();await b.p.onMessage.fire({type:'stage',pilot:false,rows:[row,r2]});assert.match(b.p.messages[0].reason,/Designate/);assert.equal(b.opens,0);
 const shared={},idle={...tab},a=boot(shared,idle);await a.click();idle.active=false;
 const c=boot(shared,idle);await c.connect();await c.p.onMessage.fire({type:'stage',pilot:false,rows:[row,r2,r3]});assert.match(c.p.messages[0].reason,/two-offer ZIP/);assert.equal(c.opens,0);
});
test('two verified native PDFs are sequential; only completed ZIP download unlocks larger batch',async()=>{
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
 for(let n=0;n<20&&!shared.nexusTwoZipPassed;n++)await new Promise(r=>setTimeout(r,0));
 assert.equal(shared.nexusTwoZipPassed,true);assert.equal(shared.nexusPilotTab.id,99);
 assert.equal(b.p.messages.filter(m=>m.state==='completed').length,2);
 await b.p.onMessage.fire({type:'stage',pilot:false,rows:[row,r2,r3]});assert.equal(b.opens,2);
});
test('batch rejects non-pending records and counts beyond pilot limit',async()=>{
 const shared={},idle={...tab};const a=boot(shared,idle);await a.click();idle.active=false;shared.nexusTwoZipPassed=true;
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
 const runner=vm.runInNewContext(runnerSource+'\nSafwatNexusTabRunner',{chrome,URL,Date:{now:()=>clock},setTimeout(fn,ms){clock+=ms;queueMicrotask(fn);},SafwatNexus:core});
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
 const runner=vm.runInNewContext(runnerSource+'\nSafwatNexusTabRunner',{chrome,URL,Date:{now:()=>clock},setTimeout(fn,ms){clock+=ms;queueMicrotask(fn);},SafwatNexus:core});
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
 const runner=vm.runInNewContext(runnerSource+'\nSafwatNexusTabRunner',{chrome,URL,Date:{now:()=>clock},setTimeout(fn,ms){clock+=ms;queueMicrotask(fn);},SafwatNexus:core});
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
