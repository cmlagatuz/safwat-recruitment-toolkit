/* R-05: client-scoped recruitment and visa status snapshots.
   No persistence, network or access grants. Server permissions remain authoritative. */
(function (root, factory) {
  'use strict';
  const core = typeof module === 'object' && module.exports
    ? require('./toolkit-core.js') : root.SafwatCore;
  const api = factory(core);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SafwatClientStatusCore = api;
})(typeof window !== 'undefined' ? window : this, function (C) {
  'use strict';
  if (!C) throw Error('SafwatCore is required for client status reports.');
  const DEPLOYED = 'deployed';
  const STAGES = Object.freeze([
    ['dateOfferSent', 'Offer sent'],
    ['dateOfferSigned', 'Offer signed'],
    ['dateMedicalResult', 'Medical result'],
    ['dateVisaIssued', 'Visa issued'],
    ['dateArrivalKsa', 'Arrived in Saudi Arabia'],
    ['dateWorkStarted', 'Work started']
  ]);
  const norm = value => String(value == null ? '' : value).trim();
  const text = value => norm(value).slice(0, 240);
  const clientOf = row => norm(row && row.client);
  const statusOf = row => norm(row && row.statusVisa).toUpperCase() || 'NOT RECORDED';
  const stageOf = row => text(row && row.stage) || 'Not recorded';
  const dateOf = value => C.isoDate(value) || '';
  const sortText = (a, b) => a.localeCompare(b, 'en', { sensitivity: 'base' });
  function requireDb(db) {
    if (!db || !Array.isArray(db.recruitmentCases) || !Array.isArray(db.visaRecords)) {
      throw Error('Load the shared recruitment database before preparing a report.');
    }
    return db;
  }
  function emptySummary(client) {
    return { client, candidates: 0, active: 0, deployed: 0, closed: 0,
      visas: 0, visaUnused: 0, visaAllocated: 0, visaUsed: 0, arrived: 0 };
  }
  function listClients(db) {
    requireDb(db);
    const result = new Map();
    function group(row) {
      const client = clientOf(row);
      if (!client) return null; // Never offer unassigned records for recipient exports.
      if (!result.has(client)) result.set(client, emptySummary(client));
      return result.get(client);
    }
    for (const row of db.recruitmentCases) {
      if (!row) continue;
      const g = group(row);
      if (!g) continue;
      g.candidates++;
      const bucket = C.state(row.stage);
      g[bucket]++;
      if (dateOf(row.dateArrivalKsa)) g.arrived++;
    }
    for (const row of db.visaRecords) {
      if (!row) continue;
      const g = group(row);
      if (!g) continue;
      g.visas++;
      const status = statusOf(row);
      if (status === 'UNUSED') g.visaUnused++;
      if (status === 'ALLOCATED') g.visaAllocated++;
      if (status === 'USED') g.visaUsed++;
    }
    return [...result.values()].sort((a, b) => sortText(a.client, b.client));
  }
  function snapshot(db, options) {
    requireDb(db);
    const selected = norm(options && options.client);
    if (!selected || !listClients(db).some(g => g.client === selected)) {
      throw Error('Choose one assigned client before preparing a status report.');
    }
    const includeNames = options && options.includeNames === true;
    const cases = db.recruitmentCases.filter(row => row && clientOf(row) === selected);
    const visas = db.visaRecords.filter(row => row && clientOf(row) === selected);
    const summary = listClients(db).find(group => group.client === selected);
    const stageMap = new Map(), visaMap = new Map(), byVisaId = new Map(), byCaseId = new Map();
    for (const row of visas) {
      const status = statusOf(row);
      visaMap.set(status, (visaMap.get(status) || 0) + 1);
      if (norm(row.id)) byVisaId.set(norm(row.id), row);
      if (norm(row.linkedRecruitmentCaseId) && !byCaseId.has(norm(row.linkedRecruitmentCaseId))) {
        byCaseId.set(norm(row.linkedRecruitmentCaseId), row);
      }
    }
    // A visa is matched only when the client scope agrees and an explicit record ID links it.
    const ordered = cases.slice().sort((a, b) => sortText(norm(a.id), norm(b.id)));
    const rows = ordered.map((row, index) => {
      const stage = stageOf(row);
      stageMap.set(stage, (stageMap.get(stage) || 0) + 1);
      const matchingVisa = (norm(row.linkedVisaId) && byVisaId.get(norm(row.linkedVisaId))) ||
        (norm(row.id) && byCaseId.get(norm(row.id))) || null;
      const milestones = STAGES.map(([field, label]) => ({ label, date: dateOf(row[field]) }));
      return {
        reference: 'Applicant ' + String(index + 1).padStart(3, '0'),
        name: includeNames ? (text(row.name) || '(Unnamed)') : '',
        nationality: text(row.nationality) || '—',
        position: text(row.position) || '—',
        stage,
        visaStatus: matchingVisa ? statusOf(matchingVisa) : 'Not linked',
        lastUpdated: dateOf(row.updatedAt) || dateOf(row.createdAt) || dateOf(row.requestDate),
        milestones
      };
    });
    const generatedAt = new Date();
    const riyadh = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Riyadh', day: '2-digit', month: 'short',
      year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false
    }).format(generatedAt);
    return {
      client: selected, summary, includeNames, generatedAt: generatedAt.toISOString(),
      generatedLabel: riyadh + ' Riyadh',
      stages: [...stageMap].map(([label, count]) => ({ label, count }))
        .sort((a, b) => b.count - a.count || sortText(a.label, b.label)),
      visaStatuses: [...visaMap].map(([label, count]) => ({ label, count }))
        .sort((a, b) => b.count - a.count || sortText(a.label, b.label)),
      rows
    };
  }
  function summaryText(report) {
    if (!report || !report.summary) throw Error('Choose a client report.');
    const s = report.summary;
    return 'SAFWAT — ' + report.client + ' | Status as of ' + report.generatedLabel +
      '\nApplicants: ' + s.candidates + ' | Active: ' + s.active +
      ' | Deployed: ' + s.deployed + ' | Closed: ' + s.closed +
      '\nVisas: ' + s.visas + ' | Unused: ' + s.visaUnused +
      ' | Allocated: ' + s.visaAllocated + ' | Used: ' + s.visaUsed +
      '\nArrivals with recorded dates: ' + s.arrived +
      '\nSource: loaded Safwat records. This is a snapshot, not live portal access.';
  }
  function exportHtml(report) {
    if (!report || !Array.isArray(report.rows)) throw Error('Prepare a client report before exporting.');
    const h = C.escapeHtml;
    const cells = values => values.map(value => '<td>' + h(value == null || value === '' ? '—' : value) + '</td>').join('');
    const metric = (label, value) => '<div class="metric"><strong>' + h(value) +
      '</strong><span>' + h(label) + '</span></div>';
    const s = report.summary;
    const metrics = [['Applicants', s.candidates], ['Active', s.active], ['Deployed', s.deployed],
      ['Closed', s.closed], ['Visa records', s.visas], ['Unused visas', s.visaUnused],
      ['Allocated visas', s.visaAllocated], ['Used visas', s.visaUsed],
      ['Recorded arrivals', s.arrived]].map(pair => metric(pair[0], pair[1])).join('');
    const statuses = list => list.length ? list.map(x => '<li>' + h(x.label) +
      ' <strong>' + h(x.count) + '</strong></li>').join('') : '<li>No records</li>';
    const namesHead = report.includeNames ? '<th>Candidate</th>' : '';
    const table = report.rows.map(row => {
      const dated = row.milestones.filter(m => m.date).map(m => m.label + ': ' + m.date).join('; ') || 'No milestone dates recorded';
      return '<tr>' + cells([row.reference]) +
        (report.includeNames ? cells([row.name]) : '') +
        cells([row.position, row.nationality, row.stage, row.visaStatus, row.lastUpdated, dated]) + '</tr>';
    }).join('');
    // Deliberately self-contained: no scripts, links, remote assets, raw record IDs or hidden fields.
    return '<!doctype html><html lang="en"><head><meta charset="utf-8">' +
      '<meta name="viewport" content="width=device-width,initial-scale=1">' +
      '<meta http-equiv="Content-Security-Policy" content="default-src &#39;none&#39;; style-src &#39;unsafe-inline&#39;; base-uri &#39;none&#39;; form-action &#39;none&#39;">' +
      '<title>SAFWAT Client Status — ' + h(report.client) + '</title><style>' +
      'body{font:14px system-ui,sans-serif;margin:0 auto;padding:32px;max-width:1180px;color:#14242e}' +
      'h1,h2{margin:0 0 12px}header{border-bottom:4px solid #bd9a55;margin-bottom:25px;padding-bottom:16px}' +
      'header p,.note{color:#51616a}h2{margin-top:30px;font-size:18px}.metrics{display:grid;grid-template-columns:repeat(3,1fr);gap:12px}' +
      '.metric{background:#eef2f3;border:1px solid #d3dfe4;padding:14px;border-radius:7px}' +
      '.metric strong{display:block;font-size:24px}.metric span{font-size:12px}' +
      'ul{padding-left:19px;columns:2}li{padding:5px 0}li strong{margin-left:12px}' +
      'table{width:100%;border-collapse:collapse;font-size:12px}th,td{text-align:left;vertical-align:top;border-bottom:1px solid #cbd5da;padding:9px;overflow-wrap:anywhere}' +
      'thead{background:#193342;color:#fff}tr{break-inside:avoid}footer{margin-top:28px;font-size:12px;color:#52616b}' +
      '@media(max-width:720px){body{padding:12px}.metrics{grid-template-columns:repeat(2,1fr)}table{display:block;overflow:auto}ul{columns:1}}' +
      '@media print{body{max-width:none;padding:0}@page{size:A4 landscape;margin:12mm}.metrics{grid-template-columns:repeat(5,1fr)}}' +
      '</style></head><body><header><h1>SAFWAT | Recruitment &amp; Visa Status</h1><h2>' +
      h(report.client) + '</h2><p>Prepared ' + h(report.generatedLabel) +
      ' · Approved recipient snapshot · Not a live status page</p></header>' +
      '<section><h2>Overall progress</h2><div class="metrics">' + metrics + '</div></section>' +
      '<section><h2>Recruitment stages</h2><ul>' + statuses(report.stages) + '</ul></section>' +
      '<section><h2>Visa inventory status</h2><ul>' + statuses(report.visaStatuses) + '</ul></section>' +
      '<section><h2>Applicant progress</h2><p class="note">Visa status describes the linked visa record, not embassy approval or actual issuance. ' +
      'Milestone dates appear only if recorded in Safwat; blanks do not imply completion.</p>' +
      '<table><thead><tr><th>Reference</th>' + namesHead +
      '<th>Position</th><th>Nationality</th><th>Recruitment stage</th><th>Linked visa status</th>' +
      '<th>Last record update</th><th>Recorded milestones</th></tr></thead><tbody>' + table +
      '</tbody></table></section><footer>Confidential client update. Share only with the intended authorized recipient. ' +
      'Information reflects the selected Safwat database snapshot at generation time. ' +
      'No passports, visa numbers, contact details, financial data or original documents are included.</footer></body></html>';
  }
  return Object.freeze({ listClients, snapshot, summaryText, exportHtml });
});
