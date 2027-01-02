const fs = require('node:fs');
const path = require('node:path');

const PROJECT_ID = 'newjobupdates-c234a';
const BASE_URL = 'https://www.newjobupdates.in';

function xmlEscape(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function formatDate(raw, fallback = '2026-12-31') {
  const s = String(raw || '').trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const ts = Date.parse(s);
  if (Number.isFinite(ts)) return new Date(ts).toISOString().slice(0, 10);
  return fallback;
}

function listExamLandingSlugs() {
  const dir = path.join(process.cwd(), 'mock-test', 'exams');
  try {
    return fs.readdirSync(dir)
      .filter(f => f.endsWith('.html'))
      .map(f => f.replace(/\.html$/, ''))
      .sort();
  } catch (_) {
    return ['assam-police', 'adre', 'ssc-gd', 'ssc-cgl', 'rrb-ntpc', 'banking', 'apsc-cce'];
  }
}

function readFallbackResultAdmit() {
  try {
    const raw = fs.readFileSync(path.join(process.cwd(), 'data', 'result-admit.json'), 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed.items) ? parsed.items : [];
  } catch (_) {
    return [];
  }
}

async function fetchCollectionDocs(collectionName, timeoutMs = 2600) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const docs = [];
  let pageToken = '';

  try {
    for (let page = 0; page < 4; page++) {
      const tokenParam = pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : '';
      const url = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents/${encodeURIComponent(collectionName)}?pageSize=300${tokenParam}`;
      const resp = await fetch(url, { signal: controller.signal });
      if (!resp.ok) break;
      const json = await resp.json();
      if (Array.isArray(json.documents)) {
        docs.push(...json.documents);
      }
      if (!json.nextPageToken) break;
      pageToken = json.nextPageToken;
    }
  } catch (_) {
    // Gracefully fall back to static/fallback URLs if Firestore times out
  } finally {
    clearTimeout(timer);
  }
  return docs;
}

function getFieldStr(doc, key) {
  const f = doc && doc.fields && doc.fields[key];
  if (!f) return '';
  return f.stringValue || f.timestampValue || '';
}

module.exports = async function handler(req, res) {
  const today = new Date().toISOString().slice(0, 10);
  const urlMap = new Map();

  const addUrl = (loc, lastmod, changefreq, priority) => {
    if (!loc) return;
    if (!urlMap.has(loc)) {
      urlMap.set(loc, {
        loc,
        lastmod: formatDate(lastmod, today),
        changefreq: changefreq || 'weekly',
        priority: priority || '0.7'
      });
    }
  };

  // Core portal & tool URLs
  addUrl(`${BASE_URL}/`, today, 'daily', '1.0');
  addUrl(`${BASE_URL}/mockola`, today, 'daily', '0.95');
  addUrl(`${BASE_URL}/student-tools`, today, 'weekly', '0.9');
  addUrl(`${BASE_URL}/bg-remover`, today, 'monthly', '0.85');
  addUrl(`${BASE_URL}/image-to-pdf`, today, 'monthly', '0.85');
  addUrl(`${BASE_URL}/pdf-to-image`, today, 'monthly', '0.85');
  addUrl(`${BASE_URL}/compressor`, today, 'monthly', '0.85');
  addUrl(`${BASE_URL}/ssc-bmi-calculator`, today, 'monthly', '0.85');
  addUrl(`${BASE_URL}/current-affairs`, today, 'weekly', '0.9');
  addUrl(`${BASE_URL}/age-calculator`, '2026-12-31', 'monthly', '0.85');
  addUrl(`${BASE_URL}/cutoff-predictor`, '2026-12-31', 'monthly', '0.85');
  addUrl(`${BASE_URL}/privacy-policy`, '2026-12-31', 'yearly', '0.5');
  addUrl(`${BASE_URL}/about`, '2026-12-31', 'monthly', '0.7');

  // Programmatic exam & PYQ landing pages
  for (const slug of listExamLandingSlugs()) {
    addUrl(`${BASE_URL}/mockola/${slug}`, '2026-12-31', 'weekly', '0.85');
  }

  // Live Firestore job_notifications + result_admit (in parallel)
  const [jobDocs, resDocs] = await Promise.all([
    fetchCollectionDocs('job_notifications'),
    fetchCollectionDocs('result_admit')
  ]);

  for (const doc of jobDocs) {
    const rawId = doc.name ? doc.name.split('/').pop() : '';
    if (!rawId) continue;
    const uid = rawId.startsWith('job-') ? rawId : `job-${rawId}`;
    const lastMod = getFieldStr(doc, 'postDate') || getFieldStr(doc, 'date') || doc.updateTime || today;
    addUrl(`${BASE_URL}/post/${uid}`, lastMod, 'daily', '0.8');
  }

  for (const doc of resDocs) {
    const rawId = doc.name ? doc.name.split('/').pop() : '';
    if (!rawId) continue;
    const cleanId = rawId.replace(/^res-/, '');
    const lastMod = getFieldStr(doc, 'date') || doc.updateTime || today;
    addUrl(`${BASE_URL}/post/res-${cleanId}`, lastMod, 'weekly', '0.8');
  }

  // Static result/admit fallback items (ensures archive/fallback items stay indexed even offline)
  for (const item of readFallbackResultAdmit()) {
    if (!item || !item.id) continue;
    const cleanId = String(item.id).replace(/^res-/, '');
    addUrl(`${BASE_URL}/post/res-${cleanId}`, item.date || '2026-12-31', 'weekly', '0.75');
  }

  const lines = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'
  ];
  for (const entry of urlMap.values()) {
    lines.push('  <url>');
    lines.push(`    <loc>${xmlEscape(entry.loc)}</loc>`);
    lines.push(`    <lastmod>${xmlEscape(entry.lastmod)}</lastmod>`);
    lines.push(`    <changefreq>${xmlEscape(entry.changefreq)}</changefreq>`);
    lines.push(`    <priority>${xmlEscape(entry.priority)}</priority>`);
    lines.push('  </url>');
  }
  lines.push('</urlset>');

  res.setHeader('Content-Type', 'application/xml; charset=utf-8');
  res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');
  return res.status(200).send(lines.join('\n'));
};
