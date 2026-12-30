// ── Offline IndexedDB Storage for MockOla ─────────────────────────────
// Stores test catalogs, downloaded exam packs (questions + cached images),
// local score history, and pending sync queues for offline play.

const DB_NAME = 'mockola_offline_db';
const DB_VERSION = 1;

const STORE_CATALOG_TESTS = 'catalog_tests';
const STORE_CATALOG_META = 'catalog_meta';
const STORE_DOWNLOADED_TESTS = 'downloaded_tests';
const STORE_LOCAL_RESULTS = 'local_results';
const STORE_PENDING_RESULTS = 'pending_results';
const STORE_PENDING_REPORTS = 'pending_error_reports';

let _dbPromise = null;

export function isIndexedDbAvailable() {
  return typeof indexedDB !== 'undefined';
}

export function buildTestKey(exam, subCategory, testId) {
  return `${String(exam || '').trim()}__${String(subCategory || 'default').trim()}__${String(testId || '').trim()}`;
}

export function buildCatalogTestKey(exam, subCategory, docId) {
  return `${String(exam || '').trim()}__${String(subCategory || 'default').trim()}__${String(docId || '').trim()}`;
}

function openOfflineDb() {
  if (!isIndexedDbAvailable()) {
    return Promise.reject(new Error('IndexedDB is not supported in this environment.'));
  }
  if (_dbPromise) return _dbPromise;

  _dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);

    req.onupgradeneeded = (event) => {
      const db = event.target.result;

      if (!db.objectStoreNames.contains(STORE_CATALOG_TESTS)) {
        const store = db.createObjectStore(STORE_CATALOG_TESTS, { keyPath: 'key' });
        store.createIndex('by_exam', 'exam', { unique: false });
        store.createIndex('by_exam_sub', ['exam', 'subCategory'], { unique: false });
      }

      if (!db.objectStoreNames.contains(STORE_CATALOG_META)) {
        db.createObjectStore(STORE_CATALOG_META, { keyPath: 'key' });
      }

      if (!db.objectStoreNames.contains(STORE_DOWNLOADED_TESTS)) {
        const dlStore = db.createObjectStore(STORE_DOWNLOADED_TESTS, { keyPath: 'key' });
        dlStore.createIndex('by_exam', 'exam', { unique: false });
      }

      if (!db.objectStoreNames.contains(STORE_LOCAL_RESULTS)) {
        db.createObjectStore(STORE_LOCAL_RESULTS, { keyPath: 'key' });
      }

      if (!db.objectStoreNames.contains(STORE_PENDING_RESULTS)) {
        db.createObjectStore(STORE_PENDING_RESULTS, { keyPath: 'key' });
      }

      if (!db.objectStoreNames.contains(STORE_PENDING_REPORTS)) {
        db.createObjectStore(STORE_PENDING_REPORTS, { keyPath: 'id', autoIncrement: true });
      }
    };

    req.onsuccess = () => resolve(req.result);
    req.onerror = () => {
      _dbPromise = null;
      reject(req.error || new Error('Failed to open IndexedDB'));
    };
  });

  return _dbPromise;
}

function runTx(storeNames, mode, executor) {
  return openOfflineDb().then((db) => new Promise((resolve, reject) => {
    const tx = db.transaction(storeNames, mode);
    let result;
    let settled = false;

    tx.oncomplete = () => {
      if (!settled) {
        settled = true;
        resolve(result);
      }
    };
    tx.onerror = () => {
      if (!settled) {
        settled = true;
        reject(tx.error || new Error('IndexedDB transaction failed'));
      }
    };
    tx.onabort = () => {
      if (!settled) {
        settled = true;
        reject(tx.error || new Error('IndexedDB transaction aborted'));
      }
    };

    try {
      result = executor(tx, (val) => { result = val; });
    } catch (err) {
      if (!settled) {
        settled = true;
        reject(err);
      }
    }
  }));
}

