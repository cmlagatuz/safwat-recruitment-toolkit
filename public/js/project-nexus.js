/* PROJECT NEXUS workspace UI. Source CSV and progress are intentionally session-only. */
(function(){
  'use strict';
  const core=window.SafwatNexus,$=id=>document.getElementById(id);
  if(!core||!$('panel-nexus'))return;
  const connectorId='egligjmopdjfmnebpamlbfbnedacaekd';
  const auth=()=>document.body.classList.contains('ent-authenticated');
  const identity=()=>{try{return window.EntRbac?.myRecord?.uid||window.firebase?.auth?.()?.currentUser?.uid||null;}catch{return null;}};
  let rows=[],selected=new Set(),results=new Map(),port=null,connected=false,active=false,epoch=0,owner=null,sent=[],heartbeat=null;
  const el=(tag,text)=>{const node=document.createElement(tag);if(text!=null)node.textContent=text;return node;};
  function message(text){$('nexusConnection').textContent=text;}
  function render(){
    const counts=rows.reduce((a,r)=>(a[core.statusName(r.status)]++,a),{'Pending':0,'Rejected':0,'Other / unknown':0});
    for(const [id,v] of [['nexusTotal',rows.length],['nexusPending',counts.Pending],['nexusRejected',counts.Rejected],['nexusSelected',selected.size]])$(id).textContent=v;
    const filter=$('nexusFilter').value,query=$('nexusSearch').value.trim().toLowerCase();
    const visible=rows.filter(r=>(filter==='all'||core.statusName(r.status)===filter)&&(!query||[r.ref,r.name].some(v=>v.toLowerCase().includes(query))));
    const body=$('nexusRows');body.replaceChildren();
    if(!visible.length){const tr=el('tr'),td=el('td',rows.length?'No matching offers.':'Import the CRM grid CSV to review offers.');td.colSpan=5;tr.append(td);body.append(tr);}
    for(const row of visible){
      const tr=el('tr'),td=el('td'),cb=el('input');cb.type='checkbox';cb.checked=selected.has(row.id);cb.disabled=active||!auth();cb.setAttribute('aria-label','Select '+row.ref);
      cb.addEventListener('change',()=>{if(active||!auth())return;if(cb.checked)selected.add(row.id);else selected.delete(row.id);render();});td.append(cb);tr.append(td,el('td',row.ref),el('td',row.name),el('td',core.statusName(row.status)),el('td',results.get(row.id)||'Not started'));body.append(tr);
    }
    $('nexusRun').disabled=!auth()||!connected||active||!selected.size;
    $('nexusCancel').disabled=!active;
    for(const id of ['nexusCsv','nexusSelectPending','nexusSelectNone','nexusClear','nexusConnect'])$(id).disabled=!auth()||active;
    $('nexusProgress').max=Math.max(1,sent.length);$('nexusProgress').value=sent.filter(id=>(results.get(id)||'')==='Completed').length;
    $('nexusProgressText').textContent=sent.length ? $('nexusProgress').value+' / '+sent.length+' confirmed PDF downloads' : 'No batch started.';
  }
  function disconnect(){
    clearInterval(heartbeat);heartbeat=null;
    const p=port;port=null;connected=false;active=false;
    if(p){try{p.postMessage({type:'cancel'});p.disconnect();}catch{}}
  }
  function reset(){
    epoch++;disconnect();rows=[];selected.clear();results.clear();sent=[];owner=null;
    $('nexusCsv').value='';$('nexusSearch').value='';$('nexusFilter').value='all';$('nexusImportStatus').textContent='No CSV selected.';
    message('Connector not connected.');render();
  }
  function live(ticket){return auth()&&epoch===ticket&&owner===identity();}
  $('nexusCsv').addEventListener('change',async()=>{
    if(!auth()||active)return;
    const ticket=++epoch;owner=identity();rows=[];selected.clear();results.clear();sent=[];render();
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
  $('nexusSelectPending').onclick=()=>{if(auth()&&!active){selected=new Set(rows.filter(r=>core.statusName(r.status)==='Pending').map(r=>r.id));render();}};
  $('nexusSelectNone').onclick=()=>{if(auth()&&!active){selected.clear();render();}};
  $('nexusClear').onclick=()=>{if(auth()&&!active)reset();};
  $('nexusFilter').onchange=render;$('nexusSearch').oninput=render;
  $('nexusConnect').onclick=()=>{
    if(!auth()||active)return;
    disconnect();owner=identity();
    if(!window.chrome?.runtime?.connect){message('Connector unavailable. Install the local Edge/Chrome connector, then reload the Workspace.');render();return;}
    try{
      const p=window.chrome.runtime.connect(connectorId,{name:'safwat-nexus-v1'});port=p;
      message('Checking connector…');
      p.onDisconnect.addListener(()=>{if(port!==p)return;const interrupted=active;port=null;connected=false;active=false;clearInterval(heartbeat);message(interrupted?'Connector disconnected. Check Downloads before retrying.':'Connector unavailable. Install or reopen it and reconnect.');render();});
      p.onMessage.addListener(msg=>{
        if(port!==p||!auth()||owner!==identity())return;
        if(msg?.type==='ready'){connected=true;if(!active)message(msg.busy?'Connector has an open job. Cancel or close it first.':'Connector ready. Select offers and send the queue.');}
        else if(msg?.type==='staged'){message('Queue sent. Confirm Start PDF export in the new connector tab.');}
        else if(msg?.type==='progress'&&active&&Number.isInteger(msg.index)&&sent[msg.index]){const names={opening:'Opening CRM record',printing:'Opening print template',downloading:'Downloading PDF',completed:'Completed',failed:'Failed',cancelled:'Cancelled'};if(names[msg.state])results.set(sent[msg.index],names[msg.state]+(msg.reason?' — '+msg.reason:''));}
        else if(msg?.type==='done'){active=false;message('Batch stopped or finished. Review the confirmed downloads and individual results.');}
        else if(msg?.type==='closed'||msg?.type==='error'){active=false;message(msg.reason||'Connector stopped. Check Downloads before retrying.');}
        render();
      });
      p.postMessage({type:'ping'});
      heartbeat=setInterval(()=>{if(!auth()||owner!==identity()){reset();return;}if(port===p)try{p.postMessage({type:'ping'});}catch{disconnect();render();}},10000);
    }catch{message('Could not connect. Install or reload the local connector.');}
    render();
  };
  $('nexusRun').onclick=()=>{
    if(!auth()||active||!connected||!port||!selected.size)return;
    const queue=rows.filter(r=>selected.has(r.id));
    sent=queue.map(r=>r.id);results.clear();for(const r of queue)results.set(r.id,'Queued');active=true;
    try{port.postMessage({type:'stage',rows:core.validate(queue)});message('Sending selected offer queue to local connector…');}
    catch{active=false;message('Unable to send the queue. Reconnect the connector.');}
    render();
  };
  $('nexusCancel').onclick=()=>{if(!active||!port)return;try{port.postMessage({type:'cancel'});message('Cancellation requested. A download already started may still finish.');}catch{disconnect();render();}};
  const observer=new MutationObserver(()=>{if(!auth()||(owner!==null&&owner!==identity()))reset();});
  observer.observe(document.body,{attributes:true,attributeFilter:['class']});
  addEventListener('pagehide',disconnect);
  render();
})();
