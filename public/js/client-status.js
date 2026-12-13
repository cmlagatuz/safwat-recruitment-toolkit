/* R-05: authenticated, read-only client-scoped status reports.
   Exports are deliberate local snapshots, not public links or live database grants. */
(function () {
  'use strict';
  const C = window.SafwatClientStatusCore;
  const panel = document.getElementById('panel-client-status');
  if (!C || !panel) return;
  const $ = id => document.getElementById(id);
  const state = { groups: [], selected: '', report: null, downloadUrl: null };
  function available() {
    return document.body.classList.contains('ent-authenticated') &&
      Array.isArray(window.DB?.recruitmentCases) && Array.isArray(window.DB?.visaRecords);
  }
  function textElement(tag, text, className) {
    const el = document.createElement(tag);
    el.textContent = String(text == null ? '' : text);
    if (className) el.className = className;
    return el;
  }
  function clearExportUrl() {
    if (state.downloadUrl) URL.revokeObjectURL(state.downloadUrl);
    state.downloadUrl = null;
  }
  function clear() {
    clearExportUrl();
    state.groups = []; state.selected = ''; state.report = null;
    $('csSearch').value = ''; $('csRowSearch').value = ''; $('csNames').checked = false;
    $('csProjects').replaceChildren();
    $('csClient').replaceChildren(new Option('Select a client', ''));
    $('csMetrics').replaceChildren();
    $('csStages').replaceChildren();
    $('csVisas').replaceChildren();
    $('csRows').replaceChildren();
    $('csSummary').hidden = true;
    $('csActions').hidden = true;
    $('csStatus').textContent = 'Sign in and load the recruitment database to view client reports.';
    $('csCount').textContent = '';
    $('csRowCount').textContent = '';
  }
  function renderProjects() {
    const phrase = $('csSearch').value.trim().toLowerCase();
    const matches = state.groups.filter(group => group.client.toLowerCase().includes(phrase));
    const container = document.createDocumentFragment();
    for (const group of matches) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'cs-project' + (group.client === state.selected ? ' cs-current' : '');
      button.setAttribute('aria-pressed', String(group.client === state.selected));
      button.append(
        textElement('span', group.client, 'cs-project-name'),
        textElement('strong', String(group.candidates) + ' applicants'),
        textElement('small', String(group.deployed) + ' deployed · ' +
          String(group.visas) + ' visa records')
      );
      button.addEventListener('click', () => {
        if (!available()) return clear();
        state.selected = group.client;
        $('csClient').value = group.client;
        $('csRowSearch').value = '';
        renderSelected();
        renderProjects();
      });
      container.append(button);
    }
    $('csProjects').replaceChildren(container);
    $('csCount').textContent = String(matches.length) + ' clients found. Select one for its report.';
  }
  function listSummary(id, items, empty) {
    const target = $(id);
    target.replaceChildren();
    if (!items.length) { target.append(textElement('p', empty, 'cs-muted')); return; }
    const list = document.createElement('ul');
    for (const entry of items) {
      const item = document.createElement('li');
      item.append(textElement('span', entry.label), textElement('strong', entry.count));
      list.append(item);
    }
    target.append(list);
  }
  function renderRows(all, ignoreFilter) {
    const rows = state.report ? state.report.rows : [];
    const query = ignoreFilter ? '' : $('csRowSearch').value.trim().toLowerCase();
    const matched = rows.filter(row =>
      [row.reference, row.name, row.position, row.nationality, row.stage, row.visaStatus]
        .some(value => value.toLowerCase().includes(query)));
    const display = all ? matched : matched.slice(0, 100);
    const body = document.createDocumentFragment();
    for (const row of display) {
      const tr = document.createElement('tr');
      const cells = [row.reference, row.name || 'Hidden', row.position,
        row.nationality, row.stage, row.visaStatus, row.lastUpdated || '—'];
      for (const value of cells) tr.append(textElement('td', value));
      const dates = row.milestones.filter(m => m.date);
      const td = document.createElement('td');
      if (!dates.length) td.textContent = 'None recorded';
      else {
        const details = document.createElement('details');
        details.append(textElement('summary', String(dates.length) + ' recorded'));
        const list = document.createElement('ul');
        for (const m of dates) list.append(textElement('li', m.label + ': ' + m.date));
        details.append(list); td.append(details);
      }
      tr.append(td); body.append(tr);
    }
    $('csRows').replaceChildren(body);
    $('csRowCount').textContent = String(display.length) + ' shown of ' + matched.length +
      ' matching applicants (' + rows.length + ' total). Downloaded reports include all applicants for the selected client.';
  }
  function renderSelected() {
    if (!available()) return clear();
    clearExportUrl();
    state.report = null;
    $('csSummary').hidden = true;
    $('csActions').hidden = true;
    const selected = state.selected;
    if (!selected) {
      $('csStatus').textContent = 'Choose a client above or from the dropdown to prepare a status report.';
      return;
    }
    try {
      const report = C.snapshot(window.DB, { client: selected, includeNames: $('csNames').checked });
      state.report = report;
      $('csHeading').textContent = report.client;
      $('csPrepared').textContent = 'Generated ' + report.generatedLabel +
        ' from the loaded Safwat records · Refresh after cloud or staff updates.';
      const metrics = [
        ['Applicants', report.summary.candidates], ['Active', report.summary.active],
        ['Deployed', report.summary.deployed], ['Closed', report.summary.closed],
        ['Visas', report.summary.visas], ['Unused visas', report.summary.visaUnused],
        ['Allocated visas', report.summary.visaAllocated], ['Used visas', report.summary.visaUsed],
        ['Arrived (recorded)', report.summary.arrived]
      ];
      const grid = document.createDocumentFragment();
      for (const [label, value] of metrics) {
        const box = textElement('div', '', 'cs-metric');
        box.append(textElement('strong', value), textElement('span', label));
        grid.append(box);
      }
      $('csMetrics').replaceChildren(grid);
      listSummary('csStages', report.stages, 'No recorded recruitment stages.');
      listSummary('csVisas', report.visaStatuses, 'No visa records assigned to this client.');
      renderRows();
      $('csSummary').hidden = false;
      $('csActions').hidden = false;
      $('csStatus').textContent = 'Viewing ' + selected +
        ' only. Candidate names are ' + (report.includeNames ? 'included' : 'hidden') +
        '. No passport numbers, financial details or documents are included.';
    } catch (error) {
      $('csStatus').textContent = 'Unable to prepare report: ' + error.message;
    }
  }
  function refresh() {
    if (!available()) return clear();
    try { state.groups = C.listClients(window.DB); }
    catch (error) { clear(); $('csStatus').textContent = error.message; return; }
    const previous = state.selected;
    const client = $('csClient');
    client.replaceChildren(new Option('Select a client', ''));
    for (const group of state.groups) client.add(new Option(group.client, group.client));
    state.selected = state.groups.some(group => group.client === previous) ? previous : '';
    client.value = state.selected;
    renderProjects();
    renderSelected();
    if (!state.groups.length) $('csStatus').textContent = 'No client-assigned records in the loaded database.';
  }
  panel.innerHTML = '<div class="panel-head"><div class="eyebrow">R-05 · Reports &amp; intelligence</div>' +
    '<h2>Client Status Center</h2><p class="desc">Prepare client-by-client recruitment and visa updates from existing Safwat records. ' +
    'Internal access only: external live sharing is not enabled.</p></div>' +
    '<div class="card cs-picker"><div class="cs-titleline"><div><h3>Client / project directory</h3>' +
    '<p class="cs-muted">Organized by the existing Client field. Dedicated project subgroups are not yet stored in the database.</p></div>' +
    '<button type="button" id="csRefresh">Refresh from loaded records</button></div>' +
    '<label for="csSearch">Find client</label><input id="csSearch" type="search" placeholder="Search clients..." autocomplete="off">' +
    '<p id="csCount" class="cs-muted"></p><div id="csProjects" class="cs-projects"></div></div>' +
    '<div class="card cs-report"><div class="cs-titleline"><div><h3>Client recruitment &amp; visa report</h3>' +
    '<p class="cs-muted">Select exactly one client before sharing. This is a dated snapshot, not a live link.</p></div></div>' +
    '<label for="csClient">Selected client</label><select id="csClient"><option value="">Select a client</option></select>' +
    '<label class="cs-check"><input id="csNames" type="checkbox">Include candidate names in reports (only for an approved recipient)</label>' +
    '<p id="csStatus" class="cs-status" role="status" aria-live="polite">Sign in and load the database.</p>' +
    '<div id="csSummary" hidden><h3 id="csHeading"></h3><p id="csPrepared" class="cs-muted"></p>' +
    '<div id="csMetrics" class="cs-metrics"></div><div class="cs-columns">' +
    '<section><h4>Recruitment stages</h4><div id="csStages"></div></section>' +
    '<section><h4>Visa inventory status</h4><div id="csVisas"></div></section></div>' +
    '<h4>Applicant progress</h4><p class="cs-muted">Only explicitly recorded milestone dates are shown. ' +
    'Linked visa status is inventory status, not proof of visa issuance or approval.</p>' +
    '<label for="csRowSearch">Filter applicants on this screen</label>' +
    '<input id="csRowSearch" type="search" placeholder="Position, stage, nationality or displayed name..." autocomplete="off">' +
    '<p id="csRowCount" class="cs-muted"></p><div class="cs-scroll"><table class="cs-table">' +
    '<thead><tr><th>Reference</th><th>Candidate</th><th>Position</th><th>Nationality</th><th>Recruitment stage</th>' +
    '<th>Linked visa</th><th>Last update</th><th>Recorded milestones</th></tr></thead><tbody id="csRows"></tbody></table></div>' +
    '<div id="csActions" class="cs-actions" hidden><button id="csCopy" type="button">Copy status summary</button>' +
    '<button id="csExport" type="button">Download client report (.html)</button>' +
    '<button id="csPrint" type="button">Print / Save as PDF</button></div></div>' +
    '<p class="cs-muted">Reports deliberately exclude passport numbers, visa document numbers, contact details, ' +
    'salaries, notes, attachments and original documents. Names are hidden by default. ' +
    'Use approved distribution channels; downloaded snapshots can be forwarded by recipients.</p></div>';
  $('csRefresh').addEventListener('click', refresh);
  $('csSearch').addEventListener('input', renderProjects);
  $('csClient').addEventListener('change', () => {
    state.selected = $('csClient').value;
    $('csRowSearch').value = '';
    renderSelected(); renderProjects();
  });
  $('csNames').addEventListener('change', renderSelected);
  $('csRowSearch').addEventListener('input', renderRows);
  $('csCopy').addEventListener('click', async () => {
    if (!available() || !state.report) return clear();
    try {
      await navigator.clipboard.writeText(C.summaryText(state.report));
      if (available()) $('csStatus').textContent = 'Client-only aggregate summary copied. No applicant names included.';
    } catch (_) {
      if (available()) $('csStatus').textContent = 'Clipboard access was unavailable. Use the download report option.';
    }
  });
  $('csExport').addEventListener('click', () => {
    if (!available() || !state.report) return clear();
    clearExportUrl();
    // Build a fresh, strictly client-scoped snapshot at the moment of export.
    const report = C.snapshot(window.DB, { client: state.selected, includeNames: $('csNames').checked });
    const html = C.exportHtml(report);
    state.downloadUrl = URL.createObjectURL(new Blob([html], { type: 'text/html;charset=utf-8' }));
    const anchor = document.createElement('a');
    anchor.href = state.downloadUrl;
    anchor.download = 'Safwat-Client-Status-' +
      report.client.replace(/[^a-z0-9_-]/gi, '-').slice(0, 70) + '-' +
      report.generatedAt.slice(0, 10) + '.html';
    anchor.click();
    $('csStatus').textContent = 'Downloaded a dated ' + report.client + ' snapshot. Verify the recipient before sending.';
  });
  $('csPrint').addEventListener('click', () => {
    if (!available() || !state.report) return clear();
    renderRows(true, true);
    document.body.classList.add('cs-print');
    window.print();
  });
  window.addEventListener('afterprint', () => {
    document.body.classList.remove('cs-print');
    if (available() && state.report) renderRows();
  });
  const tab = document.querySelector('[data-tab="client-status"]');
  if (tab) tab.addEventListener('click', refresh);
  new MutationObserver(() => {
    if (!available()) {
      if (state.groups.length || state.report || state.downloadUrl) clear();
      if (document.body.classList.contains('cs-print')) document.body.classList.remove('cs-print');
    }
  }).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  clear();
})();
