'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const p=require('../public/js/hrms-phase3-core.js');
const A={role:'admin',clientScopes:null};
const E={role:'editor',clientScopes:null};
const V={role:'viewer',clientScopes:null};
const X={role:'editor',clientScopes:['00000000-0000-4000-8000-000000000101']};
const a='00000000-0000-4000-8000-000000000101';
const b='00000000-0000-4000-8000-000000000102';
const unit='00000000-0000-4000-8000-000000000201';
const req='00000000-0000-4000-8000-000000000301';
const line='00000000-0000-4000-8000-000000000302';
const agencyId='00000000-0000-4000-8000-000000000303';
const clients=[{id:a,status:'active'},{id:b,status:'active'}];
const units=[{id:unit,clientId:a}];
const requests=[{id:req,clientId:a,status:'draft'}];
const lines=[{id:line,requestId:req,quantity:5}];
test('no legacy client label silently creates canonical legal client',()=>{
 assert.throws(()=>p.client({clientCode:'DEMO',legalName:'Demo'},A),/evidence/i);
 const c=p.client({clientCode:'DEMO-01',legalName:'  Example  Legal  Entity ',evidenceRef:'signed-client-approval'},A);
 assert.equal(c.legalName,'Example Legal Entity');
 assert.equal(c.clientCode,'DEMO-01');
 assert.throws(()=>p.client({clientCode:'DEMO-01',legalName:'Example',evidenceRef:'x'},E),/administrator/i);
 assert.throws(()=>p.client({clientCode:'A',legalName:'Example',evidenceRef:'x'},A),/code/i);
});
test('client aliases require administrator evidence and retain unresolved ambiguity',()=>{
 const pending=p.alias({source:'case',legacyLabel:'  Demo   Client '},A);
 assert.equal(pending.reviewStatus,'pending');
 assert.equal(pending.clientId,null);
 assert.equal(pending.normalizedLabel,'demo client');
 assert.throws(()=>p.alias({source:'case',legacyLabel:'DEMO CLIENT',reviewStatus:'approved',clientId:a},A),/evidence/i);
 const approved=p.alias({source:'case',legacyLabel:'DEMO CLIENT',reviewStatus:'approved',clientId:a,evidenceRef:'business-document-reference'},A);
 assert.equal(approved.clientId,a);
 assert.equal(p.confirmAliasNoConflict([approved],approved),true);
 assert.throws(()=>p.confirmAliasNoConflict([approved],{...approved,clientId:b}),/conflict/i);
 assert.throws(()=>p.alias({source:'visa',legacyLabel:'B',reviewStatus:'approved',clientId:b,evidenceRef:'x'},X),/administrator/i);
});
test('project/site directory checks exact client ownership and scoped roles',()=>{
 assert.deepEqual(p.workUnit({clientId:a,unitCode:'A-S1',kind:'site',displayName:'Site One',parentId:unit},clients,units,E),
  {clientId:a,parentId:unit,unitCode:'A-S1',kind:'site',displayName:'Site One'});
 assert.throws(()=>p.workUnit({clientId:b,unitCode:'B-S1',kind:'site',displayName:'Bad Parent',parentId:unit},clients,units,E),/same client/i);
 assert.throws(()=>p.workUnit({clientId:b,unitCode:'B-S1',kind:'site',displayName:'Site'},clients,[],X),/authorization/i);
 assert.throws(()=>p.workUnit({clientId:b,unitCode:'B-S1',kind:'site',displayName:'Site'},clients,[],V),/authorization/i);
});
test('client contact requires usable contact method, validates email and respects scopes',()=>{
 assert.equal(p.clientContact({clientId:a,name:'Demo Contact',email:'test@example.test'},E).clientId,a);
 assert.throws(()=>p.clientContact({clientId:a,name:'No Contact'},E),/contact method/i);
 assert.throws(()=>p.clientContact({clientId:a,name:'Bad',email:'not-an-address'},E),/email/i);
 assert.throws(()=>p.clientContact({clientId:b,name:'Demo',email:'test@example.test'},X),/authorization/i);
});
test('requests require approved client and same-client work unit; lines validate quantity',()=>{
 const draft=p.request({clientId:a,workUnitId:unit,requestNumber:'REQ-0001',requestedOn:'2026-12-21'},clients,units,E);
 assert.deepEqual(draft,{requestNumber:'REQ-0001',clientId:a,workUnitId:unit,requestedOn:'2026-12-21',status:'draft'});
 assert.throws(()=>p.request({clientId:b,workUnitId:unit,requestNumber:'REQ-0002',requestedOn:'2026-12-21'},clients,units,E),/not owned/i);
 assert.throws(()=>p.request({clientId:a,requestNumber:'REQ-0002',requestedOn:'2026-02-30'},clients,units,E),/YYYY-MM-DD/);
 assert.equal(p.requestLine({requestId:req,positionTitle:'Electrician',nationalityRequirement:'Filipino',quantity:4},requests,E).quantity,4);
 assert.throws(()=>p.requestLine({requestId:req,positionTitle:'Electrician',quantity:0},requests,E),/quantity/i);
 assert.throws(()=>p.requestLine({requestId:req,positionTitle:'Electrician',quantity:2.5},requests,E),/integer/i);
});
test('request transitions require evidence, approved staffing not inferred recruitment',()=>{
 const draft=requests[0],submitted={...draft,status:'submitted'},approved={...draft,status:'approved'};
 assert.equal(p.changeRequestStatus(draft,'submitted',E,{lines}).to,'submitted');
 assert.throws(()=>p.changeRequestStatus(draft,'submitted',E,{lines:[]}),/at least one position/i);
 assert.throws(()=>p.changeRequestStatus(submitted,'approved',E,{evidenceRef:'approved'}),/administrator/i);
 assert.throws(()=>p.changeRequestStatus(submitted,'approved',A,{}),/evidence/i);
 assert.equal(p.changeRequestStatus(submitted,'approved',A,{evidenceRef:'internal-approval'}).to,'approved');
 assert.throws(()=>p.changeRequestStatus(approved,'fulfilled',A,{lines,verifiedActiveAssignments:4,evidenceRef:'assignment-review'}),/verified active assignment/i);
 assert.equal(p.changeRequestStatus(approved,'fulfilled',A,{lines,verifiedActiveAssignments:5,evidenceRef:'assignment-review'}).to,'fulfilled');
 assert.throws(()=>p.changeRequestStatus(approved,'draft',A),/Invalid request/i);
 assert.throws(()=>p.changeRequestStatus(draft,'approved',A,{evidenceRef:'x'}),/Invalid request/i);
});
test('agencies do not infer performance; source link requires verified case and client evidence',()=>{
 const agent=p.agency({agencyCode:'PH-AG-1',legalName:'Example Agency',country:'Philippines'},E);
 assert.equal(agent.status,'active');
 assert.equal(Object.hasOwn(agent,'performance'),false);
 assert.throws(()=>p.agency({agencyCode:'PH-AG-1',legalName:'Example Agency',country:'Philippines'},X),/authorization/i);
 assert.throws(()=>p.sourcing({requestLineId:line,caseRowNo:7},requests,lines,[],E),/evidence/i);
 const source=p.sourcing({requestLineId:line,agencyId,caseRowNo:7,approvedClientMappingEvidence:'approved-alias-7'},requests,lines,[{id:agencyId,status:'active'}],E);
 assert.equal(source.caseRowNo,7);
 assert.equal(source.requestLineId,line);
 assert.throws(()=>p.sourcing({requestLineId:line,agencyId,caseRowNo:7,approvedClientMappingEvidence:'approved-alias-7'},requests,lines,[{id:agencyId,status:'inactive'}],E),/active/i);
});
test('interview schedule is timezone explicit and cannot be guessed from an applicant',()=>{
 const i=p.interview({requestLineId:line,caseRowNo:11,startsAt:'2027-01-05T11:00:00+03:00',durationMinutes:30,approvedClientMappingEvidence:'alias-review'},requests,lines,E);
 assert.equal(i.startsAt,'2027-01-05T08:00:00.000Z');
 assert.equal(i.status,'scheduled');
 assert.throws(()=>p.interview({requestLineId:line,caseRowNo:11,startsAt:'2027-01-05T11:00:00',durationMinutes:30,approvedClientMappingEvidence:'alias-review'},requests,lines,E),/timezone/i);
 assert.throws(()=>p.interview({requestLineId:line,caseRowNo:11,startsAt:'2027-01-05T11:00:00+03:00',durationMinutes:30},requests,lines,E),/reviewed/i);
 assert.throws(()=>p.interview({requestLineId:line,caseRowNo:11,startsAt:'2027-01-05T11:00:00+03:00',durationMinutes:0,approvedClientMappingEvidence:'alias-review'},requests,lines,E),/duration/i);
});
test('aggregates count requested vacancies only, never count candidates as employees',()=>{
 const totals=p.aggregateRequests([{id:req,clientId:a,status:'submitted'}],[{requestId:req,quantity:2},{requestId:req,quantity:3}]);
 assert.deepEqual(totals,[{requestId:req,clientId:a,status:'submitted',requested:5,verifiedSupplied:null}]);
 assert.throws(()=>p.aggregateRequests([],[{requestId:req,quantity:1}]),/Orphan/i);
});

