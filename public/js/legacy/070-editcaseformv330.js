
(function EditCaseFormV330(){
  'use strict';
  const V='3.3.0';
  const $=(id)=>document.getElementById(id);
  const esc=(s)=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
  const upc=(s)=>String(s==null?'':s).toUpperCase().replace(/\s+/g,' ').trim();
  const num=(x)=>{const n=parseFloat(String(x).replace(/[^0-9.\-]/g,''));return isNaN(n)?0:n;};
  const nowIso=()=>new Date().toISOString();
  const log=(...a)=>console.log('%c[v3.3.0]','color:#2F5A3B;font-weight:bold',...a);
  const Toast=()=>window.Toast||{ok:console.log,warn:console.warn,err:console.error,info:console.info};

  const RECRUITMENT_TYPES=[{value:'LOCAL_TRANSFER',label:'Local Transfer',overseas:false},{value:'OVERSEAS_ENDORSED',label:'Overseas – Endorsed',overseas:true},{value:'OVERSEAS_SOURCED',label:'Overseas – Sourced',overseas:true}];
  const isOverseas=(v)=>{const t=RECRUITMENT_TYPES.find(x=>x.value===v);return t?t.overseas:false;};
  const isLocal=(v)=>v==='LOCAL_TRANSFER';
  const STAGES=['PENDING OFFER LETTER','OFFER SIGNING','FOR MEDICAL APPOINTMENT','MEDICAL ON PROGRESS','FOR SKILLS VERIFICATION APPOINTMENT','SVP/QVP ON PROGRESS','FOR BIOMETRICS APPOINTMENT','Biometrics in Progress and Consular Submission','Visa Issued','DEPLOYED','ON HOLD','WITHDRAWN/BACKOUT','UNFIT','REJECTED','CANCELLED','AWOL','TERMINATED','END OF SERVICE'];

  const PIPELINE_DATES=[
    ['requestDate','Request Date'],['selectionDate','Selection Date'],
    ['dateOfferSent','Offer Sent'],['dateOfferSigned','Offer Signed'],
    ['dateMedicalOutset','Medical Date'],['dateMedicalResult','Medical Result'],
    ['dateSvpOutset','SVP/QVP Outset'],['dateSvpResult','SVP/QVP Result'],
    ['dateBioOutset','Biometrics Outset'],['dateBioResult','Biometrics Result'],
    ['dateArrivalKsa','Arrival in KSA'],['dateArrivedAccommodation','Arrived in Accommodation']
  ];
  const SAL_FIELDS=[['basicSalary','Basic'],['foodAllowance','Food'],['housingAllowance','Housing'],['transportationAllowance','Transport'],['specialAllowance','Special']];
  const EXTRA_DATES=[['confirmedFlightDate','Deployment Date'],['dateVisaIssued','Visa Issued (Recruitment Milestone)']];
  const STATUS_FIELDS=[['policeClearanceStatus','Police Clearance'],['tasheerStatus','Tasheer'],['mofaStatus','MOFA Status (Recruitment)'],['trainingFingerStatus','Biometrics'],['medicalStatus','Medical Status']];
  function statusChoices(current){
    const values=['Pending','Ongoing','Processing','Completed'];
    if(current&&!values.includes(current))values.push(current);
    return [{value:'',label:'Not recorded'}].concat(values);
  }

  function medicalChoices(current){
    // A medical assessment may only be explicitly recorded. Do not infer it
    // from completion dates or a later recruitment stage.
    const choices=['Completed','Reiterate','Unfit'];
    if(current&&!choices.includes(current))choices.push(current);
    return [{value:'',label:'Not recorded'}].concat(choices);
  }

  /* Stage choices: the v3.3.0 list, then the application's seed and custom
     stages, then the record's exact stored value. A record opened for editing
     must never lose or silently swap a stage that is missing from STAGES. */
  function stageOptions(current){
    const out=[]; const seen=new Set(); const add=(s)=>{ const v=String(s==null?'':s); if(!v.trim()||seen.has(upc(v))) return; seen.add(upc(v)); out.push(v); };
    STAGES.forEach(add);
    try{ if(typeof getStageOptions==='function') getStageOptions(window.DB, null).forEach(add); }catch(e){}
    ((window.DB&&Array.isArray(window.DB.customStages))?window.DB.customStages:[]).forEach(add);
    const cur=String(current==null?'':current);
    if(cur.trim()&&!out.includes(cur)){ const i=out.findIndex(v=>upc(v)===upc(cur)); if(i>=0) out[i]=cur; else out.push(cur); }
    if(!cur.trim()) out.unshift({value:cur,label:'Unspecified — keep current stage'});
    return out;
  }

  /* ===== datalists ===== */
  function uniq(arr){ return [...new Set(arr.filter(Boolean).map(x=>String(x).trim()))].sort((a,b)=>a.localeCompare(b)); }
  function optionsHtml(id, items){ return '<datalist id="'+id+'">'+items.map(v=>'<option value="'+esc(v)+'">').join('')+'</datalist>'; }
  function dataListsHtml(){
    // Legacy imports and sparse Realtime Database arrays may contain null
    // slots. R-05 deliberately ignores them; the shared editor must do so
    // too, or a single unrelated slot aborts every Edit Applicant click.
    const rows=(window.DB&&window.DB.recruitmentCases)||[];
    const inventory=(window.DB&&window.DB.visaRecords)||[];
    const cases=(Array.isArray(rows)?rows:[]).filter(c=>c&&typeof c==='object');
    const visas=(Array.isArray(inventory)?inventory:[]).filter(v=>v&&typeof v==='object');
    const clients=uniq(cases.map(c=>c.client).concat(visas.map(v=>v.client)));
    const positions=uniq(cases.map(c=>c.position));
    const nats=uniq(cases.map(c=>c.nationality).concat(visas.map(v=>v.nationality)));
    const agencies=uniq(cases.map(c=>c.agency).concat(visas.map(v=>v.registeredAgencyName)));
    const cats=uniq(visas.map(v=>v.visaCategory).concat(cases.map(c=>c.visaCategory)));
    return optionsHtml('rc_clients',clients)+optionsHtml('rc_positions',positions)+optionsHtml('rc_nats',nats)+optionsHtml('rc_agencies',agencies)+optionsHtml('rc_cats',cats);
  }

  /* ===== field builders ===== */
  function field(label, id, opts){ opts=opts||{}; const list=opts.list?(' list="'+opts.list+'"'):''; const ro=opts.readonly?' readonly':''; const ph=opts.ph?(' placeholder="'+esc(opts.ph)+'"'):''; const req=opts.req?' <span class="req">*</span>':''; const type=opts.type||'text'; return '<div class="rc-field'+(opts.sal?' rc-sal-suffix':'')+'"><label>'+esc(label)+req+'</label><input id="'+id+'" type="'+type+'"'+list+ro+ph+'></div>'; }
  function selectField(label, id, options, selValue){ return '<div class="rc-field"><label>'+esc(label)+'</label><select id="'+id+'">'+options.map(o=>{ const val=(typeof o==='object')?o.value:o; const lab=(typeof o==='object')?o.label:o; return '<option value="'+esc(val)+'"'+(upc(val)===upc(selValue||'')?' selected':'')+'>'+esc(lab)+'</option>'; }).join('')+'</select></div>'; }
  function dateField(id, label){ return '<div class="rc-field"><label>'+esc(label)+'</label><input id="'+id+'" type="date"></div>'; }

  /* ===== render form ===== */
  let EDITOR=null;
  let epoch=0, requestSequence=0, checkingContext=false;
  const contexts=new WeakMap(), pending=new Set(), pendingById=new Map();
  const CLOUD_PATH='safwat/databases/main';
  function access(){
    try{
      const user=window.firebase&&window.firebase.auth&&window.firebase.auth().currentUser;
      const profile=window.EntRbac&&window.EntRbac.myRecord;
      if(!document.body.classList.contains('ent-authenticated')||!user||!user.uid||!user.emailVerified||user.isAnonymous||!profile||profile.disabled||!['editor','admin'].includes(profile.role)) return null;
      if(profile.uid&&profile.uid!==user.uid) return null;
      return {uid:user.uid,user,profile,role:profile.role};
    }catch(e){ return null; }
  }
  function sameAccess(a,b){
    // A regularly refreshed, verified Supabase profile is not a different
    // actor just because its JavaScript object identity changed.
    // Real role, scope, verification and account changes still invalidate.
    const scope=p=>JSON.stringify(p?.clientScopes??p?.client_scopes??null);
    return a===b||!!(a&&b&&a.uid===b.uid&&a.role===b.role&&
      a.user?.emailVerified===b.user?.emailVerified&&
      a.profile?.verifiedRole===b.profile?.verifiedRole&&
      a.profile?.disabled===b.profile?.disabled&&scope(a.profile)===scope(b.profile));
  }
  function databaseScope(){
    try{ return [!!window._entCloudMode,window.DB_FILE_HANDLE,window.EntSync&&window.EntSync.dbRef&&String(window.EntSync.dbRef)]; }
    catch(e){ return [!!window._entCloudMode,window.DB_FILE_HANDLE,null]; }
  }
  function sameScope(a,b){ return a.every((value,i)=>value===b[i]); }
  let observedAccess=access(), observedDb=window.DB, observedScope=databaseScope();
  // A successful realtime echo may replace DB. Only an advancing, registered
  // revision of the same submitted snapshot can retain this presentation epoch.
  function ownSaveEcho(from,to){
    const persistence=window.SafwatPersistence;
    if(!from||!to||!persistence) return false;
    const version=persistence.versionFor(to,CLOUD_PATH);
    if(!Number.isInteger(version)) return false;
    for(const operation of pending){
      if(operation.db!==from||operation.epoch!==epoch||!Number.isInteger(operation.version)||version<=operation.version) continue;
      const written=persistence.versionFor(from,CLOUD_PATH);
      if(version!==operation.version+1&&version!==written) continue;
      if(persistence.signature(from)===persistence.signature(to)) return true;
    }
    return false;
  }
  function rebaseSupabaseEditor(oldDb,newDb){
    if(!window.SafwatSupabaseBridge||!EDITOR||!oldDb||!newDb||
      !Array.isArray(oldDb.recruitmentCases)||!Array.isArray(newDb.recruitmentCases))return false;
    const oldRec=EDITOR.rec,index=oldDb.recruitmentCases.indexOf(oldRec);
    if(index<0)return false;
    const latest=newDb.recruitmentCases[index];
    // A cloud refresh may reorder the same client's cases. Use the permanent
    // process identity instead of relying on array index or object instance.
    const matches=newDb.recruitmentCases.filter(row=>row && row.id===oldRec.id &&
      row.client===oldRec.client &&
      String(row.candidateProfileId||'')===String(oldRec.candidateProfileId||''));
    const resolved=matches.length===1?matches[0]:null;
    if(!resolved)return false;
    const authoritative=resolved;
    if(JSON.stringify(authoritative)!==JSON.stringify(oldRec)){
      // Preserve the onscreen draft, but refuse to submit stale record data.
      EDITOR.stale=true;
      saveState(true,'This applicant changed in the cloud. Copy your draft and reopen the latest record before saving.');
    }
    EDITOR.rec=authoritative;
    return true;
  }
  function invalidateContext(reason){
    epoch++; pendingById.clear(); pending.clear(); close();
    document.dispatchEvent(new CustomEvent('safwat:case-context-reset',{detail:{reason}}));
  }
  const contextObserver=new MutationObserver(records=>syncContext(records));
  function syncContext(records){
    if(checkingContext) return;
    checkingContext=true;
    try{
      records=(records||[]).concat(contextObserver.takeRecords());
      const authority=access(), db=window.DB, scope=databaseScope();
      // Looking at old class values also catches sign-out/sign-in within one
      // task, before a MutationObserver would otherwise see the access loss.
      const lostAccess=records.some(record=>record.target===document.body&&record.type==='attributes'&&!String(record.oldValue||'').split(/\s+/).includes('ent-authenticated'));
      const accessChanged=!sameAccess(observedAccess,authority);
      const scopeChanged=!sameScope(observedScope,scope);
      const replaced=db!==observedDb;
      const echo=replaced&&ownSaveEcho(observedDb,db);
      const rebased=replaced&&!lostAccess&&!accessChanged&&!scopeChanged&&!echo&&
        rebaseSupabaseEditor(observedDb,db);
      // A transient cloud refresh must not dismiss an open unsaved draft.
      // Keep the editor visible but disable saving if its identity cannot
      // be verified in the new snapshot. Actual sign-out/scope loss closes it.
      const protectedDraft=!!window.SafwatSupabaseBridge&&!!EDITOR&&replaced&&
        !lostAccess&&!accessChanged&&!scopeChanged&&!echo&&!rebased;
      // A verified write can replace the in-memory cloud snapshot BEFORE the
      // original write promise resolves. Preserve this save's presentation
      // context until its actual CAS acknowledgement. Do NOT preserve it
      // across sign-out, role changes or a different database scope.
      const awaitingOwnAck=replaced&&!lostAccess&&!accessChanged&&!scopeChanged&&
        [...pending].some(operation=>{
          if(operation.epoch!==epoch||!Array.isArray(db?.recruitmentCases))return false;
          const matches=db.recruitmentCases.filter(row=>row&&
            row.id===operation.id&&row.client===operation.sourceClient&&
            String(row.candidateProfileId||'')===operation.sourceCandidateProfile);
          // A real cloud echo has the *submitted* process row. An arbitrary
          // local DB replacement, even with identical IDs, is never an echo.
          return matches.length===1&&JSON.stringify(matches[0])===operation.submittedRecord;
        });
      if(protectedDraft){
        EDITOR.stale=true;
        saveState(true,'The cloud replaced this applicant while you were editing. Your draft remains visible; copy it and reopen to save safely.');
      }
      observedAccess=authority; observedDb=db; observedScope=scope;
      if(lostAccess||accessChanged||scopeChanged||(replaced&&!echo&&!rebased&&!protectedDraft&&!awaitingOwnAck))
        invalidateContext(lostAccess||accessChanged?'access':'database');
    }finally{ checkingContext=false; }
  }
  function captureContext(){
    syncContext();
    if(!observedAccess||!observedDb) return null;
    const token=Object.freeze({}); contexts.set(token,epoch); return token;
  }
  function isContextCurrent(token){ syncContext(); return !!token&&!!observedAccess&&!!observedDb&&contexts.get(token)===epoch; }
  window.SafwatCaseEditor=Object.freeze({captureContext,isContextCurrent});
  contextObserver.observe(document.body,{attributes:true,attributeFilter:['class'],attributeOldValue:true});
  if($('entRolePill')) contextObserver.observe($('entRolePill'),{childList:true,subtree:true,characterData:true});
  setInterval(syncContext,250);
  function stageValue(rec){ return rec.stage==null?'':String(rec.stage); }
  function draftSignature(){ return JSON.stringify([...$('rcBody').querySelectorAll('input,select')].map(el=>[el.id,el.value])); }
  function saveState(busy,message){
    const button=$('rc_save'); if(!button) return;
    button.disabled=busy; button.textContent=busy?'Saving…':'Save';
    if(busy) button.setAttribute('aria-busy','true'); else button.removeAttribute('aria-busy');
    $('rc_saveStatus').textContent=message||'';
  }

  function buildForm(rec){
    return dataListsHtml()+
      /* CANDIDATE PROFILE */
      '<div class="rc-sec"><h3>Candidate Profile</h3><div class="rc-grid">'+
        field('Name','rc_name',{req:true})+
        field('Nationality','rc_nationality',{list:'rc_nats'})+
        field('Passport #','rc_passport')+
        field('Position','rc_position',{list:'rc_positions'})+
        field('Email','rc_email',{type:'email'})+
        field('Phone #','rc_phone')+
      '</div></div>'+
      '<div class="rc-sec"><h3>Passport and Personal Dates</h3><div class="rc-grid">'+
        dateField('rc_birthDate','Birth Date')+dateField('rc_passportIssueDate','Passport Issue Date')+dateField('rc_passportExpiryDate','Passport Expiry Date')+
      '</div></div>'+
      /* STATUS & CLASSIFICATION */
      '<div class="rc-sec"><h3>Status &amp; Classification</h3><div class="rc-grid">'+
        field('Client','rc_client',{list:'rc_clients'})+
        (rec.id&&window.SafwatSupabaseBridge?.kind==='supabase-only'?'<p class="hint">Changing the Client of an existing process needs a separate reviewed correction. Ordinary Edit saves other candidate fields only.</p>':'')+
        selectField('Status (Stage)','rc_stage', stageOptions(rec.stage), stageValue(rec))+
        selectField('Recruitment Type','rc_type', RECRUITMENT_TYPES, rec.recruitmentType||'LOCAL_TRANSFER')+
        field('Position','rc_position2',{list:'rc_positions'})+
      '</div></div>'+
      /* OVERSEAS DETAILS (conditional) */
      '<div class="rc-sec" id="rc_overseasSec"><h3>Overseas Details</h3><div class="rc-grid">'+
        field('Visa Category','rc_visaCategory',{list:'rc_cats'})+
        field('Agency','rc_agency',{list:'rc_agencies'})+
      '</div></div>'+
      /* LOCAL TRANSFER DETAILS (conditional) */
      '<div class="rc-sec" id="rc_localSec"><h3>Local Transfer Details</h3><div class="rc-grid">'+
        field('Iqama #','rc_iqama')+
        field('IBAN #','rc_iban')+
      '</div></div>'+
      /* PIPELINE */
      '<div class="rc-sec"><h3>Pipeline</h3><div class="rc-grid">'+
        PIPELINE_DATES.map(([id,label])=>dateField('rc_'+id, label)).join('')+
      '</div></div>'+
      '<div class="rc-sec"><h3>Medical, Documentation and Mobilization</h3><div class="rc-grid">'+
        STATUS_FIELDS.map(([id,label])=>selectField(label,'rc_'+id,
          id==='medicalStatus'?medicalChoices(rec[id]):statusChoices(rec[id]),rec[id])).join('')+
        EXTRA_DATES.map(([id,label])=>dateField('rc_'+id,label)).join('')+
      '</div></div>'+
      '<div class="rc-sec"><h3>Internal Remarks</h3><div class="rc-grid">'+
        '<div class="rc-field"><label for="rc_notes">Candidate remarks</label><textarea id="rc_notes" rows="4">'+esc(rec.notes||'')+'</textarea></div>'+
      '</div></div>'+
      /* SALARY */
      '<div class="rc-sec"><h3>Salary (SAR)</h3><div class="rc-grid tri">'+
        SAL_FIELDS.map(([id,label])=>field(label,'rc_'+id,{type:'number',sal:true,ph:'0'})).join('')+
        '<div class="rc-field rc-sal-suffix"><label>Total (auto)</label><input id="rc_totalSalary" type="text" readonly></div>'+
      '</div></div>'+
      /* ACTIONS */
      '<div class="rc-actions"><p class="rc-save-status" id="rc_saveStatus" role="status" aria-live="polite"></p><button type="button" class="secondary" id="rc_cancel">Cancel</button><button type="button" class="primary" id="rc_save">Save</button></div>';
  }

  /* dd/mm/yyyy or ISO → yyyy-mm-dd for <input type=date>; leave unknown as-is (empty) */
  function toDateInput(v){ if(!v) return ''; const s=String(v).trim();
    let m=/^(\d{4})[-/](\d{2})[-/](\d{2})$/.exec(s); if(m) return m[1]+'-'+m[2]+'-'+m[3];
    m=/^(\d{2})\/(\d{2})\/(\d{4})$/.exec(s); if(m) return m[3]+'-'+m[2]+'-'+m[1];
    return __claireIsoDate(s)||'';   /* v6.1.0 tz-safe */
  }
  function fromDateInput(v){ return v||''; }   /* store ISO yyyy-mm-dd (dates are unambiguous Gregorian here) */

  function fillForm(rec){
    $('rc_name').value=rec.name||'';
    $('rc_nationality').value=rec.nationality||'';
    $('rc_passport').value=rec.passport||'';
    $('rc_position').value=rec.position||'';
    $('rc_position2').value=rec.position||'';
    $('rc_email').value=rec.email||'';
    $('rc_phone').value=rec.phone||rec.phoneNumber||'';
    $('rc_client').value=rec.client||'';
    $('rc_stage').value=stageValue(rec);
    $('rc_type').value=rec.recruitmentType||'LOCAL_TRANSFER';
    $('rc_visaCategory').value=rec.visaCategory||'';
    $('rc_agency').value=rec.agency||'';
    $('rc_iqama').value=rec.iqama||'';
    $('rc_iban').value=rec.iban||rec.ibanNumber||'';
    $('rc_birthDate').value=toDateInput(rec.birthDate||rec.dateOfBirth);
    $('rc_passportIssueDate').value=toDateInput(rec.passportIssueDate||rec.passportDateOfIssue);
    $('rc_passportExpiryDate').value=toDateInput(rec.passportExpiryDate||rec.passportExpirationDate);
    STATUS_FIELDS.forEach(([id])=>{ $('rc_'+id).value=rec[id]||''; });
    EXTRA_DATES.forEach(([id])=>{ $('rc_'+id).value=toDateInput(rec[id]); });
    $('rc_notes').value=rec.notes||'';
    // Historical records may contain only medicalFitDate. Show that value as
    // Medical Result without duplicating it in storage merely by opening/editing.
    PIPELINE_DATES.forEach(([id])=>{
      const el=$('rc_'+id);
      if(!el)return;
      const legacyResult=id==='dateMedicalResult' &&
        !Object.prototype.hasOwnProperty.call(rec,'dateMedicalResult');
      el.value=toDateInput(legacyResult?rec.medicalFitDate:rec[id]);
    });
    SAL_FIELDS.forEach(([id])=>{ const el=$('rc_'+id); if(el) el.value=(rec[id]!=null&&rec[id]!=='')?rec[id]:''; });
    recomputeTotal();
    applyConditional();
    /* keep the two Position fields in sync */
    const p1=$('rc_position'), p2=$('rc_position2'); const sync=(a,b)=>a.addEventListener('input',()=>{b.value=a.value;}); sync(p1,p2); sync(p2,p1);
  }

  function recomputeTotal(){ let s=0; SAL_FIELDS.forEach(([id])=>{ s+=num($('rc_'+id)?.value); }); const t=$('rc_totalSalary'); if(t) t.value=s?s.toLocaleString():'0'; }
  function applyConditional(){ const t=$('rc_type')?$('rc_type').value:''; const ov=isOverseas(t); const loc=isLocal(t); const os=$('rc_overseasSec'), ls=$('rc_localSec'); if(os) os.classList.toggle('hidden', !ov); if(ls) ls.classList.toggle('hidden', !loc); }

  function wire(){
    $('rc_type').addEventListener('change', applyConditional);
    SAL_FIELDS.forEach(([id])=>{ const el=$('rc_'+id); if(el) el.addEventListener('input', recomputeTotal); });
    $('rc_cancel').addEventListener('click', close);
    $('rc_save').addEventListener('click', save);
  }

  function open(recOrId){
    if(!window.DB||!Array.isArray(window.DB.recruitmentCases)){
      Toast().err('Database not open','Load the shared database before editing.');return false;
    }
    const context=captureContext();
    if(!context){
      Toast().warn('Editing unavailable','An approved editor or administrator session is required. If the workspace shows a save conflict, resolve the cloud revision before editing.');return false;
    }
    const isObject=!!recOrId&&typeof recOrId==='object';
    const requestedId=isObject?recOrId.id:recOrId;
    if(isObject&&!requestedId){
      Toast().warn('Applicant reference missing','Refresh the client records before editing.');return false;
    }
    const records=window.DB.recruitmentCases.filter(row=>row&&typeof row==='object');
    let rec=null;
    if(isObject){
      // R-05 passes the selected source object, not just an ID. Imported
      // datasets may reuse IDs across clients; do not edit another client's
      // first matching record.
      if(records.includes(recOrId)) rec=recOrId;
      else{
        const matches=records.filter(row=>row.id===requestedId&&row.client===recOrId.client);
        if(matches.length===1)rec=matches[0];
      }
    }else if(requestedId){
      const matches=records.filter(row=>row.id===requestedId);
      if(matches.length===1)rec=matches[0];
      else if(matches.length>1){
        Toast().warn('Ambiguous applicant reference','Multiple records share this ID. Open the applicant from its client project.');return false;
      }
    }
    if((requestedId||isObject)&&!rec){
      Toast().err('Candidate unavailable','The selected record is missing or ambiguous. Refresh records and retry.');return false;
    }
    if(!rec)rec={id:null,recruitmentType:'LOCAL_TRANSFER',stage:'PENDING OFFER LETTER',requestDate:new Date().toISOString().slice(0,10)};
    EDITOR={rec,context,stage:stageValue(rec),request:null,waitingFor:pendingById.get(rec.id)||null};
    try{
      $('rcIdTag').textContent=rec.id?('· '+rec.id):'· NEW';
      $('rcBody').innerHTML=buildForm(rec);
      fillForm(rec);wire();
      if(EDITOR.waitingFor)saveState(true,'A previous save for this candidate is still pending. Your current entries have not been submitted.');
      $('rcOverlay').classList.add('open');
      log('Opened editor for '+(rec.id||'NEW'));
      return true;
    }catch(error){
      console.error('[SafwatCaseEditor] Applicant form failed to initialize',error);
      close();
      Toast().err('Applicant form unavailable','Unable to load this record for editing. Refresh records or open R-02.');
      return false;
    }
  }
  function close(){
    EDITOR=null;
    $('rcOverlay').classList.remove('open'); $('rcBody').replaceChildren(); $('rcIdTag').textContent='';
  }

  function save(){
    const editor=EDITOR;
    if(!editor||!isContextCurrent(editor.context)) return;
    if(editor.stale){ Toast().warn('Applicant changed in the cloud','Copy your draft, close and reopen to review the latest record.'); return; }
    if(editor.request||pendingById.has(editor.rec.id)) return;
    const name=($('rc_name').value||'').trim();
    if(!name){ Toast().err('Name is required'); $('rc_name').focus(); return; }
    // The opened source record is authoritative. A global ID-only lookup
    // could edit another client's applicant if imported IDs are duplicated.
    const rec=editor.rec.id?(window.DB.recruitmentCases||[]).find(row=>row===editor.rec):editor.rec;
    if(!rec){ Toast().err('Candidate unavailable','The record is no longer in this database.'); return; }
    editor.rec=rec;
    const isNew=!rec.id;
    rec.name=name;
    rec.nationality=($('rc_nationality').value||'').trim().toUpperCase();
    rec.passport=($('rc_passport').value||'').trim().toUpperCase();
    rec.position=($('rc_position').value||'').trim().toUpperCase();
    rec.email=($('rc_email').value||'').trim();
    rec.phone=($('rc_phone').value||'').trim();
    // Existing recruitment Client identity is immutable in the shared CAS
    // backend even after an unlink. Never make an ordinary Edit appear to save
    // a forbidden client transfer. A separate reviewed correction RPC is needed.
    const requestedClient=($('rc_client').value||'').trim();
    if(!isNew && window.SafwatSupabaseBridge?.kind==='supabase-only' && requestedClient!==String(rec.client||'')){
      saveState(false,'Client change was not submitted. Use the reviewed Change Client process; editing other fields does not transfer a recruitment case.');
      Toast().warn('Client change requires review','This existing recruitment case cannot be moved through ordinary Edit. The current candidate and visa records were not submitted.');
      $('rc_client').focus();
      return;
    }
    rec.client=requestedClient;
    const stage=$('rc_stage');
    // An untouched blank/null/missing stage remains blank/null/missing. Only
    // an explicit, available selection changes the stored stage.
    if(stage.selectedIndex>=0&&stage.value!==editor.stage) rec.stage=stage.value;
    editor.stage=stageValue(rec);
    rec.recruitmentType=$('rc_type').value;
    /* conditional fields — only persist the relevant set, clear the other */
    if(isOverseas(rec.recruitmentType)){ rec.visaCategory=($('rc_visaCategory').value||'').trim().toUpperCase(); rec.agency=($('rc_agency').value||'').trim(); rec.iqama=''; rec.iban=''; }
    else if(isLocal(rec.recruitmentType)){ rec.iqama=($('rc_iqama').value||'').trim(); rec.iban=($('rc_iban').value||'').trim(); rec.visaCategory=''; rec.agency=''; }
    /* dates */
    PIPELINE_DATES.forEach(([id])=>{
      const value=fromDateInput($('rc_'+id).value)||null;
      // Unchanged legacy-only values remain in their original field. An
      // explicit changed or cleared Medical Result writes the canonical key.
      if(id==='dateMedicalResult' &&
          !Object.prototype.hasOwnProperty.call(rec,id) &&
          value && value===toDateInput(rec.medicalFitDate))return;
      rec[id]=value;
    });
    /* Only persist optional values that already exist or were explicitly entered. */
    for(const [key,aliases] of [['birthDate',['dateOfBirth']],['passportIssueDate',['passportDateOfIssue']],['passportExpiryDate',['passportExpirationDate']]]){
      const val=fromDateInput($('rc_'+key).value)||null;
      const target=Object.prototype.hasOwnProperty.call(rec,key)?key:(aliases.find(alias=>Object.prototype.hasOwnProperty.call(rec,alias))||key);
      if(val!==null||Object.prototype.hasOwnProperty.call(rec,target))rec[target]=val;
    }
    for(const [key] of EXTRA_DATES){const val=fromDateInput($('rc_'+key).value)||null;if(val!==null||Object.prototype.hasOwnProperty.call(rec,key))rec[key]=val;}
    for(const [key] of STATUS_FIELDS){const val=$('rc_'+key).value;if(val||Object.prototype.hasOwnProperty.call(rec,key))rec[key]=val;}
    const notes=$('rc_notes').value.trim();if(notes||Object.prototype.hasOwnProperty.call(rec,'notes'))rec.notes=notes;
    /* salary */
    SAL_FIELDS.forEach(([id])=>{ rec[id]=num($('rc_'+id).value); });
    rec.totalSalary=SAL_FIELDS.reduce((s,[id])=>s+num(rec[id]),0);
    rec.updatedAt=nowIso();

    if(isNew){
      rec.id=genCaseId(); rec.createdAt=nowIso();
      window.DB.recruitmentCases=window.DB.recruitmentCases||[]; window.DB.recruitmentCases.push(rec);
    }
    if(typeof window.makeIdCounter==='function'&&window.DB){ try{ window.DB_ID_COUNTER=window.makeIdCounter(window.DB); }catch{} }
    const operation={id:rec.id,isNew,editor,context:editor.context,epoch,db:window.DB,sourceClient:rec.client,sourceCandidateProfile:String(rec.candidateProfileId||''),submittedRecord:JSON.stringify(rec),version:window.SafwatPersistence?.versionFor(window.DB,CLOUD_PATH),requestId:++requestSequence,draft:draftSignature()};
    const label=rec.name+' · '+rec.id;
    pending.add(operation); pendingById.set(rec.id,operation); editor.request=operation;
    saveState(true,'Saving to the shared database…');
    const report=(outcome,message)=>document.dispatchEvent(new CustomEvent('safwat:case-save',{detail:{id:operation.id,isNew,outcome,message:message||'',context:operation.context,requestId:operation.requestId}}));
    report('pending');
    let write;
    try{ if(typeof window.dbSave!=='function') throw new Error('Saving is unavailable, so the change was not written.'); write=window.dbSave(); }
    catch(e){ write=Promise.reject(e); }
    if(window.refreshPipelineView){ try{ window.refreshPipelineView(); }catch{} }
    if(window.Audit&&window.Audit.push){ try{ window.Audit.push(isNew?'create':'update','recruitmentCase',rec.id,null,'Edited via case form'); }catch{} }
    /* The editor stays open until the existing revision-checked coordinator
       answers. Success closes it; a refusal or conflict keeps the entered
       values on screen and in the local database for recovery. */
    const mine=()=>EDITOR===editor&&editor.request===operation&&$('rcOverlay').classList.contains('open');
    const release=()=>{
      pending.delete(operation);
      if(pendingById.get(operation.id)===operation) pendingById.delete(operation.id);
      if(editor.request===operation) editor.request=null;
    };
    const settle=(message,success)=>{
      const ownsForm=mine(), unchanged=ownsForm&&draftSignature()===operation.draft;
      release();
      if(ownsForm){
        saveState(false,success&&!unchanged?'Earlier changes were saved. Your current entries have not been saved yet.':message);
        if(success&&unchanged) close();
      }else if(EDITOR&&EDITOR.waitingFor===operation){
        EDITOR.waitingFor=null;
        saveState(false,success?'The previous save completed. Your current entries have not been submitted.':message);
      }
    };
    Promise.resolve(write).then(result=>{
      if(!isContextCurrent(operation.context)){ release(); return; }
      if(result!==true){
        const message=result===false?'Not saved yet. Your entries remain here; check the save status before retrying.':'Save was not confirmed. Your entries remain here; check the save status before retrying.';
        if(mine()) Toast().warn(result===false?'Not saved yet':'Not saved',label+' — '+message);
        report(result===false?'retrying':'failed',message); settle(message,false);
      }else{
        if(mine()&&draftSignature()===operation.draft) Toast().ok('Saved',label);
        report('saved'); log('Saved '+operation.id+(isNew?' (new)':'')); settle('',true);
      }
    },err=>{
      if(!isContextCurrent(operation.context)){ release(); return; }
      const conflict=err&&err.code==='SAVE_CONFLICT', msg=(err&&err.message)||'The write did not complete.';
      if(mine()) Toast().err(conflict?'Save stopped':'Not saved',label+' — '+msg);
      report(conflict?'conflict':'failed',msg); log('save err '+msg);
      settle((conflict?'Save stopped: ':'Not saved: ')+msg+' Your entries are still in this form.',false);
    });
  }
  function genCaseId(){ if(window.DB_ID_COUNTER&&typeof window.DB_ID_COUNTER.nextCase==='number'){ const n=window.DB_ID_COUNTER.nextCase++; return (typeof window.padId==='function')?window.padId('RC',n):('RC-'+String(n).padStart(6,'0')); } const recs=(window.DB&&window.DB.recruitmentCases)||[]; let max=0; recs.forEach(c=>{ const m=/RC-(\d+)/.exec(c.id||''); if(m) max=Math.max(max,parseInt(m[1],10)); }); return 'RC-'+String(max+1).padStart(6,'0'); }

  $('rcClose').addEventListener('click', close);
  $('rcOverlay').addEventListener('click',(e)=>{ if(e.target===$('rcOverlay')) close(); });

  /* ===== hook the R-02 Edit action to open THIS form ===== */
  function pipelinePanel(){ return $('panel-pipeline')||$('pipelineDashboard'); }
  function candidatesTable(){ const p=pipelinePanel(); if(!p) return null; return [...p.querySelectorAll('table')].find(t=>{ const hs=[...t.querySelectorAll('th')].map(th=>upc(th.textContent)); return hs.some(h=>h.includes('NAME'))&&hs.some(h=>h.includes('STAGE')); }); }
  function idFromRow(tr){ /* find an RC-id in the row's buttons/attributes */ const found=new Set(); tr.querySelectorAll('button,a,[data-id],[data-case-id]').forEach(el=>{ if(el.attributes) for(const a of el.attributes){ const m=(a.value||'').match(/RC-\d{3,}/g); if(m) m.forEach(x=>found.add(x)); } const oc=(el.getAttribute&&(el.getAttribute('onclick')||el.getAttribute('href')))||''; const m2=String(oc).match(/RC-\d{3,}/g); if(m2) m2.forEach(x=>found.add(x)); }); const ids=[...found]; const db=(window.DB&&window.DB.recruitmentCases)||[]; const valid=ids.find(id=>db.some(c=>c.id===id)); if(valid) return valid; /* fallback: match by visible NAME */ const cells=[...tr.querySelectorAll('td')].map(td=>upc(td.textContent)); for(const c of db){ if(cells.includes(upc(c.name))) return c.id; } return null; }

  document.addEventListener('click',(e)=>{
    const btn=e.target.closest('button,a'); if(!btn) return;
    const t=upc(btn.textContent||''); const title=upc(btn.getAttribute&&(btn.getAttribute('title')||btn.getAttribute('aria-label'))||'');
    const isEdit = t==='EDIT' || title==='EDIT' || /(^|\s)edit(\s|$)/i.test(btn.className||'') || btn.dataset&&/edit/i.test(btn.dataset.action||'');
    if(!isEdit) return;
    const tr=btn.closest('tr'); if(!tr) return;
    // Prefer the stable row action even when redesigned headers are hidden.
    const direct=btn.matches('button[data-action="edit-case"]')&&!!btn.closest('#pipelineMainTable');
    const tbl=direct?$('pipelineMainTable'):candidatesTable();
    if(!tbl||!tbl.contains(tr))return;
    const id=direct?btn.dataset.id:idFromRow(tr);if(!id)return;
    // Use the original source row, not a global RC ID lookup, when the
    // pipeline has several historical processes with a reused legacy ID.
    // The row position is never writable; it is an exact lookup hint only.
    const ordinal=direct&&/^[0-9]+$/.test(btn.dataset.caseOrdinal||'')?
      Number(btn.dataset.caseOrdinal):-1;
    const source=ordinal>=0?window.DB?.recruitmentCases?.[ordinal]:null;
    const exact=source&&source.id===id?source:id;
    e.preventDefault(); e.stopImmediatePropagation();
    const opened=open(exact);
    if(opened===false){
      const status=$('pipelineRowCapNote');
      if(status)status.textContent='Edit unavailable for '+id+'. Verify staff access and refresh the records before retrying.';
    }
  }, true);

  window._entEditCase=open;
  console.log('%c📝 R-02 single Recruitment Case edit form v'+V+' active — window._entEditCase(id) to open','color:#2F5A3B;font-weight:bold;');
})();
