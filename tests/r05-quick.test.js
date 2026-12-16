const test=require('node:test'),assert=require('node:assert/strict');
const Q=require('../public/js/client-quick-core.js');
function db(){return {recruitmentCases:[{id:'RC-1',client:'A',name:'One',passport:'SAMPLEPASS001',tasheerStatus:'Ongoing'},{id:'RC-2',client:'A',name:'Two',passport:'SAMPLEPASS003'},{id:'RC-3',client:'B',passport:'SAMPLEPASS004'}],visaRecords:[]};}
test('TSV Excel paste binds independent candidate cells by exact passport',()=>{
 const rows=Q.parseDelimited('Passport Number\tTasheer\tMedical Fit Date\nSAMPLEPASS001\tCompleted\t2026-12-15\nSAMPLEPASS003\tPending\t');
 const d=db(),plan=Q.preview(d,'A',rows);
 assert.equal(plan.selectedCount,2);assert.equal(plan.changedCount,2);assert.equal(plan.changes.length,3);
 assert.equal(plan.changes.filter(x=>x.id==='RC-1').length,2);
});
test('CSV quotes and deliberate clearing vs blank preserved',()=>{
 const rows=Q.parseDelimited('Passport,Agency / Office,Tasheer\nSAMPLEPASS001,"Agency, Alpha",\nSAMPLEPASS003,[CLEAR],Completed');
 assert.equal(rows[1][1],'Agency, Alpha');
 const plan=Q.preview(db(),'A',rows);
 assert.equal(plan.changes.length,2);
 assert.equal(plan.changes.filter(x=>x.field==='tasheerStatus').length,1);
});
test('Excel columns Medical Date and Medical Status update only selected applicant values',()=>{
 const rows=Q.parseDelimited('Passport Number\tMedical Date\tMedical Status\tDeployment Date\nSAMPLEPASS001\t2026-12-01\tCompleted\t2026-12-25\nSAMPLEPASS003\t\tUnfit\t');
 const d=db(),plan=Q.preview(d,'A',rows);
 assert.equal(plan.selectedCount,2);
 assert.equal(plan.changes.length,4);
 assert.deepEqual(plan.changes.filter(x=>x.field==='medicalStatus').map(x=>x.after),['Completed','Unfit']);
 assert.deepEqual(plan.changes.filter(x=>x.field==='dateMedicalOutset').map(x=>x.after),['2026-12-01']);
 assert.deepEqual(plan.changes.filter(x=>x.field==='confirmedFlightDate').map(x=>x.after),['2026-12-25']);
 assert.throws(()=>Q.preview(d,'A',Q.parseDelimited('Passport Number,Medical Status\nSAMPLEPASS001,Passed')),/Medical Status/);
});
test('invalid headers, cross-client rows and duplicates reject whole import',()=>{
 const d=db();
 assert.throws(()=>Q.preview(d,'A',Q.parseDelimited('Passport,Unknown\nSAMPLEPASS001,Yes')),/Unrecognized/);
 assert.throws(()=>Q.preview(d,'A',Q.parseDelimited('Passport,Tasheer\nSAMPLEPASS004,Completed')),/not found/);
 assert.throws(()=>Q.preview(d,'A',Q.parseDelimited('Passport,Tasheer\nSAMPLEPASS001,Completed\nSAMPLEPASS001,Ongoing')),/Duplicate/);
 assert.throws(()=>Q.preview(d,'A',Q.parseDelimited('Passport,Medical Fit Date\nSAMPLEPASS001,2026-02-30')),/valid/);
});
