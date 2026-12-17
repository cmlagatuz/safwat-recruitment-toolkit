/* Full production-script form acceptance for explicit Candidate reprocessing.
 * Uses only the existing synthetic Firebase fixture; no live service is contacted.
 * Does not save the new process. */
'use strict';
const assert=require('node:assert/strict');
const {createCandidateFixture}=require('./helpers/candidate-fixture.cjs');
const CANDIDATE='11111111-1111-4111-8111-111111111111';
(async()=>{
 const app=await createCandidateFixture();
 const {page,browser,errors,blocked}=app;
 try{
  await app.signIn();
  const before=await page.evaluate(()=>{
    const source=window.DB.recruitmentCases.find(x=>x.id==='RC-000001');
    if(!source)throw Error('Synthetic source case unavailable');
    source.candidateProfileId='11111111-1111-4111-8111-111111111111';
    window.SafwatBackendMode='supabase';
    window.__beforeCount=window.DB.recruitmentCases.length;
    return {
      opened:window._entStartNewProcess(source),
      name:source.name,passport:source.passport,nationality:source.nationality,
      client:source.client
    };
  });
  assert.equal(before.opened,true,'authorized reprocess opens existing editor');
  await page.waitForSelector('#rcOverlay.open');
  assert.match(await page.locator('#rcIdTag').innerText(),/NEW PROCESS/);
  assert.equal(await page.locator('#rc_name').inputValue(),before.name);
  assert.equal(await page.locator('#rc_passport').inputValue(),before.passport);
  assert.equal(await page.locator('#rc_nationality').inputValue(),before.nationality);
  assert.equal(await page.locator('#rc_client').inputValue(),before.client);
  assert.equal(await page.locator('#rc_notes').inputValue(),'',
    'previous case notes must never transfer to a new process');
  assert.equal(await page.locator('#rc_dateMedicalOutset').inputValue(),'',
    'previous medical timeline must not carry over');
  assert.equal(await page.locator('#rc_dateBioOutset').inputValue(),'',
    'previous biometrics must not carry over');
  assert.equal(await page.evaluate(()=>window.SafwatConfirmedReprocess?.candidateProfileId),
    CANDIDATE,'new process retains explicitly verified permanent identity');
  assert.equal(await page.evaluate(()=>window.DB.recruitmentCases.length),
    await page.evaluate(()=>window.__beforeCount),
    'opening new process must not create an unsaved case');
  await page.locator('#rc_cancel').click();
  await page.waitForSelector('#rcOverlay.open',{state:'hidden'});
  assert.equal(await page.evaluate(()=>window.SafwatConfirmedReprocess),null,
    'closing the form clears duplicate override context');
  assert.equal(await page.evaluate(()=>window.DB.recruitmentCases.length),
    await page.evaluate(()=>window.__beforeCount),
    'cancel must not insert the new process');
  assert.deepEqual(errors,[],'no uncaught page errors');
  assert.deepEqual(blocked,[],'no external requests');
  console.log('Candidate reprocessing editor Chromium PASS: separate draft, portable personal fields, no historical milestones, cancel cleanup.');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
