/* PROJECT NEXUS workspace UI. Source CSV and progress are intentionally session-only. */
(function(){
  'use strict';
  const core=window.SafwatNexus,$=id=>document.getElementById(id);
  if(!core||!$('panel-nexus'))return;
  const connectorId='egligjmopdjfmnebpamlbfbnedacaekd',requiredVersion='2.2.2',legacyVersions=new Set(['2.0.1','2.1.0','2.2.0','2.2.1']),directImportVersions=new Set(['2.2.1',requiredVersion]);
  const auth=()=>document.body.classList.contains('ent-authenticated');
  const identity=()=>{try{return window.EntRbac?.myRecord?.uid||window.firebase?.auth?.()?.currentUser?.uid||null;}catch{return null;}};
  let rows=[],selected=new Set(),results=new Map(),port=null,connected=false,connectorBusy=false,connectorCurrent=false,connectorVersion=null,connecting=false,active=false,paused=false,checkOnly=false,epoch=0,owner=null,sent=[],heartbeat=null,handshake=null,jobWatchdog=null,importing=false,importTimer=null,importRequestId=null;
  let lastAuth=auth(),lastIdentity=identity(),lastOpen=$('panel-nexus').classList.contains('active');
  const el=(tag,text)=>{const node=document.createElement(tag);if(text!=null)node.textContent=text;return node;};
  function message(text){$('nexusConnection').textContent=text;}
  const selection=()=>rows.filter(r=>selected.has(r.id));
  const open=()=>$('panel-nexus').classList.contains('active');
  function render(){
    const counts=rows.reduce((a,r)=>(a[core.statusName(r.status)]++,a),{'Pending':0,'Rejected':0,'Other / unknown':0});
    for(const [id,v] of [['nexusTotal',rows.length],['nexusPending',counts.Pending],['nexusRejected',counts.Rejected],['nexusSelected',selected.size]])$(id).textContent=v;
    const filter=$('nexusFilter').value,query=$('nexusSearch').value.trim().toLowerCase();
    const visible=rows.filter(r=>(filter==='all'||core.statusName(r.status)===filter)&&(!query||[r.ref,r.name].some(v=>v.toLowerCase().includes(query))));
    const body=$('nexusRows');body.replaceChildren();
    if(!visible.length){const tr=el('tr'),td=el('td',rows.length?'No matching offers.':'Import the CRM offer list to review offers.');td.colSpan=5;tr.append(td);body.append(tr);}
    for(const row of visible){
      const tr=el('tr'),td=el('td'),cb=el('input');cb.type='checkbox';cb.checked=selected.has(row.id);cb.disabled=active||!auth();cb.setAttribute('aria-label','Select '+row.ref);
      cb.addEventListener('change',()=>{if(active||!auth())return;if(cb.checked)selected.add(row.id);else selected.delete(row.id);render();});td.append(cb);tr.append(td,el('td',row.ref),el('td',row.name),el('td',core.statusName(row.status)),el('td',results.get(row.id)||'Not started'));body.append(tr);
    }
    const picked=selection(),eligible=picked.length,canExport=auth()&&connected&&connectorCurrent&&!connectorBusy&&!active&&!importing&&eligible>0;
    $('nexusRun').disabled=!canExport||(connectorVersion!=='2.0.1'&&(eligible<2||eligible>110||picked.some(r=>core.statusName(r.status)!=='Pending')));$('nexusPilot').disabled=!canExport;
    $('nexusTest').disabled=!canExport||connectorVersion!==requiredVersion;
    $('nexusRun').textContent=eligible?'Export '+eligible+' selected offer'+(eligible===1?'':'s')+' as ZIP':'Export selected offers as ZIP';
    $('nexusCancel').disabled=!active;
    for(const id of ['nexusCsv','nexusSelectPending','nexusSelectNone','nexusClear'])$(id).disabled=!auth()||active||importing;
    $('nexusDirectImport').disabled=!auth()||active||importing||!connected||connectorBusy||!directImportVersions.has(connectorVersion);
    $('nexusImportCancel').disabled=!importing;
    $('nexusConnect').disabled=!auth()||active||connecting;
    $('nexusProgress').max=Math.max(1,sent.length);$('nexusProgress').value=sent.filter(id=>/^(PDF ready|Completed|Verified — no file saved)/.test(results.get(id)||'')).length;
    const saved=sent.filter(id=>results.get(id)==='Completed').length;
    $('nexusProgressText').textContent=sent.length ? checkOnly ? (results.get(sent[0])==='Verified — no file saved'?'Readiness check passed — official PDF verified. No file downloaded.':/^(Failed|Cancelled)/.test(results.get(sent[0])||'')?'Readiness check not completed. No test download created.':$('nexusProgress').value+' / 1 PDF verified; no test download will be created.') : $('nexusProgress').value+' / '+sent.length+' PDFs prepared; '+saved+' / '+sent.length+' saved in final download.'+(paused?' Paused — prepared PDFs retained.':'') : 'No batch started.';
  }
  function clearJobWatchdog(){clearTimeout(jobWatchdog);jobWatchdog=null;}
  function markUnfinished(reason,prefix='Failed'){
    for(const id of sent){
      const result=results.get(id)||'';
      if(result!=='Completed'&&result!=='Verified — no file saved'&&!/^(Failed|Cancelled)(?: —|$)/.test(result))results.set(id,prefix+' — '+reason);
    }
  }
  function watchJob(ms,phase){
    clearJobWatchdog();
    const currentPort=port;
    jobWatchdog=setTimeout(()=>{
      if(!active||port!==currentPort)return;
      const reason=phase==='queue'?'Connector did not acknowledge the queue.':'Connector stopped reporting progress.';
      markUnfinished(reason);
      disconnect();message(reason+' Check Downloads before reconnecting and retrying. Your offer list remains imported.');render();
    },ms);
  }
  function endImport(reason,notify=false){
    clearTimeout(importTimer);importTimer=null;
    const was=importing,requestId=importRequestId;importing=false;importRequestId=null;
    if(was&&notify)try{port?.postMessage({type:'grid-import-cancel',requestId});}catch{}
    if(reason)$('nexusImportStatus').textContent=reason;
  }
  function disconnect(){
    endImport(importing?'Direct import disconnected. Try again.':null,true);
    clearJobWatchdog();
    clearInterval(heartbeat);heartbeat=null;clearTimeout(handshake);handshake=null;
    const p=port;port=null;connected=false;connectorBusy=false;connectorCurrent=false;connecting=false;active=false;paused=false;connectorVersion=null;
    if(p){try{p.postMessage({type:'cancel'});p.disconnect();}catch{}}
  }
  function reset(){
    epoch++;disconnect();checkOnly=false;rows=[];selected.clear();results.clear();sent=[];owner=null;
    $('nexusCsv').value='';$('nexusSearch').value='';$('nexusFilter').value='all';$('nexusImportStatus').textContent='No offers imported.';
    message('Connector not connected.');render();
  }
  function live(ticket){return auth()&&epoch===ticket&&owner===identity();}
  $('nexusCsv').addEventListener('change',async()=>{
    if(!auth()||active||importing)return;
    const ticket=++epoch;owner=identity();rows=[];selected.clear();results.clear();sent=[];checkOnly=false;render();
    const file=$('nexusCsv').files[0];if(!file)return;
    $('nexusImportStatus').textContent='Reading the CSV locally…';
    try{
      if(file.size>core.MAX_BYTES)throw Error('CSV exceeds the 5 MB limit.');
      const text=await file.text();
      if(!live(ticket))return;
      if(!window.Papa)throw Error('CSV reader unavailable. Refresh the Workspace.');
      const parsed=window.Papa.parse(text,{header:true,skipEmptyLines:'greedy',dynamicTyping:false});
      rows=core.parse(parsed);selected=new Set(rows.filter(r=>core.statusName(r.status)==='Pending').map(r=>r.id));
      $('nexusImportStatus').textContent=rows.length+' valid offers imported. Pending offers selected by default. Review the queue before exporting.';
    }catch(e){if(live(ticket))$('nexusImportStatus').textContent=e.message;}
    if(live(ticket))render();
  });
  $('nexusDirectImport').onclick=()=>{
    if(!auth()||!open()||active||importing||!port||connectorBusy||!directImportVersions.has(connectorVersion))return;
    importRequestId=++epoch;owner=identity();importing=true;
    $('nexusImportStatus').textContent='Reading the open CRM Job Offers grid directly… No export click needed.';
    importTimer=setTimeout(()=>{endImport('Direct import timed out. Try again or choose a CSV.',true);render();},25000);
    try{port.postMessage({type:'grid-import-read',requestId:importRequestId});}catch{endImport('Could not start direct import. Reconnect the connector.');}
    render();
  };
  $('nexusImportCancel').onclick=()=>{endImport('Direct import cancelled. Previous list retained.',true);render();};
  $('nexusSelectPending').onclick=()=>{if(auth()&&!active){selected=new Set(rows.filter(r=>core.statusName(r.status)==='Pending').map(r=>r.id));render();}};
  $('nexusSelectNone').onclick=()=>{if(auth()&&!active){selected.clear();render();}};
  $('nexusClear').onclick=()=>{if(auth()&&!active){reset();if(open())connect();}};
  $('nexusFilter').onchange=render;$('nexusSearch').oninput=render;
  function connect(){
    if(!auth()||active||connecting||connected)return;
    disconnect();owner=identity();
    if(!window.chrome?.runtime?.connect){message('Connector not installed or not accessible. Download and install it once, then reload this Workspace. You can import your CSV now.');render();return;}
    try{
      const p=window.chrome.runtime.connect(connectorId,{name:'safwat-nexus-v1'});port=p;connecting=true;
      message('Automatically checking your local connector…');
      p.onDisconnect.addListener(()=>{if(port!==p)return;const interrupted=active;if(interrupted)markUnfinished('Final download not confirmed','Cancelled');clearJobWatchdog();endImport(importing?'Direct import disconnected. Try again.':null);try{void window.chrome.runtime.lastError;}catch{}port=null;connected=false;connectorBusy=false;connectorCurrent=false;connecting=false;active=false;clearInterval(heartbeat);clearTimeout(handshake);message(interrupted?'Connector disconnected. Check Downloads before retrying.':'Connector not detected. Install it once, then reload or click Check connection. You can import your CSV now.');render();});
      p.onMessage.addListener(msg=>{
        if(port!==p||!auth()||owner!==identity())return;
        if(msg?.type==='ready'){const busy=!!msg.busy&&!active,current=msg.version===requiredVersion||legacyVersions.has(msg.version),changed=!connected||connecting||busy!==connectorBusy||current!==connectorCurrent||msg.version!==connectorVersion;connectorVersion=msg.version;clearTimeout(handshake);handshake=null;connecting=false;connected=true;connectorCurrent=current;connectorBusy=busy;if(!changed)return;if(!active)message(!current?'Connector version needs an update to '+requiredVersion+'. Download the new ZIP, replace or reload the unpacked connector, then click Check connection. Your CSV can stay imported.':msg.busy?'Connector has a running job. Wait or cancel it first.':msg.version===requiredVersion?'Connector v'+requiredVersion+' connected. AUTO designation required for batch export.':'Existing connector connected. Update to v'+requiredVersion+' for optional no-download readiness and batch export without a two-offer prerequisite.');}
        else if(msg?.type==='grid-imported'&&importing&&msg.requestId===importRequestId){
          try{
            const next=core.validate(msg.rows);if(next.some(r=>core.statusName(r.status)==='Other / unknown'))throw Error('Unrecognized contract status.');
            rows=next;selected=new Set(rows.filter(r=>core.statusName(r.status)==='Pending').map(r=>r.id));results.clear();sent=[];checkOnly=false;$('nexusCsv').value='';
            endImport(rows.length+' offers received directly from the CRM grid. Pending offers selected. No CSV file created.');
          }catch{endImport('Could not validate CRM grid rows. Previous list retained.');}
        }
        else if(msg?.type==='grid-import-error'&&importing&&msg.requestId===importRequestId){endImport(msg.reason||'Direct import failed. Previous list retained.');}
        else if(msg?.type==='staged'&&active){watchJob(240000,'progress');message(checkOnly?'Testing the first selected official PDF. No file will be saved.':'Processing '+msg.count+' selected offer(s). Leave the reserved CRM tab untouched. No new export tabs will open.');}
        else if(msg?.type==='paused'&&active){paused=true;watchJob(240000,'progress');message(msg.reason||'Paused — verified PDFs retained. Designate AUTO on a signed-in CRM tab and return.');}
        else if(msg?.type==='resuming'&&active){paused=false;watchJob(240000,'progress');message('Resuming from offer '+(msg.count+1)+' of '+msg.total+'. Earlier PDFs retained.');}
        else if(msg?.type==='progress'&&active&&Number.isInteger(msg.index)&&sent[msg.index]){const names={opening:'Verifying in background',printing:'Getting signed print link',downloading:'Fetching PDF',collected:'PDF ready',verified:'Verified — no file saved',completed:'Completed',failed:'Failed',cancelled:'Cancelled'};if(names[msg.state]){results.set(sent[msg.index],names[msg.state]+(msg.state!=='completed'&&msg.reason?' — '+msg.reason:''));watchJob(240000,'progress');}}
        else if(msg?.type==='packaging'&&active){watchJob(240000,'progress');message('Preparing final download for '+msg.count+' offer(s)…');}
        else if(msg?.type==='saving'&&active){watchJob(120000,'progress');message('Saving the final file to Downloads…');}
        else if(msg?.type==='done'){clearJobWatchdog();if(active&&msg.ok===false)markUnfinished(msg.reason||'Final download not confirmed');active=false;paused=false;message(msg.reason||(msg.ok?(checkOnly?'Readiness check passed; no file downloaded.':'Export saved in Downloads.'):'Export stopped. Review the individual results.'));}
        else if(msg?.type==='closed'||msg?.type==='error'){clearJobWatchdog();const reason=msg.reason||'Connector stopped. Check Downloads before retrying.';if(active)markUnfinished(reason);active=false;paused=false;message(reason);}
        render();
      });
      handshake=setTimeout(()=>{if(port!==p||connected)return;disconnect();message('Connector did not respond. Check its installation and click Check connection. You can import your CSV now.');render();},5000);
      p.postMessage({type:'ping'});
      heartbeat=setInterval(()=>{if(!auth()||owner!==identity()){reset();return;}if(port===p)try{p.postMessage({type:'ping'});}catch{if(active)markUnfinished('Connector disconnected. Check Downloads before retrying.');disconnect();render();}},10000);
    }catch{disconnect();message('Could not connect. Install or reload the local connector. You can import your CSV now.');}
    render();
  }
  $('nexusConnect').onclick=()=>{if(auth()&&!active&&!connecting){disconnect();connect();}};
  function stage(pilot,verifyOnly=false){
    if(!auth()||active||importing||!connected||!connectorCurrent||connectorBusy||!port||(verifyOnly&&connectorVersion!==requiredVersion))return;
    const picked=selection(),queue=pilot?picked.slice(0,1):picked;if(!queue.length)return;
    if(!pilot&&connectorVersion!=='2.0.1'&&(queue.length<2||queue.length>110||queue.some(r=>core.statusName(r.status)!=='Pending')))return;
    paused=false;checkOnly=verifyOnly;sent=queue.map(r=>r.id);for(const r of queue)results.set(r.id,'Queued');active=true;
    try{watchJob(15000,'queue');port.postMessage({type:'stage',pilot,...(verifyOnly?{checkOnly:true}:{}),rows:core.validate(queue)});message('Sending selected offer queue to local connector…');}
    catch{clearJobWatchdog();active=false;markUnfinished('Unable to send the queue. Reconnect the connector.');message('Unable to send the queue. Reconnect the connector.');}
    render();
  }
  $('nexusTest').onclick=()=>stage(true,true);$('nexusPilot').onclick=()=>stage(true);$('nexusRun').onclick=()=>stage(false);
  $('nexusCancel').onclick=()=>{if(!active||!port)return;try{port.postMessage({type:'cancel'});watchJob(30000,'progress');message('Cancellation requested. A download already started may still finish.');}catch{if(active)markUnfinished('Final download not confirmed','Cancelled');disconnect();render();}};
  // The shell starts locked and approves access asynchronously. Reconcile controls
  // on BOTH approval and revocation, including restoring an authenticated session.
  function syncSession(){
    const approved=auth(),actor=identity(),visible=open();
    const changed=approved!==lastAuth||actor!==lastIdentity;
    const entered=visible&&!lastOpen;
    if(!visible&&importing){endImport('Direct import cancelled when leaving Nexus.',true);render();}
    lastAuth=approved;lastIdentity=actor;lastOpen=visible;
    if(!approved){if(changed||rows.length||port)reset();return;}
    if(changed){if(owner!==null&&owner!==actor)reset();else render();}
    if(visible&&(changed||entered))connect();
  }
  const observer=new MutationObserver(syncSession);
  observer.observe(document.body,{attributes:true,attributeFilter:['class']});
  observer.observe($('panel-nexus'),{attributes:true,attributeFilter:['class']});
  addEventListener('focus',()=>{syncSession();if(auth()&&open()&&!connected&&!connecting&&!active)connect();});
  addEventListener('pagehide',disconnect);
  render();if(auth()&&open())connect();
})();
