/* A browser-managed offscreen document. No visible tabs or windows.
   Existing authenticated CRM action generates the signed URL for each record. */
(()=>{
  'use strict';
  const core=SafwatNexus,port=chrome.runtime.connect({name:'nexus-background'}),abort=new AbortController(),signal=abort.signal;
  let active=false,archiveUrl=null,batch=null;
  const send=m=>{try{port.postMessage(m);}catch{abort.abort();}};
  const check=()=>signal.throwIfAborted();
  const keep=setInterval(()=>send({type:'keepalive'}),10000);
  port.onDisconnect.addListener(()=>{abort.abort();discard();clearInterval(keep);if(archiveUrl)URL.revokeObjectURL(archiveUrl);});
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
      function message(m){if(m?.index!==index)return;if(m.type==='signed-progress'){renew();return;}if(m.type!=='signed')return;if(m.error){const error=Error(m.error);error.retryable=m.retryable===true;error.needsUser=m.needsUser===true;return finish(error);}const native=m.native===true,url=core.popupUrl(m.url,row,native);if(!url)return finish(Error('CRM did not return a verified native link.'));finish(null,{url,native});}
      port.onMessage.addListener(message);signal.addEventListener('abort',cancel,{once:true});send({type:'request-signed',index});
    });
  }
  function discard(){if(batch){batch.entries.length=0;batch=null;}}
  function fail(b,error){
    const why=signal.aborted?'Batch cancelled.':String(error?.message||'CRM background export failed.').replace(/https?:\/\/[^\s]+/gi,'[CRM URL]').slice(0,180);
    for(let j=0;j<b.rows.length;j++)status(j,j===b.index&&!signal.aborted?'failed':'cancelled',j===b.index?why:j<b.index?'PDF not saved; batch not completed.':'Not attempted');
    discard();send({type:'failed',reason:why});
  }
  async function run(b){
    const {rows,pilot,checkOnly,entries}=b;let phase='link',prefetched=null;
    // Exactly one native link can be prepared ahead of the PDF currently
    // transferring. Only one PDF generation/download runs at a time.
    // Hold errors as values until their row is reached to avoid unhandled
    // rejections or discarding the earlier PDF while it is still in flight.
    const startLink=index=>{
      status(index,'opening','Verifying authorized CRM link source');
      return getSigned(rows[index],index).then(value=>({value}),error=>({error}));
    };
    try{
      for(;b.index<rows.length;b.index++){
        check();phase='link';const row=rows[b.index];
        const settled=await (prefetched||startLink(b.index));prefetched=null;
        if(settled.error)throw settled.error;
        const link=settled.value;check();phase='pdf';
        status(b.index,'downloading','Requesting official PDF directly');
        const pdf=SafwatNexusPrint(link.url,row,core,signal,undefined,link.native,()=>{
          if(!pilot&&b.index+1<rows.length&&!prefetched&&!signal.aborted)prefetched=startLink(b.index+1);
        });
        const blob=await pdf;check();b.total+=blob.size;
        if(b.total>SafwatNexusZip.MAX_BYTES)throw Error('Selected PDFs exceed the 180 MB local ZIP limit. Select a smaller batch.');
        entries.push({name:core.filename(row),blob});status(b.index,'collected',checkOnly?'Verified official PDF; discarding test bytes':'Verified PDF; waiting for final download');
      }
      check();
      if(checkOnly){discard();send({type:'verified',count:rows.length});return;}
      send({type:'packaging',count:entries.length});
      const file=pilot?entries[0].blob:await SafwatNexusZip(entries,check);
      const filename=pilot?entries[0].name:'PROJECT NEXUS - '+rows.length+' Offer Letters - '+new Date().toISOString().replace(/[:.]/g,'-')+'.zip';
      check();archiveUrl=URL.createObjectURL(file);discard();
      send({type:'archive',url:archiveUrl,filename,count:rows.length});
    }catch(error){
      // Only a positively classified pre-PDF native-link timeout may pause.
      // No ambiguous POST or mismatched identity is ever retried. A pause
      // retains already verified bytes in this offscreen document, not disk.
      if(!signal.aborted&&!pilot&&phase==='link'&&(error?.retryable===true||error?.needsUser===true)&&entries.length===b.index&&b.index<rows.length){
        b.paused=true;
        send({type:'paused',index:b.index,count:entries.length,reason:String(error.message).slice(0,180),needsUser:error.needsUser===true});
        return;
      }
      fail(b,error);
    }
  }
  port.onMessage.addListener(m=>{
    if(m?.type==='job'&&!active){active=true;try{const rows=core.validate(m.rows);if(m.pilot===true?rows.length!==1:m.pilot!==false||rows.length<2||rows.length>110||rows.some(row=>core.statusName(row.status)!=='Pending'))throw Error('Invalid export selection.');if((m.checkOnly!==undefined&&typeof m.checkOnly!=='boolean')||(m.checkOnly===true&&m.pilot!==true))throw Error('Invalid readiness test.');batch={rows,pilot:!!m.pilot,checkOnly:m.checkOnly===true,index:0,total:0,entries:[],paused:false};run(batch);}catch(e){send({type:'failed',reason:e.message});}}
    if(m?.type==='resume'&&batch?.paused&&m.index===batch.index&&!signal.aborted){batch.paused=false;run(batch);}
    if(m?.type==='cancel'){
      abort.abort();
      if(batch?.paused)fail(batch,Error('Batch cancelled.'));
    }
    if(m?.type==='release'){abort.abort();discard();if(archiveUrl){URL.revokeObjectURL(archiveUrl);archiveUrl=null;}clearInterval(keep);}
  });
})();
