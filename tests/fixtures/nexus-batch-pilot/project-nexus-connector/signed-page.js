/* Validate a signed link supplied by the native CRM. Never calculate or
   replace the Time or Sign parameters. Fingerprint only to detect changes. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.SafwatNexusSignedPage=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
 'use strict';
 const guid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
 const normalize=v=>String(v||'').replace(/^\{(.*)\}$/,'$1').toLowerCase();
 function structure(raw,allowNativeSession=false){
  try{
   const u=new URL(raw),p=u.searchParams;
   const keys=['id','orglcid','orgname','typename','UID'];
   if(p.has('Time')||p.has('Sign'))keys.push('Time','Sign');else if(!allowNativeSession)return null;
   if(u.origin!=='https://dev.excp.sa:8002'||u.pathname.toLowerCase()!=='/generatedocument.aspx'||u.username||u.password||u.hash||keys.some(k=>p.getAll(k).length!==1||!p.get(k))||[...p].length!==keys.length||!guid.test(normalize(p.get('id')))||!guid.test(normalize(p.get('UID')))||p.get('orgname')!=='Safwat'||p.get('orglcid')!=='1033'||p.get('typename')!=='new_joboffer')return null;
   return u.href;
  }catch{return null;}
 }
 function forRow(raw,row){const url=structure(raw);return url&&normalize(new URL(url).searchParams.get('id'))===row.id?url:null;}
 function nativeForRow(raw,row){const url=structure(raw,true);return url&&normalize(new URL(url).searchParams.get('id'))===row.id?url:null;}
 async function fingerprint(url){return [...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(url)))].map(x=>x.toString(16).padStart(2,'0')).join('');}
 function freshForRow(raw,row,now=Date.now()){
   const url=forRow(raw,row);if(!url)return null;
   const time=new URL(url).searchParams.get('Time');
   if(!/^\d{13}$/.test(time))return null;
   const age=now-Number(time);
   return age>=-120000&&age<=300000?url:null;
 }
 return {structure,forRow,nativeForRow,freshForRow,fingerprint};
});
