/* A browser-managed offscreen document. No visible tabs or windows.
   Existing authenticated CRM action generates the signed URL for each record. */
(()=>{
  'use strict';
  const core=SafwatNexus,port=chrome.runtime.connect({name:'nexus-background'}),abort=new AbortController(),signal=abort.signal;
  let active=false,archiveUrl=null;
  const send=m=>{try{port.postMessage(m);}catch{abort.abort();}};
  const check=()=>signal.throwIfAborted();
  const keep=setInterval(()=>send({type:'keepalive'}),10000);
  port.onDisconnect.addListener(()=>{abort.abort();clearInterval(keep);if(archiveUrl)URL.revokeObjectURL(archiveUrl);});
  function status(index,state,reason=''){send({type:'progress',index,state,reason});}
  function getSigned(row,index){
    check();
    return new Promise((resolve,reject)=>{
      let done=false;
      // One recovery attempt can take longer than the old fixed 90s
      // watchdog. The trusted runner signals progress before each retry and
      // native click. Renew the deadline, with an absolute per-record cap.
      const deadline=Date.now()+9*60*1000;
      let timer;
      function renew(){
        clearTimeout(timer);
        timer=setTimeout(()=>finish(Error('CRM native-link recovery timed out.')),Math.max(0,Math.min(150000,deadline-Date.now())));
      }
      renew();
      function finish(error,url){if(done)return;done=true;clearTimeout(timer);port.onMessage.removeListener(message);signal.removeEventListener('abort',cancel);if(error)reject(error);else resolve(url);}
      function cancel(){finish(Error('Pilot cancelled.'));}
      function message(m){if(m?.index!==index)return;if(m.type==='signed-progress'){renew();return;}if(m.type!=='signed')return;if(m.error)return finish(Error(m.error));const native=m.native===true,url=core.popupUrl(m.url,row,native);if(!url)return finish(Error('CRM did not return a verified native link.'));finish(null,{url,native});}
      port.onMessage.addListener(message);signal.addEventListener('abort',cancel,{once:true});send({type:'request-signed',index});
    });
  }
  async function run(rows,pilot){
    let index=0,total=0;const entries=[];
    try{
      for(;index<rows.length;index++){
        check();const row=rows[index];status(index,'opening','Verifying authorized CRM link source');
        const link=await getSigned(row,index);check();
        status(index,'downloading','Requesting official PDF directly');
        const blob=await SafwatNexusPrint(link.url,row,core,signal,undefined,link.native);check();total+=blob.size;
        if(total>SafwatNexusZip.MAX_BYTES)throw Error('Selected PDFs exceed the 180 MB local ZIP limit. Select a smaller batch.');
        entries.push({name:core.filename(row),blob});status(index,'collected','Verified PDF; waiting for final download');
      }
      check();send({type:'packaging',count:entries.length});
      const file=pilot?entries[0].blob:await SafwatNexusZip(entries,check);
      const filename=pilot?entries[0].name:'PROJECT NEXUS - '+rows.length+' Offer Letters - '+new Date().toISOString().replace(/[:.]/g,'-')+'.zip';
      check();archiveUrl=URL.createObjectURL(file);
      send({type:'archive',url:archiveUrl,filename,count:rows.length});
    }catch(error){
      const why=signal.aborted?'Batch cancelled.':String(error?.message||'CRM background export failed.').replace(/https?:\/\/[^\s]+/gi,'[CRM URL]').slice(0,180);
      for(let j=0;j<rows.length;j++)status(j,j===index&&!signal.aborted?'failed':'cancelled',j===index?why:j<index?'PDF not saved; batch not completed.':'Not attempted');
      send({type:'failed',reason:why});
    }finally{entries.length=0;}
  }
  port.onMessage.addListener(m=>{
    if(m?.type==='job'&&!active){active=true;try{const rows=core.validate(m.rows);if(m.pilot===true?rows.length!==1:m.pilot!==false||rows.length<2||rows.length>110||rows.some(row=>core.statusName(row.status)!=='Pending'))throw Error('Invalid export selection.');run(rows,!!m.pilot);}catch(e){send({type:'failed',reason:e.message});}}
    if(m?.type==='cancel')abort.abort();
    if(m?.type==='release'){abort.abort();if(archiveUrl){URL.revokeObjectURL(archiveUrl);archiveUrl=null;}clearInterval(keep);}
  });
})();
