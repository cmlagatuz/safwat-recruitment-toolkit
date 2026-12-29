(() => {
  'use strict';
  window.SafwatStaffTools=({el,button,backend,profile,who,canEdit,modal,editor,refresh,sync,valid})=>{
    async function rpc(spec){
      const actor=profile()?.uid,identity=who();
      if(!actor||!identity)throw Error('Session expired');
      const db=await backend.client();
      if(identity!==who())throw Error('Session changed');
      const {data,error}=await db.rpc('safwat_staff_tool',{spec:{...spec,actor}});
      if(error||identity!==who()||!data)throw Error('Action unavailable. Check your access and refresh the record.');
      return data;
    }
    function download(title,spec,current){
      const btn=button(title,()=>window.SafwatFiles.save(btn,spec(),current));
      return btn;
    }
    function administration(audit=false){
      const d=modal(),current=valid(d),list=el('div'),msg=el('p'),actions=el('div',null,'sr-tools');
      d.append(el('h2',audit?'Audit log':'Workspace backups'),actions,msg,list);
      if(profile()?.role!=='admin'||!canEdit()){msg.textContent='Requires an administrator with workspace-wide access.';return;}
      if(audit)actions.append(download('Excel',()=>({section:'audit',format:'xlsx'}),current));
      else{
        const save=button('Create snapshot now',async()=>{
          if(sync.pending()){sync.review();return;}
          save.disabled=true;msg.textContent='Saving a snapshot on the server…';
          try{await rpc({action:'snapshot'});if(current())await load();}
          catch(e){if(current())msg.textContent=e.message;}
          finally{save.disabled=false;}
        },'primary');
        actions.append(save,el('small','The five most recent distinct snapshots are kept. ZIP includes the referenced visa PDFs. JSON contains records and file references.'));
      }
      let seq=0;
      async function load(page=0){
        const n=++seq;
        list.replaceChildren();msg.textContent='Loading…';
        try{
          const p=await rpc({action:audit?'audit':'archives',offset:page*50});
          if(!current()||seq!==n)return;
          if(audit){
            msg.textContent=p.total+' events';
            window.SafwatPages.range('preview',p.total,list,load,'',50,page);
            for(const row of p.rows)list.append(el('p',[row.row,row.at,row.type,row.entity,row.revision&&'Revision '+row.revision].filter(Boolean).join(' · ')));
          }else{
            msg.textContent=p.length?'Choose a revision to download.':'No server snapshots yet.';
            for(const a of p){
              const row=el('section',null,'card'),line=el('div',null,'sr-tools');
              row.append(el('h3','Revision '+a.version+' · '+new Date(a.taken).toLocaleString('en-GB',{timeZone:'Asia/Riyadh'})+' Riyadh'),
                el('p',a.cases+' applicants · '+a.visas+' visas · '+a.events+' audit events · '+a.files+' PDFs'),line);
              for(const format of ['backup','json'])line.append(download(format==='backup'?'Complete ZIP':'Records JSON',()=>({format,id:a.id,version:a.version}),current));
              list.append(row);
            }
          }
        }catch(e){if(current())msg.textContent=e.message;}
      }
      load();
    }
    function record(item,head){
      const c=item.kind==='case'?item:editor.partner(item),v=item.kind==='visa'?item:editor.partner(item);
      if(c?.record.candidateProfileId)head.append(button('Process history',async()=>{
        const d=modal(),current=valid(d),msg=el('p','Loading…');
        d.append(el('h2','Process history'),msg);
        try{
          const p=await backend.candidateHistory(c.record.candidateProfileId);
          if(!current())return;
          msg.textContent=p.processes.length+' recruitment processes';
          for(const row of p.processes)d.append(el('p',[row.caseId,row.client,row.stage,row.position,row.visaId].filter(Boolean).join(' · ')));
        }catch{msg.textContent='Cannot retrieve process history.';}
      }));
      if(!canEdit())return;
      function pair(action,c,v){
        return {action,caseRow:c.rowNo,visaRow:v.rowNo,caseId:c.record.id,visaId:v.record.id,
          profileId:c.record.candidateProfileId,caseCreated:c.record.createdAt,visaCreated:v.record.createdAt,client:c.record.client};
      }
      async function submit(action,c,v,file){
        if(sync.pending()){sync.review();return;}
        const spec=pair(action,c,v);
        if(!confirm(({link:'Link',unlink:'Unlink',attach:'Attach PDF to'})[action]+' '+spec.caseId+' / '+spec.visaId+' · '+spec.client+'?'))return;
        const d=modal(),current=valid(d),msg=el('p','Saving…');d.append(msg);
        try{
          if(file){
            const bar=el('progress');bar.max=100;bar.value=0;d.append(bar);
            const upload=await backend.uploadVisaPdf(spec.visaId,file,pct=>{bar.value=pct;msg.textContent='Uploading '+pct+'%';});
            if(!current())return;
            Object.assign(spec,{path:upload.path,name:upload.originalName,previous:v.record.visaCopyStoragePath});
          }
          const p=await rpc(spec);
          if(!current())return;
          d.querySelector('progress')?.remove();msg.textContent='Saved · Revision '+p.version;refresh();
        }catch{msg.textContent='Could not confirm the change. Refresh and review the link, file and access before retrying.';}
      }
      if(c&&v){
        if(!v.record.visaCopyStoragePath)head.append(button('Unlink visa',()=>submit('unlink',c,v)));
        const file=el('input');file.type='file';file.accept='.pdf,application/pdf';file.hidden=true;
        file.onchange=()=>{if(file.files[0])submit('attach',c,v,file.files[0]);};
        head.append(file,button(v.record.visaCopyStoragePath?'Replace visa PDF':'Upload visa PDF',()=>file.click()));
      }else if(item.record.client){
        head.append(button(c?'Link visa':'Link candidate',()=>{
          const d=modal(),current=valid(d),query=el('input'),list=el('div'),msg=el('p');
          query.placeholder=c?'Visa number or ID':'Name or passport';
          d.append(el('h2','Link records · '+item.record.client),query,msg,list);
          let seq=0,timer;
          query.oninput=()=>{
            clearTimeout(timer);const n=++seq;
            list.replaceChildren();msg.textContent='';
            if(!query.value.trim())return;
            timer=setTimeout(async()=>{
              try{
                const p=await backend.reportPage({section:c?'visa':'pipeline',search:query.value.trim(),filters:{client:item.record.client},size:25});
                if(!current()||n!==seq)return;
                for(const i of p.rows)if(!i.linked&&i.record.client===item.record.client){
                  const r=i.record;
                  list.append(button([r.id,r.name||r.fullName,r.visaDocumentNumber,r.passport,r.statusVisa].filter(Boolean).join(' · '),()=>submit('link',c||i,v||i)));
                }
                msg.textContent=list.children.length+' unlinked matches in the first 25 results. Refine your search if needed.';
              }catch{msg.textContent='Search unavailable.';}
            },300);
          };
        }));
      }
    }
    function analysis(section,back){
      const labels={cr:'Visa status per CR',agencies:'Agencies',stages:'Recruitment stages',deployments:'Deployment month',leaderboard:'Client leaderboard'};
      const cols=section==='cr'?{cr:'CR number',sponsor:'Sponsor ID',used:'Used',unused:'Unused',allocated:'Allocated',expired:'Expired',cancelled:'Cancelled',total:'Total'}:
        {label:labels[section],total:'Applicants',deployed:'Deployed',arrived:'Arrival recorded',started:'Work started'};
      const d=modal(),current=valid(d),list=el('div',null,'sr-scroll'),query=el('input'),msg=el('p'),tools=el('div',null,'sr-tools');
      if(back)d.append(button('← Dashboard',back));
      query.placeholder='Search '+labels[section].toLowerCase();query.type='search';
      d.append(el('h2',labels[section]),query,tools,msg,list);
      let seq=0,timer;
      async function load(page=0){
        const n=++seq,spec={section,search:query.value.trim()},live=()=>current()&&n===seq;
        list.replaceChildren();tools.replaceChildren();msg.textContent='Loading…';
        try{
          const db=await backend.client();
          const {data:p,error}=await db.rpc('safwat_analysis_page',{spec:{...spec,offset:page*50}});
          if(!live())return;
          if(error||!p)throw Error();
          msg.textContent=p.total+' groups · Revision '+p.version;
          for(const format of ['xlsx','html'])tools.append(download(format==='xlsx'?'Export Excel':'HTML / Print',()=>({...spec,format,version:p.version}),live));
          const table=el('table',null,'ws-table sr-table'),head=table.createTHead().insertRow(),body=table.createTBody();
          for(const label of Object.values(cols))head.append(el('th',label));
          for(const row of p.rows){
            const tr=body.insertRow();
            for(const k of Object.keys(cols))tr.insertCell().textContent=row[k]??'—';
          }
          window.SafwatPages.range('preview',p.total,list,load,spec.search,50,page);
          list.append(table);
        }catch{if(live())msg.textContent='Could not load this report. Check access and retry.';}
      }
      query.oninput=()=>{seq++;clearTimeout(timer);timer=setTimeout(()=>load(),300);};load();
    }
    return {record,administration,download,analysis};
  };
})();
