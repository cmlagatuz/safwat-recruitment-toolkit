'use strict';
const assert=require('node:assert/strict'),{randomUUID}=require('node:crypto');
(async()=>{
 const db=await require('./setup.cjs')(),actor='11111111-1111-4111-8111-111111111111';
 const run=async(sql,args=[])=>(await db.query(sql,args)).rows[0]?.p;
 const save=req=>run('select safwat_save_changes($1) p',[req]);
 const req=(...changes)=>({actor,token:randomUUID(),changes});
 const visa=(n,patch,before={notes:null})=>({rowNo:n,id:'VR-'+n,kind:'visa',client:n%2?'DEMO CLIENT':'OTHER CLIENT',patch,before});
 const change=req(visa(1,{notes:'=test'}));
 const denied={code:'42501'},conflict={code:'P4090'};
 await db.exec('set role anon');
 await assert.rejects(save(change),denied);
 await db.exec('set role authenticated');
 await assert.rejects(save({...change,actor:randomUUID()}),denied);
 await db.exec("reset role;update staff_profiles set client_scopes='{DEMO}';set role authenticated");
 await assert.rejects(save(change),denied);
 await db.exec("reset role;update staff_profiles set client_scopes=null;set role authenticated");
 const result=await save(change);
 assert.equal(result.version,43);assert.deepEqual(await save(change),result);
 await assert.rejects(save({...change,changes:[visa(1,{notes:'other'})]}),{code:'22023'});
 await save(req(visa(1,{gender:'FEMALE'},{gender:null})));
 await assert.rejects(save(req(visa(2,{notes:'atomic'}),visa(1,{notes:'stale'}))),conflict);
 await assert.rejects(save(req(visa(1,{id:'new'},{id:'VR-1'}))),{code:'22023'});
 await assert.rejects(save(req(visa(1,{client:'OTHER CLIENT'},{client:'DEMO CLIENT'}))),{code:'23514'});
 const add=req({kind:'case',create:true,before:{},patch:{client:'DEMO CLIENT',name:'Synthetic',stage:'DEPLOYED'}});
 assert.deepEqual(await save(add),await save(add));
 await db.exec('reset role');
 assert.equal(await run("select data->>'notes' p from visa_records where row_no=2"),null);
 assert.equal(await run("select count(*)::int p from recruitment_cases"),2204);
 const p=await run("select safwat_export_page($1) p",[{section:'visa',columns:['id','notes','gender']}]);
 assert.equal(p.count,50);assert.match(p.csv,/^"VR-1","'=test","FEMALE"/);
 await assert.rejects(run('select safwat_export_page($1) p',[{section:'visa',columns:['id'],version:42}]),conflict);
 await db.exec("update visa_records set data=data-'linkedRecruitmentCaseId' where row_no>2203");
 const reviewed=await run('select safwat_change_review($1) p',[req(visa(1,{notes:'mine'}))]);
 assert.deepEqual(reviewed,[{notes:'=test'}]);
 for(const section of ['home','handover','data-quality','tracker','blocks','operations']){
   const summary=await run('select safwat_export_page($1) p',[{section,project:'DEMO CLIENT',columns:['cl','deployed','name']}]);
   assert.ok(summary.count>0&&summary.count<=50);
 }
 const batch=Array.from({length:50},(_,i)=>visa(2301+i*2,{client:'OTHER CLIENT'},{client:'DEMO CLIENT'}));
 assert.equal((await save(req(...batch))).changed,50);
 await save(req(visa(1,{client:'OTHER CLIENT'},{client:'DEMO CLIENT'}),
  {kind:'case',id:'RC-000001',rowNo:1,client:'DEMO CLIENT',createdAt:'2026-05-01',before:{client:'DEMO CLIENT'},patch:{client:'OTHER CLIENT'}}));
 assert.equal(await run('select client p from recruitment_cases where row_no=1'),'OTHER CLIENT');
 assert.equal(await run('select client p from visa_records where row_no=1'),'OTHER CLIENT');
 await db.close();
 console.log('Record changes passed: authorization, disjoint fields, duplicate delivery, conflicts, rollback, linked and bulk transfers, CSV and stale exports.');
})().catch(e=>{console.error(e.message,e.where,e.stack,e.actual?.message,e.actual?.where);process.exitCode=1;});
