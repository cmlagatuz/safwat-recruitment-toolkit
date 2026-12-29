'use strict';
const assert=require('node:assert/strict');
(async()=>{
 const db=await require('./setup.cjs')();
 const call=async(name,spec)=>(await db.query('select '+name+'($1) p',[spec])).rows[0].p;
 const report=spec=>call('safwat_report_page',spec);
 const hr=spec=>call('safwat_hr_catalog_page',spec);
 await db.exec(`
  create or replace function hrms_phase3_catalog() returns jsonb language sql as $$
    select jsonb_build_object('clients',jsonb_agg(jsonb_build_object('id',i,'legal_name','client '||i,'status','active','private','hidden') order by i))
    from generate_series(1,120)i $$;
  create function hrms_phase3_scoped_catalog(uuid) returns jsonb language sql as $$
    select '{"clients":[{"id":3,"legal_name":"client 3"}]}'::jsonb $$;
 `);
 assert.equal((await hr({})).clients[0].private,undefined);
 const h=await hr({tab:'clients',offset:50});
 assert.equal(h.rows.length,50);assert.equal(h.rows[0].id,51);assert.equal(h.total,120);
 assert.equal((await hr({tab:'clients',search:'client 119'})).total,1);
 const client='00000000-0000-4000-8000-000000000003';
 assert.equal((await hr({tab:'clients',client})).total,1);
 await assert.rejects(hr({tab:'aliases',client}),{code:'42501'});
 assert.equal((await report({section:'projects',size:1,offset:1})).rows[0].cl,'OTHER CLIENT');
 assert.equal((await report({section:'projects',search:'demo'})).total,1);
 assert.equal((await report({section:'pipeline',search:'CASE2203'})).rows[0].ordinal,2202);
 await db.exec(`update recruitment_cases set data=jsonb_set(data,'{id}','"RC-000001"') where row_no=2`);
 assert.equal((await report({section:'visa',size:1})).rows[0].linked,null);
 await db.exec(`
  grant usage on schema safwat_private to authenticated;
  grant select on recruitment_cases,visa_records,workspace_state to authenticated;
  alter table recruitment_cases enable row level security;
  alter table visa_records enable row level security;
  create policy cases on recruitment_cases for select using (client='DEMO CLIENT');
  create policy visas on visa_records for select using (client='DEMO CLIENT');
  create or replace function safwat_private.authorized(text,text) returns boolean language sql as $$
   select current_setting('test.approved',true)='yes' $$;
  set role anon;
 `);
 await assert.rejects(report({section:'home'}),{code:'42501'});
 await assert.rejects(hr({}),{code:'42501'});
 await db.exec('set role authenticated');
 await assert.rejects(report({section:'home'}),{code:'42501'});
 await db.exec("set test.approved='yes'");
 const home=await report({section:'home'});
 assert.equal(home.visas,1336);assert.equal(home.cases,1102);assert.ok(home.rows.length<=4);
 const page=await report({section:'visa',size:500,options:true});
 assert.equal(page.rows.length,50);assert.deepEqual(page.options.client,['DEMO CLIENT']);
 assert.equal((await report({section:'visa',offset:1300})).rows.length,36);
 assert.equal((await report({section:'pipeline',filters:{client:'OTHER CLIENT'}})).total,0);
 const t=await report({section:'tracker',project:'DEMO CLIENT',passports:'CASE45, CASE46'});
 assert.equal(t.total,1);assert.equal(t.rows[0].linked.id,'VR-45');
 assert.equal((await report({section:'tracker',project:'OTHER CLIENT'})).total,0);
 for(const section of ['operations','find','database','blocks','expiry','handover','data-quality','projects']){
   const p=await report({section,size:8});assert.ok(p.rows.length<=8);
   assert.equal(JSON.stringify(p).includes('OTHER CLIENT'),false);
 }
 await db.close();
 console.log('SQL paging passed: RLS, anonymous and unapproved access, client scope, HR lookups, linked records, counts and page boundaries');
})().catch(err=>{console.error(err.message,err.where,err.stack);process.exitCode=1;});
