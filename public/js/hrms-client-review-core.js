/* SAFWAT HRMS Phase 2: pure client-label review utilities.
   This module NEVER creates clients, writes data, or resolves ambiguous labels.
   It does not consider identical text sufficient proof of the same legal client. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SafwatHrmsClientReview = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  function keyOf(label) {
    if (typeof label !== 'string') return '';
    return label.normalize('NFKC').replace(/\s+/gu, ' ').trim().toLocaleLowerCase('en');
  }
  function reviewGroups(entries) {
    if (!Array.isArray(entries)) throw new TypeError('Expected client-label samples');
    const groups = new Map();
    for (const e of entries) {
      if (!e || typeof e.label !== 'string' || !['case', 'visa'].includes(e.source))
        throw new TypeError('Expected source case/visa and a string label');
      const key = keyOf(e.label);
      if (!key) continue;
      let item = groups.get(key);
      if (!item) { item = { key, labels: new Set(), sources: new Set(), occurrences: 0, sourceCounts: { case: 0, visa: 0 } }; groups.set(key, item); }
      item.labels.add(e.label); item.sources.add(e.source); item.occurrences += 1; item.sourceCounts[e.source] += 1;
    }
    return [...groups.values()].sort((a, b) => a.key.localeCompare(b.key)).map(g => ({
      normalizedKey: g.key,
      observedLabels: [...g.labels].sort(),
      sources: [...g.sources].sort(),
      occurrences: g.occurrences,
      sourceCounts: { ...g.sourceCounts },
      // Even an exact match requires reviewed legal-client evidence.
      status: 'requires-review'
    }));
  }
  function validateReviewedAssignments(assignments) {
    if (!Array.isArray(assignments)) throw new TypeError('Expected reviewed mappings');
    const approved = new Map(), errors = [];
    for (const item of assignments) {
      if (!item || typeof item.label !== 'string' || typeof item.clientId !== 'string') {
        errors.push('Malformed mapping entry'); continue;
      }
      const key = keyOf(item.label), id = item.clientId.trim();
      if (!key || !id || item.approved !== true || !item.evidenceId || !String(item.evidenceId).trim()) {
        errors.push('Mapping must have client, review approval and evidence'); continue;
      }
      if (approved.has(key) && approved.get(key) !== id) {
        errors.push('Conflicting reviewed client identities for the same normalized alias'); continue;
      }
      approved.set(key, id);
    }
    return { valid: errors.length === 0, errors, reviewedCount: approved.size };
  }
  function analyzeWorkspace(db) {
    const cases = Array.isArray(db?.recruitmentCases) ? db.recruitmentCases.filter(Boolean) : [];
    const visas = Array.isArray(db?.visaRecords) ? db.visaRecords.filter(Boolean) : [];
    const profiles = new Set(), processIds = new Set();
    let missingCandidateIds = 0, reusedCaseIdCount = 0, quarantined = 0;
    const labels = [];
    for (const row of cases) {
      if (typeof row.candidateProfileId === 'string' && row.candidateProfileId.trim()) profiles.add(row.candidateProfileId);
      else missingCandidateIds++;
      if (typeof row.id === 'string' && row.id.trim()) {
        if (processIds.has(row.id)) reusedCaseIdCount++;
        processIds.add(row.id);
      }
      if (typeof row.linkedVisaId === 'string' && row.linkedVisaId.startsWith('[Link requires review]')) quarantined++;
      labels.push({ source: 'case', label: String(row.client || '') });
    }
    for (const row of visas) {
      if (typeof row.linkedRecruitmentCaseId === 'string' && row.linkedRecruitmentCaseId.startsWith('[Link requires review]')) quarantined++;
      labels.push({ source: 'visa', label: String(row.client || '') });
    }
    return {
      caseCount: cases.length, visaCount: visas.length, uniqueCandidateProfiles: profiles.size,
      missingCandidateIds, reusedCaseIdCount, quarantinedRawLinkDirections: quarantined,
      groups: reviewGroups(labels)
    };
  }
  return Object.freeze({ keyOf, reviewGroups, validateReviewedAssignments, analyzeWorkspace });
});
