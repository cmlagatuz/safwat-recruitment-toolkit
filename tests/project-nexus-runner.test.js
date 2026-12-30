const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const core=require('../public/js/project-nexus-core.js');
const source=fs.readFileSync('public/nexus/connector/runner.js','utf8');
const rows=[{id:'12345678-1234-4234-9234-123456789abc',ref:'JO00001',name:'Synthetic One',status:'0'},{id:'22345678-1234-4234-9234-123456789abc',ref:'JO00002',name:'Synthetic Two',status:'1'}];
function event(){const fns=new Set();return {addListener:f=>fns.add(f),removeListener:f=>fns.delete(f),emit:(...a)=>{for(const fn of fns)fn(...a);}};}
function element(){return {children:[],textContent:'',disabled:false,value:0,append(...a){this.children.push(...a);this.lastChild=a.at(-1);},replaceChildren(){this.children=[];}};}
function harness(mode='success'){
  const ui=Object.fromEntries(['rows','progress','start','stop','state','summary'].map(id=>[id,element()]));
  const messages=[],opened=[],closed=[],suggestions=[],tabs=new Map(),downloads=new Map();
  const onCreated=event(),onTarget=event(),onFilename=event(),onMessage=event(),onDisconnect=event();
  const port={onMessage,onDisconnect,postMessage:m=>messages.push(m)};
  let next=10,clock=0,wordUnchecked=0,templatePrints=0;
  const chrome={runtime:{connect:()=>port},tabs:{
    async create({url}){const id=next++,row=rows.find(r=>core.recordUrl(r)===url);assert.ok(row);tabs.set(id,{id,url,row,status:'complete',title:'Job Offer: '+row.ref,kind:'record'});opened.push(row.ref);return {id};},
    async get(id){return tabs.get(id);},async remove(id){tabs.delete(id);closed.push(id);},onCreated
  },webNavigation:{onCreatedNavigationTarget:onTarget},downloads:{onDeterminingFilename:onFilename,async search({id}){return [downloads.get(id)];}},
  scripting:{async executeScript({target,func,args}){
    const t=tabs.get(target.tabId);assert.ok(t);const row=t.row;
    const print={getClientRects:()=>[{}],querySelector:()=>print,click(){
      const id=next++,url='https://dev.excp.sa:8002/GenerateDocument.aspx?id='+encodeURIComponent('{'+row.id+'}')+'&typename=new_joboffer&Time=synthetic&Sign=synthetic';
      tabs.set(id,{id,url,row,kind:'popup',status:'complete'});onTarget.emit({sourceTabId:t.id,tabId:id});onCreated.emit({id,openerTabId:t.id});
    }};
    const field={value:mode==='name-mismatch'?'Wrong Name':row.name};
    const sel={options:[{text:'Job Offer Template',value:'1'}],value:'1',selectedOptions:[{text:'Job Offer Template'}]};
    const word={checked:true,click(){this.checked=false;wordUnchecked++;}};
    const btn={disabled:false,getClientRects:()=>[{}],click(){
      assert.equal(word.checked,false);templatePrints++;
      const id=next++,item={id,mime:'application/pdf',filename:'offer.pdf',url:mode==='unrelated'?'https://unrelated.example/file.pdf':t.url};
      onFilename.emit(item,proposal=>{if(proposal){suggestions.push(proposal.filename);downloads.set(id,{...item,exists:true,state:'complete',filename:'/home/downloads/'+proposal.filename});}});
    }};
    const doc={getElementById(id){
      if(id==='contentIFrame0')return {contentDocument:{getElementById:()=>field}};
      if(id.startsWith('new_joboffer|'))return print;
      return {MainContent_ddlSysDocs:sel,MainContent_chkWord:word,MainContent_btnDownload:btn}[id];
    }};
    const fn=vm.runInNewContext('('+func.toString()+')',{document:doc,Event:class{}});
    return [{result:fn(...args)}];
  }}};
  vm.runInNewContext(source,{SafwatNexus:core,chrome,document:{getElementById:id=>ui[id],createElement:element},URL,Date:{now:()=>clock},setTimeout:f=>{clock+=1000;queueMicrotask(f);},setInterval:()=>1,clearInterval:()=>{},addEventListener:()=>{}});
  onMessage.emit({type:'job',rows});
  return {ui,messages,opened,closed,suggestions,get templatePrints(){return templatePrints;},get wordUnchecked(){return wordUnchecked;},cancel:()=>onMessage.emit({type:'invalidate'})};
}
test('synthetic connector runs serial native print and checks PDF download completion',async()=>{
  const h=harness();assert.deepEqual(h.opened,[]); // explicit confirmation required
  await h.ui.start.onclick();
  assert.deepEqual(h.opened,['JO00001','JO00002']);
  assert.deepEqual(h.suggestions,['PROJECT NEXUS/JO00001 - Synthetic One.pdf','PROJECT NEXUS/JO00002 - Synthetic Two.pdf']);
  assert.equal(h.templatePrints,2);assert.equal(h.wordUnchecked,2);assert.equal(h.closed.length,4);
  assert.equal(h.messages.filter(m=>m.state==='completed').length,2);assert.match(h.ui.state.textContent,/2 of 2 PDF downloads confirmed/);
});
test('name mismatch halts before print, and unrelated download is never labeled or counted',async()=>{
  const h=harness('name-mismatch');await h.ui.start.onclick();
  assert.equal(h.templatePrints,0);assert.deepEqual(h.opened,['JO00001']);assert.equal(h.messages.filter(m=>m.state==='completed').length,0);
  const unrelated=harness('unrelated');await unrelated.ui.start.onclick();
  assert.deepEqual(unrelated.suggestions,[]);assert.deepEqual(unrelated.opened,['JO00001']);assert.equal(unrelated.messages.filter(m=>m.state==='completed').length,0);
});
test('disconnect or session invalidation before confirmation clears candidate queue',()=>{
  const h=harness();h.cancel();assert.equal(h.ui.rows.children.length,0);assert.equal(h.ui.start.disabled,true);assert.deepEqual(h.opened,[]);
});
