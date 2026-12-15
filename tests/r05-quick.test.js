const test=require('node:test'),assert=require('node:assert/strict');
const Q=require('../public/js/client-quick-core.js');
function db(){return {recruitmentCases:[{id:'RC-1',client:'A',name:'One',passport:'X3134267',tasheerStatus:'Ongoing'},{id:'RC-2',client:'A',name:'Two',passport:'C4464032'},{id:'RC-3',client:'B',passport:'W7389881'}],visaRecords:[]};}
test('TSV Excel paste binds independent candidate cells by exact passport',()=>{
 const rows=Q.parseDelimited('Passport Number\tTasheer\tMedical Fit Date\nX3134267\tCompleted\t2026-12-15\nC4464032\tPending\t');
 const d=db(),plan=Q.preview(d,'A',rows);
 assert.equal(plan.selectedCount,2);assert.equal(plan.changedCount,2);assert.equal(plan.changes.length,3);
 assert.equal(plan.changes.filter(x=>x.id==='RC-1').length,2);
});
test('CSV quotes and deliberate clearing vs blank preserved',()=>{
 const rows=Q.parseDelimited('Passport,Agency / Office,Tasheer\nX3134267,"Agency, Alpha",\nC4464032,[CLEAR],Completed');
 assert.equal(rows[1][1],'Agency, Alpha');
 const plan=Q.preview(db(),'A',rows);
 assert.equal(plan.changes.length,3);
 assert.equal(plan.changes.filter(x=>x.field==='tasheerStatus').length,1);
});
test('invalid headers, cross-client rows and duplicates reject whole import',()=>{
 const d=db();
 assert.throws(()=>Q.preview(d,'A',Q.parseDelimited('Passport,Unknown\nX3134267,Yes')),/Unrecognized/);
 assert.throws(()=>Q.preview(d,'A',Q.parseDelimited('Passport,Tasheer\nW7389881,Completed')),/not found/);
 assert.throws(()=>Q.preview(d,'A',Q.parseDelimited('Passport,Tasheer\nX3134267,Completed\nX3134267,Ongoing')),/Duplicate/);
 assert.throws(()=>Q.preview(d,'A',Q.parseDelimited('Passport,Medical Fit Date\nX3134267,2026-02-30')),/valid/);
});
