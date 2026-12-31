/* Stage explicitly selected jobs from the two production Workspace origins.
   A Chrome/Edge-managed offscreen document processes them; no visible tabs. */
importScripts('core.js','signed-page.js','tab-runner.js','grid-import.js');
const allowed=new Set(['https://safwahr-workspace.web.app','https://safwat-recruitment-toolkit.web.app']);
const offscreenUrl=chrome.runtime.getURL('offscreen.html');
let active=null,creating=null,staging=false,gridImport=null;
const nominationKey='nexusPilotTab';
const maxBatch=110;
const nominationLifetime=30*60*1000;
const pauseLifetime=30*60*1000;
const send=(port,msg)=>{try{port.postMessage(msg);}catch{}};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
// Extension-session data only. A service-worker restart must not forget an
// explicitly user-designated tab. No credentials or offer contents stored.
async function nominatedTab(){
  const { [nominationKey]:target }=await chrome.storage.session.get(nominationKey);
  if(!target||!Number.isInteger(target.id)||!Number.isInteger(target.windowId)||!SafwatNexusTabRunner.isCRM(target.url)||!Number.isFinite(target.at)||Date.now()-target.at>nominationLifetime)return null;
  return target;
}
async function clearNomination(id){
  const target=await nominatedTab();
  if(!target||target.id===id){await chrome.storage.session.remove(nominationKey);if(Number.isInteger(id))await chrome.action.setBadgeText({tabId:id,text:''}).catch(()=>{});}
}
function rejectStage(port,count,reason){
  for(let i=0;i<Math.min(500,count);i++)send(port,{type:'progress',index:i,state:'failed',reason});
  send(port,{type:'error',reason});
}
async function closeBackground(){
  try{if(await chrome.offscreen.hasDocument())await chrome.offscreen.closeDocument();}catch{}
}
async function finish(job,ok,reason=''){
  if(active!==job||job.finishing)return;
  job.finishing=true;
  job.sourceLink=null;
  if(job.capturePromise)await job.capturePromise.catch(()=>{});
  let rearmed=false;
  if(job.runner){
    const restored=await job.runner.close();
    if(ok&&restored){
      try{
        const t=await chrome.tabs.get(job.target.id);
        if(!t.active&&!t.pendingUrl&&t.windowId===job.target.windowId&&t.url===job.target.url){
          await chrome.storage.session.set({[nominationKey]:{...job.target,at:Date.now()}});
          rearmed=true;
        }
      }catch{}
    }
  }
  if(ok&&job.checkOnly&&!rearmed)reason='Export readiness passed: official PDF verified; no file downloaded. Designate AUTO again before exporting.';
  if(job.background)send(job.background,{type:'release'});
  if(job.resumeTarget&&job.resumeTarget.id!==job.target?.id)await chrome.action.setBadgeText({tabId:job.resumeTarget.id,text:''}).catch(()=>{});
  if(job.target){await chrome.action.setBadgeText({tabId:job.target.id,text:rearmed?'AUTO':''}).catch(()=>{});}
  // Finish cleanup before re-enabling Workspace controls or accepting a job.
  await closeBackground();
  if(active!==job)return;
  active=null;
  if(!ok)for(let i=0;i<job.rows.length;i++){
    if(!['failed','cancelled'].includes(job.states[i]))send(job.workspace,{type:'progress',index:i,state:'cancelled',reason:'Not saved; final download was not confirmed.'});
  }
  send(job.workspace,{type:'done',ok,reason:reason.slice(0,180)});
}
async function cancel(job){
  if(active!==job||job.finishing)return;
  job.cancelled=true;
  if(job.background)send(job.background,{type:'cancel'});
  if(job.downloadId!=null){await chrome.downloads.cancel(job.downloadId).catch(()=>{});await finish(job,false,'Cancelled. Check Downloads for any archive already saved.');}
  else if(!job.background)await finish(job,false,'Cancelled.');
}
function pauseStatus(job,reason){
  job.pauseReason=reason;
  send(job.workspace,{type:'paused',count:job.pauseIndex,total:job.rows.length,reason:reason.slice(0,180)});
  send(job.workspace,{type:'progress',index:job.pauseIndex,state:'printing',reason:reason.slice(0,180)});
}
async function resumePaused(job,target,reuseRunner=false){
  if(active!==job||!job.paused||job.finishing||job.cancelled||job.preparingPause||job.resuming)return false;
  job.resuming=true;
  try{
    // The CRM tab must still be the exact user-designated, inactive tab.
    // Never activate or open a new tab, and don't attach to an arbitrary URL.
    let timer;
    let t;
    try{t=await Promise.race([chrome.tabs.get(target.id),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('CRM tab did not respond.')),10000);})]);}finally{clearTimeout(timer);}
    if(active!==job||job.cancelled||job.finishing||!job.paused||t.active||t.pendingUrl||t.status!=='complete'||t.url!==target.url||t.windowId!==job.workspace.sender.tab?.windowId||t.windowId!==target.windowId||!SafwatNexusTabRunner.isCRM(t.url))return false;
    const oldTarget=job.target;
    if(oldTarget.id!==target.id)await chrome.action.setBadgeText({tabId:oldTarget.id,text:''}).catch(()=>{});
    if(active!==job||job.cancelled||job.finishing||!job.paused)return false;
    job.target=target;if(!reuseRunner)job.runner=null;job.resumeFresh=true;job.nextIndex=job.pauseIndex;job.linkDeliveredIndex=job.pauseIndex-1;job.sourceLink=null;job.paused=false;job.awaitingUser=false;job.resumeTarget=null;
    await chrome.action.setBadgeText({tabId:target.id,text:'BUSY'}).catch(()=>{});
    if(active!==job||job.cancelled||job.finishing)return false;
    send(job.workspace,{type:'resuming',count:job.pauseIndex,total:job.rows.length});
    send(job.workspace,{type:'progress',index:job.nextIndex,state:'printing',reason:'Resuming at first unfinished offer; earlier PDFs retained.'});
    send(job.background,{type:'resume',index:job.nextIndex});
    return true;
  }catch{return false;}finally{job.resuming=false;}
}
async function pause(job,msg){
  const index=msg.index;
  if(active!==job||job.finishing||job.cancelled||job.pilot||job.paused||!Number.isInteger(index)||index<0||index>=job.rows.length||msg.count!==index||job.nextIndex!==index+1||job.states.slice(0,index).some(s=>s!=='collected')||job.states.slice(index).some(s=>s==='collected')){
    if(active===job&&!job.finishing&&!job.cancelled)await finish(job,false,'Invalid recovery checkpoint. No archive was saved.');
    return;
  }
  job.paused=true;job.pauseIndex=index;job.pauseDeadline=Date.now()+pauseLifetime;job.preparingPause=true;
  job.resumeTarget=null;job.awaitingUser=false;
  pauseStatus(job,(msg.needsUser?'Reserved CRM tab interrupted. ':'CRM temporarily stalled. ')+index+' PDFs retained; pausing safely.');
  try{
    if(job.capturePromise)await job.capturePromise.catch(()=>{});
    // Keep the reservation and guard listeners alive through a bounded
    // background reset. No AUTO re-arm is needed for a transient CRM stall.
    // User intervention, a changed URL and expired sessions still fail closed.
    if(!msg.needsUser&&job.runner){
      if(job.recoveryIndex!==index){job.recoveryIndex=index;job.recoveryCycles=0;}
      while(job.recoveryCycles<2&&active===job&&!job.cancelled&&!job.finishing){
        job.recoveryCycles++;
        pauseStatus(job,'Automatic recovery '+job.recoveryCycles+'/2: '+index+' PDFs retained. Refreshing the reserved CRM tab.');
        let restored=false;
        try{restored=await job.runner.recover(job.rows[index],reason=>pauseStatus(job,reason+'; '+index+' PDFs retained.'));}catch(e){if(e?.needsUser)break;}
        if(active!==job||job.cancelled||job.finishing)return;
        if(restored){job.preparingPause=false;if(await resumePaused(job,job.target,true))return;job.preparingPause=true;break;}
      }
    }
    if(job.runner)await job.runner.close();
    job.runner=null;job.preparingPause=false;
    if(active!==job||!job.paused||job.cancelled||job.finishing)return;
    await chrome.action.setBadgeText({tabId:job.target.id,text:'PAUSE'}).catch(()=>{});
    pauseStatus(job,'Paused: '+index+' PDFs retained. Connection needs attention. Sign in or activate AUTO on an idle CRM tab and return to resume. Cancel to discard.');
    job.awaitingUser=true;
  }finally{job.preparingPause=false;}
}
async function openBackground(job){
  if(!chrome.offscreen?.createDocument)throw Error('This browser does not support background extension processing.');
  // Never reuse an orphaned offscreen document from a terminated session.
  await closeBackground();
  if(active!==job||job.cancelled)return;
  creating=chrome.offscreen.createDocument({url:'offscreen.html',reasons:['DOM_PARSER','BLOBS'],justification:'Generate authorized CRM offer PDFs without visible tabs and package them locally.'});
  try{await creating;}finally{creating=null;}
  if(active!==job||job.cancelled){await closeBackground();return;}
  // The offscreen page connects when its script initializes.
  for(let n=0;n<50&&!job.background&&active===job;n++)await sleep(200);
  if(active===job&&!job.background)throw Error('Background connector did not initialize.');
}
async function save(job,msg){
  if(job.saving||job.cancelled||job.finishing)return;
  if(job.checkOnly){await finish(job,false,'Unexpected download request during readiness test. No file saved.');return;}
  const expected=job.pilot?SafwatNexus.filename(job.rows[0]):/^PROJECT NEXUS - \d+ Offer Letters - [0-9TZ-]+\.zip$/;
  if(job.states.some(s=>s!=='collected')||msg.count!==job.rows.length||typeof msg.url!=='string'||!msg.url.startsWith('blob:'+chrome.runtime.getURL(''))||!(typeof expected==='string'?msg.filename===expected:expected.test(msg.filename)&&msg.filename.startsWith('PROJECT NEXUS - '+job.rows.length+' Offer Letters - '))){
    await finish(job,false,'Invalid final archive. No download was started.');return;
  }
  job.saving=true;
  send(job.workspace,{type:'saving',count:job.rows.length});
  try{
    const id=await chrome.downloads.download({url:msg.url,filename:'PROJECT NEXUS/'+msg.filename,saveAs:false,conflictAction:'uniquify'});
    job.downloadId=id;
    if(job.cancelled||active!==job){await chrome.downloads.cancel(id).catch(()=>{});await finish(job,false,'Cancelled; check Downloads.');return;}
    const end=Date.now()+90000;
    while(Date.now()<end&&active===job&&!job.cancelled&&!job.finishing){
      const [d]=await chrome.downloads.search({id});
      if(d?.state==='interrupted')throw Error('Browser interrupted the final download.');
      if(d?.state==='complete'){
        const name=String(d.filename||'').replace(/\\/g,'/').split('/').pop(),ext=job.pilot?'.pdf':'.zip',stem=msg.filename.slice(0,-ext.length);
        if(!(name===msg.filename||(name.startsWith(stem)&&/^ \(\d+\)\.(pdf|zip)$/i.test(name.slice(stem.length))&&name.endsWith(ext))))throw Error('Browser saved an unexpected filename. Check Downloads.');
        // Chromium's existence check is asynchronous; keep waiting for it
        // instead of rejecting a just-completed, correctly named download.
        if(!d.exists){await sleep(500);continue;}
        for(let i=0;i<job.rows.length;i++){job.states[i]='completed';send(job.workspace,{type:'progress',index:i,state:'completed'});}
        await finish(job,true,job.pilot?(job.auto?'AUTO pilot PDF saved; new native link verified.':'QUICK pilot PDF saved from existing signed page.'):'ZIP saved with all '+job.rows.length+' selected offer letters.');return;
      }
      await sleep(500);
    }
    if(active===job&&!job.finishing){if(job.cancelled)await chrome.downloads.cancel(id).catch(()=>{});throw Error(job.cancelled?'Cancelled.':'Browser did not confirm the final download. Check Downloads before retrying.');}
  }catch(e){await finish(job,false,String(e.message||'Final download failed.').replace(/https?:\/\/[^\s]+/gi,'[CRM URL]'));}
}