function reqToPromise(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

// ── Catalog Caching ───────────────────────────────────────────────────
export async function cacheCategoryCounts(countsMap) {
  if (!isIndexedDbAvailable() || !countsMap) return;
  try {
    await runTx([STORE_CATALOG_META], 'readwrite', (tx) => {
      tx.objectStore(STORE_CATALOG_META).put({
        key: 'category_counts',
        counts: countsMap,
        updatedAt: Date.now()
      });
    });
  } catch (err) {
    console.warn('Failed to cache category counts:', err);
  }
}

export async function getCachedCategoryCounts() {
  if (!isIndexedDbAvailable()) return null;
  try {
    const db = await openOfflineDb();
    const tx = db.transaction([STORE_CATALOG_META], 'readonly');
    const record = await reqToPromise(tx.objectStore(STORE_CATALOG_META).get('category_counts'));
    return record?.counts || null;
  } catch (err) {
    return null;
  }
}

function serializeFirestoreValue(val) {
  if (val == null) return val;
  if (typeof val === 'object') {
    if (typeof val.toMillis === 'function') {
      return { __tsMs: val.toMillis() };
    }
    if (typeof val.seconds === 'number' && typeof val.nanoseconds === 'number') {
      return { __tsMs: val.seconds * 1000 };
    }
    if (Array.isArray(val)) {
      return val.map(serializeFirestoreValue);
    }
    const out = {};
    for (const [k, v] of Object.entries(val)) {
      out[k] = serializeFirestoreValue(v);
    }
    return out;
  }
  return val;
}

export function hydrateSerializedValue(val) {
  if (val == null || typeof val !== 'object') return val;
  if (Object.prototype.hasOwnProperty.call(val, '__tsMs') && Object.keys(val).length === 1) {
    const ms = Number(val.__tsMs) || 0;
    return {
      seconds: Math.floor(ms / 1000),
      toMillis: () => ms,
      toDate: () => new Date(ms)
    };
  }
  if (Array.isArray(val)) return val.map(hydrateSerializedValue);
  const out = {};
  for (const [k, v] of Object.entries(val)) {
    out[k] = hydrateSerializedValue(v);
  }
  return out;
}

export async function cacheCatalogTests(exam, subCategory, docsList) {
  if (!isIndexedDbAvailable() || !Array.isArray(docsList) || docsList.length === 0) return;
  try {
    await runTx([STORE_CATALOG_TESTS], 'readwrite', (tx) => {
      const store = tx.objectStore(STORE_CATALOG_TESTS);
      const now = Date.now();
      docsList.forEach((item) => {
        const sub = item.data?.subCategory || subCategory || 'default';
        store.put({
          key: buildCatalogTestKey(exam, sub, item.id),
          docId: item.id,
          exam,
          subCategory: sub,
          queriedSubCategory: subCategory || sub,
          data: serializeFirestoreValue(item.data),
          cachedAt: now
        });
      });
    });
  } catch (err) {
    console.warn('Failed to cache catalog tests:', err);
  }
}

export async function getCachedCatalogTests(exam, subCategory) {
  if (!isIndexedDbAvailable()) return [];
  try {
    const db = await openOfflineDb();
    const tx = db.transaction([STORE_CATALOG_TESTS], 'readonly');
    const idx = tx.objectStore(STORE_CATALOG_TESTS).index('by_exam');
    const allForExam = await reqToPromise(idx.getAll(exam));
    const filtered = (allForExam || []).filter((r) => (
      r.subCategory === subCategory || r.queriedSubCategory === subCategory
    ));
    return filtered.map((r) => ({
      id: r.docId,
      data: () => hydrateSerializedValue(r.data)
    }));
  } catch (err) {
    return [];
  }
}

export async function getCachedCatalogTestsByExam(exam) {
  if (!isIndexedDbAvailable()) return [];
  try {
    const db = await openOfflineDb();
    const tx = db.transaction([STORE_CATALOG_TESTS], 'readonly');
    const idx = tx.objectStore(STORE_CATALOG_TESTS).index('by_exam');
    const rows = await reqToPromise(idx.getAll(exam));
    return (rows || []).map((r) => ({
      id: r.docId,
      data: () => hydrateSerializedValue(r.data)
    }));
  } catch (err) {
    return [];
  }
}

// ── Media Caching for Offline Question Images ─────────────────────────
const MEDIA_FIELDS = [
  'imageUrl',
  'a_imageUrl', 'b_imageUrl', 'c_imageUrl', 'd_imageUrl', 'e_imageUrl',
  'expUrl', 'explanationImageUrl', 'explanation_imageUrl',
  'expUrl_en', 'explanationImageUrl_en', 'explanation_imageUrl_en',
  'expUrl_hi', 'explanationImageUrl_hi', 'explanation_imageUrl_hi',
  'expUrl_as', 'explanationImageUrl_as', 'explanation_imageUrl_as',
  'expUrl_bn', 'explanationImageUrl_bn', 'explanation_imageUrl_bn',
  'expUrl_brx', 'explanationImageUrl_brx', 'explanation_imageUrl_brx'
];

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error || new Error('FileReader error'));
    reader.readAsDataURL(blob);
  });
}

