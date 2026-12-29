// Write each bounded CSV result directly to disk across the workspace and HR-03.
(() => {
  'use strict';
  window.SafwatExport=async function(control,spec,cols,db,live){
    if(control.disabled)return;
    if(window.SafwatChanges?.pending()){window.SafwatChanges.review();return;}
    const name='Safwat-'+(spec.tab||spec.section)+'.csv',label=control.textContent;
    let stream,offset=0,total,version=spec.version;
    const write=text=>stream.write(text);
    control.disabled=true;
    try{
      stream=await window.SafwatDisk(name);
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
      await stream.close();
    }catch(e){
      if(stream)await stream.abort().catch(()=>{});
      if(e.name!=='AbortError'&&live())alert('Export stopped. Refresh the report and try again. No partial report was published.');
    }finally{control.disabled=false;control.textContent=label;}
  };
})();
