'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');

const source=fs.readFileSync(path.join(__dirname,'../public/js/supabase-backend.js'),'utf8');
const verifiedUser={id:'11111111-1111-4111-8111-111111111111',email:'supervisor@example.invalid',email_confirmed_at:'2026-12-17T00:00:00Z'};
function mockRuntime({profile={user_id:verifiedUser.id,email:verifiedUser.email,role:'admin',approval_status:'approved',disabled:false},
  user=verifiedUser,sessionError=null,xhr=false,xhrStatus=200,revisionRow={revision:17},
  rpcResult={version:1,data:{recruitmentCases:[],visaRecords:[]}}}={}){
  const calls=[];
  const fake={
    auth:{
      getUser:async()=>({data:{user},error:sessionError}),
      getSession:async()=>({data:{session:user?{access_token:'synthetic-staff-token',user:{id:user.id}}:null},error:null}),
      signInWithPassword:async()=>({data:{user},error:null}),
      signUp:async(options)=>{calls.push({method:'signUp',options});return {data:{user},error:null};},
      signOut:async()=>({error:null}),
      resetPasswordForEmail:async()=>({error:null})
    },
    from(table){
      calls.push({method:'from',table});
      return {
        select(){return this},
        eq(){return this},
        order(){return this},
        maybeSingle:async()=>({data:table==='workspace_state'?revisionRow:profile,error:null}),
        single:async()=>({data:table==='workspace_state'?revisionRow:profile,error:null}),
        update(){return this}
      };
    },
    rpc:async(name,args)=>{
      calls.push({method:'rpc',name,args});
      if(name==='safwat_workspace_save'&&(!profile||!['editor','admin','super_admin'].includes(profile.role)||profile.disabled||profile.approval_status!=='approved'||profile.client_scopes))
        return{data:null,error:{message:'An approved unrestricted editor or admin is required'}};
      return {data:rpcResult,error:null};
    },
    storage:{from(bucket){return {
      upload:async(p)=>{calls.push({method:'upload',bucket,path:p});return {data:{path:p},error:null};},
      download:async(p)=>{calls.push({method:'download',bucket,path:p});return {data:'pdf-blob',error:null};},
      remove:async(p)=>{calls.push({method:'remove',bucket,path:p});return {data:p,error:null};}
    };}}
  };
  const root={
    supabase:{createClient:()=>fake},
    document:{head:{appendChild:()=>{throw Error('Unexpected dynamic SDK download');}}},
    location:{origin:'https://safwat-recruitment-toolkit.web.app',pathname:'/'},
    crypto:{getRandomValues(array){array.fill(42);return array;}}
  };
  if(xhr){
    root.XMLHttpRequest=class {
      constructor(){this.upload={addEventListener:(_event,callback)=>{this.onprogress=callback;}};}
      open(method,url){calls.push({method:'xhr-open',verb:method,url});}
      setRequestHeader(key,value){
        calls.push({method:'xhr-header',key,value:key.toLowerCase()==='authorization'?'[redacted]':value});
      }
      send(file){
        calls.push({method:'xhr-send',size:file.size});
        this.onprogress?.({lengthComputable:true,loaded:5,total:10});
        this.onprogress?.({lengthComputable:true,loaded:10,total:10});
        this.status=xhrStatus;
        this.responseText=xhrStatus>=400?'{"message":"Upload refused"}':'{"Key":"synthetic"}';
        this.onload();
      }
    };
  }
  const context=vm.createContext({window:root,Uint8Array,Promise,Date,Error});
  new vm.Script(source).runInContext(context);
  return {api:root.SafwatSupabase,calls};
}
function pdf(content=[37,80,68,70,45]){
 return {
  name:'candidate.pdf',size:10,type:'application/pdf',
  slice(){return {arrayBuffer:async()=>Uint8Array.from(content).buffer};}
 };
}
test('Supabase backend exposes only Safwat non-secret public project config',()=>{
 const {api}=mockRuntime();
 assert.equal(api.config.url,'https://vmpgfvudnkuxqqwgyorh.supabase.co');
 assert.equal(api.config.bucket,'visa-pdfs');
 assert.equal(api.config.maxPdfBytes,15*1024*1024);
 assert.doesNotMatch(source,/sb_secret_|SUPABASE_SERVICE_ROLE_KEY/i);
});
test('pending and unverified users cannot request full workspace',async()=>{
 const a=mockRuntime({profile:{user_id:verifiedUser.id,role:'viewer',approval_status:'pending',disabled:false}});
 await assert.rejects(a.api.loadWorkspace(),/verified email and administrator approval/);
 assert.equal(a.calls.some(x=>x.method==='rpc'),false);
 const b=mockRuntime({user:{id:verifiedUser.id,email_confirmed_at:null}});
 await assert.rejects(b.api.loadWorkspace(),/verified email and administrator approval/);
});
test('verified approved staff can load a workspace through protected RPC',async()=>{
 const {api,calls}=mockRuntime();
 const data=await api.loadWorkspace();
 assert.equal(data.version,1);
 assert.deepEqual(calls.filter(x=>x.method==='rpc').map(x=>x.name),['safwat_workspace_load']);
});
test('RLS workspace revision check reads only a scalar, not a 5,000-record RPC',async()=>{
 const {api,calls}=mockRuntime({revisionRow:{revision:'37'}});
 assert.equal(await api.workspaceRevision(),37);
 assert.equal(calls.filter(x=>x.method==='from'&&x.table==='workspace_state').length,1);
 assert.equal(calls.filter(x=>x.method==='rpc').length,0);
 const missing=mockRuntime({revisionRow:null});
 await assert.rejects(()=>missing.api.workspaceRevision(),/revision unavailable/);
});
test('saves require an approved editor and confirmed revision',async()=>{
 const viewer=mockRuntime({profile:{user_id:verifiedUser.id,email:verifiedUser.email,role:'viewer',approval_status:'approved',disabled:false}});
 await assert.rejects(viewer.api.saveWorkspace({},1),/approved unrestricted editor or admin/);
 assert.equal(viewer.calls.some(x=>x.name==='safwat_workspace_save'),true,
  'only the authoritative server RPC rejects viewer writes; no duplicate network preflight');
 const editor=mockRuntime({profile:{user_id:verifiedUser.id,email:verifiedUser.email,role:'editor',approval_status:'approved',disabled:false}});
 await assert.rejects(editor.api.saveWorkspace({},0),/confirmed cloud revision/);
});
test('PDF upload validates signature and uses stable visa ID path',async()=>{
 const {api,calls}=mockRuntime();
 await assert.rejects(api.validatePdf(pdf([0,0,0,0,0])),/valid PDF header/);
 await api.validatePdf(pdf());
 const result=await api.uploadVisaPdf('VR-000291',pdf());
 assert.match(result.path,/^visas\/VR-000291\/visa-[0-9]+-[a-f0-9]{32}\.pdf$/);
 assert.ok(calls.some(x=>x.method==='upload'&&x.bucket==='visa-pdfs'));
});
test('real XHR upload progress uses authenticated Storage RLS and never reports fake 100%',async()=>{
 const {api,calls}=mockRuntime({xhr:true});
 const percentages=[];
 const uploaded=await api.uploadVisaPdf('VR-000291',pdf(),percent=>percentages.push(percent));
 assert.match(uploaded.path,/^visas\/VR-000291\/visa-/);
 assert.deepEqual(percentages,[47,95]);
 assert.ok(calls.some(x=>x.method==='xhr-open'&&x.verb==='POST'&&
   x.url.includes('/storage/v1/object/visa-pdfs/visas/VR-000291/')));
 assert.ok(calls.some(x=>x.method==='xhr-header'&&x.key==='Authorization'));
 assert.ok(!calls.some(x=>x.method==='upload'),'browser uses actual XHR, not SDK with indeterminate progress');
});
test('Storage rejects a failed request without falsely linking or completing visa upload',async()=>{
 const {api}=mockRuntime({xhr:true,xhrStatus:403});
 await assert.rejects(()=>api.uploadVisaPdf('VR-000291',pdf()),/Visa PDF upload failed: Upload refused/);
});
test('PDF preview checks private path format without generating public URLs',async()=>{
 const {api,calls}=mockRuntime();
 await assert.rejects(api.viewVisaPdf('https://example.com/public.pdf'),/Invalid visa PDF/);
 const result=await api.viewVisaPdf('visas/VR-000291/visa-12345-deadbeef.pdf');
 assert.equal(result,'pdf-blob');
 assert.equal(calls.find(x=>x.method==='download').bucket,'visa-pdfs');
});