function isOfferGrid(raw){
  try{const u=new URL(raw);return u.origin==='https://dev.excp.sa:5555'&&u.pathname.toLowerCase()==='/safwat/webresources/new_excelgridv3new'&&!u.username&&!u.password;}catch{return false;}
}
function endGridImport(task,reason,rows){
  if(gridImport!==task)return;
  gridImport=null;clearTimeout(task.timer);
  if(rows)send(task.workspace,{type:'grid-imported',requestId:task.requestId,rows});
  else if(reason)send(task.workspace,{type:'grid-import-error',requestId:task.requestId,reason});
}
async function readGridImport(workspace,requestId){
  const reject=reason=>send(workspace,{type:'grid-import-error',requestId,reason});
  if(!Number.isSafeInteger(requestId)||requestId<1)return;
  if(active||staging||creating||gridImport){reject('Finish the current export or import first.');return;}
  if(!Number.isInteger(workspace.sender.tab?.id)){reject('Open Nexus in a normal Workspace tab.');return;}
  const task={workspace,requestId};
  gridImport=task;task.timer=setTimeout(()=>endGridImport(task,'Could not read the CRM grid in time. Previous list retained.'),20000);
  try{
    // CRM opens its Excel Grid as a separate Edge popup window. Search
    // across the current browser profile, then strictly filter the exact
    // authorized CRM origin/path. Never select a random matching window.
    const tabs=await chrome.tabs.query({});
    if(gridImport!==task)return;
    const matches=tabs.filter(t=>isOfferGrid(t.url));
    if(matches.length!==1){endGridImport(task,matches.length?'Keep only one Job Offers Excel Grid open in Edge.':'Open the CRM Job Offers Excel Grid first (a separate Edge window is fine).');return;}
    const target=matches[0];
    if(!Number.isInteger(target.id)||target.pendingUrl||target.status!=='complete'){endGridImport(task,'Wait for the CRM Job Offers grid to finish loading.');return;}
    const [injection]=await chrome.scripting.executeScript({target:{tabId:target.id,frameIds:[0]},func:SafwatNexusReadGrid});
    if(gridImport!==task)return;
    // Even a completed script result is rejected if the tab navigated.
    const after=await chrome.tabs.get(target.id);
    if(gridImport!==task)return;
    if(!after||after.url!==target.url||after.pendingUrl||after.status!=='complete'||injection?.frameId!==0){endGridImport(task,'The CRM grid changed while reading. Try again.');return;}
    const result=injection.result;
    if(result?.error){endGridImport(task,String(result.error).slice(0,150));return;}
    try{
      const rows=SafwatNexus.validate(result?.rows);
      if(rows.some(r=>SafwatNexus.statusName(r.status)==='Other / unknown'))throw Error('Unknown status');
      endGridImport(task,null,rows);
    }catch{endGridImport(task,'CRM grid contains invalid or duplicate offers. Previous list retained.');}
  }catch{endGridImport(task,'Could not read the open CRM grid. Check that it is loaded and the connector has CRM site access.');}
}

