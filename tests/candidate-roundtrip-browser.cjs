/* Candidate edit round trip using all production scripts, the existing Firebase
   double and real local vendor packages. External requests are blocked. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createCandidateFixture } = require('./helpers/candidate-fixture.cjs');
const shots = process.env.SAFWAT_SCREENSHOT_DIR || '';
if (shots) fs.mkdirSync(shots, { recursive: true });
(async () => {
  const app = await createCandidateFixture();
  const { browser, errors, blocked } = app;
  try {
    let page = app.page;
    const signIn = () => app.signIn(page);
    await signIn();

    const retiredValues={medicalExpiryDate:'2027-06-01',expectedVisaStampingDate:'2026-12-20',
      probableFlightDate:'2026-12-25',dateWorkStarted:'2027-01-02',
      medicalFitDate:'2026-12-03'};
    await page.evaluate(values=>{
      const record=window.DB.recruitmentCases.find(row=>row.id==='RC-000001');
      Object.assign(record,values);
      delete record.dateMedicalResult; // Exercise a legacy-only result date.
    },retiredValues);

    // R-05's actual profile Edit button must open the real R-02 candidate editor,
    // not merely invoke a mocked global function. All data here is synthetic.
    await page.locator('[data-tab="client-status"]').click();
    await page.waitForSelector('#csProjects button.cs-project');
    await page.locator('#csProjects button.cs-project').filter({hasText:'Demo Client North'}).click();
    await page.waitForSelector('#ctRows button[data-ct-ordinal="0"]');
    await page.locator('#ctRows button[data-ct-ordinal="0"]').click();
    await page.waitForSelector('#ctProfile:not([hidden])');
    assert.doesNotMatch(await page.locator('#ctProfileBody').innerText(),/Medical Expiry|Expected Stamping Date|Probable Flight Date|Work Started/);
    await page.locator('#ctEditApplicant').click();
    try { await page.waitForSelector('#ctInlineEditor #rcOverlay.open', {timeout:2500}); }
    catch(error) {
      const diagnostics = await page.evaluate(() => ({
        role:window.EntRbac?.myRecord?.role,
        authenticated:document.body.classList.contains('ent-authenticated'),
        editGlobal:typeof window._entEditCase,
        overlayClass:document.getElementById('rcOverlay')?.className,
        editorId:document.getElementById('rcIdTag')?.textContent,
        candidateInDb:window.DB?.recruitmentCases?.some(x=>x.id==='RC-000001'),
        bodyFields:document.querySelectorAll('#rcBody input').length,
        profileVisible:!document.getElementById('ctProfile')?.hidden,
        status:document.getElementById('csStatus')?.textContent
      }));
      throw new Error('R-05 Edit Applicant must open the real editor: '+JSON.stringify(diagnostics)+'; '+error.message);
    }
    assert.equal(await page.locator('#rc_name').inputValue(),'Demo Candidate 1',
      'R-05 must open the matching source recruitment case, not another applicant');
    assert.match(await page.locator('#rcIdTag').innerText(),/RC-000001/);
    for(const key of Object.keys(retiredValues))
      assert.equal(await page.locator('#rc_'+key).count(),0,'retired editor field '+key);
    assert.doesNotMatch(await page.locator('#rcBody').innerText(),/Medical Fit Date|Medical Expiry|Expected Stamping|Probable Flight|Work Started/);
    assert.equal(await page.locator('#rc_dateMedicalResult').inputValue(),'2026-12-03',
      'the single Medical Result input reads a legacy-only recorded date');
    assert.equal(await page.locator('#rcOverlay').evaluate(el=>getComputedStyle(el).position),'static',
      'R-05 must not use the full-screen fixed overlay');
    const inlineGeometry=await page.locator('#ctInlineEditor #rcCard').evaluate(el=>{
      const r=el.getBoundingClientRect();
      const sample=document.elementFromPoint(r.left+24,Math.min(innerHeight-30,Math.max(100,r.top+120)));
      return {width:r.width,top:r.top,height:r.height,hit:sample===el||el.contains(sample)};
    });
    assert.ok(inlineGeometry.width>300&&inlineGeometry.height>200&&inlineGeometry.top>=-1
      &&inlineGeometry.top<900&&inlineGeometry.hit,
      'R-05 candidate form must be visibly reachable: '+JSON.stringify(inlineGeometry));
    assert.equal(await page.locator('#ctProfileBody').isVisible(),false);
    assert.match(await page.locator('#ctEditApplicant').innerText(),/Close editor/);
    await page.locator('#ctEditApplicant').click();
    await page.waitForFunction(()=>document.getElementById('rcOverlay').parentElement===document.body
      && !document.getElementById('rcOverlay').classList.contains('open'));
    assert.equal(await page.locator('#ctProfileBody').isVisible(),true,
      'closing inline editor restores the read-only applicant details');
    await page.setViewportSize({width:390,height:844});
    await page.locator('#ctEditApplicant').click();
    await page.waitForSelector('#ctInlineEditor #rcOverlay.open');
    const phone=await page.locator('#ctInlineEditor #rcCard').evaluate(el=>{
      const card=el.getBoundingClientRect(),overlay=getComputedStyle(document.getElementById('rcOverlay'));
      return {width:card.width,pageWidth:innerWidth,height:card.height,position:overlay.position,
        modalBackdrop:overlay.backgroundColor};
    });
    assert.ok(phone.width>300&&phone.width<=phone.pageWidth+1&&phone.height>300
      &&phone.position==='static', 'mobile R-05 inline form remains visible '+JSON.stringify(phone));
    await page.locator('#rc_cancel').click();
    await page.waitForFunction(()=>document.getElementById('rcOverlay').parentElement===document.body
      && !document.getElementById('rcOverlay').classList.contains('open'));
    await page.setViewportSize({width:1440,height:900});
    // Real RTDB lists can contain empty visa slots. The R-05 tracker safely
    // filters them; the shared editor must do the same when gathering datalists.
    // Inject malformed unrelated source rows only during the synchronous
    // R-05 Edit event. Do not leave a null visa record in the live fixture
    // across async waits: independent legacy timers also inspect this DB.
    await page.evaluate(()=>{
      const foreign={...window.DB.recruitmentCases[0],client:'Demo Client South',
        id:'RC-000001',name:'WRONG CLIENT SYNTHETIC RECORD'};
      window.DB.recruitmentCases.unshift(foreign);
      window.DB.visaRecords.push(null);
      try { document.getElementById('ctEditApplicant').click(); }
      finally {
        window.DB.visaRecords.pop();
        window.DB.recruitmentCases.shift();
      }
    });
    await page.waitForSelector('#ctInlineEditor #rcOverlay.open', {timeout:1500});
    assert.equal(await page.locator('#rc_name').inputValue(),'Demo Candidate 1',
      'R-05 edits its exact selected client case even with duplicate IDs and null inventory rows');
    await page.locator('#rc_notes').fill('Synthetic R-05 note update');
    await page.locator('#rc_medicalStatus').selectOption('Completed');
    await page.locator('#rc_dateMedicalOutset').fill('2026-12-16');
    await page.locator('#rc_save').click();
    await page.waitForFunction(()=>document.getElementById('rcOverlay').parentElement===document.body
      && !document.getElementById('rcOverlay').classList.contains('open'));
    await page.waitForFunction(()=>document.querySelector('#ctProfileBody .ct-remark-copy')?.textContent==='Synthetic R-05 note update');
    const savedFromProfile=await page.evaluate(()=>window.__safwatMock.read('safwat/databases/main/data').recruitmentCases.find(row=>row.id==='RC-000001'&&row.client==='Demo Client North')?.notes);
    assert.equal(savedFromProfile,'Synthetic R-05 note update','R-05 save must persist through the existing cloud coordinator');
    const savedMedical=await page.evaluate(()=>window.__safwatMock.read('safwat/databases/main/data')
      .recruitmentCases.find(row=>row.id==='RC-000001'&&row.client==='Demo Client North'));
    for(const [key,value] of Object.entries(retiredValues))
      assert.equal(savedMedical[key],value,'editing other fields preserves '+key);
    assert.equal(Object.prototype.hasOwnProperty.call(savedMedical,'dateMedicalResult'),false,
      'an unrelated save must not create a duplicate medical result for a legacy-only record');
    assert.equal(savedMedical.medicalStatus,'Completed');
    assert.equal(savedMedical.dateMedicalOutset,'2026-12-16');
    assert.match(await page.locator('#ctProfileBody').innerText(),/Medical Status/);
    // A missing editor must give the staff a visible explanation, not a no-op.
    await page.evaluate(()=>{window.__realProfileEditor=window._entEditCase;window._entEditCase=undefined;});
    await page.locator('#ctEditApplicant').click();
    assert.match(await page.locator('#ctEditFeedback').innerText(),/form did not load/i);
    await page.evaluate(()=>{window._entEditCase=window.__realProfileEditor;delete window.__realProfileEditor;});
    await page.locator('[data-tab="pipeline"]').click();
    // The shared editor must still behave as a fixed modal when opened from
    // R-02; only R-05 hosts it inline.
    await page.evaluate(()=>window._entEditCase('RC-000002'));
    await page.waitForSelector('#rcOverlay.open');
    assert.equal(await page.locator('#rcOverlay').evaluate(el=>({
      position:getComputedStyle(el).position,parent:el.parentElement===document.body
    }).position),'fixed');
    await page.locator('#rc_cancel').click();
    await page.waitForSelector('#rcOverlay.open',{state:'hidden'});

    const backend = id => page.evaluate(id => window.__safwatMock.read('safwat/databases/main/data').recruitmentCases.find(c => c.id === id), id);
    const openEditor = async id => { await page.evaluate(id => window._entEditCase(id), id); await page.waitForSelector('#rcOverlay.open'); };
    const editorClosed = () => page.waitForSelector('#rcOverlay.open', { state: 'hidden' });
    const settled = () => page.waitForFunction(() => { const s = window.CLAIRE.status(); return !s.saving && !s.queued; });
    const toastsFor = id => page.evaluate(id => [...document.querySelectorAll('.ent-toast')].map(t => t.textContent).filter(t => t.includes(id)), id);

    // ---- 1. Unrelated edits keep the stored stage exactly (real coordinator).
    for (const [id, stage] of [['RC-000002', 'FOR VISA'], ['RC-000003', 'CLIENT CLEARANCE'], ['RC-000004', 'For Skills Verification Appointment']]) {
      await openEditor(id);
      assert.equal(await page.locator('#rc_stage').inputValue(), stage, id + ': editor shows the stored stage');
      await page.locator('#rc_phone').fill('0500000' + id.slice(-3));
      await page.locator('#rc_save').click(); await editorClosed(); await settled();
      const saved = await backend(id);
      assert.equal(saved.stage, stage, id + ': persisted stage unchanged');
      assert.equal(saved.phone, '0500000' + id.slice(-3), id + ': unrelated edit persisted');
    }

    // ---- 2. Pending state, duplicate submission, resolved false and rejection.
    await page.evaluate(() => {
      window.__realSave = window.dbSave; window.__calls = 0; window.__pending = [];
      window.dbSave = () => { window.__calls++; return new Promise((resolve, reject) => window.__pending.push({ resolve, reject })); };
    });
    await openEditor('RC-000005');
    await page.locator('#rc_phone').fill('0511111111');
    await page.locator('#rc_save').click();
    await page.locator('#rc_save').click({ force: true });
    await page.keyboard.press('Enter');
    assert.equal(await page.evaluate(() => window.__calls), 1, 'one write request while a save is pending');
    assert.equal(await page.locator('#rc_save').isDisabled(), true);
    assert.equal(await page.locator('#rc_save').textContent(), 'Saving…');
    assert.match(await page.locator('#rc_saveStatus').textContent(), /Saving/);
    assert.equal((await toastsFor('RC-000005')).filter(t => /Saved/.test(t)).length, 0, 'no success before the write settles');
    assert.equal(await page.locator('#rcOverlay.open').count(), 1, 'editor stays open while pending');
    await page.evaluate(() => window.__pending.shift().resolve(false));
    await page.waitForFunction(() => document.getElementById('rc_save').disabled === false);
    assert.match(await page.locator('#rc_saveStatus').textContent(), /Not saved yet/);
    assert.equal(await page.locator('#rc_phone').inputValue(), '0511111111', 'entered value kept after false');
    assert.equal((await toastsFor('RC-000005')).filter(t => /^\W*Saved/.test(t)).length, 0, 'false is never reported as saved');
    await page.locator('#rc_save').click();
    await page.evaluate(() => window.__pending.shift().reject(new Error('Network unavailable.')));
    await page.waitForFunction(() => /Not saved: Network unavailable/.test(document.getElementById('rc_saveStatus').textContent));
    assert.equal(await page.locator('#rc_phone').inputValue(), '0511111111', 'entered value kept after rejection');
    await page.locator('#rc_save').click();
    await page.evaluate(() => window.__pending.shift().resolve(true));
    await editorClosed();
    assert.ok((await toastsFor('RC-000005')).some(t => /Saved/.test(t)), 'success shown only after resolution');

    // ---- 3. A late completion cannot close a different record's editor.
    await openEditor('RC-000007'); await page.locator('#rc_phone').fill('0522222222'); await page.locator('#rc_save').click();
    await page.locator('#rc_cancel').click(); await editorClosed();
    await openEditor('RC-000009');
    await page.evaluate(() => window.__pending.shift().resolve(true));
    await page.waitForTimeout(300);
    assert.equal(await page.locator('#rcOverlay.open').count(), 1, 'other editor stays open');
    assert.match(await page.locator('#rcIdTag').textContent(), /RC-000009/);
    assert.equal(await page.locator('#rc_save').isDisabled(), false, 'other editor save state untouched');
    await page.locator('#rc_cancel').click(); await editorClosed();
    await page.evaluate(() => { window.dbSave = window.__realSave; });
    while (await page.locator('.ent-toast-close').count()) await page.locator('.ent-toast-close').first().click();

    // ---- 4. Real revision conflict: another user saved a newer revision first.
    const before = await page.evaluate(() => window.__safwatMock.read('safwat/databases/main'));
    const newer = JSON.parse(JSON.stringify(before)); newer.version = before.version + 1; newer.updatedBy = 'other-user'; newer.updatedByName = 'Other synthetic user';
    newer.data.recruitmentCases.find(c => c.id === 'RC-000011').notes = 'Changed by another user';
    await openEditor('RC-000011'); await page.locator('#rc_phone').fill('0533333333');
    await page.evaluate(newer => { document.getElementById('rc_save').click(); window.__safwatMock.seed('safwat/databases/main', newer); }, newer);
    await page.waitForFunction(() => /Save stopped/.test(document.getElementById('rc_saveStatus').textContent), null, { timeout: 8000 });
    const after = await page.evaluate(() => window.__safwatMock.read('safwat/databases/main'));
    assert.equal(after.version, newer.version, 'backend revision is the other user\'s');
    assert.equal(after.updatedBy, 'other-user', 'this client did not overwrite the newer revision');
    assert.deepEqual(after, newer, 'conflict leaves the entire newer backend envelope unchanged');
    const remote = after.data.recruitmentCases.find(c => c.id === 'RC-000011');
    assert.equal(remote.notes, 'Changed by another user'); assert.notEqual(remote.phone, '0533333333');
    assert.equal(await page.evaluate(() => window.DB.recruitmentCases.find(c => c.id === 'RC-000011').phone), '0533333333', 'edit recoverable locally');
    assert.equal(await page.locator('#rc_phone').inputValue(), '0533333333', 'edit still in the form');
    assert.equal(await page.locator('#rcOverlay.open').count(), 1);
    assert.equal(await page.locator('#pipelineMainTable tr[data-ws-save="conflict"]').count() + await page.evaluate(() => /conflict/i.test(document.getElementById('wsCaseLive').textContent) ? 1 : 0) > 0, true, 'conflict outcome shown');
    assert.equal((await toastsFor('RC-000011')).filter(t => /^\W*Saved/.test(t)).length, 0);
    if (shots) await page.screenshot({ path: path.join(shots, 'after-conflict-kept-desktop.png') });
    console.log('Conflict check: backend v' + after.version + ' by ' + after.updatedBy + '; local edit retained; editor open.');
    // This session now holds unsaved conflicting work. Reload as a staff member would.
    const ctx = page.context(); await page.close();
    page = await ctx.newPage(); page.setDefaultTimeout(12000); page.on('pageerror', e => errors.push(e.message)); page.on('dialog', d => d.dismiss());
    await page.goto('https://safwat.test/', { waitUntil: 'load', timeout: 20000 });
    await page.waitForFunction(() => window.EntAuth?.authInstance, null, { timeout: 15000 });
    await signIn();

    // ---- 5. Pointer and keyboard journey from a filtered, scrolled list.
    await page.locator('[data-tab="pipeline"]').click();
    await page.locator('#pipelineFilterClient').selectOption('Demo Client North');
    await page.waitForFunction(() => document.querySelectorAll('#pipelineMainTable tbody tr[data-ws-record-id]').length === 30);
    const listState = () => page.evaluate(() => {
      const table = document.getElementById('pipelineMainTable'); let inner = null, innerMax = null;
      for (let n = table.parentElement; n && n !== document.body; n = n.parentElement) if (n.scrollHeight > n.clientHeight + 1 && /(auto|scroll)/.test(getComputedStyle(n).overflowY)) { inner = Math.round(n.scrollTop); innerMax = n.scrollHeight - n.clientHeight; break; }
      return { y: Math.round(scrollY), maxY: document.documentElement.scrollHeight - innerHeight, inner, innerMax, client: document.getElementById('pipelineFilterClient').value, rows: table.tBodies[0].rows.length, focus: document.activeElement?.dataset?.wsInspect || document.activeElement?.tagName };
    });
    const samePlace = (now, was, label) => {
      assert.equal(now.client, was.client, label + ': filter kept');
      assert.equal(now.y, Math.min(was.y, now.maxY), label + ': page position (allowing clamping only when the page got shorter)');
      if (was.inner != null) assert.equal(now.inner, Math.min(was.inner, now.innerMax), label + ': list position');
    };
    await page.evaluate(() => {
      const table = document.getElementById('pipelineMainTable'); table.scrollIntoView({ block: 'start' }); window.scrollBy(0, -80);
      for (let n = table.parentElement; n && n !== document.body; n = n.parentElement) if (n.scrollHeight > n.clientHeight + 1 && /(auto|scroll)/.test(getComputedStyle(n).overflowY)) { n.scrollTop = Math.round((n.scrollHeight - n.clientHeight) * 0.6); break; }
    });
    // The initial scroll compacts the legacy sticky strip. Its first layout
    // changes the browser's scroll anchor; record the journey baseline only
    // after that actual state change and the following layout frames.
    await page.waitForFunction(() => document.getElementById('entR02Bar')?.classList.contains('is-stuck'));
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const hittable = () => page.evaluate(() => [...document.querySelectorAll('#pipelineMainTable tbody tr[data-ws-record-id]')].filter(tr => {
      const link = tr.querySelector('[data-ws-inspect]'); if (!link) return false; const r = link.getBoundingClientRect();
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return hit === link || link.contains(hit);
    }).map(tr => tr.dataset.wsRecordId));
    const visible = await hittable();
    assert.ok(visible.length >= 3, 'several rows are directly clickable (nothing overlays the list)');
    const target = visible[Math.floor(visible.length / 2)];
    const storedStage = (await backend(target)).stage;
    const start0 = await listState();
    const click = async selector => {
      // Resolve and measure the live node in one browser task. A locator's
      // previously resolved handle can be detached by a normal table redraw.
      const pointer = await page.evaluate(selector => {
        const el = document.querySelector(selector);
        if (!el) return { connected: false, hittable: false };
        const r = el.getBoundingClientRect(), hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return { connected: el.isConnected, hittable: r.width > 0 && r.height > 0 && (hit === el || el.contains(hit)), scrollY, rect: r.toJSON(), hit: hit?.outerHTML.slice(0, 300), x: r.left + r.width / 2, y: r.top + r.height / 2 };
      }, selector);
      assert.equal(pointer.connected && pointer.hittable, true, selector + ': actual pointer target is connected and unobstructed ' + JSON.stringify(pointer));
      await page.mouse.click(pointer.x, pointer.y);
    };

    console.log('Scroll trace start:', JSON.stringify(start0));
    await click(`#pipelineMainTable [data-ws-inspect="${target}"]`);
    console.log('Scroll trace inline:', JSON.stringify(await listState()));
    await page.waitForFunction(id => document.querySelector('#panel-pipeline .ws-copy-pane:not([hidden]) .ws-record-summary bdi:last-child')?.textContent === id, target);
    assert.equal(await page.locator('#wsRecordDialog').evaluate(el => el.open), false, 'table click opens inline details, no popup');
    assert.equal(await page.locator('#panel-pipeline .ws-copy-pane .ws-record-actions button').first().textContent(), 'Edit candidate');
    assert.match(await page.locator('#panel-pipeline .ws-copy-body').innerText(), /Riyadh/);
    if (shots) await page.screenshot({ path: path.join(shots, 'after-candidate-inspector-desktop.png') });
    await page.locator('#panel-pipeline .ws-copy-pane .ws-record-actions button').first().click(); await page.waitForSelector('#rcOverlay.open');
    console.log('Scroll trace editor:', JSON.stringify(await listState()));
    assert.equal(await page.locator('#rcCard').getAttribute('role'), 'dialog');
    assert.equal(await page.locator('#rcCard').getAttribute('aria-modal'), 'true');
    await page.waitForFunction(() => document.activeElement?.id === 'rc_name');
    assert.equal(await page.locator('#rc_stage').inputValue(), storedStage);
    assert.ok(await page.evaluate(() => { const r = document.getElementById('rc_save').getBoundingClientRect(); return r.width > 0 && r.top >= 0 && r.bottom <= innerHeight; }), 'Save reachable without scrolling the form');
    if (shots) await page.screenshot({ path: path.join(shots, 'after-candidate-editor-desktop.png') });
    await page.locator('#rc_phone').click(); await page.keyboard.press('Control+A'); await page.keyboard.type('0544444444');
    await click('#rc_save');
    await editorClosed();
    await page.waitForFunction(id => document.querySelector(`#pipelineMainTable tr[data-ws-record-id="${id}"]`)?.dataset.wsSave === 'saved', target);
    await settled(); await page.waitForTimeout(800); // realtime echo re-renders the table
    let now = await listState();
    console.log('Scroll trace returned:', JSON.stringify(now));
    samePlace(now, start0, 'after save'); assert.equal(now.rows, start0.rows); assert.equal(now.focus, target, 'focus on the edited row');
    assert.equal((await backend(target)).phone, '0544444444'); assert.equal((await backend(target)).stage, storedStage);
    assert.match(await page.locator('#wsCaseLive').textContent(), /Saved\./);
    if (shots) await page.screenshot({ path: path.join(shots, 'after-candidate-returned-desktop.png') });

    // Cancel by pointer.
    await click(`#pipelineMainTable [data-ws-inspect="${target}"]`); await page.waitForFunction(() => !!document.querySelector('#panel-pipeline .ws-copy-pane:not([hidden]) .ws-record-summary'));
    await page.locator('#panel-pipeline .ws-copy-pane .ws-record-actions button').first().click(); await page.waitForSelector('#rcOverlay.open');
    await page.locator('#rc_phone').fill('0599999999'); await click('#rc_cancel'); await editorClosed();
    await page.waitForFunction(id => document.activeElement?.dataset?.wsInspect === id, target);
    now = await listState(); samePlace(now, start0, 'after cancel');
    assert.equal((await backend(target)).phone, '0544444444', 'cancel writes nothing');

    // Editor → Escape → reopen inspector by keyboard.
    await page.keyboard.press('Enter'); await page.waitForFunction(() => !!document.querySelector('#panel-pipeline .ws-copy-pane:not([hidden]) .ws-record-summary'));
    await page.locator('#panel-pipeline .ws-copy-pane .ws-record-actions button').first().focus(); await page.keyboard.press('Enter'); await page.waitForSelector('#rcOverlay.open');
    await page.keyboard.press('Escape'); await editorClosed();
    await page.waitForFunction(id => document.activeElement?.dataset?.wsInspect === id, target);
    const beforeReopen = await listState();
    await page.keyboard.press('Enter'); await page.waitForFunction(() => !!document.querySelector('#panel-pipeline .ws-copy-pane:not([hidden]) .ws-record-summary'));
    const duringInspect = await listState();
    assert.equal(duringInspect.y, beforeReopen.y, 'reopening inline details does not move the page');
    // The record's own inline pane also closes with Escape while the selected
    // row is focused, even beneath the legacy sticky report toolbar.
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => document.querySelector('#panel-pipeline .ws-copy-pane')?.hidden && !document.getElementById('wsRecordDialog').open);
    now = await listState(); samePlace(now, start0, 'after escape sequence');

    // A record that leaves the active filter: filter kept, heading focused, explained.
    // This is a new staff action after several redraws. Choose from the rows
    // that are directly clickable now, not the visibility snapshot at entry.
    const mover = (await hittable()).find(id => id !== target);
    assert.ok(mover, 'another candidate is directly clickable for the filter-exit edit');
    await click(`#pipelineMainTable [data-ws-inspect="${mover}"]`); await page.waitForFunction(() => !!document.querySelector('#panel-pipeline .ws-copy-pane:not([hidden]) .ws-record-summary'));
    assert.equal(await page.locator('#panel-pipeline .ws-copy-body .ws-record-summary bdi').last().innerText(), mover, 'filter-exit pointer opens inline details');
    await page.locator('#panel-pipeline .ws-copy-pane .ws-record-actions button').first().click(); await page.waitForSelector('#rcOverlay.open');
    await page.locator('#rc_client').fill('Demo Client South'); await click('#rc_save'); await editorClosed(); await settled();
    await page.waitForFunction(() => /not in the current filtered list|Not shown with the current filters/.test(document.getElementById('wsCaseLive').textContent));
    now = await listState();
    assert.equal(now.client, 'Demo Client North', 'filter preserved'); assert.equal(now.rows, start0.rows - 1);
    assert.equal((await backend(mover)).client, 'Demo Client South', 'filter-exit edit persisted on the selected candidate');
    assert.equal(now.y, Math.min(start0.y, now.maxY), 'only clamping when the list became shorter');
    assert.equal(await page.evaluate(() => document.activeElement?.closest('#panel-pipeline') !== null && document.activeElement.offsetParent !== null), true, 'focus on a visible pipeline control');

    // ---- 6. A save completing after sign-out updates nothing.
    await page.evaluate(() => { window.__realSave = window.dbSave; window.__pending = []; window.dbSave = () => new Promise(resolve => window.__pending.push({ resolve })); });
    await openEditor(target); await page.locator('#rc_phone').fill('0555555555'); await page.locator('#rc_save').click();
    await page.evaluate(() => window.__safwatMock.signOut());
    await page.waitForFunction(() => !document.body.classList.contains('ent-authenticated'));
    await page.evaluate(() => window.__pending.shift().resolve(true)); await page.waitForTimeout(300);
    assert.equal((await toastsFor(target)).filter(t => /Saved/.test(t)).length, 0, 'no success toast for a previous session');
    assert.equal(await page.locator('#pipelineMainTable tr[data-ws-save]').count(), 0);
    assert.equal(await page.locator('#wsCaseLive').textContent(), '');

    assert.deepEqual(errors, [], 'no uncaught page errors');
    assert.deepEqual(blocked, [], 'no unexpected external requests');
    console.log('Candidate round trip passed: exact stage preservation (unlisted, custom, case variant), pending/duplicate guard, false and rejection keep edits, late completions isolated, real revision conflict leaves the newer backend revision intact, pointer and keyboard journey restores filter, page and list position and focus, Cancel, Escape then reopen, filter-exit fallback, and session isolation.');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exit(1); });
