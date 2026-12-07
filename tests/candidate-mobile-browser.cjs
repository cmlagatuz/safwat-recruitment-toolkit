/* Real application/vendor integration, synthetic Auth/RTDB only. The 390px
   regression samples the page for longer than both legacy sticky timers, so a
   strip that alternately compacts and scroll-anchors the page cannot pass. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createCandidateFixture } = require('./helpers/candidate-fixture.cjs');

const shots = process.env.SAFWAT_SCREENSHOT_DIR;
const themes = [['dark', 'graphite'], ['black', 'midnight'], ['light', 'light']];

async function sampleScroll(page, target) {
  return page.evaluate(async target => {
    window.scrollTo(0, target);
    const values = [], end = performance.now() + 1000;
    do {
      await new Promise(resolve => requestAnimationFrame(resolve));
      const bar = document.getElementById('entR02Bar');
      values.push({ y: scrollY, height: bar.offsetHeight, stuck: bar.classList.contains('is-stuck') });
    } while (performance.now() < end);
    return values;
  }, target);
}

function stable(samples, target, label) {
  const positions = samples.map(item => item.y);
  assert.ok(Math.max(...positions) - Math.min(...positions) <= 1,
    `${label}: scroll must not oscillate (${[...new Set(positions)].join(', ')})`);
  assert.ok(Math.abs(positions.at(-1) - target) <= 1,
    `${label}: page keeps the requested position ${target}, got ${positions.at(-1)}`);
}

async function assertContained(page, label) {
  const geometry = await page.evaluate(() => ({ width: innerWidth, scroll: document.documentElement.scrollWidth }));
  assert.ok(geometry.scroll <= geometry.width + 1, `${label}: page has no horizontal overflow (${JSON.stringify(geometry)})`);
}

async function assertHittable(page, selector, label) {
  const result = await page.locator(selector).evaluate(el => {
    const r = el.getBoundingClientRect(), hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return { visible: r.width > 0 && r.height > 0 && r.left >= 0 && r.right <= innerWidth + 1 && r.top >= 0 && r.bottom <= innerHeight,
      hit: hit === el || el.contains(hit), top: r.top, bottom: r.bottom,
      intercept: hit?.outerHTML.slice(0, 440) || null,
      target: el.outerHTML.slice(0, 220) };
  });
  assert.ok(result.visible && result.hit, `${label}: visible and directly operable (${JSON.stringify(result)})`);
}

async function assertReadableStrip(page, label) {
  const colors = await page.locator('#pipelineKpiGrid').evaluate(grid => [...grid.children].flatMap(card => [...card.children]).map(el => {
    let node = el, background = 'rgb(255,255,255)';
    while (node) {
      const color = getComputedStyle(node).backgroundColor;
      if (color !== 'transparent' && color !== 'rgba(0, 0, 0, 0)') { background = color; break; }
      node = node.parentElement;
    }
    return { text: el.textContent, color: getComputedStyle(el).color, background };
  }));
  const luminance = color => color.match(/[\d.]+/g).slice(0, 3).map(Number).map(n => n / 255)
    .map(n => n <= .04045 ? n / 12.92 : ((n + .055) / 1.055) ** 2.4)
    .reduce((sum, n, i) => sum + n * [.2126, .7152, .0722][i], 0);
  for (const color of colors) {
    const [bright, dark] = [luminance(color.color), luminance(color.background)].sort((a, b) => b - a);
    assert.ok((bright + .05) / (dark + .05) >= 4.5, `${label}: readable compact KPI ${JSON.stringify(color)}`);
  }
}

async function assertKpisContained(page, label) {
  const overflow = await page.locator('#pipelineKpiGrid').evaluate(grid => [...grid.children].flatMap(card => {
    const cell = card.getBoundingClientRect(), outside = [];
    for (const child of card.children) {
      const range = document.createRange(); range.selectNodeContents(child);
      for (const fragment of range.getClientRects()) if (fragment.left < cell.left - 1 || fragment.right > cell.right + 1) {
        outside.push({ text: child.textContent, cell: [cell.left, cell.right], fragment: [fragment.left, fragment.right] });
      }
    }
    if (card.scrollWidth > card.clientWidth + 1) outside.push({ text: card.textContent, width: card.clientWidth, scroll: card.scrollWidth });
    return outside;
  }));
  assert.deepEqual(overflow, [], label + ': compact KPI values and wrapped labels stay inside their own cells');
}

async function screenshot(page, name) {
  if (shots) await page.screenshot({ path: path.join(shots, name + '.png') });
}

(async () => {
  if (shots) fs.mkdirSync(shots, { recursive: true });
  const fixture = await createCandidateFixture();
  const { page, browser, errors, blocked } = fixture;
  try {
    await fixture.signIn();
    await page.locator('[data-tab="pipeline"]').click();
    await page.waitForSelector('#entR02Bar');
    await page.waitForSelector('#pipelineMainTable [data-ws-inspect]');
    await page.waitForFunction(() => window.Chart && window.PDFLib && window.XLSX && window.PizZip && window.docxtemplater);
    console.log(`Candidate mobile fixture: Playwright ${require('playwright/package.json').version}, Chromium ${browser.version()}, real local vendors.`);

    for (const [theme, name] of themes) {
      await page.locator('.ws-toolbar [data-appearance-picker]').selectOption(theme);
      assert.equal(await page.locator('body').getAttribute('data-appearance'), theme);

      for (const [width, height, size] of [[390, 844, 'mobile'], [1440, 900, 'desktop']]) {
        await page.setViewportSize({ width, height });
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.waitForFunction(() => !document.getElementById('entR02Bar').classList.contains('is-stuck'));
        const prefix = `${name}-${size}`, mobile = size === 'mobile';
        await assertContained(page, prefix + ' pipeline');
        // Both desktop and mobile can cross back over the sticky threshold
        // when browser anchoring compensates for the strip's smaller height.
        const threshold = await page.locator('#entR02BarSentinel').evaluate(el => el.getBoundingClientRect().top + scrollY);
        for (const target of [Math.round(threshold - 20), Math.round(threshold + 80), Math.round(threshold + 240), 0]) {
          stable(await sampleScroll(page, target), target, prefix + ' sticky threshold');
        }
        if (mobile) await screenshot(page, `after-candidate-pipeline-${prefix}-top`);
        else {
          // Exercise Playwright's ordinary pointer/scroll actionability against
          // the real enabled row control, including the legacy capture handler.
          // The desktop anchoring loop previously kept this button moving each
          // frame, causing native Edit clicks to stall or time out.
          const nativeId = 'RC-000009';
          await page.locator(`#pipelineMainTable button[data-action="edit-case"][data-id="${nativeId}"]`).click();
          await page.waitForSelector('#rcOverlay.open');
          assert.match(await page.locator('#rcIdTag').textContent(), new RegExp(nativeId), prefix + ': native Edit opens the exact candidate');
          await page.locator('#rc_cancel').click();
          await page.waitForSelector('#rcOverlay.open', { state: 'hidden' });
          await page.waitForFunction(id => document.activeElement?.dataset?.wsInspect === id, nativeId);
          const nativeReturnY = await page.evaluate(() => scrollY);
          stable(await sampleScroll(page, nativeReturnY), nativeReturnY, prefix + ' native Edit return');
        }

        // Position the nested table below the actual pinned strip, then scroll
        // inside the table. Clickability is tested at the rendered coordinates,
        // rather than allowing locator auto-scroll to hide clipping/obstruction.
        await page.evaluate(() => window.scrollTo(0, 1000));
        await page.waitForFunction(() => document.getElementById('entR02Bar').classList.contains('is-stuck'));
        await page.evaluate(() => {
          const table = document.getElementById('pipelineMainTable'), list = table.closest('.rowlist');
          const bottom = Math.max(document.getElementById('entR02Bar').getBoundingClientRect().bottom, document.querySelector('.ws-toolbar').getBoundingClientRect().bottom);
          window.scrollBy(0, list.getBoundingClientRect().top - bottom - 12);
          list.scrollTop = 180; list.scrollLeft = 0;
        });
        const positionedY = await page.evaluate(() => scrollY);
        stable(await sampleScroll(page, positionedY), positionedY, prefix + ' candidate list');
        await assertReadableStrip(page, prefix);
        if (mobile) await assertKpisContained(page, prefix);
        const candidates = await page.evaluate(() => [...document.querySelectorAll('#pipelineMainTable [data-ws-inspect]')].filter(el => {
          const r = el.getBoundingClientRect(), hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
          return r.top >= 0 && r.bottom <= innerHeight && (hit === el || el.contains(hit));
        }).map(el => el.dataset.wsInspect));
        assert.ok(candidates.length >= 3, prefix + ': at least three candidate rows are directly operable');
        const id = candidates[Math.floor(candidates.length / 2)];
        const selector = `#pipelineMainTable [data-ws-inspect="${id}"]`;
        await assertHittable(page, selector, prefix + ' candidate row');
        const place = await page.evaluate(() => ({ y: scrollY, list: document.getElementById('pipelineMainTable').closest('.rowlist').scrollTop }));
        await screenshot(page, `after-candidate-pipeline-${prefix}`);
        const box = await page.locator(selector).boundingBox();
        await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
        await page.waitForFunction(() => !!document.querySelector('#panel-pipeline .ws-copy-pane:not([hidden]) .ws-record-summary'));
        assert.equal(await page.locator('#wsRecordDialog').evaluate(el => el.open), false, prefix + ': inline details, no popup');
        await assertContained(page, prefix + ' inspector');
        assert.equal(await page.locator('#claireDock').evaluate(el => getComputedStyle(el).visibility), 'hidden', prefix + ': floating CLAIRE dock cannot intercept inline actions');
        await assertHittable(page, '#panel-pipeline .ws-copy-pane .ws-record-actions button:first-child', prefix + ' inspector edit');
        assert.match(await page.locator('#panel-pipeline .ws-copy-body').textContent(), new RegExp(id));
        await screenshot(page, `after-candidate-inspector-${prefix}`);

        // Keyboard entry, focus visibility and wrapping are exercised with the
        // real legacy editor. It must stay usable above the bottom status strip.
        await page.locator('#panel-pipeline .ws-copy-pane .ws-record-actions button').first().focus();
        await page.keyboard.press('Enter');
        await page.waitForSelector('#rcOverlay.open');
        await page.waitForFunction(() => document.activeElement?.id === 'rc_name');
        const focusStyle = await page.locator('#rc_name').evaluate(el => ({ visible: el.matches(':focus-visible'), width: parseFloat(getComputedStyle(el).outlineWidth) }));
        assert.ok(focusStyle.visible && focusStyle.width >= 2, prefix + ': keyboard focus is visible');
        await assertContained(page, prefix + ' editor');
        await assertHittable(page, '#rc_save', prefix + ' editor save');
        await assertHittable(page, '#rc_cancel', prefix + ' editor cancel');
        const bounds = await page.locator('#rcCard').evaluate(card => {
          const controls = [...card.querySelectorAll('button,input,select,textarea,[tabindex]:not([tabindex="-1"])')].filter(el => !el.disabled && el.offsetParent !== null);
          return { first: controls[0].id, last: controls.at(-1).id };
        });
        await page.locator('#' + bounds.last).focus(); await page.keyboard.press('Tab');
        assert.equal(await page.evaluate(() => document.activeElement.id), bounds.first, prefix + ': Tab wraps inside editor');
        await page.keyboard.press('Shift+Tab');
        assert.equal(await page.evaluate(() => document.activeElement.id), bounds.last, prefix + ': Shift+Tab wraps inside editor');
        await page.locator('#rcBody').evaluate(el => { el.scrollTop = 0; document.getElementById('rc_name').focus({ preventScroll: true }); });
        await screenshot(page, `after-candidate-editor-${prefix}`);

        await page.keyboard.press('Escape');
        await page.waitForSelector('#rcOverlay.open', { state: 'hidden' });
        await page.waitForFunction(id => document.activeElement?.dataset?.wsInspect === id, id);
        const returned = await page.evaluate(() => ({ y: scrollY, list: document.getElementById('pipelineMainTable').closest('.rowlist').scrollTop }));
        assert.deepEqual(returned, place, prefix + ': Escape returns focus and both scroll positions');
        stable(await sampleScroll(page, place.y), place.y, prefix + ' returned list');
        await page.keyboard.press('Enter');
        await page.waitForFunction(() => !!document.querySelector('#panel-pipeline .ws-copy-pane:not([hidden]) .ws-record-summary'));
        await page.keyboard.press('Escape');
        await page.waitForFunction(() => document.querySelector('#panel-pipeline .ws-copy-pane')?.hidden);
      }
    }
    assert.deepEqual(errors, [], 'no uncaught browser errors');
    assert.deepEqual(blocked, [], 'no unexpected external requests');
    console.log('Candidate mobile passed: stable sticky threshold and nested list scrolling, directly clickable rows, readable compact KPIs, inspector/editor controls, visible keyboard focus, Tab wrapping, Escape/keyboard return, no horizontal overflow; Graphite/Midnight/Light at 390px and 1440px.');
  } finally { await fixture.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
