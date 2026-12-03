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
  const labels = { home: 'Recruitment overview', visa: 'Visa inventory', pipeline: 'Recruitment pipeline', operations: 'Operations', offer: 'Offer creation', 'offer-signing': 'Offer signing', guide: 'Toolkit guide', database: 'Database' };
  const descriptions = { visa: 'Visa slots, assignments and recorded deadlines', pipeline: 'Candidates, recruitment stages and employment details', operations: 'Client delivery, follow-ups and visa deadlines', offer: 'Create employment offers from a template', 'offer-signing': 'Apply signature and stamp images to local PDF offers', guide: 'Find a tool and its workflow', database: 'Database, imports, data health and backups' };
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
  const permitted = key => signedIn() && tabs().some(t => t.dataset.tab === key);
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
    if (!open('operations')) return;
    // Existing read-only Operations handlers compute every result and export.
    for (const [id, value, event] of [['opsClient', client || '', 'change'], ['opsType', type || '', 'change'], ['opsSearch', search || '', 'input']]) {
      const el = $(id); if (!el) continue;
      el.value = value; el.dispatchEvent(new Event(event, { bubbles: true }));
    }
    $('opsQueueCard')?.scrollIntoView({ block: 'start' });
  }
  function clearOverview() {
    ['wsOverviewMetrics', 'wsStages', 'wsPriorities', 'wsClients'].forEach(id => $(id)?.replaceChildren());
    $('wsOverviewStatus').textContent = 'Load a database to view recruitment metrics.';
    $('wsOverviewRefresh').disabled = !signedIn();
  }
  function refreshOverview() {
    clearOverview();
    if (!signedIn()) return;
    const db = window.DB, core = window.SafwatCore;
    if (!core || !Array.isArray(db?.recruitmentCases) || !Array.isArray(db?.visaRecords)) return;
    const accessible = { recruitmentCases: permitted('pipeline') ? records('pipeline') : [], visaRecords: permitted('visa') ? records('visa') : [] };
    const model = core.analyze(accessible, { staleDays: 14, horizon: 30 });
    const sum = key => model.clients.reduce((n, r) => n + r[key], 0);
    const available = accessible.visaRecords.filter(r => normalize(r.statusVisa) === 'UNUSED');
    const fmt = n => n.toLocaleString('en');
    const metrics = [
      ['Active candidates', sum('active'), 'pipeline', () => setScope('pipeline', { type: 'state', value: 'active', label: 'Active candidates' })],
      ['Available visa slots', available.length, 'visa', () => setScope('visa', { type: 'status', value: 'UNUSED', label: 'Available visa slots' })],
      ['Deployed candidates', sum('deployed'), 'pipeline', () => setScope('pipeline', { type: 'state', value: 'deployed', label: 'Deployed candidates' })],
      ['Follow-ups due', sum('stale'), 'operations', () => openOperations('follow-up')]
    ];
    for (const [label, count, key, action] of metrics) {
      if (!permitted(key)) continue;
      const b = button(undefined, action, 'ws-metric');
      b.append(element('span', label), element('strong', fmt(count)), element('small', 'View matching records'));
      $('wsOverviewMetrics').append(b);
    }
    const stages = new Map();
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
      const count = model.queue.filter(match).length;
      const b = button(undefined, () => openOperations(type), 'ws-priority'); b.disabled = !permitted('operations');
      b.append(element('span', label), element('strong', fmt(count))); $('wsPriorities').append(b);
    }
    // The first few actual exceptions explain the action; identifiers and passports
    // stay out of the overview. All details are re-resolved on authorized click.
    for (const item of model.queue.slice(0, 4)) {
      const detail = button(undefined, () => inspect(item.kind, item.id), 'ws-priority-detail');
      detail.disabled = !permitted(item.kind === 'visa' ? 'visa' : 'pipeline');
      detail.append(element('strong', item.client), element('span', item.reason)); $('wsPriorities').append(detail);
    }
    const slots = new Map();
    for (const row of available) slots.set(clientName(row), (slots.get(clientName(row)) || 0) + 1);
    for (const client of model.clients) {
      const row = element('tr'), name = element('th'); name.scope = 'row'; name.dir = 'auto';
      name.append(button(client.client, () => openOperations('', client.client), 'ws-record-link')); row.append(name);
      for (const n of [client.active, client.deployed, slots.get(client.client) || 0, client.stale]) row.append(element('td', fmt(n)));
      $('wsClients').append(row);
    }
    if (!model.clients.length) { const tr = element('tr'), td = element('td', 'No client records.'); td.colSpan = 5; tr.append(td); $('wsClients').append(tr); }
    $('wsOverviewStatus').textContent = 'Loaded-record snapshot · ' + new Date().toLocaleTimeString('en-GB', { timeZone: 'Asia/Riyadh' }) + ' Riyadh · Refresh after edits or cloud updates.';
  }
  $('wsOverviewRefresh').addEventListener('click', refreshOverview);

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
    if (key !== 'home') recent = [key, ...recent.filter(k => k !== key)].slice(0, 4);
    $('wsLocation').textContent = labels[key] || tab.textContent.trim();
    nav.querySelectorAll('.tab[data-tab]').forEach(t => t.setAttribute('aria-current', t === tab ? 'page' : 'false'));
    menu(false); render();
    if (key === 'home') refreshOverview();
    if (key === 'pipeline' || key === 'visa') { renderScope(key); if (key === 'pipeline') updateBoard(); }
  });

  function fieldSection(title, row, fields) {
    const section = element('section', undefined, 'ws-record-section'), dl = element('dl', undefined, 'ws-record-fields');
    for (const [name, label] of fields) {
      const value = row[name]; if (value === undefined || value === null || value === '') continue;
      const dd = element('dd', String(value)); dd.dir = 'auto';
      dl.append(element('dt', label), dd);
    }
    if (!dl.children.length) return null;
    section.append(element('h3', title), dl); return section;
  }
  function inspect(kind, id) {
    const key = kind === 'visa' ? 'visa' : 'pipeline';
    if (!permitted(key)) return;
    const record = records(key).find(r => String(r.id) === String(id)); if (!record) return;
    inspected = { kind, id: String(id) }; inspectedRole = role();
    $('wsRecordTitle').textContent = record.name || record.fullName || (kind === 'visa' ? 'Visa details' : 'Candidate details');
    const body = $('wsRecordBody'); body.replaceChildren();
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
    $('wsRecordOpen').onclick = () => { recordDialog.close(); setScope(key, { type: 'id', value: String(id), label: 'Record: ' + String(id) }); };
    const edit = $('wsRecordEdit');
    const editFunction = kind === 'visa' ? 'openVisaForm' : typeof window._entEditCase === 'function' ? '_entEditCase' : 'openCaseForm';
    const editButton = () => [...($(key + 'MainTable')?.querySelectorAll('button[data-action][data-id]') || [])].find(b => b.dataset.action === (kind === 'visa' ? 'edit-visa' : 'edit-case') && String(b.dataset.id) === String(id) && controlAvailable(b));
    if (edit) {
      edit.hidden = !canEdit() || (!editButton() && typeof window[editFunction] !== 'function');
      edit.onclick = () => {
        if (!permitted(key) || !canEdit() || !records(key).some(r => String(r.id) === String(id))) return;
        recordDialog.close(); open(key);
        // Clicking the actual row control preserves later validation, lock and
        // editor interceptors, including the current R-02 case form.
        const existing = editButton();
        if (existing) existing.click();
        else if (typeof window[editFunction] === 'function') window[editFunction](String(id));
      };
    }
    if (!recordDialog.open) recordDialog.showModal();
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
    $('wsBoard').hidden = !show;
    const table = $('pipelineMainTable'); if (table) table.closest('.rowlist').hidden = show;
    $('wsBoardToggle').setAttribute('aria-pressed', String(show)); $('wsBoardToggle').textContent = show ? 'Return to table' : 'Stage board';
    updateBoard();
  }
  $('wsBoardToggle').onclick = () => toggleBoard($('wsBoard').hidden);

  const tableAdapters = [];
  for (const key of ['pipeline', 'visa']) {
    const table = $(key + 'MainTable'), compact = $('ws-' + key + '-compact'), passports = $('ws-' + key + '-passports'), sort = $('ws-' + key + '-sort');
    if (!table || !compact || !passports) continue;
    const nativeOrder = new WeakMap(), hiddenColumns = new Set(); let orderIndex = 0, scheduled = false, columnsSignature = '';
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
              const link = button(record.name || record.fullName || id, () => inspect(key === 'visa' ? 'visa' : 'case', id), 'ws-record-link');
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
      if (key === 'pipeline' && !$('wsBoard').hidden) updateBoard();
      renderScope(key);
    }
    function schedule() { if (scheduled) return; scheduled = true; queueMicrotask(apply); }
    compact.onchange = apply; passports.onchange = apply; if (sort) sort.onchange = apply;
    table.addEventListener('click', e => {
      if (e.target.closest('button,a,input,select,label')) return;
      const row = e.target.closest('tbody tr[data-ws-record-id]');
      if (row) inspect(key === 'visa' ? 'visa' : 'case', row.dataset.wsRecordId);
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
    for (const [id, target] of extraControls) {
      const control = $(id), original = $(target); if (!control) continue;
      const allow = signedIn() && (!adminExtras.has(id) || role() === 'admin') && controlAvailable(original);
      if (control.hidden === allow) control.hidden = !allow;
      control.onclick = () => { if (signedIn() && (!adminExtras.has(id) || role() === 'admin') && controlAvailable($(target))) { menu(false); $(target).click(); } };
    }
    const add = $('entAddCandidateBtn') || $('pipelineAddBtn');
    $('wsAddCandidate').hidden = !permitted('pipeline') || !window.DB || !controlAvailable(add) || !canEdit();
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
    if (window.CLAIRE !== subscribedClaire && typeof window.CLAIRE.on === 'function') {
      subscribedClaire = window.CLAIRE;
      window.CLAIRE.on('saved', event => { saveOutcome = String(event?.outcome || ''); refreshSync(); });
    }
    const status = window.CLAIRE.status();
    let text = !status.dbLoaded ? 'No database loaded' : status.saving ? 'Saving changes' : status.queued ? 'Save queued' : status.unsavedChanges ? 'Unsaved changes' : status.lastWrittenVersion != null ? 'Cloud revision ' + status.lastWrittenVersion : status.cloudReady ? 'Cloud connected' : 'Save status';
    if (/^error:|^failed/.test(saveOutcome) && !status.saving) text = /conflict|another user|changed|baseline/i.test(saveOutcome) ? 'Save conflict — review' : 'Save failed — review';
    control.hidden = false; if (control.textContent !== text) control.textContent = text;
    control.dataset.state = status.saving ? 'saving' : /^Save (?:failed|conflict)/.test(text) ? 'error' : status.unsavedChanges || status.queued ? 'pending' : 'idle';
    control.onclick = () => { if (signedIn() && typeof window.CLAIRE?.open === 'function') window.CLAIRE.open('status'); };
  }
  function session() {
    const auth = signedIn();
    if (!auth) {
      if (previousAuth === false) return;
      clearOverview(); recordDialog.close(); $('wsRecordBody').replaceChildren(); toggleBoard(false);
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
    if (!opened && !document.documentElement.classList.contains('ceo-route')) { opened = true; open('home'); }
  }
  new MutationObserver(session).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  new MutationObserver(() => {
    if (!signedIn()) return;
    render(); refreshOverview(); refreshExtras();
    if (dialog.open) results();
    for (const key of ['pipeline','visa']) if (!permitted(key)) { scopes[key] = null; renderScope(key); }
    if (!permitted('pipeline')) { $('wsBoard').replaceChildren(); }
  }).observe(nav, { subtree: true, attributes: true, attributeFilter: ['style', 'disabled', 'hidden', 'aria-disabled'] });
  // Listen to the existing save event, and refresh only changed snapshots. No
  // extra realtime subscription and no record/search persistence are introduced.
  setInterval(() => {
    installScopes(); refreshExtras();
    if (!signedIn()) { lastDb = null; return; }
    if (window.DB !== lastDb) {
      lastDb = window.DB;
      if ($('panel-home').classList.contains('active')) refreshOverview();
      for (const key of ['pipeline', 'visa']) renderScope(key);
      updateBoard();
    }
  }, 1500);
  installScopes(); session(); refreshExtras(); menu(false);
})();
