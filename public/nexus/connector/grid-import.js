/* Read-only snapshot of the already loaded CRM Job Offers grid.
   This function is serialized into the exact selected top-level tab by
   chrome.scripting. No clicks, event hooks, navigation or download API. */
function SafwatNexusReadGrid(){
  'use strict';
  try{
    if(window!==window.top||location.origin!=='https://dev.excp.sa:5555'||location.pathname.toLowerCase()!=='/safwat/webresources/new_excelgridv3new')return {error:'The CRM grid page changed.'};
    if(document.readyState!=='complete')return {error:'Wait for the CRM grid to finish loading.'};
    const all=[...document.querySelectorAll('.jexcel')].filter(g=>g.querySelector('.jexcel-header table thead tr:nth-child(2)')&&g.querySelector('.jexcel-content table tbody'));
    if(all.length!==1)return {error:'Expected one loaded Job Offers grid.'};
    const grid=all[0],header=grid.querySelector('.jexcel-header table thead tr:nth-child(2)'),body=grid.querySelector('.jexcel-content table tbody');
    const names=[...header.cells].map(c=>c.textContent.trim());
    const required=['ID','Job Offer Number','Candidate En Name','Contract Status'];
    if(required.some(n=>names.filter(x=>x===n).length!==1))return {error:'The grid does not have the required Job Offers columns.'};
    const ix=required.map(n=>names.indexOf(n));
    if(!body.rows.length||body.rows.length>500)return {error:'The loaded grid must contain 1–500 offers.'};
    const rows=[];
    for(const r of body.rows){
      if(r.cells.length!==names.length)return {error:'The CRM grid contains an incomplete row.'};
      const [id,ref,name,status]=ix.map(i=>r.cells[i]);
      // The observed CRM Contract Status column displays Active and Inactive.
      // The already accepted CRM CSV uses 0 (pending) and 1 (rejected).
      // Read only the CRM's displayed status; do not inspect hidden inputs
      // or depend on jExcel's internal dropdown value representation.
      const label=status.textContent.trim(),code=label==='Active'?'0':label==='Inactive'?'1':null;
      if(code===null)return {error:'The CRM grid contains an unrecognized contract status.'};
      rows.push({id:id.textContent.trim(),ref:ref.textContent.trim(),name:name.textContent.trim(),status:code});
    }
    return {rows};
  }catch{return {error:'The CRM grid could not be read safely.'};}
}
if(typeof module==='object'&&module.exports)module.exports=SafwatNexusReadGrid;
