const test = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const tracker = require('../public/js/client-documentation-core.js');
const db = {
  recruitmentCases: [
    { id:'RC-000001', client:'Construction A', name:'ALPHA SECRET NAME', position:'TECHNICIAN',
      nationality:'FILIPINO', passport:'SECRET-PASSPORT-1234', linkedVisaId:'VR-000001',
      stage:'VISA ON PROGRESS', dateOfBirth:'1991-01-02', passportIssueDate:'2025-01-03',
      medicalFitDate:'2026-08-01', medicalExpiryDate:'2027-02-01',
      dateMedicalOutset:'2026-07-15', medicalStatus:'Completed',
      policeClearanceStatus:'Completed', tasheerStatus:'Processing',dateSvpResult:'2026-11-25',
      mofaStatus:'Pending', trainingFingerStatus:'Scheduled',
      expectedVisaStampDate:'2026-12-20', probableFlightDate:'2027-01-05',
      agency:'AGENCY A', updatedAt:'2026-12-10', dateOfferSent:'2026-09-01',
      notes:'PRIVATE CASE NOTES', salary:3000000 },
    { id:'RC-000002', client:'Construction A', name:'SECOND SECRET NAME', position:'FITTER',
      nationality:'INDIAN', stage:'MEDICAL ON PROGRESS',dateSvpOutset:'2026-12-03',
      dateMedicalOutset:'2026-10-22', medicalStatus:'Reiterate',
      linkedVisaId:'VR-000002', passport:'ANOTHER SECRET 9999', tasheerStatus:'Pending' },
    { id:'RC-000003', client:'Resturant B', name:'OTHER CLIENT SECRET',
      linkedVisaId:'VR-000002', stage:'DEPLOYED', passport:'OTHER PASSPORT',
      medicalStatus:'Unfit' }
  ],
  visaRecords: [
    { id:'VR-000001', client:'Construction A', linkedRecruitmentCaseId:'RC-000001',
      statusVisa:'ALLOCATED', candidateVisaDate:'2026-12-01',
      candidateVisaExpiration:'2027-03-01', visaNumber:'PRIVATE-VISA-NUMBER',
      mofaApplicationNumber:'PRIVATE-MOFA-NUMBER', visaDocumentNumber:'PRIVATE-DOCUMENT-NUMBER',
      sponsorId:'PRIVATE-SPONSOR-ID-001',visaCategory:'TECHNICIAN',
      expirationDate:'2028-05-01', registeredAgencyName:'PRIVATE VISA AGENCY',
      visaCopyFileName:'private-attachment.pdf',visaCopyOriginalName:'approved-copy.pdf' },
    { id:'VR-000002', client:'Resturant B', linkedRecruitmentCaseId:'RC-000003',
      statusVisa:'USED', visaNumber:'OTHER CLIENT VISA SECRET',
      sponsorId:'OTHER CLIENT SPONSOR SECRET',visaDocumentNumber:'OTHER CLIENT DOC SECRET' }
  ]
};
test('document tracker scopes to one client and explicit visa links', () => {
  const report = tracker.tracking(db,{client:'Construction A'});
  assert.equal(report.count,2);
  assert.equal(report.rows[0].reference,'Applicant 001');
  assert.equal(report.rows[0].clientReference,'COA-001');
  assert.equal(report.rows[0].svp,'Completed');
  assert.equal(report.rows[1].svp,'Ongoing');
  assert.equal(report.rows[0].uid,'Applicant 001');
  assert.equal(report.rows[0].visaStatus,'ALLOCATED');
  assert.equal(report.rows[0].actualStamp,'2026-12-01');
  assert.equal(report.rows[0].visaExpiry,'2027-03-01');
  assert.equal(report.rows[1].visaStatus,'Not linked');
  assert.equal(report.rows[0].mofa,'Pending');
  assert.equal(report.rows[0].visaDocument,'Restricted');
  assert.equal(report.rows[0].sponsorId,'Restricted');
  assert.equal(report.rows[0].medicalResult,'Restricted');
  assert.equal(report.rows[0].medicalDate,'Restricted');
  assert.equal(report.rows[0].medicalStatus,'Completed');
  assert.equal(report.rows[1].medicalStatus,'Reiterate');
  assert.equal(report.rows[0].police,'Completed');
  assert.equal(report.rows[1].police,'Not recorded');
  assert.equal(report.rows[0].name,'Hidden');
  assert.equal(report.rows[0].passport,'Restricted');
  assert.throws(()=>tracker.tracking(db,{client:'Not known'}),/No records/);
  assert.throws(()=>tracker.tracking(db,{client:''}),/Choose exactly one/);
  assert.throws(()=>tracker.tracking(null,{client:'Construction A'}),/Load the authorized/);
});
test('private identifiers require opt-in and never cross clients', () => {
  const model=tracker.tracking(db,{client:'Construction A',includeNames:true,revealIdentifiers:true});
  assert.equal(model.rows[0].name,'ALPHA SECRET NAME');
  assert.equal(model.rows[0].uid,'RC-000001');
  assert.equal(model.rows[0].passport,'SECRET-PASSPORT-1234');
  assert.equal(model.rows[0].birthDate,'1991-01-02');
  assert.equal(model.rows[0].individualVisa,'PRIVATE-VISA-NUMBER');
  assert.equal(model.rows[0].medicalResult,'2026-08-01');
  assert.equal(model.rows[0].medicalDate,'2026-07-15');
  assert.equal(model.rows[0].medicalStatus,'Completed');
  assert.equal(model.rows[0].visaDocument,'PRIVATE-DOCUMENT-NUMBER');
  assert.equal(model.rows[0].visaPdfAvailable,true);
  assert.equal(model.rows[1].visaPdfAvailable,false);
  assert.equal(model.rows[0].sponsorId,'PRIVATE-SPONSOR-ID-001');
  assert.equal(model.rows[1].sponsorId,'Not linked',
    'a visa belonging to another client must never supply Sponsor ID');
  assert.equal(model.rows[1].visaDocument,'Not linked');
  assert.equal(model.rows[1].visaStatus,'Not linked');
  assert.doesNotMatch(JSON.stringify(model),/OTHER CLIENT SECRET|OTHER CLIENT VISA SECRET|PRIVATE CASE NOTES/);
});
test('individual profile has recorded timeline and verifies ordinal scope', () => {
  const p=tracker.profile(db,{client:'Construction A',ordinal:0});
  assert.equal(p.name,'Hidden');
  assert.deepEqual(p.events.map(x=>x.date),['2026-09-01','2026-12-01']);
  assert.doesNotMatch(JSON.stringify(p),/SECRET-PASSPORT|PRIVATE-VISA-NUMBER|OTHER CLIENT/);
  const full=tracker.profile(db,{client:'Construction A',ordinal:0,
    includeNames:true,revealIdentifiers:true});
  assert.equal(full.name,'ALPHA SECRET NAME');
  assert.match(JSON.stringify(full),/SECRET-PASSPORT-1234/);
  const visa=full.groups.find(g=>g.title==='Visa processing');
  const fieldKeys=visa.fields.map(x=>x.key);
  assert.deepEqual(fieldKeys.slice(0,4),['visaStatus','visaDocument','sponsorId','visaCategory']);
  assert.equal(visa.fields.find(x=>x.key==='visaDocument').value,'PRIVATE-DOCUMENT-NUMBER');
  assert.equal(visa.fields.find(x=>x.key==='sponsorId').value,'PRIVATE-SPONSOR-ID-001');
  assert.equal(full.groups.flatMap(g=>g.fields).some(x=>/manpower status/i.test(x.label)),false);
  assert.throws(()=>tracker.profile(db,{client:'Construction A',ordinal:2}),/no longer belongs/);
  assert.throws(()=>tracker.profile(db,{client:'Construction A',ordinal:-1}),/no longer belongs/);
  assert.throws(()=>tracker.profile(db,{client:'Construction A',ordinal:'bad'}),/no longer belongs/);
});
test('detailed HTML shows client names, passport and MOFA by default but excludes other private fields', () => {
  const html=tracker.exportHtml(db,{client:'Construction A',includeNames:false,revealIdentifiers:true});
  assert.match(html,/Construction A/);
  assert.match(html,/Police Clearance/);
  assert.match(html,/Visa Issued Date/);
  assert.match(html,/Medical Date/);
  assert.match(html,/Medical Status/);
  assert.match(html,/2026-07-15/);
  assert.match(html,/class="status done">Completed/);
  assert.match(html,/class="status pending">Reiterate/);
  assert.match(html,/Not recorded/);
  assert.match(html,/SECRET-PASSPORT-1234/);
  assert.match(html,/ANOTHER SECRET 9999/);
  assert.match(html,/PRIVATE-MOFA-NUMBER/);
  assert.match(html,/ALPHA SECRET NAME|SECOND SECRET NAME/);
  assert.doesNotMatch(html,/Withheld/);
  for(const secret of ['OTHER CLIENT SECRET',
    'RC-000001','VR-000001','PRIVATE-VISA-NUMBER','PRIVATE-DOCUMENT-NUMBER',
    '2026-08-01','2027-02-01','1991-01-02','PRIVATE CASE NOTES','3000000',
    'private-attachment.pdf','OTHER CLIENT VISA SECRET']) {
    assert.equal(html.includes(secret),false,'Exported confidential field: '+secret);
  }
  assert.doesNotMatch(html,/<iframe|<img/i);
  assert.match(html,/Content-Security-Policy/);
  const named=tracker.exportHtml(db,{client:'Construction A',includeNames:true,revealIdentifiers:true});
  assert.match(named,/ALPHA SECRET NAME/);
  assert.match(named,/SECOND SECRET NAME/);
  assert.match(named,/SECRET-PASSPORT-1234|PRIVATE-MOFA-NUMBER/);
  assert.doesNotMatch(named,/OTHER CLIENT SECRET|PRIVATE-VISA/);
});
test('active content from data is escaped in downloaded reports', () => {
  const payload='</script><img src=x onerror=alert(1)>';
  const input={recruitmentCases:[{id:'RC-1',client:'Client X',name:payload,stage:payload}],visaRecords:[]};
  const html=tracker.exportHtml(input,{client:'Client X',includeNames:true});
  assert.match(html,/&lt;img/);
  assert.doesNotMatch(html,/<img/i);
  assert.equal([...html.matchAll(/<script>/g)].length,1);
});

