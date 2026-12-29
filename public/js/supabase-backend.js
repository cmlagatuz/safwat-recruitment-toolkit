/* Safwat Supabase-only backend client (staged; NOT wired into live UI).
 * Uses publishable key, Supabase Auth, Postgres RPC, and private Storage.
 * No Firebase database/Auth dependencies, service-role keys, or public PDF URLs.
 * Load only after full legacy-auth migration and authenticated staff tests.
 */
(function(root){
  'use strict';
  const URL='https://vmpgfvudnkuxqqwgyorh.supabase.co';
  const PUBLISHABLE='sb_publishable_8XEq1QobT0FUVcgVOg8HiQ_duBZMcSC';
  const SDK='https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.49.1/dist/umd/supabase.js';
  const PDF_BUCKET='visa-pdfs';
  const MAX_PDF_BYTES=15*1024*1024;
  let sdkLoad=null,client=null;
  function error(message){throw new Error(message);}
  async function sdk(){
    if(root.supabase && typeof root.supabase.createClient==='function')return root.supabase;
    if(!sdkLoad){
      sdkLoad=new Promise((resolve,reject)=>{
        const s=root.document.createElement('script');
        s.src=SDK;
        s.async=true;
        s.onload=()=>{
          if(root.supabase && typeof root.supabase.createClient==='function')resolve(root.supabase);
          else reject(new Error('Supabase client SDK unavailable'));
        };
        s.onerror=()=>reject(new Error('Unable to load the Supabase SDK'));
        root.document.head.appendChild(s);
      }).catch(e=>{sdkLoad=null;throw e;});
    }
    return sdkLoad;
  }
  async function instance(){
    if(client)return client;
    const api=await sdk();
    if(!client){
      client=api.createClient(URL,PUBLISHABLE,{
        auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}
      });
    }
    return client;
  }
  function unwrap(result,message){
    if(result.error)throw new Error((message?message+': ':'')+result.error.message);
    return result.data;
  }
  async function currentUser(){
    const db=await instance();
    const res=await db.auth.getUser();
    // No browser session is an expected signed-out state, not an Auth outage.
    if(res.error && (res.error.name==='AuthSessionMissingError' ||
       /Auth session missing|session missing/i.test(res.error.message||'')))return null;
    unwrap(res,'Cannot verify session');
    return res.data?.user||null;
  }
  async function profile(){
    const db=await instance();
    // A locally stored session UID is only a query hint, never authorization.
    // Validate it against getUser() and the server-RLS-protected profile row.
    // Run the independent network checks concurrently to remove one serial
    // round trip from initial connection and every permission verification.
    const session=unwrap(await db.auth.getSession(),'Cannot examine session')?.session;
    if(!session?.user?.id)return null;
    const [user,res]=await Promise.all([
      currentUser(),
      db.from('staff_profiles')
        .select('user_id,email,display_name,role,approval_status,disabled,client_scopes')
        .eq('user_id',session.user.id).maybeSingle()
    ]);
    if(!user||user.id!==session.user.id)return null;
    const data=unwrap(res,'Cannot retrieve staff approval');
    if(data&&data.user_id!==user.id)return null;
    const emailMatches=String(user.email||'').trim().toLowerCase()===
      String(data?.email||'').trim().toLowerCase();
    return data?Object.freeze({...data,email_verified:!!user.email_confirmed_at&&emailMatches}):null;
  }
  async function requireStaff(role){
    const p=await profile();
    if(!p||!p.email_verified||p.disabled||p.approval_status!=='approved')
      error('Your account requires verified email and administrator approval.');
    if(role==='edit'&&!['editor','admin','super_admin'].includes(p.role))
      error('Editor or administrator access required.');
    if(role==='admin'&&!['admin','super_admin'].includes(p.role))
      error('Administrator access required.');
    if(role==='super_admin'&&p.role!=='super_admin')
      error('Super Administrator access required.');
    return p;
  }
  function validEmail(v){return typeof v==='string'&&/^\S+@\S+\.\S+$/.test(v)&&v.length<=254;}
  async function signIn(email,password){
    if(!validEmail(email)||!password)error('Enter your work email and password.');
    const db=await instance();
    unwrap(await db.auth.signInWithPassword({email:email.trim(),password}),'Sign in failed');
    return profile();
  }
  async function signUp(email,password,fullName){
    if(!validEmail(email)||!password||password.length<8)
      error('A valid email and at least eight password characters are required.');
    const db=await instance();
    const result=await db.auth.signUp({email:email.trim(),password,
      options:{
        // Confirmation must return to the Supabase app, not the Firebase root.
        // The Supabase SDK consumes and removes one-time auth callback tokens.
        emailRedirectTo:root.location.origin+'/supabase-workspace.html',
        data:{full_name:String(fullName||'').trim().slice(0,120)}
      }});
    unwrap(result,'Account creation failed');
    return {message:'Check your email, verify your account, then await staff approval.'};
  }
  async function resetPassword(email){
    if(!validEmail(email))error('Enter a valid email.');
    const db=await instance();
    unwrap(await db.auth.resetPasswordForEmail(email.trim(),
      {redirectTo:root.location.origin+root.location.pathname}),'Reset email failed');
    return true;
  }
  async function signOut(){
    const db=await instance();
    unwrap(await db.auth.signOut(),'Sign out failed');
    return true;
  }
  // A single RLS-protected scalar read replaces the repeated 5,000-record
  // background download. No browser-owned identity is ever authoritative.
  async function workspaceRevision(){
    const db=await instance();
    const row=unwrap(await db.from('workspace_state')
      .select('revision').eq('id',1).maybeSingle(),'Cannot verify database revision');
    const version=Number(row?.revision);
    if(row===null||!Number.isSafeInteger(version)||version<1)
      error('Workspace revision unavailable. Sign in again or retry.');
    return version;
  }
  async function reportPage(spec,signal){
    const db=await instance();
    const request=db.rpc('safwat_report_page',{spec});
    const page=unwrap(await (signal?request.abortSignal(signal):request),'Report unavailable');
    if(!Number.isSafeInteger(page?.version)||!Array.isArray(page.rows)||page.rows.length>50)
      error('Invalid report page.');
    return page;
  }
  async function loadWorkspace(){
    if(root.SafwatServer?.active)throw Error('Use a paginated workspace report.');
    await requireStaff('read');
    const db=await instance();
    const result=unwrap(await db.rpc('safwat_workspace_load'),'Database load failed');
    if(!result||!Number.isSafeInteger(Number(result.version))||!result.data)
      error('Supabase returned an invalid workspace envelope.');
    return result;
  }
  async function saveWorkspace(data,expectedRevision){
    if(!Number.isSafeInteger(expectedRevision)||expectedRevision<1)
      error('A confirmed cloud revision is required before saving.');
    const db=await instance();
    // Do not perform getSession -> getUser -> staff_profiles again before
    // each write. The authenticated PostgREST RPC already validates the
    // approved unrestricted editor, RLS, identity and row-locked revision.
    // Extra auth locks before the request made an edit appear stuck without
    // ever reaching PostgreSQL.
    const controller=typeof root.AbortController==='function' ? new root.AbortController() : null;
    let timer=null;
    if(controller&&typeof root.setTimeout==='function')
      timer=root.setTimeout(()=>controller.abort(),35000);
    try{
      const request=db.rpc('safwat_workspace_save',
        {expected_revision:expectedRevision,incoming:data});
      const result=await (controller&&typeof request.abortSignal==='function'
        ? request.abortSignal(controller.signal) : request);
      if(controller?.signal.aborted){
        const e=new Error('Save acknowledgement timed out. The server may have committed; check its revision before retrying.');
        e.code='SAVE_UNCERTAIN';throw e;
      }
      return unwrap(result,'Database save failed');
    }catch(e){
      if(controller?.signal.aborted && e?.code!=='SAVE_UNCERTAIN'){
        const uncertain=new Error('Save acknowledgement timed out. Keep your draft and check the cloud revision before retrying.');
        uncertain.code='SAVE_UNCERTAIN';throw uncertain;
      }
      throw e;
    }finally{if(timer!==null)root.clearTimeout(timer);}
  }
  function randomToken(){
    if(!root.crypto?.getRandomValues)error('Secure random generation is unavailable.');
    const bytes=new Uint8Array(16);root.crypto.getRandomValues(bytes);
    return Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
  }
  function validVisaId(id){return typeof id==='string'&&/^[a-z0-9_-]{3,64}$/i.test(id);}
  async function validatePdf(file){
    if(!file||!/\.pdf$/i.test(file.name||'')||!file.size||file.size>MAX_PDF_BYTES)
      error('Select a nonempty PDF not larger than 15 MB.');
    if(file.type&&!['application/pdf','application/x-pdf'].includes(file.type))
      error('Only PDF documents are allowed.');
    const header=new Uint8Array(await file.slice(0,5).arrayBuffer());
    if(header.length!==5||header[0]!==37||header[1]!==80||
      header[2]!==68||header[3]!==70||header[4]!==45)
      error('The selected file does not have a valid PDF header.');
    return true;
  }
  async function uploadVisaPdf(visaId,file,onProgress){
    await requireStaff('edit');
    if(!validVisaId(visaId))error('Invalid visa record identifier.');
    await validatePdf(file);
    const db=await instance();
    const path='visas/'+visaId+'/visa-'+Date.now()+'-'+randomToken()+'.pdf';
    if(typeof root.XMLHttpRequest==='function'){
      // Supabase JS standard Storage upload uses fetch and does not report
      // transport bytes. Authenticated XHR uses the exact same private bucket
      // and server RLS but provides genuine upload.loaded/total progress.
      const session=unwrap(await db.auth.getSession(),'Cannot verify upload session')?.session;
      if(!session?.access_token)error('Your session expired. Sign in before uploading.');
      const endpoint=URL+'/storage/v1/object/'+[PDF_BUCKET,...path.split('/')]
        .map(encodeURIComponent).join('/');
      await new Promise((resolve,reject)=>{
        const request=new root.XMLHttpRequest();
        let settled=false;
        const fail=message=>{if(!settled){settled=true;reject(Error(message));}};
        request.open('POST',endpoint,true);
        request.timeout=180000;
        request.setRequestHeader('apikey',PUBLISHABLE);
        request.setRequestHeader('Authorization','Bearer '+session.access_token);
        request.setRequestHeader('Content-Type','application/pdf');
        request.setRequestHeader('cache-control','0');
        request.upload.addEventListener('progress',event=>{
          if(settled||!event.lengthComputable||event.total<=0||typeof onProgress!=='function')return;
          // 0..95 is actual bytes sent; the last 5% is reserved for the
          // confirmed Storage response + version-checked database link.
          const percent=Math.max(0,Math.min(95,Math.floor(event.loaded/event.total*95)));
          try{onProgress(percent,event.loaded,event.total);}catch(_){}
        });
        request.onerror=()=>fail('Visa PDF upload connection failed.');
        request.onabort=()=>fail('Visa PDF upload was cancelled.');
        request.ontimeout=()=>fail('Visa PDF upload timed out. Check your connection and retry.');
        request.onload=()=>{
          if(request.status<200||request.status>=300){
            let explanation='HTTP '+request.status;
            try{const data=JSON.parse(request.responseText||'{}');
              explanation=String(data.message||data.error||explanation).slice(0,160);
            }catch(_){}
            return fail('Visa PDF upload failed: '+explanation);
          }
          if(!settled){settled=true;resolve();}
        };
        try{request.send(file);}catch(e){fail('Visa PDF upload failed: '+e.message);}
      });
    }else{
      // Non-browser/testing fallback; do not invent transport percentage.
      const res=await db.storage.from(PDF_BUCKET).upload(path,file,
        {contentType:'application/pdf',upsert:false,cacheControl:'0'});
      unwrap(res,'Visa PDF upload failed');
    }
    return Object.freeze({path,originalName:file.name,uploadedAt:new Date().toISOString()});
  }
  async function viewVisaPdf(path){
    await requireStaff('read');
    if(typeof path!=='string'||
      !/^visas\/[A-Za-z0-9_-]{3,64}\/[A-Za-z0-9._-]{1,160}\.pdf$/i.test(path))
      error('Invalid visa PDF reference.');
    const db=await instance();
    return unwrap(await db.storage.from(PDF_BUCKET).download(path),
      'Visa PDF download failed');
  }
  async function uploadAndLinkVisa(dbData,expectedRevision,visaId,file,onStage){
    // Transport percentage is based on XHR bytes, never a simulated timer.
    // 100% is emitted only after the Storage object AND CAS save succeed.
    const stage=(name,percent)=>{if(typeof onStage==='function')try{onStage(name,percent);}catch(_){}};
    stage('verifying');
    await requireStaff('edit');
    if(!dbData||!Array.isArray(dbData.visaRecords))error('No current visa records.');
    const matches=dbData.visaRecords.filter(v=>v&&v.id===visaId);
    if(matches.length!==1)error('Visa record is missing or ambiguous.');
    stage('uploading',0);
    const uploaded=await uploadVisaPdf(visaId,file,percent=>stage('uploading',percent));
    stage('linking',97);
    const copy=JSON.parse(JSON.stringify(dbData));
    const visa=copy.visaRecords.find(v=>v&&v.id===visaId);
    visa.visaCopyStoragePath=uploaded.path;
    visa.visaCopyFileName=uploaded.path.split('/').pop();
    visa.visaCopyOriginalName=uploaded.originalName;
    visa.visaCopyUploadedAt=uploaded.uploadedAt;
    try{
      const commit=await saveWorkspace(copy,expectedRevision);
      stage('saved',100);
      return {commit,storagePath:uploaded.path};
    }catch(e){
      stage('cleanup');
      // Editors can remove only their own still-unreferenced upload.
      // A failed removal is surfaced without claiming a complete rollback.
      const db=await instance();
      const cleanup=await db.storage.from(PDF_BUCKET).remove([uploaded.path]);
      if(cleanup.error)e.message+=' (orphan upload cleanup failed: '+cleanup.error.message+')';
      throw e;
    }
  }
  async function candidateHistory(candidateId){
    await requireStaff('read');
    if(typeof candidateId!=='string'||!
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(candidateId))
      error('Invalid permanent Candidate ID.');
    const db=await instance();
    const result=unwrap(await db.rpc('safwat_candidate_history',
      {p_candidate_id:candidateId}),'Candidate history unavailable');
    if(!result)error('Candidate history is not available for this account.');
    return result;
  }
  async function relinkCandidateProcess({expectedRevision,client,caseId,createdAt,targetCandidateId,reason}){
    await requireStaff('admin');
    if(!Number.isSafeInteger(expectedRevision)||expectedRevision<1||
       typeof client!=='string'||!client.trim()||
       typeof caseId!=='string'||!caseId.trim()||
       typeof createdAt!=='string'||!createdAt||
       typeof reason!=='string'||reason.trim().length<10)
      error('An exact process, current revision and documented correction reason are required.');
    const id=targetCandidateId==null?null:String(targetCandidateId);
    if(id&&!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id))
      error('Invalid target Candidate ID.');
    const db=await instance();
    return unwrap(await db.rpc('safwat_relink_candidate_process',{
      expected_revision:expectedRevision,p_client:client,p_case_id:caseId,
      p_created_at:createdAt,p_target_id:id,p_reason:reason.trim()
    }),'Candidate identity correction failed');
  }
  async function pendingStaff(){
    await requireStaff('admin');
    const db=await instance();
    return unwrap(await db.from('staff_profiles')
      .select('user_id,email,display_name,role,approval_status,disabled,created_at')
      .order('created_at',{ascending:true}),'Cannot list staff');
  }
  async function updateStaff(userId,change){
    await requireStaff('admin');
    if(!/^[0-9a-f-]{36}$/i.test(String(userId||'')))error('Invalid staff account.');
    const allowed={};
    if(change&&Object.prototype.hasOwnProperty.call(change,'role')){
      if(!['viewer','editor','admin'].includes(change.role))
        error('This role cannot be assigned using the staff manager.');
      allowed.role=change.role;
    }
    if(change&&['pending','approved','rejected'].includes(change.approval_status))
      allowed.approval_status=change.approval_status;
    if(change&&typeof change.disabled==='boolean')allowed.disabled=change.disabled;
    if(change&&Object.prototype.hasOwnProperty.call(change,'client_scopes')){
      if(change.client_scopes!==null&&
        (!Array.isArray(change.client_scopes)||change.client_scopes.some(v=>typeof v!=='string'||!v.trim())))
        error('Invalid client scope.');
      allowed.client_scopes=change.client_scopes;
    }
    if(!Object.keys(allowed).length)error('No approved staff setting to change.');
    const db=await instance();
    // All changes go through the server-side audited, privilege-checked RPC.
    // A client can never directly modify staff_profiles, promote itself,
    // grant another Super Administrator or edit the protected owner account.
    const res=await db.rpc('safwat_manage_staff',
      {p_user_id:userId,p_changes:allowed});
    return unwrap(res,'Staff update failed');
  }
  root.SafwatSupabase=Object.freeze({
    config:Object.freeze({url:URL,bucket:PDF_BUCKET,maxPdfBytes:MAX_PDF_BYTES}),
    client:instance,currentUser,profile,signIn,signUp,signOut,resetPassword,
    reportPage,workspaceRevision,loadWorkspace,saveWorkspace,candidateHistory,relinkCandidateProcess,
    validatePdf,uploadVisaPdf,viewVisaPdf,uploadAndLinkVisa,pendingStaff,updateStaff
  });
})(typeof window!=='undefined'?window:globalThis);
