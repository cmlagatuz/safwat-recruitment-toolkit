// One-use reload handoff within this tab. Never serialize forms, table rows,
// bulk selections, files or editor state. The server still authorizes each read.
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const key = 'safwat.reload:' + location.pathname;
  const fields = {
    visa:'visaFilterNat entGenderFilter visaFilterGender visaFilterCat visaFilterClient visaFilterStatus visaFilterSponsor visaFilterAgency visaSearch avrSearch ws-visa-sort ws-visa-compact vupbSearch vupbStatus v44Win visaExpiryWindow',
    pipeline:'pipelineFilterClient pipelineFilterNat pipelineFilterPos pipelineFilterType pipelineFilterStage entAgencyFilter pipelineFilterAgency pipelineSearch entPipeSearch ws-pipeline-sort ws-pipeline-compact',
    'client-status':'csSearch ctSearch ctFilter csRowSearch',
    operations:'opsClient opsStale opsHorizon opsSearch opsType',
    handover:'wsHandoverSearch wsHandoverSort wsHandoverMissing',
    'data-quality':'wsQualitySearch', guide:'guideSearch', database:'hpSearch',
    rename:'renameFilter', hrms:'p3Search'
  };
  const scrollers = ['#wsSidebar nav','.rowlist','.sr-scroll','.ct-table-scroll','.cs-scroll','#csProjects','.ws-table-scroll','.ops-scroll',
    '.scroll','.hp-results','#vupbBody','#v44Exp>div','.ceo-scrollbox','#ceoDashBody',
    '.ent-slideover.open .ent-slideover-body','#clairePanel.open .body','.ws-board'];
  const hooks = new Map();
  let incoming, context, cancelled = false, navigationType;
  try {
    const raw = sessionStorage.getItem(key);
    sessionStorage.removeItem(key);
    if (raw && performance.getEntriesByType('navigation')[0]?.type === 'reload') {
      const saved = JSON.parse(raw);
      if (saved?.expires > Date.now() && saved.hash === location.hash) {
        incoming = saved;
        history.scrollRestoration = 'manual';
      }
    }
  } catch { /* Blocked storage does not prevent login or navigation. */ }
  window.navigation?.addEventListener('navigate', e => {
    if (!e.destination.sameDocument) navigationType = e.navigationType;
  });
  function names(page) {
    const ids = (Object.hasOwn(fields,page) ? fields[page] : '').split(' ').filter(Boolean);
    if ($('ceoDashOv')?.classList.contains('open')) {
      ids.push('ceoVupbSearch','ceoVupbStatus');
      for (const el of document.querySelectorAll('#xdFilters select[id^="xdFilter-"]')) ids.push(el.id);
    }
    if ($('entAuditPanel')?.classList.contains('open')) ids.push('entAuditSearch','entAuditFilter');
    return ids;
  }
  function scrollBoxes(fn) {
    for (const selector of scrollers) {
      const boxes = [...document.querySelectorAll(selector)].filter(el => el.getClientRects().length);
      boxes.forEach((el,i) => fn(el,selector+i));
    }
  }
  function snapshot() {
    if (!context || (navigationType && navigationType !== 'reload')) return;
    const view = context();
    if (!view?.uid || !view.page) return;
    const {page} = view, values = {}, positions = {};
    for (const id of names(page)) {
      const el = $(id);
      if (el) values[id] = el.type === 'checkbox' ? el.checked : el.value;
    }
    scrollBoxes((el,k) => { if (el.scrollLeft || el.scrollTop) positions[k] = [el.scrollLeft,el.scrollTop]; });
    const state = {view, hash:location.hash, expires:Date.now()+300000, values, positions,
      x:scrollX, y:scrollY, pages:window.SafwatPages?.capture(), extra:hooks.get(page)?.capture(), paged:window.SafwatServer?.capture(),
      control:page === 'database' ? document.querySelector('.hp-tabs .active')?.dataset.tab : undefined,
      dashboard:$('ceoDashOv')?.classList.contains('open') ? hooks.get('executive')?.capture() : undefined,
      group:page === 'guide' ? document.querySelector('#guideGroups [aria-pressed=true]')?.textContent : undefined};
    try { sessionStorage.setItem(key,JSON.stringify(state)); } catch {}
  }
  window.addEventListener('pagehide',snapshot);
  function fire(id,type = 'input') { $(id)?.dispatchEvent(new Event(type,{bubbles:true})); }
  function apply(saved) {
    const {view:{page},values,extra} = saved;
    if (page === 'database' && saved.control) {
      [...document.querySelectorAll('.hp-tabs [data-tab]')].find(b=>b.dataset.tab===saved.control)?.click();
    }
    if (saved.dashboard && $('ceoDashOv')?.classList.contains('open')) hooks.get('executive')?.restore(saved.dashboard);
    for (const id of names(page)) {
      const el = $(id), value = values[id];
      if (!el) continue;
      if (el.type === 'checkbox') el.checked = value === true;
      else if (typeof value === 'string' && (el.tagName !== 'SELECT' || [...el.options].some(o=>o.value === value))) el.value = value;
    }
    if(saved.paged && window.SafwatServer?.active){
      window.SafwatServer.restore(saved.paged);
      return;
    }else hooks.get(page)?.restore(extra);
    if (page === 'visa' || page === 'pipeline') {
      fire('ws-'+page+'-compact','change');
      for (const id of page === 'visa' ? ['entGenderFilter','vupbStatus','v44Win'] : ['entAgencyFilter']) {
        if (values[id]) fire(id,'change');
      }
      if (values.vupbSearch) fire('vupbSearch');
    } else if (page === 'operations') $('opsRefresh')?.click();
    else if (page === 'guide') {
      [...$('guideGroups').children].find(b=>b.textContent===saved.group)?.click();
      fire('guideSearch');
    } else if (page === 'client-status') { fire('csSearch'); if(values.csRowSearch) fire('csRowSearch'); }
    else if (Object.hasOwn(fields,page)) fire(fields[page].split(' ')[0]);
    for (const id of names(page)) {
      if (!values[id]) continue;
      if (id === 'entAuditSearch') fire(id);
      if (id.startsWith('xdFilter-') || ['entAuditFilter','ceoVupbSearch','ceoVupbStatus'].includes(id)) {
        const el = $(id);
        if (el && (el.tagName !== 'SELECT' || [...el.options].some(o=>o.value === values[id]))) {
          el.value = values[id]; fire(id,'change');
        }
      }
    }
  }
  function resume(current,ready) {
    context = current;
    if (!incoming) return;
    const saved = incoming;
    incoming = undefined;
    const identity = JSON.stringify(saved.view);
    const active = () => !cancelled && current === context && JSON.stringify(current()) === identity;
    const until = Date.now()+30000;
    let controlsSince;
    function restoreScroll() {
      if (!active()) return;
      window.scrollTo({left:saved.x,top:saved.y,behavior:'instant'});
      scrollBoxes((el,k) => {
        const pos = saved.positions?.[k];
        if (Array.isArray(pos)) el.scrollTo({left:pos[0],top:pos[1],behavior:'instant'});
      });
    }
    function attempt() {
      if (!active() || Date.now() > until) return;
      if (!ready() || (!window.SafwatServer?.active && hooks.get(saved.view.page)?.ready?.(saved.extra) === false)) {
        setTimeout(attempt,100); return;
      }
      // Allow the legacy dynamic filter lists to populate from the approved snapshot.
      controlsSince ??= Date.now();
      const missing = (saved.control && !document.querySelector('.hp-tabs [data-tab]')) ||
        (saved.dashboard && !$('ceoBack') && !$('xdWrap')) ||
        Object.keys(saved.values).some(id=>{
          if (id === 'hpSearch' || !saved.values[id]) return false;
          const el = $(id);
          return !el || (el.tagName === 'SELECT' && ![...el.options].some(o=>o.value===saved.values[id]));
        });
      if (missing && Date.now()-controlsSince < 3000) { setTimeout(attempt,100); return; }
      apply(saved);
      // Debounced searches and layout passes may replace table bodies.
      for (const delay of [0,350,900,1800]) setTimeout(()=>{
        if (!active()) return;
        window.SafwatPages?.restore(saved.pages);
        requestAnimationFrame(restoreScroll);
      },delay);
    }
    setTimeout(attempt,80);
  }
  if (incoming) {
    for (const type of ['pointerdown','keydown','wheel','touchstart','input']) {
      window.addEventListener(type,e=>{if(e.isTrusted) cancelled=true;},{capture:true,passive:true});
    }
  }
  window.SafwatResume = {
    resume, register:(page,hook)=>hooks.set(page,hook),
    client(uid,role) {
      const view = incoming?.view;
      return view?.uid === uid && view.role === role && view.page === 'hrms' ? view.client : null;
    },
    clear() {
      incoming = context = undefined;
      try { sessionStorage.removeItem(key); } catch {}
    }
  };
})();
