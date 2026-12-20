/* Free, browser-side visa PDF rasterization for portable, plugin-independent
 * R-05 viewing. Only static PDF.js code is fetched from the pinned CDN.
 * Private PDF bytes remain in this browser; output pages are ordinary images.
 * PDF.js 6.5.438 legacy ESM includes modern Map-method compatibility polyfills.
 */
(function(root){
  'use strict';
  const PDFJS_URL='https://cdn.jsdelivr.net/npm/pdfjs-dist@6.5.438/legacy/build/pdf.min.mjs';
  const WORKER_URL='https://cdn.jsdelivr.net/npm/pdfjs-dist@6.5.438/legacy/build/pdf.worker.min.mjs';
  let pending=null;
  async function library(){
    if(!pending){
      pending=import(PDFJS_URL).then(pdfjs=>{
        pdfjs.GlobalWorkerOptions.workerSrc=WORKER_URL;
        return pdfjs;
      }).catch(error=>{pending=null;throw Error('Secure PDF renderer unavailable: '+error.message);});
    }
    return pending;
  }
  async function render(blob,options){
    if(!(blob instanceof Blob)||blob.size===0||blob.size>15*1024*1024)
      throw Error('A nonempty visa PDF within 15 MB is required.');
    const cfg=options||{},maxPages=Number.isSafeInteger(cfg.maxPages)?cfg.maxPages:30;
    if(maxPages<1||maxPages>50)throw Error('Invalid PDF page limit.');
    const pdfjs=await library(),bytes=new Uint8Array(await blob.arrayBuffer());
    const loading=pdfjs.getDocument({data:bytes,isEvalSupported:false,useWasm:false});
    let pdf=null;
    try{
      pdf=await loading.promise;
      if(pdf.numPages>maxPages)throw Error('Visa has '+pdf.numPages+' pages. The portable limit is '+maxPages+' pages.');
      const images=[];
      for(let i=1;i<=pdf.numPages;i++){
        if(typeof cfg.isCurrent==='function'&&!cfg.isCurrent())
          throw Error('PDF rendering cancelled because the account or client changed.');
        const page=await pdf.getPage(i),unscaled=page.getViewport({scale:1});
        // A readable image, bounded for offline HTML size and browser memory.
        const scale=Math.min(2,Math.max(1,1250/unscaled.width));
        const viewport=page.getViewport({scale});
        const canvas=root.document.createElement('canvas');
        canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
        const context=canvas.getContext('2d',{alpha:false});
        if(!context)throw Error('Canvas image rendering is unavailable.');
        await page.render({canvasContext:context,viewport,background:'#ffffff'}).promise;
        const image=canvas.toDataURL('image/jpeg',.91);
        if(!/^data:image\/(?:jpeg|png);base64,[a-z0-9+/=]+$/i.test(image))
          throw Error('Unable to encode the visa page image.');
        images.push(image);
        canvas.width=canvas.height=0;
        page.cleanup();
        if(typeof cfg.onPage==='function')cfg.onPage(i,pdf.numPages);
        // Yield to keep the progress text and browser controls responsive.
        await new Promise(resolve=>root.setTimeout(resolve,0));
      }
      return images;
    }finally{
      // Some PDF.js minor builds expose teardown only on the loading task.
      // A missing document method must never mask the rendering error.
      if(pdf&&typeof pdf.destroy==='function')await pdf.destroy();
      else if(typeof loading.destroy==='function')await loading.destroy();
    }
  }
  root.SafwatVisaPdfRenderer=Object.freeze({render});
})(typeof window!=='undefined'?window:globalThis);