chrome.runtime.onConnectExternal.addListener(port=>{
  let origin;
  try{const u=new URL(port.sender.url);if(!['/workspace','/','/supabase-full.html'].includes(u.pathname))throw Error('Not a workspace page');origin=u.origin;}catch{}
  if(port.name!=='safwat-nexus-v1'||!allowed.has(origin)){port.disconnect();return;}
  let disconnected=false,stageCancelled=false;
  port.onDisconnect.addListener(()=>{disconnected=true;if(gridImport?.workspace===port)endGridImport(gridImport);if(active?.workspace===port)cancel(active);});
  port.onMessage.addListener(async msg=>{
    if(msg?.type==='ping'){send(port,{type:'ready',version:chrome.runtime.getManifest().version,busy:!!active||!!creating||staging});return;}
    if(msg?.type==='grid-import-read'){await readGridImport(port,msg.requestId);return;}
    if(msg?.type==='grid-import-arm'){send(port,{type:'grid-import-error',reason:'Refresh Workspace before direct import. Do not click CRM Export.'});return;}
    if(msg?.type==='grid-import-cancel'){if(gridImport?.workspace===port&&gridImport.requestId===msg.requestId)endGridImport(gridImport);return;}
    if(msg?.type==='cancel'){stageCancelled=true;if(active?.workspace===port)await cancel(active);return;}
    if(msg?.type!=='stage')return;
    const count=Array.isArray(msg.rows)?msg.rows.length:0;
    if(active||creating||staging||gridImport){rejectStage(port,count,'A connector job is already running. Cancel or wait before starting again.');return;}
    let rows;
    try{
      rows=SafwatNexus.validate(msg.rows);
      if(msg.pilot===true?rows.length!==1:msg.pilot!==false||rows.length<2||rows.length>maxBatch)throw Error('Select one PDF for the pilot, or 2–110 offers for ZIP.');
      if((msg.checkOnly!==undefined&&typeof msg.checkOnly!=='boolean')||(msg.checkOnly===true&&msg.pilot!==true))throw Error('Invalid readiness test selection.');
      if(msg.pilot===false&&rows.some(row=>SafwatNexus.statusName(row.status)!=='Pending'))throw Error('Batch export accepts pending offers only.');
    }catch(e){rejectStage(port,count,e.message);return;}
    staging=true;stageCancelled=false;
    let job=null;
    try{
      const target=await nominatedTab();
      let sourceLink=null,auto=false;
      if(target){
        // Explicit AUTO designation always forces a NEW native-link test.
        // Never mask a failed automation test with an existing signed page.
        const tab=await chrome.tabs.get(target.id);
        if(tab.active||tab.url!==target.url||tab.pendingUrl||tab.windowId!==target.windowId||port.sender.tab?.windowId!==target.windowId||port.sender.tab?.id===target.id)throw Error('AUTO CRM tab changed or is active. Designate an idle CRM main page in the same Edge window, then return to Workspace.');
        await chrome.storage.session.remove(nominationKey);auto=true;
      }else{
        if(msg.pilot===false||msg.checkOnly===true)throw Error('Designate one idle signed-in CRM tab with AUTO before testing readiness or exporting a ZIP.');
        // User selected this exact offer. Look only at currently open, fresh,
        // matching native System Documents links. No further toolbar action.
        const tabs=await chrome.tabs.query({url:['https://dev.excp.sa/GenerateDocument.aspx*']});
        const links=new Set(tabs.filter(t=>!t.pendingUrl&&t.status==='complete').map(t=>SafwatNexusSignedPage.freshForRow(t.url,rows[0])).filter(Boolean));
        if(links.size!==1)throw Error(links.size?'Several fresh signed pages match this offer. Close duplicate print pages before retrying.':'Open Print Templates for this offer, then click Test first selected PDF; or designate an idle CRM main tab with AUTO for the native-link test.');
        sourceLink=[...links][0];
      }
      if(disconnected||stageCancelled){rejectStage(port,count,'Pilot cancelled before requesting the PDF.');return;}
      job={workspace:port,rows,pilot:msg.pilot===true,checkOnly:msg.checkOnly===true,target:auto?target:null,auto,sourceLink,background:null,states:rows.map(()=> 'queued'),cancelled:false,finishing:false,saving:false};
      active=job;
      if(job.target){
        await chrome.action.setBadgeText({tabId:job.target.id,text:'BUSY'}).catch(()=>{});
        await chrome.action.setTitle({tabId:job.target.id,title:'PROJECT NEXUS: reserved for export. Activating this tab pauses the batch; do not close or move it.'}).catch(()=>{});
      }
      if(active!==job||job.cancelled||job.finishing)return;
      send(port,{type:'staged',count:rows.length});
      send(port,{type:'progress',index:0,state:'opening',reason:auto?'AUTO: preparing a new signed link in designated CRM tab':'QUICK: matched one fresh open System Documents page'});
      await openBackground(job);
    }catch(e){
      if(job&&active===job)await finish(job,false,'Could not initialize background CRM processing. Check browser support and extension policy.');
      else rejectStage(port,count,String(e?.message||'Could not read the designated CRM tab.').replace(/https?:\/\/[^\s]+/gi,'[CRM URL]').slice(0,180));
    }finally{staging=false;}
  });
});
chrome.runtime.onConnect.addListener(port=>{
  if(port.name!=='nexus-background'||port.sender.url!==offscreenUrl||port.sender.tab){port.disconnect();return;}
  const job=active;
  if(!job||job.background||job.cancelled||job.finishing){port.disconnect();return;}
  job.background=port;
  port.onDisconnect.addListener(()=>{if(active===job&&!job.finishing)finish(job,false,'Background connector disconnected. Check Downloads before retrying.');});
  port.onMessage.addListener(msg=>{
    if(active!==job||job.finishing)return;
    if(msg?.type==='request-signed'){
      const i=msg.index;
      if(!Number.isInteger(i)||i<0||i>=job.rows.length||job.paused||job.cancelled||job.capturePromise||i!==(job.nextIndex||0)||(i>0&&(!['downloading','collected'].includes(job.states[i-1])||job.states.slice(0,i-1).some(s=>s!=='collected')||job.linkDeliveredIndex!==i-1)))return;
      job.nextIndex=i+1;
      if(job.auto){
        if(!job.runner)job.runner=SafwatNexusTabRunner(job);
        const capture=job.runner.run(job.rows[i],reason=>{
          if(active===job&&!job.finishing){
            job.states[i]='printing';
            send(job.workspace,{type:'progress',index:i,state:'printing',reason:'AUTO: '+reason});
            send(port,{type:'signed-progress',index:i});
          }
        }).then(url=>{
          const verified=SafwatNexusSignedPage.nativeForRow(url,job.rows[i]);
          if(!verified)throw Error('Native command did not return a valid signed document URL.');
          if(job.capturePromise===capture)job.capturePromise=null;
          if(!job.cancelled&&!job.finishing){job.linkDeliveredIndex=i;send(port,{type:'signed',index:i,url:verified,native:true});}
        }).catch(error=>{
          if(job.capturePromise===capture)job.capturePromise=null;
          if(!job.cancelled&&!job.finishing)send(port,{type:'signed',index:i,retryable:error?.retryable===true,needsUser:error?.needsUser===true,error:String(error.message||'AUTO native link test failed.').replace(/https?:\/\/[^\s]+/gi,'[CRM URL]').slice(0,180)});
        });
        job.capturePromise=capture;
      }else if(job.sourceLink){
        const url=job.sourceLink;job.sourceLink=null;
        job.states[0]='printing';
        send(job.workspace,{type:'progress',index:0,state:'printing',reason:'QUICK: using existing fresh CRM signed URL'});
        send(port,{type:'signed',index:0,url});
      }
    }else if(msg?.type==='progress'){
      const i=Number(msg.index);
      if(Number.isInteger(i)&&i>=0&&i<job.rows.length&&['opening','printing','downloading','collected','failed','cancelled'].includes(msg.state)){
        job.states[i]=msg.state;send(job.workspace,{type:'progress',index:i,state:msg.state,reason:String(msg.reason||'').slice(0,180)});
      }
    }else if(msg?.type==='packaging'){send(job.workspace,{type:'packaging',count:job.rows.length});}
    else if(msg?.type==='archive'){save(job,msg);}
    else if(msg?.type==='verified'){
      if(job.cancelled)return;
      if(!job.checkOnly||!job.pilot||!job.auto||job.rows.length!==1||job.states[0]!=='collected'||msg.count!==1||job.linkDeliveredIndex!==0){finish(job,false,'Invalid readiness result. No file saved.');return;}
      job.states[0]='verified';send(job.workspace,{type:'progress',index:0,state:'verified'});
      finish(job,true,'Export readiness passed: official PDF retrieved and verified. No file downloaded. You can start the batch.');
    }
    else if(msg?.type==='failed'){finish(job,false,String(msg.reason||'Background export failed.'));}
    else if(msg?.type==='paused'){pause(job,msg);}
    else if(msg?.type==='keepalive'){
      send(port,{type:'alive'});
      if(job.paused&&!job.finishing&&!job.cancelled){
        if(Date.now()>job.pauseDeadline){cancel(job);return;}
        // Renew Workspace watchdog while the local-only checkpoint is held.
        pauseStatus(job,job.pauseReason||'Paused; verified PDFs retained.');
        if(!job.preparingPause&&job.awaitingUser&&job.resumeTarget)resumePaused(job,job.resumeTarget);
      }
    }
  });
  send(port,{type:'job',rows:job.rows,pilot:job.pilot,checkOnly:job.checkOnly});
});
// Clicking the extension icon is an explicit user action, not batch behavior.
chrome.action.onClicked.addListener(async tab=>{
  if(active){
    const job=active;
    if(!job.paused||!job.awaitingUser||job.preparingPause||job.finishing||job.cancelled)return;
    if(tab.active&&SafwatNexusTabRunner.isCRM(tab.url)&&!tab.pendingUrl&&tab.windowId===job.workspace.sender.tab?.windowId&&tab.id!==job.workspace.sender.tab?.id){
      if(job.resumeTarget&&job.resumeTarget.id!==tab.id)await chrome.action.setBadgeText({tabId:job.resumeTarget.id,text:''}).catch(()=>{});
      job.resumeTarget={id:tab.id,windowId:tab.windowId,url:tab.url,at:Date.now()};
      await chrome.action.setBadgeText({tabId:tab.id,text:'AUTO'}).catch(()=>{});
      pauseStatus(job,'Resume ready: '+job.pauseIndex+' PDFs retained. Return to Workspace to continue.');
    }
    return;
  }
  if(staging)return;
  try{
    if(!tab.active||!SafwatNexusTabRunner.isCRM(tab.url)||tab.pendingUrl){
      await chrome.action.setBadgeText({tabId:tab.id,text:'PAGE'});
      await chrome.action.setTitle({tabId:tab.id,title:'Optional AUTO test: designate an idle CRM main tab. For an already-open signed print page, simply use Workspace; no designation needed.'});
      return;
    }
    const previous=await nominatedTab();
    if(previous&&previous.id!==tab.id)await chrome.action.setBadgeText({tabId:previous.id,text:''}).catch(()=>{});
    await chrome.storage.session.set({[nominationKey]:{id:tab.id,windowId:tab.windowId,url:tab.url,at:Date.now()}});
    await chrome.action.setBadgeBackgroundColor({tabId:tab.id,color:'#137e7a'});
    await chrome.action.setBadgeText({tabId:tab.id,text:'AUTO'});
    await chrome.action.setTitle({tabId:tab.id,title:'AUTO designated. Return to Workspace to test readiness or export selected pending offers.'});
  }catch{
    await chrome.action.setBadgeText({tabId:tab.id,text:'ERR'}).catch(()=>{});
  }
});
chrome.tabs.onRemoved.addListener(id=>{clearNomination(id).catch(()=>{});});
chrome.tabs.onUpdated.addListener(async(id,change)=>{
  if(!change.url)return;
  try{const target=await nominatedTab();if(target?.id===id&&change.url!==target.url)await clearNomination(id);}catch{}
});
