const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const core=require('../public/js/project-nexus-core');
const createZip=require('../public/nexus/connector/zip');
const rows=Array.from({length:110},(_,i)=>({id:(i+1).toString(16).padStart(8,'0')+'-1234-4234-9234-123456789abc',ref:'JO'+String(i+1).padStart(5,'0'),name:i%2?'Synthetic ليلى '+i:'Synthetic Candidate '+i,status:'0'}));
test('ZIP includes all 110 selected files including pilot, UTF-8 filenames and byte-identical contents',async()=>{
  const entries=rows.map(r=>({name:core.filename(r),blob:new Blob(['%PDF-1.4\nSynthetic '+r.ref+'\n%%EOF'])}));
  const archive=await createZip(entries);
  // Independent ZIP32 reader: validate central directory, local entry,
  // stored bytes and CRC bit-by-bit without external unit-test dependencies.
  const bytes=Buffer.from(await archive.arrayBuffer()),end=bytes.length-22;
  assert.equal(bytes.readUInt32LE(end),0x06054b50);
  assert.equal(bytes.readUInt16LE(end+10),110);
  let offset=bytes.readUInt32LE(end+16);
  const entriesByName=new Map(entries.map(e=>[e.name,e]));
  for(let i=0;i<110;i++){
    assert.equal(bytes.readUInt32LE(offset),0x02014b50);
    assert.equal(bytes.readUInt16LE(offset+10),0);
    assert.equal(bytes.readUInt16LE(offset+8)&0x800,0x800);
    const crc=bytes.readUInt32LE(offset+16),size=bytes.readUInt32LE(offset+24),length=bytes.readUInt16LE(offset+28),local=bytes.readUInt32LE(offset+42),name=bytes.subarray(offset+46,offset+46+length).toString('utf8');
    assert.ok(entriesByName.has(name));assert.equal(bytes.readUInt32LE(local),0x04034b50);
    assert.equal(bytes.readUInt32LE(local+14),crc);assert.equal(bytes.readUInt32LE(local+22),size);
    assert.equal(bytes.subarray(local+30,local+30+length).toString('utf8'),name);
    const body=bytes.subarray(local+30+length,local+30+length+size);
    let calculated=0xffffffff;for(const byte of body){calculated^=byte;for(let j=0;j<8;j++)calculated=(calculated&1)?(calculated>>>1)^0xedb88320:calculated>>>1;}
    assert.equal((calculated^0xffffffff)>>>0,crc);
    assert.deepEqual(body,Buffer.from(await entriesByName.get(name).blob.arrayBuffer()));
    entriesByName.delete(name);offset+=46+length;
  }
  assert.equal(entriesByName.size,0);assert.equal(offset,end);
  assert.equal(archive.type,'application/zip');
});
test('ZIP rejects unsafe/duplicate names, missing file, too many records and cancellation',async()=>{
  const valid={name:'JO00001 - Synthetic.pdf',blob:new Blob(['%PDF-1.4\n%%EOF'])};
  await assert.rejects(createZip([]),/invalid/);
  await assert.rejects(createZip([valid,valid]),/invalid/);
  await assert.rejects(createZip([{...valid,name:'../bad.pdf'}]),/invalid/);
  await assert.rejects(createZip([{...valid,blob:new Blob([])}]),/invalid/);
  await assert.rejects(createZip(Array(501).fill(valid)),/invalid/);
  await assert.rejects(createZip([valid],()=>{throw Error('Cancelled');}),/Cancelled/);
});
test('offscreen job cannot create visible tabs, has sandbox without popup/download/top-navigation privileges',()=>{
  const offscreen=fs.readFileSync('public/nexus/connector/offscreen.js','utf8');
  const bridge=fs.readFileSync('public/nexus/connector/bridge.js','utf8');
  const main=fs.readFileSync('public/nexus/connector/record-main.js','utf8');
  assert.match(offscreen,/setAttribute\('sandbox','allow-scripts allow-forms allow-same-origin'\)/);
  assert.doesNotMatch(offscreen,/tabs\.create|windows\.create|window\.open\(/);
  assert.match(bridge,/chrome\.offscreen\.createDocument/);
  assert.equal((bridge.match(/chrome\.tabs\.create/g)||[]).length,1); // extension icon ONLY
  assert.match(main,/extensionOrigin='chrome-extension:\/\/egligjmopdjfmnebpamlbfbnedacaekd'/);
  assert.match(main,/e.source!==window.parent\|\|e.origin!==extensionOrigin/);
  assert.doesNotMatch(main,/Time=|Sign=/);
});

test('CRM identity uses the live offer-number input and candidate in one form, not a stale shell title',()=>{
  const vm=require('node:vm'),source=fs.readFileSync('public/nexus/connector/record-content.js','utf8');
  const row=rows[0],origin='chrome-extension://egligjmopdjfmnebpamlbfbnedacaekd';
  function harness(options={}){
    const messages=[],callbacks={};let clicks=0;
    const parent={postMessage(m,o){assert.equal(o,origin);messages.push(m);}};
    const win={parent,addEventListener(type,fn){callbacks[type]=fn;}};
    const ref={value:options.ref??row.ref.toLowerCase()},candidate={value:options.name??row.name};
    const form={getElementById:id=>id==='new_number_i'?(options.noRef?null:ref):id==='new_englishname_i'?(options.noCandidate?null:candidate):null};
    const anchor={querySelector:()=>null,click(){clicks++;}};
    const doc={title:'Recruitment: Visas Details - Microsoft Dynamics 365',getElementById(id){
      if(id==='contentIFrame0')return options.noForm?null:{contentDocument:options.blocked?null:form};
      if(id.includes('printx.Form'))return {querySelector:()=>anchor};return null;
    }};
    vm.runInNewContext(source,{window:win,document:doc,location:{href:core.recordUrl(row)},URL,chrome:{runtime:{getURL:()=>origin+'/'}}});
    const send=(data={type:'nexus-print-record',row,mainReady:true},from=origin)=>callbacks.message({source:parent,origin:from,data});
    return {messages,ref,candidate,send,get clicks(){return clicks;}};
  }
  const ok=harness();ok.send();ok.send();assert.equal(ok.clicks,1);assert.ok(ok.messages.some(m=>m.type==='nexus-record-verified'));
  for(const [options,reason] of [[{ref:'JO99999'},'Offer No. differs from CSV'],[{name:'Different name'},'Candidate name differs from CSV'],[{noRef:true},'Waiting for Offer No. field'],[{noCandidate:true},'Waiting for candidate field'],[{noForm:true},'Waiting for CRM record form'],[{blocked:true},'CRM record form unavailable in background']]){
    const h=harness(options);h.send();assert.equal(h.clicks,0);assert.ok(h.messages.some(m=>m.reason===reason),reason);
  }
  const pending=harness({ref:''});pending.send();assert.equal(pending.clicks,0);pending.ref.value=row.ref;pending.send();assert.equal(pending.clicks,1);
  const untrusted=harness();untrusted.send(undefined,'https://dev.excp.sa:5555');untrusted.send({type:'nexus-print-record',row:{...row,id:rows[1].id},mainReady:true});assert.equal(untrusted.clicks,0);
  const hook=harness();hook.send({type:'nexus-print-record',row,mainReady:false});assert.equal(hook.clicks,0);assert.ok(hook.messages.some(m=>m.reason==='Waiting for CRM print-link hook'));
});
