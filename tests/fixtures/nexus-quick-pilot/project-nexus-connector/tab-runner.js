/* Single-offer pilot, with explicit user designation of an already open idle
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
    if(!invoke)return {ready:true};
    const links=new Set(),hooks=[],seen=new Set();let invalid=false,opens=0,clicks=0,threw=false;
    const onClick=e=>{if(e.target===a||a.contains?.(e.target))clicks++;};
    function install(w){
      if(seen.has(w)||seen.size>=25)return;seen.add(w);
      try{
        if(w.location.origin!==u.origin)return;
        const original=w.open;if(typeof original!=='function')return;
        function intercept(raw){
          opens++;
          try{
            const v=new URL(String(raw),w.location.href);
            if(v.origin==='https://dev.excp.sa:8002'&&v.pathname.toLowerCase()==='/generatedocument.aspx'&&v.searchParams.get('id')?.replace(/[{}]/g,'').toLowerCase()===row.id&&v.searchParams.get('typename')==='new_joboffer'&&v.searchParams.get('Time')&&v.searchParams.get('Sign'))links.add(v.href);
            else invalid=true;
          }catch{invalid=true;}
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
      const end=Date.now()+10000;
      while(Date.now()<end&&!links.size&&!invalid)await new Promise(r=>setTimeout(r,100));
      if(links.size)await new Promise(r=>setTimeout(r,200));
      if(invalid||links.size>1)return {reason:'CRM attempted unexpected/ambiguous print navigation; no PDF requested'};
      if(links.size===1)return {url:[...links][0]};
      return {reason:'Native link not returned (anchor click '+(clicks?'observed':'not observed')+', opener calls '+opens+', hooked frames '+hooks.length+', tab '+(document.hidden?'hidden':'visible')+(threw?', click error':'')+').'};
    }finally{
      document.removeEventListener('click',onClick,true);
      for(const {w,original,intercept} of hooks.reverse())try{if(w.open===intercept)w.open=original;}catch{}
    }
  }
  async function run(job,onVerified){
    const row=job.rows[0],target=job.target,expected=SafwatNexus.recordUrl(row);
    let navigated=false,unexpectedPopup=false,userIntervened=false;
    const onCreated=t=>{if(t.openerTabId===target.id)unexpectedPopup=true;};
    const onActivated=info=>{if(info.tabId===target.id)userIntervened=true;};
    chrome.tabs.onCreated.addListener(onCreated);chrome.tabs.onActivated.addListener(onActivated);
    const verify=async ()=>{
      if(job.cancelled||job.finishing)throw Error('Pilot cancelled.');
      if(unexpectedPopup)throw Error('CRM opened an unexpected popup. No automatic PDF request was made.');
      const t=await chrome.tabs.get(target.id);
      if(userIntervened||t.active||t.windowId!==target.windowId)throw Error('CRM test tab was activated or moved. No automatic PDF request was made.');
      return t;
    };
    try{
      const start=await verify();
      if(start.url!==target.url||start.pendingUrl)throw Error('Designated CRM tab changed. Designate it again.');
      if(!isRecord(start.url,row)){await chrome.tabs.update(target.id,{url:expected});navigated=true;}
      const end=Date.now()+45000;let reason='Waiting for requested CRM record',ready=false;
      while(Date.now()<end){
        const t=await verify();
        if(t.url&&!isRecord(t.url,row)&&t.url!==target.url&&t.pendingUrl!==expected)throw Error('CRM navigated away or requires sign-in.');
        if(isRecord(t.url,row)&&!t.pendingUrl){
          try{const [r]=await chrome.scripting.executeScript({target:{tabId:target.id},func:inspectAndPrint,args:[row,false]});ready=r?.result?.ready===true;reason=r?.result?.reason||reason;}catch{}
          if(ready)break;
        }
        await delay(500);
      }
      if(!ready)throw Error('CRM record not verified: '+reason+'.');
      await verify();onVerified('CRM record verified; invoking native Print Templates in existing tab');
      const [r]=await chrome.scripting.executeScript({target:{tabId:target.id},world:'MAIN',func:inspectAndPrint,args:[row,true]});
      await verify();
      const url=SafwatNexus.popupUrl(r?.result?.url,row);
      if(!url)throw Error(r?.result?.reason||'CRM did not return a verified signed link.');
      return url;
    }finally{
      chrome.tabs.onCreated.removeListener(onCreated);chrome.tabs.onActivated.removeListener(onActivated);
      if(navigated&&!userIntervened){
        try{const t=await chrome.tabs.get(target.id);if(!t.active&&t.windowId===target.windowId&&(isRecord(t.url,row)||t.pendingUrl===expected))await chrome.tabs.update(target.id,{url:target.url});}catch{}
      }
    }
  }
  run.isCRM=isCRM;run.inspectAndPrint=inspectAndPrint;return run;
})();
