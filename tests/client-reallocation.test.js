'use strict';
const assert=require('node:assert/strict');
const core=require('../public/js/client-reallocation-core.js');
function make(){
 const cases=Array.from({length:100},(_,i)=>({id:'RC-'+String(i+1).padStart(6,'0'),client:'SOURCE',name:'Synthetic case '+i,stage:'PENDING'}));
 const visas=Array.from({length:100},(_,i)=>({id:'VR-'+String(i+1).padStart(6,'0'),client:'SOURCE',statusVisa:'UNUSED'}));
 cases.push({id:'RC-DEST',client:'TARGET'});
 visas.push({id:'VR-DEST',client:'TARGET'});
 return {version:21,data:{recruitmentCases:cases,visaRecords:visas}};
}
const v=make();
const vSelection=v.data.visaRecords.slice(0,100).map(x=>({kind:'visa',id:x.id}));
const cSelection=v.data.recruitmentCases.slice(0,100).map((x,i)=>({kind:'case',id:x.id,originalIndex:i}));
const visa=core.buildPlan(v,vSelection,'TARGET');
assert.equal(visa.visaCount,100);assert.equal(visa.caseCount,0);assert.equal(visa.records.length,100);
assert.equal(visa.records[0].rowNo,1);assert.equal(visa.records[99].rowNo,100);
assert.equal(visa.records[99].fromClient,'SOURCE');
assert.equal(visa.version,21);
const candidate=core.buildPlan(v,cSelection,'TARGET');
assert.equal(candidate.caseCount,100);assert.equal(candidate.visaCount,0);
assert.equal(candidate.records[99].rowNo,100);
assert.equal(v.data.visaRecords[0].client,'SOURCE');
assert.equal(v.data.recruitmentCases[0].client,'SOURCE');
assert.throws(()=>core.buildPlan(v,cSelection,'WRONG'),/existing exact Client/);
assert.throws(()=>core.buildPlan(v,[{kind:'case',id:'RC-000001',originalIndex:45}],'TARGET'),/changed row position/);
assert.throws(()=>core.buildPlan(v,[{kind:'case',id:'RC-DEST'}],'TARGET'),/already belongs/);
assert.throws(()=>core.buildPlan(v,[{kind:'case',id:'MISSING'}],'TARGET'),/missing or ambiguous/);
const linked=make();
linked.data.recruitmentCases[0].linkedVisaId='VR-000001';
linked.data.visaRecords[0].linkedRecruitmentCaseId='RC-000001';
const auto=core.buildPlan(linked,[{kind:'visa',id:'VR-000001'}],'TARGET');
assert.equal(auto.linkedAutoIncluded,1);assert.equal(auto.caseCount,1);assert.equal(auto.visaCount,1);
assert.equal(auto.records.length,2);
linked.data.recruitmentCases[0].stage='DEPLOYED';
assert.throws(()=>core.buildPlan(linked,[{kind:'visa',id:'VR-000001'}],'TARGET'),/reviewed assignment transfer/);
linked.data.recruitmentCases[0].stage='PENDING';linked.data.recruitmentCases[0].client='ANOTHER';
assert.throws(()=>core.buildPlan(linked,[{kind:'visa',id:'VR-000001'}],'TARGET'),/Historical cross-client link/);
linked.data.recruitmentCases[0].client='SOURCE';
linked.data.visaRecords[0].id='VR-DEST'; // duplicate and wrong legacy reference
assert.throws(()=>core.buildPlan(linked,[{kind:'case',id:'RC-000001'}],'TARGET'),/missing or ambiguous/);
const unassigned=make();
for(const item of unassigned.data.visaRecords.slice(0,50))delete item.client;
const blankBatch=core.buildPlan(unassigned,
 unassigned.data.visaRecords.slice(0,50).map(x=>({kind:'visa',id:x.id})),'TARGET');
assert.equal(blankBatch.visaCount,50);
assert.equal(blankBatch.caseCount,0);
assert.ok(blankBatch.records.every(x=>x.fromClient===''),
 'missing old Client is a valid unassigned allocation, not a blocker');
const linkedUnassigned=make();
linkedUnassigned.data.visaRecords[0].client=null;
linkedUnassigned.data.recruitmentCases[0].client='';
linkedUnassigned.data.visaRecords[0].linkedRecruitmentCaseId='RC-000001';
linkedUnassigned.data.recruitmentCases[0].linkedVisaId='VR-000001';
const blankLink=core.buildPlan(linkedUnassigned,[{kind:'visa',id:'VR-000001'}],'TARGET');
assert.equal(blankLink.records.length,2);
assert.ok(blankLink.records.every(x=>x.fromClient===''));

console.log('100 visa + 100 recruitment Client correction planner PASS: exact positions, linked auto-pairing, deployed/cross-client denial, no local mutations.');