export async function downloadMediaMapForQuestions(rawQuestions, resolveMediaUrlFn) {
  const urlSet = new Set();
  for (const q of rawQuestions) {
    const d = q.data || {};
    for (const field of MEDIA_FIELDS) {
      if (d[field]) {
        const resolved = resolveMediaUrlFn(d[field]);
        if (resolved && /^https?:\/\//i.test(resolved)) {
          urlSet.add(resolved);
        }
      }
    }
  }

  const urls = Array.from(urlSet);
  const mediaCache = {};
  if (urls.length === 0) return mediaCache;

  const CONCURRENCY = 4;
  let cursor = 0;

  async function worker() {
    while (cursor < urls.length) {
      const idx = cursor++;
      const url = urls[idx];
      try {
        const resp = await fetch(url, { mode: 'cors', cache: 'force-cache' });
        if (!resp.ok) continue;
        const blob = await resp.blob();
        // Skip oversized > 2.5MB blobs to keep IndexedDB fast
        if (blob.size > 2.5 * 1024 * 1024) continue;
        const dataUrl = await blobToDataUrl(blob);
        if (dataUrl.startsWith('data:')) {
          mediaCache[url] = dataUrl;
        }
      } catch (err) {
        // Non-fatal: question still saves offline without that image
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, urls.length) }, () => worker()));
  return mediaCache;
}

export function applyCachedMediaToQuestionData(rawData, mediaCache, resolveMediaUrlFn) {
  if (!rawData || !mediaCache || Object.keys(mediaCache).length === 0) return rawData;
  const patched = { ...rawData };
  for (const field of MEDIA_FIELDS) {
    if (patched[field]) {
      const resolved = resolveMediaUrlFn(patched[field]);
      if (resolved && mediaCache[resolved]) {
        patched[field] = mediaCache[resolved];
      }
    }
  }
  return patched;
}

// ── Downloaded Test Packs ─────────────────────────────────────────────
export async function saveDownloadedTest({
  exam,
  subCategory,
  testId,
  testName,
  testMeta,
  rawQuestions,
  mediaCache = {}
}) {
  const key = buildTestKey(exam, subCategory, testId);
  const serializedQuestions = (rawQuestions || []).map((q) => ({
    id: q.id,
    data: serializeFirestoreValue(q.data)
  }));
  const serializedMeta = serializeFirestoreValue(testMeta || {});

  const payload = {
    key,
    exam: String(exam || ''),
    subCategory: String(subCategory || 'default'),
    testId: String(testId || ''),
    testName: String(testName || testMeta?.testName || testId || 'Practice Test'),
    testMeta: serializedMeta,
    questionCount: serializedQuestions.length,
    questions: serializedQuestions,
    mediaCache,
    downloadedAt: Date.now()
  };

  // Approximate storage size for display
  try {
    payload.sizeBytes = new Blob([JSON.stringify(payload)]).size;
  } catch (e) {
    payload.sizeBytes = JSON.stringify(payload).length;
  }

  await runTx([STORE_DOWNLOADED_TESTS], 'readwrite', (tx) => {
    tx.objectStore(STORE_DOWNLOADED_TESTS).put(payload);
  });

  return payload;
}

export async function getDownloadedTest(exam, subCategory, testId) {
  if (!isIndexedDbAvailable()) return null;
  try {
    const db = await openOfflineDb();
    const tx = db.transaction([STORE_DOWNLOADED_TESTS], 'readonly');
    const store = tx.objectStore(STORE_DOWNLOADED_TESTS);

    let record = await reqToPromise(store.get(buildTestKey(exam, subCategory, testId)));
    if (!record && testId) {
      // Fallback scan by exam + testId in case subCategory differed (e.g., post keyword filter)
      const byExam = await reqToPromise(store.index('by_exam').getAll(String(exam || '')));
      record = (byExam || []).find((r) => r.testId === String(testId)) || null;
    }
    return record || null;
  } catch (err) {
    return null;
  }
}

export async function listDownloadedTests() {
  if (!isIndexedDbAvailable()) return [];
  try {
    const db = await openOfflineDb();
    const tx = db.transaction([STORE_DOWNLOADED_TESTS], 'readonly');
    const all = await reqToPromise(tx.objectStore(STORE_DOWNLOADED_TESTS).getAll());
    return (all || []).sort((a, b) => (b.downloadedAt || 0) - (a.downloadedAt || 0));
  } catch (err) {
    return [];
  }
}

export async function deleteDownloadedTest(exam, subCategory, testId) {
  if (!isIndexedDbAvailable()) return;
  const key = buildTestKey(exam, subCategory, testId);
  await runTx([STORE_DOWNLOADED_TESTS], 'readwrite', (tx) => {
    tx.objectStore(STORE_DOWNLOADED_TESTS).delete(key);
  });
}

