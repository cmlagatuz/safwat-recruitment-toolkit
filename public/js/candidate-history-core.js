/* R-05 candidate history: one verified identity, many independent processes.
 * Never match or merge people by name, passport, birth date or candidate reference.
 * Consumers must pass only the staff-authorized records and client scopes. */
(function(root,factory){
  'use strict';
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.SafwatCandidateHistoryCore=api;
})(typeof window!=='undefined'?window:this,function(){
  'use strict';
  const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  const str=value=>String(value==null?'':value).trim();
  const identity=record=>{
    const id=str(record&&record.candidateProfileId);
    return UUID.test(id)?id.toLowerCase():null;
  };
  function processDate(row){
    const s=str(row.requestDate);
    if(/^\d{4}-\d{2}-\d{2}$/.test(s))return s;
    const created=str(row.createdAt);
    return /^\d{4}-\d{2}-\d{2}/.test(created)?created.slice(0,10):'';
  }
  function linkedVisa(caseRow,visas){
    const target=str(caseRow.linkedVisaId),key=str(caseRow.id),client=str(caseRow.client);
    if(!target||!key||!client)return null;
    const hits=visas.filter(row=>row&&str(row.id)===target&&str(row.client)===client&&
      str(row.linkedRecruitmentCaseId)===key);
    return hits.length===1?hits[0]:null;
  }
  function history(db,selected,options){
    if(!db||!Array.isArray(db.recruitmentCases)||!Array.isArray(db.visaRecords))
      throw Error('Load the approved recruitment database to see candidate history.');
    if(!selected||!db.recruitmentCases.includes(selected))
      throw Error('Select an existing authorized applicant before viewing history.');
    const client=str(selected.client),profileId=identity(selected);
    const permitted=Array.isArray(options&&options.allowedClients)
      ?new Set(options.allowedClients.map(str).filter(Boolean)):new Set([client]);
    if(!permitted.has(client))throw Error('The candidate is outside the authorized client.');
    if(!profileId)return Object.freeze({
      available:false,candidateProfileId:null,processes:[],processCount:0,
      previousCount:0,reason:'Permanent Candidate ID not yet assigned.'
    });
    const entries=db.recruitmentCases.filter(row=>
      !!row&&permitted.has(str(row.client))&&identity(row)===profileId
    ).map(row=>Object.freeze({
      row,client:str(row.client),caseId:str(row.id),date:processDate(row),
      stage:str(row.stage),position:str(row.position),
      visa:linkedVisa(row,db.visaRecords),current:row===selected
    }));
    entries.sort((a,b)=>b.date.localeCompare(a.date)||
      str(b.row.createdAt).localeCompare(str(a.row.createdAt))||
      b.caseId.localeCompare(a.caseId));
    return Object.freeze({available:true,candidateProfileId:profileId,
      processes:Object.freeze(entries),processCount:entries.length,
      previousCount:entries.filter(entry=>!entry.current).length});
  }
  return Object.freeze({history,identity,linkedVisa,processDate});
});
