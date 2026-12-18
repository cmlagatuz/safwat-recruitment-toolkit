'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync('public/js/verified-access-status.js','utf8');
function mount(supabase){
 const elements={};
 const interval=[];
 const style=()=>({setProperty(key,val){this[key]=val;}});
 function node(id){
  const el={id,textContent:'',hidden:false,disabled:false,tabIndex:0,dataset:{},style:style(),parentNode:{appendChild(child){elements[child.id]=child;},insertBefore(child){elements[child.id]=child;}},attrs:{},listeners:{},tagName:'DIV',
   setAttribute(k,v){this.attrs[k]=v;},
   addEventListener(t,fn){this.listeners[t]=fn;},
   closest(selector){if(selector==='.ent-slideover-body')return {querySelector:()=>null,querySelectorAll:()=>[]};return {querySelector:()=>null,hidden:false,style:style()};},
   querySelectorAll:()=>[]
  };
  elements[id]=el;return el;
 }
 for(const id of ['entRoleSelect','entRolePill','entHealthReport','entSecurityPanel','entFbConfig','entEncryptToggle','entEncryptFields','entAuditClear'])node(id);
 elements.entRoleSelect.value='viewer';
 elements.entFbConfig.parentElement={parentNode:{insertBefore(child){elements[child.id]=child;}},hidden:false,style:style()};
 const current={uid:'synthetic-admin',email:'synthetic@example.invalid'};
 const rec={uid:current.uid,role:'admin',disabled:false};
 const events={};
 const window={
  document:{readyState:'complete',body:{classList:{contains:s=>s==='ent-authenticated'}},getElementById:id=>elements[id]||null,createElement:()=>({id:'',textContent:'',style:style(),setAttribute(){},appendChild(){}}),},
  firebase:{auth:()=>({currentUser:current})},
  EntRbac:{myRecord:rec},
  Session:{role:'viewer'},
  EntSync:{status:'connected',async connect(){return true;},async pushNow(){return true;},loadSdkIfNeeded:async()=>true,pushIfConnected(){return true;},setEditingRecord(){}},
  Audit:{diff:(before,after)=>!before&&after?{added:Object.keys(after)}:{changed:{from:before?.value,to:after?.value}}},
  SafwatSupabaseBridge:supabase?{}:null,
  SafwatSupabase:{profile:async()=>({user_id:current.uid,role:'super_admin',client_scopes:null,approval_status:'approved',disabled:false})},
  setInterval:fn=>{interval.push(fn);return interval.length;},
  addEventListener:()=>{},clearInterval:()=>{}
 };
 vm.runInNewContext(source,{window,Date,Promise,Set,Object,Error});
 return{window,elements,interval,rec};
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
 const {window,elements,interval}=mount(true);
 await new Promise(resolve=>setImmediate(resolve));
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(elements.entVerifiedRoleStatus.textContent,'Verified Supabase role: Super Administrator');
 assert.equal(window.Session.role,'admin','legacy UI permission alias remains admin');
 assert.equal(elements.entRolePill.textContent,'Role: Super Administrator');
 assert.equal(elements.entFbConfig.parentElement.hidden,true);
 assert.equal(elements.entFbConfig.parentElement.style.display,'none');
 assert.equal(elements.entAuditClear.disabled,true);
 assert.equal(elements.entEncryptToggle.disabled,true);
 assert.equal(window.EntSync.status,'disconnected');
 assert.equal(window.EntSync.pushIfConnected(),undefined);
 assert.equal(await window.EntSync.connect(),false,'Legacy backend must remain disconnected without an unhandled exception');
 window.EntRbac.myRecord.role='viewer';
 interval[0]();
 assert.equal(window.Session.role,'viewer');
 assert.match(elements.entVerifiedRoleStatus.textContent,/Viewer/);
});
test('audit with missing snapshots is not rendered as undefined to undefined',()=>{
 const {window}=mount(false);
 assert.deepEqual(Object.keys(window.Audit.diff(null,{id:'test'})),[]);
 assert.deepEqual(Object.keys(window.Audit.diff({value:'before'},{value:'after'})),['changed']);
});
test('both original and full Supabase pages load the safe server-role presenter at end',()=>{
 for(const page of ['public/index.html','public/supabase-full.html']){
  const html=fs.readFileSync(page,'utf8');
  assert.match(html,/<script src="\/js\/verified-access-status\.js"><\/script>/);
  assert.ok(html.indexOf('/js/verified-access-status.js')>html.indexOf('/js/interface-polish.js'));
 }
 assert.doesNotMatch(source,/localStorage\.(?:getItem|setItem)|SUPER_ADMIN_EMAILS|setRole\(/);
});
