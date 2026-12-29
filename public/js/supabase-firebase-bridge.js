/* Safwat Supabase bridge for the legacy R-00..R-05 interface.
 * This is a *client API compatibility adapter*, not Firebase Auth/RTDB:
 * every privileged operation is made by the logged-in Supabase user and
 * enforced by PostgreSQL/RLS/SECURITY DEFINER RPC checks. No local fallback.
 * The original Firebase project is not contacted from this page.
 */
(function(root){
'use strict';
const api=()=>root.SafwatSupabase;
const authListeners=new Set(), subscriptions=new Set(), transient=new Map();
const scope='safwat/databases/main';
let signedIn=null,initialized=false,initializing=null,mainEnvelope=null,mainReadAt=0,mainPending=null,revision=null,poll=null,revisionPending=null,authEpoch=0;
// Connection evidence is session-scoped and only successful workspace RPCs
// update lastWorkspaceSuccess. Cached snapshots and browser network state do not.
let lastWorkspaceSuccess=null,workspaceReadFailed=false;
let linkProtection=null,visaAnchors=null;
const now=()=>new Date().toISOString();
function workspaceStatus(){
 const state=!signedIn?'signed-out':workspaceReadFailed?'unavailable':
   lastWorkspaceSuccess===null?'checking':
   Date.now()-lastWorkspaceSuccess>45000?'stale':'connected';
 return Object.freeze({state,lastSuccess:lastWorkspaceSuccess,revision});
}
const clone=x=>x===undefined?undefined:JSON.parse(JSON.stringify(x));
// The normalized server relationships remain authoritative. Legacy report code
// often resolves a raw ID globally, so present only unique reciprocal same-client
// references to it. Keep original values in the session/revision-scoped ledger;
// never delete or guess historical links, and never persist the display marker.
const clientKey=x=>String(x??'').trim().toLowerCase();
const hasLink=x=>x!==undefined&&x!==null&&String(x).trim()!=='';
function protectLinks(raw){
 const data=clone(raw);
 const cases=Array.isArray(data.recruitmentCases)?data.recruitmentCases:[];
 const visas=Array.isArray(data.visaRecords)?data.visaRecords:[];
 const index=rows=>{
   const result=new Map();
   for(const row of rows)if(row&&hasLink(row.id)){
     const key=String(row.id),list=result.get(key)||[];list.push(row);result.set(key,list);
   }
   return result;
 };
 const caseIndex=index(cases),visaIndex=index(visas);
 let marker='[Link requires review]';
 while(caseIndex.has(marker)||visaIndex.has(marker))marker+='!';
 const issues=[];
 function scan(rows,own,targets,collection,field,back){
   rows.forEach((row,i)=>{
     if(!row||!hasLink(row[field]))return;
     const matches=targets.get(String(row[field]))||[];
     const v=matches[0],same=own.get(String(row.id))?.length===1&&matches.length===1&&clientKey(row.client)&&clientKey(v.client)===clientKey(row.client);
     if(same&&String(v[back]??'')===String(row.id??''))return;
     issues.push({collection,i,id:row.id,client:row.client,createdAt:row.createdAt,candidateId:row.candidateProfileId,field,original:row[field]});
   });
 }
 scan(cases,caseIndex,visaIndex,'recruitmentCases','linkedVisaId','linkedRecruitmentCaseId');
 scan(visas,visaIndex,caseIndex,'visaRecords','linkedRecruitmentCaseId','linkedVisaId');
 // Scan both sides before masking; never treat a masked reference as raw data.
 for(const issue of issues)data[issue.collection][issue.i][issue.field]=marker;
 return {data,issues,marker};
}
function restoreProtectedLinks(data,protection){
 if(!protection)throw deny('Reload the verified workspace before saving.');
 const raw=clone(data),{issues,marker}=protection;
 for(const q of issues){
   const matches=(raw[q.collection]||[]).filter(row=>row?.id===q.id&&row.client===q.client&&row.createdAt===q.createdAt&&row.candidateProfileId===q.candidateId);
   const row=matches[0];
   if(matches.length!==1)
     throw deny('A historical link requires review before changing its record identity or client.');
   // Some legacy forms normalize an empty select on an unrelated edit.
   // Preserve the exact original reference for empty/untouched controls.
   // A legacy accepted-save echo can expose the exact original raw ID.
   // That exact historical reference is not a new association and is safe
   // to restore unchanged. Other nonempty values remain strictly denied.
   if(row[q.field]!==marker&&row[q.field]!==q.original&&hasLink(row[q.field]))
     throw deny('A historical link requires review before changing its visa association.');
   row[q.field]=q.original;
 }
 const check=protectLinks(raw);
 const key=q=>JSON.stringify([q.collection,q.id,q.client,q.createdAt,q.candidateId,q.field,q.original]);
 // No new unverified association and no silent resolution of a historical one.
 const existing=new Set(issues.map(key));
 if(check.issues.length!==issues.length||check.issues.some(q=>!existing.has(key(q))))
   throw deny('Only unique, reciprocal links within the same client can be saved. Historical links require individual review.');
 return raw;
}
// SQL assigns permanent row_no positions to every imported visa. Some legacy
// table handlers may reorder their working array; sorting that display data
// must not turn an unrelated visa edit into a rejected full-workspace save.
// Capture the exact authenticated RPC order, not IDs derived from a local cache.
function captureVisaAnchors(data){
 const rows=data?.visaRecords;
 if(!Array.isArray(rows))throw deny('Reload the verified visa inventory before saving.');
 const seen=new Set();
 const caseRefs=new Set((data?.recruitmentCases||[]).map(c=>String(c?.linkedVisaId??'')).filter(Boolean));
 return rows.map(row=>{
  const id=String(row?.id??'');
  if(!id||seen.has(id))throw deny('The loaded visa identities are ambiguous; ask an administrator to review them.');
  seen.add(id);
  return Object.freeze({id,client:String(row.client??''),createdAt:String(row.createdAt??''),
   linked:!!String(row.linkedRecruitmentCaseId??'').trim()||caseRefs.has(id)});
 });
}
// Only a confirmed authenticated workspace may supply the original client.
// The legacy R-01 form may hold a dirty local draft after a failed save;
// using that mutable draft as the Client source repeats the rejection.
function verifiedVisaClient(visaId){
 if(!authorized()||!mainEnvelope||!visaAnchors||linkProtection?.revision!==mainEnvelope.version)return null;
 const id=String(visaId??'');
 const anchor=visaAnchors.find(row=>row.id===id);
 return anchor ? anchor.client : null;
}
function preserveVisaPositions(data){
 const rows=data?.visaRecords;
 if(!Array.isArray(rows)||!visaAnchors)throw deny('Reload the verified visa inventory before saving.');
 const baseline=new Map(visaAnchors.map(row=>[row.id,row]));
 const existing=new Map(),added=[],seen=new Set();
 let changedClients=0;
 for(const row of rows){
  const id=String(row?.id??'');
  if(!id||seen.has(id))throw deny('Duplicate or missing visa identity in the pending edit. No data was saved.');
  seen.add(id);
  const original=baseline.get(id);
  if(!original){added.push(row);continue;}
  if(String(row.client??'')!==original.client){
   // A visa without any linked candidate is an independent inventory slot.
   // The SQL RPC checks the same source and enforces single-row changes.
   if(original.linked||String(row.linkedRecruitmentCaseId??'').trim()||
      !String(row.client??'').trim())
    throw deny('Visa '+id+' is linked or its Client is blank. Unlink safely before changing the Client.');
   changedClients++;
  }
  if(String(row.createdAt??'')!==original.createdAt)
   throw deny('Visa '+id+' has a changed creation timestamp. Reload and review before saving.');
  existing.set(id,row);
 }
 if(changedClients>1)throw deny('Change one visa Client per save. Other Client cells were not changed automatically.');
 for(const original of visaAnchors)if(!existing.has(original.id))
  throw deny('An existing visa was removed or its identity changed. Restore the original record before saving.');
 // Rebuild the *outgoing clone* only. All edited fields stay with their
 // original record, and genuinely new visas remain appended in arrival order.
 data.visaRecords=visaAnchors.map(a=>existing.get(a.id)).concat(added);
 return data;
}
function setEnvelope(envelope,raw){
 const protectedView=protectLinks(raw);
 visaAnchors=captureVisaAnchors(raw);
 linkProtection={...protectedView,revision:envelope.version};
 mainEnvelope={...envelope,data:protectedView.data};
 mainReadAt=Date.now();revision=envelope.version;
 return mainEnvelope;
}
async function prepareWorkspaceForSave(data,expectedRevision){
 guardSave();
 const env=await readForSave();
 if(env.version!==expectedRevision||linkProtection?.revision!==expectedRevision)
   throw deny('Workspace revision changed. Reload before saving.');
 return preserveVisaPositions(restoreProtectedLinks(data,linkProtection));
}
function cleanPath(p){return String(p||'').replace(/^\/+|\/+$/g,'');}
function snapshot(value,key){return Object.freeze({key:key||null,val:()=>clone(value),exists:()=>value!==null&&value!==undefined,forEach:fn=>{if(!value||typeof value!=='object')return false;for(const [k,v]of Object.entries(value))if(fn(snapshot(v,k))===true)return true;return false;}});}
function deny(message){const e=new Error(message);e.code='PERMISSION_DENIED';return e;}
function authorized(){return !!signedIn&&root.document?.body?.classList.contains('ent-authenticated');}
function guardSave(){
 if(root.SafwatServer?.active)throw deny('Open the complete workspace before saving.');
 if(!authorized())throw deny('Sign in with an approved Supabase account before saving.');}
async function sdk(){if(!api())throw Error('Supabase backend not initialized');return api();}
function normalizeProfile(p){
 if(!p||p.approval_status!=='approved')return null;
 const role=p.role==='super_admin'?'admin':p.role;
 if(!['viewer','editor','admin'].includes(role))return null;
 // A global legacy workspace cannot safely write an incomplete client-scoped
 // snapshot. Scoped users are read only; server RLS remains authoritative.
 return {uid:p.user_id,email:p.email,displayName:p.display_name||p.email,
  role:p.client_scopes!==null?'viewer':role,
  // Preserve the exact effective server rank alongside the legacy admin alias.
  verifiedRole:p.client_scopes!==null?'viewer':p.role,disabled:!!p.disabled,
  clientScopes:p.client_scopes,emailVerified:!!p.email_verified,
  approvedAt:p.approved_at||now()};
}
async function readAuth(){
 const backend=await sdk(),u=await backend.currentUser();
 if(!u)return null;
 return Object.freeze({
  uid:u.id,email:u.email,isAnonymous:false,emailVerified:!!u.email_confirmed_at,
  displayName:u.user_metadata?.full_name||u.email?.split('@')[0]||'Staff',
  reload:async()=>{const fresh=await backend.currentUser();if(!fresh)throw deny('Session expired');},
  getIdToken:async(force)=>{const client=await backend.client();if(force){const refreshed=await client.auth.refreshSession();if(refreshed.error)throw refreshed.error;}const s=await client.auth.getSession();if(s.error||!s.data.session)throw deny('Session expired');return s.data.session.access_token;},
  sendEmailVerification:async()=>{const client=await backend.client();const r=await client.auth.resend({type:'signup',email:u.email,options:{emailRedirectTo:root.location.origin+'/supabase-full.html'}});if(r.error)throw r.error;},
  updateProfile:async(changes)=>{const client=await backend.client();const r=await client.auth.updateUser({data:{full_name:changes?.displayName||''}});if(r.error)throw r.error;}
 });
}
async function setCurrent(user){authEpoch++;root.SafwatServer?.reset();signedIn=user;mainEnvelope=null;mainReadAt=0;mainPending=null;revisionPending=null;revision=null;linkProtection=null;visaAnchors=null;lastWorkspaceSuccess=null;workspaceReadFailed=false;
 if(!user){if(root.DB)root.DB=null;root._entCloudMode=false;root._entCloudOffline=false;root.document?.body?.classList.remove('ent-authenticated');}
 for(const fn of [...authListeners])try{fn(user);}catch(e){root.console?.warn('Auth listener:',e?.message);}
}
async function initAuth(){
 if(initializing)return initializing;
 initializing=(async()=>{try{await setCurrent(await readAuth());initialized=true;}catch(e){initialized=true;await setCurrent(null);root.console?.warn('Supabase session verification failed:',e.message);}})();
 return initializing;
}
const auth={
 get currentUser(){return signedIn;},
 setPersistence:async()=>{},
 onAuthStateChanged(fn){if(typeof fn!=='function')throw Error('Auth listener required');authListeners.add(fn);if(initialized)Promise.resolve().then(()=>{if(authListeners.has(fn))fn(signedIn);});else void initAuth();return()=>authListeners.delete(fn);},
 async signInWithEmailAndPassword(email,password){await initAuth();const backend=await sdk();await backend.signIn(email,password);const u=await readAuth();if(!u)throw deny('Verified sign-in required');await setCurrent(u);return{user:u};},
 async createUserWithEmailAndPassword(email,password){await initAuth();const backend=await sdk();await backend.signUp(email,password,''); // Confirmation email is sent by Supabase.
 await setCurrent(null);return{user:null};},
 async sendPasswordResetEmail(email){const backend=await sdk();return backend.resetPassword(email);},
 async signOut(){await initAuth();const backend=await sdk();await backend.signOut();await setCurrent(null);}
};
function authFactory(){return auth;}
authFactory.Auth={Persistence:{LOCAL:'local'}};
async function currentRoleRecord(uid){if(!signedIn)return null;const backend=await sdk();const p=await backend.profile();
 if(!p)return null;if(uid&&uid!==p.user_id)return null;return normalizeProfile(p);}
async function pendingRecords(){
 const backend=await sdk(),mine=await backend.profile();if(!mine||!mine.email_verified)return{};
 if(!['admin','super_admin'].includes(mine.role))return{};
 const rows=await backend.pendingStaff();
 const result={};
 for(const p of rows||[])if(p&&p.user_id&&p.approval_status!=='approved'){
  result[p.user_id]={uid:p.user_id,email:p.email,displayName:p.display_name,
   status:p.approval_status||'pending',disabled:!!p.disabled,requestedAt:p.created_at||now()};
 }
 return result;
}
async function readMain(force,explicit=false){
 if(!explicit&&root.SafwatServer?.active)throw deny('Paged reports have no editable workspace snapshot.');
 if(!signedIn)throw deny('Supabase session required.');
 if(!force&&mainEnvelope&&Date.now()-mainReadAt<3000&&!workspaceReadFailed)return mainEnvelope;
 if(mainPending)return mainPending;
 const epoch=authEpoch,uid=signedIn.uid;
 const current=()=>epoch===authEpoch&&signedIn?.uid===uid;
 // Start in a microtask so the pending reference exists even on a synchronous failure.
 const task=Promise.resolve().then(async()=>{
   const backend=await sdk(),x=await backend.loadWorkspace();
   if(!current()||(typeof explicit==='function'&&!explicit()))throw deny('Session changed during database load.');
   if(!x?.data||!Number.isSafeInteger(Number(x.version)))throw Error('Invalid Supabase workspace response');
   const env={version:Number(x.version),savedAt:x.savedAt||now(),updatedBy:'supabase-rpc',updatedByName:'Supabase',data:x.data};
   const view=setEnvelope(env,x.data);
   lastWorkspaceSuccess=mainReadAt;workspaceReadFailed=false;
   return view;
 }).catch(e=>{
   if(current())workspaceReadFailed=true;
   throw e;
 }).finally(()=>{
   if(mainPending===task)mainPending=null;
 });
 mainPending=task;
 return task;
}
// Use only the actor-scoped, server-confirmed snapshot to propose a CAS save.
 // Supabase atomically rejects a stale expected_revision. No prior full
 // download is needed: an intervening remote edit results in a conflict.
 async function readForSave(){
  guardSave();
  if(mainEnvelope&&!workspaceReadFailed&&linkProtection?.revision===mainEnvelope.version)
    return mainEnvelope;
  return readMain(true);
 }
 function splitMain(path){return path===scope?'':path.startsWith(scope+'/')?path.slice(scope.length+1):null;}
function propGet(object,path){for(const part of path.split('/').filter(Boolean)){if(object==null)return null;object=object[part];}return object===undefined?null:object;}
async function read(path,force=false){
 const sub=splitMain(path);
 if(sub!==null){const env=await readMain(force);return sub?propGet(env,sub):env;}
 if(!signedIn)throw deny('Signed-in staff required');
 const p=path.split('/'),backend=await sdk();
 if(path==='safwat/users')return normalizeProfile(await backend.profile());
 if(p[0]==='safwat'&&p[1]==='users')return await currentRoleRecord(p[2]);
 if(path==='safwat/pendingUsers')return pendingRecords();
 if(p[0]==='safwat'&&p[1]==='pendingUsers'){
  if(p.length===3){
   const me=await backend.profile();
   if(me?.user_id===p[2]&&me?.approval_status!=='approved')return{uid:me.user_id,status:me.approval_status||'pending',email:me.email,displayName:me.display_name};
  }
  const pend=await pendingRecords();return p[2]?pend[p[2]]||null:pend;
 }
 return transient.has(path)?clone(transient.get(path)):null;
}
async function write(path,value,action='set'){
 const sub=splitMain(path);
 if(sub!==null){
  guardSave();
  if(sub&&(!sub.startsWith('data/')||sub.includes('candidateProfileId')))throw deny('Use revision-checked Supabase data saves for this operation.');
  const env=await readForSave();let next=clone(env);
  if(sub){
   const bits=sub.split('/');let item=next;
   for(let i=0;i<bits.length-1;i++){const k=bits[i];if(item[k]===undefined)item[k]={};item=item[k];}
   if(action==='remove')delete item[bits.at(-1)];else if(action==='update')Object.assign(item[bits.at(-1)],value);else item[bits.at(-1)]=value;
  }else if(action==='remove')throw deny('Operational database cannot be removed.');
  else if(action==='update'){Object.assign(next,value);}else next=value;
  if(!next?.data||next.version!==env.version&&next.version!==env.version+1)throw deny('Invalid versioned workspace write.');
  const raw=preserveVisaPositions(restoreProtectedLinks(next.data,linkProtection));
  const epoch=authEpoch;
  const out=await (await sdk()).saveWorkspace(raw,env.version);
  if(epoch!==authEpoch)throw deny('Session changed during save. Reload the verified workspace.');
  next.version=Number(out.version);setEnvelope(next,raw);
  await notifyScope(true);return;
 }
 if(!signedIn)throw deny('Sign-in required');
 const p=path.split('/'),backend=await sdk();
 if(p[0]==='safwat'&&p[1]==='users'&&p[2]){
  if(action==='update'&&p[2]===signedIn.uid&&value&&Object.keys(value).every(k=>['lastSeenAt','emailVerified'].includes(k)))return;
  if(action==='set'&&value?.role){
   if(!['viewer','editor','admin'].includes(value.role))throw deny('Invalid role.');
   return backend.updateStaff(p[2],{role:value.role,approval_status:'approved',disabled:false});
  }
  throw deny('Staff profile changes require the audited Supabase staff RPC.');
 }
 if(p[0]==='safwat'&&p[1]==='pendingUsers'){
  if(p[2]===signedIn.uid&&action==='set')return; // Signup auto-creates an unapproved profile server-side.
  if(p[2]&&action==='update'&&value?.status==='rejected')return backend.updateStaff(p[2],{approval_status:'rejected'});
  if(p[2]&&action==='remove')return; // Approved/purged entries are derived server-side.
  throw deny('Account requests are managed in Supabase, not browser storage.');
 }
 if(p[0]==='safwat'&&['locks','presence','diagnostics'].includes(p[1])){
  if(action==='remove')transient.delete(path);
  else if(action==='update')transient.set(path,{...(transient.get(path)||{}),...clone(value)});
  else transient.set(path,clone(value));
  return;
 }
 throw deny('Unsupported legacy Firebase write: '+p.slice(0,2).join('/'));
}
async function notifyScope(acceptedEnvelope=false){
 // The accepted CAS result already contains the current snapshot; do not
 // download it again merely to notify the existing workspace listeners.
 for(const x of [...subscriptions])if(x.path===scope&&x.event==='value')
   void emitSubscription(x,acceptedEnvelope);
}
async function emitSubscription(x,acceptedEnvelope=false){
 if(!subscriptions.has(x)||!signedIn)return;
 if(root.SafwatServer?.active&&splitMain(x.path)!==null)return;
 const epoch=authEpoch;
 try{
  const value=acceptedEnvelope&&mainEnvelope?mainEnvelope:await read(x.path);
  if(subscriptions.has(x)&&epoch===authEpoch&&signedIn)x.fn(snapshot(value));
 }catch(e){if(x.error)try{x.error(e)}catch{}}
}
function verifyRevision(){
 if(revisionPending)return revisionPending;
 if(!signedIn)return Promise.resolve();
 const epoch=authEpoch,uid=signedIn.uid;
 const current=()=>epoch===authEpoch&&signedIn?.uid===uid;
 const task=Promise.resolve().then(async()=>{
  const was=revision;
  if(root.SafwatServer?.active){
    const version=await (await sdk()).workspaceRevision();
    if(current()&&root.SafwatServer?.active){
      revision=version;lastWorkspaceSuccess=Date.now();workspaceReadFailed=false;
      root.SafwatServer.recheck(version);
    }
    return;
  }
  if(mainEnvelope&&!workspaceReadFailed&&was!==null){
    const remote=await (await sdk()).workspaceRevision();
    if(!current())return;
    if(remote===was){
      // An authenticated, RLS-enforced read is genuine connection evidence.
      // It does not claim that unsaved local edits have been persisted.
      lastWorkspaceSuccess=Date.now();workspaceReadFailed=false;
      return;
    }
  }
  await readMain(true);
  if(current()&&was!==null&&was!==revision)await notifyScope(true);
 }).catch(e=>{
  if(current()){workspaceReadFailed=true;root.SafwatServer?.unavailable();}
  // The next poll retries; never claim a successful DB read on failure.
 }).finally(()=>{if(revisionPending===task)revisionPending=null;});
 revisionPending=task;return task;
}
function startPoll(){
 if(poll)return;
 poll=setInterval(async()=>{
  if(!signedIn)return;
  const hasMain=[...subscriptions].some(s=>splitMain(s.path)!==null);
  if(hasMain&&root.document?.hidden!==true)await verifyRevision();
  for(const x of [...subscriptions])if(splitMain(x.path)===null)void emitSubscription(x);
 },15000);
 root.document?.addEventListener?.('visibilitychange',()=>{
   if(root.document.hidden===false&&signedIn)void verifyRevision();
 });
}
class Ref{
 constructor(path){this.path=cleanPath(path);this.key=this.path.split('/').at(-1)||null;}
 child(k){return new Ref(this.path+'/'+String(k));}
 toString(){return 'supabase://'+this.path;}
 async once(event){if(event!=='value')throw Error('Only value snapshots are supported');return snapshot(await read(this.path));}
 async snapshotForSave(){
  if(this.path!==scope)throw deny('Verified workspace only.');
  return snapshot(await readForSave());
 }
 on(event,fn,error){if(event!=='value')throw Error('Only value listeners are supported');
 const sub={path:this.path,event,fn,error};subscriptions.add(sub);startPoll();
 Promise.resolve().then(()=>emitSubscription(sub));return fn;}
 off(event,fn){for(const s of [...subscriptions])if(s.path===this.path&&(!event||s.event===event)&&(!fn||s.fn===fn))subscriptions.delete(s);}
 set(value){return write(this.path,value);}
 update(value){return write(this.path,value,'update');}
 remove(){return write(this.path,null,'remove');}
 async transaction(updater){
  if(typeof updater!=='function')throw Error('Transaction callback required');
  if(splitMain(this.path)!==null){
    guardSave();const current=clone(await readForSave()),next=updater(clone(current));
    if(next===undefined)return{committed:false,snapshot:snapshot(current)};
    if(!next?.data||next.version!==current.version+1)throw deny('Invalid revision-checked transaction.');
    try{
      const raw=preserveVisaPositions(restoreProtectedLinks(next.data,linkProtection)),epoch=authEpoch;
      const result=await (await sdk()).saveWorkspace(raw,current.version);
      if(epoch!==authEpoch)throw deny('Session changed during save. Reload the verified workspace.');
      next.version=Number(result.version);const view=setEnvelope(next,raw);
      await notifyScope(true);return{committed:true,snapshot:snapshot(view)};
    }catch(e){if(/reload|revision|conflict|saved first/i.test(e.message||''))return{committed:false,snapshot:snapshot(current)};throw e;}
  }
  // Non-workspace locks are advisory only. DB writes are protected by CAS.
  const value=await read(this.path),next=updater(clone(value));
  if(next===undefined)return{committed:false,snapshot:snapshot(value)};
  await write(this.path,next);return{committed:true,snapshot:snapshot(next)};
 }
 onDisconnect(){return{remove:async()=>{},cancel:async()=>{},set:async()=>{},update:async()=>{}};}
 orderByChild(){return this;}equalTo(){return this;}limitToLast(){return this;}
 push(value){const key='p_'+root.crypto.randomUUID().replaceAll('-','');const child=this.child(key);if(value!==undefined)void child.set(value);return child;}
}
function database(){return{ref:(path)=>new Ref(path),goOnline(){},goOffline(){}};}
const app={name:'supabase-bridge'};
const firebase={apps:[app],app:()=>app,initializeApp:()=>app,auth:authFactory,database,SDK_VERSION:'supabase-compat'};
root.firebase=firebase;
root.SafwatSupabaseBridge=Object.freeze({kind:'supabase-only',
 async openFull(valid){if(!authorized())throw deny('Sign in first.');return clone(await readMain(true,valid));},
 reportRead(version){
   if(signedIn&&root.SafwatServer?.active&&Number.isSafeInteger(version)){
     revision=version;lastWorkspaceSuccess=Date.now();workspaceReadFailed=false;
   }
 },currentVersion:()=>revision,workspaceStatus,prepareWorkspaceForSave,verifiedVisaClient,protectedLinkCount:()=>linkProtection?.issues.length||0,signOut:()=>auth.signOut(),read:read,auth});
// Recovery after a network interruption requires a fresh workspace response.
root.addEventListener?.('offline',()=>{lastWorkspaceSuccess=null;workspaceReadFailed=false;});
void initAuth();
})(window);
