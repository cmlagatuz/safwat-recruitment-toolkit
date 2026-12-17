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
  const displayColumns = core.columns.filter(([key]) =>
    !['position','visaStatus'].includes(key));
  const statusKeys = new Set(['police','tasheer','mofa','training','manpower','medicalExpired',
    'medicalStatus','stage']);
  const privateKeys = new Set(['passport','birthDate','passportIssue','passportExpiry',
    'medicalResult','medicalExpiry','medicalDate','individualVisa']);
  const state = { client:'', screen:'directory', ordinal:null, model:null,
    page:0, download:null, active:false, restoring:false, sourceSignature:'' };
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
    if(/progress|processing|under review|scheduled/.test(text)) return 'ct-status-info';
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
  pdfDialog.innerHTML='<div class="ct-pdf-head"><strong>Visa PDF preview — internal staff only</strong>'+
    '<button type="button" id="ctPdfClose" class="secondary">Close</button></div>'+
    '<iframe id="ctPdfFrame" title="Selected visa PDF" referrerpolicy="no-referrer"></iframe>';
  const pdfFileInput=node('input');
  pdfFileInput.id='ctVisaPdfInput';
  pdfFileInput.type='file';pdfFileInput.accept='.pdf,application/pdf';pdfFileInput.hidden=true;
  portal.append(crumb,directory,project,profile,pdfDialog,pdfFileInput);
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
    '<button type="button" class="ct-manage-action" id="ctAddApplicant" hidden>Add Applicant</button>';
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

  const headers=displayColumns.concat([['visaPdf','Visa PDF'],['action','Actions']]);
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
    '<button type="button" class="ct-manage-action secondary" id="ctEditVisa" hidden>Edit Linked Visa</button></div>';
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
  const notice=node('p','Approved editors can update this record here. R-01 and R-02 continue to use the same database and access permissions.','ct-footnote');
  profile.append(notice);
  // R-05 hosts the existing authorized R-02 case form inside the applicant
  // profile. Avoid the full-screen modal/backdrop, which can display with
  // no visible card in the production R-05 page.
  const inlineEditor=node('section',undefined,'ct-inline-editor');
  inlineEditor.id='ctInlineEditor';
  inlineEditor.hidden=true;
  inlineEditor.setAttribute('aria-label','Edit applicant details');
  profile.insertBefore(inlineEditor,profileBody);
  const caseOverlay=$('rcOverlay');
  const overlayHome=caseOverlay?.parentNode||document.body;
  const overlayNext=caseOverlay?.nextSibling||null;
  const inlineActive=()=>!!caseOverlay&&inlineEditor.contains(caseOverlay);
  function restoreInlineEditor(){
    if(!inlineActive())return;
    caseOverlay.classList.remove('rc-inline');
    if(overlayNext?.parentNode===overlayHome)overlayHome.insertBefore(caseOverlay,overlayNext);
    else overlayHome.append(caseOverlay);
    inlineEditor.hidden=true;
    profileBody.hidden=false;
    notice.hidden=false;
    $('ctEditApplicant').textContent='Edit Applicant';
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
    $('ctPdfFrame').removeAttribute('src');
    if(currentPdfUrl){URL.revokeObjectURL(currentPdfUrl);currentPdfUrl=null;}
  }
  function pdfMessage(message){
    const field=$('ctPdfStatus');
    if(field)field.textContent=message;
    else if(authenticated())$('csStatus').textContent=message;
  }
  async function viewVisaPdf(ordinal){
    if(!authenticated())return scrub();
    const startingClient=state.client, visa=pdfVisaForOrdinal(ordinal);
    if(!pdfCore.available(visa)){pdfMessage('No PDF is recorded for this applicant.');return;}
    try{
      // The existing R-01 file attachment backend is a browser-selected folder,
      // not Firebase Storage. File names never become public URLs.
      const folder=window.ATTACHMENTS_DIR_HANDLE ||
        (typeof window.ensureAttachmentsDir==='function' &&
          await window.ensureAttachmentsDir());
      if(!folder){pdfMessage('Select the original attachments folder to view this PDF.');return;}
      const handle=await folder.getFileHandle(visa.visaCopyFileName);
      const file=await handle.getFile();
      const bytes=await file.arrayBuffer();
      pdfCore.validate({name:visa.visaCopyOriginalName||visa.visaCopyFileName,
        type:file.type,size:file.size},bytes);
      if(!authenticated()||state.client!==startingClient||
        pdfVisaForOrdinal(ordinal)!==visa){pdfMessage('Applicant context changed; reopen the PDF.');return;}
      closePdf();
      currentPdfUrl=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'}));
      $('ctPdfFrame').src=currentPdfUrl;
      pdfDialog.showModal();
    }catch(error){
      pdfMessage('Visa PDF unavailable from this computer. Choose the same attachments folder used at upload. ('+
        (error && error.name==='NotFoundError'?'File not found':(error?.message||'Cannot open file'))+')');
    }
  }
  async function uploadVisaPdf(file){
    const originalDb=window.DB, originalClient=state.client, ordinal=state.ordinal;
    const source=sourceRecord(),visa=linkedVisaForCurrent();
    if(!file||!editable()||state.screen!=='applicant'||!visa)return;
    const sessionUid=window.firebase?.auth?.().currentUser?.uid;
    const stillCurrent=()=>editable()&&window.DB===originalDb&&
      window.firebase?.auth?.().currentUser?.uid===sessionUid&&
      state.screen==='applicant'&&state.ordinal===ordinal&&state.client===originalClient&&
      sourceRecord()===source&&linkedVisaForCurrent()===visa;
    let folder=null,created=null,prior=null,assigned=false;
    try{
      const bytes=await file.arrayBuffer();
      pdfCore.validate(file,bytes);
      if(!stillCurrent())throw Error('The applicant or account changed during upload.');
      folder=window.ATTACHMENTS_DIR_HANDLE;
      if(!folder)throw Error('Choose the attachments folder first, then select the PDF again.');
      const uuid=window.crypto?.randomUUID?.()||
        Array.from(window.crypto.getRandomValues(new Uint8Array(16)),x=>x.toString(16).padStart(2,'0')).join('');
      const name=pdfCore.fileName(Date.now(),uuid);
      created=await folder.getFileHandle(name,{create:true});
      const writable=await created.createWritable();
      try{await writable.write(bytes);}finally{await writable.close();}
      if(!stillCurrent())throw Error('The applicant or account changed during upload.');
      prior={visaCopyFileName:visa.visaCopyFileName,
        visaCopyOriginalName:visa.visaCopyOriginalName,
        visaCopyUploadedAt:visa.visaCopyUploadedAt};
      visa.visaCopyFileName=name;visa.visaCopyOriginalName=file.name;
      visa.visaCopyUploadedAt=new Date().toISOString();assigned=true;
      if(typeof window.dbSave!=='function'||await window.dbSave()!==true)
        throw Error('The database did not confirm the saved attachment reference.');
      if(!stillCurrent())return;
      pdfMessage('Visa PDF attached. The original PDF remains in your selected folder, not in Firebase cloud storage.');
      refreshFromLoaded(true);
    }catch(error){
      if(assigned&&visa&&prior&&window.DB===originalDb){
        for(const [key,value] of Object.entries(prior)){
          if(value===undefined)delete visa[key]; else visa[key]=value;
        }
      }
      if(created&&folder&&typeof folder.removeEntry==='function')
        try{await folder.removeEntry(created.name);}catch(_){}
      if(authenticated())pdfMessage('Visa PDF not saved: '+(error?.message||'unknown error'));
    }finally{pdfFileInput.value='';}
  }
  function updateManageActions(){
    const yes=editable();
    $('ctAddApplicant').hidden=!(yes&&state.screen==='project');
    $('ctEditApplicant').hidden=!(yes&&state.screen==='applicant'&&sourceRecord());
    $('ctEditVisa').hidden=!(yes&&state.screen==='applicant'&&linkedVisaForCurrent());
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
    closePdf();
    // Revoke folder authority at session loss; R-01 also uses this handle.
    if(!authenticated())window.ATTACHMENTS_DIR_HANDLE=null;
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
    if(!authenticated()||!state.client||inlineActive())return;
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
    for(const row of filtered.slice(state.page*PER_PAGE,(state.page+1)*PER_PAGE)){
      const tr=document.createElement('tr');
      for(const [key] of displayColumns)tr.append(tableCell(row,key));
      const pdfCell=node('td',undefined,'ct-visa-pdf-cell');
      if(row.visaPdfAvailable){
        const pdfBtn=node('button','View Visa PDF','ct-visa-pdf-link');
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
  function renderCandidateHistory(source){
    const section=node('section',undefined,'ct-detail-card ct-candidate-history');
    section.append(node('h3','Candidate History & Reprocessing'));
    const engine=window.SafwatCandidateHistoryCore;
    if(!source||!engine){
      section.append(node('p','Candidate history is not available.','ct-missing'));
      profileBody.append(section);return;
    }
    try {
      // Before the Supabase cutover the legacy source may contain unrelated
      // clients; retain R-05 same-client isolation. After cutover, Supabase
      // RLS has already scoped the cases loaded into window.DB.
      const supabaseActive=window.SafwatBackendMode==='supabase'&&!!window.SafwatSupabase;
      const allowedClients=supabaseActive
        ? [...new Set(window.DB.recruitmentCases.filter(Boolean).map(c=>String(c.client||'')))]
        : [state.client];
      const result=engine.history(window.DB,source,{allowedClients});
      if(!result.available){
        section.append(node('p','History will be available when this record receives its permanent Candidate ID during the Supabase migration. No passport or name matching is performed.','ct-missing'));
        profileBody.append(section);return;
      }
      const identity=node('p','Permanent Candidate ID: '+result.candidateProfileId,'ct-candidate-id');
      section.append(identity);
      section.append(node('p',result.processCount+' recorded process'+(result.processCount===1?'':'es')+
        ' · '+result.previousCount+' previous · History is kept separate from current milestones.','ct-history-summary'));
      const list=node('ol',undefined,'ct-history-list');
      result.processes.forEach((entry,i)=>{
        const item=node('li',undefined,'ct-history-item');
        const head=node('div',undefined,'ct-history-head');
        head.append(node('strong',entry.current?'Current process':'Previous process '+(i+1)));
        head.append(node('span',entry.stage||'Stage not recorded','ct-history-stage'));
        item.append(head);
        item.append(node('p',
          'Reference: '+(entry.caseId||'Not recorded')+' · Client: '+entry.client+
          ' · Started: '+(entry.date||'Not recorded'),'ct-history-meta'));
        item.append(node('p',
          'Visa: '+(entry.visa?.id||'Not linked')+' · Position: '+(entry.position||'Not recorded'),
          'ct-history-meta'));
        if(!entry.current){
          const open=node('button','View this process','ct-history-open');
          open.type='button';
          open.addEventListener('click',()=>{
            if(!authenticated()||!result.candidateProfileId)return scrub();
            const rows=window.DB.recruitmentCases.filter(c=>c&&String(c.client||'').trim()===entry.client)
              .sort((a,b)=>String(a.id||'').localeCompare(String(b.id||''),'en',{sensitivity:'base'}));
            const position=rows.findIndex(rec=>rec===entry.row&&
              engine.identity(rec)===result.candidateProfileId);
            if(position<0)return announceEdit('The historical process changed. Refresh and reopen the applicant.');
            if(entry.client!==state.client)goProject(entry.client,false,false);
            if(state.client===entry.client)goApplicant(position,true);
          });
          item.append(open);
        }
        list.append(item);
      });
      section.append(list);
      if(supabaseActive&&editable()&&typeof window._entStartNewProcess==='function'){
        const start=node('button','Start New Process','ct-manage-action ct-new-process');
        start.type='button';
        start.addEventListener('click',()=>{
          if(!authenticated()||sourceRecord()!==source)return announceEdit('Reopen the candidate before starting a new process.');
          if(window._entStartNewProcess(source)!==true)
            announceEdit('Unable to open the new-process form. Try again from R-02.');
        });
        section.append(start);
        section.append(node('p','Only personal identifiers are prefilled. The new visa, dates, stages and documents are recorded separately.','ct-footnote'));
      }
      if(supabaseActive&&typeof window.SafwatSupabase.candidateHistory==='function'){
        // A second, server-side check supplies the canonical CAN- reference;
        // never use a name/passport search to infer cross-client history.
        window.SafwatSupabase.candidateHistory(result.candidateProfileId).then(info=>{
          if(info?.candidateId===result.candidateProfileId&&
            section.isConnected&&sourceRecord()===source&&authenticated()){
            identity.textContent='Permanent Candidate ID: '+info.candidateReference;
          }
        }).catch(()=>{ /* identity UUID remains available without an RPC response */ });
      }
    }catch(error){
      section.append(node('p','Candidate history unavailable: '+error.message,'ct-missing'));
    }
    profileBody.append(section);
  }
  function goApplicant(index,push){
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
    if(!linkedVisaForCurrent()){
      pdfStatus.textContent='Link an R-01 visa record to this applicant before attaching its PDF.';
    }else{
      pdfStatus.textContent=row.visaPdfAvailable
        ? 'A PDF is referenced. Select its original attachments folder to view it.'
        : 'No visa PDF attached. Files remain in your selected local folder, not shared cloud storage.';
      if(row.visaPdfAvailable){
        const viewBtn=node('button','View Visa PDF','ct-manage-action');
        viewBtn.type='button';viewBtn.addEventListener('click',()=>viewVisaPdf(index));
        pdfTools.append(viewBtn);
      }
      if(editable()){
        const uploadBtn=node('button','Upload Visa PDF','ct-manage-action');
        uploadBtn.type='button';
        uploadBtn.addEventListener('click',async()=>{
          if(!editable()||!linkedVisaForCurrent())return;
          if(!window.ATTACHMENTS_DIR_HANDLE){
            const folder=typeof window.ensureAttachmentsDir==='function'&&
              await window.ensureAttachmentsDir();
            if(!folder){pdfMessage('Select an attachments folder before uploading.');return;}
          }
          pdfFileInput.click();
        });
        pdfTools.append(uploadBtn);
      }
    }
    visaCard.append(pdfTools,pdfStatus);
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
    renderCandidateHistory(source);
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
  $('ctAddApplicant').addEventListener('click',()=>{
    if(!editable()||!state.client)return;
    if(typeof window._entEditCase!=='function'){$('csStatus').textContent='Candidate editor unavailable. Try R-02.';return;}
    window._entEditCase(null);
    const input=$('rc_client');if(input&&$('rcOverlay')?.classList.contains('open')){input.value=state.client;input.dispatchEvent(new Event('input',{bubbles:true}));}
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
  $('ctDownload').addEventListener('click',()=>{
    if(!authenticated()||!state.client)return scrub();
    try{
      const html=core.exportHtml(window.DB,{
        client:state.client,includeNames:true
      });
      revoke();state.download=URL.createObjectURL(new Blob([html],{type:'text/html;charset=utf-8'}));
      const a=document.createElement('a');
      a.download='Safwat-Applicants-'+state.client.replace(/[^a-z0-9_-]/gi,'-').slice(0,60)+'.html';
      a.href=state.download;a.click();
      $('csStatus').textContent='Downloaded '+state.client+
        ' offline snapshot with passport and MOFA application numbers. Verify the intended recipient before sharing.';
    }catch(e){$('csStatus').textContent='Unable to export: '+e.message;}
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
    if(!panel.classList.contains('active'))closeInlineEditor();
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
