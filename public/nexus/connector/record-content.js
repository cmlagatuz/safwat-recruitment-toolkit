/* Only the offscreen parent's exact, authenticated frame may ask for the
   existing Print Templates action. Never perform any work in a user CRM tab. */
(()=>{
  'use strict';
  const parentOrigin=location.ancestorOrigins[0];
  if(window.parent===window||parentOrigin!==chrome.runtime.getURL('').slice(0,-1))return;
  const current=new URL(location.href);
  if(current.origin!=='https://dev.excp.sa:5555'||current.pathname.toLowerCase()!=='/safwat/main.aspx')return;
  let invoked=false;
  const norm=v=>String(v||'').normalize('NFC').trim().replace(/\s+/g,' ').toLowerCase();
  const announce=(type,reason='')=>window.parent.postMessage({type,reason},parentOrigin);
  window.addEventListener('message',e=>{
    if(e.source!==window.parent||e.origin!==parentOrigin||e.data?.type!=='nexus-print-record'||invoked)return;
    const row=e.data.row;
    const live=new URL(location.href);
    if(!row||live.origin!==current.origin||live.pathname.toLowerCase()!==current.pathname.toLowerCase()||live.searchParams.get('id')?.replace(/[{}]/g,'').toLowerCase()!==row.id)return;
    const a=document.getElementById('new_joboffer|NoRelationship|Form|printx.Form.new_joboffer.MainTab.Management.printx')?.querySelector('a');
    let field;
    try{field=document.getElementById('contentIFrame0')?.contentDocument?.getElementById('new_englishname_i');}catch{}
    if(norm(document.title)!==norm('Job Offer: '+row.ref)||!field||norm(field.value)!==norm(row.name)||!a||!a.getClientRects().length)return;
    const box=a.getBoundingClientRect(),hit=document.elementFromPoint(box.left+box.width/2,box.top+box.height/2);
    if(!hit||!(hit===a||a.contains(hit)))return;
    invoked=true;
    announce('nexus-record-verified');
    try{hit.click();}catch{/* The CRM may expect a popup handle after generating the URL. */}
  });
  announce('nexus-record-ready');
})();
