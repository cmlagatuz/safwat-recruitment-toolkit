/* One-time read-only source audit before Safwat's Supabase cutover.
 * Never log applicant, passport, email or document values. The Firebase
 * service account exists ONLY in GitHub Actions secret, never this repository.
 */
'use strict';
const crypto=require('node:crypto');
const EXPECTED_SOURCE_SHA256='0e3618013897b36717d0cb7ed3a835360dd16a566cb038a03849d9e612bf2373';
function canonical(value){
  if(Array.isArray(value))return '['+value.map(canonical).join(',')+']';
  if(value!==null&&typeof value==='object'){
    return '{'+Object.keys(value).sort().map(k=>JSON.stringify(k)+':'+canonical(value[k])).join(',')+'}';
  }
  return JSON.stringify(value);
}
function digest(data){
  return crypto.createHash('sha256').update(canonical(data)).digest('hex');
}
// A bounded privacy-preserving fingerprint comparison. No record text,
// passport numbers, names, IDs, or document values may enter GitHub logs.
const SECTION_NAMES=Object.freeze(['recruitmentCases','visaRecords','campaigns','ceoCases','customStages','meta']);
const CHUNK_SIZE=250;
const AUDIT_SAFE_FIELDS=Object.freeze(['id','at','actor','role','entity','action','extra','before','after']);
function auditFingerprint(audit){
  if(!Array.isArray(audit))return null;
  const ids=audit.map(ev=>String(ev?.id||''));
  const fieldCounts=Object.fromEntries(AUDIT_SAFE_FIELDS.map(key=>
    [key,audit.filter(ev=>ev&&Object.prototype.hasOwnProperty.call(ev,key)).length]));
  const times=audit.map(ev=>typeof ev?.at==='string'?ev.at:null).filter(Boolean).sort();
  return {uniqueIds:new Set(ids).size,
    idSetSha256:digest(ids.map(id=>digest(id)).sort()),
    fieldCounts,earliestAt:times[0]||null,latestAt:times[times.length-1]||null};
}
function fingerprintSections(db){
  const sectionSha256={};
  for(const name of SECTION_NAMES){
    sectionSha256[name]=Object.prototype.hasOwnProperty.call(db,name)?digest(db[name]):null;
  }
  const chunks={};
  for(const name of ['recruitmentCases','visaRecords']){
    const rows=db[name];
    chunks[name]=Array.isArray(rows)?
      Array.from({length:Math.ceil(rows.length/CHUNK_SIZE)},(_,i)=>
        digest(rows.slice(i*CHUNK_SIZE,(i+1)*CHUNK_SIZE))):[];
  }
  const meta=db.meta;
  const metaWithoutAudit=meta&&typeof meta==='object'&&!Array.isArray(meta)?
    Object.fromEntries(Object.entries(meta).filter(([k])=>k!=='audit')):null;
  // Per-field hashes reveal metadata drift without writing any metadata values.
  const metaFieldSha256={};
  if(meta&&typeof meta==='object'&&!Array.isArray(meta)){
    for(const key of Object.keys(meta).sort())metaFieldSha256[key]=digest(meta[key]);
  }
  return {sectionSha256,chunkSize:CHUNK_SIZE,chunkSha256:chunks,
    metaWithoutAuditSha256:metaWithoutAudit===null?null:digest(metaWithoutAudit),
    metaFieldSha256,
    auditSha256:Array.isArray(meta?.audit)?digest(meta.audit):null,
    auditUnorderedSha256:Array.isArray(meta?.audit)?
      digest(meta.audit.map(event=>digest(event)).sort()):null,
    auditStatistics:auditFingerprint(meta?.audit),
    auditChunkSha256:Array.isArray(meta?.audit)?
      Array.from({length:Math.ceil(meta.audit.length/CHUNK_SIZE)},(_,i)=>
        digest(meta.audit.slice(i*CHUNK_SIZE,(i+1)*CHUNK_SIZE))):[],
    auditWindows:Array.isArray(meta?.audit)?
      Array.from({length:6},(_,k)=>({
        dropFirst:digest(meta.audit.slice(k)),
        dropLast:digest(meta.audit.slice(0,meta.audit.length-k))
      })):[]};
}
function summary(snapshot,registered,authCount,authState){
  if(!snapshot||typeof snapshot!=='object'||!snapshot.data||!Array.isArray(snapshot.data.recruitmentCases)||!Array.isArray(snapshot.data.visaRecords))
    throw Error('Firebase workspace has no complete main envelope; cannot declare parity');
  const db=snapshot.data;
  const accounts=registered&&typeof registered==='object'?Object.values(registered):[];
  const activeAccounts=accounts.filter(v=>v&&typeof v==='object'&&v.disabled!==true);
  const roleCounts={};
  for(const account of activeAccounts){
    const claimed=String(account.role||'').toLowerCase();
    const role=['viewer','editor','admin'].includes(claimed)?claimed:'other';
    roleCounts[role]=(roleCounts[role]||0)+1;
  }
  const head=digest(db);
  return {
    baselineMatch:head===EXPECTED_SOURCE_SHA256,
    fingerprints:fingerprintSections(db),
    sourceSha256:head,
    baselineSha256:EXPECTED_SOURCE_SHA256,
    version:Number.isFinite(Number(snapshot.version))?Number(snapshot.version):null,
    savedAt:typeof snapshot.savedAt==='string'?snapshot.savedAt:null,
    recruitmentCount:db.recruitmentCases.length,
    visaCount:db.visaRecords.length,
    campaignCount:Array.isArray(db.campaigns)?db.campaigns.length:null,
    ceoCount:Array.isArray(db.ceoCases)?db.ceoCases.length:null,
    sourceAuditCount:Array.isArray(db.meta?.audit)?db.meta.audit.length:null,
    roleRegistryCount:accounts.length,
    activeRoleCounts:roleCounts,
    firebaseAuthCount:authCount,
    firebaseAuthState:authState
  };
}
async function main(){
  const raw=process.env.SAFWAT_FIREBASE_SERVICE_ACCOUNT;
  if(!raw)throw Error('Configured Firebase service-account secret is required for audit');
  let account;
  try{account=JSON.parse(raw);}catch{throw Error('Firebase service-account configuration is invalid');}
  const admin=require('firebase-admin');
  const credential=admin.credential.cert(account);
  const app=admin.initializeApp({credential},'read-only-supabase-migration-audit');
  const endpoint='https://safwat-recruitment-toolkit-default-rtdb.europe-west1.firebasedatabase.app';
  async function boundedRead(path,token){
    // REST GET avoids the persistent RTDB WebSocket (which can hang behind
    // GitHub Actions outbound proxies) and never grants client write access.
    const controller=new AbortController();
    const timeout=setTimeout(()=>controller.abort(),45000);
    try{
      const response=await fetch(endpoint+'/'+path+'.json',{
        method:'GET',headers:{Authorization:'Bearer '+token,'Accept':'application/json'},
        signal:controller.signal
      });
      if(!response.ok)throw Error('Firebase source read failed with HTTP '+response.status);
      return await response.json();
    }finally{clearTimeout(timeout);}
  }
  try{
    // Firebase's RTDB REST endpoint specifically requires BOTH scopes.
    // Admin SDK's default Cloud Platform token can return HTTP 401 here.
    const {JWT}=require('google-auth-library');
    const oauth=new JWT({
      email:account.client_email,key:account.private_key,
      scopes:[
        'https://www.googleapis.com/auth/userinfo.email',
        'https://www.googleapis.com/auth/firebase.database'
      ]
    });
    const tokenResult=await oauth.authorize();
    const token=tokenResult.access_token;
    if(!token)throw Error('Firebase service account did not obtain scoped OAuth credentials');
    // Read the immutable envelope version before and after the full JSON fetch;
    // refuse parity when staff saved during the audit.
    const before=await boundedRead('safwat/databases/main/version',token);
    const [dbSnap,accountsSnap]=await Promise.all([
      boundedRead('safwat/databases/main',token),
      boundedRead('safwat/users',token)
    ]);
    const after=await boundedRead('safwat/databases/main/version',token);
    if(before!==after)throw Error('Firebase changed during source audit; read again before cutover');
    let authCount=null,authState='available';
    try{
      let nextPageToken;
      authCount=0;
      do{
        const page=await Promise.race([
          admin.auth(app).listUsers(1000,nextPageToken),
          new Promise((_,reject)=>setTimeout(()=>reject(Error('Auth account inventory unavailable')),15000))
        ]);
        authCount+=page.users.length;
        nextPageToken=page.pageToken;
      }while(nextPageToken);
    }catch(e){
      authState='unavailable';
      authCount=null;
      console.warn('Firebase Auth account count unavailable; no account data logged.');
    }
    const result=summary(dbSnap,accountsSnap,authCount,authState);
    console.log('SAFWAT_FIREBASE_READONLY_AUDIT '+JSON.stringify(result));
    if(!result.baselineMatch){
      console.warn('::warning::Firebase operational data differs from the imported Supabase snapshot. A final delta import is required before switching writes.');
    }else{
      console.log('Source hash matches the 2026-12-17 imported snapshot: no source changes detected in this audit.');
    }
  }finally{
    await app.delete();
  }
}
module.exports={canonical,digest,summary,fingerprintSections,EXPECTED_SOURCE_SHA256};
if(require.main===module)main().catch(e=>{
  console.error('Safwat read-only audit failed: '+String(e.message||e).slice(0,250));
  process.exitCode=1;
});
