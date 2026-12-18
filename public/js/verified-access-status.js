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
function verified(){
  if(!doc.body?.classList.contains('ent-authenticated'))return null;
  let u=null;
  try{u=root.firebase?.auth?.().currentUser||null;}catch(_){return null;}
  const record=root.EntRbac?.myRecord;
  if(!u||!record||record.disabled||!roles.has(record.role))return null;
  if(record.uid&&record.uid!==u.uid)return null;
  if(cloudMode()){
    // The same approved profile used by the access gate supplies the exact rank.
    // Never infer a Super Administrator from a name, alias, or cached privilege.
    const rank=record.verifiedRole;
    if(record.uid!==u.uid||u.emailVerified!==true||record.emailVerified!==true||
        !['super_admin','admin','editor','viewer'].includes(rank)||
        (rank==='super_admin'?'admin':rank)!==record.role)return null;
    return {uid:u.uid,record,rank};
  }
  return {uid:u.uid,record,rank:record.role};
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
function setText(el,value){
  if(el&&el.textContent!==value)el.textContent=value;
}
function paintRole(rank,name){
  const pill=$('entRolePill');
  if(!pill)return;
  const key=rank||'signed-out';
  if(pill.dataset.safwatDisplayRole===key)return;
  pill.dataset.safwatDisplayRole=key;
  pill.textContent='Role: '+(name||'—');
  if(rank==='super_admin'){
    const badge=doc.createElement('span');
    badge.className='ent-super-badge';
    badge.textContent='SUPER';
    badge.setAttribute('aria-hidden','true');
    pill.appendChild(badge);
  }
}
function paintDatabase(active){
  if(!cloudMode())return;
  const pill=$('entSyncStatus'),txt=$('entSyncText');
  if(!pill||!txt)return;
  const info=root.SafwatSupabaseBridge.workspaceStatus?.();
  const state=!active?'signed-out':root.navigator?.onLine===false?'offline':info?.state||'checking';
  const values={
    'signed-out':['disconnected','Supabase signed out','Sign in to connect to the Supabase workspace.'],
    checking:['connecting','Supabase connecting','Waiting for an authenticated workspace response.'],
    connected:['connected','Supabase connected','A recent authenticated workspace read succeeded. This reports database connectivity, not unsaved edits.'],
    unavailable:['error','Supabase unavailable','The latest workspace request failed. A successful database response is required to restore connected status.'],
    stale:['error','Supabase status stale','No confirmed workspace response within 45 seconds.'],
    offline:['offline','Supabase offline','The browser reports no network connection.']
  };
  const [cls,label,tip]=values[state]||values.checking;
  const className='ent-sync-status '+cls;
  if(pill.className!==className)pill.className=className;
  if(pill.title!==tip)pill.title=tip;
  setText(txt,label);
}
function paint(){
  const status=ensureReadOnlyRole();
  const active=verified();
  paintDatabase(active);
  if(!active){
    setText(status,'Sign in to view your verified access level.');
    paintRole(null,null);
    return;
  }
  const {record,rank}=active;
  // Restore the browser-local Session mirror from the server gate, never the reverse.
  if(root.Session&&root.Session.role!==record.role)root.Session.role=record.role;
  const sel=$('entRoleSelect');
  if(sel&&sel.value!==record.role)sel.value=record.role;
  const name={viewer:'Viewer',editor:'Editor',admin:'Administrator',super_admin:'Super Administrator'}[rank];
  setText(status,cloudMode()
    ?('Verified Supabase role: '+name)
    :('Verified Firebase role: '+name+' (legacy application)'));
  paintRole(rank,name);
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
  // Passive render check covers dynamically created settings and stale connections.
  // No role lookups or competing role writers are scheduled here.
  const id=root.setInterval?.(()=>{
    disableLegacyCloudControls();
    paint();
  },1200);
  root.addEventListener?.('online',paint);
  root.addEventListener?.('offline',paint);
  root.addEventListener?.('pagehide',()=>{if(id)root.clearInterval?.(id);},{once:true});
}
if(doc.readyState==='loading')doc.addEventListener('DOMContentLoaded',init,{once:true});
else init();
root.SafwatVerifiedAccess=Object.freeze({refresh:paint});
})(window);
