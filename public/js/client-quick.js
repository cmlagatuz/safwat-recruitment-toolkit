/* R-05 per-candidate spreadsheet/Excel updates. Uses the same confirmed cloud coordinator. */
(function(){
 'use strict';
 const Q=window.SafwatR05QuickCore,C=window.SafwatR05BulkCore,panel=document.getElementById('panel-client-status');
 const bar=panel?.querySelector('.cm-toolbar'),$=id=>document.getElementById(id);
 if(!Q||!C||!panel||!bar)return;
 const make=(t,s,cls)=>{const el=document.createElement(t);if(s!==undefined)el.textContent=String(s);if(cls)el.className=cls;return el;};
 const scope='safwat/databases/main',state={client:'',prepared:null,saving:false};
 const client=()=>String($('csClient')?.value||'').trim();
 function actor(){
   if(!document.body.classList.contains('ent-authenticated')||!Array.isArray(window.DB?.recruitmentCases))return null;
   try{const u=window.firebase?.auth?.().currentUser,p=window.EntRbac?.myRecord;
     return u?.uid&&u.emailVerified===true&&!u.isAnonymous&&p&&!p.disabled&&
       (!p.uid||p.uid===u.uid)&&['editor','admin'].includes(p.role)?u:null;
   }catch(_){return null;}
 }
 const trigger=make('button','Quick Edit / Excel Update','cm-secondary');trigger.type='button';trigger.id='cqOpen';bar.insertBefore(trigger,bar.querySelector('span'));
 const overlay=make('div',undefined,'cm-overlay');overlay.id='cqOverlay';overlay.hidden=true;
 overlay.innerHTML='<section class="cm-dialog" role="dialog" aria-modal="true" aria-labelledby="cqTitle">'+
   '<div class="cm-heading"><div><p class="cm-muted">R-05 / Per-applicant data entry</p><h2 id="cqTitle">Quick Edit / Excel Update</h2><p id="cqClient" class="cm-muted"></p></div>'+
   '<button id="cqClose" type="button" class="cm-secondary">Close</button></div>'+
   '<p class="cm-muted">Use a Passport Number column and any of the supported R-05 field headers. Every row applies only to its exact matching candidate. Empty cells mean leave unchanged; enter [CLEAR] to remove an existing value.</p>'+
   '<label for="cqPaste">Paste Excel cells (tab-separated) or CSV with headers</label>'+
   '<textarea id="cqPaste" spellcheck="false" rows="6" placeholder="Passport Number&#9;Tasheer&#9;Medical Fit Date&#10;SAMPLEPASS001&#9;Completed&#9;2026-12-15"></textarea>'+
   '<div class="cm-actions"><label for="cqFile" class="cm-muted">Or choose a local Excel/CSV file:</label><input type="file" id="cqFile" accept=".xlsx,.xls,.xlsm,.csv,.tsv,.txt">'+
   '<button id="cqTemplate" type="button" class="cm-secondary">Download CSV template</button></div>'+
   '<p class="cm-muted">Files are processed in your browser. Unmatched, duplicate or invalid records block the entire update; there is no automatic candidate creation.</p>'+
   '<div class="cm-actions"><button id="cqPreview" type="button" class="cm-secondary">Review Applicant Changes</button>'+
   '<button id="cqApply" type="button" class="cm-primary" disabled>Save Verified Updates</button></div>'+
   '<p id="cqStatus" class="cm-status" role="status" aria-live="polite"></p>'+
   '<div id="cqPreviewResult" class="cm-preview"></div>'+
   '<p class="cm-muted">Each batch is limited to 200 applicants and uses one revision-checked cloud save.</p></section>';
 panel.append(overlay);
 const say=(text,bad)=>{$('cqStatus').textContent=text;$('cqStatus').classList.toggle('cm-error',!!bad);};
 function invalidate(){state.prepared=null;$('cqApply').disabled=true;$('cqPreviewResult').replaceChildren();}
 function clear(){invalidate();$('cqPaste').value='';$('cqFile').value='';say('Paste a spreadsheet or choose an Excel file, then preview.');}
 function close(){if(state.saving)return;overlay.hidden=true;clear();trigger.focus({preventScroll:true});}
 function visible(){
   if((!actor()||$('ctProject').hidden)&&!overlay.hidden&&!state.saving)close();
   if(client()!==state.client){state.client=client();if(!overlay.hidden&&!state.saving)clear();}
 }
 function open(){
   visible();if(!actor()||$('ctProject').hidden)return;
   state.client=client();clear();$('cqClient').textContent='Selected client: '+state.client;overlay.hidden=false;$('cqPaste').focus();
 }
 async function rows(){
   const file=$('cqFile').files[0];
   if(!file)return Q.parseDelimited($('cqPaste').value);
   if(file.size>5*1024*1024)throw Error('Excel files must be 5 MB or less.');
   const ext=(file.name.split('.').pop()||'').toLowerCase();
   if(ext==='csv'||ext==='tsv'||ext==='txt')return Q.parseDelimited(await file.text());
   if(!['xlsx','xls','xlsm'].includes(ext))throw Error('Choose an Excel, CSV or TSV file.');
   const xlsx=window.XLSX;
   if(!xlsx?.read||!xlsx.utils?.sheet_to_json)throw Error('The browser Excel reader is unavailable. Paste the cells from Excel instead.');
   const workbook=xlsx.read(await file.arrayBuffer(),{type:'array'});
   const sheet=workbook.Sheets[workbook.SheetNames[0]];
   if(!sheet)throw Error('This workbook does not contain a readable worksheet.');
   return xlsx.utils.sheet_to_json(sheet,{header:1,defval:'',raw:false});
 }
 function previewTable(plan){
   const result=$('cqPreviewResult');result.replaceChildren();
   result.append(make('h3','Review proposed changes'));
   result.append(make('p',plan.selectedCount+' applicants matched; '+plan.changedCount+' candidates and '+plan.changes.length+' field values will change.'));
   const table=document.createElement('table');table.innerHTML='<thead><tr><th>Candidate ID</th><th>Field</th><th>Before</th><th>After</th></tr></thead>';
   const body=document.createElement('tbody');
   for(const change of plan.changes.slice(0,100)){
     const tr=document.createElement('tr');
     [change.id,change.label,change.before==null||change.before===''?'—':change.before,
       change.after==null||change.after===''?'(clear)':change.after].forEach(x=>tr.append(make('td',x)));
     body.append(tr);
   }
   table.append(body);const wrap=make('div',undefined,'cm-scroll');wrap.append(table);result.append(wrap);
   if(plan.changes.length>100)result.append(make('p','Showing first 100 changed fields; all '+plan.changes.length+' are included.','cm-muted'));
 }
 async function preview(){
   invalidate();
   const user=actor();
   if(!user||state.client!==client())return say('Open a valid editor session for the selected client.',true);
   $('cqPreview').disabled=true;
   try{
     const list=await rows();
     if(!actor()||state.client!==client())throw Error('Session/client changed during file processing. Retry.');
     const plan=Q.preview(window.DB,state.client,list);
     if(!plan.changes.length)return say('All supplied values are already current; nothing to save.');
     const persist=window.SafwatPersistence,v=persist?.versionFor(window.DB,scope),signature=persist?.signature(window.DB);
     if(!window._entCloudMode||!Number.isInteger(v)||!signature)throw Error('A confirmed cloud database revision is required.');
     state.prepared={db:window.DB,plan,uid:user.uid,client:state.client,version:v,signature};
     previewTable(plan);$('cqApply').disabled=false;
     say('Preview ready. Review the candidate IDs and all proposed changes before saving.');
   }catch(e){say(e.message,true);}finally{$('cqPreview').disabled=false;}
 }
 async function save(){
   const p=state.prepared;if(!p||state.saving)return;
   const user=actor(),persist=window.SafwatPersistence;
   if(!user||user.uid!==p.uid||client()!==p.client||window.DB!==p.db||!window._entCloudMode||
       persist?.versionFor(window.DB,scope)!==p.version||persist?.signature(window.DB)!==p.signature){
     invalidate();say('Session or data changed. Preview again before saving.',true);return;
   }
   if(typeof window.dbSave!=='function')return say('Cloud save coordinator unavailable.',true);
   state.saving=true;$('cqApply').disabled=true;$('cqClose').disabled=true;let undo=null,hadAudit=false,oldAudit=null;
   try{
     undo=C.apply(window.DB,p.plan);
     hadAudit=Array.isArray(window.DB.meta?.audit);if(hadAudit)oldAudit=window.DB.meta.audit.slice();
     if(typeof window.Audit?.push==='function')window.Audit.push('bulk','recruitmentCase',null,{
       client:p.client,caseIds:[...new Set(p.plan.changes.map(x=>x.id))],
       fields:[...new Set(p.plan.changes.map(x=>x.label))]
     },'R-05 Excel update: '+p.plan.changedCount+' applicants, '+p.plan.changes.length+' fields');
     if(await window.dbSave()!==true)throw Error('The shared database did not confirm this update.');
     try{window.refreshPipelineView?.();window.refreshVisaView?.();$('ctRefresh')?.click();}catch(_){}
     const info='Saved '+p.plan.changes.length+' changes for '+p.plan.changedCount+' applicants.';
     overlay.hidden=true;clear();if($('csStatus'))$('csStatus').textContent=info;
   }catch(e){
     if(undo&&window.DB===p.db){undo();if(hadAudit)window.DB.meta.audit=oldAudit;else if(window.DB.meta)delete window.DB.meta.audit;}
     invalidate();say('Not saved: '+e.message+' The input is preserved.',true);
   }finally{state.saving=false;$('cqClose').disabled=false;visible();}
 }
 function template(){
   const txt='Passport Number,Medical Date,Medical Status,Recruitment Stage,Biometrics,Deployment Date,Team Member,Police Clearance,Tasheer\r\n';
   const url=URL.createObjectURL(new Blob(['\uFEFF'+txt],{type:'text/csv;charset=utf-8'}));
   const a=document.createElement('a');a.href=url;a.download='Safwat-R05-Applicant-Update-Template.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1500);
 }
 trigger.addEventListener('click',open);$('cqClose').addEventListener('click',close);
 $('cqPreview').addEventListener('click',preview);$('cqApply').addEventListener('click',save);$('cqTemplate').addEventListener('click',template);
 $('cqPaste').addEventListener('input',invalidate);$('cqFile').addEventListener('change',invalidate);
 overlay.addEventListener('keydown',e=>{
   if(e.key==='Escape'&&!state.saving){e.preventDefault();close();}
   if(e.key==='Tab'){
     const els=[...overlay.querySelectorAll('button,input,textarea,select')].filter(x=>!x.disabled&&x.offsetParent!==null);
     if(els.length&&e.shiftKey&&document.activeElement===els[0]){e.preventDefault();els.at(-1).focus();}
     else if(els.length&&!e.shiftKey&&document.activeElement===els.at(-1)){e.preventDefault();els[0].focus();}
   }
 });
 $('csClient')?.addEventListener('change',visible);
 new MutationObserver(visible).observe(document.body,{attributes:true,attributeFilter:['class']});
 if($('entRolePill'))new MutationObserver(visible).observe($('entRolePill'),{childList:true,subtree:true,characterData:true});
 window.setInterval(visible,1600);visible();
})();
