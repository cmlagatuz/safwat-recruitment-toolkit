/* Presentation only. The workspace supplies its existing permission-filtered model.
   No credentials, raw records or history are cached by the dashboard. */
(() => {
  'use strict';
  if (window.Chart?.defaults?.font) {
    window.Chart.defaults.font.family = getComputedStyle(document.body).getPropertyValue('--ws-font').trim();
  }
  const $ = id => document.getElementById(id);
  const signedIn = () => document.body.classList.contains('ent-authenticated');
  const fmt = n => n.toLocaleString('en');
  const svg = (name, attrs) => {
    const node = document.createElementNS('http://www.w3.org/2000/svg', name);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
    return node;
  };
  const paths = {
    search:'M19 19l-4.5-4.5M16 10a6 6 0 1 1-12 0 6 6 0 1 1 12 0',
    moon:'M20 15A9 9 0 0 1 9 4a9 9 0 1 0 11 11Z',
    sun:'M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5',
    bell:'M5 10a7 7 0 0 1 14 0c0 4 1 5 2 7H3c1-2 2-3 2-7M10 20q2 3 4 0',
    add:'M12 5v14M5 12h14', back:'M15 6l-6 6 6 6',
    refresh:'M20 5v6h-6M20 11a8 8 0 1 0-1 5',
    home:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
    pipeline:'M15 21v-2a6 5 0 0 0-12 0v2M13 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0M17 4a4 4 0 0 1 0 7m0 4q4 1 4 6',
    visa:'M5 3h14v18H5zM8 17h8M15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
    operations:'M5 5h14v16H5zM9 3h6v4H9zM8 13l3 3 5-5',
    'client-status':'M4 21V4h11v17M15 9h5v12M2 21h20M8 8h3m-3 4h3m-3 4h3',
    handover:'M4 12l5 5L20 6', offer:'M5 3h10l4 4v14H5zM14 3v6h5M9 13h6m-6 4h4',
    clock:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v5l3 2',
    quality:'M12 3 3 6v6q0 5 9 10 9-5 9-10V6zM8 12l3 3 5-6'
  };
  function icon(key) {
    const node = svg('svg', {viewBox:'0 0 24 24',fill:'none',stroke:'currentColor','stroke-width':1.7,
      'stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':true,class:'sf-icon'});
    node.append(svg('path',{d:paths[key]}));
    return node;
  }
  $('wsCollapse').replaceChildren(icon('back'));
  $('wsSidebar').after($('wsCollapse'));
  for (const [id,key] of Object.entries({wsFind:'search',sfAlerts:'bell',wsAddCandidate:'add',wsOverviewRefresh:'refresh',phase3ClientNav:'client-status'}))
    $(id).prepend(icon(key));
  for (const [tab,key] of [['home','home'],['client-status','client-status'],['data-quality','quality']])
    document.querySelector('[data-tab="'+tab+'"] .ws-nav-icon')?.replaceWith(icon(key));
  document.querySelectorAll('.ws-launch').forEach(button=>{
    const tile=document.createElement('i');
    tile.append(icon(button.dataset.wsOpen));
    button.prepend(tile);
  });
  const theme = $('sfTheme'), account=$('sfAccount'), picker=$('entTopStrip').querySelector('[data-appearance-picker]');
  // Legacy 006 moves the strip into the body on startup. Keep the original
  // controls, event handlers and verified profile presenter in the account menu.
  function mountAccount(){account.append($('entTopStrip'));}
  mountAccount();
  document.addEventListener('DOMContentLoaded',mountAccount,{once:true});
  function syncTheme(){
    const light=document.body.dataset.appearance==='light';
    theme.replaceChildren(icon(light?'moon':'sun'));
    theme.title=light?'Switch to dark':'Switch to light';
    theme.setAttribute('aria-label',theme.title);
  }
  theme.onclick=()=>{
    picker.value=picker.value==='light'?'dark':'light';
    picker.dispatchEvent(new Event('change',{bubbles:true}));
  };
  new MutationObserver(syncTheme).observe(document.body,{attributes:true,attributeFilter:['data-appearance']});
  syncTheme();
  const native=typeof account.hidePopover==='function';
  function closeAccount(){
    if(native)account.hidePopover();
    else account.hidden=true;
  }
  if(!native){
    account.hidden=true;
    $('sfProfile').onclick=()=>{account.hidden=!account.hidden;};
    document.addEventListener('keydown',event=>{if(event.key==='Escape')closeAccount();});
    document.addEventListener('click',event=>{if(!event.target.closest('#sfAccount,#sfProfile'))closeAccount();});
  }
  account.addEventListener('click', e=>{if(e.target.closest('button'))closeAccount();});
  const clock=new Intl.DateTimeFormat('en-GB',{weekday:'long',month:'long',day:'numeric',hour:'2-digit',minute:'2-digit',timeZone:'Asia/Riyadh'});
  function identity(){
    const active=signedIn();
    if(!active)closeAccount();
    const name=active?$('entUserName')?.textContent.trim():'';
    const first=name && !name.includes('@') && name!=='Not signed in'?name.split(/\s+/)[0]:'';
    const parts=clock.formatToParts(new Date());
    const part=key=>parts.find(p=>p.type===key).value;
    const hour=Number(part('hour'));
    const day=hour<12?'morning':hour<18?'afternoon':'evening';
    const update=(id,text)=>{if($(id).textContent!==text)$(id).textContent=text;};
    update('sfClock',part('weekday')+' '+part('day')+' '+part('month')+' · '+part('hour')+':'+part('minute'));
    update('sfGreeting',active?'Good '+day+(first?', '+first:''):'Recruitment overview');
    update('sfProfile',first?($('entUserAvatar')?.textContent||'HR'):'HR');
    const connection=active?$('entSyncText')?.textContent||'':'';
    $('sfProfile').title=connection || 'Account and settings';
    $('sfProfile').classList.toggle('online',connection==='Supabase connected');
  }
  new MutationObserver(identity).observe($('entTopStrip'),{subtree:true,childList:true,characterData:true});
  new MutationObserver(identity).observe(document.body,{attributes:true,attributeFilter:['class']});
  identity();setInterval(identity,30000);

  const segments=[...document.querySelectorAll('.sf-segment button')];
  for(let i=0;i<=100;i++){
    const line=svg('path',{d:'M120 9v'+(i%10===0?18:13),transform:'rotate('+(-135+i*2.7)+' 120 120)',
      stroke:'currentColor','stroke-width':'2.4'});
    line.style.transitionDelay=i*4+'ms';
    $('sfMarks').append(line);
  }
  function dial(button,counts,total){
    const amount=counts[button.value], percent=total?Math.round(100*amount/total):0;
    segments.forEach(b=>b.setAttribute('aria-pressed',String(b===button)));
    $('sfKind').textContent=button.textContent;
    $('sfRatio').textContent=fmt(amount)+' of '+fmt(total)+' slots';
    $('sfPercent').textContent=total?percent+'%':'—';
    $('sfNeedle').style.transform='rotate('+(-135+2.7*percent)+'deg)';
    $('sfNeedle').style.opacity=total?1:0;
    [...$('sfMarks').children].forEach((n,i)=>n.classList.toggle('lit',i<percent));
  }
  function clear(){
    $('sfTotals').replaceChildren();
    $('sfSummary').textContent='';
    $('sfVisa').hidden=$('sfAlerts').hidden=true;
    $('sfAlerts').onclick=null;
    $('sfAlerts').querySelector('span').textContent='';
    for(const button of segments)button.onclick=null;
    for(const id of ['sfRatio','sfPercent','sfKind'])$(id).textContent='';
    if(!signedIn()){
      segments.forEach(b=>b.setAttribute('aria-pressed',String(b===segments[0])));
      [...$('sfMarks').children].forEach(n=>n.classList.remove('lit'));
      $('sfNeedle').style.transform='rotate(-135deg)';
    }
  }
  function render(model,visas,allowed,openOperations){
    const hasVisa=allowed('visa'), hasCases=allowed('pipeline'), hasOps=allowed('operations');
    function chip(key,n,title){
      const el=document.createElement('span');
      el.append(icon(key),fmt(n)+' '+title);
      $('sfTotals').append(el);
    }
    if(hasCases)chip('pipeline',model.cases,'candidates');
    if(hasVisa)chip('visa',model.visas,'visa slots');
    if(hasCases||hasVisa)chip('client-status',model.clients.filter(c=>c.client!=='(Unassigned)').length,'client labels');
    const expiry=model.actions ? (model.actions.expiry||0) : model.queue.filter(r=>r.type==='expiry').length;
    const stale=model.actions ? (model.actions['follow-up']||0) : model.queue.filter(r=>r.type==='follow-up').length;
    const summary=[];
    if(hasCases)summary.push(stale?fmt(stale)+' active '+(stale===1?'case needs':'cases need')+' follow-up after 14 days without an update.':'No active cases are due for follow-up.');
    if(hasVisa)summary.push(expiry?fmt(expiry)+' visa '+(expiry===1?'deadline is':'deadlines are')+' overdue or due within 30 days.':'No visa deadlines are overdue or due in the next 30 days.');
    $('sfSummary').textContent=summary.join(' ');
    if(hasOps){
      $('sfAlerts').hidden=false;
      const badge=$('sfAlerts').querySelector('span');
      const total=model.total??model.queue.length;
      badge.textContent=total>99?'99+':total||'';
      $('sfAlerts').title=fmt(total)+' priority actions';
      $('sfAlerts').onclick=()=>openOperations('');
    }
    const counts={USED:0,ALLOCATED:0,UNUSED:0};
    if(hasVisa){
      $('sfVisa').hidden=false;
      for(const row of visas){
        const key=String(row.statusVisa||'').trim().toUpperCase();
        if(Object.hasOwn(counts,key))counts[key]++;
      }
      Object.assign(counts,model.statuses);
      const total=model.visas;
      segments.forEach(b=>b.onclick=()=>dial(b,counts,total));
      dial(segments.find(b=>b.getAttribute('aria-pressed')==='true'),counts,total);
    }
    // Actual shares of the current snapshot, never invented historical trends.
    const active=model.clients.reduce((n,c)=>n+c.active,0);
    const values=[[active,model.cases,'pipeline'],[counts.UNUSED,model.visas,'visa'],
      [model.clients.reduce((n,c)=>n+c.deployed,0),model.cases,'handover'],[stale,active,'clock']];
    [...$('wsOverviewMetrics').children].forEach(card=>{
      const [n,total,key]=values[card.dataset.metric];
      card.querySelector('span').prepend(icon(key));
      const bar=document.createElement('progress');
      bar.max=total||1;bar.value=n;bar.setAttribute('aria-hidden','true');
      card.querySelector('small').textContent=fmt(total)+(key==='visa'?' total slots':key==='clock'?' active cases':' total cases');
      card.append(bar);
    });
    identity();
  }
  window.SafwatGlass={render,clear};
})();

