/* PROJECT D presentation. Uses the executive layer's exact scope; no cloud reads or writes. */
(function () {
  'use strict';
  const core = window.SafwatCore;
  const body = document.getElementById('ceoDashBody');
  if (!core || !body) return;
  const $ = id => document.getElementById(id);
  const norm = value => String(value == null ? '' : value).trim().replace(/\s+/g, ' ').toUpperCase();
  const label = value => String(value == null ? '' : value).trim() || '(Unspecified)';
  const esc = core.escapeHtml;
  const format = value => Number(value).toLocaleString('en');
  const share = (n, total) => total ? (n / total * 100).toFixed(1) + '%' : '—';
  const closed = new Set(['WITHDRAWN/BACKOUT', 'UNFIT', 'REJECTED', 'CANCELLED', 'AWOL', 'TERMINATED', 'END OF SERVICE', 'UNRESPONSIVE', 'WITHDRAWN', 'WITHDRAWED APPLICATION', 'BACKOUT', 'CANCELED']);
  const dimensions = { stage: 'Recorded stage', nationality: 'Nationality', agency: 'Agency', position: 'Profession' };
  let dimension = 'stage', groupPage = 0, clientPage = 0, sortKey = 'followups', descending = true;
  let model = null, drill = null, returnFocus = null, queued = false;
  const urls = new Set();
  const authorized = () => document.body.classList.contains('ent-authenticated');
  const reached = (value, today) => { const day = core.dayNumber(value); return day !== null && day <= today; };
  const deployed = (row, today) => norm(row.stage) === 'DEPLOYED' || reached(row.dateWorkStarted, today);
  const active = (row, today) => !deployed(row, today) && !closed.has(norm(row.stage));
  const project = value => {
    const name = norm(value);
    return name.includes('AMERICANA') ? 'AMERICANA' : /ON DEMAND|ON-DEMAND|SAFWAHR|SAFWA HR/.test(name) ? 'ONDEMAND' : 'OTHER';
  };
  function matches(row, filters, visa) {
    if (filters.project && project(row.client) !== filters.project) return false;
    const keys = visa ? ['client', 'nationality', 'agency', 'gender'] : ['client', 'nationality', 'position', 'agency', 'stage', 'recruitmentType', 'gender'];
    return keys.every(key => !filters[key] || norm(row[visa && key === 'agency' ? 'registeredAgencyName' : key]) === norm(filters[key]));
  }
  function readModel() {
    if (!authorized() || typeof window._entCEOExecScope !== 'function') return null;
    const scope = window._entCEOExecScope();
    if (!scope || !scope.filters) return null;
    let db;
    try { db = typeof window._entCEO_DB === 'function' ? window._entCEO_DB() : window.DB; } catch { return null; }
    if (!db || !Array.isArray(db.recruitmentCases) || !Array.isArray(db.visaRecords)) return null;
    const today = core.dayNumber(core.today()), from = core.dayNumber(scope.from), to = core.dayNumber(scope.to);
    const cases = db.recruitmentCases.filter(row => row && matches(row, scope.filters, false));
    const visas = db.visaRecords.filter(row => row && matches(row, scope.filters, true));
    const selected = cases.filter(row => {
      if (scope.range === 'ALL') return true;
      const day = core.dayNumber(row.dateWorkStarted || row.dateArrivalKsa || row.requestDate || row.createdAt || row.updatedAt);
      return day !== null && from !== null && to !== null && day >= from && day < to;
    });
    const clients = new Map();
    const clientFor = row => {
      const name = label(row.client), key = norm(name);
      if (!clients.has(key)) clients.set(key, { name, key, total: 0, active: 0, deployed: 0, followups: 0, qiwa: 0, selected: [], stale: [], visas: [] });
      return clients.get(key);
    };
    selected.forEach(row => {
      const client = clientFor(row); client.selected.push(row); client.total++;
      if (deployed(row, today)) client.deployed++;
      else if (active(row, today)) client.active++;
    });
    cases.forEach(row => {
      const day = core.dayNumber(row.updatedAt) ?? core.dayNumber(row.requestDate);
      if (active(row, today) && day !== null && today - day > 60) {
        const client = clientFor(row); client.followups++; client.stale.push(row);
      }
    });
    visas.forEach(row => {
      const day = core.dayNumber(row.expirationDate);
      if (['UNUSED', 'ALLOCATED'].includes(norm(row.statusVisa)) && day !== null && day - today <= 30) {
        const client = clientFor(row); client.qiwa++; client.visas.push(row);
      }
    });
    const groups = new Map();
    selected.forEach(row => {
      const name = label(row[dimension]), key = norm(name);
      if (!groups.has(key)) groups.set(key, { name, rows: [] });
      groups.get(key).rows.push(row);
    });
    return { scope, today, selected, clients: [...clients.values()], groups: [...groups.values()].sort((a, b) => b.rows.length - a.rows.length || a.name.localeCompare(b.name)) };
  }
  function sortedClients() {
    if (!model) return [];
    return [...model.clients].sort((a, b) => {
      const compare = sortKey === 'name' ? a.name.localeCompare(b.name) : sortKey === 'share' ? (a.total ? a.deployed / a.total : -1) - (b.total ? b.deployed / b.total : -1) : a[sortKey] - b[sortKey];
      return (descending ? -compare : compare) || b.total - a.total || a.name.localeCompare(b.name);
    });
  }
  const scopeText = scope => scope.label + (Object.entries(scope.filters).filter(([, value]) => value).map(([key, value]) => ' · ' + key + ': ' + value).join('') || ' · all filters');
  function download(headers, rows, name) {
    if (!authorized()) return;
    const url = URL.createObjectURL(new Blob([core.csv(headers, rows)], { type: 'text/csv;charset=utf-8' }));
    urls.add(url);
    const anchor = document.createElement('a'); anchor.href = url; anchor.download = name + '-' + core.today() + '.csv';
    document.body.append(anchor); anchor.click(); anchor.remove();
    setTimeout(() => { URL.revokeObjectURL(url); urls.delete(url); }, 1000);
  }
  const metadata = scope => [['Reporting period', scope.label], ['Filters', JSON.stringify(scope.filters)], ['Scope', 'Candidate totals: selected current-record cohort. Follow-ups and Qiwa alerts: all dates within applicable filters.'], ['Definitions', 'Deployed: DEPLOYED stage or reached work-start date. Follow-up: open record with last update/request over 60 days ago. Qiwa: UNUSED/ALLOCATED visa with recorded expiry within 30 days, including expired.'], []];
  function exportClients() {
    if (!authorized() || !model) return;
    const headers = ['Client', 'Selected candidates', 'Active', 'Deployed / started', 'Deployment share', 'Follow-ups >60d (all dates)', 'Qiwa alerts ≤30d (all dates)'];
    download(['PROJECT D — client performance register'], [...metadata(model.scope), headers, ...sortedClients().map(row => [row.name, row.total, row.active, row.deployed, share(row.deployed, row.total), row.followups, row.qiwa])], 'PROJECT-D-clients');
  }
  function ensureDialog() {
    let dialog = $('executiveRecordDialog');
    if (dialog) return dialog;
    dialog = document.createElement('dialog'); dialog.id = 'executiveRecordDialog'; dialog.className = 'ex-dialog';
    dialog.setAttribute('aria-labelledby', 'exDrillTitle');
    dialog.innerHTML = '<header><div><p class="ex-overline">PROJECT D · RECORD INSPECTION</p><h2 id="exDrillTitle"></h2></div><button type="button" id="exDrillClose" aria-label="Close executive record inspection">Close</button></header><p id="exDrillScope" class="ex-note"></p><div class="ex-table-scroll" tabindex="0" aria-label="Executive record details"><table><thead id="exDrillHeads"></thead><tbody id="exDrillRows"></tbody></table></div><footer><p id="exDrillStatus" role="status"></p><div><button type="button" id="exDrillPrev">Previous</button><button type="button" id="exDrillNext">Next</button><button type="button" id="exDrillExport">Export all matching records</button></div></footer>';
    document.body.append(dialog);
    $('exDrillClose').onclick = () => dialog.close();
    $('exDrillPrev').onclick = () => { if (drill && authorized()) { drill.page--; renderDrill(); } };
    $('exDrillNext').onclick = () => { if (drill && authorized()) { drill.page++; renderDrill(); } };
    $('exDrillExport').onclick = () => { if (drill && authorized()) download(['PROJECT D — ' + drill.title], [...metadata(drill.scope), ['Inspection scope', drill.detail], [], drill.headers, ...drill.rows], 'PROJECT-D-records'); };
    dialog.addEventListener('keydown', event => { if (event.key === 'Escape') event.stopPropagation(); });
    dialog.addEventListener('close', () => {
      drill = null; dialog.querySelector('#exDrillHeads').replaceChildren(); dialog.querySelector('#exDrillRows').replaceChildren();
      dialog.querySelector('#exDrillTitle').textContent = ''; dialog.querySelector('#exDrillScope').textContent = ''; dialog.querySelector('#exDrillStatus').textContent = '';
      if (authorized() && returnFocus?.isConnected) returnFocus.focus({ preventScroll: true }); returnFocus = null;
    });
    dialog.addEventListener('click', event => {
      if (event.target !== dialog) return;
      const box = dialog.getBoundingClientRect();
      if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) dialog.close();
    });
    return dialog;
  }
  function openDrill(title, rows, kind, allDates, trigger) {
    if (!authorized() || !model || !rows.length) return;
    const headers = kind === 'visa' ? ['Visa ID', 'Client', 'Status', 'Recorded Qiwa expiry', 'Days to expiry'] : ['Candidate ID', 'Name', 'Client', 'Recorded stage', 'Profession', 'Agency', 'Last update / request'];
    const values = rows.map(row => kind === 'visa' ? [row.id || '', row.client || '', row.statusVisa || '', core.isoDate(row.expirationDate) || '', core.dayNumber(row.expirationDate) - model.today] : [row.id || '', row.name || '', row.client || '', row.stage || '', row.position || '', row.agency || '', core.isoDate(row.updatedAt) || core.isoDate(row.requestDate) || 'Not recorded']);
    const dialog = ensureDialog();
    drill = { title, headers, rows: values, scope: model.scope, detail: allDates ? 'All dates within applicable executive filters.' : 'Selected candidate period and executive filters.', page: 0 };
    returnFocus = trigger; renderDrill(); if (!dialog.open) dialog.showModal(); $('exDrillClose').focus();
  }
  function renderDrill() {
    if (!authorized() || !drill) return;
    const pages = Math.max(1, Math.ceil(drill.rows.length / 50)); drill.page = Math.max(0, Math.min(drill.page, pages - 1));
    const start = drill.page * 50;
    $('exDrillTitle').textContent = drill.title;
    $('exDrillScope').textContent = drill.detail + ' ' + scopeText(drill.scope) + ' · Read-only snapshot. Changes belong in the recruitment or visa workspace.';
    $('exDrillHeads').innerHTML = '<tr>' + drill.headers.map(name => '<th scope="col">' + esc(name) + '</th>').join('') + '</tr>';
    $('exDrillRows').innerHTML = drill.rows.slice(start, start + 50).map(row => '<tr>' + row.map(value => '<td dir="auto">' + esc(value) + '</td>').join('') + '</tr>').join('');
    $('exDrillStatus').textContent = 'Records ' + (start + 1) + '–' + Math.min(start + 50, drill.rows.length) + ' of ' + format(drill.rows.length);
    $('exDrillPrev').disabled = drill.page === 0; $('exDrillNext').disabled = drill.page === pages - 1;
  }
  function clear() {
    model = null; drill = null; returnFocus = null; groupPage = 0; clientPage = 0;
    $('executiveWorkspace')?.remove();
    const dialog = $('executiveRecordDialog'); if (dialog) { if (dialog.open) dialog.close(); dialog.remove(); }
    for (const url of urls) URL.revokeObjectURL(url); urls.clear();
  }
  function render() {
    queued = false;
    if (!authorized()) { clear(); return; }
    const wrap = $('xdWrap');
    if (!wrap || body.querySelector('#ceoBack')) { $('executiveWorkspace')?.remove(); model = null; return; }
    let host = $('executiveWorkspace');
    if (!host) { host = document.createElement('section'); host.id = 'executiveWorkspace'; host.setAttribute('aria-label', 'Scoped executive intelligence'); const attention = wrap.querySelector('.xd-two'); wrap.insertBefore(host, attention || null); }
    model = readModel();
    if (!model) { host.innerHTML = '<p class="ex-note">Executive analysis is unavailable until an authorized database and reporting scope are loaded.</p>'; return; }
    const clients = sortedClients(), groupPages = Math.max(1, Math.ceil(model.groups.length / 12)), clientPages = Math.max(1, Math.ceil(clients.length / 25));
    groupPage = Math.max(0, Math.min(groupPage, groupPages - 1)); clientPage = Math.max(0, Math.min(clientPage, clientPages - 1));
    const top = model.groups[0];
    const followupClients = clients.filter(row => row.followups).length, visaClients = clients.filter(row => row.qiwa).length;
    const brief = format(model.selected.length) + ' candidate records in the selected cohort. ' + (top ? 'Largest ' + dimensions[dimension].toLowerCase() + ' group: ' + top.name + ' (' + format(top.rows.length) + '). ' : '') + format(followupClients) + ' client(s) have open candidates without a recorded update for over 60 days; ' + format(visaClients) + ' have recorded Qiwa deadlines due within 30 days or already expired.';
    const heading = (key, text) => '<th scope="col" aria-sort="' + (sortKey === key ? descending ? 'descending' : 'ascending' : 'none') + '"><button type="button" data-ex-sort="' + key + '" aria-label="Sort by ' + esc(text) + '">' + esc(text) + (sortKey === key ? descending ? ' ↓' : ' ↑' : '') + '</button></th>';
    const countButton = (count, index, key, name) => '<button type="button" class="ex-count" data-ex-client="' + index + '" data-ex-kind="' + key + '" aria-label="Inspect ' + esc(name) + ': ' + format(count) + ' ' + (key === 'followups' ? 'follow-ups' : 'Qiwa alerts') + '"' + (count ? '' : ' disabled') + '>' + format(count) + '</button>';
    host.innerHTML = '<div class="ex-brief"><h3>Executive intelligence</h3><p>' + esc(brief) + '</p><p class="ex-note ex-scope">' + esc(scopeText(model.scope)) + '</p></div>' +
      '<section class="ex-distribution" aria-labelledby="exDistributionTitle"><header><div><h3 id="exDistributionTitle">Current recruitment distribution</h3><p class="ex-note">Selected candidate cohort · click a group to inspect its records.</p></div><label>Breakdown<select id="exDimension">' + Object.entries(dimensions).map(([key, text]) => '<option value="' + key + '"' + (dimension === key ? ' selected' : '') + '>' + text + '</option>').join('') + '</select></label></header><div class="ex-bars">' +
      model.groups.slice(groupPage * 12, groupPage * 12 + 12).map((group, index) => '<button type="button" class="ex-bar-row" data-ex-group="' + (groupPage * 12 + index) + '" aria-label="' + esc(group.name) + ': ' + format(group.rows.length) + ' candidates, ' + share(group.rows.length, model.selected.length) + '"><span class="ex-group-name" dir="auto">' + esc(group.name) + '</span><span class="ex-track" aria-hidden="true"><span style="width:' + (group.rows.length / Math.max(1, model.selected.length) * 100).toFixed(2) + '%"></span></span><span class="ex-group-count">' + format(group.rows.length) + '<small>' + share(group.rows.length, model.selected.length) + '</small></span></button>').join('') +
      (!model.groups.length ? '<p class="ex-note ex-empty">No candidates match the selected period and filters.</p>' : '') + '</div><div class="ex-pagination"><p>' + (model.groups.length ? 'Groups ' + (groupPage * 12 + 1) + '–' + Math.min(groupPage * 12 + 12, model.groups.length) + ' of ' + model.groups.length + '. Custom and unspecified values remain included.' : 'Choose another reporting scope to inspect available records.') + '</p><div><button type="button" data-ex-group-page="-1"' + (groupPage ? '' : ' disabled') + '>Previous groups</button><button type="button" data-ex-group-page="1"' + (groupPage < groupPages - 1 ? '' : ' disabled') + '>Next groups</button></div></div></section>' +
      '<section class="ex-clients" aria-labelledby="exClientsTitle"><header><div><h3 id="exClientsTitle">Client performance register</h3><p class="ex-note">Ranked by ' + (sortKey === 'name' ? 'client name' : { total: 'selected candidates', active: 'active candidates', deployed: 'deployed candidates', share: 'deployment share', followups: 'follow-ups over 60 days', qiwa: 'Qiwa deadline alerts' }[sortKey]) + ' · ' + (descending ? 'descending' : 'ascending') + '.</p></div><button type="button" id="exExportClients"' + (clients.length ? '' : ' disabled') + '>Export client register</button></header><p class="ex-note">Candidates, active, deployed and share follow the selected period. Follow-ups and Qiwa alerts use all dates within applicable filters.</p><div class="ex-table-scroll" tabindex="0" aria-label="Client performance register"><table><thead><tr><th scope="col">Rank</th>' + heading('name', 'Client') + heading('total', 'Candidates') + heading('active', 'Active') + heading('deployed', 'Deployed') + heading('share', 'Share') + heading('followups', 'Follow-ups >60d') + heading('qiwa', 'Qiwa alerts ≤30d') + '</tr></thead><tbody>' +
      clients.slice(clientPage * 25, clientPage * 25 + 25).map((row, offset) => { const index = clientPage * 25 + offset; return '<tr><td>' + (index + 1) + '</td><th scope="row"><button type="button" class="ex-client-name" data-ex-client="' + index + '" data-ex-kind="selected"' + (row.total ? '' : ' disabled') + ' dir="auto">' + esc(row.name) + '</button></th><td>' + format(row.total) + '</td><td>' + format(row.active) + '</td><td>' + format(row.deployed) + '</td><td>' + share(row.deployed, row.total) + '</td><td>' + countButton(row.followups, index, 'followups', row.name) + '</td><td>' + countButton(row.qiwa, index, 'qiwa', row.name) + '</td></tr>'; }).join('') +
      (!clients.length ? '<tr><td colspan="8" class="ex-empty">No client records or matching exceptions in this scope.</td></tr>' : '') + '</tbody></table></div><div class="ex-pagination"><p id="exClientStatus" role="status">' + (clients.length ? 'Clients ' + (clientPage * 25 + 1) + '–' + Math.min(clientPage * 25 + 25, clients.length) + ' of ' + clients.length : '0 clients') + '</p><div><button type="button" data-ex-client-page="-1"' + (clientPage ? '' : ' disabled') + '>Previous clients</button><button type="button" data-ex-client-page="1"' + (clientPage < clientPages - 1 ? '' : ' disabled') + '>Next clients</button></div></div><details class="ex-definitions"><summary>How to read this register</summary><p>Deployment share is deployed/started candidates divided by selected candidates; it is not vacancy fulfillment. Active excludes deployed/started and closed records. Future work-start dates do not count as started. Follow-up age uses the last recorded update, falling back to request date; it does not measure time in stage. A Qiwa alert is an unused or allocated visa with a valid recorded expiry at most 30 days from today, including expired dates. Candidate-entry expiry remains a separate measure in Operations. Clients with only an all-date exception can have zero candidates in the selected period.</p></details></section>';
    $('exDimension').onchange = event => { dimension = event.target.value; groupPage = 0; render(); $('exDimension')?.focus(); };
    $('exExportClients').onclick = exportClients;
  }
  function schedule() { if (!queued) { queued = true; queueMicrotask(render); } }
  body.addEventListener('click', event => {
    if (!authorized() || !model) return;
    const button = event.target.closest('#executiveWorkspace button'); if (!button || button.disabled) return;
    if (button.dataset.exSort) { const key = button.dataset.exSort; descending = key === sortKey ? !descending : key !== 'name'; sortKey = key; clientPage = 0; render(); body.querySelector('[data-ex-sort="' + key + '"]')?.focus(); }
    else if (button.dataset.exGroup !== undefined) { const group = model.groups[Number(button.dataset.exGroup)]; if (group) openDrill(dimensions[dimension] + ': ' + group.name, group.rows, 'case', false, button); }
    else if (button.dataset.exClient !== undefined) {
      const client = sortedClients()[Number(button.dataset.exClient)], kind = button.dataset.exKind; if (!client) return;
      openDrill(client.name + ' — ' + (kind === 'selected' ? 'selected candidates' : kind === 'followups' ? 'follow-ups over 60 days' : 'Qiwa deadline alerts'), kind === 'selected' ? client.selected : kind === 'followups' ? client.stale : client.visas, kind === 'qiwa' ? 'visa' : 'case', kind !== 'selected', button);
    } else if (button.dataset.exGroupPage) { groupPage += Number(button.dataset.exGroupPage); render(); const title = $('exDistributionTitle'); title.tabIndex = -1; title.focus({ preventScroll: true }); title.scrollIntoView({ block: 'nearest' }); }
    else if (button.dataset.exClientPage) { clientPage += Number(button.dataset.exClientPage); render(); const title = $('exClientsTitle'); title.tabIndex = -1; title.focus({ preventScroll: true }); title.scrollIntoView({ block: 'nearest' }); }
  });
  new MutationObserver(records => {
    if (records.some(record => !record.target.closest?.('#executiveWorkspace') && [...record.addedNodes, ...record.removedNodes].some(node => node.nodeType === 1 && node.id !== 'executiveWorkspace'))) schedule();
  }).observe(body, { childList: true, subtree: true });
  new MutationObserver(() => { if (!authorized()) clear(); else schedule(); }).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  $('ceoDashOv')?.addEventListener('click', event => { if (event.target.closest('#ceoDashClose')) { const dialog = $('executiveRecordDialog'); if (dialog?.open) dialog.close(); } });
  schedule();
})();
