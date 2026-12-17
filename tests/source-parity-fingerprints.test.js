'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {digest,canonical,summary,fingerprintSections}=require('../scripts/audit-live-rtdb.cjs');
test('canonical fingerprints ignore object key order but preserve array order',()=>{
 assert.equal(canonical({z:1,a:'test'}),canonical({a:'test',z:1}));
 assert.equal(digest({a:[1,2]}),digest({a:[1,2]}));
 assert.notEqual(digest({a:[2,1]}),digest({a:[1,2]}));
});
test('source audit fingerprints expose digests and no sensitive row values',()=>{
 const sensitive={name:'Synthetic Example',passportNumber:'SYNTHETIC-123',client:'Testing'};
 const snapshot={version:1,savedAt:'2026-12-17T00:00:00Z',data:{recruitmentCases:[sensitive],visaRecords:[],campaigns:[],ceoCases:[],customStages:[],meta:{audit:[{action:'test'}],privateNote:'synthetic secret'}}};
 const result=summary(snapshot,{},0,'available');
 assert.equal(result.recruitmentCount,1);
 assert.equal(result.fingerprints.chunkSha256.recruitmentCases.length,1);
 assert.equal(result.fingerprints.chunkSize,250);
 assert.equal(result.fingerprints.sectionSha256.recruitmentCases,digest([sensitive]));
 const output=JSON.stringify(result);
 for(const privateValue of ['Synthetic Example','SYNTHETIC-123','Testing','synthetic secret'])assert.equal(output.includes(privateValue),false);
});
test('250-row chunks are deterministic and distinguish a single changed process',()=>{
 const db={recruitmentCases:Array.from({length:501},(_,i)=>({id:'SYN-'+i,value:i})),visaRecords:[],campaigns:[],ceoCases:[],customStages:[],meta:{audit:[]}};
 const left=fingerprintSections(db);
 assert.equal(left.chunkSha256.recruitmentCases.length,3);
 db.recruitmentCases[266].value=999;
 const right=fingerprintSections(db);
 assert.equal(left.chunkSha256.recruitmentCases[0],right.chunkSha256.recruitmentCases[0]);
 assert.notEqual(left.chunkSha256.recruitmentCases[1],right.chunkSha256.recruitmentCases[1]);
 assert.equal(left.chunkSha256.recruitmentCases[2],right.chunkSha256.recruitmentCases[2]);
});
