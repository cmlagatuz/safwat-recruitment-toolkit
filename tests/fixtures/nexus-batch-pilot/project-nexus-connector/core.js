/* PROJECT NEXUS: parse only required CRM grid columns; no executable CSV content. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.SafwatNexus=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  const MAX_ROWS=500, MAX_BYTES=5*1024*1024, GUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, OFFER=/^JO\d{1,12}$/i;
  const clean=v=>String(v??'').trim();
  const idOf=v=>clean(v).replace(/^\{(.*)\}$/,'$1').toLowerCase();
  function normalizeRow(row){
    const id=idOf(row.id), ref=clean(row.ref).toUpperCase(), name=clean(row.name), status=clean(row.status);
    if(!GUID.test(id)||!OFFER.test(ref)||!name||name.length>180||status.length>30||/[\u0000-\u001f\u007f]/.test(name+status)) throw Error('Invalid offer ID, reference, candidate name or status.');
    return {id,ref,name,status};
  }
  function validate(rows){
    if(!Array.isArray(rows)||!rows.length||rows.length>MAX_ROWS)throw Error('Select 1–'+MAX_ROWS+' offer records.');
    const ids=new Set(), refs=new Set();
    return rows.map(raw=>{const row=normalizeRow(raw); if(ids.has(row.id)||refs.has(row.ref))throw Error('Duplicate CRM record ID or job offer number: '+row.ref);ids.add(row.id);refs.add(row.ref);return row;});
  }
  function parse(parsed){
    if(!parsed||parsed.errors?.length||Object.keys(parsed.meta?.renamedHeaders||{}).length)throw Error('CSV contains invalid or inconsistent rows. Export it again from the CRM.');
    const fields=parsed.meta?.fields||[];
    const headers=fields.map(v=>clean(v).replace(/^\uFEFF/,'').toLowerCase());
    const required=['id','job offer number','candidate en name','contract status'];
    if(required.some(k=>headers.filter(h=>h===k).length!==1))throw Error('Use the CRM Export All CSV with ID, Job Offer Number, Candidate En Name and Contract Status.');
    const get=(r,k)=>r[fields[headers.indexOf(k)]];
    return validate(parsed.data.map(r=>{
      const id=idOf(get(r,'id')); const link=get(r,'job offer link');
      // The grid may contain HTML with an onclick. Treat as plain data; never run it.
      if(link){const m=String(link).match(/openEntityWindowsURL\(\s*'new_joboffer'\s*,\s*'([^']+)'\s*\)/i);if(m&&idOf(m[1])!==id)throw Error('CRM link record ID does not match CSV ID.');}
      return {id,ref:get(r,'job offer number'),name:get(r,'candidate en name'),status:get(r,'contract status')};
    }));
  }
  const statusName=v=>/^(0|pending)$/i.test(v)?'Pending':/^(1|rejected)$/i.test(v)?'Rejected':'Other / unknown';
  function filename(row){
    const safe=row.name.normalize('NFC').replace(/[<>:"/\\|?*\u0000-\u001f\u007f]/g,'_').replace(/[. ]+$/g,'').slice(0,112).replace(/[. ]+$/g,'')||'Candidate';
    return row.ref+' - '+safe+'.pdf';
  }
  function recordUrl(row){
    const r=normalizeRow(row);const u=new URL('https://dev.excp.sa:5555/Safwat/main.aspx');
    u.searchParams.set('etc','10108');u.searchParams.set('extraqs','');u.searchParams.set('id','{'+r.id+'}');u.searchParams.set('newWindow','true');u.searchParams.set('pagetype','entityrecord');
    return u.href;
  }
  // The CRM itself currently emits both a seven-field signed link and a
  // five-field session link. The latter is allowed ONLY after capture of the
  // native Print Templates command, never from a CSV, workspace or old tab.
  function popupUrl(url,row,allowNativeSession=false){
    try{
      const u=new URL(url),p=u.searchParams,keys=['id','orglcid','orgname','typename','UID'];
      const signed=p.has('Time')||p.has('Sign');
      if(signed)keys.push('Time','Sign');else if(!allowNativeSession)return null;
      if(u.origin!=='https://dev.excp.sa:8002'||u.pathname.toLowerCase()!=='/generatedocument.aspx'||u.username||u.password||u.hash||[...p].length!==keys.length||keys.some(k=>p.getAll(k).length!==1||!p.get(k))||!GUID.test(idOf(p.get('id')))||!GUID.test(idOf(p.get('UID')))||idOf(p.get('id'))!==row.id||p.get('orgname')!=='Safwat'||p.get('orglcid')!=='1033'||p.get('typename')!=='new_joboffer')return null;
      return u.href;
    }catch{return null;}
  }
  function viewerUrl(url){
    try{const u=new URL(url);return u.origin==='https://dev.excp.sa:8002'&&/^\/PDFFiles\/PDFFile[A-Za-z0-9_-]{1,200}\.pdf$/i.test(u.pathname)&&!u.search&&!u.username&&!u.password?(u.hash='',u.href):null;}catch{return null;}
  }
  function downloadMatches(item,popup){
    // Correlate with the exact signed page, not just the host or a PDF filename.
    return !!popup&&(item.url===popup||item.referrer===popup||item.finalUrl===popup)&&
      /^application\/(?:pdf|octet-stream)(?:;|$)/i.test(item.mime||'')&&
      (/\.pdf$/i.test(item.filename||'')||/^application\/pdf(?:;|$)/i.test(item.mime||''));
  }
  return {MAX_ROWS,MAX_BYTES,parse,validate,normalizeRow,statusName,filename,recordUrl,popupUrl,viewerUrl,downloadMatches};
});
