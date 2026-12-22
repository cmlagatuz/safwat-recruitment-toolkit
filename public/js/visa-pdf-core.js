/* R-05 visa PDF attachment reference. This does NOT upload to cloud storage.
 * Existing visa PDFs remain in the user's selected File System Access folder.
 * Never embed PDF bytes, file paths or storage tokens into downloaded reports. */
(function(root,factory){
  'use strict';
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.SafwatVisaPdfCore=api;
})(typeof window!=='undefined'?window:this,function(){
  'use strict';
  const MAX_BYTES=15*1024*1024;
  const str=value=>String(value==null?'':value).trim();
  const same=(a,b)=>str(a)===str(b);
  const isPdfName=name=>/\.pdf$/i.test(str(name));
  function linkedVisa(db,client,record){
    if(!db||!Array.isArray(db.recruitmentCases)||!Array.isArray(db.visaRecords)
      ||!record||!client||!same(record.client,client)
      ||!db.recruitmentCases.includes(record))return null;
    const cid=str(record.id),vid=str(record.linkedVisaId);
    const visas=db.visaRecords.filter(v=>v&&same(v.client,client));
    const exact=vid?visas.filter(v=>same(v.id,vid)&&
      (!str(v.linkedRecruitmentCaseId)||same(v.linkedRecruitmentCaseId,cid))):[];
    if(exact.length===1)return exact[0];
    if(exact.length>1)return null;
    const reverse=cid?visas.filter(v=>same(v.linkedRecruitmentCaseId,cid)&&
      (!vid||same(v.id,vid))):[];
    return reverse.length===1?reverse[0]:null;
  }
  function available(visa){
    return !!visa&&!!str(visa.visaCopyFileName)&&
      isPdfName(visa.visaCopyOriginalName||visa.visaCopyFileName);
  }
  function validate(file,bytes){
    if(!file||!isPdfName(file.name)||file.size===0||file.size>MAX_BYTES)
      throw Error('Choose a nonempty PDF of 15 MB or less.');
    if(file.type && file.type!=='application/pdf' && file.type!=='application/x-pdf')
      throw Error('Only PDF documents can be uploaded.');
    const data=new Uint8Array(bytes);
    if(data.length<5||data.length!==file.size||
      data[0]!==37||data[1]!==80||data[2]!==68||data[3]!==70||data[4]!==45)
      throw Error('The selected file does not contain a valid PDF header.');
    return true;
  }
  function fileName(now,random){
    const stamp=Number(now);
    const token=str(random).replace(/[^a-z0-9-]/gi,'').slice(0,45);
    if(!Number.isSafeInteger(stamp)||stamp<=0||token.length<8)
      throw Error('A secure attachment filename could not be prepared.');
    // Do not persist the candidate name or passport in file paths.
    return 'visa-'+stamp+'-'+token+'.pdf';
  }
  function staffProfileLink(client,ordinal){
    if(!client||!Number.isSafeInteger(ordinal)||ordinal<0)
      throw Error('The applicant link is invalid.');
    return 'https://safwahr-workspace.web.app/workspace#r05/project/' +
      encodeURIComponent(client)+'/applicant/'+ordinal;
  }
  return Object.freeze({MAX_BYTES,isPdfName,linkedVisa,available,validate,fileName,staffProfileLink});
});
