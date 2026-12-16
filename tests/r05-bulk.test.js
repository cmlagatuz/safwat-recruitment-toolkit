const test=require('node:test');
const assert=require('node:assert/strict');
const C=require('../public/js/client-bulk-core.js');
function db(){return {recruitmentCases:[
  {id:'RC-1',name:'A',client:'Client A',passport:'SAMPLEPASS001',stage:'MEDICAL ON PROGRESS',policeClearanceStatus:'Pending',notes:'Keep',linkedVisaId:'VR-1'},
  {id:'RC-2',name:'B',client:'Client A',passport:'SAMPLEPASS002',policeClearanceStatus:'Processing'},
  {id:'RC-3',name:'C',client:'Client A',passport:'SAMPLEPASS003'},
  {id:'RC-4',name:'D',client:'Client B',passport:'SAMPLEPASS004'},
  {id:'RC-5',name:'E',client:'Client A',passport:'DUP111'},
  {id:'RC-6',name:'F',client:'Client A',passport:'dup111'}],
  visaRecords:[{id:'VR-1',client:'Client A',linkedRecruitmentCaseId:'RC-1',candidateVisaDate:null,statusVisa:'ALLOCATED'}]};}
test('paste Excel/Markdown passport column, dedupe, exact same-client match and ambiguous handling',()=>{
  const d=db(),s=C.findCandidates(d,'Client A','| SAMPLEPASS001 |\n| -------- |\n| samplepass002 |\n| SAMPLEPASS001 |\n| DUP111 |\n| SAMPLEPASS004 |\n| UNKNOWNPASS999 |');
  assert.deepEqual(s.matches.map(x=>x.id),['RC-1','RC-2']);
  assert.deepEqual(s.duplicates,['SAMPLEPASS001']);
  assert.deepEqual(s.ambiguous,[{passport:'DUP111',count:2}]);
  assert.deepEqual(s.missing,['SAMPLEPASS004','UNKNOWNPASS999']);
});
test('multi-field patch preserves untouched records and fields; rollback restores state',()=>{
  const d=db(),old=JSON.stringify(d);
  const plan=C.preview(d,'Client A',['RC-1','RC-2'],[{field:'policeClearanceStatus',mode:'set',value:'Completed'},{field:'dateMedicalResult',mode:'set',value:'2026-12-15'}]);
  assert.equal(plan.selectedCount,2);assert.equal(plan.changedCount,2);assert.equal(plan.changes.length,4);
  const rollback=C.apply(d,plan,'2026-12-15T12:00:00Z');
  assert.equal(d.recruitmentCases[0].policeClearanceStatus,'Completed');
  assert.equal(d.recruitmentCases[0].notes,'Keep');assert.equal(d.recruitmentCases[2].dateMedicalResult,undefined);
  rollback();assert.equal(JSON.stringify(d),old);
});
test('linked visa fields require same-client explicit unambiguous case relationship',()=>{
  const d=db();assert.throws(()=>C.preview(d,'Client A',['RC-2'],[{field:'visa.statusVisa',mode:'set',value:'USED'}]),/linked visa/);
  const plan=C.preview(d,'Client A',['RC-1'],[{field:'visa.statusVisa',mode:'set',value:'USED'},{field:'visa.candidateVisaDate',mode:'set',value:'2026-12-15'}]);
  C.apply(d,plan);assert.equal(d.visaRecords[0].statusVisa,'USED');assert.equal(d.visaRecords[0].candidateVisaDate,'2026-12-15');
});
test('rejects empty field selections, invalid dates, duplicates and other-client IDs',()=>{
  const d=db();
  assert.throws(()=>C.preview(d,'Client A',['RC-4'],[{field:'stage',mode:'set',value:'DEPLOYED'}]),/stale/);
  assert.throws(()=>C.preview(d,'Client A',['RC-1'],[{field:'dateMedicalResult',mode:'set',value:'2026-02-30'}]),/valid/);
  assert.throws(()=>C.preview(d,'Client A',['RC-1'],[{field:'agency',mode:'set',value:'A'},{field:'agency',mode:'clear'}]),/duplicate/);
  assert.throws(()=>C.preview(d,'Client A',['RC-1'],[]),/Choose/);
});
test('medical statuses are explicitly validated, case-normalized and safe to batch edit',()=>{
  const d=db(),plan=C.preview(d,'Client A',['RC-1','RC-2'],[
    {field:'medicalStatus',mode:'set',value:'reiterate'},
    {field:'dateMedicalOutset',mode:'set',value:'2026-12-01'}
  ]);
  assert.equal(plan.changedCount,2);
  assert.equal(plan.changes.length,4);
  const undo=C.apply(d,plan,'2026-12-16T12:00:00Z');
  assert.deepEqual(d.recruitmentCases.slice(0,2).map(r=>r.medicalStatus),['Reiterate','Reiterate']);
  assert.deepEqual(d.recruitmentCases.slice(0,2).map(r=>r.dateMedicalOutset),['2026-12-01','2026-12-01']);
  undo();assert.equal(d.recruitmentCases[0].medicalStatus,undefined);
  for(const wrong of ['Fit','Unfit for work','Reiterate / Completed']){
    assert.throws(()=>C.preview(d,'Client A',['RC-1'],
      [{field:'medicalStatus',mode:'set',value:wrong}]),/Medical Status/);
  }
  for(const allowed of C.MEDICAL_CHOICES)
    assert.doesNotThrow(()=>C.preview(d,'Client A',['RC-1'],
      [{field:'medicalStatus',mode:'set',value:allowed}]));
  assert.equal(C.FIELDS.some(x=>x.key==='medicalFitDate'),false,
    'duplicate Medical Fit Date is not an editable choice');
  assert.equal(C.FIELDS.find(x=>x.key==='dateMedicalResult').label,'Medical Result');
  assert.equal(C.FIELDS.find(x=>x.key==='dateMedicalOutset').label,'Medical Date');
  assert.equal(C.FIELDS.find(x=>x.key==='confirmedFlightDate').label,'Deployment Date');
});
test('selected missing value is cleared only through explicit clear mode',()=>{
  const d=db();const plan=C.preview(d,'Client A',['RC-1'],[{field:'policeClearanceStatus',mode:'clear'}]);
  C.apply(d,plan);assert.equal(d.recruitmentCases[0].policeClearanceStatus,'');
  assert.throws(()=>C.preview(d,'Client A',['RC-1'],[{field:'agency',mode:'set',value:''}]),/Enter/);
});
