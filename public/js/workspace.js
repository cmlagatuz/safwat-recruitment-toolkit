/* Safwat workspace presentation adapters. Record writes, authorization and persistence
   remain in the existing application. Filters hold descriptors, never record copies. */
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const nav = document.querySelector('.sidebar nav');
  if (!nav || !$('wsSearchDialog')) return;
  const signedIn = () => document.body.classList.contains('ent-authenticated');
  const normalize = value => String(value == null ? '' : value).trim().toUpperCase().replace(/\s+/g, ' ');
  const role = () => window.EntRbac?.myRecord?.role || 'viewer';
  const canEdit = () => signedIn() && ['editor', 'admin'].includes(role());
  const labels = { home: 'Recruitment overview', handover: 'Deployment handover', 'data-quality': 'Data quality review', visa: 'Visa inventory', pipeline: 'Recruitment pipeline', operations: 'Operations', 'client-status': 'Client status', offer: 'Offer creation', 'offer-signing': 'Offer signing', guide: 'Toolkit guide', database: 'Database' };
  const descriptions = { handover: 'Client assignment handover and missing arrival or work start dates', 'data-quality': 'Admin-only historical client label and link review', visa: 'Visa slots, assignments and recorded deadlines', pipeline: 'Candidates, recruitment stages and employment details', operations: 'Client delivery, follow-ups and visa deadlines', 'client-status': 'Read-only client status snapshots and report exports', offer: 'Create employment offers from a template', 'offer-signing': 'Apply signature and stamp images to local PDF offers', 'applicant-package': 'Lossless applicant ZIP packaging and verified multipart restoration', guide: 'Find a tool and its workflow', database: 'Database, imports, data health and backups' };
  const scopeIds = { pipeline: 'wsPipelineScope', visa: 'wsVisaScope' };
  const scopes = { pipeline: null, visa: null };
  const wrappedGetters = new Set();
  let recent = [], opened = false, previousAuth = null, inspected = null, inspectedRole = '', lastDb = null, refreshTimer;
  const dialog = $('wsSearchDialog'), input = $('wsSearch'), recordDialog = $('wsRecordDialog');

  function element(tag, text, cls) {
    const el = document.createElement(tag);
    if (text !== undefined) el.textContent = text;
    if (cls) el.className = cls;
    return el;
  }
  function button(text, handler, cls) {
    const el = element('button', text, cls); el.type = 'button';
    if (handler) el.addEventListener('click', handler);
    return el;
  }
  // A hidden ancestor also denies a navigation entry. Off-screen mobile navigation
  // still describes permitted tools; its inert state only governs keyboard focus.
  function navVisible(el) {
    if (!el || el.disabled || el.getAttribute('aria-disabled') === 'true') return false;
    for (let node = el; node && node !== nav.parentElement; node = node.parentElement) {
      const style = getComputedStyle(node);
      if (node.hidden || style.display === 'none' || style.visibility === 'hidden') return false;
    }
    return true;
  }
  const tabs = () => [...nav.querySelectorAll('.tab[data-tab]')].filter(navVisible);
  const permitted = key => signedIn() && tabs().some(t => t.dataset.tab === key) && (key !== 'handover' || tabs().some(t => t.dataset.tab === 'pipeline'));
  // Legacy controls can live in the old chrome hidden by the new shell. Their
  // own disabled/hidden state and role rules remain authoritative for proxies.
  const controlAvailable = el => !!el && !el.disabled && !el.hidden && el.getAttribute('aria-disabled') !== 'true' && getComputedStyle(el).display !== 'none' && getComputedStyle(el).visibility !== 'hidden';
  const records = key => Array.isArray(window.DB?.[key === 'visa' ? 'visaRecords' : 'recruitmentCases']) ? window.DB[key === 'visa' ? 'visaRecords' : 'recruitmentCases'].filter(Boolean) : [];
  const clientName = row => String(row.client || '').trim() || '(Unassigned)';
  function open(key) {
    if (!permitted(key)) return false;
    tabs().find(t => t.dataset.tab === key).click();
    const heading = document.querySelector('#panel-' + key + ' h2');
    if (heading) { heading.tabIndex = -1; heading.focus({ preventScroll: true }); }
    window.scrollTo({ top: 0, behavior: 'instant' });
    return true;
  }
  function render() {
    if (!signedIn()) return;
    const available = tabs();
    $('wsDate').textContent = new Intl.DateTimeFormat('en', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'Asia/Riyadh' }).format(new Date());
    $('wsRecent').replaceChildren();
    for (const key of recent.filter(k => available.some(t => t.dataset.tab === k))) {
      $('wsRecent').append(button(labels[key] || available.find(t => t.dataset.tab === key).textContent.trim(), () => open(key), 'ws-recent'));
    }
    $('wsRecentEmpty').hidden = $('wsRecent').children.length > 0;
    document.querySelectorAll('[data-ws-open]').forEach(b => { b.hidden = !available.some(t => t.dataset.tab === b.dataset.wsOpen); });
  }

  function matchesScope(row, scope) {
    if (!scope) return true;
    if (scope.type === 'state') return window.SafwatCore?.state(row.stage) === scope.value;
    if (scope.type === 'stage') return (String(row.stage || '').trim() || '(Unspecified)') === scope.value;
    if (scope.type === 'status') return normalize(row.statusVisa) === normalize(scope.value);
    if (scope.type === 'client') return clientName(row) === scope.value;
    if (scope.type === 'deployed-client') return window.SafwatCore?.state(row.stage) === 'deployed' && clientName(row) === scope.value;
    if (scope.type === 'id') return String(row.id) === scope.value;
    return false;
  }
  function installScopes() {
    for (const key of ['pipeline', 'visa']) {
      const name = key === 'visa' ? 'getVisaFiltered' : 'getPipelineFiltered';
      if (wrappedGetters.has(key) || typeof window[name] !== 'function') continue;
      const original = window[name];
      // Compose the existing filters without changing their implementation or DB.
      window[name] = function () {
        const rows = original.apply(this, arguments);
        return Array.isArray(rows) ? rows.filter(row => row && matchesScope(row, scopes[key])) : rows;
      };
      wrappedGetters.add(key);
    }
  }
  function filteredRows(key) {
    if (!permitted(key)) return [];
    const getter = window[key === 'visa' ? 'getVisaFiltered' : 'getPipelineFiltered'];
    if (typeof getter === 'function') {
      try { const list = getter(); return Array.isArray(list) ? list.filter(Boolean) : []; }
      catch { return []; } // Never broaden a failing filtered query to all records.
    }
    return records(key).filter(row => matchesScope(row, scopes[key]));
  }
  function resetNativeFilters(key) {
    const panel = $('panel-' + key);
    panel.querySelectorAll('select[id*="Filter"], input[id$="Search"], #entPipeSearch').forEach(el => { el.value = ''; });
  }
  function refreshNative(key) {
    if (!permitted(key)) return;
    installScopes();
    const names = key === 'visa' ? ['_entFullVisaRender', '_entDirectRenderVisa', 'refreshVisaView'] : ['_entFullPipelineRender', '_entDirectRenderPipeline', 'refreshPipelineView'];
    const name = names.find(n => typeof window[n] === 'function');
    if (name) window[name]();
    renderScope(key);
    if (key === 'pipeline') updateBoard();
  }
  function setScope(key, scope) {
    if (!permitted(key)) return;
    if (window.SafwatServer?.active) { window.SafwatServer.scope(key,scope); open(key); return; }
    scopes[key] = scope;
    resetNativeFilters(key);
    installScopes();
    open(key);
    refreshNative(key);
    $(scopeIds[key])?.scrollIntoView({ block: 'start' });
  }
  function renderScope(key) {
    const target = $(scopeIds[key]); if (!target) return;
    const scope = scopes[key];
    target.replaceChildren(); target.hidden = !scope || !permitted(key);
    if (target.hidden) return;
    const count = filteredRows(key).length;
    const head = element('div', undefined, 'ws-scope-head');
    head.append(element('h3', scope.label), button('Clear overview filter', () => { scopes[key] = null; refreshNative(key); }, 'secondary'));
    const status = element('p', count.toLocaleString('en') + ' matching ' + (key === 'visa' ? 'visa records' : 'candidates') + ' · This scope also applies to the existing filters, charts, table, stage board and CSV export.', 'ws-note');
    status.setAttribute('role', 'status');
    target.append(head, status);
  }
  function openOperations(type, client, search) {
    if (window.SafwatServer?.active) {
      window.SafwatServer.operations(type,client,search); open('operations'); return;
    }
    if (!open('operations')) return;
    // Existing read-only Operations handlers compute every result and export.
    for (const [id, value, event] of [['opsClient', client || '', 'change'], ['opsType', type || '', 'change'], ['opsSearch', search || '', 'input']]) {
      const el = $(id); if (!el) continue;
      el.value = value; el.dispatchEvent(new Event(event, { bubbles: true }));
    }
    $('opsQueueCard')?.scrollIntoView({ block: 'start' });
  }
  function clearOverview() {
    window.SafwatGlass?.clear();
    ['wsOverviewMetrics', 'wsStages', 'wsPriorities', 'wsClients'].forEach(id => $(id)?.replaceChildren());
    $('wsOverviewStatus').textContent = 'Load a database to view recruitment metrics.';
    $('wsOverviewRefresh').disabled = !signedIn();
  }
  function refreshOverview() {
    const summary=window.SafwatServer?.summary;
    if(window.SafwatServer?.active&&!summary){clearOverview();return;}
    clearOverview();
    if (!signedIn()) return;
    const db = window.DB, core = window.SafwatCore;
    if (!summary && (!core || !Array.isArray(db?.recruitmentCases) || !Array.isArray(db?.visaRecords))) return;
    const accessible = { recruitmentCases: permitted('pipeline') ? records('pipeline') : [], visaRecords: permitted('visa') ? records('visa') : [] };
    const model = summary || core.analyze(accessible, { staleDays: 14, horizon: 30 });
    const sum = key => model.clients.reduce((n, r) => n + r[key], 0);
    const available = accessible.visaRecords.filter(r => normalize(r.statusVisa) === 'UNUSED');
    const fmt = n => n.toLocaleString('en');
    const metrics = [
      ['Active candidates', sum('active'), 'pipeline', () => setScope('pipeline', { type: 'state', value: 'active', label: 'Active candidates' })],
      ['Available visa slots', summary?.statuses?.UNUSED || available.length, 'visa', () => setScope('visa', { type: 'status', value: 'UNUSED', label: 'Available visa slots' })],
      ['Deployed candidates', sum('deployed'), 'pipeline', () => setScope('pipeline', { type: 'state', value: 'deployed', label: 'Deployed candidates' })],
      ['Follow-ups due', sum('stale'), 'operations', () => openOperations('follow-up')]
    ];
    for (const [index, [label, count, key, action]] of metrics.entries()) {
      if (!permitted(key)) continue;
      const b = button(undefined, action, 'ws-metric');
      b.dataset.metric = index;
      b.append(element('span', label), element('strong', fmt(count)), element('small', 'View matching records'));
      $('wsOverviewMetrics').append(b);
    }
    const stages = new Map(Object.entries(summary?.stages || {}));
    for (const row of accessible.recruitmentCases) {
      const stage = String(row.stage || '').trim() || '(Unspecified)';
      stages.set(stage, (stages.get(stage) || 0) + 1);
    }
    for (const [stage, count] of [...stages].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))) {
      const line = button(undefined, () => setScope('pipeline', { type: 'stage', value: stage, label: 'Stage: ' + stage }), 'ws-stage');
      line.dataset.wsStage = stage;
      const name = element('span', stage); name.dir = 'auto';
      const bar = element('progress'); bar.max = Math.max(1, model.cases); bar.value = count; bar.setAttribute('aria-hidden', 'true');
      line.setAttribute('aria-label', stage + ': ' + count + ' candidates. View matching records');
      line.append(name, bar, element('strong', fmt(count))); $('wsStages').append(line);
    }
    if (!stages.size) $('wsStages').append(element('p', permitted('pipeline') ? 'No candidate records.' : 'Recruitment data is unavailable to this account.', 'ws-note'));
    const groups = [
      ['Visa deadlines', r => r.type === 'expiry', 'expiry'],
      ['Candidate follow-ups', r => r.type === 'follow-up', 'follow-up'],
      ['Data review', r => r.type === 'data-quality', 'data-quality']
    ];
    for (const [label, match, type] of groups) {
      const count = summary ? (summary.actions?.[type] || 0) : model.queue.filter(match).length;
      const b = button(undefined, () => openOperations(type), 'ws-priority'); b.disabled = !permitted('operations');
      b.append(element('span', label), element('strong', fmt(count))); $('wsPriorities').append(b);
    }
    // The first few actual exceptions explain the action; identifiers and passports
    // stay out of the overview. All details are re-resolved on authorized click.
    for (const item of model.queue.slice(0, 4)) {
      const detail = button(undefined, () => summary ? window.SafwatServer.lookup(item.kind,item.id) : inspect(item.kind, item.id), 'ws-priority-detail');
      detail.disabled = !permitted(item.kind === 'visa' ? 'visa' : 'pipeline');
      detail.append(element('strong', item.client), element('span', item.reason)); $('wsPriorities').append(detail);
    }
    const slots = new Map(summary?.clients.map(c=>[c.client,c.available]));
    for (const row of available) slots.set(clientName(row), (slots.get(clientName(row)) || 0) + 1);
    for (const client of window.SafwatPages?.slice('overview',model.clients,$('wsClients').closest('table').parentElement,refreshOverview)||model.clients) {
      const row = element('tr'), name = element('th'); name.scope = 'row'; name.dir = 'auto';
      name.append(button(client.client, () => openOperations('', client.client), 'ws-record-link')); row.append(name);
      for (const n of [client.active, client.deployed, slots.get(client.client) || 0, client.stale]) row.append(element('td', fmt(n)));
      $('wsClients').append(row);
    }
    if (!model.clients.length) { const tr = element('tr'), td = element('td', 'No client records.'); td.colSpan = 5; tr.append(td); $('wsClients').append(tr); }
    window.SafwatGlass?.render(model, accessible.visaRecords, permitted, openOperations);
    $('wsOverviewStatus').textContent = 'Loaded-record snapshot · ' + new Date().toLocaleTimeString('en-GB', { timeZone: 'Asia/Riyadh' }) + ' Riyadh · Refresh after edits or cloud updates.';
  }
  $('wsOverviewRefresh').addEventListener('click', refreshOverview);
  // Only aggregates from the currently authorized projected DB. Never retain
  // employee identity, salary, or overlapping case groups outside that snapshot.
  const handoverInputs = ['wsHandoverSearch', 'wsHandoverSort', 'wsHandoverMissing', 'wsHandoverOpen', 'wsHandoverRefresh'];
  function clearHandover(reset = false) {
    $('wsHandoverMetrics').replaceChildren();
    $('wsHandoverRows').replaceChildren();
    $('wsHandoverStatus').textContent = 'Load authorized recruitment records to view handover.';
    handoverInputs.forEach(id => { $(id).disabled = true; });
    if (reset) { $('wsHandoverSearch').value = ''; $('wsHandoverSort').value = 'cases'; $('wsHandoverMissing').checked = false; }
  }
  function refreshHandover() {
    if (!permitted('handover') || !window.SafwatCore || !window.SafwatHandoverCore || (!window.SafwatServer?.summary && !Array.isArray(window.DB?.recruitmentCases))) { clearHandover(); return; }
    $('wsHandoverMetrics').replaceChildren(); $('wsHandoverRows').replaceChildren();
    const core = window.SafwatHandoverCore;
    const model = window.SafwatServer?.summary?.handover || core.summarize(records('pipeline'), window.SafwatCore);
    const fmt = n => n.toLocaleString('en');
    const metrics = [
      ['Deployment-stage cases', model.totals.cases], ['Assigned clients', model.totals.clients],
      ['Arrival date missing', model.totals.arrivalMissing], ['Work start missing', model.totals.workStartMissing]
    ];
    for (const [label, count] of metrics) {
      const card = element('div', undefined, 'ws-handover-metric');
      card.append(element('span', label), element('strong', fmt(count)));
      $('wsHandoverMetrics').append(card);
    }
    const rows = core.selectRows(model, { query: $('wsHandoverSearch').value, sort: $('wsHandoverSort').value, missingOnly: $('wsHandoverMissing').checked });
    const shown = window.SafwatPages?.slice('handover', rows, $('wsHandoverRows').closest('.ws-table-scroll'), refreshHandover,
      JSON.stringify([$('wsHandoverSearch').value,$('wsHandoverSort').value,$('wsHandoverMissing').checked])) || rows;
    for (const row of shown) {
      const tr = element('tr'), name = element('th', row.client); name.scope = 'row'; name.dir = 'auto'; tr.append(name);
      for (const n of [row.cases, row.arrivalRecorded, row.workStartRecorded]) tr.append(element('td', fmt(n)));
      const action = element('td');
      const link = button('View cases', () => { if (permitted('handover')) setScope('pipeline', { type: 'deployed-client', value: row.client, label: 'Deployment-stage cases · ' + row.client }); }, 'ws-record-link');
      link.setAttribute('aria-label', 'View deployment-stage cases for ' + row.client); action.append(link); tr.append(action);
      $('wsHandoverRows').append(tr);
    }
    if (!rows.length) {
      const tr = element('tr'), td = element('td', model.rows.length ? 'No clients match the filters.' : 'No deployment-stage cases in your current records.');
      td.colSpan = 5; tr.append(td); $('wsHandoverRows').append(tr);
    }
    $('wsHandoverStatus').textContent = fmt(rows.length) + ' of ' + fmt(model.rows.length) + ' client groups shown.';
    handoverInputs.forEach(id => { $(id).disabled = false; });
    $('wsHandoverOpen').disabled = !model.totals.cases;
  }
  $('wsHandoverRefresh').addEventListener('click', refreshHandover);
  $('wsHandoverSearch').addEventListener('input', refreshHandover);
  $('wsHandoverSort').addEventListener('change', refreshHandover);
  $('wsHandoverMissing').addEventListener('change', refreshHandover);
  $('wsHandoverOpen').addEventListener('click', () => {
    if (permitted('handover')) setScope('pipeline', { type: 'state', value: 'deployed', label: 'Deployment-stage cases' });
  });


  function resultRow(title, detail, action, kind) {
    const b = button(undefined, action, 'ws-result'); b.dataset.wsResultKind = kind;
    b.append(element('strong', title), element('span', detail)); $('wsResults').append(b);
  }
  function results() {
    $('wsResults').replaceChildren();
    if (!signedIn()) return;
    const query = input.value.trim(), terms = normalize(query).split(/\s+/).filter(Boolean);
    let toolCount = 0, recordCount = 0, matchedRecords = 0;
    for (const t of tabs()) {
      const key = t.dataset.tab, description = descriptions[key] || 'Open this workspace';
      if (!terms.every(q => normalize(t.textContent + ' ' + description).includes(q))) continue;
      resultRow(t.textContent.trim(), description, () => { dialog.close(); open(key); }, 'tool'); toolCount++;
    }
    for (const [id, , title] of extraControls) {
      const control = $(id); if (!controlAvailable(control)) continue;
      if (!terms.every(q => normalize(title).includes(q))) continue;
      resultRow(title, 'Open the existing workspace', () => { dialog.close(); if (controlAvailable(control) && signedIn()) control.click(); }, 'tool'); toolCount++;
    }
    if (query.length >= 2 && window.SafwatServer?.active) {
      window.SafwatServer.find(query, resultRow, dialog, permitted);
    }
    if (query.length >= 2) {
      for (const key of ['pipeline', 'visa']) {
        if (!permitted(key)) continue;
        for (const row of records(key)) {
          const name = row.name || row.fullName || 'Unnamed record';
          const hay = normalize([name, row.id, row.client, row.nationality, row.position, row.agency, row.registeredAgencyName, row.stage, row.statusVisa].join(' '));
          if (!terms.every(term => hay.includes(term))) continue;
          matchedRecords++;
          if (recordCount >= 20) continue;
          const id = String(row.id);
          resultRow(name, [key === 'visa' ? 'Visa' : 'Candidate', id, row.client, row.stage || row.statusVisa].filter(Boolean).join(' · '), () => { dialog.close(); inspect(key === 'visa' ? 'visa' : 'case', id); }, key);
          recordCount++;
        }
      }
    }
    $('wsSearchStatus').textContent = toolCount + ' tools' + (query.length >= 2 ? ' · ' + matchedRecords + ' matching records' + (matchedRecords > 20 ? ' (first 20 shown; refine your search)' : '') : ' · Type at least two characters to search authorized records') + (!toolCount && !matchedRecords ? '. No matches; try a tool, client, name or record ID.' : '');
  }
  $('wsFind').onclick = () => { if (!signedIn() || dialog.open) return; input.value = ''; refreshExtras(); results(); dialog.showModal(); input.focus(); };
  const oldPalette = $('entOpenPalette');
  oldPalette?.addEventListener('click', e => { if (!signedIn()) return; e.preventDefault(); e.stopImmediatePropagation(); $('wsFind').click(); }, true);
  document.addEventListener('keydown', e => {
    if (!signedIn() || !(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.key.toLowerCase() !== 'k') return;
    if (document.querySelector('dialog[open]') && !dialog.open) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (dialog.open) input.focus(); else $('wsFind').click();
  }, true);
  $('wsCloseSearch').onclick = () => dialog.close();
  dialog.addEventListener('close', () => { input.value = ''; $('wsResults').replaceChildren(); $('wsSearchStatus').textContent = ''; });
  dialog.addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); dialog.close(); } });
  dialog.addEventListener('click', e => { if (e.target === dialog) { const r = dialog.getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) dialog.close(); } });
  input.oninput = results;
  input.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown') { e.preventDefault(); $('wsResults').querySelector('button')?.focus(); }
    if (e.key === 'Enter') { e.preventDefault(); $('wsResults').querySelector('button')?.click(); }
  });
  $('wsResults').addEventListener('keydown', e => {
    const rows = [...$('wsResults').querySelectorAll('button')], i = rows.indexOf(document.activeElement);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); rows[(i + (e.key === 'ArrowDown' ? 1 : rows.length - 1)) % rows.length]?.focus(); }
    if (e.key === 'Home') { e.preventDefault(); rows[0]?.focus(); }
    if (e.key === 'End') { e.preventDefault(); rows.at(-1)?.focus(); }
  });

  function menu(show, focus) {
    show = !!show && signedIn() && matchMedia('(max-width:800px)').matches;
    document.body.classList.toggle('ws-menu-open', show);
    $('wsMenu').setAttribute('aria-expanded', String(show)); $('wsDismiss').hidden = !show;
    const sidebar = $('wsSidebar'); sidebar.inert = matchMedia('(max-width:800px)').matches && !show;
    document.querySelector('main').inert = show;
    if (show && focus) (tabs().find(t => t.classList.contains('active')) || tabs()[0])?.focus();
  }
  $('wsMenu').onclick = () => menu(!document.body.classList.contains('ws-menu-open'), true);
  $('wsDismiss').onclick = () => { menu(false); $('wsMenu').focus(); };
  document.addEventListener('keydown', e => {
    if (!document.body.classList.contains('ws-menu-open')) return;
    if (e.key === 'Escape') { e.preventDefault(); menu(false); $('wsMenu').focus(); }
    if (e.key === 'Tab') {
      const controls = [...$('wsSidebar').querySelectorAll('button,a,select,input,[tabindex="0"]')].filter(el => controlAvailable(el) && el.getClientRects().length);
      if (!controls.length) return;
      if (e.shiftKey && document.activeElement === controls[0]) { e.preventDefault(); controls.at(-1).focus(); }
      else if (!e.shiftKey && document.activeElement === controls.at(-1)) { e.preventDefault(); controls[0].focus(); }
    }
  });
  window.addEventListener('resize', () => menu(document.body.classList.contains('ws-menu-open')));
  document.querySelectorAll('[data-ws-open]').forEach(b => b.onclick = () => open(b.dataset.wsOpen));
  nav.addEventListener('click', e => {
    const tab = e.target.closest('.tab[data-tab]'); if (!tab || !signedIn() || !navVisible(tab)) return;
    const key = tab.dataset.tab;
    // These reports build their models on tab activation, which can happen
    // before the first authorized workspace snapshot arrives on a refresh.
    awaitingRecords = !window.SafwatServer?.active && !recordsReady() && ['operations','client-status'].includes(key) ? key : null;
    rememberView();
    if (window.SafwatServer?.active && permitted(key)) window.SafwatServer.visit(key);
    if (key !== 'home') recent = [key, ...recent.filter(k => k !== key)].slice(0, 4);
    $('wsLocation').textContent = labels[key] || tab.textContent.trim();
    nav.querySelectorAll('.tab[data-tab]').forEach(t => t.setAttribute('aria-current', t === tab ? 'page' : 'false'));
    menu(false); render();
    if (key === 'home') refreshOverview();
    if (key === 'handover') refreshHandover();
    if (key === 'pipeline' || key === 'visa') { renderScope(key); if (key === 'pipeline') updateBoard(); }
  });

  // Display-only formatting. Stored values are never rewritten.
  const riyadhStamp = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Riyadh' });
  const amount = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });
  const moneyFields = new Set(['basicSalary','foodAllowance','housingAllowance','transportationAllowance','specialAllowance','totalSalary']);
  function displayValue(name, value) {
    if ((name === 'updatedAt' || name === 'createdAt') && /T\d{2}:\d{2}/.test(String(value))) {
      const at = new Date(value); if (!Number.isNaN(at.getTime())) return riyadhStamp.format(at) + ' Riyadh';
    }
    if (name === 'recruitmentType') {
      try { if (typeof RECRUITMENT_TYPE_LABELS !== 'undefined' && RECRUITMENT_TYPE_LABELS[value]) return RECRUITMENT_TYPE_LABELS[value]; } catch { /* Labels are owned by the legacy app. */ }
    }
    if (moneyFields.has(name) && value !== '' && Number.isFinite(Number(value))) return amount.format(Number(value));
    return String(value);
  }
  function fieldSection(title, row, fields) {
    const section = element('section', undefined, 'ws-record-section'), dl = element('dl', undefined, 'ws-record-fields');
    for (const [name, label] of fields) {
      const value = row[name]; if (value === undefined || value === null || value === '') continue;
      const dd = element('dd', displayValue(name, value)); dd.dir = 'auto';
      if (moneyFields.has(name) || /date|At$/.test(name)) dd.classList.add('ws-num');
      dl.append(element('dt', label), dd);
    }
    if (!dl.children.length) return null;
    section.append(element('h3', title), dl); return section;
  }
  // Inline copy-friendly inspector beside the existing high-density table.
  // The complete table, filters, and existing record editor remain available.
  const inlinePanels = new Map();
  function inlinePanel(key) {
    if (inlinePanels.has(key)) return inlinePanels.get(key);
    const table = $(key + 'MainTable'), list = table?.closest('.rowlist');
    if (!list) return null;
    // Moving an existing scroll container into a new wrapper resets scrollTop.
    // Capture the staff's place before the DOM reparent, not afterwards.
    const initialScroll = { y: window.scrollY, inner: listScrollers().map(el => [el, el.scrollTop]) };
    const split = element('div', undefined, 'ws-copy-layout');
    const pane = element('aside', undefined, 'ws-copy-pane');
    pane.hidden = true;
    pane.setAttribute('aria-label', key === 'visa' ? 'Selected visa details' : 'Selected candidate details');
    const head = element('div', undefined, 'ws-copy-head');
    const title = element('h3', key === 'visa' ? 'Visa details' : 'Candidate details');
    title.tabIndex = -1;
    const close = button('Full table', () => closeInline(key), 'secondary');
    close.setAttribute('aria-label', 'Close record details and show all table columns');
    head.append(title, close);
    const actions = element('div', undefined, 'ws-record-actions');
    const edit = button('Edit', null);
    const openRecord = button('Open record workspace', null, 'secondary');
    const copy = button('Copy details', null, 'secondary');
    const status = element('span', '', 'ws-copy-status');
    status.setAttribute('role', 'status');
    actions.append(edit, openRecord, copy);
    const body = element('div', undefined, 'ws-copy-body');
    pane.append(head, actions, body, status);
    list.before(split); split.append(list, pane);
    for (const [el, top] of initialScroll.inner) if (el.isConnected) el.scrollTop = top;
    const panel = { key, split, pane, title, close, actions, edit, openRecord, copy, status, body, selected: null, inspectedRole: '', enabled: false, originalScroll: initialScroll, toggle: document.querySelector('[data-ws-copy-toggle="' + key + '"]') };
    copy.onclick = async () => {
      if (!signedIn() || !permitted(key) || !panel.selected) return;
      // Only copy visible, authorized detail text. Never copy hidden fields.
      const content = [title.textContent, body.innerText].filter(Boolean).join('\n\n');
      try { await navigator.clipboard.writeText(content); status.textContent = 'Details copied.'; }
      catch { status.textContent = 'Clipboard unavailable. Select and copy the detail text instead.'; }
    };
    pane.addEventListener('keydown', event => {
      if (event.key !== 'Escape') return;
      event.preventDefault(); event.stopPropagation();
      const id = panel.selected; closeInline(key);
      if (id) [...table.tBodies[0]?.rows || []].find(row => row.dataset.wsRecordId === id)?.querySelector('[data-ws-inspect]')?.focus({ preventScroll: true });
    });
    inlinePanels.set(key, panel);
    return panel;
  }
  function closeInline(key, restoreScroll = true) {
    const panel = inlinePanels.get(key); if (!panel) return;
    const originalScroll = panel.originalScroll;
    panel.selected = null; panel.inspectedRole = ''; panel.enabled = false; panel.originalScroll = null;
    if (panel.toggle) { panel.toggle.setAttribute('aria-pressed', 'false'); panel.toggle.textContent = 'Copy view'; }
    panel.split.classList.remove('ws-copy-active');
    panel.pane.hidden = true;
    panel.body.replaceChildren(); panel.title.textContent = key === 'visa' ? 'Visa details' : 'Candidate details';
    panel.edit.onclick = null; panel.openRecord.onclick = null; panel.status.textContent = '';
    panel.split.querySelectorAll('tr[data-ws-copy-selected]').forEach(tr => { tr.removeAttribute('data-ws-copy-selected'); tr.removeAttribute('aria-selected'); });
    if (restoreScroll && originalScroll && signedIn()) {
      window.scrollTo({ top: originalScroll.y, behavior: 'instant' });
      for (const [el, top] of originalScroll.inner) if (el.isConnected) el.scrollTop = top;
    }
  }
  function inspect(kind, id, inline = false) {
    const key = kind === 'visa' ? 'visa' : 'pipeline';
    if (!permitted(key)) return;
    const record = records(key).find(r => String(r.id) === String(id)); if (!record) return;
    const panel = inline ? inlinePanel(key) : null;
    if (panel) {
      if (!panel.enabled && !panel.originalScroll) panel.originalScroll = { y: window.scrollY, inner: listScrollers().map(el => [el, el.scrollTop]) };
      panel.selected = String(id); panel.inspectedRole = role(); panel.edit.hidden = false; panel.openRecord.hidden = false;
      panel.enabled = true;
      if (panel.toggle) { panel.toggle.textContent = 'Full table'; panel.toggle.setAttribute('aria-pressed', 'true'); }
      panel.split.classList.add('ws-copy-active'); panel.pane.hidden = false;
      panel.status.textContent = '';
    } else { inspected = { kind, id: String(id) }; inspectedRole = role(); }
    const title = panel?.title || $('wsRecordTitle');
    title.textContent = record.name || record.fullName || (kind === 'visa' ? 'Visa details' : 'Candidate details');
    const body = panel?.body || $('wsRecordBody'); body.replaceChildren();
    const summary = element('p', undefined, 'ws-record-summary');
    for (const part of (kind === 'visa' ? [record.statusVisa, record.client, record.id] : [record.stage, record.client, record.id]).filter(v => v != null && String(v).trim())) summary.append(element('bdi', String(part)));
    if (summary.children.length) body.append(summary);
    const groups = kind === 'visa' ? [
      ['Overview', [['id','Record ID'],['nationality','Nationality'],['client','Client'],['visaCategory','Visa category'],['registeredAgencyName','Agency'],['sponsor','Sponsor']]],
      ['Assignment', [['statusVisa','Visa status'],['linkedRecruitmentCaseId','Linked candidate'],['visaDocumentNumber','Visa document number']]],
      ['Recorded deadlines', [['expirationDate','Qiwa expiry'],['candidateVisaExpiration','Candidate entry expiry'],['arrivalDate','Arrival date'],['updatedAt','Last record update']]],
      ['References and notes', [['visaCopyFileName','Visa copy filename'],['notes','Notes']]]
    ] : [
      ['Overview', [['id','Record ID'],['nationality','Nationality'],['position','Position'],['client','Client'],['recruitmentType','Recruitment type'],['agency','Agency']]],
      ['Recruitment status', [['stage','Current recorded stage'],['linkedVisaId','Linked visa'],['requestDate','Request date'],['updatedAt','Last record update']]],
      ['References and notes', [['notes','Notes']]]
    ];
    for (const [title, fields] of groups) { const section = fieldSection(title, record, fields); if (section) body.append(section); }
    if (kind !== 'visa' && canEdit()) {
      const salary = fieldSection('Employment and allowances (SAR)', record, [['basicSalary','Basic salary'],['foodAllowance','Food allowance'],['housingAllowance','Housing allowance'],['transportationAllowance','Transport allowance'],['specialAllowance','Other allowance'],['totalSalary','Total salary']]);
      if (salary) body.append(salary);
    }
    if (kind !== 'visa') {
      const dates = [['dateOfferSent','Offer sent'],['dateOfferSigned','Offer signed'],['dateMedicalOutset','Medical outset'],['dateMedicalResult','Medical result'],['dateSvpOutset','SVP/QVP outset'],['dateSvpResult','SVP/QVP result'],['dateBioOutset','Biometrics outset'],['dateBioResult','Biometrics result'],['dateArrivalKsa','KSA arrival'],['dateArrivedAccommodation','Accommodation arrival'],['dateWorkStarted','Work start']].filter(([field]) => window.SafwatCore?.isoDate(record[field]));
      const section = element('section', undefined, 'ws-record-section'); section.append(element('h3', 'Recorded milestones'));
      if (dates.length) {
        const rail = element('ol', undefined, 'ws-lifecycle-rail');
        for (const [field, label] of dates) { const item = element('li'); item.append(element('span', label), element('time', window.SafwatCore.isoDate(record[field]))); rail.append(item); }
        section.append(rail);
      } else section.append(element('p', 'No milestone dates recorded. The current stage alone does not establish an event history.', 'ws-note'));
      body.append(section);
    }
    const openRecord = panel?.openRecord || $('wsRecordOpen');
    openRecord.onclick = () => { if (panel) closeInline(key); else recordDialog.close(); setScope(key, { type: 'id', value: String(id), label: 'Record: ' + String(id) }); };
    const edit = panel?.edit || $('wsRecordEdit');
    const editFunction = kind === 'visa' ? 'openVisaForm' : typeof window._entEditCase === 'function' ? '_entEditCase' : 'openCaseForm';
    const editButton = () => [...($(key + 'MainTable')?.querySelectorAll('button[data-action][data-id]') || [])].find(b => b.dataset.action === (kind === 'visa' ? 'edit-visa' : 'edit-case') && String(b.dataset.id) === String(id) && controlAvailable(b));
    if (edit) {
      edit.hidden = !canEdit() || (!editButton() && typeof window[editFunction] !== 'function');
      edit.textContent = kind === 'visa' ? 'Edit visa' : 'Edit candidate';
      edit.onclick = () => {
        if (!permitted(key) || !canEdit() || !records(key).some(r => String(r.id) === String(id))) return;
        // Remember the list position before the dialog closes, and stay in
        // place when the record's workspace is already open.
        if (kind !== 'visa' && $('panel-pipeline')?.classList.contains('active')) {
          rememberReturn(String(id));
          if (panel?.originalScroll && returnTarget) {
            returnTarget.y = panel.originalScroll.y;
            returnTarget.inner = panel.originalScroll.inner;
            returnTarget.preserveExactScroll = true;
          }
        }
        if (panel) closeInline(key, false); else recordDialog.close();
        if (!$('panel-' + key)?.classList.contains('active')) open(key);
        // Clicking the actual row control preserves later validation, lock and
        // editor interceptors, including the current R-02 case form.
        const existing = editButton();
        if (existing) existing.click();
        else if (typeof window[editFunction] === 'function') window[editFunction](String(id));
      };
    }
    if (panel) {
      panel.split.querySelectorAll('tr[data-ws-copy-selected]').forEach(tr => { tr.removeAttribute('data-ws-copy-selected'); tr.removeAttribute('aria-selected'); });
      const row = [...($(key + 'MainTable')?.tBodies[0]?.rows || [])].find(tr => tr.dataset.wsRecordId === String(id));
      if (row) { row.dataset.wsCopySelected = ''; row.setAttribute('aria-selected', 'true'); }
    } else if (!recordDialog.open) recordDialog.showModal();
  }
  $('wsRecordClose').onclick = () => recordDialog.close();
  recordDialog.addEventListener('close', () => { inspected = null; $('wsRecordBody').replaceChildren(); $('wsRecordOpen').onclick = null; if ($('wsRecordEdit')) { $('wsRecordEdit').onclick = null; $('wsRecordEdit').hidden = true; } });
  function updateBoard() {
    const board = $('wsBoard'); board.replaceChildren();
    if (board.hidden || !permitted('pipeline')) return;
    if (!window.DB) { board.append(element('p', 'Load a database first.', 'ws-note')); return; }
    const groups = new Map();
    for (const row of filteredRows('pipeline')) {
      const stage = String(row.stage || '').trim() || '(Unspecified)';
      if (!groups.has(stage)) groups.set(stage, []); groups.get(stage).push(row);
    }
    let order = [];
    try { if (typeof PIPELINE_STAGE_SEQUENCE !== 'undefined') order = PIPELINE_STAGE_SEQUENCE.map(normalize); } catch { /* The optional sequence is owned by the legacy app. */ }
    const entries = [...groups].sort((a, b) => { const ai = order.indexOf(normalize(a[0])), bi = order.indexOf(normalize(b[0])); return (ai < 0 ? 999 : ai) - (bi < 0 ? 999 : bi) || a[0].localeCompare(b[0]); });
    for (const [stage, items] of entries) {
      const column = element('section', undefined, 'ws-board-column'); column.append(element('h3', stage + ' · ' + items.length));
      for (const row of items.slice(0, 30)) {
        const b = button(undefined, () => inspect('case', row.id), 'ws-board-record');
        b.append(element('strong', String(row.name || row.id || 'Unnamed')), element('small', [row.position, row.client].filter(Boolean).join(' · '))); column.append(b);
      }
      if (items.length > 30) column.append(button('View all ' + items.length + ' in this stage', () => { toggleBoard(false); setScope('pipeline', { type: 'stage', value: stage, label: 'Stage: ' + stage }); }, 'secondary'));
      board.append(column);
    }
    if (!groups.size) board.append(element('p', 'No candidates match the current filters.', 'ws-note'));
  }
  function toggleBoard(show) {
    if (show) closeInline('pipeline');
    $('wsBoard').hidden = !show;
    const table = $('pipelineMainTable'); if (table) table.closest('.rowlist').hidden = show;
    $('wsBoardToggle').setAttribute('aria-pressed', String(show)); $('wsBoardToggle').textContent = show ? 'Return to table' : 'Stage board';
    updateBoard();
    rememberView();
  }
  $('wsBoardToggle').onclick = () => toggleBoard($('wsBoard').hidden);

  const tableAdapters = [];
  for (const key of ['pipeline', 'visa']) {
    const table = $(key + 'MainTable'), compact = $('ws-' + key + '-compact'), passports = $('ws-' + key + '-passports'), sort = $('ws-' + key + '-sort');
    if (!table || !compact || !passports) continue;
    const nativeOrder = new WeakMap(), hiddenColumns = new Set(); let orderIndex = 0, scheduled = false, columnsSignature = '';
    // Table names open details inline; the full column table remains available.
    const copyToggle = button('Copy view', null, 'secondary');
    copyToggle.dataset.wsCopyToggle = key;
    copyToggle.setAttribute('aria-pressed', 'false');
    copyToggle.setAttribute('aria-label', 'Show a compact record list and copyable details');
    compact.closest('.ws-table-tools').append(copyToggle);
    copyToggle.onclick = () => {
      if (!permitted(key)) return;
      const pane = inlinePanel(key);
      if (!pane) return;
      if (pane.enabled) { closeInline(key); return; }
      if (!pane.originalScroll) pane.originalScroll = { y: window.scrollY, inner: listScrollers().map(el => [el, el.scrollTop]) };
      pane.enabled = true; pane.toggle = copyToggle;
      copyToggle.textContent = 'Full table'; copyToggle.setAttribute('aria-pressed', 'true');
      const first = [...table.tBodies[0]?.rows || []].find(tr => tr.dataset.wsRecordId);
      if (first) inspect(key === 'visa' ? 'visa' : 'case', first.dataset.wsRecordId, true);
      else { pane.split.classList.add('ws-copy-active'); pane.pane.hidden = false; pane.title.textContent = 'No records match'; pane.body.textContent = 'Adjust the filters to select a record.'; }
    };
    const chooser = element('details', undefined, 'ws-columns'); chooser.append(element('summary', 'Columns'));
    const options = element('div', undefined, 'ws-column-options'); chooser.append(options);
    compact.closest('.ws-table-tools').append(chooser);
    function apply() {
      scheduled = false;
      const headings = [...table.querySelectorAll('thead tr:first-child th')];
      const names = headings.map(th => th.textContent.trim());
      const nameIndex = names.findIndex(n => /^(?:(?:full )?name|candidate)$/i.test(n)), passportIndex = names.findIndex(n => /^passport$/i.test(n));
      const signature = names.join('|');
      if (columnsSignature !== signature) {
        columnsSignature = signature; options.replaceChildren();
        names.forEach((name, index) => {
          if (!name || index === nameIndex || index === passportIndex || /^actions?$/i.test(name)) return;
          const label = element('label'), check = document.createElement('input'); check.type = 'checkbox'; check.checked = !hiddenColumns.has(name);
          check.addEventListener('change', () => { if (check.checked) hiddenColumns.delete(name); else hiddenColumns.add(name); apply(); });
          label.append(check, document.createTextNode(name)); options.append(label);
        });
      }
      const lookup = new Map(records(key).map(r => [String(r.id), r]));
      for (const tr of table.rows) {
        [...tr.cells].forEach((cell, index) => {
          if (cell.colSpan !== 1) return;
          cell.classList.toggle('ws-passport', index === passportIndex);
          cell.classList.toggle('ws-column-hidden', hiddenColumns.has(names[index]));
        });
      }
      table.classList.toggle('ws-hide-passports', !passports.checked); table.classList.toggle('ws-compact', compact.checked);
      for (const tr of table.tBodies[0]?.rows || []) {
        if (!nativeOrder.has(tr)) nativeOrder.set(tr, orderIndex++);
        const marker = tr.querySelector('input[data-id],button[data-action][data-id]');
        const id = marker?.dataset.id; if (!id || !lookup.has(String(id))) continue;
        const record = lookup.get(String(id)); tr.dataset.wsRecordId = id;
        tr.querySelectorAll('input[type="checkbox"]').forEach(check => check.setAttribute('aria-label', 'Select ' + (record.name || record.fullName || id)));
        if (nameIndex >= 0) {
          const cell = tr.cells[nameIndex];
          if (cell && !cell.querySelector('[data-ws-inspect]')) {
            const existingControl = cell.querySelector('button,a,input,select');
            if (!existingControl) {
              [...cell.childNodes].filter(node => node.nodeType === Node.TEXT_NODE).forEach(node => node.remove());
              const link = button(record.name || record.fullName || id, () => inspect(key === 'visa' ? 'visa' : 'case', id, true), 'ws-record-link');
              link.dataset.wsInspect = id; link.setAttribute('aria-label', 'Inspect ' + (record.name || record.fullName || id));
              const nameNode = [...cell.children].find(node => /^(B|STRONG)$/.test(node.tagName) && node.textContent.trim() === (record.name || record.fullName || id));
              if (nameNode) nameNode.replaceWith(link); else cell.prepend(link);
            }
          }
        }
      }
      const body = table.tBodies[0], rows = body ? [...body.rows] : [];
      if (rows.length > 1) {
        const sortValue = sort?.value || '';
        const index = sortValue.startsWith('name') ? nameIndex : sortValue === 'client' ? names.findIndex(n => /^client$/i.test(n)) : -1;
        const desired = rows.slice().sort((a, b) => index < 0 ? nativeOrder.get(a) - nativeOrder.get(b) : (a.cells[index]?.textContent || '').localeCompare(b.cells[index]?.textContent || '', 'en', { numeric: true, sensitivity: 'base' }) * (sortValue === 'name-desc' ? -1 : 1));
        if (desired.some((row, i) => row !== rows[i])) body.append(...desired);
      }
      const pane = inlinePanels.get(key);
      if (pane?.enabled && pane.selected && ![...table.tBodies[0]?.rows || []].some(tr => tr.dataset.wsRecordId === pane.selected)) {
        pane.selected = null; pane.body.replaceChildren(); pane.title.textContent = 'Select a record'; pane.status.textContent = 'The previous record is outside the current filters.';
        pane.edit.hidden = true; pane.openRecord.hidden = true;
      }
      if (pane?.selected) for (const tr of table.tBodies[0]?.rows || []) {
        if (tr.dataset.wsRecordId === pane.selected) { tr.dataset.wsCopySelected = ''; tr.setAttribute('aria-selected', 'true'); }
      }
      if (key === 'pipeline' && !$('wsBoard').hidden) updateBoard();
      renderScope(key);
    }
    function schedule() { if (scheduled) return; scheduled = true; queueMicrotask(apply); }
    compact.onchange = apply; passports.onchange = apply; if (sort) sort.onchange = apply;
    // Legacy names sometimes render as links. Intercept their navigation before
    // legacy handlers can open the modal, while leaving checkboxes/actions alone.
    table.addEventListener('click', e => {
      if (!permitted(key)) return;
      const cell = e.target.closest('tbody td:nth-child(2)');
      const row = cell?.closest('tr[data-ws-record-id]');
      if (!row || e.target.closest('input,select,label')) return;
      e.preventDefault(); e.stopImmediatePropagation();
      inspect(key === 'visa' ? 'visa' : 'case', row.dataset.wsRecordId, true);
    }, true);
    table.addEventListener('click', e => {
      if (!permitted(key) || e.target.closest('button,a,input,select,label')) return;
      const row = e.target.closest('tbody tr[data-ws-record-id]');
      if (row) inspect(key === 'visa' ? 'visa' : 'case', row.dataset.wsRecordId, true);
    });
    table.addEventListener('keydown', event => {
      if (event.key !== 'Escape' || !inlinePanels.get(key)?.enabled) return;
      event.preventDefault(); event.stopPropagation();
      closeInline(key);
    });
    new MutationObserver(schedule).observe(table, { childList: true, subtree: true });
    const panel = $('panel-' + key);
    panel.addEventListener('input', e => { if (e.target.matches('input:not([type="checkbox"])')) { clearTimeout(refreshTimer); refreshTimer = setTimeout(() => { renderScope(key); if (key === 'pipeline') updateBoard(); }, 300); } });
    panel.addEventListener('change', e => { if (e.target.matches('select')) { renderScope(key); if (key === 'pipeline') updateBoard(); } });
    tableAdapters.push({ apply, passports, sort, key }); apply();
  }
  document.querySelectorAll('[data-ws-visa-status]').forEach(b => b.onclick = () => setScope('visa', { type: 'status', value: b.dataset.wsVisaStatus, label: b.textContent.trim() }));
  $('wsCollapse').onclick = () => {
    const collapsed = document.body.classList.toggle('ws-rail');
    $('wsCollapse').setAttribute('aria-expanded', String(!collapsed)); $('wsCollapse').setAttribute('aria-label', collapsed ? 'Expand sidebar' : 'Collapse sidebar');
  };
  const extraControls = [
    ['wsExecutive', 'ceoOpenDash', 'PROJECT D'], ['wsClaire', 'claireBtn', 'CLAIRE Assistant'], ['wsAccounts', 'entOpenApprovals', 'Account approvals'],
    ['wsHealth', 'entOpenSecurity', 'Data health and security'], ['wsBackups', 'entOpenBackups', 'Backups'], ['wsHelp', 'entOpenHelp', 'Help and shortcuts'], ['wsSignOut', 'entUserSignoutBtn', 'Sign out']
  ];
  const adminExtras = new Set(['wsAccounts', 'wsHealth', 'wsBackups']);
  function refreshExtras() {
    const allowHandover = permitted('pipeline');
    for (const id of ['wsHandoverNav', 'wsWorkforceLabel']) if ($(id).hidden === allowHandover) $(id).hidden = !allowHandover;
    if (!allowHandover) {
      clearHandover(true);
      if (signedIn() && $('panel-handover').classList.contains('active')) open('home');
    }
    for (const [id, target] of extraControls) {
      const control = $(id), original = $(target); if (!control) continue;
      const allow = signedIn() && (!adminExtras.has(id) || role() === 'admin') && controlAvailable(original);
      if (control.hidden === allow) control.hidden = !allow;
      control.onclick = () => { if (signedIn() && (!adminExtras.has(id) || role() === 'admin') && controlAvailable($(target))) { menu(false); $(target).click(); } };
    }
    const add = $('entAddCandidateBtn') || $('pipelineAddBtn');
    $('wsAddCandidate').hidden = !permitted('pipeline') || (!window.DB && !window.SafwatServer?.active) || !controlAvailable(add) || !canEdit();
    for (const [key, panel] of inlinePanels) {
      if (!panel.selected) continue;
      if (!permitted(key) || !records(key).some(row => String(row.id) === panel.selected)) closeInline(key);
      else if (panel.inspectedRole !== role()) inspect(key === 'visa' ? 'visa' : 'case', panel.selected, true);
    }
    if (recordDialog.open && inspected) {
      const key = inspected.kind === 'visa' ? 'visa' : 'pipeline';
      if (!permitted(key) || !records(key).some(row => String(row.id) === inspected.id)) recordDialog.close();
      else if (inspectedRole !== role()) inspect(inspected.kind, inspected.id);
    }
    refreshSync();
  }
  $('wsAddCandidate').onclick = () => {
    if (!permitted('pipeline') || !canEdit()) return;
    const add = $('entAddCandidateBtn') || $('pipelineAddBtn'); if (!controlAvailable(add)) return;
    open('pipeline'); add.click();
  };
  let saveOutcome = '', subscribedClaire = null;
  function refreshSync() {
    const control = $('wsSync'); if (!control) return;
    if (!signedIn() || typeof window.CLAIRE?.status !== 'function') { control.hidden = true; return; }
    if (window.SafwatServer?.active) {
      control.hidden=false;
      const revision=window.SafwatSupabaseBridge?.currentVersion();
      control.textContent=revision?'Cloud revision '+revision:'Paged reports';
      control.title='Open full workspace for editing and advanced tools';
      control.onclick=()=>window.SafwatServer.full();
      return;
    }
    control.title='';
    if (window.CLAIRE !== subscribedClaire && typeof window.CLAIRE.on === 'function') {
      subscribedClaire = window.CLAIRE;
      window.CLAIRE.on('saved', event => { saveOutcome = String(event?.outcome || ''); refreshSync(); });
    }
    const status = window.CLAIRE.status();
    // Connectivity is not a save acknowledgement. Show a cloud revision only
    // after the revision-bearing workspace baseline or a confirmed CAS write.
    let text = !status.dbLoaded ? 'No database loaded' : status.saveBlocked ? 'Save not confirmed — review' : status.saving ? 'Saving changes' : status.queued ? 'Save queued' : status.unsavedChanges ? 'Unsaved changes' : status.baselineVerified === false ? 'Save baseline not verified' : status.lastWrittenVersion != null ? 'Cloud revision ' + status.lastWrittenVersion : status.loadedRevision != null ? 'Cloud revision ' + status.loadedRevision : status.cloudReady ? 'Cloud connected' : 'Save status';
    if (/^error:|^failed/.test(saveOutcome) && !status.saving) text = /conflict|another user|changed|baseline/i.test(saveOutcome) ? 'Save conflict — review' : 'Save failed — review';
    control.hidden = false; if (control.textContent !== text) control.textContent = text;
    control.dataset.state = status.saveBlocked ? 'error' : status.saving ? 'saving' : /^Save (?:failed|conflict)/.test(text) ? 'error' : status.unsavedChanges || status.queued || status.baselineVerified === false ? 'pending' : 'idle';
    control.onclick = () => { if (signedIn() && typeof window.CLAIRE?.open === 'function') window.CLAIRE.open('status'); };
  }
  // Only reopen navigation destinations. Never replay an editor, action,
  // confirmation, file selection or record from navigation history.
  const views = window.SafwatView;
  const recordsReady = () => window.SafwatServer?.active ? window.SafwatServer.ready : Array.isArray(window.DB?.recruitmentCases) && Array.isArray(window.DB?.visaRecords);
  window.addEventListener('safwat-summary',()=>{
    if(!signedIn())return;
    refreshOverview(); refreshHandover(); refreshExtras();
  });
  let awaitingRecords = null;
  let project = null;
  const drawers = new Map([
    ['wsExecutive','ceoDashOv'], ['wsClaire','clairePanel'], ['wsAccounts','entApprovalsPanel'],
    ['wsHealth','entSecurityPanel'], ['wsBackups','entBackupPanel'], ['wsHelp','entHelpPanel']
  ]);
  const clientRoute = () => /^#r05(?:\/|$)/.test(location.hash);
  function rememberView() {
    if (!views || !signedIn() || !opened) return;
    const page = nav.querySelector('.tab.active[data-tab]')?.dataset.tab;
    if (!page || !permitted(page)) return;
    const drawer = [...drawers].find(([, id]) => $(id)?.classList.contains('open'))?.[0];
    const view = {page, board:page === 'pipeline' && !$('wsBoard').hidden, drawer};
    if (drawer === 'wsExecutive' && $('ceoBack')) view.project = project;
    if (drawer === 'wsClaire') view.section = $('clairePanel')?.querySelector('.tabs .on')?.dataset.t;
    views.save(view, page !== 'client-status');
  }
  if (views) {
    $('ceoDashBody')?.addEventListener('click', event => {
      const tile = event.target.closest('.ceo-tile[data-proj]');
      if (!tile && !event.target.closest('#ceoBack')) return;
      project = tile?.dataset.proj;
      rememberView();
    });
    $('clairePanel')?.querySelector('.tabs')?.addEventListener('click', rememberView);
    const drawerChanges = new MutationObserver(rememberView);
    for (const id of drawers.values()) {
      if ($(id)) drawerChanges.observe($(id), {attributes:true, attributeFilter:['class']});
    }
  }
  function restoreDrawer(saved) {
    if (!drawers.has(saved.drawer) || !navVisible($(saved.drawer))) return;
    $(saved.drawer).click();
    if (saved.drawer === 'wsClaire' && saved.section) {
      const sections = $('clairePanel')?.querySelectorAll('.tabs button[data-t]') || [];
      [...sections].find(btn => btn.dataset.t === saved.section)?.click();
    }
    if (saved.drawer === 'wsExecutive' && saved.project && $('ceoDashOv')?.classList.contains('open')) {
      // PROJECT D loads its project tiles asynchronously. Match only a tile
      // rendered by the current dashboard, never an arbitrary stored selector.
      const dashboard = $('ceoDashBody');
      const check = () => {
        const tiles = dashboard.querySelectorAll('.ceo-tile[data-proj]');
        const active = signedIn() && $('ceoDashOv').classList.contains('open');
        if (active && !tiles.length) return;
        pending.disconnect();
        if (active) [...tiles].find(tile => tile.dataset.proj === saved.project)?.click();
      };
      const pending = new MutationObserver(check);
      pending.observe(dashboard, {childList:true});
      pending.observe($('ceoDashOv'), {attributes:true, attributeFilter:['class']});
      check();
    }
  }
  function waitForDatabase() {
    // The legacy database control is hidden during startup. Its own role
    // listener must make it available before we can use it.
    return new Promise(resolve => {
      const ready = new MutationObserver(() => {
        if (!signedIn() || permitted('database')) finish();
      });
      const timer = setTimeout(finish, 2000);
      function finish() { clearTimeout(timer); ready.disconnect(); resolve(); }
      ready.observe(nav, {subtree:true, attributes:true, attributeFilter:['style','hidden','disabled','aria-disabled']});
      ready.observe(document.body, {attributes:true, attributeFilter:['class']});
    });
  }
  for (const key of ['visa','pipeline']) window.SafwatResume?.register(key,{
    capture:()=>scopes[key],
    restore(scope) {
      if (scope && ['stage','state','status','client','deployed-client','id'].includes(scope.type)
          && typeof scope.value === 'string' && typeof scope.label === 'string') scopes[key]=scope;
      refreshNative(key);
    }
  });
  function currentReport() {
    const profile = window.EntRbac?.myRecord;
    const page = nav.querySelector('.tab.active[data-tab]')?.dataset.tab;
    if (!signedIn() || !profile?.uid || !page || !permitted(page)) return null;
    return {page,uid:profile.uid,role:profile.verifiedRole || profile.role,clients:profile.clientScopes};
  }
  async function land() {
    if (opened || !signedIn() || document.documentElement.classList.contains('ceo-route')) return;
    opened = true;
    const saved = views?.take();
    const page = clientRoute() ? 'client-status' : saved?.page;
    if (page === 'database' && !permitted(page)) {
      const profile = window.EntRbac?.myRecord;
      if (profile?.verifiedRole === 'super_admin') await waitForDatabase();
      if (!signedIn() || profile?.uid !== window.EntRbac?.myRecord?.uid) return;
    }
    if (!page || !open(page)) open('home');
    else if (page === saved?.page) {
      if (page === 'pipeline' && saved.board === true) toggleBoard(true);
      restoreDrawer(saved);
    }
    window.SafwatResume?.resume(currentReport,()=>!awaitingRecords && recordsReady());
  }
  function session() {
    const auth = signedIn();
    if (!auth) {
      if (previousAuth === true) window.SafwatServer?.reset();
      if (previousAuth === false) return;
      if (previousAuth === true) { views?.save(null, true); window.SafwatResume?.clear(); window.SafwatPages?.reset(); }
      awaitingRecords = project = null;
      clearOverview(); clearHandover(true); recordDialog.close(); $('wsRecordBody').replaceChildren(); closeInline('pipeline'); closeInline('visa'); toggleBoard(false);
      recent = []; opened = false; lastDb = null; saveOutcome = '';
      $('wsRecent').replaceChildren(); $('wsResults').replaceChildren(); input.value = ''; dialog.close(); menu(false);
      for (const key of ['pipeline', 'visa']) { scopes[key] = null; $(scopeIds[key])?.replaceChildren(); if ($(scopeIds[key])) $(scopeIds[key]).hidden = true; }
      ['pipelineSearch','visaSearch','entPipeSearch','opsSearch','opsClient','opsType'].forEach(id => { if ($(id)) $(id).value = ''; });
      for (const key of ['pipeline', 'visa']) resetNativeFilters(key);
      tableAdapters.forEach(adapter => { adapter.passports.checked = false; if (adapter.sort) adapter.sort.value = ''; adapter.apply(); });
      refreshExtras(); previousAuth = false; return;
    }
    if (previousAuth === true) { refreshExtras(); return; }
    previousAuth = true; render(); refreshExtras();
    // The HR-02 permission listener runs after this body observer.
    if (views) views.ready = Promise.resolve().then(land);
    else land();
  }
  new MutationObserver(session).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  new MutationObserver(() => {
    if (!signedIn()) return;
    render(); refreshOverview(); refreshExtras();
    if ($('panel-handover').classList.contains('active')) refreshHandover();
    if (dialog.open) results();
    for (const key of ['pipeline','visa']) if (!permitted(key)) { scopes[key] = null; renderScope(key); }
    if (!permitted('pipeline')) { $('wsBoard').replaceChildren(); }
  }).observe(nav, { subtree: true, attributes: true, attributeFilter: ['style', 'disabled', 'hidden', 'aria-disabled'] });
  // Listen to the existing save event, and refresh only changed snapshots. No
  // extra realtime subscription and no record/search persistence are introduced.
  setInterval(() => {
    installScopes(); refreshExtras();
    if (!signedIn()) { lastDb = null; return; }
    if (awaitingRecords && recordsReady()) {
      const key = awaitingRecords;
      awaitingRecords = null;
      if ($('panel-' + key).classList.contains('active') && permitted(key)) {
        if (key === 'operations') $('opsRefresh').click();
        else nav.querySelector('[data-tab="client-status"]').click();
      }
    }
    if (window.DB !== lastDb) {
      lastDb = window.DB;
      if ($('panel-home').classList.contains('active')) refreshOverview();
      if ($('panel-handover').classList.contains('active')) refreshHandover();
      for (const key of ['pipeline', 'visa']) renderScope(key);
      updateBoard();
    }
  }, 1500);
  /* ---------- candidate edit round trip ----------
     The editor owns persistence and the opaque authorization/database context.
     This layer restores list position only while that context is still current. */
  const editor = $('rcOverlay'), editorCard = $('rcCard');
  const saveStates = new Map(), pendingFrames = new Set();
  let returnTarget = null, editorOpener = null, editorWasOpen = false, keepFocus = null;
  let restoreGeneration = 0, focusGeneration = 0, announcementGeneration = 0;
  const live = element('p', '', 'ws-visually-hidden'); live.id = 'wsCaseLive'; live.setAttribute('aria-live', 'polite'); live.setAttribute('role', 'status'); document.body.append(live);
  const captureContext = () => window.SafwatCaseEditor?.captureContext() || null;
  const currentContext = context => !!context && signedIn() && canEdit() && window.SafwatCaseEditor?.isContextCurrent(context) === true;
  const saveLabels = { pending: 'Saving…', saved: 'Saved', retrying: 'Not saved yet', failed: 'Not saved', conflict: 'Save stopped — conflict' };
  function nextFrame(context, callback) {
    if (!currentContext(context)) return;
    const handle = requestAnimationFrame(() => { pendingFrames.delete(handle); if (currentContext(context)) callback(); });
    pendingFrames.add(handle);
  }
  function announce(text, context = captureContext()) {
    if (!currentContext(context)) return;
    const generation = ++announcementGeneration;
    live.textContent = '';
    nextFrame(context, () => { if (generation === announcementGeneration) live.textContent = text; });
  }
  // The candidate list scrolls inside its own container as well as the page.
  function listScrollers() {
    const out = [];
    for (let node = $('pipelineMainTable')?.parentElement; node && node !== document.body; node = node.parentElement) {
      if (node.scrollHeight > node.clientHeight + 1 && /(auto|scroll)/.test(getComputedStyle(node).overflowY)) out.push(node);
    }
    return out;
  }
  function rememberReturn(id) {
    const context = captureContext();
    returnTarget = context ? { context, id: String(id || ''), y: window.scrollY, inner: listScrollers().map(el => [el, el.scrollTop]) } : null;
  }
  function editingId() { const match = /RC-\d+/.exec($('rcIdTag')?.textContent || ''); return match ? match[0] : ''; }
  function caseRow(id) {
    return id ? [...($('pipelineMainTable')?.tBodies[0]?.rows || [])].find(tr => tr.dataset.wsRecordId === String(id) || [...tr.querySelectorAll('[data-id]')].some(el => el.dataset.id === String(id))) : null;
  }
  function markRows() {
    const body = $('pipelineMainTable')?.tBodies[0]; if (!body) return;
    for (const [id, state] of saveStates) if (!currentContext(state.context)) { clearTimeout(state.timer); saveStates.delete(id); }
    if (keepFocus && Date.now() < keepFocus.until && currentContext(keepFocus.context) && $('panel-pipeline')?.classList.contains('active')) {
      const active = document.activeElement;
      if ((!active || active === document.body || !active.isConnected) && !editor?.classList.contains('open') && !recordDialog.open) {
        for (const [el, top] of keepFocus.inner) if (el.isConnected && Math.abs(el.scrollTop - top) > 2) el.scrollTop = top;
        caseRow(keepFocus.id)?.querySelector('[data-ws-inspect]')?.focus({ preventScroll: true });
      }
    } else keepFocus = null;
    for (const tr of body.rows) {
      const state = saveStates.get(tr.dataset.wsRecordId || ''), outcome = state?.outcome || '';
      if ((tr.dataset.wsSave || '') !== outcome) { if (outcome) tr.dataset.wsSave = outcome; else delete tr.dataset.wsSave; }
      const link = tr.querySelector('[data-ws-inspect]'); if (!link) continue;
      const text = outcome ? saveLabels[outcome] || '' : '';
      if ((link.dataset.wsSaveLabel || '') !== text) { if (text) link.dataset.wsSaveLabel = text; else delete link.dataset.wsSaveLabel; }
    }
  }
  function returnToList() {
    const generation = ++restoreGeneration, target = returnTarget, opener = editorOpener;
    returnTarget = null; editorOpener = null;
    if (!target || !currentContext(target.context) || !$('panel-pipeline')?.classList.contains('active')) {
      if (opener && currentContext(opener.context) && opener.el.isConnected && opener.el.offsetParent !== null && !recordDialog.open) opener.el.focus({ preventScroll: true });
      return;
    }
    nextFrame(target.context, () => nextFrame(target.context, () => {
      if (generation !== restoreGeneration || editor?.classList.contains('open') || recordDialog.open || !$('panel-pipeline')?.classList.contains('active')) return;
      window.scrollTo({ top: target.y, behavior: 'instant' });
      for (const [el, top] of target.inner) if (el.isConnected) el.scrollTop = top;
      const row = caseRow(target.id);
      if (!row) {
        if (target.id) announce(target.id + ' is not in the current filtered list. Clear or change filters to see it.', target.context);
        // A filtered-out row is detached after save. Focus an actually visible
        // control rather than the hidden legacy panel heading or stale row.
        const fallback = [
          document.querySelector('#pipelineFilterClient'),
          document.querySelector('#panel-pipeline .filter-bar select'),
          document.querySelector('#panel-pipeline .filter-bar input'),
          document.querySelector('#panel-pipeline h2'),
          document.querySelector('[data-tab="pipeline"]')
        ].find(el => el && el.isConnected && !el.disabled && el.offsetParent !== null);
        if (fallback) { if (fallback.matches('h2')) fallback.tabIndex = -1; fallback.focus({ preventScroll: true }); }
        return;
      }
      const box = row.getBoundingClientRect(), frame = listScrollers()[0]?.getBoundingClientRect();
      const top = Math.max(64, frame ? frame.top : 0), bottom = Math.min(innerHeight - 48, frame ? frame.bottom : innerHeight);
      // The row was visibly selected before entering the inline pane. Reflowing
      // the pane can alter row geometry; do not shift the original list to
      // second-guess its deliberately captured scroll position.
      if (!target.preserveExactScroll && (box.top < top || box.bottom > bottom)) row.scrollIntoView({ block: 'nearest', behavior: 'instant' });
      (row.querySelector('[data-ws-inspect]') || row.querySelector('button,input'))?.focus({ preventScroll: true });
      keepFocus = { context: target.context, id: target.id, until: Date.now() + 4000, inner: listScrollers().map(el => [el, el.scrollTop]) };
    }));
  }
  function clearRoundTrip() {
    restoreGeneration++; focusGeneration++; announcementGeneration++;
    for (const handle of pendingFrames) cancelAnimationFrame(handle);
    pendingFrames.clear();
    saveStates.forEach(state => clearTimeout(state.timer)); saveStates.clear();
    returnTarget = null; editorOpener = null; keepFocus = null; live.textContent = ''; markRows();
  }
  // New user intent wins over restoring focus after a realtime table render.
  function userIntent(event) {
    keepFocus = null;
    if (!editor?.classList.contains('open') && !recordDialog.open) restoreGeneration++;
  }
  for (const type of ['pointerdown', 'wheel', 'touchstart', 'keydown']) document.addEventListener(type, userIntent, { capture: true, passive: true });
  nav.addEventListener('click', () => { restoreGeneration++; keepFocus = null; returnTarget = null; editorOpener = null; });
  if (editor && editorCard) {
    const title = editorCard.querySelector('#rcHead h2');
    if (title && !title.id) title.id = 'rcTitle';
    editorCard.setAttribute('role', 'dialog'); editorCard.setAttribute('aria-modal', 'true'); editorCard.setAttribute('aria-labelledby', 'rcTitle');
    $('rcClose')?.setAttribute('aria-label', 'Close editor without saving');
    new MutationObserver(() => {
      const isOpen = editor.classList.contains('open');
      if (isOpen === editorWasOpen) return;
      editorWasOpen = isOpen;
      const generation = ++focusGeneration;
      if (isOpen) {
        restoreGeneration++; keepFocus = null;
        const context = captureContext(), id = editingId();
        if (!context) return;
        if (returnTarget && !currentContext(returnTarget.context)) returnTarget = null;
        if (!returnTarget && $('panel-pipeline')?.classList.contains('active')) rememberReturn(id);
        if (returnTarget && !returnTarget.id) returnTarget.id = id;
        const opener = document.activeElement;
        editorOpener = opener && opener !== document.body && !editor.contains(opener) ? { context, el: opener } : null;
        nextFrame(context, () => {
          if (generation !== focusGeneration || !editor.classList.contains('open') || $('dupDlg')?.classList.contains('open')) return;
          // Staff may have already chosen a field before this opening frame.
          // Keep that input target instead of redirecting their next keystroke.
          if (editor.contains(document.activeElement)) return;
          $('rc_name')?.focus({ preventScroll: true });
        });
      } else returnToList();
    }).observe(editor, { attributes: true, attributeFilter: ['class'] });
    editor.addEventListener('keydown', event => {
      if (!editor.classList.contains('open') || $('dupDlg')?.classList.contains('open')) return;
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); $('rcClose')?.click(); return; }
      if (event.key !== 'Tab') return;
      const items = [...editorCard.querySelectorAll('button,input,select,textarea,[tabindex]:not([tabindex="-1"])')].filter(el => !el.disabled && el.offsetParent !== null);
      if (!items.length) return;
      const first = items[0], last = items.at(-1);
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    });
  }
  document.addEventListener('safwat:case-save', event => {
    const { id, outcome, message, context, requestId } = event.detail || {};
    if (!id || !saveLabels[outcome] || !currentContext(context)) return;
    const previous = saveStates.get(id);
    if (previous && Number.isFinite(requestId) && Number.isFinite(previous.requestId) && requestId < previous.requestId) return;
    clearTimeout(previous?.timer);
    const state = { outcome, context, requestId };
    if (outcome === 'saved') state.timer = setTimeout(() => { if (saveStates.get(id) === state) { saveStates.delete(id); markRows(); } }, 8000);
    saveStates.set(id, state); markRows();
    const name = records('pipeline').find(row => String(row.id) === String(id))?.name || id;
    const hidden = $('panel-pipeline')?.classList.contains('active') && !caseRow(id) ? ' Not shown with the current filters.' : '';
    if (outcome !== 'pending') announce(name + ': ' + saveLabels[outcome] + (outcome === 'saved' ? '.' : message ? '. ' + message : '.') + hidden, context);
  });
  new MutationObserver(markRows).observe($('pipelineMainTable') || document.body, { childList: true, subtree: true });
  document.addEventListener('safwat:case-context-reset', clearRoundTrip);
  new MutationObserver(() => { if (!signedIn()) clearRoundTrip(); })
    .observe(document.body, { attributes: true, attributeFilter: ['class'] });
  // Inspector actions sit beside the title instead of after every section.
  (() => {
    const head = recordDialog.querySelector('.ws-dialog-head'), bar = element('div', undefined, 'ws-record-actions');
    if (!head || !$('wsRecordEdit') || !$('wsRecordOpen')) return;
    bar.append($('wsRecordEdit'), $('wsRecordOpen')); head.after(bar);
  })();
  installScopes(); session(); refreshExtras(); menu(false);
})();
