/* Real 101/102 engines, synthetic records, a deferred on-device mock and blocked network. */
const { chromium } = require('playwright');
const assert = require('node:assert/strict');

(async () => {
  const browser = await chromium.launch({ headless: true, ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}) });
  const errors = [], requests = [];
  async function setup(local = true) {
    const page = await browser.newPage();
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/*', route => {
      if (route.request().url() === 'http://claire-engines.test/') return route.fulfill({ contentType: 'text/html', body: '<!doctype html><body><div id="claireChat"><div class="cc-log"></div><form><input aria-label="Query"><button>Ask</button></form></div></body>' });
      requests.push(route.request().url()); return route.abort();
    });
    await page.goto('http://claire-engines.test/');
    await page.evaluate(() => {
      window.actor = { uid: 'synthetic-a' };
      window.firebase = { auth: () => ({ currentUser: actor }) };
      document.body.classList.add('ent-authenticated');
      window.DB = { meta: { savedAt: 'same-revision' }, visaRecords: [{ id: 'VR-1', fullName: 'PRIVATE-ALPHA-VISA', client: 'Alpha Client', statusVisa: 'UNUSED', expirationDate: '2028-01-01', visaCategory: 'Worker' }], recruitmentCases: [{ id: 'RC-1', name: 'PRIVATE-ALPHA-CANDIDATE', client: 'Alpha Client', nationality: 'FILIPINO', position: 'Welder', stage: 'MEDICAL', basicSalary: 1800 }] };
      window.rulesCalls = []; window.opened = []; window.exports = []; window.prompts = []; window.pendingModels = []; window.destroyedModels = 0;
      window.CLAIRE = { ask: q => { rulesCalls.push(q); return 'BUILT-IN RESPONSE'; }, status: () => ({ role: 'editor' }), voice: () => 'off', close: () => {}, toIso: value => /^\d{4}-\d{2}-\d{2}/.test(String(value)) ? String(value).slice(0, 10) : '' };
      window.openVisaForm = id => opened.push(id); window.openCaseForm = id => opened.push(id);
      HTMLAnchorElement.prototype.click = function () { exports.push(this.download); };
      window.LanguageModel = {
        availability: () => Promise.resolve('available'),
        create: () => Promise.resolve({
          clone: () => Promise.resolve({ prompt: prompt => { prompts.push(prompt); return new Promise((resolve, reject) => pendingModels.push({ resolve, reject })); }, destroy: () => { destroyedModels++; } }),
          destroy: () => { destroyedModels++; }
        })
      };
      window.submitQuery = query => { const form = document.querySelector('#claireChat form'); form.querySelector('input').value = query; form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); };
    });
    await page.addScriptTag({ path: 'public/js/legacy/101-clairefreebrainv752.js' });
    if (local) await page.addScriptTag({ path: 'public/js/legacy/102-clairelocalbrainv760.js' });
    return page;
  }
  async function revoke(page) {
    await page.evaluate(() => { actor = null; document.body.classList.remove('ent-authenticated'); });
    await page.evaluate(() => Promise.resolve());
  }
  async function approve(page, uid = 'synthetic-b') {
    await page.evaluate(uid => {
      actor = { uid }; document.body.classList.add('ent-authenticated');
      window.DB = { meta: { savedAt: 'same-revision' }, visaRecords: [{ id: 'VR-2', fullName: 'CURRENT-BETA-VISA', client: 'Beta Client', statusVisa: 'UNUSED', expirationDate: '2028-01-01', visaCategory: 'Worker' }], recruitmentCases: [{ id: 'RC-2', name: 'CURRENT-BETA-CANDIDATE', client: 'Beta Client', nationality: 'INDIAN', position: 'Driver', stage: 'SOURCING', basicSalary: 1700 }] };
    }, uid);
    await page.evaluate(() => Promise.resolve());
  }
  try {
    const page = await setup();
    assert.equal((await page.evaluate(() => CLAIRE.ai.status())).on, false);
    assert.match(await page.evaluate(() => CLAIRE.ai.ask('list candidates')), /off/);
    assert.equal(await page.evaluate(() => pendingModels.length), 0, 'Direct ai.ask respects the default AI-off setting');
    assert.deepEqual(await page.evaluate(() => CLAIRE.ai.schema().case.fields.client.values), ['Alpha Client']);
    const localResult = await page.evaluate(() => CLAIRE.local.run(CLAIRE.local.plan('list candidates')));
    assert.match(localResult.html, /PRIVATE-ALPHA-CANDIDATE/);
    assert.ok(await page.evaluate(() => !!CLAIRE.local.last()));
    await page.evaluate(() => {
      const local = CLAIRE.local.run(CLAIRE.local.plan('list candidates'));
      const ai = CLAIRE.ai.run({ entity: 'case', op: 'list', where: [], columns: ['name', 'client'] });
      const log = document.querySelector('.cc-log'); log.innerHTML = local.html + ai.html;
      window.staleLocal = log.querySelector('[data-c76]'); window.staleAi = log.querySelector('[data-cb]');
    });
    await page.locator('[data-c76]').first().click();
    await page.locator('[data-cb]').first().click();
    assert.deepEqual(await page.evaluate(() => opened), ['RC-1', 'RC-1']);
    await page.evaluate(() => submitQuery('candidates by client'));
    assert.match(await page.locator('.cc-log').innerText(), /Alpha Client/);

    // Leave DB deliberately populated: the API itself must deny unauthorized reads.
    await revoke(page);
    const denied = await page.evaluate(async () => ({ schema: CLAIRE.ai.schema(), aiPlan: CLAIRE.ai.lastPlan(), localPlan: CLAIRE.local.plan('list candidates'), last: CLAIRE.local.last(), localAsk: CLAIRE.local.ask('list candidates'), localRun: CLAIRE.local.run({ entity: 'case', op: 'list', where: [] }), aiRun: CLAIRE.ai.run({ entity: 'case', op: 'list', where: [] }), aiAsk: await CLAIRE.ai.ask('list candidates'), brain: await CLAIRE.brain('list candidates') }));
    assert.equal(denied.schema, null); assert.equal(denied.aiPlan, null); assert.equal(denied.localPlan, null); assert.equal(denied.last, null); assert.equal(denied.brain, null);
    for (const value of [denied.localAsk, denied.localRun.text, denied.aiRun.text, denied.aiAsk]) assert.match(value, /approved account/);
    assert.doesNotMatch(JSON.stringify(denied), /PRIVATE-ALPHA|Alpha Client/);
    await page.evaluate(() => submitQuery('list candidates'));
    assert.equal(await page.locator('.cc-log').innerText(), '');
    assert.equal(await page.locator('input').inputValue(), '');
    assert.equal(await page.evaluate(() => CLAIRE.ai.config({ engine: 'cloud' })), null);

    await approve(page);
    await page.evaluate(() => { const log = document.querySelector('.cc-log'); log.append(staleLocal, staleAi); staleLocal.click(); staleAi.click(); });
    assert.deepEqual(await page.evaluate(() => opened), ['RC-1', 'RC-1'], 'Old result actions are retired across sessions');
    assert.deepEqual(await page.evaluate(() => exports), []);
    assert.equal(await page.evaluate(() => CLAIRE.local.last()), null);
    assert.deepEqual(await page.evaluate(() => CLAIRE.ai.schema().case.fields.client.values), ['Beta Client'], 'Same-size data cannot reuse the prior session schema');
    const fresh = await page.evaluate(() => CLAIRE.local.run(CLAIRE.local.plan('candidates by client')));
    assert.match(fresh.html, /Beta Client/); assert.doesNotMatch(fresh.html, /Alpha Client/);

    // Both layers wrap C.brain. A deferred engine result cannot mutate the new session.
    await page.evaluate(() => { CLAIRE.ai.config({ engine: 'device' }); submitQuery('ai on'); window.oldAnswer = undefined; CLAIRE.ai.ask('compare synthetic horizons').then(value => { window.oldAnswer = value; }); });
    await page.waitForFunction(() => pendingModels.length === 1);
    await revoke(page); await approve(page, 'synthetic-c');
    await page.evaluate(() => { window.newAnswer = undefined; CLAIRE.ai.ask('list current candidates').then(value => { window.newAnswer = value; }); });
    await page.waitForFunction(() => pendingModels.length === 2);
    await page.evaluate(() => pendingModels[0].resolve(JSON.stringify({ reply: 'PRIVATE-OLD-ANSWER', op: 'list', entity: 'case', where: [{ field: 'client', op: 'eq', value: 'Alpha Client' }], columns: ['name'] })));
    await page.waitForFunction(() => oldAnswer !== undefined);
    assert.match(await page.evaluate(() => oldAnswer), /approved account/);
    assert.equal(await page.evaluate(() => CLAIRE.ai.lastPlan()), null);
    assert.doesNotMatch(await page.locator('.cc-log').innerText(), /PRIVATE-OLD-ANSWER|Alpha Client/);
    await page.evaluate(() => pendingModels[1].resolve(JSON.stringify({ reply: 'CURRENT-ANSWER', op: 'list', entity: 'case', where: [], columns: ['name'] })));
    await page.waitForFunction(() => newAnswer !== undefined);
    assert.match(await page.evaluate(() => newAnswer), /CURRENT-ANSWER/);
    assert.ok(await page.evaluate(() => !!CLAIRE.ai.lastPlan()));
    await page.evaluate(() => { window.nextAnswer = undefined; CLAIRE.ai.ask('current follow-up').then(value => { window.nextAnswer = value; }); });
    await page.waitForFunction(() => pendingModels.length === 3);
    const prompt = await page.evaluate(() => prompts[2]);
    assert.match(prompt, /CURRENT-ANSWER/); assert.doesNotMatch(prompt, /PRIVATE-OLD-ANSWER|Alpha Client|PRIVATE-ALPHA/);
    await page.evaluate(() => pendingModels[2].resolve(JSON.stringify({ reply: 'Current follow-up complete', op: 'answer' })));
    await page.waitForFunction(() => nextAnswer !== undefined);

    // Local brain's public Promise is also bound to the initiating session.
    await page.evaluate(() => { window.localPromiseResult = undefined; CLAIRE.brain('list candidates').then(value => { window.localPromiseResult = value; }); actor = { uid: 'different-actor' }; });
    await page.waitForFunction(() => localPromiseResult !== undefined);
    assert.equal(await page.evaluate(() => localPromiseResult), null);
    assert.equal(await page.evaluate(() => CLAIRE.local.last()), null);
    assert.equal(await page.evaluate(() => CLAIRE.ai.schema()), null, 'A new UID cannot borrow the old approval class');
    assert.match(await page.evaluate(() => CLAIRE.local.ask('list candidates')), /approved account/);
    const stored = await page.evaluate(() => [...Object.values(localStorage), ...Object.values(sessionStorage)].join(' '));
    assert.doesNotMatch(stored, /PRIVATE-|CURRENT-BETA|Alpha Client|Beta Client/);
    assert.ok(await page.evaluate(() => destroyedModels > 0));
    await page.close();

    // The 101 form interceptor must guard its own completion even without 102 installed.
    const typed = await setup(false);
    await typed.evaluate(() => { CLAIRE.ai.config({ engine: 'device' }); submitQuery('ai on'); submitQuery('compare synthetic horizons'); });
    await typed.waitForFunction(() => pendingModels.length === 1);
    await revoke(typed); await approve(typed);
    await typed.evaluate(() => pendingModels[0].resolve(JSON.stringify({ reply: 'PRIVATE-TYPED-RESPONSE', op: 'answer' })));
    await typed.evaluate(() => Promise.resolve());
    assert.equal(await typed.locator('.cc-log').innerText(), '');
    assert.deepEqual(await typed.evaluate(() => rulesCalls), [], 'A cancelled reply must not invoke fallback queries in the next session');
    // Removing and restoring the authorization class in the same task also retires old actions.
    await typed.evaluate(() => {
      const result = CLAIRE.ai.run({ entity: 'case', op: 'list', where: [], columns: ['name'] });
      document.querySelector('.cc-log').innerHTML = result.html;
      window.oldButton = document.querySelector('[data-cb]');
      document.body.classList.remove('ent-authenticated'); document.body.classList.add('ent-authenticated');
    });
    await typed.evaluate(() => { document.querySelector('.cc-log').append(oldButton); oldButton.click(); });
    assert.deepEqual(await typed.evaluate(() => opened), []);
    assert.deepEqual(errors, []);
    assert.deepEqual(requests, [], 'No external script, model or data request was made');
    console.log('CLAIRE engines Chromium PASS: actual 101/102 parsing and rendering, default external AI off, unauthorized APIs and form submissions, schema/plan/action cleanup, UID changes, same-task revocation, deferred old-session responses and cancelled fallback. Synthetic on-device mock only; zero external requests.');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
