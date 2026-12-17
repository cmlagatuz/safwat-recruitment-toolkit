'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const html=fs.readFileSync('public/supabase-workspace.html','utf8');
const js=fs.readFileSync('public/js/supabase-workspace.js','utf8');

test('staged workspace is Supabase-only and cannot expose Firebase credentials',()=>{
 assert.match(html,/<script src="\/js\/supabase-backend\.js"><\/script>/);
 assert.match(html,/<script src="\/js\/supabase-workspace\.js"><\/script>/);
 assert.doesNotMatch(html,/firebase(?:-auth|-database|js\/|\.database|\.auth)/i);
 assert.doesNotMatch(js,/firebase(?:-auth|-database|js\/|\.database|\.auth)/i);
 assert.doesNotMatch(html+js,/sb_secret_|service_role|AIzaSy[A-Za-z0-9_-]+/);
 new vm.Script(js,{filename:'supabase-workspace.js'});
});

test('no recruitment data rendered before server-approved Supabase profile and workspace RPC',()=>{
 assert.match(js,/await api\.profile\(\)/);
 assert.match(js,/if\(!approvalGate\(state\.profile\)\)/);
 assert.match(js,/await api\.loadWorkspace\(\)/);
 assert.match(js,/await api\.saveWorkspace\(incoming,target\.version\)/);
 assert.match(js,/function clearSensitive\(/);
 assert.match(js,/state\.envelope=null/);
});

test('PDFs use private upload and download through the protected adapter',()=>{
 assert.match(js,/await api\.uploadAndLinkVisa\(incoming,target\.version,target\.recordId,pdf\)/);
 assert.match(js,/await api\.viewVisaPdf\(path\)/);
 assert.doesNotMatch(js,/getPublicUrl|createSignedUrl|localStorage\\.(?:setItem|getItem)|indexedDB\\.open/);
});

test('account approval writes through audited server RPC only',()=>{
 assert.match(js,/await api\.pendingStaff\(\)/);
 assert.match(js,/await api\.updateStaff\(p\.user_id,/);
 assert.doesNotMatch(js,/\.from\(['"]staff_profiles['"]\).*\.update/);
});

test('read-only permanent Candidate History uses authorized RPC and exact process identity',()=>{
 assert.match(html,/id="historyDialog"/);
 assert.match(js,/await api\.candidateHistory\(candidateId\)/);
 assert.match(js,/rec\.candidateProfileId===candidateId/);
 assert.match(js,/rec\.id===process\.caseId&&rec\.client===process\.client/);
 assert.match(js,/text\(rec\.createdAt\)===text\(process\.createdAt\)/);
 assert.match(js,/originalEnvelope!==state\.envelope/);
 assert.match(js,/node\('p',label\+'/);
 assert.doesNotMatch(js,/historyContent\.innerHTML/);
});

test('new process retains Candidate ID but not old process milestones or visa',()=>{
 assert.match(html,/id="reprocessForm"/);
 assert.match(js,/candidateProfileId:context\.candidateId/);
 assert.match(js,/await api\.saveWorkspace\(incoming,context\.revision\)/);
 assert.match(js,/context\.revision!==state\.envelope\.version/);
 assert.match(js,/client!==text\(context\.source\.client/);
 const creation=js.slice(js.indexOf('const newCase={'),js.indexOf('incoming.recruitmentCases.push(newCase)'));
 for(const key of ['visaCopyStoragePath','linkedVisaId','medicalStatus','dateMedicalResult','deploymentDate','confirmedFlightDate','salary','stage'])
  assert.equal(creation.includes(key),false,'New process must not clone '+key);
});

test('canonical recruitment and visa field mappings never introduce redundant aliases',()=>{
 assert.match(js,/\['passport','Passport Number'\]/);
 assert.match(js,/\['stage','Recruitment Stage'\]/);
 assert.match(js,/\['visaCategory','Visa Category'\]/);
 assert.match(js,/\['statusVisa','Status'\]/);
 assert.match(js,/\['expirationDate','Expiry Date'\]/);
 assert.match(js,/\['notes','Remarks'\]/);
 assert.doesNotMatch(js,/\['recruitmentStage','Recruitment Stage'\]/);
 assert.doesNotMatch(js,/\['passportNumber','Passport Number'\]/);
 assert.doesNotMatch(js,/\['category','Visa Category'\]/);
 assert.doesNotMatch(js,/\['expiry','Expiry Date'\]/);
});
