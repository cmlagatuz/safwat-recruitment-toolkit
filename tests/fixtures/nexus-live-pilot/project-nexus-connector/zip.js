/* ZIP32 STORE: original PDFs are already compressed. Streaming CRC and Blob
   composition avoid loading the entire archive into a second large array. */
(function(root,factory){const fn=factory();if(typeof module==='object'&&module.exports)module.exports=fn;else root.SafwatNexusZip=fn;})(typeof globalThis!=='undefined'?globalThis:this,()=>{
  'use strict';
  const MAX=180*1024*1024,encoder=new TextEncoder();
  const table=Uint32Array.from({length:256},(_,i)=>{let c=i;for(let j=0;j<8;j++)c=(c&1)?0xedb88320^(c>>>1):c>>>1;return c>>>0;});
  async function crc(blob,check){
    let c=0xffffffff;const reader=blob.stream().getReader();
    try{for(;;){check();const {done,value}=await reader.read();if(done)break;for(const b of value)c=table[(c^b)&255]^(c>>>8);}}finally{reader.releaseLock();}
    return (c^0xffffffff)>>>0;
  }
  function header(size){const bytes=new Uint8Array(size),d=new DataView(bytes.buffer);return {bytes,u16:(offset,value)=>d.setUint16(offset,value,true),u32:(offset,value)=>d.setUint32(offset,value,true)};}
  async function createZip(entries,check=()=>{}){
    if(!entries.length||entries.length>500)throw Error('ZIP selection is invalid.');
    const files=[],central=[],names=new Set();let offset=0,total=0,cdSize=0;
    for(const {name,blob} of entries){
      check();const n=encoder.encode(name);
      if(typeof name!=='string'||!name.endsWith('.pdf')||/[\\/\u0000-\u001f]/.test(name)||names.has(name)||!n.length||n.length>65535||!(blob instanceof Blob)||!blob.size)throw Error('ZIP entry is invalid.');
      names.add(name);total+=blob.size;if(total>MAX)throw Error('Selected PDFs exceed the 180 MB local ZIP limit. Select a smaller batch.');
      const sum=await crc(blob,check);
      const l=header(30);l.u32(0,0x04034b50);l.u16(4,20);l.u16(6,0x800);l.u16(12,0x21);l.u32(14,sum);l.u32(18,blob.size);l.u32(22,blob.size);l.u16(26,n.length);
      const c=header(46);c.u32(0,0x02014b50);c.u16(4,20);c.u16(6,20);c.u16(8,0x800);c.u16(14,0x21);c.u32(16,sum);c.u32(20,blob.size);c.u32(24,blob.size);c.u16(28,n.length);c.u32(42,offset);
      files.push(l.bytes,n,blob);central.push(c.bytes,n);offset+=30+n.length+blob.size;cdSize+=46+n.length;
    }
    const end=header(22);end.u32(0,0x06054b50);end.u16(8,entries.length);end.u16(10,entries.length);end.u32(12,cdSize);end.u32(16,offset);
    check();return new Blob([...files,...central,end.bytes],{type:'application/zip'});
  }
  createZip.MAX_BYTES=MAX;return createZip;
});
