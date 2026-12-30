const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const core=require('../public/js/project-nexus-core.js');
const source=fs.readFileSync('public/nexus/connector/runner.js','utf8');
const readViewer=require('../public/nexus/connector/viewer.js');
const rows=[{id:'12345678-1234-4234-9234-123456789abc',ref:'JO00001',name:'Synthetic One',status:'0'},{id:'22345678-1234-4234-9234-123456789abc',ref:'JO00002',name:'Synthetic Two',status:'1'}];
function event(){const fns=new Set();return {addListener:f=>fns.add(f),removeListener:f=>fns.delete(f),emit:(...a)=>{for(const fn of fns)fn(...a);}};}
function element(){return {children:[],textContent:'',disabled:false,value:0,append(...a){this.children.push(...a);this.lastChild=a.at(-1);},replaceChildren(){this.children=[];}};}
function harness(mode='success'){
  const ui=Object.fromEntries(['rows','progress','start','stop','state','summary'].map(id=>[id,element()]));
  const messages=[],opened=[],closed=[],suggestions=[],tabs=new Map(),downloads=new Map();
  const signed=row=>'https://dev.excp.sa:8002/GenerateDocument.aspx?id='+encodeURIComponent('{'+row.id+'}')+'&typename=new_joboffer&Time=synthetic&Sign=synthetic';
  if(mode==='stale-print')tabs.set(1,{id:1,url:signed(rows[0]),row:rows[0],status:'complete',kind:'popup'});
  const onCreated=event(),onTarget=event(),onUpdated=event(),onDownload=event(),onFilename=event(),onMessage=event(),onDisconnect=event();
  const port={onMessage,onDisconnect,postMessage:m=>messages.push(m)};
  let next=10,clock=0,wordUnchecked=0,templatePrints=0,templateChanges=0,viewerReads=0,blobSaves=0,ribbonClicks=0,manualOpened=false;
  const chrome={runtime:{connect:()=>port},tabs:{
    async create({url,active}){assert.equal(active,true);const id=next++,row=rows.find(r=>core.recordUrl(r)===url);assert.ok(row);tabs.set(id,{id,url,row,status:'complete',title:'Job Offer: '+row.ref,kind:'record'});opened.push(row.ref);return {id};},
    async query(){return [...tabs.values()];},async update(id,opts){assert.equal(opts.active,true);tabs.get(id).active=true;return tabs.get(id);},async get(id){return tabs.get(id);},async remove(id){tabs.delete(id);closed.push(id);},onCreated,onUpdated
  },webNavigation:{onCreatedNavigationTarget:onTarget},downloads:{onCreated:onDownload,onDeterminingFilename:onFilename,async search({id}){return [downloads.get(id)];},async download({url,filename,saveAs,conflictAction}){assert.match(url,/^blob:/);assert.equal(saveAs,false);assert.equal(conflictAction,'uniquify');blobSaves++;const id=next++;downloads.set(id,{id,state:'complete',exists:true,filename:'/home/downloads/'+filename});suggestions.push(filename);return id;}},
  scripting:{async executeScript({target,func,args}){
    const t=tabs.get(target.tabId);assert.ok(t);const row=t.row;
    const print={getClientRects:()=>[{}],querySelector:()=>print,focus(){},getBoundingClientRect:()=>({left:0,top:0,width:100,height:40}),contains:e=>e===print,click(){
      assert.equal(t.active,true);ribbonClicks++;
      if(['stale-print','popup-blocked','manual-recovery'].includes(mode))return;
      const make=(r,events=true)=>{const id=next++,url=signed(r);tabs.set(id,{id,url,row:r,kind:'popup',status:mode==='loading-print'?'loading':'complete'});if(events){onTarget.emit({sourceTabId:t.id,tabId:id});onCreated.emit({id,openerTabId:t.id});}};
      make(mode==='wrong-print'?rows[1]:row,mode!=='lost-opener');
      if(mode==='ambiguous-print')make(row,false);
      if(mode==='click-detach')throw Error('Frame navigated after the click');
    }};
    const field={value:mode==='name-mismatch'?'Wrong Name':row.name};
    const sel={getClientRects:()=>[{}],options:[{text:'Choose template',value:'0'},{text:'Job Offer Template',value:'1'}],get value(){return t.template||'0';},set value(v){t.template=v;},get selectedOptions(){return [this.options.find(o=>o.value===this.value)];},dispatchEvent(){templateChanges++;t.readyAt=clock+1000;}};
    const word={get checked(){return !t.pdfSelected;},click(){t.pdfSelected=true;wordUnchecked++;t.readyAt=clock+1000;}};
    const btn={get disabled(){return !!t.readyAt&&clock<t.readyAt;},getClientRects:()=>[{}],click(){
      assert.equal(word.checked,false);assert.equal(sel.value,'1');assert.equal(this.disabled,false);templatePrints++;
      if(['viewer','viewer-in-place','viewer-detach','viewer-wrong-origin','viewer-ambiguous','viewer-unrelated','viewer-html','viewer-invalid','viewer-native'].includes(mode)){
        const url='https://'+(mode==='viewer-wrong-origin'?'wrong.example':'dev.excp.sa')+':8002/PDFFiles/PDFFileSynthetic'+row.ref+'.pdf';
        function open(from,url){const id=next++;tabs.set(id,{id,url,row,kind:'viewer',status:'complete'});onTarget.emit({sourceTabId:from,tabId:id,url});onCreated.emit({id,openerTabId:from,url});return id;}
        if(mode==='viewer-in-place'||mode==='viewer-detach'){t.url=url;onUpdated.emit(t.id,{url},t);if(mode==='viewer-detach')throw Error('Frame navigated');return;}
        open(mode==='viewer-unrelated'?999:t.id,url);
        if(mode==='viewer-ambiguous')open(t.id,url.replace('.pdf','Second.pdf'));
        if(mode!=='viewer-native')return;
        const id=next++,item={id,mime:'application/pdf',filename:'offer.pdf',url};onDownload.emit(item);onFilename.emit(item,proposal=>{if(proposal){suggestions.push(proposal.filename);downloads.set(id,{...item,exists:true,state:'complete',filename:'/home/downloads/'+proposal.filename});}});return;
      }
      const id=next++,item={id,mime:'application/pdf',filename:'offer.pdf',url:mode==='unrelated'?'https://unrelated.example/file.pdf':t.url};
      onDownload.emit(item);onFilename.emit(item,proposal=>{if(proposal){suggestions.push(proposal.filename);downloads.set(id,{...item,exists:true,state:'complete',filename:'/home/downloads/'+proposal.filename});}});
    }};
    const doc={title:t.title,elementFromPoint:()=>print,getElementById(id){
      if(id==='contentIFrame0')return {contentDocument:{getElementById:()=>field}};
      if(id.startsWith('new_joboffer|'))return print;
      return {MainContent_ddlSysDocs:sel,MainContent_chkWord:word,MainContent_btnDownload:btn}[id];
    }};
    const fn=vm.runInNewContext('('+func.toString()+')',{document:doc,location:{href:t.url},URL,Event:class{}});
    return [{result:await fn(...args)}];
  }}};
  vm.runInNewContext(source,{SafwatNexus:core,SafwatNexusViewer:url=>{viewerReads++;assert.ok(core.viewerUrl(url));return readViewer(url,async(u,opts)=>{assert.equal(url,u);assert.equal(opts.credentials,'include');assert.equal(opts.redirect,'error');const body=mode==='viewer-invalid'?'not a PDF':'%PDF-1.4\n%%EOF';const res=new Response(body,{headers:{'Content-Type':mode==='viewer-html'?'text/html':'application/pdf'}});Object.defineProperty(res,'url',{value:url});return res;});},chrome,Blob,document:{getElementById:id=>ui[id],createElement:element},URL,Date:{now:()=>clock},setTimeout:f=>{clock+=1000;if(mode==='manual-recovery'&&!manualOpened&&clock>=13000){const record=[...tabs.values()].find(t=>t.kind==='record');if(record){manualOpened=true;const id=next++,url=signed(record.row);tabs.set(id,{id,url,row:record.row,kind:'popup',status:'complete'});}}queueMicrotask(f);},setInterval:()=>1,clearInterval:()=>{},addEventListener:()=>{}});
  onMessage.emit({type:'job',rows});
  return {ui,messages,opened,closed,suggestions,get ribbonClicks(){return ribbonClicks;},get templatePrints(){return templatePrints;},get wordUnchecked(){return wordUnchecked;},get templateChanges(){return templateChanges;},get viewerReads(){return viewerReads;},get blobSaves(){return blobSaves;},cancel:()=>onMessage.emit({type:'invalidate'})};
}
test('synthetic connector runs serial native print and checks PDF download completion',async()=>{
  const h=harness();assert.deepEqual(h.opened,[]); // explicit confirmation required
  await h.ui.start.onclick();
  assert.deepEqual(h.opened,['JO00001','JO00002']);
  assert.deepEqual(h.suggestions,['PROJECT NEXUS/JO00001 - Synthetic One.pdf','PROJECT NEXUS/JO00002 - Synthetic Two.pdf']);
  assert.equal(h.templatePrints,2);assert.equal(h.wordUnchecked,2);assert.equal(h.templateChanges,2);assert.equal(h.viewerReads,0);assert.equal(h.closed.length,4);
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

test('official PDF viewer is correlated by its verified popup and saved unchanged',async()=>{
  for(const mode of ['viewer','viewer-in-place','viewer-detach']){const h=harness(mode);await h.ui.start.onclick();assert.equal(h.blobSaves,2);assert.equal(h.viewerReads,2);assert.equal(h.templatePrints,2);assert.deepEqual(h.opened,['JO00001','JO00002']);assert.equal(h.messages.filter(m=>m.state==='completed').length,2);assert.equal(h.closed.length,mode==='viewer'?6:4);}
  const native=harness('viewer-native');await native.ui.start.onclick();assert.equal(native.blobSaves,0);assert.equal(native.viewerReads,0);assert.equal(native.messages.filter(m=>m.state==='completed').length,2);
  for(const mode of ['viewer-wrong-origin','viewer-ambiguous','viewer-unrelated','viewer-html','viewer-invalid']){const bad=harness(mode);await bad.ui.start.onclick();assert.deepEqual(bad.opened,['JO00001']);assert.equal(bad.blobSaves,0);assert.equal(bad.templatePrints,1);assert.equal(bad.messages.filter(m=>m.state==='completed').length,0);}
});

test('recovers exact fresh CRM print windows without opener events and never accepts stale or wrong records',async()=>{
  for(const mode of ['lost-opener','loading-print','click-detach']){const h=harness(mode);await h.ui.start.onclick();assert.equal(h.ribbonClicks,2);assert.equal(h.messages.filter(m=>m.state==='completed').length,2);assert.equal(h.templatePrints,2);}
  for(const mode of ['stale-print','popup-blocked','wrong-print','ambiguous-print']){const h=harness(mode);await h.ui.start.onclick();assert.equal(h.ribbonClicks,1);assert.equal(h.templatePrints,0);assert.equal(h.messages.filter(m=>m.state==='completed').length,0);assert.ok(!h.closed.includes(1));}
  const h=harness('manual-recovery');await h.ui.start.onclick();assert.equal(h.ribbonClicks,2);assert.equal(h.templatePrints,1);assert.ok(h.messages.some(m=>m.reason?.includes('click Print Templates once')));assert.equal(h.messages.filter(m=>m.state==='completed').length,1);
});
