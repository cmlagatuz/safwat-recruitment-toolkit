'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const planner=require('../public/js/safwat-delta-planner.js');
const id='6b6f6257-603f-49d1-bb4b-c3c998862d85';
const C={id:'RC-001',client:'SYNTHETIC',createdAt:'2026-12-17',name:'DEMO ONE',candidateProfileId:id};
const V={id:'VR-001',client:'SYNTHETIC',createdAt:'2026-12-17',visaDocumentNumber:'DEMO-VISA-ONE'};
const T={recruitmentCases:[C],visaRecords:[V],campaigns:[],ceoCases:[],customStages:[],meta:{audit:[],schemaVersion:3}};
const source=()=>({version:3,data:{...JSON.parse(JSON.stringify(T)),recruitmentCases:[{id:C.id,client:C.client,createdAt:C.createdAt,name:C.name},{id:'RC-002',client:'SYNTHETIC',createdAt:'2026-12-18',name:'DEMO TWO'}],visaRecords:[{...V,visaDocumentNumber:'DEMO-VISA-TWO'}],meta:{audit:[{id:'legacy-only'}]}}});
const target=()=>({version:1,data:JSON.parse(JSON.stringify(T))});
test('one appended process and one visa edit preserve existing permanent Candidate ID and metadata',()=>{
 const plan=planner.prepare(source(),target());
 assert.deepEqual(plan.counts,{newCases:1,updatedCases:0,newVisas:0,updatedVisas:1});
 assert.equal(plan.targetVersion,1);assert.equal(plan.sourceVersion,3);
 assert.equal(plan.merged.recruitmentCases[0].candidateProfileId,id);
 assert.equal(plan.merged.recruitmentCases[1].candidateProfileId,undefined);
 assert.equal(plan.merged.visaRecords[0].visaDocumentNumber,'DEMO-VISA-TWO');
 assert.equal(plan.merged.meta.schemaVersion,3);
 assert.equal(plan.merged.meta.audit.filter(x=>x.id==='legacy-only').length,0);
 assert.equal(plan.merged.meta.audit.length,1);
 assert.equal(T.recruitmentCases.length,1,'planning must not mutate source baseline');
});
test('planner is read only when legacy rows equal target (except normalized identity)',()=>{
 const s=source();s.data.recruitmentCases.splice(1);
 s.data.visaRecords[0]=V;
 const p=planner.prepare(s,target());assert.equal(p.touched,0);
});
test('reject changing an existing process identity or Candidate ID, or deleting history',()=>{
 let s=source();s.data.recruitmentCases[0].client='DIFFERENT';
 assert.throws(()=>planner.prepare(s,target()),/changed its client/);
 s=source();s.data.recruitmentCases[0].candidateProfileId='00000000-0000-4000-8000-000000000001';
 assert.throws(()=>planner.prepare(s,target()),/Candidate ID mismatch/);
 s=source();s.data.recruitmentCases=[];
 assert.throws(()=>planner.prepare(s,target()),/missing existing records/);
});
test('reject unexpected non-case sections, changed visa identity, too many diffs',()=>{
 let s=source();s.data.campaigns.push({id:'NEW CAMPAIGN'});
 assert.throws(()=>planner.prepare(s,target()),/campaigns changed/);
 s=source();s.data.visaRecords[0].id='WRONG';
 assert.throws(()=>planner.prepare(s,target()),/changed its id/);
 s=source();for(let i=3;i<19;i++)s.data.recruitmentCases.push({id:'RC-'+i,client:'SYNTHETIC',createdAt:'2026-12-18'});
 assert.throws(()=>planner.prepare(s,target()),/Too many source changes/);
});
test('private Supabase PDF paths cannot be overwritten by a legacy source row',()=>{
 const t=target();t.data.visaRecords[0].visaCopyStoragePath='visas/VR-001/private.pdf';
 let p=planner.prepare(source(),t);
 assert.equal(p.merged.visaRecords[0].visaCopyStoragePath,'visas/VR-001/private.pdf');
 const s=source();s.data.visaRecords[0].visaCopyStoragePath='visas/VR-001/evil.pdf';
 assert.throws(()=>planner.prepare(s,t),/private visa PDF reference/);
});
test('standalone page requires dual authenticated administrator and no raw export/logging',()=>{
 const html=fs.readFileSync('public/supabase-reconcile.html','utf8');
 assert.match(html,/ADMIN_EMAIL='c\.lagatuz@safwahr\.com'/);
 assert.match(html,/sourceRecord\.role!=='admin'/);
 assert.match(html,/sbProfile\.role!=='super_admin'/);
 assert.match(html,/supabase\.saveWorkspace|SafwatSupabase\.saveWorkspace/);
 assert.match(html,/sourceNow!==prior\.sourceVersion/);
 assert.match(html,/sourceAfter===prior\.sourceVersion/);
 assert.doesNotMatch(html,/console\.log\(|console\.info\(|FileSaver|download\(|localStorage\.setItem\(/);
});
