const fs = require('node:fs');
const path = require('node:path');

const PROJECT_ID = 'newjobupdates-c234a';
const BASE_URL = 'https://www.newjobupdates.in';

let cachedIndexHtml = null;
let cachedResultAdmitFallback = null;

function getIndexHtml() {
  if (!cachedIndexHtml) {
    cachedIndexHtml = fs.readFileSync(path.join(process.cwd(), 'index.html'), 'utf8');
  }
  return cachedIndexHtml;
}

function getResultAdmitFallback() {
  if (!cachedResultAdmitFallback) {
    try {
      const raw = fs.readFileSync(path.join(process.cwd(), 'data', 'result-admit.json'), 'utf8');
      const parsed = JSON.parse(raw);
      cachedResultAdmitFallback = Array.isArray(parsed.items) ? parsed.items : [];
    } catch (_) {
      cachedResultAdmitFallback = [];
    }
  }
  return cachedResultAdmitFallback;
}

function decodeFirestoreValue(val) {
  if (!val || typeof val !== 'object') return null;
  if ('stringValue' in val) return val.stringValue;
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('booleanValue' in val) return Boolean(val.booleanValue);
  if ('timestampValue' in val) return val.timestampValue;
  if ('nullValue' in val) return null;
  if ('arrayValue' in val) {
    const arr = val.arrayValue && Array.isArray(val.arrayValue.values) ? val.arrayValue.values : [];
    return arr.map(decodeFirestoreValue);
  }
  if ('mapValue' in val) {
    const obj = {};
    const fields = (val.mapValue && val.mapValue.fields) || {};
    for (const [k, v] of Object.entries(fields)) {
      obj[k] = decodeFirestoreValue(v);
    }
    return obj;
  }
  return null;
}

function decodeFirestoreDoc(doc) {
  if (!doc || !doc.fields) return null;
  const id = doc.name ? doc.name.split('/').pop() : '';
  const out = { id };
  for (const [k, v] of Object.entries(doc.fields)) {
    out[k] = decodeFirestoreValue(v);
  }
  return out;
}

