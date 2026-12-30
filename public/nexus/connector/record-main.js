/* The hook is installed only after the extension offscreen parent sends the
   exact row request. Normal CRM tabs and unrelated iframes remain untouched.
   The frame sandbox independently prevents popup and top-level navigation. */
(()=>{
  'use strict';
  const extensionOrigin='chrome-extension://egligjmopdjfmnebpamlbfbnedacaekd';
  if(window.parent===window)return;
  const current=new URL(location.href);
  if(current.origin!=='https://dev.excp.sa:5555'||current.pathname.toLowerCase()!=='/safwat/main.aspx')return;
  const install=e=>{
    if(e.source!==window.parent||e.origin!==extensionOrigin||e.data?.type!=='nexus-print-record')return;
    const row=e.data.row;
    if(!row||new URL(location.href).searchParams.get('id')?.replace(/[{}]/g,'').toLowerCase()!==row.id)return;
    window.removeEventListener('message',install);
    window.open=function(url){
      try{
        const u=new URL(String(url),location.href);
        if(u.origin==='https://dev.excp.sa:8002'&&u.pathname.toLowerCase()==='/generatedocument.aspx')
          window.parent.postMessage({type:'nexus-signed-document',url:u.href},extensionOrigin);
      }catch{}
      return null; // no visible popup
    };
    window.parent.postMessage({type:'nexus-main-ready'},extensionOrigin);
  };
  window.addEventListener('message',install);
})();
