/* SAFWAT HRMS Phase 3: isolated staging or approved production staff workspace.
 * Production reuses the existing Supabase Auth client/session and keeps server
 * role, legal-client and audit enforcement authoritative.
 */
(function(root){
'use strict';
const $=id=>root.document.getElementById(id);
const PRODUCTION=root.SafwatHrmsPhase3Settings?.mode==='production';
const environment=PRODUCTION?'HR Workspace':'staging';
const CONTACTS_APPROVED=!PRODUCTION||root.SafwatHrmsPhase3Settings?.contactRetentionApproved===true;
const STAGING_URL='https://xrcdzupcjydowwdilmlh.supabase.co';
const STAGING_KEY='sb_publishable_soDJ8pV14e2iiMYHQ5m-Tw_9HyGhvBX';
const api=root.SafwatHrmsPhase3Core;
if(!api)throw Error('Phase 3 validation module unavailable');
const state={db:null,catalog:null,tab:'clients',userId:null,busy:false,needsVerifiedRefresh:false,needsAccessRefresh:false,mode:null,role:null,selectedClient:null,allowedClients:[]};
const kind={
 clients:[['code','client_code'],['name','legal_name'],['status','status']],
 aliases:[['recorded label','legacy_label'],['source','source'],['review','review_status'],['legal client','client_id']],
 workUnits:[['kind','kind'],['code','unit_code'],['name','display_name'],['client','client_id']],
 contacts:[['contact','contact_name'],['email','email'],['phone','phone'],['client','client_id']],
 requests:[['request','request_number'],['date','requested_on'],['status','status'],['client','client_id']],
 requestLines:[['position','position_title'],['nationality','nationality_requirement'],['quantity','quantity'],['request','request_id']],
 agencies:[['code','agency_code'],['name','legal_name'],['country','country'],['status','status']],
 sourcing:[['request position','request_line_id'],['agency','agency_id'],['process row','case_row_no'],['status','status']],
 interviews:[['source','sourcing_event_id'],['start (UTC)','starts_at'],['duration (min)','duration_minutes'],['status','status']],
 requestHistory:[['request','request_id'],['from','from_status'],['to','to_status'],['evidence','evidence_ref'],['date','recorded_at']]
};
const fields={
 'client.create':[['clientCode','Client code','text',true],['legalName','Verified legal name','text',true],['evidenceRef','Legal verification evidence reference','text',true]],
 'alias.review':[['source','Source','choices:case|visa|manual',true],['legacyLabel','Exact legacy client label','text',true],['reviewStatus','Review decision','choices:pending|approved|conflict|rejected',true],['clientId','Reviewed canonical client','clients',false],['evidenceRef','Evidence reference (required when approving)','text',false]],
 'workUnit.create':[['clientId','Verified client','clients',true],['kind','Unit type','choices:project|branch|site',true],['unitCode','Work unit code','text',true],['displayName','Project / site name','text',true],['parentId','Parent work unit (optional)','workUnits',false]],
 'contact.create':[['clientId','Verified client','clients',true],['name','Contact name','text',true],['jobTitle','Job title','text',false],['email','Email','email',false],['phone','Phone','tel',false]],
 'request.create':[['clientId','Verified client','clients',true],['requestNumber','Request reference','text',true],['workUnitId','Work unit (optional)','workUnits',false],['requestedOn','Requested date','date',true]],
 'line.create':[['requestId','Draft manpower request','requests',true],['positionTitle','Requested position','text',true],['nationalityRequirement','Nationality requirement','text',false],['quantity','Requested quantity','number',true]],
 'request.transition':[['requestId','Manpower request','requests',true],['to','New status','choices:submitted|approved|draft|cancelled',true],['evidenceRef','Decision evidence / reference','text',true]],
 'agency.create':[['agencyCode','Agency code','text',true],['legalName','Agency legal name','text',true],['country','Country','text',true]],
 'sourcing.create':[['requestLineId','Requisition position','requestLines',true],['agencyId','Agency (optional)','agencies',false],['caseRowNo','Verified existing recruitment process row (optional)','number',false],['evidenceRef','Approved client mapping evidence (if linked)','text',false],['status','Sourcing status','choices:proposed|verified',true]],
 'interview.create':[['sourcingEventId','Verified sourcing event','sourcing',true],['startsAt','Interview start (Saudi Arabia time)','datetime-local',true],['durationMinutes','Duration in minutes','number',true]],
 'interview.transition':[['interviewId','Scheduled interview','interviews',true],['to','Interview outcome','choices:completed|cancelled|no_show',true],['evidenceRef','Decision evidence/reference','text',true]]
};
function status(id,message,error=false){const el=$(id);el.textContent=message;el.style.color=error?'#9b1c1c':'#126154'}
function el(tag,text){const n=root.document.createElement(tag);if(text!==undefined)n.textContent=String(text??'');return n}
function text(v){return String(v??'—')}
function rows(name){return Array.isArray(state.catalog?.[name])?state.catalog[name]:[]}
function allowed(){return !!state.db&&!!state.userId&&!!state.catalog}
function lock(b){state.busy=b;['p3Save','p3Refresh','p3SignIn','p3SignOut','p3Grant','p3ClientSelect'].forEach(id=>{if($(id))$(id).disabled=b||(id==='p3Save'&&state.needsVerifiedRefresh)||(id==='p3Grant'&&state.needsAccessRefresh)})}
async function supa(){
 if(state.db)return state.db;
 if(PRODUCTION){
  if(!root.SafwatSupabase?.client)throw Error('Existing HR Workspace authentication is unavailable.');
  state.db=await root.SafwatSupabase.client();
  return state.db;
 }
 if(!root.supabase?.createClient)throw Error('Supabase SDK unavailable; check your network connection.');
 state.db=root.supabase.createClient(STAGING_URL,STAGING_KEY,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:false,storageKey:'safwat-hrms-phase3-staging-v1'}});
 return state.db;
}
function errorOf(response,prefix){
 if(response?.error)throw Error(prefix+': '+response.error.message);
 return response.data;
}
async function verifiedUser(){
 const db=await supa();
 const data=errorOf(await db.auth.getUser(),'Verify staging session');
 const user=data?.user;
 if(!user?.id||!user.email_confirmed_at)throw Error('Sign in with a verified approved staging staff account.');
 return user;
}
function catalogRequest(db,client){
 if(PRODUCTION)return db.rpc('safwat_hr_catalog_page',{spec:{client:client||null}});
 return client?db.rpc('hrms_phase3_scoped_catalog',{p_client_id:client}):db.rpc('hrms_phase3_catalog');
}
async function catalog(restore=false){
 const user=await verifiedUser();
 const db=await supa();
 if(state.userId&&state.userId!==user.id)throw Error('Account changed during catalog load. Sign in again.');
 const admin=await catalogRequest(db);
 let data,mode,role,selected=state.selectedClient,clients=[];
 if(!admin.error){
  data=admin.data;mode='admin';role='admin';selected=null;
  clients=(data?.clients||[]).map(c=>({id:c.id,client_code:c.client_code,legal_name:c.legal_name}));
 }else{
  // Fallback is permitted ONLY for an explicit permission denial, not a
  // timeout, protocol error or unknown failure.
  const denied=admin.error?.code==='42501'||/administrator|required|permission denied/i.test(admin.error?.message||'');
  if(!denied)throw Error('Read Phase 3 catalog: '+admin.error.message);
  const mine=errorOf(await db.rpc('hrms_phase3_my_clients'),'Read approved client memberships');
  if(!['editor','viewer'].includes(mine?.role)||!Array.isArray(mine.clients))
    throw Error('No approved Phase 3 scoped staff role.');
  clients=mine.clients;
  if(!clients.length)throw Error('No approved client assignment is available to this account.');
  if(restore)selected=root.SafwatResume?.client(user.id,mine.role);
  if(!clients.some(c=>c.id===selected))selected=clients[0].id;
  data=errorOf(await catalogRequest(db,selected),
    'Read approved client records');
  mode='scoped';role=mine.role;
 }
 if(!data||!Array.isArray(data.clients)||!Array.isArray(data.requests))
   throw Error('Server did not confirm a valid authorized Phase 3 catalog.');
 if(restore){
  const tab=root.SafwatView?.take()?.tab;
  if(typeof tab==='string'&&Object.hasOwn(kind,tab))state.tab=tab;
 }
 state.userId=user.id;state.mode=mode;state.role=role;state.selectedClient=selected;
 state.allowedClients=clients;state.catalog=data;state.needsVerifiedRefresh=false;state.needsAccessRefresh=false;
 if(mode==='scoped'&&state.tab==='aliases')state.tab='clients';
 root.SafwatView?.save({tab:state.tab});
 $('p3Workspace').hidden=false;$('p3SignOut').hidden=false;
 status('p3Session','Approved '+environment+' session • '+user.email+' • '+(mode==='admin'?'administrator':role+' / reviewed client only'));
 render();
 root.SafwatResume?.resume(()=>({page:'hrms',uid:state.userId,role:state.role,tab:state.tab,client:state.selectedClient}),allowed);
 return data;
}
async function switchClient(clientId){
 if(state.busy||state.mode!=='scoped')return;
 if(!state.allowedClients.some(c=>c.id===clientId))throw Error('Client is not authorized for this account.');
 lock(true);
 // Hide old client data before the first new scoped RPC is issued.
 state.catalog=null;$('p3Workspace').hidden=true;
 try{
  const user=await verifiedUser();
  if(user.id!==state.userId)throw Error('Account changed while loading client scope');
  const next=errorOf(await catalogRequest(state.db,clientId),
    'Load selected client');
  if(!next||!Array.isArray(next.clients))throw Error('No verified client catalog');
  state.selectedClient=clientId;state.catalog=next;state.tab='clients';state.needsVerifiedRefresh=false;
  root.SafwatView?.save({tab:state.tab});
  $('p3Workspace').hidden=false;
  status('p3SaveStatus','Switched to a different authorized client. Draft fields were reset.');
  render();
 }catch(e){privateReset('Client scope could not be verified: '+e.message)}
 finally{lock(false)}
}
let tableTicket=0,tableTimer;
function privateReset(message){
 ++tableTicket;clearTimeout(tableTimer);
 if(state.userId){root.SafwatView?.save(null);root.SafwatResume?.clear();root.SafwatPages?.reset();}
 state.userId=null;state.catalog=null;state.tab='clients';state.mode=null;state.role=null;state.selectedClient=null;state.allowedClients=[];state.needsVerifiedRefresh=false;state.needsAccessRefresh=false;
 $('p3Workspace').hidden=true;
 $('p3SignOut').hidden=true;
 $('p3ScopeSection').hidden=true;$('p3AccessSection').hidden=true;
 $('p3TableHead').replaceChildren();$('p3TableBody').replaceChildren();
 $('p3Counts').replaceChildren();$('p3CommandFields').replaceChildren();
 $('p3ClientSelect').replaceChildren();$('p3AccessClient').replaceChildren();
 $('p3AccessUser').replaceChildren();$('p3Memberships').replaceChildren();
 $('p3Search').value='';
 $('p3AccessUser').value='';$('p3AccessClient').value='';
 $('p3AccessEvidence').value='';$('p3AccessLevel').value='viewer';
 $('p3Password').value='';
 status('p3Session',message);
 status('p3SaveStatus','No pending changes.');
 status('p3AccessStatus','No staff access changes.');
}
function render(rebuildForm=true){
 if(!allowed())return;
 if($('p3ContactPolicyNotice'))$('p3ContactPolicyNotice').hidden=CONTACTS_APPROVED;
 $('p3Save').disabled=state.busy||state.needsVerifiedRefresh;
 $('p3Grant').disabled=state.busy||state.needsAccessRefresh;
 const scoped=state.mode==='scoped',reader=scoped&&state.role==='viewer';
 $('p3ScopeSection').hidden=!scoped;
 $('p3AccessSection').hidden=scoped;
 $('p3CommandSection').hidden=reader;
 const clientPicker=$('p3ClientSelect'),accessPicker=$('p3AccessClient');
 const priorUser=$('p3AccessUser').value,priorAccessClient=accessPicker.value;
 clientPicker.replaceChildren(...state.allowedClients.map(c=>new Option(c.client_code+' — '+c.legal_name,c.id)));
 if(scoped)clientPicker.value=state.selectedClient;
 accessPicker.replaceChildren(new Option('Select verified legal client',''),
   ...state.allowedClients.map(c=>new Option(c.client_code+' — '+c.legal_name,c.id)));
 if(!scoped){
  const people=Array.isArray(state.catalog.staff)?state.catalog.staff:[];
  const userSelect=$('p3AccessUser');
  userSelect.replaceChildren(new Option(people.length?'Select existing staff member':'No verified staff accounts yet',''));
  for(const staff of people){
   userSelect.append(new Option(staff.email+' — '+staff.role+
     (staff.disabled?' (disabled; revoke only)':''),staff.id));
  }
  if(people.some(p=>p.id===priorUser))userSelect.value=priorUser;
  if(state.allowedClients.some(c=>c.id===priorAccessClient))accessPicker.value=priorAccessClient;
  const memberships=Array.isArray(state.catalog.memberships)?state.catalog.memberships:[];
  const wrap=$('p3Memberships');wrap.replaceChildren();
  if(!memberships.length)wrap.append(el('p','No recorded client-access grants.'));
  else{
   const table=el('table'),thead=el('thead'),head=el('tr'),tbody=el('tbody');
   for(const label of ['Staff','Client','Permission','Status'])head.append(el('th',label));
   thead.append(head);
   for(const item of memberships.slice(0,100)){
    const line=el('tr');
    const staff=people.find(p=>p.id===item.staff_id);
    const client=state.allowedClients.find(c=>c.id===item.client_id);
    for(const v of [staff?.email||item.staff_id,client?.legal_name||item.client_id,
       item.access_level,item.revoked_at?'Revoked':'Active'])line.append(el('td',v));
    tbody.append(line);
   }
   table.append(thead,tbody);wrap.append(table);
   if(memberships.length>100)wrap.append(el('p','Showing 100 recorded grant episodes; use admin audit for full history.'));
  }
 }
 const adminOnly=new Set(['client.create','alias.review','agency.create']);
 for(const option of $('p3Action').options){
  option.hidden=scoped&&adminOnly.has(option.value);
  option.disabled=(scoped&&adminOnly.has(option.value))||(!CONTACTS_APPROVED&&option.value==='contact.create');
  if(!CONTACTS_APPROVED&&option.value==='contact.create')option.hidden=true;
 }
 if($('p3Action').selectedOptions[0]?.disabled)$('p3Action').value='workUnit.create';
 $('p3Tabs').querySelectorAll('[data-p3-tab="aliases"]').forEach(btn=>btn.hidden=scoped);
 if(scoped&&state.tab==='aliases')state.tab='clients';
 $('p3Tabs').querySelectorAll('[data-p3-tab]').forEach(btn=>btn.setAttribute('aria-pressed',String(btn.dataset.p3Tab===state.tab)));
 const counts=[['Clients',rows('clients').length],['Requests',rows('requests').length],['Positions',rows('requestLines').length],['Agencies',rows('agencies').length],['Interviews',rows('interviews').length]];
 $('p3Counts').replaceChildren(...counts.map(([name,n])=>{const box=el('div');box.className='metric';box.append(el('strong',n),el('span',name));return box}));
 const cols=kind[state.tab]||[];
 const tr=el('tr');
 for(const [name] of cols)tr.append(el('th',name));
 $('p3TableHead').replaceChildren(tr);
 const filter=$('p3Search').value.toLocaleLowerCase('en');
 if(PRODUCTION){
  if(rebuildForm)buildFields();
  const ticket=++tableTicket;
  clearTimeout(tableTimer);
  $('p3TableBody').replaceChildren();
  $('p3RecordInfo').textContent='Loading verified records…';
  tableTimer=setTimeout(()=>readTable(ticket,0),filter?230:0);
  return;
 }
 const visible=rows(state.tab).filter(item=>!filter||cols.some(([,key])=>String(item[key]??'').toLocaleLowerCase('en').includes(filter)));
 const body=$('p3TableBody');body.replaceChildren();
 const shown=root.SafwatPages?.slice('clients',visible,body.closest('.scroll'),()=>render(false),JSON.stringify([state.tab,state.selectedClient,filter]))||visible.slice(0,250);
 presentTable(shown,cols,body);
 $('p3RecordInfo').textContent=visible.length+' of '+rows(state.tab).length+' verified '+state.tab+' records'+(!root.SafwatPages&&visible.length>250?' (first 250 shown)':'');
 if(rebuildForm)buildFields();
}
function presentTable(shown,cols,body){
 for(const item of shown){
  const line=el('tr');
  for(const [,key] of cols){
   let value=item[key];
   if(key==='client_id'&&value)value=rows('clients').find(c=>c.id===value)?.legal_name||value;
   const cell=el('td',text(value));
   if(key==='client_id')cell.title=text(item[key]);
   line.append(cell);
  }
  body.append(line);
 }
}
async function readTable(ticket,page){
 const {userId,tab,selectedClient:client,catalog}=state;
 const search=$('p3Search').value;
 const live=()=>ticket===tableTicket&&allowed()&&userId===state.userId&&catalog===state.catalog&&
   state.tab===tab&&state.selectedClient===client&&$('p3Search').value===search;
 if(!live())return;
 const body=$('p3TableBody'),box=body.closest('.scroll');
 try{
  const result=errorOf(await state.db.rpc('safwat_hr_catalog_page',{spec:{tab,client,search,offset:page*50}}),'Read register');
  if(!live())return;
  if(!Array.isArray(result?.rows)||result.rows.length>50)throw Error('Invalid register page');
  if(page&&page*50>=result.total)return readTable(ticket,Math.max(0,Math.ceil(result.total/50)-1));
  body.replaceChildren();
  presentTable(result.rows,kind[tab],body);
  const download=$('p3Export');
  if(download&&root.SafwatExport){
    download.hidden=false;
    download.onclick=()=>{if(live())root.SafwatExport(download,{section:'hrms',tab,client,search},
      kind[tab].map(([name,key])=>[key,name]),()=>state.db,live);};
  }
  root.SafwatPages.range('clients',result.total,box,next=>{
    box.scrollTop=0;readTable(++tableTicket,next);
  },JSON.stringify([tab,client,search]),50,page);
  $('p3RecordInfo').textContent=result.total+' of '+result.count+' verified '+tab+' records';
 }catch(e){
  if(!live())return;
  body.replaceChildren();root.SafwatPages.release('clients');
  $('p3RecordInfo').textContent='Register unavailable. Refresh verified records to try again.';
 }
}
function requestTargets(req){
 if(!req)return [];
 const editorOnly=state.mode==='scoped';
 if(req.status==='draft')return ['submitted','cancelled'];
 if(req.status==='submitted')return editorOnly?['draft','cancelled']:['draft','approved','cancelled'];
 if(req.status==='approved'&&!editorOnly)return ['cancelled'];
 return []; // Fulfilled requires independently verified Phase 4 employee assignments.
}
function options(name,action){
 const catalogOptions={
  clients:rows('clients').filter(x=>x.status==='active').map(x=>[x.id,x.client_code+' — '+x.legal_name]),
  workUnits:rows('workUnits').map(x=>[x.id,x.unit_code+' — '+x.display_name]),
  requests:rows('requests').filter(x=>action==='line.create'?x.status==='draft':
    action==='request.transition'?requestTargets(x).length>0:true)
    .map(x=>[x.id,x.request_number+' — '+x.status]),
  requestLines:rows('requestLines').map(x=>[x.id,x.position_title+' × '+x.quantity]),
  agencies:rows('agencies').filter(x=>x.status==='active').map(x=>[x.id,x.agency_code+' — '+x.legal_name]),
  sourcing:rows('sourcing').filter(x=>x.status==='verified').map(x=>[x.id,x.request_line_id]),
  interviews:rows('interviews').filter(x=>x.status==='scheduled').map(x=>[x.id,x.starts_at+' • '+x.sourcing_event_id])
 };
 return catalogOptions[name]||[];
}
function buildFields(){
 const form=$('p3CommandFields');form.replaceChildren();
 const action=$('p3Action').value;
 const schema=fields[action]||[];
 for(const [name,label,type,required] of schema){
  const wrapper=el('label',label);
  let input;
  if(type.startsWith('choices:')||['clients','workUnits','requests','requestLines','agencies','sourcing','interviews'].includes(type)){
   input=el('select');
   input.append(new Option(required?'Select a verified record':'— None —',''));
   const list=type.startsWith('choices:')?type.slice(8).split('|').map(v=>[v,v]):options(type,action);
   for(const [value,display] of list)input.append(new Option(display,value));
  }else{
   input=el('input');
   input.type=type;
   if(type==='number')input.min='1';
   if(type==='datetime-local')input.step='60';
   if(type==='date'){
    const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Riyadh',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());
    const part=k=>parts.find(p=>p.type===k)?.value;
    input.value=[part('year'),part('month'),part('day')].join('-');
   }
  }
  input.name=name;input.required=required;input.id='p3field-'+name;
  if(type==='number')input.step='1';
  if(type==='datetime-local')input.title='Saudi Arabia local time (UTC+03:00); saved with time zone';
  if(type==='text')input.maxLength=250;
  wrapper.append(input);form.append(wrapper);
 }
 if(action==='request.transition'){
  const request=$('p3field-requestId'),target=$('p3field-to');
  const sync=()=>{
   const req=rows('requests').find(x=>x.id===request.value);
   const targets=requestTargets(req);
   target.replaceChildren(new Option('Select permitted next stage',''),
     ...targets.map(x=>new Option(x,x)));
   target.disabled=!targets.length;
  };
  request.addEventListener('change',sync);sync();
 }
}
function values(){
 const out={};
 for(const input of $('p3CommandFields').querySelectorAll('input,select')){
  let v=input.value.trim();
  if(!v)continue;
  if(input.type==='number'){v=Number(v);if(!Number.isSafeInteger(v))throw Error('Enter a whole number for '+input.name);}
  if(input.type==='datetime-local'){
   // Saudi Arabia has fixed UTC+03:00; never store a browser-local naive timestamp.
   v=v.length===16?v+':00+03:00':v+'+03:00';
   if(!Number.isFinite(Date.parse(v)))throw Error('Select a valid Saudi Arabia interview date and time.');
  }
  out[input.name]=v;
 }
 return out;
}
function prevalidate(action,v){
 if(!CONTACTS_APPROVED&&action==='contact.create')throw Error('Client contact collection is unavailable until an approved retention policy is recorded.');
 const actor={role:state.mode==='admin'?'super_admin':state.role,clientScopes:state.mode==='admin'?null:[state.selectedClient]};
 const clients=rows('clients').map(c=>({id:c.id,status:c.status}));
 const units=rows('workUnits').map(x=>({id:x.id,clientId:x.client_id}));
 const requests=rows('requests').map(x=>({id:x.id,clientId:x.client_id,status:x.status}));
 const lines=rows('requestLines').map(x=>({id:x.id,requestId:x.request_id,quantity:x.quantity}));
 const agencies=rows('agencies').map(x=>({id:x.id,status:x.status}));
 switch(action){
  case 'client.create':api.client(v,actor);break;
  case 'alias.review':api.alias(v,actor);break;
  case 'contact.create':api.clientContact(v,actor);break;
  case 'workUnit.create':api.workUnit(v,clients,units,actor);break;
  case 'request.create':api.request(v,clients,units,actor);break;
  case 'line.create':api.requestLine(v,requests,actor);break;
  case 'agency.create':api.agency(v,actor);break;
  case 'request.transition':{
   const req=requests.find(x=>x.id===v.requestId);
   if(!req)throw Error('Select an existing manpower request');
   api.changeRequestStatus(req,v.to,actor,{evidenceRef:v.evidenceRef,lines});
   break;
  }
  case 'sourcing.create':{
   const line=lines.find(x=>x.id===v.requestLineId);
   if(!line)throw Error('Choose a verified requisition position');
   // Verify reviewed alias evidence for case links server side;
   // frontend does not rely on client-provided mappings.
   if(v.status==='verified'&&!v.caseRowNo)throw Error('Verified sourcing requires an identified existing recruitment process and approved mapping.');
   api.sourcing({...v,approvedClientMappingEvidence:v.evidenceRef},requests,lines,agencies,actor);
   break;
  }
  case 'interview.transition':{
   const events=rows('interviews').map(x=>({id:x.id,status:x.status,sourcingEventId:x.sourcing_event_id}));
   const sources=rows('sourcing').map(x=>({id:x.id,requestLineId:x.request_line_id}));
   api.interviewOutcome(v,events,sources,lines,requests,actor);
   break;
  }
  case 'interview.create':{
   const src=rows('sourcing').find(x=>x.id===v.sourcingEventId);
   if(!src||src.status!=='verified')throw Error('A verified sourcing event is required');
   if(!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.test(v.startsAt||''))throw Error('Interview time needs an explicit timezone');
   if(!Number.isSafeInteger(v.durationMinutes)||v.durationMinutes<10||v.durationMinutes>240)throw Error('Interview duration must be 10–240 minutes');
   break;
  }
 }
}
function timedRpc(promise,ms,label){
 let timer;
 return Promise.race([
  Promise.resolve(promise),
  new Promise((_,reject)=>{timer=root.setTimeout(()=>reject(Error(label+' timed out; verify the cloud record before retrying.')),ms)})
 ]).finally(()=>root.clearTimeout(timer));
}
async function submit(command,data){
 if(state.busy)throw Error('A save is already in progress');
 if(state.needsVerifiedRefresh)throw Error('Refresh verified records before another save; a previous write may already be stored.');
 lock(true);
 status('p3SaveStatus','Saving to '+environment+' database — not yet confirmed.');
 let attemptedWrite=false,confirmed=false;
 try{
  const user=await verifiedUser();
  if(!state.userId||state.userId!==user.id)throw Error('Account switched; reload authorized records before saving');
  const operation=state.mode==='admin'?'hrms_phase3_command':'hrms_phase3_scoped_command';
  const args=state.mode==='admin'?
    {p_entity:command,p_data:data}:
    {p_client_id:state.selectedClient,p_entity:command,p_data:data};
  attemptedWrite=true;
  const saved=errorOf(await timedRpc(state.db.rpc(operation,args),35000,'Save acknowledgement'),'Save rejected');
  if(saved?.confirmed!==true||!saved.id)throw Error('Database did not confirm the change');
  confirmed=true;
  state.needsVerifiedRefresh=true;
  status('p3SaveStatus','Confirmed saved to '+environment+' • '+command+' • record '+saved.id+'. Refreshing verified records.');
  try{
   const next=errorOf(await timedRpc(catalogRequest(state.db,state.selectedClient),15000,'Verified refresh'),
     'Reload saved staging data');
   if(!next||!Array.isArray(next.clients))throw Error('Server did not return an authorized client catalog');
   state.catalog=next;
   state.needsVerifiedRefresh=false;
   render();
   status('p3SaveStatus','Confirmed saved to '+environment+' • '+command+' • record '+saved.id);
  }catch(readError){
   // Never recast a confirmed database write as an unconfirmed save. Leave
   // the prior list visible but block duplicate writes until verified reload.
   status('p3SaveStatus','Saved confirmed; list refresh failed: '+readError.message+
     '. Click Refresh verified records before another edit. Do not submit again.',true);
  }
  return saved;
 }catch(e){
  // A submitted RPC may have succeeded even if its network acknowledgement
  // was lost. Freeze further writes until a fresh authorized read is complete.
  if(attemptedWrite&&!confirmed)state.needsVerifiedRefresh=true;
  status('p3SaveStatus',(attemptedWrite
    ?'Not confirmed: save may have reached the server. Refresh verified records before retry. '
    :'Not saved. ')+e.message,true);
  throw e;
 }finally{
  lock(false);
 }
}
$('p3AuthForm').addEventListener('submit',async e=>{
 e.preventDefault();if(state.busy)return;lock(true);
 try{
  const db=await supa();
  const res=await db.auth.signInWithPassword({email:$('p3Email').value.trim(),password:$('p3Password').value});
  errorOf(res,'Sign-in rejected');
  $('p3Password').value='';
  lock(false);await catalog();
 }catch(err){privateReset('Access denied: '+err.message);lock(false)}
});
$('p3SignOut').addEventListener('click',async()=>{
 if(state.busy)return;lock(true);
 try{await state.db?.auth.signOut()}catch(_){}finally{privateReset('Signed out. Client management data cleared.');lock(false)}
});
$('p3Refresh').addEventListener('click',async()=>{
 if(state.busy)return;lock(true);
 try{await catalog()}catch(err){privateReset('Could not verify staging access: '+err.message)}finally{lock(false)}
});
$('p3Tabs').addEventListener('click',e=>{
 const tab=e.target?.dataset?.p3Tab;if(!allowed()||!tab||!Object.hasOwn(kind,tab)||e.target.hidden)return;
 root.SafwatView?.save({tab});
 state.tab=tab; $('p3Search').value='';render(false);
});
$('p3Search').addEventListener('input',()=>{if(allowed())render(false)});
$('p3ClientSelect').addEventListener('change',e=>{
 switchClient(e.target.value).catch(err=>privateReset('Client access denied: '+err.message));
});
$('p3AccessForm').addEventListener('submit',async e=>{
 e.preventDefault();
 if(!allowed()||state.mode!=='admin'||state.busy||state.needsAccessRefresh)return;
 const userId=$('p3AccessUser').value,clientId=$('p3AccessClient').value;
 const action=$('p3AccessLevel').value,evidence=$('p3AccessEvidence').value.trim();
 const people=Array.isArray(state.catalog.staff)?state.catalog.staff:[];
 if(!people.some(p=>p.id===userId)||!state.allowedClients.some(c=>c.id===clientId)||
    evidence.length<3||evidence.length>250){
  status('p3AccessStatus','Choose an existing verified staff account, client and approval reference (3–250 characters).',true);
  return;
 }
 const choice=people.find(p=>p.id===userId);
 if(action!=='revoke'&&(choice.disabled||choice.approval_status!=='approved'||
   !['viewer','editor'].includes(choice.role)||action==='editor'&&choice.role!=='editor')){
  status('p3AccessStatus','Only approved active editors/viewers can receive new grants. Revocation remains available.',true);
  return;
 }
 lock(true);
 status('p3AccessStatus','Checking verified account and saving authorization — not confirmed.');
 let attempted=false,confirmed=false;
 try{
  const actor=await verifiedUser();
  if(actor.id!==state.userId)throw Error('Session changed before approval');
  attempted=true;
  const reply=errorOf(await timedRpc(state.db.rpc('hrms_phase3_manage_access',{
    p_user_id:userId,p_client_id:clientId,p_level:action,p_evidence_ref:evidence
  }),35000,'Access decision acknowledgement'),'Client access decision rejected');
  if(reply?.confirmed!==true||!reply.id)throw Error('Server did not confirm staff scope decision');
  confirmed=true;state.needsAccessRefresh=true;
  status('p3AccessStatus','Confirmed '+action+' for '+choice.email+'; updating verified permissions.');
  $('p3AccessEvidence').value='';
  try{
   await timedRpc(catalog(),15000,'Staff permissions refresh');
   status('p3AccessStatus','Confirmed '+action+' for '+choice.email+'. Current permission register refreshed.');
  }catch(readError){
   status('p3AccessStatus','Decision confirmed, but permission refresh failed: '+readError.message+
     '. Click Refresh verified records before another access change.',true);
  }
 }catch(err){
  if(attempted&&!confirmed)state.needsAccessRefresh=true;
  status('p3AccessStatus',attempted?
    'Decision not confirmed; it may already have applied. Refresh the permission register before retrying. '+err.message:
    'Not saved: '+err.message,true);
 }finally{lock(false)}
});
$('p3Action').addEventListener('change',buildFields);
$('p3CommandForm').addEventListener('submit',async e=>{
 e.preventDefault();
 if(!allowed()||state.busy)return;
 try{
  const action=$('p3Action').value,data=values();
  if(state.mode==='scoped'&&state.role==='viewer')throw Error('Viewer cannot save');
  if(state.mode==='scoped'&&['contact.create','workUnit.create','request.create'].includes(action))data.clientId=state.selectedClient;
  prevalidate(action,data);
  await submit(action,data);
 }catch(err){if(!String($('p3SaveStatus').textContent).startsWith('Not confirmed:'))status('p3SaveStatus','Not saved: '+err.message,true)}
});
root.addEventListener('pageshow',()=>{
 if(!state.userId){privateReset('Verified staff sign-in required. No client records shown.')}
});
root.addEventListener('pagehide',()=>{state.catalog=null;state.userId=null});
privateReset('Verified staff sign-in required. No client records shown.');
// Existing sessions are restored ONLY after a fresh GoTrue identity check and
// the signed-in server-side role/catalog authorization. No cached row is shown.
supa().then(()=>verifiedUser()).then(async user=>{
 if(!state.userId&&user?.id)await catalog(true);
}).catch(()=>{
 if(!state.userId){root.SafwatResume?.clear();root.SafwatView?.take();root.SafwatView?.save(null)}
}).finally(()=>{ if(PRODUCTION)document.documentElement.removeAttribute('data-sf-start'); });
root.SafwatHrmsPhase3Staging=Object.freeze({
 getStatus:()=>Object.freeze({authenticated:allowed(),mode:state.mode,role:state.role,clientId:state.selectedClient,tab:state.tab,records:rows(state.tab).length}),
 refresh:()=>catalog()
});
})(window);
