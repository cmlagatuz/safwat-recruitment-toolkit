/* F-11/F-12: private, in-browser PDF utilities; no Firebase writes or uploads. */
(function () {
  'use strict';
  const core = window.SafwatPdfCore;
  const $ = id => document.getElementById(id);
  if (!core || !$('panel-pdf-compress') || !$('panel-pdf-resize')) return;
  const uid = () => {
    try { return window.firebase?.auth?.()?.currentUser?.uid || null; }
    catch (_) { return null; }
  };
  const signedIn = () => document.body.classList.contains('ent-authenticated');
  const setups = [
    { key: 'Compress', operation: 'compress' },
    { key: 'Resize', operation: 'resize' }
  ];
  const states = new Map();

  function clearOutput(s) {
    if (s.url) URL.revokeObjectURL(s.url);
    s.url = null;
    s.output.hidden = true;
    s.download.removeAttribute('href');
    s.preview.removeAttribute('href');
    s.preview.hidden = true;
    s.download.hidden = true;
  }
  function reset(s, message) {
    ++s.epoch;
    clearOutput(s);
    s.file.value = '';
    s.owner = null;
    s.run.disabled = true;
    s.run.removeAttribute('aria-busy');
    s.status.textContent = message || 'Select a PDF to begin. Your file stays on this device.';
  }
  function permitted(s, ticket) {
    return signedIn() && s.epoch === ticket.epoch && uid() === ticket.owner;
  }
  function onSelection(s) {
    ++s.epoch;
    clearOutput(s);
    s.owner = signedIn() ? uid() : null;
    const file = s.file.files?.[0];
    s.run.disabled = !signedIn() || !file;
    s.status.textContent = !file ? 'Select a PDF to begin. Your file stays on this device.'
      : file.name + ' · ' + core.sizeLabel(file.size) +
        (file.size > core.MAX_BYTES ? ' — exceeds the 100 MB limit.' : ' — ready for local processing.');
    if (file && file.size > core.MAX_BYTES) s.run.disabled = true;
  }
  function filename(name, suffix) {
    return String(name || 'document.pdf').replace(/\.pdf$/i, '').replace(/[\/\\]/g, '_') + suffix + '.pdf';
  }
  function deliver(s, result, suffix, description) {
    clearOutput(s);
    s.url = URL.createObjectURL(new Blob([result.bytes], { type: 'application/pdf' }));
    s.download.href = s.url;
    s.download.download = filename(s.file.files[0]?.name, suffix);
    s.download.hidden = false;
    s.preview.href = s.url;
    s.preview.hidden = false;
    s.output.hidden = false;
    s.before.textContent = core.sizeLabel(result.originalBytes);
    s.after.textContent = core.sizeLabel(result.outputBytes);
    s.pages.textContent = String(result.pageCount);
    s.detail.textContent = description;
  }
  for (const config of setups) {
    const prefix = 'pdf' + config.key;
    const s = {
      file: $(prefix + 'File'), run: $(prefix + 'Run'), status: $(prefix + 'Status'),
      output: $(prefix + 'Result'), before: $(prefix + 'Before'), after: $(prefix + 'After'),
      pages: $(prefix + 'Pages'), detail: $(prefix + 'Detail'),
      download: $(prefix + 'Download'), preview: $(prefix + 'Preview'),
      epoch: 0, owner: null, url: null, busy: false
    };
    if ([s.file, s.run, s.status, s.output, s.before, s.after, s.pages, s.detail, s.download, s.preview].some(v => !v)) continue;
    states.set(config.key, s);
    s.file.addEventListener('change', () => onSelection(s));
    s.run.addEventListener('click', async () => {
      const file = s.file.files?.[0];
      if (!signedIn() || !file || s.busy) return;
      const ticket = { epoch: s.epoch, owner: uid() };
      clearOutput(s);
      s.busy = true; s.run.disabled = true; s.run.setAttribute('aria-busy', 'true');
      s.status.textContent = 'Processing locally. No file is uploaded.';
      try {
        let result, summary;
        if (config.operation === 'compress') {
          const selection = $('pdfCompressMode').value;
          const target = selection === 'auto' ? null : Number(selection === 'custom' ? $('pdfCompressCustomMB').value : selection);
          if (target !== null && (!Number.isFinite(target) || target < 0.01 || target > 100)) {
            throw Error('Enter a target between 0.01 and 100 MB.');
          }
          const bytes = new Uint8Array(await file.arrayBuffer());
          if (!permitted(s, ticket)) return;
          result = await core.optimize(bytes, target);
          if (!permitted(s, ticket)) return;
          const saved = result.originalBytes - result.outputBytes;
          summary = saved > 0
            ? 'Lossless optimization saved ' + core.sizeLabel(saved) +
              ' (' + (saved / result.originalBytes * 100).toFixed(1) + '%). Original images and vector content were not downsampled.'
            : 'No smaller lossless representation was found. The original PDF bytes have been retained unchanged.';
          if (result.targetMet === false) {
            summary += ' The requested ' + target.toFixed(2) + ' MB target could not be reached without reducing quality. No lossy conversion was performed.';
          } else if (result.targetMet === true) {
            summary += ' The selected size target was met.';
          }
          deliver(s, result, '_lossless', summary);
        } else {
          const preset = $('pdfResizePreset').value;
          const options = {
            preset, orientation: $('pdfResizeOrientation').value,
            unit: $('pdfResizeUnit').value,
            width: $('pdfResizeWidth').value,
            height: $('pdfResizeHeight').value
          };
          // Validate input before reading a potentially large PDF.
          core.resolvePaper(options, false);
          const bytes = new Uint8Array(await file.arrayBuffer());
          if (!permitted(s, ticket)) return;
          result = await core.resize(bytes, options);
          if (!permitted(s, ticket)) return;
          const first = result.pages[0];
          summary = result.pageCount + ' page(s) resized using scale-to-fit without cropping or rasterization. ' +
            'Page 1: ' + (first.width / (72 / 25.4)).toFixed(1) + ' × ' +
            (first.height / (72 / 25.4)).toFixed(1) + ' mm. Review the PDF before printing.';
          deliver(s, result, '_resized', summary);
        }
        s.status.textContent = 'Ready. ' + summary;
      } catch (error) {
        if (permitted(s, ticket)) {
          clearOutput(s);
          s.status.textContent = 'Could not process this PDF: ' + error.message;
        }
      } finally {
        s.busy = false;
        s.run.removeAttribute('aria-busy');
        s.run.disabled = !signedIn() || !s.file.files?.length || s.file.files[0].size > core.MAX_BYTES;
      }
    });
  }
  const mode = $('pdfCompressMode'), custom = $('pdfCompressCustomWrap');
  const preset = $('pdfResizePreset'), sizeFields = $('pdfResizeCustomWrap');
  function refreshOptions() {
    custom.hidden = mode.value !== 'custom';
    sizeFields.hidden = preset.value !== 'Custom';
  }
  mode.addEventListener('change', refreshOptions);
  preset.addEventListener('change', refreshOptions);
  refreshOptions();

  function protectSession() {
    for (const s of states.values()) {
      if ((!signedIn() || (s.owner !== null && s.owner !== uid())) &&
          (s.file.files?.length || s.url || s.busy)) {
        reset(s, 'Session ended. Select a PDF again after signing in.');
      }
    }
  }
  new MutationObserver(protectSession).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  setInterval(protectSession, 1500);
})();