test('Super Administrator can use all regular editor and administrator operations',async()=>{
  const {api,calls}=mockRuntime({profile:{
    user_id:verifiedUser.id,email:verifiedUser.email,
    role:'super_admin',approval_status:'approved',disabled:false}});
  await api.loadWorkspace();
  await api.saveWorkspace({recruitmentCases:[],visaRecords:[]},1);
  await api.updateStaff('22222222-2222-4222-8222-222222222222',{
    role:'admin',approval_status:'approved',disabled:false,client_scopes:null});
  assert.deepEqual(calls.filter(x=>x.method==='rpc').map(x=>x.name),[
    'safwat_workspace_load','safwat_workspace_save','safwat_manage_staff']);
  const staffCall=calls.find(x=>x.name==='safwat_manage_staff');
  assert.equal(staffCall.args.p_changes.role,'admin');
  assert.equal(staffCall.args.p_changes.approval_status,'approved');
  assert.equal(staffCall.args.p_changes.client_scopes,null);
  assert.equal(calls.filter(x=>x.method==='from'&&x.table==='staff_profiles').length,2,
    'save uses server-enforced authorization without redundant GoTrue/profile preflight');
});

test('Staff manager never exposes a client-side super_admin promotion',async()=>{
  const {api,calls}=mockRuntime({profile:{
    user_id:verifiedUser.id,email:verifiedUser.email,
    role:'super_admin',approval_status:'approved',disabled:false}});
  await assert.rejects(api.updateStaff('22222222-2222-4222-8222-222222222222',{
    role:'super_admin'}),/cannot be assigned/);
  assert.equal(calls.some(x=>x.name==='safwat_manage_staff'),false);
});

