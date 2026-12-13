/* F-13: local, lossless applicant ZIP packaging and verifiable multipart transport.
   ZIP interoperability is intentional. Splitting does not reduce total size. */
(function (root) {
  'use strict';
  const MB = 1000000;
  const MAX_INPUT = 160 * MB;
  const MAX_EXPANDED = 220 * MB;
  const MAX_FILES = 1500;
  const MAX_PARTS = 250;
  const FORMAT = 'SAFWAT_MULTIPART_ZIP_V1';

  function fail(message) { throw new Error(message); }
  function sizeLabel(bytes) { return (bytes / MB).toFixed(2) + ' MB'; }
  function cleanPath(raw) {
    if (typeof raw !== 'string' || !raw || raw.length > 600) fail('A file has an invalid or overlong path.');
    const value = raw.replace(/\\/g, '/');
    if (value.startsWith('/') || /^[a-z]:/i.test(value) || /[\x00-\x1f\x7f]/.test(value)) {
      fail('Absolute or unsafe file paths are not supported.');
    }
    const directory = value.endsWith('/');
    const parts = (directory ? value.slice(0, -1) : value).split('/');
    if (parts.some(part => !part || part === '.' || part === '..' || /[<>:"|?*]/.test(part) ||
        /[. ]$/.test(part) || /^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\..*)?$/i.test(part))) {
      fail('A file contains an unsafe Windows folder name or path segment.');
    }
    return parts.join('/') + (directory ? '/' : '');
  }
  function zipEngine() {
    if (!root.JSZip) fail('The local ZIP engine is unavailable. Reload the toolkit and try again.');
    if (!root.crypto || !root.crypto.subtle) fail('Integrity checks require HTTPS or a secure browser context.');
    return root.JSZip;
  }
  async function hash(value) {
    const bytes = value instanceof Blob ? await value.arrayBuffer() :
      value instanceof Uint8Array ? value : value instanceof ArrayBuffer ? value :
      fail('Cannot checksum the selected data.');
    const digest = await root.crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
  }
  function checkTarget(mb) {
    const n = Number(mb);
    if (!Number.isFinite(n) || n < 1 || n > 30) fail('Choose a part size between 1 MB and 30 MB.');
    return Math.floor(n * MB);
  }
  function assertBudget(files) {
    if (!Array.isArray(files) || !files.length) fail('Select at least one applicant folder, ZIP or file.');
    if (files.length > MAX_FILES) fail('Too many selected files. Select up to ' + MAX_FILES + '.');
    let total = 0;
    for (const file of files) {
      if (!file || typeof file.name !== 'string' || !Number.isFinite(file.size) || file.size < 0) {
        fail('The selected files are invalid.');
      }
      total += file.size;
      if (total > MAX_INPUT) fail('Selected files exceed the 160 MB browser safety limit. Make a smaller batch.');
    }
    return total;
  }
  async function pack(files, options, onProgress) {
    const Zip = zipEngine();
    const inputBytes = assertBudget(files);
    const level = Number(options && options.level);
    if (level !== 6 && level !== 9) fail('Choose standard or maximum ZIP compression.');
    const zip = new Zip();
    const expected = new Map();
    let expanded = 0;
    function progress(message) { if (typeof onProgress === 'function') onProgress(message); }
    async function addBytes(path, data, date) {
      const safe = cleanPath(path);
      if (safe.endsWith('/')) fail('Cannot add an empty filename.');
      if (expected.has(safe) || zip.file(safe)) fail('Duplicate path: ' + safe + '. Rename one source before packaging.');
      expanded += data.length;
      if (expanded > MAX_EXPANDED) fail('Extracted files exceed the 220 MB browser safety limit.');
      if (expected.size >= MAX_FILES) fail('The package has more than ' + MAX_FILES + ' files.');
      expected.set(safe, await hash(data));
      zip.file(safe, data, { binary: true, createFolders: true, date: date instanceof Date ? date : new Date() });
    }
    const directories = new Set();
    for (const file of files) {
      progress('Reading ' + file.name + ' locally...');
      const sourcePath = cleanPath(file.webkitRelativePath || file.name);
      if (/\.zip$/i.test(file.name) && !file.webkitRelativePath) {
        let inner;
        try { inner = await Zip.loadAsync(await file.arrayBuffer()); }
        catch (_) { fail('Cannot open ' + file.name + '. Only ordinary, unencrypted ZIPs are supported.'); }
        const entries = Object.values(inner.files);
        if (entries.length + expected.size > MAX_FILES * 2) fail('Too many ZIP entries.');
        const base = cleanPath(file.name.replace(/\.zip$/i, ''));
        const rawPaths = entries.map(entry => cleanPath(entry.unsafeOriginalName || entry.name));
        const existingRoot = rawPaths.length > 0 && rawPaths.every(path => path === base + '/' || path.startsWith(base + '/'));
        const prefix = existingRoot ? '' : base + '/';
        let declared = 0;
        for (let i = 0; i < entries.length; i++) {
          const entry = entries[i], name = rawPaths[i];
          if (entry.dir) { directories.add(cleanPath(prefix + name.endsWith('/') ? prefix + name : prefix + name + '/')); continue; }
          const size = entry._data && entry._data.uncompressedSize;
          if (!Number.isSafeInteger(size) || size < 0) fail('ZIP has an unsupported entry size.');
          declared += size;
          if (expanded + declared > MAX_EXPANDED) fail('ZIP expands beyond the 220 MB browser safety limit.');
        }
        for (let i = 0; i < entries.length; i++) {
          const entry = entries[i];
          if (entry.dir) continue;
          progress('Unpacking ' + file.name + ': ' + (i + 1) + '/' + entries.length);
          let data;
          try { data = await entry.async('uint8array'); }
          catch (_) { fail('A file inside ' + file.name + ' could not be extracted.'); }
          await addBytes(prefix + rawPaths[i], data, entry.date);
        }
      } else {
        const bytes = new Uint8Array(await file.arrayBuffer());
        await addBytes(sourcePath, bytes, new Date(file.lastModified || Date.now()));
      }
    }
    for (const name of directories) {
      const safe = cleanPath(name);
      if (!zip.file(safe)) zip.folder(safe);
    }
    if (!expected.size) fail('No files were found to package.');
    progress('Applying lossless ZIP compression...');
    const archive = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE',
      compressionOptions: { level }, platform: 'DOS' }, meta => {
      progress('Compressing files: ' + Math.floor(meta.percent) + '%');
    });
    if (archive.size > MAX_INPUT + 50 * MB) fail('The compressed archive exceeds the safe browser output size.');
    // Acceptance is based on bytes extracted from the generated ZIP, not just a successful download.
    progress('Checking every restored file against its original SHA-256...');
    const verify = await Zip.loadAsync(archive);
    const actual = Object.values(verify.files).filter(entry => !entry.dir);
    if (actual.length !== expected.size) fail('Package verification failed: the file count changed.');
    for (const entry of actual) {
      if (!expected.has(entry.name)) fail('Package verification failed: an unexpected file was created.');
      if (await hash(await entry.async('uint8array')) !== expected.get(entry.name)) {
        fail('Package verification failed for ' + entry.name + '.');
      }
    }
    return { archive, archiveName: 'Applicant_Package.zip', inputBytes, expandedBytes: expanded,
      outputBytes: archive.size, fileCount: expected.size, verified: true };
  }
  async function split(archive, name, targetMb, onProgress) {
    zipEngine();
    if (!(archive instanceof Blob) || !archive.size) fail('A ZIP archive is required.');
    if (!/^[a-z0-9][a-z0-9_.-]*\.zip$/i.test(name) || name.includes('..')) fail('Invalid archive filename.');
    const chunkSize = checkTarget(targetMb);
    if (archive.size <= chunkSize) return { single: true, downloads: [{ name, blob: archive }] };
    const count = Math.ceil(archive.size / chunkSize);
    if (count > MAX_PARTS) fail('This package needs too many parts. Choose a larger part size.');
    const wholeHash = await hash(archive);
    const entries = [];
    const downloads = [];
    for (let i = 0; i < count; i++) {
      const blob = archive.slice(i * chunkSize, Math.min((i + 1) * chunkSize, archive.size));
      const partName = name + '.' + String(i + 1).padStart(3, '0');
      if (typeof onProgress === 'function') onProgress('Checking part ' + (i + 1) + ' of ' + count + '...');
      entries.push({ name: partName, size: blob.size, sha256: await hash(blob) });
      downloads.push({ name: partName, blob });
    }
    const manifest = { format: FORMAT, version: 1, archiveName: name, archiveSize: archive.size,
      archiveSha256: wholeHash, parts: entries };
    const manifestName = name.replace(/\.zip$/i, '') + '.sfmanifest.json';
    downloads.unshift({ name: manifestName,
      blob: new Blob([JSON.stringify(manifest, null, 2)], { type: 'application/json' }) });
    return { single: false, manifest, downloads };
  }
  async function restore(files, onProgress) {
    const Zip = zipEngine();
    if (!Array.isArray(files) || !files.length || files.length > MAX_PARTS + 1) {
      fail('Select the package manifest and all numbered parts together.');
    }
    const manifests = files.filter(file => /\.sfmanifest\.json$/i.test(file.name));
    if (manifests.length !== 1 || manifests[0].size > MB) fail('Exactly one valid .sfmanifest.json file is required.');
    let manifest;
    try { manifest = JSON.parse(await manifests[0].text()); }
    catch (_) { fail('The package manifest is not valid JSON.'); }
    if (!manifest || manifest.format !== FORMAT || manifest.version !== 1 ||
        typeof manifest.archiveName !== 'string' ||
        !/^[a-z0-9][a-z0-9_.-]*\.zip$/i.test(manifest.archiveName) ||
        manifest.archiveName.includes('..') ||
        !Number.isSafeInteger(manifest.archiveSize) || manifest.archiveSize < 1 ||
        manifest.archiveSize > MAX_INPUT + 50 * MB ||
        !/^[0-9a-f]{64}$/.test(manifest.archiveSha256) ||
        !Array.isArray(manifest.parts) || manifest.parts.length < 2 || manifest.parts.length > MAX_PARTS ||
        files.length !== manifest.parts.length + 1) {
      fail('Invalid package manifest, incomplete selection or unsupported archive format.');
    }
    const available = new Map();
    for (const file of files) {
      if (file === manifests[0]) continue;
      if (available.has(file.name)) fail('A numbered part was selected more than once.');
      available.set(file.name, file);
    }
    let total = 0;
    const ordered = [];
    for (let i = 0; i < manifest.parts.length; i++) {
      const part = manifest.parts[i];
      const correctName = manifest.archiveName + '.' + String(i + 1).padStart(3, '0');
      if (!part || part.name !== correctName || !Number.isSafeInteger(part.size) ||
          part.size < 1 || part.size > 30 * MB || !/^[0-9a-f]{64}$/.test(part.sha256)) {
        fail('The manifest contains an invalid part.');
      }
      const file = available.get(part.name);
      if (!file) fail('Missing part ' + part.name + '. All parts are required.');
      if (file.size !== part.size) fail('Part size mismatch: ' + part.name + '.');
      if (typeof onProgress === 'function') onProgress('Verifying part ' + (i + 1) + ' of ' + manifest.parts.length + '...');
      if (await hash(file) !== part.sha256) fail('Damaged or mismatched part: ' + part.name + '.');
      ordered.push(file);
      total += file.size;
    }
    if (total !== manifest.archiveSize) fail('The combined part size does not match the manifest.');
    const archive = new Blob(ordered, { type: 'application/zip' });
    if (typeof onProgress === 'function') onProgress('Checking the reassembled ZIP...');
    if (await hash(archive) !== manifest.archiveSha256) fail('The reconstructed archive checksum does not match.');
    try { await Zip.loadAsync(archive, { checkCRC32: true }); }
    catch (_) { fail('The reconstructed ZIP failed its structural or CRC integrity check.'); }
    return { archive, archiveName: manifest.archiveName, parts: ordered.length,
      outputBytes: archive.size, verified: true };
  }
  root.SafwatApplicantPackageCore = Object.freeze({
    MB, MAX_INPUT, MAX_EXPANDED, MAX_FILES, FORMAT, sizeLabel, cleanPath, checkTarget, pack, split, restore
  });
})(window);