test('interview outcome is one-way, evidence-backed and scoped to verified client',()=>{
 const interviewId='00000000-0000-4000-8000-000000000601';
 const sourcingId='00000000-0000-4000-8000-000000000602';
 const interview=[{id:interviewId,status:'scheduled',sourcingEventId:sourcingId}];
 const sourcing=[{id:sourcingId,requestLineId:line}];
 const out=p.interviewOutcome({interviewId,to:'completed',evidenceRef:'Reviewed interview note 1001'},
   interview,sourcing,lines,requests,E);
 assert.deepEqual(out,{interviewId,to:'completed',evidenceRef:'Reviewed interview note 1001'});
 assert.throws(()=>p.interviewOutcome({interviewId,to:'completed',evidenceRef:''},
   interview,sourcing,lines,requests,E),/evidence/i);
 assert.throws(()=>p.interviewOutcome({interviewId,to:'hired',evidenceRef:'Ref 1001'},
   interview,sourcing,lines,requests,E),/outcome/i);
 assert.throws(()=>p.interviewOutcome({interviewId,to:'no_show',evidenceRef:'Ref 1001'},
   [{...interview[0],status:'completed'}],sourcing,lines,requests,E),/scheduled/i);
 assert.throws(()=>p.interviewOutcome({interviewId,to:'cancelled',evidenceRef:'Ref 1001'},
   interview,sourcing,lines,requests,V),/authorization/i);
 assert.throws(()=>p.interviewOutcome({interviewId,to:'cancelled',evidenceRef:'Ref 1001'},
   interview,sourcing,lines,requests,{role:'editor',clientScopes:[b]}),/authorization/i);
});
