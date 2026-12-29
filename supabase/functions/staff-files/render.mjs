// Bounded server-side generators. The writer emits file entries as they are read.
// ZIP store mode avoids recompressing PDFs and never buffers a complete workbook.
const enc=new TextEncoder(), bytes=s=>typeof s==='string'?enc.encode(s):s;
const crc=Array.from({length:256},(_,n)=>{
  for(let i=0;i<8;i++)n=n&1?0xedb88320^(n>>>1):n>>>1;
  return n;
});
function header(length,words,shorts){
  const a=new Uint8Array(length),v=new DataView(a.buffer);
  for(const [k,n] of Object.entries(words))v.setUint32(+k,n,true);
  for(const [k,n] of Object.entries(shorts))v.setUint16(+k,n,true);
  return a;
}
async function* zip(entries,xlsx=false){
  const method=xlsx?8:0;
  const directory=[];let offset=0;
  for await(const [path,body] of entries){
    const name=bytes(path),at=offset;
    if(directory.length>=65534||name.length>1024)throw Error('Archive limit');
    const local=header(30,{0:0x04034b50},{4:20,6:0x808,8:method,12:33,26:name.length});
    yield local;yield name;offset+=30+name.length;
    let sum=-1,size=0,packed=0;
    for await(const part of typeof body==='string'?[body]:body){
      const block=bytes(part);
      for(let i=0;i<block.length;i++)sum=(sum>>>8)^crc[(sum^block[i])&255];
      size+=block.length;
      // Stored DEFLATE blocks let streaming readers locate the end of
      // each XML entry before reading its ZIP data descriptor.
      if(xlsx){
        for(let start=0;start<block.length;start+=65535){
          const slice=block.subarray(start,start+65535);
          yield header(5,{},{1:slice.length,3:65535-slice.length});yield slice;
          packed+=5;offset+=5;
        }
      }else yield block;
      packed+=block.length;offset+=block.length;
      if(offset>=0xff000000)throw Error('Archive too large');
    }
    if(xlsx){yield new Uint8Array([1,0,0,255,255]);packed+=5;offset+=5;}
    sum^=-1;
    yield header(16,{0:0x08074b50,4:sum,8:packed,12:size},{});offset+=16;
    directory.push([header(46,{0:0x02014b50,16:sum,20:packed,24:size,42:at},
      {4:20,6:20,8:0x808,10:method,14:33,28:name.length}),name]);
  }
  const start=offset;
  for(const [h,n] of directory){yield h;yield n;offset+=h.length+n.length;}
  yield header(22,{0:0x06054b50,12:offset-start,16:start},{8:directory.length,10:directory.length});
}
const esc=x=>String(x??'').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,'')
  .replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const xml='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const rel='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const main='http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const relations=rows=>xml+'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'+rows.map(([type,target],i)=>
  '<Relationship Id="rId'+(i+1)+'" Type="'+rel+'/'+type+'" Target="'+target+'"/>').join('')+'</Relationships>';
