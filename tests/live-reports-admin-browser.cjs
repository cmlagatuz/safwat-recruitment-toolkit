'use strict';
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const root='https://safwahr-workspace.web.app';
const api='https://vmpgfvudnkuxqqwgyorh.supabase.co/functions/v1/safwat-live-reports';
(async()=>{
 const browser=await chromium.launch({headless:true});
 const page=await browser.newPage();
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(()=>{
  window.__copied=[];
  Object.defineProperty(navigator,'clipboard',{configurable:true,value:{
   writeText:async value=>{window.__copied.push(String(value))}
  }});
 });
 let records=[],issued=0,seenBearer=false,failList=false;
 await page.route(root+'/**',require('./report-assets.cjs'));
 await page.route('https://vmpgfvudnkuxqqwgyorh.supabase.co/auth/v1/token?**',route=>
   route.fulfill({status:200,contentType:'application/json',headers:{'Access-Control-Allow-Origin':root},
    body:JSON.stringify({access_token:'TEST-STAFF-JWT'})}));
 await page.route(api,route=>{
  const req=route.request(),body=req.postDataJSON();
  seenBearer=seenBearer||req.headers().authorization==='Bearer TEST-STAFF-JWT';
  let data={};
  if(body.action==='admin.list'&&failList){
   return route.fulfill({status:503,contentType:'application/json',
    headers:{'Access-Control-Allow-Origin':root},
    body:'{"error":"Temporary report settings failure"}'});
  }
  if(body.action==='admin.list')data={reports:records,exactClientLabels:['CLIENT ALPHA','CLIENT BETA',...Array.from({length:48},(_,i)=>'ADDITIONAL CLIENT '+String(i+1).padStart(3,'0'))]};
  else if(body.action==='admin.create'){
   issued++;
   records=[{slug:body.slug,displayName:body.displayName,clientLabel:body.clientLabel,
    publicAggregate:body.publicAggregate,allowNames:body.names,
    allowIdentifiers:body.identifiers,enabled:true},...records];
   data={id:'TEST-ID',slug:body.slug,confirmed:true};
  }else if(body.action==='admin.rotate'){data={confirmed:true}}
  else if(body.action==='admin.revoke'){
   records=records.map(x=>({...x,enabled:x.slug===body.slug?false:x.enabled}));
   data={confirmed:true};
  }else return route.fulfill({status:403,contentType:'application/json',
   headers:{'Access-Control-Allow-Origin':root},body:'{"error":"Forbidden"}'});
  return route.fulfill({status:200,contentType:'application/json',
   headers:{'Access-Control-Allow-Origin':root},body:JSON.stringify(data)});
 });
 await page.goto(root+'/reports/manage.html');
 await page.evaluate(()=>document.fonts.ready);
 assert.ok(await page.evaluate(()=>document.fonts.check('14px Urbanist')&&getComputedStyle(document.body).fontFamily.startsWith('Urbanist')));
 await page.locator('#theme').click();
 await page.reload();
 assert.equal(await page.locator('html').getAttribute('data-theme'),'light');
 assert.equal(await page.locator('.symbol').count(),0,'No SH placeholder in header');
 assert.equal(await page.locator('#adminWorkspace').isVisible(),false,'No admin interface before sign-in');
 assert.equal(await page.locator('#adminSignInBrandFooter').isVisible(),true,'Footer logo visible only on sign-in');
 assert.equal(await page.locator('.report-brand-header img').getAttribute('src'),'/reports/branding/header-logo-uploaded.png');
 assert.equal(await page.locator('#adminSignInBrandFooter img').getAttribute('src'),'/reports/branding/footer-logo-uploaded.png');
 assert.match(await page.locator('#adminSignInBrandFooter').evaluate(el=>getComputedStyle(el).backgroundImage),/linear-gradient/);
 for(const id of ['.report-brand-header img','#adminSignInBrandFooter img']){
  const logo=page.locator(id);
  await logo.waitFor();
  await logo.evaluate(img=>img.decode());
  assert.ok(await logo.evaluate(img=>img.naturalWidth>0&&img.naturalHeight>0),id+' image must render');
 }
 await page.setViewportSize({width:390,height:844});
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 assert.equal(await page.locator('.report-brand-header img').isVisible(),true,'Horizontal logo on mobile');
 assert.equal(await page.locator('#adminSignInBrandFooter img').isVisible(),true,'Footer logo on mobile');
 await page.setViewportSize({width:1280,height:900});
 await page.locator('#staffEmail').fill('approved-admin@example.test');
 await page.locator('#staffPassword').fill('synthetic-staff-password');
 await page.locator('#signInForm button[type=submit]').click();
 await page.waitForFunction(()=>document.querySelector('#adminWorkspace')?.hidden===false);
 assert.equal(await page.locator('#adminSignInBrandFooter').isVisible(),false,'Sign-in footer brand disappears after login');
 assert.equal(await page.locator('.report-brand-header img').isVisible(),true,'Header logo persists in admin workspace');
 assert.equal(seenBearer,true,'Admin API must supply verified staff JWT');
 assert.equal(await page.locator('#clientLabel option').count(),51);
 assert.match(await page.locator('#clientCount').innerText(),/Showing 50 of 50/);
 await page.locator('#clientSearch').fill('CLIENT ALPHA');
 assert.equal(await page.locator('#clientLabel option').count(),2);
 assert.match(await page.locator('#clientCount').innerText(),/Showing 1 of 50/);
 await page.locator('#clientSearch').fill('');
 assert.equal(await page.locator('#clientLabel option').count(),51);
 await page.locator('#clientLabel').selectOption('CLIENT ALPHA');
 assert.equal(await page.locator('#slug').inputValue(),'client-alpha');
 await page.locator('#generatePassword').click();
 assert.ok((await page.locator('#newPassword').inputValue()).length>=12);
 await page.locator('#approval').fill('synthetic-recipient-approval');
 await page.locator('#publicAggregate').check();
 await page.locator('#includeIdentifiers').check();
 await page.locator('#createBtn').click();
 await page.locator('#reviewAction [value=cancel]').click();
 assert.equal(issued,0);
 await page.locator('#includeIdentifiers').uncheck();
 await page.locator('#createBtn').click();
 await page.waitForFunction(()=>document.querySelector('#created')?.hidden===false);
 assert.equal(issued,1);
 assert.match(await page.locator('#newLink').innerText(),/safwahr-workspace\.web\.app\/reports\/client-alpha/);
 assert.equal((await page.locator('#linkList .link-item').count()),1);
 await page.locator('#copyCreated').click();
 await page.waitForFunction(()=>window.__copied.length>=1);
 assert.equal(await page.evaluate(()=>window.__copied.at(-1)),
  'https://safwahr-workspace.web.app/reports/client-alpha');
 await page.locator('#copyClientMessage').click();
 await page.waitForFunction(()=>window.__copied.length>=2);
 const ready=await page.evaluate(()=>window.__copied.at(-1));
 assert.match(ready,/https:\/\/safwahr-workspace\.web\.app\/reports\/client-alpha/);
 assert.doesNotMatch(ready,/synthetic-recipient-approval|Report password \(shown only now\)/);
 assert.match(ready,/password will be shared separately/i);
 await page.locator('#copyCreatedPassword').click();
 await page.waitForFunction(()=>window.__copied.length>=3);
 assert.equal((await page.evaluate(()=>window.__copied.at(-1))).length,24);
 assert.equal(await page.locator('#staffPassword').inputValue(),'');
 await page.setViewportSize({width:390,height:844});
 await page.locator('#reportSearch').fill('no matches');
 assert.equal(await page.locator('.link-item').count(),0);
 await page.locator('#reportSearch').fill('alpha');
 assert.equal(await page.locator('.link-item').count(),1);
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 await page.getByRole('button',{name:'Rotate password',exact:true}).click();
 await page.locator('#reviewAccept').click();
 await page.waitForFunction(()=>document.querySelector('#adminNotice').textContent.includes('Password rotated'));
 await page.locator('.admin-danger').click();
 await page.keyboard.press('Escape');
 assert.equal(records[0].enabled,true);
 await page.locator('.admin-danger').click();
 await page.locator('#reviewAccept').click();
 await page.locator('[data-state=revoked]').waitFor();
 assert.equal(await page.locator('#newSecret').textContent(),'');
 await page.locator('#signOut').click();
 assert.equal(await page.locator('#adminWorkspace').isVisible(),false);
 assert.equal(await page.locator('#adminSignInBrandFooter').isVisible(),true,'Sign-in footer returns after sign-out');
 assert.equal(await page.locator('#created').isVisible(),false,'Passwords cleared on signout');
 // Temporary report read failures do not mean the staff password was wrong.
 failList=true;
 await page.locator('#staffPassword').fill('synthetic-staff-password');
 await page.locator('#signInForm button[type=submit]').click();
 await page.waitForFunction(()=>document.querySelector('#adminWorkspace')?.hidden===false);
 assert.match(await page.locator('#adminNotice').innerText(),/Signed in, but report settings could not be loaded/);
 failList=false;
 await page.locator('#reloadLinks').click();
 await page.waitForFunction(()=>document.querySelector('#linkList')?.textContent.includes('client-alpha'));
 assert.equal(await page.locator('#adminWorkspace').isVisible(),true);
 assert.deepEqual(errors,[]);
 console.log('SAFWA reports admin Chromium PASS: existing staff auth, exact-client selection, strong password, approved link, and sign-out.');
 await browser.close();
})().catch(e=>{console.error(e);process.exit(1)});
