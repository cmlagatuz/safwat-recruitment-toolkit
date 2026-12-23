'use strict';
const assert=require('node:assert/strict');
const path=require('node:path');
const {chromium}=require('playwright');

(async()=>{
 const browser=await chromium.launch({headless:true});
 const page=await browser.newPage();
 const errs=[];
 page.on('pageerror',e=>errs.push(e.message));
 await page.addInitScript(()=>{
  const uuid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
  const data={
   clients:[],aliases:[],contacts:[],workUnits:[],requests:[],requestLines:[],
   agencies:[],sourcing:[],interviews:[],requestHistory:[]
  };
  let active=null,verified=true,canWrite=true,failNextRead=false,seq=100;
  const audit=[];
  const copy=x=>JSON.parse(JSON.stringify(x));
  const rpc=async(name,args)=>{
    if(!active||!verified)return{error:{message:'Not verified by staging server'}};
    if(name==='hrms_phase3_catalog'){
      if(failNextRead){failNextRead=false;return {error:{code:'PGRST502',message:'Simulated post-save refresh failure'}};}
      audit.push({kind:'catalog'});
      return{data:copy(data),error:null};
    }
    if(name!=='hrms_phase3_command')return{error:{message:'Unknown RPC'}};
    if(!canWrite)return{error:{message:'Simulated server CAS rejection'}};
    const {p_entity,p_data:v}=args;
    audit.push({kind:'command',entity:p_entity,data:copy(v)});
    const id=uuid(++seq);
    if(p_entity==='client.create')data.clients.push({
      id,client_code:v.clientCode,legal_name:v.legalName,status:'active',created_at:'2026-12-21T00:00:00Z'
    });
    else if(p_entity==='request.create')data.requests.push({
      id,client_id:v.clientId,request_number:v.requestNumber,status:'draft',requested_on:v.requestedOn,
      created_at:'2026-12-21T00:00:00Z'
    });
    else if(p_entity==='agency.create')data.agencies.push({
      id,agency_code:v.agencyCode,legal_name:v.legalName,country:v.country,status:'active',
      created_at:'2026-12-21T00:00:00Z'
    });
    else if(p_entity==='interview.transition'){
      const match=data.interviews.find(x=>x.id===v.interviewId);
      if(!match||match.status!=='scheduled'||!v.evidenceRef)
        return{error:{code:'23514',message:'Interview decision blocked'}};
      match.status=v.to;match.outcome_evidence_ref=v.evidenceRef;match.outcome_at='2026-12-23T00:00:00Z';
      return{data:{id:match.id,confirmed:true},error:null};
    }
    else throw Error('Unknown synthetic Phase 3 command: '+p_entity);
    return {data:{id,entity:p_entity,confirmed:true},error:null};
  };
  window.__mockSupabase={
    createClient(){return{
      auth:{
        async signInWithPassword({email}){active={id:uuid(1),email,email_confirmed_at:'2026-12-21T00:00:00Z'};return{data:{user:active},error:null}},
        async getUser(){return {data:{user:active},error:null}},
        async signOut(){active=null;return{data:{},error:null}}
      },rpc
    }}
  };
  window.__p3Fixture={
    data,audit,
    setAccess(x){verified=x},
    setWrites(x){canWrite=x},
    failOneRead(){failNextRead=true},
    seedInterview(requestId){
      const lineId=uuid(891),srcId=uuid(892),intId=uuid(893);
      data.requestLines.push({id:lineId,request_id:requestId,position_title:'Synthetic Technician',quantity:1});
      data.sourcing.push({id:srcId,request_line_id:lineId,status:'verified'});
      data.interviews.push({id:intId,sourcing_event_id:srcId,status:'scheduled',starts_at:'2027-01-07T10:00:00Z'});
      return intId;
    },
    count(){return audit.filter(x=>x.kind==='command').length}
  };
 });
 await page.route('https://cdn.jsdelivr.net/**',route=>route.fulfill({
   status:200,contentType:'application/javascript',body:'window.supabase=window.__mockSupabase;'
 }));
 await page.goto('file://'+path.resolve('public/hrms-phase3-staging.html'));
 await page.waitForSelector('#p3AuthForm');
 assert.equal(await page.locator('#p3Workspace').isVisible(),false,'No business records on signed-out staging page');
 assert.equal(await page.locator('#p3Save').isVisible(),false);
 assert.equal(await page.evaluate(()=>window.__p3Fixture.count()),0);
 await page.locator('#p3Email').fill('synthetic.admin@example.test');
 await page.locator('#p3Password').fill('synthetic');
 await page.locator('#p3SignIn').click();
 await page.waitForFunction(()=>window.SafwatHrmsPhase3Staging?.getStatus().authenticated===true);
 assert.equal(await page.locator('#p3Counts').innerText().then(x=>/Clients/.test(x)),true);
 assert.equal(await page.evaluate(()=>window.__p3Fixture.count()),0,'Hydration must never write');
 await page.locator('#p3field-clientCode').fill('DEMO-CLIENT');
 await page.locator('#p3field-legalName').fill('Synthetic Client');
 await page.locator('#p3field-evidenceRef').fill('Verified signed evidence');
 await page.locator('#p3Save').click();
 await page.waitForFunction(()=>window.__p3Fixture.count()===1);
 await page.waitForFunction(()=>document.querySelector('#p3SaveStatus')?.textContent?.includes('Confirmed saved'));
 assert.equal(await page.evaluate(()=>window.__p3Fixture.data.clients.length),1);
 const client=await page.evaluate(()=>window.__p3Fixture.data.clients[0]);
 assert.equal(client.client_code,'DEMO-CLIENT');
 assert.equal(client.legal_name,'Synthetic Client');

 // Two different forms cannot accidentally mutate client identity during
 // an unrelated request edit. The request is owned by the explicit UUID.
 await page.locator('#p3Action').selectOption('request.create');
 await page.locator('#p3field-clientId').selectOption(client.id);
 await page.locator('#p3field-requestNumber').fill('REQ-SYN-01');
 await page.locator('#p3Save').click();
 await page.waitForFunction(()=>window.__p3Fixture.count()===2);
 const check=await page.evaluate(()=>({clients:window.__p3Fixture.data.clients,
   requests:window.__p3Fixture.data.requests}));
 assert.equal(check.clients.length,1);
 assert.equal(check.requests[0].client_id,client.id);
 assert.equal(check.requests[0].status,'draft');

 // Real staging form control: interview outcome requires a verified scoped
 // requisition, chosen scheduled episode and evidence; no rewriting history.
 await page.waitForFunction(()=>document.querySelector('#p3Save')?.disabled===false);
 const id=await page.evaluate(()=>window.__p3Fixture.seedInterview(window.__p3Fixture.data.requests[0].id));
 await page.locator('#p3Refresh').click();
 await page.waitForFunction(()=>document.querySelector('#p3Save')?.disabled===false);
 await page.locator('#p3Action').selectOption('interview.transition');
 await page.locator('#p3field-interviewId').selectOption(id);
 await page.locator('#p3field-to').selectOption('completed');
 await page.locator('#p3field-evidenceRef').fill('Reviewed synthetic interview outcome reference');
 await page.locator('#p3Save').click();
 await page.waitForFunction(()=>document.querySelector('#p3SaveStatus')?.textContent?.includes('Confirmed saved') &&
   document.querySelector('#p3Save')?.disabled===false);
 assert.equal(await page.evaluate(()=>window.__p3Fixture.data.interviews[0].status),'completed');
 assert.equal(await page.evaluate(()=>window.__p3Fixture.data.interviews[0].outcome_evidence_ref),
   'Reviewed synthetic interview outcome reference');
 assert.equal(await page.evaluate(()=>window.__p3Fixture.count()),3);
 // Completed episode must no longer appear as an eligible scheduled interview.
 await page.locator('#p3Action').selectOption('interview.transition');
 assert.equal(await page.locator('#p3field-interviewId option').count(),1);

 // Confirmed write + failed readback is STILL saved. The Save button must
 // remain locked until a fresh verified catalog is fetched (no double insert).
 await page.waitForFunction(()=>document.querySelector('#p3Save')?.disabled===false);
 await page.locator('#p3Action').selectOption('agency.create');
 await page.locator('#p3field-agencyCode').fill('AG-SYN-SAVED');
 await page.locator('#p3field-legalName').fill('Synthetic Saved Agency');
 await page.locator('#p3field-country').fill('Philippines');
 await page.evaluate(()=>window.__p3Fixture.failOneRead());
 await page.locator('#p3Save').click();
 await page.waitForFunction(()=>document.querySelector('#p3SaveStatus')?.textContent?.includes('Saved confirmed; list refresh failed'));
 assert.equal(await page.evaluate(()=>window.__p3Fixture.count()),4,'One confirmed agency save');
 assert.equal(await page.locator('#p3Save').isDisabled(),true,'Unverified refresh blocks a second submission');
 await page.locator('#p3Refresh').click();
 await page.waitForFunction(()=>window.SafwatHrmsPhase3Staging.getStatus().authenticated &&
   document.querySelector('#p3Save')?.disabled===false);
 assert.equal(await page.evaluate(()=>window.__p3Fixture.data.agencies.length),1,
   'Refresh does not create another agency');
 await page.locator('#p3Action').selectOption('agency.create');
 await page.locator('#p3field-agencyCode').fill('AG-SYN-01');
 await page.locator('#p3field-legalName').fill('Synthetic PH Agency');
 await page.locator('#p3field-country').fill('Philippines');
 await page.evaluate(()=>window.__p3Fixture.setWrites(false));
 await page.locator('#p3Save').click();
 await page.waitForFunction(()=>document.querySelector('#p3SaveStatus')?.textContent?.includes('Not confirmed'));
 assert.equal(await page.evaluate(()=>window.__p3Fixture.count()),4,
   'Rejected database save must not report confirmation or mutate rows');
 assert.equal(await page.locator('#p3Save').isDisabled(),true,
   'Unconfirmed write must block retry before verified refresh');
 assert.equal(await page.locator('#p3field-legalName').inputValue(),'Synthetic PH Agency',
   'Failed save must retain unsaved draft');

 await page.evaluate(()=>window.__p3Fixture.setAccess(false));
 await page.locator('#p3Refresh').click();
 await page.waitForFunction(()=>document.querySelector('#p3Workspace').hidden);
 assert.equal(await page.locator('#p3Workspace').isVisible(),false,'Revoked access must clear all data');

 await page.locator('#p3Email').fill('synthetic.admin@example.test');
 await page.locator('#p3Password').fill('synthetic');
 await page.evaluate(()=>window.__p3Fixture.setAccess(true));
 await page.locator('#p3SignIn').click();
 await page.waitForFunction(()=>window.SafwatHrmsPhase3Staging?.getStatus().authenticated===true);
 await page.locator('#p3SignOut').click();
 await page.waitForFunction(()=>document.querySelector('#p3Workspace').hidden);
 assert.equal(await page.locator('#p3Workspace').isVisible(),false);
 assert.equal(await page.locator('#p3Password').inputValue(),'');
 assert.deepEqual(errs,[],'No uncaught JavaScript errors');
 console.log('Phase 3 staging Chromium PASS: confirmed write/readback failure separated, no duplicate writes, verified refresh required, rejected save preserved, revocation and sign-out isolation.');
 await browser.close();
})().catch(e=>{console.error(e);process.exitCode=1});
