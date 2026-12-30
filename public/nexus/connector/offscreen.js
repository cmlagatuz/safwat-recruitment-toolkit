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
      const frame=document.createElement('iframe');
      frame.width='1400';frame.height='900';frame.setAttribute('sandbox','allow-scripts allow-forms allow-same-origin');
      let verified=false,started=false,mainReady=false,finished=false,observed=null,settle=null,detail='No CRM frame acknowledgement';
      const fail=()=>finish(Error(verified?'CRM did not generate a signed print link in the background. No visible tabs were opened.':'CRM could not verify the offer in the background: '+detail+'. Check sign-in or CRM frame policy.'));
      const timer=setTimeout(fail,45000),probe=setInterval(()=>{
        if(signal.aborted){finish(Error('Batch cancelled.'));return;}
        if(frame.contentWindow&&!verified)frame.contentWindow.postMessage({type:'nexus-print-record',row,mainReady},'https://dev.excp.sa:5555');
      },400);
      function finish(error,url){
        if(finished)return;finished=true;clearTimeout(settle);clearTimeout(timer);clearInterval(probe);window.removeEventListener('message',message);signal.removeEventListener('abort',cancel);frame.remove();
        if(error)reject(error);else resolve(url);
      }
      function cancel(){finish(Error('Batch cancelled.'));}
      function message(e){
        if(e.source!==frame.contentWindow||e.origin!=='https://dev.excp.sa:5555')return;
        if(e.data?.type==='nexus-main-ready'){mainReady=true;detail='CRM popup hook ready';}
        if(e.data?.type==='nexus-record-ready'&&!started){started=true;detail='CRM record frame connected';}
        if(e.data?.type==='nexus-record-wait'&&['Waiting for CRM record form','CRM record form unavailable in background','Waiting for Offer No. field','Offer No. differs from CSV','Waiting for candidate field','Candidate name differs from CSV','Waiting for Print Templates command','Waiting for CRM print-link hook'].includes(e.data.reason))detail=e.data.reason;
        if(e.data?.type==='nexus-record-verified'){verified=true;status(index,'printing','CRM record verified; obtaining signed document link');}
        if(e.data?.type==='nexus-signed-document'&&verified){
          const url=core.popupUrl(e.data.url,row);
          if(!url||observed&&observed!==url){finish(Error('CRM generated an ambiguous or different document link. No PDF requested.'));return;}
          if(!observed){observed=url;settle=setTimeout(()=>finish(null,observed),100);}
        }
      }
      signal.addEventListener('abort',cancel,{once:true});window.addEventListener('message',message);
      frame.src=core.recordUrl(row);document.body.append(frame);
    });
  }
  async function run(rows,pilot){
    let index=0,total=0;const entries=[];
    try{
      for(;index<rows.length;index++){
        check();const row=rows[index];status(index,'opening','Verifying offer in background');
        const link=await getSigned(row,index);check();
        status(index,'downloading','Requesting official PDF directly');
        const blob=await SafwatNexusPrint(link,row,core,signal);check();total+=blob.size;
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
    if(m?.type==='job'&&!active){active=true;try{const rows=core.validate(m.rows);if(m.pilot&&rows.length!==1)throw Error('Invalid pilot.');run(rows,!!m.pilot);}catch(e){send({type:'failed',reason:e.message});}}
    if(m?.type==='cancel')abort.abort();
    if(m?.type==='release'){abort.abort();if(archiveUrl){URL.revokeObjectURL(archiveUrl);archiveUrl=null;}clearInterval(keep);}
  });
})();
