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
    let field;
    try{field=document.getElementById('contentIFrame0')?.contentDocument?.getElementById('new_englishname_i');}catch{}
    const reason=norm(document.title)!==norm('Job Offer: '+row.ref)?'Waiting for matching offer title':!field?'Waiting for candidate field':norm(field.value)!==norm(row.name)?'Candidate name differs from CSV':!a?'Waiting for Print Templates command':'';
    if(reason){if(last!==reason){last=reason;announce('nexus-record-wait',reason);}return;}
    if(!e.data.mainReady)return; // the main-world hook must acknowledge first
    // Offscreen frames do not necessarily expose a viewport/hit target. The
    // exact verified ribbon DOM node is invoked once; no synthetic trusted
    // gesture or unrelated CRM function is constructed.
    invoked=true;
    announce('nexus-record-verified');
    try{(a.querySelector('span')||a).click();}catch{/* CRM may expect a popup handle after generation. */}
  });
})();
