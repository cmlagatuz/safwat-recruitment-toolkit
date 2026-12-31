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
test('production runner is identical to the reviewed fast guard candidate, with no new tabs/windows',()=>{
 const path=require('node:path'),base='public/nexus/connector/',fixture='tests/fixtures/nexus-batch-pilot/project-nexus-connector/';
 for(const file of fs.readdirSync(fixture))assert.equal(fs.readFileSync(base+file,'utf8'),fs.readFileSync(fixture+file,'utf8'),file);
 const bridge=fs.readFileSync(base+'bridge.js','utf8'),runner=fs.readFileSync(base+'tab-runner.js','utf8'),offscreen=fs.readFileSync(base+'offscreen.js','utf8');
 assert.doesNotMatch(bridge+runner+offscreen,/chrome\.tabs\.create|chrome\.windows\.create/);
 assert.match(bridge,/chrome\.offscreen\.createDocument/);
 assert.match(runner,/document\.hidden/);
 assert.match(runner,/new_number_i/);assert.match(runner,/new_englishname_i/);
 assert.match(bridge,/text:'BUSY'/);assert.match(bridge,/text:'PAUSE'/);
});
