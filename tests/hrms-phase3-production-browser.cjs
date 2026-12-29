'use strict';
// Synthetic browser acceptance: every Phase 3 public control and command.
// No Supabase production/staging credentials or genuine workers are used.
const assert=require('node:assert/strict');
const path=require('node:path');
const http=require('node:http');
const fs=require('node:fs');
const {chromium}=require('playwright');
(async()=>{
 const server=http.createServer((req,res)=>{
  const url=new URL(req.url,'http://127.0.0.1');
  const relative=url.pathname==='/hrms/clients'?'/hrms-clients.html':url.pathname;
  const full=path.resolve('public','.'+relative);
  if(!full.startsWith(path.resolve('public')+path.sep)||!fs.existsSync(full)){
   res.writeHead(404).end('Not found');return;
  }
  const ext=path.extname(full);
  const type=ext==='.html'?'text/html':ext==='.js'?'application/javascript':
    ext==='.css'?'text/css':ext==='.svg'?'image/svg+xml':'text/plain';
  res.writeHead(200,{'Content-Type':type});fs.createReadStream(full).pipe(res);
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const origin='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch({headless:true});
 try{
  const page=await browser.newPage({viewport:{width:1365,height:920}});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>{
   const uuid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
   const staffId=uuid(2),adminId=uuid(1);
   const data={
    clients:[],aliases:[],workUnits:[],contacts:[],requests:[],
    requestLines:[],agencies:[],sourcing:[],interviews:[],requestHistory:[],
    staff:[{id:staffId,email:'editor@synthetic.test',role:'editor',approval_status:'approved',disabled:false}],
    memberships:[]
   };
   const restoring=sessionStorage.getItem('synthetic-p3')==='1';
   let current=restoring?{id:adminId,email:'admin@synthetic.test',email_confirmed_at:'2026-12-24T00:00:00Z'}:null,seq=100;
   if(restoring){
    window.__p3Restoring=new Promise(resolve=>{window.__p3Ready=resolve;});
   }
   const audit=[];
   const copy=o=>JSON.parse(JSON.stringify(o));
   const result=(id,entity)=>({data:{id,entity,confirmed:true},error:null});
   const rpc=async(name,args)=>{
    if(!current)return {error:{code:'42501',message:'Sign-in required'}};
    if(name==='safwat_hr_catalog_page'){
     const {tab,search,offset}=args.spec;
     if(!tab){audit.push({type:'read'});return{data:copy(data),error:null};}
     const matches=data[tab].filter(row=>JSON.stringify(row).toLowerCase().includes(search.toLowerCase()));
     return{data:{rows:copy(matches.slice(offset,offset+50)),count:data[tab].length,total:matches.length},error:null};
    }
    if(name==='hrms_phase3_manage_access'){
     audit.push({type:'access',args:copy(args)});
     const {p_user_id,p_client_id,p_level,p_evidence_ref}=args;
     if(p_user_id!==staffId||!data.clients.some(c=>c.id===p_client_id)||!p_evidence_ref)
       return {error:{code:'42501',message:'Membership evidence denied'}};
     const id=uuid(++seq);
     if(p_level==='revoke'){
      const match=data.memberships.find(x=>x.staff_id===p_user_id&&x.client_id===p_client_id&&!x.revoked_at);
      if(!match)return {error:{code:'23514',message:'No active membership'}};
      match.revoked_at='2026-12-24T06:00:00Z';match.revoked_by=adminId;match.revoke_evidence_ref=p_evidence_ref;
      return result(match.id,'access');
     }
     data.memberships.push({id,staff_id:p_user_id,client_id:p_client_id,access_level:p_level,
      approved_by:adminId,approved_at:'2026-12-24T05:00:00Z',evidence_ref:p_evidence_ref,revoked_at:null});
     return result(id,'access');
    }
    if(name!=='hrms_phase3_command')return{error:{code:'42501',message:'Forbidden operation'}};
    const {p_entity:entity,p_data:v}=args;
    const id=uuid(++seq);
    audit.push({type:'command',entity,data:copy(v)});
    switch(entity){
     case 'client.create':
      data.clients.push({id,client_code:v.clientCode,legal_name:v.legalName,status:'active',
        verification_evidence_ref:v.evidenceRef});break;
     case 'alias.review':
      data.aliases.push({id,client_id:v.clientId,source:v.source,legacy_label:v.legacyLabel,
        review_status:v.reviewStatus,evidence_ref:v.evidenceRef});break;
     case 'workUnit.create':
      data.workUnits.push({id,client_id:v.clientId,kind:v.kind,unit_code:v.unitCode,
       display_name:v.displayName,parent_id:v.parentId||null});break;
     case 'contact.create':
      data.contacts.push({id,client_id:v.clientId,contact_name:v.name,email:v.email||null,phone:v.phone||null});break;
     case 'request.create':
      data.requests.push({id,client_id:v.clientId,request_number:v.requestNumber,status:'draft',
       requested_on:v.requestedOn});break;
     case 'line.create':
      data.requestLines.push({id,request_id:v.requestId,position_title:v.positionTitle,
       nationality_requirement:v.nationalityRequirement||'',quantity:v.quantity});break;
     case 'request.transition':{
      const req=data.requests.find(x=>x.id===v.requestId);
      if(!req)return{error:{code:'23514',message:'Unknown request'}};
      data.requestHistory.push({id,request_id:req.id,from_status:req.status,to_status:v.to,
        evidence_ref:v.evidenceRef,recorded_at:'2026-12-24T05:15:00Z'});
      req.status=v.to;break;
     }
     case 'agency.create':
      data.agencies.push({id,agency_code:v.agencyCode,legal_name:v.legalName,country:v.country,status:'active'});break;
     case 'sourcing.create':
      data.sourcing.push({id,request_line_id:v.requestLineId,agency_id:v.agencyId||null,
       case_row_no:v.caseRowNo||null,status:v.status,client_mapping_evidence_ref:v.evidenceRef});break;
     case 'interview.create':
      data.interviews.push({id,sourcing_event_id:v.sourcingEventId,starts_at:v.startsAt,
       duration_minutes:v.durationMinutes,status:'scheduled'});break;
     case 'interview.transition':{
      const interview=data.interviews.find(x=>x.id===v.interviewId);
      if(!interview||interview.status!=='scheduled'||!v.evidenceRef)
       return {error:{code:'23514',message:'Invalid interview outcome'}};
      interview.status=v.to;interview.outcome_evidence_ref=v.evidenceRef;break;
     }
     default:return{error:{code:'42501',message:'Not implemented in mock'}};
    }
    return result(id,entity);
   };
   window.__actionFixture={data,audit,uuid,commands:()=>audit.filter(x=>x.type==='command').length,
     grants:()=>audit.filter(x=>x.type==='access').length};
   window.__mockSupabase={createClient:()=>({
    auth:{async signInWithPassword({email}){current={id:adminId,email,email_confirmed_at:'2026-12-24T00:00:00Z'};return{data:{user:current},error:null};},
      async getUser(){await window.__p3Restoring;return{data:{user:current},error:null};},
      async signOut(){current=null;return{data:{},error:null};}},
    rpc
   })};
  });
  await page.route('https://cdn.jsdelivr.net/**',route=>route.fulfill({
   status:200,contentType:'application/javascript',body:'window.supabase=window.__mockSupabase;'
  }));
  await page.goto(origin+'/hrms/clients');
  assert.equal(await page.evaluate(()=>window.SafwatHrmsPhase3Settings?.mode),'production');
  assert.equal(await page.evaluate(()=>window.SafwatSupabase?.config?.url),
    'https://vmpgfvudnkuxqqwgyorh.supabase.co',
    'Production HR-03 must share the existing staff Supabase project/session');
  await page.waitForSelector('#p3AuthSection .sf-credit img:visible');
  await page.locator('#p3Email').fill('admin@synthetic.test');
  await page.locator('#p3Password').fill('synthetic-only');
  await page.locator('#p3SignIn').click();
  await page.waitForFunction(()=>window.SafwatHrmsPhase3Staging?.getStatus().authenticated===true &&
    document.querySelector('#p3Save')?.disabled===false);
  assert.equal(await page.locator('#p3AuthSection .sf-credit').isVisible(),false);
  assert.equal(await page.locator('#p3AccessUser option').count(),2,'Verified staff selector available without UUID typing');
  async function run(action,fields){
   const before=await page.evaluate(()=>window.__actionFixture.commands());
   await page.locator('#p3Action').selectOption(action);
   for(const [field,value] of Object.entries(fields)){
    const element=page.locator('#p3field-'+field);
    const kind=await element.evaluate(x=>x.tagName.toLowerCase());
    if(kind==='select')await element.selectOption(String(value));
    else await element.fill(String(value));
   }
   assert.equal(await page.locator('#p3CommandForm').evaluate(x=>x.checkValidity()),true,
    'All required input values must be set for '+action);
   await page.locator('#p3Save').click();
   await page.waitForFunction(([prev])=>
     window.__actionFixture.commands()===prev+1 &&
     document.querySelector('#p3SaveStatus')?.textContent?.includes('Confirmed saved') &&
     !document.querySelector('#p3Save')?.disabled,[before],{timeout:12000});
   return page.evaluate(()=>window.__actionFixture.audit.filter(x=>x.type==='command').at(-1).data);
  }
  await run('client.create',{clientCode:'ACME-01',legalName:'Verified synthetic company',
    evidenceRef:'Synthetic legal contract 007'});
  const client=await page.evaluate(()=>window.__actionFixture.data.clients[0].id);
  await run('alias.review',{source:'case',legacyLabel:'Synthetic legacy label',
    reviewStatus:'approved',clientId:client,evidenceRef:'Approved synthetic alias note'});
  await run('workUnit.create',{clientId:client,kind:'project',
    unitCode:'PROJECT-01',displayName:'Synthetic project'});
  const unit=await page.evaluate(()=>window.__actionFixture.data.workUnits[0].id);
  assert.equal(await page.locator('#p3Action option[value="contact.create"]').evaluate(option=>option.disabled),true,
    'Unapproved real contact retention must never enable production PII collection');
  assert.equal(await page.locator('#p3ContactPolicyNotice').isVisible(),true,
    'Production mode explains the pending contact retention authorization');
  await run('agency.create',{agencyCode:'AGENCY-1',legalName:'Synthetic staffing agency',country:'Philippines'});
  const agency=await page.evaluate(()=>window.__actionFixture.data.agencies[0].id);
  await run('request.create',{clientId:client,workUnitId:unit,requestNumber:'RQ-SYN-001',
   requestedOn:'2027-01-05'});
  const request=await page.evaluate(()=>window.__actionFixture.data.requests[0].id);
  await run('line.create',{requestId:request,positionTitle:'Synthetic Engineer',
   nationalityRequirement:'Philippines',quantity:'3'});
  const line=await page.evaluate(()=>window.__actionFixture.data.requestLines[0].id);
  await run('request.transition',{requestId:request,to:'submitted',evidenceRef:'Submitted synthetic requisition'});
  await page.locator('#p3Action').selectOption('request.transition');
  await page.locator('#p3field-requestId').selectOption(request);
  assert.equal(await page.locator('#p3field-to option[value="fulfilled"]').count(),0,
   'Fulfillment cannot be inferred before Phase 4');
  await run('request.transition',{requestId:request,to:'approved',evidenceRef:'Approved synthetic requisition'});
  // Client data filter or tab change must not throw away a user's active form.
  await page.locator('#p3Action').selectOption('agency.create');
  await page.locator('#p3field-agencyCode').fill('DRAFT-KEEP');
  await page.locator('#p3Search').fill('nothing-matches');
  assert.equal(await page.locator('#p3field-agencyCode').inputValue(),'DRAFT-KEEP',
   'Search must preserve unsaved action form');
  await page.locator('[data-p3-tab="requests"]').click();
  assert.equal(await page.locator('#p3field-agencyCode').inputValue(),'DRAFT-KEEP',
   'Tab navigation must preserve the unrelated draft');
  await page.locator('#p3Search').fill('');
  // Invalid 'verified' sourcing without process row must never hit server.
  await page.locator('#p3Action').selectOption('sourcing.create');
  await page.locator('#p3field-requestLineId').selectOption(line);
  await page.locator('#p3field-status').selectOption('verified');
  const beforeInvalid=await page.evaluate(()=>window.__actionFixture.commands());
  await page.locator('#p3Save').click();
  await page.waitForFunction(()=>document.querySelector('#p3SaveStatus')?.textContent?.includes('Not saved:'));
  assert.equal(await page.evaluate(()=>window.__actionFixture.commands()),beforeInvalid,
   'Sourcing prevalidation blocks invalid server write');
  await run('sourcing.create',{requestLineId:line,agencyId:agency,caseRowNo:'901',
    evidenceRef:'Approved synthetic client/process mapping',status:'verified'});
  const sourcing=await page.evaluate(()=>window.__actionFixture.data.sourcing[0].id);
  const time=await run('interview.create',{sourcingEventId:sourcing,
    startsAt:'2027-01-07T11:00',durationMinutes:'30'});
  assert.equal(time.startsAt,'2027-01-07T11:00:00+03:00',
   'Datetime-local must be stored with explicit Riyadh UTC offset');
  const interview=await page.evaluate(()=>window.__actionFixture.data.interviews[0].id);
  await run('interview.transition',{interviewId:interview,to:'completed',
    evidenceRef:'Reviewed synthetic interview note'});
  await page.locator('#p3Action').selectOption('interview.transition');
  assert.equal(await page.locator('#p3field-interviewId option').count(),1,
   'Final interview episodes are no longer editable');
  // All navigation buttons show the corresponding server-backed tab.
  for(const tab of ['clients','aliases','workUnits','contacts','requests','requestLines',
    'agencies','sourcing','interviews','requestHistory']){
   await page.locator('[data-p3-tab="'+tab+'"]').click();
   assert.equal(await page.locator('[data-p3-tab="'+tab+'"]').getAttribute('aria-pressed'),'true');
  }
  await page.locator('#p3Refresh').click();
  await page.waitForFunction(()=>window.SafwatHrmsPhase3Staging?.getStatus().authenticated);
  const beforeAccess=await page.evaluate(()=>window.__actionFixture.grants());
  await page.locator('#p3AccessUser').selectOption(await page.evaluate(()=>window.__actionFixture.uuid(2)));
  await page.locator('#p3AccessClient').selectOption(client);
  await page.locator('#p3AccessLevel').selectOption('editor');
  await page.locator('#p3AccessEvidence').fill('Synthetic access grant approval');
  await page.locator('#p3Grant').click();
  await page.waitForFunction(([n])=>window.__actionFixture.grants()===n+1 &&
   document.querySelector('#p3AccessStatus')?.textContent?.includes('Confirmed') &&
   !document.querySelector('#p3Grant')?.disabled,[beforeAccess],{timeout:12000});
  assert.match(await page.locator('#p3Memberships').innerText(),/Active/);
  await page.locator('#p3AccessUser').selectOption(await page.evaluate(()=>window.__actionFixture.uuid(2)));
  await page.locator('#p3AccessClient').selectOption(client);
  await page.locator('#p3AccessLevel').selectOption('revoke');
  await page.locator('#p3AccessEvidence').fill('Synthetic revocation reason');
  await page.locator('#p3Grant').click();
  await page.waitForFunction(([n])=>window.__actionFixture.grants()===n+2 &&
   document.querySelector('#p3AccessStatus')?.textContent?.includes('Confirmed') &&
   !document.querySelector('#p3Grant')?.disabled,[beforeAccess],{timeout:12000});
  assert.match(await page.locator('#p3Memberships').innerText(),/Revoked/);
  await page.locator('#p3SignOut').click();
  await page.waitForFunction(()=>document.querySelector('#p3Workspace')?.hidden);
  assert.equal(await page.locator('#p3AccessUser option').count(),0,
   'Staff directory must clear after sign-out');
  assert.equal(await page.locator('#p3Memberships').innerText(),'',
   'Membership audit must clear after sign-out');
  assert.equal(await page.locator('#p3SignIn').isVisible(),true);
  await page.evaluate(()=>sessionStorage.setItem('synthetic-p3','1'));
  await page.reload();
  assert.equal(await page.locator('#p3SignIn').isVisible(),false,'Sign in stays hidden during restoration');
  await page.evaluate(()=>window.__p3Ready());
  await page.waitForSelector('#p3Workspace');
  assert.equal(await page.locator('#p3SignIn').isVisible(),false,'Approved staff only see session controls');
  for(const tab of await page.locator('[data-p3-tab]').evaluateAll(nodes=>nodes.map(n=>n.dataset.p3Tab))){
   await page.locator('[data-p3-tab="'+tab+'"]').click();
   await page.locator("#p3Search").fill("test-"+tab);
   await page.reload();
   assert.equal(await page.locator('#p3Workspace').isVisible(),false);
   await page.evaluate(()=>window.__p3Ready());
   await page.waitForSelector('#p3Workspace');
   await page.waitForFunction(tab=>document.getElementById('p3Search').value==='test-'+tab,tab);
   assert.equal(await page.locator('[data-p3-tab][aria-pressed="true"]').getAttribute('data-p3-tab'),tab);
  }
  await page.locator('#p3SignOut').click();
  await page.waitForSelector('#p3SignIn');
  assert.equal(await page.evaluate(()=>history.state?.safwatView),undefined);
  assert.deepEqual(errors,[], 'No uncaught UI JavaScript errors');
  console.log('Phase 3 PRODUCTION ROUTE Chromium PASS: 12 server-backed actions, 10 tabs, search/draft retention, Riyadh interview, admin grant/revoke and sign-out privacy.');
 }finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
})().catch(e=>{console.error(e);process.exit(1)});
