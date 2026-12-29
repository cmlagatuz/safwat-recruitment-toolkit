'use strict';
const assert=require('node:assert/strict'),zip=require('jszip'),xlsx=require('xlsx');
(async()=>{
 const {generate}=await import('../../supabase/functions/staff-files/render.mjs');
 const db=await require('./setup.cjs')();
 const run=async(fn,spec)=>(await db.query('select '+fn+'($1) p',[spec])).rows[0].p;
 const api={page:spec=>run('safwat_report_page',spec),tool:spec=>run('safwat_staff_tool',{...spec,actor:'11111111-1111-4111-8111-111111111111'})};
 const collect=async(spec,source=api)=>{
   const buffers=[];
   for await(const part of generate(spec,source))buffers.push(Buffer.from(part));
   return Buffer.concat(buffers);
 };
 await db.exec(`update recruitment_cases set data=data||'{"name":"<script>أهلا</script>","notes":"secret marker"}' where row_no=1`);
 const html=(await collect({format:'html',section:'tracker',search:'CASE1',project:'DEMO CLIENT'})).toString();
 assert.ok(html.includes('&lt;script&gt;أهلا'));assert.ok(!html.includes('secret marker'));assert.ok(!html.includes('OTHER CLIENT'));
 const packed=await zip.loadAsync(await collect({format:'tracker-zip',section:'tracker',search:'CASE2203',project:'DEMO CLIENT'}),{checkCRC32:true});
 assert.ok((await packed.file('tracker.html').async('string')).includes('CASE2203'));
 const file=await collect({format:'xlsx',section:'database',search:'CASE2203'});
 const book=xlsx.read(file,{type:'buffer'});assert.equal(book.SheetNames.length,2);
 assert.equal(book.Sheets['Recruitment Cases'].H2.v,'CASE2203');
 const a=await api.tool({action:'snapshot'});
 const archive=await zip.loadAsync(await collect({format:'backup',id:a.id}),{checkCRC32:true});
 const data=JSON.parse(await archive.file('workspace.json').async('string'));
 assert.equal(data.visaRecords.length,2671);assert.equal(data.recruitmentCases.length,2203);
 await assert.rejects(collect({format:'xlsx',section:'visa',version:22}));
 await db.close();
 console.log('PASS server Excel, UTF-8 HTML, project archive, workspace ZIP and revision check');
})().catch(e=>{console.error(e.message,e.stack?.slice(0,420));process.exitCode=1});