async function fetchFirestoreDoc(collectionName, docId, timeoutMs = 2500) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const url = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents/${encodeURIComponent(collectionName)}/${encodeURIComponent(docId)}`;
    const resp = await fetch(url, { signal: controller.signal });
    if (resp.status === 404) return { status: 404, data: null };
    if (!resp.ok) return { status: resp.status, data: null };
    const json = await resp.json();
    return { status: 200, data: decodeFirestoreDoc(json) };
  } catch (err) {
    return { status: 0, data: null };
  } finally {
    clearTimeout(timer);
  }
}

function escapeAttr(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function escapeTitle(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function toIsoDateOrFallback(raw, fallbackDaysOffset = 0) {
  const str = String(raw || '').trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(str)) return str.slice(0, 10);
  const parsed = Date.parse(str);
  if (Number.isFinite(parsed)) {
    return new Date(parsed).toISOString().slice(0, 10);
  }
  return new Date(Date.now() + fallbackDaysOffset * 86400000).toISOString().slice(0, 10);
}

function escapeHtmlText(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function injectHeadMetadata(html, { title, description, canonicalUrl, ogType, ldGraph, ssrBodyHtml = '', noindex = false }) {
  let out = html;

  if (noindex) {
    out = out.replace(
      /<meta\s+name="robots"\s+id="robots-meta"\s+content="[^"]*"\s*\/?>/i,
      '<meta name="robots" id="robots-meta" content="noindex, nofollow" />'
    );
    return out;
  }

  const safeTitle = escapeTitle(title);
  const safeAttrTitle = escapeAttr(title);
  const safeDesc = escapeAttr(description);
  const safeUrl = escapeAttr(canonicalUrl);
  const safeType = escapeAttr(ogType || 'article');
  const safeLd = JSON.stringify({ '@context': 'https://schema.org', '@graph': ldGraph }).replace(/</g, '\\u003c');

  out = out
    .replace(/<title>[\s\S]*?<\/title>/i, `<title>${safeTitle}</title>`)
    .replace(/<meta\s+name="description"[\s\S]*?content="[^"]*"\s*\/?>/i, `<meta name="description" content="${safeDesc}" />`)
    .replace(/<link\s+rel="canonical"\s+id="canonical-link"\s+href="[^"]*"\s*\/?>/i, `<link rel="canonical" id="canonical-link" href="${safeUrl}" />`)
    .replace(/<meta\s+property="og:type"\s+id="og-type"\s+content="[^"]*"\s*\/?>/i, `<meta property="og:type" id="og-type" content="${safeType}" />`)
    .replace(/<meta\s+property="og:title"\s+id="og-title"\s+content="[^"]*"\s*\/?>/i, `<meta property="og:title" id="og-title" content="${safeAttrTitle}" />`)
    .replace(/<meta\s+property="og:description"\s+id="og-description"[\s\S]*?content="[^"]*"\s*\/?>/i, `<meta property="og:description" id="og-description" content="${safeDesc}" />`)
    .replace(/<meta\s+property="og:url"\s+id="og-url"\s+content="[^"]*"\s*\/?>/i, `<meta property="og:url" id="og-url" content="${safeUrl}" />`)
    .replace(/<meta\s+name="twitter:title"\s+id="twitter-title"\s+content="[^"]*"\s*\/?>/i, `<meta name="twitter:title" id="twitter-title" content="${safeAttrTitle}" />`)
    .replace(/<meta\s+name="twitter:description"\s+id="twitter-description"[\s\S]*?content="[^"]*"\s*\/?>/i, `<meta name="twitter:description" id="twitter-description" content="${safeDesc}" />`)
    .replace(
      /<script\s+type="application\/ld\+json"\s+id="default-ld-json">[\s\S]*?<\/script>/i,
      `<script type="application/ld+json" id="job-detail-schema-script">\n${safeLd}\n  </script>`
    );

  if (ssrBodyHtml) {
    out = out.replace(
      /<div\s+id="job-detail-container">\s*<p\s+class="empty-state">[\s\S]*?<\/p>\s*<\/div>/i,
      `<div id="job-detail-container">\n${ssrBodyHtml}\n        </div>`
    );
  }

  return out;
}

module.exports = async function handler(req, res) {
  let html = getIndexHtml();
  res.setHeader('Content-Type', 'text/html; charset=utf-8');

  let rawUid = (req.query && req.query.id) ? String(req.query.id) : '';
  if (!rawUid && req.url) {
    const m = String(req.url).match(/\/post\/([^/?#]+)/);
    if (m) rawUid = decodeURIComponent(m[1]);
  }
  const uid = rawUid.replace(/\/+$/, '').trim();
  if (!uid) {
    res.setHeader('Cache-Control', 'public, s-maxage=60, stale-while-revalidate=300');
    return res.status(200).send(html);
  }

  if (uid.startsWith('res-')) {
    const cleanResId = uid.slice(4);
    let result = await fetchFirestoreDoc('result_admit', cleanResId);
    let item = result.data;
    if (!item && result.status === 404) {
      item = getResultAdmitFallback().find(x => String(x.id) === cleanResId) || null;
    }

    if (item) {
      const canonicalUid = `res-${item.id || cleanResId}`;
      const canonicalUrl = `${BASE_URL}/post/${canonicalUid}`;
      const isResult = `${item.type || ''} ${item.tag || ''}`.toLowerCase().includes('result');
      const titleText = `${item.title} | NJ Hub`;
      const descText = `${item.title} — View ${isResult ? 'merit list PDFs, Assam/state cut-off marks, and qualifying stats' : 'admit card download steps and exam dates'} at NJ Hub.`;
      html = injectHeadMetadata(html, {
        title: titleText,
        description: descText,
        canonicalUrl,
        ogType: 'article',
        ssrBodyHtml: `<article class="job-detail-page-header"><h1 class="post-title job-detail-title">${escapeHtmlText(item.title)}</h1><p>${escapeHtmlText(descText)}</p></article>`,
        ldGraph: [
          {
            '@type': 'BreadcrumbList',
            itemListElement: [
              { '@type': 'ListItem', position: 1, name: 'NJ Hub', item: `${BASE_URL}/` },
              { '@type': 'ListItem', position: 2, name: 'Result & Admit Card', item: `${BASE_URL}/#result-admit-section` },
              { '@type': 'ListItem', position: 3, name: item.title, item: canonicalUrl }
            ]
          },
          {
            '@type': 'Article',
            headline: item.title,
            url: canonicalUrl,
            description: descText,
            datePublished: toIsoDateOrFallback(item.date, 0),
            publisher: {
              '@type': 'Organization',
              name: 'NJ Hub',
              url: `${BASE_URL}/`
            }
          }
        ]
      });
      res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=600');
    } else if (result.status === 404) {
      html = injectHeadMetadata(html, { noindex: true });
      res.setHeader('Cache-Control', 'public, s-maxage=60');
    }
    return res.status(200).send(html);
  }

  const cleanJobId = uid.replace(/^job-/, '').replace(/^scholar-/, '');
  const jobRes = await fetchFirestoreDoc('job_notifications', cleanJobId);
  const job = jobRes.data;

  if (job) {
    const canonicalUid = uid.startsWith('job-') ? uid : `job-${job.id || cleanJobId}`;
    const canonicalUrl = `${BASE_URL}/post/${canonicalUid}`;
    const orgName = job.organization || job.company || job.tag || 'NJ Hub';
    const lastDateVal = job.last_date || job.lastDate || '';
    const postDateVal = job.date || job.postDate || job.createdAt || '';
    const titleText = `${job.title} | NJ Hub`;
    const descText = `${job.title} — Apply now on NJ Hub. View eligibility, last date, salary & vacancy details at www.newjobupdates.in.`;

    html = injectHeadMetadata(html, {
      title: titleText,
      description: descText,
      canonicalUrl,
      ogType: 'article',
      ssrBodyHtml: `<article class="job-detail-page-header"><h1 class="post-title job-detail-title">${escapeHtmlText(job.title)}</h1><p>${escapeHtmlText(descText)}</p>${job.posts ? `<p>Vacancies: ${escapeHtmlText(job.posts)}</p>` : ''}${lastDateVal ? `<p>Last Date: ${escapeHtmlText(lastDateVal)}</p>` : ''}</article>`,
      ldGraph: [
        {
          '@type': 'BreadcrumbList',
          itemListElement: [
            { '@type': 'ListItem', position: 1, name: 'NJ Hub', item: `${BASE_URL}/` },
            { '@type': 'ListItem', position: 2, name: job.title, item: canonicalUrl }
          ]
        },
        {
          '@type': 'JobPosting',
          title: job.title,
          url: canonicalUrl,
          description: descText,
          datePosted: toIsoDateOrFallback(postDateVal, 0),
          validThrough: toIsoDateOrFallback(lastDateVal, 30),
          employmentType: job.employmentType || 'FULL_TIME',
          hiringOrganization: {
            '@type': 'Organization',
            name: orgName,
            sameAs: `${BASE_URL}/`
          },
          jobLocation: {
            '@type': 'Place',
            address: {
              '@type': 'PostalAddress',
              addressRegion: job.location || 'Assam',
              addressCountry: 'IN'
            }
          }
        }
      ]
    });
    res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=600');
  } else if (jobRes.status === 404) {
    html = injectHeadMetadata(html, { noindex: true });
    res.setHeader('Cache-Control', 'public, s-maxage=60');
  }

  return res.status(200).send(html);
};
