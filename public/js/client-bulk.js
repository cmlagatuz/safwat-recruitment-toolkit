/* R-05 multi-passport bulk editing; all writes use the existing cloud save coordinator. */
(function(){
 'use strict';
 const C=window.SafwatR05BulkCore, panel=document.getElementById('panel-client-status'), tracker=document.getElementById('ctTracker');
 const $=id=>document.getElementById(id), make=(tag,value,cls)=>{const el=document.createElement(tag);if(value!==undefined)el.textContent=String(value);if(cls)el.className=cls;return el;};
 if(!C||!panel||!tracker)return;
 const scope='safwat/databases/main',state={client:'',found:null,selected:new Set(),preview:null,working:false};
 const client=()=>String($('csClient')?.value||'').trim();
 function actor(){
   if(!document.body.classList.contains('ent-authenticated')||!Array.isArray(window.DB?.recruitmentCases))return null;
   try{const user=window.firebase?.auth?.().currentUser,role=window.EntRbac?.myRecord;
     return user?.uid&&user.emailVerified===true&&!user.isAnonymous&&role&&!role.disabled&&
       (!role.uid||role.uid===user.uid)&&['editor','admin'].includes(role.role)?user:null;
   }catch(_){return null;}
 }
 const toolbar=make('div',undefined,'cm-toolbar');
 toolbar.innerHTML='<button id="cmOpen" type="button" class="cm-primary">Bulk Edit by Passport</button><span>Paste an Excel list of passports and apply shared changes.</span>';
 tracker.insertBefore(toolbar,tracker.firstChild);
 const overlay=make('div',undefined,'cm-overlay');overlay.id='cmOverlay';overlay.hidden=true;
 overlay.innerHTML='<section class="cm-dialog" role="dialog" aria-modal="true" aria-labelledby="cmTitle">'+
 '<div class="cm-heading"><div><p class="cm-muted">R-05 / Applicant Management</p><h2 id="cmTitle">Bulk Edit by Passport</h2><p id="cmClientName" class="cm-muted"></p></div><button id="cmClose" class="cm-secondary" type="button">Close</button></div>'+
 '<label for="cmPaste">Paste passports, one per line or from Excel</label><textarea id="cmPaste" rows="5" spellcheck="false" autocomplete="off" placeholder="SAMPLEPASS001&#10;SAMPLEPASS002&#10;SAMPLEPASS003"></textarea>'+
 '<p class="cm-muted">Exact client-scoped matching; accepts line breaks, tabs, commas and Markdown tables.</p>'+
 '<div class="cm-actions"><button id="cmFind" class="cm-primary" type="button">Find Applicants</button><button id="cmReset" class="cm-secondary" type="button">Clear</button></div>'+
 '<p id="cmSummary" role="status" aria-live="polite" class="cm-status"></p><div id="cmWarnings"></div><div id="cmMatches"></div>'+
 '<section class="cm-fields-section"><h3>Common fields to update</h3><p class="cm-muted">Use Set or Clear explicitly. Only chosen fields will change.</p><div id="cmFieldRows"></div><button type="button" id="cmAddField" class="cm-secondary">+ Add another field</button></section>'+
 '<div class="cm-actions"><button id="cmPreviewButton" class="cm-secondary" type="button">Preview Changes</button><button id="cmApply" class="cm-primary" type="button" disabled>Save Verified Batch</button></div>'+
 '<div id="cmPreviewResult" class="cm-preview" aria-live="polite"></div><p class="cm-muted">Limit: 200 applicants per save. Linked visa edits require a valid one-to-one visa relationship.</p></section>';
 panel.append(overlay);
 const status=(message,error)=>{$('cmSummary').textContent=message;$('cmSummary').classList.toggle('cm-error',!!error);};
 function invalidate(){state.preview=null;$('cmApply').disabled=true;$('cmPreviewResult').replaceChildren();}
 function clear(){
   state.found=null;state.selected.clear();invalidate();
   $('cmPaste').value='';$('cmWarnings').replaceChildren();$('cmMatches').replaceChildren();$('cmFieldRows').replaceChildren();
   addField();status('Paste passports, then choose Find Applicants.');
 }
 function close(){if(state.working)return;overlay.hidden=true;clear();$('cmOpen').focus({preventScroll:true});}
 function visible(){
   const allowed=!!actor()&&!$('ctProject').hidden;
   toolbar.hidden=!allowed;
   if(!allowed&&!overlay.hidden&&!state.working)close();
   if(client()!==state.client){state.client=client();if(!overlay.hidden&&!state.working)clear();}
 }
 function open(){
   visible();if(!actor()||$('ctProject').hidden)return;
   state.client=client();clear();$('cmClientName').textContent='Selected client: '+state.client;
   overlay.hidden=false;$('cmPaste').focus();
 }
 function renderMatches(){
   const area=$('cmMatches');area.replaceChildren();
   if(!state.found)return;
   const records=state.found.matches;
   if(!records.length){area.append(make('p','No unambiguous applicant matches.','cm-muted'));return;}
   const head=make('div',undefined,'cm-match-heading');
   head.append(make('strong','Matching applicants ('+records.length+')'));
   const all=make('button',state.selected.size===records.length?'Deselect all':'Select up to 200','cm-secondary');
   all.type='button';all.addEventListener('click',()=>{
     if(state.selected.size===records.length)state.selected.clear();
     else state.selected=new Set(records.slice(0,C.MAX_SELECTION).map(r=>r.id));
     invalidate();renderMatches();
   });head.append(all);area.append(head);
   const tbl=document.createElement('table');tbl.innerHTML='<thead><tr><th>Select</th><th>Passport #</th><th>Applicant</th><th>Position</th></tr></thead>';
   const body=document.createElement('tbody');
   for(const record of records){
     const tr=document.createElement('tr'),td=document.createElement('td'),cb=document.createElement('input');
     cb.type='checkbox';cb.checked=state.selected.has(record.id);cb.setAttribute('aria-label','Select '+record.id);
     cb.addEventListener('change',()=>{
       if(cb.checked&&state.selected.size>=C.MAX_SELECTION){status('Limit of 200 applicants per batch. Split your list.',true);cb.checked=false;return;}
       if(cb.checked)state.selected.add(record.id);else state.selected.delete(record.id);
       invalidate();renderMatches();
     });
     td.append(cb);tr.append(td);
     for(const key of ['passport','name','position'])tr.append(make('td',record[key]||'—'));
     body.append(tr);
   }
   tbl.append(body);const scroll=make('div',undefined,'cm-scroll');scroll.append(tbl);area.append(scroll);
   area.append(make('p',state.selected.size+' applicants selected.','cm-muted'));
 }
 function find(){
   invalidate();state.selected.clear();
   if(!actor()||client()!==state.client)return close();
   try{
     const data=C.findCandidates(window.DB,state.client,$('cmPaste').value);state.found=data;
     state.selected=new Set(data.matches.slice(0,C.MAX_SELECTION).map(r=>r.id));
     const warns=$('cmWarnings');warns.replaceChildren();
     for(const [title,values] of [
       ['Not found in this client',data.missing],
       ['Duplicate pasted values',data.duplicates],
       ['Ambiguous (not selected)',data.ambiguous.map(x=>x.passport+' ('+x.count+' candidates)')],
       ['Invalid tokens',data.invalid]
     ])if(values.length)warns.append(make('p',title+': '+values.join(', '),'cm-warning'));
     if(data.matches.length>C.MAX_SELECTION)warns.append(make('p','Only the first 200 matches are preselected. Split larger batches.','cm-warning'));
     status(data.matches.length+' matched; '+data.missing.length+' not found; '+data.ambiguous.length+' ambiguous; '+state.selected.size+' selected.');
     renderMatches();
   }catch(e){state.found=null;status(e.message,true);renderMatches();}
 }
 function addOptions(sel,items,placeholder){
   if(placeholder)sel.add(new Option(placeholder,''));
   for(const item of items)sel.add(new Option(item.label||item,item.value||item.key||item));
 }
 function addField(){
   if($('cmFieldRows').children.length>=10)return status('Maximum 10 fields per update.',true);
   const row=make('div',undefined,'cm-field-row'),key=document.createElement('select'),mode=document.createElement('select'),wrap=make('div',undefined,'cm-value-wrap'),remove=make('button','Remove','cm-secondary');
   key.className='cm-field-key';key.setAttribute('aria-label','Update field');addOptions(key,C.FIELDS,'Choose a field');
   mode.className='cm-field-mode';mode.setAttribute('aria-label','Set or clear');addOptions(mode,[{label:'Set value',value:'set'},{label:'Clear value',value:'clear'}]);
   remove.type='button';
   function renderControl(){
     wrap.replaceChildren();
     const field=C.FIELDS.find(f=>f.key===key.value);
     const input=(field&&['choice','medicalStatus','stage','visaStatus'].includes(field.type))?document.createElement('select'):document.createElement('input');
     if(input.tagName==='SELECT'){
       const vals=field.type==='choice'?C.CHOICES:field.type==='medicalStatus'?C.MEDICAL_CHOICES:
         field.type==='stage'?C.stageValues(window.DB||{recruitmentCases:[]}):['UNUSED','ALLOCATED','USED','EXPIRED','CANCELLED'];
       addOptions(input,vals,'Choose value');
     }else{input.type=field?.type==='date'?'date':'text';input.placeholder='New value';}
     input.className='cm-field-value';input.setAttribute('aria-label','New value');input.disabled=mode.value==='clear';
     input.addEventListener('input',invalidate);input.addEventListener('change',invalidate);
     wrap.append(input);invalidate();
   }
   key.addEventListener('change',renderControl);
   mode.addEventListener('change',()=>{const input=wrap.firstElementChild;if(input)input.disabled=mode.value==='clear';invalidate();});
   remove.addEventListener('click',()=>{row.remove();invalidate();});
   row.append(key,mode,wrap,remove);$('cmFieldRows').append(row);renderControl();
 }
 function operations(){
   return [...$('cmFieldRows').children].map(row=>{
     const field=row.querySelector('.cm-field-key').value;
     if(!field)throw Error('Choose a field for each update row.');
     return {field,mode:row.querySelector('.cm-field-mode').value,value:row.querySelector('.cm-field-value').value};
   });
 }
 function renderPreview(plan){
   const out=$('cmPreviewResult');out.replaceChildren();
   out.append(make('h3','Proposed changes'));
   out.append(make('p',plan.selectedCount+' selected; '+plan.changedCount+' candidates and '+plan.changes.length+' individual values will change.'));
   const t=document.createElement('table');t.innerHTML='<thead><tr><th>Candidate</th><th>Field</th><th>Previous</th><th>New</th></tr></thead>';
   const b=document.createElement('tbody');
   for(const change of plan.changes.slice(0,80)){
     const tr=document.createElement('tr');
     [change.id,change.label,change.before==null||change.before===''?'—':change.before,change.after==null||change.after===''?'(clear)':change.after].forEach(x=>tr.append(make('td',x)));
     b.append(tr);
   }
   t.append(b);const sc=make('div',undefined,'cm-scroll');sc.append(t);out.append(sc);
   if(plan.changes.length>80)out.append(make('p','First 80 changes shown; all '+plan.changes.length+' will be saved.','cm-muted'));
 }
 function preview(){
   invalidate();
   if(!actor()||client()!==state.client||!state.found)return status('Search for passports before previewing.',true);
   try{
     const plan=C.preview(window.DB,state.client,[...state.selected],operations());
     if(!plan.changes.length)return status('No values would change; nothing to save.');
     const persist=window.SafwatPersistence,version=persist?.versionFor(window.DB,scope),signature=persist?.signature(window.DB);
     if(!window._entCloudMode||!Number.isInteger(version)||!signature)return status('Connect and load a confirmed cloud database revision before bulk editing.',true);
     state.preview={plan,version,signature,db:window.DB,uid:actor().uid,client:state.client};
     renderPreview(plan);$('cmApply').disabled=false;status('Preview ready. Verify the applicant count and proposed values.');
   }catch(e){status(e.message,true);}
 }
 async function save(){
   const p=state.preview;if(!p||state.working)return;
   const auth=actor(),persist=window.SafwatPersistence;
   if(!auth||auth.uid!==p.uid||client()!==p.client||window.DB!==p.db||!window._entCloudMode||
      persist?.versionFor(window.DB,scope)!==p.version||persist?.signature(window.DB)!==p.signature){
     invalidate();status('The database or session changed. Search and preview again.',true);return;
   }
   if(typeof window.dbSave!=='function')return status('Save coordinator unavailable.',true);
   state.working=true;$('cmApply').disabled=true;$('cmClose').disabled=true;
   let rollback=null,auditBaseline=null,hadAudit=false;
   try{
     rollback=C.apply(window.DB,p.plan);
     // Audit the selected case IDs and field names (not passport numbers).
     // Add the entry BEFORE dbSave so the change and audit share one commit.
     hadAudit=Array.isArray(window.DB.meta?.audit);
     if(hadAudit)auditBaseline=window.DB.meta.audit.slice();
     if(typeof window.Audit?.push==='function'){
       window.Audit.push('bulk','recruitmentCase',null,{
         client:p.client,caseIds:[...new Set(p.plan.changes.map(x=>x.id))],
         fields:[...new Set(p.plan.changes.map(x=>x.label))]
       },'R-05 confirmed bulk update: '+p.plan.changedCount+' applicants, '+p.plan.changes.length+' field changes');
     }
     if(await window.dbSave()!==true)throw Error('The database did not confirm this save.');
     try{window.refreshPipelineView?.();window.refreshVisaView?.();$('ctRefresh')?.click();}catch(_){}
     const summary='Saved '+p.plan.changes.length+' changes across '+p.plan.changedCount+' applicants to the shared database.';
     overlay.hidden=true;clear();if($('csStatus'))$('csStatus').textContent=summary;
   }catch(e){
     if(rollback&&window.DB===p.db){
       rollback();
       if(hadAudit)window.DB.meta.audit=auditBaseline;
       else if(window.DB.meta)delete window.DB.meta.audit;
     }
     invalidate();status('Not saved: '+e.message+' Your pasted passports remain available.',true);
   }finally{state.working=false;$('cmClose').disabled=false;visible();}
 }
 $('cmOpen').addEventListener('click',open);$('cmClose').addEventListener('click',close);
 $('cmFind').addEventListener('click',find);$('cmReset').addEventListener('click',clear);
 $('cmAddField').addEventListener('click',addField);$('cmPreviewButton').addEventListener('click',preview);$('cmApply').addEventListener('click',save);
 $('cmPaste').addEventListener('input',()=>{state.found=null;state.selected.clear();$('cmWarnings').replaceChildren();$('cmMatches').replaceChildren();invalidate();});
 overlay.addEventListener('keydown',event=>{
   if(event.key==='Escape'&&!state.working){event.preventDefault();close();}
   if(event.key==='Tab'){
     const focus=[...overlay.querySelectorAll('button,input,textarea,select')].filter(x=>!x.disabled&&x.offsetParent!==null);
     if(focus.length&&event.shiftKey&&document.activeElement===focus[0]){event.preventDefault();focus.at(-1).focus();}
     else if(focus.length&&!event.shiftKey&&document.activeElement===focus.at(-1)){event.preventDefault();focus[0].focus();}
   }
 });
 $('csClient')?.addEventListener('change',visible);
 new MutationObserver(visible).observe(document.body,{attributes:true,attributeFilter:['class']});
 if($('entRolePill'))new MutationObserver(visible).observe($('entRolePill'),{childList:true,subtree:true,characterData:true});
 window.setInterval(visible,1600);visible();
})();
