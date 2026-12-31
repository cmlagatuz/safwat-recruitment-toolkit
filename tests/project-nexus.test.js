const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const crypto=require('node:crypto');
const core=require('../public/js/project-nexus-core.js');
const manifest=require('../public/nexus/connector/manifest.json');
const a={id:'12345678-1234-4234-9234-123456789abc',ref:'JO00001',name:'Synthetic One',status:'0'};
const b={id:'22345678-1234-4234-9234-123456789abc',ref:'JO00002',name:'ليلى Synthetic',status:'1'};
const fields=['ID','Job Offer Number','Job Offer Link','Candidate En Name','Contract Status','JO Status','Basic Salary'];
const parsed=(rows)=>({meta:{fields},errors:[],data:rows.map(r=>({'ID':r.id,'Job Offer Number':r.ref,'Candidate En Name':r.name,'Contract Status':r.status,'JO Status':'6','Basic Salary':'1234','Job Offer Link':`<b onclick="openEntityWindowsURL('new_joboffer','${r.id}');">Job Offer Link</b>`}))});
test('extracts only required fields and uses Contract Status rather than JO Status',()=>{
  assert.deepEqual(core.parse(parsed([a,b])),[a,b]);
  assert.deepEqual([core.statusName('0'),core.statusName('1'),core.statusName('6')],['Pending','Rejected','Other / unknown']);
});
test('rejects malformed input, duplicate IDs, duplicate offer refs, mismatched embedded links',()=>{
  assert.throws(()=>core.validate([a,{...b,id:a.id}]),/Duplicate/);
  assert.throws(()=>core.validate([a,{...b,ref:a.ref}]),/Duplicate/);
  assert.throws(()=>core.validate([{...a,id:'javascript:alert(1)'}]),/Invalid/);
  const p=parsed([a]);p.data[0]['Job Offer Link']=parsed([b]).data[0]['Job Offer Link'];
  assert.throws(()=>core.parse(p),/does not match/);
  assert.throws(()=>core.parse({...parsed([a]),meta:{fields:['ID']}}),/Export All/);
  assert.throws(()=>core.parse({...parsed([a]),errors:[{code:'TooManyFields'}]}),/invalid/);
  assert.throws(()=>core.parse({...parsed([a]),meta:{fields,renamedHeaders:{ID_1:'ID'}}}),/invalid/);
});
test('safe filename supports Arabic, Windows invalid names and traversal',()=>{
  assert.equal(core.filename(b),'JO00002 - ليلى Synthetic.pdf');
  const name=core.filename({...a,name:'../../A:B\\C'});
  assert.equal(name,'JO00001 - .._.._A_B_C.pdf');assert.ok(!/[\\/:]/.test(name));
});
test('record navigation uses only a validated record ID; popup must be freshly signed for the same record',()=>{
  const r=new URL(core.recordUrl(a));
  assert.equal(r.origin,'https://dev.excp.sa:5555');assert.equal(r.searchParams.get('id'),'{'+a.id+'}');assert.equal(r.searchParams.get('etc'),'10108');
  const correct='https://dev.excp.sa:8002/GenerateDocument.aspx?id='+encodeURIComponent('{'+a.id+'}')+'&orglcid=1033&orgname=Safwat&typename=new_joboffer&UID=22345678-1234-4234-9234-123456789abc&Time=synthetic&Sign=synthetic';
  assert.equal(core.popupUrl(correct,a),correct);
  assert.equal(core.popupUrl(correct,b),null);
  assert.equal(core.popupUrl(correct.replace('dev.excp.sa','evil.example'),a),null);
  assert.equal(core.popupUrl(correct.replace('Sign=synthetic','Sign='),a),null);
  assert.equal(core.popupUrl(correct.replace('typename=new_joboffer','typename=account'),a),null);
  assert.equal(core.downloadMatches({url:correct,mime:'application/pdf',filename:'document.pdf'},correct),true);
  assert.equal(core.downloadMatches({url:'https://dev.excp.sa:8002/GenerateDocument.aspx',mime:'application/pdf',filename:'document.pdf'},correct),false);
  assert.equal(core.downloadMatches({url:correct,mime:'text/html',filename:'document.pdf'},correct),false);
  const viewer='https://dev.excp.sa:8002/PDFFiles/PDFFileSynthetic.pdf';
  assert.equal(core.viewerUrl(viewer),viewer);
  assert.equal(core.viewerUrl(viewer.replace('dev.excp.sa','wrong.example')),null);
  assert.equal(core.viewerUrl(viewer.replace('8002','5555')),null);
  assert.equal(core.viewerUrl(viewer.replace('PDFFileSynthetic','OtherDocument')),null);
  assert.equal(core.viewerUrl(viewer+'?unknown=1'),null);
});
test('connector identity is stable and permissions limited to existing CRM and two workspace hosts',()=>{
  const id=crypto.createHash('sha256').update(Buffer.from(manifest.key,'base64')).digest('hex').slice(0,32).replace(/[0-9a-f]/g,c=>String.fromCharCode(97+parseInt(c,16)));
  assert.ok(fs.readFileSync('public/js/project-nexus.js','utf8').includes(id));
  assert.deepEqual(manifest.host_permissions,['https://dev.excp.sa/*']);
  assert.deepEqual(manifest.externally_connectable.matches,['https://safwahr-workspace.web.app/*','https://safwat-recruitment-toolkit.web.app/*']);
  assert.deepEqual(manifest.permissions,['offscreen','downloads','storage','scripting']);
  assert.equal(fs.readFileSync('public/nexus/connector/core.js','utf8'),fs.readFileSync('public/js/project-nexus-core.js','utf8'));
  assert.ok(fs.statSync('public/nexus/project-nexus-connector.zip').size>0);
  for(const file of ['public/index.html','public/supabase-full.html']){
    const html=fs.readFileSync(file,'utf8');
    assert.match(html,/data-tab="offer"[^\n]+\n\s*<button class="tab" data-tab="nexus"/);
    assert.equal((html.match(/id="panel-nexus"/g)||[]).length,1);
  }
});
