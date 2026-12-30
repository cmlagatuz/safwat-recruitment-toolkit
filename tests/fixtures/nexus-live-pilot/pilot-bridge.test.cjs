const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const core=require('./project-nexus-connector/core.js'),source=fs.readFileSync(require('node:path').join(__dirname,'project-nexus-connector/bridge.js'),'utf8');
const row={id:'12345678-1234-4234-9234-123456789abc',ref:'JO00001',name:'Synthetic One',status:'0'};
const url='https://dev.excp.sa:5555/Safwat/main.aspx#synthetic',workspaceUrl='https://safwahr-workspace.web.app/workspace';
const extension='chrome-extension://synthetic/';
const start={id:99,windowId:7,url,active:true};
function event(){const listeners=[];return {addListener(fn){listeners.push(fn);},async fire(...a){await Promise.all(listeners.map(fn=>fn(...a)));}};}
function makePort(name,sender){return {name,sender,messages:[],onMessage:event(),onDisconnect:event(),postMessage(m){this.messages.push(m);},disconnect(){}};}
function boot(shared,tab){
  const external=event(),internal=event(),click=event(),updated=event(),removed=event();let bg,opens=0,badge='';
  const runner=async()=>{throw Error('Not included in this handshake test');};runner.isCRM=raw=>raw===url;
  const chrome={
    runtime:{onConnectExternal:external,onConnect:internal,getURL:x=>extension+x,getManifest:()=>({version:'2.0.1'})},
    storage:{session:{async get(key){return {[key]:shared[key]};},async set(values){Object.assign(shared,values);},async remove(key){delete shared[key];}}},
    action:{onClicked:click,async setBadgeText({text}){badge=text;},async setBadgeBackgroundColor(){},async setTitle(){}},
    tabs:{onRemoved:removed,onUpdated:updated,async get(id){assert.equal(id,99);return {...tab};}},
    offscreen:{hasDocument:async()=>false,async createDocument(){opens++;bg=makePort('nexus-background',{url:extension+'offscreen.html'});await internal.fire(bg);},async closeDocument(){}},
    downloads:{}
  };
  vm.runInNewContext(source,{chrome,URL,Date,Promise,setTimeout,importScripts(){},SafwatNexus:core,SafwatNexusTabRunner:runner});
  const p=makePort('safwat-nexus-v1',{url:workspaceUrl,tab:{id:10,windowId:7}});
  return {p,async connect(){await external.fire(p);},click:()=>click.fire({...tab}),updated,removed,get badge(){return badge;},get opens(){return opens;},get bg(){return bg;}};
}
test('a real explicit nomination survives a simulated service-worker restart and is consumed once',async()=>{
 const shared={},tab={...start};
 const a=boot(shared,tab);await a.click();assert.equal(a.badge,'TEST');assert.equal(shared.nexusPilotTab.id,99);
 tab.active=false;const b=boot(shared,tab);await b.connect();
 await b.p.onMessage.fire({type:'stage',pilot:true,rows:[row]});
 assert.ok(b.p.messages.some(m=>m.type==='staged'));assert.ok(b.p.messages.some(m=>m.type==='progress'&&m.state==='opening'));assert.equal(b.opens,1);assert.ok(b.bg.messages.some(m=>m.type==='job'&&m.pilot===true));assert.equal(shared.nexusPilotTab,undefined);
});
test('missing nomination appears as Failed in the row BEFORE the error message, no CRM processing',async()=>{
 const b=boot({}, {...start,active:false});await b.connect();await b.p.onMessage.fire({type:'stage',pilot:true,rows:[row]});
 assert.equal(b.p.messages[0].type,'progress');assert.equal(b.p.messages[0].state,'failed');assert.match(b.p.messages[0].reason,/No designated CRM tab/);assert.equal(b.p.messages[1].type,'error');assert.equal(b.opens,0);
});
test('ZIP stays disabled, with an explicit row failure and no request',async()=>{
 const b=boot({}, {...start,active:false});await b.connect();await b.p.onMessage.fire({type:'stage',pilot:false,rows:[row]});
 assert.match(b.p.messages[0].reason,/Batch export is disabled/);assert.equal(b.opens,0);
});
test('wrong page gives an actionable badge without designation',async()=>{
 const shared={},b=boot(shared,{...start,url:'https://dev.excp.sa:5555/Safwat/WebResources/grid'});await b.click();
 assert.equal(b.badge,'CRM');assert.equal(shared.nexusPilotTab,undefined);
});
test('active and stale tabs fail closed without contacting the CRM',async()=>{
 for(const stale of [true,false]){
 const shared={nexusPilotTab:{id:99,windowId:7,url,at:Date.now()-(stale?31*60000:0)}};
 const b=boot(shared,{...start,active:!stale});await b.connect();await b.p.onMessage.fire({type:'stage',pilot:true,rows:[row]});
 assert.equal(b.p.messages[0].state,'failed');assert.equal(b.opens,0);
 }
});
test('navigating designated tab invalidates the stored designation',async()=>{
 const shared={},b=boot(shared,{...start});await b.click();await b.updated.fire(99,{url:'https://dev.excp.sa:5555/Safwat/main.aspx#changed'});
 assert.equal(shared.nexusPilotTab,undefined);
});
