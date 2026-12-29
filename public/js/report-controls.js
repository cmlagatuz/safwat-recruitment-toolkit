// Report-specific controls. Only the currently displayed page is editable in the sheet.
(() => {
  'use strict';
  window.SafwatReportControls=(v,{el,button,modal,editor,canEdit,profile,staff,sync,executiveReports,tools,downloads,card,head,visit,columns,fmt,details,show})=>{
    const {key,s,host,filters,metrics,box,bulk}=v,visa=key==='visa',kind=visa?'visa':'case',main=s.section===key;
    const div=cls=>el('div',null,cls),row=()=>div('sr-tools rc-row');
    const defs=columns[s.section],quick=row(),toolbar=row(),title=row(),nav=row(),picks=row();
    host.classList.add('rc-report','rc-'+key);
    head.firstElementChild.textContent=(visa?'R-01':'R-02')+' · Reports & Dashboards';
    head.lastElementChild.textContent=visa?'Visa inventory':'Recruitment Pipeline';
    head.append(el('p',visa?'Track visa blocks, assignments and upcoming expirations.':'Track candidates from selection through deployment. Select a name to open its record.'));
    const pick=(key,value)=>{
      if(value&&s.filters[key]!==value)s.filters[key]=value;else delete s.filters[key];
      s.page=0;visit(v.key);
    };
    if(visa){
      for(const [id,label] of [['UNUSED','Available slots'],['ALLOCATED','Allocated'],['USED','Used']]){
        const btn=button(label,()=>pick('statusVisa',id));btn.setAttribute('aria-pressed',String(s.filters.statusVisa===id));quick.append(btn);
      }
      for(const [id,label] of [['visa','All visa records'],['blocks','Visa Usage Per Block'],['expiry','Upcoming expirations']]){
        const b=button(label,()=>{s.section=id;s.page=0;visit(key);});b.setAttribute('aria-pressed',String(s.section===id));nav.append(b);
      }
      nav.append(button('Status per Commercial Registration',()=>staff.analysis('cr')));
      metrics.after(nav);
    }else{
      nav.append(button('CEO Dashboard',()=>executiveReports.dashboard()),button('Manage Cases (R-03)',()=>executiveReports.register('cases')),
        button('Manage Campaigns (R-04)',()=>executiveReports.register('campaigns')));
      if(canEdit())nav.append(button('Auto-link visas',()=>executiveReports.register('pairs')));
      host.prepend(nav);
    }
    if(canEdit())quick.append(button(visa?'+ Add Visa':'+ Add Candidate',()=>editor.open([{kind}]),'primary'));
    head.after(quick);
    if(main){
      const sort=filters.lastElementChild;
      sort.firstChild.textContent='Sort displayed rows';toolbar.append(sort);
    }
    const search=filters.firstElementChild;
    search.firstChild.textContent=visa?'Search':'Search (any field)';
    search.querySelector('input').placeholder=visa?'Name, passport or visa document':'Find a candidate…';filters.append(search);
    const menu=el('details',null,'rc-menu'),actions=div('rc-actions');
    menu.append(el('summary','More ▾'),actions);actions.append(tools,downloads);
    if(canEdit())actions.prepend(button(visa?'Import visas':'Import candidates',()=>editor.addMany(kind)));
    if(!visa)actions.append(button('Stage report',()=>staff.analysis('stages')));
    host.addEventListener('click',e=>{if(!menu.contains(e.target)||e.target.matches('button'))menu.open=false;});
    if(s.bucket)quick.append(tools.children[1]);
    const clear=tools.lastElementChild;quick.append(clear);
    const reflect=()=>{
      clear.hidden=!(s.search||s.bucket||Object.keys(s.filters).length);
      if(visa)for(const [i,status] of ['UNUSED','ALLOCATED','USED'].entries())
        quick.children[i].setAttribute('aria-pressed',String(s.filters.statusVisa===status));
    };
    filters.addEventListener('input',reflect);filters.addEventListener('change',reflect);reflect();
    title.append(el('h3',visa?{visa:'All visa records',blocks:'Visa Usage Per Block',expiry:'Upcoming expirations'}[s.section]:'All candidates'));
    if(main)title.append(button('View Data',sheet,'primary'));
    else title.append(v.excel);
    card.prepend(title,toolbar,picks);
    const check=(label,value,fn)=>{
      const wrap=el('label'),input=el('input');input.type='checkbox';input.checked=value;
      input.onchange=()=>fn(input.checked);wrap.append(input,label);return wrap;
    };
    const hidden=()=>s.hiddenCols?.[s.section]||[];
    function apply(){
      host.classList.toggle('rc-compact',!!s.compact);
      for(const cell of box.querySelectorAll('[data-field]'))cell.hidden=hidden().includes(cell.dataset.field);
    }
    function toggle(field,on){
      s.hiddenCols??={};
      s.hiddenCols[s.section]=[...new Set([...hidden().filter(x=>x!==field),...(on?[]:[field])])];apply();
      if(field==='passport')passport.querySelector('input').checked=on;
    }
    const passport=check('Show passport column',!hidden().includes('passport'),on=>toggle('passport',on));
    toolbar.prepend(check('Compact rows',!!s.compact,on=>{s.compact=on;apply();}));
    if(main)toolbar.firstChild.after(passport);
    if(!visa)toolbar.append(button('Stage board',()=>{
      if(!v.ready||!v.version)return;
      const d=modal(),board=div('rc-board');d.classList.add('rc-stages');
      d.append(el('h2','Stage board'),el('p','Cards show candidates on this page. Select a stage total to see all matching candidates, or select it again to clear it.'),board);
      for(const [stage,n] of Object.entries(v.result.totals||{}).sort((a,b)=>b[1]-a[1])){
        const b=button('',()=>pick('stage',stage));b.append(el('strong',fmt(n)),el('span',stage));
        const lane=div('rc-lane');
        b.setAttribute('aria-pressed',String(s.filters.stage===stage));lane.append(b);
        for(const item of v.rows.filter(x=>(x.record.stage??'Not recorded')===stage)){
          const r=item.record,link=button('',()=>show(item));
          link.append(el('strong',r.name||r.id),el('small',[r.position,r.client].filter(Boolean).join(' · ')));
          lane.append(link);
        }
        board.append(lane);
      }
      if(!board.children.length)board.append(el('p','No matching candidates.'));
    }));
    const copy=button('Copy page',async()=>{
      if(!v.ready||!box.querySelector('table'))return;
      const lines=[...box.querySelector('table').rows].map(tr=>[...tr.cells].filter(c=>c.dataset.field&&!c.hidden)
        .map(c=>c.innerText.replace(/[\t\r\n]+/g,' ').replace(/^(\s*[=+@-])/,"'$1")).join('\t'));
      try{await navigator.clipboard.writeText(lines.join('\n'));copy.textContent='Page copied';}
      catch{copy.textContent='Clipboard unavailable';}
      setTimeout(()=>copy.textContent='Copy page',2000);
    });
    actions.prepend(copy);
    const pane=div('rc-detail'),split=div('rc-split');
    box.before(split);split.append(box,pane);pane.hidden=true;
    let index=0;
    const toggleView=button('Copy view',()=>{s.copyMode=!s.copyMode;paint();});
    v.clearDetail=()=>{pane.replaceChildren();pane.hidden=true;split.classList.remove('rc-open');};
    function paint(){
      v.clearDetail();
      if(!main)return;
      toggleView.textContent=s.copyMode?'Full table':'Copy view';
      toggleView.setAttribute('aria-pressed',String(!!s.copyMode));
      if(!s.copyMode||!v.rows?.length)return;
      if(index>=v.rows.length)index=0;
      const list=div('rc-list'),content=div('rc-content'),item=v.rows[index];
      split.classList.add('rc-open');pane.hidden=false;pane.append(list,content);
      for(const [i,r] of v.rows.entries()){
        const record=r.record,b=button('',()=>{const y=list.scrollTop;index=i;paint();pane.firstChild.scrollTop=y;});
        b.append(el('strong',record.name||record.fullName||record.id),el('small',record.client||record.visaDocumentNumber));
        b.setAttribute('aria-pressed',String(i===index));list.append(b);
      }
      const copyRecord=button('Copy details',async()=>{
        const text=[...content.querySelectorAll('dl>div')].map(node=>[node.firstChild.textContent,node.lastChild.textContent].join(' — ')).join('\n');
        try{await navigator.clipboard.writeText(text);copyRecord.textContent='Copied';}catch{copyRecord.textContent='Select text to copy';}
      });
      details(item,content);content.firstChild.append(copyRecord);
    }
    if(main)toolbar.append(toggleView);
    toolbar.append(button('Columns',()=>{
      const d=modal(),list=div('rc-board');d.append(el('h2','Visible columns'),list);
      for(const [key,label] of defs.slice(1))list.append(check(label,!hidden().includes(key),on=>toggle(key,on)));
    }),menu);
    if(bulk){
      picks.hidden=true;picks.append(bulk);
      if(profile()?.role==='admin')picks.append(button('Change Client (selected)',()=>{
        if(!v.selected.size)return;
        bulk.click();
        const input=document.querySelector('.sr-editor[open] [name=client]');
        input?.closest('label').querySelector('input[type=checkbox]')?.click();input?.focus();input?.select();
      }));
      picks.append(button('Deselect',()=>{const t=box.querySelector('thead input');v.selected.clear();if(t){t.checked=false;t.onchange();}picks.hidden=true;}));
      v.selection=n=>picks.hidden=!n;
    }
    v.decorate=(table,interactive)=>{
      const start=bulk?1:0;
      for(const tr of table.rows){
        if(interactive)tr.append(tr.cells[start]);
        defs.forEach(([field],i)=>tr.cells[start+i].dataset.field=field);
      }
      apply();paint();
    };
    v.summary=p=>{
      const t=p.totals||{},c=p.categories||{};
      const values=visa?[['Used',t.USED],['Unused (available)',t.UNUSED],['Allocated',t.ALLOCATED],['Expired',t.EXPIRED],
        ['Cancelled',t.CANCELLED],['Expiring ≤ 90 days',p.expiring]]:[['Total candidates',p.total],['Active / In Progress',c.Active],
        ['Deployed / Visa Issued',c.Deployed],['On Hold',c.Hold],['Cancelled / Withdrawn / Rejected',c.Cancelled],['Exited (Post-Deployment)',c.Exited],['Needs Review',c.Review]];
      for(const [label,n] of values){
        const tile=div('rc-stat');tile.append(el('strong',fmt(n)),el('span',label));metrics.append(tile);
      }
    };
    function sheet(){
      if(!v.ready||!v.version)return;
      const d=modal(),top=row(),scroll=div('sr-scroll'),table=el('table',null,'sr-table'),note=el('p'),rows=[],editable=canEdit();
      const close=d.firstChild,keys=Object.keys(editor.fields[kind]),originalRows=v.rows;
      d.classList.add('rc-sheet');
      const header=table.createTHead().insertRow(),body=table.createTBody();
      header.append(el('th','ID'));for(const text of Object.values(editor.fields[kind]))header.append(el('th',text));
      function append(item){
        const tr=body.insertRow(),fields=[];
        tr.insertCell().textContent=item.record?.id||'New';
        for(const k of keys){
          const input=el(k==='notes'?'textarea':'input'),cell=tr.insertCell();
          input.autocomplete='off';input.name=k;input.setAttribute('aria-label',editor.fields[kind][k]);
          input.readOnly=!editable||!!item.record&&k==='client';
          input.value=item.record?.[k]??'';input.defaultValue=input.value;
          if(editor.choices[k]||k==='stage')input.setAttribute('list','rc-'+k);
          cell.append(input);fields.push(input);
        }
        rows.push({item,fields});return fields[0];
      }
      for(const [key,values] of Object.entries({...editor.choices,stage:v.options.stage||[]})){
        const list=el('datalist');list.id='rc-'+key;
        for(const value of values)list.append(new Option(value,value));d.append(list);
      }
      for(const item of originalRows)append(item);
      const dirty=()=>rows.some(r=>r.fields.some(f=>f.defaultValue!==f.value));
      const discard=()=>!dirty()||confirm('Discard unsaved spreadsheet edits?');
      close.onclick=()=>{if(discard())d.close();};d.oncancel=e=>{if(!discard())e.preventDefault();};
      top.append(el('h3',(visa?'Visa':'Candidate')+' data · Page '+(s.page+1)),button('Export Report',()=>v.excel.click()));
      if(editable)top.append(button('+ Row',()=>{if(rows.length<100)append({kind}).focus();else note.textContent='Save up to 100 rows at once.';}),
        button('Clear',()=>{if(discard()){body.replaceChildren();rows.length=0;for(const item of originalRows)append(item);}}),
        button('Save',save,'primary'));
      top.append(close);scroll.append(table);
      note.textContent=editable?'Edit this page or paste cells from Excel. Use YYYY-MM-DD for dates. Change existing clients from the record editor. Clear resets unsaved changes.':'Read-only · Current page';
      d.append(top,note,scroll);
      table.onpaste=e=>{
        const text=e.clipboardData.getData('text/plain').replace(/\r/g,'').replace(/\n$/,'');
        if(!editable||!/[\t\n]/.test(text)||!e.target.name)return;
        e.preventDefault();
        const start=e.target.closest('tr').sectionRowIndex,col=keys.indexOf(e.target.name),updates=[];
        for(const [i,line] of text.split('\n').entries()){
          for(const [j,value] of line.split('\t').entries()){
            const f=rows[start+i]?.fields[col+j];
            if(!f||f.readOnly&&f.value!==value){note.textContent='Paste would exceed this page or change a locked field. No cells pasted.';return;}
            if(!f.readOnly)updates.push([f,value]);
          }
        }
        for(const [f,value] of updates)f.value=value;
      };
      function save(){
        try{
          const changes=[];
          for(const [i,{item,fields}] of rows.entries()){
            const patch={};
            for(const f of fields){
              if(f.readOnly||f.defaultValue===f.value)continue;
              const k=f.name,value=f.value.trim();
              if(editor.isDate(k)&&value&&(!/^\d{4}-\d\d-\d\d$/.test(value)||!Number.isFinite(Date.parse(value))||new Date(value).toISOString().slice(0,10)!==value))throw Error('Check date on row '+(i+1));
              if(editor.salary(k)&&(!Number.isFinite(+value)||+value<0))throw Error('Check amount on row '+(i+1));
              if(editor.choices[k]&&value&&!editor.choices[k].includes(value))throw Error('Check '+editor.fields[kind][k]+' on row '+(i+1));
              patch[k]=editor.salary(k)?Number(value):['passport','nationality','position','visaCategory'].includes(k)?value.toUpperCase():value;
            }
            if(!Object.keys(patch).length)continue;
            if(!item.record){
              if(!patch.client||!(visa?patch.visaDocumentNumber:patch.name))throw Error('Enter a client and '+(visa?'document number':'candidate name')+' on row '+(i+1));
              if(visa)patch.statusVisa||='UNUSED';else{patch.stage||='PENDING OFFER LETTER';patch.recruitmentType||='OVERSEAS_SOURCED';}
            }
            const next={...item.record,...patch};
            if(visa&&next.statusVisa==='USED'&&(!next.fullName||!next.passport))throw Error('Used visas require a name and passport on row '+(i+1));
            changes.push(editor.change(item,patch));
          }
          if(!changes.length)throw Error('No changes to save.');
          sync.enqueue(changes);d.close();
        }catch(err){note.textContent=err.message;}
      }
    }
  };
})();
