const test = require('node:test');
const assert = require('node:assert/strict');
const core = require('../public/js/toolkit-core');
const handover = require('../public/js/hrms-handover-core');
test('deployment handover counts cases, not candidate identities or employee headcount', () => {
  const input = [
    { stage:'DEPLOYED',client:' A ',name:'Private Candidate',passport:'private',candidateProfileId:'same',dateArrivalKsa:'2026-01-01',dateWorkStarted:'2026-01-02' },
    { stage:'ACTIVE',client:'A',candidateProfileId:'same',dateArrivalKsa:'2026-02-30',dateWorkStarted:'' },
    { stage:'TRANSFERRED',client:'B',dateArrivalKsa:'2026-01-03' },
    { stage:'DEPLOYED APPLICANTS',client:'',dateWorkStarted:'2026-01-05' },
    { stage:'REJECTED',client:'A' }, { stage:'PENDING OFFER LETTER',client:'A' },null
  ];
  const snapshot = JSON.stringify(input);
  const model = handover.summarize(input,core);
  assert.deepEqual(model.totals,{cases:4,clients:2,arrivalMissing:2,workStartMissing:2});
  assert.deepEqual(model.rows[0],{client:'A',cases:2,arrivalRecorded:1,workStartRecorded:1});
  assert.equal(JSON.stringify(input),snapshot);
  assert.doesNotMatch(JSON.stringify(model),/Private Candidate|passport|candidateProfileId|private/);
});
test('client filters, sorting, missing date review and empty snapshots', () => {
  const model = handover.summarize([
    { stage:'DEPLOYED',client:'Alpha',dateArrivalKsa:'2026-01-01',dateWorkStarted:'2026-01-02' },
    { stage:'DEPLOYED',client:'Beta' },{ stage:'DEPLOYED',client:'Beta' },
    { stage:'DEPLOYED',client:'<img src=x onerror=x>' },{ stage:'DEPLOYED',client:'عميل' }
  ],core);
  assert.equal(handover.selectRows(model,{sort:'cases'})[0].client,'Beta');
  assert.equal(handover.selectRows(model,{sort:'missing'})[0].client,'Beta');
  assert.equal(handover.selectRows(model,{query:'ALP'})[0].client,'Alpha');
  assert.equal(handover.selectRows(model,{query:'عميل'})[0].client,'عميل');
  assert.equal(handover.selectRows(model,{missingOnly:true}).some(r=>r.client==='Alpha'),false);
  assert.equal(handover.selectRows(model,{query:'<img'})[0].client,'<img src=x onerror=x>');
  assert.deepEqual(handover.summarize(null,core),{ rows:[],totals:{cases:0,clients:0,arrivalMissing:0,workStartMissing:0} });
});
