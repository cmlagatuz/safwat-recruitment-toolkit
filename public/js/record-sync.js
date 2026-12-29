// Per-tab outbox. An immutable request is retained until its own receipt arrives.
// Never replace a newer draft with a response for an earlier request.
(() => {
  'use strict';
  const key='safwat.staff.changes.v1';
  let owner,queue=[],timer,running,network,attempt=0,ui,confirmed=0;
  const profile=()=>window.EntRbac?.myRecord;
  const actor=()=>document.body?.classList.contains('ent-authenticated')&&window.SafwatServer?.active&&profile()?.uid;
  const live=()=>owner&&actor()===owner;
  const pending=()=>!!queue.length;
  const matches=(a,b)=>!a.create&&!b.create&&a.kind===b.kind&&a.rowNo===b.rowNo&&a.id===b.id;
  const blocked=(job,i)=>queue.slice(0,i).some(prev=>prev.request.changes.some(a=>job.request.changes.some(b=>matches(a,b))));
  function persist(next){
    if(next.length)sessionStorage.setItem(key,JSON.stringify({owner,queue:next}));
    else sessionStorage.removeItem(key);
  }
  function schedule(ms=900){
    clearTimeout(timer);
    if(live()&&pending()&&!running)timer=setTimeout(upload,ms);
  }
  function paint(){
    const b=document.getElementById('changeStatus');
    if(!b)return;
    const needs=queue.filter(x=>x.issue).length;
    b.hidden=!live()||!(pending()||confirmed);
    b.textContent=needs?needs+' need review':running?'Syncing · '+queue.length:
      pending()?(navigator.onLine?'Queued locally · ':'Offline · ')+queue.length:'Saved · '+confirmed;
    b.classList.toggle('attention',!!needs);
    b.title='Review local changes and database confirmations';
  }
  function reset(){
    clearTimeout(timer);network?.abort();running=null;
    if(owner){try{sessionStorage.removeItem(key);}catch{}}
    owner=null;queue=[];confirmed=attempt=0;paint();
  }
  function start(){
    const uid=actor();
    if(!uid||uid===owner)return;
    reset();owner=uid;
    try{
      const saved=JSON.parse(sessionStorage.getItem(key));
      if(saved?.owner===uid&&Array.isArray(saved.queue))queue=saved.queue;
      else sessionStorage.removeItem(key);
    }catch{}
    if(!document.getElementById('changeStatus')){
      const b=ui.button('',review,'secondary');b.id='changeStatus';b.hidden=true;b.setAttribute('aria-live','polite');
      document.body.append(b);
    }
    paint();schedule();
  }
  function enqueue(changes,reason){
    if(!live()||!ui.canEdit())throw Error('Your editing session changed. Reopen this record.');
    const request={actor:owner,token:crypto.randomUUID(),changes,reason};
    if(new Blob([JSON.stringify(request)]).size>940000)throw Error('Please save a smaller group.');
    const next=[...queue,{request}];
    try{persist(next);}catch{throw Error('Browser storage is unavailable or full. Your form is still open. Free space before saving.');}
    queue=next;paint();schedule();ui.refresh(true);
  }
  async function upload(){
    if(!live()||running||!navigator.onLine)return;
    const job=queue.find((x,i)=>!x.issue&&!blocked(x,i));
    if(!job)return;
    if(!ui.canEdit()){job.issue='Editing permission changed.';paint();return;}
    running=job;paint();
    const ctl=network=new AbortController(),timeout=setTimeout(()=>ctl.abort(),15000);
    let delay=60,ok=false;
    try{
      const db=await window.SafwatSupabase.client();
      if(!live()||running!==job)return;
      const {data,error}=await db.rpc('safwat_save_changes',{request:job.request}).abortSignal(ctl.signal);
      if(!live()||running!==job)return;
      if(error)throw error;
      if(data?.confirmed!==true||data.token!==job.request.token||!Number.isSafeInteger(data.version))throw Error('Confirmation missing');
      confirmed=Math.max(confirmed,data.version);
      queue=queue.filter(x=>x!==job);attempt=0;ok=true;
      const bridge=window.SafwatSupabaseBridge;
      bridge.reportRead(Math.max(confirmed,bridge.currentVersion()||0));
    }catch(e){
      if(!live()||running!==job)return;
      if(e.code&&/^(22|23|42|P4090|P0001)/.test(e.code)){
        job.conflict=e.code==='P4090';
        job.issue=String(e.message||'Review these changes.').slice(0,320);
      }else{
        delay=Math.min(30000,1200*2**Math.min(5,attempt++));
        if(attempt>=6){job.issue='No confirmation yet. Retry with the same request ID.';attempt=0;}
      }
    }finally{
      clearTimeout(timeout);
      if(running===job&&live()){
        running=null;
        try{persist(queue);}catch{} // A retained receipt is safe to replay.
        paint();schedule(delay);
        if(ok||job.issue)ui.refresh();
      }
    }
  }
  function overlay(item){
    if(!live()||!item.record)return;
    for(const job of queue){
      for(const x of job.request.changes){
        const target=matches(x,{...item,id:item.record.id})?'record':
          item.linked&&x.rowNo===item.partnerNo&&x.id===item.linked.id&&x.kind!==item.kind?'linked':null;
        if(!target)continue;
        item.pending=true;
        if(!job.issue&&x.client===item[target].client&&x.createdAt===item[target].createdAt)
          item[target]={...item[target],...x.patch};
      }
    }
  }
  async function compare(d,job,wrap,control){
    control.disabled=true;
    const valid=()=>live()&&d.open&&queue.includes(job)&&job!==running&&job.conflict;
    try{
      const db=await window.SafwatSupabase.client();
      if(!valid())return;
      const {data,error}=await db.rpc('safwat_change_review',{request:job.request});
      if(!valid())return;
      if(error||!Array.isArray(data)||data.length!==job.request.changes.length)throw Error();
      const box=ui.el('section');
      box.append(ui.el('h3','Review conflicting fields'),ui.el('p','Unselected fields keep the database value. Other edits in this request will still be submitted.'));
      const proposal=structuredClone(job.request);
      const fields=[];
      for(const [i,change] of proposal.changes.entries()){
        for(const [k,value] of Object.entries(change.patch)){
          if(data[i][k]===change.before[k])continue;
          const line=ui.el('label'),tick=ui.el('input');tick.type='checkbox';
          line.append(tick,change.id+' · '+k+' · Database: '+(data[i][k]??'—')+' · Use mine: '+(value??'—'));
          box.append(line,ui.el('br'));fields.push({tick,change,k});
        }
        change.before=data[i];
      }
      box.append(ui.button('Apply reviewed choices',()=>{
        if(!valid())return;
        for(const {tick,change,k} of fields)if(!tick.checked){delete change.patch[k];delete change.before[k];}
        proposal.changes=proposal.changes.filter(x=>Object.keys(x.patch).length);
        proposal.token=crypto.randomUUID();
        const next=queue.flatMap(x=>x!==job?[x]:proposal.changes.length?[{request:proposal}]:[]);
        try{persist(next);}catch{box.append(ui.el('p','Unable to retain changes. Clear space first.'));return;}
        queue=next;d.close();paint();ui.refresh();schedule(0);
      }));
      wrap.append(box);
    }catch{if(valid()){wrap.append(ui.el('p','Cannot verify the same record. Check your connection, identity and Client before reopening it.'));control.disabled=false;}}
  }
  function review(){
    if(!live())return;
    const {modal,button,el}=ui,d=modal();
    d.append(el('h2','Save activity'));
    if(!pending()){d.append(el('p','Last confirmed database revision '+confirmed));return;}
    d.append(el('p','Pending changes stay in this tab across refresh. Keep the tab open and signed in until confirmed. Review conflicts before reapplying.'));
    for(const job of queue){
      const wrap=el('section',null,'sr-queue'),changes=job.request.changes;
      wrap.append(el('h3',changes.length+' record'+(changes.length===1?'':'s')),el('p',job.issue||(running===job?'Uploading…':'Waiting to sync')));
      for(const x of changes){
        const info=el('details');info.append(el('summary',x.id||'New '+x.kind));
        for(const [k,v] of Object.entries(x.patch))info.append(el('p',k+' · '+(x.before[k]??'—')+' → '+(v??'—')));
        wrap.append(info);
      }
      if(job!==running){
        if(job.conflict){
          const check=button('Compare latest values',()=>compare(d,job,wrap,check));
          wrap.append(check);
        }else wrap.append(button('Retry',()=>{
          delete job.issue;attempt=0;try{persist(queue);}catch{}d.close();paint();schedule(0);
        }));
        wrap.append(button('Discard local change',()=>{
          if(running===job||!queue.includes(job)||!confirm('Discard this local request? This cannot undo changes already received by the database.'))return;
          queue=queue.filter(x=>x!==job);persist(queue);d.close();paint();schedule();ui.refresh();
        }));
      }
      d.append(wrap);
    }
    d.append(button('Refresh status',review));
  }
  document.addEventListener('click',e=>{
    if(live()&&pending()&&e.target.closest('#wsSignOut,#entSignOut')&&
       !confirm('Signing out will clear this tab’s pending changes. Sign out anyway?')){
      e.preventDefault();e.stopImmediatePropagation();
    }
  },true);
  window.addEventListener('online',()=>schedule(0));
  window.addEventListener('offline',paint);
  window.addEventListener('beforeunload',e=>{
    if(pending()){e.preventDefault();e.returnValue='';}
  });
  window.SafwatChanges={init:api=>{ui=api;},start,reset,enqueue,overlay,review,pending};
})();
