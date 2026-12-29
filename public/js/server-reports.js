// One active read window. It is never a DB, save baseline, or offline cache.
(() => {
  'use strict';
  const backend=window.SafwatSupabase;
  if(!backend?.reportPage)return; // The recovery entry point uses the original snapshot adapter.
  const $=id=>document.getElementById(id);
  const auth=()=>document.body?.classList.contains('ent-authenticated');
  const profile=()=>window.EntRbac?.myRecord;
  const who=()=>auth() && profile()?.uid && JSON.stringify([profile().uid,profile().verifiedRole,profile().clientScopes]);
  const canEdit=()=>['admin','editor'].includes(profile()?.role)&&!Array.isArray(profile()?.clientScopes);
  const tab=()=>document.querySelector('#wsSidebar .tab.active[data-tab]')?.dataset.tab;
  const go=key=>document.querySelector('#wsSidebar .tab[data-tab="'+key+'"]')?.click();
  const el=(tag,text,cls)=>{
    const out=document.createElement(tag);
    if(text!=null)out.textContent=text;
    if(cls)out.className=cls;
    return out;
  };
  function button(text,click,cls='secondary'){
    const b=el('button',text,cls); b.type='button';b.onclick=click;return b;
  }
  const fmt=n=>Number(n||0).toLocaleString('en');
  const titles={visa:'Visa Report',pipeline:'Recruitment Pipeline',tracker:'Applicants',projects:'Client Status Center',
    blocks:'Visa Usage Per Block',expiry:'Upcoming expirations',operations:'Operations',database:'Database'};
  const sectionFor={'client-status':'projects',visa:'visa',pipeline:'pipeline',operations:'operations',database:'database'};
  const fields={
    visa:[['nationality','Nationality'],['gender','Gender'],['visaCategory','Category'],['client','Client'],
      ['statusVisa','Status'],['sponsor','Sponsor'],['registeredAgencyName','Agency']],
    pipeline:[['client','Client'],['nationality','Nationality'],['position','Position'],['recruitmentType','Recruitment type'],['stage','Stage'],['agency','Agency']],
    operations:[['client','Client'],['type','Action type']],
    tracker:[['stage','Recruitment stage'],['nationality','Nationality'],['position','Position'],['agency','Team member'],
      ['policeClearanceStatus','Police clearance'],['tasheerStatus','Tasheer'],['mofaStatus','MOFA status'],['training','Biometrics'],
      ['medicalStatus','Medical status'],['dateMedicalOutset','Medical date'],['dateMedicalResult','Medical result'],['svp','SVP/QVP'],
      ['dateSvpOutset','SVP/QVP outset'],['dateSvpResult','SVP/QVP result'],['dateBioOutset','Biometrics outset'],
      ['dateBioResult','Biometrics result'],['dateOfferSent','Offer sent'],['dateOfferSigned','Offer signed'],
      ['confirmedFlightDate','Deployment date'],['arrival','Arrival in KSA'],['visaStatus','Visa inventory status'],
      ['actualStamp','Visa issued date'],['visaExpiry','Candidate visa expiry'],['mofaApplication','MOFA application number']]
  };
  fields.blocks=fields.expiry=fields.visa;
  const columns={
    visa:[['fullName','Name'],['visaDocumentNumber','Visa document number'],['sponsorId','Sponsor ID'],['sponsor','Sponsor'],['crNumber','CR number'],
      ['visaCategory','Category'],['nationality','Nationality'],['stampingCity','Stamping city'],['gender','Gender'],['qiwaVisaDate','Qiwa visa date'],
      ['expirationDate','Qiwa expiry'],['agencyDelegationNumber','Delegation'],['ratificationDate','Ratification date'],['registeredAgencyName','Agency'],
      ['client','Client'],['passport','Passport number'],['mofaApplicationNumber','MOFA application number'],['visaNumber','Visa number'],
      ['statusVisa','Status'],['candidateVisaDate','Visa issued date'],['candidateVisaExpiration','Candidate visa expiry'],['linkedName','Linked candidate']],
    pipeline:[['name','Candidate'],['nationality','Nationality'],['position','Position'],['client','Client'],['recruitmentType','Recruitment type'],
      ['stage','Recruitment stage'],['passport','Passport number'],['agency','Agency'],['iqama','Iqama'],['linkedDoc','Visa document number'],['updatedAt','Last activity']],
    operations:[['priority','Priority'],['typ','Type'],['nm','Name'],['cl','Client'],['ag','Agency'],['status','Status'],['reason','Action'],['dt','Date']],
    database:[['kind','Type'],['id','Record ID'],['display','Name'],['passport','Passport number'],['nationality','Nationality'],['client','Client'],['status','Status']],
    blocks:[['doc','Visa document number'],['sponsor','Sponsor ID'],['nationality','Nationality'],['city','Stamping city'],['gender','Gender'],
      ['client','Client'],['category','Category'],['agency','Agency'],['used','Used'],['unused','Unused'],['allocated','Allocated'],['remaining','Remaining'],
      ['expired','Expired'],['cancelled','Cancelled'],['total','Total']]
  };
  columns.expiry=[['expires','First expiry'],...columns.blocks];
  const state=new Map();
  let actor,summary=null,controller,epoch=0,view,searchTimer,searchController,dialog;
  const active=()=>!!backend.reportPage;
  function executiveRoute(){
    if(location.hash.toLowerCase().replace(/[^a-z]/g,'')!=='ceo')return false;
    history.replaceState(history.state,'',location.pathname+location.search);return true;
  }
  let executivePending=executiveRoute();
  window.addEventListener('hashchange',()=>{
    if(!executiveRoute())return;
    if(who())preview($('wsExecutive'));else executivePending=true;
  });
  const fresh=section=>({section,page:0,filters:{},search:'',sort:''});
  const sync=window.SafwatChanges;
  let refreshTimer;
  function refreshChanges(local=false){
    if(local){
      if(view?.result&&view.ready){
        const v=view;
        v.scroll=[v.box.scrollLeft,v.box.scrollTop];
        renderResult(v,structuredClone(v.result),v.s.section==='tracker'?25:50);
      }
      return;
    }
    summary=null;
    clearTimeout(refreshTimer);
    refreshTimer=setTimeout(()=>{
      if(!active()||!who())return;
      if(view){
        if(view.timer)clearTimeout(view.timer);
        view.scroll=[view.box.scrollLeft,view.box.scrollTop];fetchPage();
      }else if(['home','handover','data-quality'].includes(tab())&&!dialog?.open)visit(tab(),true);
    },100);
  }
  sync.init({modal,el,button,canEdit,refresh:refreshChanges});
  const editor=window.SafwatRecordEditor({modal,el,button,profile,canEdit,options:()=>view?.options||{},sync,show});
  const staff=window.SafwatStaffTools({el,button,backend,profile,who,canEdit,modal,editor,refresh:refreshChanges,sync,
    valid:d=>{const ticket=epoch;return ()=>current(ticket)&&d.open;}});

  function reset(){
    sync.reset();clearTimeout(refreshTimer);
    actor=null;summary=null;
    epoch++;controller?.abort();searchController?.abort();clearTimeout(searchTimer);
    state.clear();closeView();dialog?.close();
    document.body?.classList.remove('sr-mode');
    $('srNotice')?.remove();
  }
  function closeView(){
    if(!view)return;
    clearTimeout(view.timer);
    $('panel-'+view.key)?.classList.remove('sr-panel','sr-client');
    view.host.remove();view=null;
    window.SafwatPages?.release('server');
  }
  function notice(message,retry){
    $('srNotice')?.remove();
    if(!auth())return;
    const box=el('div',message,'sr-notice');box.id='srNotice';box.setAttribute('role','status');
    if(retry)box.append(button('Retry',retry));
    document.body.append(box);
  }
  function aggregate(p){
    const clients=p.clients.map(c=>({...c,client:c.cl,expiryAlerts:c.alerts}));
    const rows=clients.filter(c=>c.deployed).map(c=>({client:c.cl,cases:c.deployed,arrivalRecorded:c.arrived,workStartRecorded:c.started}));
    const totals=rows.reduce((a,c)=>({cases:a.cases+c.cases,clients:a.clients+Number(c.client!=='(Unassigned)'),
      arrivalMissing:a.arrivalMissing+c.cases-c.arrivalRecorded,workStartMissing:a.workStartMissing+c.cases-c.workStartRecorded}),
      {cases:0,clients:0,arrivalMissing:0,workStartMissing:0});
    const groups=new Map();
    for(const c of clients){
      const k=window.SafwatHrmsClientReview.keyOf(c.cl);
      const g=groups.get(k)||{normalizedKey:k,observedLabels:[],sources:[],sourceCounts:{case:0,visa:0},occurrences:0,status:'requires-review'};
      g.observedLabels.push(c.cl);g.sourceCounts.case+=c.total;g.sourceCounts.visa+=c.visas;g.occurrences+=c.total+c.visas;
      g.sources=Object.keys(g.sourceCounts).filter(x=>g.sourceCounts[x]);groups.set(k,g);
    }
    const quality={caseCount:p.cases,visaCount:p.visas,uniqueCandidateProfiles:p.profiles,reusedCaseIdCount:p.reused,
      quarantinedRawLinkDirections:p.quarantined,groups:[...groups.values()]};
    return {...p,clients,queue:p.rows.map(r=>({...r,client:r.cl,type:r.typ})),handover:{rows,totals},quality};
  }
  function current(ticket){
    return active()&&ticket===epoch&&actor&&actor===who();
  }
  function summaryExport(key){
    const source={home:'wsOverviewRefresh',handover:'wsHandoverRefresh','data-quality':'wsQualityRefresh'}[key];
    const anchor=source&&$(source);
    if(!anchor||$(source+'CSV'))return;
    const control=button('Export CSV',()=>{
      const ticket=epoch;
      const cols=key==='handover'?[['deployed','Deployed'],['arrived','Arrival recorded'],['started','Work start recorded']]:
        key==='data-quality'?[['total','Recruitment cases'],['visas','Visas']]:
          [['active','Active'],['deployed','Deployed'],['available','Available visas'],['stale','Follow-ups']];
      const spec={section:key,version:summary?.version};
      if(key==='handover')Object.assign(spec,{search:$('wsHandoverSearch').value,missing:$('wsHandoverMissing').checked,sort:$('wsHandoverSort').value});
      if(key==='data-quality')spec.search=$('wsQualitySearch').value;
      window.SafwatExport(control,spec,[['cl','Client'],...cols],()=>backend.client(),()=>current(ticket));
    },'secondary sr-summary-export');
    control.id=source+'CSV';anchor.after(control);
  }
  function visit(key,force=false){
    if(!active()||!who())return;
    if(actor&&who()!==actor)reset();
    actor=who();sync.start();document.body.classList.add('sr-mode');
    const ticket=++epoch;
    controller?.abort();controller=new AbortController();closeView();dialog?.close();$('srNotice')?.remove();
    if(Object.hasOwn(sectionFor,key)){
      const s=state.get(key)||fresh(sectionFor[key]);
      if(key==='client-status'){
        const match=location.hash.match(/^#r05\/project\/([^/]+)(?:\/applicant\/(\d+))?$/);
        let project='';try{project=match?decodeURIComponent(match[1]):'';}catch{}
        if(project!==s.project){Object.assign(s,fresh(project?'tracker':'projects'),{project});}
        s.ordinal=match?.[2]===undefined?null:Number(match[2]);
      }
      state.set(key,s);mount(key,s);fetchPage();
    }
    if(executivePending){executivePending=false;preview($('wsExecutive'));}
    summaryExport(key);
    if(['home','handover','data-quality'].includes(key)&&(!summary||force)){
      if(!summary)notice('Loading workspace totals…');
      backend.reportPage({section:'home'},controller.signal).then(p=>{
        if(!current(ticket))return;
        summary=aggregate(p);window.SafwatSupabaseBridge.reportRead(p.version);$('srNotice')?.remove();
        window.dispatchEvent(new Event('safwat-summary'));
        if(key==='data-quality')$('wsQualityRefresh').click();
      }).catch(()=>{if(current(ticket))notice('Workspace totals unavailable. ',()=>visit(key,true));});
    }
  }
  function projectRoute(project,ordinal){
    const hash=project?'#r05/project/'+encodeURIComponent(project)+(ordinal==null?'':'/applicant/'+ordinal):'#r05';
    history.pushState({...history.state},'',location.pathname+location.search+hash);
    visit('client-status');
  }
  function mount(key,s){
    const section=s.section;
    const host=el('section',null,'panel active sr-host'),head=el('div',null,'panel-head'),tools=el('div',null,'sr-tools');
    const panel=$('panel-'+key);
    if(key==='client-status'){
      panel.classList.add('sr-client');host.className='sr-host sr-client-host';panel.append(host);
    }else{panel.classList.add('sr-panel');panel.after(host);}
    head.append(el('div',({visa:'R-01',pipeline:'R-02',operations:'R-03','client-status':'R-05',database:'R-00'})[key]+' · Live records','eyebrow'),
      el('h2',s.project||titles[section]));
    const filters=el('div',null,'sr-filters'),metrics=el('div',null,'sr-metrics'),status=el('p','Loading records…','ws-note');
    status.setAttribute('role','status');
    const box=el('div',null,'sr-scroll');box.tabIndex=0;
    const card=el('div',null,'card');card.append(status,box);
    const v=view={key,s,host,selected:new Map(),box,filters,status,metrics,options:null,selects:new Map(),ticket:0};
    host.append(head,tools,filters,metrics,card);
    if(key==='visa'){
      for(const id of ['visa','blocks','expiry']){
        const b=button(id==='visa'?'Visa records':titles[id],()=>{
          s.section=id;s.page=0;visit(key);
        });
        b.setAttribute('aria-pressed',String(section===id));tools.append(b);
      }
    }

    if(key==='visa')tools.append(button('Status per CR',()=>staff.analysis('cr')));
    if(key==='pipeline')tools.append(button('Stage report',()=>staff.analysis('stages')));
    if(key==='database'&&canEdit())tools.append(button('Import candidates',()=>editor.addMany('case')),button('Import visas',()=>editor.addMany('visa')));
    if(['visa','pipeline'].includes(key)&&canEdit()){
      const kind=key==='visa'?'visa':'case';
      tools.append(button(key==='visa'?'+ Add visa':'+ Add candidate',()=>editor.open([{kind}]),'primary'),
        button('Bulk add',()=>editor.addMany(kind)));
    }
    if(['visa','pipeline'].includes(section)&&canEdit()&&s.ordinal==null){
      v.bulk=button('Edit selected',()=>editor.open([...v.selected.values()],()=>v.selected.clear()));
      v.bulk.disabled=true;
      tools.append(v.bulk);
    }
    if(s.ordinal==null){
      const download=button('Export CSV',()=>{
        if(!v.ready||!v.version)return;
        const defs=section==='projects'?[['cl','Client'],['total','Applicants'],['deployed','Deployed'],['active','Active'],['visas','Visas'],['available','Available']]:
          section==='tracker'?[['clientReference','Applicant Reference'],...window.SafwatDocumentationCore.columns.filter(([k])=>!['manpower','visaStatus'].includes(k))]:columns[section];
        const filter=JSON.stringify(s);
        window.SafwatExport(download,{...s,version:v.version,prefix:s.project?window.SafwatDocumentationCore.clientCode(s.project):''},
          defs,()=>backend.client(),()=>v===view&&actor===who()&&JSON.stringify(s)===filter);
      });
      tools.append(download);
      for(const [format,label] of [['xlsx','Export Excel'],['html','HTML / Print'],['tracker-zip','Tracker + visa PDFs']]){
        if(format==='tracker-zip'&&section!=='tracker')continue;
        const btn=button(label,()=>{
          if(!v.ready||!v.version)return;
          if(format==='tracker-zip'&&!confirm('Include private visa documents for these filtered applicants? Only share with authorized recipients.'))return;
          const filter=JSON.stringify(s);
          window.SafwatFiles.save(btn,{...s,format,version:v.version,prefix:s.project?window.SafwatDocumentationCore.clientCode(s.project):''},
            ()=>v===view&&actor===who()&&JSON.stringify(s)===filter);
        });
        tools.append(btn);
      }
    }
    if(section==='database'&&profile()?.role==='admin')tools.append(button('Backups',()=>staff.administration()),button('Audit log',()=>staff.administration(true)));
    if(section!=='projects')tools.append(button('Refresh',()=>visit(key,true)));
    if(key==='client-status'){
      host.replaceChildren();
      window.SafwatClientWorkspace(v,{el,button,backend,canEdit,editor,fields,change,projectRoute,modal,sync,tools,visit});
      return;
    }
    const control=(label,input)=>{
      const wrap=el('label',label);wrap.append(input);filters.append(wrap);return input;
    };
    const search=control('Search',el('input'));
    search.type='search';search.autocomplete='off';search.value=s.search;
    search.placeholder='Name, passport, record or client';
    search.oninput=()=>{s.search=search.value;change(v,300);};
    if(s.bucket){
      const b=button(s.bucket==='active'?'Active candidates ×':'Deployed candidates ×',()=>{delete s.bucket;s.page=0;visit(key);});
      tools.append(b);
    }
    for(const [field,label] of (fields[section]||[])){
      const select=control(label,el('select'));select.add(new Option('All',''));
      v.selects.set(field,select);
      select.onchange=()=>{
        if(select.value)s.filters[field]=select.value;else delete s.filters[field];
        change(v);
      };
    }
    if(['pipeline','visa'].includes(section)){
      const sort=control('Order',el('select'));
      for(const [id,label] of [['','Default'],['name','Name A–Z'],['name-desc','Name Z–A'],['client','Client']])sort.add(new Option(label,id));
      sort.value=s.sort;sort.onchange=()=>{s.sort=sort.value;change(v);};
    }
    if(section==='operations'||section==='expiry'){
      for(const field of section==='expiry'?['horizon']:['stale','horizon']){
        const input=control(field==='stale'?'Follow-up days':'Expiry horizon (days)',el('input'));
        input.type='number';input.min=field==='stale'?1:0;input.max=365;
        input.value=s[field]??(field==='stale'?14:section==='expiry'?180:30);
        s[field]=Number(input.value);
        input.oninput=()=>{if(input.value&&input.validity.valid){s[field]=Number(input.value);change(v,300);}};
      }
    }
    tools.append(button('Clear filters',()=>{
      state.set(key,{...fresh(section),project:s.project});visit(key);
    }));
  }
  function change(v,delay=0){
    v.selected.clear();if(v.bulk){v.bulk.disabled=true;v.bulk.textContent='Edit selected';}
    v.s.page=0;v.ticket++;v.ready=false;clearTimeout(v.timer);
    v.box.replaceChildren();v.metrics.replaceChildren();v.status.textContent='Filtering…';
    v.timer=setTimeout(()=>{if(v===view)fetchPage();},delay);
  }
  async function fetchPage(){
    const v=view;if(!v)return;
    const {s,box,status}=v,seq=++v.ticket,ticket=epoch;
    controller.abort();controller=new AbortController();
    const live=()=>current(ticket)&&v===view&&seq===v.ticket&&v.key===tab();
    const size=s.section==='tracker'?25:50;
    const spec={...s,options:!v.options,size,offset:s.page*size};
    if(s.ordinal!=null)Object.assign(spec,{search:'',sort:'',passports:'',filters:{},size:1,offset:s.ordinal});
    v.ready=false;status.textContent='Loading records…';box.setAttribute('aria-busy','true');
    try{
      const p=await backend.reportPage(spec,controller.signal);
      if(!live())return;
      if(summary?.version!==p.version)summary=null;
      window.SafwatSupabaseBridge.reportRead(p.version);
      v.version=p.version;

      if(s.ordinal==null&&s.page&&s.page*size>=p.total){s.page=Math.max(0,Math.ceil(p.total/size)-1);return fetchPage();}
      if(!v.options){
        v.options=s.section==='operations'?{client:p.clients.map(c=>c.cl),type:['expiry','follow-up','data-quality']}:p.options||{};
        for(const [field,select] of v.selects){
          for(const value of new Set([...(v.options[field]||[]),s.filters[field]].filter(Boolean)))select.add(new Option(value,value));
          select.value=s.filters[field]||'';
        }
      }
      v.result=p;
      renderResult(v,structuredClone(p),size);
    }catch(err){
      if(!live())return;
      v.version=null;v.ready=true;box.replaceChildren();box.removeAttribute('aria-busy');v.metrics.replaceChildren();
      window.SafwatPages.release('server');
      status.textContent='Unable to load this report. Check your connection and access, then retry. ';
      status.append(button('Retry',()=>visit(v.key,true)));
    }
  }
  function renderResult(v,p,size){
      const {s,box,status}=v;
      for(const item of p.rows)sync.overlay(item);
      v.metrics.replaceChildren();box.replaceChildren();box.removeAttribute('aria-busy');
      const totals=p.totals||(s.section==='operations'?p.actions:null)||{};
      for(const [label,count] of Object.entries(totals).sort((a,b)=>b[1]-a[1])){
        const b=el('div',null,'ws-handover-metric');b.append(el('span',label),el('strong',fmt(count)));v.metrics.append(b);
      }
      status.textContent=fmt(p.total)+' '+(s.section==='projects'?'clients':s.section==='blocks'||s.section==='expiry'?'blocks · '+fmt(p.matches)+' visas':'matching records')+' · Cloud revision '+p.version;
      v.onPage?.(p);
      if(s.ordinal!=null){
        if(!v.back){v.back=true;v.host.querySelector('.sr-tools').prepend(button('Back to applicants',()=>projectRoute(s.project)));}
        if(p.rows[0])details(p.rows[0],box);else box.append(el('p','Applicant unavailable.'));
      }else{
        window.SafwatPages.range('server',p.total,box,next=>{s.page=next;box.scrollTop=0;fetchPage();},'',size,s.page);
        if(!p.rows.length)box.append(el('p','No results. Try clearing the filters.'));
        else if(s.section==='projects'){
          const grid=el('div',null,'cs-projects sr-projects');
          for(const row of p.rows){
            const b=button('',()=>projectRoute(row.cl),'cs-project');
            b.append(el('span',row.cl,'cs-project-name'),el('strong',fmt(row.total)+' applicants'),el('small',fmt(row.deployed)+' deployed · '+fmt(row.visas)+' visa records'));
            grid.append(b);
          }
          box.append(grid);
        }else table(v,p);
      }
      box.scrollTo({top:v.scroll?.[1]||0,left:v.scroll?.[0]??box.scrollLeft,behavior:'instant'});v.scroll=null;
      v.ready=true;
  }
  function localPair(item){
    return {recruitmentCases:[item.record],visaRecords:item.linked?[item.linked]:[]};
  }
  function projectRow(item){
    const core=window.SafwatDocumentationCore;
    const row=core.tracking(localPair(item),{client:item.record.client,includeNames:true,revealIdentifiers:true}).rows[0];
    row.clientReference=core.clientCode(item.record.client)+'-'+String(item.ordinal+1).padStart(3,'0');
    return row;
  }
  function rowOf(section,item){
    if(section==='tracker')return projectRow(item);
    if(!item.record)return {...item,remaining:item.unused+item.allocated};
    const d=item.record;
    return {...d,kind:item.kind,display:d.name||d.fullName,status:d.stage||d.statusVisa,
      linkedName:item.linked?.name,linkedDoc:item.linked?.visaDocumentNumber};
  }
  function table(v,p){
    const {section}=v.s,tracker=section==='tracker';
    const defs=tracker?window.SafwatDocumentationCore.columns.filter(([k])=>!['manpower','visaStatus'].includes(k)):columns[section];
    const table=el('table',null,tracker?'ct-table sr-table':'ws-table sr-table'),head=table.createTHead().insertRow(),body=table.createTBody();
    const interactive=p.rows[0].record||section==='operations';
    let all;
    const toggles=[];
    const update=()=>{
      const count=v.selected.size;
      v.bulk.textContent=count?'Edit selected ('+count+')':'Edit selected';
      v.bulk.disabled=!count;
      all.checked=toggles.length>0&&toggles.every(t=>t.checked);
      all.indeterminate=!all.checked&&toggles.some(t=>t.checked);
    };
    if(v.bulk){
      const th=el('th');all=el('input');all.type='checkbox';all.setAttribute('aria-label','Select this page');
      all.onchange=()=>{
        const checked=all.checked;
        for(const t of toggles)if(t.checked!==checked){t.checked=checked;t.onchange();}
      };
      th.append(all);head.append(th);
    }
    if(interactive&&!tracker)head.append(el('th','View'));
    for(const [,label] of defs)head.append(el('th',label));
    if(tracker)head.append(el('th','Visa PDF'),el('th','Actions'));
    for(const item of p.rows){
      const tr=body.insertRow(),row=rowOf(section,item);
      if(v.bulk){
        const t=el('input'),id=item.kind+':'+item.rowNo;
        t.type='checkbox';t.checked=v.selected.has(id);t.setAttribute('aria-label','Select '+item.record.id);
        t.onchange=()=>{
          if(t.checked&&v.selected.size>=100){t.checked=false;v.status.textContent='Select up to 100 records per batch.';}
          if(t.checked)v.selected.set(id,item);else v.selected.delete(id);
          update();
        };
        tr.insertCell().append(t);toggles.push(t);
      }
      if(interactive&&!tracker){
        const open=()=>section==='operations'?lookup(item.kind,item.id):show(item);
        const cell=tr.insertCell();cell.append(button('View',open,'small secondary'));
        if(item.record&&canEdit())cell.append(button('Edit',()=>edit(item),'small secondary'));
        if(item.pending)cell.append(el('small','Pending','sr-pending'));

        const visa=item.kind==='visa'?item.record:item.linked;
        if(visa?.visaCopyStoragePath)cell.append(button('PDF',()=>pdf(visa),'small secondary'));
      }
      for(const [field] of defs){
        const cell=tr.insertCell(),value=row[field]??'—';
        if(['stage','statusVisa','medicalStatus','svp','tasheer','police'].includes(field)){
          const chip=el('span',value,'sr-chip');
          if(/^(deployed|completed|unused)$/i.test(value))chip.classList.add('sr-good');
          cell.append(chip);
        }else cell.textContent=value||value===0?value:'—';
      }
      if(tracker){
        const file=tr.insertCell(),actions=tr.insertCell();actions.className='ct-action-cell';
        if(item.linked?.visaCopyStoragePath)file.append(button('PDF',()=>pdf(item.linked)));else file.textContent='—';
        if(item.pending)actions.append(el('small','Pending','sr-pending'));
        actions.append(button('View',()=>projectRoute(v.s.project,item.ordinal),'ct-view'));
      }
    }
    if(v.bulk)update();
    v.box.append(table);
  }
  function edit(item){editor.open([item]);}
  function details(item,box){
    const d=item.record;
    const head=el('div',null,'sr-tools');head.append(el('h3',d.name||d.fullName||d.id));
    if(canEdit())head.append(button('Edit',()=>edit(item)));
    if(canEdit()&&item.linked)head.append(button(item.kind==='case'?'Edit visa':'Edit candidate',()=>edit(editor.partner(item))));
    const visa=item.kind==='visa'?d:item.linked;
    if(visa?.visaCopyStoragePath)head.append(button('View visa PDF',()=>pdf(visa)));
    staff.record(item,head);box.append(head);
    const groups=item.kind==='visa'?[{title:'Visa information',fields:columns.visa.map(([key,label])=>({label,value:rowOf('visa',item)[key]}))}]:
      window.SafwatDocumentationCore.profile(localPair(item),{client:d.client,ordinal:0,includeNames:true,revealIdentifiers:true}).groups;
    for(const group of groups){
      const section=el('section',null,'card'),grid=el('dl',null,'sr-details');
      for(const field of group.fields){
        const entry=el('div');entry.append(el('dt',field.label),el('dd',field.value||'—'));grid.append(entry);
      }
      section.append(el('h3',group.title),grid);box.append(section);
    }
  }
  function modal(){
    dialog?.close();window.SafwatPages.release('preview');const d=dialog=el('dialog',null,'sr-dialog');
    d.onclose=()=>d.remove();
    document.body.append(d);d.append(button('Close',()=>d.close()));d.showModal();
    return d;
  }
  function show(item){details(item,modal());}
  async function pdf(visa){
    const d=modal(),line=el('p','Loading private PDF…'),ticket=epoch;d.append(line);
    const valid=()=>current(ticket)&&d.open;
    try{
      const blob=await backend.viewVisaPdf(visa.visaCopyStoragePath);
      if(!valid())return;
      const images=await window.SafwatVisaPdfRenderer.render(blob,{isCurrent:valid,
        onPage:(i,n)=>{line.textContent='Page '+i+' of '+n;}});
      if(!valid())return;
      line.remove();
      for(const src of images){const img=el('img');img.src=src;img.alt='Visa document page';d.append(img);}
    }catch{if(valid())line.textContent='Could not display this document. Please check your access.';}
  }
  function lookup(kind,id){
    const key=kind==='visa'?'visa':'pipeline';
    state.set(key,{...fresh(key),search:String(id)});go(key);
  }
  function find(query,append,searchDialog,permitted){
    clearTimeout(searchTimer);searchController?.abort();
    const ticket=epoch,ctrl=searchController=new AbortController();
    const valid=()=>current(ticket)&&searchDialog.open&&$('wsSearch').value.trim()===query;
    searchTimer=setTimeout(async()=>{
      try{
        const p=await backend.reportPage({section:'find',search:query,size:20},ctrl.signal);
        if(!valid())return;
        for(const item of p.rows){
          if(!permitted(item.kind==='visa'?'visa':'pipeline'))continue;
          const row=item.record;
          append(row.name||row.fullName||row.id,[item.kind,row.id,row.client].join(' · '),()=>{
            searchDialog.close();if(current(ticket))show(item);
          },item.kind);
        }
        $('wsSearchStatus').textContent=fmt(p.total)+' matching records · up to 20 shown';
      }catch{if(valid())$('wsSearchStatus').textContent='Record search unavailable. Please retry.';}
    },280);
  }
  // The legacy drawers operate on the entire editable database. Keep navigation
  // and reloads lightweight, including when restoring a saved drawer.
  function preview(control){
    const executive=['wsExecutive','ceoOpenDash'].includes(control.id),assistant=['wsClaire','claireBtn'].includes(control.id);
    const health=['wsHealth','entOpenSecurity','entOpenAnomalies'].includes(control.id);
    if(!executive&&!assistant&&!health)return staff.administration(control.id==='entOpenAudit');
    const d=modal(),ticket=epoch;
    const heading=executive?'PROJECT D':assistant?'CLAIRE Assistant':'Data health and security';
    const line=el('p'),grid=el('div',null,'sr-projects');
    const controls=el('div',null,'sr-tools');
    if(health){
      const idle=$('entIdleTimeout');
      if(idle){
        const select=idle.cloneNode(true);select.removeAttribute('id');select.value=idle.value;
        select.onchange=()=>{idle.value=select.value;idle.dispatchEvent(new Event('change',{bubbles:true}));};
        const label=el('label','Auto-lock after ');label.append(select);
        controls.append(label,button('Lock session now',()=>{d.close();$('entLockNow').click();}));
      }
      controls.append(button('Data quality review',()=>{d.close();go('data-quality');}));
      if(profile()?.role==='admin')controls.append(button('Audit log',()=>staff.administration(true)),button('Backups',()=>staff.administration()));
    }
    d.append(el('h2',heading),controls);
    const search=el('input');search.type='search';search.setAttribute('aria-label','Search '+heading);
    if(executive||assistant){
      search.placeholder=executive?'Find a project by client':'Search candidates and visas';
      d.append(search);
    }
    d.append(line,grid);
    let seq=0,timer,request;
    const valid=n=>current(ticket)&&d.open&&seq===n;
    const load=async(page=0)=>{
      const n=++seq;
      request?.abort();request=new AbortController();
      line.textContent='Loading…';grid.replaceChildren();
      const query=search.value.trim();
      const section=executive?'projects':assistant&&query?'find':'home';
      try{
        const p=await backend.reportPage({section,search:query,size:12,offset:page*12},request.signal);
        if(!valid(n))return;
        const count=section==='home'?0:p.total;
        window.SafwatPages.range('preview',count,grid,load,query,12,page);
        line.textContent=section==='find'?fmt(count)+' matching records':
          fmt(p.cases)+' candidates · '+fmt(p.visas)+' visas · '+fmt(p.quarantined)+' link discrepancies';
        if(executive){
          line.textContent=fmt(p.total)+' projects';
          controls.replaceChildren(staff.download('Export Excel',()=>({format:'xlsx',section:'projects',version:p.version,search:query}),()=>valid(n)));

          for(const [key,label] of Object.entries({leaderboard:'Client leaderboard',agencies:'Agencies',stages:'Recruitment stages',deployments:'Deployment month',cr:'Status per CR'}))
            controls.append(button(label,()=>staff.analysis(key)));
          for(const c of p.rows){
            const b=button('',()=>{
              if(!valid(n))return;
              d.close();go('client-status');projectRoute(c.cl);
            });
            b.append(el('strong',c.cl),el('span',fmt(c.active)+' active · '+fmt(c.deployed)+' deployed'),
              el('small',fmt(c.available)+' unused visas · '+fmt(c.stale)+' overdue follow-ups'));
            grid.append(b);
          }
        }else if(section==='find'){
          for(const item of p.rows){
            const row=item.record;
            grid.append(button([row.name||row.fullName||row.id,row.client].join(' · '),()=>{if(valid(n))show(item);}));
          }
        }else if(assistant){
          for(const r of p.rows)grid.append(button([r.cl,r.reason].join(' · '),()=>{if(valid(n)){d.close();lookup(r.kind,r.id);}}));
        }
      }catch{if(valid(n))line.textContent='Summary unavailable. Close and retry.';}
    };
    search.oninput=()=>{seq++;clearTimeout(timer);timer=setTimeout(()=>load(),300);};
    d.addEventListener('close',()=>{
      request?.abort();clearTimeout(timer);
      if(dialog===d||!dialog?.open)window.SafwatPages.release('preview');
    },{once:true});
    load();
  }
  function restore(saved){
    const key=tab(),s=view?.s;
    if(!view||!s||!saved||saved.key!==key||s.project!==saved.s?.project)return;
    const t=saved.s;
    if(t.section!==s.section && !(key==='visa'&&['visa','expiry','blocks'].includes(t.section)))return;
    if(typeof t.search!=='string'||!Number.isSafeInteger(t.page)||t.page<0||!t.filters)return;
    state.set(key,{...s,...t,ordinal:s.ordinal});
    visit(key);if(view)view.scroll=saved.scroll;
  }
  window.SafwatServer={
    get active(){return active();},get summary(){return active()?summary:null;},
    get ready(){return view?!!view.ready:!['home','handover','data-quality'].includes(tab())||!!summary;},
    visit,reset,lookup,find,restore,
    capture:()=>view?{key:view.key,s:view.s,scroll:[view.box.scrollLeft,view.box.scrollTop]}:null,
    unavailable(){
      if(!active()||!actor)return;
      summary=null;
      const key=tab();
      if(view)refreshChanges();else if(!dialog?.open&&['home','handover','data-quality'].includes(key))visit(key,true);
    },
    recheck(version){
      if(!active()||!actor)return;
      if(actor!==who()){reset();return;}
      if(summary&&summary.version!==version)summary=null;
      if(view?.ready&&view.version!==version)refreshChanges();
      else if(!view&&!dialog?.open&&!summary&&['home','data-quality','handover'].includes(tab()))visit(tab(),true);
    },
    scope(key,scope){
      const s=fresh(key);
      if(scope.type==='state')s.bucket=scope.value;
      else if(scope.type==='status')s.filters.statusVisa=scope.value;
      else if(scope.type==='deployed-client'){s.bucket='deployed';s.filters.client=scope.value;}
      else if(scope.type==='id')s.search=scope.value;
      else s.filters[scope.type]=scope.value;
      state.set(key,s);
    },
    operations(type,client,search){
      const s=fresh('operations');if(type)s.filters.type=type;if(client)s.filters.client=client;s.search=search||'';
      state.set('operations',s);
    }
  };
  document.addEventListener('click',e=>{
    if(!active()||!who())return;
    const b=e.target.closest('button');
    if(!b)return;
    if(['wsOverviewRefresh','wsHandoverRefresh','wsQualityRefresh'].includes(b.id)&&e.isTrusted)visit(tab(),true);
    if(['wsExecutive','wsClaire','claireBtn','wsBackups','wsHealth','wsAddCandidate',
      'entOpenBackups','entBackupNow','entBackupExport','entOpenSecurity','entOpenAnomalies','entOpenAudit','ceoOpenDash'].includes(b.id)){
      e.stopImmediatePropagation();e.preventDefault();
      if(b.id==='wsAddCandidate')editor.open([{kind:'case'}]);else preview(b);
    }
  },true);
  window.addEventListener('keydown',e=>{
    if(who()&&e.ctrlKey&&e.shiftKey&&e.key.toLowerCase()==='b'){
      e.preventDefault();e.stopImmediatePropagation();staff.administration();
    }
  },true);
  window.addEventListener('popstate',()=>{if(active()&&auth()&&tab()==='client-status')visit('client-status');});
})();
