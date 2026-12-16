/* Client-scoped R-05 bulk selection and patch planning. No IO, credentials or RTDB writes. */
(function(root,factory){
  'use strict';
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.SafwatR05BulkCore=api;
})(typeof window!=='undefined'?window:this,function(){
  'use strict';
  const MAX_SELECTION=200;
  const CHOICES=['Pending','Ongoing','Processing','Completed','Approved','Rejected','On Hold'];
  const MEDICAL_CHOICES=['Completed','Reiterate','Unfit'];
  const FIELDS=Object.freeze([
    {key:'stage',label:'Recruitment Stage',type:'stage',owner:'case'},
    {key:'position',label:'Position',type:'text',owner:'case'},
    {key:'agency',label:'Team Member',type:'text',owner:'case'},
    {key:'policeClearanceStatus',label:'Police Clearance',type:'choice',owner:'case'},
    {key:'tasheerStatus',label:'Tasheer',type:'choice',owner:'case'},
    {key:'mofaStatus',label:'MOFA Processing Status',type:'choice',owner:'case'},
    {key:'trainingFingerStatus',label:'Biometrics',type:'choice',owner:'case'},
    {key:'medicalStatus',label:'Medical Status',type:'medicalStatus',owner:'case'},
    {key:'medicalFitDate',label:'Medical Fit Date',type:'date',owner:'case'},
    {key:'medicalExpiryDate',label:'Medical Expiry Date',type:'date',owner:'case'},
    {key:'dateMedicalOutset',label:'Medical Date',type:'date',owner:'case'},
    {key:'dateMedicalResult',label:'Medical Result',type:'date',owner:'case'},
    {key:'dateSvpOutset',label:'SVP/QVP Outset',type:'date',owner:'case'},
    {key:'dateSvpResult',label:'SVP/QVP Result',type:'date',owner:'case'},
    {key:'dateBioOutset',label:'Biometrics Outset',type:'date',owner:'case'},
    {key:'dateBioResult',label:'Biometrics Result',type:'date',owner:'case'},
    {key:'dateOfferSent',label:'Offer Sent',type:'date',owner:'case'},
    {key:'dateOfferSigned',label:'Offer Signed',type:'date',owner:'case'},
    {key:'probableFlightDate',label:'Probable Flight Date',type:'date',owner:'case'},
    {key:'confirmedFlightDate',label:'Deployment Date',type:'date',owner:'case'},
    {key:'dateArrivalKsa',label:'Arrival in KSA',type:'date',owner:'case'},
    {key:'dateArrivedAccommodation',label:'Arrival at Accommodation',type:'date',owner:'case'},
    {key:'dateWorkStarted',label:'Work Started',type:'date',owner:'case'},
    {key:'visa.statusVisa',label:'Linked Visa Status (R-01)',type:'visaStatus',owner:'visa'},
    {key:'visa.candidateVisaDate',label:'Linked Visa Issued Date (R-01)',type:'date',owner:'visa'},
    {key:'visa.candidateVisaExpiration',label:'Linked Visa Expiry Date (R-01)',type:'date',owner:'visa'}
  ]);
  const byKey=new Map(FIELDS.map(f=>[f.key,f]));
  const normalize=val=>String(val==null?'':val).trim().replace(/\s+/g,'').toUpperCase();
  const has=(obj,key)=>Object.prototype.hasOwnProperty.call(obj,key);
  function parsePassports(text){
    const tokens=String(text||'').split(/[\s,;|]+/).map(normalize);
    const all=[],invalid=[],duplicates=[],seen=new Set();
    const headers=new Set(['PASSPORT','PASSPORT#','PASSPORTNO','NUMBER','NO','NO.','#','PASSPORTNUMBER']);
    for(const token of tokens){
      if(!token||headers.has(token)||/^[-:]+$/.test(token))continue;
      if(!/^[A-Z0-9-]{3,30}$/.test(token)){invalid.push(token);continue;}
      if(seen.has(token)){if(!duplicates.includes(token))duplicates.push(token);continue;}
      seen.add(token);all.push(token);
    }
    return {passports:all,duplicates,invalid};
  }
  function findCandidates(db,client,text){
    if(!client||!Array.isArray(db?.recruitmentCases))throw Error('Select a loaded client first.');
    const parsed=parsePassports(text),index=new Map();
    for(const rec of db.recruitmentCases){
      if(!rec||String(rec.client||'').trim()!==client)continue;
      const p=normalize(rec.passport);if(!p)continue;
      if(!index.has(p))index.set(p,[]);
      index.get(p).push(rec);
    }
    const matches=[],missing=[],ambiguous=[];
    for(const passport of parsed.passports){
      const records=index.get(passport)||[];
      if(records.length===1)matches.push({passport,id:records[0].id,name:records[0].name||'',position:records[0].position||''});
      else if(records.length===0)missing.push(passport);
      else ambiguous.push({passport,count:records.length});
    }
    return {...parsed,matches,missing,ambiguous};
  }
  function stageValues(db){
    const values=new Set(['PENDING OFFER LETTER','OFFER SIGNING','FOR MEDICAL APPOINTMENT','MEDICAL ON PROGRESS','FOR SKILLS VERIFICATION APPOINTMENT','SVP/QVP ON PROGRESS','FOR BIOMETRICS APPOINTMENT','Biometrics in Progress and Consular Submission','Visa Issued','DEPLOYED','ON HOLD','WITHDRAWN/BACKOUT','UNFIT','REJECTED','CANCELLED','AWOL','TERMINATED','END OF SERVICE']);
    for(const row of db.recruitmentCases||[])if(row?.stage)values.add(String(row.stage));
    for(const stage of db.customStages||[])if(stage)values.add(String(stage));
    return [...values];
  }
  function validDate(value){
    if(!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;
    const d=new Date(value+'T00:00:00Z');
    return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===value;
  }
  function validateOperations(db,ops){
    if(!Array.isArray(ops)||!ops.length)throw Error('Choose at least one field to update.');
    const keys=new Set(),out=[];
    for(const op of ops){
      const field=byKey.get(op?.field);
      if(!field||keys.has(field.key))throw Error('An invalid or duplicate update field was selected.');
      keys.add(field.key);
      if(op.mode!=='set'&&op.mode!=='clear')throw Error('Select Set value or Clear value explicitly.');
      if(op.mode==='clear'){out.push({field,mode:'clear',value:field.type==='date'?null:''});continue;}
      const val=String(op.value==null?'':op.value).trim();
      if(!val)throw Error('Enter a value for '+field.label+', or choose Clear value.');
      if(val.length>240)throw Error(field.label+' exceeds the permitted length.');
      if(field.type==='date'&&!validDate(val))throw Error('Enter a valid YYYY-MM-DD date for '+field.label+'.');
      if(field.type==='choice'&&!CHOICES.includes(val))throw Error('Choose a supported status for '+field.label+'.');
      const medical=field.type==='medicalStatus'
        ?MEDICAL_CHOICES.find(choice=>choice.toLowerCase()===val.toLowerCase()):null;
      if(field.type==='medicalStatus'&&!medical)
        throw Error('Medical Status must be Completed, Reiterate or Unfit.');
      if(field.type==='visaStatus'&&!['UNUSED','ALLOCATED','USED','EXPIRED','CANCELLED'].includes(val))throw Error('Choose a supported visa status.');
      if(field.type==='stage'&&!stageValues(db).includes(val))throw Error('Choose an existing recruitment stage.');
      out.push({field,mode:'set',value:medical||val});
    }
    return out;
  }
  function linkedVisa(db,client,rec){
    const visas=(db.visaRecords||[]).filter(v=>v&&String(v.client||'').trim()===client);
    const direct=rec.linkedVisaId?visas.filter(v=>v.id===rec.linkedVisaId&&(!v.linkedRecruitmentCaseId||v.linkedRecruitmentCaseId===rec.id)):[];
    if(direct.length===1)return direct[0];if(direct.length>1)return null;
    const reverse=visas.filter(v=>v.linkedRecruitmentCaseId===rec.id&&(!rec.linkedVisaId||v.id===rec.linkedVisaId));
    return reverse.length===1?reverse[0]:null;
  }
  function preview(db,client,ids,ops){
    if(!db||!Array.isArray(db.recruitmentCases)||!Array.isArray(db.visaRecords)||!client)throw Error('Load an authorized client database.');
    const selected=[...new Set(ids||[])];
    if(!selected.length)throw Error('Select at least one matched applicant.');
    if(selected.length>MAX_SELECTION)throw Error('Maximum '+MAX_SELECTION+' applicants per batch. Split the selection.');
    const operations=validateOperations(db,ops);
    const candidates=new Map(db.recruitmentCases.filter(r=>r&&String(r.client||'').trim()===client).map(r=>[r.id,r]));
    const changes=[];const touched=new Set();
    for(const id of selected){
      const rec=candidates.get(id);if(!rec)throw Error('Selection is stale or belongs to another client. Search again.');
      const needsVisa=operations.some(o=>o.field.owner==='visa');
      const visa=needsVisa?linkedVisa(db,client,rec):null;
      if(needsVisa&&!visa)throw Error('Applicant '+id+' has no unambiguous linked visa; remove visa fields or resolve the link first.');
      for(const op of operations){
        const target=op.field.owner==='visa'?visa:rec;
        const key=op.field.key.startsWith('visa.')?op.field.key.slice(5):op.field.key;
        const previous=target[key],next=op.value;
        if(String(previous==null?'':previous)===String(next==null?'':next))continue;
        changes.push({id,owner:op.field.owner,targetId:target.id,field:key,label:op.field.label,before:previous,after:next,existed:has(target,key)});
        touched.add(id);
      }
    }
    return {client,selectedCount:selected.length,changedCount:touched.size,changes};
  }
  function apply(db,plan,now){
    if(!db||!plan||!Array.isArray(plan.changes))throw Error('Invalid preview.');
    const snapshots=new Map(),undo=[];
    const stamp=now||new Date().toISOString();
    for(const ch of plan.changes){
      const pool=ch.owner==='visa'?db.visaRecords:db.recruitmentCases;
      const obj=pool.find(r=>r.id===ch.targetId);
      if(!obj)throw Error('A selected record disappeared. Preview again.');
      if(String(obj[ch.field]==null?'':obj[ch.field])!==String(ch.before==null?'':ch.before))throw Error('A selected record changed. Preview again.');
    }
    for(const ch of plan.changes){
      const pool=ch.owner==='visa'?db.visaRecords:db.recruitmentCases;
      const obj=pool.find(r=>r.id===ch.targetId);
      if(!snapshots.has(obj))snapshots.set(obj,{existed:has(obj,'updatedAt'),value:obj.updatedAt});
      undo.push({obj,key:ch.field,existed:has(obj,ch.field),value:obj[ch.field]});
      obj[ch.field]=ch.after;
      obj.updatedAt=stamp;
    }
    return function rollback(){
      for(const r of undo.reverse()){if(r.existed)r.obj[r.key]=r.value;else delete r.obj[r.key];}
      for(const [obj,s] of snapshots){if(s.existed)obj.updatedAt=s.value;else delete obj.updatedAt;}
    };
  }
  return Object.freeze({MAX_SELECTION,FIELDS,CHOICES,MEDICAL_CHOICES,normalize,parsePassports,findCandidates,stageValues,preview,apply});
});