const rowXml=values=>'<row>'+values.map(t=>'<c t="inlineStr"><is><t xml:space="preserve">'+esc(t)+'</t></is></c>').join('')+'</row>';
async function* worksheet(sheet){
  yield xml+'<worksheet xmlns="'+main+'"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" state="frozen"/></sheetView></sheetViews><cols><col min="1" max="'+sheet.cols.length+'" width="23" customWidth="1"/></cols><sheetData>'+rowXml(sheet.cols.map(c=>c[1]));
  for await(const chunk of sheet.chunks())yield chunk.map(r=>rowXml(r.cells)).join('');
  yield '</sheetData></worksheet>';
}
async function* workbook(sheets){
  yield ['[Content_Types].xml',xml+'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'+sheets.map((_,i)=>'<Override PartName="/xl/worksheets/sheet'+(i+1)+'.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>').join('')+'</Types>'];
  yield ['_rels/.rels',relations([['officeDocument','xl/workbook.xml']])];
  yield ['xl/workbook.xml',xml+'<workbook xmlns="'+main+'" xmlns:r="'+rel+'"><sheets>'+sheets.map((s,i)=>'<sheet name="'+esc(s.name)+'" sheetId="'+(i+1)+'" r:id="rId'+(i+1)+'"/>').join('')+'</sheets></workbook>'];
  yield ['xl/_rels/workbook.xml.rels',relations(sheets.map((_,i)=>['worksheet','worksheets/sheet'+(i+1)+'.xml']))];
  for(const [i,sheet] of sheets.entries())yield ['xl/worksheets/sheet'+(i+1)+'.xml',worksheet(sheet)];
}
const reports={
  pipeline:'id:ID,name:Name,nationality:Nationality,position:Position,client:Client,recruitmentType:Recruitment Type,stage:Stage,passport:Passport,requestDate:Request Date,linkedVisaId:Linked Visa ID,needsReview:Needs Review,notes:Notes,agency:Agency,medicalStatus:Medical Status,confirmedFlightDate:Deployment Date',
  visa:'id:ID,fullName:Full Name,passport:Passport,nationality:Nationality,visaDocumentNumber:Visa Document Number,visaNumber:Visa Number,companyName:Company Name,sponsor:Sponsor,crNumber:CR Number,sponsorId:Sponsor ID,statusVisa:Status,visaCategory:Category,qiwaVisaDate:QIWA Visa Date,expirationDate:QIWA Visa Expiration,candidateVisaDate:Candidate Visa Date,candidateVisaExpiration:Candidate Visa Expiration,registeredAgencyName:Registered Agency Name,enjazAgencyName:Enjaz/Consulate Delegate Name,visaDelegationNumber:Visa Delegation Number,agencyDelegationNumber:Agency Delegation Number,client:Client,linkedRecruitmentCaseId:Linked Case ID,gender:Gender,stampingCity:Stamping city,mofaApplicationNumber:MOFA Application Number',
  projects:'cl:Client,total:Applicants,active:Active,deployed:Deployed,closed:Closed,visas:Visas,available:Available,stale:Follow-ups,alerts:Deadlines',
  tracker:'ref:Applicant Reference,name:Name,passport:Passport Number,nationality:Nationality,position:Position,birthDate:Birth Date,passportIssueDate:Passport Issue Date,passportExpiryDate:Passport Expiry Date,dateMedicalOutset:Medical Date,medicalStatus:Medical Status,policeClearanceStatus:Police Clearance,mofa:MOFA Application Number,tasheerStatus:Tasheer,mofaStatus:MOFA Status,individualVisa:Individual Visa Number,svp:SVP/QVP,bio:Biometrics,category:Visa Category,issued:Visa Issued Date,expiry:Candidate Visa Expiry,confirmedFlightDate:Deployment Date,team:Team Member,stage:Recruitment Stage,activity:Last Record Activity',
  blocks:'doc:Visa document number,sponsor:Sponsor ID,nationality:Nationality,city:Stamping city,gender:Gender,client:Client,category:Category,agency:Agency,used:Used,unused:Unused,allocated:Allocated,remaining:Remaining,expired:Expired,cancelled:Cancelled,total:Total',
  operations:'priority:Priority,typ:Type,nm:Name,cl:Client,ag:Agency,status:Status,reason:Action,dt:Date',
  database:'kind:Type,id:ID,display:Name,passport:Passport,nationality:Nationality,client:Client,status:Status',
  cr:'cr:CR number,sponsor:Sponsor ID,used:Used,unused:Unused,allocated:Allocated,expired:Expired,cancelled:Cancelled,total:Total',
  audit:'row:Event,at:Date,type:Type,entity:Entity,revision:Revision,count:Changes'
};
for(const [key,title] of Object.entries({agencies:'Agency',stages:'Stage',deployments:'Deployment month',leaderboard:'Client'}))
  reports[key]='label:'+title+',total:Applicants,deployed:Deployed,arrived:Arrival recorded,started:Work started';
