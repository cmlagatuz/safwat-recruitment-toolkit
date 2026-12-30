/* Shared interface details only: no network, record mutations or authorization decisions. */
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const signedIn = () => document.body.classList.contains('ent-authenticated');
  const paths = {
    home: ['M3 10 12 3l9 7v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1Z', 'M9 21v-8h6v8'],
    pipeline: ['M4 4h4v16H4zM10 4h4v11h-4zM16 4h4v7h-4z'],
    visa: ['M5 3h14v18H5zM8 7h8M8 11h5M8 16h8'],
    operations: ['M3 5h18M3 12h18M3 19h18M7 3v4M16 10v4M10 17v4'],
    offer: ['M6 3h8l4 4v14H6zM14 3v5h4M9 12h6M9 16h6'],
    nexus: ['M4 4h16v16H4zM8 8h8M8 12h8M8 16h4M17 15v5M15 18l2 2 2-2'],
    'offer-signing': ['M4 19h16M5 15l9-9 4 4-9 9H5zM14 6l2-2 4 4-2 2'],
    extract: ['M3 7h7l2 2h9v12H3zM12 3v11M9 11l3 3 3-3'],
    sort: ['M4 5h16M4 12h10M4 19h5M18 11v10M15 18l3 3 3-3'],
    rename: ['M4 6h16v12H4zM8 9h5M16 9v6M14 9h4M14 15h4'],
    mkfolders: ['M3 6h7l2 3h9v11H3zM12 12v5M9.5 14.5h5'],
    list: ['M9 5h12M9 12h12M9 19h12M3 5h1M3 12h1M3 19h1'],
    merge: ['M5 3v5l7 5v8M19 3v5l-7 5M9 18l3 3 3-3'],
    convert: ['M5 7h14M16 4l3 3-3 3M19 17H5M8 14l-3 3 3 3'],
    delete: ['M4 6h16M9 6V3h6v3M7 6l1 15h8l1-15M10 10v7M14 10v7'],
    database: ['M4 5c0-4 16-4 16 0s-16 4-16 0v14c0 4 16 4 16 0V5M4 12c0 4 16 4 16 0'],
    guide: ['M3 4h7l2 2 2-2h7v15h-7l-2 2-2-2H3zM12 6v15'],
    executive: ['M4 3v18h17M8 16v-5M13 16V7M18 16V4'],
    claire: ['M4 4h16v12H9l-5 5zM8 8h8M8 12h5'],
    accounts: ['M8 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8M2 21v-2a6 6 0 0 1 12 0v2M16 5a4 4 0 0 1 0 8M17 16a5 5 0 0 1 5 5'],
    health: ['M12 3 3 7v6c0 4 9 8 9 8s9-4 9-8V7zM8 12l3 3 5-6'],
    backups: ['M4 4h14l3 3v14H3V4zM7 4v6h9V4M7 21v-7h10v7'],
    help: ['M9 8a3 3 0 1 1 5 2c-2 1-2 2-2 4M12 18h.01', 'M12 2a10 10 0 1 1 0 20 10 10 0 0 1 0-20'],
    signout: ['M10 3H4v18h6M10 12h11M17 8l4 4-4 4'],
    handover: ['M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2','M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8','M22 21v-2a4 4 0 0 0-3-3.87','M16 3.13a4 4 0 0 1 0 7.75'],
    menu: ['M4 6h16M4 12h16M4 18h16'],
    rail: ['M3 3h18v18H3zM9 3v18']
  };
  function icon(name) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    for (const [key,value] of Object.entries({viewBox:'0 0 24 24',fill:'none',stroke:'currentColor','stroke-width':'1.5','stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true',focusable:'false',class:'ws-nav-icon'})) svg.setAttribute(key,value);
    for (const d of paths[name] || paths.guide) {
      const path = document.createElementNS(svg.namespaceURI,'path'); path.setAttribute('d',d); svg.append(path);
    }
    return svg;
  }
  function decorate(button,name) {
    if (!button || button.dataset.wsIcon) return;
    button.dataset.wsIcon = name;
    const label = document.createElement('span'); label.className='ws-nav-label';
    while (button.firstChild) label.append(button.firstChild);
    button.title = button.getAttribute('aria-label') || label.textContent.trim();
    button.prepend(icon(name),label);
  }
  const nav = document.querySelector('.sidebar nav');
  nav?.querySelectorAll('.tab[data-tab]').forEach(button=>decorate(button,button.dataset.tab));
  const extras = {wsExecutive:'executive',wsClaire:'claire',wsAccounts:'accounts',wsHealth:'health',wsBackups:'backups',wsHelp:'help',wsSignOut:'signout'};
  for (const [id,name] of Object.entries(extras)) decorate($(id),name);
  if(nav) {
    const home=nav.querySelector('[data-tab="home"]'), operations=nav.querySelector('[data-tab="operations"]'), database=nav.querySelector('[data-tab="database"]');
    if(home && $('wsClaire')) home.after($('wsClaire'));
    if(operations && $('wsExecutive')) {
      const group=document.createElement('div'); group.className='navgroup-label'; group.id='wsIntelligenceLabel'; group.textContent='Reports and intelligence';
      operations.after(group,$('wsExecutive'));
    }
    if(database) database.after(...['wsAccounts','wsHealth','wsBackups'].map($).filter(Boolean));
    nav.querySelectorAll('[data-ws-icon]:not(.tab)').forEach(button=>button.classList.add('ws-extra-nav'));
  }
  for(const [id,name] of [['wsMenu','menu'],['wsCollapse','rail']]) if($(id)) $(id).replaceChildren(icon(name));
  // Put daily record work before the retained analytical charts and summaries.
  for(const kind of ['pipeline','visa']) {
    const metrics=$(kind+'KpiGrid'), records=$(kind+'MainTable')?.closest('.card');
    if(metrics && records && metrics.parentElement===records.parentElement) {
      metrics.after(records);
      const exports=$(kind+'ExportBtn')?.closest('.btnrow');
      if(exports && exports.parentElement===records.parentElement) records.after(exports);
    }
  }
  function stripDecoration(el) {
    for(const node of el.childNodes) {
      if(node.nodeType!==Node.TEXT_NODE) continue;
      const clean=node.nodeValue.replace(/[\p{Extended_Pictographic}\uFE0F\u2726\u25C6]/gu,'').replace(/^\s+/,'');
      if(clean.trim() && clean!==node.nodeValue) node.nodeValue=clean;
    }
  }
  function polish() {
    // These two legacy startup/version notices describe implementation, not a staff action.
    document.querySelectorAll('#entToastHost .ent-toast.ok').forEach(toast=>{
      const title=toast.querySelector('.ent-toast-title')?.textContent;
      if(title==='Enterprise layer active' || title==='Business logic v2.8.0 active') toast.remove();
    });
    document.querySelectorAll('.panel-head h2,.panel-head .eyebrow,.panel>.card>h3,.ent-slideover-header h2,.ceo-btn,#entTopStrip>button,#entTopStrip>.ent-user-pill').forEach(stripDecoration);
    nav?.querySelectorAll('.tab[data-tab]').forEach(button=>{
      if(button.classList.contains('active')) button.setAttribute('aria-current','page'); else button.removeAttribute('aria-current');
    });
    const group=$('wsIntelligenceLabel'), groupHidden=$('wsExecutive')?.hidden!==false;
    if(group && group.hidden!==groupHidden) group.hidden=groupHidden;
    const claire=$('claireBtn');
    if(claire && !claire.dataset.wsText) {
      claire.dataset.wsText='true';
      for(const node of [...claire.childNodes]) if(node.nodeType===Node.TEXT_NODE) node.remove();
      claire.prepend(document.createTextNode('CLAIRE'));
    }
    const title=document.querySelector('#clairePanel .ch b'), sub=document.querySelector('#clairePanel .ch small');
    if(title && title.textContent!=='CLAIRE') title.textContent='CLAIRE';
    if(sub && sub.textContent!=='Local record queries and save status') sub.textContent='Local record queries and save status';
    const mic=document.querySelector('#claireChat .cc-mic'); if(mic && mic.textContent!=='Mic') mic.textContent='Mic';
    const voice=document.querySelector('#claireChat .cc-voice');
    if(voice && /[\p{Extended_Pictographic}]/u.test(voice.textContent)) voice.textContent='Voice';
  }
  let pending=false;
  function schedule() { if(pending)return;pending=true;requestAnimationFrame(()=>{pending=false;polish();}); }
  const chromeObserver=new MutationObserver(schedule);
  for(const root of [nav,$('entTopStrip'),$('entToastHost'),$('clairePanel'),...document.querySelectorAll('.panel-head')].filter(Boolean))
    chromeObserver.observe(root,{childList:true,subtree:true,attributes:true,attributeFilter:['class','hidden']});
  // CLAIRE is initialized by a late legacy task; observe only newly mounted direct children.
  new MutationObserver(records=>{
    for(const record of records) for(const node of record.addedNodes) if(node.nodeType===1 && node.id==='clairePanel')
      chromeObserver.observe(node,{childList:true,subtree:true,attributes:true,attributeFilter:['class']});
    schedule();
  }).observe(document.body,{childList:true});
  const strip=$('entTopStrip');
  if(strip && typeof ResizeObserver!=='undefined') new ResizeObserver(()=>{
    document.documentElement.style.setProperty('--ws-strip-height',Math.ceil(strip.getBoundingClientRect().height)+'px');
  }).observe(strip);
  // Legacy slideovers gain a keyboard boundary without replacing their existing close handlers.
  const panelSelector='.ent-slideover.open,#clairePanel.open';
  let activePanel=null, returnFocus=null;
  function focusables(panel) { return [...panel.querySelectorAll('button,a[href],input,select,textarea,[tabindex="0"]')].filter(el=>!el.disabled && !el.hidden && el.getClientRects().length); }
  function syncPanel() {
    const panels=signedIn()?[...document.querySelectorAll(panelSelector)]:[];
    const next=panels.at(-1)||null;
    if(next===activePanel)return;
    const previous=activePanel; activePanel=next;
    if(next) {
      if(!previous)returnFocus=document.activeElement;
      next.setAttribute('role','dialog');next.setAttribute('aria-modal','true');
      if(!next.contains(document.activeElement)) (focusables(next)[0]||next).focus({preventScroll:true});
    } else if(previous) {
      previous.removeAttribute('aria-modal');
      if(signedIn() && returnFocus?.isConnected)returnFocus.focus({preventScroll:true});
      returnFocus=null;
    }
  }
  for(const panel of document.querySelectorAll('.ent-slideover')) new MutationObserver(syncPanel).observe(panel,{attributes:true,attributeFilter:['class']});
  new MutationObserver(records=>{
    for(const record of records) for(const node of record.addedNodes) if(node.nodeType===1 && node.id==='clairePanel')
      new MutationObserver(syncPanel).observe(node,{attributes:true,attributeFilter:['class']});
  }).observe(document.body,{childList:true});
  if($('clairePanel')) new MutationObserver(syncPanel).observe($('clairePanel'),{attributes:true,attributeFilter:['class']});
  document.addEventListener('keydown',event=>{
    if(event.key!=='Tab' || !activePanel || document.querySelector('dialog[open]'))return;
    const items=focusables(activePanel);if(!items.length)return;
    const first=items[0],last=items.at(-1);
    if(event.shiftKey && (document.activeElement===first || !activePanel.contains(document.activeElement))){event.preventDefault();last.focus();}
    else if(!event.shiftKey && (document.activeElement===last || !activePanel.contains(document.activeElement))){event.preventDefault();first.focus();}
  });
  let hadAccess=signedIn();
  new MutationObserver(()=>{
    const access=signedIn();
    if(hadAccess && !access) {
      $('entToastHost')?.replaceChildren();
      document.querySelectorAll('.ent-slideover.open,#clairePanel.open,#ceoDashOv.open,#ceoModOv.open,#xdDrill.open,#pdCalPop.open').forEach(el=>el.classList.remove('open'));
      for(const id of ['ceoDashBody','ceoModBody','pdCalBody','hpDetailBody']) $(id)?.replaceChildren();
      try { window.CLAIRE?.close(); } catch (_) {}
    }
    hadAccess=access;syncPanel();schedule();
  }).observe(document.body,{attributes:true,attributeFilter:['class']});
  polish();
})();
