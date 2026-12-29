(() => {
  'use strict';
  // The picker writes to the selected file. Otherwise use temporary
  // browser storage, keeping just the current chunk in the JS heap.
  window.SafwatDisk=async name=>{
    let stream,dir,tmp;
    async function abort(){
      if(stream)await stream.abort().catch(()=>{});
      if(tmp&&dir)await dir.removeEntry(tmp).catch(()=>{});
    }
    try{
      if(window.showSaveFilePicker){
        stream=await (await window.showSaveFilePicker({suggestedName:name})).createWritable();
      }else{
        dir=await navigator.storage.getDirectory();tmp='sf-download-'+crypto.randomUUID();
        stream=await (await dir.getFileHandle(tmp,{create:true})).createWritable();
      }
    }catch(error){await abort();throw error;}
    return {write:chunk=>stream.write(chunk),abort,async close(){
      await stream.close();stream=null;
      if(tmp){
        const file=await (await dir.getFileHandle(tmp)).getFile();
        const url=URL.createObjectURL(file),a=document.createElement('a');a.href=url;a.download=name;a.click();
        const fileName=tmp;tmp=null;
        setTimeout(()=>{URL.revokeObjectURL(url);dir.removeEntry(fileName).catch(()=>{});},60000);
      }
    }};
  };
  const ext={'tracker-zip':'zip',backup:'zip',json:'json',xlsx:'xlsx',html:'html'};
  async function save(control,spec,valid,api=window.SafwatSupabase){
    if(control.disabled||!valid())return;
    if(window.SafwatChanges?.pending()){window.SafwatChanges.review();return;}
    const label=control.textContent;
    const name='Safwat-'+(spec.section||'backup')+'-'+(spec.version||new Date().toISOString().slice(0,10))+'.'+ext[spec.format];
    const marker=new TextEncoder().encode('SAFWAT-FILE-DONE-v1');
    let stream,reader,tail=new Uint8Array(),total=0;
    const stop=new AbortController();
    control.disabled=true;control.textContent='Preparing…';
    const watch=setInterval(()=>{if(!valid())stop.abort();},800);
    try{
      stream=await window.SafwatDisk(name);
      const db=await api.client(),session=(await db.auth.getSession()).data?.session;
      if(!session?.access_token||!valid())throw Error('Session changed');
      const res=await fetch(api.config.url+'/functions/v1/staff-files',{method:'POST',cache:'no-store',signal:stop.signal,
        headers:{'Content-Type':'application/json',Authorization:'Bearer '+session.access_token,...(db.supabaseKey?{apikey:db.supabaseKey}:{})},
        body:JSON.stringify(spec)});
      if(!res.ok||!res.body)throw Error('Export refused');
      reader=res.body.getReader();
      while(true){
        const part=await reader.read();
        if(!valid())throw Error('Changed view');
        if(part.done)break;
        const buf=new Uint8Array(tail.length+part.value.length);
        buf.set(tail);buf.set(part.value,tail.length);
        const n=Math.max(0,buf.length-marker.length);
        if(n){await stream.write(buf.subarray(0,n));total+=n;}
        tail=buf.slice(n);
        control.textContent=(total/1048576).toFixed(1)+' MB';
      }
      if(!total||tail.length!==marker.length||!tail.every((v,i)=>v===marker[i]))throw Error('Interrupted');
      await stream.close();stream=null;
    }catch(err){
      if(stream)await stream.abort().catch(()=>{});
      if(err.name!=='AbortError'&&valid())alert('Export incomplete. Check access and disk space, refresh the records and retry. For a large document archive, download the JSON snapshot separately.');
    }finally{
      clearInterval(watch);stop.abort();control.textContent=label;control.disabled=false;
    }
  }
  window.SafwatFiles={save};
})();
