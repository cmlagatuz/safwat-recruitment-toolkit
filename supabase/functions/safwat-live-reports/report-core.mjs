// Pure report serialization with deliberately short field allowlist.
// Never return raw source JSON, client IDs, private PDF paths or free-form notes.
export function clean(value,max=200){
 return typeof value==='string'?value.normalize('NFKC').trim().slice(0,max):'';
}
export function validSlug(value){
 return typeof value==='string'&&value.length>=3&&value.length<=85&&/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value);
}
export function ISODate(s){
 const x=clean(s,32);
 return /^\d{4}-\d\d-\d\d$/.test(x)&&!Number.isNaN(Date.parse(x+'T00:00:00Z'))?x:'';
}
export function sameClientVisa(c,v){
 if(!c||!v||c.client!==v.client)return false;
 const caseId=clean(c.case_id),vid=clean(v.visa_id);
 const rawVisa=clean(c.data?.linkedVisaId),rawCase=clean(v.data?.linkedRecruitmentCaseId);
 const direct=rawVisa===vid&&!!rawVisa&&(!rawCase||rawCase===caseId)&&
  (v.linked_case_row_no==null||v.linked_case_row_no===c.row_no);
 const inverse=v.linked_case_row_no===c.row_no&&v.linked_case_row_no!=null&&
  (!rawVisa||rawVisa===vid)&&(!rawCase||rawCase===caseId);
 return direct||inverse;
}
export function safeRows(cases,visas,scope){
 if(!scope||typeof scope.client!=='string')throw Error('Missing server-authorized client scope');
 const client=scope.client,allowedCases=cases.filter(c=>c.client===client);
 const allowedVisas=visas.filter(v=>v.client===client);
 const byId=new Map(allowedVisas.map(v=>[v.visa_id,v]));
 const linked=new Map();
 for(const v of allowedVisas){
  if(v.linked_case_row_no!=null){
   const matches=allowedCases.filter(c=>sameClientVisa(c,v));
   if(matches.length===1)linked.set(matches[0].row_no,v);
  }
 }
 const candidateRows=allowedCases.sort((a,b)=>a.row_no-b.row_no).map(c=>{
  const raw=c.data&&typeof c.data==='object'?c.data:{};
  const visa=linked.get(c.row_no)||byId.get(clean(raw.linkedVisaId));
  const v=visa&&sameClientVisa(c,visa)?visa:null;
  const vdata=v?.data||{};
  const x={
    reference:clean(c.case_id,60)||'Applicant '+c.row_no,
    position:clean(raw.position,90)||'Not recorded',
    nationality:clean(raw.nationality,65)||'Not recorded',
    stage:clean(raw.stage,120)||'Not recorded',
    medicalDate:ISODate(raw.dateMedicalOutset)||'Not recorded',
    medicalStatus:clean(raw.medicalStatus,65)||'Not recorded',
    police:clean(raw.policeClearanceStatus,65)||'Not recorded',
    tasheer:clean(raw.tasheerStatus,65)||'Not recorded',
    svp:ISODate(raw.dateSvpResult)?'Completed':
      ISODate(raw.dateSvpOutset)?'Ongoing':'Not recorded',
    biometrics:clean(raw.biometricsStatus||raw.trainingFingerStatus,65)||'Not recorded',
    visaCategory:v?clean(vdata.visaCategory,65)||'Not recorded':'Not linked',
    visaIssued:v?ISODate(vdata.candidateVisaDate||vdata.visaStampingDate)||'Not recorded':'Not linked',
    visaExpiry:v?ISODate(vdata.candidateVisaExpiration)||'Not recorded':'Not linked',
    deployment:ISODate(raw.confirmedFlightDate)||'Not recorded',
    recruitmentTeam:clean(raw.agentOffice||raw.agency,100)||'Not recorded',
    lastActivity:ISODate(raw.updatedAt?.slice?.(0,10)||raw.requestDate)||'Not recorded'
  };
  if(scope.names===true)x.name=clean(raw.name,160)||'Not recorded';
  if(scope.identifiers===true){
   x.passport=clean(raw.passport,45)||'Not recorded';
   x.mofaApplication=v?clean(vdata.mofaApplicationNumber,60)||'Not recorded':'Not linked';
  }
  return x;
 });
 const statusCounts=Object.create(null);
 const publicSummary=scope.aggregateOnly===true;
 if(publicSummary){
  // Do not disclose free-text recruitment stages or small identifiable cohorts.
  // This is intentionally more restrictive than password-protected reports.
  if(candidateRows.length<5)return {
   summary:{candidates:null,visas:null,deployed:null,stages:[]},rows:[]
  };
  for(const item of candidateRows){
   const label=/^(deployed|work started)$/i.test(item.stage)?'Recorded as deployed':
    /(withdrawn|backout|cancel|reject|terminated|closed)/i.test(item.stage)?
     'Closed or withdrawn':'In progress / not classified';
   statusCounts[label]=(statusCounts[label]||0)+1;
  }
 }else for(const item of candidateRows){
  statusCounts[item.stage]=(statusCounts[item.stage]||0)+1;
 }
 return {
  summary:{
   candidates:candidateRows.length,
   visas:allowedVisas.length,
   deployed:publicSummary?null:candidateRows.filter(r=>/^(deployed|work started)$/i.test(r.stage)).length,
   stages:Object.entries(statusCounts).filter(([,count])=>!publicSummary||count>=5)
    .map(([label,count])=>({label,count})).sort((a,b)=>b.count-a.count||a.label.localeCompare(b.label))
  },
  rows:publicSummary?[]:candidateRows
 };
}
