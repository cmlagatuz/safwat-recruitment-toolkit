const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const core=require('./project-nexus-connector/core.js'),signedPage=require('./project-nexus-connector/signed-page.js');
const source=fs.readFileSync(path.join(__dirname,'project-nexus-connector/bridge.js'),'utf8');
const row={id:'12345678-1234-4234-9234-123456789abc',ref:'JO00001',name:'Synthetic One',status:'0'};
const uid='22345678-1234-4234-9234-123456789abc',other='32345678-1234-4234-9234-123456789abc';
const raw='https://dev.excp.sa:8002/GenerateDocument.aspx?id={'+row.id+'}&orglcid=1033&orgname=Safwat&typename=new_joboffer&UID={'+uid+'}&Time=synthetic&Sign=synthetic';
const url=new URL(raw).href,workspaceUrl='https://safwahr-workspace.web.app/workspace',extension='chrome-extension://synthetic/';
const start={id:99,windowId:7,url,active:true};
function event(){const listeners=[];return {addListener(fn){listeners.push(fn);},async fire(...a){await Promise.all(listeners.map(fn=>fn(...a)));}};}
function makePort(name,sender){return {name,sender,messages:[],onMessage:event(),onDisconnect:event(),postMessage(m){this.messages.push(m);},disconnect(){}};}
function boot(shared,tab){
  const external=event(),internal=event(),click=event(),updated=event(),removed=event();let bg,opens=0,badge='';
  const chrome={
    runtime:{onConnectExternal:external,onConnect:internal,getURL:x=>extension+x,getManifest:()=>({version:'2.0.1'})},
    storage:{session:{async get(key){return {[key]:shared[key]};},async set(values){Object.assign(shared,values);},async remove(key){delete shared[key];}}},
    action:{onClicked:click,async setBadgeText({text}){badge=text;},async setBadgeBackgroundColor(){},async setTitle(){}},
    tabs:{onRemoved:removed,onUpdated:updated,async get(id){assert.equal(id,99);return {...tab};}},
    offscreen:{hasDocument:async()=>false,async createDocument(){opens++;bg=makePort('nexus-background',{url:extension+'offscreen.html'});await internal.fire(bg);},async closeDocument(){}},
    downloads:{}
  };
  // No tabs.create, tabs.update, scripting or windows APIs at all in this mock.
  vm.runInNewContext(source,{chrome,URL,Date,Promise,setTimeout,importScripts(){},SafwatNexus:core,SafwatNexusSignedPage:signedPage});
  const p=makePort('safwat-nexus-v1',{url:workspaceUrl,tab:{id:10,windowId:5}});
  return {p,async connect(){await external.fire(p);},click:()=>click.fire({...tab}),updated,removed,get badge(){return badge;},get opens(){return opens;},get bg(){return bg;}};
}
test('exact native CRM link preserves all supplied query values, including opaque signature',()=>{
 assert.equal(signedPage.structure(raw),url);assert.equal(signedPage.forRow(raw,row),url);
 for(const wrong of [raw.replace('dev.excp.sa','wrong.example'),raw.replace('8002','5555'),raw.replace('orgname=Safwat','orgname=Other'),raw.replace('orglcid=1033','orglcid=1025'),raw.replace('typename=new_joboffer','typename=account'),raw.replace('Sign=synthetic','Sign='),raw+'&Sign=other',raw.replace(uid,'not-guid'),raw+'#fragment']) assert.equal(signedPage.structure(wrong),null);
 assert.equal(signedPage.forRow(raw,{...row,id:other}),null);
});
test('designation persists digest only, not signed URL or signing parameters',async()=>{
 const shared={},a=boot(shared,{...start});await a.click();assert.equal(a.badge,'LINK');
 assert.match(shared.nexusPilotTab.fingerprint,/^[0-9a-f]{64}$/);
 const serialized=JSON.stringify(shared);assert.ok(!serialized.includes('Time=')&&!serialized.includes('Sign=')&&!serialized.includes('https://')&&!serialized.includes(row.id));
});
test('existing signed popup in another window can supply one verified link after worker restart, without navigation',async()=>{
 const shared={},tab={...start};const a=boot(shared,tab);await a.click();
 const b=boot(shared,tab);await b.connect();await b.p.onMessage.fire({type:'stage',pilot:true,rows:[row]});
 assert.ok(b.p.messages.some(m=>m.type==='staged'));assert.equal(b.opens,1);assert.equal(shared.nexusPilotTab,undefined);
 assert.ok(!JSON.stringify(b.p.messages).includes('Sign='));
 await b.bg.onMessage.fire({type:'request-signed',index:0});
 const signed=b.bg.messages.find(m=>m.type==='signed');assert.equal(signed.url,url);
 assert.ok(!JSON.stringify(b.p.messages).includes('Sign='));
 await b.bg.onMessage.fire({type:'request-signed',index:0});
 assert.equal(b.bg.messages.filter(m=>m.type==='signed').length,1);
});
test('wrong selected offer is refused before an offscreen document or PDF request',async()=>{
 const shared={},b=boot(shared,{...start});await b.click();await b.connect();
 await b.p.onMessage.fire({type:'stage',pilot:true,rows:[{...row,id:other}]});
 assert.equal(b.p.messages[0].state,'failed');assert.match(b.p.messages[0].reason,/not a verified signed link for the selected offer/);assert.equal(b.opens,0);
});
test('different fresh signed URL after designation is refused, never replaced or guessed',async()=>{
 const shared={},tab={...start},b=boot(shared,tab);await b.click();tab.url=url.replace('Sign=synthetic','Sign=changed');
 await b.connect();await b.p.onMessage.fire({type:'stage',pilot:true,rows:[row]});assert.match(b.p.messages[0].reason,/signed link changed/);assert.equal(b.opens,0);
});
test('expired or absent designation reports Failed, no processing',async()=>{
 for(const shared of [{},{nexusPilotTab:{id:99,windowId:7,fingerprint:await signedPage.fingerprint(url),at:Date.now()-6*60000}}]){
 const b=boot(shared,{...start});await b.connect();await b.p.onMessage.fire({type:'stage',pilot:true,rows:[row]});assert.equal(b.p.messages[0].state,'failed');assert.equal(b.opens,0);
 }
});
test('non-signed record or viewer page cannot be designated',async()=>{
 for(const wrong of ['https://dev.excp.sa:5555/Safwat/main.aspx','https://dev.excp.sa:8002/PDFFiles/PDFFileSynthetic.pdf']){
 const shared={},b=boot(shared,{...start,url:wrong});await b.click();assert.equal(b.badge,'PAGE');assert.equal(shared.nexusPilotTab,undefined);
 }
});
test('direct pilot refuses ZIP and never creates a CRM tab',async()=>{
 const shared={},b=boot(shared,{...start});await b.click();await b.connect();await b.p.onMessage.fire({type:'stage',pilot:false,rows:[row]});assert.match(b.p.messages[0].reason,/Batch export is disabled/);assert.equal(b.opens,0);
 assert.doesNotMatch(source,/chrome\.tabs\.(create|update)|chrome\.windows\.create|chrome\.scripting/);
});
