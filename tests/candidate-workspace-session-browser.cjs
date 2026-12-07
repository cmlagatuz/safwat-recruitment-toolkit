/* Full app scripts and real local vendors, synthetic Auth/RTDB only. This suite
   controls queued workspace frames to exercise lifecycle boundaries; ordinary
   pointer/actionability and successful persistence are covered by the round-trip
   suite. No production data or external requests are used. */
const assert = require('node:assert/strict');
const { createCandidateFixture } = require('./helpers/candidate-fixture.cjs');

const FIRST = 'RC-000001', SECOND = 'RC-000002';

async function openEditor(page, id, waitForFocus = true) {
  await page.locator(`#pipelineMainTable [data-ws-inspect="${id}"]`).click();
  await page.waitForFunction(() => !!document.querySelector('#panel-pipeline .ws-copy-pane:not([hidden]) .ws-record-summary'));
  await page.locator('#panel-pipeline .ws-copy-pane .ws-record-actions button').first().click();
  await page.waitForSelector('#rcOverlay.open');
  if (waitForFocus) await page.waitForFunction(() => document.activeElement?.id === 'rc_name');
}

async function holdWorkspaceFrames(page) {
  await page.evaluate(() => {
    const raf = window.requestAnimationFrame, cancel = window.cancelAnimationFrame;
    const scroll = window.scrollTo, focus = HTMLElement.prototype.focus;
    const held = new Map(); let sequence = -1;
    const fromWorkspace = () => /\/js\/workspace\.js(?:[?:]|$)/.test(new Error().stack || '');
    const gate = window.__candidateFrames = { held, requests: 0, scrolls: [], focuses: [] };
    window.requestAnimationFrame = callback => {
      if (!fromWorkspace()) return raf.call(window, callback);
      const id = sequence--; held.set(id, callback); gate.requests++; return id;
    };
    window.cancelAnimationFrame = id => { if (!held.delete(id)) cancel.call(window, id); };
    window.scrollTo = function (...args) {
      if (fromWorkspace()) gate.scrolls.push(args);
      return scroll.apply(this, args);
    };
    HTMLElement.prototype.focus = function (...args) {
      if (fromWorkspace()) gate.focuses.push({ id: this.id || '', record: this.dataset.wsInspect || '', connected: this.isConnected });
      return focus.apply(this, args);
    };
    gate.flush = async () => {
      for (let batch = 0; held.size && batch < 12; batch++) {
        const current = [...held];
        for (const [id, callback] of current) {
          if (!held.delete(id)) continue;
          callback(performance.now());
        }
        await Promise.resolve();
      }
      if (held.size) throw new Error('Workspace frame queue did not settle within 12 batches');
    };
    gate.restore = () => {
      window.requestAnimationFrame = raf; window.cancelAnimationFrame = cancel;
      window.scrollTo = scroll; HTMLElement.prototype.focus = focus;
      held.clear();
    };
  });
}

async function resolveSaveBeforeFrames(page) {
  await page.evaluate(() => {
    window.__candidateSaveEvents = [];
    document.addEventListener('safwat:case-save', event => window.__candidateSaveEvents.push(event.detail?.outcome));
    window.__candidateRealSave = window.dbSave;
    window.dbSave = () => new Promise(resolve => { window.__candidateResolve = resolve; });
  });
  await page.locator('#rc_phone').fill('0501234567');
  await page.locator('#rc_save').click();
  await page.waitForFunction(() => typeof window.__candidateResolve === 'function');
  await holdWorkspaceFrames(page);
  await page.evaluate(async () => { window.__candidateResolve(true); await Promise.resolve(); });
  await page.waitForFunction(() => window.__candidateSaveEvents.includes('saved'), null, { polling: 25 });
  await page.waitForFunction(() => !document.getElementById('rcOverlay').classList.contains('open'), null, { polling: 25 });
}

