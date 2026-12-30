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
  const runner=async(job,verified)=>{calls++;verified('Native command');if(failure)throw Error('Native link not returned');return url;};runner.isCRM=raw=>raw===startUrl;
  const chrome={
    runtime:{onConnectExternal:external,onConnect:internal,getURL:x=>extension+x,getManifest:()=>({version:'2.0.1'})},
    storage:{session:{async get(key){return {[key]:shared[key]};},async set(values){Object.assign(shared,values);},async remove(key){delete shared[key];}}},
    action:{onClicked:click,async setBadgeText({text}){badge=text;},async setBadgeBackgroundColor(){},async setTitle(){}},
    tabs:{onRemoved:removed,onUpdated:updated,async get(id){assert.equal(id,99);return {...tab};},async query(filter){queries++;assert.deepEqual(Array.from(filter.url),['https://dev.excp.sa/GenerateDocument.aspx*']);return links.map(url=>({url,status:'complete'}));}},
    offscreen:{hasDocument:async()=>false,async createDocument(){opens++;bg=makePort('nexus-background',{url:extension+'offscreen.html'});await internal.fire(bg);},async closeDocument(){}},downloads:{}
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
test('ZIP remains disabled until the automatic pilot succeeds',async()=>{
 const b=boot({},tab,[url]);await b.connect();await b.p.onMessage.fire({type:'stage',pilot:false,rows:[row]});assert.match(b.p.messages[0].reason,/Batch export is disabled/);assert.equal(b.opens,0);
});
test('native anchor click captures a signed link from another accessible same-origin frame and restores both hooks',async()=>{
 const current=new URL(core.recordUrl(row)),original=function(){throw Error('unexpected real popup');};
 const child={location:current,open:original,frames:[]},window={location:current,open:original,frames:[child]};
 const listeners=new Set();let anchors=0,spans=0;
 const anchor={contains:e=>e===anchor,querySelector:()=>({click(){spans++;}}),click(){anchors++;for(const cb of listeners)cb({target:anchor});child.open(url);}};
 const doc={hidden:true,addEventListener(type,fn){listeners.add(fn);},removeEventListener(type,fn){listeners.delete(fn);},getElementById(id){return id==='contentIFrame0'?{contentDocument:{getElementById:id=>({value:id==='new_number_i'?row.ref:row.name})}}:id.includes('printx.Form')?{querySelector:()=>anchor}:null;}};
 const runner=vm.runInNewContext(runnerSource+'\nSafwatNexusTabRunner',{window,document:doc,location:current,Date,URL,setTimeout,SafwatNexus:core});
 const result=await runner.inspectAndPrint(row,true);assert.equal(result.url,url);assert.equal(anchors,1);assert.equal(spans,0);assert.equal(window.open,original);assert.equal(child.open,original);assert.equal(listeners.size,0);
});
