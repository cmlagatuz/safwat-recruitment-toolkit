/* Real legacy privacy boundaries, isolated synthetic actors and deferred reads. No live network. */
const { chromium } = require('playwright');
const fs = require('node:fs');
const assert = require('node:assert/strict');

(async () => {
  const browser = await chromium.launch({ headless: true, ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}) });
  const source = fs.readFileSync('public/index.html', 'utf8').replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, '');
  const errors = [];
  async function pageFor() {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/*', route => route.request().url() === 'http://privacy.test/' ? route.fulfill({ status: 200, contentType: 'text/html', body: source }) : route.abort());
    await page.goto('http://privacy.test/');
    for (const [, href] of source.matchAll(/<link[^>]*href="(\/css\/[^"?]+)(?:\?[^\"]*)?"/g)) await page.addStyleTag({ path: 'public' + href });
    await page.addScriptTag({ path: 'public/js/toolkit-core.js' });
    await page.evaluate(() => {
      window.ticks = {}; window.EntCore = { every: (key, callback) => { ticks[key] = callback; } };
      document.body.classList.add('ent-authenticated');
      document.getElementById('entAuthGate').classList.remove('open');
      window.authActor = { uid: 'synthetic-a', isAnonymous: false, displayName: 'Synthetic A' };
      window.authStub = { get currentUser() { return authActor; }, onAuthStateChanged: () => () => {} };
      window.firebase = { auth: () => authStub };
      window.EntExport = { xlsx: (headers, rows) => { window.lastExport = { headers, rows }; } };
      window._entCEOExport = EntExport.xlsx;
      document.getElementById('ceoDashOv').classList.add('open');
      document.getElementById('ceoDashBody').innerHTML = '<div class="ceo-tiles"><div class="ceo-tile" data-proj="OTHER"><div class="name">Other Clients</div><div class="kpis"></div></div></div><div class="ceo-sec"><h3>Client Leaderboard</h3></div>';
    });
    return page;
  }
  async function signOut(page) {
    await page.evaluate(() => { window.authActor = null; document.body.classList.remove('ent-authenticated'); });
    await page.evaluate(() => Promise.resolve());
  }
  async function signIn(page, uid = 'synthetic-b') {
    await page.evaluate(uid => { window.authActor = { uid, isAnonymous: false, displayName: uid }; document.body.classList.add('ent-authenticated'); }, uid);
    await page.evaluate(() => Promise.resolve());
  }
  try {
    // 075: cached filter metadata and drill rows belong to one approved session.
    const executive = await pageFor();
    await executive.evaluate(() => {
      window.DB = { recruitmentCases: [{ id: 'RC-000001', name: 'PRIVATE-ALPHA-CANDIDATE', passport: 'TEST-PASSPORT-ALPHA', client: 'PRIVATE-ALPHA-CLIENT', stage: 'MEDICAL', updatedAt: '2020-01-01' }], visaRecords: [] };
    });
    await executive.addScriptTag({ path: 'public/js/legacy/075-ceoexecutivelayerv371.js' });
    await executive.addScriptTag({ path: 'public/js/interface-polish.js' });
    await executive.evaluate(() => _entCEOExecRefresh());
    await executive.locator('#xdToggleFilters').click();
    await executive.locator('#xdFilter-client').selectOption('PRIVATE-ALPHA-CLIENT');
    await executive.locator('#xdRange [data-r="M"]').click();
    await executive.locator('#xdPrev').click();
    await executive.locator('[data-att="stalled"]').click();
    assert.match(await executive.locator('#xdDrillBody').innerText(), /PRIVATE-ALPHA-CANDIDATE/);
    await executive.evaluate(() => {
      document.getElementById('entSecurityPanel').classList.add('open');
      document.getElementById('ceoModOv').classList.add('open');
    });
    await signOut(executive);
    assert.equal(await executive.locator('#xdDrillBody').innerText(), '');
    assert.equal(await executive.locator('#xdDrill').evaluate(node => node.classList.contains('open')), false);
    assert.equal(await executive.locator('#ceoDashBody').innerText(), '');
    assert.equal(await executive.locator('.ent-slideover.open,#ceoDashOv.open,#ceoModOv.open').count(), 0);
    const clearedScope = await executive.evaluate(() => _entCEOExecScope());
    assert.equal(clearedScope.range, 'ALL');
    assert.equal(Object.values(clearedScope.filters).some(Boolean), false);
    await executive.evaluate(() => document.getElementById('xdDrillExport').click());
    assert.deepEqual(await executive.evaluate(() => lastExport.rows), []);
    await executive.evaluate(() => {
      window.DB = { recruitmentCases: [], visaRecords: [] };
      document.getElementById('ceoDashBody').innerHTML = '<div class="ceo-tile" data-proj="OTHER">New independent session</div>';
    });
    await signIn(executive);
    await executive.evaluate(() => { document.getElementById('ceoDashOv').classList.add('open'); _entCEOExecRefresh(); });
    assert.equal(await executive.locator('.xd-kpi').first().locator('b').innerText(), '0');
    await executive.locator('#xdRange [data-r="M"]').click();
    const newMonth = await executive.evaluate(() => ({ from: _entCEOExecScope().from, current: SafwatCore.isoDate(new Date(new Date().getFullYear(), new Date().getMonth(), 1)) }));
    assert.equal(newMonth.from, newMonth.current, 'A new session starts the current month, not the previous actor’s historical anchor');
    assert.doesNotMatch(await executive.locator('#ceoDashBody').innerText(), /PRIVATE-ALPHA/);
    await executive.close();

    // 078: cached cloud fallback cannot supersede an active empty DB or cross actors.
    const cache = await pageFor();
    await cache.evaluate(() => {
      delete window.DB;
      window.pendingReads = [];
      firebase.database = () => ({ ref: path => ({ once: () => new Promise(resolve => pendingReads.push({ uid: authActor?.uid, path, resolve })) }) });
      window.resolveRead = (index, name) => pendingReads[index].resolve({ val: () => ({ data: { recruitmentCases: [{ id: 'RC-000001', name, passport: 'TEST-CACHE-PASSPORT', client: 'Test Client', stage: 'DEPLOYED', dateArrivalKsa: SafwatCore.today() }], visaRecords: [] } }) });
    });
    await cache.addScriptTag({ path: 'public/js/legacy/078-ceov393.js' });
    await cache.addScriptTag({ path: 'public/js/interface-polish.js' });
    await cache.evaluate(() => ticks['ceo.v393']());
    await cache.waitForFunction(() => pendingReads.length === 1);
    await cache.evaluate(() => resolveRead(0, 'PRIVATE-CACHED-A'));
    await cache.waitForFunction(() => _entCEO_DB().recruitmentCases?.[0]?.name === 'PRIVATE-CACHED-A');
    await cache.locator('.pd-day[data-cal="arr"][data-day]').first().click();
    assert.match(await cache.locator('#pdCalBody').innerText(), /PRIVATE-CACHED-A/);
    await cache.evaluate(() => { window.DB = { recruitmentCases: [], visaRecords: [] }; });
    assert.deepEqual(await cache.evaluate(() => _entCEO_DB()), { recruitmentCases: [], visaRecords: [] });
    await cache.evaluate(() => ticks['ceo.v393']());
    assert.equal(await cache.evaluate(() => pendingReads.length), 1, 'An authoritative empty DB must not cause repeated fallback cloud reads');
    await signOut(cache);
    assert.deepEqual(await cache.evaluate(() => _entCEO_DB()), {});
    assert.equal(await cache.locator('#pdCalBody').innerText(), '', 'Calendar detail DOM is cleared on access loss');
    await cache.evaluate(() => document.getElementById('pdCalExport').click());
    assert.deepEqual(await cache.evaluate(() => lastExport.rows), [], 'Calendar export payload is cleared, not merely hidden');
    await cache.evaluate(() => { delete window.DB; ticks['ceo.v393'](); });
    assert.equal(await cache.evaluate(() => pendingReads.length), 1, 'No fallback fetch while unauthorized');
    await signIn(cache, 'synthetic-a');
    assert.deepEqual(await cache.evaluate(() => _entCEO_DB()), {}, 'Cleared cache cannot reappear on the next sign-in');
    await cache.evaluate(() => ticks['ceo.v393']());
    await cache.waitForFunction(() => pendingReads.length === 2);
    await signOut(cache);
    await signIn(cache, 'synthetic-b');
    await cache.evaluate(() => ticks['ceo.v393']());
    await cache.waitForFunction(() => pendingReads.length === 3);
    await cache.evaluate(() => resolveRead(1, 'PRIVATE-DELAYED-A'));
    assert.deepEqual(await cache.evaluate(() => _entCEO_DB()), {}, 'Late old-session snapshot is discarded');
    await cache.evaluate(() => ticks['ceo.v393']());
    assert.equal(await cache.evaluate(() => pendingReads.length), 3, 'An old finally block cannot unlock the new actor’s pending read');
    await cache.evaluate(() => resolveRead(2, 'CURRENT-B'));
    await cache.waitForFunction(() => _entCEO_DB().recruitmentCases?.[0]?.name === 'CURRENT-B');
    await signOut(cache); await signIn(cache, 'synthetic-a');
    await cache.evaluate(() => ticks['ceo.v393']());
    await cache.waitForFunction(() => pendingReads.length === 4);
    await cache.evaluate(() => { authActor = { uid: 'synthetic-c', isAnonymous: false }; resolveRead(3, 'PRIVATE-WRONG-UID'); });
    assert.deepEqual(await cache.evaluate(() => _entCEO_DB()), {}, 'UID mismatch also rejects a pending response');
    await cache.close();

    // The legacy browser-storage entry is removed even when chat is disabled or unmounted.
    const disabledChat = await pageFor();
    await disabledChat.evaluate(() => { sessionStorage.setItem('claire.chat', 'PRIVATE-DISABLED-CHAT'); localStorage.setItem('claire.chat.off', '1'); });
    await disabledChat.addScriptTag({ path: 'public/js/legacy/100-clairechatv740.js' });
    assert.equal(await disabledChat.evaluate(() => sessionStorage.getItem('claire.chat')), null);
    assert.equal(await disabledChat.locator('#claireChat').count(), 0);
    await disabledChat.close();

    // 100: chat is memory-only, closures are retired, and delayed work is session-bound.
    const chat = await pageFor();
    await chat.evaluate(() => {
      document.getElementById('ceoDashOv').classList.remove('open');
      window.DB = { recruitmentCases: [{ id: 'RC-000001', name: 'PRIVATE-CHAT-A', passport: 'TEST-CHAT-PASSPORT', client: 'Synthetic Client', stage: 'MEDICAL' }], visaRecords: [] };
      sessionStorage.setItem('claire.chat', JSON.stringify([{ w: 'me', t: 'PRIVATE-OLD-STORED-QUERY' }]));
      window.storageWrites = [];
      const storageSet = Storage.prototype.setItem;
      Storage.prototype.setItem = function(key, value) { storageWrites.push({ key, value }); return storageSet.call(this, key, value); };
      const dock = document.createElement('div'); dock.id = 'claireDock'; dock.innerHTML = '<button id="claireBtn">CLAIRE</button>'; document.body.append(dock);
      const panel = document.createElement('aside'); panel.id = 'clairePanel'; panel.setAttribute('aria-label', 'CLAIRE');
      // 098 normally supplies this fixed panel frame; only its data APIs are stubbed here.
      panel.style.cssText = 'position:fixed;inset:0 0 0 auto;width:400px;z-index:100052;overflow-y:auto;background:var(--paper)';
      panel.innerHTML = '<div class="ch"><button class="x" type="button">Close</button><b>CLAIRE</b><small>Assistant</small></div><div class="tabs"><button data-t="status">Status</button><button data-t="findings">Findings</button><button data-t="activity">Activity</button></div><div class="body"></div>';
      document.body.append(panel);
      const selectTab = target => { panel.querySelectorAll('.tabs button').forEach(button => button.classList.toggle('on', button.dataset.t === target)); };
      panel.querySelector('.tabs').onclick = event => { if (event.target.matches('button')) selectTab(event.target.dataset.t); };
      dock.querySelector('button').onclick = () => panel.classList.toggle('open');
      panel.querySelector('.x').onclick = () => panel.classList.remove('open');
      window.openedRecords = []; window.openCaseForm = id => openedRecords.push(id);
      window.pendingBrain = []; window.pendingUndo = []; window.pendingFlush = [];
      window.recognitions = [];
      window.SpeechRecognition = function() { recognitions.push(this); this.start = () => this.onstart?.(); this.abort = () => {}; this.stop = () => this.onend?.(); };
      window.CLAIRE = {
        status: () => ({ role: 'editor', cloudReady: true, unsavedChanges: true, saves: { written: 0, skipped: 0, merged: 0, failed: 0 } }),
        toIso: SafwatCore.isoDate, findings: () => [], scan: () => 0,
        journal: () => [{ id: 'OLD-ACTION', action: 'synthetic.change', by: 'Synthetic A', at: Date.now(), images: { 'RC-000001': {} } }],
        undo: () => new Promise(resolve => pendingUndo.push(resolve)), flush: () => new Promise(resolve => pendingFlush.push(resolve)),
        brain: () => new Promise(resolve => pendingBrain.push(resolve)),
        open: tab => { panel.classList.add('open'); selectTab(tab); }, close: () => panel.classList.remove('open')
      };
    });
    await chat.addScriptTag({ path: 'public/js/legacy/100-clairechatv740.js' });
    await chat.addScriptTag({ path: 'public/js/interface-polish.js' });
    assert.equal(await chat.evaluate(() => sessionStorage.getItem('claire.chat')), null);
    assert.doesNotMatch(await chat.locator('#claireChat').innerText(), /PRIVATE-OLD-STORED-QUERY/);
    await chat.evaluate(() => { CLAIRE.voice('off'); CLAIRE.chat('RC-000001'); });
    await chat.waitForFunction(() => document.querySelector('.cc-log').textContent.includes('PRIVATE-CHAT-A'));
    assert.equal(await chat.evaluate(() => storageWrites.some(write => /PRIVATE|PASSPORT|RC-000001/.test(write.value))), false);
    assert.equal(await chat.evaluate(() => sessionStorage.getItem('claire.chat')), null);
    await chat.evaluate(() => { window.retiredAction = document.querySelector('.cc-act'); });
    await signOut(chat);
    assert.equal(await chat.locator('.cc-log').innerText(), '');
    assert.equal(await chat.locator('#clairePanel').evaluate(node => node.classList.contains('open')), false);
    assert.match(await chat.evaluate(() => CLAIRE.ask('RC-000001')), /Sign in with an approved account/);
    assert.equal(await chat.evaluate(() => document.body.classList.contains('ent-authenticated')), false);
    await signIn(chat);
    await chat.evaluate(() => {
      window.DB = { recruitmentCases: [], visaRecords: [] };
      document.querySelector('.cc-log').append(retiredAction); retiredAction.click(); retiredAction.remove();
    });
    assert.deepEqual(await chat.evaluate(() => openedRecords), [], 'Retired action identifiers cannot invoke old record closures');
    await chat.evaluate(() => CLAIRE.chat('orbital puzzle zqx'));
    await chat.waitForFunction(() => pendingBrain.length === 1);
    await signOut(chat); await signIn(chat, 'synthetic-c');
    await chat.evaluate(() => pendingBrain[0]('PRIVATE-DELAYED-BRAIN'));
    assert.doesNotMatch(await chat.locator('.cc-log').innerText(), /PRIVATE-DELAYED-BRAIN|orbital puzzle/);
    await chat.evaluate(() => CLAIRE.chat('undo'));
    await chat.waitForSelector('.cc-act.fill');
    await chat.locator('.cc-act.fill').click();
    assert.equal(await chat.evaluate(() => pendingUndo.length), 1);
    await signOut(chat); await signIn(chat, 'synthetic-d');
    await chat.evaluate(() => pendingUndo[0]({ ok: true, say: 'PRIVATE-DELAYED-UNDO' }));
    assert.doesNotMatch(await chat.locator('.cc-log').innerText(), /PRIVATE-DELAYED-UNDO/, 'An earlier actor’s action reply must not enter the new session');
    await chat.evaluate(() => CLAIRE.chat('save now'));
    await chat.waitForSelector('.cc-act.fill');
    await chat.evaluate(() => { authActor = null; document.body.classList.remove('ent-authenticated'); document.querySelector('.cc-act.fill').click(); });
    assert.equal(await chat.evaluate(() => pendingFlush.length), 0, 'Revocation blocks an action immediately, before MutationObserver cleanup');
    await signIn(chat, 'synthetic-d');
    await chat.evaluate(() => CLAIRE.chat('save now'));
    await chat.waitForSelector('.cc-act.fill');
    await chat.locator('.cc-act.fill').click();
    assert.equal(await chat.evaluate(() => pendingFlush.length), 1);
    await signOut(chat); await signIn(chat, 'synthetic-e');
    await chat.evaluate(() => pendingFlush[0](true));
    assert.doesNotMatch(await chat.locator('.cc-log').innerText(), /Saved|Save request completed/, 'An old save cannot report success for the new session');
    await chat.evaluate(() => { CLAIRE.open('chat'); document.querySelector('.cc-mic').click(); });
    assert.equal(await chat.evaluate(() => recognitions.length), 1);
    await chat.evaluate(() => recognitions[0].onresult({ resultIndex: 0, results: [Object.assign([{ transcript: 'PRIVATE-OLD-VOICE' }], { isFinal: true })] }));
    await signOut(chat); await signIn(chat, 'synthetic-f');
    await chat.evaluate(() => {
      recognitions[0].onend();
      recognitions[0].onresult({ resultIndex: 0, results: [Object.assign([{ transcript: 'PRIVATE-LATE-VOICE' }], { isFinal: true })] });
    });
    assert.equal(await chat.locator('#claireChat input').inputValue(), '');
    assert.doesNotMatch(await chat.locator('.cc-log').innerText(), /PRIVATE-OLD-VOICE|PRIVATE-LATE-VOICE/);
    await chat.evaluate(() => CLAIRE.chat('another orbital puzzle zqx'));
    await chat.waitForFunction(() => pendingBrain.length === 2);
    await chat.evaluate(() => { authActor = { uid: 'synthetic-g', isAnonymous: false }; pendingBrain[1]('PRIVATE-WRONG-UID-REPLY'); });
    assert.doesNotMatch(await chat.locator('.cc-log').innerText(), /PRIVATE-WRONG-UID-REPLY/, 'A changed Auth UID also invalidates delayed chat replies');
    await chat.evaluate(() => CLAIRE.chat('save now'));
    await chat.waitForSelector('.cc-act.fill');
    await chat.evaluate(() => { window.sameTaskAction = document.querySelector('.cc-act.fill'); CLAIRE.chat('third orbital puzzle zqx'); });
    await chat.waitForFunction(() => pendingBrain.length === 3);
    await chat.evaluate(() => {
      document.querySelector('#claireChat input').value = 'PRIVATE-SAME-TASK-INPUT';
      // This is one synchronous task, with the same Firebase UID before and after.
      // A final-state-only MutationObserver would miss the revoked interval.
      document.body.classList.remove('ent-authenticated');
      document.body.classList.add('ent-authenticated');
    });
    assert.equal(await chat.evaluate(() => authActor.uid), 'synthetic-g');
    assert.equal(await chat.evaluate(() => document.body.classList.contains('ent-authenticated')), true);
    assert.equal(await chat.locator('.cc-log').innerText(), '', 'A revoked interval clears chat even when access is restored in the same task');
    assert.equal(await chat.locator('#claireChat input').inputValue(), '');
    assert.equal(await chat.locator('#clairePanel').evaluate(node => node.classList.contains('open')), false);
    await chat.evaluate(() => {
      pendingBrain[2]('PRIVATE-SAME-TASK-BRAIN');
      document.querySelector('.cc-log').append(sameTaskAction); sameTaskAction.click(); sameTaskAction.remove();
    });
    assert.equal(await chat.evaluate(() => pendingFlush.length), 1, 'An action issued before same-task revocation remains retired after access returns');
    assert.doesNotMatch(await chat.locator('.cc-log').innerText(), /PRIVATE-SAME-TASK-BRAIN/, 'A reply issued before same-task revocation is discarded even with an unchanged UID');
    assert.equal(await chat.evaluate(() => sessionStorage.getItem('claire.chat')), null);
    await chat.close();
    assert.deepEqual(errors, []);
    console.log('Session privacy passed: executive drill/filter/cache cleanup; empty-current-DB precedence without repeat reads; delayed cloud response/UID rejection; calendar DOM/export purge; memory-only CLAIRE chat; retired action closures; immediate action denial; deferred brain/undo/save/voice isolation; same-task revoke/restore cleanup and delayed-action rejection; shared dialog cleanup without granting access.');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