async function assertNoStalePresentation(page, label) {
  await page.evaluate(() => window.__candidateFrames.flush());
  // Inspect immediately after the queued callbacks and their microtasks finish:
  // eventual clearing by an unrelated timer would mask transient disclosure.
  const result = await page.evaluate(() => ({
    announcement: document.getElementById('wsCaseLive').textContent,
    marks: document.querySelectorAll('#pipelineMainTable tr[data-ws-save], #pipelineMainTable [data-ws-save-label]').length,
    scrolls: window.__candidateFrames.scrolls.length,
    focuses: window.__candidateFrames.focuses,
    editorOpen: document.getElementById('rcOverlay').classList.contains('open')
  }));
  assert.equal(result.announcement, '', label + ': old announcement stays cleared');
  assert.equal(result.marks, 0, label + ': old row outcomes stay cleared');
  assert.equal(result.scrolls, 0, label + ': old return does not scroll the new context');
  assert.deepEqual(result.focuses, [], label + ': old callbacks do not move focus');
  assert.equal(result.editorOpen, false, label + ': old editor remains closed');
}

async function withFixture(label, test) {
  const fixture = await createCandidateFixture();
  try {
    await fixture.signIn();
    const { page } = fixture;
    await page.locator('[data-tab="pipeline"]').click();
    await page.waitForSelector(`#pipelineMainTable [data-ws-inspect="${FIRST}"]`);
    await test(page);
    assert.deepEqual(fixture.errors, [], label + ': no uncaught page errors');
    assert.deepEqual(fixture.blocked, [], label + ': no external requests');
    console.log('Candidate workspace lifecycle: ' + label + ' passed');
  } finally {
    if (!fixture.page.isClosed()) await fixture.page.evaluate(() => window.__candidateFrames?.restore()).catch(() => {});
    await fixture.close();
  }
}

