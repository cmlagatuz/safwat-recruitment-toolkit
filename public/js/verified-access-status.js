/* Safwat: present ONLY the verified, signed-in server role.
 * The old editable Viewer/Editor/Admin selector is a browser-local v2 setting,
 * not the permissions source. This adapter never grants access or changes roles.
 * In Supabase mode, remove the retired Firebase sync controls entirely.
 */
(function(root){
'use strict';
const doc=root.document;
if(!doc)return;
const $=id=>doc.getElementById(id);
const roles=new Set(['viewer','editor','admin']);
const cloudMode=()=>!!root.SafwatSupabaseBridge;
const stamp=()=>Date.now();
let verifiedUid=null,cloudRole=null,cloudRoleCheckedAt=0,profileToken=0,profilePending=false;
function verified(){
  if(!doc.body?.classList.contains('ent-authenticated'))return null;
  let u=null;
  try{u=root.firebase?.auth?.().currentUser||null;}catch(_){return null;}
  const record=root.EntRbac?.myRecord;
  if(!u||!record||record.disabled||!roles.has(record.role))return null;
  if(record.uid&&record.uid!==u.uid)return null;
  return {uid:u.uid,record};
}
function ensureReadOnlyRole(){
  const sel=$('entRoleSelect');
  if(!sel)return null;
  if(!sel.dataset.safwatVerifiedReadOnly){
    sel.dataset.safwatVerifiedReadOnly='1';
    sel.setAttribute('aria-hidden','true');
    sel.tabIndex=-1;
    sel.style.setProperty('display','none','important');
    // Capture first to stop the obsolete browser-local role-change handler.
    sel.addEventListener('change',e=>{
      e.preventDefault();e.stopImmediatePropagation();paint();
    },true);
  }
  sel.disabled=true;
  sel.style.setProperty('display','none','important');
  let display=$('entVerifiedRoleStatus');
  if(!display){
    display=doc.createElement('span');
    display.id='entVerifiedRoleStatus';
    display.setAttribute('role','status');
    display.setAttribute('aria-live','polite');
    display.style.fontWeight='600';
    display.style.fontSize='13px';
    sel.parentNode?.appendChild(display);
  }
  const heading=sel.closest('.ent-slideover-body')?.querySelector('h3+p');
  if(heading&&!heading.dataset.safwatRoleExplained){
    heading.dataset.safwatRoleExplained='1';
    heading.textContent='Your permissions are assigned by the verified staff account, not by a browser setting. Administrators manage other staff through Account approvals.';
  }
  return display;
}
function restoreSignedOut(){
  verifiedUid=null;
  cloudRole=null;
  cloudRoleCheckedAt=0;
  ++profileToken;
}
async function refreshCloudRole(uid){
  if(!cloudMode()||!root.SafwatSupabase?.profile||profilePending||
      cloudRoleCheckedAt+30000>stamp())return;
  const token=++profileToken;
  profilePending=true;
  cloudRoleCheckedAt=stamp();
  try{
    const p=await root.SafwatSupabase.profile();
    const active=verified();
    if(token!==profileToken||!active||active.uid!==uid)return;
    cloudRole=p&&p.user_id===uid&&p.approval_status==='approved'&&p.disabled!==true&&
      p.client_scopes===null&&['super_admin','admin','editor','viewer'].includes(p.role)
      ?p.role:null;
  }catch(_){cloudRole=null;}finally{
    profilePending=false;
    if(token===profileToken)paint();
  }
}
function paint(){
  const status=ensureReadOnlyRole();
  const active=verified();
  if(!active){
    if(verifiedUid!==null)restoreSignedOut();
    if(status)status.textContent='Sign in to view your verified access level.';
    return;
  }
  if(verifiedUid!==active.uid){verifiedUid=active.uid;cloudRole=null;cloudRoleCheckedAt=0;++profileToken;}
  const record=active.record;
  // Restore the browser-local Session mirror *from* the authoritative gate.
  // This cannot promote a role; server RBAC and Supabase RLS remain in charge.
  if(root.Session&&root.Session.role!==record.role)root.Session.role=record.role;
  const sel=$('entRoleSelect');
  if(sel)sel.value=record.role;
  let name={viewer:'Viewer',editor:'Editor',admin:'Administrator'}[record.role];
  if(cloudMode()&&record.role==='admin'&&cloudRole==='super_admin')name='Super Administrator';
  if(status)status.textContent=cloudMode()
    ?('Verified Supabase role: '+name)
    :('Verified Firebase role: '+name+' (legacy application)');
  const pill=$('entRolePill');
  const label='Role: '+name;
  if(pill&&pill.textContent!==label)pill.textContent=label;
  if(cloudMode())void refreshCloudRole(active.uid);
}
function labelHealth(){
  const linked=$('entHLinks')?.closest('.ent-health-line')?.querySelector('.ent-h-label');
  if(linked){
    linked.textContent='Case-side visa references';
    linked.title='Counts recruitment cases pointing at an existing visa. It is NOT the validated same-client reciprocal pair count in Supabase.';
  }
  const dupes=$('entHDupes')?.closest('.ent-health-line')?.querySelector('.ent-h-label');
  if(dupes){
    dupes.textContent='Repeated passport values';
    dupes.title='A passport appearing in more than one recruitment or visa record is counted here; this does not prove duplicate people or redundant records.';
  }
  const version=$('entHSchema')?.closest('.ent-health-line')?.querySelector('.ent-h-label');
  if(version)version.title='Legacy recruitment JSON schema, not a Supabase migration/version number.';
}
function fixAuditDisplay(){
  const audit=root.Audit;
  if(!audit||audit.__verifiedDiffDisplay)return;
  audit.__verifiedDiffDisplay=true;
  const original=audit.diff.bind(audit);
  audit.diff=(before,after)=>{
    // Existing audit entries sometimes have a before/after snapshot missing;
    // showing "added: undefined -> undefined" is a rendering bug, not a delta.
    if(!before||!after||typeof before!=='object'||typeof after!=='object')return {};
    const differences=original(before,after);
    return Object.fromEntries(Object.entries(differences).filter(([,value])=>
      value&&typeof value==='object'&&('from' in value||'to' in value)));
  };
}
function disableLegacyCloudControls(){
  if(!cloudMode())return;
  const sync=root.EntSync;
  if(sync&&!sync.__supabaseRetired){
    sync.__supabaseRetired=true;
    // Legacy scripts may invoke Connect during startup. Refuse silently rather
    // than surfacing an uncaught promise rejection or opening a second backend.
    const prohibited=async()=>false;
    sync.loadSdkIfNeeded=prohibited;
    sync.connect=prohibited;
    sync.pushNow=prohibited;
    sync.pushIfConnected=()=>{};
    sync.setEditingRecord=()=>{};
    sync.status='disconnected';
  }
  const config=$('entFbConfig');
  if(config){
    const section=config.parentElement;
    if(section){section.hidden=true;section.style.setProperty('display','none','important');}
    if(!$('entSupabaseDataSource')){
      const banner=doc.createElement('p');
      banner.id='entSupabaseDataSource';
      banner.style.cssText='font-size:12px;color:var(--text-soft);padding:12px;border:1px solid var(--rule);border-radius:6px;';
      banner.textContent='Data source: Supabase PostgreSQL. Recruitment records are saved through authorized database operations. The former Firebase sync and local force-push controls are retired.';
      section?.parentNode?.insertBefore(banner,section);
    }
  }
  const cb=$('entEncryptToggle');
  if(cb){
    cb.disabled=true;
    const wrapper=cb.closest('div');
    if(wrapper){wrapper.hidden=true;wrapper.style.setProperty('display','none','important');}
    const fields=$('entEncryptFields');
    if(fields){fields.hidden=true;fields.style.setProperty('display','none','important');}
    const panel=$('entSecurityPanel');
    for(const h of panel?.querySelectorAll('h3')||[]){
      if(h.textContent.trim()==='Encryption at Rest'){
        h.textContent='Database Storage';
        const next=h.nextElementSibling;
        if(next&&next.tagName==='P')next.textContent='The legacy local-file passphrase is not a Supabase database security setting. Data access is enforced by Supabase Auth and PostgreSQL policies.';
      }
    }
  }
  const clear=$('entAuditClear');
  if(clear){clear.disabled=true;clear.title='Audit history is retained in the protected database';clear.textContent='Audit history protected';}
}
function init(){
  ensureReadOnlyRole();
  labelHealth();
  fixAuditDisplay();
  disableLegacyCloudControls();
  paint();
  // Legacy patches update the top strip and dropdown asynchronously.
  // Keep their *display* aligned with the verified account gate, not localStorage.
  const id=root.setInterval?.(()=>{
    disableLegacyCloudControls();
    paint();
  },1200);
  root.addEventListener?.('pagehide',()=>{if(id)root.clearInterval?.(id);restoreSignedOut();},{once:true});
}
if(doc.readyState==='loading')doc.addEventListener('DOMContentLoaded',init,{once:true});
else init();
root.SafwatVerifiedAccess=Object.freeze({refresh:paint});
})(window);
