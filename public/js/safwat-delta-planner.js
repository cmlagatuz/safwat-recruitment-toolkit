/* Safwat one-time migration: pure, fail-closed Firebase -> Supabase delta planner.
 * Never reads networks or displays applicant data. No write is performed here.
 * Browser migration UI must authenticate the same unrestricted administrator in
 * both systems and check a stable live Firebase revision before/after commit.
 */
(function(root,factory){
 const api=factory();
 if(typeof module==='object'&&module.exports)module.exports=api;
 else root.SafwatDeltaPlanner=api;
})(typeof window!=='undefined'?window:globalThis,function(){
 'use strict';
 const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
 const copy=x=>JSON.parse(JSON.stringify(x));
 function canonical(x){
   if(Array.isArray(x))return '['+x.map(canonical).join(',')+']';
   if(x&&typeof x==='object')return '{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+canonical(x[k])).join(',')+'}';
   return JSON.stringify(x);
 }
 const equal=(a,b)=>canonical(a)===canonical(b);
 function requireStableIdentity(a,b,kind,index){
   for(const f of ['id','client','createdAt'])
     if(String(a?.[f]??'')!==String(b?.[f]??''))
       throw Error(kind+' record '+(index+1)+' changed its '+f+'; manual reconciliation required.');
 }
 function prepare(sourceEnvelope,targetWorkspace){
   if(!Number.isSafeInteger(sourceEnvelope?.version)||sourceEnvelope.version<1)
     throw Error('A confirmed Firebase source revision is required.');
   if(!Number.isSafeInteger(Number(targetWorkspace?.version))||Number(targetWorkspace.version)<1)
     throw Error('A confirmed Supabase revision is required.');
   const source=sourceEnvelope.data,target=targetWorkspace.data;
   if(!source||!target)throw Error('Missing source or destination data.');
   const sections=['recruitmentCases','visaRecords','campaigns','ceoCases','customStages'];
   for(const section of sections){
     if(!Array.isArray(source[section])||!Array.isArray(target[section]))
       throw Error('Missing '+section+'; refuse a partial database sync.');
   }
   // Non-person/candidate sections are required to match. Never overwrite
   // unknown sections, including controlled audit and metadata, just to hide drift.
   for(const section of ['campaigns','ceoCases','customStages'])
     if(!equal(source[section],target[section]))
       throw Error(section+' changed; manual review required before migration.');
   if(source.recruitmentCases.length<target.recruitmentCases.length||
      source.visaRecords.length<target.visaRecords.length)
     throw Error('Legacy source is missing existing records: refusing import.');
   const merged=copy(target),counts={newCases:0,updatedCases:0,newVisas:0,updatedVisas:0};
   for(let i=0;i<source.recruitmentCases.length;i++){
     const old=target.recruitmentCases[i],fresh=source.recruitmentCases[i];
     if(!fresh||typeof fresh!=='object'||Array.isArray(fresh))
       throw Error('Invalid recruitment source row '+(i+1));
     if(old){
       requireStableIdentity(old,fresh,'Recruitment',i);
       const identity=old.candidateProfileId;
       if(typeof identity!=='string'||!/^[a-f0-9-]{36}$/i.test(identity))
         throw Error('Missing permanent Candidate ID on case '+(i+1));
       if(own(fresh,'candidateProfileId')&&fresh.candidateProfileId!==identity)
         throw Error('Permanent Candidate ID mismatch on source case '+(i+1));
       const next={...copy(fresh),candidateProfileId:identity};
       if(!equal(old,next)){counts.updatedCases++;merged.recruitmentCases[i]=next;}
     }else{
       const next=copy(fresh);
       if(own(next,'candidateProfileId'))throw Error('Do not accept a source-generated Candidate ID for new cases.');
       if(!next.id||!next.client||!next.createdAt)
         throw Error('A new case must have an explicit process identity.');
       if(merged.recruitmentCases.some(x=>x.id===next.id&&x.client===next.client&&x.createdAt===next.createdAt))
         throw Error('Duplicate exact recruitment process identity.');
       merged.recruitmentCases.push(next);counts.newCases++;
     }
   }
   for(let i=0;i<source.visaRecords.length;i++){
     const old=target.visaRecords[i],fresh=source.visaRecords[i];
     if(!fresh||typeof fresh!=='object'||Array.isArray(fresh))
       throw Error('Invalid visa source row '+(i+1));
     if(old){
       requireStableIdentity(old,fresh,'Visa',i);
       if(own(fresh,'visaCopyStoragePath')&&old.visaCopyStoragePath&&
          fresh.visaCopyStoragePath!==old.visaCopyStoragePath)
         throw Error('Cannot silently replace a private visa PDF reference.');
       const next=copy(fresh);
       // New private Supabase PDF paths belong only to the migrated database.
       if(old.visaCopyStoragePath&&!next.visaCopyStoragePath)
         next.visaCopyStoragePath=old.visaCopyStoragePath;
       if(!equal(old,next)){counts.updatedVisas++;merged.visaRecords[i]=next;}
     }else{merged.visaRecords.push(copy(fresh));counts.newVisas++;}
   }
   const touched=Object.values(counts).reduce((sum,n)=>sum+n,0);
   if(touched>12||counts.newCases>5||counts.newVisas>5)
     throw Error('Too many source changes for the one-time controlled reconciler.');
   if(touched){
     if(!merged.meta||typeof merged.meta!=='object')throw Error('Destination metadata missing.');
     merged.meta.audit=Array.isArray(merged.meta.audit)?merged.meta.audit:[];
     merged.meta.audit.push({
       id:'migration_'+(typeof crypto!=='undefined'&&crypto.randomUUID?crypto.randomUUID():Date.now().toString(36)),
       action:'migration_delta_reconciled',
       event:'migration_delta_reconciled',
       detail:'Authoritative Firebase delta reconciled via verified dual-admin sessions.'
     });
   }
   return {sourceVersion:sourceEnvelope.version,targetVersion:Number(targetWorkspace.version),
     merged,counts,touched};
 }
 return Object.freeze({prepare,canonical});
});
