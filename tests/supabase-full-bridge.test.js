'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const html=fs.readFileSync('public/supabase-full.html','utf8');
const bridge=fs.readFileSync('public/js/supabase-firebase-bridge.js','utf8');
const loader=fs.readFileSync('public/js/supabase-cloudfirst.js','utf8');
function fixture(customData){
 let signedIn=false, revision=1, saved=[], listeners=[], time=100000, failRead=false, loads=0,checks=0,pollTick=null;
 class Clock extends Date {static now(){return time;}}
 const user={id:'11111111-1111-4111-8111-111111111111',email:'owner@example.invalid',email_confirmed_at:'2026-12-17T00:00:00Z'};
 const staff={user_id:user.id,email:user.email,role:'super_admin',approval_status:'approved',disabled:false,client_scopes:null,email_verified:true};
 let data={meta:{audit:[]},recruitmentCases:[{id:'RC-000001',client:'DEMO CLIENT',candidateProfileId:'22222222-2222-4222-8222-222222222222',createdAt:'2026-12-17T00:00:00Z',name:'TEST'}],visaRecords:[{id:'VR-000001',client:'DEMO CLIENT'}],campaigns:[],ceoCases:[],customStages:[]};
 if(customData)data=JSON.parse(JSON.stringify(customData));
 let allowed=true;
 const classes={contains:x=>x==='ent-authenticated'&&allowed,remove:()=>{allowed=false}};
 const backend={
  currentUser:async()=>signedIn?user:null,
  profile:async()=>signedIn?staff:null,
  client:async()=>({auth:{getSession:async()=>({data:{session:{access_token:'synthetic'}}})}}),
  signIn:async()=>{signedIn=true;return staff;},
  signOut:async()=>{signedIn=false;},
  signUp:async()=>({}),resetPassword:async()=>true,
  workspaceRevision:async()=>{checks++;if(failRead||!signedIn||staff.approval_status!=='approved')throw Error('Synthetic revision unavailable');return revision;},
  loadWorkspace:async()=>{loads++;if(failRead)throw Error('Synthetic workspace unavailable');if(!signedIn||staff.approval_status!=='approved')throw Error('not approved');return{version:revision,data:JSON.parse(JSON.stringify(data))};},
  saveWorkspace:async(value,expected)=>{if(expected!==revision)throw Error('Another staff member saved first; reload');saved.push(JSON.parse(JSON.stringify(value)));data=JSON.parse(JSON.stringify(value));revision++;return{version:revision};},
  pendingStaff:async()=>[],updateStaff:async()=>true
 };
 const root={SafwatSupabase:backend,document:{body:{classList:classes}},console:{warn:()=>{}},crypto:{randomUUID:()=>String(Date.now())},location:{origin:'https://safwat.test'},DB:{old:true}};
 const context=vm.createContext({window:root,console,Date:Clock,Promise,setInterval:fn=>{pollTick=fn;return 1;}});
 vm.runInContext(bridge,context,{filename:'supabase-firebase-bridge.js'});
 return{root,backend,user,staff,saved,advance:ms=>time+=ms,failRead:v=>failRead=v,allow:v=>allowed=v,get loads(){return loads;},get checks(){return checks;},poll:async()=>{if(pollTick)await pollTick();},remoteEdit:fn=>{data=JSON.parse(JSON.stringify(data));fn(data);revision++;},login:async()=>{const result=await root.firebase.auth().signInWithEmailAndPassword(user.email,'synthetic');allowed=staff.approval_status==='approved';return result;},getData:()=>data};
}
test('full staff page uses only Supabase publishable client, no Firebase network SDK',()=>{
 assert.match(html,/<script src="\/js\/supabase-backend\.js\?v=20261220-saveguard1"/);
 assert.match(html,/<script src="\/js\/supabase-firebase-bridge\.js\?v=20261221-row-edit1"/);
 assert.doesNotMatch(html,/<script[^>]+(?:firebase-app-compat|firebase-auth-compat|firebase-database-compat)/);
 assert.doesNotMatch(bridge,/https:\/\/[^\s'"]*firebasedatabase/);
 assert.doesNotMatch(bridge,/sb_secret_|service_role|AIzaSy[A-Za-z0-9_-]+/);
 assert.match(loader,/if \(window\.SafwatSupabaseBridge\) return null;/);
 assert.match(loader,/if \(window\.SafwatSupabaseBridge\) return;/);
});
test('R-01 existing visa client is the immutable authenticated original, not an unsaved draft',async()=>{
 const f=fixture();await f.login();
 const bridge=f.root.SafwatSupabaseBridge;
 assert.equal(bridge.verifiedVisaClient('VR-000001'),null,'No client identity before verified workspace load');
 await f.root.firebase.database().ref('safwat/databases/main').once('value');
 assert.equal(bridge.verifiedVisaClient('VR-000001'),'DEMO CLIENT');
 assert.equal(bridge.verifiedVisaClient('unknown'),null);
 await f.root.firebase.auth().signOut();
 assert.equal(bridge.verifiedVisaClient('VR-000001'),null,'Sign-out must erase verified identity evidence');
});
test('Supabase shell includes the client guard only after all legacy visa form hooks',()=>{
 const guard=fs.readFileSync('public/js/supabase-visa-client-guard.js','utf8');
 assert.match(html,/\/js\/supabase-visa-client-guard\.js\?v=20261221-row-edit1/);
 assert.ok(html.indexOf('/js/supabase-visa-client-guard.js')>html.indexOf('/js/verified-access-status.js'));
 assert.match(guard,/input\.readOnly=false/);
 assert.match(guard,/bridge\.verifiedVisaClient\?\.\(visaId\)/);
 assert.doesNotMatch(guard,/saveWorkspace\(|input\.value=client/,'The guard never writes directly to Supabase or resets other records');
});

test('approved Supabase staff sees existing records through same R-00/ R-01/ R-02 cloud path',async()=>{
 const f=fixture();await f.login();
 const auth=f.root.firebase.auth();
 assert.equal(auth.currentUser.emailVerified,true);
 const record=(await f.root.firebase.database().ref('safwat/users/'+f.user.id).once('value')).val();
 assert.equal(record.role,'admin');assert.equal(record.verifiedRole,'super_admin');
 const s=(await f.root.firebase.database().ref('safwat/databases/main').once('value')).val();
 assert.equal(s.version,1);
 assert.equal(s.data.recruitmentCases.length,1);
 assert.equal(s.data.recruitmentCases[0].candidateProfileId,'22222222-2222-4222-8222-222222222222');
});
test('optimistic Supabase save retains permanent identity; rejects stale revision and unauthorized writes',async()=>{
 const f=fixture();await f.login();
 const ref=f.root.firebase.database().ref('safwat/databases/main');
 let current=(await ref.once('value')).val();
 const result=await ref.transaction(e=>{e.version++;e.data.recruitmentCases[0].name='NEW NAME';return e;});
 assert.equal(result.committed,true);
 assert.equal(f.saved.length,1);
 assert.equal(f.saved[0].recruitmentCases[0].candidateProfileId,'22222222-2222-4222-8222-222222222222');
 assert.equal((await ref.once('value')).val().version,2);
 f.allow(false);
 await assert.rejects(()=>ref.transaction(e=>{e.version++;return e;}),/approved Supabase account/);
 await f.root.firebase.auth().signOut();
 assert.equal(f.root.DB,null);
 await assert.rejects(()=>ref.once('value'),/Supabase session required/);
});
test('unapproved staff cannot load operational data despite valid sign-in',async()=>{
 const f=fixture();f.staff.approval_status='pending';await f.login();
 assert.equal((await f.root.firebase.database().ref('safwat/users/'+f.user.id).once('value')).val(),null);
 await assert.rejects(()=>f.root.firebase.database().ref('safwat/databases/main').once('value'),/not approved/);
});

test('Supabase R-05 uses private cloud PDFs and preserves exact linked visa identity',()=>{
 const ui=fs.readFileSync('public/js/supabase-client-documentation.js','utf8');
 const core=fs.readFileSync('public/js/supabase-client-documentation-core.js','utf8');
 assert.match(html,/\/js\/supabase-client-documentation\.js/);
 assert.match(html,/\/js\/supabase-client-documentation-core\.js/);
 assert.match(ui,/await window\.SafwatSupabase\.viewVisaPdf\(visa\.visaCopyStoragePath\)/);
 assert.match(ui,/await window\.SafwatSupabase\.uploadAndLinkVisa\(raw,version,visa\.id,file,\(phase,percent\)=>/);
 assert.match(ui,/ctPdfUploadProgress/);
 assert.match(ui,/busyBar\.setAttribute\('role','progressbar'\)/);
 assert.match(html,/\/js\/visa-pdf-renderer\.js\?v=20261220-preview1/);
 assert.match(ui,/window\.EntCloud\._activate\(remote\.data,false,remote\.version\)/);
 assert.match(core,/visaPdfAvailable: !!\(v && trim\(v\.visaCopyStoragePath\)/);
 assert.doesNotMatch(ui,/getFileHandle\(/);
 assert.doesNotMatch(ui,/ATTACHMENTS_DIR_HANDLE/);
 assert.doesNotMatch(ui,/getPublicUrl\(/);
});

test('session-scoped workload connectivity is evidence-based and recovers after a read error',async()=>{
 const f=fixture(),bridge=f.root.SafwatSupabaseBridge;await f.login();
 assert.equal(bridge.workspaceStatus().state,'checking');
 const path='safwat/databases/main';
 await bridge.read(path,true);
 assert.equal(bridge.workspaceStatus().state,'connected');
 const last=bridge.workspaceStatus().lastSuccess;
 await bridge.read(path);
 assert.equal(bridge.workspaceStatus().lastSuccess,last,'Cache hit is not a fresh server response');
 f.failRead(true);
 await assert.rejects(()=>bridge.read(path,true),/workspace unavailable/);
 assert.equal(bridge.workspaceStatus().state,'unavailable');
 f.failRead(false);await bridge.read(path,true);
 assert.equal(bridge.workspaceStatus().state,'connected');
 f.advance(45001);assert.equal(bridge.workspaceStatus().state,'stale');
 await f.root.firebase.auth().signOut();
 assert.equal(bridge.workspaceStatus().state,'signed-out');
 assert.equal(bridge.workspaceStatus().lastSuccess,null);
 await f.login();assert.equal(bridge.workspaceStatus().state,'checking');
});
test('unchanged 15-second poll uses revision only; changed revision reloads exactly once',async()=>{
 const f=fixture();await f.login();
 const ref=f.root.firebase.database().ref('safwat/databases/main');
 const events=[];
 ref.on('value',s=>events.push(s.val()));
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(events.length,1);
 const loaded=f.loads;
 f.advance(60000);
 assert.equal(f.root.SafwatSupabaseBridge.workspaceStatus().state,'stale');
 await f.poll();
 assert.equal(f.loads,loaded,'unchanged server revision must never download full workspace again');
 assert.equal(f.checks,1);
 assert.equal(f.root.SafwatSupabaseBridge.workspaceStatus().state,'connected','RLS revision read is genuine connectivity evidence');
 f.remoteEdit(db=>{db.recruitmentCases[0].name='Synthetic remote edit';});
 await f.poll();
 assert.equal(f.loads,loaded+1);
 assert.equal(events.at(-1).version,2);
 assert.equal(events.at(-1).data.recruitmentCases[0].name,'Synthetic remote edit');
 await f.poll();
 assert.equal(f.loads,loaded+1);
 ref.off('value');
});
test('normal CAS save uses confirmed in-memory version and never performs a full pre-save fetch',async()=>{
 const f=fixture();await f.login();
 const ref=f.root.firebase.database().ref('safwat/databases/main');
 const current=(await ref.once('value')).val();const count=f.loads;
 f.advance(15000);
 const cached=await ref.snapshotForSave();
 assert.equal(cached.val().version,current.version);
 assert.equal(f.loads,count);
 const result=await ref.transaction(envelope=>{envelope.version++;envelope.data.recruitmentCases[0].name='Synthetic edit';return envelope;});
 assert.equal(result.committed,true);
 assert.equal(f.loads,count,'neither transaction nor listener echo may refetch the full workspace');
 f.remoteEdit(db=>{db.recruitmentCases[0].name='Another staff edit';});
 const blocked=await ref.transaction(envelope=>{envelope.version++;envelope.data.recruitmentCases[0].name='Stale draft';return envelope;});
 assert.equal(blocked.committed,false,'server CAS must reject stale versions');
 assert.equal(f.saved.length,1,'no overwrite on conflict');
});
test('role alias retains effective rank for ordinary admins and scoped staff',async()=>{
 const f=fixture();await f.login();
 const ref=f.root.firebase.database().ref('safwat/users/'+f.user.id);
 f.staff.role='admin';
 assert.equal((await ref.once('value')).val().verifiedRole,'admin');
 f.staff.role='editor';f.staff.client_scopes=['DEMO CLIENT'];
 const scoped=(await ref.once('value')).val();
 assert.equal(scoped.role,'viewer');assert.equal(scoped.verifiedRole,'viewer');
});

test('historical cross-client and one-way links are quarantined without changing stored data',async()=>{
 const raw={meta:{audit:[]},recruitmentCases:[
 {id:'C1',client:'A',linkedVisaId:'V1'},
 {id:'C2',client:'A',linkedVisaId:'V2'},
 {id:'C3',client:'A'},
 {id:'C4',client:'A'}],visaRecords:[
 {id:'V1',client:'A',linkedRecruitmentCaseId:'C1'},
 {id:'V2',client:'B',linkedRecruitmentCaseId:'C2'},
 {id:'V3',client:'A',linkedRecruitmentCaseId:'C3'}]};
 const f=fixture(raw);await f.login();
 const bridge=f.root.SafwatSupabaseBridge,ref=f.root.firebase.database().ref('safwat/databases/main');
 const first=(await ref.once('value')).val();
 assert.equal(first.data.recruitmentCases[0].linkedVisaId,'V1');
 assert.equal(first.data.visaRecords[0].linkedRecruitmentCaseId,'C1');
 assert.equal(first.data.recruitmentCases[1].linkedVisaId,'[Link requires review]');
 assert.equal(first.data.visaRecords[1].linkedRecruitmentCaseId,'[Link requires review]');
 assert.equal(first.data.visaRecords[2].linkedRecruitmentCaseId,'[Link requires review]');
 assert.equal(bridge.protectedLinkCount(),3);
 assert.deepEqual(f.getData(),raw);
 const saved=await ref.transaction(e=>{
  e.version++;e.data.recruitmentCases[1].name='Unrelated update';
  e.data.recruitmentCases[1].linkedVisaId='';
  e.data.recruitmentCases.reverse();return e;
 });
 assert.equal(saved.committed,true);
 assert.equal(f.saved[0].recruitmentCases.find(c=>c.id==='C2').linkedVisaId,'V2');
 assert.equal(f.saved[0].visaRecords[1].linkedRecruitmentCaseId,'C2');
 assert.equal(f.saved[0].visaRecords[2].linkedRecruitmentCaseId,'C3');
 assert.equal(saved.snapshot.val().data.recruitmentCases.find(c=>c.id==='C2').linkedVisaId,'[Link requires review]');
 const fresh=(await ref.once('value')).val();
 const rehydrated=await bridge.prepareWorkspaceForSave(fresh.data,fresh.version);
 assert.equal(rehydrated.recruitmentCases.find(c=>c.id==='C2').linkedVisaId,'V2');
 await assert.rejects(()=>ref.transaction(e=>{
  e.version++;e.data.recruitmentCases.find(c=>c.id==='C4').linkedVisaId='V2';return e;
 }),/Only unique, reciprocal links/);
 await assert.rejects(()=>ref.transaction(e=>{
  e.version++;e.data.recruitmentCases.find(c=>c.id==='C2').linkedVisaId='V1';return e;
 }),/historical link requires review/);
 await assert.rejects(()=>bridge.prepareWorkspaceForSave(fresh.data,fresh.version-1),/revision changed/);
 assert.equal(f.saved.length,1);
 await f.root.firebase.auth().signOut();
 assert.equal(bridge.protectedLinkCount(),0);
});


test('reordered working visa list is saved in its authenticated permanent row positions',async()=>{
 const f=fixture({meta:{audit:[]},recruitmentCases:[
  {id:'C1',client:'A',candidateProfileId:'22222222-2222-4222-8222-222222222222',createdAt:'2026-12-17T00:00:00Z'}],
  visaRecords:[
  {id:'V1',client:'A',createdAt:'2026-12-17T01:00:00Z',notes:'first'},
  {id:'V2',client:'B',createdAt:'2026-12-17T02:00:00Z',notes:'second'},
  {id:'V3',client:'A',createdAt:'2026-12-17T03:00:00Z',notes:'third'}],
  campaigns:[],ceoCases:[],customStages:[]});
 await f.login();
 const ref=f.root.firebase.database().ref('safwat/databases/main');
 await ref.once('value');
 const result=await ref.transaction(e=>{
  e.version++;
  e.data.visaRecords.reverse(); // A legacy table sort must not rewrite SQL row_no.
  e.data.visaRecords.find(v=>v.id==='V2').notes='Edited from R-01';
  return e;
 });
 assert.equal(result.committed,true);
 assert.deepEqual(f.saved[0].visaRecords.map(v=>v.id),['V1','V2','V3']);
 assert.equal(f.saved[0].visaRecords[1].notes,'Edited from R-01');
 const view=(await ref.once('value')).val();
 assert.deepEqual(Array.from(view.data.visaRecords,v=>v.id),['V1','V2','V3']);
});

test('visa ID, creation timestamp and deletion stay immutable',async()=>{
 const original={meta:{audit:[]},recruitmentCases:[
  {id:'C1',client:'A',candidateProfileId:'22222222-2222-4222-8222-222222222222',createdAt:'2026-12-17T00:00:00Z'}],
  visaRecords:[
  {id:'V1',client:'A',createdAt:'2026-12-17T01:00:00Z'},
  {id:'V2',client:'B',createdAt:'2026-12-17T02:00:00Z'}],
  campaigns:[],ceoCases:[],customStages:[]};
 for(const change of [
  rows=>{rows[0].id='NEW-ID';},
  rows=>{rows[0].createdAt='2026-12-18T01:00:00Z';},
  rows=>{rows.pop();}
 ]){
  const f=fixture(original);await f.login();
  const ref=f.root.firebase.database().ref('safwat/databases/main');
  await ref.once('value');
  let blocked=false;
  try {const result=await ref.transaction(e=>{e.version++;change(e.data.visaRecords);return e;});blocked=result.committed===false;}
  catch(e){blocked=/visa|Visa|Reload/i.test(e.message);}
  assert.equal(blocked,true,'immutable visa edits must be rejected');
  assert.equal(f.saved.length,0,'a rejected edit must not reach the database RPC');
 }
});

test('one explicitly edited unlinked visa Client stays isolated to that row',async()=>{
 const raw={meta:{audit:[]},recruitmentCases:[
  {id:'C1',client:'A',candidateProfileId:'22222222-2222-4222-8222-222222222222',createdAt:'2026-12-17T00:00:00Z'}],
  visaRecords:[
  {id:'V1',client:'A',createdAt:'2026-12-17T01:00:00Z'},
  {id:'V2',client:'A',createdAt:'2026-12-17T01:00:00Z'}],
  campaigns:[],ceoCases:[],customStages:[]};
 const f=fixture(raw);await f.login();
 const ref=f.root.firebase.database().ref('safwat/databases/main');
 await ref.once('value');
 const saved=await ref.transaction(e=>{e.version++;e.data.visaRecords[1].client='B';return e;});
 assert.equal(saved.committed,true);
 assert.deepEqual(f.saved[0].visaRecords.map(v=>v.client),['A','B']);
 await assert.rejects(()=>ref.transaction(e=>{
  e.version++;e.data.visaRecords[0].client='C';e.data.visaRecords[1].client='D';return e;
 }),/one visa Client/i);
});
test('candidate-linked visa Client cannot be reassigned',async()=>{
 const raw={meta:{audit:[]},recruitmentCases:[
  {id:'C1',client:'A',linkedVisaId:'V1',candidateProfileId:'22222222-2222-4222-8222-222222222222',createdAt:'2026-12-17T00:00:00Z'}],
  visaRecords:[{id:'V1',client:'A',linkedRecruitmentCaseId:'C1',createdAt:'2026-12-17T01:00:00Z'}],
  campaigns:[],ceoCases:[],customStages:[]};
 const f=fixture(raw);await f.login();const ref=f.root.firebase.database().ref('safwat/databases/main');
 await ref.once('value');
 await assert.rejects(()=>ref.transaction(e=>{e.version++;e.data.visaRecords[0].client='B';return e;}),/link|reciprocal/i);
 assert.equal(f.saved.length,0);
});
test('new visas append after existing positions even when client display is sorted',async()=>{
 const f=fixture({meta:{audit:[]},recruitmentCases:[
  {id:'C1',client:'A',candidateProfileId:'22222222-2222-4222-8222-222222222222',createdAt:'2026-12-17T00:00:00Z'}],
  visaRecords:[{id:'V1',client:'A',createdAt:'2026-12-17T01:00:00Z'}],
  campaigns:[],ceoCases:[],customStages:[]});await f.login();
 const ref=f.root.firebase.database().ref('safwat/databases/main');
 await ref.once('value');
 await ref.transaction(e=>{e.version++;e.data.visaRecords.unshift(
  {id:'V2',client:'A',createdAt:'2026-12-17T02:00:00Z'});return e;});
 assert.deepEqual(f.saved[0].visaRecords.map(v=>v.id),['V1','V2']);
});


test('accepted remote echoes preserve exact historical raw link without relinking candidates',async()=>{
 const raw={meta:{audit:[]},recruitmentCases:[
  {id:'C1',client:'A',linkedVisaId:'V1',candidateProfileId:'22222222-2222-4222-8222-222222222222',createdAt:'2026-12-17T00:00:00Z'}],
  visaRecords:[
   {id:'V1',client:'B',linkedRecruitmentCaseId:'C1',createdAt:'2026-12-17T01:00:00Z'},
   {id:'V2',client:'A',createdAt:'2026-12-17T01:00:00Z'}],
  campaigns:[],ceoCases:[],customStages:[]};
 const f=fixture(raw);await f.login();
 const ref=f.root.firebase.database().ref('safwat/databases/main');
 await ref.once('value');
 const saved=await ref.transaction(env=>{
  env.version++;
  // Same exact historic reference can appear from a legacy accepted-save echo.
  env.data.visaRecords[0].linkedRecruitmentCaseId='C1';
  env.data.visaRecords[1].visaCategory='ROW-2-ONLY';
  return env;
 });
 assert.equal(saved.committed,true);
 assert.equal(f.saved[0].visaRecords[0].linkedRecruitmentCaseId,'C1');
 assert.equal(f.saved[0].visaRecords[1].visaCategory,'ROW-2-ONLY');
 assert.equal(f.saved[0].recruitmentCases[0].linkedVisaId,'V1');
});
