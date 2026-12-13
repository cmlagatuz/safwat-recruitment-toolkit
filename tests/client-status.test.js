const test = require('node:test');
const assert = require('node:assert/strict');
const reports = require('../public/js/client-status-core.js');

const db = {
  recruitmentCases: [
    { id: 'A-001', client: 'Alpha Client', name: 'Alice Private Applicant',
      stage: 'DEPLOYED', position: 'Electrician', nationality: 'FILIPINO',
      linkedVisaId: 'V-01', passport: 'SECRET-PASSPORT-ALPHA', basicSalary: 975,
      requestDate: '2026-09-10', updatedAt: '2026-12-01', dateOfferSent: '2026-10-02',
      dateArrivalKsa: '2026-11-28' },
    { id: 'A-002', client: 'Alpha Client', name: 'Bryn Private Applicant',
      stage: 'MEDICAL ON PROGRESS', position: 'Nurse', nationality: 'INDIAN',
      linkedVisaId: 'V-02', updatedAt: '2026-12-02' },
    { id: 'B-001', client: 'Beta Client', name: 'Other Client Secret Applicant',
      stage: 'OFFER SIGNING', linkedVisaId: 'V-02', passport: 'SECRET-PASSPORT-BETA' },
    { id: 'U-001', client: '', name: 'Unassigned Private Applicant', stage: 'DEPLOYED' }
  ],
  visaRecords: [
    { id: 'V-01', client: 'Alpha Client', statusVisa: 'USED',
      linkedRecruitmentCaseId: 'A-001', visaDocumentNumber: 'SECRET-VISA-001' },
    { id: 'V-02', client: 'Beta Client', statusVisa: 'ALLOCATED',
      linkedRecruitmentCaseId: 'B-001', visaDocumentNumber: 'SECRET-VISA-002' },
    { id: 'V-03', client: 'Alpha Client', statusVisa: 'UNUSED',
      visaDocumentNumber: 'SECRET-VISA-003' }
  ]
};

test('R-05 includes only assigned client groups and counts recorded stages/statuses', () => {
  const clients = reports.listClients(db);
  assert.deepEqual(clients.map(c => c.client), ['Alpha Client', 'Beta Client']);
  assert.deepEqual(clients.find(c => c.client === 'Alpha Client'), {
    client: 'Alpha Client', candidates: 2, active: 1, deployed: 1, closed: 0,
    visas: 2, visaUnused: 1, visaAllocated: 0, visaUsed: 1, arrived: 1
  });
});

test('R-05 redacts names and secrets and forbids cross-client visa joins', () => {
  const report = reports.snapshot(db, { client: 'Alpha Client' });
  assert.equal(report.rows.length, 2);
  assert.equal(report.includeNames, false);
  assert.equal(report.rows[0].name, '');
  assert.equal(report.rows[0].visaStatus, 'USED');
  assert.equal(report.rows[1].visaStatus, 'Not linked', 'other client visa must never match by ID');
  assert.equal(report.rows[0].milestones.find(m => m.label === 'Offer sent').date, '2026-10-02');
  assert.equal(report.rows[1].milestones.find(m => m.label === 'Medical result').date, '');
  const rendered = JSON.stringify(report) + reports.exportHtml(report);
  for (const secret of ['Alice Private Applicant', 'Bryn Private Applicant',
    'Other Client Secret Applicant', 'Unassigned Private Applicant',
    'SECRET-PASSPORT-ALPHA', 'SECRET-PASSPORT-BETA',
    'SECRET-VISA-001', 'SECRET-VISA-002', 'SECRET-VISA-003', '975',
    'A-001', 'B-001', 'V-01', 'V-02']) {
    assert.equal(rendered.includes(secret), false, 'secret escaped export: ' + secret);
  }
  assert.match(reports.summaryText(report), /Alpha Client/);
  assert.doesNotMatch(reports.summaryText(report), /Alice/);
  assert.match(rendered, /Linked visa status/);
  assert.doesNotMatch(rendered, /<script/i);
  assert.doesNotMatch(rendered, /<iframe/i);
});

test('R-05 explicit includeNames enables a scoped recipient snapshot only', () => {
  const report = reports.snapshot(db, { client: 'Alpha Client', includeNames: true });
  assert.equal(report.rows[0].name, 'Alice Private Applicant');
  const html = reports.exportHtml(report);
  assert.match(html, /Alice Private Applicant/);
  assert.match(html, /Bryn Private Applicant/);
  assert.doesNotMatch(html, /Other Client Secret Applicant/);
  assert.doesNotMatch(html, /SECRET-PASSPORT/);
  assert.doesNotMatch(html, /SECRET-VISA/);
  assert.doesNotMatch(html, /basicSalary/);
  assert.equal(report.rows[0].milestones.filter(m => m.date).length, 2);
});

test('R-05 HTML escapes malicious client and candidate names without embedded scripts', () => {
  const hostile = '<img src=x onerror=alert(1)>';
  const tampered = {
    recruitmentCases: [{ id: 'ONE', name: hostile, client: hostile, stage: 'OFFER SIGNING' }],
    visaRecords: []
  };
  const html = reports.exportHtml(reports.snapshot(tampered,
    { client: hostile, includeNames: true }));
  assert.match(html, /&lt;img/);
  assert.doesNotMatch(html, /<img/i);
  assert.doesNotMatch(html, /<script/i);
  assert.match(html, /Content-Security-Policy/);
});

test('R-05 requires valid loaded data and one exactly matched client', () => {
  assert.throws(() => reports.listClients(null), /Load the shared/);
  assert.throws(() => reports.snapshot(db, { client: 'Not assigned' }), /Choose one/);
  assert.throws(() => reports.snapshot(db, { client: '' }), /Choose one/);
  assert.throws(() => reports.snapshot(db, { client: 'Alpha' }), /Choose one/);
  assert.deepEqual(reports.listClients({ recruitmentCases: [], visaRecords: [] }), []);
});
