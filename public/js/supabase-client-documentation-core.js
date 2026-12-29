/* R-05 Level 2/3: authenticated staff-only visa/recruitment documentation viewer.
 * All values derive from existing records. This module never grants access,
 * uploads documents, writes to RTDB, or assumes missing events are complete. */
(function (root, factory) {
  'use strict';
  const core = (typeof module === 'object' && module.exports)
    ? require('./toolkit-core.js') : root.SafwatCore;
  const api = factory(core);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SafwatDocumentationCore = api;
})(typeof window !== 'undefined' ? window : this, function (C) {
  'use strict';
  if (!C) throw new Error('SafwatCore must load before the documentation tracker.');
  const unknown = 'Not recorded';
  const restricted = 'Restricted';
  const trim = value => String(value == null ? '' : value).trim().slice(0, 240);
  const date = value => C.isoDate(value) || '';
  const first = (record, keys) => {
    for (const key of keys) {
      const value = trim(record && record[key]);
      if (value) return value;
    }
    return '';
  };
  const firstDate = (record, keys) => {
    for (const key of keys) {
      const result = date(record && record[key]);
      if (result) return result;
    }
    return '';
  };
  const show = value => value || unknown;
  const clientOf = record => trim(record && record.client);
  const corporateSuffixes = new Set(['COMPANY','CO','LTD','LIMITED','LLC','INC','CORPORATION','CORP','ESTABLISHMENT','EST']);
  function clientCode(client) {
    const words = String(client || '').normalize('NFKC').match(/[\p{L}\p{N}]+/gu) || [];
    const useful = words.filter(word => !corporateSuffixes.has(word.toLocaleUpperCase('en')));
    const source = useful.length ? useful : words;
    if (source.length >= 3) {
      return source.slice(0,3).map(word=>Array.from(word)[0].toLocaleUpperCase('en')).join('');
    }
    if (source.length === 2) {
      const firstWord=Array.from(source[0].toLocaleUpperCase('en'));
      const secondWord=Array.from(source[1].toLocaleUpperCase('en'));
      return (firstWord.slice(0,2).join('')+secondWord[0]).padEnd(3,'X').slice(0,3);
    }
    return Array.from((source[0]||'CLT').toLocaleUpperCase('en')).slice(0,3).join('').padEnd(3,'X');
  }
  function svpState(record, stage) {
    // Only the recorded result/outset milestones or explicit in-progress stage
    // establish a status. Later stages do not automatically prove SVP completion.
    if (firstDate(record,['dateSvpResult'])) return 'Completed';
    if (firstDate(record,['dateSvpOutset']) ||
        /^SVP\/QVP ON PROGRESS$/i.test(stage)) return 'Ongoing';
    if (/^FOR SKILLS VERIFICATION APPOINTMENT$/i.test(stage)) return 'Scheduled';
    return unknown;
  }
  const compare = (a, b) => a.localeCompare(b, 'en', { sensitivity: 'base' });
  const same = (db, client) => {
    if (!db || !Array.isArray(db.recruitmentCases) || !Array.isArray(db.visaRecords)) {
      throw new Error('Load the authorized recruitment database to view tracking.');
    }
    const selected = trim(client);
    if (!selected) throw new Error('Choose exactly one client.');
    const cases = db.recruitmentCases.filter(row => row && clientOf(row) === selected)
      .sort((a, b) => compare(trim(a.id), trim(b.id)));
    const visas = db.visaRecords.filter(row => row && clientOf(row) === selected);
    if (!cases.length && !visas.length) throw new Error('No records belong to this client.');
    return { selected, cases, visas };
  };
  function linkedVisa(caseRow, visas) {
    const cid = trim(caseRow.id), vid = trim(caseRow.linkedVisaId);
    // An explicit 1:1 link must not conflict with the reciprocal link.
    const exact = vid ? visas.filter(v => trim(v.id) === vid &&
      (!trim(v.linkedRecruitmentCaseId) || trim(v.linkedRecruitmentCaseId) === cid)) : [];
    if (exact.length === 1) return exact[0];
    if (exact.length > 1) return null;
    const reverse = cid ? visas.filter(v => trim(v.linkedRecruitmentCaseId) === cid &&
      (!vid || trim(v.id) === vid)) : [];
    return reverse.length === 1 ? reverse[0] : null;
  }
  function buildRow(c, v, index, includeNames, reveal, selected) {
    const recordedDate = (record, keys) => show(firstDate(record, keys));
    const tracked = (record, keys) => show(first(record, keys));
    const privateText = (record, keys) => reveal ? tracked(record, keys) : restricted;
    const privateDate = (record, keys) => reveal ? recordedDate(record, keys) : restricted;
    const caseStage = tracked(c, ['stage']);
    const visaStatus = v ? tracked(v, ['statusVisa']) : 'Not linked';
    const name = includeNames ? show(first(c, ['name'])) : 'Hidden';
    return {
      ordinal: index,
      reference: 'Applicant ' + String(index + 1).padStart(3, '0'),
      clientReference: clientCode(selected) + '-' + String(index + 1).padStart(3, '0'),
      uid: reveal ? show(first(c, ['id'])) : 'Applicant ' + String(index + 1).padStart(3, '0'),
      name, position: tracked(c, ['position']), nationality: tracked(c, ['nationality']),
      svp: svpState(c,caseStage),
      passport: privateText(c, ['passport']),
      birthDate: privateDate(c, ['birthDate', 'dateOfBirth']),
      passportIssue: privateDate(c, ['passportIssueDate', 'passportDateOfIssue']),
      passportExpiry: privateDate(c, ['passportExpiryDate', 'passportExpirationDate']),
      medicalExpiry: privateDate(c, ['medicalExpiryDate']),
      // Medical Date is the recorded appointment/outset milestone, not the
      // medical-fit date or a date inferred from the recruitment stage.
      medicalDate: privateDate(c, ['dateMedicalOutset']),
      medicalStatus: tracked(c, ['medicalStatus']),
      police: tracked(c, ['policeClearanceStatus']),
      tasheer: tracked(c, ['tasheerStatus']),
      mofa: tracked(c, ['mofaStatus']),
      expectedStamp: recordedDate(c, ['expectedVisaStampingDate', 'expectedVisaStampDate']),
      actualStamp: v ? recordedDate(v, ['visaStampingDate', 'candidateVisaDate']) : unknown,
      individualVisa: v ? privateText(v, ['visaNumber']) : 'Not linked',
      visaExpiry: v ? recordedDate(v, ['candidateVisaExpiration']) : 'Not linked',
      training: tracked(c, ['trainingFingerStatus', 'biometricsStatus']),
      manpower: tracked(c, ['manpowerStatus']),
      probableFlight: recordedDate(c, ['probableFlightDate', 'expectedFlightDate']),
      confirmedFlight: recordedDate(c, ['confirmedFlightDate']),
      agency: show(first(c, ['agency']) || first(v, ['registeredAgencyName'])),
      stage: caseStage,
      visaStatus,
      // Prefer the canonical result. Fall back to a legacy Medical Fit Date
      // only if the canonical field is absent (an explicit null is a clear).
      medicalResult: privateDate(c, Object.prototype.hasOwnProperty.call(c,'dateMedicalResult')
        ? ['dateMedicalResult'] : ['medicalFitDate']),
      svpOutset: recordedDate(c, ['dateSvpOutset']),
      svpResult: recordedDate(c, ['dateSvpResult']),
      biometricsOutset: recordedDate(c, ['dateBioOutset']),
      biometricsResult: recordedDate(c, ['dateBioResult']),
      offerSent: recordedDate(c, ['dateOfferSent']),
      offerSigned: recordedDate(c, ['dateOfferSigned']),
      caseVisaIssued: recordedDate(c, ['dateVisaIssued']),
      arrival: show(firstDate(c, ['dateArrivalKsa']) || firstDate(v, ['arrivalDate'])),
      workStarted: recordedDate(c, ['dateWorkStarted']),
      recordUpdated: show(firstDate(c, ['updatedAt', 'createdAt', 'requestDate'])),
      qiwaDate: v ? recordedDate(v, ['qiwaVisaDate']) : 'Not linked',
      qiwaExpiry: v ? recordedDate(v, ['expirationDate']) : 'Not linked',
      visaCategory: v ? tracked(v, ['visaCategory']) : 'Not linked',
      // Sponsor ID is the recorded R-01 sponsorId, not the derived sponsor
      // classification (SAFWAT/CLIENT). Only expose an explicitly linked,
      // same-client visa to authenticated R-05 staff.
      sponsorId: v ? privateText(v, ['sponsorId']) : 'Not linked',
      sponsor: v ? tracked(v, ['sponsor']) : 'Not linked',
      mofaApplication: v ? privateText(v, ['mofaApplicationNumber']) : 'Not linked',
      visaDocument: v ? privateText(v, ['visaDocumentNumber']) : 'Not linked',
      visaDelegation: v ? privateText(v, ['visaDelegationNumber']) : 'Not linked',
      agencyDelegation: v ? privateText(v, ['agencyDelegationNumber']) : 'Not linked',
      visaPdfAvailable: !!(v && trim(v.visaCopyStoragePath) &&
        /^visas\/[A-Za-z0-9_-]{3,64}\/[A-Za-z0-9._-]{1,160}\.pdf$/i.test(trim(v.visaCopyStoragePath))),
      visaAttachment: v && trim(v.visaCopyStoragePath) ? 'Private visa PDF available to authorized staff' : 'None referenced'
    };
  }
  const columns = Object.freeze([
    ['uid', 'UID'], ['name', 'Name'], ['passport', 'Passport Number'],
    ['nationality', 'Nationality'], ['position', 'Position'],
    ['birthDate', 'Birth Date'], ['passportIssue', 'Passport Issue Date'],
    ['passportExpiry', 'Passport Expiry Date'],
    ['medicalDate', 'Medical Date'],
    ['medicalStatus', 'Medical Status'], ['police', 'Police Clearance'],
    ['mofaApplication', 'MOFA Application Number'],
    ['tasheer', 'Tasheer'], ['mofa', 'MOFA Status'],
    ['actualStamp', 'Visa Issued Date'],
    ['individualVisa', 'Individual Visa Number'], ['visaCategory', 'Visa Category'],
    ['visaExpiry', 'Candidate Visa Expiry'],
    ['svp', 'SVP/QVP'], ['training', 'Biometrics'], ['manpower', 'Manpower Status'],
    ['confirmedFlight', 'Deployment Date'], ['agency', 'Team Member'],
    ['stage', 'Recruitment Stage'], ['visaStatus', 'Visa Inventory Status']
  ]);
  function tracking(db, options) {
    const { selected, cases, visas } = same(db, options && options.client);
    const includeNames = !!(options && options.includeNames === true);
    const reveal = !!(options && options.revealIdentifiers === true);
    return {
      client: selected,
      columns,
      rows: cases.map((record, index) => buildRow(record, linkedVisa(record, visas), index, includeNames, reveal, selected)),
      count: cases.length, includeNames, revealIdentifiers: reveal
    };
  }
  const sections = Object.freeze([
    ['Applicant and recruitment', [
      ['uid', 'Source case ID / UID'], ['name', 'Candidate name'],
      ['position', 'Position'], ['nationality', 'Nationality'], ['stage', 'Recruitment Stage'],
      ['agency', 'Team Member'], ['recordUpdated', 'Last record activity']
    ]],
    ['Passport and clearance', [
      ['passport', 'Passport number'], ['birthDate', 'Date of birth'],
      ['passportIssue', 'Passport issued'], ['passportExpiry', 'Passport expires'],
      ['police', 'Police clearance'], ['medicalDate', 'Medical Date'],
      ['medicalStatus', 'Medical Status'], ['medicalResult', 'Medical result date'],
      ['tasheer', 'Tasheer'], ['training', 'Biometrics']
    ]],
    ['Visa processing', [
      ['visaStatus', 'Visa inventory status'],
      ['visaDocument', 'Visa Document Number'], ['sponsorId', 'Sponsor ID'],
      ['visaCategory', 'Visa category'], ['sponsor', 'Visa sponsor'],
      ['mofa', 'MOFA status'], ['mofaApplication', 'MOFA application number'],
      ['visaDelegation', 'Visa delegation number'], ['agencyDelegation', 'Agency delegation number'],
      ['actualStamp', 'Candidate visa date / stamping'],
      ['individualVisa', 'Individual visa number'], ['visaExpiry', 'Candidate visa expiry'],
      ['qiwaDate', 'Qiwa visa date'], ['qiwaExpiry', 'Qiwa visa expiry'],
      ['visaAttachment', 'Visa copy reference (no document download)']
    ]],
    ['Mobilization', [
      ['confirmedFlight', 'Deployment Date'], ['arrival', 'Recorded arrival'],
      ['offerSent', 'Offer sent'], ['offerSigned', 'Offer signed'],
      ['caseVisaIssued', 'Visa issued (case milestone)']
    ]]
  ]);
  function profile(db, options) {
    const model = tracking(db, options);
    const index = Number(options && options.ordinal);
    if (!Number.isSafeInteger(index) || index < 0 || index >= model.rows.length) {
      throw new Error('The selected applicant no longer belongs to this client.');
    }
    const row = model.rows[index];
    const groups = sections.map(([title, fields]) => ({
      title, fields: fields.map(([key, label]) => ({ key, label, value: row[key] }))
    }));
    // A timeline is *only* composed of validated, recorded dates.
    const events = [
      ['Offer sent', row.offerSent], ['Offer signed', row.offerSigned],
      ['Visa issued (case record)', row.caseVisaIssued],
      ['Candidate visa date (visa record)', row.actualStamp],
      ['Arrival', row.arrival]
    ].filter(event => C.isoDate(event[1])).map(([label, value]) => ({ label, date: value }))
      .sort((a, b) => a.date.localeCompare(b.date) || a.label.localeCompare(b.label));
    return { client: model.client, reference: row.reference, name: row.name,
      stage: row.stage, visaStatus: row.visaStatus, groups, events };
  }
  // An offline report is a local copy. It never fetches remote data or gains
  // a Firebase permission merely because it contains a client name.
  // The public-facing names for shared fields are also reused by the live
  // R-05 table; both views retain their independent privacy/access policies.
  const safeColumns = Object.freeze([
    ['clientReference','Applicant Reference',116],
    ['name','Name',190],
    ['passport','Passport Number',175],
    ['nationality','Nationality',118],
    ['position','Position',174],
    ['medicalDate','Medical Date',142],
    ['medicalStatus','Medical Status',144],
    ['police','Police Clearance',140],
    ['mofaApplication','MOFA Application Number',204],
    ['tasheer','Tasheer',126],
    ['svp','SVP/QVP',120],
    ['training','Biometrics',140],
    ['visaCategory','Visa Category',160],
    ['actualStamp','Visa Issued Date',148],
    ['visaExpiry','Candidate Visa Expiry',158],
    ['confirmedFlight','Deployment Date',150],
    ['agency','Team Member',248],
    ['stage','Recruitment Stage',194],
    ['visaPdfAvailable','View Visa',148],
    ['recordUpdated','Last Record Activity',150]
  ]);
  function progressStatus(value, key) {
    const text=String(value || '').trim();
    if (!text || ['Not recorded','Not linked','Restricted','Hidden'].includes(text))
      return { text:'Not recorded',tone:'neutral' };
    // Medical assessment is an independent, explicitly recorded status.
    // A date or later recruitment stage NEVER establishes medical clearance.
    if (key==='medicalStatus') {
      if (/^completed$/i.test(text)) return { text:'Completed',tone:'done' };
      if (/^reiterate$/i.test(text)) return { text:'Reiterate',tone:'pending' };
      if (/^unfit$/i.test(text)) return { text:'Unfit',tone:'bad' };
      return { text,tone:'neutral' }; // preserve historical unknown values
    }
    if (key==='stage') {
      // Preserve the precise recorded stage label; tone is only a visual aid.
      if (/^(deployed|work started)$/i.test(text)) return { text,tone:'done' };
      if (/(withdrawn|backout|unfit|reject|cancel|terminated|awol|end of service)/i.test(text))
        return { text,tone:'bad' };
      if (/^visa issued$/i.test(text)) return { text,tone:'done' };
      if (/(in progress|on progress|processing|ongoing)/i.test(text))
        return { text,tone:'ongoing' };
      if (/(^for |pending|appointment|hold|offer signing|awaiting)/i.test(text))
        return { text,tone:'pending' };
      return { text,tone:'neutral' };
    }
    if (/^(completed|complete|done|cleared|approved|verified|passed)$/i.test(text))
      return { text:'Completed',tone:'done' };
    if (/^(ongoing|on going|processing|in progress|on progress|under review)$/i.test(text))
      return { text:'Ongoing',tone:'ongoing' };
    if (/^(pending|awaiting|scheduled|for appointment)$/i.test(text))
      return { text:text.toLowerCase()==='scheduled'?'Scheduled':'Pending',tone:'pending' };
    return { text:text,tone:'neutral' };
  }
  // Keep this function self-contained: the identical, fixed source runs in
  // the offline report under a hash-pinned CSP. Never interpolate record data
  // into this script; options and labels are created via DOM text APIs only.
  function mountFilters(container, fields, onChange) {
    const doc=container.ownerDocument;
    const el=(tag,text,cls)=>{
      const n=doc.createElement(tag);
      if(text!==undefined)n.textContent=text;
      if(cls)n.className=cls;
      return n;
    };
    const button=(text,cls)=>{
      const n=el('button',text,cls);n.type='button';return n;
    };
    const option=(text,value)=>{
      const n=el('option',text);n.value=value;return n;
    };
    const normalPassport=value=>String(value||'').trim().replace(/\s+/g,'').toUpperCase();
    const valueOf=(row,key)=>String(row[key]||'Not recorded').trim()||'Not recorded';
    let rows=[],passports=new Set(),criteria=[];
    const passportLabel=el('label','Search passport numbers','tracker-passport-label');
    const passportInput=el('textarea',undefined,'tracker-passports');
    passportInput.rows=2;
    passportInput.placeholder='Enter or paste passport numbers';
    passportInput.autocomplete='off';passportInput.spellcheck=false;
    passportLabel.append(passportInput);
    const help=el('small','Exact match. Separate multiple numbers with spaces, commas or new lines.','tracker-filter-help');
    passportLabel.append(help);
    const criteriaHead=el('div','Filter criteria','tracker-criteria-title');
    const criteriaList=el('div',undefined,'tracker-criteria-list');
    const actions=el('div',undefined,'tracker-filter-actions');
    const add=button('+ Add another field','tracker-add-filter');
    const clearButton=button('Clear filters','tracker-clear-filter');
    actions.append(add,clearButton);
    container.append(passportLabel,criteriaHead,criteriaList,actions);
    container.hidden=false;
    function updatePassports(){
      passports=new Set(passportInput.value.split(/[\s,;|]+/).map(normalPassport).filter(Boolean));
    }
    function updateValues(criterion,retain){
      const key=criterion.field.value;
      const previous=retain?criterion.value.value:'';
      const values=key?[...new Set(rows.map(row=>valueOf(row,key)))].sort((a,b)=>a.localeCompare(b,undefined,{numeric:true})):[];
      // If a refresh removed the selected value, preserve the filter rather
      // than silently widening the results.
      if(previous&&!values.includes(previous))values.unshift(previous);
      criterion.value.replaceChildren(option('Set value',''),...values.map(v=>option(v,v)));
      criterion.value.disabled=!key;
      criterion.value.value=previous;
    }
    function addCriterion(){
      const line=el('div',undefined,'tracker-criterion');
      const field=el('select',undefined,'tracker-field');
      field.setAttribute('aria-label','Choose a field');
      field.append(option('Choose a field',''),...fields.map(([key,label])=>option(label,key)));
      const value=el('select',undefined,'tracker-value');
      value.setAttribute('aria-label','Set value');
      const remove=button('Remove','tracker-remove-filter');
      remove.setAttribute('aria-label','Remove criterion');
      const criterion={line,field,value};
      criteria.push(criterion);criteriaList.append(line);line.append(field,value,remove);
      updateValues(criterion,false);
      field.addEventListener('change',()=>{updateValues(criterion,false);onChange(false);});
      value.addEventListener('change',()=>onChange(false));
      remove.addEventListener('click',()=>{
        criteria=criteria.filter(item=>item!==criterion);line.remove();
        if(!criteria.length)addCriterion();
        onChange(false);
      });
      return field;
    }
    function clear(){
      passportInput.value='';passports=new Set();criteria=[];
      criteriaList.replaceChildren();addCriterion();
    }
    passportInput.addEventListener('input',()=>{updatePassports();onChange(false);});
    add.addEventListener('click',()=>addCriterion().focus());
    clearButton.addEventListener('click',()=>{clear();onChange(true);});
    clear();
    return {
      capture(){
        return {passports:passportInput.value,criteria:criteria.map(c=>[c.field.value,c.value.value])};
      },
      restore(saved){
        if(!Array.isArray(saved?.criteria))return;
        clear();
        passportInput.value=typeof saved.passports==='string'?saved.passports:'';
        updatePassports();
        for(const pair of saved.criteria){
          if(!Array.isArray(pair)||!fields.some(([key])=>key===pair[0]))continue;
          if(criteria.at(-1).field.value)addCriterion();
          const c=criteria.at(-1);
          c.field.value=pair[0];
          if(typeof pair[1]==='string'&&pair[1])c.value.add(option(pair[1],pair[1]));
          c.value.value=pair[1]||'';
          updateValues(c,true);
        }
      },
      setRows(next,reset){
        rows=next;
        if(reset)clear();
        else criteria.forEach(criterion=>updateValues(criterion,true));
      },
      matches(row){
        const passport=valueOf(row,'passport');
        if(passports.size&&(['Not recorded','Not linked','Restricted','Hidden'].includes(passport)||
            !passports.has(normalPassport(passport))))return false;
        return criteria.every(({field,value})=>!field.value||!value.value||valueOf(row,field.value)===value.value);
      }
    };
  }
  function initOfflineFilters() {
    const container=document.getElementById('reportFilters');
    const headers=[...document.querySelectorAll('thead th[data-tracker-key]')];
    const fields=headers.map(th=>[th.dataset.trackerKey,th.textContent.trim()]);
    const excluded=['passport'];
    const available=fields.filter(([key])=>!excluded.includes(key));
    const priority=['stage','position','agency','nationality','police','tasheer','training','medicalStatus','medicalDate','svp'];
    available.sort((a,b)=>(priority.includes(a[0])?priority.indexOf(a[0]):priority.length)-
      (priority.includes(b[0])?priority.indexOf(b[0]):priority.length));
    const records=[...document.querySelectorAll('tbody tr')].map(tr=>({
      tr,values:Object.fromEntries(fields.map(([key],i)=>[key,tr.cells[i].textContent.trim()]))
    }));
    const count=document.getElementById('reportFilterCount');
    const empty=document.getElementById('reportFilterEmpty');
    const filters=mountFilters(container,available,apply);
    function apply(){
      let visible=0;
      for(const {tr,values} of records){
        const match=filters.matches(values);
        tr.hidden=!match;
        if(match)visible++;
      }
      count.textContent='Showing '+visible+' of '+records.length+' applicants';
      empty.hidden=visible!==0;
    }
    filters.setRows(records.map(record=>record.values),true);
    apply();
  }
  // The executable bytes are invariant across all clients and reports.
  const offlineFilterScript=mountFilters.toString()+'\n('+initOfflineFilters.toString()+')();';
  const offlineFilterHash='MIvkdN6LRo4mUn2d+eNVZH/nN9hhaCONkXY/dcJrmb8=';
  function exportHtml(db, options) {
    const safeOptions=options||{};
    // The approved detailed report always includes the selected client's
    // passport and explicitly linked MOFA application number. Render ONLY
    // safeColumns: source IDs, nonapproved medical details, visa numbers, notes, and
    // unrelated clients remain excluded. Names and approved identifiers are included unconditionally.
    const report=tracking(db,{client:safeOptions.client,
      includeNames:true,revealIdentifiers:true});
    const h=C.escapeHtml;
    const statusKeys=new Set(['svp','police','tasheer','training','medicalStatus','stage']);
    // R-05 downloads are self-contained: images are prepared from the private
    // PDF in the authorized browser. No plugin, network, account, iframe,
    // object, external link or JavaScript is required to open a visa offline.
    const pdfPages=safeOptions.pdfPagesByOrdinal||{};
    const validatedPages={};
    let embeddedBytes=0;
    for(const row of report.rows){
      const pages=pdfPages[row.ordinal];
      if(!row.visaPdfAvailable||!Array.isArray(pages)||!pages.length||pages.length>30)continue;
      if(!pages.every(p=>typeof p==='string'&&
        /^data:image\/(?:jpeg|png);base64,[a-z0-9+/=]+$/i.test(p)))continue;
      embeddedBytes+=pages.reduce((size,p)=>size+p.length,0);
      if(embeddedBytes>60*1024*1024)throw Error('Portable report images exceed the 45 MB allowance.');
      validatedPages[row.ordinal]=pages;
    }
    const rows=report.rows.map(row=>'<tr>'+safeColumns.map(([key])=>{
      const raw=row[key];
      if (key==='visaPdfAvailable') {
        if (!validatedPages[row.ordinal]) return '<td><span class="muted">Not available in this copy</span></td>';
        // A simple same-document anchor opens full visa pages immediately;
        // it is NOT a details/dropdown or a browser's built-in PDF preview.
        return '<td><a class="visa-pdf-link" href="#visa-page-'+row.ordinal+
          '" aria-label="View visa for '+h(row.reference)+'">View</a></td>';
      }
      if (statusKeys.has(key)) {
        const status=progressStatus(raw,key);
        return '<td><span class="status '+status.tone+(key==='stage'?' stage':'')+'">'+h(status.text)+'</span></td>';
      }
      const cell=raw==='Restricted'||raw==='Hidden'?'Not recorded':raw;
      const absent=cell==null || cell==='' || cell==='Not linked' || cell==='Not recorded';
      return '<td'+(key==='agency'?' dir="auto"':'')+'>'+
        (absent?'<span class="muted">'+h(cell||'Not recorded')+'</span>':h(cell))+'</td>';
    }).join('')+'</tr>').join('');
    const previews=report.rows.filter(row=>validatedPages[row.ordinal]).map(row=>
      '<section id="visa-page-'+row.ordinal+'" class="visa-preview" role="dialog" aria-modal="true" aria-label="Visa for '+h(row.reference)+'">'+
      '<div class="visa-preview-panel"><div class="visa-preview-head"><strong>Visa · '+h(row.reference)+'</strong>'+
      '<a class="visa-preview-close" href="#report">Close</a></div>'+
      '<div class="visa-preview-pages">'+validatedPages[row.ordinal].map((page,i)=>
        '<figure><img loading="lazy" src="'+page+'" alt="Visa document page '+(i+1)+' for '+h(row.reference)+'">'+
        '<figcaption>Page '+(i+1)+' of '+validatedPages[row.ordinal].length+'</figcaption></figure>'
      ).join('')+'</div></div></section>').join('');
    const generated=new Intl.DateTimeFormat('en-GB',{
      timeZone:'Asia/Riyadh',dateStyle:'medium',timeStyle:'short'
    }).format(new Date());
    const styles="\n:root{color-scheme:light;--ink:#173044;--secondary:#53677c;--line:#dce5ee;--pale:#f3f7fb;--accent:#b48937}\n*{box-sizing:border-box}\nbody{margin:0;background:#f5f7fa;color:var(--ink);font:14px/1.5 system-ui,-apple-system,\"Segoe UI\",Arial,sans-serif}\n.report{max-width:1600px;margin:32px auto;padding:34px 36px;background:#fff;border:1px solid #e1e8f0;border-radius:14px;box-shadow:0 8px 34px #24384e0a}\n.report-head{padding-bottom:20px;border-bottom:3px solid var(--accent)}\n.eyebrow{font-size:11px;letter-spacing:.16em;font-weight:800;color:#80601e}\nh1{font-size:25px;line-height:1.2;margin:8px 0 17px;font-weight:780}\nh2{font-size:19px;margin:0;overflow-wrap:anywhere}\n.report-heading{display:flex;flex-wrap:wrap;gap:12px;align-items:center}\n.snapshot{display:inline-block;background:#edf3f9;color:#395575;padding:5px 11px;border-radius:100px;font-size:10px;font-weight:760;letter-spacing:.09em}\n.meta{font-size:12px;margin:10px 0 0;color:var(--secondary)}\n.guide{margin:20px 0 17px;padding:13px 17px;background:var(--pale);border-left:3px solid #5485b8;border-radius:0 8px 8px 0}\n.guide strong{font-size:13px}\n.guide p{margin:5px 0 0;color:#506780;font-size:12px;max-width:105ch}\n.table-scroll{width:100%;max-width:100%;overflow-x:auto;overflow-y:auto;max-height:72vh;border:1px solid var(--line);border-radius:9px;scrollbar-color:#8395a8 #f1f4f8}\n.table-scroll:focus-visible{outline:3px solid #3277c5;outline-offset:2px}\ntable{border-collapse:separate;border-spacing:0;table-layout:fixed;width:2985px;min-width:100%;font-size:12px}\ncaption{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap}\nth,td{vertical-align:middle;text-align:left;padding:12px 13px;border-bottom:1px solid var(--line);border-right:1px solid #e7edf3;overflow-wrap:anywhere;word-break:normal;white-space:normal}\nth:last-child,td:last-child{border-right:0}\nthead th{position:sticky;top:0;z-index:2;background:#193747;color:white;font-size:11px;line-height:1.4;font-weight:720}\ntbody td{background:#fff}\ntbody tr:nth-child(even) td{background:#f7f9fc}\ntbody tr:hover td{background:#edf4fa}\ntbody tr:last-child td{border-bottom:0}\n.muted{color:#697a8b;font-style:italic}\n.visa-pdf-link{color:#135d9e;text-decoration:underline;font-weight:700}\n.status{display:inline-flex;align-items:center;justify-content:center;border-radius:99px;font-weight:720;font-size:11px;line-height:1.2;padding:6px 10px;white-space:nowrap}\n.status.done{color:#096633;background:#d9f5e5}\n.status.ongoing{color:#205c9b;background:#deecfc}\n.status.pending{color:#8b5b13;background:#fff0ce}\n.status.bad{color:#9b2330;background:#ffe0e4}\n.status.stage{white-space:normal;text-align:center;max-width:182px;overflow-wrap:anywhere}\n.status.neutral{color:#54657a;background:#e9eef3}\nfooter{margin-top:18px;display:flex;gap:10px;justify-content:space-between;flex-wrap:wrap;color:#52687d;font-size:11px}\n.foot-secondary{color:#738498}\n@media(max-width:750px){body{background:white}.report{padding:16px;margin:0;border:0;border-radius:0;box-shadow:none}h1{font-size:21px}.table-scroll{max-height:74vh}footer{display:block}.foot-secondary{display:block;margin-top:7px}}\n@media print{@page{size:A2 landscape;margin:12mm}body{background:#fff;-webkit-print-color-adjust:exact;print-color-adjust:exact}.report{max-width:none;margin:0;padding:0;border:0;box-shadow:none}.table-scroll{overflow:visible;max-height:none;border:0}table{width:100%;min-width:0;font-size:10px}th,td{padding:5px 6px}thead th{position:static}tr{break-inside:avoid}footer{margin-top:10px}}\n";
    const previewStyles='\n.visa-preview{display:none;position:fixed;inset:0;z-index:99999;background:#102335e8;padding:14px;overflow:auto}.visa-preview:target{display:flex;align-items:flex-start;justify-content:center}.visa-preview-panel{background:#f0f3f7;width:min(100%,1050px);border-radius:10px;box-shadow:0 6px 40px #0008}.visa-preview-head{display:flex;justify-content:space-between;gap:18px;align-items:center;padding:12px 18px;position:sticky;top:0;background:#fff;border-bottom:1px solid #dce5ee;border-radius:10px 10px 0 0;z-index:2}.visa-preview-close{display:inline-block;padding:7px 17px;border-radius:7px;background:#173044;color:#fff;text-decoration:none;font-weight:700}.visa-preview-pages{max-height:calc(100vh - 100px);overflow:auto;padding:14px}.visa-preview-pages figure{margin:0 auto 16px;width:fit-content;max-width:100%;text-align:center}.visa-preview-pages img{display:block;max-width:100%;width:auto;height:auto;margin:auto;background:#fff;box-shadow:0 1px 6px #0003}.visa-preview-pages figcaption{color:#53677c;font-size:12px;margin:6px}.visa-pdf-link{display:inline-flex;padding:5px 12px;border-radius:6px;background:#e5effa;min-height:30px;align-items:center}.visa-pdf-link:focus-visible,.visa-preview-close:focus-visible{outline:3px solid #3277c5;outline-offset:2px}@media print{.visa-preview{display:none!important}}';
    const filterStyles='\n[hidden]{display:none!important}.tracker-filters{margin:0 0 12px;padding:15px;border:1px solid var(--line);border-radius:8px;background:var(--pale);display:grid;gap:10px}.tracker-passport-label{display:grid;gap:5px;font-weight:700;font-size:13px}.tracker-filter-help{font-size:11px;font-weight:400;color:var(--secondary)}.tracker-filters textarea,.tracker-filters select,.tracker-filters button{font:inherit;color:var(--ink);background:white;border:1px solid #adbdcc;border-radius:6px;padding:8px 10px;min-width:0;max-width:100%}.tracker-filters textarea{width:100%;resize:vertical}.tracker-criteria-title{font-size:13px;font-weight:700}.tracker-criteria-list{display:grid;gap:8px}.tracker-criterion{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr) auto;gap:8px}.tracker-filters button{cursor:pointer;font-size:12px;font-weight:650}.tracker-filters button:hover{background:#e4edf5}.tracker-filter-actions{display:flex;flex-wrap:wrap;gap:8px}.tracker-filters :focus-visible{outline:2px solid #3277c5;outline-offset:2px}.tracker-filter-count{margin:8px 0;font-size:12px;color:var(--secondary)}.tracker-filter-empty{padding:14px;border:1px solid var(--line);border-radius:6px;color:var(--secondary)}@media(max-width:550px){.tracker-criterion{grid-template-columns:minmax(0,1fr)}.tracker-remove-filter{justify-self:start}}@media print{.tracker-filters{display:none!important}}';
    return '<!doctype html><html lang="en"><head><meta charset="utf-8">'+
      '<meta name="viewport" content="width=device-width,initial-scale=1">'+
      '<meta http-equiv="Content-Security-Policy" content="default-src &#39;none&#39;; script-src &#39;sha256-'+offlineFilterHash+'&#39;; style-src &#39;unsafe-inline&#39;; img-src data:; base-uri &#39;none&#39;; form-action &#39;none&#39;">'+
      '<title>SAFWAT · '+h(report.client)+' · Visa and Recruitment Tracker</title>'+
      '<style>'+styles+filterStyles+previewStyles+'</style></head><body><main class="report" id="report">'+
      '<header class="report-head"><div class="eyebrow">SAFWAT · CLIENT STATUS</div>'+
      '<h1>Visa and Recruitment Tracker</h1><div class="report-heading">'+
      '<h2>'+h(report.client)+'</h2><span class="snapshot">OFFLINE SNAPSHOT</span></div>'+
      '<p class="meta">Generated '+h(generated)+' Riyadh · '+report.count+
      ' applicant'+(report.count===1?'':'s')+' · This copy does not update automatically.</p></header>'+
      '<section class="guide" aria-label="Report information"><strong>Reading this report</strong>'+
      '<p>Information comes from recorded Safwat recruitment cases and explicitly linked visa records. '+
      'Missing status or dates do not mean completion. This report includes names, passport, Medical Date, Medical Status and linked MOFA application numbers; verify recipient authorization before sharing. Select View to open the included visa document directly. Preview pages are embedded images that work offline without browser PDF extensions or a Safwat login. Share only with authorized recipients.</p></section>'+
      '<section id="reportFilters" class="tracker-filters" aria-label="Applicant filters" hidden></section>'+
      '<p id="reportFilterCount" class="tracker-filter-count" role="status" aria-live="polite"></p>'+
      '<p id="reportFilterEmpty" class="tracker-filter-empty" hidden>No applicants match the current filters. Clear filters to see all applicants.</p>'+
      '<div class="table-scroll" role="region" tabindex="0" aria-label="Applicant tracker; scroll horizontally to see every column">'+
      '<table><caption>Applicant tracker for '+h(report.client)+'</caption><colgroup>'+
      safeColumns.map(([key,,width])=>'<col class="col-'+h(key)+'" style="width:'+width+'px">').join('')+
      '</colgroup><thead><tr>'+safeColumns.map(([key,label])=>'<th scope="col" data-tracker-key="'+h(key)+'">'+h(label)+'</th>').join('')+
      '</tr></thead><tbody>'+rows+'</tbody></table></div>'+
      '<footer>Confidential status report · Share only with an authorized recipient.'+
      '<span class="foot-secondary">For continuous updates, use an approved authenticated Safwat live view instead of forwarding this offline file.</span>'+
      '</footer></main>'+previews+'<script>'+offlineFilterScript+'</script></body></html>';
  }
  return Object.freeze({ columns, safeColumns, clientCode, tracking, profile, progressStatus, mountFilters, exportHtml });
});
