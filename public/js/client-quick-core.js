/* R-05 per-candidate spreadsheet updates, without direct I/O. */
(function(root,factory){
  'use strict';
  const api=factory(typeof module==='object'&&module.exports?
    require('./client-bulk-core.js'):root.SafwatR05BulkCore);
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.SafwatR05QuickCore=api;
})(typeof window!=='undefined'?window:this,function(C){
  'use strict';
  if(!C)throw Error('R-05 bulk field registry unavailable');
  const key=s=>String(s==null?'':s).toUpperCase().replace(/[^A-Z0-9]/g,'');
  const fieldMap=new Map();
  for(const f of C.FIELDS){fieldMap.set(key(f.key),f.key);fieldMap.set(key(f.label),f.key);}
  fieldMap.set('POLICECLEARANCE', 'policeClearanceStatus');
  fieldMap.set('TASHEERSTATUS', 'tasheerStatus');
  // Old spreadsheets may still label this equivalent milestone Medical Fit.
  // Accept their headers but edit only the single displayed Medical Result.
  fieldMap.set('MEDICALFIT', 'dateMedicalResult');
  fieldMap.set('MEDICALFITDATE', 'dateMedicalResult');
  fieldMap.set('VISASTATUS', 'visa.statusVisa');
  fieldMap.set('VISAISSUEDDATE', 'visa.candidateVisaDate');
  fieldMap.set('VISAEXPIRYDATE', 'visa.candidateVisaExpiration');
  // Existing saved Excel templates remain accepted after the visible header
  // rename, but new templates use the current R-05 column names.
  fieldMap.set('AGENTOFFICE','agency');
  fieldMap.set('AGENCYOFFICE','agency');
  fieldMap.set('CONFIRMEDFLIGHT','confirmedFlightDate');
  fieldMap.set('CONFIRMEDFLIGHTDATE','confirmedFlightDate');
  fieldMap.set('TRAININGFINGERPRINT','trainingFingerStatus');
  fieldMap.set('TRAININGFINGER','trainingFingerStatus');
  fieldMap.set('MEDICALOUTSET','dateMedicalOutset');
  const passports=new Set(['PASSPORT','PASSPORTNO','PASSPORTNUMBER','PASSPORTID']);
  function parseDelimited(text){
    const src=String(text||'').replace(/\r\n?/g,'\n').trim();
    if(!src)return [];
    const sep=src.split('\n')[0].includes('\t')?'\t':',';
    const rows=[],row=[];let cell='',quoted=false;
    for(let i=0;i<src.length;i++){
      const ch=src[i];
      if(ch==='"'){
        if(quoted&&src[i+1]==='"'){cell+='"';i++;}
        else quoted=!quoted;
      }else if(ch===sep&&!quoted){row.push(cell);cell='';}
      else if(ch==='\n'&&!quoted){row.push(cell);rows.push(row.splice(0));cell='';}
      else cell+=ch;
    }
    if(quoted)throw Error('Unclosed quoted cell in pasted spreadsheet.');
    row.push(cell);rows.push(row);
    return rows;
  }
  function parseRows(rows){
    if(!Array.isArray(rows)||rows.length<2)throw Error('Paste headers and at least one applicant row.');
    const headers=rows[0].map(x=>String(x==null?'':x).trim());
    if(headers.length<2||headers.length>30)throw Error('The spreadsheet needs a passport column and at least one editable field.');
    const seen=new Set(),fields=[],passIndex=[];
    headers.forEach((header,i)=>{
      const name=key(header);
      if(passports.has(name)){passIndex.push(i);return;}
      if(!name)return;
      const field=fieldMap.get(name);
      if(!field)throw Error('Unrecognized column: '+header+'. Use the R-05 field labels.');
      if(seen.has(field))throw Error('Duplicate spreadsheet field: '+header);
      seen.add(field);fields.push({column:i,field});
    });
    if(passIndex.length!==1||!fields.length)throw Error('Include one Passport column and at least one supported field.');
    const updates=[],used=new Set();
    for(const raw of rows.slice(1)){
      const cells=Array.isArray(raw)?raw:[],passport=C.normalize(cells[passIndex[0]]);
      if(!passport&&!cells.some(x=>String(x==null?'':x).trim()))continue;
      if(!passport||!/^[A-Z0-9-]{3,30}$/.test(passport))throw Error('A data row has an invalid or missing passport.');
      if(used.has(passport))throw Error('Duplicate passport row: '+passport);
      used.add(passport);
      const ops=[];
      for(const col of fields){
        const val=String(cells[col.column]==null?'':cells[col.column]).trim();
        if(!val)continue;
        ops.push(val.toUpperCase()==='[CLEAR]'?
          {field:col.field,mode:'clear'}:{field:col.field,mode:'set',value:val});
      }
      if(ops.length)updates.push({passport,ops});
    }
    if(!updates.length)throw Error('No editable nonblank values were found. Use [CLEAR] only to deliberately clear a field.');
    if(updates.length>C.MAX_SELECTION)throw Error('Limit: '+C.MAX_SELECTION+' applicants per spreadsheet update.');
    return updates;
  }
  function preview(db,client,rows){
    const entries=parseRows(rows),changes=[];const matched=[];
    for(const item of entries){
      const result=C.findCandidates(db,client,item.passport);
      if(result.ambiguous.length)throw Error('Ambiguous passport: '+item.passport+'. Resolve duplicate candidates first.');
      if(result.matches.length!==1)throw Error('Passport not found in this client: '+item.passport+'. No applicants were modified.');
      const id=result.matches[0].id;
      const p=C.preview(db,client,[id],item.ops);
      changes.push(...p.changes);matched.push(id);
    }
    return {client,selectedCount:matched.length,changedCount:new Set(changes.map(x=>x.id)).size,changes};
  }
  return Object.freeze({parseDelimited,parseRows,preview});
});
