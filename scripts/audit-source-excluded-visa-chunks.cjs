/* Read-only, privacy-minimized Firebase source comparison.
 * Prints only digests of visa chunks after excluding three known Supabase
 * private-PDF rows; never prints record IDs, names, fields or documents.
 */
'use strict';
const {JWT}=require('google-auth-library');
const {digest}=require('./audit-live-rtdb.cjs');
const EXCLUDED=Object.freeze([1568,1793,2562]);
async function main(){
 const config=JSON.parse(process.env.SAFWAT_FIREBASE_SERVICE_ACCOUNT||'null');
 if(!config?.client_email||!config?.private_key)throw Error('Scoped source credentials missing');
 const token=(await new JWT({email:config.client_email,key:config.private_key,
  scopes:['https://www.googleapis.com/auth/userinfo.email','https://www.googleapis.com/auth/firebase.database']}).authorize()).access_token;
 if(!token)throw Error('No scoped Firebase source read token');
 const base='https://safwat-recruitment-toolkit-default-rtdb.europe-west1.firebasedatabase.app/safwat/databases/main';
 async function read(suffix){
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),45000);
  try{const response=await fetch(base+suffix+'.json',{headers:{Authorization:'Bearer '+token},signal:controller.signal});
   if(!response.ok)throw Error('Source read HTTP '+response.status);return response.json();
  }finally{clearTimeout(timer);}
 }
 const before=await read('/version'),envelope=await read(''),after=await read('/version');
 if(before!==after||before!==envelope?.version)throw Error('Firebase source changed during audit');
 const visas=envelope?.data?.visaRecords;
 if(!Array.isArray(visas)||visas.length!==2671)throw Error('Unexpected source visa count: no comparison');
 const output=[];
 for(const chunk of [6,7,10]){
  const start=chunk*250;
  const rows=visas.slice(start,start+250).filter((_,index)=>!EXCLUDED.includes(start+index+1));
  output.push({chunk,n:rows.length,sha256:digest(rows)});
 }
 console.log('SAFWAT_VISA_EXCLUDED_CHUNKS '+JSON.stringify({revision:before,excludedRows:EXCLUDED,output}));
 const window=visas.slice(1750,2000);
 const groups=Array.from({length:10},(_,group)=>{
  const start=group*25;
  const rows=window.slice(start,start+25).filter((_,index)=>!EXCLUDED.includes(1751+start+index));
  return {group,n:rows.length,sha256:digest(rows)};
 });
 console.log('SAFWAT_VISA_GROUP25 '+JSON.stringify({revision:before,groups}));
 const rows=[];
 for(let i=1776;i<=1825;i++){
  if(EXCLUDED.includes(i))continue;
  rows.push({row:i,sha256:digest(visas[i-1])});
 }
 console.log('SAFWAT_VISA_ROW_DIGESTS '+JSON.stringify({revision:before,rows}));
 // Compare FIELD SETS without printing any content. Each digest includes
 // all 29 process IDs alongside the selected field so low-entropy statuses
 // are never hashed on their own in the public workflow logs.
 const slice=visas.slice(1781,1811).filter((_,i)=>!EXCLUDED.includes(1782+i));
 const fields=[...new Set(slice.flatMap(v=>Object.keys(v||{})))].sort();
 const fieldHashes=fields.map(field=>({
  field,sha256:digest(slice.map(v=>[v.id,Object.prototype.hasOwnProperty.call(v,field)?v[field]:null]))
 }));
 console.log('SAFWAT_VISA_FIELD_PARITY '+JSON.stringify({
  revision:before,rows:slice.length,identityDigest:digest(slice.map(v=>v.id)),fieldHashes
 }));
 const modified=slice.map(v=>String(v.updatedAt||'')).filter(Boolean).sort();
 const expiryPresent=slice.filter(v=>!!String(v.expirationDate||'').trim()).length;
 console.log('SAFWAT_VISA_TIME_SUMMARY '+JSON.stringify({
   rows:slice.length, earliestUpdated:modified[0]||null,latestUpdated:modified.at(-1)||null,
   expiryPresent, expiryMissing:slice.length-expiryPresent
 }));




}
if(require.main===module)main().catch(e=>{console.error('Read-only exclusion audit failed: '+String(e.message||e));process.exitCode=1;});
