/* SAFWAT Client allocation planner.
 * Never edits records; server owns authorization, revision and atomic commit.
 * Exact process/visa identities are required. Historical cross-client links
 * are quarantined rather than guessed or silently detached.
 */
(function(root,factory){
 const api=factory();
 if(typeof module==='object'&&module.exports)module.exports=api;
 if(root)root.SafwatClientCorrectionCore=api;
})(typeof window==='object'?window:null,function(){
 'use strict';
 function fail(message){throw Error(message)}
 function label(v){return String(v??'').trim()}
 function rows(envelope,kind){
  const source=envelope?.data||envelope;
  return kind==='visa'?source?.visaRecords:source?.recruitmentCases;
 }
 function buildPlan(envelope,selected,target){
  const client=label(target),visas=rows(envelope,'visa'),cases=rows(envelope,'case');
  if(!Array.isArray(visas)||!Array.isArray(cases)||!Number.isSafeInteger(Number(envelope?.version)))
   fail('Load a verified live cloud snapshot before changing Client.');
  if(!client||client.length>160||
    !visas.some(x=>x.client===client)&&!cases.some(x=>x.client===client))
   fail('Select an existing exact Client from the live database.');
  if(!Array.isArray(selected)||selected.length<1||selected.length>200)
   fail('Select between 1 and 200 records.');
  const byId=(source,id,name)=>{
   const matches=source.map((r,i)=>({r,i})).filter(x=>x.r?.id===id);
   if(matches.length!==1)fail(name+' '+String(id||'')+' is missing or ambiguous. Refresh the record.');
   return matches[0];
  };
  const chosen=new Map();
  const issues=[];
  function include(kind,id,origin){
   const source=kind==='visa'?visas:cases;
   const hit=byId(source,id,kind);
   const key=kind+':'+(hit.i+1);
   if(origin!==undefined&&hit.i!==origin)
    fail('The displayed '+kind+' changed row position; reload the workspace before changing Client.');
   if(chosen.has(key))return;
   chosen.set(key,{kind,rowNo:hit.i+1,id:hit.r.id,fromClient:label(hit.r.client)});
  }
  for(const item of selected){
   if(item?.kind!=='visa'&&item?.kind!=='case')fail('Unexpected record selection');
   include(item.kind,item.id,item.originalIndex);
  }
  // Build the complete linked group, in both directions, even where old
  // imported IDs only have a one-way legacy reference.
  let changed=true;
  while(changed){
   const count=chosen.size;
   for(const value of [...chosen.values()]){
    const item=(value.kind==='visa'?visas:cases)[value.rowNo-1];
    if(!item)fail('Selected row unavailable.');
    if(value.kind==='visa'){
     const partner=item.linkedRecruitmentCaseId;
     if(partner)include('case',partner);
     for(const c of cases)if(c?.linkedVisaId===item.id)include('case',c.id);
    }else{
     if(item.linkedVisaId)include('visa',item.linkedVisaId);
     for(const v of visas)if(v?.linkedRecruitmentCaseId===item.id)include('visa',v.id);
    }
    if(chosen.size>200)fail('Selection and linked partners exceed 200 rows; use smaller reviewed groups.');
   }
   changed=chosen.size!==count;
  }
  for(const value of chosen.values()){
   const item=(value.kind==='visa'?visas:cases)[value.rowNo-1];
   if(value.fromClient===client)issues.push(value.kind+' '+value.id+' already belongs to the destination.');
   // An unassigned source Client is a legitimate correction target. The
   // server still checks exact row identity, original value and safe links.
   if(value.kind==='case'&&label(item.stage).toUpperCase()==='DEPLOYED')
     issues.push('Deployed process '+value.id+' needs a separately reviewed assignment transfer.');
   if(value.kind==='visa'&&item.linkedRecruitmentCaseId){
    const c=byId(cases,item.linkedRecruitmentCaseId,'case').r;
    if(label(c.client)!==value.fromClient)issues.push('Historical cross-client link for visa '+value.id);
   }
   if(value.kind==='case'&&item.linkedVisaId){
    const v=byId(visas,item.linkedVisaId,'visa').r;
    if(label(v.client)!==value.fromClient)issues.push('Historical cross-client link for process '+value.id);
   }
  }
  if(issues.length)fail('No changes submitted. '+issues.slice(0,6).join(' '));
  const originalSelected=selected.length;
  const result=[...chosen.values()].sort((a,b)=>a.kind.localeCompare(b.kind)||a.rowNo-b.rowNo);
  return Object.freeze({version:Number(envelope.version),newClient:client,selectedCount:originalSelected,
    linkedAutoIncluded:result.length-originalSelected,visaCount:result.filter(x=>x.kind==='visa').length,
    caseCount:result.filter(x=>x.kind==='case').length,records:result});
 }
 return Object.freeze({buildPlan});
});