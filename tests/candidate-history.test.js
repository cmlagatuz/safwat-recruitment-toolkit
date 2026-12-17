'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const history=require('../public/js/candidate-history-core.js');

const A='11111111-1111-4111-8111-111111111111';
const B='22222222-2222-4222-8222-222222222222';
function dataset(){
 const original={id:'RC-001',client:'ALPHA',name:'EXAMPLE PERSON',passport:'OLD-PASS',
   stage:'COMPLETED',createdAt:'2025-01-02T00:00:00Z',requestDate:'2025-01-01',
   linkedVisaId:'VR-OLD',candidateProfileId:A};
 const repeated={id:'RC-002',client:'ALPHA',name:'EXAMPLE PERSON',passport:'NEW-PASS',
   stage:'ONGOING',createdAt:'2026-12-17T00:00:00Z',requestDate:'2026-12-17',
   linkedVisaId:'VR-NEW',candidateProfileId:A};
 const sameNameDifferentPerson={id:'RC-003',client:'ALPHA',name:'EXAMPLE PERSON',
   passport:'NEW-PASS',candidateProfileId:B,stage:'ONGOING'};
 const samePersonForeign={id:'RC-004',client:'BETA',name:'EXAMPLE PERSON',
   passport:'NEW-PASS',candidateProfileId:A,stage:'PENDING'};
 const visaOld={id:'VR-OLD',client:'ALPHA',linkedRecruitmentCaseId:'RC-001'};
 const visaNew={id:'VR-NEW',client:'ALPHA',linkedRecruitmentCaseId:'RC-002'};
 const foreignVisa={id:'VR-NEW',client:'BETA',linkedRecruitmentCaseId:'RC-004'};
 return {original,repeated,sameNameDifferentPerson,samePersonForeign,
  db:{recruitmentCases:[original,repeated,sameNameDifferentPerson,samePersonForeign],
  visaRecords:[visaOld,visaNew,foreignVisa]}};
}
test('reprocessing keeps one Candidate ID and distinct case/visa history',()=>{
 const {db,repeated}=dataset();
 const result=history.history(db,repeated);
 assert.equal(result.available,true);
 assert.equal(result.processCount,2);
 assert.equal(result.previousCount,1);
 assert.equal(result.processes[0].caseId,'RC-002');
 assert.equal(result.processes[0].visa.id,'VR-NEW');
 assert.equal(result.processes[1].caseId,'RC-001');
 assert.equal(result.processes[1].visa.id,'VR-OLD');
});
test('name/passport duplicates never merge different Candidate IDs',()=>{
 const {db,sameNameDifferentPerson}=dataset();
 const result=history.history(db,sameNameDifferentPerson);
 assert.equal(result.processCount,1);
 assert.equal(result.previousCount,0);
});
test('foreign client history is hidden unless explicitly included in allowed clients',()=>{
 const {db,repeated}=dataset();
 const safe=history.history(db,repeated,{allowedClients:['ALPHA']});
 assert.equal(safe.processCount,2);
 assert.ok(safe.processes.every(p=>p.client==='ALPHA'));
 const expanded=history.history(db,repeated,{allowedClients:['ALPHA','BETA']});
 assert.equal(expanded.processCount,3);
 assert.throws(()=>history.history(db,repeated,{allowedClients:['BETA']}),/authorized client/);
});
test('only same-client explicitly reciprocal and unambiguous visa records resolve',()=>{
 const {db,original}=dataset();
 assert.equal(history.linkedVisa(original,db.visaRecords).id,'VR-OLD');
 const misleading={id:'VR-OLD',client:'ALPHA',linkedRecruitmentCaseId:'WRONG'};
 assert.equal(history.linkedVisa(original,[misleading]),null);
 assert.equal(history.linkedVisa(original,[db.visaRecords[0],db.visaRecords[0]]),null);
});
test('no persistent ID means no auto-match by passport or name',()=>{
 const {db}=dataset();
 const legacy={id:'RC-LEGACY',client:'ALPHA',name:'EXAMPLE PERSON',passport:'NEW-PASS'};
 db.recruitmentCases.push(legacy);
 const result=history.history(db,legacy);
 assert.equal(result.available,false);
 assert.equal(result.processCount,0);
 assert.equal(result.candidateProfileId,null);
});
test('selected case must be in the authorized in-memory database',()=>{
 const {db,original}=dataset();
 assert.throws(()=>history.history(db,{...original}),/existing authorized applicant/);
 assert.throws(()=>history.history({recruitmentCases:[]},original),/approved recruitment database/);
});