// The Supabase bridge notifies this listener only after its initial session
// read. Account approval remains the sole authority that reveals the app.
(() => {
  const html = document.documentElement;
  let known = false, hasIdentity = false;
  const observer = new MutationObserver(reveal);
  function reveal() {
    if (!known) return;
    const approved = document.body.classList.contains('ent-authenticated');
    const decision = document.querySelector('#entAccessErrorGate.open,#entWaitingGate.open,#entRejectedGate.open,#entVerifyGate.open,#entDisabledGate.open');
    if (hasIdentity ? !approved && !decision : !document.querySelector('#entAuthGate.open')) return;
    if (!approved) {
      window.SafwatResume?.clear();
      window.SafwatView?.take();
      window.SafwatView?.save(null);
    }
    observer.disconnect();
    stop();
    // Keep the existing splash up while permission-dependent navigation settles.
    const revealPage = () => html.removeAttribute('data-sf-start');
    if (approved) Promise.resolve().then(() => window.SafwatView?.ready).then(revealPage, revealPage);
    else revealPage();
  }
  observer.observe(document.body, {attributes:true,attributeFilter:['class']});
  document.querySelectorAll('[id^="ent"][id$="Gate"]').forEach(el =>
    observer.observe(el,{attributes:true,attributeFilter:['class']}));
  const stop = window.firebase.auth().onAuthStateChanged(user => {
    known = true;
    hasIdentity = !!user;
    reveal();
  });
})();

