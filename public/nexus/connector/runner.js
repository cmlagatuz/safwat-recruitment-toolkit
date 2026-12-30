/* Local, serial CRM UI automation. Never reads session cookies or constructs signed document URLs. */
(function(){
  'use strict';
  const core=SafwatNexus,$=id=>document.getElementById(id);
  const pause=ms=>new Promise(r=>setTimeout(r,ms));
  const port=chrome.runtime.connect({name:'nexus-dashboard'});
  let rows=[],cells=[],cancelled=false,running=false,connected=true,invalidated=false,owned=new Set(),pending=null;
  const keep=setInterval(()=>{if(connected)try{port.postMessage({type:'keepalive'});}catch{stop();}},10000);
  function stop(){if(cancelled)return;cancelled=true;$('stop').disabled=true;$('start').disabled=true;if(!running){if(!invalidated)rows.forEach((_,i)=>status(i,'cancelled','Not attempted'));$('state').textContent='Cancelled. No further documents will be requested.';send({type:'done'});clearInterval(keep);}}
  function send(msg){if(connected)try{port.postMessage(msg);}catch{stop();}}
  function status(i,state,reason=''){
    if(cells[i])cells[i].textContent=state[0].toUpperCase()+state.slice(1)+(reason?' — '+reason:'');
    send({type:'progress',index:i,state,reason});
  }
  function fill(newRows){
    rows=core.validate(newRows);cells=[];$('rows').replaceChildren();
    for(const row of rows){const tr=document.createElement('tr');for(const text of [row.ref,row.name,core.statusName(row.status),'Queued']){const td=document.createElement('td');td.textContent=text;tr.append(td);}cells.push(tr.lastChild);$('rows').append(tr);}
    $('summary').textContent=rows.length+' explicitly selected offer(s). Confirm the queue before exporting.';
    $('progress').max=rows.length;$('progress').value=0;$('start').disabled=false;$('stop').disabled=false;
  }
  port.onMessage.addListener(msg=>{
    if(msg?.type==='job'&&!rows.length){try{fill(msg.rows);}catch{$('summary').textContent='Invalid job. Return to Workspace.';}}
    if(msg?.type==='cancel'||msg?.type==='expired'||msg?.type==='invalidate'){if(msg.type!=='cancel'){invalidated=true;$('rows').replaceChildren();cells=[];if(!running)rows=[];}stop();$('summary').textContent='Workspace job is no longer active. Return to PROJECT NEXUS to start a new batch.';}
  });
  port.onDisconnect.addListener(()=>{connected=false;invalidated=true;$('rows').replaceChildren();cells=[];if(!running)rows=[];stop();clearInterval(keep);});
  $('stop').onclick=stop;
  function check(){if(cancelled||!connected)throw Error('Batch cancelled.');}
  async function until(fn,ms,reason){const end=Date.now()+ms;while(Date.now()<end){check();const result=await fn();if(result)return result;await pause(350);}throw Error(reason);}
  async function closeTab(id){if(owned.delete(id))await chrome.tabs.remove(id).catch(()=>{});}
  async function execute(tabId,func,args=[]){
    return chrome.scripting.executeScript({target:{tabId},func,args});
  }
  async function openOffer(row,index){
    status(index,'opening');
    check();
    const tab=await chrome.tabs.create({url:core.recordUrl(row),active:false});owned.add(tab.id);
    await until(async()=>{
      const t=await chrome.tabs.get(tab.id);
      if(t.status!=='complete')return false;
      try {
        const u=new URL(t.url||'');
        if(u.origin!=='https://dev.excp.sa:5555'||u.pathname.toLowerCase()!=='/safwat/main.aspx')return false;
        if((u.searchParams.get('id')||'').replace(/[{}]/g,'').toLowerCase()!==row.id)return false;
        // Title matches the exact number, not a substring or another entity.
        if(!new RegExp('^Job Offer:\\s*'+row.ref+'\\s*$','i').test(t.title||''))return false;
        const result=await execute(tab.id,(expected)=>{
          const a=document.getElementById('new_joboffer|NoRelationship|Form|printx.Form.new_joboffer.MainTab.Management.printx');
          const frame=document.getElementById('contentIFrame0');
          const field=frame?.contentDocument?.getElementById('new_englishname_i');
          const norm=v=>String(v||'').normalize('NFC').trim().replace(/\s+/g,' ').toLowerCase();
          return !!(a&&a.getClientRects().length&&a.querySelector('a')&&field&&norm(field.value)===norm(expected));
        },[row.name]);
        return result.some(x=>x.result===true);
      }catch{return false;}
    },35000,'CRM record, exact offer number or candidate name could not be verified. Check CRM sign-in and permissions.');
    return tab.id;
  }
  async function launchPrint(recordId,row,index){
    status(index,'printing');
    const candidates=new Set();
    const nav=e=>{if(e.sourceTabId===recordId){candidates.add(e.tabId);owned.add(e.tabId);}};
    const created=t=>{if(t.openerTabId===recordId){candidates.add(t.id);owned.add(t.id);}};
    chrome.webNavigation.onCreatedNavigationTarget.addListener(nav);chrome.tabs.onCreated.addListener(created);
    try{
      check();
      const result=await execute(recordId,()=>{const a=document.getElementById('new_joboffer|NoRelationship|Form|printx.Form.new_joboffer.MainTab.Management.printx')?.querySelector('a');if(!a||!a.getClientRects().length)return false;a.click();return true;});
      if(!result.some(x=>x.result===true))throw Error('Print Templates control is unavailable.');
      return await until(async()=>{
        if(candidates.size>1)throw Error('Multiple CRM print windows opened. Export stopped to avoid a mismatch.');
        for(const id of candidates){
          try{
            const t=await chrome.tabs.get(id),url=core.popupUrl(t.url||'',row);
            if(!url||t.status!=='complete')continue;
            const result=await execute(id,()=>{const s=document.getElementById('MainContent_ddlSysDocs'),w=document.getElementById('MainContent_chkWord'),b=document.getElementById('MainContent_btnDownload');return !!(s&&[...s.options].filter(o=>o.text.trim()==='Job Offer Template').length===1&&w&&b&&!b.disabled&&b.getClientRects().length);});
            if(result.some(x=>x.result===true))return {id,url};
          }catch{}
        }
        return false;
      },30000,'Fresh System Documents popup was not verified. Check CRM permissions and allow CRM pop-ups if blocked.');
    }finally{chrome.webNavigation.onCreatedNavigationTarget.removeListener(nav);chrome.tabs.onCreated.removeListener(created);}
  }
  // Keep template selection separate from submission: ASP.NET controls may
  // perform a postback and replace the page/form upon change.
  async function preparePrint(popup,row,index){
    status(index,'printing','Selecting Job Offer Template');
    let stable=null,checks=0;
    return await until(async()=>{
      const t=await chrome.tabs.get(popup.id),url=core.popupUrl(t.url||'',row);
      if(!url||t.status!=='complete'){stable=null;checks=0;return false;}
      let result;
      try{result=await execute(popup.id,()=>{
        const s=document.getElementById('MainContent_ddlSysDocs'),w=document.getElementById('MainContent_chkWord'),b=document.getElementById('MainContent_btnDownload');
        if(!s||!w||!b||b.disabled||!b.getClientRects().length)return 'waiting';
        const options=[...s.options].filter(o=>o.text.trim()==='Job Offer Template');
        if(options.length!==1)return 'waiting';
        if(s.value!==options[0].value){s.value=options[0].value;s.dispatchEvent(new Event('change',{bubbles:true}));return 'changed';}
        if(w.checked){w.click();return 'changed';}
        return s.selectedOptions[0]?.text.trim()==='Job Offer Template'?'ready':'waiting';
      });}catch{stable=null;checks=0;return false;}
      if(!result.some(x=>x.result==='ready')){stable=null;checks=0;return false;}
      if(stable!==url){stable=url;checks=0;}
      if(++checks>=3)return {id:popup.id,url};
      return false;
    },25000,'Job Offer Template did not become ready after selection. Check the CRM print window.');
  }
  // A native download must carry the exact verified signed document page in
  // browser metadata. Never assign unrelated downloads based on time/host.
  function registerNative(item){
    const p=pending;
    if(!p||cancelled||!(core.downloadMatches(item,p.url)||(p.viewer&&core.downloadMatches(item,p.viewer))))return false;
    if(p.id!==null&&p.id!==item.id){p.ambiguous=true;return false;}
    p.id=item.id;return true;
  }
  chrome.downloads.onCreated.addListener(item=>{registerNative(item);});
  chrome.downloads.onDeterminingFilename.addListener((item,suggest)=>{
    if(!registerNative(item)){suggest();return;}
    suggest({filename:pending.path,conflictAction:'uniquify'});
  });
  function verifyFile(d,row){
    const path=(d.filename||'').replace(/\\/g,'/'),name=path.split('/').pop(),expected=core.filename(row);
    const stem=expected.slice(0,-4),suffix=name.slice(stem.length);
    if(!d.exists||!path.includes('/PROJECT NEXUS/')||!(name===expected||(name.startsWith(stem)&&/^ \([0-9]+\)\.pdf$/i.test(suffix))))throw Error('Download completed without the expected PDF filename; review Downloads.');
    return d;
  }
  async function waitDownload(attempt,row){
    return await until(async()=>{
      if(attempt.ambiguous)throw Error('Multiple matching downloads; batch stopped.');
      if(attempt.id===null)return false;
      const [d]=await chrome.downloads.search({id:attempt.id});
      if(d?.state==='interrupted')throw Error('Edge interrupted the PDF download. Review Downloads before retrying.');
      if(d?.state==='complete')return verifyFile(d,row);
      return false;
    },90000,'Edge did not finish the verified PDF download. Check Downloads or any Save As prompt before retrying.');
  }
  async function download(popup,row,index){
    popup=await preparePrint(popup,row,index);
    status(index,'downloading','Generating official PDF viewer');
    const attempt={id:null,ambiguous:false,url:popup.url,viewer:null,path:'PROJECT NEXUS/'+core.filename(row)};
    pending=attempt;
    const targets=new Set();let sourceUncertain=false,blobUrl=null;
    function recordViewer(id,raw){
      if(id!==popup.id){targets.add(id);owned.add(id);}
      const url=core.viewerUrl(raw||'');
      if(url){if(attempt.viewer&&attempt.viewer!==url)sourceUncertain=true;else attempt.viewer=url;}
    }
    // Install both listeners before the click. Only windows opened directly by
    // the verified System Documents popup are eligible, never unrelated tabs.
    const nav=e=>{if(e.sourceTabId===popup.id)recordViewer(e.tabId,e.url);};
    const created=t=>{if(t.openerTabId===popup.id)recordViewer(t.id,t.pendingUrl||t.url);};
    const updated=(id,change,t)=>{if(id===popup.id||targets.has(id)){const url=core.viewerUrl(change.url||t.url||'');if(url)recordViewer(id,url);}};
    chrome.webNavigation.onCreatedNavigationTarget.addListener(nav);chrome.tabs.onCreated.addListener(created);chrome.tabs.onUpdated.addListener(updated);
    try{
      check();
      const frames=await execute(popup.id,expected=>{
        const s=document.getElementById('MainContent_ddlSysDocs'),w=document.getElementById('MainContent_chkWord'),b=document.getElementById('MainContent_btnDownload');
        if(location.href!==expected||!s||!w||!b||b.disabled||!b.getClientRects().length||w.checked||s.selectedOptions[0]?.text.trim()!=='Job Offer Template')return false;
        // Let the CRM's own postback/JavaScript create its official PDF viewer.
        b.click();return true;
      },[popup.url]);
      if(!frames.some(x=>x.result===true))throw Error('PDF template download control could not be verified.');
      const result=await until(async()=>{
        if(sourceUncertain||targets.size>1||attempt.ambiguous)throw Error('Multiple CRM PDF targets appeared; batch stopped to avoid a mismatch.');
        const ids=[popup.id,...targets];
        for(const id of ids){
          try{const t=await chrome.tabs.get(id),url=core.viewerUrl(t.url||'');if(url)recordViewer(id,url);}catch{/* The CRM may close its print popup after opening the viewer. */}
        }
        if(sourceUncertain||targets.size>1||attempt.ambiguous)throw Error('Multiple CRM PDF targets appeared; batch stopped to avoid a mismatch.');
        if(attempt.id!==null)return 'native';
        if(attempt.viewer)return 'viewer';
        return false;
      },90000,'CRM did not open a verified PDF viewer or download. Check Print Templates and browser pop-ups.');
      if(result==='viewer'){
        status(index,'downloading','PDF viewer opened; verifying original PDF');
        const blob=await SafwatNexusViewer(attempt.viewer);check();
        if(sourceUncertain||targets.size>1||attempt.ambiguous)throw Error('Multiple CRM PDF targets appeared; batch stopped to avoid a mismatch.');
        // A native download might have started while the viewer was loading.
        // Do not create a duplicate. The existing exact download wins.
        if(attempt.id===null){
          pending=null;
          blobUrl=URL.createObjectURL(blob);
          status(index,'downloading','Saving verified PDF to Downloads');
          attempt.id=await chrome.downloads.download({url:blobUrl,filename:attempt.path,conflictAction:'uniquify',saveAs:false});
        }
      }else status(index,'downloading','Waiting for browser PDF download');
      return await waitDownload(attempt,row);
    }finally{
      pending=null;chrome.webNavigation.onCreatedNavigationTarget.removeListener(nav);chrome.tabs.onCreated.removeListener(created);chrome.tabs.onUpdated.removeListener(updated);if(blobUrl)URL.revokeObjectURL(blobUrl);
    }
  }
  $('start').onclick=async()=>{
    if(running||cancelled||!rows.length||!connected)return;
    running=true;$('start').disabled=true;$('stop').disabled=false;
    let completed=0,i=0;
    try{
      for(;i<rows.length;i++){
        check();const row=rows[i];let recordId,popup;
        $('state').textContent='Exporting '+(i+1)+' of '+rows.length+' — '+row.ref;
        try{
          recordId=await openOffer(row,i);popup=await launchPrint(recordId,row,i);
          await download(popup,row,i);
          status(i,'completed');completed++;$('progress').value=completed;
        }finally{for(const id of [...owned])await closeTab(id);}
        if(i+1<rows.length)await pause(600);
      }
      $('state').textContent=completed+' of '+rows.length+' PDF downloads confirmed in the browser Downloads folder.';
    }catch(error){
      const reason=String(error.message||'Unexpected browser error.').replace(/https?:\/\/[^\s]+/gi,'[CRM URL]').slice(0,160);
      if(i<rows.length){status(i,cancelled?'cancelled':'failed',reason);for(let j=i+1;j<rows.length;j++)status(j,'cancelled','Not attempted');}
      $('state').textContent=completed+' of '+rows.length+' confirmed. '+reason+' No remaining records were opened.';
    }finally{
      for(const id of [...owned])await closeTab(id);
      running=false;$('stop').disabled=true;send({type:'done'});clearInterval(keep);rows=[];cells=[];$('rows').replaceChildren();$('summary').textContent='Batch finished. Review individual results in PROJECT NEXUS in the Workspace.';
      // The signed-in Workspace retains per-row results; release candidate data here.
    }
  };
  addEventListener('pagehide',()=>{stop();clearInterval(keep);for(const id of owned)chrome.tabs.remove(id).catch(()=>{});});
})();
