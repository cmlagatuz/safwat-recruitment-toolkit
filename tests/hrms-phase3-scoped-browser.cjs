'use strict';
const assert=require('node:assert/strict');
const path=require('node:path');
const {chromium}=require('playwright');
(async()=>{
 const browser=await chromium.launch({headless:true});
 const page=await browser.newPage();const errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(()=>{
  const A='00000000-0000-4000-8000-000000000101',B='00000000-0000-4000-8000-000000000102';
  const catalog=(cid)=>({
   clients:[{id:cid,client_code:'CLIENT-A',legal_name:'Synthetic Client A',status:'active'}],
   aliases:[],contacts:[],workUnits:[],requests:[],requestLines:[],agencies:[],
   sourcing:[],interviews:[],requestHistory:[]
  });
  let user=null,disabled=false,denySaves=false,seq=100;const audits=[];
  const clone=x=>JSON.parse(JSON.stringify(x));
  window.__phase3Scoped={
    A,B,audits,disable:b=>{disabled=b},denyWrites:b=>{denySaves=b},
    mockClient:()=>({auth:{
      async signInWithPassword({email}){
       user={id:email.startsWith('viewer')?'00000000-0000-4000-8000-000000000103':
       '00000000-0000-4000-8000-000000000102',
       email,email_confirmed_at:'2026-12-21T00:00:00Z'};
       return{data:{user},error:null};
      },
      async getUser(){return {data:{user},error:null}},
      async signOut(){user=null;return{data:{},error:null}}
    },rpc:async(name,args)=>{
      if(!user||disabled)return{error:{code:'42501',message:'Access denied'}};
      const role=user.email.startsWith('viewer')?'viewer':'editor';
      if(name==='hrms_phase3_catalog')return{error:{code:'42501',message:'Administrator required'}};
      if(name==='hrms_phase3_my_clients')return{
       data:{role,clients:[{id:A,client_code:'CLIENT-A',legal_name:'Synthetic Client A',status:'active'}]},error:null
      };
      if(name==='hrms_phase3_scoped_catalog'){
       if(args?.p_client_id!==A)return{error:{code:'42501',message:'Other client denied'}};
       return{data:clone(catalog(A)),error:null};
      }
      if(name==='hrms_phase3_scoped_command'){
       audits.push(clone({name,args,role}));
       if(role!=='editor'||args?.p_client_id!==A||denySaves)
         return{error:{code:'42501',message:'Scoped save denied'}};
       if(args.p_entity!=='request.create'||args.p_data.clientId!==A)
         return{error:{code:'42501',message:'Operation unavailable'}};
       return{data:{id:'00000000-0000-4000-8000-000000000901',confirmed:true},error:null};
      }
      return{error:{code:'42501',message:'Unsupported RPC'}};
    }})
  };
  window.__mockSupabase={createClient:()=>window.__phase3Scoped.mockClient()};
 });
 await page.route('https://cdn.jsdelivr.net/**',route=>route.fulfill({
  status:200,contentType:'application/javascript',body:'window.supabase=window.__mockSupabase;'
 }));
 await page.goto('file://'+path.resolve('public/hrms-phase3-staging.html'));
 await page.locator('#p3Email').fill('editor@example.test');
 await page.locator('#p3Password').fill('synthetic');
 await page.locator('#p3SignIn').click();
 await page.waitForFunction(()=>window.SafwatHrmsPhase3Staging?.getStatus().role==='editor');
 // Role metadata is set before render() finishes. Wait for the actual
 // permission-constrained controls rather than racing the next DOM update.
 await page.waitForFunction(()=>{
   const alias=document.querySelector('#p3Action option[value="alias.review"]');
   const client=document.querySelector('#p3Action option[value="client.create"]');
   const form=document.querySelector('#p3CommandSection');
   const scope=document.querySelector('#p3ScopeSection');
   return alias?.disabled===true && client?.disabled===true &&
     form?.hidden===false && scope?.hidden===false;
 });
 assert.equal(await page.locator('#p3ScopeSection').isVisible(),true);
 assert.equal(await page.locator('#p3AccessSection').isVisible(),false,'Editors cannot administer other accounts');
 assert.equal(await page.locator('#p3CommandSection').isVisible(),true);
 assert.equal(await page.locator('#p3ClientSelect option').count(),1,'Only reviewed assigned client in selector');
 assert.equal(await page.locator('#p3ClientSelect').inputValue(),
   await page.evaluate(()=>window.__phase3Scoped.A));
 // Check the native <option disabled> property directly: Playwright's
 // locator actionability check on hidden <option> nodes is not the browser
 // property and can report an enabled result for an unselectable option.
 assert.equal(await page.locator('#p3Action option[value="alias.review"]').evaluate(option=>option.disabled),true);
 assert.equal(await page.locator('#p3Action option[value="client.create"]').evaluate(option=>option.disabled),true);
 await page.locator('#p3Action').selectOption('request.create');
 await page.locator('#p3field-clientId').selectOption(await page.evaluate(()=>window.__phase3Scoped.A));
 await page.locator('#p3field-requestNumber').fill('REQ-SCOPED-01');
 await page.locator('#p3Save').click();
 await page.waitForFunction(()=>document.querySelector('#p3SaveStatus')?.textContent?.includes('Confirmed saved'));
 // A confirmed server write may still be refreshing the authorized catalog.
 // The Save button remains disabled until that operation's finally block.
 // Wait for the actual enabled state before submitting a second write.
 await page.waitForFunction(()=>document.querySelector('#p3Save')?.disabled===false);
 const audit=await page.evaluate(()=>window.__phase3Scoped.audits[0]);
 assert.equal(audit.name,'hrms_phase3_scoped_command');
 assert.equal(audit.args.p_client_id,await page.evaluate(()=>window.__phase3Scoped.A));
 assert.equal(audit.args.p_data.clientId,await page.evaluate(()=>window.__phase3Scoped.A));

 await page.evaluate(()=>window.__phase3Scoped.denyWrites(true));
 // A successful save deliberately rebuilds a clean new form, including an
 // empty required client selector. Re-select it before testing API refusal.
 await page.locator('#p3field-clientId').selectOption(await page.evaluate(()=>window.__phase3Scoped.A));
 await page.locator('#p3field-requestNumber').fill('REQ-SCOPED-02');
 assert.equal(await page.locator('#p3CommandForm').evaluate(form=>form.checkValidity()),true,
   'Refused-write fixture must be a valid submitted form, not blocked by HTML required fields');
 await page.locator('#p3Save').click();
 await page.waitForFunction(()=>document.querySelector('#p3SaveStatus')?.textContent?.includes('Not confirmed'));
 assert.equal(await page.locator('#p3field-requestNumber').inputValue(),'REQ-SCOPED-02');

 await page.locator('#p3SignOut').click();
 await page.waitForFunction(()=>document.querySelector('#p3Workspace').hidden);
 assert.equal(await page.locator('#p3Workspace').isVisible(),false);
 await page.locator('#p3Email').fill('viewer@example.test');
 await page.locator('#p3Password').fill('synthetic');
 await page.locator('#p3SignIn').click();
 await page.waitForFunction(()=>window.SafwatHrmsPhase3Staging?.getStatus().role==='viewer');
 await page.waitForFunction(()=>document.querySelector('#p3CommandSection')?.hidden===true);
 assert.equal(await page.locator('#p3CommandSection').isVisible(),false,'Viewer cannot open write form');
 assert.equal(await page.locator('#p3AccessSection').isVisible(),false);
 assert.equal(await page.locator('#p3ScopeSection').isVisible(),true);

 await page.evaluate(()=>window.__phase3Scoped.disable(true));
 await page.locator('#p3Refresh').click();
 await page.waitForFunction(()=>document.querySelector('#p3Workspace').hidden);
 assert.equal(await page.locator('#p3Workspace').isVisible(),false,'Revoked session must not retain client content');
 assert.deepEqual(errors,[]);
 console.log('Scoped staging Chromium PASS: approved one-client editor, forbidden admin actions, server-side tenant RPC, viewer read-only, denied write draft and revoked access.');
 await browser.close();
})().catch(e=>{console.error(e);process.exit(1)});
