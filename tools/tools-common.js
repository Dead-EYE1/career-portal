(function (global) {
  'use strict';

  const isLocal =
    location.hostname === 'localhost' ||
    location.hostname === '127.0.0.1' ||
    location.protocol === 'file:';
  const isCapacitorDist = Boolean(global.__MOCKOLA_APP_BASE__);

  const TOOL_ROUTE_FILES = {
    '/student-tools': 'student-tools.html',
    '/tools': 'student-tools.html',
    '/age-calculator': 'age-calculator.html',
    '/cutoff-predictor': 'cutoff-predictor.html',
    '/current-affairs': 'current-affairs.html',
    '/bg-remover': 'bg-remover.html',
    '/background-remover': 'bg-remover.html',
    '/image-to-pdf': 'image-to-pdf.html',
    '/pdf-to-image': 'pdf-to-image.html',
    '/compressor': 'compressor.html',
    '/image-compressor': 'compressor.html',
    '/pdf-compressor': 'compressor.html',
    '/ssc-bmi-calculator': 'bmi-calculator.html',
    '/bmi-calculator': 'bmi-calculator.html'
  };

  function getMockHref(query) {
    const base = global.__MOCKOLA_APP_BASE__ || (isLocal ? '/mock-test/mocktest.html' : '/mockola');
    return query ? `${base}?${query}` : base;
  }

  function rewriteNavigationLinks() {
    document.querySelectorAll('[data-mockola-link]').forEach((a) => {
      a.href = getMockHref('');
    });
    document.querySelectorAll('[data-mockola-query]').forEach((a) => {
      a.href = getMockHref(a.getAttribute('data-mockola-query'));
    });

    if (!isLocal && !isCapacitorDist) return;

    document.querySelectorAll('a[href]').forEach((a) => {
      const raw = a.getAttribute('href') || '';
      if (!raw.startsWith('/')) return;
      const pathOnly = raw.split(/[?#]/)[0].replace(/\/+$/, '') || '/';
      const suffix = raw.slice(raw.split(/[?#]/)[0].length);

      if (TOOL_ROUTE_FILES[pathOnly]) {
        const prefix = isCapacitorDist ? './' : '/tools/';
        a.href = prefix + TOOL_ROUTE_FILES[pathOnly] + suffix;
        return;
      }
      if (pathOnly === '/privacy-policy') {
        a.href = isCapacitorDist ? 'https://www.newjobupdates.in/privacy-policy' : '/privacy-policy.html';
        return;
      }
      if (pathOnly === '/' && isCapacitorDist) {
        a.href = global.__MOCKOLA_APP_BASE__;
      }
    });
  }

  function formatBytes(bytes) {
    if (!Number.isFinite(bytes) || bytes < 1024) return `${Math.max(0, Math.round(bytes || 0))} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  function loadImageFromFile(fileOrBlob) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(fileOrBlob);
      const img = new Image();
      img.onload = () => {
        URL.revokeObjectURL(url);
        resolve(img);
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error('Could not decode image file.'));
      };
      img.src = url;
    });
  }

  function canvasToBlob(canvas, type = 'image/jpeg', quality = 0.85) {
    return new Promise((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Canvas encoding failed.'));
      }, type, quality);
    });
  }

  function renderToJpegCanvas(source, targetW, targetH, bgColor = '#ffffff') {
    const w = Math.max(1, Math.round(targetW));
    const h = Math.max(1, Math.round(targetH));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (bgColor) {
      ctx.fillStyle = bgColor;
      ctx.fillRect(0, 0, w, h);
    }
    ctx.drawImage(source, 0, 0, w, h);
    return canvas;
  }

  // Standards-compliant pure-JS JPEG -> multi-page %PDF-1.4 binary builder (works 100% offline)
  function buildPdfFromJpegs(pages) {
    // pages: Array<{ bytes: Uint8Array, pxW: number, pxH: number, pageSize?: 'a4'|'letter'|'fit', orientation?: 'auto'|'portrait'|'landscape', marginPt?: number }>
    if (!Array.isArray(pages) || pages.length === 0) {
      throw new Error('No pages provided for PDF.');
    }

    const enc = new TextEncoder();
    const chunks = [];
    const offsets = [];
    let byteLen = 0;

    function pushBytes(u8) {
      chunks.push(u8);
      byteLen += u8.length;
    }

    function pushStr(str) {
      pushBytes(enc.encode(str));
    }

    pushBytes(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0x0a, 0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));

    const pageIds = [];
    pages.forEach((_, idx) => pageIds.push(`${3 + idx * 3} 0 R`));

    // Obj 1: Catalog
    offsets[1] = byteLen;
    pushStr('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

    // Obj 2: Pages
    offsets[2] = byteLen;
    pushStr(`2 0 obj\n<< /Type /Pages /Kids [ ${pageIds.join(' ')} ] /Count ${pages.length} >>\nendobj\n`);

    pages.forEach((p, idx) => {
      const pageObjId = 3 + idx * 3;
      const contentObjId = 4 + idx * 3;
      const imgObjId = 5 + idx * 3;
      const margin = Number.isFinite(p.marginPt) ? p.marginPt : 28.35; // default 10mm

      let pw = 595.28;
      let ph = 841.89;
      if (p.pageSize === 'letter') {
        pw = 612;
        ph = 792;
      } else if (p.pageSize === 'fit') {
        const scale = p.pxW > 1200 || p.pxH > 1200 ? Math.min(842 / p.pxW, 842 / p.pxH) : 1;
        pw = Math.max(72, p.pxW * scale);
        ph = Math.max(72, p.pxH * scale);
      }

      if (p.pageSize !== 'fit') {
        const wantLandscape =
          p.orientation === 'landscape' ||
          (p.orientation !== 'portrait' && p.pxW > p.pxH);
        if (wantLandscape && ph > pw) {
          const tmp = pw;
          pw = ph;
          ph = tmp;
        }
      }

      const effectiveMargin = p.pageSize === 'fit' ? 0 : Math.min(margin, Math.min(pw, ph) * 0.2);
      const availW = Math.max(10, pw - effectiveMargin * 2);
      const availH = Math.max(10, ph - effectiveMargin * 2);
      const ratio = Math.min(availW / p.pxW, availH / p.pxH);
      const drawW = p.pxW * ratio;
      const drawH = p.pxH * ratio;
      const drawX = (pw - drawW) / 2;
      const drawY = (ph - drawH) / 2;

      const streamText = `q\n${drawW.toFixed(2)} 0 0 ${drawH.toFixed(2)} ${drawX.toFixed(2)} ${drawY.toFixed(2)} cm\n/Im${idx} Do\nQ\n`;
      const streamBytes = enc.encode(streamText);

      // Page object
      offsets[pageObjId] = byteLen;
      pushStr(
        `${pageObjId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pw.toFixed(2)} ${ph.toFixed(2)}] ` +
        `/Resources << /XObject << /Im${idx} ${imgObjId} 0 R >> >> /Contents ${contentObjId} 0 R >>\nendobj\n`
      );

      // Content stream
      offsets[contentObjId] = byteLen;
      pushStr(`${contentObjId} 0 obj\n<< /Length ${streamBytes.length} >>\nstream\n`);
      pushBytes(streamBytes);
      pushStr('\nendstream\nendobj\n');

      // Image XObject
      offsets[imgObjId] = byteLen;
      pushStr(
        `${imgObjId} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${p.pxW} /Height ${p.pxH} ` +
        `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.bytes.length} >>\nstream\n`
      );
      pushBytes(p.bytes);
      pushStr('\nendstream\nendobj\n');
    });

    const totalObjs = 2 + pages.length * 3;
    const xrefOffset = byteLen;
    pushStr(`xref\n0 ${totalObjs + 1}\n`);
    pushStr('0000000000 65535 f \n');
    for (let id = 1; id <= totalObjs; id++) {
      pushStr(`${String(offsets[id]).padStart(10, '0')} 00000 n \n`);
    }
    pushStr(`trailer\n<< /Size ${totalObjs + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`);

    return new Blob(chunks, { type: 'application/pdf' });
  }

  // Pure-JS Stored ZIP builder (CRC32 + local/central headers) for Batch Downloads
  const CRC_TABLE = (() => {
    const table = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      let c = i;
      for (let k = 0; k < 8; k++) {
        c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
      }
      table[i] = c >>> 0;
    }
    return table;
  })();

  function crc32(bytes) {
    let crc = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) {
      crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
    }
    return (crc ^ 0xffffffff) >>> 0;
  }

  function buildZipFromFiles(files) {
    // files: Array<{ name: string, bytes: Uint8Array }>
    const enc = new TextEncoder();
    const localParts = [];
    const centralParts = [];
    let offset = 0;

    files.forEach((f) => {
      const nameBytes = enc.encode(f.name);
      const data = f.bytes;
      const crc = crc32(data);

      const local = new Uint8Array(30 + nameBytes.length);
      const lv = new DataView(local.buffer);
      lv.setUint32(0, 0x04034b50, true);
      lv.setUint16(4, 20, true);
      lv.setUint16(6, 0x0800, true); // UTF-8 filename flag
      lv.setUint16(8, 0, true); // stored
      lv.setUint32(14, crc, true);
      lv.setUint32(18, data.length, true);
      lv.setUint32(22, data.length, true);
      lv.setUint16(26, nameBytes.length, true);
      local.set(nameBytes, 30);

      localParts.push(local, data);

      const central = new Uint8Array(46 + nameBytes.length);
      const cv = new DataView(central.buffer);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true);
      cv.setUint16(6, 20, true);
      cv.setUint16(8, 0x0800, true);
      cv.setUint16(10, 0, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, data.length, true);
      cv.setUint32(24, data.length, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint32(42, offset, true);
      central.set(nameBytes, 46);

      centralParts.push(central);
      offset += local.length + data.length;
    });

    const centralSize = centralParts.reduce((s, p) => s + p.length, 0);
    const eocd = new Uint8Array(22);
    const ev = new DataView(eocd.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(8, files.length, true);
    ev.setUint16(10, files.length, true);
    ev.setUint32(12, centralSize, true);
    ev.setUint32(16, offset, true);

    return new Blob([...localParts, ...centralParts, eocd], { type: 'application/zip' });
  }

  async function loadPdfJs() {
    if (global.__njPdfJsLib) return global.__njPdfJsLib;
    const sources = [
      {
        lib: 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.8.69/build/pdf.min.mjs',
        worker: 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.8.69/build/pdf.worker.min.mjs'
      },
      {
        lib: 'https://unpkg.com/pdfjs-dist@4.8.69/build/pdf.min.mjs',
        worker: 'https://unpkg.com/pdfjs-dist@4.8.69/build/pdf.worker.min.mjs'
      }
    ];

    let lastErr;
    for (const src of sources) {
      try {
        const pdfjs = await import(src.lib);
        try {
          const workerCode = await fetch(src.worker).then((r) => {
            if (!r.ok) throw new Error('Worker fetch failed');
            return r.text();
          });
          pdfjs.GlobalWorkerOptions.workerSrc = URL.createObjectURL(
            new Blob([workerCode], { type: 'application/javascript' })
          );
        } catch (_) {
          pdfjs.GlobalWorkerOptions.workerSrc = src.worker;
        }
        global.__njPdfJsLib = pdfjs;
        return pdfjs;
      } catch (err) {
        lastErr = err;
      }
    }
    throw lastErr || new Error('Unable to load PDF reader engine. Check internet connection.');
  }

  global.NJTools = {
    isLocal,
    isCapacitorDist,
    getMockHref,
    rewriteNavigationLinks,
    formatBytes,
    downloadBlob,
    loadImageFromFile,
    canvasToBlob,
    renderToJpegCanvas,
    buildPdfFromJpegs,
    buildZipFromFiles,
    loadPdfJs
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', rewriteNavigationLinks);
  } else {
    rewriteNavigationLinks();
  }
})(window);
