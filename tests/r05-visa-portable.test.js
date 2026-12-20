'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const core=require('../public/js/supabase-client-documentation-core.js');
const db={
  recruitmentCases:[
    {id:'RC-000001',client:'CLIENT ALPHA',name:'Synthetic Alpha',stage:'Visa Issued',passport:'TEST123',
      nationality:'FILIPINO',position:'TECHNICIAN',trainingFingerStatus:'Completed',
      policeClearanceStatus:'Ongoing',linkedVisaId:'VR-000001'},
    {id:'RC-000002',client:'CLIENT BETA',name:'Synthetic Beta',stage:'Visa Issued',
      passport:'TEST456',linkedVisaId:'VR-000002'}
  ],
  visaRecords:[
    {id:'VR-000001',client:'CLIENT ALPHA',linkedRecruitmentCaseId:'RC-000001',
      mofaApplicationNumber:'TESTMOFA',visaCategory:'Work',
      visaCopyStoragePath:'visas/VR-000001/a.pdf'},
    {id:'VR-000002',client:'CLIENT BETA',linkedRecruitmentCaseId:'RC-000002',
      visaCopyStoragePath:'visas/VR-000002/b.pdf'}
  ]
};
const preview='data:image/jpeg;base64,'+Buffer.from('synthetic-only-image').toString('base64');
test('Visa Issued is a green successful milestone, Biometrics completed is green',()=>{
  assert.equal(core.progressStatus('Visa Issued','stage').tone,'done');
  assert.equal(core.progressStatus('Biometrics in Progress','stage').tone,'ongoing');
  assert.equal(core.progressStatus('Completed','training').tone,'done');
});
test('R-05 column order and Visa Category match staff requested layout',()=>{
  const keys=core.safeColumns.map(c=>c[0]),live=core.columns.map(c=>c[0]);
  for(const cols of [keys,live]){
    assert.equal(cols.indexOf('position'),cols.indexOf('nationality')+1);
    assert.equal(cols.indexOf('mofaApplication'),cols.indexOf('police')+1);
    assert.ok(cols.indexOf('svp')>=0 && cols.indexOf('svp')<cols.indexOf('training'));
    assert.ok(cols.includes('visaCategory'));
  }
  assert.equal(core.safeColumns.find(([key])=>key==='visaPdfAvailable')[1],'View Visa');
});
test('portable HTML opens embedded image pages directly, without details or PDF browser plugin',()=>{
  const report=core.exportHtml(db,{client:'CLIENT ALPHA',pdfPagesByOrdinal:{0:[preview],1:[preview]}});
  assert.match(report,/>View Visa<\/th>/);
  assert.match(report,/class="status done stage">Visa Issued/);
  assert.match(report,/class="status done">Completed/);
  assert.match(report,/href="#visa-page-0"/);
  assert.match(report,/id="visa-page-0" class="visa-preview"/);
  assert.match(report,/src="data:image\/jpeg;base64,/);
  assert.match(report,/\.visa-preview:target\{display:flex/);
  assert.match(report,/img-src data:/);
  assert.match(report,/>View<\/a>/);
  assert.doesNotMatch(report,/<object|<iframe|<details class="visa-pdf-detail"|PDF preview unsupported|object-src data:/i);
  assert.match(report,/Synthetic Alpha/);
  assert.doesNotMatch(report,/Synthetic Beta|TEST456|VR-000002|visas\/VR-000002/);
  assert.doesNotMatch(report,/createSignedUrl|storage\/v1\/object\/public/);
});
test('missing rendered pages never yield false View or staff login links',()=>{
  const report=core.exportHtml(db,{client:'CLIENT ALPHA'});
  assert.match(report,/Not available in this copy/);
  assert.doesNotMatch(report,/<div class="visa-preview-panel"|href="https:\/\/safwat-recruitment-toolkit.web.app\/#r05/);
  const invalid=core.exportHtml(db,{client:'CLIENT ALPHA',pdfPagesByOrdinal:{0:['javascript:alert(1)']}});
  assert.doesNotMatch(invalid,/javascript:|<div class="visa-preview-panel"/);
});
test('production upload progress uses byte-driven animation and remains client scoped',()=>{
  const js=fs.readFileSync('public/js/supabase-client-documentation.js','utf8');
  const api=fs.readFileSync('public/js/supabase-backend.js','utf8');
  const css=fs.readFileSync('public/css/client-documentation.css','utf8');
  assert.match(js,/ctPdfUploadGlobal/);
  assert.match(js,/aria-valuenow/);
  assert.match(css,/transition:width/);
  assert.match(js,/\['visaPdf','View Visa'\]/);
  assert.match(api,/request\.upload\.addEventListener\('progress'/);
  assert.match(api,/event\.loaded\/event\.total\*95/);
  assert.match(api,/stage\('saved',100\)/);
  assert.doesNotMatch(api,/getPublicUrl\(/);
});