reports.expiry='expires:First expiry,'+reports.blocks;
const validPath=p=>/^visas\/[A-Za-z0-9_-]{3,64}\/[a-zA-Z0-9._-]{1,160}\.pdf$/.test(p);
const select=(section,item,spec,cols)=>{
  const d=item.record||item,v=item.linked||{};
  let record=d,file;
  if(section==='tracker'){
    if(d.client?.trim()!==spec.project||item.kind!=='case')throw Error('Project mismatch');
    const ref=String(spec.prefix||'APP').slice(0,8)+'-'+String(item.ordinal+1).padStart(3,'0');
    const svp=d.dateSvpResult?'Completed':d.dateSvpOutset||/^SVP\/QVP ON PROGRESS$/i.test(d.stage)?'Ongoing':/^FOR SKILLS VERIFICATION APPOINTMENT$/i.test(d.stage)?'Scheduled':'Not recorded';
    record={...d,ref,svp,individualVisa:v.visaNumber,birthDate:d.birthDate||d.dateOfBirth,
      passportIssueDate:d.passportIssueDate||d.passportDateOfIssue,passportExpiryDate:d.passportExpiryDate||d.passportExpirationDate,
      mofa:v.mofaApplicationNumber,bio:d.trainingFingerStatus||d.biometricsStatus,
      category:v.visaCategory,issued:v.visaStampingDate||v.candidateVisaDate,expiry:v.candidateVisaExpiration,
      team:d.agency||v.registeredAgencyName,activity:String(d.updatedAt||d.createdAt||d.requestDate||'').slice(0,10)};
    if(spec.format==='tracker-zip'&&v.visaCopyStoragePath&&(!validPath(v.visaCopyStoragePath)||v.visaCopyStoragePath.split('/')[1]!==v.id))throw Error('Invalid document key');
    if(v.visaCopyStoragePath)
      file={path:v.visaCopyStoragePath,name:'documents/applicant-'+(item.ordinal+1)+'.pdf'};
  }else if(section==='database')record={...d,kind:item.kind,display:d.name||d.fullName,status:d.stage||d.statusVisa};
  else if(section==='blocks'||section==='expiry')record={...d,remaining:d.unused+d.allocated};
  return {cells:cols.map(([k])=>record[k]??''),file};
};
async function* html(sheet,title,files){
  yield '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; script-src \'unsafe-inline\'; base-uri \'none\'; form-action \'none\'"><title>'+esc(title)+'</title><style>body{font:14px system-ui;margin:24px;color:#172636}h1{letter-spacing:-.04em}div{overflow:auto;max-height:77vh}table{border-collapse:collapse;font-size:13px}th,td{padding:11px;text-align:left;white-space:nowrap}th{position:sticky;top:0;background:#173047;color:white}tr:nth-child(even){background:#eef6f6}input,button{padding:10px;margin:8px;border-radius:9px;border:1px solid #b4cccc}button{background:#8fe2d4}input{width:45%}@page{size:A3 landscape;margin:10mm}@media print{input,button{display:none}div{overflow:visible;max-height:none}th,td{white-space:normal;overflow-wrap:anywhere;padding:3px;font-size:8px}table{table-layout:fixed;width:100%}tr{break-inside:avoid}}</style><h1>'+esc(title)+'</h1><p>Confidential · Authorized recipients only · '+new Date().toISOString().slice(0,10)+'</p><input type="search" placeholder="Search records" aria-label="Search records"><button>Print / Save PDF</button><span></span><div><table><thead><tr>'+sheet.cols.map(([,label])=>'<th>'+esc(label)+'</th>').join('')+(files?'<th>Visa PDF</th>':'')+'</tr></thead><tbody>';
  for await(const rows of sheet.chunks()){
    let out='';
    for(const r of rows){
      out+='<tr>'+r.cells.map(t=>'<td dir="auto">'+esc(t)+'</td>').join('');
      if(files){
        if(r.file)files.push(r.file);
        out+='<td>'+(r.file?'<a href="'+r.file.name+'">View</a>':'—')+'</td>';
      }
      out+='</tr>';
    }
    yield out;
  }
  yield '</tbody></table></div><script>const input=document.querySelector("input");function search(){let count=0;for(const r of document.querySelectorAll("tbody tr")){r.hidden=!r.innerText.toLowerCase().includes(input.value.trim().toLowerCase());if(!r.hidden)count++}document.querySelector("span").textContent=count+" records"}input.oninput=search;document.querySelector("button").onclick=()=>print();search()</script></html>';
}
export async function* generate(spec,api){
  let version=spec.version;
  const {section,format}=spec;
  if(format==='backup'||format==='json'){
    const read=offset=>api.tool({action:'download',id:spec.id,offset});
    const first=await read(0);
    async function* content(){
      let part=first;
      while(true){
        if(part.version!==first.version||typeof part.chunk!=='string')throw Error('Archive changed');
        yield part.chunk;if(part.done)break;
        part=await read(part.next);
      }
    }
    if(format==='json'){yield* content();return;}
    yield* zip((async function*(){
      yield ['workspace.json',content()];
      for(const path of first.documents){
        if(!validPath(path))throw Error('Invalid document key');
        yield [path,await api.document(path)];
      }
    })());
    return;
  }
  function sheet(kind,name=kind){
    if(!Object.hasOwn(reports,kind))throw Error('Unknown report');
    const cols=reports[kind].split(',').map(pair=>pair.split(':'));
    return {name,cols,async *chunks(){
      let total,offset=0;
      do{
        const p=kind==='audit'?await api.tool({action:'audit',offset}):await api.page({...spec,section:kind,offset,size:50,options:false});
        if(!Number.isSafeInteger(p.total)||!Array.isArray(p.rows)||p.rows.length>50||
           (total!=null&&total!==p.total)||(version!=null&&kind!=='audit'&&version!==p.version))throw Error('Report changed');
        total=p.total;version=p.version;
        if(!p.rows.length&&offset<total)throw Error('Missing rows');
        offset+=p.rows.length;
        yield p.rows.map(item=>select(kind,item,spec,cols));
      }while(offset<total);
      if(offset!==total)throw Error('Page changed');
    }};
  }
  const title=section==='tracker'?spec.project:'Safwat · '+section;
  if(format==='xlsx'){
    const tabs=section==='database'?[sheet('pipeline','Recruitment Cases'),sheet('visa','Visa Records')]:[sheet(section)];
    yield* zip(workbook(tabs),true);
  }else if(format==='html')yield* html(sheet(section),title);
  else if(format==='tracker-zip'&&section==='tracker'){
    yield* zip((async function*(){
      const files=[];yield ['tracker.html',html(sheet(section),title,files)];
      for(const file of files)yield [file.name,await api.document(file.path)];
    })());
  }else throw Error('Unknown format');
}
