/* Workspace presentation only. No database writes or authentication changes. */
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const nav = document.querySelector('.sidebar nav');
  const signedIn = () => document.body.classList.contains('ent-authenticated');
  const labels = { home: 'Recruitment overview', visa: 'Visa inventory', pipeline: 'Recruitment pipeline', operations: 'Operations', offer: 'Offer creation', 'offer-signing': 'Offer Signing', guide: 'Explore all tools' };
  const descriptions = { visa: 'Track assignments and visa deadlines.', pipeline: 'Move recruitment forward, one candidate at a time.', operations: 'See client delivery and your next follow-ups.', offer: 'Turn candidate details into a ready-to-send offer.', 'offer-signing': 'Apply signature and stamp images to PDF offers locally.', guide: 'Find the right tool for your next task.' };
  let recent = [], opened = false;
  const tabs = () => [...nav.querySelectorAll('.tab[data-tab]')].filter(t => !t.disabled && getComputedStyle(t).display !== 'none' && getComputedStyle(t).visibility !== 'hidden');
  function open(key) {
    if (!signedIn()) return;
    const tab = tabs().find(t => t.dataset.tab === key);
    if (!tab) return;
    tab.click();
    const heading = document.querySelector('#panel-' + key + ' h2');
    if (heading) { heading.tabIndex = -1; heading.focus({ preventScroll: true }); }
    window.scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
  }
  function render() {
    if (!signedIn()) return;
    const available = tabs();
    $('wsDate').textContent = new Intl.DateTimeFormat('en', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'Asia/Riyadh' }).format(new Date());
    $('wsRecent').replaceChildren();
    for (const key of recent.filter(k => available.some(t => t.dataset.tab === k))) {
      const b = document.createElement('button'); b.className = 'ws-recent'; b.textContent = labels[key] || available.find(t => t.dataset.tab === key).textContent.trim(); b.onclick = () => open(key); $('wsRecent').append(b);
    }
    $('wsRecentEmpty').hidden = $('wsRecent').children.length > 0;
    document.querySelectorAll('[data-ws-open]').forEach(b => { b.hidden = !available.some(t => t.dataset.tab === b.dataset.wsOpen); });
  }
  // Current-record snapshot only. No writes, new listeners to Firebase or browser storage.
  function clearOverview() {
    ['wsOverviewMetrics','wsStages','wsPriorities','wsClients'].forEach(id => $(id).replaceChildren());
    $('wsOverviewStatus').textContent = 'Load a database to view recruitment metrics.';
    $('wsOverviewRefresh').disabled = !signedIn();
  }
  function element(tag, text, cls) {
    const el = document.createElement(tag);
    if (text !== undefined) el.textContent = text;
    if (cls) el.className = cls;
    return el;
  }
  function refreshOverview() {
    clearOverview();
    if (!signedIn()) return;
    const db = window.DB, core = window.SafwatCore;
    if (!core || !Array.isArray(db?.recruitmentCases) || !Array.isArray(db?.visaRecords)) return;
    const model = core.analyze(db, { staleDays: 14, horizon: 30 });
    const sum = key => model.clients.reduce((n, r) => n + r[key], 0);
    const available = db.visaRecords.filter(r => r && r.statusVisa === 'UNUSED');
    const fmt = n => n.toLocaleString('en');
    const metrics = [['Active candidates',sum('active'),'pipeline'],['Available visa slots',available.length,'visa'],['Deployed candidates',sum('deployed'),'pipeline'],['Follow-ups due',sum('stale'),'operations']];
    const allowed = key => tabs().some(t => t.dataset.tab === key);
    for (const [label,count,key] of metrics) {
      const b = element('button', undefined, 'ws-metric');
      b.type = 'button'; b.disabled = !allowed(key);
      b.append(element('span',label), element('strong',fmt(count)), element('small','Open workspace'));
      b.addEventListener('click', () => open(key));
      $('wsOverviewMetrics').append(b);
    }
    const stages = new Map();
    for (const row of db.recruitmentCases.filter(Boolean)) {
      const stage = String(row.stage || '').trim() || '(Unspecified)';
      stages.set(stage, (stages.get(stage) || 0) + 1);
    }
    for (const [stage,count] of [...stages].sort((a,b) => b[1]-a[1] || a[0].localeCompare(b[0]))) {
      const line = element('div',undefined,'ws-stage');
      const name = element('span',stage); name.dir = 'auto';
      const bar = element('progress'); bar.max = Math.max(1,model.cases); bar.value = count;
      bar.setAttribute('aria-label', stage + ': ' + count + ' candidates');
      line.append(name,bar,element('strong',fmt(count)));
      $('wsStages').append(line);
    }
    if (!stages.size) $('wsStages').append(element('p','No candidate records.','ws-note'));
    // Show aggregated exceptions, not candidate names, passport numbers or fabricated histories.
    const groups = [['Urgent visa deadlines',r => r.type === 'expiry' && r.priority === 1],['Other visa deadlines',r => r.type === 'expiry' && r.priority !== 1],['Candidate follow-ups',r => r.type === 'follow-up'],['Data review',r => r.type === 'data-quality']];
    for (const [label,match] of groups) {
      const b = element('button',undefined,'ws-priority'); b.type='button'; b.disabled=!allowed('operations');
      b.append(element('span',label),element('strong',fmt(model.queue.filter(match).length)));
      b.addEventListener('click',()=>open('operations'));
      $('wsPriorities').append(b);
    }
    const slots = new Map();
    for (const row of available) { const key=String(row.client || '').trim() || '(Unassigned)'; slots.set(key,(slots.get(key)||0)+1); }
    for (const client of model.clients) {
      const row = element('tr'); const name=element('th',client.client); name.scope='row'; name.dir='auto'; row.append(name);
      for (const n of [client.active,client.deployed,slots.get(client.client)||0,client.stale]) row.append(element('td',fmt(n)));
      $('wsClients').append(row);
    }
    if (!model.clients.length) { const tr=element('tr'), td=element('td','No client records.'); td.colSpan=5; tr.append(td); $('wsClients').append(tr); }
    $('wsOverviewStatus').textContent = 'Loaded-record snapshot · ' + new Date().toLocaleTimeString('en-GB',{timeZone:'Asia/Riyadh'}) + ' Riyadh · Refresh after edits or cloud updates.';
  }
  $('wsOverviewRefresh').addEventListener('click',refreshOverview);
  const dialog = $('wsSearchDialog'), input = $('wsSearch');
  function results() {
    $('wsResults').replaceChildren();
    if (!signedIn()) return;
    const terms = input.value.toLowerCase().trim().split(/\s+/);
    for (const t of tabs()) {
      const key = t.dataset.tab, description = descriptions[key] || 'Open this workspace';
      if (!terms.every(q => (t.textContent + ' ' + description).toLowerCase().includes(q))) continue;
      const b = document.createElement('button'); b.className = 'ws-result';
      const title = document.createElement('strong'), detail = document.createElement('span');
      title.textContent = t.textContent.trim(); detail.textContent = description;
      b.append(title, detail); b.onclick = () => { dialog.close(); open(key); }; $('wsResults').append(b);
    }
    $('wsSearchStatus').textContent = $('wsResults').children.length ? `${$('wsResults').children.length} tools available` : 'No matching tools. Try visa, offer or PDF.';
  }
  $('wsFind').onclick = () => { if (!signedIn() || dialog.open) return; input.value = ''; results(); dialog.showModal(); input.focus(); };
  document.addEventListener('keydown', e => {
    if (!signedIn() || !(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.key.toLowerCase() !== 'k') return;
    if (document.querySelector('dialog[open]') && !dialog.open) return;
    e.preventDefault();
    if (dialog.open) input.focus(); else $('wsFind').click();
  });
  $('wsCloseSearch').onclick = () => dialog.close();
  dialog.addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); dialog.close(); } });
  dialog.addEventListener('click', e => { if (e.target === dialog) { const r = dialog.getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) dialog.close(); } });
  input.oninput = results;
  input.addEventListener('keydown', e => { if (e.key === 'ArrowDown') { e.preventDefault(); $('wsResults').querySelector('button')?.focus(); } if (e.key === 'Enter') { e.preventDefault(); $('wsResults').querySelector('button')?.click(); } });
  $('wsResults').addEventListener('keydown', e => { const rows = [...$('wsResults').children], i = rows.indexOf(document.activeElement); if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); rows[(i + (e.key === 'ArrowDown' ? 1 : rows.length - 1)) % rows.length]?.focus(); } });
  function menu(show) { document.body.classList.toggle('ws-menu-open', show); $('wsMenu').setAttribute('aria-expanded', String(show)); $('wsDismiss').hidden = !show; }
  $('wsMenu').onclick = () => menu(!document.body.classList.contains('ws-menu-open'));
  $('wsDismiss').onclick = () => menu(false);
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && document.body.classList.contains('ws-menu-open')) { menu(false); $('wsMenu').focus(); } });
  document.querySelectorAll('[data-ws-open]').forEach(b => b.onclick = () => open(b.dataset.wsOpen));
  nav.addEventListener('click', e => {
    const tab = e.target.closest('.tab[data-tab]'); if (!tab || !signedIn()) return;
    const key = tab.dataset.tab;
    if (key !== 'home') recent = [key, ...recent.filter(k => k !== key)].slice(0, 4);
    $('wsLocation').textContent = labels[key] || tab.textContent.trim();
    menu(false); render(); if (key === 'home') refreshOverview();
  });
  function session() {
    if (!signedIn()) { clearOverview(); recent = []; opened = false; $('wsRecent').replaceChildren(); $('wsResults').replaceChildren(); input.value = ''; dialog.close(); menu(false); return; }
    render();
    if (!opened && !document.documentElement.classList.contains('ceo-route')) { opened = true; open('home'); }
  }
  new MutationObserver(session).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  // Role changes can hide tools without changing the session class.
  new MutationObserver(() => { render(); if (dialog.open) results(); }).observe(nav, { subtree: true, attributes: true, attributeFilter: ['style', 'disabled', 'hidden'] });
  session();
})();
