'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
let core;
test('load reports core',async()=>{
 core=await import(pathToFileURL(path.resolve(__dirname,'../supabase/functions/safwat-live-reports/report-core.mjs')));
 assert.equal(core.validSlug('americana-q1-2027'),true);
 assert.equal(core.validSlug('../../other-client'),false);
 assert.equal(core.validSlug('AMERICANA'),false);
});
test('no other client record or arbitrary private field can appear',async()=>{
 if(!core)core=await import(pathToFileURL(path.resolve(__dirname,'../supabase/functions/safwat-live-reports/report-core.mjs')));
 const cases=[
  {row_no:1,case_id:'CASE-A',client:'CLIENT ALPHA',data:{name:'ALPHA TEST',passport:'ALPHA-PASSPORT',position:'Technician',stage:'Medical',medicalStatus:'Ongoing',notes:'NEVER LEAK',linkedVisaId:'V-A'}},
  {row_no:2,case_id:'CASE-B',client:'CLIENT BETA',data:{name:'BETA SECRET',passport:'BETA-PASSPORT',position:'Engineer',stage:'Deployed',notes:'BETA PRIVATE',linkedVisaId:'V-B'}}
 ];
 const visas=[
  {visa_id:'V-A',client:'CLIENT ALPHA',linked_case_row_no:1,data:{mofaApplicationNumber:'MOFA-A',candidateVisaDate:'2026-12-10',visaCopyStoragePath:'PRIVATE PDF'}},
  {visa_id:'V-B',client:'CLIENT BETA',linked_case_row_no:2,data:{mofaApplicationNumber:'MOFA-B',visaCopyStoragePath:'PRIVATE BETA PDF'}}
 ];
 const limited=core.safeRows(cases,visas,{client:'CLIENT ALPHA',names:false,identifiers:false});
 assert.equal(limited.rows.length,1);
 assert.equal(limited.summary.visas,1);
 assert.deepEqual(Object.keys(limited.rows[0]).includes('name'),false);
 assert.equal('passport' in limited.rows[0],false);
 assert.equal('mofaApplication' in limited.rows[0],false);
 assert.doesNotMatch(JSON.stringify(limited),/ALPHA-PASSPORT|BETA|MOFA-A|PRIVATE|NOTES/i);
 const enabled=core.safeRows(cases,visas,{client:'CLIENT ALPHA',names:true,identifiers:true});
 assert.equal(enabled.rows[0].passport,'ALPHA-PASSPORT');
 assert.equal(enabled.rows[0].mofaApplication,'MOFA-A');
 assert.doesNotMatch(JSON.stringify(enabled),/BETA SECRET|MOFA-B|PRIVATE PDF/);
 const publicView=core.safeRows(cases,visas,{client:'CLIENT ALPHA',aggregateOnly:true,names:true,identifiers:true});
 assert.equal(publicView.rows.length,0);
 assert.deepEqual(publicView.summary,{candidates:null,visas:null,deployed:null,stages:[]});
 assert.doesNotMatch(JSON.stringify(publicView),/ALPHA TEST|ALPHA-PASSPORT|MOFA-A|BETA/);
});
test('cross-client, stale or mismatched visa references are never dereferenced',async()=>{
 if(!core)core=await import(pathToFileURL(path.resolve(__dirname,'../supabase/functions/safwat-live-reports/report-core.mjs')));
 const c={row_no:5,case_id:'C5',client:'A',data:{linkedVisaId:'V5'}};
 const good={visa_id:'V5',linked_case_row_no:5,client:'A',data:{mofaApplicationNumber:'APP-5'}};
 assert.equal(core.sameClientVisa(c,good),true);
 assert.equal(core.sameClientVisa(c,{...good,client:'B'}),false);
 assert.equal(core.sameClientVisa(c,{...good,linked_case_row_no:6}),false);
 assert.equal(core.sameClientVisa(c,{...good,data:{linkedRecruitmentCaseId:'OTHER'}}),false);
 const malformed=core.safeRows([c],[{...good,client:'B'}],{client:'A',identifiers:true,names:true});
 assert.equal(malformed.rows[0].mofaApplication,'Not linked');
});
test('report SQL remains server-only and enforces rate limiting / no public table grants',async()=>{
 const fs=require('node:fs');
 const src=fs.readFileSync(path.resolve(__dirname,'../docs/LIVE_REPORTS_ACCESS_SCHEMA.sql'),'utf8');
 assert.match(src,/REVOKE ALL ON SCHEMA safwat_reports FROM PUBLIC,anon,authenticated/);
 assert.match(src,/REVOKE ALL ON ALL TABLES IN SCHEMA safwat_reports FROM PUBLIC,anon,authenticated/);
 assert.match(src,/attempts>=5/);
 assert.match(src,/15 minutes/);
 assert.match(src,/password_hash/);
 assert.match(src,/NOT p_public AND sh.allow_identifiers/);
 assert.match(src,/GRANT EXECUTE ON FUNCTION public.safwat_report_scope\(text,text,boolean\) TO service_role/);
 const edge=fs.readFileSync(path.resolve(__dirname,'../supabase/functions/safwat-live-reports/index.ts'),'utf8');
 assert.match(edge,/auth\.getUser\(token\)/);
 assert.match(edge,/safwat_report_source_clients/,'Use SQL DISTINCT for ALL exact source clients');
 assert.match(edge,/range\(offset,offset\+pageSize-1\)/,'Paginate source records beyond 1,000 rows');
 assert.match(edge,/pageSize=1000,hardLimit=5000/,'Cap full client report size');
 assert.doesNotMatch(edge,/\.select\('client'\)\.not\('client'/,'Do not fetch truncated raw client label rows');
 assert.match(edge,/\.eq\('client',client\)/);
 assert.doesNotMatch(edge,/SUPABASE_SERVICE_ROLE_KEY.*\bconsole\.log/);
 assert.doesNotMatch(edge,/\bpublic\.insert\(/);
});