export async function deleteDownloadedTestByKey(key) {
  if (!isIndexedDbAvailable() || !key) return;
  await runTx([STORE_DOWNLOADED_TESTS], 'readwrite', (tx) => {
    tx.objectStore(STORE_DOWNLOADED_TESTS).delete(key);
  });
}

export async function clearAllDownloadedTests() {
  if (!isIndexedDbAvailable()) return;
  await runTx([STORE_DOWNLOADED_TESTS], 'readwrite', (tx) => {
    tx.objectStore(STORE_DOWNLOADED_TESTS).clear();
  });
}

// ── Local Results & Pending Sync Queue ────────────────────────────────
export async function saveLocalResult(key, resultData) {
  if (!isIndexedDbAvailable() || !key) return;
  try {
    await runTx([STORE_LOCAL_RESULTS], 'readwrite', (tx) => {
      tx.objectStore(STORE_LOCAL_RESULTS).put({
        key,
        ...resultData,
        savedLocallyAt: Date.now()
      });
    });
  } catch (err) {
    console.warn('Failed to save local result:', err);
  }
}

export async function getLocalResult(key) {
  if (!isIndexedDbAvailable() || !key) return null;
  try {
    const db = await openOfflineDb();
    const tx = db.transaction([STORE_LOCAL_RESULTS], 'readonly');
    return (await reqToPromise(tx.objectStore(STORE_LOCAL_RESULTS).get(key))) || null;
  } catch (err) {
    return null;
  }
}

export async function listLocalResults(userId = null) {
  if (!isIndexedDbAvailable()) return [];
  try {
    const db = await openOfflineDb();
    const tx = db.transaction([STORE_LOCAL_RESULTS], 'readonly');
    const all = await reqToPromise(tx.objectStore(STORE_LOCAL_RESULTS).getAll());
    const list = all || [];
    const filtered = userId
      ? list.filter((r) => !r.userId || r.userId === userId || r.userId === 'offline_guest')
      : list;
    return filtered.sort((a, b) => (b.submittedAtMs || b.savedLocallyAt || 0) - (a.submittedAtMs || a.savedLocallyAt || 0));
  } catch (err) {
    return [];
  }
}

export async function queuePendingResult(key, resultData) {
  if (!isIndexedDbAvailable() || !key) return;
  await runTx([STORE_PENDING_RESULTS], 'readwrite', (tx) => {
    tx.objectStore(STORE_PENDING_RESULTS).put({
      key,
      resultData,
      queuedAt: Date.now()
    });
  });
}

export async function listPendingResults() {
  if (!isIndexedDbAvailable()) return [];
  try {
    const db = await openOfflineDb();
    const tx = db.transaction([STORE_PENDING_RESULTS], 'readonly');
    return (await reqToPromise(tx.objectStore(STORE_PENDING_RESULTS).getAll())) || [];
  } catch (err) {
    return [];
  }
}

export async function removePendingResult(key) {
  if (!isIndexedDbAvailable() || !key) return;
  await runTx([STORE_PENDING_RESULTS], 'readwrite', (tx) => {
    tx.objectStore(STORE_PENDING_RESULTS).delete(key);
  });
}

// ── Pending Error Reports ─────────────────────────────────────────────
export async function queuePendingErrorReport(reportData) {
  if (!isIndexedDbAvailable()) return;
  await runTx([STORE_PENDING_REPORTS], 'readwrite', (tx) => {
    tx.objectStore(STORE_PENDING_REPORTS).add({
      ...reportData,
      queuedAt: Date.now()
    });
  });
}

export async function listPendingErrorReports() {
  if (!isIndexedDbAvailable()) return [];
  try {
    const db = await openOfflineDb();
    const tx = db.transaction([STORE_PENDING_REPORTS], 'readonly');
    return (await reqToPromise(tx.objectStore(STORE_PENDING_REPORTS).getAll())) || [];
  } catch (err) {
    return [];
  }
}

export async function removePendingErrorReport(id) {
  if (!isIndexedDbAvailable() || id == null) return;
  await runTx([STORE_PENDING_REPORTS], 'readwrite', (tx) => {
    tx.objectStore(STORE_PENDING_REPORTS).delete(id);
  });
}

export async function getOfflineStorageSummary() {
  const [downloaded, pendingResults, pendingReports] = await Promise.all([
    listDownloadedTests(),
    listPendingResults(),
    listPendingErrorReports()
  ]);
  const totalBytes = downloaded.reduce((sum, item) => sum + (Number(item.sizeBytes) || 0), 0);
  return {
    downloadedCount: downloaded.length,
    totalBytes,
    pendingResultsCount: pendingResults.length,
    pendingReportsCount: pendingReports.length
  };
}
