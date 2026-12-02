/* Presentation and local review for the existing F-01–F-10 document tools.
   The original generation, signing, placement and file-operation handlers remain authoritative. */
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const signedIn = () => document.body.classList.contains('ent-authenticated');
  const identity = () => window.firebase?.auth?.()?.currentUser?.uid || null;
  const node = (tag, text, className) => {
    const el = document.createElement(tag);
    if (text !== undefined) el.textContent = text;
    if (className) el.className = className;
    return el;
  };
  const offerPanel = $('panel-offer'), signingPanel = $('panel-offer-signing');
  if (!offerPanel || !signingPanel) return;

  // Move existing elements rather than replacing them, retaining every listener and field ID.
  function splitWorkspace(panel, review, kind) {
    if (!review || panel.querySelector('.dw-layout')) return;
    const layout = node('div', undefined, 'dw-layout dw-' + kind + '-layout');
    const controls = node('div', undefined, 'dw-controls');
    const cards = Array.from(panel.children).filter(el => el.classList.contains('card') && el !== review);
    cards.forEach(card => controls.append(card));
    layout.append(controls, review);
    panel.append(layout);
  }
  splitWorkspace(offerPanel, $('wsOfferReview'), 'offer');
  offerPanel.querySelector('.panel-head .desc').textContent = 'Create one Word offer per selected candidate from your existing template and CSV. Review the merged text before exporting.';
  for (const [id, text] of [
    ['offerTemplate', 'Offer letter template (.docx)'], ['offerCsv', 'Candidate data (.csv)'],
    ['offerNameCol', 'File name column'], ['extractExt', 'File extension to pull up'],
    ['sortExt', 'File extension to sort'], ['renameFilter', 'Only rename files containing'],
    ['renameExt', 'Only this extension'], ['renameNames', 'New names, one per line'],
    ['mkNames', 'Folder names, one per line'], ['mkNamesFile', 'Upload a folder-name list (.txt)'],
    ['listMode', 'What to list'], ['deleteConfirmInput', 'Type DELETE to confirm permanent deletion']
  ]) {
    const input = $(id);
    if (!input) continue;
    const label = input.previousElementSibling;
    if (label?.tagName === 'LABEL') label.htmlFor = id;
    else if (!input.labels?.length) input.setAttribute('aria-label', text);
  }
  for (const id of ['sortAutoCreate', 'mergeKeepOriginals']) {
    const label = $(id)?.nextElementSibling;
    if (label?.tagName === 'LABEL') label.htmlFor = id;
  }

  const offerReview = $('wsOfferReview');
  const pageBar = node('div', undefined, 'dw-page-bar');
  pageBar.id = 'dwOfferPages'; pageBar.hidden = true;
  const previous = node('button', 'Previous break', 'secondary');
  previous.type = 'button'; previous.id = 'dwOfferPrevious';
  const pageLabel = node('span'); pageLabel.id = 'dwOfferPageLabel'; pageLabel.setAttribute('role', 'status');
  const next = node('button', 'Next break', 'secondary'); next.type = 'button'; next.id = 'dwOfferNext';
  pageBar.append(previous, pageLabel, next);
  $('wsOfferText').before(pageBar);
  $('wsOfferText').setAttribute('dir', 'auto');
  $('wsOfferText').setAttribute('tabindex', '0');
  const sourceDetails = node('details', undefined, 'dw-source-fields');
  const sourceSummary = node('summary', 'Review source fields');
  const sourceTable = node('table', undefined, 'dw-field-table'); sourceTable.id = 'dwOfferFields';
  sourceTable.setAttribute('aria-label', 'Selected candidate CSV fields');
  sourceTable.append(node('tbody')); sourceDetails.append(sourceSummary, sourceTable); offerReview.append(sourceDetails);
  const privacy = node('p', 'Template, candidate fields and previews stay in this browser session. Clearing the session removes the review data.', 'dw-local-note');
  offerReview.append(privacy);

  let pages = [], pageIndex = 0, owner = null, lastTemplate = null, lastRows = null, optionKey = '', previewVersion = 0;
  const allowed = () => signedIn() && (owner === null || owner === identity());
  function source() {
    return {
      template: typeof offerTemplateBuf === 'undefined' ? null : offerTemplateBuf,
      rows: typeof offerRows === 'undefined' || !Array.isArray(offerRows) ? [] : offerRows,
      selected: typeof offerSelected === 'undefined' ? [] : offerSelected
    };
  }
  function clearText(message) {
    previewVersion++; pages = []; pageIndex = 0;
    $('wsOfferText').replaceChildren(); pageBar.hidden = true;
    $('wsOfferStatus').textContent = message || 'Select a candidate and prepare a text preview.';
    offerReview.removeAttribute('aria-busy');
  }
  function fillFields() {
    const body = sourceTable.tBodies[0]; body.replaceChildren();
    if (!allowed()) return;
    const candidate = source().rows[Number($('wsOfferCandidate').value)];
    if (!candidate || $('wsOfferCandidate').value === '') return;
    for (const [key, value] of Object.entries(candidate)) {
      const row = node('tr'), title = node('th', key), cell = node('td', value == null ? '—' : String(value));
      title.scope = 'row'; cell.dir = 'auto'; title.dir = 'auto'; row.append(title, cell); body.append(row);
    }
  }
  function syncOffer() {
    if (!allowed()) { clearSession(); return; }
    const data = source(), select = $('wsOfferCandidate');
    // A late legacy file-read callback must not restore data after its input was cleared.
    if ((data.template && !$('offerTemplate').files.length) || (data.rows.length && !$('offerCsv').files.length)) {
      clearSession(); return;
    }
    if (data.template || data.rows.length) owner = identity();
    if (lastTemplate !== data.template || lastRows !== data.rows) {
      clearText(data.template && data.rows.length ? 'Select a candidate and prepare a text preview.' : 'Attach a template and candidate CSV.');
      lastTemplate = data.template; lastRows = data.rows;
    }
    const column = $('offerNameCol').value;
    const selected = data.rows.map((row, i) => ({ row, i })).filter(entry => data.selected[entry.i]);
    const key = JSON.stringify(selected.map(entry => [entry.i, String(entry.row[column] ?? '')]));
    if (key !== optionKey) {
      const oldValue = select.value;
      select.replaceChildren();
      for (const { row, i } of selected) {
        const option = node('option', String(row[column] || 'Candidate ' + (i + 1))); option.value = String(i); select.append(option);
      }
      if (selected.some(entry => String(entry.i) === oldValue)) select.value = oldValue;
      optionKey = key; clearText(selected.length ? 'Select a candidate and prepare a text preview.' : 'Select at least one candidate for review.');
    }
    select.disabled = !selected.length;
    $('wsOfferPreview').disabled = !data.template || !selected.length;
    fillFields();
  }

  // Read only the rendered Word document XML. Text is inserted with textContent, never HTML.
  // These sections follow explicit template page breaks; Word's automatic pagination remains in Word.
  function readPages(xml) {
    const doc = new DOMParser().parseFromString(xml, 'application/xml');
    if (doc.querySelector('parsererror')) throw Error('The merged Word document could not be read.');
    const result = [''];
    function add(value) { result[result.length - 1] += value; }
    function pageBreak() { if (result[result.length - 1].trim()) result.push(''); }
    function walk(el) {
      if (el.nodeType !== 1) return;
      const type = el.localName;
      if (type === 't') { add(el.textContent); return; }
      if (type === 'tab') { add('\t'); return; }
      if (type === 'br') {
        const kind = el.getAttributeNS('http://schemas.openxmlformats.org/wordprocessingml/2006/main', 'type') || el.getAttribute('w:type');
        if (kind === 'page') pageBreak(); else add('\n');
        return;
      }
      if (type === 'p') {
        const before = Array.from(el.getElementsByTagNameNS('*', 'pageBreakBefore')).find(item => !/^(0|false|off)$/.test(item.getAttribute('w:val') || ''));
        if (before) pageBreak();
      }
      if (['pPr', 'rPr', 'sectPr'].includes(type)) return;
      for (const child of el.childNodes) walk(child);
      if (type === 'p' || type === 'tr') add('\n');
      else if (type === 'tc') add('\t');
    }
    const body = doc.getElementsByTagNameNS('*', 'body')[0];
    if (!body) throw Error('The template has no readable Word document body.');
    walk(body);
    return result.map(text => text.trim()).filter((text, i) => text || i === 0);
  }
  function showPage() {
    $('wsOfferText').textContent = pages[pageIndex] || 'The merged document contains no body text.';
    pageBar.hidden = pages.length < 2;
    previous.disabled = pageIndex === 0; next.disabled = pageIndex >= pages.length - 1;
    pageLabel.textContent = 'Template section ' + (pageIndex + 1) + ' of ' + pages.length;
  }
  previous.addEventListener('click', () => { if (allowed() && pageIndex > 0) { pageIndex--; showPage(); } });
  next.addEventListener('click', () => { if (allowed() && pageIndex < pages.length - 1) { pageIndex++; showPage(); } });
  $('wsOfferCandidate').addEventListener('change', () => { clearText(); fillFields(); });
  $('wsOfferZoom').addEventListener('change', () => {
    const size = Number($('wsOfferZoom').value);
    $('wsOfferText').style.fontSize = ([1, 1.25, 1.5].includes(size) ? size : 1) + 'rem';
  });
  $('wsOfferClear').addEventListener('click', () => clearText('Preview cleared. The source files and export selection are unchanged.'));
  $('wsOfferPreview').addEventListener('click', () => {
    if (!allowed()) { clearSession(); return; }
    const data = source(), index = Number($('wsOfferCandidate').value);
    if (!data.template || !$('wsOfferCandidate').value || !data.rows[index] || !data.selected[index]) return;
    clearText('Preparing merged text…'); const version = previewVersion;
    offerReview.setAttribute('aria-busy', 'true');
    try {
      if (!window.PizZip || !window.docxtemplater) throw Error('Word preview tools are unavailable. Reload and try again.');
      const zip = new window.PizZip(data.template);
      const doc = new window.docxtemplater(zip, { paragraphLoop: true, linebreaks: true });
      doc.render(data.rows[index]);
      const body = doc.getZip().file('word/document.xml');
      if (!body) throw Error('The selected file is not a Word document template.');
      const xml = body.asText();
      if (xml.length > 5000000) throw Error('This template is too large for text review. Review the generated DOCX in Word.');
      if (version !== previewVersion || !allowed()) return;
      pages = readPages(xml); pageIndex = 0; showPage();
      $('wsOfferStatus').textContent = 'Merged text ready. Check salary, allowances and employment terms. Fonts, headers, images and automatic pagination must be reviewed in the generated DOCX.';
    } catch (error) {
      const details = error.properties?.errors?.map(item => item.properties?.explanation || item.message).join('; ') || error.message;
      clearText('Preview unavailable: ' + details);
    } finally { offerReview.removeAttribute('aria-busy'); }
  });

  // The signed PDF is generated by offer-signing.js. Embed exactly its existing local Blob URL.
  const pdfColumn = node('aside', undefined, 'card dw-pdf-column');
  pdfColumn.setAttribute('aria-label', 'Signed PDF review');
  pdfColumn.append(node('h3', 'Review signed PDF'));
  const pdfToolbar = node('div', undefined, 'dw-page-bar');
  const zoomLabel = node('label', 'Zoom '), pdfZoom = node('select'); pdfZoom.id = 'dwPdfZoom';
  for (const [value, label] of [['page-width', 'Fit width'], ['100', '100%'], ['125', '125%'], ['150', '150%']]) {
    const option = node('option', label); option.value = value; pdfZoom.append(option);
  }
  zoomLabel.append(pdfZoom); pdfToolbar.append(zoomLabel, $('osPreviewLink'));
  const pdfEmpty = node('div', undefined, 'dw-pdf-empty'); pdfEmpty.id = 'dwPdfEmpty';
  pdfEmpty.append(node('strong', 'Your signed offer preview'), node('p', 'Attach a PDF, signature and stamp, confirm your authorization, then choose Prepare signed preview.'));
  pdfColumn.append(pdfToolbar, pdfEmpty, $('wsPdfReview'));
  pdfColumn.append(node('p', 'The PDF opens locally. If your browser cannot display an embedded PDF, use Open local PDF preview. Changing a file or placement clears the preview.', 'dw-local-note'));
  splitWorkspace(signingPanel, pdfColumn, 'signing');
  function syncPdf() {
    const link = $('osPreviewLink'), frame = $('wsPdfFrame'), review = $('wsPdfReview');
    const href = link.getAttribute('href') || '';
    let local = false;
    try { local = href.startsWith('blob:') && new URL(href).origin === location.origin; } catch (_) { /* Invalid or missing link. */ }
    if (!signedIn() || link.hidden || !local) {
      if (frame.hasAttribute('src')) frame.removeAttribute('src');
      review.hidden = true; pdfEmpty.hidden = false; pdfZoom.disabled = true; return;
    }
    const page = Math.max(1, Number($('osPage').value) || 1);
    const zoom = ['page-width', '100', '125', '150'].includes(pdfZoom.value) ? pdfZoom.value : 'page-width';
    const url = href + '#page=' + page + '&zoom=' + zoom;
    if (frame.getAttribute('src') !== url) frame.src = url;
    review.hidden = false; pdfEmpty.hidden = true; pdfZoom.disabled = false;
  }
  const pdfObserver = new MutationObserver(syncPdf);
  pdfObserver.observe($('osPreviewLink'), { attributes: true, attributeFilter: ['href', 'hidden'] });
  pdfZoom.addEventListener('change', syncPdf);

  const workflows = {
    extract: ['Set the file extension', 'Choose a root folder and allow editing', 'Matching files move into that root folder', 'Review moved files and errors below'],
    sort: ['Set the extension and folder option', 'Choose a folder and allow editing', 'Files move into matching named folders', 'Review moved, created and skipped items'],
    rename: ['Enter matching criteria and new names', 'Choose a folder and preview changes', 'Review the current and new file names', 'Confirm rename and review the result'],
    mkfolders: ['Enter or upload folder names', 'Choose a destination and allow editing', 'Create folders from the supplied list', 'Review created and skipped names'],
    list: ['Choose files or subfolders', 'Select a folder to read', 'Review its top-level names below', 'Download the list or copy it'],
    merge: ['Choose whether to keep original PDFs', 'Select a root folder and allow editing', 'Merge PDFs within each qualifying folder', 'Review the results and any errors'],
    convert: ['Keep the source documents', 'Use Microsoft Word or LibreOffice locally', 'Choose the output format in that tool', 'Open and review the converted files'],
    delete: ['Choose a folder and scan', 'Review the complete Word-file list', 'Type DELETE only after checking backups', 'Permanently delete and review the result']
  };
  const triggers = { extract: 'extractBtn', sort: 'sortBtn', rename: 'renamePreviewBtn', mkfolders: 'mkBtn', list: 'listBtn', merge: 'mergeBtn', delete: 'deleteScanBtn' };
  for (const [key, steps] of Object.entries(workflows)) {
    const panel = $('panel-' + key); if (!panel) continue;
    panel.classList.add('dw-utility');
    const guide = node('ol', undefined, 'dw-workflow'); guide.setAttribute('aria-label', 'Workflow');
    steps.forEach(text => guide.append(node('li', text)));
    panel.querySelector('.panel-head').after(guide);
    if (key !== 'convert') {
      const supported = typeof window.showDirectoryPicker === 'function';
      const access = node('p', supported
        ? 'Folder access is local. Choose the folder yourself and approve the browser permission; these tools do not upload its contents.'
        : 'Folder access is unavailable in this browser. Open this tool in desktop Chrome or Edge using HTTPS. Your existing files remain unchanged.', 'dw-permission-note');
      access.id = 'dwAccess-' + key;
      guide.after(access);
      const button = $(triggers[key]);
      if (button) {
        button.setAttribute('aria-describedby', access.id);
        if (!supported) button.disabled = true;
      }
    }
    const log = panel.querySelector('.log[id]');
    if (log) { log.setAttribute('role', 'log'); log.setAttribute('aria-live', 'polite'); log.setAttribute('aria-label', 'Operation results'); }
  }
  const mergeWarning = node('p', 'Original PDFs will be permanently deleted after each successful merge. This tool has no undo. Keep a separate backup before proceeding.', 'dw-danger-note');
  mergeWarning.id = 'dwMergeWarning'; $('mergeKeepOriginals').closest('.checkline').after(mergeWarning);
  const updateMerge = () => { mergeWarning.hidden = $('mergeKeepOriginals').checked; };
  $('mergeKeepOriginals').addEventListener('change', updateMerge); updateMerge();
  $('mergeBtn').addEventListener('click', event => {
    if (!$('mergeKeepOriginals').checked && !window.confirm('Merge PDFs and permanently delete the original PDFs after each successful merge? This cannot be undone.')) {
      event.preventDefault(); event.stopImmediatePropagation();
    }
  }, true);

  const watched = [$('offerLog'), $('offerRowsTable'), $('offerSelectedCount'), $('offerNameCol'), $('offerGenerateBtn')];
  const offerObserver = new MutationObserver(syncOffer);
  function watchOffer() { watched.forEach(el => offerObserver.observe(el, { childList: true, subtree: true, attributes: true, attributeFilter: ['disabled'] })); }
  watchOffer();
  offerPanel.addEventListener('change', event => {
    if (event.target.id.startsWith('wsOffer') || event.target.id.startsWith('dwOffer')) return;
    clearText(); queueMicrotask(syncOffer);
  });
  const documentPanels = [offerPanel, signingPanel, ...Object.keys(workflows).map(key => $('panel-' + key))];
  documentPanels.forEach(panel => panel?.addEventListener('click', event => {
    if (!signedIn() && event.target.closest('button,input,select,textarea,a')) {
      event.preventDefault(); event.stopImmediatePropagation(); clearSession();
    }
  }, true));

  // Release transient candidate fields, filenames and directory handles on sign-out/revocation.
  // Disconnect the source observer while clearing so it does not react to its own resets.
  function clearSession() {
    offerObserver.disconnect();
    if (typeof invalidateOfferOperations === 'function') invalidateOfferOperations();
    owner = null; lastTemplate = null; lastRows = null; optionKey = '';
    clearText('Attach a template and candidate CSV.');
    if (typeof offerTemplateBuf !== 'undefined') offerTemplateBuf = null;
    if (typeof offerRows !== 'undefined') offerRows = null;
    if (typeof offerCols !== 'undefined') offerCols = [];
    if (typeof offerSelected !== 'undefined') offerSelected = [];
    if (typeof renameRootHandle !== 'undefined') renameRootHandle = null;
    if (typeof renamePairs !== 'undefined') renamePairs = [];
    if (typeof deleteTargets !== 'undefined') deleteTargets = [];
    if (typeof listResult !== 'undefined') listResult = [];
    for (const id of ['offerTemplate', 'offerCsv', 'mkNamesFile', 'renameNames', 'mkNames', 'deleteConfirmInput']) if ($(id)) $(id).value = '';
    $('offerNameCol').replaceChildren(node('option', '—')); $('offerNameCol').disabled = true;
    $('offerRowsTable').tBodies[0].replaceChildren();
    $('offerRowsWrap').style.display = 'none'; $('offerSelectBtnsWrap').style.display = 'none'; $('offerSelectHint').style.display = '';
    $('offerSelectedCount').textContent = '0 selected'; $('offerColStatus').textContent = 'upload CSV first'; $('offerColStatus').className = 'badge warn';
    $('offerGenerateBtn').disabled = true; $('wsOfferCandidate').replaceChildren(); $('wsOfferCandidate').disabled = true; $('wsOfferPreview').disabled = true;
    sourceTable.tBodies[0].replaceChildren(); sourceDetails.open = false;
    for (const id of ['offerLog', 'extractLog', 'sortLog', 'renameLog', 'mkLog', 'listLog', 'mergeLog', 'deleteLog']) if ($(id)) $(id).textContent = id === 'offerLog' ? 'Waiting for a template and data file…' : 'Ready.';
    for (const id of ['renamePreviewWrap', 'deleteConfirmWrap', 'listDownloadWrap']) if ($(id)) $(id).style.display = 'none';
    $('renameTable')?.tBodies[0]?.replaceChildren(); $('deleteCount').textContent = '0'; $('deleteConfirmBtn').disabled = true;
    syncPdf(); watchOffer();
  }
  new MutationObserver(() => { if (!allowed()) clearSession(); else syncOffer(); syncPdf(); }).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  syncOffer(); syncPdf();
})();
