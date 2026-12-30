/* SAFWA HR Reports: always read-only; no staff login, keys or SDK access.
 * Session token lives only in JavaScript memory, never URL/localStorage.
 */
(function(){
'use strict';
const API='https://vmpgfvudnkuxqqwgyorh.supabase.co/functions/v1/safwat-live-reports';
const $=id=>document.getElementById(id);
const pieces=location.pathname.split('/').filter(Boolean);
const slug=pieces[0]==='reports'&&pieces[1]||'';
const isSummary=pieces[2]==='summary';
const validSlug=/^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const cols=[
 ['reference','Applicant Reference'],['name','Name'],['passport','Passport Number'],
 ['nationality','Nationality'],['position','Position'],['svp','SVP/QVP'],
 ['medicalDate','Medical Date'],['medicalStatus','Medical Status'],
 ['police','Police Clearance'],['tasheer','Tasheer'],
 ['mofaApplication','MOFA Application Number'],['biometrics','Biometrics'],
 ['visaCategory','Visa Category'],['visaIssued','Visa Issued Date'],
 ['visaExpiry','Candidate Visa Expiry'],['deployment','Deployment Date'],
 ['recruitmentTeam','Team Member'],['stage','Recruitment Stage'],
 ['lastActivity','Last Record Activity']
];
const state={session:null,report:null,slug,mode:isSummary?'public':'private',loading:false};
const setMessage=(msg,error=false)=>{$('notice').textContent=msg;$('notice').dataset.error=String(error)};
const setConnection=(label,type='stale')=>{$('connStatus').textContent=label;$('connStatus').dataset.state=type};
const node=(tag,text)=>{const el=document.createElement(tag);if(text!==undefined)el.textContent=String(text??'');return el};
const header=document.querySelector('.report-head');
function clear(){
 header.hidden=!isSummary;
 state.session=null;state.report=null;
 $('reportData').hidden=true;$('accessCard').hidden=isSummary;
 $('publicSummary').hidden=true;
 $('metrics').replaceChildren();$('tableRows').replaceChildren();$('publicMetrics').replaceChildren();
 $('reportTitle').textContent='Secure client reporting';
 for(const id of ['stageList','publicStages','tableHeaders','scopeLabel','freshness','rowCount'])$(id).replaceChildren();
 $('filter').value='';$('reportPassword').value='';setConnection('Locked');$('refreshBtn').disabled=false;
}
async function post(payload){
 const controller=new AbortController();
 const t=setTimeout(()=>controller.abort(),22000);
 try{
  const response=await fetch(API,{method:'POST',mode:'cors',cache:'no-store',
   headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),signal:controller.signal});
  const text=await response.text();
  let data;
  try{data=JSON.parse(text)}catch(_){throw Error('Reporting API returned an invalid response')}
  if(!response.ok)throw Object.assign(Error(data?.error||'Report unavailable'),{status:response.status});
  return data;
 }finally{clearTimeout(t)}
}
function metrics(target,summary){
 const data=[['Candidates',summary.candidates],['Visa records',summary.visas],
   ['Recorded as deployed',summary.deployed]];
 const root=$(target);root.replaceChildren();
 for(const [label,num] of data){
  const item=node('div');item.className='metric';
  item.append(node('strong',num===null?'Suppressed':Number(num||0).toLocaleString()),node('span',label));
  root.append(item);
 }
}
function stages(id,data){
 const root=$(id);root.replaceChildren();
 const items=Array.isArray(data)?data:[];
 if(!items.length){root.append(node('p','No recorded recruitment stages.'));return}
 const peak=items.reduce((max,item)=>Math.max(max,Number(item.count)||0),1);
 for(const item of items){
  const row=node('div');row.className='stage-row';
  row.append(node('span',item.label),node('strong',item.count??'Suppressed'));
  if(Number.isFinite(item.count)){
   const bar=node('progress');bar.setAttribute('aria-hidden','true');bar.max=peak;bar.value=item.count;row.append(bar);
  }
  root.append(row);
 }
}
function renderRows(){
 if(!state.report||state.mode==='public')return;
 const rows=Array.isArray(state.report.rows)?state.report.rows:[];
 const safeCols=cols.filter(([key])=>rows.some(r=>Object.prototype.hasOwnProperty.call(r,key))||
  !['name','passport','mofaApplication'].includes(key));
 const head=node('tr');
 for(const [,label] of safeCols)head.append(node('th',label));
 $('tableHeaders').replaceChildren(head);
 const query=$('filter').value.trim().toLocaleLowerCase('en');
 const visible=rows.filter(r=>!query||safeCols.some(([key])=>
  String(r[key]??'').toLocaleLowerCase('en').includes(query)));
 $('tableRows').replaceChildren();
 for(const r of visible.slice(0,700)){
  const tr=node('tr');
  for(const [key] of safeCols){
   const cell=node('td',r[key]??'Not recorded');
   if(r[key]&&['stage','medicalStatus','police','tasheer'].includes(key)){
    const chip=node('span',r[key]);chip.className='cell-status';
    if(/^(completed|deployed|visa issued)$/i.test(r[key]))chip.classList.add('good');
    cell.replaceChildren(chip);
   }
   tr.append(cell);
  }
  $('tableRows').append(tr);
 }
 $('rowCount').textContent=visible.length+' matching applicants ('+rows.length+' in this report)'+
 (visible.length>700?' — first 700 shown':'');
}
function render(report){
 header.hidden=false;
 state.report=report;
 $('reportTitle').textContent=report.displayName||'Client report';
 const stamp=report.updatedAt?new Date(report.updatedAt):null;
 const date=stamp&&!Number.isNaN(+stamp)?new Intl.DateTimeFormat('en-GB',{
  timeZone:'Asia/Riyadh',dateStyle:'medium',timeStyle:'short'
 }).format(stamp)+' (Saudi time)':'not provided';
 if(state.mode==='public'){
  $('publicSummary').hidden=false;
  $('reportData').hidden=true;
  $('accessCard').hidden=true;
  metrics('publicMetrics',report.summary||{});
  stages('publicStages',report.summary?.stages);
 }else{
  $('reportData').hidden=false;
  $('accessCard').hidden=true;
  $('publicSummary').hidden=true;
  $('scopeLabel').textContent=report.displayName||'Authorized client report';
  $('freshness').textContent='Last confirmed database update: '+date+
    ' • Revision '+String(report.revision??'—');
  metrics('metrics',report.summary||{});
  stages('stageList',report.summary?.stages);
  renderRows();
 }
 setConnection('Live • refreshed','live');
 setMessage('Connected: showing the latest confirmed reporting data. Last source update: '+date);
}
async function refresh(){
 if(state.loading||!slug)return;
 if(state.mode==='private'&&!state.session)return;
 state.loading=true;$('refreshBtn').disabled=true;$('publicRefresh').disabled=true;
 setConnection('Refreshing…','stale');
 try{
  const next=await post({action:'data',slug,public:state.mode==='public',sessionToken:state.session||''});
  if(state.mode==='public'||state.session)render(next);
 }catch(e){
  if(e.status===403){
   clear();setMessage(isSummary?'This public summary is unavailable.':'Report access expired or was revoked. Enter the password again.',true);
  }else{
   setConnection('Connection interrupted','stale');
   setMessage('Unable to verify a new update. The previously displayed information may be outdated: '+e.message,true);
  }
 }finally{state.loading=false;$('refreshBtn').disabled=false;$('publicRefresh').disabled=false}
}
async function unlock(e){
 e.preventDefault();
 if(state.loading||!slug)return;
 state.loading=true;$('unlockBtn').disabled=true;
 $('accessMessage').textContent='Verifying with SAFWA HR…';
 try{
  const value=$('reportPassword').value;
  const result=await post({action:'unlock',slug,password:value});
  if(!result.authorized||!result.sessionToken)throw Error('Access was not confirmed');
  state.session=result.sessionToken;
  $('reportPassword').value='';
  $('accessMessage').textContent='';
  state.loading=false;await refresh();
 }catch(e){
  $('accessMessage').textContent=e.message;
  setConnection('Locked');
 }finally{state.loading=false;$('unlockBtn').disabled=false}
}
function exportCSV(){
 if(!state.report||state.mode==='public')return;
 const rows=state.report.rows||[];
 const safeCols=cols.filter(([key])=>rows.some(r=>Object.prototype.hasOwnProperty.call(r,key))||
  !['name','passport','mofaApplication'].includes(key));
 const escapeCSV=value=>{
  // Prevent spreadsheet formula injection even in a client-approved export.
  let v=String(value??'');
  if(/^[\s]*[=+\-@\t\r]/.test(v))v="'"+v;
  return '"'+v.replaceAll('"','""')+'"';
 };
 const content=[safeCols.map(([,title])=>escapeCSV(title)).join(','),
  ...rows.map(r=>safeCols.map(([key])=>escapeCSV(r[key])).join(','))].join('\r\n');
 const url=URL.createObjectURL(new Blob([content],{type:'text/csv;charset=utf-8'}));
 const a=document.createElement('a');a.href=url;a.download='safwahr-report-'+slug+'.csv';
 a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
}
$('unlockForm').addEventListener('submit',unlock);
$('refreshBtn').addEventListener('click',refresh);
$('publicRefresh').addEventListener('click',refresh);
$('lockBtn').addEventListener('click',()=>{clear();setMessage('Report locked. Enter the password to reopen.')});
$('filter').addEventListener('input',renderRows);
$('downloadBtn').addEventListener('click',exportCSV);
window.addEventListener('pagehide',()=>{clear();setMessage('Report locked.')});
window.addEventListener('pageshow',e=>{if(e.persisted&&isSummary)refresh()});
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&
 (state.session||state.mode==='public')&&state.report)refresh()});
setInterval(()=>{if(!document.hidden&&(state.session||state.mode==='public'))refresh()},120000);
if(!slug||!validSlug.test(slug)||slug.length>85){
 header.hidden=false;
 $('accessCard').hidden=true;
 $('publicSummary').hidden=true;
 setMessage('Open the client-specific report link provided by SAFWA HR. This directory does not list private clients.',false);
 setConnection('No report selected');
}else if(isSummary){
 header.hidden=false;
 $('accessCard').hidden=true;refresh();
}else{
 $('accessCard').hidden=false;setMessage('Protected report: the link alone does not grant access. Enter the password supplied separately.');
 setConnection('Password required');
}
})();
