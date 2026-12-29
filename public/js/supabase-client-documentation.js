/* R-05 project directory -> applicant table -> individual applicant page.
 * Authenticated staff only. No RTDB writes, uploads or public grants.
 * Existing R-05 snapshot reports remain the client-sharing mechanism. */
(function () {
  'use strict';
  const core = window.SafwatDocumentationCore;
  const pdfCore = window.SafwatVisaPdfCore;
  const panel = document.getElementById('panel-client-status');
  const picker = panel && panel.querySelector('.cs-picker');
  const report = panel && panel.querySelector('.cs-report');
  const summary = document.getElementById('csSummary');
  const $ = id => document.getElementById(id);
  if (!core || !pdfCore || !panel || !picker || !report || !summary) return;

  const PER_PAGE = 25;
  const displayColumns = core.columns.filter(([key]) =>key!=='visaStatus');
  const statusKeys = new Set(['police','tasheer','mofa','training','manpower','medicalExpired',
    'medicalStatus','stage']);
  const privateKeys = new Set(['passport','birthDate','passportIssue','passportExpiry',
    'medicalResult','medicalExpiry','medicalDate','individualVisa']);
  const state = { client:'', screen:'directory', ordinal:null, model:null,
    page:0, download:null, active:false, restoring:false, sourceSignature:'',historyEpoch:0 };
  const authenticated = () => document.body.classList.contains('ent-authenticated') &&
    Array.isArray(window.DB?.recruitmentCases) && Array.isArray(window.DB?.visaRecords);
  function editable(){
    if(!authenticated())return false;
    try{const user=window.firebase?.auth?.().currentUser,profile=window.EntRbac?.myRecord;
      return !!user?.uid&&user.emailVerified===true&&!user.isAnonymous&&!!profile&&!profile.disabled&&
        (!profile.uid||profile.uid===user.uid)&&['editor','admin'].includes(profile.role);
    }catch(_){return false;}
  }
  const node = (tag,value,cls) => {
    const el=document.createElement(tag);
    if (value !== undefined) el.textContent=String(value == null ? '' : value);
    if(cls) el.className=cls;
    return el;
  };
  const missing = v => !v || v==='Not recorded' || v==='Not linked' || v==='Restricted' || v==='Hidden';
  const MONTHS=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  function formatDate(value) {
    if(!/^\d{4}-\d{2}-\d{2}$/.test(value||'')) return value || '—';
    const year=value.slice(0,4),month=Number(value.slice(5,7)),day=value.slice(8,10);
    return month>0 && month<=12 ? day+'-'+MONTHS[month-1]+'-'+year : value;
  }
  function riyadhToday(){
    const parts=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Riyadh',
      year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());
    const get=key=>parts.find(x=>x.type===key).value;
    return get('year')+'-'+get('month')+'-'+get('day');
  }
  function statusClass(value){
    if(missing(value)) return 'ct-status-neutral';
    const text=String(value).toLowerCase().trim();
    if(/^(completed|complete|approved|verified|passed|fit|done|cleared)$/.test(text)) return 'ct-status-good';
    if(/rejected|failed|expired|unfit|cancelled/.test(text)) return 'ct-status-bad';
    if(/ongoing|on going|progress|processing|under review|scheduled/.test(text)) return 'ct-status-info';
    if(/pending|awaiting|hold/.test(text)) return 'ct-status-wait';
    return 'ct-status-neutral';
  }
  function statusBadge(key,value){
    if(key==='medicalStatus'||key==='stage'){
      const result=core.progressStatus(value,key);
      const tone={done:'ct-status-good',ongoing:'ct-status-info',pending:'ct-status-wait',
        bad:'ct-status-bad',neutral:'ct-status-neutral'}[result.tone]||'ct-status-neutral';
      return {text:result.text,cls:'ct-pill '+tone+(key==='stage'?' ct-stage-pill':'')};
    }
    return {text:value,cls:'ct-pill '+statusClass(value)};
  }
  function revoke(){
    if(state.download) URL.revokeObjectURL(state.download);
    state.download=null;
  }
  function safeRecords(){
    if(!authenticated()||!state.client) return [];
    return window.DB.recruitmentCases.filter(x=>x && String(x.client||'').trim()===state.client)
      .sort((a,b)=>String(a.id||'').localeCompare(String(b.id||''),'en',{sensitivity:'base'}));
  }
  function sourceRecord(){
    return safeRecords()[state.ordinal]||null;
  }
  const base=window.location.pathname+window.location.search;
  const routeDirectory='#r05';
  const routeClient=name=>'#r05/project/'+encodeURIComponent(name);
  const routeApplicant=(name,index)=>routeClient(name)+'/applicant/'+String(index);
  function parseRoute(){
    const hash=window.location.hash;
    if(hash==='#r05') return {view:'directory'};
    const match=/^#r05\/project\/([^/]+)(?:\/applicant\/(\d+))?$/.exec(hash);
    if(!match) return null;
    try{
      const name=decodeURIComponent(match[1]);
      const ordinal=match[2]===undefined?null:Number(match[2]);
      if(!name || name.length>240 || (ordinal!==null && (!Number.isSafeInteger(ordinal)||ordinal<0)))
        return null;
      return {view:ordinal===null?'project':'applicant',client:name,ordinal};
    }catch(_){return null;}
  }
  function pushRoute(hash){
    // The unit Chromium fixture uses about:blank. Production routes use the real HTTP origin.
    if(!/^https?:$/.test(window.location.protocol))return;
    if(window.location.hash!==hash)window.history.pushState({safwatR05:true},'',base+hash);
  }

  const portal=node('div',undefined,'ct-portal');
  portal.id='ctPortal';
  const crumb=node('nav',undefined,'ct-breadcrumbs');
  crumb.setAttribute('aria-label','Client and applicant navigation');
  crumb.id='ctBreadcrumbs';
  const directory=node('section',undefined,'ct-view');
  directory.id='ctDirectory';
  const project=node('section',undefined,'ct-view');
  project.id='ctProject';
  project.hidden=true;
  const profile=node('section',undefined,'ct-view');
  profile.id='ctProfile';
  profile.hidden=true;
  const pdfDialog=node('dialog',undefined,'ct-pdf-dialog');
  pdfDialog.id='ctPdfDialog';
  pdfDialog.innerHTML='<div class="ct-pdf-head"><strong>Visa preview — internal staff only</strong>'+
    '<div class="ct-pdf-head-actions"><a id="ctPdfDownload" download="visa.pdf" hidden>Download original PDF</a>'+
    '<button type="button" id="ctPdfClose" class="secondary">Close</button></div></div>'+
    '<div id="ctPdfPages" class="ct-pdf-pages" role="region" aria-label="Visa document pages"></div>';
  const pdfFileInput=node('input');
  pdfFileInput.id='ctVisaPdfInput';
  pdfFileInput.type='file';pdfFileInput.accept='.pdf,application/pdf';pdfFileInput.hidden=true;
  const historyDialog=node('dialog',undefined,'ct-history-dialog');
  historyDialog.id='ctHistoryDialog';historyDialog.setAttribute('aria-label','Candidate History');
  const historyContent=node('div');historyContent.id='ctHistoryContent';
  const historyClose=node('button','Close history');historyClose.type='button';
  historyClose.onclick=()=>historyDialog.close();
  historyDialog.append(node('h3','Candidate History & Reprocessing'),historyContent,historyClose);
  portal.append(crumb,directory,project,profile,pdfDialog,pdfFileInput,historyDialog);
  panel.append(portal);
  directory.append(picker);
  project.append(report);
  // Preserve existing R-05 report handlers and IDs by moving rather than rebuilding their elements.
  const top=report.querySelector('.cs-titleline');
  if(top) top.hidden=true;
  const blue=node('div',undefined,'ct-bluehead');
  blue.innerHTML='<span class="ct-airplane" aria-hidden="true">✈</span><strong>Applicants</strong>' +
    '<span id="ctProjectTag" class="ct-project-tag"></span>';
  report.insertBefore(blue,report.firstChild);
  const projectIntro=node('div',undefined,'ct-project-intro');
  projectIntro.innerHTML='<button type="button" class="ct-back" id="ctBackToDirectory">← Projects</button>' +
    '<div><h3 id="ctProjectTitle"></h3><p id="ctProjectMeta"></p></div>' +
    '<span class="ct-internal">Internal staff view · Live from loaded records</span>'+
    '<button type="button" class="ct-manage-action" id="ctAddApplicant" hidden>Add Applicant</button>'+
    '<button type="button" class="ct-manage-action" id="ctBatchAddApplicants" hidden>Batch Add Applicants</button>';
  report.insertBefore(projectIntro,blue.nextSibling);
  const info=node('div',undefined,'ct-information');
  info.textContent='Only recorded information is shown. A completed recruitment stage does not establish completion of unrelated formalities.';
  summary.insertBefore(info,summary.firstChild);
  const tracker=node('section',undefined,'ct-tracker');
  tracker.id='ctTracker';
  tracker.innerHTML=
    '<div class="ct-table-controls"><label for="ctSearch">Search applicants' +
    '<input type="search" id="ctSearch" placeholder="Name, UID, stage, agency..." autocomplete="off"></label>' +
    '<label for="ctFilter">Recruitment stage<select id="ctFilter"><option value="">All stages</option></select></label>' +
    '</div>' +
    '<section id="ctCriteria" class="tracker-filters" aria-label="Passport search and filter criteria"></section>' +
    '<p class="ct-privacy">Recorded names, passport numbers, medical dates and visa details are visible to authenticated staff. ' +
    'Downloaded client trackers also include the recorded Medical Date and Medical Status with names, passports and linked MOFA applications; share only with an approved recipient.</p>' +
    '<div class="ct-table-scroll" tabindex="0" aria-label="Scrollable recruitment applicant table">' +
    '<table class="ct-table"><thead><tr id="ctColumns"></tr></thead>' +
    '<tbody id="ctRows"></tbody></table></div>' +
    '<p id="ctEmpty" class="ct-empty" role="status" hidden></p>' +
    '<div class="ct-pager"><span id="ctPage" role="status"></span>' +
    '<button type="button" id="ctPrev" class="secondary">Previous</button>' +
    '<button type="button" id="ctNext" class="secondary">Next</button></div>' +
    '<div class="ct-actions"><button type="button" id="ctDownload">Download client tracker (.html)</button>' +
    '<button type="button" id="ctCopyInternal" class="secondary">Copy internal live link</button>' +
    '<button type="button" id="ctRefresh" class="secondary">Refresh records</button>' +
    '<a href="https://safwahr-workspace.web.app/reports/manage.html" target="_blank" rel="noopener noreferrer" class="secondary ct-manage-report">Manage live report links</a>' +
    '<p class="ct-footnote">The HTML download is an offline snapshot. The link requires approved staff sign-in and never grants client access.</p></div>';
  summary.insertBefore(tracker,info.nextSibling);
  // Only this authenticated client's projected fields feed the live filters.
  // The offline copy uses its separate allowed table columns instead.
  const criterionFields=[
    ['stage','Recruitment Stage'],['position','Position'],['agency','Team Member'],
    ['nationality','Nationality'],['police','Police Clearance'],['tasheer','Tasheer'],
    ['mofa','MOFA Processing Status'],['training','Biometrics'],
    ['medicalStatus','Medical Status'],['medicalDate','Medical Date'],
    ['medicalResult','Medical Result'],['svp','SVP/QVP'],['svpOutset','SVP/QVP Outset'],
    ['svpResult','SVP/QVP Result'],['biometricsOutset','Biometrics Outset'],
    ['biometricsResult','Biometrics Result'],['offerSent','Offer Sent'],
    ['offerSigned','Offer Signed'],
    ['confirmedFlight','Deployment Date'],['arrival','Arrival in KSA'],
    ['visaStatus','Visa Inventory Status'],
    ['actualStamp','Visa Issued Date'],['visaExpiry','Candidate Visa Expiry'],
    ['mofaApplication','MOFA Application Number']
  ];
  const criteriaFilters=core.mountFilters($('ctCriteria'),criterionFields,cleared=>{
    if(cleared){$('ctSearch').value='';$('ctFilter').value='';}
    state.page=0;renderRows();
  });

  window.SafwatResume?.register('client-status',{
    capture:()=>state.client ? {client:state.client,page:state.page,overview:$('ctOverview').open,filters:criteriaFilters.capture()} : null,
    ready:saved=>!saved || !!state.model && saved.client===state.client,
    restore(saved){
      if(!saved || !state.model || saved.client!==state.client)return;
      $('ctOverview').open=saved.overview===true;
      criteriaFilters.restore(saved.filters);
      state.page=Number.isSafeInteger(saved.page)&&saved.page>0?saved.page:0;
      renderRows();
    }
  });

  const headers=displayColumns.concat([['visaPdf','View Visa'],['action','Actions']]);
  for(const [key,label] of headers){
    const th=node('th',label);th.scope='col';
    if(key==='agency')th.classList.add('ct-team-header');
    if(key==='mofaApplication')th.classList.add('ct-mofa-header');
    $('ctColumns').append(th);
  }
  // Keep the existing detailed aggregate report, but make the reference table primary.
  const overview=document.createElement('details');
  overview.id='ctOverview';
  overview.innerHTML='<summary>Recruitment overview &amp; aggregate status report</summary>';
  const prior=[
    $('csMetrics'),summary.querySelector('.cs-columns'),
    summary.querySelector('h4'),
    summary.querySelector('label[for="csRowSearch"]'),
    $('csRowSearch'),$('csRowCount'),summary.querySelector('.cs-scroll')
  ].filter(Boolean);
  for(const el of prior) overview.append(el);
  summary.insertBefore(overview,$('csActions'));

  const profileHeader=node('div',undefined,'ct-profile-header');
  profileHeader.innerHTML='<button type="button" class="ct-back" id="ctClose">← Back to applicants</button>' +
    '<div class="ct-profile-hero"><span id="ctAvatar" aria-hidden="true">A</span>' +
    '<div><p class="ct-label">Applicant profile</p><h2 id="ctProfileTitle"></h2>' +
    '<p id="ctProfileSubtitle"></p></div></div>'+
    '<div class="ct-profile-actions"><button type="button" class="ct-manage-action" id="ctEditApplicant" hidden>Edit Applicant</button>'+
    '<button type="button" class="ct-manage-action secondary" id="ctEditVisa" hidden>Edit Linked Visa</button>'+ 
    '<button type="button" class="ct-manage-action secondary" id="ctHistory" hidden>Candidate History & Reprocessing</button></div>';
  profile.append(profileHeader);
  const editFeedback=node('p','', 'ct-edit-feedback');
  editFeedback.id='ctEditFeedback';
  editFeedback.setAttribute('role','status');
  editFeedback.setAttribute('aria-live','polite');
  editFeedback.hidden=true;
  profile.append(editFeedback);
  function announceEdit(message){
    editFeedback.textContent=message||'';
    editFeedback.hidden=!message;
  }
  const profileBody=node('div',undefined,'ct-profile-grid');
  profileBody.id='ctProfileBody';
  profile.append(profileBody);
  const notice=node('p','Approved editors can update this record here. R-01 and R-02 use the same Supabase records and permissions.','ct-footnote');
  profile.append(notice);
  // R-05 hosts the existing authorized R-02 case form inside the applicant
  // profile. Avoid the full-screen modal/backdrop, which can display with
  // no visible card in the production R-05 page.
  const inlineEditor=node('section',undefined,'ct-inline-editor');
  inlineEditor.id='ctInlineEditor';
  inlineEditor.hidden=true;
  inlineEditor.setAttribute('aria-label','Edit applicant details');
  profile.insertBefore(inlineEditor,profileBody);
  const globalUpload=node('div',undefined,'ct-pdf-upload-global');
  globalUpload.id='ctPdfUploadGlobal'; globalUpload.hidden=true;
  globalUpload.setAttribute('role','status');globalUpload.setAttribute('aria-live','polite');
  portal.prepend(globalUpload);
  const caseOverlay=$('rcOverlay');
  const overlayHome=caseOverlay?.parentNode||document.body;
  const overlayNext=caseOverlay?.nextSibling||null;
  const inlineActive=()=>!!caseOverlay&&inlineEditor.contains(caseOverlay);
  let addingApplicant=false;
  function restoreInlineEditor(){
    if(!inlineActive())return;
    caseOverlay.classList.remove('rc-inline');
    if(overlayNext?.parentNode===overlayHome)overlayHome.insertBefore(caseOverlay,overlayNext);
    else overlayHome.append(caseOverlay);
    inlineEditor.hidden=true;
    // Return the shared editor mount to its normal profile slot after adding.
    if(inlineEditor.parentNode!==profile)profile.insertBefore(inlineEditor,profileBody);
    addingApplicant=false;
    $('ctAddApplicant').textContent='Add Applicant';
    profileBody.hidden=false;
    notice.hidden=false;
    $('ctEditApplicant').textContent='Edit Applicant';
    if(authenticated()&&state.screen==='project'&&!project.hidden){
      // A newly created applicant becomes visible after its confirmed save.
      queueMicrotask(()=>{
        if(authenticated()&&state.screen==='project'&&!inlineActive()&&panel.classList.contains('active'))
          try{refreshFromLoaded(true);}catch(_){}
      });
    }
    if(authenticated()&&state.screen==='applicant'&&!profile.hidden){
      $('ctEditApplicant').focus({preventScroll:true});
      // Wait until the legacy editor has fully settled before re-rendering.
      // The save event fires *before* it closes. Never discard an unsaved
      // in-flight draft just because the R-05 live tracker refreshed.
      queueMicrotask(()=>{
        if(authenticated()&&state.screen==='applicant'&&!inlineActive()&&panel.classList.contains('active'))
          try{refreshFromLoaded(true);}catch(_){}
      });
    }
  }
  function closeInlineEditor(){
    if(!inlineActive())return;
    if(caseOverlay.classList.contains('open'))$('rc_cancel')?.click();
    if(caseOverlay.classList.contains('open'))$('rcClose')?.click();
    // Keep the form mounted while any unclosed editor still owns its draft.
    if(!caseOverlay.classList.contains('open'))restoreInlineEditor();
  }
  if(caseOverlay)new MutationObserver(()=>{
    if(inlineActive()&&!caseOverlay.classList.contains('open'))restoreInlineEditor();
  }).observe(caseOverlay,{attributes:true,attributeFilter:['class']});
  const pageMessage=node('p','Sign in and load the recruitment database to view clients.','ct-page-message');
  directory.insertBefore(pageMessage,picker);

  function breadcrumbButton(text,action){
    const btn=node('button',text,'ct-crumb');
    btn.type='button';btn.addEventListener('click',action);return btn;
  }
  function breadcrumbs(){
    crumb.replaceChildren(breadcrumbButton('Projects',()=>goDirectory(true)));
    if(state.screen==='directory') return;
    crumb.append(node('span','/','ct-sep'),
      breadcrumbButton(state.client,()=>goProject(state.client,true)));
    if(state.screen==='applicant') {
      crumb.append(node('span','/','ct-sep'),
        node('span','Applicant '+String(state.ordinal+1).padStart(3,'0'),'ct-crumb-current'));
    }
  }
  function linkedVisaForCurrent(){
    return pdfCore.linkedVisa(window.DB,state.client,sourceRecord());
  }
  function pdfVisaForOrdinal(ordinal){
    const source=safeRecords()[ordinal];
    return source?pdfCore.linkedVisa(window.DB,state.client,source):null;
  }
  let currentPdfUrl=null;
  function closePdf(){
    if(pdfDialog.open)pdfDialog.close();
    $('ctPdfPages').replaceChildren();
    $('ctPdfDownload').removeAttribute('href');
    $('ctPdfDownload').hidden=true;
    if(currentPdfUrl){URL.revokeObjectURL(currentPdfUrl);currentPdfUrl=null;}
  }
  function pdfMessage(message){
    const field=$('ctPdfStatus');
    if(field)field.textContent=message;
    else if(authenticated())$('csStatus').textContent=message;
  }
  // All R-05 documents use the protected Supabase Storage bucket on this route.
  async function viewVisaPdf(ordinal){
    if(!authenticated())return scrub();
    const client=state.client,visa=pdfVisaForOrdinal(ordinal);
    if(!visa?.visaCopyStoragePath){
      pdfMessage('No private PDF is uploaded yet. The historic attachment can be replaced.');
      return;
    }
    const userId=window.firebase?.auth?.().currentUser?.uid;
    try{
      const blob=await window.SafwatSupabase.viewVisaPdf(visa.visaCopyStoragePath);
      if(!authenticated()||window.firebase?.auth?.().currentUser?.uid!==userId||
         state.client!==client||pdfVisaForOrdinal(ordinal)!==visa)return;
      closePdf();
      currentPdfUrl=URL.createObjectURL(blob);
      $('ctPdfDownload').href=currentPdfUrl;
      $('ctPdfDownload').hidden=false;
      pdfDialog.showModal();
      const destination=$('ctPdfPages');
      destination.textContent='Rendering visa pages securely…';
      try{
        const images=await window.SafwatVisaPdfRenderer.render(blob,{
          isCurrent:()=>authenticated()&&window.firebase?.auth?.().currentUser?.uid===userId&&
            state.client===client&&pdfDialog.open,
          onPage:(page,total)=>{if(pdfDialog.open)destination.textContent='Rendering page '+page+' of '+total+'…';}
        });
        if(!pdfDialog.open||!authenticated()||window.firebase?.auth?.().currentUser?.uid!==userId||
           state.client!==client)return;
        destination.replaceChildren(...images.map((src,i)=>{
          const figure=node('figure'),img=node('img');
          img.src=src;img.alt='Visa page '+(i+1);img.loading='lazy';
          figure.append(img,node('figcaption','Page '+(i+1)+' of '+images.length));
          return figure;
        }));
      }catch(renderError){
        if(pdfDialog.open)destination.textContent='Cannot render this visa in the viewer: '+
          renderError.message+'. Use Download original PDF instead.';
      }
    }catch(error){
      if(authenticated())pdfMessage('Private visa PDF unavailable: '+(error?.message||'unknown error'));
    }
  }
  let visaPdfUploadActive=false;
  let lastUploadPercent=0;
  function pdfUploadStage(stage,actualPercent){
    const indicator=$('ctPdfUploadProgress');
    const persistent=$('ctPdfUploadGlobal');
    if(!stage)lastUploadPercent=0;
    else if(stage==='saved')lastUploadPercent=100;
    else if(stage==='linking')lastUploadPercent=Math.max(lastUploadPercent,97);
    else if(stage==='preparing'||stage==='verifying')lastUploadPercent=0;
    else if(stage==='uploading'&&Number.isFinite(actualPercent))
      lastUploadPercent=Math.max(lastUploadPercent,Math.min(95,Math.max(0,actualPercent)));
    const labels={preparing:'Preparing secure PDF upload',verifying:'Verifying staff permissions',
      uploading:'Uploading PDF to private Supabase Storage',
      linking:'Upload received. Linking PDF and saving visa record',
      saved:'Visa PDF successfully uploaded and saved',
      cleanup:'Save rejected. Removing temporary upload'};
    const title=(labels[stage]||'')+(stage?' — '+lastUploadPercent+'%':'');
    if(persistent){
      persistent.hidden=!stage;
      persistent.setAttribute('aria-busy',stage&&stage!=='saved'?'true':'false');
      persistent.textContent=title;
    }
    if(!indicator)return;
    indicator.hidden=!stage;
    const label=indicator.querySelector('[data-ct-upload-label]');
    if(label)label.textContent=title;
    const meter=indicator.querySelector('[role="progressbar"]');
    if(meter){
      meter.setAttribute('aria-valuenow',String(lastUploadPercent));
      meter.setAttribute('aria-valuetext',title);
      const fill=meter.querySelector('.ct-pdf-upload-fill');
      if(fill)fill.style.width=lastUploadPercent+'%';
    }
  }
  async function uploadVisaPdf(file){
    if(visaPdfUploadActive)return;
    const db=window.DB,client=state.client,ordinal=state.ordinal,visa=linkedVisaForCurrent();
    const source=sourceRecord(),uid=window.firebase?.auth?.().currentUser?.uid;
    if(!file||!editable()||state.screen!=='applicant'||!visa)return;
    visaPdfUploadActive=true;
    pdfUploadStage('preparing');
    const stillCurrent=()=>editable()&&window.DB===db&&
      window.firebase?.auth?.().currentUser?.uid===uid&&
      state.screen==='applicant'&&state.ordinal===ordinal&&state.client===client&&
      sourceRecord()===source&&linkedVisaForCurrent()===visa;
    try{
      const version=window.SafwatSupabaseBridge?.currentVersion?.();
      if(!Number.isSafeInteger(version)||version<1)
        throw Error('No confirmed Supabase revision. Refresh before uploading.');
      if(!stillCurrent())throw Error('The applicant context changed during upload.');
      const data=JSON.parse(JSON.stringify(db));
      // The shared backend validates PDF bytes, uploads a private object, saves
      // with CAS, and removes the new object if the DB transaction fails.
      const raw=await window.SafwatSupabaseBridge.prepareWorkspaceForSave(data,version);
      await window.SafwatSupabase.uploadAndLinkVisa(raw,version,visa.id,file,(phase,percent)=>{
        if(authenticated()&&state.client===client&&state.ordinal===ordinal)pdfUploadStage(phase,percent);
      });
      if(!editable()||window.firebase?.auth?.().currentUser?.uid!==uid||
         state.client!==client||state.ordinal!==ordinal)return;
      const remote=await window.SafwatSupabaseBridge.read('safwat/databases/main',true);
      if(!remote?.data)throw Error('Attachment saved but database refresh was unavailable.');
      window.EntCloud._activate(remote.data,false,remote.version);
      if(typeof window._entRefreshAllViews==='function')window._entRefreshAllViews();
      pdfUploadStage('saved',100);
      // Let the completed bar reach 100% before clearing the indicator.
      await new Promise(resolve=>setTimeout(resolve,650));
      visaPdfUploadActive=false;
      pdfUploadStage(null);
      refreshFromLoaded(true);
      pdfMessage('Private visa PDF uploaded to Supabase and linked to this applicant.');
    }catch(error){
      if(authenticated())pdfMessage('Visa PDF not saved: '+(error?.message||'unknown error'));
    }finally{
      visaPdfUploadActive=false;
      pdfUploadStage(null);
      pdfFileInput.value='';
    }
  }
  async function candidateHistory(){
    const source=sourceRecord();
    if(!authenticated()||!source?.candidateProfileId)return;
    const identity=source.candidateProfileId,uid=window.firebase?.auth?.().currentUser?.uid;
    const client=state.client,ordinal=state.ordinal,epoch=++state.historyEpoch,db=window.DB;
    const active=()=>authenticated()&&window.firebase?.auth?.().currentUser?.uid===uid&&
      window.DB===db&&client===state.client&&ordinal===state.ordinal&&
      epoch===state.historyEpoch&&sourceRecord()===source;
    historyContent.replaceChildren(node('p','Loading authorized history…'));
    if(!historyDialog.open)historyDialog.showModal();
    try{
      const result=await window.SafwatSupabase.candidateHistory(identity);
      if(!active())return;
      if(result?.candidateId!==identity||!Array.isArray(result.processes))
        throw Error('Candidate history is not accessible.');
      const fragment=document.createDocumentFragment();
      fragment.append(node('p',String(result.candidateReference||'Candidate ID')+' · '+
        result.processes.length+' authorized process(es)'));
      for(const p of result.processes){
        const section=node('section',undefined,'ct-history-process');
        section.append(node('h4',String(p.caseId||'Process not recorded')));
        for(const [label,value] of [
          ['Client',p.client],['Name',p.name],['Position',p.position],
          ['Stage',p.stage],['Created',p.createdAt],['Visa',p.visaId],
          ['Visa status',p.visaStatus]
        ]){section.append(node('p',label+': '+(value==null||value===''?'Not recorded':String(value))));}
        // Match exact identity, client, case id and timestamp; never use
        // duplicate legacy business IDs as a lookup key by themselves.
        const recs=safeRecords();
        const matches=recs.map((r,i)=>({r,i})).filter(({r})=>r&&
          r.candidateProfileId===identity&&r.client===p.client&&
          r.id===p.caseId&&String(r.createdAt||'')===String(p.createdAt||''));
        if(matches.length===1){
          const view=node('button','Open this process');view.type='button';
          view.addEventListener('click',()=>{if(!active())return;
            historyDialog.close();goApplicant(matches[0].i,true);});
          section.append(view);
        }
        fragment.append(section);
      }
      if(editable()){
        const start=node('button','Start New Process');start.type='button';
        start.addEventListener('click',()=>{if(active())startNewProcess(source);});
        fragment.prepend(start);
      }
      historyContent.replaceChildren(fragment);
    }catch(error){
      if(active())historyContent.replaceChildren(node('p','Unable to load history: '+error.message));
    }
  }
  async function startNewProcess(source){
    if(!editable()||!source?.candidateProfileId||source!==sourceRecord())return;
    const db=window.DB,uid=window.firebase?.auth?.().currentUser?.uid,client=state.client;
    const initialRevision=window.SafwatSupabaseBridge?.currentVersion?.();
    if(!Number.isSafeInteger(initialRevision))return;
    // Explicitly re-confirm identity, and only suggest stable personal details.
    const name=window.prompt('Name for new recruitment process (same permanent Candidate ID):',String(source.name||''));
    if(name===null)return;
    const position=window.prompt('Position for the new recruitment process:', '');
    if(position===null)return;
    if(!name.trim()||!position.trim()){
      historyContent.append(node('p','A candidate name and new position are required.'));return;
    }
    if(!window.confirm('Create a separate recruitment case for this candidate? Previous visa, medical, stage, salary and deployment fields will NOT be copied.'))return;
    if(!editable()||window.DB!==db||state.client!==client||source!==sourceRecord()||
       window.firebase?.auth?.().currentUser?.uid!==uid||
       window.SafwatSupabaseBridge?.currentVersion?.()!==initialRevision)return;
    const used=new Set(db.recruitmentCases.filter(Boolean).map(r=>String(r.id||'')));
    let counter=0;
    for(const key of used){const match=/^RC-(\d+)$/.exec(key);if(match)counter=Math.max(counter,Number(match[1]));}
    let newId;do{newId='RC-'+String(++counter).padStart(6,'0');}while(used.has(newId));
    const stamp=new Date().toISOString();
    const record={id:newId,client,candidateProfileId:source.candidateProfileId,
      name:name.trim(),position:position.trim(),passport:String(source.passport||''),
      nationality:String(source.nationality||''),birthDate:String(source.birthDate||''),
      requestDate:riyadhToday(),createdAt:stamp,updatedAt:stamp,
      stage:'PENDING OFFER LETTER'};
    const beforeAudit=Array.isArray(db.meta?.audit)?db.meta.audit.length:null;
    db.recruitmentCases.push(record);
    if(Array.isArray(db.meta?.audit)){
      db.meta.audit.push({
        id:window.crypto.randomUUID(),action:'create',entity:'recruitmentCase',
        entityId:newId,at:stamp,source:'supabase-r05-reprocessing'
      });
    }
    try{
      const ok=await window.dbSave();
      if(ok!==true)throw Error('Supabase did not confirm the new process.');
      historyDialog.close();state.historyEpoch++;
      if(authenticated()&&window.DB===db&&state.client===client){
        refreshFromLoaded(true);
        $('csStatus').textContent='New recruitment process '+newId+' created under the existing permanent Candidate ID.';
      }
    }catch(error){
      if(db===window.DB){
        const index=db.recruitmentCases.indexOf(record);if(index>=0)db.recruitmentCases.splice(index,1);
        // No local database record or process ID may survive a failed CAS.
        if(beforeAudit!==null&&Array.isArray(db.meta?.audit))db.meta.audit.splice(beforeAudit);
      }
      if(authenticated())historyContent.append(node('p','New process not saved: '+error.message));
    }
  }
  function updateManageActions(){
    const yes=editable();
    $('ctAddApplicant').hidden=!(yes&&state.screen==='project');
    $('ctBatchAddApplicants').hidden=!(yes&&state.screen==='project');
    $('ctEditApplicant').hidden=!(yes&&state.screen==='applicant'&&sourceRecord());
    $('ctEditVisa').hidden=!(yes&&state.screen==='applicant'&&linkedVisaForCurrent());
    $('ctHistory').hidden=!(authenticated()&&state.screen==='applicant'&&sourceRecord()?.candidateProfileId);
  }
  function show(view){
    if(view!=='applicant')closeInlineEditor();
    state.screen=view;updateManageActions();
    directory.hidden=view!=='directory';
    project.hidden=view!=='project';
    profile.hidden=view!=='applicant';
    breadcrumbs();
    // Return keyboard focus to the active view without forcing scroll on every filtered redraw.
    const title=view==='directory' ? picker.querySelector('h3') :
      view==='project' ? $('ctProjectTitle') : $('ctProfileTitle');
    if(title){title.tabIndex=-1;title.focus({preventScroll:true});}
  }
  function scrub(){
    state.historyEpoch++;if(historyDialog.open)historyDialog.close();
    historyContent.replaceChildren();closePdf();
    // Revoke folder authority at session loss; R-01 also uses this handle.
    // There are no browser-held attachment folder permissions in Supabase mode.
    closeInlineEditor();
    revoke();state.client='';state.ordinal=null;state.model=null;state.page=0;
    $('ctRows').replaceChildren();$('ctSearch').value='';criteriaFilters.setRows([],true);
    $('ctFilter').replaceChildren(new Option('All stages',''));
    state.sourceSignature='';
    $('ctProfileBody').replaceChildren();$('ctProfileTitle').textContent='';
    $('ctProfileSubtitle').textContent='';$('ctAvatar').textContent='A';
    $('ctPage').textContent='';$('ctEmpty').hidden=true;$('ctEmpty').textContent='';
    $('ctPrev').disabled=true;
    $('ctNext').disabled=true;$('ctDownload').disabled=true;
    show('directory');
  }
  function goDirectory(push){
    state.historyEpoch++;if(historyDialog.open)historyDialog.close();
    if(!authenticated()){scrub();return;}
    revoke();
    state.client='';state.ordinal=null;state.model=null;state.page=0;
    $('ctRows').replaceChildren();
    state.sourceSignature='';
    $('ctEmpty').hidden=true;$('ctEmpty').textContent='';
    $('ctProfileBody').replaceChildren();
    $('ctSearch').value='';criteriaFilters.setRows([],true);
    $('ctFilter').replaceChildren(new Option('All stages',''));
    show('directory');
    if(push)pushRoute(routeDirectory);
    pageMessage.textContent='Choose a client card to open its applicant tracking table.';
  }
  $('ctHistory').addEventListener('click',()=>void candidateHistory());
    function sourceSignature() {
    if(!authenticated()||!state.client)return '';
    // In-memory copies are updated by the existing authenticated cloud sync.
    // Checking the selected client's records prevents a foreign client's
    // changes from changing this page or a downloaded snapshot.
    const sameClient=record=>record&&String(record.client||'').trim()===state.client;
    return JSON.stringify([
      window.DB.recruitmentCases.filter(sameClient),
      window.DB.visaRecords.filter(sameClient)
    ]);
  }
  function refreshFromLoaded(force) {
    if(!authenticated()||!state.client||inlineActive()||visaPdfUploadActive||
       $('rcOverlay')?.classList.contains('open'))return;
    const stamp=sourceSignature();
    if(!force && stamp===state.sourceSignature)return;
    const screen=state.screen,ordinal=state.ordinal,client=state.client;
    revoke();
    // The original aggregate report is still sourced from the same DB.
    state.restoring=true;
    try { $('csClient').dispatchEvent(new Event('change')); }
    finally { state.restoring=false; }
    goProject(client,false,false);
    if(screen==='applicant' && ordinal!==null)goApplicant(ordinal,false);
    state.sourceSignature=stamp;
    $('csStatus').textContent='Showing the latest records loaded for '+client+
      '. Cloud changes appear after the toolkit receives them.';
  }
  function recordModel(){
    if(!authenticated()||!state.client)throw new Error('Choose an authorized client first.');
    return core.tracking(window.DB,{client:state.client,
      includeNames:true,revealIdentifiers:true});
  }
  function tableCell(row,key){
    const value=row[key] || (key==='stage'||key==='medicalStatus'?'Not recorded':'—');
    const td=node('td',undefined,privateKeys.has(key)?'ct-private-cell':'');
    if(statusKeys.has(key) && (key==='stage'||key==='medicalStatus'||!missing(value))){
      const pill=statusBadge(key,value);
      td.append(node('span',pill.text,pill.cls));
    }else if(missing(value)){
      td.append(node('span',value==='Restricted'?'••••':value==='Not recorded'?'—':value,'ct-missing'));
    }else if(/^\d{4}-\d{2}-\d{2}$/.test(value)){
      td.textContent=formatDate(value);
    }else if(key==='agency'){
      // Agency/office names and license identifiers can be much longer than
      // one table column. A bounded block wraps the entire recorded value
      // instead of painting text beneath the adjacent View button.
      td.classList.add('ct-agency-cell');
      const label=node('span',String(value),'ct-agency-name');
      td.append(label);
    }else td.textContent=String(value);
    return td;
  }
  function renderRows(){
    if(!authenticated() || !state.model) return;
    const query=$('ctSearch').value.trim().toLowerCase(),stage=$('ctFilter').value;
    const filtered=state.model.rows.filter(row=>criteriaFilters.matches(row) && (!stage || row.stage===stage) &&
      (!query || core.columns.some(([key])=>String(row[key]||'').toLowerCase().includes(query))));
    const pages=Math.max(1,Math.ceil(filtered.length/PER_PAGE));
    state.page=Math.max(0,Math.min(state.page,pages-1));
    const frag=document.createDocumentFragment();
    window.SafwatPages?.range('tracker',filtered.length,$('ctRows').closest('.ct-table-scroll'),next=>{
      state.page=next;renderRows();$('ctRows').closest('.ct-table-scroll').scrollTop=0;
    },'',PER_PAGE,state.page);
    for(const row of filtered.slice(state.page*PER_PAGE,(state.page+1)*PER_PAGE)){
      const tr=document.createElement('tr');
      for(const [key] of displayColumns)tr.append(tableCell(row,key));
      const pdfCell=node('td',undefined,'ct-visa-pdf-cell');
      if(row.visaPdfAvailable){
        const pdfBtn=node('button','View','ct-visa-pdf-link');
        pdfBtn.type='button';pdfBtn.dataset.ctPdfOrdinal=String(row.ordinal);
        pdfBtn.setAttribute('aria-label','View visa PDF for '+row.reference);
        pdfCell.append(pdfBtn);
      }else pdfCell.append(node('span','Not uploaded','ct-missing'));
      tr.append(pdfCell);
      const action=node('td',undefined,'ct-action-cell');
      const btn=node('button','View','ct-view');
      btn.type='button';btn.dataset.ctOrdinal=String(row.ordinal);
      btn.setAttribute('aria-label','View '+row.reference);
      action.append(btn);tr.append(action);frag.append(tr);
    }
    $('ctRows').replaceChildren(frag);
    $('ctEmpty').hidden=filtered.length>0;
    $('ctEmpty').textContent=filtered.length ? '' : (state.model.rows.length===0
      ? 'No applicant records are assigned to this client. Visa inventory may still be available in Recruitment overview below.'
      : 'No applicants match the current search or criteria. Clear the filters to see the full client list.');
    $('ctPrev').disabled=state.page===0;
    $('ctNext').disabled=state.page>=pages-1;
    $('ctPage').textContent=filtered.length
      ? (state.page*PER_PAGE+1)+'–'+Math.min((state.page+1)*PER_PAGE,filtered.length)+
        ' of '+filtered.length+' applicants'
      : '0 matching applicants';
    $('ctDownload').disabled=false;
  }
  function projectModel(reset){
    if(reset){state.page=0;$('ctSearch').value='';}
    state.model=recordModel();
    criteriaFilters.setRows(state.model.rows,reset);
    const prior=reset?'':$('ctFilter').value;
    const stages=[...new Set(state.model.rows.map(row=>row.stage))].sort((a,b)=>a.localeCompare(b));
    $('ctFilter').replaceChildren(new Option('All stages',''));
    for(const value of stages)$('ctFilter').add(new Option(value,value));
    $('ctFilter').value=stages.includes(prior)?prior:'';
    $('ctProjectTitle').textContent=state.client;
    $('ctProjectTag').textContent=state.model.count+' applicants';
    $('ctProjectMeta').textContent=state.model.count+' applicants · '+
      (state.model.count?'Open a View link for individual documentation.':'No applicants recorded.');
    renderRows();
  }
  function goProject(client,push,reset=true){
    if(!authenticated())return scrub();
    if(!Array.from($('csClient').options).some(o=>o.value===client))return goDirectory(false);
    if($('csClient').value!==client){
      // Existing report selectors and exports must stay in sync. Trigger only their own listener.
      state.restoring=true;
      try {
        $('csClient').value=client;
        $('csClient').dispatchEvent(new Event('change'));
      } finally { state.restoring=false; }
    }
    const changed=client!==state.client;
    if(changed)revoke();
    state.client=client;state.ordinal=null;
    try{projectModel(changed||reset);}catch(e){goDirectory(false);pageMessage.textContent=e.message;return;}
    show('project');
    state.sourceSignature=sourceSignature();
    if(push)pushRoute(routeClient(client));
  }
  function profileLine(list,label,value,key){
    list.append(node('dt',label));
    const dd=node('dd');
    if(statusKeys.has(key)&&(key==='stage'||key==='medicalStatus'||!missing(value))){
      const pill=statusBadge(key,value);
      dd.append(node('span',pill.text,pill.cls));
    }else if(missing(value)) dd.append(node('span',value==='Restricted'?'••••':value==='Not recorded'?'—':value,'ct-missing'));
    else if(/^\d{4}-\d{2}-\d{2}$/.test(value||'')) dd.textContent=formatDate(value);
    else dd.textContent=String(value);
    list.append(dd);
  }
  function card(title,fields){
    const section=node('section',undefined,'ct-detail-card');
    section.append(node('h3',title));
    const dl=node('dl',undefined,'ct-fields');
    for(const [label,value,key] of fields) profileLine(dl,label,value,key);
    section.append(dl);profileBody.append(section);
    return section;
  }
  function goApplicant(index,push){
    state.historyEpoch++;if(historyDialog.open)historyDialog.close();
    if(!authenticated()||!state.client)return scrub();
    if(inlineActive()&&index!==state.ordinal)closeInlineEditor();
    announceEdit('');
    const fresh=recordModel();
    if(!Number.isSafeInteger(index)||index<0||index>=fresh.rows.length){
      goProject(state.client,false,false);return;
    }
    state.model=fresh;state.ordinal=index;
    const row=fresh.rows[index];
    $('ctProfileTitle').textContent=row.name==='Hidden'?row.reference:row.name;
    $('ctProfileSubtitle').textContent=row.reference+'  ·  '+row.position+'  ·  '+row.nationality;
    $('ctAvatar').textContent=(row.name==='Hidden'?'A':row.name.trim().charAt(0)).toUpperCase()||'A';
    profileBody.replaceChildren();

    card('Passport Details',[
      ['Passport Number',row.passport],['Birth Date',row.birthDate],
      ['Issue Date',row.passportIssue],['Expiry Date',row.passportExpiry]
    ]);
    const med=[
      ['Medical Date',row.medicalDate],['Medical Status',row.medicalStatus,'medicalStatus'],
      ['Medical Result',row.medicalResult],
      ['Biometrics',row.training,'training']
    ];
    card('Medical Information',med);
    card('Additional Information',[
      ['Police Clearance',row.police,'police'],['Tasheer',row.tasheer,'tasheer'],
      ['MOFA Status',row.mofa,'mofa'],['MOFA Application Number',row.mofaApplication],
      ['Team Member',row.agency],
      ['Recruitment Stage',row.stage,'stage']
    ]);
    const visaCard=card('Visa Information',[
      ['Stamping Date',row.actualStamp],['Individual Visa Number',row.individualVisa],
      ['Visa Expiry',row.visaExpiry],['Visa Inventory Status',row.visaStatus],
      ['Visa Document Number',row.visaDocument],['Sponsor ID',row.sponsorId],
      ['Visa Category',row.visaCategory],
      ['Qiwa Visa Date',row.qiwaDate],['Qiwa Expiry',row.qiwaExpiry]
    ]);
    const pdfTools=node('div',undefined,'ct-pdf-tools');
    const pdfStatus=node('p',undefined,'ct-pdf-status');
    pdfStatus.id='ctPdfStatus';
    pdfStatus.setAttribute('role','status');pdfStatus.setAttribute('aria-live','polite');
    const uploadProgress=node('div',undefined,'ct-pdf-upload-progress');
    uploadProgress.id='ctPdfUploadProgress';uploadProgress.hidden=!visaPdfUploadActive;
    const uploadLabel=node('p','Uploading PDF to private storage…');
    uploadLabel.dataset.ctUploadLabel='true';
    const busyBar=node('div',undefined,'ct-upload-meter');
    busyBar.setAttribute('role','progressbar');
    busyBar.setAttribute('aria-label','Visa PDF upload and database save progress');
    busyBar.setAttribute('aria-valuemin','0');busyBar.setAttribute('aria-valuemax','100');
    busyBar.setAttribute('aria-valuenow',String(lastUploadPercent));
    const fill=node('span',undefined,'ct-pdf-upload-fill');
    fill.style.width=lastUploadPercent+'%';
    busyBar.append(fill);uploadProgress.append(uploadLabel,busyBar);
    if(!linkedVisaForCurrent()){
      pdfStatus.textContent='Link an R-01 visa record to this applicant before attaching its PDF.';
    }else{
      pdfStatus.textContent=row.visaPdfAvailable
        ? 'Private visa PDF available for authorized viewing.'
        : 'No private visa PDF attached. You can upload a new PDF to this linked visa.';
      if(row.visaPdfAvailable){
        const viewBtn=node('button','View','ct-manage-action');
        viewBtn.type='button';viewBtn.addEventListener('click',()=>viewVisaPdf(index));
        pdfTools.append(viewBtn);
      }
      if(editable()){
        const uploadBtn=node('button','Upload Visa PDF','ct-manage-action');
        uploadBtn.type='button';
        uploadBtn.addEventListener('click',async()=>{
          if(visaPdfUploadActive||!editable()||!linkedVisaForCurrent())return;
          // Supabase Storage needs no local folder selection or filesystem permission.
          pdfFileInput.click();
        });
        pdfTools.append(uploadBtn);
      }
    }
    visaCard.append(pdfTools,pdfStatus,uploadProgress);
    if(visaPdfUploadActive)pdfUploadStage('uploading',lastUploadPercent);
    card('Flight Information',[
      ['Deployment Date',row.confirmedFlight],
      ['Arrived in Saudi Arabia',row.arrival]
    ]);
    const remark=node('section',undefined,'ct-detail-card ct-remark');
    remark.append(node('h3','Remark'));
    const source=sourceRecord();
    const text=source&&String(source.notes||'').trim();
    remark.append(node('p',text||'No internal remarks recorded.','ct-remark-copy'));
    remark.append(node('p','Authorized editors may update internal remarks from Edit Applicant. Downloaded client reports do not include case notes.','ct-footnote'));
    profileBody.append(remark);
    const audit=core.profile(window.DB,{client:state.client,ordinal:index,
      includeNames:true,revealIdentifiers:true});
    const timeline=node('section',undefined,'ct-detail-card ct-timeline');
    timeline.append(node('h3','Recorded milestones'));
    if(!audit.events.length)timeline.append(node('p','No dated milestones are recorded.','ct-missing'));
    else{
      const list=document.createElement('ol');
      for(const entry of audit.events)list.append(node('li',formatDate(entry.date)+' — '+entry.label));
      timeline.append(list);
    }
    profileBody.append(timeline);
    show('applicant');
    if(push)pushRoute(routeApplicant(state.client,index));
  }
  function restoreRoute(){
    if(!authenticated())return;
    const route=parseRoute();
    if(!route||route.view==='directory')return goDirectory(false);
    goProject(route.client,false);
    if(route.view==='applicant'&&state.client===route.client)goApplicant(route.ordinal,false);
  }
  $('csProjects').addEventListener('click',event=>{
    if(event.target.closest('button.cs-project') && authenticated()){
      // The legacy card handler updates csClient before delegated bubbling completes.
      goProject($('csClient').value,true);
    }
  });
  $('ctBatchAddApplicants').addEventListener('click',()=>{
    if(!editable()||!state.client||state.screen!=='project'||inlineActive())return;
    if(typeof window.openBulkAddCaseForm!=='function'){
      $('csStatus').textContent='Batch Add Applicants is unavailable. Refresh the workspace and retry.';
      return;
    }
    // The shared R-02 importer is reused, but with an immutable exact-client
    // scope, safe preview, duplicate review and one confirmed database save.
    const result=window.openBulkAddCaseForm(state.client);
    if(result===false)$('csStatus').textContent='Batch Add Applicants could not start for this project.';
  });
  $('ctAddApplicant').addEventListener('click',()=>{
    if(inlineActive()&&addingApplicant)return closeInlineEditor();
    if(!editable()||!state.client||state.screen!=='project')return;
    if(typeof window._entEditCase!=='function'||!caseOverlay){
      $('csStatus').textContent='Candidate editor unavailable. Try R-02.';return;
    }
    const selectedClient=state.client;
    try{
      // The R-02 authorized editor must be mounted inside the VISIBLE R-05
      // project, not the hidden applicant profile or global backdrop.
      project.insertBefore(inlineEditor,report);
      inlineEditor.hidden=false;
      inlineEditor.append(caseOverlay);
      caseOverlay.classList.add('rc-inline');
      const result=window._entEditCase(null);
      if(result===false||!caseOverlay.classList.contains('open')||!$('rc_client')){
        closeInlineEditor();$('csStatus').textContent='Unable to open Add Applicant. Refresh and try again.';return;
      }
      const input=$('rc_client');
      input.value=selectedClient;
      input.dispatchEvent(new Event('input',{bubbles:true}));
      addingApplicant=true;
      $('ctAddApplicant').textContent='Close new applicant';
      inlineEditor.scrollIntoView({block:'nearest',behavior:'instant'});
      $('rc_name')?.focus({preventScroll:true});
    }catch(error){
      console.error('[R-05] Unable to open new applicant',error);
      closeInlineEditor();$('csStatus').textContent='Could not open Add Applicant; try R-02.';
    }
  });
  $('ctEditApplicant').addEventListener('click',()=>{
    if(inlineActive())return closeInlineEditor();
    if(!editable())return announceEdit('Editing requires an approved, verified editor or administrator session.');
    const rec=sourceRecord();
    if(!rec||!rec.id)return announceEdit('Applicant reference is missing. Refresh records and try again.');
    if(typeof window._entEditCase!=='function'||!caseOverlay)
      return announceEdit('The candidate form did not load. Refresh the toolkit and try again.');
    try{
      // Mount first, so even a slow or failed legacy initialization cannot
      // leave a full-screen dark backdrop over the staff's R-05 profile.
      inlineEditor.hidden=false;
      inlineEditor.append(caseOverlay);
      caseOverlay.classList.add('rc-inline');
      // Reuse R-02's authorized form, validation, conflict handling and save.
      const result=window._entEditCase(rec);
      if(result===false||!caseOverlay.classList.contains('open')||!$('rc_name')){
        closeInlineEditor();
        return announceEdit('Unable to open the applicant form. Refresh records or use R-02 Recruitment Pipeline.');
      }
      profileBody.hidden=true;
      notice.hidden=true;
      $('ctEditApplicant').textContent='Close editor';
      announceEdit('');
      inlineEditor.scrollIntoView({block:'start',behavior:'instant'});
      $('rc_name').focus({preventScroll:true});
    }catch(error){
      console.error('[R-05] Unable to show selected applicant editor',error);
      closeInlineEditor();
      announceEdit('The applicant form could not be displayed. Refresh records or use R-02 Recruitment Pipeline.');
    }
  });
  $('ctEditVisa').addEventListener('click',()=>{
    if(!editable())return;const visa=linkedVisaForCurrent();
    if(visa&&typeof window.openVisaForm==='function')window.openVisaForm(visa.id);
  });
  document.addEventListener('safwat:case-save',event=>{
    if(event.detail?.outcome!=='saved'||!authenticated()||!state.client)return;
    try{refreshFromLoaded(true);}catch(_){}
  });
  document.addEventListener('safwat:case-batch-save',event=>{
    if(!authenticated()||!state.client)return;
    if(event.detail?.client && event.detail.client!==state.client)return;
    try{refreshFromLoaded(true);}catch(_){}
    $('csStatus').textContent=event.detail?.count+' applicant(s) confirmed saved for '+state.client+'.';
  });
  $('ctBackToDirectory').addEventListener('click',()=>goDirectory(true));
  $('ctClose').addEventListener('click',()=>goProject(state.client,true,false));
  $('ctRows').addEventListener('click',event=>{
    const pdfButton=event.target.closest('button[data-ct-pdf-ordinal]');
    if(pdfButton){viewVisaPdf(Number(pdfButton.dataset.ctPdfOrdinal));return;}
    const button=event.target.closest('button[data-ct-ordinal]');
    if(button)goApplicant(Number(button.dataset.ctOrdinal),true);
  });
  pdfFileInput.addEventListener('change',()=>{
    const file=pdfFileInput.files?.[0];
    if(file)uploadVisaPdf(file);
  });
  $('ctPdfClose').addEventListener('click',closePdf);
  pdfDialog.addEventListener('close',closePdf);
  pdfDialog.addEventListener('cancel',event=>{event.preventDefault();closePdf();});
  $('ctSearch').addEventListener('input',()=>{state.page=0;renderRows();});
  $('ctFilter').addEventListener('change',()=>{state.page=0;renderRows();});
  $('ctPrev').addEventListener('click',()=>{state.page--;renderRows();});
  $('ctNext').addEventListener('click',()=>{state.page++;renderRows();});
  // Existing R-05 client selection remains functional inside the project screen.
  $('csClient').addEventListener('change',()=>{
    if(state.restoring)return;
    if(!authenticated())return scrub();
    if($('csClient').value)goProject($('csClient').value,true);
    else goDirectory(true);
  });
  // Expand the original aggregate report before the existing print handler runs.
  const printButton=$('csPrint');
  let overviewWasOpen=false;
  if(printButton)printButton.addEventListener('click',()=>{
    overviewWasOpen=overview.open;
    overview.open=true;
  },true);
  window.addEventListener('afterprint',()=>{overview.open=overviewWasOpen;});
  $('ctRefresh').addEventListener('click',()=>refreshFromLoaded(true));
  $('ctCopyInternal').addEventListener('click',async()=>{
    if(!authenticated()||!state.client)return scrub();
    // This link is inside the staff-only app; it conveys no access rights.
    const url=window.location.origin+window.location.pathname+routeClient(state.client);
    try{
      if(!navigator.clipboard?.writeText)throw Error('Secure clipboard is unavailable');
      await navigator.clipboard.writeText(url);
      $('csStatus').textContent='Copied staff-only live link for '+state.client+
        '. Recipients must already have an approved Safwat staff account.';
    }catch(_){
      $('csStatus').textContent='Unable to copy. Use the current project URL from the address bar, and share only with approved internal staff.';
    }
  });
  // Poll only the active, authorized client screen. This reads the toolkit's
  // already-synced DB; it never performs extra database reads or publishes data.
  window.setInterval(()=>{
    if(!document.hidden&&panel.classList.contains('active')&&state.screen!=='directory'
       &&authenticated()){
      try{refreshFromLoaded(false);}catch(_){/* retain existing data on transient load */}
    }
  },20000);
  document.addEventListener('visibilitychange',()=>{
    if(!document.hidden&&panel.classList.contains('active')&&authenticated()){
      try{refreshFromLoaded(false);}catch(_){/* the user can use Refresh records */}
    }
  });
  let exportingPortable=false;
  $('ctDownload').addEventListener('click',async()=>{
    if(!authenticated()||!state.client)return scrub();
    if(exportingPortable)return;
    const client=state.client,uid=window.firebase?.auth?.().currentUser?.uid;
    exportingPortable=true;$('ctDownload').disabled=true;
    const pdfPagesByOrdinal={};let bytesTotal=0,renderedBytes=0,missing=0;
    try{
      const rows=core.tracking(window.DB,{client,includeNames:true,revealIdentifiers:true}).rows;
      for(const row of rows){
        if(!row.visaPdfAvailable)continue;
        if(!authenticated()||state.client!==client||window.firebase?.auth?.().currentUser?.uid!==uid)
          throw Error('Your account or client changed; no report was created.');
        const visa=pdfVisaForOrdinal(row.ordinal);
        if(!visa?.visaCopyStoragePath){missing++;continue;}
        $('csStatus').textContent='Preparing portable report: reading visa '+
          (Object.keys(pdfPagesByOrdinal).length+missing+1)+'…';
        try{
          const blob=await window.SafwatSupabase.viewVisaPdf(visa.visaCopyStoragePath);
          if(blob.size>15*1024*1024||bytesTotal+blob.size>45*1024*1024){missing++;continue;}
          const pages=await window.SafwatVisaPdfRenderer.render(blob,{
            maxPages:30,
            isCurrent:()=>authenticated()&&state.client===client&&window.firebase?.auth?.().currentUser?.uid===uid,
            onPage:(page,total)=>{$('csStatus').textContent='Rendering offline visa pages: '+page+' / '+total;}
          });
          const size=pages.reduce((sum,page)=>sum+page.length,0);
          if(renderedBytes+size>60*1024*1024){missing++;continue;}
          bytesTotal+=blob.size;renderedBytes+=size;
          pdfPagesByOrdinal[row.ordinal]=pages;
        }catch(_){missing++;}
      }
      if(!authenticated()||state.client!==client||window.firebase?.auth?.().currentUser?.uid!==uid)
        throw Error('The current account/client changed; report export cancelled.');
      const html=core.exportHtml(window.DB,{client,includeNames:true,pdfPagesByOrdinal});
      revoke();state.download=URL.createObjectURL(new Blob([html],{type:'text/html;charset=utf-8'}));
      const a=document.createElement('a');
      a.download='Safwat-Applicants-'+client.replace(/[^a-z0-9_-]/gi,'-').slice(0,60)+'.html';
      a.href=state.download;a.click();
      $('csStatus').textContent='Downloaded confidential portable HTML with '+
        Object.keys(pdfPagesByOrdinal).length+' visa document(s) with plugin-free image previews'+
        (missing?' ('+missing+' unavailable, oversized or beyond the page limit).':'')+
        '. Anyone with this HTML can click View immediately offline; share only with authorized recipients.';
    }catch(e){$('csStatus').textContent='Unable to export: '+e.message;}
    finally{exportingPortable=false;$('ctDownload').disabled=false;}
  });
  const tab=document.querySelector('[data-tab="client-status"]');
  if(tab)tab.addEventListener('click',()=>{
    if(!authenticated())return scrub();
    restoreRoute();
  });
  window.addEventListener('popstate',()=>{
    if(authenticated() && panel.classList.contains('active'))restoreRoute();
  });
  window.addEventListener('hashchange',()=>{
    if(authenticated() && panel.classList.contains('active'))restoreRoute();
  });
  new MutationObserver(()=>{
    if(!panel.classList.contains('active')&&inlineActive())closeInlineEditor();
  }).observe(panel,{attributes:true,attributeFilter:['class']});
  new MutationObserver(()=>{
    const now=authenticated();
    if(!now){
      if(state.active || state.model || state.download || profileBody.children.length) scrub();
    }else if(!state.active && window.location.hash.startsWith('#r05')){
      if(tab && !panel.classList.contains('active'))tab.click();
      else restoreRoute();
    }
    state.active=now;
  }).observe(document.body,{attributes:true,attributeFilter:['class']});
  scrub();
})();

