/* One explicitly armed, read-only import from the exact CRM Job Offers grid.
   Capture the loaded rows, not all CRM records, and suppress only the
   requested Export/diskette click before its native download handler runs. */
(()=>{
  'use strict';
  if(location.origin!=='https://dev.excp.sa:5555'||location.pathname.toLowerCase()!=='/safwat/webresources/new_excelgridv3new'||window!==window.top)return;
  const port=chrome.runtime.connect({name:'nexus-grid-import'});
  let armed=false,timer;
  const early=['pointerdown','mousedown','mouseup'];
  function stop(){armed=false;clearTimeout(timer);document.removeEventListener('click',onClick,true);for(const type of early)document.removeEventListener(type,onEarly,true);}
  function readGrid(){
    const all=[...document.querySelectorAll('.jexcel')].filter(g=>g.querySelector('.jexcel-header table thead tr:nth-child(2)')&&g.querySelector('.jexcel-content table tbody'));
    if(all.length!==1)throw Error('Expected one offer grid');
    const grid=all[0],header=grid.querySelector('.jexcel-header table thead tr:nth-child(2)'),body=grid.querySelector('.jexcel-content table tbody');
    const names=[...header.cells].map(c=>c.textContent.trim());
    const required=['ID','Job Offer Number','Candidate En Name','Contract Status'];
    const ix=required.map(n=>{if(names.filter(x=>x===n).length!==1)throw Error('Unexpected columns');return names.indexOf(n);});
    if(!body.rows.length||body.rows.length>SafwatNexus.MAX_ROWS)throw Error('Invalid grid size');
    const rows=[...body.rows].map(r=>{
      if(r.cells.length!==names.length)throw Error('Incomplete row');
      const [id,ref,name,status]=ix.map(i=>r.cells[i]);
      // The grid renders Active/Inactive labels; the native CSV uses the
      // actual hidden dropdown code. Never infer pending from visible text.
      const raw=status.querySelector('input[type="hidden"]')?.value;
      if(!/^[01]$/.test(raw??'')||status.textContent.trim()!==(raw==='0'?'Active':'Inactive'))throw Error('Unexpected status encoding');
      return {id:id.textContent.trim(),ref:ref.textContent.trim(),name:name.textContent.trim(),status:raw};
    });
    return SafwatNexus.validate(rows);
  }
  function isExport(e){
    if(!armed||!e.isTrusted||!e.target?.closest)return false;
    const button=e.target.closest('button#download'),icon=e.target.closest('.jexcel-toolbar i.jexcel-toolbar-item.material-icons');
    const exportButton=button&&button.textContent.trim()==='Export'&&button.getAttribute('onclick')?.trim()==='DownloadExcell();';
    const diskette=icon&&icon.textContent.trim()==='save';
    return !!(exportButton||diskette);
  }
  // Some jExcel builds bind toolbar actions to mouse events rather than
  // click. While armed, block those handlers for the two exact controls.
  function onEarly(e){if(isExport(e))e.stopImmediatePropagation();}
  function onClick(e){
    if(!isExport(e))return;
    e.preventDefault();e.stopImmediatePropagation();stop();
    try{port.postMessage({type:'grid-rows',rows:readGrid()});}
    catch{port.postMessage({type:'grid-error'});}
  }
  port.onMessage.addListener(m=>{
    if(m?.type!=='arm'||armed)return;
    armed=true;document.addEventListener('click',onClick,true);for(const type of early)document.addEventListener(type,onEarly,true);
    timer=setTimeout(()=>{stop();try{port.disconnect();}catch{}},90000);
    port.postMessage({type:'grid-ready'});
  });
  port.onDisconnect.addListener(stop);
})();