test('shareable table uses requested field order, descriptive widths and a 3-letter client code', () => {
  assert.deepEqual(tracker.safeColumns.map(([,label])=>label),[
    'Applicant Reference','Name','Passport Number','Position','SVP/QVP','Nationality',
    'Medical Date','Medical Status','Police Clearance','Tasheer',
    'MOFA Application Number','Biometrics','Visa Issued Date',
    'Candidate Visa Expiry','Deployment Date','Team Member',
    'Recruitment Stage','Visa PDF','Last Record Activity'
  ]);
  const source={recruitmentCases:[
    {id:'EMP-A',client:'GULF UNION FOODS COMPANY',position:'COOK',name:'SAMPLE ALPHA'},
    {id:'EMP-B',client:'GULF UNION FOODS COMPANY',position:'DRIVER',name:'SAMPLE BETA'}
  ],visaRecords:[]};
  const report=tracker.exportHtml(source,{client:'GULF UNION FOODS COMPANY',includeNames:true});
  assert.match(report,/GUF-001/);assert.match(report,/GUF-002/);
  assert.doesNotMatch(report,/EMP-A|EMP-B/);
  assert.match(report,/class="table-scroll"/);
  assert.match(report,/table-layout:fixed/);
  assert.match(report,/width:2985px/);
  assert.doesNotMatch(report,/<iframe\b|fetch\(/i);
  assert.match(report,/>Visa PDF<\/th>/);
  assert.match(report,/Not uploaded/);
  const linkedPdfReport=tracker.exportHtml(db,{client:'Construction A'});
  assert.match(linkedPdfReport,/View Visa PDF/);
  assert.match(linkedPdfReport,/href="https:\/\/safwat-recruitment-toolkit\.web\.app\/#r05\/project\/Construction%20A\/applicant\/0"/);
  assert.doesNotMatch(linkedPdfReport,/private-attachment\.pdf|approved-copy\.pdf|firebaseStorage|token=/);
  for(const removed of ['Expected visa stamping','Visa inventory status','Manpower status',
    'Probable Flight','Passport #','MOFA App #','Agent / Office','Training / Fingerprint']){
    assert.doesNotMatch(report,new RegExp('>'+removed+'<','i'));
  }
});
test('status capsules show evidence-based progress and keep unknown unknown', () => {
  const report=tracker.exportHtml(db,{client:'Construction A'});
  assert.match(report,/class="status done">Completed/);
  assert.match(report,/class="status ongoing">Ongoing/);
  assert.match(report,/class="status neutral">Not recorded/);
  assert.match(report,/class="status pending">Pending/);
  assert.match(report,/class="status pending">Reiterate/);
  assert.match(report,/class="status ongoing stage">MEDICAL ON PROGRESS/);
  const failed=tracker.exportHtml(db,{client:'Resturant B'});
  assert.match(failed,/class="status bad">Unfit/);
  assert.match(failed,/class="status done stage">DEPLOYED/);
});
test('Medical Status is explicit and not inferred from dates or recruitment stage',()=>{
  const source={recruitmentCases:[{id:'TEST-1',client:'Sample Client',name:'Sample A',
    medicalFitDate:'2026-09-01',dateMedicalOutset:'2026-08-01',
    dateMedicalResult:'2026-09-02',stage:'DEPLOYED'}],visaRecords:[]};
  const report=tracker.tracking(source,{client:'Sample Client',includeNames:true,
    revealIdentifiers:true});
  assert.equal(report.rows[0].medicalDate,'2026-08-01');
  assert.equal(report.rows[0].medicalStatus,'Not recorded');
  assert.equal(report.rows[0].medicalResult,'2026-09-02',
    'explicit Medical Result takes precedence over the distinct legacy value');
  const html=tracker.exportHtml(source,{client:'Sample Client'});
  assert.match(html,/class="status neutral">Not recorded/);
  assert.doesNotMatch(html,/2026-09-01|2026-09-02/);
});
test('live and downloadable R-05 table share all requested column labels',()=>{
  const live=new Map(tracker.columns);
  for(const [key,label] of tracker.safeColumns){
    if(!live.has(key))continue; // offline applicant reference is not an internal source UID
    assert.equal(live.get(key),label,'out-of-sync column '+key);
  }
  assert.equal(live.has('probableFlight'),false);
  assert.equal(live.has('medicalFit'),false,'only one medical result date is displayed');
  const full=tracker.profile(db,{client:'Construction A',ordinal:0,
    includeNames:true,revealIdentifiers:true});
  const labels=full.groups.flatMap(group=>group.fields.map(field=>field.label));
  assert.equal(labels.some(label=>/medical fit date/i.test(label)),false);
  assert.equal(labels.filter(label=>/medical result date/i.test(label)).length,1);
  assert.ok(live.has('medicalDate')&&live.has('medicalStatus')&&live.has('stage'));
});
test('passport and linked MOFA numbers always appear without checkbox or toggle', () => {
  const normal=tracker.exportHtml(db,{client:'Construction A',includeNames:true});
  const formerOptOut=tracker.exportHtml(db,{
    client:'Construction A',includeNames:true,includeDocumentIds:false
  });
  for(const html of [normal,formerOptOut]){
    assert.match(html,/SECRET-PASSPORT-1234/);
    assert.match(html,/ANOTHER SECRET 9999/);
    assert.match(html,/PRIVATE-MOFA-NUMBER/);
    assert.doesNotMatch(html,/PRIVATE-VISA-NUMBER|PRIVATE-DOCUMENT-NUMBER|PRIVATE CASE NOTES|3000000/);
    assert.doesNotMatch(html,/OTHER PASSPORT|OTHER CLIENT SECRET|OTHER CLIENT VISA SECRET/);
    assert.doesNotMatch(html,/PRIVATE-SPONSOR-ID-001|OTHER CLIENT SPONSOR SECRET|OTHER CLIENT DOC SECRET/);
  }
  const formerNamesOptOut=tracker.exportHtml(db,{client:'Construction A',includeNames:false});
  assert.match(formerNamesOptOut,/ALPHA SECRET NAME|SECOND SECRET NAME/);
  assert.match(formerNamesOptOut,/SECRET-PASSPORT-1234|PRIVATE-MOFA-NUMBER/);
  assert.doesNotMatch(formerNamesOptOut,/Withheld/);
  // A matching visa under a different client cannot leak even via a forged case link.
  const bad=tracker.exportHtml(db,{client:'Resturant B',includeNames:false});
  assert.doesNotMatch(bad,/PRIVATE-MOFA-NUMBER|SECRET-PASSPORT-1234/);
});

test('offline filtering script is fixed, hash-pinned and never contains client data',()=>{
  const a=tracker.exportHtml(db,{client:'Construction A'});
  const b=tracker.exportHtml(db,{client:'Resturant B'});
  const script=html=>{
    const matches=[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
    assert.equal(matches.length,1);
    const hash=createHash('sha256').update(matches[0][1]).digest('base64');
    assert.ok(html.includes('script-src &#39;sha256-'+hash+'&#39;'));
    assert.ok(html.includes('default-src &#39;none&#39;'));
    return matches[0][1];
  };
  assert.equal(script(a),script(b));
  assert.doesNotMatch(script(a),/SECRET-PASSPORT|PRIVATE-MOFA|OTHER CLIENT|fetch\(|XMLHttpRequest|localStorage|sessionStorage|innerHTML/);
  assert.match(a,/id="reportFilters"/);
  for(const key of ['medicalFit','medicalExpiry','medicalResult','svpOutset','svpResult','biometricsOutset','biometricsResult','mofa']){
    assert.doesNotMatch(a,new RegExp('data-tracker-key="'+key+'"'));
  }
});
