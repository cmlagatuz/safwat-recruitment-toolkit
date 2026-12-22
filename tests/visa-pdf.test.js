const test=require('node:test');
const assert=require('node:assert/strict');
const pdf=require('../public/js/visa-pdf-core.js');

const caseA={id:'CASE-1',client:'Alpha Ltd',linkedVisaId:'VISA-1'};
const caseB={id:'CASE-1',client:'Beta Ltd',linkedVisaId:'VISA-1'};
const linked={id:'VISA-1',client:'Alpha Ltd',linkedRecruitmentCaseId:'CASE-1',
  visaCopyFileName:'visa-doc-99.pdf',visaCopyOriginalName:'sample.pdf'};
const foreign={id:'VISA-1',client:'Beta Ltd',linkedRecruitmentCaseId:'CASE-1',
  visaCopyFileName:'foreign.pdf',visaCopyOriginalName:'foreign.pdf'};
const db={recruitmentCases:[caseA,caseB],visaRecords:[foreign,linked]};

test('candidate-to-visa lookup requires same-client membership and an unambiguous match',()=>{
  assert.equal(pdf.linkedVisa(db,'Alpha Ltd',caseA),linked);
  assert.equal(pdf.linkedVisa(db,'Beta Ltd',caseB),foreign);
  assert.equal(pdf.linkedVisa(db,'Alpha Ltd',caseB),null);
  assert.equal(pdf.linkedVisa(db,'Alpha Ltd',{...caseA}),null,'clone is not in loaded DB');
  const duplicate={...linked};
  db.visaRecords.push(duplicate);
  assert.equal(pdf.linkedVisa(db,'Alpha Ltd',caseA),null,'ambiguous duplicate ID rejected');
  db.visaRecords.pop();
  const reversed={id:'RV',client:'Alpha Ltd',linkedRecruitmentCaseId:'CASE-1'};
  const vdb={recruitmentCases:[{id:'CASE-1',client:'Alpha Ltd'}],visaRecords:[reversed]};
  assert.equal(pdf.linkedVisa(vdb,'Alpha Ltd',vdb.recruitmentCases[0]),reversed);
});

test('PDF state reflects only recorded PDF references, not arbitrary image attachments',()=>{
  assert.equal(pdf.available(linked),true);
  assert.equal(pdf.available({...linked,visaCopyOriginalName:'passport.png'}),false);
  assert.equal(pdf.available({...linked,visaCopyFileName:''}),false);
  assert.equal(pdf.available(null),false);
});

test('strict local PDF validation refuses other formats, oversized bytes and spoofed extension',()=>{
  const content=Buffer.from('%PDF-1.4\n%%EOF');
  const f={name:'visa.pdf',type:'application/pdf',size:content.length};
  assert.equal(pdf.validate(f,content),true);
  assert.throws(()=>pdf.validate({...f,name:'passport.png'},content),/PDF/);
  assert.throws(()=>pdf.validate({...f,type:'text/html'},content),/Only PDF/);
  assert.throws(()=>pdf.validate({...f,size:pdf.MAX_BYTES+1},content),/15 MB/);
  assert.throws(()=>pdf.validate(f,Buffer.from('HTML NOT PDF')),/valid PDF header/);
  assert.throws(()=>pdf.validate({...f,size:content.length+2},content),/valid PDF header/);
  assert.throws(()=>pdf.validate({...f,size:0},Buffer.alloc(0)),/nonempty/);
});

test('generated filenames and staff deep links do not contain applicant identifiers or public file tokens',()=>{
  const name=pdf.fileName(1765900000000,'a100b200-c300-4444-abcd-123456789abc');
  assert.match(name,/^visa-\d+-[a-z0-9-]+\.pdf$/);
  assert.doesNotMatch(name,/pass(port)?|candidate|client/i);
  const link=pdf.staffProfileLink('Two Client Ltd / West',7);
  assert.equal(link,'https://safwahr-workspace.web.app/workspace#r05/project/Two%20Client%20Ltd%20%2F%20West/applicant/7');
  assert.doesNotMatch(link,/firebase-storage|token=|\?alt=media/i);
  assert.throws(()=>pdf.staffProfileLink('X',-1),/invalid/);
  assert.throws(()=>pdf.fileName(1,'weak'),/secure/);
});
