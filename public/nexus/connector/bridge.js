/* Stage explicit jobs from the two production workspace origins. No storage or credentials. */
importScripts('core.js');
const allowed=new Set(['https://safwahr-workspace.web.app','https://safwat-recruitment-toolkit.web.app']);
let active=null;
const send=(port,msg)=>{try{port.postMessage(msg);}catch{}};
function finish(job,reason){
  if(active!==job)return;
  send(job.workspace,{type:'closed',reason});
  if(job.dashboard)send(job.dashboard,{type:'invalidate'});
  active=null;
}
chrome.runtime.onConnectExternal.addListener(port=>{
  let origin;
  try{const u=new URL(port.sender.url);if(!['/workspace','/','/supabase-full.html'].includes(u.pathname))throw Error('Not a workspace page');origin=u.origin;}catch{}
  if(port.name!=='safwat-nexus-v1'||!allowed.has(origin)){port.disconnect();return;}
  port.onDisconnect.addListener(()=>{if(active?.workspace===port){if(active.dashboard)send(active.dashboard,{type:'invalidate'});else finish(active,'Workspace session disconnected.');}});
  port.onMessage.addListener(async msg=>{
    if(msg?.type==='ping'){send(port,{type:'ready',version:chrome.runtime.getManifest().version,busy:!!active});return;}
    if(msg?.type==='cancel'){if(active?.workspace===port){if(active.dashboard)send(active.dashboard,{type:'cancel'});else finish(active,'Cancelled from Workspace.');}return;}
    if(msg?.type!=='stage')return;
    if(active){send(port,{type:'error',reason:'A connector job is already open. Close it or cancel before starting again.'});return;}
    let rows;
    try{rows=SafwatNexus.validate(msg.rows);}catch(e){send(port,{type:'error',reason:e.message});return;}
    const job={workspace:port,rows,dashboard:null,dashboardTab:null,token:crypto.randomUUID()};active=job;
    try{
      const tab=await chrome.tabs.create({url:chrome.runtime.getURL('dashboard.html')+'#'+job.token});
      if(active!==job){await chrome.tabs.remove(tab.id).catch(()=>{});return;}
      job.dashboardTab=tab.id;
      send(port,{type:'staged',count:rows.length});
    }catch{finish(job,'Could not open the connector dashboard.');}
  });
});
chrome.runtime.onConnect.addListener(port=>{
  if(port.name!=='nexus-dashboard'||!port.sender.url?.startsWith(chrome.runtime.getURL('dashboard.html')+'#')){port.disconnect();return;}
  const job=active;
  if(!job||port.sender.url.split('#')[1]!==job.token){send(port,{type:'expired'});return;}
  // Dashboard registration is bound to the random token created for this job.
  job.dashboard=port;
  port.onDisconnect.addListener(()=>finish(job,'Connector dashboard closed.'));
  port.onMessage.addListener(msg=>{
    if(active!==job)return;
    if(msg?.type==='progress'){
      // Only status data crosses the extension bridge; never PDFs or signed links.
      const index=Number(msg.index);
      if(Number.isInteger(index)&&index>=0&&index<job.rows.length&&['opening','printing','downloading','completed','failed','cancelled'].includes(msg.state))
        send(job.workspace,{type:'progress',index,state:msg.state,reason:String(msg.reason||'').slice(0,180)});
    }else if(msg?.type==='done'){
      send(job.workspace,{type:'done'});active=null;
    }else if(msg?.type==='keepalive'){send(port,{type:'alive'});}
  });
  send(port,{type:'job',rows:job.rows});
});
chrome.tabs.onRemoved.addListener(id=>{if(active?.dashboardTab===id)finish(active,'Connector dashboard closed.');});
chrome.action.onClicked.addListener(()=>chrome.tabs.create({url:'https://safwahr-workspace.web.app/workspace'}));
