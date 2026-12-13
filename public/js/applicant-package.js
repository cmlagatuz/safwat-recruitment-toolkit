/* F-13 — local ZIP package preparation / verified multipart restoration. */
(function () {
  'use strict';
  const core = window.SafwatApplicantPackageCore;
  const $ = id => document.getElementById(id);
  if (!core || !$('panel-applicant-package')) return;
  const state = { epoch: 0, busy: false, links: [], selected: [], owner: null };
  function signedIn() { return document.body.classList.contains('ent-authenticated'); }
  function uid() { try { return window.firebase?.auth?.()?.currentUser?.uid || null; } catch (_) { return null; } }
  const status = $('appPkgStatus'), list = $('appPkgDownloads');
  const restoreStatus = $('appRestoreStatus'), restoreList = $('appRestoreDownloads');
  function clearDownloads() {
    for (const url of state.links) URL.revokeObjectURL(url);
    state.links.length = 0;
    list.replaceChildren(); restoreList.replaceChildren();
    $('appPkgResult').hidden = true;
    $('appRestoreResult').hidden = true;
  }
  function reset(message) {
    state.epoch++;
    clearDownloads();
    state.selected = []; state.owner = null;
    $('appPkgFolder').value = ''; $('appPkgFiles').value = '';
    $('appRestoreFiles').value = '';
    status.textContent = message || 'Choose applicant folders or files. No data is uploaded.';
    restoreStatus.textContent = 'Select the manifest and all numbered parts to restore an archive.';
    $('appPkgSelection').textContent = 'No files selected.';
    $('appPkgRun').disabled = true; $('appRestoreRun').disabled = true;
    state.busy = false;
  }
  function current(ticket) { return signedIn() && state.epoch === ticket.epoch && uid() === ticket.owner; }
  function addDownloads(target, files) {
    for (const file of files) {
      const url = URL.createObjectURL(file.blob);
      state.links.push(url);
      const anchor = document.createElement('a');
      anchor.href = url; anchor.download = file.name;
      anchor.textContent = 'Download ' + file.name + ' (' + core.sizeLabel(file.blob.size) + ')';
      anchor.className = 'pdfu-download';
      target.append(anchor);
    }
  }
  async function selectedFiles(files) {
    const out = [];
    for (const file of files) {
      if (file && file.name && file.name !== '.DS_Store') out.push(file);
    }
    return out;
  }
  async function selectionChanged() {
    state.epoch++;
    clearDownloads();
    state.owner = signedIn() ? uid() : null;
    state.selected = await selectedFiles([
      ...$('appPkgFolder').files,
      ...$('appPkgFiles').files
    ]);
    const size = state.selected.reduce((n, f) => n + f.size, 0);
    $('appPkgSelection').textContent = state.selected.length + ' source files, ' + core.sizeLabel(size) +
      '. Maximum browser batch is 160 MB / 1,500 files. All processing is local.';
    $('appPkgRun').disabled = !signedIn() || !state.selected.length || size > core.MAX_INPUT ||
      state.selected.length > core.MAX_FILES || state.busy;
  }
  $('appPkgFolder').addEventListener('change', selectionChanged);
  $('appPkgFiles').addEventListener('change', selectionChanged);
  $('appPkgRun').addEventListener('click', async () => {
    if (!signedIn() || !state.selected.length || state.busy) return;
    const ticket = { epoch: ++state.epoch, owner: uid() };
    clearDownloads();
    state.busy = true; $('appPkgRun').disabled = true;
    status.textContent = 'Preparing files locally...';
    try {
      const partMb = Number($('appPkgTarget').value);
      core.checkTarget(partMb);
      const level = Number($('appPkgLevel').value);
      const packaged = await core.pack(state.selected, { level }, text => { if (current(ticket)) status.textContent = text; });
      if (!current(ticket)) return;
      const prepared = await core.split(packaged.archive, packaged.archiveName, partMb,
        text => { if (current(ticket)) status.textContent = text; });
      if (!current(ticket)) return;
      addDownloads(list, prepared.downloads);
      const saved = packaged.inputBytes - packaged.outputBytes;
      $('appPkgBefore').textContent = core.sizeLabel(packaged.inputBytes);
      $('appPkgAfter').textContent = core.sizeLabel(packaged.outputBytes);
      $('appPkgCount').textContent = String(prepared.single ? 1 : prepared.manifest.parts.length);
      $('appPkgResult').hidden = false;
      $('appPkgSummary').textContent = packaged.fileCount + ' files verified byte-for-byte with SHA-256. ' +
        (saved >= 0 ? core.sizeLabel(saved) + ' saved compared with selected sources.' :
          core.sizeLabel(-saved) + ' added by archive overhead.') +
        (prepared.single ? ' One ordinary ZIP; extract in Windows.' :
          ' All numbered parts plus the manifest are required. Each part is at most ' +
          partMb + ' MB. The Operations Team restores them in F-13 before extracting the ZIP.') +
        ' Splitting does not reduce the combined attachment size.';
      status.textContent = 'Package verified. Download every file listed below.';
    } catch (error) {
      if (current(ticket)) { clearDownloads(); status.textContent = 'Could not package files: ' + error.message; }
    } finally {
      state.busy = false;
      $('appPkgRun').disabled = !signedIn() || !state.selected.length ||
        state.selected.reduce((n, f) => n + f.size, 0) > core.MAX_INPUT;
    }
  });
  $('appRestoreFiles').addEventListener('change', () => {
    state.epoch++;
    clearDownloads();
    restoreStatus.textContent = $('appRestoreFiles').files.length +
      ' files selected. The manifest and every numbered part are required.';
    $('appRestoreRun').disabled = !signedIn() || !$('appRestoreFiles').files.length || state.busy;
  });
  $('appRestoreRun').addEventListener('click', async () => {
    if (!signedIn() || state.busy) return;
    const files = [...$('appRestoreFiles').files];
    if (!files.length) return;
    const ticket = { epoch: ++state.epoch, owner: uid() };
    clearDownloads(); state.busy = true; $('appRestoreRun').disabled = true;
    try {
      const result = await core.restore(files, text => { if (current(ticket)) restoreStatus.textContent = text; });
      if (!current(ticket)) return;
      addDownloads(restoreList, [{ name: result.archiveName, blob: result.archive }]);
      $('appRestoreResult').hidden = false;
      restoreStatus.textContent = 'All ' + result.parts + ' parts passed SHA-256 integrity checks. ' +
        'The reconstructed ZIP (' + core.sizeLabel(result.outputBytes) + ') passed CRC verification. ' +
        'Download it and extract normally in Windows.';
    } catch (error) {
      if (current(ticket)) {
        clearDownloads();
        restoreStatus.textContent = 'Could not restore: ' + error.message;
      }
    } finally {
      state.busy = false;
      $('appRestoreRun').disabled = !signedIn() || !$('appRestoreFiles').files.length;
    }
  });
  new MutationObserver(() => {
    if (!signedIn() && (state.selected.length || state.links.length ||
        $('appRestoreFiles').files.length || state.busy)) {
      reset('Session ended. Select your applicant files again after signing in.');
    }
  }).observe(document.body, { attributes: true, attributeFilter: ['class'] });
})();
