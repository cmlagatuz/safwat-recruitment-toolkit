/* Read-only final cutover guard. Runs in GitHub Actions before Hosting release.
 * Never publishes candidate content or bypasses administrator permissions.
 * Fails closed if Firebase changes after the read-only v631 verification.
 * The newer Supabase record, three private visa PDFs and 29 later target-side
 * expiry-date/updatedAt edits are intentionally preserved; never reimport
 * frozen legacy JSON over Supabase.
 */
'use strict';
const {JWT}=require('google-auth-library');
const {digest}=require('./audit-live-rtdb.cjs');
const EXPECTED_VERSION=631;
const EXPECTED_SOURCE_SHA256='4dc57f30a8694d757f2a5f3803c33f9ed732ebe82dfd26e7883a1a883b27234e';
const EXPECTED_COUNTS=Object.freeze({recruitmentCases:2202,visaRecords:2671,campaigns:5,ceoCases:22});
async function main(){
 const credential=process.env.SAFWAT_FIREBASE_SERVICE_ACCOUNT;
 if(!credential)throw Error('Read-only source credential unavailable: blocking cutover');
 const service=JSON.parse(credential);
 const token=await new JWT({email:service.client_email,key:service.private_key,
  scopes:['https://www.googleapis.com/auth/userinfo.email','https://www.googleapis.com/auth/firebase.database']}).authorize();
 if(!token.access_token)throw Error('Firebase read token unavailable');
 const base='https://safwat-recruitment-toolkit-default-rtdb.europe-west1.firebasedatabase.app/';
 async function read(path){
  const abort=new AbortController(),timer=setTimeout(()=>abort.abort(),45000);
  try{
   const res=await fetch(base+path+'.json',{headers:{Authorization:'Bearer '+token.access_token,Accept:'application/json'},signal:abort.signal});
   if(!res.ok)throw Error('Firebase source read HTTP '+res.status);
   return res.json();
  }finally{clearTimeout(timer);}
 }
 const before=await read('safwat/databases/main/version');
 const snapshot=await read('safwat/databases/main');
 const after=await read('safwat/databases/main/version');
 if(before!==after||after!==snapshot?.version)throw Error('Firebase edited during pre-cutover audit: blocked');
 if(before!==EXPECTED_VERSION)throw Error('Firebase source revision changed: blocked');
 if(!snapshot?.data||typeof snapshot.data!=='object')throw Error('Missing authoritative Firebase source');
 for(const [table,count] of Object.entries(EXPECTED_COUNTS)){
  if(!Array.isArray(snapshot.data[table])||snapshot.data[table].length!==count)
   throw Error('Firebase '+table+' count changed: blocked');
 }
 if(digest(snapshot.data)!==EXPECTED_SOURCE_SHA256)
  throw Error('Firebase source content changed: blocked; reconcile new differences before cutover');
 console.log('SAFWAT_CUTOVER_READONLY_SOURCE_MATCH '+JSON.stringify({
  revision:before,recruitmentCount:EXPECTED_COUNTS.recruitmentCases,visaCount:EXPECTED_COUNTS.visaRecords,
  frozenSourceDigest:EXPECTED_SOURCE_SHA256
 }));
}
if(require.main===module)main().catch(e=>{
 console.error('Cutover NOT authorized: '+String(e.message||e).slice(0,240));
 process.exitCode=1;
});
module.exports={EXPECTED_VERSION,EXPECTED_SOURCE_SHA256,EXPECTED_COUNTS};