test('Email-account mismatch is not treated as approved staff',async()=>{
  const {api}=mockRuntime({profile:{
    user_id:verifiedUser.id,email:'another-user@example.invalid',
    role:'super_admin',approval_status:'approved',disabled:false}});
  await assert.rejects(api.loadWorkspace(),/verified email and administrator approval/);
});

test('Staff verification returns to the Supabase workspace instead of legacy Firebase root',async()=>{
  const {api,calls}=mockRuntime();
  await api.signUp('supervisor@example.invalid','example-password','Test User');
  const signup=calls.find(x=>x.method==='signUp');
  assert.equal(signup.options.options.emailRedirectTo,
    'https://safwat-recruitment-toolkit.web.app/supabase-workspace.html');
});
test('Missing Supabase session is normal signed out; other API failures are reported',async()=>{
  const missing=mockRuntime({user:null,sessionError:{name:'AuthSessionMissingError',message:'Auth session missing!'}});
  assert.equal(await missing.api.currentUser(),null);
  const failed=mockRuntime({sessionError:{name:'AuthApiError',message:'temporary outage'}});
  await assert.rejects(failed.api.currentUser(),/temporary outage/);
});
test('Legacy index redirects only Supabase verification hashes to the authenticated staff route',()=>{
  const html=fs.readFileSync(path.join(__dirname,'../public/index.html'),'utf8');
  const code=html.match(/<script data-safwat-supabase-callback>([\s\S]*?)<\/script>/);
  assert.ok(code,'missing early Supabase callback redirect');
  function destination(hash){
    const state={hash,redirect:null,replace(to){this.redirect=to;}};
    new vm.Script(code[1]).runInNewContext({window:{location:state},URLSearchParams});
    return state.redirect;
  }
  const auth='#access_token=synthetic&refresh_token=synthetic-2&type=signup';
  assert.equal(destination(auth),'/supabase-workspace.html'+auth);
  assert.equal(destination('#r05/project/AMERICANA'),null);
  assert.equal(destination('#access_token=synthetic&type=other'),null);
});
\ntest('Supabase save uses authoritative RPC without hanging on duplicate client-side auth and profile calls',async()=>{
 const {api,calls}=mockRuntime({profile:{user_id:verifiedUser.id,email:verifiedUser.email,role:'editor',approval_status:'approved',disabled:false}});
 const r=await api.saveWorkspace({recruitmentCases:[],visaRecords:[]},7);
 assert.equal(r.version,1);
 assert.deepEqual(calls.filter(x=>x.method==='rpc').map(x=>x.name),['safwat_workspace_save']);
 assert.equal(calls.filter(x=>x.method==='from').length,0,
  'No extra auth/profile roundtrips should be required to reach the server-enforced save RPC');
 assert.match(source,/controller\.abort\(\)/);
 assert.match(source,/SAVE_UNCERTAIN/);
});\n