/* Only accept exact messages from the installed extension's offscreen parent.
   Do not rely on ancestorOrigins (which can be hidden in a sandbox). */
(()=>{
  'use strict';
  const parentOrigin=chrome.runtime.getURL('').slice(0,-1);
  if(window.parent===window)return;
  const current=new URL(location.href);
  if(current.origin!=='https://dev.excp.sa:5555'||current.pathname.toLowerCase()!=='/safwat/main.aspx')return;
  let invoked=false,ready=false,last='';
  const norm=v=>String(v||'').normalize('NFC').trim().replace(/\s+/g,' ').toLowerCase();
  const announce=(type,reason='')=>window.parent.postMessage({type,reason},parentOrigin);
  window.addEventListener('message',e=>{
    if(e.source!==window.parent||e.origin!==parentOrigin||e.data?.type!=='nexus-print-record'||invoked)return;
    if(!ready){ready=true;announce('nexus-record-ready');}
    const row=e.data.row,live=new URL(location.href);
    if(!row||live.origin!==current.origin||live.pathname.toLowerCase()!==current.pathname.toLowerCase()||live.searchParams.get('id')?.replace(/[{}]/g,'').toLowerCase()!==row.id)return;
    const a=document.getElementById('new_joboffer|NoRelationship|Form|printx.Form.new_joboffer.MainTab.Management.printx')?.querySelector('a');
    // Dynamics may retain the title of the previously viewed entity when a
    // record opens inside an iframe. Verify the actual Offer No. input and
    // candidate in the same loaded CRM form, not that cosmetic shell title.
    const frame=document.getElementById('contentIFrame0');
    let form,offer,field;
    try{form=frame?.contentDocument;offer=form?.getElementById('new_number_i');field=form?.getElementById('new_englishname_i');}catch{}
    const reason=!frame?'Waiting for CRM record form':!form?'CRM record form unavailable in background':!offer||!String(offer.value||'').trim()?'Waiting for Offer No. field':norm(offer.value)!==norm(row.ref)?'Offer No. differs from CSV':!field||!String(field.value||'').trim()?'Waiting for candidate field':norm(field.value)!==norm(row.name)?'Candidate name differs from CSV':!a?'Waiting for Print Templates command':!e.data.mainReady?'Waiting for CRM print-link hook':'';
    if(reason){if(last!==reason){last=reason;announce('nexus-record-wait',reason);}return;}
    // Offscreen frames do not necessarily expose a viewport/hit target. The
    // exact verified ribbon DOM node is invoked once; no synthetic trusted
    // gesture or unrelated CRM function is constructed.
    invoked=true;
    announce('nexus-record-verified');
    try{(a.querySelector('span')||a).click();}catch{/* CRM may expect a popup handle after generation. */}
  });
})();
