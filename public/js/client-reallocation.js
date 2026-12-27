/* SAFWAT R-01/R-02 reviewed bulk Client correction.
 * Never mutates DB before a server-confirmed, audited CAS transaction.
 * Works only in Supabase workspace, never the Firebase recovery shell.
 */
(function(root){
 'use strict';
 if(root.SafwatSupabaseBridge?.kind!=='supabase-only')return;
 const core=root.SafwatClientCorrectionCore,api=root.SafwatSupabase;
 if(!core||!api)return;
 const $=id=>document.getElementById(id);
 let busy=false,dialog=null,selection=null;
 const text=(tag,value)=>{const e=document.createElement(tag);e.textContent=String(value??'');return e;};
 function notify(message,error){
  const t=root.Toast;
  if(t?.[error?'err':'info'])t[error?'err':'info'](error?'Client correction stopped':'Client correction',message);
  else console[error?'warn':'info'](message);
 }
 function selected(kind){
  if(kind==='visa'){
   return [...document.querySelectorAll('#visaMainTable tbody tr')].filter(tr=>
    !!tr.querySelector('input.visa-row-check:checked')).map(tr=>{
    const id=tr.querySelector('input.visa-row-check')?.dataset.id;
    return {kind:'visa',id};
   }).filter(x=>x.id);
  }
  const seen=new Set();
  return [...document.querySelectorAll('#pipelineMainTable tbody tr')].filter(tr=>
    !!tr.querySelector('input[type="checkbox"]:checked')).map(tr=>{
    const btn=tr.querySelector('button[data-action="edit-case"][data-id]');
    const id=btn?.dataset.id;
    const index=btn?.dataset.caseOrdinal;
    if(!id||seen.has(id))return null;
    seen.add(id);
    return {kind:'case',id,
      originalIndex:typeof index==='string'&&/^[0-9]+$/.test(index)?Number(index):undefined};
   }).filter(Boolean);
 }
 function close(){if(dialog){dialog.close();dialog.remove();dialog=null;}selection=null;}
 function makeDialog(){
  if(dialog)close();
  dialog=document.createElement('dialog');
  dialog.id='safwatClientReallocationDialog';
  dialog.setAttribute('aria-label','Review Client allocation corrections');
  dialog.style.cssText='background:var(--paper-raised,#fff);color:var(--text,#152732);border:1px solid var(--rule,#597c81);border-radius:14px;padding:22px;max-width:min(94vw,760px);width:94vw;max-height:84vh;overflow:auto;box-shadow:0 20px 80px #0008;';
  dialog.addEventListener('close',()=>{dialog?.remove();dialog=null;selection=null;});
  document.body.append(dialog);
  return dialog;
 }
 async function open(kind){
  if(busy)return;
  const chosen=selected(kind);
  if(!chosen.length)return notify('Tick one or more exact records in R-01 or R-02 first.',true);
  if(chosen.length>200)return notify('Maximum 200 selected records including linked partners; use smaller groups.',true);
  busy=true;
  try{
   const [actor,profile,envelope]=await Promise.all([api.currentUser(),api.profile(),api.loadWorkspace()]);
   if(!actor?.id||!actor.email_confirmed_at||!profile||profile.approval_status!=='approved'||
    profile.disabled||profile.client_scopes!==null||!['admin','super_admin'].includes(profile.role))
    throw Error('An approved unrestricted administrator is required for Client reallocations.');
   if(!envelope?.data||!Number.isSafeInteger(Number(envelope.version)))
    throw Error('Unable to verify the latest database revision.');
   const d=makeDialog();selection={kind,chosen,envelope,actorId:actor.id};
   const superAdmin=profile.role==='super_admin';
   const title=text('h2',superAdmin?'Change Client — batch allocation':'Change Client — reviewed batch correction');title.style.marginTop='0';
   d.append(title);
   if(superAdmin)d.append(text('p','Super Administrator: choose the destination and apply. Your verified identity, original and new allocations are recorded automatically in the audit log.'));
   d.append(text('p',chosen.length+' selected '+(kind==='visa'?'Visa':'Recruitment')+
    ' row(s). Linked partner rows will be included automatically if their original Clients match. No other record will be edited.'));
   const line=document.createElement('label');line.textContent='Destination Client (exact existing label)';
   line.style.cssText='display:block;font-weight:600;margin:14px 0;';
   const picker=document.createElement('select');picker.id='safwatClientDestination';
   picker.style.cssText='display:block;width:100%;padding:11px;background:var(--paper-raised,#fff);color:var(--text,#152732);border:1px solid var(--rule,#8a9a9c);border-radius:7px;margin-top:7px;';
   picker.required=true;picker.append(new Option('Select a Client',''));
   const clients=[...new Set([...envelope.data.visaRecords,...envelope.data.recruitmentCases]
     .map(x=>String(x?.client||'').trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b));
   for(const label of clients)picker.append(new Option(label,label));
   line.append(picker);d.append(line);
   const reasonLabel=document.createElement('label');reasonLabel.textContent='Correction reason / internal approval reference';
   reasonLabel.style.cssText='display:block;font-weight:600;margin:14px 0;';
   const reason=document.createElement('textarea');reason.id='safwatClientCorrectionReason';
   reason.required=true;reason.minLength=8;reason.maxLength=500;reason.rows=3;
   reason.placeholder='Example: Client allocation entered incorrectly; approved by [reference].';
   reason.style.cssText='width:100%;display:block;margin-top:7px;padding:10px;background:var(--paper-raised,#fff);color:var(--text,#152732);border:1px solid var(--rule,#8a9a9c);';
   reasonLabel.append(reason);if(!superAdmin)d.append(reasonLabel);
   const dirty=(()=>{try{return !!root.CLAIRE?.status?.().unsavedChanges;}catch{return false;}})();
   const warn=text('p','This is an allocation DATA CORRECTION, not an employee transfer. Deployed processes and unresolved historical links cannot be reassigned here.');
   warn.style.cssText='font-size:13px;color:#ae6020';d.append(warn);
   const result=text('div','Choose a Client to preview the exact affected records.');
   result.id='safwatClientCorrectionPreview';result.setAttribute('role','status');
   result.style.cssText='padding:12px;border:1px solid #8a9a9c;border-radius:8px;margin:12px 0;max-height:220px;overflow:auto;';
   d.append(result);
   const approve=document.createElement('label');approve.style.cssText='display:block;margin:12px 0;font-size:13px';
   const check=document.createElement('input');check.type='checkbox';check.id='safwatClientCorrectionApprove';
   check.checked=superAdmin;
   approve.append(check,document.createTextNode(' I reviewed this destination, linked partners, and correction reason.'));if(!superAdmin)d.append(approve);
   let acknowledgeDraft=null;
   if(dirty){
    const caution=document.createElement('label');caution.style.cssText='display:block;margin:12px 0;color:#ad5a23;font-weight:600;font-size:13px';
    acknowledgeDraft=document.createElement('input');acknowledgeDraft.type='checkbox';
    acknowledgeDraft.id='safwatCorrectionDiscardDraft';
    caution.append(acknowledgeDraft,document.createTextNode(
     ' I understand a previous save remains unconfirmed. This operation uses fresh server records and will discard my unrelated local draft on page refresh; I have copied anything I need to keep.'));
    d.append(caution);
   }
   const footer=document.createElement('div');footer.style.cssText='display:flex;justify-content:flex-end;gap:9px;flex-wrap:wrap;';
   const cancel=text('button','Cancel');cancel.type='button';cancel.onclick=close;
   cancel.style.cssText='background:var(--paper-raised,#fff);color:var(--text,#152732);border:1px solid var(--rule,#8a9a9c);border-radius:7px;padding:10px 15px;';
   const save=text('button',superAdmin?'Apply Client allocation':'Apply reviewed correction');save.type='button';save.id='safwatClientCorrectionSave';
   save.disabled=true;save.style.cssText='background:#006d68;color:#fff;border-radius:7px;padding:10px 15px';
   footer.append(cancel,save);d.append(footer);
   let draft=null;
   const preview=()=>{
    draft=null;save.disabled=true;result.replaceChildren();
    try{
     if(!picker.value)return;
     draft=core.buildPlan(envelope,chosen,picker.value);
     const totals=text('strong',draft.caseCount+' recruitment process(es) + '+draft.visaCount+' visa(s)'+
      (draft.linkedAutoIncluded?' ('+draft.linkedAutoIncluded+' linked records added to safeguard history)':''));
     result.append(totals);
     for(const record of draft.records.slice(0,50)){
      const row=text('div',record.kind.toUpperCase()+' #'+record.rowNo+' / '+record.id+
       ' : '+(record.fromClient||'(Unassigned)')+' → '+draft.newClient);
      row.style.cssText='font-size:12px;padding-top:5px;word-break:break-word';
      result.append(row);
     }
     if(draft.records.length>50)result.append(text('p','… plus '+(draft.records.length-50)+' more exact rows (all protected by server verification).'));
     save.disabled=(!superAdmin&&(!check.checked||reason.value.trim().length<8))||(acknowledgeDraft&&!acknowledgeDraft.checked);
    }catch(err){result.append(text('p','Blocked: '+err.message));}
   };
   picker.onchange=preview;if(!superAdmin){check.onchange=preview;reason.oninput=preview;}
   if(acknowledgeDraft)acknowledgeDraft.onchange=preview;
   save.onclick=async()=>{
    if(busy||!draft||(!superAdmin&&(!check.checked||reason.value.trim().length<8))||(acknowledgeDraft&&!acknowledgeDraft.checked))return;
    busy=true;save.disabled=true;cancel.disabled=true;
    result.append(text('p','Submitting once to Supabase; do not refresh or retry while confirmation is pending.'));
    let attempted=false;
    try{
     const who=await api.currentUser();
     if(who?.id!==selection?.actorId)throw Error('Account changed; reopen this correction.');
     attempted=true;
     const db=await api.client();
     const controller=new AbortController();
     const timeout=setTimeout(()=>controller.abort(),35000);
     let reply;
     try{
      let rpc=db.rpc('safwat_reallocate_clients',{
       p_expected_revision:draft.version,
       p_records:draft.records,
       p_new_client:draft.newClient,
       p_reason:superAdmin?null:reason.value.trim()
      });
      if(typeof rpc.abortSignal==='function')rpc=rpc.abortSignal(controller.signal);
      reply=await rpc;
      if(controller.signal.aborted)throw Error('Save response timed out; the server may have committed.');
     }finally{clearTimeout(timeout);}
     if(reply.error)throw Error(reply.error.message);
     if(reply.data?.confirmed!==true||reply.data.changed!==draft.records.length||
       Number(reply.data.revision)!==draft.version+1)
      throw Error('Database confirmation did not match the reviewed records. Check cloud revision.');
     result.replaceChildren(text('strong','Confirmed: '+reply.data.changed+' exact Client records updated atomically. Refreshing from cloud…'));
     notify(reply.data.changed+' Client allocations saved with an audited administrator record.');
     // Never reuse stale/dirty in-memory records; pull the revision-confirmed
     // new workspace by reloading the authenticated app.
     root.setTimeout(()=>root.location.reload(),650);
    }catch(err){
     result.append(text('p',(attempted?'Not confirmed. Do NOT click again before checking the cloud revision. ':'Not saved. ')+err.message));
     cancel.disabled=false;
    }finally{busy=false;}
   };
   d.showModal();
  }catch(err){notify(err.message,true);}
  finally{busy=false;}
 }
 function ensureButtons(){
  const add=(anchor,id,kind)=>{
   if(!anchor||$(id))return;
   const btn=text('button','Change Client (selected)');btn.id=id;btn.type='button';
   btn.className='small secondary';btn.title='Reviewed atomic Client correction for selected rows';
   btn.style.cssText='margin:5px;padding:8px 12px;border:1px solid #00837b;border-radius:6px;';
   btn.addEventListener('click',()=>open(kind));
   anchor.insertAdjacentElement('afterend',btn);
  };
  add($('visaBulkEditBtn'),'safwatVisaClientCorrection','visa');
  add($('entPipeSearch'),'safwatCaseClientCorrection','case');
 }
 document.addEventListener('click',e=>{
  const btn=e.target?.closest?.('button');if(!btn)return;
  const id=btn.id,kind=id==='v23_saveBtn'?'visa':id==='pbe_apply'?'case':null;
  if(!kind||!$(kind==='visa'?'v23_useClient':'pbe_use_client')?.checked)return;
  e.preventDefault();e.stopImmediatePropagation();
  const box=kind==='visa'?'v23_':'pbe_';
  const checked=[...document.querySelectorAll(kind==='visa'?'[id^="v23_use"]':'[id^="pbe_use_"]')]
   .filter(x=>x.type==='checkbox'&&x.checked);
  if(checked.length!==1){
   return notify('Use Client reassignment separately from other field changes. Other fields can still be bulk-edited afterward.',true);
  }
  const target=$(kind==='visa'?'v23_client':'pbe_client')?.value?.trim();
  // Close old form only after selection retained in table; our wizard will
  // fetch a fresh server snapshot. No dirty local record is ever mutated.
  if(kind==='visa')root.closeModal?.();else $('pipeBulkOverlay')?.classList.remove('open');
  open(kind).then(()=>{if(target&&$('safwatClientDestination')){
   const picker=$('safwatClientDestination');if([...picker.options].some(o=>o.value===target)){
    picker.value=target;picker.dispatchEvent(new Event('change'));
   }
  }});
 },true);
 const observer=new MutationObserver(ensureButtons);
 observer.observe(document.body,{childList:true,subtree:true});
 ensureButtons();
 root.SafwatClientReallocation=Object.freeze({open});
})(window);
