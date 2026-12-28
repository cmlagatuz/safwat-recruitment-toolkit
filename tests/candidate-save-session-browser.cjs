/* Actual candidate editor, full production script order and real local vendors.
   Only selected save outcomes are deferred to exercise lifecycle races; normal
   saves use the production coordinator and the in-memory Firebase fixture. */
const assert = require('node:assert/strict');
const { createCandidateFixture, fixture } = require('./helpers/candidate-fixture.cjs');

const seed = structuredClone(fixture);
// This fixture has no visas. Start at the current visa schema so the timed
// gender backfill in 028 cannot change the first candidate's echoed snapshot.
seed.tree.safwat.databases.main.data.meta.schemaVersion = 4;
const records = seed.tree.safwat.databases.main.data.recruitmentCases;
records[0].stage = '';
records[1].stage = null;
delete records[2].stage;
records[3].stage = '   ';
records[4].stage = 'مراجعة العميل <script>unsafe()</script>';
records[5].stage = 'Deployed';
seed.tree.safwat.databases.main.data.customStages.push('Unused custom review');

(async () => {
  const app = await createCandidateFixture({ fixture: seed });
  let page = app.page;
  try {
    const installProbe = async () => {
      // Initial hydration can precede the realtime subscription. Changing
      // database scope correctly invalidates an editor, even during a save.
      await page.waitForFunction(() => window.EntSync?.status === 'connected' && window.EntSync.dbRef?.key === 'main');
      await page.evaluate(() => {
        window.__caseEvents = [];
        window.__contextResets = [];
        document.addEventListener('safwat:case-save', event => window.__caseEvents.push(event.detail));
        document.addEventListener('safwat:case-context-reset', event => window.__contextResets.push(event.detail.reason));
      });
    };
    const open = async id => {
      await page.locator('[data-tab="pipeline"]').click();
      // Use the real enabled row control, including 070's capture handler.
      await page.locator('#pipelineMainTable button[data-action="edit-case"][data-id="' + id + '"]').click();
      try { await page.waitForSelector('#rcOverlay.open'); }
      catch (error) {
        console.error('Editor entry diagnostics:', await page.evaluate(() => ({ classes: document.body.className, role: window.EntRbac?.myRecord?.role, uid: window.firebase.auth().currentUser?.uid, resets: window.__contextResets, context: !!window.SafwatCaseEditor.captureContext(), toasts: [...document.querySelectorAll('.ent-toast')].map(el => el.textContent) })), app.errors);
        throw error;
      }
      assert.match(await page.locator('#rcIdTag').textContent(), new RegExp(id));
    };
    const closed = () => page.waitForFunction(() => !document.getElementById('rcOverlay').classList.contains('open') && document.getElementById('rcBody').childElementCount === 0);
    const cancel = async () => { await page.locator('#rc_cancel').click(); await closed(); };
    const backend = () => page.evaluate(() => window.__safwatMock.read('safwat/databases/main'));
    const frames = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const defer = () => page.evaluate(() => {
      window.__realCaseSave = window.dbSave;
      window.__writes = [];
      window.dbSave = () => new Promise((resolve, reject) => window.__writes.push({ resolve, reject }));
    });
    const settle = async (index, outcome) => {
      await page.evaluate(async ({ index, outcome }) => {
        const write = window.__writes[index];
        if (outcome === 'undefined') write.resolve();
        else if (outcome === 'reject') write.reject(new Error('Synthetic write refused.'));
        else write.resolve(outcome);
        await Promise.resolve(); await Promise.resolve();
      }, { index, outcome });
      await frames();
    };
    const fresh = async () => {
      await page.close(); page = await app.newPage(); await app.signIn(); await installProbe();
    };
    await app.signIn(); await installProbe();

    // Exact stored values survive real writes, including null/missing stages.
    for (let i = 0; i < 6; i++) {
      const original = records[i], id = original.id;
      await open(id);
      assert.equal(await page.locator('#rc_stage').inputValue(), original.stage == null ? '' : original.stage);
      assert.equal(await page.locator('#rc_stage script').count(), 0, 'custom stage is text, not markup');
      assert.ok(await page.locator('#rc_stage').evaluate(select => [...select.options].some(option => option.value === 'Unused custom review')));
      await page.locator('#rc_phone').fill('05071000' + i);
      await page.locator('#rc_save').click(); await closed();
      // The editor closes on its confirmed CAS acknowledgement. Assert its
      // matching saved event before beginning the next candidate save, so
      // a delayed browser event cannot be lost in the next navigation.
      try {
        await page.waitForFunction(caseId => window.__caseEvents.some(event =>
          event.id === caseId && event.outcome === 'saved'), id, { timeout: 12000 });
      } catch (error) {
        const diagnostics = await page.evaluate(() => ({
          outcomes: window.__caseEvents.map(x => ({ id:x.id,outcome:x.outcome })),
          contextResets: window.__contextResets,
          overlay: document.getElementById('rcOverlay')?.className,
          databaseLoaded: !!window.DB,
          claire: window.CLAIRE?.status?.()
        }));
        throw new Error('Confirmed synthetic candidate '+id+' had no matching saved event: '+JSON.stringify(diagnostics)+'; '+error.message);
      }
      const saved = (await backend()).data.recruitmentCases.find(row => row.id === id);
      assert.equal(saved.stage, original.stage, id + ': exact stage survived the coordinator');
      assert.equal(Object.hasOwn(saved, 'stage'), Object.hasOwn(original, 'stage'), id + ': missing stage was not invented');
      assert.equal(saved.phone, '05071000' + i);
      assert.equal(saved.notes, original.notes);
    }
    // Persisted writes may close the editor before their browser event reaches
    // the observation listener. Wait for all six confirmed events, rather
    // than racing on a one-frame snapshot; keep the exact six-event assertion.
    // Exact-count assertion remains: no missing, duplicated or fabricated
    // success events, and the last event retains its verified session context.
    assert.equal(await page.evaluate(() => window.__caseEvents.filter(event => event.outcome === 'saved').length), 6,
      'Each one of six real fixture CAS saves emits exactly one confirmed event');
    const ownEcho = await page.evaluate(() => ({ saved: window.__caseEvents.filter(event => event.outcome === 'saved').length, valid: window.SafwatCaseEditor.isContextCurrent(window.__caseEvents.at(-1).context) }));
    assert.deepEqual(ownEcho, { saved: 6, valid: true }, 'normal own-write realtime echoes retain confirmed outcomes and presentation context');

    // A resolved non-confirmation is never Saved, including undefined.
    await defer(); await open('RC-000008');
    await page.locator('#rc_phone').fill('0507200000');
    await page.locator('#rc_save').click(); await settle(0, 'undefined');
    assert.equal(await page.locator('#rc_save').isDisabled(), false);
    assert.match(await page.locator('#rc_saveStatus').textContent(), /not confirmed/i);
    assert.equal(await page.locator('#rc_phone').inputValue(), '0507200000');
    assert.equal(await page.evaluate(() => window.__caseEvents.some(event => event.id === 'RC-000008' && event.outcome === 'saved')), false);
    await page.locator('#rc_save').click(); await settle(1, false);
    assert.match(await page.locator('#rc_saveStatus').textContent(), /Not saved yet/);
    await page.locator('#rc_save').click(); await settle(2, 'reject');
    assert.match(await page.locator('#rc_saveStatus').textContent(), /Synthetic write refused/);
    assert.equal(await page.locator('#rc_phone').inputValue(), '0507200000');
    await cancel();

    // Two outstanding records must not share one mutable SAVING slot. Reopening
    // the same A record has a new editor lifetime and retains its newer draft.
    await open('RC-000009'); await page.locator('#rc_phone').fill('0507300001'); await page.locator('#rc_save').click(); await cancel();
    await open('RC-000010'); await page.locator('#rc_phone').fill('0507300002'); await page.locator('#rc_save').click(); await cancel();
    await open('RC-000009');
    await page.locator('#rc_phone').fill('0507300999');
    assert.equal(await page.locator('#rc_save').isDisabled(), true, 'reopened A cannot duplicate its outstanding request');
    await page.locator('#rc_save').evaluate(button => button.dispatchEvent(new MouseEvent('click', { bubbles: true })));
    assert.equal(await page.evaluate(() => window.__writes.length), 5);
    await settle(4, true);
    assert.equal(await page.locator('#rc_save').isDisabled(), true, 'B settling does not release pending A');
    await settle(3, true);
    assert.equal(await page.locator('#rcOverlay.open').count(), 1, 'A completion does not close a reopened A editor');
    assert.equal(await page.locator('#rc_phone').inputValue(), '0507300999');
    assert.equal(await page.locator('#rc_save').isDisabled(), false);
    assert.match(await page.locator('#rc_saveStatus').textContent(), /current entries have not been submitted/);
    await cancel();

    // Typing while the original form's request is in flight cannot be discarded
    // by a successful response for the earlier submitted draft.
    await open('RC-000012'); await page.locator('#rc_phone').fill('0507400001'); await page.locator('#rc_save').click();
    await page.locator('#rc_phone').fill('0507400002'); await settle(5, true);
    assert.equal(await page.locator('#rcOverlay.open').count(), 1);
    assert.equal(await page.locator('#rc_phone').inputValue(), '0507400002');
    assert.match(await page.locator('#rc_saveStatus').textContent(), /current entries have not been saved/);
    assert.equal(await page.evaluate(() => window.DB.recruitmentCases.find(row => row.id === 'RC-000012').phone), '0507400001');
    await page.locator('#rc_save').click(); await settle(6, true); await closed();
    assert.equal(await page.evaluate(() => window.__writes.length), 7);

    // A real auth loss followed by the SAME UID is a new session. The old
    // completion must not announce success, alter the new draft or write data.
    await fresh(); await defer(); await open('RC-000013');
    await page.locator('#rc_phone').fill('0507500001'); await page.locator('#rc_save').click();
    await page.evaluate(() => { window.__oldContext = window.__caseEvents.at(-1).context; return window.__safwatMock.signOut(); });
    await page.waitForFunction(() => !document.body.classList.contains('ent-authenticated')); await closed();
    await page.evaluate(() => { window.dbSave = window.__realCaseSave; });
    await app.signIn();
    await open('RC-000013'); await page.locator('#rc_phone').fill('0507500999');
    const afterReauth = await backend();
    await settle(0, true);
    assert.equal(await page.locator('#rcOverlay.open').count(), 1);
    assert.equal(await page.locator('#rc_phone').inputValue(), '0507500999');
    assert.equal(await page.evaluate(() => window.SafwatCaseEditor.isContextCurrent(window.__oldContext)), false);
    assert.equal(await page.evaluate(() => window.__caseEvents.filter(event => event.id === 'RC-000013' && event.outcome === 'saved').length), 0);
    assert.deepEqual(await backend(), afterReauth);

    // Approved admin -> viewer -> admin uses the real live profile listener.
    // UID does not change and the app remains authenticated during downgrade.
    await fresh(); await defer(); await open('RC-000014');
    await page.locator('#rc_phone').fill('0507600001'); await page.locator('#rc_save').click();
    await page.evaluate(() => {
      window.__oldContext = window.__caseEvents.at(-1).context;
      const profile = window.__safwatMock.read('safwat/users/roundtrip-admin');
      window.__safwatMock.seed('safwat/users/roundtrip-admin', { ...profile, role: 'viewer' });
    });
    await page.waitForFunction(() => window.EntRbac?.myRecord?.role === 'viewer'); await closed();
    await page.evaluate(() => window._entEditCase('RC-000014'));
    assert.equal(await page.locator('#rcOverlay.open').count(), 0, 'viewer cannot open the edit API');
    await page.evaluate(() => {
      const profile = window.__safwatMock.read('safwat/users/roundtrip-admin');
      window.__safwatMock.seed('safwat/users/roundtrip-admin', { ...profile, role: 'admin' });
    });
    await page.waitForFunction(() => window.EntRbac?.myRecord?.role === 'admin');
    await open('RC-000014'); await page.locator('#rc_phone').fill('0507600999');
    await settle(0, true);
    assert.equal(await page.locator('#rcOverlay.open').count(), 1);
    assert.equal(await page.locator('#rc_phone').inputValue(), '0507600999');
    assert.equal(await page.evaluate(() => window.SafwatCaseEditor.isContextCurrent(window.__oldContext)), false);
    assert.equal(await page.evaluate(() => window.__caseEvents.some(event => event.id === 'RC-000014' && event.outcome === 'saved')), false);

    // The old-value observer also notices a revoke/restore within one task,
    // before a held presentation callback has a chance to run.
    const sameTask = await page.evaluate(() => {
      const token = window.SafwatCaseEditor.captureContext();
      document.body.classList.remove('ent-authenticated');
      document.body.classList.add('ent-authenticated');
      return window.SafwatCaseEditor.isContextCurrent(token);
    });
    assert.equal(sameTask, false); await closed();

    // An arbitrary DB replacement is not an own-save echo, even with identical
    // candidate IDs. Old completion must not close the new database's editor.
    await fresh(); await defer(); await open('RC-000015');
    await page.locator('#rc_phone').fill('0507700001'); await page.locator('#rc_save').click();
    const replaced = await page.evaluate(() => {
      window.__oldContext = window.__caseEvents.at(-1).context;
      window.__oldDb = window.DB;
      window.DB = JSON.parse(JSON.stringify(window.DB));
      window.DB.recruitmentCases.find(row => row.id === 'RC-000015').notes = 'Different local database';
      return window.SafwatCaseEditor.isContextCurrent(window.__oldContext);
    });
    assert.equal(replaced, false); await closed();
    await open('RC-000015'); await page.locator('#rc_phone').fill('0507700999');
    const replacementBefore = await page.evaluate(() => JSON.stringify(window.DB));
    await settle(0, true);
    assert.equal(await page.locator('#rcOverlay.open').count(), 1);
    assert.equal(await page.locator('#rc_phone').inputValue(), '0507700999');
    assert.equal(await page.evaluate(() => JSON.stringify(window.DB)), replacementBefore);
    assert.equal(await page.evaluate(() => window.__caseEvents.some(event => event.id === 'RC-000015' && event.outcome === 'saved')), false);
    assert.equal(await page.evaluate(() => { window.DB = window.__oldDb; return window.SafwatCaseEditor.isContextCurrent(window.__oldContext); }), false, 'returning to an old DB object does not revive its epoch');

    assert.deepEqual(app.errors, [], 'no uncaught application errors');
    assert.deepEqual(app.blocked, [], 'all vendor requests fulfilled locally; no unexpected network');
    console.log('Candidate save/session acceptance PASS: exact blank/custom stages, true-only confirmation, overlapping records, same-record reopen, in-flight drafts, same-UID reauthentication, actual role downgrade, same-task access loss, unrelated DB replacement, and normal own-write echoes.');
  } finally { await app.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
