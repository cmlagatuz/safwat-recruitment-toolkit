'use strict';
const assert=require('node:assert/strict');
(async()=>{
 const db=await require('./setup.cjs')(),actor='11111111-1111-4111-8111-111111111111';
 const run=async(sql,args=[])=>(await db.query(sql,args)).rows[0]?.p;
 const call=(action,args={})=>run('select safwat_staff_tool($1) p',[{actor,action,...args}]);
 for(const section of ['agencies','cr','stages','deployments','leaderboard']){
   const report=await run('select safwat_analysis_page($1) p',[{section}]);
   assert.ok(report.rows.length<=50);assert.equal(report.rows.reduce((s,r)=>s+r.total,0),section==='cr'?2671:2203);
 }
 const denied={code:'42501'};
 await db.exec('set role anon');
 await assert.rejects(call('snapshot'),denied);
 await db.exec("reset role;update staff_profiles set role='editor';set role authenticated");
 await assert.rejects(call('snapshot'),denied);
 await assert.rejects(call('archives'),denied);
 const pair={client:'DEMO CLIENT',visaId:'VR-1',caseId:'RC-000001',visaRow:1,caseRow:1,caseCreated:'2026-05-01'};
 await assert.rejects(call('unlink',{...pair,caseRow:2}),{code:'P4090'});
 await call('unlink',pair);
 await call('link',pair);
 const path='visas/VR-1/visa-synthetic.pdf';
 await assert.rejects(call('attach',{...pair,path}),{code:'P4090'});
 await db.exec(`reset role;insert into storage.objects values('visa-pdfs','${path}',auth.uid()::text,'{"size":150,"mimetype":"application/pdf"}');set role authenticated`);
 await call('attach',{...pair,path});
 await db.exec("reset role;update staff_profiles set role='admin';set role authenticated");
 await assert.rejects(call('snapshot',{actor:'22222222-2222-4222-8222-222222222222'}),denied);
 const a=await call('snapshot');assert.deepEqual(a,await call('snapshot'));
 const archives=await call('archives');assert.equal(archives.length,1);
 assert.equal(archives[0].files,1);assert.equal(archives[0].events,3);
 assert.equal((await call('audit')).total,3);
 let result='',offset=0;
 do{
   const r=await call('download',{id:a.id,offset});
   assert.ok(r.chunk.length<=131072);result+=r.chunk;
   if(r.done)break;
   assert.ok(r.next>offset);offset=r.next;
 }while(true);
 const snapshot=JSON.parse(result);
 assert.equal(snapshot.visaRecords.length,2671);
 assert.equal(snapshot.recruitmentCases.length,2203);
 assert.equal(snapshot.meta.audit.length,3);assert.deepEqual(snapshot.hrms,{clients:[]});
 assert.equal(snapshot.visaRecords[0].visaCopyStoragePath,path);
 await db.exec("reset role;update staff_profiles set client_scopes='{DEMO}';set role authenticated");
 await assert.rejects(call('download',{id:a.id}),denied);
 await db.close();console.log('PASS staff-only server archives, links, attachments, history, scoped and anonymous denial');
})().catch(e=>{console.error(e.message,e.where,e.stack,e.actual?.message,e.actual?.where);process.exitCode=1;});
