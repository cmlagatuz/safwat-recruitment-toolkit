/* Phase 3 *isolated Supabase staging only*. No live workspace access.
 * The database RPC, not this UI, owns actor and row authorization.
 */
(function(root){
'use strict';
const $=id=>root.document.getElementById(id);
const STAGING_URL='https://xrcdzupcjydowwdilmlh.supabase.co';
const STAGING_KEY='sb_publishable_soDJ8pV14e2iiMYHQ5m-Tw_9HyGhvBX';
const api=root.SafwatHrmsPhase3Core;
if(!api)throw Error('Phase 3 validation module unavailable');
const state={db:null,catalog:null,tab:'clients',userId:null,busy:false};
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
 'request.transition':[['requestId','Manpower request','requests',true],['to','New status','choices:submitted|approved|draft|cancelled|fulfilled',true],['evidenceRef','Approval / decision evidence','text',false]],
 'agency.create':[['agencyCode','Agency code','text',true],['legalName','Agency legal name','text',true],['country','Country','text',true]],
 'sourcing.create':[['requestLineId','Requisition position','requestLines',true],['agencyId','Agency (optional)','agencies',false],['caseRowNo','Verified existing recruitment process row (optional)','number',false],['evidenceRef','Approved client mapping evidence (if linked)','text',false],['status','Sourcing status','choices:proposed|verified',true]],
 'interview.create':[['sourcingEventId','Verified sourcing event','sourcing',true],['startsAt','Interview start with timezone, e.g. 2027-01-05T11:00:00+03:00','text',true],['durationMinutes','Duration in minutes','number',true]]
};
function status(id,message,error=false){const el=$(id);el.textContent=message;el.style.color=error?'#9b1c1c':'#126154'}
function el(tag,text){const n=root.document.createElement(tag);if(text!==undefined)n.textContent=String(text??'');return n}
function text(v){return String(v??'—')}
function rows(name){return Array.isArray(state.catalog?.[name])?state.catalog[name]:[]}
function allowed(){return !!state.db&&!!state.userId&&!!state.catalog}
function lock(b){state.busy=b;['p3Save','p3Refresh','p3SignIn','p3SignOut'].forEach(id=>{if($(id))$(id).disabled=b})}
async function supa(){
 if(state.db)return state.db;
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
async function catalog(){
 const user=await verifiedUser();
 const db=await supa();
 const data=errorOf(await db.rpc('hrms_phase3_catalog'),'Read Phase 3 catalog');
 if(!data||!Array.isArray(data.clients)||!Array.isArray(data.requests))throw Error('Server response did not contain a valid Phase 3 catalog.');
 if(state.userId&&state.userId!==user.id)throw Error('Account changed during catalog load. Sign in again.');
 state.userId=user.id;
 state.catalog=data;
 $('p3Workspace').hidden=false;
 $('p3SignOut').hidden=false;
 status('p3Session','Approved staging session • '+user.email+' • server-authorized admin catalog');
 render();
 return data;
}
function privateReset(message){
 state.userId=null;state.catalog=null;state.tab='clients';
 $('p3Workspace').hidden=true;
 $('p3SignOut').hidden=true;
 $('p3TableHead').replaceChildren();$('p3TableBody').replaceChildren();
 $('p3Counts').replaceChildren();$('p3CommandFields').replaceChildren();
 $('p3Search').value='';
 $('p3Password').value='';
 status('p3Session',message);
 status('p3SaveStatus','No pending changes.');
}
function render(){
 if(!allowed())return;
 $('p3Tabs').querySelectorAll('[data-p3-tab]').forEach(btn=>btn.setAttribute('aria-pressed',String(btn.dataset.p3Tab===state.tab)));
 const counts=[['Clients',rows('clients').length],['Requests',rows('requests').length],['Positions',rows('requestLines').length],['Agencies',rows('agencies').length],['Interviews',rows('interviews').length]];
 $('p3Counts').replaceChildren(...counts.map(([name,n])=>{const box=el('div');box.className='metric';box.append(el('strong',n),el('span',name));return box}));
 const cols=kind[state.tab]||[];
 const tr=el('tr');
 for(const [name] of cols)tr.append(el('th',name));
 $('p3TableHead').replaceChildren(tr);
 const filter=$('p3Search').value.toLocaleLowerCase('en');
 const visible=rows(state.tab).filter(item=>!filter||cols.some(([,key])=>String(item[key]??'').toLocaleLowerCase('en').includes(filter)));
 const body=$('p3TableBody');body.replaceChildren();
 for(const item of visible.slice(0,250)){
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
 $('p3RecordInfo').textContent=visible.length+' of '+rows(state.tab).length+' verified '+state.tab+' records'+(visible.length>250?' (first 250 shown)':'');
 buildFields();
}
function options(name){
 const catalogOptions={
  clients:rows('clients').filter(x=>x.status==='active').map(x=>[x.id,x.client_code+' — '+x.legal_name]),
  workUnits:rows('workUnits').map(x=>[x.id,x.unit_code+' — '+x.display_name]),
  requests:rows('requests').map(x=>[x.id,x.request_number+' — '+x.status]),
  requestLines:rows('requestLines').map(x=>[x.id,x.position_title+' × '+x.quantity]),
  agencies:rows('agencies').filter(x=>x.status==='active').map(x=>[x.id,x.agency_code+' — '+x.legal_name]),
  sourcing:rows('sourcing').filter(x=>x.status==='verified').map(x=>[x.id,x.request_line_id])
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
  if(type.startsWith('choices:')||['clients','workUnits','requests','requestLines','agencies','sourcing'].includes(type)){
   input=el('select');
   input.append(new Option(required?'Select a verified record':'— None —',''));
   const list=type.startsWith('choices:')?type.slice(8).split('|').map(v=>[v,v]):options(type);
   for(const [value,display] of list)input.append(new Option(display,value));
  }else{
   input=el('input');
   input.type=type;
   if(type==='number')input.min='1';
   if(type==='date'){
    const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Riyadh',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());
    const part=k=>parts.find(p=>p.type===k)?.value;
    input.value=[part('year'),part('month'),part('day')].join('-');
   }
  }
  input.name=name;input.required=required;input.id='p3field-'+name;
  if(type==='number')input.step='1';
  if(type==='text'&&name==='startsAt')input.placeholder='2027-01-05T11:00:00+03:00';
  if(type==='text')input.maxLength=250;
  wrapper.append(input);form.append(wrapper);
 }
}
function values(){
 const out={};
 for(const input of $('p3CommandFields').querySelectorAll('input,select')){
  let v=input.value.trim();
  if(!v)continue;
  if(input.type==='number'){v=Number(v);if(!Number.isSafeInteger(v))throw Error('Enter a whole number for '+input.name);}
  out[input.name]=v;
 }
 return out;
}
function prevalidate(action,v){
 const actor={role:'super_admin',clientScopes:null};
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
   api.sourcing({...v,approvedClientMappingEvidence:v.evidenceRef},requests,lines,agencies,actor);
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
async function submit(command,data){
 if(state.busy)throw Error('A save is already in progress');
 lock(true);
 status('p3SaveStatus','Saving to staging database — not yet confirmed.');
 try{
  const user=await verifiedUser();
  if(!state.userId||state.userId!==user.id)throw Error('Account switched; reload authorized records before saving');
  const saved=errorOf(await state.db.rpc('hrms_phase3_command',{p_entity:command,p_data:data}),'Save rejected');
  if(saved?.confirmed!==true||!saved.id)throw Error('Database did not confirm the change');
  status('p3SaveStatus','Confirmed saved to staging • '+command+' • record '+saved.id);
  const next=errorOf(await state.db.rpc('hrms_phase3_catalog'),'Reload saved staging data');
  if(!next||!Array.isArray(next.clients))throw Error('Save confirmed; refresh failed. Reopen the authorized catalog.');
  state.catalog=next;
  render();
  return saved;
 }catch(e){
  status('p3SaveStatus','Not confirmed: '+e.message,true);
  throw e;
 }finally{lock(false)}
}
$('p3AuthForm').addEventListener('submit',async e=>{
 e.preventDefault();if(state.busy)return;lock(true);
 try{
  const db=await supa();
  const res=await db.auth.signInWithPassword({email:$('p3Email').value.trim(),password:$('p3Password').value});
  errorOf(res,'Sign-in rejected');
  $('p3Password').value='';
  lock(false);await catalog();
 }catch(err){privateReset('Staging access denied: '+err.message);lock(false)}
});
$('p3SignOut').addEventListener('click',async()=>{
 if(state.busy)return;lock(true);
 try{await state.db?.auth.signOut()}catch(_){}finally{privateReset('Signed out. Staging data cleared.');lock(false)}
});
$('p3Refresh').addEventListener('click',async()=>{
 if(state.busy)return;lock(true);
 try{await catalog()}catch(err){privateReset('Could not verify staging access: '+err.message)}finally{lock(false)}
});
$('p3Tabs').addEventListener('click',e=>{
 const tab=e.target?.dataset?.p3Tab;if(!tab||!kind[tab])return;
 state.tab=tab; $('p3Search').value='';render();
});
$('p3Search').addEventListener('input',()=>{if(allowed())render()});
$('p3Action').addEventListener('change',buildFields);
$('p3CommandForm').addEventListener('submit',async e=>{
 e.preventDefault();
 if(!allowed()||state.busy)return;
 try{
  const action=$('p3Action').value,data=values();
  prevalidate(action,data);
  await submit(action,data);
 }catch(err){if(!String($('p3SaveStatus').textContent).startsWith('Not confirmed:'))status('p3SaveStatus','Not saved: '+err.message,true)}
});
root.addEventListener('pageshow',()=>{
 if(!state.userId){privateReset('Staging sign-in required. No business records shown.')}
});
root.addEventListener('beforeunload',()=>{state.catalog=null;state.userId=null});
privateReset('Staging sign-in required. No business records shown.');
root.SafwatHrmsPhase3Staging=Object.freeze({
 getStatus:()=>Object.freeze({authenticated:allowed(),tab:state.tab,records:rows(state.tab).length}),
 refresh:()=>catalog()
});
})(window);
