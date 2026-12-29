(() => {
  'use strict';
  const shared={client:'Client',passport:'Passport number',nationality:'Nationality',gender:'Gender',visaCategory:'Visa category'};
  const fields={
    visa:{fullName:'Name',...shared,statusVisa:'Visa status',visaDocumentNumber:'Visa document number',visaNumber:'Visa number',
      companyName:'Company',sponsorId:'Sponsor ID',crNumber:'CR number',stampingCity:'Stamping city',
      qiwaVisaDate:'Qiwa visa date',expirationDate:'Qiwa expiry',candidateVisaDate:'Visa issued date',
      candidateVisaExpiration:'Candidate visa expiry',visaStampingDate:'Visa stamping date',arrivalDate:'Arrival date',
      mofaApplicationNumber:'MOFA application number',visaDelegationNumber:'Visa delegation number',
      agencyDelegationNumber:'Agency delegation number',registeredAgencyName:'Agency',enjazAgencyName:'Enjaz agency',
      ratifiedBy:'Ratified by',ratificationDate:'Ratification date',notes:'Notes'},
    case:{name:'Candidate name',...shared,position:'Position',recruitmentType:'Recruitment type',stage:'Recruitment stage',agency:'Agency',
      email:'Email',phone:'Phone',iqama:'Iqama',iban:'IBAN',birthDate:'Birth date',passportIssueDate:'Passport issue date',
      passportExpiryDate:'Passport expiry date',requestDate:'Request date',selectionDate:'Selection date',
      dateOfferSent:'Offer sent',dateOfferSigned:'Offer signed',dateMedicalOutset:'Medical date',dateMedicalResult:'Medical result',
      medicalExpiryDate:'Medical expiry',medicalStatus:'Medical status',policeClearanceStatus:'Police clearance',tasheerStatus:'Tasheer',
      mofaStatus:'MOFA status',trainingFingerStatus:'Biometrics',dateSvpOutset:'SVP/QVP outset',dateSvpResult:'SVP/QVP result',
      dateBioOutset:'Biometrics outset',dateBioResult:'Biometrics result',dateVisaIssued:'Visa issued (milestone)',
      confirmedFlightDate:'Deployment date',dateArrivalKsa:'Arrival in KSA',dateArrivedAccommodation:'Arrived in accommodation',
      dateWorkStarted:'Work start',basicSalary:'Basic salary',foodAllowance:'Food allowance',housingAllowance:'Housing allowance',
      transportationAllowance:'Transport allowance',specialAllowance:'Special allowance',notes:'Notes'}
  };
  const choices={statusVisa:['UNUSED','ALLOCATED','USED','CANCELLED','EXPIRED'],
    recruitmentType:['LOCAL_TRANSFER','OVERSEAS_ENDORSED','OVERSEAS_SOURCED','OVERSEAS_UNSPECIFIED'],
    medicalStatus:['Pending','Ongoing','Completed','Reiterate','Unfit'],gender:['MALE','FEMALE']};
  const status=['Pending','Ongoing','Processing','Completed'];
  const mass=new Set(['client','position','nationality','gender','stage','agency','statusVisa','visaCategory','stampingCity',
    'registeredAgencyName','recruitmentType','medicalStatus','policeClearanceStatus','tasheerStatus','mofaStatus','trainingFingerStatus',
    'confirmedFlightDate','dateArrivalKsa','dateWorkStarted','dateOfferSent','dateOfferSigned','expirationDate','qiwaVisaDate','notes']);
  const partner=item=>item.linked&&({kind:item.kind==='visa'?'case':'visa',record:item.linked,rowNo:item.partnerNo,linked:item.record,partnerNo:item.rowNo});
  const rowKey=item=>item.kind+'-'+item.rowNo;
  const isDate=key=>/^(date[A-Z]|.*Date$|candidateVisaExpiration$)/.test(key);
  const salary=key=>/Salary$|Allowance$/.test(key);
  function change(item,patch){
    const {record:r,kind,rowNo}=item,before={};
    if(!r)return {create:true,kind,patch,before};
    if(!Number.isSafeInteger(rowNo))throw Error('Refresh to verify the record position.');
    for(const k of Object.keys(patch))before[k]=r[k]??null;
    return {kind,rowNo,id:r.id,client:r.client,createdAt:r.createdAt,candidateProfileId:r.candidateProfileId,before,patch};
  }
  window.SafwatRecordEditor=({el,button,modal,profile,canEdit,options,sync,show})=>{
    function open(items,onDone){
      if(!canEdit()||!items.length)return;
      const item=items[0],kind=item.kind,visa=kind==='visa',r=item.record||{},create=!item.record,bulk=items.length>1;
      const d=modal(),title=bulk?'Edit '+items.length+' records':(create?'Add ':'Edit ')+(visa?'visa':'candidate');
      d.classList.add('sr-editor');
      d.append(el('h2',title),el('p',bulk?'Only the selected fields will change on every selected record.':r.id||'New record'));
      const form=el('form'),grid=el('div',null,'sr-form'),controls=new Map(),ctx=options();
      d.append(form);form.append(grid);
      const admin=profile().role==='admin',superAdmin=profile().verifiedRole==='super_admin';
      const defaults=visa?{statusVisa:'UNUSED'}:{stage:'PENDING OFFER LETTER',recruitmentType:'OVERSEAS_SOURCED'};
      if(create&&item.preset)defaults.client=item.preset;
      for(const [key,label] of Object.entries(fields[kind])){
        if(bulk&&!mass.has(key))continue;
        const raw=bulk?'':String((create?defaults[key]:r[key])??'');
        const wrap=el('label'),line=el('span',label);
        let options=choices[key]||(/Status$/.test(key)?status:null);
        if(key==='stage')options=[...window.getStageOptions?.(null,raw)||[],...ctx.stage||[]];
        const f=el(options?'select':key==='notes'?'textarea':'input');
        f.name=key;f.autocomplete='off';
        if(options){
          for(const value of new Set(['',...options,raw]))f.add(new Option(value||'Select…',value));
        }else if(isDate(key))f.type='date';
        else if(salary(key)){f.type='number';f.min='0';f.step='0.01';}
        else if(ctx[key]?.length){
          const list=el('datalist');list.id='se-'+key;f.setAttribute('list',list.id);
          for(const v of ctx[key])if(v!=='Not recorded')list.append(new Option(v,v));
          wrap.append(list);
        }
        f.value=isDate(key)&&/^\d{4}-\d\d-\d\d/.test(raw)?raw.slice(0,10):raw;
        if(create&&(key==='client'||(visa?['statusVisa','visaDocumentNumber']:['name','stage']).includes(key)))f.required=true;
        if(key==='client'&&create&&item.preset)f.readOnly=true;
        if(key==='client'&&!create&&!admin&&(!visa||bulk||item.linked))f.disabled=true;
        let tick;
        if(bulk){
          tick=el('input');tick.type='checkbox';tick.disabled=f.disabled;
          tick.onchange=()=>{f.disabled=!tick.checked;};f.disabled=true;line.prepend(tick);
        }
        wrap.append(line,f);grid.append(wrap);
        controls.set(key,{f,original:f.value,tick});
      }
      const review=el('div'),reason=el('input'),notice=el('p'),ack=el('input'),approval=el('label');
      reason.placeholder='Reason for Client correction (at least 8 characters)';ack.type='checkbox';
      approval.append(ack,' Include the linked records listed above in this Client correction.');
      const hasPartner=items.some(i=>i.linked);
      review.append(notice);if(!superAdmin)review.append(reason);if(hasPartner)review.append(approval);
      form.append(review);
      const correction=()=>{
        const c=controls.get('client');
        return !create&&(bulk?c.tick?.checked:c.f.value.trim()!==c.original)&&(bulk||!visa||hasPartner);
      };
      const explain=()=>{
        review.hidden=!correction();
        notice.textContent='Save Client corrections separately. '+(hasPartner?'Linked records will move together: '+items.filter(i=>i.linked).map(i=>i.linked.id).join(', '):'Choose an existing Client.');
      };
      form.oninput=explain;explain();
      const error=el('p',null,'sr-error');error.setAttribute('role','alert');
      const tools=el('div',null,'sr-tools'),save=el('button',bulk?'Save selected':'Save changes','primary');save.type='submit';
      tools.append(save,button('Cancel',()=>d.close()));
      if(!bulk&&!create)tools.append(button('Record tools',()=>{
        if([...controls.values()].every(({f,original})=>f.value===original)||confirm('Discard unsaved edits to open record tools?'))show(item);
      }));
      form.append(error,tools);
      form.onsubmit=e=>{
        e.preventDefault();
        try{
          const patch={};
          for(const [k,{f,original,tick}] of controls){
            if(f.disabled||(!create&&!tick&&f.value===original)||create&&!f.value)continue;
            const val=f.value.trim();
            patch[k]=salary(k)?Number(val):['passport','nationality','position','visaCategory'].includes(k)?val.toUpperCase():val;
          }
          if(!Object.keys(patch).length)throw Error('Choose a field to change.');
          const moved=correction(),targets=new Map();
          if(moved&&Object.keys(patch).length!==1)throw Error('Save the Client correction separately from other fields.');
          if(moved&&hasPartner&&!ack.checked)throw Error('Review the linked records first.');
          if(moved&&!superAdmin&&reason.value.trim().length<8)throw Error('Provide a reason for the correction.');
          for(const i of items){
            if(moved&&patch.client===i.record.client)continue;
            targets.set(rowKey(i),i);
            if(moved&&i.linked)targets.set(rowKey(partner(i)),partner(i));
          }
          if(targets.size>100)throw Error('Select at most 100 records including linked partners.');
          const changes=[];
          for(const i of targets.values()){
            const updates=Object.fromEntries(Object.entries(patch).filter(([k,v])=>create||i.record[k]!==v));
            if(!Object.keys(updates).length)continue;
            const next={...i.record,...updates};
            if(Object.hasOwn(updates,'client')&&!next.client)throw Error('Choose a Client.');
            if(visa&&next.statusVisa==='USED'&&['statusVisa','fullName','passport'].some(k=>k in updates)&&(!next.fullName||!next.passport))throw Error('Used visas require a name and passport.');
            changes.push(change(i,updates));
          }
          if(!changes.length)throw Error('No fields changed.');
          sync.enqueue(changes,moved?reason.value.trim():undefined);onDone?.();d.close();
        }catch(err){error.textContent=err.message;}
      };
    }
    function addMany(kind,preset){
      const visa=kind==='visa',d=modal(),text=el('textarea'),error=el('p');
      const keys=visa?['client','visaDocumentNumber','visaCategory','nationality','statusVisa','fullName','passport']:
        ['client','name','passport','nationality','position','stage','agency'];
      if(preset)keys.shift();
      text.rows=8;text.style.width='100%';text.placeholder=keys.map(k=>fields[kind][k]).join('\t');
      d.append(el('h2',visa?'Add visas':'Add candidates'),el('p','Paste up to 100 rows from a spreadsheet without headings, in this order.'),el('strong',keys.map(k=>fields[kind][k]).join(' · ')),text,error);
      const submit=button('Review rows',()=>{
        try{
          const rows=text.value.replace(/\r/g,'').split('\n').filter(x=>x.trim());
          if(!rows.length||rows.length>100)throw Error('Paste 1–100 rows.');
          const changes=rows.map((row,i)=>{
            const cells=row.split('\t').map(s=>s.trim());
            if(cells.length>keys.length||!cells[0]||!cells[1])throw Error('Check the columns in row '+(i+1));
            const patch=Object.fromEntries(keys.map((k,j)=>[k,cells[j]||'']));
            if(preset)patch.client=preset;
            if(visa){
              patch.statusVisa=patch.statusVisa.toUpperCase()||'UNUSED';
              if(!choices.statusVisa.includes(patch.statusVisa)||patch.statusVisa==='USED'&&(!patch.fullName||!patch.passport))throw Error('Verify status, passport and name in row '+(i+1));
            }else{patch.stage||='PENDING OFFER LETTER';patch.recruitmentType='OVERSEAS_SOURCED';}
            return change({kind},patch);
          });
          if(!confirm('Add '+changes.length+' new records? Check for duplicates before confirming.'))return;
          sync.enqueue(changes);d.close();
        }catch(err){error.textContent=err.message;}
      });
      d.append(submit);
    }
    const quickFields=Object.entries(fields.case).filter(([k])=>mass.has(k)&&k!=='client');
    return {open,partner,addMany,quickFields,change,isDate,fields,choices,salary};
  };
})();
