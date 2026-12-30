/* This hook exists ONLY inside the connector-owned sandbox, not normal CRM
   tabs. Capture the CRM ribbon's own newly generated document URL. The sandbox
   independently forbids all popup/top-level navigation and downloads. */
(()=>{
  'use strict';
  const parentOrigin=location.ancestorOrigins[0];
  if(window.parent===window||parentOrigin!=='chrome-extension://egligjmopdjfmnebpamlbfbnedacaekd')return;
  const current=new URL(location.href);
  if(current.origin!=='https://dev.excp.sa:5555'||current.pathname.toLowerCase()!=='/safwat/main.aspx')return;
  window.open=function(url){
    try{
      const u=new URL(String(url),location.href);
      if(u.origin==='https://dev.excp.sa:8002'&&u.pathname.toLowerCase()==='/generatedocument.aspx')
        window.parent.postMessage({type:'nexus-signed-document',url:u.href},parentOrigin);
    }catch{}
    // No new window; the offscreen processor will open only a validated link.
    return null;
  };
})();