// The visa mirror is fixed to the window, whereas the real report is centered
// and its width follows the animated sidebar. Keep both on the same edges.
// Inner tables scroll independently. Only move their heading cells while
// the sticky filters actually overlap the top of the list.
(() => {
  const $ = id => document.getElementById(id);
  const sections = ['visa','pipeline'].map(key => ({
    panel:$('panel-'+key), table:$(key+'MainTable'),
    barId:key==='visa'?'entStickyVisaBar':'entR02Bar'
  }));
  let frame = 0;
  function schedule() {
    if (!frame) frame = requestAnimationFrame(layout);
  }
  const sizes = new ResizeObserver(schedule);
  const classes = new MutationObserver(schedule);
  function layout() {
    frame = 0;
    const active = sections.find(s=>s.panel.classList.contains('active'));
    if (!active) return;
    const {panel, table, barId} = active;
    const bar = $(barId);
    if (!bar || !panel.clientWidth) return;
    if (active.bar !== bar) {
      active.bar = bar;
      sizes.observe(bar);
      classes.observe(bar,{attributes:true,attributeFilter:['class']});
    }
    const list = table.closest('.rowlist');
    if (list && active.list !== list) {
      active.list = list;
      sizes.observe(list);
    }
    const bounds = panel.getBoundingClientRect();
    const visa = barId === 'entStickyVisaBar';
    if (visa) {
      bar.style.setProperty('--sf-left',bounds.left+'px');
      bar.style.setProperty('--sf-width',bounds.width+'px');
    }
    const box = bar.getBoundingClientRect();
    const stuck = visa ? bar.classList.contains('ent-sticky-active') : box.top <= 10;
    const bottom = stuck && box.height ? Math.ceil(box.bottom)+6 : 0;
    if (list && table.tHead) {
      const region = list.getBoundingClientRect();
      const offset = bottom && region.bottom > bottom ?
        Math.min(Math.max(0,bottom-region.top),Math.max(0,region.height-table.tHead.offsetHeight)) : 0;
      table.tHead.style.setProperty('--sf-row-top',Math.ceil(offset)+'px');
    }
    const pane = panel.querySelector('.ws-copy-active .ws-copy-pane');
    if (pane) pane.style.setProperty('--sf-pane-top',Math.max(12,bottom)+'px');
  }
  for (const {panel} of sections) {
    sizes.observe(panel);
    classes.observe(panel,{attributes:true,attributeFilter:['class']});
  }
  // Both legacy bars can be created lazily.
  const mounts = new MutationObserver(() => {
    schedule();
    if (sections.every(s=>$(s.barId))) mounts.disconnect();
  });
  mounts.observe(document.body,{childList:true});
  mounts.observe($('pipelineDashboard'),{childList:true});
  window.addEventListener('scroll',schedule,{passive:true});
  window.addEventListener('resize',schedule);
  document.addEventListener('click',schedule,true);
  schedule();
})();
