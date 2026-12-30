/* Serial batch pilot, with explicit user designation of an already open idle
   CRM tab. Do not create/activate tabs, tamper with authentication, or derive
   signatures. Restore the starting URL only if the pilot still owns the tab. */
const SafwatNexusTabRunner=(()=>{
  'use strict';
  const delay=ms=>new Promise(r=>setTimeout(r,ms));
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
    const links=new Set(),hooks=[],seen=new Set();let invalid=false,opens=0,clicks=0,threw=false,rejection='';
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
          return null;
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
      try{a.click();}catch{threw=true;}
      const end=Date.now()+20000;
      while(Date.now()<end&&!links.size&&!invalid)await new Promise(r=>setTimeout(r,100));
      if(links.size)await new Promise(r=>setTimeout(r,200));
      if(invalid||links.size>1)return {reason:'CRM attempted unexpected/ambiguous print navigation ('+(invalid?rejection:'multiple links')+'); no PDF requested'};
      if(links.size===1)return {url:[...links][0]};
      return {reason:'Native link not returned (anchor click '+(clicks?'observed':'not observed')+', opener calls '+opens+', hooked frames '+hooks.length+', tab '+(document.hidden?'hidden':'visible')+(threw?', click error':'')+').'};
    }finally{
      document.removeEventListener('click',onClick,true);
      for(const {w,original,intercept} of hooks.reverse())try{if(w.open===intercept)w.open=original;}catch{}
    }
  }
  function session(job){
    const target=job.target;
    let previous=null, expected=null, navigated=false, unexpectedPopup=false,userIntervened=false,closed=false;
    const onCreated=t=>{if(t.openerTabId===target.id)unexpectedPopup=true;};
    const onActivated=info=>{if(info.tabId===target.id)userIntervened=true;};
    chrome.tabs.onCreated.addListener(onCreated);chrome.tabs.onActivated.addListener(onActivated);
    const verify=async ()=>{
      if(job.cancelled||job.finishing||closed)throw Error('Export cancelled.');
      if(unexpectedPopup)throw Error('CRM opened an unexpected popup. No automatic PDF request was made.');
      const t=await chrome.tabs.get(target.id);
      if(userIntervened||t.active||t.windowId!==target.windowId)throw Error('CRM tab was activated or moved. Export stopped.');
      return t;
    };
    async function run(row,onVerified){
      const start=await verify();
      if(start.pendingUrl||(!previous?start.url!==target.url:!isRecord(start.url,previous)))throw Error('Designated CRM tab changed. Designate it again.');
      const priorUrl=start.url;
      previous=row;expected=SafwatNexus.recordUrl(row);
      if(!isRecord(start.url,row)){await chrome.tabs.update(target.id,{url:expected});navigated=true;}
      const begin=Date.now();const end=begin+60000;let reason='Waiting for requested CRM record',ready=false,recovered=false,readySince=null,readyDocument=null;
      while(Date.now()<end){
        const t=await verify();
        if(t.url&&!isRecord(t.url,row)&&t.url!==priorUrl&&t.pendingUrl!==expected)throw Error('CRM navigated away or requires sign-in.');
        if(isRecord(t.url,row)&&!t.pendingUrl&&t.status==='complete'){
          let verified=false,documentId=null;
          try {
            const [r]=await chrome.scripting.executeScript({target:{tabId:target.id},func:inspectAndPrint,args:[row,false]});
            verified=r?.result?.ready===true;
            documentId=r?.documentId??null;
            reason=r?.result?.reason||reason;
          }catch{}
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
            if(t.url!==expected){await chrome.tabs.update(target.id,{url:expected});navigated=true;}
            const until=Date.now()+7000;
            while(Date.now()<until){const fresh=await verify();if(!fresh.pendingUrl&&fresh.status==='complete')break;await delay(250);}
            const fresh=await verify();
            if(isRecord(fresh.url,row)&&!fresh.pendingUrl){
              let matched=false;try{const [r]=await chrome.scripting.executeScript({target:{tabId:target.id},func:inspectAndPrint,args:[row,false]});matched=r?.result?.ready===true;}catch{}
              if(!matched){await chrome.tabs.reload(target.id);navigated=true;}
            }
          }
        }else{readySince=null;readyDocument=null;reason='Waiting for CRM tab to finish loading';}
        await delay(500);
      }
      if(!ready)throw Error('CRM record not verified: '+reason+'.');
      await verify();onVerified('CRM record verified; invoking native Print Templates in existing tab');
      const [r]=await chrome.scripting.executeScript({target:readyDocument?{tabId:target.id,documentIds:[readyDocument]}:{tabId:target.id},world:'MAIN',func:inspectAndPrint,args:[row,true]});
      await verify();
      const url=SafwatNexus.popupUrl(r?.result?.url,row,true);
      if(!url)throw Error(r?.result?.reason||'CRM did not return a verified signed link.');
      return url;
    }
    async function close(){
      if(closed)return false;closed=true;
      try{
        const t=await chrome.tabs.get(target.id);
        if(userIntervened||t.active||t.windowId!==target.windowId||unexpectedPopup)return false;
        if(navigated){
          if(!previous||!(isRecord(t.url,previous)||t.pendingUrl===expected))return false;
          await chrome.tabs.update(target.id,{url:target.url});
        }
        // Rearm only when the original tab is idle and actually restored.
        const until=Date.now()+15000;
        while(Date.now()<until){
          const restored=await chrome.tabs.get(target.id);
          if(userIntervened||restored.active||restored.windowId!==target.windowId||unexpectedPopup)return false;
          if(!restored.pendingUrl&&restored.status==='complete'&&restored.url===target.url)return true;
          if(!restored.pendingUrl&&restored.status==='complete'&&restored.url!==target.url)return false;
          await delay(250);
        }
      }catch{}finally{
        chrome.tabs.onCreated.removeListener(onCreated);chrome.tabs.onActivated.removeListener(onActivated);
      }
      return false;
    }
    return {run,close};
  }
  session.isCRM=isCRM;session.inspectAndPrint=inspectAndPrint;return session;
})();
