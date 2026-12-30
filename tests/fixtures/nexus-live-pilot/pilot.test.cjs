const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const core=require('./project-nexus-connector/core.js'),source=fs.readFileSync(require('node:path').join(__dirname,'project-nexus-connector/tab-runner.js'),'utf8');
const row={id:'12345678-1234-4234-9234-123456789abc',ref:'JO00001',name:'Synthetic Candidate',status:'0'};
const start='https://dev.excp.sa:5555/Safwat/main.aspx#synthetic',record=core.recordUrl(row);
const signed='https://dev.excp.sa:8002/GenerateDocument.aspx?id='+row.id+'&typename=new_joboffer&Time=synthetic&Sign=synthetic';
function event(){const listeners=new Set();return {addListener:f=>listeners.add(f),removeListener:f=>listeners.delete(f),fire:v=>{for(const f of listeners)f(v);}}}
function setup({ref=row.ref,name=row.name,link=signed,unexpected=false,active=false}={}){
  const tab={id:9,windowId:5,url:start,active},updates=[],created=event(),activated=event();let clicks=0;
  const original=()=>{throw Error('Unexpected real popup')},window={open:original},location={href:start};
  const anchor={querySelector:()=>null,click(){clicks++;window.open(link);if(unexpected)created.fire({openerTabId:tab.id});}};
  const document={title:'Stale Visa Title',getElementById:id=>id==='contentIFrame0'?{contentDocument:{getElementById:id=>({value:id==='new_number_i'?ref:name})}}:id.includes('printx.Form')?{querySelector:()=>anchor}:null};
  let context=vm.createContext({URL,window,document,location,Date,setTimeout,console,SafwatNexus:core,chrome:{tabs:{onCreated:created,onActivated:activated,get:async()=>({...tab}),update:async(id,{url})=>{assert.equal(id,9);updates.push(url);tab.url=url;location.href=url;}},scripting:{executeScript:async({func,args})=>[{result:await func(...args)}]}}});
  const runner=vm.runInContext(source+'\nSafwatNexusTabRunner',context);
  return {runner,job:{rows:[row],target:{...tab},cancelled:false,finishing:false},window,original,updates,location,get clicks(){return clicks;}};
}
test('guard and restore the designated existing tab; capture exact native link once',async()=>{
 const h=setup();let verified=0;
 assert.equal(await h.runner(h.job,()=>verified++),signed);assert.equal(verified,1);assert.deepEqual(h.updates,[record,start]);assert.equal(h.clicks,1);assert.equal(h.window.open,h.original);
});
test('do not touch an active CRM tab',async()=>{
 const h=setup({active:true});await assert.rejects(h.runner(h.job,()=>{}),/activated or moved/);assert.equal(h.updates.length,0);assert.equal(h.clicks,0);
});
test('reject wrong offer/candidate before invoking native print',async()=>{
 for(const opts of [{ref:'JO99999'},{name:'Different'}]){
   const h=setup(opts);h.location.href=record;const result=await h.runner.inspectAndPrint(row,true);assert.match(result.reason,/differs/);assert.equal(h.clicks,0);
 }
});
test('refuse mismatched signed-link and restore hook',async()=>{
 const h=setup({link:signed.replace(row.id,'22345678-1234-4234-9234-123456789abc')});
 await assert.rejects(h.runner(h.job,()=>{}),/unexpected or ambiguous/);assert.equal(h.window.open,h.original);assert.deepEqual(h.updates,[record,start]);
});
test('stop if CRM opens unexpected visible popup',async()=>{
 const h=setup({unexpected:true});await assert.rejects(h.runner(h.job,()=>{}),/unexpected popup/);assert.equal(h.window.open,h.original);assert.deepEqual(h.updates,[record,start]);
});
