import {createClient} from 'npm:@supabase/supabase-js@2.95.0';
import {validSlug,safeRows} from './report-core.mjs';
const ORIGINS=new Set(['https://safwahr-workspace.web.app']);
const URL_ROOT=Deno.env.get('SUPABASE_URL')||'';
const SECRET=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')||'';
if(!URL_ROOT||!SECRET)throw Error('Reports backend missing secure server configuration');
const database=createClient(URL_ROOT,SECRET,{auth:{persistSession:false,autoRefreshToken:false}});
const json=(data,status=200,origin='')=>new Response(JSON.stringify(data),{
 status,headers:{'Content-Type':'application/json;charset=utf-8',
 'Cache-Control':'private, no-store, max-age=0',
 'X-Content-Type-Options':'nosniff',
 'X-Frame-Options':'DENY',
 ...(ORIGINS.has(origin)?{'Access-Control-Allow-Origin':origin,'Vary':'Origin'}:{})
 }});
const failure=(error,status=400,origin='')=>json({error},status,origin);
async function authorizedAdmin(request){
 const token=(request.headers.get('authorization')||'').replace(/^Bearer /i,'');
 if(!token||token.length>4096)throw Error('Staff sign-in required');
 const {data:{user},error}=await database.auth.getUser(token);
 if(error||!user?.id||!user.email_confirmed_at)throw Error('Verified staff sign-in required');
 const {data:profile,error:profileError}=await database.from('staff_profiles')
  .select('user_id,email,role,approval_status,disabled,client_scopes').eq('user_id',user.id).maybeSingle();
 if(profileError||!profile||!['admin','super_admin'].includes(profile.role)||
   profile.approval_status!=='approved'||profile.disabled||profile.client_scopes!==null||
   profile.email?.trim().toLowerCase()!==user.email?.trim().toLowerCase())
  throw Error('Only an approved unrestricted administrator can manage external reports');
 return user.id;
}
async function fingerprint(req){
 const forwarded=req.headers.get('cf-connecting-ip')||req.headers.get('x-real-ip')||
   (req.headers.get('x-forwarded-for')||'').split(',')[0]||'unavailable';
 const ip=forwarded.slice(0,100);
 const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(ip));
 return Array.from(new Uint8Array(bytes)).map(x=>x.toString(16).padStart(2,'0')).join('');
}
async function sourceRows(table,columns,client){
 // Supabase's PostgREST Data API may cap every response at 1,000 rows even
 // when .limit(5001) is requested. Page by a stable row_no sort and fail
 // closed if any client report exceeds the reviewed 5,000-row ceiling.
 const pageSize=1000,hardLimit=5000,rows=[];
 for(let offset=0;offset<=hardLimit;offset+=pageSize){
  const {data,error}=await database.from(table).select(columns)
   .eq('client',client).order('row_no',{ascending:true})
   .range(offset,offset+pageSize-1);
  if(error||!Array.isArray(data))throw Error('Authorized report source unavailable');
  if(offset===hardLimit&&data.length)
   throw Error('Client report exceeds reviewed size limit');
  if(offset<hardLimit)rows.push(...data);
  if(data.length<pageSize)break;
 }
 return rows;
}
async function handle(body,req,origin){
 const action=body.action;
 const slug=body.slug;
 if(!['unlock','data','admin.create','admin.revoke','admin.rotate','admin.list'].includes(action))
   return failure('Unsupported operation',400,origin);
 if(action!=='admin.list'&&!validSlug(slug))return failure('Invalid report address',400,origin);
 if(action==='admin.create'||action==='admin.revoke'||action==='admin.rotate'||action==='admin.list'){
  let actor;
  try{actor=await authorizedAdmin(req)}catch(e){return failure(String(e.message),403,origin)}
  if(action==='admin.list'){
   const [links,labels]=await Promise.all([
    database.rpc('safwat_report_admin_list',{p_actor:actor}),
    database.rpc('safwat_report_source_clients',{p_actor:actor})
   ]);
   if(links.error||labels.error||!Array.isArray(links.data)||
      !Array.isArray(labels.data))
    return failure('Unable to load verified report clients',503,origin);
   // The SQL DISTINCT/UNION runs across all recorded rows, rather than
   // PostgREST's 1,000-row default cap. Labels remain exact for isolation.
   return json({reports:links.data,exactClientLabels:labels.data},200,origin);
  }
  if(action==='admin.rotate'){
   if(typeof body.password!=='string'||body.password.length<12||body.password.length>72)
    return failure('New report password must have 12–72 characters',400,origin);
   const {data,error}=await database.rpc('safwat_report_rotate',{
    p_slug:slug,p_actor:actor,p_password:body.password
   });
   if(error)return failure('Report password could not be rotated',400,origin);
   return json(data,200,origin);
  }
  if(action==='admin.revoke'){
   const {data,error}=await database.rpc('safwat_report_revoke',{p_slug:slug,p_actor:actor});
   if(error)return failure('Report access could not be revoked',400,origin);
   return json(data,200,origin);
  }
  const password=body.password;
  if(typeof password!=='string'||password.length<12||password.length>128||
    typeof body.approval!=='string'||body.approval.trim().length<3)
    return failure('Strong password and approval reference required',400,origin);
  const {data,error}=await database.rpc('safwat_report_create',{
   p_slug:slug,p_display:body.displayName,p_client_label:body.clientLabel,
   p_password:password,p_creator:actor,p_approval:body.approval,
   p_public:body.publicAggregate===true,p_names:body.names===true,
   p_identifiers:body.identifiers===true,p_expires:body.expiresAt||null
  });
  if(error)return failure('Report could not be created: '+(error.code||'invalid settings'),400,origin);
  return json(data,201,origin);
 }
 if(action==='unlock'){
  if(typeof body.password!=='string'||body.password.length>72)
    return failure('Invalid password',400,origin);
  const fp=await fingerprint(req);
  const {data,error}=await database.rpc('safwat_report_unlock',{
   p_slug:slug,p_password:body.password,p_fingerprint:fp
  });
  if(error)return failure('Report access unavailable',503,origin);
  if(!data?.authorized)return failure(data?.retryLater?'Too many failed attempts. Try later.':'Invalid link or password',
    data?.retryLater?429:403,origin);
  return json(data,200,origin);
 }
 const publicMode=body.public===true;
 const token=typeof body.sessionToken==='string'?body.sessionToken:'';
 const {data:scope,error:scopingError}=await database.rpc('safwat_report_scope',{
  p_slug:slug,p_token:token,p_public:publicMode
 });
 if(scopingError)return failure('Unable to verify report permissions',503,origin);
 if(!scope?.authorized)return failure('Report access expired, disabled or unauthorized',403,origin);
 const client=scope.client;
 // Separate server-filtered queries are source-of-truth reads, never a
 // client-side filter over the entire SAFWAT database or private PDF bucket.
 let revisionResult,caseRows,visaRows;
 try{
  [revisionResult,caseRows,visaRows]=await Promise.all([
   database.from('workspace_state').select('revision,updated_at').eq('id',1).single(),
   sourceRows('recruitment_cases','row_no,case_id,client,data',client),
   sourceRows('visa_records','row_no,visa_id,client,linked_case_row_no,data',client)
  ]);
 }catch(error){
  console.error('Report projection unavailable:',String(error?.message||error));
  return failure('Report temporarily unavailable',503,origin);
 }
 if(revisionResult.error)return failure('Report temporarily unavailable',503,origin);
 const safe=safeRows(caseRows,visaRows,scope);
 return json({
  slug,displayName:scope.displayName,aggregateOnly:publicMode,
  revision:revisionResult.data?.revision||0,
  updatedAt:revisionResult.data?.updated_at||null,
  generatedAt:new Date().toISOString(),
  ...safe
 },200,origin);
}
Deno.serve(async request=>{
 const origin=request.headers.get('origin')||'';
 if(request.method==='OPTIONS')return new Response(null,{
  status:ORIGINS.has(origin)?204:403,
  headers:ORIGINS.has(origin)?{'Access-Control-Allow-Origin':origin,
   'Access-Control-Allow-Methods':'POST, OPTIONS',
   'Access-Control-Allow-Headers':'content-type,authorization,apikey',
   'Access-Control-Max-Age':'600','Vary':'Origin'}:{}
 });
 if(request.method!=='POST')return failure('Method not allowed',405,origin);
 if(Number(request.headers.get('content-length')||0)>16384)return failure('Payload too large',413,origin);
 try{
  const body=await request.json();
  if(!body||typeof body!=='object'||Array.isArray(body))
   return failure('Invalid request',400,origin);
  return await handle(body,request,origin);
 }catch(e){
  console.error('Safwat report handler error',String(e));
  return failure('Unable to process report request',503,origin);
 }
});
