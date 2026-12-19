/* Read-only legacy Firebase source drift diagnostic.
 * Logs ONLY revision numbers, section counts and cryptographic hashes.
 * Never logs or exports personal info, applicant rows, or auth credentials. */
'use strict';
const {JWT}=require('google-auth-library');
const {digest}=require('./audit-live-rtdb.cjs');
const {EXPECTED_VERSION,EXPECTED_SOURCE_SHA256,EXPECTED_COUNTS}=require('./verify-firebase-cutover-source.cjs');
async function main(){
 const credentials=JSON.parse(process.env.SAFWAT_FIREBASE_SERVICE_ACCOUNT||'null');
 if(!credentials?.client_email||!credentials?.private_key)throw Error('Read-only Firebase credential unavailable');
 const jwt=new JWT({email:credentials.client_email,key:credentials.private_key,
  scopes:['https://www.googleapis.com/auth/userinfo.email','https://www.googleapis.com/auth/firebase.database']});
 const {access_token:token}=await jwt.authorize();
 if(!token)throw Error('Read-only source OAuth unavailable');
 const base='https://safwat-recruitment-toolkit-default-rtdb.europe-west1.firebasedatabase.app/';
 async function get(path){
  const abort=new AbortController(),timeout=setTimeout(()=>abort.abort(),45000);
  try{
   const res=await fetch(base+path+'.json',{headers:{Authorization:'Bearer '+token,Accept:'application/json'},signal:abort.signal});
   if(!res.ok)throw Error('Read-only Firebase response '+res.status);
   return res.json();
  }finally{clearTimeout(timeout);}
 }
 const before=await get('safwat/databases/main/version');
 const envelope=await get('safwat/databases/main');
 const after=await get('safwat/databases/main/version');
 const db=envelope?.data;
 if(!db)throw Error('Firebase source unavailable');
 const names=['recruitmentCases','visaRecords','campaigns','ceoCases','customStages','meta'];
 const sectionHashes=Object.fromEntries(names.map(name=>[name,digest(db[name]??null)]));
 const counts=Object.fromEntries(Object.keys(EXPECTED_COUNTS).map(name=>[name,Array.isArray(db[name])?db[name].length:null]));
 console.log('SAFWAT_FREEZE_DIAGNOSTIC '+JSON.stringify({
  stable:before===after&&after===envelope?.version,
  baselineRevision:EXPECTED_VERSION,actualRevision:after,
  onlyRevisionChanged:before!==EXPECTED_VERSION&&digest(db)===EXPECTED_SOURCE_SHA256,
  businessDigestMatch:digest(db)===EXPECTED_SOURCE_SHA256,
  actualSourceSha256:digest(db),
  sectionSha256:sectionHashes,
  counts,countsMatch:Object.keys(EXPECTED_COUNTS).every(name=>counts[name]===EXPECTED_COUNTS[name])
 }));
 const crypto=require('node:crypto');
 function rowSignature(record,dropIdentity){
  return Object.entries(record||{})
   .filter(([key])=>!dropIdentity||key!=='candidateProfileId')
   .sort(([a],[b])=>a<b?-1:a>b?1:0)
   .map(([k,v])=>k+'\x1f'+(v===null||v===undefined?'':typeof v==='object'?JSON.stringify(v):String(v)))
   .join('\x1e');
 }
 const chunks={};
 for(const [key,dropIdentity] of [['recruitmentCases',true],['visaRecords',false]]){
  chunks[key]=[];
  const records=db[key]||[];
  for(let i=0;i<records.length;i+=250){
   const payload=records.slice(i,i+250).map(row=>rowSignature(row,dropIdentity)).join('\x1d');
   chunks[key].push(crypto.createHash('md5').update(payload).digest('hex'));
  }
 }
 console.log('SAFWAT_FINGERPRINT_CHUNKS '+JSON.stringify(chunks));
 for(const kind of ['recruitmentCases','visaRecords']){
  const rows=db[kind]||[];
  const keys=[...new Set(rows.flatMap(rec=>Object.keys(rec||{})))].filter(k=>k!=='candidateProfileId').sort();
  const hashes=keys.map(key=>{
   const joined=rows.map(rec=>{
    const v=rec?.[key];return v===null||v===undefined?'':typeof v==='object'?JSON.stringify(v):String(v);
   }).join('\x1d');
   return key+'='+crypto.createHash('md5').update(joined).digest('hex');
  });
  console.log('SAFWAT_FIELD_MD5 '+kind+' '+hashes.join(';'));
  const idValues=rows.map(row=>String(row?.id??''));
  const md5=v=>crypto.createHash('md5').update(v.join('\x1d')).digest('hex');
  console.log('SAFWAT_ID_SET '+kind+' size='+idValues.length+';ordered='+md5(idValues)+';sorted='+md5(idValues.slice().sort()));

 }

 const audit=Array.isArray(db.meta?.audit)?db.meta.audit:[];
 const allowedAction=new Set(['create','update','delete','save','security','visa.update','case.update']);
 const allowedEntity=new Set(['visaRecord','recruitmentCase','candidate','visa','recruitment']);
 console.log('SAFWAT_FROZEN_AUDIT_METADATA '+JSON.stringify({
   recordedAt:typeof envelope?.savedAt==='string'&&/^20\\d\\d-/.test(envelope.savedAt)?envelope.savedAt.slice(0,24):null,
   auditEvents:audit.length,
   recentActions:audit.slice(-6).map(ev=>({
     action:allowedAction.has(ev?.action)?ev.action:'other',
     entity:allowedEntity.has(ev?.entity)?ev.entity:'other',
     date:typeof ev?.at==='string'&&/^20\\d\\d-/.test(ev.at)?ev.at.slice(0,10):null
   }))
 }));
 if(before!==after||after!==envelope?.version)throw Error('Source was modified during read-only verification');
}
main().catch(e=>{console.error('SAFWAT_FREEZE_DIAGNOSTIC_ERROR '+String(e.message||e));process.exitCode=1;});
