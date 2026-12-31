/* Request the CRM's own ASP.NET download form using its actual signed URL and
   server-provided form state. No guessed signing parameters or API routes. */
(function(root,factory){const fn=factory();if(typeof module==='object'&&module.exports)module.exports=fn;else root.SafwatNexusPrint=fn;})(typeof globalThis!=='undefined'?globalThis:this,()=>{
  'use strict';
  const ORIGIN='https://dev.excp.sa:8002',MAX=20*1024*1024;
  async function readBody(res,max,signal){
    const reader=res.body?.getReader();if(!reader)throw Error('CRM returned an empty response.');
    const chunks=[];let total=0;
    try{for(;;){signal?.throwIfAborted();const {done,value}=await reader.read();if(done)break;total+=value.length;if(total>max){await reader.cancel();throw Error('CRM response exceeds the local size limit.');}chunks.push(value);}}finally{reader.releaseLock();}
    return new Blob(chunks);
  }
  const mime=res=>(res.headers.get('content-type')||'').split(';')[0].trim().toLowerCase();
  function signedSame(a,b,core,row,native){
    const x=core.popupUrl(a,row,native),y=core.popupUrl(b,row,native);if(!x||!y)return false;
    const p=new URL(x).searchParams,q=new URL(y).searchParams;
    return [...p].length===[...q].length&&[...p].every(([k,v])=>q.getAll(k).length===1&&q.get(k)===v);
  }
  async function requestPdf(signed,row,core,signal,fetcher=fetch,native=false,onTransferReady){
    const requestSignal=()=>signal?AbortSignal.any([signal,AbortSignal.timeout(60000)]):AbortSignal.timeout(60000);
    const options=()=>({credentials:'include',cache:'no-store',signal:requestSignal()});
    if(!core.popupUrl(signed,row,native))throw Error('CRM print link is not valid for this offer.');
    const res=await fetcher(signed,{...options(),redirect:'error'});
    if(!res.ok||!signedSame(res.url,signed,core,row,native)||mime(res)!=='text/html')throw Error('CRM signed print page was not available. Check CRM sign-in.');
    const doc=new DOMParser().parseFromString(await (await readBody(res,4*1024*1024,signal)).text(),'text/html');
    const s=doc.getElementById('MainContent_ddlSysDocs'),w=doc.getElementById('MainContent_chkWord'),b=doc.getElementById('MainContent_btnDownload'),f=b?.form;
    // Do not reconstruct unobserved template-selection postbacks. The live
    // print page has exactly one selected Job Offer Template and Word off.
    if(!s||!w||!b||!f||s.form!==f||w.form!==f||s.disabled||w.disabled||w.checked||b.disabled||b.type!=='submit'||!s.name||!b.name||s.selectedOptions[0]?.text.trim()!=='Job Offer Template'||[...s.options].filter(o=>o.text.trim()==='Job Offer Template').length!==1||f.method.toLowerCase()!=='post'||f.enctype!=='application/x-www-form-urlencoded'||b.hasAttribute('formaction')||b.hasAttribute('formmethod')||b.hasAttribute('formenctype'))throw Error('CRM template or download form changed. No PDF was requested.');
    const action=new URL(f.getAttribute('action')||signed,signed).href;
    if(!signedSame(action,signed,core,row,native))throw Error('CRM print form did not preserve its signed record link. No PDF was requested.');
    const values=new URLSearchParams();
    for(const [name,value] of new FormData(f,b)){
      if(typeof value!=='string')throw Error('CRM download form requires unsupported file input.');
      values.append(name,value);
    }
    if(!values.has(b.name)||values.get(s.name)!==s.value)throw Error('CRM form could not be verified. No PDF was requested.');
    signal?.throwIfAborted();
    // Submit the existing CRM Download form once. A successful server redirect
    // must terminate at the exact CRM generated PDF path, never a generic page.
    const result=await fetcher(action,{...options(),method:'POST',body:values,redirect:'follow'});
    if(!result.ok)throw Error('CRM did not generate the PDF (HTTP '+result.status+').');
    let pdf=result;
    if(!core.viewerUrl(result.url)){
      // The CRM may emit a single static PDF navigation instead of an HTTP
      // redirect. Parse only literal same-origin generated links, never JS.
      if(!signedSame(result.url,signed,core,row,native)||mime(result)!=='text/html')throw Error('CRM did not return a verified PDF location.');
      const html=await (await readBody(result,4*1024*1024,signal)).text(),page=new DOMParser().parseFromString(html,'text/html'),urls=new Set();
      const add=raw=>{try{const u=new URL(raw,ORIGIN);const v=core.viewerUrl(u.href);if(v)urls.add(v);}catch{}};
      for(const a of page.querySelectorAll('a[href]'))add(a.getAttribute('href'));
      for(const meta of page.querySelectorAll('meta[http-equiv]'))if(meta.httpEquiv.toLowerCase()==='refresh'){const m=meta.content.match(/^\s*\d+\s*;\s*url\s*=\s*["']?([^"']+)["']?\s*$/i);if(m)add(m[1].trim());}
      // Static literal emitted solely as the verified form's own response.
      for(const script of page.querySelectorAll('script:not([src])'))for(const m of script.textContent.matchAll(/(?:window\.open\(\s*|(?:window\.)?location(?:\.href)?\s*=\s*)['"]((?:https:\/\/dev\.excp\.sa:8002)?\/PDFFiles\/PDFFile[A-Za-z0-9_-]{1,200}\.pdf)['"]/gi))add(m[1]);
      if(urls.size!==1)throw Error('CRM did not return one verified generated PDF. No retry was made.');
      const url=[...urls][0];pdf=await fetcher(url,{...options(),redirect:'error'});if(pdf.url!==url||!pdf.ok)throw Error('CRM rejected the generated PDF.');
    }
    if(!core.viewerUrl(pdf.url)||!['application/pdf','application/octet-stream','application/x-pdf'].includes(mime(pdf)))throw Error('CRM returned a page instead of a PDF.');
    // Generation is complete and the exact generated PDF response verified.
    // Only now may the next CRM record begin navigation.
    onTransferReady?.();
    const blob=await readBody(pdf,MAX,signal);
    const prefix=await blob.slice(0,5).text(),tail=await blob.slice(Math.max(0,blob.size-1024)).text();
    if(prefix!=='%PDF-'||!tail.includes('%%EOF'))throw Error('CRM viewer response is not a complete PDF.');
    return new Blob([blob],{type:'application/pdf'});
  }
  return requestPdf;
});
