'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const core=require('../public/js/supabase-client-documentation-core.js');
const db={
  recruitmentCases:[
    {id:'RC-000001',client:'CLIENT ALPHA',name:'Synthetic Alpha',stage:'Visa Issued',passport:'TEST123',linkedVisaId:'VR-000001'},
    {id:'RC-000002',client:'CLIENT BETA',name:'Synthetic Beta',stage:'Visa Issued',passport:'TEST456',linkedVisaId:'VR-000002'}
  ],
  visaRecords:[
    {id:'VR-000001',client:'CLIENT ALPHA',linkedRecruitmentCaseId:'RC-000001',visaCopyStoragePath:'visas/VR-000001/a.pdf'},
    {id:'VR-000002',client:'CLIENT BETA',linkedRecruitmentCaseId:'RC-000002',visaCopyStoragePath:'visas/VR-000002/b.pdf'}
  ]
};
test('Visa Issued is a successful green milestone, not an in-progress blue label',()=>{
  assert.equal(core.progressStatus('Visa Issued','stage').tone,'done');
  assert.equal(core.progressStatus('Biometrics in Progress','stage').tone,'ongoing');
});
test('portable HTML embeds only approved selected-client PDF data',()=>{
  const encoded='data:application/pdf;base64,'+Buffer.from('%PDF-1.4\nSynthetic PDF\n').toString('base64');
  const report=core.exportHtml(db,{client:'CLIENT ALPHA',pdfDataByOrdinal:{0:encoded,1:encoded}});
  assert.match(report,/>View Visa<\/th>/);
  assert.match(report,/class="status done stage">Visa Issued/);
  assert.match(report,/<summary class="visa-pdf-link">View<\/summary>/);
  assert.match(report,/<object type="application\/pdf"/);
  assert.match(report,/object-src data:/);
  assert.match(report,/Synthetic Alpha/);
  assert.doesNotMatch(report,/Synthetic Beta|TEST456|VR-000002|visas\/VR-000002/);
  assert.doesNotMatch(report,/createSignedUrl|storage\/v1\/object\/public/);
});
test('missing portable PDF must not silently link back to staff workspace',()=>{
  const report=core.exportHtml(db,{client:'CLIENT ALPHA'});
  assert.match(report,/PDF not included/);
  assert.doesNotMatch(report,/href="https:\/\/safwat-recruitment-toolkit.web.app\/\#r05/);
});
test('production R-05 progress remains active while upload and labels are scoped to correct module',()=>{
  const js=fs.readFileSync('public/js/supabase-client-documentation.js','utf8');
  const css=fs.readFileSync('public/css/client-documentation.css','utf8');
  const legacy=fs.readFileSync('public/js/legacy/008-enterprisev22.js','utf8');
  assert.match(js,/ctPdfUploadGlobal/);
  assert.match(css,/ct-upload-activity/);
  assert.match(js,/\['visaPdf','View Visa'\]/);
  assert.match(legacy,/isSupabaseWorkspace\(\)/);
});