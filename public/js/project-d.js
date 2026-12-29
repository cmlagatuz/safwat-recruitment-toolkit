// Executive views receive only scoped totals and a page of any requested detail.
(() => {
  'use strict';
  const dimensions={stage:'Recorded stage',nationality:'Nationality',agency:'Agency',position:'Profession',client:'Client',gender:'Gender',recruitmentType:'Recruitment type'};
  const attention={expired:'Expired Qiwa dates · unused or allocated',soon:'Visas expiring within 30 days',stale:'No candidate update for over 60 days',unlinked:'Allocated visas without a candidate'};
  const ranges={all:'All Time',year:'Year',quarter:'Quarter',month:'Month',week:'Week',day:'Day'};
  const today=()=>new Date(Date.now()+10800000).toISOString().slice(0,10);
  const day=d=>d.toISOString().slice(0,10);
  function period(range,date){
    if(range==='all')return {};
    const a=new Date(date+'T00:00:00Z');
    if(range==='week')a.setUTCDate(a.getUTCDate()-(a.getUTCDay()+6)%7);
    const months={year:12,quarter:3,month:1}[range];
    if(months)a.setUTCMonth(Math.floor(a.getUTCMonth()/months)*months,1);
    const b=new Date(a);
    if(months)b.setUTCMonth(b.getUTCMonth()+months);else b.setUTCDate(a.getUTCDate()+(range==='week'?7:1));
    return {from:day(a),to:day(b)};
  }
  const fmt=n=>Number(n||0).toLocaleString('en');
  const pct=(n,total)=>total?(100*n/total).toFixed(1)+'%':'—';
  const blank=()=>({range:'all',date:today(),filters:{},dimension:'stage',sort:'stale',desc:true});
  function csv(name,rows){
    const quote=x=>'"'+String(x??'').replace(/^([\s]*[=+@-])/,"'$1").replaceAll('"','""')+'"';
    const a=document.createElement('a');
    a.href=URL.createObjectURL(new Blob(['\uFEFF',rows.map(row=>row.map(quote).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}));
    a.download='PROJECT-D-'+name+'-'+today()+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
  }
  window.SafwatExecutiveReports=({modal,backend,profile,who,el,button,canEdit,staff,sync,refresh})=>{
    const div=cls=>el('div',null,cls);
    async function rpc(spec,save=false){
      const id=who(),actor=profile()?.uid;
      const db=await backend.client();
      if(!id||!actor||who()!==id)throw Error();
      const {data,error}=await db.rpc(save?'safwat_save_operations':'safwat_project_d',{spec:save?{...spec,actor}:spec});
      if(!data||error||who()!==id)throw Error();
      return data;
    }
    function frame(title){
      const d=modal(),top=div('pd-top'),actions=div('pd-actions'),body=div('pd-body');
      d.classList.add('pd-report');d.setAttribute('aria-label',title);
      const close=d.firstChild;close.className='secondary pd-close';
      top.append(el('h2',title),actions,close);d.append(top,body);
      d.addEventListener('close',()=>{if(!document.querySelector('.pd-report[open]'))window.SafwatPages.release('project-details');});
      return {d,body,actions};
    }
    function table(rows,keys,draw){
      const t=el('table',null,'sr-table'),head=t.createTHead().insertRow(),body=t.createTBody();
      for(const title of keys)head.append(el('th',title));
      for(const row of rows){
        const tr=body.insertRow();
        for(const x of draw(row)){
          const cell=tr.insertCell();
          if(x instanceof Node)cell.append(x);else cell.textContent=x??'—';
        }
      }
      return t;
    }
    function dashboard(saved){
      const {d,body,actions}=frame('PROJECT D — CEO Dashboard');
      let state=blank(),serial=0,data,options,groupPage=0,clientPage=0,clientSearch='';
      if(saved&&Object.hasOwn(ranges,saved.range)&&Object.hasOwn(dimensions,saved.dimension)&&
        /^\d{4}-\d\d-\d\d$/.test(saved.date)&&saved.filters)state={...state,...saved};
      d.scope=()=>state;
      const intro=div('pd-title'),caption=div(),commands=div('pd-actions'),bar=div('pd-period'),rangeButtons=div('pd-actions');
      const filterBox=div('pd-filters'),message=el('p','','pd-note'),result=div('pd-results'),detail=div('pd-details');
      const filters=button('Filters',()=>{state.expand=!state.expand;paintScope();});
      const focus=button('Focus view',()=>{state.focus=!state.focus;paintScope();});
      const date=el('input');date.type='date';date.setAttribute('aria-label','Reporting date');
      const revision=el('small');
      actions.append(revision,button('Refresh',()=>{options=null;load();}));
      caption.append(el('div','PROJECT D / EXECUTIVE WORKSPACE','eyebrow'),el('h2','Your decision brief'));
      commands.append(filters,focus,button('Export summary',()=>{
        if(!data)return;
        csv('summary',[...meta(),['Measure','Total'],...metrics().map(([name,n])=>[name,n]),...Object.entries(attention).map(([key,label])=>[label,data.attention[key]]),[],
          [dimensions[state.dimension],'Candidates'],...data.groups.map(g=>[g.label,g.n]),[],
          ['Deployment month','Confirmed flights'],...data.trend.map(t=>[t.month,t.n])]);
      },'primary'));
      intro.append(caption,commands);
      for(const [k,label] of Object.entries(ranges)){
        const b=button(label,()=>{state.range=k;load();});b.dataset.range=k;rangeButtons.append(b);
      }
      date.onchange=()=>{if(date.value&&date.validity.valid){state.date=date.value;load();}};
      const reset=button('Reset',()=>{state=blank();options=null;clientSearch='';load();});
      const now=button('Back to live',()=>{state.date=today();load();});
      function step(by){
        const start=new Date(period(state.range,state.date).from+'T00:00:00Z');
        const months={year:12,quarter:3,month:1}[state.range];
        if(months)start.setUTCMonth(start.getUTCMonth()+months*by);else start.setUTCDate(start.getUTCDate()+by*(state.range==='week'?7:1));
        state.date=day(start);load();
      }
      const prev=button('‹',()=>step(-1)),next=button('›',()=>step(1));
      prev.setAttribute('aria-label','Previous period');next.setAttribute('aria-label','Next period');
      bar.append(rangeButtons,prev,date,next,now,reset);
      body.append(intro,bar,filterBox,message,result,detail);
      const spec=()=>({...period(state.range,state.date),filters:state.filters,dimension:state.dimension});
      const scope=()=>{
        const {from,to}=spec();
        return [from?from+' – '+day(new Date(Date.parse(to)-86400000)):'All time',...Object.values(state.filters)].join(' · ');
      };
      const meta=()=>[['Reporting scope',scope()],['Revision',data.version],['Visa counts and alerts','All dates within matching filters']];
      const metrics=()=>{
        const {kpi:k,visas:v}=data;
        return [['Candidates',k.total,'total'],['Deployed / Started',k.deployed,'deployed'],['Deployment share',pct(k.deployed,k.total),'deployed'],
          ['Active / In Progress',k.active,'active'],['For deployment',k.ready,'ready'],['Arrived in KSA',k.arrived,'arrived'],
          ['Closed / Withdrawn',k.closed,'closed'],...['UNUSED','ALLOCATED','USED'].map(s=>['Visas · '+s.toLowerCase(),v[s]||0,'visa',s])];
      };
      function paintScope(){
        filterBox.hidden=!state.expand;filters.textContent='Filters ('+Object.keys(state.filters).length+')';
        filters.setAttribute('aria-expanded',String(!!state.expand));
        d.classList.toggle('pd-focus',!!state.focus);focus.textContent=state.focus?'Exit focus':'Focus view';
        date.value=state.date;prev.hidden=next.hidden=date.hidden=state.range==='all';
        for(const b of rangeButtons.children)b.setAttribute('aria-pressed',String(b.dataset.range===state.range));
      }
      function buildFilters(){
        filterBox.replaceChildren();
        for(const [key,title] of Object.entries({project:'Project',...dimensions})){
          const l=el('label',title),input=el('select');input.add(new Option('All',''));
          for(const value of new Set([...(key==='project'?['AMERICANA','ONDEMAND','OTHER']:options[key]||[]),state.filters[key]].filter(Boolean)))
            input.add(new Option(value==='ONDEMAND'?'SAFWAHR (On-Demand)':value,value));
          input.value=state.filters[key]||'';
          input.onchange=()=>{if(input.value)state.filters[key]=input.value;else delete state.filters[key];load();};
          l.append(input);filterBox.append(l);
        }
      }
      function returnToReport(){
        serial++;detail.replaceChildren();window.SafwatPages.release('project-details');
        result.hidden=false;message.hidden=false;body.scrollTop=0;
      }
      async function drill(title,params,page=0){
        const ticket=++serial;
        result.hidden=true;message.hidden=true;detail.replaceChildren();window.SafwatPages.release('project-details');
        const box=div('sr-scroll'),status=el('p','Loading records…','pd-note');
        detail.append(button('← Dashboard',returnToReport),el('h2',title),status,box);
        body.scrollTop=0;
        try{
          const p=await rpc({...spec(),...params,offset:page*25});
          if(!d.open||ticket!==serial)return;
          if(p.version!==data.version){status.textContent='Records changed. Refresh the dashboard to review current totals.';return;}
          status.textContent=scope()+' · '+fmt(p.total)+' records · Read only';
          window.SafwatPages.range('project-details',p.total,box,next=>drill(title,params,next),'',25,page);
          box.append(table(p.rows,['ID','Name','Client','Nationality','Position / Category','Stage / Status','Date'],r=>[r.id,r.name,r.client,r.nationality,r.position,r.stage,r.date]));
        }catch{status.textContent='Report unavailable. Refresh to retry.';}
      }
      function render(){
        const k=data.kpi,grid=div('pd-metrics'),charts=div('pd-charts'),distribution=div('pd-card'),schedule=div('pd-card');
        for(const [label,n,key,value] of metrics()){
          const b=button('',()=>drill(label,{drill:key,value}),'pd-kpi');
          b.append(el('span',label),el('strong',typeof n==='number'?fmt(n):n));grid.append(b);
        }
        const breakdown=el('select');breakdown.setAttribute('aria-label','Breakdown');
        for(const [key,label] of Object.entries(dimensions))breakdown.add(new Option(label,key));
        breakdown.value=state.dimension;breakdown.onchange=()=>{state.dimension=breakdown.value;load();};
        const groups=div('pd-bars'),title=div('pd-title');
        title.append(el('h3','Current recruitment distribution'),breakdown);distribution.append(title,groups);
        function bars(){
          groups.replaceChildren();
          const max=data.groups[0]?.n||1;
          for(const g of data.groups.slice(groupPage*8,groupPage*8+8)){
            const b=button('',()=>drill(g.label,{drill:'group',value:g.label}),'pd-bar');
            const meter=el('span',null,'pd-track'),fill=el('i');
            fill.style.width=(100*g.n/max)+'%';meter.append(fill);
            b.append(el('span',g.label),meter,el('strong',fmt(g.n)),el('small',pct(g.n,k.total)));groups.append(b);
          }
          if(!data.groups.length)groups.append(el('p','No candidates in this reporting period.'));
          if(data.groups.length>8)groups.append(pager(groupPage,data.groups.length,8,i=>{groupPage=i;bars();}));
        }
        bars();
        const definitions=el('details',null,'pd-note');
        definitions.append(el('summary','Metric definitions'),el('p','Periods use the first valid work start, arrival, request, creation or update date, in that order. Deployed includes candidates marked DEPLOYED or whose work has started. Active excludes deployed and closed cases. Deployment share is the percentage of candidates deployed. Qiwa alerts include unused and allocated visas past expiry or due within 30 days. Follow-ups use the last update or request date.'));
        const largest=data.groups[0],brief=el('p',largest?largest.label+' accounts for '+pct(largest.n,k.total)+' of this cohort ('+fmt(largest.n)+' candidates). '+fmt(data.clients.filter(c=>c.stale).length)+' clients have overdue follow-ups.':'No candidates match this period and filter selection.','pd-note');
        const sum=field=>data.clients.reduce((a,c)=>a+c[field],0);
        const insight=div('pd-actions');
        for(const [key,label] of [['stale','Follow-ups > 60 days'],['alerts','Qiwa alerts ≤ 30 days']])
          insight.append(button(label+' · '+fmt(sum(key)),()=>drill(label,{drill:key})));
        schedule.append(el('h3','Executive intelligence'),brief,insight,el('h3','Deployment schedule'),el('small','Confirmed flights · Latest 12 recorded months'));
        const trend=div('pd-trend'),peak=Math.max(1,...data.trend.map(t=>t.n));
        for(const t of data.trend){
          const point=button('',()=>drill('Confirmed flights · '+t.month,{drill:'flight',value:t.month}),'pd-point'),bar=el('i');
          bar.style.height=(120*t.n/peak)+'px';point.append(el('strong',fmt(t.n)),bar,el('small',t.month));trend.append(point);
        }
        if(data.trend.length)schedule.append(trend);else schedule.append(el('p','No confirmed flights in this cohort.','pd-note'));
        const exceptions=div('pd-card'),follow=div('pd-card'),ages=div('pd-trend');
        exceptions.append(el('h3','Needs attention'));
        for(const [key,title] of Object.entries(attention)){
          const link=button('',()=>drill(title,{drill:key}),'pd-exception');
          link.append(el('span',title),el('strong',fmt(data.attention[key])));exceptions.append(link);
        }
        const max=Math.max(1,...Object.values(data.ages));
        for(const band of ['0–7','8–15','16–30','31–60','>60']){
          const n=data.ages[band]||0;
          const b=button('',()=>drill('Last update · '+band+' days',{drill:'age',value:band}),'pd-point'),bar=el('i');
          bar.style.height=120*n/max+'px';b.append(el('strong',fmt(n)),bar,el('small',band));ages.append(b);
        }
        follow.append(el('h3','Open candidate follow-ups'),el('small','Days since the last recorded update · All dates'),ages);
        charts.append(distribution,schedule,exceptions,follow);
        const register=div('pd-card'),heading=div('pd-title'),search=el('input'),list=div(),links=div('pd-actions');
        const cols={cl:'Client',total:'Candidates',active:'Active',deployed:'Deployed',share:'Share',stale:'Follow-ups >60d',alerts:'Qiwa alerts ≤30d'};
        function sorted(){
          const by=state.sort,measure=c=>by==='share'?(c.total?c.deployed/c.total:-1):c[by];
          return data.clients.filter(c=>c.cl.toLowerCase().includes(clientSearch.toLowerCase())).sort((a,b)=>
            (state.desc?-1:1)*(by==='cl'?a.cl.localeCompare(b.cl):measure(a)-measure(b))||a.cl.localeCompare(b.cl));
        }
        function clients(){
          const rows=sorted(),box=div('sr-scroll'),t=table(rows.slice(20*clientPage,20*clientPage+20),Object.values(cols),r=>
            Object.keys(cols).map(key=>{
              if(key==='cl')return r.cl;
              if(key==='share')return pct(r.deployed,r.total);
              return r[key]?button(fmt(r[key]),()=>drill(r.cl+' · '+cols[key],{drill:key,client:r.cl}),'pd-number'):'0';
            }));
          [...t.tHead.rows[0].cells].forEach((th,i)=>{
            const key=Object.keys(cols)[i];
            th.replaceChildren(button(cols[key]+(key===state.sort?(state.desc?' ↓':' ↑'):''),()=>{
              state.desc=key===state.sort?!state.desc:key!=='cl';state.sort=key;clientPage=0;clients();
            },'pd-sort'));
          });
          box.append(t);list.replaceChildren(box);
          if(rows.length>20)list.append(pager(clientPage,rows.length,20,i=>{clientPage=i;clients();}));
        }
        search.type='search';search.placeholder='Filter client register';search.value=clientSearch;
        search.oninput=()=>{clientSearch=search.value;clientPage=0;clients();};
        heading.append(el('h3','Client performance register'),search,button('Export client register',()=>csv('clients',[...meta(),Object.values(cols),
          ...sorted().map(r=>[r.cl,r.total,r.active,r.deployed,pct(r.deployed,r.total),r.stale,r.alerts])])));
        register.append(heading,list);clients();
        for(const [key,label] of Object.entries({leaderboard:'Client leaderboard',agencies:'Agencies',stages:'Recruitment stages',deployments:'Deployment month',cr:'Status per CR'}))
          links.append(button(label,()=>staff.analysis(key,()=>dashboard(state))));
        links.append(staff.download('Export all projects · Excel',()=>({section:'projects',format:'xlsx',version:data.version}),()=>d.open));
        result.append(definitions,grid,charts,register,el('h3','All-time reports'),links);
      }
      function pager(index,total,size,change){
        const bar=div('pd-actions'),prev=button('Previous',()=>change(index-1)),next=button('Next',()=>change(index+1));
        prev.disabled=index===0;next.disabled=(index+1)*size>=total;bar.append(prev,el('small',(index+1)+' / '+Math.ceil(total/size)),next);return bar;
      }
      async function load(){
        returnToReport();paintScope();data=null;groupPage=clientPage=0;
        const ticket=++serial;result.replaceChildren();message.textContent='Preparing dashboard…';revision.textContent='';
        try{
          const p=await rpc({...spec(),options:!options});
          if(!d.open||ticket!==serial)return;
          data=p;if(!options){options=p.options||{};buildFilters();}
          revision.textContent='Revision '+p.version;
          message.textContent=scope()+' · Candidate totals use the selected period. Visa inventory, follow-ups and expiry alerts use all dates within the filters.';
          render();
        }catch{if(ticket===serial)message.textContent='Unable to load PROJECT D. Check your connection and refresh.';}
      }
      load();
    }
    function register(mode){
      const pairs=mode==='pairs',cases=mode==='cases';
      const {d,body}=frame(pairs?'Auto-link visas':cases?'Manage Cases (R-03)':'Manage Campaigns (R-04)');
      const fields=pairs?{client:'Client',passport:'Passport',name:'Candidate',fullName:'Visa holder',caseId:'Candidate ID',visaId:'Visa ID'}:
        cases?{client:'Client',country:'Country',name:'Name',position:'Position',stage:'Current stage',status:'Status',joiningDate:'Joining date',lastWorkingDate:'Last working date',delayDays:'Delay (days)',reason:'Reason',action:'Action taken',owner:'Responsible'}:
        {client:'Client',country:'Country',positions:'Positions',requiredQty:'Required quantity',campaignStatus:'Campaign status',visaStatus:'Visa status',numVisas:'Number of visas',campaignDate:'Campaign date',remarks:'Remarks'};
      const actions=div('pd-actions'),search=el('input'),line=el('p'),box=div('sr-scroll'),form=el('form');
      let seq=0,timer,version,busy=false;
      const selected=new Set();
      const submit=button('Link selected',()=>{
        if(selected.size&&confirm('Link '+selected.size+' reviewed candidate and visa pairs?'))save({pairs:[...selected]});
      },'primary');
      if(pairs)actions.append(el('p','Review unique passport matches within the same client. Only checked pairs will be linked.'),submit);
      else{
        search.type='search';search.placeholder='Search '+mode;
        search.oninput=()=>{seq++;clearTimeout(timer);timer=setTimeout(()=>load(),300);};
        actions.append(search);
        if(canEdit())actions.append(button(cases?'+ Add case':'+ Add campaign',()=>edit(),'primary'));
      }
      body.append(actions,line,box,form);
      function edit(item){
        form.replaceChildren();box.hidden=true;actions.hidden=true;line.textContent='';
        const inputs=new Map(),grid=div('sr-form');
        for(const [k,title] of Object.entries(fields)){
          const l=el('label',title),x=el('input');
          if(k.endsWith('Date'))x.type='date';
          if(['numVisas','requiredQty','delayDays'].includes(k)){x.type='number';x.min='0';x.max='99999999';}
          if(k==='client'){x.required=true;x.readOnly=!!item&&profile().role!=='admin';}
          x.value=item?.record[k]??'';inputs.set(k,{x,start:x.value});l.append(x);grid.append(l);
        }
        const ok=el('button','Save','primary');ok.type='submit';
        form.append(grid,ok,button('Cancel',()=>load()));
        form.onsubmit=e=>{
          e.preventDefault();const patch={},before={};
          for(const [key,{x,start}] of inputs)if(start!==x.value){
            patch[key]=x.type==='number'?Number(x.value):x.value.trim();before[key]=item?.record[key]??null;
          }
          if(!Object.keys(patch).length){line.textContent='No changes.';return;}
          save({patch,before,rowNo:item?.rowNo,id:item?.record.id,createdAt:item?.record.createdAt,client:item?.record.client});
        };
      }
      async function save(payload){
        if(busy||!canEdit())return;
        if(sync.pending()){line.textContent='Wait for queued saves to finish first.';return;}
        busy=true;actions.inert=form.inert=box.inert=true;line.textContent='Saving…';
        try{
          const result=await rpc({mode,version,...payload},true);
          if(!d.open)return;
          refresh();await load();line.prepend('Saved · Revision '+result.version+' · ');
        }catch{line.textContent='Could not confirm the save. Review the latest record before retrying.';}
        finally{busy=false;actions.inert=form.inert=box.inert=false;}
      }
      async function load(page=0){
        const n=++seq;
        form.replaceChildren();box.hidden=actions.hidden=false;box.replaceChildren();line.textContent='Loading…';selected.clear();submit.disabled=true;
        window.SafwatPages.release('project-details');
        try{
          const p=await rpc({mode,offset:page*25,search:search.value});
          if(!d.open||n!==seq)return;
          version=p.version;line.textContent=fmt(p.total)+(pairs?' unique matches':' records');
          if(!p.total)return;
          window.SafwatPages.range('project-details',p.total,box,load,search.value,25,page);
          box.append(table(p.rows,[pairs?'Select':'Action',...Object.values(fields)],item=>{
            const control=pairs?el('input'):canEdit()?button('Edit',()=>edit(item)):'—';
            if(pairs){
              control.type='checkbox';control.setAttribute('aria-label','Link '+item.caseId);
              control.onchange=()=>{if(control.checked)selected.add(item);else selected.delete(item);submit.disabled=!selected.size;};
            }
            return [control,...Object.keys(fields).map(k=>(item.record||item)[k])];
          }));
        }catch{line.textContent='Unable to open this report.';}
      }
      load();
    }
    function startVisa(item){
      if(!canEdit())return;
      const {d,body}=frame('Start Visa'),c=item.record,search=el('input'),box=div('sr-scroll'),line=el('p');
      let serial=0,timer;
      search.type='search';search.placeholder='Visa ID, document, category or nationality';
      body.append(el('h2',c.name||c.id),el('p',[c.client,c.nationality,c.position].filter(Boolean).join(' · ')),
        el('p','Select an unassigned visa for this client. Confirming will allocate the slot, link the records and set the stage to FOR MEDICAL APPOINTMENT.'),search,line,box);
      async function allocate(slot,version){
        if(sync.pending()){line.textContent='Finish pending saves first.';return;}
        if(!confirm('Allocate '+slot.visaId+' to '+(c.name||c.id)+' and move to FOR MEDICAL APPOINTMENT?'))return;
        box.inert=search.disabled=true;line.textContent='Allocating…';
        try{
          await rpc({mode:'allocate',version,pair:{...slot,client:c.client,caseId:c.id,caseRow:item.rowNo,
            caseCreated:c.createdAt,profileId:c.candidateProfileId,stage:c.stage}},true);
          d.close();refresh();
        }catch{line.textContent='Allocation could not be confirmed. Refresh the pipeline and check both records.';}
      }
      async function load(page=0){
        const ticket=++serial;
        box.replaceChildren();line.textContent='Checking available slots…';
        try{
          const p=await rpc({mode:'slots',caseId:c.id,caseRow:item.rowNo,search:search.value,offset:25*page});
          if(!d.open||ticket!==serial)return;
          line.textContent=fmt(p.total)+' eligible slots · Same client only';
          window.SafwatPages.range('project-details',p.total,box,load,search.value,25,page);
          box.append(table(p.rows,['ID','Document','Nationality','Category','Expiry','Status','Action'],r=>
            [r.visaId,r.document,r.nationality,r.category,r.expiry,r.status,button('Allocate & Start',()=>allocate(r,p.version),'primary')]));
        }catch{line.textContent='Could not load these slots.';}
      }
      search.oninput=()=>{serial++;box.replaceChildren();clearTimeout(timer);timer=setTimeout(()=>load(),300);};
      load();
    }
    return {dashboard,register,startVisa};
  };
})();
