/* R-05: staff-only detailed documentation tracking and applicant profiles.
 * No database writes, data uploads, external access or client links. */
(function () {
  'use strict';
  const core = window.SafwatDocumentationCore;
  const panel = document.getElementById('panel-client-status');
  const summary = document.getElementById('csSummary');
  const actions = document.getElementById('csActions');
  if (!core || !panel || !summary || !actions) return;
  const $ = id => document.getElementById(id);
  const limit = 25;
  const state = { model: null, page: 0, download: null };
  const active = () => document.body.classList.contains('ent-authenticated') &&
    Array.isArray(window.DB?.recruitmentCases) && Array.isArray(window.DB?.visaRecords);
  function node(tag, content, cls) {
    const el = document.createElement(tag);
    el.textContent = String(content == null ? '' : content);
    if (cls) el.className = cls;
    return el;
  }
  function revoke() {
    if (state.download) URL.revokeObjectURL(state.download);
    state.download = null;
  }
  const section = document.createElement('section');
  section.id = 'ctTracker';
  section.className = 'ct-section';
  section.innerHTML =
    '<div class="ct-head"><div><h4>Detailed Visa &amp; Recruitment Tracking</h4>' +
    '<p class="cs-muted">Applicant documentation tracker with recorded milestones only. Scroll horizontally to review all fields.</p></div>' +
    '<span class="ct-internal">Internal · Read-only</span></div>' +
    '<div class="ct-tools">' +
    '<label for="ctSearch">Find applicant / status<input id="ctSearch" type="search" ' +
    'placeholder="Position, stage, office or recorded status" autocomplete="off"></label>' +
    '<label for="ctFilter">Recruitment stage<select id="ctFilter"><option value="">All stages</option></select></label>' +
    '<label class="ct-reveal"><input id="ctReveal" type="checkbox">Reveal personal identifiers on this screen only</label>' +
    '</div>' +
    '<p class="ct-privacy">Names follow the report checkbox. Passport numbers, birth dates, medical dates and visa numbers ' +
    'remain restricted until explicitly revealed. Downloads always exclude personal identifiers.</p>' +
    '<p id="ctStatus" class="cs-muted" role="status" aria-live="polite"></p>' +
    '<div class="ct-table-scroll" tabindex="0" aria-label="Scrollable applicant documentation tracker">' +
    '<table class="ct-table"><thead><tr id="ctColumns"></tr></thead><tbody id="ctRows"></tbody></table></div>' +
    '<div class="ct-pager"><button type="button" id="ctPrev" class="secondary">Previous</button>' +
    '<span id="ctPage" role="status"></span><button type="button" id="ctNext" class="secondary">Next</button></div>' +
    '<div class="ct-actions"><button type="button" id="ctDownload">Download client-only detailed tracker (.html)</button>' +
    '<p class="cs-muted">External live links are not enabled. Downloads omit identifiers and medical details even if revealed above.</p></div>';
  summary.insertBefore(section, actions);
  const dialog = document.createElement('dialog');
  dialog.id = 'ctProfile';
  dialog.setAttribute('aria-labelledby', 'ctProfileTitle');
  dialog.innerHTML = '<header class="ct-profile-head"><div><p class="cs-muted">Client → Applicant documentation</p>' +
    '<h3 id="ctProfileTitle">Applicant profile</h3><p id="ctProfileSubtitle" class="cs-muted"></p></div>' +
    '<button type="button" id="ctClose">Close</button></header><div id="ctProfileBody"></div>' +
    '<p class="cs-muted">Current recorded details, not a verified historical audit log. ' +
    'Update data through R-01/R-02. Local visa-copy documents are never copied or published here.</p>';
  panel.append(dialog);
  for (const [, label] of [...core.columns, ['action', 'Actions']]) $('ctColumns').append(node('th', label));
  function closeProfile() {
    if (dialog.open) dialog.close();
    $('ctProfileTitle').textContent = 'Applicant profile';
    $('ctProfileSubtitle').textContent = '';
    $('ctProfileBody').replaceChildren();
  }
  function clear() {
    closeProfile(); revoke();
    state.model = null; state.page = 0;
    $('ctSearch').value = '';
    $('ctFilter').replaceChildren(new Option('All stages', ''));
    $('ctRows').replaceChildren();
    $('ctReveal').checked = false;
    $('ctStatus').textContent = ''; $('ctPage').textContent = '';
    $('ctPrev').disabled = true; $('ctNext').disabled = true;
    $('ctDownload').disabled = true;
  }
  function renderRows() {
    if (!active() || !state.model) return;
    const query = $('ctSearch').value.trim().toLowerCase();
    const stage = $('ctFilter').value;
    const matched = state.model.rows.filter(row =>
      (!stage || row.stage === stage) &&
      (!query || core.columns.some(([key]) => String(row[key] ?? '').toLowerCase().includes(query))));
    const pages = Math.max(1, Math.ceil(matched.length / limit));
    state.page = Math.max(0, Math.min(state.page, pages - 1));
    const frag = document.createDocumentFragment();
    for (const row of matched.slice(state.page * limit, (state.page + 1) * limit)) {
      const tr = document.createElement('tr');
      for (const [key] of core.columns) {
        const value = row[key];
        tr.append(node('td', value, value === 'Not recorded' ? 'ct-missing' :
          value === 'Restricted' ? 'ct-restricted' : ''));
      }
      const td = document.createElement('td');
      const button = node('button', 'View', 'ct-view');
      button.type = 'button';
      button.dataset.ctOrdinal = String(row.ordinal);
      button.setAttribute('aria-label', 'View ' + row.reference);
      td.append(button); tr.append(td); frag.append(tr);
    }
    $('ctRows').replaceChildren(frag);
    $('ctPage').textContent = matched.length ?
      (state.page * limit + 1) + '–' + Math.min((state.page + 1) * limit, matched.length) +
        ' of ' + matched.length : '0 matching applicants';
    $('ctPrev').disabled = state.page === 0; $('ctNext').disabled = state.page >= pages - 1;
    $('ctStatus').textContent = state.model.count + ' applicants for ' + state.model.client +
      ' · ' + matched.length + ' match filters. No unrecorded milestone is assumed complete.';
    $('ctDownload').disabled = false;
  }
  function render(reset) {
    if (!active() || !$('csClient').value) return clear();
    if (reset) {
      closeProfile(); revoke(); state.page = 0;
      $('ctSearch').value = ''; $('ctReveal').checked = false;
    }
    try {
      state.model = core.tracking(window.DB, {
        client: $('csClient').value,
        includeNames: $('csNames').checked, revealIdentifiers: $('ctReveal').checked
      });
    } catch (error) {
      clear(); $('ctStatus').textContent = error.message; return;
    }
    const previous = reset ? '' : $('ctFilter').value;
    const stages = [...new Set(state.model.rows.map(row => row.stage))].sort((a,b)=>a.localeCompare(b));
    $('ctFilter').replaceChildren(new Option('All stages', ''));
    for (const stage of stages) $('ctFilter').add(new Option(stage, stage));
    $('ctFilter').value = stages.includes(previous) ? previous : '';
    renderRows();
  }
  function openProfile(ordinal) {
    if (!active() || !$('csClient').value || !state.model) return clear();
    closeProfile();
    try {
      const item = core.profile(window.DB, {
        client: $('csClient').value, ordinal,
        includeNames: $('csNames').checked, revealIdentifiers: $('ctReveal').checked
      });
      $('ctProfileTitle').textContent = item.name === 'Hidden' ? item.reference : item.name;
      $('ctProfileSubtitle').textContent = item.reference + ' · Recruitment: ' +
        item.stage + ' · Linked visa: ' + item.visaStatus;
      const parent = $('ctProfileBody');
      for (const group of item.groups) {
        const section = node('section', '', 'ct-profile-section');
        section.append(node('h4', group.title));
        const dl = document.createElement('dl');
        for (const field of group.fields) {
          dl.append(node('dt', field.label), node('dd', field.value,
            field.value === 'Not recorded' ? 'ct-missing' : ''));
        }
        section.append(dl); parent.append(section);
      }
      const timeline = node('section', '', 'ct-profile-section ct-timeline');
      timeline.append(node('h4', 'Recorded event timeline'));
      if (!item.events.length) timeline.append(node('p', 'No valid milestone dates are recorded.'));
      else {
        const ol = document.createElement('ol');
        for (const event of item.events) ol.append(node('li', event.date + ' — ' + event.label));
        timeline.append(ol);
      }
      parent.append(timeline);
      dialog.showModal(); $('ctClose').focus();
    } catch (error) {
      $('ctStatus').textContent = 'Unable to open profile: ' + error.message;
    }
  }
  $('ctPrev').addEventListener('click', () => { state.page--; renderRows(); });
  $('ctNext').addEventListener('click', () => { state.page++; renderRows(); });
  $('ctSearch').addEventListener('input', () => { state.page = 0; renderRows(); });
  $('ctFilter').addEventListener('change', () => { state.page = 0; renderRows(); });
  $('ctReveal').addEventListener('change', () => { closeProfile(); revoke(); render(false); });
  $('ctRows').addEventListener('click', event => {
    const button = event.target.closest('[data-ct-ordinal]');
    if (button) openProfile(Number(button.dataset.ctOrdinal));
  });
  $('ctClose').addEventListener('click', closeProfile);
  dialog.addEventListener('close', () => {
    $('ctProfileSubtitle').textContent = '';
    $('ctProfileBody').replaceChildren();
  });
  $('ctDownload').addEventListener('click', () => {
    if (!active() || !state.model || !$('csClient').value) return clear();
    try {
      const client = $('csClient').value;
      const html = core.exportHtml(window.DB, { client, includeNames: $('csNames').checked });
      revoke();
      state.download = URL.createObjectURL(new Blob([html], { type:'text/html;charset=utf-8' }));
      const a = document.createElement('a');
      a.download = 'Safwat-Documentation-' + client.replace(/[^a-z0-9_-]/gi, '-').slice(0,70) + '.html';
      a.href = state.download; a.click();
      $('ctStatus').textContent = 'Downloaded a client-only minimized snapshot. Confirm the intended recipient before sending.';
    } catch (error) {
      $('ctStatus').textContent = 'Could not export the report: ' + error.message;
    }
  });
  // Existing R-05 controls run their handlers before the bubbling panel listener.
  panel.addEventListener('click', event => {
    // R-05 redraws/replaces the clicked project button before the click bubbles.
    // Match the detached project button itself, not its former #csProjects ancestry.
    if (event.target.closest('#csRefresh, .cs-project')) render(true);
  });
  panel.addEventListener('change', event => {
    if (event.target.matches('#csClient')) render(true);
    if (event.target.matches('#csNames')) { closeProfile(); revoke(); render(false); }
  });
  new MutationObserver(() => {
    if (!active() && (state.model || dialog.open || state.download)) clear();
  }).observe(document.body, { attributes:true, attributeFilter:['class'] });
  clear();
})();