(async () => {
  const boundaries = [
    ['sign-out', async page => {
      await page.evaluate(() => window.__safwatMock.signOut());
      await page.waitForFunction(() => !document.body.classList.contains('ent-authenticated'), null, { polling: 25 });
    }],
    ['same-task revoke and restore', async page => {
      await page.evaluate(() => {
        document.body.classList.remove('ent-authenticated');
        document.body.classList.add('ent-authenticated');
      });
    }],
    ['UID replacement before the gate updates', async page => {
      await page.evaluate(() => {
        const auth = window.__safwatMock.auth;
        auth.currentUser = { ...auth.currentUser, uid: 'replacement-synthetic-account' };
      });
    }],
    ['server-confirmed administrator-to-viewer downgrade', async page => {
      await page.evaluate(() => {
        const path = 'safwat/users/' + window.__safwatMock.auth.currentUser.uid;
        window.__safwatMock.seed(path, { ...window.__safwatMock.read(path), role: 'viewer' });
      });
      await page.waitForFunction(() => window.EntRbac?.myRecord?.role === 'viewer', null, { polling: 25 });
      assert.equal(await page.evaluate(() => document.body.classList.contains('ent-authenticated')), true, 'viewer remains an authenticated reader');
    }],
    ['database replacement with repeated record IDs', async page => {
      await page.evaluate(() => {
        const replacement = JSON.parse(JSON.stringify(window.DB));
        replacement.recruitmentCases.forEach(record => { record.name = 'Replacement database ' + record.id; });
        window.DB = replacement;
        window.refreshPipelineView();
      });
    }]
  ];
  for (const [label, boundary] of boundaries) {
    await withFixture(label, async page => {
      await openEditor(page, FIRST);
      await resolveSaveBeforeFrames(page);
      await boundary(page);
      await assertNoStalePresentation(page, label);
    });
  }

  await withFixture('untouched editor receives its initial Name focus', async page => {
    await holdWorkspaceFrames(page);
    await openEditor(page, FIRST, false);
    assert.ok(await page.evaluate(() => window.__candidateFrames.held.size > 0), 'initial workspace focus is queued');
    await page.evaluate(() => window.__candidateFrames.flush());
    assert.equal(await page.evaluate(() => document.activeElement?.id), 'rc_name', 'untouched opening still focuses Name');
  });

  await withFixture('first-frame input keeps focus and typed text', async page => {
    await holdWorkspaceFrames(page);
    await openEditor(page, FIRST, false);
    assert.ok(await page.evaluate(() => window.__candidateFrames.held.size > 0), 'initial workspace focus is queued');
    const originalName = await page.locator('#rc_name').inputValue();
    // Model the real focus/selection -> text-insertion gap without a sleep:
    // release the application's queued focus only after Phone owns selection.
    await page.locator('#rc_phone').focus();
    await page.locator('#rc_phone').evaluate(input => input.select());
    assert.equal(await page.evaluate(() => document.activeElement?.id), 'rc_phone', 'Phone owns input before the initial frame runs');
    await page.evaluate(() => window.__candidateFrames.flush());
    await page.keyboard.insertText('0533333333');
    const result = await page.evaluate(() => ({
      focus: document.activeElement?.id,
      phone: document.getElementById('rc_phone').value,
      name: document.getElementById('rc_name').value
    }));
    assert.deepEqual(result, { focus: 'rc_phone', phone: '0533333333', name: originalName }, 'queued initial focus must not redirect a Phone edit into Name');
  });

  await withFixture('new editor owns focus before an old return runs', async page => {
    await openEditor(page, FIRST);
    await holdWorkspaceFrames(page);
    await page.locator('#rc_cancel').click();
    await page.waitForSelector('#rcOverlay.open', { state: 'hidden' });
    await openEditor(page, SECOND, false);
    await page.locator('#rc_phone').focus();
    await page.evaluate(() => window.__candidateFrames.flush());
    const result = await page.evaluate(() => ({
      open: document.getElementById('rcOverlay').classList.contains('open'),
      record: document.getElementById('rcIdTag').textContent,
      inside: !!document.activeElement?.closest('#rcCard'),
      focus: document.activeElement?.id,
      rowFocuses: window.__candidateFrames.focuses.filter(entry => entry.record),
      scrolls: window.__candidateFrames.scrolls.length
    }));
    assert.equal(result.open, true);
    assert.match(result.record, /RC-000002/);
    assert.equal(result.inside, true, 'focus remains inside the newly opened editor');
    assert.equal(result.focus, 'rc_phone', 'the chosen Phone field keeps focus in the newly opened editor');
    assert.deepEqual(result.rowFocuses, [], 'old close callback never focuses the background list');
    assert.equal(result.scrolls, 0, 'old close callback never restores its scroll in the new editor');
  });

  await withFixture('initial editor focus is canceled by revocation', async page => {
    await holdWorkspaceFrames(page);
    await openEditor(page, FIRST, false);
    await page.evaluate(() => window.__safwatMock.signOut());
    await page.waitForFunction(() => !document.body.classList.contains('ent-authenticated'), null, { polling: 25 });
    await assertNoStalePresentation(page, 'initial editor focus');
  });

  await withFixture('staff interaction wins over queued list restoration', async page => {
    await openEditor(page, FIRST);
    await holdWorkspaceFrames(page);
    await page.locator('#rc_cancel').click();
    await page.waitForSelector('#rcOverlay.open', { state: 'hidden' });
    await page.locator('#pipelineFilterClient').click();
    await page.evaluate(() => window.__candidateFrames.flush());
    const result = await page.evaluate(() => ({
      focus: document.activeElement?.id,
      rowFocuses: window.__candidateFrames.focuses.filter(entry => entry.record),
      scrolls: window.__candidateFrames.scrolls.length
    }));
    assert.equal(result.focus, 'pipelineFilterClient', 'the newly chosen filter keeps focus');
    assert.deepEqual(result.rowFocuses, [], 'queued restoration does not focus the old row');
    assert.equal(result.scrolls, 0, 'queued restoration does not undo the new interaction');
  });

  console.log('Candidate workspace session regression passed: queued announcement, return and initial-focus callbacks respect access, identity, database, newly opened editor and staff interaction boundaries.');
})().catch(error => { console.error(error); process.exitCode = 1; });
