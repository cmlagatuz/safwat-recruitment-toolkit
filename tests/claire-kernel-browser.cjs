/* Actual 098 action/undo kernel; synthetic in-memory persistence boundary, no live Firebase. */
const { chromium } = require('playwright');
const assert = require('node:assert/strict');

(async () => {
  const browser = await chromium.launch({ headless: true, ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}) });
  const errors = [], requests = [];
  async function setup() {
    const page = await browser.newPage();
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/*', route => {
      if (route.request().url() === 'http://claire-kernel.test/') return route.fulfill({ contentType: 'text/html', body: '<!doctype html><html><head></head><body><main>Isolated action test</main></body></html>' });
      requests.push(route.request().url()); return route.abort();
    });
    await page.goto('http://claire-kernel.test/');
    await page.evaluate(() => {
      document.body.classList.add('ent-authenticated');
      window.actor = { uid: 'synthetic-a', displayName: 'Synthetic A', isAnonymous: false };
      window.Session = { role: 'editor' };
      window.openedRecords = []; window.pendingWrites = [];
      window.openCaseForm = id => openedRecords.push(id); window.openVisaForm = id => openedRecords.push(id);
      window.DB = {
        meta: {},
        recruitmentCases: [{ id: 'RC-1', name: 'PRIVATE-A-CANDIDATE', stage: 'SOURCING', linkedVisaId: 'PRIVATE-MISSING-VISA' }],
        visaRecords: [{ id: 'VR-1', linkedRecruitmentCaseId: 'PRIVATE-MISSING-CANDIDATE', candVisaIssuance: '2026-01-01', candidateVisaDate: '2026-01-03' }]
      };
      window.dbSave = () => Promise.resolve(true);
      window.firebase = {
        auth: () => ({ currentUser: actor }),
        database: () => ({ ref: path => ({ path, on: () => {} }) })
      };
      window.SafwatPersistence = {
        versionFor: () => 0,
        signature: db => JSON.stringify(db),
        remember: () => {},
        commit: (_ref, options) => new Promise((resolve, reject) => {
          const snapshot = JSON.parse(JSON.stringify(options.db));
          pendingWrites.push({ uid: options.uid, snapshot, resolve, reject });
        })
      };
      window.finishWrite = index => {
        const write = pendingWrites[index];
        write.resolve({ data: write.snapshot, version: index + 1, savedAt: '2026-12-03T01:00:00.000Z' });
      };
    });
    await page.addScriptTag({ path: 'public/js/legacy/098-clairestep1.js' });
    return page;
  }
  async function revoke(page) {
    await page.evaluate(() => { actor = null; document.body.classList.remove('ent-authenticated'); });
    await page.evaluate(() => Promise.resolve());
  }
  async function newSession(page) {
    await page.evaluate(() => {
      actor = { uid: 'synthetic-b', displayName: 'Synthetic B', isAnonymous: false }; Session.role = 'editor';
      window.DB = { meta: { session: 'B' }, recruitmentCases: [{ id: 'RC-1', name: 'CURRENT-B-CANDIDATE', stage: 'MEDICAL' }], visaRecords: [] };
      document.body.classList.add('ent-authenticated');
    });
    await page.evaluate(() => Promise.resolve());
  }
  try {
    const page = await setup();
    const initialStatus=await page.evaluate(()=>CLAIRE.status());
    assert.equal(initialStatus.baselineVerified,true,'Approved database has a verified initial baseline');
    assert.equal(initialStatus.unsavedChanges,false,'Initial approved database is not dirty');
    assert.equal(initialStatus.loadedRevision,0,'Loaded cloud revision is reported separately from writes');
    assert.equal(initialStatus.lastWrittenVersion,null,'Reading an existing revision is not a local save');
    await page.evaluate(() => { Session.role = 'viewer'; });
    const elevated = await page.evaluate(() => CLAIRE.do('case.update', { id: 'RC-1', patch: { name: 'UNAUTHORIZED CHANGE' } }, { by: 'caller', role: 'admin' }));
    assert.equal(elevated.ok, false); assert.equal(elevated.code, 'forbidden');
    assert.equal(await page.evaluate(() => pendingWrites.length), 0);
    assert.equal(await page.evaluate(() => DB.recruitmentCases[0].name), 'PRIVATE-A-CANDIDATE');

    await page.evaluate(() => {
      Session.role = 'editor'; window.actionResult = undefined;
      CLAIRE.do('case.update', { id: 'RC-1', patch: { name: 'AUTHORIZED-EDIT' } }, { by: 'Synthetic A' }).then(result => { actionResult = result; });
    });
    await page.waitForFunction(() => pendingWrites.length === 1);
    assert.equal(await page.evaluate(() => pendingWrites[0].uid), 'synthetic-a');
    assert.equal(await page.evaluate(() => pendingWrites[0].snapshot.recruitmentCases[0].name), 'AUTHORIZED-EDIT');
    await page.evaluate(() => finishWrite(0));
    await page.waitForFunction(() => actionResult !== undefined);
    assert.equal(await page.evaluate(() => actionResult.ok), true);
    assert.equal(await page.evaluate(() => CLAIRE.journal().length), 1);
    assert.equal(await page.evaluate(() => CLAIRE.journal()[0].images['case:RC-1'].rec.name), 'PRIVATE-A-CANDIDATE');

    await page.evaluate(() => { window.undoResult = undefined; CLAIRE.undo(actionResult.journalId, { by: 'Synthetic A' }).then(result => { undoResult = result; }); });
    await page.waitForFunction(() => pendingWrites.length === 2);
    await page.evaluate(() => finishWrite(1));
    await page.waitForFunction(() => undoResult !== undefined);
    assert.equal(await page.evaluate(() => undoResult.ok), true);
    assert.equal(await page.evaluate(() => DB.recruitmentCases[0].name), 'PRIVATE-A-CANDIDATE');
    assert.deepEqual(await page.evaluate(() => CLAIRE.journal().map(entry => entry.action)), ['case.update', 'core.restore']);
    assert.deepEqual(await page.evaluate(() => CLAIRE.usage()), { 'case.update': 1, 'core.restore': 1 });

    assert.ok(await page.evaluate(() => CLAIRE.scan()) >= 2);
    await page.evaluate(() => CLAIRE.open('findings'));
    assert.match(await page.locator('#clairePanel .body').innerText(), /PRIVATE-MISSING-CANDIDATE/);
    await page.evaluate(() => { window.oldFinding = document.querySelector('#clairePanel [data-open]'); });
    await revoke(page);
    const signedOutStatus=await page.evaluate(()=>CLAIRE.status());
    assert.equal(signedOutStatus.dbLoaded,false,'Signed-out state must not expose previous loaded database');
    assert.equal(signedOutStatus.baselineVerified,false,'Signed-out state has no current verified baseline');
    assert.equal(signedOutStatus.lastWrittenVersion,null,'Previous account save revision cleared on sign-out');
    assert.deepEqual(await page.evaluate(() => CLAIRE.journal()), []);
    assert.deepEqual(await page.evaluate(() => CLAIRE.findings()), []);
    assert.deepEqual(await page.evaluate(() => CLAIRE.usage()), {});
    assert.equal(await page.locator('#clairePanel .body').innerText(), '');
    assert.equal(await page.locator('#claireBadge').innerText(), '');
    assert.equal(await page.locator('#clairePanel').evaluate(el => el.classList.contains('open')), false);
    await page.evaluate(() => { CLAIRE.open('findings'); document.getElementById('claireBtn').click(); document.querySelector('#clairePanel .body').append(oldFinding); oldFinding.click(); });
    assert.equal(await page.locator('#clairePanel').evaluate(el => el.classList.contains('open')), false);
    assert.deepEqual(await page.evaluate(() => openedRecords), []);
    assert.equal(await page.evaluate(() => CLAIRE.scan()), 0);
    const denied = await page.evaluate(() => CLAIRE.do('case.update', { id: 'RC-1', patch: { name: 'DENIED' } }, { role: 'admin' }));
    assert.equal(denied.code, 'signed-out');
    assert.equal(await page.evaluate(() => pendingWrites.length), 2);
    assert.equal((await page.evaluate(() => CLAIRE.undo(actionResult.journalId))).ok, false);
    await newSession(page);
    const newSessionStatus=await page.evaluate(()=>CLAIRE.status());
    assert.equal(newSessionStatus.unsavedChanges,false,'Fresh actor must not inherit old account dirty baseline');
    assert.equal(newSessionStatus.lastWrittenVersion,null,'New actor must not inherit previous account save');
    assert.equal(newSessionStatus.baselineVerified,true,'New actor gets its own loaded object baseline');
    await page.evaluate(()=>{DB.recruitmentCases[0].stage='SYNTHETIC CHANGED STAGE';});
    assert.equal(await page.evaluate(()=>CLAIRE.status().unsavedChanges),true,'Uncommitted changes must still be detected');
    await page.evaluate(()=>{DB.recruitmentCases[0].stage='MEDICAL';});
    assert.equal(await page.evaluate(()=>CLAIRE.status().unsavedChanges),false,'Reverted changes are not dirty');
    assert.deepEqual(await page.evaluate(() => CLAIRE.journal()), []);
    assert.deepEqual(await page.evaluate(() => CLAIRE.findings()), []);
    assert.equal(await page.evaluate(() => CLAIRE.scan()), 0);
    await page.close();

    for (const outcome of ['resolve', 'reject']) {
      const race = await setup();
      await race.evaluate(() => { window.result = undefined; CLAIRE.do('case.update', { id: 'RC-1', patch: { name: 'PRIVATE-A-PENDING-EDIT' } }, { by: 'Synthetic A' }).then(value => { result = value; }); });
      await race.waitForFunction(() => pendingWrites.length === 1);
      await revoke(race); await newSession(race);
      const before = await race.evaluate(() => JSON.stringify(DB));
      await race.evaluate(outcome => {
        if (outcome === 'resolve') finishWrite(0);
        else pendingWrites[0].reject(new Error('Synthetic deferred write rejection'));
      }, outcome);
      await race.waitForFunction(() => result !== undefined);
      assert.equal(await race.evaluate(() => result.ok), false);
      assert.equal(await race.evaluate(() => result.code), 'session-changed');
      assert.deepEqual(await race.evaluate(() => CLAIRE.journal()), [], 'Old ' + outcome + ' must not append the previous actor’s undo journal');
      assert.deepEqual(await race.evaluate(() => CLAIRE.usage()), {});
      assert.equal(await race.evaluate(() => JSON.stringify(DB)), before, 'Old ' + outcome + ' must not restore an earlier snapshot into the new DB');
      assert.doesNotMatch(await race.locator('#clairePanel').innerText(), /PRIVATE-A-CANDIDATE|PRIVATE-A-PENDING-EDIT/);
      await race.close();
    }
    // Normal cloud echo: another registered object with the exact acknowledged
    // payload must NOT turn a successful write into a false session-change error.
    const echo = await setup();
    await echo.evaluate(() => {
      window.echoResult=undefined;
      CLAIRE.do('case.update',{id:'RC-1',patch:{name:'AUTHORIZED-ECHO-WRITE'}},{by:'Synthetic A'})
        .then(v=>{window.echoResult=v;});
    });
    await echo.waitForFunction(()=>pendingWrites.length===1);
    await echo.evaluate(()=>{
      window.DB=JSON.parse(JSON.stringify(pendingWrites[0].snapshot));
      finishWrite(0);
    });
    await echo.waitForFunction(()=>window.echoResult!==undefined);
    assert.equal(await echo.evaluate(()=>window.echoResult.ok),true,'Identical cloud echo must be accepted as committed');
    assert.equal(await echo.evaluate(()=>DB.recruitmentCases[0].name),'AUTHORIZED-ECHO-WRITE');
    await echo.close();

    // A different local DB replacement under the same actor must NOT be
    // mistaken for the server echo; its pending result must be rejected.
    const replaced = await setup();
    await replaced.evaluate(()=>{
      window.replaceResult=undefined;
      CLAIRE.do('case.update',{id:'RC-1',patch:{name:'PENDING-REPLACED-WRITE'}},{by:'Synthetic A'})
        .then(v=>{window.replaceResult=v;});
    });
    await replaced.waitForFunction(()=>pendingWrites.length===1);
    await replaced.evaluate(()=>{
      window.DB={meta:{different:true},recruitmentCases:[{id:'RC-1',name:'DIFFERENT-DATABASE'}],visaRecords:[]};
      finishWrite(0);
    });
    await replaced.waitForFunction(()=>window.replaceResult!==undefined);
    assert.equal(await replaced.evaluate(()=>window.replaceResult.ok),false,'Unrelated DB replacement must invalidate acknowledgement');
    assert.equal(await replaced.evaluate(()=>DB.recruitmentCases[0].name),'DIFFERENT-DATABASE');
    await replaced.close();

    assert.deepEqual(errors, []);
    assert.deepEqual(requests, [], 'All persistence remained inside the synthetic stub');
    console.log('CLAIRE kernel Chromium PASS: actual authorized action and undo, viewer role spoof rejection, findings/journal cleanup, unauthorized open/scan/action, and deferred write success/failure across revocation without stale journal or new-DB rollback. No live database calls.');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
