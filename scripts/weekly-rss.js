/**
 * Lightweight RSS / Atom feed fetcher & parser for Weekly Quiz Current Affairs.
 * Uses Node's built-in fetch (no extra runtime XML dependencies).
 */

const RSS_FEEDS_BY_TOPIC = {
  weekly_ca: [
    'https://news.google.com/rss/search?q=India+Cabinet+OR+scheme+OR+PIB+OR+award+OR+appointment&hl=en-IN&gl=IN&ceid=IN:en',
    'https://news.google.com/rss/topics/CAAqJQgKIh9DQkFTRVFvSUwyMHZNR3QwTlRFU0JXVnVMVWRDS0FBUAE?hl=en-IN&gl=IN&ceid=IN:en'
  ],
  assam_ne_ca: [
    'https://news.google.com/rss/search?q=Assam+OR+Guwahati+OR+Northeast+India&hl=en-IN&gl=IN&ceid=IN:en',
    'https://news.google.com/rss/search?q=Assam+Cabinet+OR+Kaziranga+OR+APSC+OR+ADRE+OR+Himanta&hl=en-IN&gl=IN&ceid=IN:en'
  ],
  banking_awareness: [
    'https://news.google.com/rss/search?q=RBI+OR+%22Reserve+Bank+of+India%22+OR+SEBI+OR+NABARD&hl=en-IN&gl=IN&ceid=IN:en',
    'https://news.google.com/rss/search?q=India+bank+repo+rate+OR+SBI+OR+HDFC+OR+UPI&hl=en-IN&gl=IN&ceid=IN:en'
  ]
};

function decodeEntities(str) {
  return String(str || '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractTag(block, tag) {
  const m = block.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i'));
  return m ? decodeEntities(m[1]) : '';
}

function parseRssXml(xml) {
  const items = [];
  const itemMatches = String(xml || '').match(/<item\b[\s\S]*?<\/item>/gi) || [];
  for (const raw of itemMatches) {
    const title = extractTag(raw, 'title');
    if (!title) continue;
    const link = extractTag(raw, 'link');
    const pubDate = extractTag(raw, 'pubDate');
    const description = extractTag(raw, 'description');
    const source = extractTag(raw, 'source');
    items.push({ title, link, pubDate, description, source });
  }
  return items;
}

async function fetchTopicHeadlines(topicKey, limit = 18) {
  const urls = RSS_FEEDS_BY_TOPIC[topicKey] || [];
  if (urls.length === 0) return [];

  const all = [];
  for (const url of urls) {
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': 'NJHub-WeeklyQuizBot/1.0 (+https://www.newjobupdates.in)' },
        signal: AbortSignal.timeout(12000)
      });
      if (!res.ok) continue;
      const xml = await res.text();
      const parsed = parseRssXml(xml);
      for (const item of parsed) {
        all.push({ ...item, ts: item.pubDate ? Date.parse(item.pubDate) || 0 : 0 });
      }
    } catch (err) {
      console.warn(`[rss] Failed ${url}: ${err.message}`);
    }
  }

  // Filter relative to the freshest item timestamp in the feed (avoids empty feeds on clock skew)
  const latestTs = all.reduce((m, it) => (it.ts > m ? it.ts : m), 0);
  const relativeCutoff = latestTs > 0 ? latestTs - 14 * 86400000 : 0;
  const fresh = all
    .filter(it => !it.ts || !relativeCutoff || it.ts >= relativeCutoff)
    .sort((a, b) => b.ts - a.ts);

  // Deduplicate similar titles
  const seen = new Set();
  const unique = [];
  for (const item of fresh) {
    const norm = item.title.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    if (!norm || seen.has(norm)) continue;
    seen.add(norm);
    unique.push(item);
    if (unique.length >= limit) break;
  }
  return unique;
}

module.exports = { fetchTopicHeadlines, parseRssXml };
