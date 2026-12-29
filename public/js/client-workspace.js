(() => {
  'use strict';
  window.SafwatClientWorkspace=(v,{el,button,backend,canEdit,editor,fields,change,projectRoute,modal,sync,tools,visit})=>{
    const {host,box,filters,s,status}=v, project=s.project;
    const div=cls=>el('div',null,cls);
    const head=div('panel-head'),portal=div('ct-portal'),crumbs=div('ct-breadcrumbs'),body=div('ct-view');
    head.append(el('div','R-05 · Reports & intelligence','eyebrow'),el('h2','Client Status Center'),
      el('p','Prepare client-by-client recruitment and visa updates from existing Safwat records. Internal access only. External live sharing is not enabled.','ws-note'));
    const back=()=>projectRoute('');
    crumbs.append(button('Projects',back,'ct-crumb'));
    if(project)crumbs.append(el('span','/','ct-sep'),button(project,()=>projectRoute(project),'ct-crumb'));
    host.append(head,portal);portal.append(crumbs,body);
    const card=div('card '+(project?'cs-report':'cs-picker'));
    if(!project)body.append(el('p','Choose a client card to open its applicant tracking table.','ct-page-message'));
    body.append(card);
    if(s.ordinal!=null){card.append(tools,status,box);return;}
    const search=el('input');search.type='search';search.autocomplete='off';search.value=s.search;
    search.oninput=()=>{s.search=search.value;change(v,300);};
    function label(parent,title,input){
      const l=el('label',title);l.append(input);parent.append(l);
    }
    if(!project){
      const top=div('cs-titleline'),title=div();
      title.append(el('h3','Client / project directory'),el('p','Organized by the Client field. Select a project to view its applicants.','cs-muted'));
      top.append(title,button('Refresh from database',()=>visit(v.key,true),'primary'));
      search.placeholder='Search clients…';label(filters,'Find client',search);
      box.classList.add('sr-directory');
      card.append(top,filters,status,box,tools);
      v.onPage=p=>{status.textContent=p.total+' clients found. Select one for its report.';};
      return;
    }
    const blue=div('ct-bluehead'),badge=el('span',null,'ct-project-tag'),intro=div('ct-project-intro'),title=div(),count=el('p');
    blue.append(el('span','✈︎','ct-airplane'),el('strong','Applicants'),badge);
    title.append(el('h3',project),count);
    intro.append(button('← Projects',back,'ct-back'),title,el('span','Internal staff view · Live records','ct-internal'));
    if(canEdit())intro.append(button('Add Applicant',()=>editor.open([{kind:'case',preset:project}]),'primary'),
      button('Batch Add Applicants',()=>editor.addMany('case',project),'primary'));
    card.append(blue,intro);
    const clients=el('select'),clientLine=div('ct-table-controls');
    clients.add(new Option(project,project));clients.onchange=()=>projectRoute(clients.value);
    label(clientLine,'Selected client',clients);
    backend.reportPage({section:'home'}).then(p=>{
      if(host.isConnected)for(const {cl} of p.clients)if(cl!==project)clients.add(new Option(cl,cl));
    }).catch(()=>{clients.disabled=true;});
    card.append(clientLine,el('p','Viewing '+project+' only. Use the tracker below for individual documentation.','cs-status'),
      el('p','Only recorded information is shown. A completed recruitment stage does not establish completion of unrelated formalities.','ct-information'));
    if(canEdit()){
      const row=div('sr-tools sr-action-line');
      row.append(button('Bulk Edit by Passport',()=>batch(false),'primary'),button('Quick Edit / Excel Update',()=>batch(true)),
        el('small','Paste an Excel list of passports and apply shared changes.'));
      card.append(row);
    }
    search.placeholder='Name, UID, stage, agency…';
    filters.classList.add('ct-table-controls');
    label(filters,'Search applicants',search);
    const stage=el('select');stage.add(new Option('All stages',''));v.selects.set('stage',stage);
    stage.onchange=()=>{if(stage.value)s.filters.stage=stage.value;else delete s.filters.stage;change(v);};
    label(filters,'Recruitment stage',stage);
    const extra=div('sr-criteria'),pass=el('textarea'),rules=div(),actions=div('sr-tools');
    pass.placeholder='Enter or paste passport numbers';pass.rows=3;pass.value=s.passports||'';
    pass.oninput=()=>{s.passports=pass.value;change(v,300);};
    label(extra,'Search passport numbers',pass);
    extra.append(el('small','Exact match. Separate multiple numbers with spaces, commas or new lines.'),el('h4','Filter criteria'),rules,actions);
    const choices=fields.tracker.slice(1);
    function add(field='',value=''){
      const line=div('sr-rule'),key=el('select'),val=el('select');
      key.setAttribute('aria-label','Choose a field');val.setAttribute('aria-label','Set value');
      key.add(new Option('Choose a field',''));
      for(const [id,label] of choices)key.add(new Option(label,id));
      key.value=field;
      function fill(){
        val.replaceChildren(new Option('Set value',''));
        for(const x of new Set([...(v.options?.[field]||[]),value].filter(Boolean)))val.add(new Option(x,x));
        val.disabled=!field;val.value=value;
      }
      key.onchange=()=>{
        if(key.value&&[...rules.children].some(r=>r!==line&&r.firstChild.value===key.value)){key.value=field;return;}
        if(value){delete s.filters[field];change(v);}
        field=key.value;value='';fill();
      };
      val.onchange=()=>{value=val.value;if(value)s.filters[field]=value;else delete s.filters[field];change(v);};
      line.append(key,val,button('Remove',()=>{
        if(value){delete s.filters[field];change(v);}
        line.remove();if(!rules.children.length)add();
      }));
      rules.append(line);fill();
    }
    actions.append(button('+ Add another field',()=>add()),button('Clear filters',()=>{
      Object.assign(s,{filters:{},search:'',passports:'',page:0,sort:''});visit(v.key);
    }));
    v.onPage=p=>{
      badge.textContent=(p.count??p.total)+' applicants';count.textContent=badge.textContent+' · Open a View link for individual documentation.';
      if(!rules.children.length){
        for(const [field] of choices)if(s.filters[field])add(field,s.filters[field]);
        if(!rules.children.length)add();
      }
    };
    box.classList.add('ct-table-scroll');
    card.append(filters,extra,el('p','Recorded names, passport numbers, medical dates and visa details are visible to authorized staff. Share downloaded trackers only with approved recipients.','ct-privacy'),
      status,box,tools);

    function batch(quick){
      const d=modal(),input=el('textarea'),msg=el('p'),target=el('select'),review=div('sr-tools');
      input.rows=8;input.style.width='100%';
      d.append(el('h2',quick?'Quick Edit / Excel Update':'Bulk Edit by Passport'),el('h3',project));
      if(quick){
        target.setAttribute('aria-label','Column to update');
        for(const [id,label] of editor.quickFields)target.add(new Option(label,id));
        d.append(el('p','Choose the column to update. Paste two columns from Excel, passport number and new value, without headers. Use YYYY-MM-DD for dates.'),target);
      }else d.append(el('p','Paste up to 100 passport numbers. Each passport must match one applicant in this project.'));
      input.placeholder=quick?'Passport number\tNew value':'Passport numbers';
      const normalize=x=>x.replace(/\s/g,'').toUpperCase();
      let seq=0;
      input.oninput=target.onchange=()=>{seq++;review.replaceChildren();msg.textContent='';};
      d.append(input,button('Review matches',async()=>{
        const n=++seq,field=target.value;
        review.replaceChildren();msg.textContent='Checking this project…';
        try{
          const rows=quick?input.value.trimEnd().split(/\r?\n/).map(x=>x.split('\t').map(a=>a.trim())):
            input.value.trim().split(/[\s,;|]+/).map(x=>[x]);
          const wanted=new Map(rows.map(([id,value])=>[normalize(id),value]));
          if(rows.length>100||wanted.size!==rows.length||wanted.has('')||quick&&rows.some(r=>r.length!==2||!r[1]))throw Error('Check for blanks, duplicate passports or more than 100 rows.');
          const items=[];let version;
          do{
            const p=await backend.reportPage({section:'tracker',project,passports:[...wanted.keys()].join(' '),size:50,offset:items.length});
            if(!d.open||seq!==n)return;
            if(p.total!==rows.length||!p.rows.length||version!=null&&version!==p.version)throw Error('Check unmatched or duplicate passports, then retry.');
            version=p.version;items.push(...p.rows);
          }while(items.length<rows.length);
          const ids=new Set(items.map(i=>normalize(i.record.passport)));
          if(ids.size!==wanted.size||[...ids].some(id=>!wanted.has(id)))throw Error('Check unmatched or duplicate passports.');
          items.forEach(i=>sync.overlay(i));
          if(!quick){editor.open(items);return;}
          const patches=[];
          for(const i of items){
            const value=wanted.get(normalize(i.record.passport)),old=i.record[field];
            if(value===old)continue;
            if(editor.isDate(field)&&!/^\d{4}-\d{2}-\d{2}$/.test(value))throw Error('Use YYYY-MM-DD for dates.');
            patches.push(editor.change(i,{[field]:value}));
          }
          msg.textContent=patches.length+' changes to '+target.selectedOptions[0].textContent;
          if(patches.length)review.append(button('Save changes',()=>{
            try{sync.enqueue(patches);d.close();}catch(err){msg.textContent=err.message;}
          },'primary'));
          for(const p of patches)review.append(el('p',p.id+' · '+(p.before[field]||'—')+' → '+p.patch[field]));
        }catch(e){if(seq===n)msg.textContent=e.message;}
      }),msg,review);
    }
  };
})();
