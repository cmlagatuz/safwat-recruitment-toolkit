/* Serial batch pilot, with explicit user designation of an already open idle
   CRM tab. Do not create/activate tabs, tamper with authentication, or derive
   signatures. Restore the starting URL only if the pilot still owns the tab. */
const SafwatNexusTabRunner=(()=>{
  'use strict';
  const delay=ms=>new Promise(r=>setTimeout(r,ms));
  // Chrome can leave an injection promise pending indefinitely when an idle
  // CRM renderer stalls. A late result must never authorize a download.
  function transient(message){const e=Error(message);e.retryable=true;return e;}
  // An explicit user interaction must never be mistaken for a CRM delay.
  // Retain verified bytes, but stop touching the tab until re-designated.
  function interrupted(){const e=Error('Reserved CRM tab was activated, moved or closed.');e.needsUser=true;return e;}
  async function bounded(call,ms,message,retryable=false){
    let timer;
    try{return await Promise.race([
      Promise.resolve().then(call),
      new Promise((_,reject)=>{timer=setTimeout(()=>reject(retryable?transient(message):Error(message)),ms);})
    ]);}finally{clearTimeout(timer);}
  }
  const MAX_ATTEMPTS=3;
  const readTab=id=>bounded(()=>chrome.tabs.get(id),10000,'CRM tab did not respond in time.',true);
  const probe=(target,row)=>bounded(()=>chrome.scripting.executeScript({target:{tabId:target},func:inspectAndPrint,args:[row,false]}),10000,'CRM record verification timed out.',true);
  const navigate=(id,url)=>bounded(()=>chrome.tabs.update(id,{url}),12000,'CRM navigation did not acknowledge.');
  const reload=id=>bounded(()=>chrome.tabs.reload(id),12000,'CRM reload did not acknowledge.');
  function isCRM(raw){try{const u=new URL(raw);return u.origin==='https://dev.excp.sa:5555'&&u.pathname.toLowerCase()==='/safwat/main.aspx'&&!u.username&&!u.password;}catch{return false;}}
  function isRecord(raw,row){try{return isCRM(raw)&&new URL(raw).searchParams.get('id')?.replace(/[{}]/g,'').toLowerCase()===row.id;}catch{return false;}}
  // Self-contained function for injection. Identical identity checks before
  // probing and immediately before the one native ribbon click.
  async function inspectAndPrint(row,invoke){
    const u=new URL(location.href);
    if(u.origin!=='https://dev.excp.sa:5555'||u.pathname.toLowerCase()!=='/safwat/main.aspx'||u.searchParams.get('id')?.replace(/[{}]/g,'').toLowerCase()!==row.id)return {reason:'Waiting for requested CRM record'};
    const norm=v=>String(v||'').normalize('NFC').trim().replace(/\s+/g,' ').toLowerCase();
    const a=document.getElementById('new_joboffer|NoRelationship|Form|printx.Form.new_joboffer.MainTab.Management.printx')?.querySelector('a');
    const frame=document.getElementById('contentIFrame0');let form,offer,field;
    try{form=frame?.contentDocument;offer=form?.getElementById('new_number_i');field=form?.getElementById('new_englishname_i');}catch{}
    const reason=!frame?'Waiting for CRM record form':!form?'CRM record form unavailable':!offer||!String(offer.value||'').trim()?'Waiting for Offer No. field':norm(offer.value)!==norm(row.ref)?'Offer No. differs from CSV':!field||!String(field.value||'').trim()?'Waiting for candidate field':norm(field.value)!==norm(row.name)?'Candidate name differs from CSV':!a?'Waiting for Print Templates command':'';
    if(reason)return {reason};
    // A newly loaded Dynamics form can expose both identity inputs and a
    // ribbon anchor before the shell and form finish initialization. Do not
    // infer that a rendered link is a ready native command.
    if(document.readyState!=='complete'||form.readyState!=='complete')return {reason:'Waiting for CRM shell and form to complete loading'};
    if(a.getAttribute('aria-disabled')==='true'||a.closest('[aria-disabled="true"],[disabled]'))return {reason:'Waiting for Print Templates to become enabled'};
    if(!invoke)return {ready:true};
    if(document.hidden!==true)return {reason:'Reserved CRM tab is now visible',needsUser:true};
    const links=new Set(),hooks=[],seen=new Set();let invalid=false,opens=0,clicks=0,threw=false,rejection='',wake;
    const observed=new Promise(resolve=>{wake=resolve;});
    const onClick=e=>{if(e.target===a||a.contains?.(e.target))clicks++;};
    function install(w){
      if(seen.has(w)||seen.size>=25)return;seen.add(w);
      try{
        if(w.location.origin!==u.origin)return;
        const original=w.open;if(typeof original!=='function')return;
        function intercept(raw){
          opens++;
          try{
            const v=new URL(String(raw),w.location.href),p=v.searchParams;
            const base=['id','orglcid','orgname','typename','UID'],signed=p.has('Time')||p.has('Sign');
            const keys=signed?[...base,'Time','Sign']:base;
            const guid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){4}[0-9a-f]{8}$/i;
            const id=x=>String(x||'').replace(/^\{(.*)\}$/,'$1').toLowerCase();
            if(v.origin!=='https://dev.excp.sa:8002'||v.pathname.toLowerCase()!=='/generatedocument.aspx'||v.username||v.password||v.hash)rejection='unexpected destination';
            else if(keys.some(k=>p.getAll(k).length!==1||!p.get(k))||[...p].length!==keys.length)rejection='unexpected parameters';
            else if(id(p.get('id'))!==row.id||!guid.test(id(p.get('UID')))||p.get('typename')!=='new_joboffer'||p.get('orgname')!=='Safwat'||p.get('orglcid')!=='1033')rejection='record or organization mismatch';
            else links.add(v.href);
            if(rejection)invalid=true;
          }catch{invalid=true;rejection='invalid navigation';}
          wake();return null;
        }
        w.open=intercept;if(w.open===intercept)hooks.push({w,original,intercept});
        for(let i=0;i<w.frames.length;i++)install(w.frames[i]);
      }catch{/* Cross-origin frames are neither inspected nor modified. */}
    }
    try{
      install(window);if(!hooks.length)return {reason:'CRM print-link hook unavailable'};
      document.addEventListener('click',onClick,true);
      // R2 clicked the first descendant span. Instead activate the actual
      // verified ribbon anchor once, as an ordinary DOM click. The native
      // command remains responsible for generating Time/Sign.
      if(document.hidden!==true)return {reason:'Reserved CRM tab is now visible',needsUser:true};
      try{a.click();}catch{threw=true;}
      // Resolve directly when the native opener runs; avoid repeated
      // timer wakeups in Chromium's throttled background pages.
      if(!links.size&&!invalid){let timer;try{await Promise.race([observed,new Promise(r=>{timer=setTimeout(r,20000);})]);}finally{clearTimeout(timer);}}
      if(links.size)await new Promise(r=>setTimeout(r,200));
      if(invalid||links.size>1)return {reason:'CRM attempted unexpected/ambiguous print navigation ('+(invalid?rejection:'multiple links')+'); no PDF requested'};
      if(links.size===1)return {url:[...links][0]};
      return {reason:'Native link not returned (anchor click '+(clicks?'observed':'not observed')+', opener calls '+opens+', hooked frames '+hooks.length+', tab '+(document.hidden?'hidden':'visible')+(threw?', click error':'')+').',retryable:opens===0&&!threw};
    }finally{
      document.removeEventListener('click',onClick,true);
      for(const {w,original,intercept} of hooks.reverse())try{if(w.open===intercept)w.open=original;}catch{}
    }
  }
  function session(job){
    const target=job.target;
    let previous=null, expected=null, navigated=false, unexpectedPopup=false,userIntervened=false,closed=false,blockedDocument=job.blockedDocument||null;
    const onCreated=t=>{if(t.openerTabId===target.id)unexpectedPopup=true;};
    const onActivated=info=>{if(info.tabId===target.id)userIntervened=true;};
    const onRemoved=id=>{if(id===target.id)userIntervened=true;};
    chrome.tabs.onCreated.addListener(onCreated);chrome.tabs.onActivated.addListener(onActivated);chrome.tabs.onRemoved?.addListener(onRemoved);
    const verify=async ()=>{
      if(job.cancelled||job.finishing||closed)throw Error('Export cancelled.');
      if(unexpectedPopup)throw Error('CRM opened an unexpected popup. No automatic PDF request was made.');
      if(userIntervened)throw interrupted();
      const t=await readTab(target.id);
      if(job.cancelled||job.finishing||closed)throw Error('Export cancelled.');
      if(unexpectedPopup)throw Error('CRM opened an unexpected popup. No automatic PDF request was made.');
      if(userIntervened||t.active||t.windowId!==target.windowId){userIntervened=true;throw interrupted();}
      return t;
    };
    async function run(row,onVerified){
      for(let attempt=1;attempt<=MAX_ATTEMPTS;attempt++){
        try{const force=attempt>1||job.resumeFresh===true;job.resumeFresh=false;return await runOnce(row,onVerified,force);}
        catch(e){
          if(unexpectedPopup)throw Error('CRM opened an unexpected popup. No automatic PDF request was made.');
          if(userIntervened)throw interrupted();
          if(job.cancelled||job.finishing||closed||!e?.retryable||attempt===MAX_ATTEMPTS)throw e;
          // Only retry pre-PDF transient failures. Revalidate ownership before
          // resetting the exact requested record; never reuse a captured URL.
          onVerified('Transient CRM delay; recovery attempt '+(attempt+1)+' of '+MAX_ATTEMPTS);
          await delay(attempt*1500);
        }
      }
    }
    async function runOnce(row,onVerified,forceReload){
      let start=await verify();
      // A slow navigation may still be pending for exactly our selected row.
      // Wait for it, but never take ownership of another destination.
      if(forceReload&&previous?.id===row.id&&start.pendingUrl===expected){
        const until=Date.now()+15000;
        while(start.pendingUrl===expected&&Date.now()<until){await delay(500);start=await verify();}
      }
      if(start.pendingUrl||(!previous?start.url!==target.url:!isRecord(start.url,previous)))throw Error('Designated CRM tab changed. Designate it again.');
      const priorUrl=start.url;
      previous=row;expected=SafwatNexus.recordUrl(row);
      if(!isRecord(start.url,row)){await navigate(target.id,expected);navigated=true;}
      else if(forceReload){
        // A timed-out MAIN-world promise cannot be trusted even if it later
        // resolves. Destroy its document by reloading before any new click.
        if(start.url!==expected)await navigate(target.id,expected);
        await reload(target.id);navigated=true;
      }
      const begin=Date.now();const end=begin+60000;let reason='Waiting for requested CRM record',ready=false,recovered=false,readySince=null,readyDocument=null;
      while(Date.now()<end){
        const t=await verify();
        if(t.url&&!isRecord(t.url,row)&&t.url!==priorUrl&&t.pendingUrl!==expected)throw Error('CRM navigated away or requires sign-in.');
        if(isRecord(t.url,row)&&!t.pendingUrl&&t.status==='complete'){
          let verified=false,documentId=null;
          try {
            const [r]=await probe(target.id,row);
            documentId=r?.documentId??null;
            verified=r?.result?.ready===true&&(!blockedDocument||(documentId&&documentId!==blockedDocument));
            reason=r?.result?.reason||(!verified&&blockedDocument?'Waiting for a new CRM document after recovery':reason);
          }catch(e){if(e?.retryable)throw e;reason='CRM record form unavailable';}
          if(verified){
            // Require consecutive probes of the same loaded document. A
            // hidden CRM tab need not be activated, nor a PDF attempted early.
            if(readySince===null||documentId!==readyDocument){readySince=Date.now();readyDocument=documentId;}
            if(Date.now()-readySince>=4000){ready=true;break;}
            reason='Waiting for CRM ribbon to settle';
          }else{readySince=null;readyDocument=null;}

          // Dynamics' outer URL may retain the previous embedded record.
          // Reset the shell to the exact canonical, fragment-free record URL
          // once, then hard reload if the browser only changed the fragment.
          // Never invoke Print Templates until the actual inputs match.
          if(!verified&&!recovered&&Date.now()-begin>12000&&!/shell and form|become enabled|ribbon to settle/.test(reason)){
            recovered=true;await verify();
            if(t.url!==expected){await navigate(target.id,expected);navigated=true;}
            const until=Date.now()+7000;
            while(Date.now()<until){const fresh=await verify();if(!fresh.pendingUrl&&fresh.status==='complete')break;await delay(250);}
            const fresh=await verify();
            if(isRecord(fresh.url,row)&&!fresh.pendingUrl){
              let matched=false;try{const [r]=await probe(target.id,row);matched=r?.result?.ready===true;}catch{}
              if(!matched){await reload(target.id);navigated=true;}
            }
          }
        }else{readySince=null;readyDocument=null;reason='Waiting for CRM tab to finish loading';}
        await delay(250);
      }
      if(!ready){
        const message='CRM record not verified: '+reason+'.';
        // A mismatching identity is a hard failure, never a retryable reason.
        if(/differs from CSV|unavailable/.test(reason))throw Error(message);
        throw transient(message);
      }
      await verify();onVerified('CRM record verified; invoking native Print Templates in existing tab');
      let r;
      try{[r]=await bounded(()=>chrome.scripting.executeScript({target:readyDocument?{tabId:target.id,documentIds:[readyDocument]}:{tabId:target.id},world:'MAIN',func:inspectAndPrint,args:[row,true]}),45000,'CRM native print command timed out before a PDF was requested.',true);}
      catch(e){
        // Invalidate the previous document before retrying a timed-out MAIN
        // invocation. Without a known document ID, fail closed.
        if(e?.retryable&&readyDocument)job.blockedDocument=blockedDocument=readyDocument;
        else if(e?.retryable)e.retryable=false;
        throw e;
      }
      await verify();
      if(r?.result?.needsUser===true){userIntervened=true;throw interrupted();}
      const url=SafwatNexus.popupUrl(r?.result?.url,row,true);
      if(!url){
        const message=r?.result?.reason||'CRM did not return a verified signed link.';
        if(r?.result?.retryable===true&&!r?.result?.url)throw transient(message);
        throw Error(message);
      }
      job.blockedDocument=blockedDocument=null;
      return url;
    }
    // Restart a stalled renderer without releasing ownership, opening a tab,
    // moving focus, or asking for a new AUTO designation. Only the known
    // starting page and currently requested record are eligible destinations.
    async function recover(row,onProgress){
      const canonical=SafwatNexus.recordUrl(row);
      const owns=t=>!t.pendingUrl&&(t.url===target.url||isRecord(t.url,row))||
        t.pendingUrl===canonical&&(t.url===target.url||isRecord(t.url,row))||
        t.pendingUrl===target.url&&(t.url===target.url||isRecord(t.url,row));
      try{
        if(!previous||previous.id!==row.id)return false;
        const t=await verify();if(!owns(t))return false;
        onProgress('Refreshing reserved CRM tab in the background');
        if(t.url!==target.url||t.pendingUrl)await navigate(target.id,target.url);
        const until=Date.now()+20000;
        while(Date.now()<until){
          const fresh=await verify();if(!owns(fresh))return false;
          if(!fresh.pendingUrl&&fresh.url===target.url&&fresh.status==='complete')break;
          await delay(250);
        }
        const base=await verify();
        if(base.pendingUrl||base.url!==target.url)return false;
        // Same-URL update alone can leave the old Dynamics document alive.
        await bounded(()=>chrome.tabs.reload(target.id,{bypassCache:true}),12000,'CRM background reset did not acknowledge.',true);
        const end=Date.now()+20000;
        while(Date.now()<end){
          const fresh=await verify();if(!owns(fresh))return false;
          if(!fresh.pendingUrl&&fresh.url===target.url&&fresh.status==='complete'){
            previous=null;expected=null;navigated=false;return true;
          }
          await delay(250);
        }
      }catch(e){if(e?.needsUser)throw e;}
      return false;
    }
    async function close(){
      if(closed)return false;closed=true;
      try{
        const t=await readTab(target.id);
        if(userIntervened||t.active||t.windowId!==target.windowId||unexpectedPopup)return false;
        if(navigated){
          if(!previous||!(isRecord(t.url,previous)||t.pendingUrl===expected))return false;
          await navigate(target.id,target.url);
        }
        // Rearm only when the original tab is idle and actually restored.
        const until=Date.now()+15000;
        while(Date.now()<until){
          const restored=await readTab(target.id);
          if(userIntervened||restored.active||restored.windowId!==target.windowId||unexpectedPopup)return false;
          if(!restored.pendingUrl&&restored.status==='complete'&&restored.url===target.url)return true;
          if(!restored.pendingUrl&&restored.status==='complete'&&restored.url!==target.url)return false;
          await delay(250);
        }
      }catch{}finally{
        chrome.tabs.onCreated.removeListener(onCreated);chrome.tabs.onActivated.removeListener(onActivated);chrome.tabs.onRemoved?.removeListener(onRemoved);
      }
      return false;
    }
    return {run,close,recover};
  }
  session.isCRM=isCRM;session.inspectAndPrint=inspectAndPrint;return session;
})();
