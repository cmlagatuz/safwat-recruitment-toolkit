const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const JSZip=require('jszip');
const core=require('../public/js/project-nexus-core');
const createZip=require('../public/nexus/connector/zip');
const rows=Array.from({length:110},(_,i)=>({id:(i+1).toString(16).padStart(8,'0')+'-1234-4234-9234-123456789abc',ref:'JO'+String(i+1).padStart(5,'0'),name:i%2?'Synthetic ليلى '+i:'Synthetic Candidate '+i,status:'0'}));
test('ZIP includes all 110 selected files including pilot, UTF-8 filenames and byte-identical contents',async()=>{
  const entries=rows.map(r=>({name:core.filename(r),blob:new Blob(['%PDF-1.4\nSynthetic '+r.ref+'\n%%EOF'])}));
  const archive=await createZip(entries);
  const zip=await JSZip.loadAsync(await archive.arrayBuffer(),{checkCRC32:true});
  assert.equal(Object.keys(zip.files).length,110);
  for(const e of entries)assert.equal(await zip.file(e.name).async('text'),await e.blob.text());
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
  assert.match(main,/parentOrigin!==\x27chrome-extension:\/\/egligjmopdjfmnebpamlbfbnedacaekd\x27/);
  assert.doesNotMatch(main,/Time=|Sign=/);
});
