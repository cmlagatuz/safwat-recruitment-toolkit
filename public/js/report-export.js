// Emit bounded server CSV chunks. File System Access streams straight to disk.
// For browsers without it, keep only encoded CSV chunks, never report objects.
(() => {
  'use strict';
  window.SafwatExport=async function(control,spec,cols,db,live){
    if(control.disabled)return;
    if(window.SafwatChanges?.pending()){window.SafwatChanges.review();return;}
    const name='Safwat-'+(spec.tab||spec.section)+'.csv',label=control.textContent;
    const parts=[];let stream,offset=0,total,version=spec.version;
    const write=async text=>{if(stream)await stream.write(text);else parts.push(new Blob([text]));};
    control.disabled=true;
    try{
      if(window.showSaveFilePicker){
        const file=await window.showSaveFilePicker({suggestedName:name,types:[{description:'CSV',accept:{'text/csv':['.csv']}}]});
        stream=await file.createWritable();
      }
      await write('\uFEFF'+cols.map(([,label])=>'"'+label.replaceAll('"','""')+'"').join(',')+'\r\n');
      const client=await db();
      do{
        if(!live())throw Error('View changed');
        control.textContent='Exporting '+offset+'…';
        const {data,error}=await client.rpc('safwat_export_page',{spec:{...spec,version,offset,columns:cols.map(c=>c[0])}});
        if(error||!live()||!Number.isInteger(data?.count)||data.count<0||data.count>50||!Number.isSafeInteger(data.total)||
          typeof data.csv!=='string'||(version!=null&&version!==data.version)||(total!=null&&total!==data.total))throw Error('Export interrupted');
        version=data.version;total=data.total;
        if(!data.count&&offset<total)throw Error('Missing rows');
        await write(data.csv);offset+=data.count;
      }while(offset<total);
      if(!live()||offset!==total)throw Error('View changed');
      if(stream)await stream.close();
      else{
        const a=document.createElement('a'),url=URL.createObjectURL(new Blob(parts,{type:'text/csv;charset=utf-8'}));
        a.download=name;a.href=url;a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
      }
    }catch(e){
      if(stream)await stream.abort().catch(()=>{});
      if(e.name!=='AbortError'&&live())alert('Export stopped. Refresh the report and try again. No partial report was published.');
    }finally{control.disabled=false;control.textContent=label;}
  };
})();
