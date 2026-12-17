/* ONE-TIME, read-only Firebase source delta; only encrypted changes leave Actions.
 * Never print applicant names, passports, IDs, PDF metadata or complete JSON.
 * Baseline hashes and public cert expire with the temporary branch.
 */
'use strict';
const fs=require('node:fs');
const cp=require('node:child_process');
const {digest}=require('./audit-live-rtdb.cjs');
const URL='https://safwat-recruitment-toolkit-default-rtdb.europe-west1.firebasedatabase.app';
async function main(){
 const raw=process.env.SAFWAT_FIREBASE_SERVICE_ACCOUNT;
 if(!raw)throw Error('Firebase source credential unavailable');
 const service=JSON.parse(raw);
 const {JWT}=require('google-auth-library');
 const jwt=new JWT({
  email:service.client_email,key:service.private_key,
  scopes:['https://www.googleapis.com/auth/userinfo.email','https://www.googleapis.com/auth/firebase.database']
 });
 const auth=await jwt.authorize();
 if(!auth.access_token)throw Error('Read-only scoped Firebase access token missing');
 const read=async path=>{
  const c=new AbortController(),timer=setTimeout(()=>c.abort(),45000);
  try{
    const response=await fetch(URL+'/'+path+'.json',{
      headers:{Authorization:'Bearer '+auth.access_token,Accept:'application/json'},
      signal:c.signal
    });
    if(!response.ok)throw Error('Firebase source read HTTP '+response.status);
    return response.json();
  }finally{clearTimeout(timer);}
 };
 const before=await read('safwat/databases/main/version');
 const snapshot=await read('safwat/databases/main');
 const after=await read('safwat/databases/main/version');
 if(before!==after||before!==snapshot.version)throw Error('Source changed during export, no delta emitted.');
 if(!snapshot?.data||!Array.isArray(snapshot.data.recruitmentCases)||!Array.isArray(snapshot.data.visaRecords))
   throw Error('Invalid complete source envelope.');
 const base=JSON.parse(fs.readFileSync('scripts/one-time-safwat-baseline-hashes.json','utf8'));
 const diff={recruitmentCases:[],visaRecords:[]};
 for(const category of ['recruitmentCases','visaRecords']){
  const rows=snapshot.data[category],old=base[category];
  if(!Array.isArray(old)||rows.length<old.length)throw Error('Source is missing historic rows; refuse unsafe export');
  for(let i=0;i<rows.length;i++){
    const incoming=rows[i]==null?null:rows[i];
    if(i>=old.length||digest(incoming)!==old[i]){
      diff[category].push({rowNo:i+1,priorSha256:old[i]||null,data:incoming});
    }
  }
 }
 const count=diff.recruitmentCases.length+diff.visaRecords.length;
 if(count===0){console.log('SAFWAT_DELTA_SUMMARY '+JSON.stringify({version:before,changedCases:0,changedVisas:0,sourceCounts:[snapshot.data.recruitmentCases.length,snapshot.data.visaRecords.length],status:'identical'}));return;}
 if(count>40)throw Error('Too many changed source records for safe targeted reconciliation; no records exported');
 const data={
  schema:'SAFWAT_PRIVATE_DELTA_V1',version:before,savedAt:snapshot.savedAt,
  sourceSha256:digest(snapshot.data),
  counts:{cases:snapshot.data.recruitmentCases.length,visas:snapshot.data.visaRecords.length},
  changes:diff
 };
 const input=Buffer.from(JSON.stringify(data),'utf8');
 const encrypted=cp.spawnSync('openssl',[
  'cms','-encrypt','-binary','-aes-256-cbc','-outform','DER',
  '-recip','scripts/one-time-safwat-delta-public.crt'
 ],{input,maxBuffer:4*1024*1024});
 if(encrypted.status!==0||!encrypted.stdout?.length)throw Error('Public key encryption failed');
 console.log('SAFWAT_DELTA_SUMMARY '+JSON.stringify({
  version:before,sourceSha256:data.sourceSha256,changedCases:diff.recruitmentCases.length,
  changedVisas:diff.visaRecords.length,sourceCounts:[data.counts.cases,data.counts.visas],
  encryptedBytes:encrypted.stdout.length
 }));
 console.log('SAFWAT_DELTA_ENCRYPTED_BEGIN '+encrypted.stdout.toString('base64')+' SAFWAT_DELTA_ENCRYPTED_END');
}
main().catch(e=>{
 console.error('Safwat encrypted source-delta export failed: '+String(e.message||'').slice(0,120));
 process.exitCode=1;
});
