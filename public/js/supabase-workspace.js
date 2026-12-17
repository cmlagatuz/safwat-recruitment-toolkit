/* Staged Supabase-only staff route. All records come from authenticated Postgres RPC.
   This page intentionally loads no Firebase SDK, and never retains candidate data
   in localStorage, IndexedDB, or public/embedded client reports. */
(function(){
'use strict';
const $=id=>document.getElementById(id), api=window.SafwatSupabase;
const state={envelope:null,profile:null,mode:'cases',busy:false,renderedPdfUrl:null,reprocessContext:null};
const readOnly=p=>!['editor','admin','super_admin'].includes(p?.role)||Array.isArray(p?.client_scopes);
const auditId=()=>window.crypto.randomUUID();
function message(text,kind='info'){$('notice').textContent=text||'';$('notice').dataset.kind=kind;}
function show(name){for(const id of ['login','pending','workspace'])$(id).hidden=id!==name;$('logout').hidden=name==='login';}
function clearSensitive(){
  state.envelope=null;state.profile=null;state.mode='cases';
  $('password').value='';$('tbody').replaceChildren();$('staffBody').replaceChildren();
  $('editFields').replaceChildren();closePdf();closeHistory();closeReprocess();if($('editDialog').open)$('editDialog').close();
  $('account').textContent='';
}
function text(value){return String(value==null?'':value);}
function node(tag,value){const el=document.createElement(tag);if(value!==undefined)el.textContent=text(value);return el;}
function setTab(which){
  state.mode=which;const staff=which==='staff';
  $('casesTab').setAttribute('aria-current',which==='cases'?'page':'false');
  $('visasTab').setAttribute('aria-current',which==='visas'?'page':'false');
  $('adminTab').setAttribute('aria-current',staff?'page':'false');
  $('dataArea').hidden=staff;$('adminArea').hidden=!staff;
  if(staff)void renderStaff();else renderRecords(true);
}
function recordRows(){return state.envelope?.data?.[state.mode==='cases'?'recruitmentCases':'visaRecords']||[];}
function valueOf(rec,keys){for(const key of keys){if(rec[key]!=null&&text(rec[key]).trim())return text(rec[key]);}return '';}
const cols={
 cases:[['id','Applicant ID',['id']],['name','Name',['name','candidateName','nameEnglish']],['passport','Passport',['passport','passportNumber']],['client','Client',['client']],['position','Position',['position']],['stage','Recruitment Stage',['stage','recruitmentStage']],['agency','Agency',['agency','agentOffice']]],
 visas:[['id','Visa ID',['id']],['name','Name',['fullName','candidateName','name']],['passport','Passport',['passportNumber','passport']],['client','Client',['client']],['document','Visa Document Number',['visaDocumentNumber']],['sponsor','Sponsor ID',['sponsorId']],['status','Visa Status',['statusVisa','status']]]
};
function renderRecords(resetClient){
  if(!state.envelope)return;
  const all=recordRows(),chosen=$('client').value;
  if(resetClient){
    const options=Array.from(new Set(all.map(r=>text(r?.client).trim()).filter(Boolean))).sort((a,b)=>a.localeCompare(b));
    $('client').replaceChildren(new Option('All authorized clients',''),...options.map(s=>new Option(s,s)));
    $('client').value=options.includes(chosen)?chosen:'';
  }
  const query=$('search').value.trim().toLocaleLowerCase(),client=$('client').value;
  const filtered=[];
  for(let i=0;i<all.length;i++){
    const r=all[i];if(!r||client&&r.client!==client)continue;
    if(query&&!Object.values(r).some(v=>typeof v==='string'&&v.toLocaleLowerCase().includes(query)))continue;
    filtered.push([r,i]);
  }
  $('resultCount').textContent=filtered.length+' matching records (first 100 shown)';
  const head=node('tr');for(const [,label] of cols[state.mode])head.append(node('th',label));head.append(node('th','Actions'));$('thead').replaceChildren(head);
  const tbody=document.createDocumentFragment();
  for(const [r,i] of filtered.slice(0,100)){
    const tr=node('tr');for(const [, ,aliases] of cols[state.mode])tr.append(node('td',valueOf(r,aliases)||'—'));
    const td=node('td');const inspect=node('button','Details');inspect.type='button';
    inspect.addEventListener('click',()=>openEditor(i));td.append(inspect);
    if(state.mode==='cases'&&r.candidateProfileId){
      const history=node('button','Candidate History');history.type='button';
      history.addEventListener('click',()=>void openCandidateHistory(r.candidateProfileId,i));
      td.append(' ',history);
    }
    if(state.mode==='visas'&&r.visaCopyStoragePath){const pdf=node('button','View PDF');pdf.type='button';pdf.addEventListener('click',()=>viewPdf(r.visaCopyStoragePath));td.append(' ',pdf);}
    tr.append(td);tbody.append(tr);
  }
  $('tbody').replaceChildren(tbody);
}
function approvalGate(p){
  $('account').textContent=p?.email||'';
  if(!p){$('pendingTitle').textContent='Your account is not ready';$('pendingDetail').textContent='A verified staff profile is required.';return false;}
  if(!p.email_verified){$('pendingTitle').textContent='Verify your email';$('pendingDetail').textContent='Open the confirmation link sent to your work email. Then select Recheck access.';return false;}
  if(p.disabled){$('pendingTitle').textContent='Account disabled';$('pendingDetail').textContent='Contact the Super Administrator.';return false;}
  if(p.approval_status!=='approved'){$('pendingTitle').textContent='Awaiting staff approval';$('pendingDetail').textContent='Your account is '+p.approval_status+'. An administrator must approve access.';return false;}
  return true;
}
async function load(){
  const envelope=await api.loadWorkspace();
  if(!envelope||!envelope.data||!Array.isArray(envelope.data.recruitmentCases)||!Array.isArray(envelope.data.visaRecords))throw Error('Invalid cloud workspace payload.');
  state.envelope=envelope;
  $('nCases').textContent=envelope.data.recruitmentCases.length;
  $('nVisas').textContent=envelope.data.visaRecords.length;
  $('nCampaigns').textContent=envelope.data.campaigns?.length||0;
  $('revision').textContent=envelope.version;
  renderRecords(true);
  message('Loaded from Supabase PostgreSQL. Version '+envelope.version+'.');
}
async function checkAccess(){
  state.profile=await api.profile();
  if(!state.profile){const user=await api.currentUser();if(!user){clearSensitive();show('login');return;}}
  if(!approvalGate(state.profile)){show('pending');return;}
  show('workspace');$('adminTab').hidden=!['admin','super_admin'].includes(state.profile.role);
  await load();
}
async function login(event){
  event.preventDefault();$('loginButton').disabled=true;
  try{await api.signIn($('email').value,$('password').value);await checkAccess();}
  catch(e){message(e.message,'error');}finally{$('loginButton').disabled=false;$('password').value='';}
}
async function register(){
  $('register').disabled=true;try{
    const result=await api.signUp($('email').value,$('password').value,$('name').value);
    message(result.message);
  }catch(e){message(e.message,'error');}finally{$('register').disabled=false;$('password').value='';}
}
async function reset(){try{await api.resetPassword($('email').value);message('If this account exists, a password reset email was requested.');}catch(e){message(e.message,'error');}}
async function signOut(){
  try{await api.signOut();clearSensitive();show('login');message('Signed out. Candidate records cleared from this page.');}
  catch(e){message(e.message,'error');}
}
const editable={
  cases:[['name','Name'],['passport','Passport Number'],['position','Position'],['stage','Recruitment Stage'],['agency','Agency / Office'],['notes','Remarks']],
  visas:[['visaDocumentNumber','Visa Document Number'],['sponsorId','Sponsor ID'],['visaCategory','Visa Category'],['statusVisa','Status'],['expirationDate','Expiry Date'],['notes','Remarks']]
};
let editing=null;
function openEditor(index){
  const source=recordRows()[index];if(!source)return;
  editing={mode:state.mode,index,version:state.envelope.version,recordId:source.id,reference:source};
  $('editTitle').textContent=(state.mode==='cases'?'Recruitment case: ':'Visa: ')+text(source.id);
  $('editFields').replaceChildren();$('editError').textContent='';
  const restricted=readOnly(state.profile);
  for(const [key,label] of editable[state.mode]){
    const wrap=node('label',label),input=node('input');
    input.name=key;input.value=text(source[key]);input.disabled=restricted;input.autocomplete='off';wrap.append(input);$('editFields').append(wrap);
  }
  $('saveEdit').hidden=restricted;
  if(state.mode==='visas'&&!restricted){
    const wrap=node('label','Upload private visa PDF (15 MB maximum)');const file=node('input');
    file.type='file';file.name='pdf';file.accept='.pdf,application/pdf';wrap.append(file);$('editFields').append(wrap);
  }
  $('editDialog').showModal();
}
async function saveEdit(event){
  event.preventDefault();if(!editing||state.busy)return;
  const target=editing,arr=state.envelope?.data?.[target.mode==='cases'?'recruitmentCases':'visaRecords'];
  if(readOnly(state.profile)||!arr||state.envelope.version!==target.version||arr[target.index]!==target.reference){$('editError').textContent='Reload the record before saving.';return;}
  state.busy=true;$('saveEdit').disabled=true;
  try{
    const incoming=JSON.parse(JSON.stringify(state.envelope.data)),selected=incoming[target.mode==='cases'?'recruitmentCases':'visaRecords'][target.index];
    for(const [key] of editable[target.mode]){
      const input=$('editFields').querySelector('[name="'+key+'"]');
      if(input.value!==text(target.reference[key]))selected[key]=input.value;
    }
    if(JSON.stringify(selected)===JSON.stringify(target.reference)&&!$('editFields').querySelector('[name="pdf"]')?.files?.length)throw Error('No changes selected.');
    const pdf=$('editFields').querySelector('[name="pdf"]')?.files?.[0];
    if(pdf){
      if(!target.recordId)throw Error('Visa identifier missing; cannot upload.');
      await api.uploadAndLinkVisa(incoming,target.version,target.recordId,pdf);
    }else{
      incoming.meta.audit=Array.isArray(incoming.meta.audit)?incoming.meta.audit:[];
      incoming.meta.audit.push({id:auditId(),action:'update',entity:target.mode==='cases'?'recruitmentCase':'visaRecord',entityId:text(target.recordId),at:new Date().toISOString(),source:'supabase-staff-workspace'});
      await api.saveWorkspace(incoming,target.version);
    }
    $('editDialog').close();editing=null;await load();message('Saved to Supabase successfully.');
  }catch(e){$('editError').textContent=e.message;message('Save not completed: '+e.message,'error');}
  finally{state.busy=false;$('saveEdit').disabled=false;}
}
// Permanent Candidate ID, process history, and client scope are verified in the RPC.
// Never match a historical case by the old business case ID alone.
async function openCandidateHistory(candidateId,sourceIndex){
  if(!state.profile||!state.envelope)return;
  const originalEnvelope=state.envelope,originalProfile=state.profile;
  $('historyTitle').textContent='Candidate History';
  $('historyContent').replaceChildren(node('p','Loading authorized processes…'));
  $('historyDialog').showModal();
  try{
    const history=await api.candidateHistory(candidateId);
    if(originalEnvelope!==state.envelope||originalProfile!==state.profile){
      closeHistory();return;
    }
    if(!history||history.candidateId!==candidateId||!Array.isArray(history.processes)){
      throw Error('Candidate process history is not available.');
    }
    $('historyTitle').textContent='Candidate '+text(history.candidateReference||'History');
    const body=document.createDocumentFragment();
    body.append(node('p',history.processes.length+' authorized process(es). Each process keeps its own dates, stage and visa.'));
    for(const process of history.processes){
      const item=node('section');item.className='history-item';
      item.append(node('strong',text(process.caseId||'Case not recorded')));
      const detail=[
        ['Client',process.client],['Name',process.name],['Position',process.position],
        ['Created',process.createdAt],['Stage',process.stage],
        ['Linked visa',process.visaId],['Visa status',process.visaStatus]
      ];
      for(const [label,value] of detail){
        item.append(node('p',label+': '+(value==null||value===''?'Not recorded':text(value))));
      }
      // Strict client + case + created time + permanent identity prevents
      // mistakenly opening duplicate historic business case IDs.
      const matches=(state.envelope?.data?.recruitmentCases||[]).map((rec,i)=>({rec,i}))
        .filter(({rec})=>rec&&rec.candidateProfileId===candidateId&&
          rec.id===process.caseId&&rec.client===process.client&&
          text(rec.createdAt)===text(process.createdAt));
      if(matches.length===1){
        const view=node('button','View this process');view.type='button';
        const index=matches[0].i;
        view.addEventListener('click',()=>{
          if(!state.profile||originalEnvelope!==state.envelope)return;
          closeHistory();state.mode='cases';openEditor(index);
        });
        item.append(view);
      }
      body.append(item);
    }
    if(!readOnly(state.profile)){
      const source=state.envelope?.data?.recruitmentCases?.[sourceIndex];
      if(source?.candidateProfileId===candidateId){
        const start=node('button','Start new process');start.type='button';
        start.addEventListener('click',()=>{
          if(originalProfile!==state.profile||originalEnvelope!==state.envelope)return;
          closeHistory();openReprocess(source,sourceIndex,candidateId);
        });
        body.prepend(start);
      }
    }
    $('historyContent').replaceChildren(body);
  }catch(e){
    if(originalProfile===state.profile&&originalEnvelope===state.envelope){
      $('historyContent').replaceChildren(node('p','Unable to load candidate history: '+e.message));
    }
  }
}
function closeHistory(){
  if($('historyDialog').open)$('historyDialog').close();
  $('historyContent').replaceChildren();
}
// This is a new processing attempt, not an overwrite of the candidate.
function nextProcessId(cases){
  const used=new Set(cases.filter(Boolean).map(c=>text(c.id)));
  let max=0;
  for(const id of used){const m=/^RC-(\d+)$/.exec(id);if(m)max=Math.max(max,Number(m[1]));}
  let candidate;
  do{max++;candidate='RC-'+String(max).padStart(6,'0');}while(used.has(candidate));
  return candidate;
}
function closeReprocess(){
  state.reprocessContext=null;
  if($('reprocessDialog').open)$('reprocessDialog').close();
  $('reprocessError').textContent='';
  $('newName').value='';$('newPassport').value='';$('newNationality').value='';
  $('newBirthDate').value='';$('newPosition').value='';$('newClient').value='';
}
function openReprocess(source,sourceIndex,candidateId){
  if(readOnly(state.profile)||state.busy||!state.envelope||
    source?.candidateProfileId!==candidateId)return;
  const cases=state.envelope.data.recruitmentCases||[];
  if(cases[sourceIndex]!==source)return;
  state.reprocessContext={source,sourceIndex,candidateId,
    envelope:state.envelope,profile:state.profile,revision:state.envelope.version};
  $('reprocessError').textContent='';
  $('reprocessCandidate').textContent='Permanent Candidate ID: '+candidateId;
  // Only personal identity may be suggested from the old case.
  // Do not copy old medical, visa, stage, documents, dates or salary.
  $('newName').value=text(source.name||'');
  $('newPassport').value=text(source.passport||source.passportNumber||'');
  $('newNationality').value=text(source.nationality||'');
  $('newBirthDate').value=text(source.birthDate||'');
  $('newClient').value=text(source.client||'');
  $('newPosition').value='';
  $('reprocessDialog').showModal();
}
async function saveReprocess(e){
  e.preventDefault();
  const context=state.reprocessContext;
  if(!context||state.busy||readOnly(state.profile))return;
  if(context.envelope!==state.envelope||context.profile!==state.profile||
    context.revision!==state.envelope.version||
    state.envelope.data.recruitmentCases[context.sourceIndex]!==context.source){
    $('reprocessError').textContent='Records changed. Close and refresh before creating a new process.';return;
  }
  const name=$('newName').value.trim(),client=$('newClient').value.trim();
  if(!name||!client||client!==text(context.source.client||'').trim()){
    $('reprocessError').textContent='A name and the original authorized client are required.';return;
  }
  if(!window.confirm('Create a separate recruitment process for this candidate? No old visa, stage, medical or deployment information will be copied.'))return;
  const now=new Date().toISOString(),incoming=JSON.parse(JSON.stringify(state.envelope.data));
  const id=nextProcessId(incoming.recruitmentCases);
  const newCase={
    id,candidateProfileId:context.candidateId,
    name,client,passport:$('newPassport').value.trim(),
    nationality:$('newNationality').value.trim(),
    birthDate:$('newBirthDate').value.trim(),
    position:$('newPosition').value.trim(),
    createdAt:now,updatedAt:now
  };
  incoming.recruitmentCases.push(newCase);
  incoming.meta.audit=Array.isArray(incoming.meta.audit)?incoming.meta.audit:[];
  incoming.meta.audit.push({
    id:auditId(),action:'create',entity:'recruitmentCase',entityId:id,
    at:now,source:'supabase-staff-reprocessing'
  });
  state.busy=true;$('createProcess').disabled=true;
  try{
    await api.saveWorkspace(incoming,context.revision);
    closeReprocess();await load();
    message('New recruitment process '+id+' created for the existing permanent Candidate ID.');
  }catch(error){
    $('reprocessError').textContent='New process was not saved: '+error.message;
  }finally{state.busy=false;$('createProcess').disabled=false;}
}
async function viewPdf(path){
  closePdf();try{
    const bytes=await api.viewVisaPdf(path);state.renderedPdfUrl=URL.createObjectURL(bytes);
    $('pdfFrame').src=state.renderedPdfUrl;$('pdfDialog').showModal();
  }catch(e){message('Private PDF unavailable: '+e.message,'error');}
}
function closePdf(){
  $('pdfFrame').removeAttribute('src');if($('pdfDialog').open)$('pdfDialog').close();
  if(state.renderedPdfUrl){URL.revokeObjectURL(state.renderedPdfUrl);state.renderedPdfUrl=null;}
}
async function renderStaff(){
  try{
    const staff=await api.pendingStaff(),body=document.createDocumentFragment();
    for(const p of staff){
      const tr=node('tr');tr.append(node('td',p.email),node('td',p.role),node('td',p.approval_status),node('td',p.disabled?'Yes':'No'));
      const td=node('td'),select=node('select');
      for(const role of ['viewer','editor','admin'])select.append(new Option(role,role));
      select.value=p.role;select.disabled=p.role==='super_admin';
      const btn=node('button','Apply role & approve');btn.type='button';btn.disabled=p.role==='super_admin';
      btn.onclick=async()=>{if(!window.confirm('Approve '+p.email+' as '+select.value+'?'))return;btn.disabled=true;
        try{await api.updateStaff(p.user_id,{role:select.value,approval_status:'approved',disabled:false});await renderStaff();message('Account updated in Supabase.');}
        catch(e){message(e.message,'error');btn.disabled=false;}};
      td.append(select,btn);tr.append(td);body.append(tr);
    }
    $('staffBody').replaceChildren(body);
  }catch(e){message('Unable to load staff: '+e.message,'error');}
}
$('loginForm').addEventListener('submit',login);$('register').addEventListener('click',register);
$('reset').addEventListener('click',reset);$('logout').addEventListener('click',signOut);
$('checkAccess').addEventListener('click',()=>checkAccess().catch(e=>message(e.message,'error')));
$('refresh').addEventListener('click',()=>load().catch(e=>message(e.message,'error')));
$('casesTab').onclick=()=>setTab('cases');$('visasTab').onclick=()=>setTab('visas');$('adminTab').onclick=()=>setTab('staff');
$('client').onchange=()=>renderRecords(false);$('search').oninput=()=>renderRecords(false);
$('editForm').addEventListener('submit',saveEdit);$('cancelEdit').onclick=()=>{$('editDialog').close();editing=null;};
$('editDialog').addEventListener('close',()=>{editing=null;$('editFields').replaceChildren();});
$('closePdf').onclick=closePdf;$('pdfDialog').addEventListener('close',closePdf);
$('historyClose').onclick=closeHistory;$('historyDialog').addEventListener('close',()=>$('historyContent').replaceChildren());
$('reprocessForm').addEventListener('submit',saveReprocess);
$('cancelProcess').onclick=closeReprocess;$('reprocessDialog').addEventListener('close',()=>{state.reprocessContext=null;});
void checkAccess().catch(e=>{clearSensitive();show('login');
  // No prior session is the normal signed-out state, not a sign-in failure.
  if(!/Auth session missing|session missing/i.test(String(e?.message||'')))
    message('Login initialization: '+e.message,'error');
});
})();