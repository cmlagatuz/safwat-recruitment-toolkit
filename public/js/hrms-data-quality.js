/* SAFWAT HR-02: admin-only read-only client/record integrity review.
   No public endpoint, downloaded export, automatic relink, or cloud write. */
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const nav = $('wsDataQualityNav'), panel = $('panel-data-quality');
  if (!nav || !panel) return;
  const btn = $('wsQualityRefresh'), query = $('wsQualitySearch');
  const metrics = $('wsQualityMetrics'), rows = $('wsQualityRows'), status = $('wsQualityStatus');
  let summary = null, loadedDb = null;
  const fmt = n => Number(n || 0).toLocaleString('en');
  const verified = () => {
    const p = window.EntRbac?.myRecord;
    return document.body.classList.contains('ent-authenticated') &&
      !!window.SafwatSupabaseBridge &&
      !!window.SafwatHrmsClientReview &&
      ['admin','super_admin'].includes(p?.verifiedRole) &&
      p.clientScopes === null;
  };
  function empty(message) {
    metrics.replaceChildren(); rows.replaceChildren();
    status.textContent = message;
  }
  function clear() {
    summary = null; loadedDb = null;
    nav.hidden = true; btn.disabled = true; query.disabled = true; query.value = '';
    empty('Sign in with an approved unrestricted administrator account to review data quality.');
  }
  function cell(tag, value) {
    const el = document.createElement(tag);
    el.textContent = String(value); if (tag === 'th') el.scope = 'row';
    return el;
  }
  function presentRows() {
    rows.replaceChildren();
    if (!summary) return;
    const term = window.SafwatHrmsClientReview.keyOf(query.value);
    const found = summary.groups.filter(g =>
      !term || g.normalizedKey.includes(term) || g.observedLabels.some(s => window.SafwatHrmsClientReview.keyOf(s).includes(term)));
    for (const group of window.SafwatPages?.slice('quality',found,rows.closest('.ws-table-scroll'),presentRows,query.value)||found) {
      const tr = document.createElement('tr');
      const label = cell('th', group.observedLabels.join(' / ')); label.dir = 'auto';
      tr.append(label, cell('td',fmt(group.sourceCounts.case)),
        cell('td',fmt(group.sourceCounts.visa)),cell('td','Requires reviewed legal-client evidence'));
      rows.append(tr);
    }
    if (!found.length) {
      const tr = document.createElement('tr'), td = cell('td','No client labels match this search.');
      td.colSpan = 4; tr.append(td); rows.append(tr);
    }
    status.textContent = fmt(found.length) + ' of ' + fmt(summary.groups.length) +
      ' client label groups. Labels are not verified legal-entity IDs. No mappings have been approved or saved here.';
  }
  function refresh(force) {
    if (!verified()) { clear(); return; }
    nav.hidden = false; btn.disabled = false; query.disabled = false;
    const db = window.SafwatServer?.summary || window.DB;
    if (!db?.quality && (!db || !Array.isArray(db.recruitmentCases) || !Array.isArray(db.visaRecords))) {
      summary = null; loadedDb = null; empty('No authorized recruitment and visa workspace loaded.'); return;
    }
    if (force || loadedDb !== db || !summary) {
      summary = db.quality || window.SafwatHrmsClientReview.analyzeWorkspace(db); loadedDb = db;
      metrics.replaceChildren();
      const vals = [
        ['Recruitment cases',summary.caseCount],
        ['Visa records',summary.visaCount],
        ['Candidate profiles in cases',summary.uniqueCandidateProfiles],
        ['Client label groups',summary.groups.length],
        ['Raw links requiring review',summary.quarantinedRawLinkDirections],
        ['Reused case IDs (historical)',summary.reusedCaseIdCount]
      ];
      for (const [label,n] of vals) {
        const card = document.createElement('div');card.className='ws-handover-metric';
        const span=cell('span',label),strong=cell('strong',fmt(n));
        strong.dataset.qualityMetric=label;
        card.append(span,strong);metrics.append(card);
      }
    }
    presentRows();
  }
  query.addEventListener('input',presentRows);
  btn.addEventListener('click',()=>refresh(true));
  nav.addEventListener('click',()=>refresh(true));
  new MutationObserver(()=>{if (!verified()) clear();else nav.hidden = false;})
    .observe(document.body,{attributes:true,attributeFilter:['class']});
  setInterval(()=>{
    if (!verified()) { if (!nav.hidden || summary) clear();return; }
    nav.hidden=false;
    if (panel.classList.contains('active') && loadedDb !== (window.SafwatServer?.summary || window.DB)) refresh(true);
  },1500);
  clear();
})();
