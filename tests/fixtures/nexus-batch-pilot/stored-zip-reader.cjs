/* Independent ZIP32 stored-entry reader for the synthetic unit tests. */
const assert=require('node:assert/strict');
exports.loadAsync=async(bytes,{checkCRC32}={})=>{
 const b=Buffer.from(bytes),end=b.length-22,files=Object.create(null);
 assert.equal(b.readUInt32LE(end),0x06054b50);
 const count=b.readUInt16LE(end+10),directory=b.readUInt32LE(end+16);
 let at=directory;
 for(let i=0;i<count;i++){
   assert.equal(b.readUInt32LE(at),0x02014b50);assert.equal(b.readUInt16LE(at+10),0);
   const crc=b.readUInt32LE(at+16),size=b.readUInt32LE(at+24),length=b.readUInt16LE(at+28),extra=b.readUInt16LE(at+30),comment=b.readUInt16LE(at+32),local=b.readUInt32LE(at+42),name=b.subarray(at+46,at+46+length).toString('utf8');
   assert.equal(b.readUInt32LE(local),0x04034b50);assert.equal(b.readUInt32LE(local+14),crc);assert.equal(b.readUInt32LE(local+22),size);
   const start=local+30+b.readUInt16LE(local+26)+b.readUInt16LE(local+28);
   assert.ok(start+size<=directory);assert.equal(b.subarray(local+30,local+30+b.readUInt16LE(local+26)).toString('utf8'),name);
   assert.ok(!files[name]);const body=b.subarray(start,start+size);
   if(checkCRC32){let value=0xffffffff;for(const octet of body){value^=octet;for(let j=0;j<8;j++)value=value&1?(value>>>1)^0xedb88320:value>>>1;}assert.equal((value^0xffffffff)>>>0,crc);}
   files[name]={async:async(type)=>type==='string'?body.toString('utf8'):type==='nodebuffer'?body:new Uint8Array(body)};
   at+=46+length+extra+comment;
 }
 assert.equal(at,end);return {files,file:name=>files[name]};
};
