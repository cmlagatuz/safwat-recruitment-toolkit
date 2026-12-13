/* Local PDF operations. Never upload files or rasterize page content.
   PDF-LIB is loaded by index.html before this classic script. */
(function (root) {
  'use strict';
  const MB = 1000000;
  const MM_TO_PT = 72 / 25.4;
  const SIZES_MM = Object.freeze({
    A3: [297, 420], A4: [210, 297], A5: [148, 210], A6: [105, 148],
    B5: [176, 250], Letter: [215.9, 279.4], Legal: [215.9, 355.6],
    Tabloid: [279.4, 431.8], Executive: [184.15, 266.7]
  });
  const MAX_BYTES = 100 * MB;

  function sizeLabel(bytes) { return (bytes / MB).toFixed(2) + ' MB'; }
  function asBytes(value) {
    if (value instanceof Uint8Array) return value;
    if (value instanceof ArrayBuffer) return new Uint8Array(value);
    throw Error('Select a PDF file.');
  }
  function checkFile(bytes) {
    if (bytes.length < 8 || String.fromCharCode(...bytes.slice(0, 5)) !== '%PDF-') {
      throw Error('The selected file is not a valid PDF.');
    }
    if (bytes.length > MAX_BYTES) throw Error('The PDF exceeds the 100 MB browser-processing limit.');
    // Do not rewrite signed files, XFA forms or interactive forms. Re-saving
    // these can invalidate signatures or modify functionality even when
    // every pixel of the page looks identical.
    const data = new TextDecoder('latin1').decode(bytes);
    if (/\/ByteRange\s*\[|\/FT\s*\/Sig\b|\/Type\s*\/Sig\b/.test(data)) {
      throw Error('Digitally signed PDFs cannot be safely rewritten. Use the original PDF.');
    }
    if (/\/AcroForm\b|\/XFA\b/.test(data)) {
      throw Error('Interactive PDF forms cannot be safely rewritten by this utility. Use a PDF form editor.');
    }
    if (/\/EmbeddedFiles\b|\/Collection\b/.test(data)) {
      throw Error('PDFs containing attachments or portfolios are not supported because these must remain intact.');
    }
    return bytes;
  }
  async function load(bytes) {
    if (!root.PDFLib || !root.PDFLib.PDFDocument) throw Error('PDF engine is unavailable. Reload the page and try again.');
    try {
      const doc = await root.PDFLib.PDFDocument.load(checkFile(asBytes(bytes)), { updateMetadata: false });
      if (doc.getPageCount() < 1) throw Error('No pages were found.');
      return doc;
    } catch (error) {
      if (/signed|forms|attachments|portfolios|100 MB|not a valid/i.test(error.message)) throw error;
      throw Error('Unable to open this PDF. It may be encrypted, corrupted or unsupported.');
    }
  }
  function geometry(doc) {
    return doc.getPages().map(page => {
      const box = page.getCropBox(), rotation = ((page.getRotation().angle % 360) + 360) % 360;
      return { width: box.width, height: box.height, rotation };
    });
  }
  async function optimize(input, targetMb) {
    const original = checkFile(asBytes(input));
    const doc = await load(original);
    const before = geometry(doc);
    if (targetMb != null && (!Number.isFinite(targetMb) || targetMb <= 0 || targetMb > 100)) {
      throw Error('Target size must be between 0.01 and 100 MB.');
    }
    // Object stream packing is lossless: no page is rasterized, recompressed
    // as JPEG, resampled or downscaled. If this representation is no smaller,
    // keep the exact original bytes rather than claiming a false saving.
    const proposed = await doc.save({ useObjectStreams: true, objectsPerTick: 60, updateFieldAppearances: false });
    const result = proposed.length < original.length ? proposed : original;
    const verified = await load(result);
    const after = geometry(verified);
    if (JSON.stringify(before) !== JSON.stringify(after)) throw Error('PDF verification failed. No output was generated.');
    const size = result.length;
    return {
      bytes: result, originalBytes: original.length, outputBytes: size,
      pageCount: before.length, reduced: size < original.length,
      targetMb: targetMb == null ? null : targetMb,
      targetMet: targetMb == null ? null : size <= targetMb * MB,
      originalReturned: result === original
    };
  }
  function resolvePaper(options, landscape) {
    const preset = options.preset || 'A4';
    const unit = options.unit || 'mm';
    let dimensions = SIZES_MM[preset];
    if (preset === 'Custom') {
      const w = Number(options.width), h = Number(options.height);
      const multiplier = { mm: 1, cm: 10, in: 25.4 }[unit];
      if (!multiplier || !Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) {
        throw Error('Enter a positive custom width and height.');
      }
      dimensions = [w * multiplier, h * multiplier];
    }
    if (!dimensions) throw Error('Choose a supported paper size.');
    let [width, height] = dimensions;
    const orientation = options.orientation || 'auto';
    const wide = orientation === 'landscape' || (orientation === 'auto' && landscape);
    if (!['auto', 'portrait', 'landscape'].includes(orientation)) throw Error('Choose a valid page orientation.');
    if (wide && height > width) [width, height] = [height, width];
    if (!wide && width > height) [width, height] = [height, width];
    if (width < 10 || height < 10 || width > 5080 || height > 5080) {
      throw Error('Paper width and height must be between 10 and 5080 mm.');
    }
    return { width: width * MM_TO_PT, height: height * MM_TO_PT };
  }
  function translateAnnotations(doc, page, dx, dy) {
    const L = root.PDFLib, annots = page.node.Annots();
    if (!annots) return;
    const movePairs = (arr, pairs) => {
      if (!(arr instanceof L.PDFArray)) return;
      for (let i = 0; i + 1 < arr.size(); i += 2) {
        const x = arr.lookup(i, L.PDFNumber), y = arr.lookup(i + 1, L.PDFNumber);
        if (x && y) {
          arr.set(i, L.PDFNumber.of(x.asNumber() + dx));
          arr.set(i + 1, L.PDFNumber.of(y.asNumber() + dy));
        }
      }
    };
    for (let i = 0; i < annots.size(); i++) {
      const annot = doc.context.lookup(annots.get(i));
      if (!(annot instanceof L.PDFDict)) continue;
      movePairs(annot.lookup(L.PDFName.of('Rect')), true);
      movePairs(annot.lookup(L.PDFName.of('QuadPoints')), true);
      // Do not alter annotation appearance streams or embedded media.
    }
  }
  async function resize(input, options) {
    const doc = await load(input);
    const pages = doc.getPages();
    const results = [];
    for (const page of pages) {
      const box = page.getCropBox();
      if (!(box.width > 0 && box.height > 0)) throw Error('A PDF page has invalid dimensions.');
      const rotation = ((page.getRotation().angle % 360) + 360) % 360;
      const rotated = rotation === 90 || rotation === 270;
      const sourceLandscape = rotated ? box.height > box.width : box.width > box.height;
      const visible = resolvePaper(options, sourceLandscape);
      const targetWidth = rotated ? visible.height : visible.width;
      const targetHeight = rotated ? visible.width : visible.height;
      const scale = Math.min(targetWidth / box.width, targetHeight / box.height);
      const dx = (targetWidth - box.width * scale) / 2 - box.x * scale;
      const dy = (targetHeight - box.height * scale) / 2 - box.y * scale;
      page.scaleContent(scale, scale);
      page.scaleAnnotations(scale, scale);
      page.translateContent(dx, dy);
      translateAnnotations(doc, page, dx, dy);
      page.setMediaBox(0, 0, targetWidth, targetHeight);
      page.setCropBox(0, 0, targetWidth, targetHeight);
      page.setBleedBox(0, 0, targetWidth, targetHeight);
      page.setTrimBox(0, 0, targetWidth, targetHeight);
      page.setArtBox(0, 0, targetWidth, targetHeight);
      results.push({ width: visible.width, height: visible.height, scale });
    }
    const bytes = await doc.save({ useObjectStreams: true, objectsPerTick: 60 });
    const verified = await load(bytes);
    if (verified.getPageCount() !== pages.length) throw Error('Page count verification failed.');
    verified.getPages().forEach((page, i) => {
      const rotated = Math.abs(page.getRotation().angle) % 180 === 90;
      const width = rotated ? page.getHeight() : page.getWidth();
      const height = rotated ? page.getWidth() : page.getHeight();
      if (Math.abs(width - results[i].width) > 0.2 || Math.abs(height - results[i].height) > 0.2) {
        throw Error('Resized page dimensions could not be verified.');
      }
    });
    return { bytes, pageCount: pages.length, originalBytes: asBytes(input).length, outputBytes: bytes.length, pages: results };
  }
  root.SafwatPdfCore = Object.freeze({ MB, MAX_BYTES, SIZES_MM, sizeLabel, resolvePaper, optimize, resize });
})(window);
