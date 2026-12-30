/* Stage explicitly selected jobs from the two production Workspace origins.
   A Chrome/Edge-managed offscreen document processes them; no visible tabs. */
importScripts('core.js','signed-page.js');
const allowed=new Set(['https://safwahr-workspace.web.app','https://safwat-recruitment-toolkit.web.app']);
const offscreenUrl=chrome.runtime.getURL('offscreen.html');
let active=null,creating=null,staging=false;
const nominationKey='nexusPilotTab';
const nominationLifetime=5*60*1000;
const send=(port,msg)=>{try{port.postMessage(msg);}catch{}};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
// Extension-session data only. A service-worker restart must not forget an
// explicitly user-designated tab. No credentials or offer contents stored.
async function nominatedTab(){
  const { [nominationKey]:target }=await chrome.storage.session.get(nominationKey);
  if(!target||!Number.isInteger(target.id)||!Number.isInteger(target.windowId)||!(/^[0-9a-f]{64}$/.test(target.fingerprint||''))||!Number.isFinite(target.at)||Date.now()-target.at>nominationLifetime)return null;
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
  if(job.background)send(job.background,{type:'release'});
  if(job.target){await chrome.action.setBadgeText({tabId:job.target.id,text:''}).catch(()=>{});}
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
        await finish(job,true,job.pilot?'Pilot PDF saved.':'ZIP saved with all '+job.rows.length+' selected offer letters.');return;
      }
      await sleep(500);
    }
    if(active===job&&!job.finishing){if(job.cancelled)await chrome.downloads.cancel(id).catch(()=>{});throw Error(job.cancelled?'Cancelled.':'Browser did not confirm the final download. Check Downloads before retrying.');}
  }catch(e){await finish(job,false,String(e.message||'Final download failed.').replace(/https?:\/\/[^\s]+/gi,'[CRM URL]'));}
}
chrome.runtime.onConnectExternal.addListener(port=>{
  let origin;
  try{const u=new URL(port.sender.url);if(!['/workspace','/','/supabase-full.html'].includes(u.pathname))throw Error('Not a workspace page');origin=u.origin;}catch{}
  if(port.name!=='safwat-nexus-v1'||!allowed.has(origin)){port.disconnect();return;}
  let disconnected=false,stageCancelled=false;
  port.onDisconnect.addListener(()=>{disconnected=true;if(active?.workspace===port)cancel(active);});
  port.onMessage.addListener(async msg=>{
    if(msg?.type==='ping'){send(port,{type:'ready',version:chrome.runtime.getManifest().version,busy:!!active||!!creating||staging});return;}
    if(msg?.type==='cancel'){stageCancelled=true;if(active?.workspace===port)await cancel(active);return;}
    if(msg?.type!=='stage')return;
    const count=Array.isArray(msg.rows)?msg.rows.length:0;
    if(active||creating||staging){rejectStage(port,count,'A connector job is already running. Cancel or wait before starting again.');return;}
    let rows;
    try{rows=SafwatNexus.validate(msg.rows);if(msg.pilot!==true||rows.length!==1)throw Error('LIVE PILOT allows only Test first selected PDF with one offer. Batch export is disabled.');}catch(e){rejectStage(port,count,e.message);return;}
    staging=true;stageCancelled=false;
    let job=null;
    try{
      const target=await nominatedTab();
      if(!target)throw Error('Open the CRM Print Templates System Documents page, click NEXUS DIRECT PDF PILOT until LINK appears, then return to Workspace.');
      const tab=await chrome.tabs.get(target.id);
      if(tab.windowId!==target.windowId||tab.pendingUrl||port.sender.tab?.id===target.id)throw Error('The designated System Documents page changed. Open a fresh print page and designate it again.');
      const sourceLink=SafwatNexusSignedPage.forRow(tab.url,rows[0]);
      if(!sourceLink)throw Error('The designated print page is not a verified signed link for the selected offer. Select the matching offer.');
      if(await SafwatNexusSignedPage.fingerprint(sourceLink)!==target.fingerprint)throw Error('The designated signed link changed. Open a fresh print page and designate it again.');
      // The raw signed URL exists only in this job and the trusted offscreen
      // page. Session storage contains a fingerprint, not signing parameters.
      await chrome.storage.session.remove(nominationKey);
      if(disconnected||stageCancelled){rejectStage(port,count,'Pilot cancelled before requesting the PDF.');return;}
      job={workspace:port,rows,pilot:true,target,sourceLink,background:null,states:rows.map(()=> 'queued'),cancelled:false,finishing:false,saving:false};
      active=job;
      send(port,{type:'staged',count:rows.length});
      send(port,{type:'progress',index:0,state:'opening',reason:'Verified existing signed System Documents link for selected offer'});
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
      if(msg.index!==0||job.cancelled||!job.sourceLink)return;
      const url=job.sourceLink;job.sourceLink=null;
      job.states[0]='printing';
      send(job.workspace,{type:'progress',index:0,state:'printing',reason:'Using the fresh native CRM signed document URL; no record navigation'});
      send(port,{type:'signed',index:0,url});
    }else if(msg?.type==='progress'){
      const i=Number(msg.index);
      if(Number.isInteger(i)&&i>=0&&i<job.rows.length&&['opening','printing','downloading','collected','failed','cancelled'].includes(msg.state)){
        job.states[i]=msg.state;send(job.workspace,{type:'progress',index:i,state:msg.state,reason:String(msg.reason||'').slice(0,180)});
      }
    }else if(msg?.type==='packaging'){send(job.workspace,{type:'packaging',count:job.rows.length});}
    else if(msg?.type==='archive'){save(job,msg);}
    else if(msg?.type==='failed'){finish(job,false,String(msg.reason||'Background export failed.'));}
    else if(msg?.type==='keepalive'){send(port,{type:'alive'});}
  });
  send(port,{type:'job',rows:job.rows,pilot:job.pilot});
});
// Clicking the extension icon is an explicit user action, not batch behavior.
chrome.action.onClicked.addListener(async tab=>{
  if(active||staging)return;
  try{
    const source=SafwatNexusSignedPage.structure(tab.url);
    if(!tab.active||!source||tab.pendingUrl){
      await chrome.action.setBadgeText({tabId:tab.id,text:'PAGE'});
      await chrome.action.setTitle({tabId:tab.id,title:'Click Print Templates on the selected CRM offer, then open the actual System Documents page and click this icon.'});
      return;
    }
    const previous=await nominatedTab();
    if(previous&&previous.id!==tab.id)await chrome.action.setBadgeText({tabId:previous.id,text:''}).catch(()=>{});
    await chrome.storage.session.set({[nominationKey]:{id:tab.id,windowId:tab.windowId,fingerprint:await SafwatNexusSignedPage.fingerprint(source),at:Date.now()}});
    await chrome.action.setBadgeBackgroundColor({tabId:tab.id,color:'#137e7a'});
    await chrome.action.setBadgeText({tabId:tab.id,text:'LINK'});
    await chrome.action.setTitle({tabId:tab.id,title:'NEXUS DIRECT PDF PILOT — signed page designated for one test (5 minutes). Return to Workspace now.'});
  }catch{
    await chrome.action.setBadgeText({tabId:tab.id,text:'ERR'}).catch(()=>{});
    await chrome.action.setTitle({tabId:tab.id,title:'Could not designate this signed CRM document page.'}).catch(()=>{});
  }
});
chrome.tabs.onRemoved.addListener(id=>{clearNomination(id).catch(()=>{});});
chrome.tabs.onUpdated.addListener(async(id,change)=>{
  if(!change.url)return;
  try{const target=await nominatedTab();if(target?.id===id){const source=SafwatNexusSignedPage.structure(change.url);if(!source||await SafwatNexusSignedPage.fingerprint(source)!==target.fingerprint)await clearNomination(id);}}catch{}
});
