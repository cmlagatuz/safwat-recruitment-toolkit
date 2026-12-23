/* SAFWAT HRMS Phase 3 — Recruitment and Client Management domain rules.
 * Pure module: no network calls, no storage, no applicant mutation.
 * SAFWAT is the legal employer; client IDs are reviewed, never guessed
 * from legacy recruitment/visa client strings.
 */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.SafwatHrmsPhase3Core=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  const statuses=Object.freeze({
    draft:['submitted','cancelled'],
    submitted:['draft','approved','cancelled'],
    approved:['cancelled','fulfilled'],
    fulfilled:[],
    cancelled:[]
  });
  const roles=new Set(['admin','super_admin','editor','viewer']);
  const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  const isoDate=/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
  function fail(message){throw new Error(message);}
  function str(s,max=180){return typeof s==='string'?s.normalize('NFKC').replace(/\s+/gu,' ').trim().slice(0,max+1):'';}
  function required(s,label,max=180){const v=str(s,max);if(!v||v.length>max)fail(label+' is required ('+max+' characters maximum)');return v;}
  function code(value,label){const v=required(value,label,32).toUpperCase();if(!/^[A-Z0-9][A-Z0-9-]{1,31}$/.test(v))fail(label+' must use 2–32 letters, numbers or hyphens');return v;}
  function id(value,label){if(typeof value!=='string'||!uuid.test(value))fail(label+' must have a verified UUID');return value.toLowerCase();}
  function date(s,label){if(typeof s!=='string'||!isoDate.test(s)||new Date(s+'T00:00:00Z').toISOString().slice(0,10)!==s)fail(label+' requires YYYY-MM-DD');return s;}
  function choice(s,options,label){if(!options.includes(s))fail(label+' is not supported');return s;}
  function headcount(n){if(!Number.isSafeInteger(n)||n<1||n>100000)fail('Requested quantity must be an integer from 1 to 100000');return n;}
  function role(actor){const r=actor?.role;if(!roles.has(r))fail('Verified staff role required');return r;}
  function canRead(actor,clientId){
    const r=role(actor),scopes=actor?.clientScopes;
    if(scopes===null)return true;
    if(!Array.isArray(scopes))return false;
    return scopes.includes(clientId);
  }
  function canEdit(actor,clientId){
    const r=role(actor);
    return r!=='viewer'&&canRead(actor,clientId);
  }
  function requireEditor(actor,clientId){
    if(!canEdit(actor,clientId))fail('No authorization to edit this client');
  }
  function requireAdmin(actor){
    if(!['admin','super_admin'].includes(role(actor))||actor.clientScopes!==null)
      fail('Only a verified unrestricted administrator may approve identity or requisitions');
  }
  function client(input,actor){
    requireAdmin(actor);
    const legalName=required(input?.legalName,'Legal client name');
    const clientCode=code(input?.clientCode,'Client code');
    const evidenceRef=required(input?.evidenceRef,'Legal-client verification evidence',250);
    return Object.freeze({clientCode,legalName,status:choice(input?.status||'active',['active','inactive'],'Client status'),evidenceRef});
  }
  function alias(input,actor){
    requireAdmin(actor);
    const source=choice(input?.source,['case','visa','manual'],'Alias source');
    const legacyLabel=required(input?.legacyLabel,'Source client label');
    const normalizedLabel=legacyLabel.toLocaleLowerCase('en');
    const reviewStatus=choice(input?.reviewStatus||'pending',['pending','approved','rejected','conflict'],'Alias review status');
    let clientId=null,evidenceRef=null;
    if(reviewStatus==='approved'){
      clientId=id(input?.clientId,'Approved client');
      evidenceRef=required(input?.evidenceRef,'Review evidence reference',250);
    }
    return Object.freeze({source,legacyLabel,normalizedLabel,reviewStatus,clientId,evidenceRef});
  }
  function confirmAliasNoConflict(existing,candidate){
    if(candidate.reviewStatus!=='approved')return true;
    for(const a of existing||[]){
      if(a.reviewStatus==='approved'&&a.source===candidate.source&&
          str(a.normalizedLabel).toLocaleLowerCase('en')===candidate.normalizedLabel&&
          a.clientId!==candidate.clientId)fail('Conflicting approved client aliases require manual review');
    }
    return true;
  }
  function workUnit(input,clients,units,actor){
    const clientId=id(input?.clientId,'Client');requireEditor(actor,clientId);
    if(!(clients||[]).some(c=>c.id===clientId&&c.status==='active'))fail('A verified active client must exist first');
    const parentId=input?.parentId?id(input.parentId,'Parent work unit'):null;
    if(parentId&&!units.some(u=>u.id===parentId&&u.clientId===clientId))fail('Project/branch/site parent must belong to the same client');
    return Object.freeze({
      clientId,parentId,unitCode:code(input?.unitCode,'Work unit code'),
      kind:choice(input?.kind,['branch','project','site'],'Work unit kind'),
      displayName:required(input?.displayName,'Work unit name')
    });
  }
  function clientContact(input,actor){
    const clientId=id(input?.clientId,'Client');requireEditor(actor,clientId);
    const name=required(input?.name,'Contact name');
    const jobTitle=str(input?.jobTitle,120);
    const email=str(input?.email,240);
    const phone=str(input?.phone,60);
    if(!email&&!phone)fail('At least one contact method is required');
    if(email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))fail('Invalid contact email');
    if(phone&&!/^\+?[0-9() .\-]{6,60}$/.test(phone))fail('Invalid contact phone');
    return Object.freeze({clientId,name,jobTitle,email,phone,status:choice(input?.status||'active',['active','inactive'],'Contact status')});
  }
  function request(input,clients,workUnits,actor){
    const clientId=id(input?.clientId,'Client');requireEditor(actor,clientId);
    if(!(clients||[]).some(c=>c.id===clientId&&c.status==='active'))fail('A verified active client must exist first');
    const workUnitId=input?.workUnitId?id(input.workUnitId,'Work unit'):null;
    if(workUnitId&&!(workUnits||[]).some(u=>u.id===workUnitId&&u.clientId===clientId))fail('Work unit is not owned by this client');
    const requestNumber=code(input?.requestNumber,'Manpower request reference');
    const requestedOn=date(input?.requestedOn,'Requested date');
    return Object.freeze({requestNumber,clientId,workUnitId,requestedOn,status:'draft'});
  }
  function requestLine(input,requests,actor){
    const requestId=id(input?.requestId,'Manpower request');
    const r=(requests||[]).find(r=>r.id===requestId);
    if(!r)fail('Manpower request does not exist');
    requireEditor(actor,r.clientId);
    if(r.status!=='draft')fail('Only draft manpower requests can have lines added');
    const positionTitle=required(input?.positionTitle,'Position');
    const nationalityRequirement=str(input?.nationalityRequirement,100)||null;
    return Object.freeze({requestId,positionTitle,nationalityRequirement,quantity:headcount(input?.quantity)});
  }
  function agency(input,actor){
    requireEditor(actor,null);
    return Object.freeze({
      agencyCode:code(input?.agencyCode,'Agency code'),
      legalName:required(input?.legalName,'Agency name'),
      country:required(input?.country,'Agency country',100),
      status:choice(input?.status||'active',['active','inactive'],'Agency status')
    });
  }
  function changeRequestStatus(req,next,actor,opts={}){
    if(!req||!req.clientId)fail('A verified request must be selected');
    if(!statuses[req.status]?.includes(next))fail('Invalid request status transition');
    if(next==='approved'||next==='fulfilled')requireAdmin(actor);
    else requireEditor(actor,req.clientId);
    if(next==='submitted'&&(!Array.isArray(opts.lines)||!opts.lines.some(l=>l.requestId===req.id)))fail('Request needs at least one position before submission');
    if(next==='approved'&&!required(opts?.evidenceRef,'Approval evidence reference',250))fail('Approval evidence required');
    if(next==='fulfilled'){
      if(!Array.isArray(opts?.lines)||!opts.lines.length)fail('Request line totals required');
      const quantity=opts.lines.filter(x=>x.requestId===req.id).reduce((sum,x)=>sum+headcount(x.quantity),0);
      if(!Number.isSafeInteger(opts.verifiedActiveAssignments)||opts.verifiedActiveAssignments<quantity)
        fail('Fulfillment requires verified active assignment episodes, not recruitment dates');
    }
    return Object.freeze({requestId:req.id,from:req.status,to:next,
      evidenceRef:(next==='approved'||next==='fulfilled')?required(opts.evidenceRef,'Evidence reference',250):str(opts.evidenceRef,250)||null});
  }
  function sourcing(input,requests,lines,agencies,actor){
    const requestLineId=id(input?.requestLineId,'Request line');
    const line=(lines||[]).find(l=>l.id===requestLineId);
    const req=(requests||[]).find(r=>r.id===line?.requestId);
    if(!req||!line)fail('Source must use an existing request line');
    requireEditor(actor,req.clientId);
    const agencyId=input?.agencyId?id(input.agencyId,'Agency'):null;
    if(agencyId&&!(agencies||[]).some(a=>a.id===agencyId&&a.status==='active'))fail('Agency must be active');
    const caseRowNo=input?.caseRowNo??null;
    if(caseRowNo!==null&&(!Number.isSafeInteger(caseRowNo)||caseRowNo<1))fail('Candidate process requires a verified row identifier');
    if(caseRowNo!==null&&!input?.approvedClientMappingEvidence)fail('Case sourcing link requires approved client mapping evidence');
    return Object.freeze({
      requestLineId,agencyId,caseRowNo,
      status:choice(input?.status||'proposed',['proposed','verified','rejected'],'Sourcing status'),
      mappingEvidenceRef:caseRowNo!==null?required(input.approvedClientMappingEvidence,'Client mapping evidence',250):null
    });
  }
  function interview(input,requests,lines,actor){
    const requestLineId=id(input?.requestLineId,'Request line');
    const line=(lines||[]).find(l=>l.id===requestLineId);
    const req=(requests||[]).find(r=>r.id===line?.requestId);
    if(!req)fail('Interview requires a valid requisition');
    requireEditor(actor,req.clientId);
    const caseRowNo=input?.caseRowNo;
    if(!Number.isSafeInteger(caseRowNo)||caseRowNo<1)fail('Interview needs an identified recruitment process');
    if(!input?.approvedClientMappingEvidence)fail('Interview needs reviewed client/process mapping');
    const startsAt=input?.startsAt;
    if(typeof startsAt!=='string'||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.test(startsAt)||!Number.isFinite(Date.parse(startsAt)))
      fail('Interview time must include a timezone');
    const durationMinutes=input?.durationMinutes;
    if(!Number.isInteger(durationMinutes)||durationMinutes<10||durationMinutes>240)fail('Interview duration must be between 10 and 240 minutes');
    return Object.freeze({requestLineId,caseRowNo,startsAt:new Date(startsAt).toISOString(),durationMinutes,
      status:choice(input?.status||'scheduled',['scheduled','completed','cancelled','no_show'],'Interview status'),
      mappingEvidenceRef:required(input.approvedClientMappingEvidence,'Client mapping evidence',250)});
  }
  function interviewOutcome(input,interviews,sourcingEvents,lines,requests,actor){
    const interviewId=id(input?.interviewId,'Interview');
    const event=(interviews||[]).find(x=>x.id===interviewId);
    if(!event||event.status!=='scheduled')fail('Only scheduled interviews can receive a decision');
    const src=(sourcingEvents||[]).find(x=>x.id===event.sourcingEventId);
    const line=(lines||[]).find(x=>x.id===src?.requestLineId);
    const request=(requests||[]).find(x=>x.id===line?.requestId);
    if(!request)fail('Interview needs a verified existing requisition');
    requireEditor(actor,request.clientId);
    return Object.freeze({
      interviewId,
      to:choice(input?.to,['completed','cancelled','no_show'],'Interview outcome'),
      evidenceRef:required(input?.evidenceRef,'Interview decision evidence reference',250)
    });
  }
  function aggregateRequests(requests,lines){
    const map=new Map();
    for(const r of requests||[])map.set(r.id,{requestId:r.id,clientId:r.clientId,status:r.status,requested:0,verifiedSupplied:null});
    for(const l of lines||[]){
      if(!map.has(l.requestId))fail('Orphan request line');
      map.get(l.requestId).requested+=headcount(l.quantity);
    }
    return [...map.values()];
  }
  return Object.freeze({
    keyOf:s=>str(s,1000).toLocaleLowerCase('en'),
    client,alias,confirmAliasNoConflict,workUnit,clientContact,request,requestLine,agency,
    changeRequestStatus,sourcing,interview,interviewOutcome,aggregateRequests,
    canRead,canEdit,requireAdmin
  });
});
