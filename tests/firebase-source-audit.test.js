'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {canonical,digest,summary,EXPECTED_SOURCE_SHA256}=require('../scripts/audit-live-rtdb.cjs');

test('Firebase parity digest is deterministic regardless of object insertion order',()=>{
  assert.equal(canonical({b:2,a:{c:3,b:2}}),'{"a":{"b":2,"c":3},"b":2}');
  assert.equal(digest({b:2,a:1}),digest({a:1,b:2}));
  assert.match(EXPECTED_SOURCE_SHA256,/^[a-f0-9]{64}$/);
});

test('Read-only source summary reveals no candidate, passport or staff email',()=>{
  const data={
    recruitmentCases:[{id:'RC-SYN',name:'PRIVATE CANDIDATE',passport:'PRIVATE PASSPORT'}],
    visaRecords:[{id:'VR-SYN',visaCopyOriginalName:'PRIVATE FILE'}],
    campaigns:[],ceoCases:[],meta:{audit:[]}
  };
  const result=summary({version:1,savedAt:'2026-12-17T00:00:00Z',data},{
    user1:{email:'secret@example.invalid',role:'viewer'},
    user2:{email:'someone@example.invalid',role:'SECRET ROLE'},
    user3:{role:'admin',disabled:true}
  },7,'available');
  assert.equal(result.recruitmentCount,1);
  assert.equal(result.visaCount,1);
  assert.equal(result.roleRegistryCount,3);
  assert.deepEqual(result.activeRoleCounts,{viewer:1,other:1});
  assert.equal(result.firebaseAuthCount,7);
  for(const secret of ['PRIVATE CANDIDATE','PRIVATE PASSPORT','PRIVATE FILE','secret@example.invalid','SECRET ROLE'])
    assert.ok(!JSON.stringify(result).includes(secret));
});

test('Missing recruitment or visa arrays refuse to claim parity',()=>{
  assert.throws(()=>summary({data:{}},{},0,'available'),/no complete main envelope/);
  assert.throws(()=>summary({data:{recruitmentCases:[],visaRecords:{}}},{},0,'available'),/no complete main envelope/);
});

test('Source inspection uses bounded REST GET with OAuth, never live database writers or persistent listeners',()=>{
  const source=require('node:fs').readFileSync(require('node:path').join(__dirname,'../scripts/audit-live-rtdb.cjs'),'utf8');
  assert.match(source,/method:'GET'/);
  assert.match(source,/headers:\{Authorization:'Bearer '/);
  assert.match(source,/controller\.abort\(\),45000/);
  assert.match(source,/safwat\/databases\/main\/version/);
  assert.doesNotMatch(source,/admin\.database\(app\)|\.ref\([^)]*\)\.(?:set|update|transaction)\(/);
});

test('Firebase REST audit requests both documented OAuth scopes without logging tokens',()=>{
 const source=require('node:fs').readFileSync(require('node:path').join(__dirname,'../scripts/audit-live-rtdb.cjs'),'utf8');
 assert.match(source,/https:\/\/www\.googleapis\.com\/auth\/userinfo\.email/);
 assert.match(source,/https:\/\/www\.googleapis\.com\/auth\/firebase\.database/);
 assert.match(source,/new JWT\(/);
 assert.doesNotMatch(source,/console\.log\([^\n]*token|console\.warn\([^\n]*access_token/);
});
