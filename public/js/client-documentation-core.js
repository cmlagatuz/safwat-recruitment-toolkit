/* R-05 Level 2/3: authenticated staff-only visa/recruitment documentation viewer.
 * All values derive from existing records. This module never grants access,
 * uploads documents, writes to RTDB, or assumes missing events are complete. */
(function (root, factory) {
  'use strict';
  const core = (typeof module === 'object' && module.exports)
    ? require('./toolkit-core.js') : root.SafwatCore;
  const api = factory(core);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SafwatDocumentationCore = api;
})(typeof window !== 'undefined' ? window : this, function (C) {
  'use strict';
  if (!C) throw new Error('SafwatCore must load before the documentation tracker.');
  const unknown = 'Not recorded';
  const restricted = 'Restricted';
  const trim = value => String(value == null ? '' : value).trim().slice(0, 240);
  const date = value => C.isoDate(value) || '';
  const first = (record, keys) => {
    for (const key of keys) {
      const value = trim(record && record[key]);
      if (value) return value;
    }
    return '';
  };
  const firstDate = (record, keys) => {
    for (const key of keys) {
      const result = date(record && record[key]);
      if (result) return result;
    }
    return '';
  };
  const show = value => value || unknown;
  const clientOf = record => trim(record && record.client);
  const compare = (a, b) => a.localeCompare(b, 'en', { sensitivity: 'base' });
  const same = (db, client) => {
    if (!db || !Array.isArray(db.recruitmentCases) || !Array.isArray(db.visaRecords)) {
      throw new Error('Load the authorized recruitment database to view tracking.');
    }
    const selected = trim(client);
    if (!selected) throw new Error('Choose exactly one client.');
    const cases = db.recruitmentCases.filter(row => row && clientOf(row) === selected)
      .sort((a, b) => compare(trim(a.id), trim(b.id)));
    const visas = db.visaRecords.filter(row => row && clientOf(row) === selected);
    if (!cases.length && !visas.length) throw new Error('No records belong to this client.');
    return { selected, cases, visas };
  };
  function linkedVisa(caseRow, visas) {
    const cid = trim(caseRow.id), vid = trim(caseRow.linkedVisaId);
    // An explicit 1:1 link must not conflict with the reciprocal link.
    const exact = vid ? visas.filter(v => trim(v.id) === vid &&
      (!trim(v.linkedRecruitmentCaseId) || trim(v.linkedRecruitmentCaseId) === cid)) : [];
    if (exact.length === 1) return exact[0];
    if (exact.length > 1) return null;
    const reverse = cid ? visas.filter(v => trim(v.linkedRecruitmentCaseId) === cid &&
      (!vid || trim(v.id) === vid)) : [];
    return reverse.length === 1 ? reverse[0] : null;
  }
  function buildRow(c, v, index, includeNames, reveal) {
    const recordedDate = (record, keys) => show(firstDate(record, keys));
    const tracked = (record, keys) => show(first(record, keys));
    const privateText = (record, keys) => reveal ? tracked(record, keys) : restricted;
    const privateDate = (record, keys) => reveal ? recordedDate(record, keys) : restricted;
    const caseStage = tracked(c, ['stage']);
    const visaStatus = v ? tracked(v, ['statusVisa']) : 'Not linked';
    const name = includeNames ? show(first(c, ['name'])) : 'Hidden';
    return {
      ordinal: index,
      reference: 'Applicant ' + String(index + 1).padStart(3, '0'),
      uid: reveal ? show(first(c, ['id'])) : 'Applicant ' + String(index + 1).padStart(3, '0'),
      name, position: tracked(c, ['position']), nationality: tracked(c, ['nationality']),
      passport: privateText(c, ['passport']),
      birthDate: privateDate(c, ['birthDate', 'dateOfBirth']),
      passportIssue: privateDate(c, ['passportIssueDate', 'passportDateOfIssue']),
      passportExpiry: privateDate(c, ['passportExpiryDate', 'passportExpirationDate']),
      medicalFit: privateDate(c, ['medicalFitDate']),
      medicalExpiry: privateDate(c, ['medicalExpiryDate']),
      police: tracked(c, ['policeClearanceStatus']),
      tasheer: tracked(c, ['tasheerStatus']),
      mofa: tracked(c, ['mofaStatus']),
      expectedStamp: recordedDate(c, ['expectedVisaStampingDate', 'expectedVisaStampDate']),
      actualStamp: v ? recordedDate(v, ['visaStampingDate', 'candidateVisaDate']) : unknown,
      individualVisa: v ? privateText(v, ['visaNumber']) : 'Not linked',
      visaExpiry: v ? recordedDate(v, ['candidateVisaExpiration']) : 'Not linked',
      training: tracked(c, ['trainingFingerStatus', 'biometricsStatus']),
      manpower: tracked(c, ['manpowerStatus']),
      probableFlight: recordedDate(c, ['probableFlightDate', 'expectedFlightDate']),
      confirmedFlight: recordedDate(c, ['confirmedFlightDate']),
      agency: show(first(c, ['agency']) || first(v, ['registeredAgencyName'])),
      stage: caseStage,
      visaStatus,
      medicalResult: privateDate(c, ['dateMedicalResult']),
      offerSent: recordedDate(c, ['dateOfferSent']),
      offerSigned: recordedDate(c, ['dateOfferSigned']),
      caseVisaIssued: recordedDate(c, ['dateVisaIssued']),
      arrival: show(firstDate(c, ['dateArrivalKsa']) || firstDate(v, ['arrivalDate'])),
      workStarted: recordedDate(c, ['dateWorkStarted']),
      recordUpdated: show(firstDate(c, ['updatedAt', 'createdAt', 'requestDate'])),
      qiwaDate: v ? recordedDate(v, ['qiwaVisaDate']) : 'Not linked',
      qiwaExpiry: v ? recordedDate(v, ['expirationDate']) : 'Not linked',
      visaCategory: v ? tracked(v, ['visaCategory']) : 'Not linked',
      sponsor: v ? tracked(v, ['sponsor']) : 'Not linked',
      mofaApplication: v ? privateText(v, ['mofaApplicationNumber']) : 'Not linked',
      visaDocument: v ? privateText(v, ['visaDocumentNumber']) : 'Not linked',
      visaDelegation: v ? privateText(v, ['visaDelegationNumber']) : 'Not linked',
      agencyDelegation: v ? privateText(v, ['agencyDelegationNumber']) : 'Not linked',
      visaAttachment: v && trim(v.visaCopyFileName) ? 'Referenced in local attachment folder (not included)' : 'None referenced'
    };
  }
  const columns = Object.freeze([
    ['uid', 'UID'], ['name', 'Name'], ['position', 'Position'], ['passport', 'Passport No.'],
    ['birthDate', 'Birth Date'], ['passportIssue', 'Passport Issue Date'],
    ['passportExpiry', 'Passport Expiry Date'], ['medicalFit', 'Medical Fit Date'],
    ['medicalExpiry', 'Medical Expiry Date'], ['police', 'Police Clearance'],
    ['tasheer', 'Tasheer'], ['mofa', 'MOFA'], ['expectedStamp', 'Expected Visa Stamping'],
    ['actualStamp', 'Visa Stamping / Candidate Visa Date'],
    ['individualVisa', 'Individual Visa Number'], ['visaExpiry', 'Visa Expiry Date'],
    ['training', 'Training / Finger'], ['manpower', 'Manpower Status'],
    ['probableFlight', 'Probable Flight Date'], ['confirmedFlight', 'Confirmed Flight Date'],
    ['agency', 'Agent / Office'], ['stage', 'Recruitment Stage'],
    ['visaStatus', 'Visa Inventory Status']
  ]);
  function tracking(db, options) {
    const { selected, cases, visas } = same(db, options && options.client);
    const includeNames = !!(options && options.includeNames === true);
    const reveal = !!(options && options.revealIdentifiers === true);
    return {
      client: selected,
      columns,
      rows: cases.map((record, index) => buildRow(record, linkedVisa(record, visas), index, includeNames, reveal)),
      count: cases.length, includeNames, revealIdentifiers: reveal
    };
  }
  const sections = Object.freeze([
    ['Applicant and recruitment', [
      ['uid', 'Source case ID / UID'], ['name', 'Candidate name'],
      ['position', 'Position'], ['nationality', 'Nationality'], ['stage', 'Recruitment stage'],
      ['agency', 'Agent / office'], ['recordUpdated', 'Last record activity']
    ]],
    ['Passport and clearance', [
      ['passport', 'Passport number'], ['birthDate', 'Date of birth'],
      ['passportIssue', 'Passport issued'], ['passportExpiry', 'Passport expires'],
      ['police', 'Police clearance'], ['medicalFit', 'Medical fit date'],
      ['medicalExpiry', 'Medical expiry'], ['medicalResult', 'Medical result date'],
      ['tasheer', 'Tasheer'], ['training', 'Training / fingerprint']
    ]],
    ['Visa processing', [
      ['visaStatus', 'Visa inventory status'], ['visaCategory', 'Visa category'],
      ['sponsor', 'Visa sponsor'], ['mofa', 'MOFA status'],
      ['mofaApplication', 'MOFA application number'], ['visaDocument', 'Visa document number'],
      ['visaDelegation', 'Visa delegation number'], ['agencyDelegation', 'Agency delegation number'],
      ['expectedStamp', 'Expected stamping date'], ['actualStamp', 'Candidate visa date / stamping'],
      ['individualVisa', 'Individual visa number'], ['visaExpiry', 'Candidate visa expiry'],
      ['qiwaDate', 'Qiwa visa date'], ['qiwaExpiry', 'Qiwa visa expiry'],
      ['visaAttachment', 'Visa copy reference (no document download)']
    ]],
    ['Mobilization', [
      ['manpower', 'Manpower status'], ['probableFlight', 'Probable flight'],
      ['confirmedFlight', 'Confirmed flight'], ['arrival', 'Recorded arrival'],
      ['workStarted', 'Started work'], ['offerSent', 'Offer sent'], ['offerSigned', 'Offer signed'],
      ['caseVisaIssued', 'Visa issued (case milestone)']
    ]]
  ]);
  function profile(db, options) {
    const model = tracking(db, options);
    const index = Number(options && options.ordinal);
    if (!Number.isSafeInteger(index) || index < 0 || index >= model.rows.length) {
      throw new Error('The selected applicant no longer belongs to this client.');
    }
    const row = model.rows[index];
    const groups = sections.map(([title, fields]) => ({
      title, fields: fields.map(([key, label]) => ({ key, label, value: row[key] }))
    }));
    // A timeline is *only* composed of validated, recorded dates.
    const events = [
      ['Offer sent', row.offerSent], ['Offer signed', row.offerSigned],
      ['Visa issued (case record)', row.caseVisaIssued],
      ['Candidate visa date (visa record)', row.actualStamp],
      ['Arrival', row.arrival], ['Work started', row.workStarted]
    ].filter(event => C.isoDate(event[1])).map(([label, value]) => ({ label, date: value }))
      .sort((a, b) => a.date.localeCompare(b.date) || a.label.localeCompare(b.label));
    return { client: model.client, reference: row.reference, name: row.name,
      stage: row.stage, visaStatus: row.visaStatus, groups, events };
  }
  // Deliberately different from internal profile: no identifiers, dates of birth,
  // medical dates, passports, source IDs, visa numbers or raw record objects.
  const safeColumns = Object.freeze([
    ['reference','Applicant reference'], ['name','Candidate'],
    ['position','Position'], ['nationality','Nationality'],
    ['stage','Recruitment stage'], ['visaStatus','Visa inventory status'],
    ['police','Police clearance'], ['tasheer','Tasheer'], ['mofa','MOFA'],
    ['training','Training / fingerprint'], ['manpower','Manpower status'],
    ['expectedStamp','Expected visa stamping'], ['actualStamp','Candidate visa date (recorded)'],
    ['visaExpiry','Candidate visa expiry'], ['probableFlight','Probable flight'],
    ['confirmedFlight','Confirmed flight'], ['agency','Agent / office'],
    ['recordUpdated','Last record activity']
  ]);
  function exportHtml(db, options) {
    // Always rebuild without sensitive reveal, regardless of the caller's option.
    const report = tracking(db, { client: options && options.client,
      includeNames: options && options.includeNames === true, revealIdentifiers: false });
    const h = C.escapeHtml;
    const allowed = safeColumns.filter(column => report.includeNames || column[0] !== 'name');
    const trs = report.rows.map(row =>
      '<tr>' + allowed.map(([key]) => '<td>' + h(row[key] || unknown) + '</td>').join('') + '</tr>').join('');
    return '<!doctype html><html lang="en"><head><meta charset="utf-8">' +
      '<meta name="viewport" content="width=device-width,initial-scale=1">' +
      '<meta http-equiv="Content-Security-Policy" content="default-src &#39;none&#39;; style-src &#39;unsafe-inline&#39;; base-uri &#39;none&#39;; form-action &#39;none&#39;">' +
      '<title>Safwat client applicant tracking — ' + h(report.client) + '</title>' +
      '<style>body{font:13px system-ui,sans-serif;max-width:1300px;margin:25px auto;color:#23323d}' +
      'header{border-bottom:4px solid #b98a2e;padding-bottom:12px}h1{font-size:23px}' +
      'p{color:#526474}table{border-collapse:collapse;width:100%;font-size:11px}' +
      'th,td{border:1px solid #d3dde0;padding:8px;vertical-align:top;text-align:left;overflow-wrap:anywhere}' +
      'thead{background:#193342;color:white}tr{break-inside:avoid}' +
      '@media print{@page{size:A3 landscape;margin:12mm}body{margin:0;max-width:none}}' +
      '</style></head><body><header><h1>SAFWAT — Visa and Recruitment Tracker</h1>' +
      '<h2>' + h(report.client) + '</h2><p>Snapshot generated ' +
      h(new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Riyadh',
        dateStyle:'medium',timeStyle:'short'}).format(new Date())) +
      ' Riyadh. This is not a live link.</p></header>' +
      '<p>Only records assigned to this client are included. Missing dates and statuses are not assumed complete.' +
      ' Passport numbers, personal dates, medical details, visa numbers, internal identifiers and source documents are excluded.</p>' +
      '<table><thead><tr>' + allowed.map(([,label])=>'<th>'+h(label)+'</th>').join('') +
      '</tr></thead><tbody>' + trs + '</tbody></table>' +
      '<p>Confidential client update — share with an authorized recipient only.</p></body></html>';
  }
  return Object.freeze({ columns, safeColumns, tracking, profile, exportHtml });
});
