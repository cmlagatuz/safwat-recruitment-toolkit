/* The CRM opens a generated PDF viewer. Fetch only the exact, freshly observed
   viewer URL from the verified popup (never a guessed filename), and save its
   unchanged bytes locally. No credentials or links are recorded or exported. */
(function(root,factory){const fn=factory();if(typeof module==='object'&&module.exports)module.exports=fn;else root.SafwatNexusViewer=fn;})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  return async function readViewerPdf(url,fetcher=fetch){
    const max=20*1024*1024;
    // Defensive recheck: never fetch an arbitrary URL even if invoked directly.
    let u;try{u=new URL(url);}catch{throw Error('CRM PDF viewer URL is invalid.');}
    if(u.href!==url||u.origin!=='https://dev.excp.sa:8002'||!/^\/PDFFiles\/PDFFile[A-Za-z0-9_-]{1,200}\.pdf$/i.test(u.pathname)||u.search||u.hash||u.username||u.password)throw Error('CRM PDF viewer URL is invalid.');
    try{
      const res=await fetcher(url,{credentials:'include',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(45000)});
      if(!res.ok)throw Error('CRM rejected the generated PDF (HTTP '+res.status+').');
      if(res.url!==url||res.redirected)throw Error('CRM PDF viewer response changed location; no file saved.');
      const mime=(res.headers.get('content-type')||'').split(';')[0].trim().toLowerCase();
      if(!['application/pdf','application/octet-stream','application/x-pdf'].includes(mime))throw Error('CRM returned a page instead of a PDF.');
      const reader=res.body?.getReader();if(!reader)throw Error('CRM returned no PDF body.');
      const chunks=[];let total=0;
      while(true){const {done,value}=await reader.read();if(done)break;total+=value.length;if(total>max){await reader.cancel();throw Error('CRM PDF exceeds the 20 MB local safety limit.');}chunks.push(value);}
      const bytes=new Uint8Array(total);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
      const prefix=String.fromCharCode(...bytes.subarray(0,5));const tail=String.fromCharCode(...bytes.subarray(Math.max(0,total-1024)));
      if(prefix!=='%PDF-'||!tail.includes('%%EOF'))throw Error('CRM viewer response is not a complete PDF.');
      return new Blob([bytes],{type:'application/pdf'});
    }catch(error){
      // No raw exception, URL, token or form data is shown in diagnostics.
      if(error instanceof Error&&/^CRM (?:rejected|PDF viewer|returned|PDF exceeds|viewer response)/.test(error.message))throw error;
      throw Error('Could not retrieve the generated CRM PDF. Check your signed-in session and PDF viewer.');
    }
  };
});
