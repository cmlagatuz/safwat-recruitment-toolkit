'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const review = require('../public/js/hrms-client-review-core.js');

test('labels normalize case, unicode width and spacing, but not punctuation', () => {
  assert.equal(review.keyOf('  DEMO  Client\tA  '), 'demo client a');
  assert.equal(review.keyOf('ＤＥＭＯ Client A'), 'demo client a');
  assert.notEqual(review.keyOf('Demo Client-A'), review.keyOf('Demo Client A'));
  assert.equal(review.keyOf(null), '');
});
test('review groups never auto-create canonical clients or claim matches approved', () => {
  const input = [
    { source: 'case', label: ' DEMO Client  A ' },
    { source: 'visa', label: 'demo client a' },
    { source: 'case', label: 'DEMO Client-B' },
    { source: 'visa', label: ' ' }
  ];
  const before = JSON.stringify(input);
  const groups = review.reviewGroups(input);
  assert.equal(groups.length, 2);
  const a = groups.find(g => g.normalizedKey === 'demo client a');
  assert.deepEqual(a.sources, ['case', 'visa']);
  assert.equal(a.occurrences, 2);
  assert.equal(a.status, 'requires-review');
  assert.equal(JSON.stringify(input), before);
  assert.equal(Object.prototype.hasOwnProperty.call(a, 'clientId'), false);
});
test('client mapping requires review evidence, rejects conflicting aliases', () => {
  const yes = { label: 'Demo Client A', clientId: 'synthetic-client-id', approved: true, evidenceId: 'review-1' };
  assert.deepEqual(review.validateReviewedAssignments([yes]), { valid: true, errors: [], reviewedCount: 1 });
  assert.equal(review.validateReviewedAssignments([{ ...yes, approved: false }]).valid, false);
  assert.equal(review.validateReviewedAssignments([{ ...yes, evidenceId: '' }]).valid, false);
  assert.equal(review.validateReviewedAssignments([yes, { ...yes, label: ' demo client   a ', clientId: 'other-client' }]).valid, false);
  assert.equal(review.validateReviewedAssignments([{ ...yes, label: '' }]).valid, false);
});
test('invalid samples are rejected instead of guessed', () => {
  assert.throws(() => review.reviewGroups([{source:'case',label:null}]), TypeError);
  assert.throws(() => review.reviewGroups([{source:'employee',label:'A'}]), TypeError);
  assert.throws(() => review.validateReviewedAssignments('mapping'), TypeError);
});

test('authorized review summary counts recurring profiles and quarantined directions without guessing clients', () => {
  const db = {
    recruitmentCases: [
      { id:'RC-A',candidateProfileId:'PROFILE-1',client:'Demo Client',linkedVisaId:'[Link requires review]' },
      { id:'RC-B',candidateProfileId:'PROFILE-1',client:' demo client ' },
      { id:'RC-A',candidateProfileId:'PROFILE-2',client:'Another Client' },
      { id:'RC-C',client:'Another Client' }
    ],
    visaRecords: [
      { id:'VR-A',client:'Demo Client',linkedRecruitmentCaseId:'[Link requires review]' },
      { id:'VR-B',client:'Another Client' }
    ]
  };
  const before=JSON.stringify(db);
  const result=review.analyzeWorkspace(db);
  assert.equal(result.caseCount,4);
  assert.equal(result.visaCount,2);
  assert.equal(result.uniqueCandidateProfiles,2,'Repeat processes share one permanent Candidate ID');
  assert.equal(result.missingCandidateIds,1);
  assert.equal(result.reusedCaseIdCount,1,'Repeated business IDs remain separate rows');
  assert.equal(result.quarantinedRawLinkDirections,2,'Protected historical references remain unaltered');
  assert.equal(result.groups.length,2);
  assert.deepEqual(result.groups.find(g=>g.normalizedKey==='demo client').sourceCounts,{case:2,visa:1});
  assert.ok(result.groups.every(g=>g.status==='requires-review'));
  assert.equal(JSON.stringify(db),before,'Review must never change source records');
});
