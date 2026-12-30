/* Stage explicitly selected jobs from the two production Workspace origins.
   A Chrome/Edge-managed offscreen document processes them; no visible tabs. */
importScripts('core.js');
const allowed=new Set(['https://safwahr-workspace.web.app','https://safwat-recruitment-toolkit.web.app']);
const offscreenUrl=chrome.runtime.getURL('offscreen.html');
let active=null,creating=null;
const send=(port,msg)=>{try{port.postMessage(msg);}catch{}};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function closeBackground(){
  try{if(await chrome.offscreen.hasDocument())await chrome.offscreen.closeDocument();}catch{}
}
async function finish(job,ok,reason=''){
  if(active!==job||job.finishing)return;
  job.finishing=true;
  if(job.background)send(job.background,{type:'release'});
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
  creating=chrome.offscreen.createDocument({url:'offscreen.html',reasons:['IFRAME_SCRIPTING','DOM_PARSER','BLOBS'],justification:'Generate authorized CRM offer PDFs without visible tabs and package them locally.'});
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
  port.onDisconnect.addListener(()=>{if(active?.workspace===port)cancel(active);});
  port.onMessage.addListener(async msg=>{
    if(msg?.type==='ping'){send(port,{type:'ready',version:chrome.runtime.getManifest().version,busy:!!active||!!creating});return;}
    if(msg?.type==='cancel'){if(active?.workspace===port)await cancel(active);return;}
    if(msg?.type!=='stage')return;
    if(active||creating){send(port,{type:'error',reason:'A connector job is already running. Cancel or wait before starting again.'});return;}
    let rows;
    try{rows=SafwatNexus.validate(msg.rows);if(msg.pilot&&rows.length!==1)throw Error('Select exactly one pilot offer.');}catch(e){send(port,{type:'error',reason:e.message});return;}
    const job={workspace:port,rows,pilot:msg.pilot===true,background:null,states:rows.map(()=> 'queued'),cancelled:false,finishing:false,saving:false};active=job;
    send(port,{type:'staged',count:rows.length});
    try{await openBackground(job);}catch(e){await finish(job,false,'Could not initialize hidden CRM processing. Check browser support and company extension policy.');}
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
    if(msg?.type==='progress'){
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
chrome.action.onClicked.addListener(()=>chrome.tabs.create({url:'https://safwahr-workspace.web.app/workspace'}));
