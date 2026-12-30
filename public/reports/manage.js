/* SAFWAHR admin report management. No service keys or client data caching. */
(function(){
'use strict';
const ROOT='https://vmpgfvudnkuxqqwgyorh.supabase.co';
const PUBLISHABLE='sb_publishable_8XEq1QobT0FUVcgVOg8HiQ_duBZMcSC'; // Public browser-safe Supabase publishable key.
const API=ROOT+'/functions/v1/safwat-live-reports';
const $=id=>document.getElementById(id);
const state={jwt:null,links:[],clientLabels:[],password:null,createdUrl:null,busy:false};
const message=(txt,error=false)=>{$('adminNotice').textContent=txt;$('adminNotice').dataset.error=String(error)};
const elem=(tag,txt)=>{const e=document.createElement(tag);if(txt!==undefined)e.textContent=String(txt??'');return e};
const randomPassword=()=>{
 const charset='ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%';
 const bytes=new Uint32Array(24);crypto.getRandomValues(bytes);
 return Array.from(bytes,x=>charset[x%charset.length]).join('');
};
const validSlug=s=>/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(s)&&s.length<=85&&s.length>=3;
function busy(flag){
 state.busy=flag;
 for(const id of ['createBtn','reloadLinks','generatePassword']){
  if($(id))$(id).disabled=flag;
 }
}
function confirmAction(title,detail,action){
 const dialog=$('reviewAction');
 if(!state.jwt||dialog.open)return Promise.resolve(false);
 $('reviewTitle').textContent=title;
 $('reviewDetail').textContent=detail;
 $('reviewAccept').textContent=action;
 dialog.returnValue='cancel';
 return new Promise(resolve=>{
  dialog.addEventListener('close',()=>{
   $('reviewDetail').textContent='';
   resolve(dialog.returnValue==='accept'&&!!state.jwt);
  },{once:true});
  dialog.showModal();
 });
}
function clearSecret(){
 state.password=null;state.createdUrl=null;
 $('created').hidden=true;
 $('newLink').textContent='';$('newSecret').textContent='';
}
function clear(){
 state.jwt=null;state.links=[];state.clientLabels=[];clearSecret();
 if($('reviewAction').open)$('reviewAction').close('cancel');
 $('staffPassword').value='';$('newPassword').value='';
 $('adminWorkspace').hidden=true;$('adminAuth').hidden=false;
 $('linkList').replaceChildren();
 $('createForm').reset();$('reportSearch').value='';$('linkCount').textContent='';
 $('adminNotice').textContent='';
 $('clientSearch').value='';$('clientCount').textContent='Client list will load after sign-in.';
 $('clientLabel').replaceChildren(new Option('Select an existing client label',''));
}
async function authLogin(email,password){
 const response=await fetch(ROOT+'/auth/v1/token?grant_type=password',{
  method:'POST',cache:'no-store',
  headers:{'Content-Type':'application/json','apikey':PUBLISHABLE},
  body:JSON.stringify({email,password})
 });
 const data=await response.json();
 if(!response.ok||!data?.access_token)throw Error('Staff sign-in unsuccessful');
 return data.access_token;
}
async function call(body){
 if(!state.jwt)throw Error('Administrator session expired');
 const session=state.jwt;
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),22000);
 try{
  const response=await fetch(API,{method:'POST',cache:'no-store',
   headers:{'Content-Type':'application/json','Authorization':'Bearer '+state.jwt},
   body:JSON.stringify(body),signal:controller.signal});
  const data=await response.json();
  if(!session||session!==state.jwt)throw Error('Administrator session ended');
  if(!response.ok){
   if(response.status===401||response.status===403){clear()}
   const err=Error(data?.error||'Operation rejected by reporting server');
   err.status=response.status;
   throw err;
  }
  return data;
 }finally{clearTimeout(timer)}
}
function showSecret(label,url,password){
 state.createdUrl=url;state.password=password;
 $('created').hidden=false;
 $('newLink').textContent=label+': '+url;
 $('newSecret').textContent='Password (shown only now): '+password;
 $('created').scrollIntoView({block:'center'});
}
function clientMessage(link){
 return 'Dear Team,\n\nYou can view your latest SAFWA HR recruitment progress using this secure report link:\n'+link+
  '\n\nThe report updates automatically. The access password will be shared separately.\n\nBest regards,\nSAFWA HR';
}
async function copyWithFeedback(text,description){
 try{
  if(!navigator.clipboard?.writeText)throw Error('Clipboard permission unavailable');
  await navigator.clipboard.writeText(text);
  message(description+' copied. Share only with the approved recipient.');
 }catch(e){message('Could not copy automatically. Select the displayed link or password and copy it manually.',true)}
}
function renderLinks(){
 const root=$('linkList');root.replaceChildren();
 if(!state.links.length){root.append(elem('p','No reports created. Create a verified client report above.'));return}
 const query=$('reportSearch').value.trim().toLocaleLowerCase('en');
 const results=state.links.filter(r=>[r.displayName,r.clientLabel,r.slug].some(v=>String(v||'').toLocaleLowerCase('en').includes(query)));
 if(!results.length)root.append(elem('p','No matching links.'));
 for(const item of results){
  const row=elem('div');row.className='link-item';
  const link='https://safwahr-workspace.web.app/reports/'+item.slug;
  const heading=elem('div');heading.className='actions';
  const badge=elem('span',item.enabled?'Active':'Revoked');badge.className='status-pill';
  badge.dataset.state=item.enabled?'live':'revoked';
  heading.append(elem('strong',item.displayName||item.slug),badge);
  row.append(heading,elem('code',link));
  row.append(elem('p','Client: '+item.clientLabel+
   ' • Public aggregate: '+(item.publicAggregate?'Enabled':'Off')+
   ' • Names: '+(item.allowNames?'Enabled':'Off')+
   ' • Identifiers: '+(item.allowIdentifiers?'Enabled':'Off')));
  const actions=elem('div');actions.className='link-actions';
  const copy=elem('button','Copy private link');copy.type='button';copy.className='outline';
  copy.onclick=()=>copyWithFeedback(link,'Private report link');
  const msg=elem('button','Copy client message');msg.type='button';msg.className='outline';
  msg.onclick=()=>copyWithFeedback(clientMessage(link),'Client-ready message');
  actions.append(copy,msg);
  if(item.publicAggregate&&item.enabled){
   const sum=elem('button','Copy public summary URL');sum.type='button';sum.className='outline';
   sum.onclick=()=>copyWithFeedback(link+'/summary','Approved aggregate-only URL');
   actions.append(sum);
  }
  if(item.enabled){
   const rotate=elem('button','Rotate password');rotate.type='button';rotate.className='outline';
   rotate.onclick=async()=>{
    if(state.busy||!await confirmAction('Rotate password?',item.slug+' will need a new password. Existing viewers will be locked out immediately.','Rotate password'))return;
    const pw=randomPassword();busy(true);
    try{
     const out=await call({action:'admin.rotate',slug:item.slug,password:pw});
     if(!out.confirmed)throw Error('Password rotation not confirmed');
     showSecret('Report link',link,pw);
     message('Password rotated. Share the new password separately; all prior sessions were revoked.');
    }catch(e){message(e.message,true)}finally{busy(false)}
   };
   actions.append(rotate);
   const revoke=elem('button','Revoke');revoke.type='button';revoke.className='admin-danger';
   revoke.onclick=async()=>{
    if(state.busy||!await confirmAction('Revoke report?', 'This permanently revokes the link for '+item.slug+' and ends all active sessions.','Revoke link'))return;
    busy(true);
    try{
     const out=await call({action:'admin.revoke',slug:item.slug});
     if(!out.confirmed)throw Error('Revocation unconfirmed');
     if(state.createdUrl===link)clearSecret();
     message('Report revoked immediately.');
     await refresh();
    }catch(e){message(e.message,true)}finally{busy(false)}
   };
   actions.append(revoke);
  }
  row.append(actions);root.append(row);
 }
}
function renderClientOptions(){
 const exact=$('clientLabel'),previous=exact.value;
 const search=$('clientSearch').value.trim().toLocaleLowerCase('en');
 const matched=state.clientLabels.filter(label=>label.toLocaleLowerCase('en').includes(search));
 const opts=[new Option('Select an existing client label',''),
   ...matched.map(label=>new Option(label,label))];
 // Keep an explicitly chosen label visible while the user searches, so the
 // report never silently switches client when an input is edited.
 if(previous&&!matched.includes(previous)&&state.clientLabels.includes(previous))
  opts.push(new Option(previous+' (currently selected)',previous));
 exact.replaceChildren(...opts);
 if(previous&&state.clientLabels.includes(previous))exact.value=previous;
 $('clientCount').textContent='Showing '+matched.length+' of '+state.clientLabels.length+
   ' exact client labels across recruitment and visa records.';
}
$('reportSearch').addEventListener('input',renderLinks);
$('clientSearch').addEventListener('input',renderClientOptions);
async function refresh(){
 const data=await call({action:'admin.list'});
 if(!Array.isArray(data.reports)||!Array.isArray(data.exactClientLabels))
  throw Error('The report directory was not verified');
 state.links=data.reports;$('linkCount').textContent=state.links.length;
 state.clientLabels=data.exactClientLabels;
 renderClientOptions();
 renderLinks();
}
$('signInForm').addEventListener('submit',async e=>{
 e.preventDefault();if(state.busy)return;busy(true);message('Verifying approved staff access…');
 try{
  state.jwt=await authLogin($('staffEmail').value.trim(),$('staffPassword').value);
  $('staffPassword').value='';
  try{
   await refresh();
   $('adminWorkspace').hidden=false;$('adminAuth').hidden=true;
   message('Verified administrator session. Create or copy approved client reports below.');
  }catch(e){
   if(e.status===401||e.status===403)throw e;
   // The staff credentials were accepted. A transient report API failure
   // must not be presented as an incorrect staff password.
   $('adminWorkspace').hidden=false;$('adminAuth').hidden=true;
   message('Signed in, but report settings could not be loaded. Use Refresh below to retry: '+e.message,true);
  }
 }catch(err){clear();message('Report administration sign-in failed: '+err.message,true)}
 finally{busy(false)}
});
$('clientLabel').addEventListener('change',()=>{
 const name=$('clientLabel').value;
 if(name&&!$('displayName').value)$('displayName').value=name+' recruitment report';
 if(name&&!$('slug').value)$('slug').value=name.toLocaleLowerCase('en')
  .normalize('NFKD').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,85);
});
$('generatePassword').addEventListener('click',()=>{$('newPassword').value=randomPassword()});
$('includeIdentifiers').addEventListener('change',()=>{
 if($('includeIdentifiers').checked)$('includeNames').checked=true;
});
$('createForm').addEventListener('submit',async e=>{
 e.preventDefault();if(state.busy)return;
 const slug=$('slug').value.trim();
 if(!validSlug(slug))return message('Choose a lowercase, hyphenated report address.',true);
 if($('includeIdentifiers').checked&&!await confirmAction('Share sensitive identifiers?', 'Approve passport and MOFA disclosure to the named recipient for '+$('clientLabel').value+'?', 'Approve sharing'))
  return;
 const password=$('newPassword').value;
 if(password.length<12)return message('Use a password with at least 12 characters.',true);
 const payload={
  action:'admin.create',slug,clientLabel:$('clientLabel').value,
  displayName:$('displayName').value.trim(),password,
  approval:$('approval').value.trim(),publicAggregate:$('publicAggregate').checked,
  names:$('includeNames').checked,identifiers:$('includeIdentifiers').checked
 };
 const expires=$('expiry').value;
 if(expires)payload.expiresAt=new Date(expires).toISOString();
 busy(true);message('Saving server-verified report access…');
 try{
  const result=await call(payload);
  if(!result.confirmed)throw Error('Database did not confirm report creation');
  const url='https://safwahr-workspace.web.app/reports/'+slug;
  $('reportSearch').value='';showSecret('New private report',url,password);
  $('newPassword').value='';$('approval').value='';
  message('Secure report created. Give the link and password to the approved recipient via separate channels.');
  await refresh();
 }catch(err){message('Report not created: '+err.message,true)}
 finally{busy(false)}
});
$('copyCreated').addEventListener('click',()=>{
 if(state.createdUrl)copyWithFeedback(state.createdUrl,'Private report link');
});
$('copyClientMessage').addEventListener('click',()=>{
 if(state.createdUrl)copyWithFeedback(clientMessage(state.createdUrl),'Client-ready message');
});
$('copyCreatedPassword').addEventListener('click',()=>{
 if(state.password)copyWithFeedback(state.password,'Separate report password');
});
$('reloadLinks').addEventListener('click',async()=>{
 if(state.busy)return;busy(true);
 try{await refresh();message('Report directory refreshed.')}catch(e){message(e.message,true)}finally{busy(false)}
});
$('signOut').addEventListener('click',()=>{clear();message('Signed out. Report management data cleared.')});
window.addEventListener('pagehide',clear);
clear();
})();
