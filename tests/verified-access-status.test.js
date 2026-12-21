'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync('public/js/verified-access-status.js','utf8');
function mount(supabase){
 const elements={};
 const interval=[];
 let authenticated=true, online=true, connection='checking', roleWrites=0;
 const style=()=>({setProperty(key,val){this[key]=val;}});
 function node(id){
  let label='';
  const el={id,get textContent(){return label;},set textContent(v){label=v;this.children=[];if(id==='entRolePill')roleWrites++;},children:[],appendChild(child){this.children.push(child);},hidden:false,disabled:false,tabIndex:0,dataset:{},style:style(),parentNode:{appendChild(child){elements[child.id]=child;},insertBefore(child){elements[child.id]=child;}},attrs:{},listeners:{},tagName:'DIV',
   setAttribute(k,v){this.attrs[k]=v;},
   addEventListener(t,fn){this.listeners[t]=fn;},
   closest(selector){if(selector==='.ent-slideover-body')return {querySelector:()=>null,querySelectorAll:()=>[]};return {querySelector:()=>null,hidden:false,style:style()};},
   querySelectorAll:()=>[]
  };
  elements[id]=el;return el;
 }
 for(const id of ['entRoleSelect','entRolePill','entSyncStatus','entSyncText','entHealthReport','entSecurityPanel','entFbConfig','entEncryptToggle','entEncryptFields','entAuditClear'])node(id);
 elements.entRoleSelect.value='viewer';
 elements.entFbConfig.parentElement={parentNode:{insertBefore(child){elements[child.id]=child;}},hidden:false,style:style()};
 const current={uid:'synthetic-admin',email:'synthetic@example.invalid',emailVerified:true};
 const rec={uid:current.uid,role:'admin',verifiedRole:'super_admin',emailVerified:true,disabled:false};
 const events={};
 const window={
  document:{readyState:'complete',body:{classList:{contains:s=>authenticated&&s==='ent-authenticated'}},getElementById:id=>elements[id]||null,createElement:()=>({id:'',textContent:'',style:style(),setAttribute(){},appendChild(){}}),},
  firebase:{auth:()=>({currentUser:current})},
  EntRbac:{myRecord:rec},
  Session:{role:'viewer'},
  EntSync:{status:'connected',async connect(){return true;},async pushNow(){return true;},loadSdkIfNeeded:async()=>true,pushIfConnected(){return true;},setEditingRecord(){}},
  Audit:{diff:(before,after)=>!before&&after?{added:Object.keys(after)}:{changed:{from:before?.value,to:after?.value}}},
  SafwatSupabaseBridge:supabase?{workspaceStatus:()=>({state:connection})}:null,
  navigator:{get onLine(){return online;}},
  setInterval:fn=>{interval.push(fn);return interval.length;},
  addEventListener:()=>{},clearInterval:()=>{}
 };
 vm.runInNewContext(source,{window,Date,Promise,Set,Object,Error});
 return{window,elements,interval,rec,setAuthenticated:v=>authenticated=v,setOnline:v=>online=v,setConnection:v=>connection=v,getRoleWrites:()=>roleWrites};
}
test('reads actual RBAC admin role, not persisted Viewer; dropdown is inert',()=>{
 const {window,elements,interval}=mount(false);
 assert.equal(window.Session.role,'admin');
 assert.equal(elements.entRoleSelect.value,'admin');
 assert.equal(elements.entRoleSelect.disabled,true);
 assert.equal(elements.entRoleSelect.style.display,'none');
 assert.match(elements.entVerifiedRoleStatus.textContent,/Verified Firebase role: Administrator/);
 elements.entRoleSelect.value='viewer';
 const event={preventDefault(){this.prevented=true;},stopImmediatePropagation(){this.stopped=true;}};
 elements.entRoleSelect.listeners.change(event);
 assert.equal(elements.entRoleSelect.value,'admin');
 assert.equal(window.Session.role,'admin');
 assert.equal(event.stopped,true);
 interval[0]();
 assert.equal(elements.entRolePill.textContent,'Role: Administrator');
});
test('Supabase displays real Super Administrator and retires legacy Firebase controls',async()=>{
 const {window,elements,interval,getRoleWrites}=mount(true);
 assert.equal(elements.entVerifiedRoleStatus.textContent,'Verified Supabase role: Super Administrator');
 assert.equal(window.Session.role,'admin','legacy UI permission alias remains admin');
 assert.equal(elements.entRolePill.textContent,'Role: Super Administrator');
 assert.equal(elements.entRolePill.children.length,1);
 assert.equal(elements.entRolePill.children[0].textContent,'SUPER');
 const writes=getRoleWrites();
 for(let i=0;i<30;i++)interval[0]();
 assert.equal(getRoleWrites(),writes,'Unchanged verified role must not rewrite the header or badge');
 assert.equal(elements.entFbConfig.parentElement.hidden,true);
 assert.equal(elements.entFbConfig.parentElement.style.display,'none');
 assert.equal(elements.entAuditClear.disabled,true);
 assert.equal(elements.entEncryptToggle.disabled,true);
 assert.equal(window.EntSync.status,'disconnected');
 assert.equal(window.EntSync.pushIfConnected(),undefined);
 assert.equal(await window.EntSync.connect(),false,'Legacy backend must remain disconnected without an unhandled exception');
 window.EntRbac.myRecord={...window.EntRbac.myRecord,role:'viewer',verifiedRole:'viewer'};
 interval[0]();
 assert.equal(window.Session.role,'viewer');
 assert.match(elements.entVerifiedRoleStatus.textContent,/Viewer/);
 assert.equal(elements.entRolePill.children.length,0,'A real downgrade removes the owner badge');
});
test('audit with missing snapshots is not rendered as undefined to undefined',()=>{
 const {window}=mount(false);
 assert.deepEqual(Object.keys(window.Audit.diff(null,{id:'test'})),[]);
 assert.deepEqual(Object.keys(window.Audit.diff({value:'before'},{value:'after'})),['changed']);
});
test('both original and full Supabase pages load the safe server-role presenter at end',()=>{
 for(const page of ['public/index.html','public/supabase-full.html']){
  const html=fs.readFileSync(page,'utf8');
  assert.match(html,/<script src="\/js\/verified-access-status\.js\?v=20261218-cutover1"><\/script>/);
  assert.ok(html.indexOf('/js/verified-access-status.js')>html.indexOf('/js/interface-polish.js'));
 }
 assert.doesNotMatch(source,/localStorage\.(?:getItem|setItem)|SUPER_ADMIN_EMAILS|setRole\(/);
});

test('Supabase database status reports real read evidence, offline and signout without claiming saves',()=>{
 const f=mount(true),{elements,window}=f;
 assert.equal(elements.entSyncText.textContent,'Supabase connecting');
 for(const [state,label] of [['connected','Supabase connected'],['unavailable','Supabase unavailable'],['stale','Supabase status stale'],['connected','Supabase connected']]){
  f.setConnection(state);window.SafwatVerifiedAccess.refresh();assert.equal(elements.entSyncText.textContent,label);
 }
 f.setOnline(false);window.SafwatVerifiedAccess.refresh();assert.equal(elements.entSyncText.textContent,'Supabase offline');
 f.setOnline(true);f.setAuthenticated(false);window.SafwatVerifiedAccess.refresh();
 assert.equal(elements.entSyncText.textContent,'Supabase signed out');
 assert.equal(elements.entRolePill.textContent,'Role: —');
 assert.equal(elements.entRolePill.children.length,0);
});
test('ordinary Supabase administrator never receives SUPER even with owner-like name or legacy flags',()=>{
 const f=mount(true);
 f.window.EntRbac.myRecord={...f.rec,verifiedRole:'admin',displayName:'Synthetic Carl',superAdmin:true};
 f.window.SafwatVerifiedAccess.refresh();
 assert.equal(f.elements.entRolePill.textContent,'Role: Administrator');
 assert.equal(f.elements.entRolePill.children.length,0);
 f.window.EntRbac.myRecord={...f.rec,uid:'different-user'};
 f.window.SafwatVerifiedAccess.refresh();
 assert.equal(f.elements.entRolePill.textContent,'Role: —');
});
test('no competing legacy role-pill writers; Firebase sync renderer delegates only on Supabase',()=>{
 for(const p of ['006-enterpriselayer','013-hotfixv253','015-accountapprovalv260']){
  const legacy=fs.readFileSync('public/js/legacy/'+p+'.js','utf8');
  assert.doesNotMatch(legacy,/entRolePill[^\n]*(?:textContent|innerHTML)|pill\.(?:textContent|innerHTML)\s*=/);
 }
 const legacy=fs.readFileSync('public/js/legacy/013-hotfixv253.js','utf8');
 assert.doesNotMatch(legacy,/function isSuperAdmin|function updateRolePill/);
 const sync=fs.readFileSync('public/js/legacy/007-enterprisev21.js','utf8');
 assert.match(sync,/updateSyncStatus\(err\)\s*\{[\s\S]*?if \(window\.SafwatSupabaseBridge\) \{[\s\S]*?SafwatVerifiedAccess\?\.refresh\(\);\s*return;/);
});

test('header writers and bridge load the same cache-busting release across both pages',()=>{
 const version='20261218-cutover1';
 const scripts=['legacy/006-enterpriselayer.js','legacy/007-enterprisev21.js','legacy/013-hotfixv253.js','legacy/015-accountapprovalv260.js','verified-access-status.js'];
 for(const file of ['public/index.html','public/supabase-full.html']){
  const html=fs.readFileSync(file,'utf8');
  for(const script of scripts){
   assert.ok(html.includes('src="/js/'+script+'?v='+version+'"'),file+' '+script);
  }
  // The bridge is a distinct performance-sensitive module; it must use a
  // verified release key but need not change the unchanged role-writer assets.
  if(file.includes('supabase-full')){
    assert.ok(html.includes('src="/js/supabase-firebase-bridge.js?v=20261221-visa-client2"'));
  }
 }
});
