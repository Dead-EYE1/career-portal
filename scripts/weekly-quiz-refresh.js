/**
 * Automated Weekly Quiz Refresh Pipeline for RankKendra (NJ Hub).
 *
 * Hybrid architecture:
 *  - Track A (News / Current Affairs): Fetches past-7-day RSS headlines and
 *    generates grounded bilingual MCQs via Gemini API.
 *  - Track B (Core / GS / Niche Bank): Maintains a rolling Firestore
 *    `weekly_bank` collection with parametric Maths & Reasoning generators
 *    plus automated Gemini topic-batch top-ups when unused pool < 30.
 *  - Mega Quiz (`gk`): Combines 3 questions from each of the 5 GS subjects.
 *
 * CLI flags:
 *   --dry-run              Preview & validate without writing to Firestore
 *   --subject=key1,key2    Only run specific subCategory keys
 *   --count=15             Questions per weekly test (default 15, min 10)
 *   --seed-bank            Force top-up unused bank pool up to target size
 */

const fs = require('fs');
const path = require('path');
const https = require('https');
const dns = require('dns');
dns.setDefaultResultOrder('ipv4first');
const { generateParametricBatch } = require('./weekly-parametric');
const { fetchTopicHeadlines } = require('./weekly-rss');

const EXAM_ID = 'weekly_quiz';
const VALID_ANSWERS = new Set(['a', 'b', 'c', 'd']);
const BANK_LOW_WATERMARK = 30;
const BANK_TARGET_SIZE = 45;
const MIN_PUBLISH_QUESTIONS = 10;

const SUBJECT_CONFIG = {
  weekly_ca: {
    track: 'news',
    title: 'Sunday CA Express',
    section: 'weekly_ca',
    includeAssamese: true,
    focus: 'Indian national & international appointments, awards, sports, summits, defence exercises, Union schemes & economic news from the past 7 days'
  },
  assam_ne_ca: {
    track: 'news',
    title: 'Assam & NE Pulse',
    section: 'assam_ne_ca',
    includeAssamese: true,
    focus: 'Assam Cabinet decisions, Assam govt schemes, Bihu & cultural news, Kaziranga/Manas/national parks, APSC/ADRE GK & Northeast India news'
  },
  banking_awareness: {
    track: 'news',
    title: 'Banking & RBI',
    section: 'banking_awareness',
    includeAssamese: false,
    focus: 'RBI circulars, repo rate & monetary policy updates, SEBI/NABARD, NPA rules, banking terms & financial news for IBPS/SBI/RRB'
  },
  math: {
    track: 'parametric',
    title: 'Maths Speed Drill',
    section: 'quant',
    includeAssamese: true,
    focus: 'Quantitative Aptitude — percentage, profit & loss, simple interest, ratio, train speed, time & work, averages'
  },
  reasoning: {
    track: 'parametric',
    title: 'Reasoning Sprint',
    section: 'reasoning',
    includeAssamese: true,
    focus: 'Reasoning Ability — number series, coding-decoding, direction sense, number analogy'
  },
  english: {
    track: 'ai_bank',
    title: 'English Booster',
    section: 'english',
    onlyEnglish: true,
    focus: 'Error spotting, idioms & phrases, one-word substitution, synonyms/antonyms, fill-in-the-blank grammar for SSC/Banking/ADRE'
  },
  history_culture: {
    track: 'ai_bank',
    title: 'History & Culture',
    section: 'history_culture',
    includeAssamese: true,
    focus: 'Indian Ancient, Medieval, Modern Freedom Struggle, Art & Culture plus Assam Ahom Dynasty, Moamoria Rebellion & Freedom Fighters'
  },
  polity: {
    track: 'ai_bank',
    title: 'Indian Polity',
    section: 'polity',
    includeAssamese: false,
    focus: 'Fundamental Rights, DPSP, Parliament, Panchayati Raj, Constitutional Amendments, Judiciary & Sixth Schedule / Assam Governance'
  },
  geography: {
    track: 'ai_bank',
    title: 'Geography & Parks',
    section: 'geography',
    includeAssamese: true,
    focus: 'Indian & World physical geography, rivers (Brahmaputra/Ganga), soils, climate, biosphere reserves, national parks & Northeast geography'
  },
  general_science: {
    track: 'ai_bank',
    title: 'NCERT Science',
    section: 'general_science',
    includeAssamese: true,
    focus: 'Class 8-10 NCERT everyday Physics, Chemistry & Biology (human body, vitamins, acids/bases, optics, electricity, diseases)'
  },
  economy_budget: {
    track: 'ai_bank',
    title: 'Economy & Budget',
    section: 'economy_budget',
    includeAssamese: false,
    focus: 'Union Budget basics, Assam State Budget, RBI monetary tools, inflation, GDP, GST, NITI Aayog & Five-Year Plans'
  },
  computer: {
    track: 'ai_bank',
    title: 'Computer Quiz',
    section: 'computer',
    includeAssamese: false,
    focus: 'MS Word/Excel keyboard shortcuts, OSI/TCP-IP networking, cybersecurity, DBMS, memory units, hardware & software basics'
  },
  static_gk: {
    track: 'ai_bank',
    title: 'Static GK Shots',
    section: 'static_gk',
    includeAssamese: true,
    focus: 'Important national/international days & themes, organization headquarters, dams, airports, classical/folk dances & books & authors'
  },
  gk: {
    track: 'mega_gs',
    title: 'GS Mega Quiz',
    section: 'gk',
    gsSources: ['history_culture', 'polity', 'geography', 'general_science', 'economy_budget'],
    focus: 'Combined weekly GS mega quiz mixing History, Polity, Geography, Science & Economy'
  }
};

function parseArgs(argv) {
  const opts = {
    dryRun: false,
    seedBank: false,
    count: 15,
    subjects: null
  };
  for (const arg of argv) {
    if (arg === '--dry-run') opts.dryRun = true;
    else if (arg === '--seed-bank') opts.seedBank = true;
    else if (arg.startsWith('--count=')) {
      const n = parseInt(arg.slice(8), 10);
      if (Number.isFinite(n) && n >= 5 && n <= 40) opts.count = n;
    } else if (arg.startsWith('--subject=')) {
      opts.subjects = arg.slice(10).split(',').map(s => s.trim()).filter(Boolean);
    }
  }
  return opts;
}

function getIstWeekMeta(nowMs = Date.now()) {
  const istNow = new Date(nowMs + 330 * 60 * 1000);
  const utc = new Date(Date.UTC(istNow.getUTCFullYear(), istNow.getUTCMonth(), istNow.getUTCDate()));
  const dayNum = utc.getUTCDay() || 7; // Monday=1 .. Sunday=7
  utc.setUTCDate(utc.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil((((utc - yearStart) / 86400000) + 1) / 7);
  const year = utc.getUTCFullYear();
  const weekStr = String(weekNo).padStart(2, '0');

  const endIst = new Date(Date.UTC(istNow.getUTCFullYear(), istNow.getUTCMonth(), istNow.getUTCDate()));
  const startIst = new Date(endIst.getTime() - 6 * 86400000);
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const startMonth = months[startIst.getUTCMonth()];
  const endMonth = months[endIst.getUTCMonth()];
  const rangeLabel = startMonth === endMonth
    ? `${startIst.getUTCDate()}–${endIst.getUTCDate()} ${endMonth} ${endIst.getUTCFullYear()}`
    : `${startIst.getUTCDate()} ${startMonth}–${endIst.getUTCDate()} ${endMonth} ${endIst.getUTCFullYear()}`;

  return {
    weekKey: `${year}-W${weekStr}`,
    testId: `week_${year}_${weekStr}`,
    weekLabel: `${endMonth} W${weekStr}`,
    rangeLabel
  };
}

function initFirestoreIfAvailable(dryRun) {
  let serviceAccount = null;
  if (process.env.FIREBASE_SERVICE_ACCOUNT_JSON) {
    serviceAccount = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON);
  } else {
    const keyPath = process.env.FIREBASE_SERVICE_ACCOUNT ||
      path.join(process.env.USERPROFILE || process.env.HOME || '', 'Downloads', 'serviceAccountKey.json');
    if (keyPath && fs.existsSync(keyPath)) {
      serviceAccount = require(keyPath);
    }
  }

  if (!serviceAccount) {
    if (dryRun) return null;
    throw new Error('Missing Firebase credentials: set FIREBASE_SERVICE_ACCOUNT_JSON or FIREBASE_SERVICE_ACCOUNT.');
  }

  const { initializeApp, cert, getApps } = require('firebase-admin/app');
  const { getFirestore, FieldValue } = require('firebase-admin/firestore');
  if (getApps().length === 0) {
    initializeApp({ credential: cert(serviceAccount) });
  }
  return { db: getFirestore(), FieldValue };
}

function normalizeStem(text, preserveNumbers = false) {
  const s = String(text || '').toLowerCase();
  return (preserveNumbers ? s : s.replace(/\d+/g, '#'))
    .replace(/[^a-z0-9#\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function validateQuestion(raw) {
  if (!raw || typeof raw !== 'object') return { ok: false, reason: 'not object' };
  const qEn = String(raw.questionText_en || '').trim();
  const a = String(raw.a_en || '').trim();
  const b = String(raw.b_en || '').trim();
  const c = String(raw.c_en || '').trim();
  const d = String(raw.d_en || '').trim();
  const correct = String(raw.correct || '').toLowerCase().trim();
  const expEn = String(raw.explanation_en || '').trim();

  if (qEn.length < 15 || qEn.length > 900) return { ok: false, reason: 'questionText_en length' };
  if (!a || !b || !c || !d) return { ok: false, reason: 'missing option' };
  if (new Set([a.toLowerCase(), b.toLowerCase(), c.toLowerCase(), d.toLowerCase()]).size < 4) {
    return { ok: false, reason: 'duplicate options' };
  }
  if (!VALID_ANSWERS.has(correct)) return { ok: false, reason: `invalid correct "${correct}"` };
  if (expEn.length < 8) return { ok: false, reason: 'missing explanation' };
  if (/check official website|lorem ipsum|placeholder|tbd/i.test(qEn + ' ' + expEn)) {
    return { ok: false, reason: 'placeholder text' };
  }

  return {
    ok: true,
    question: {
      questionText_en: qEn,
      questionText_hi: String(raw.questionText_hi || '').trim(),
      questionText_as: String(raw.questionText_as || '').trim(),
      a_en: a,
      b_en: b,
      c_en: c,
      d_en: d,
      a_hi: String(raw.a_hi || '').trim(),
      b_hi: String(raw.b_hi || '').trim(),
      c_hi: String(raw.c_hi || '').trim(),
      d_hi: String(raw.d_hi || '').trim(),
      a_as: String(raw.a_as || '').trim(),
      b_as: String(raw.b_as || '').trim(),
      c_as: String(raw.c_as || '').trim(),
      d_as: String(raw.d_as || '').trim(),
      correct,
      explanation_en: expEn,
      explanation_hi: String(raw.explanation_hi || '').trim(),
      explanation_as: String(raw.explanation_as || '').trim()
    }
  };
}

function dedupeQuestions(candidates, recentStems, preserveNumbers = false) {
  const accepted = [];
  for (const cand of candidates) {
    const res = validateQuestion(cand);
    if (!res.ok) continue;
    const stem = normalizeStem(res.question.questionText_en, preserveNumbers || cand.sourceType === 'parametric');
    if (!stem || recentStems.has(stem)) continue;
    recentStems.add(stem);
    accepted.push(res.question);
  }
  return accepted;
}

function postJsonHttps(urlStr, payloadObj, timeoutMs = 90000, extraHeaders = {}) {
  return new Promise((resolve, reject) => {
    const bodyStr = JSON.stringify(payloadObj);
    const u = new URL(urlStr);
    const req = https.request({
      hostname: u.hostname,
      path: u.pathname + u.search,
      method: 'POST',
      family: 4,
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(bodyStr),
        ...extraHeaders
      }
    }, (res) => {
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => {
        resolve({ status: res.statusCode || 0, text: Buffer.concat(chunks).toString('utf8') });
      });
    });
    req.setTimeout(timeoutMs, () => {
      req.destroy(new Error(`Request timeout after ${timeoutMs}ms`));
    });
    req.on('error', reject);
    req.write(bodyStr);
    req.end();
  });
}

function parseQuestionsJson(rawText) {
  const parsed = JSON.parse(rawText || '{}');
  if (Array.isArray(parsed)) return parsed;
  if (Array.isArray(parsed?.questions)) return parsed.questions;
  return [];
}

function hasAnyAiKey() {
  return Boolean(process.env.OPENAI_API_KEY || process.env.GEMINI_API_KEY);
}

async function generateWithOpenAI(prompt) {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) return null;

  const preferred = process.env.OPENAI_MODEL || 'gpt-4o-mini';
  const candidates = Array.from(new Set([preferred, 'gpt-4o-mini', 'gpt-4.1-mini']));
  const endpoint = 'https://api.openai.com/v1/chat/completions';

  let lastErr = null;
  for (const model of candidates) {
    const body = {
      model,
      temperature: 0.4,
      response_format: { type: 'json_object' },
      messages: [
        {
          role: 'system',
          content: 'You are a senior Indian competitive exam question setter (UPSC, APSC, SSC, IBPS, RRB, ADRE). Write accurate, tricky-yet-fair MCQs with closely matched, plausible distractors of similar length and clear 1-2 line explanations. Always respond strictly in valid JSON.'
        },
        { role: 'user', content: prompt }
      ]
    };

    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const res = await postJsonHttps(endpoint, body, 90000, {
          Authorization: `Bearer ${apiKey}`
        });
        if (res.status >= 200 && res.status < 300) {
          const payload = JSON.parse(res.text);
          const rawText = payload?.choices?.[0]?.message?.content || '{}';
          return parseQuestionsJson(rawText);
        }

        lastErr = new Error(`OpenAI (${model}) HTTP ${res.status}: ${res.text.slice(0, 240)}`);
        if (res.status === 404 || res.status === 400) break;
        if (res.status === 429 || res.status === 503 || res.status >= 500) {
          await new Promise(r => setTimeout(r, (attempt + 1) * 3000));
          continue;
        }
        throw lastErr;
      } catch (err) {
        lastErr = err;
        if (attempt === 0) {
          await new Promise(r => setTimeout(r, 2000));
          continue;
        }
      }
    }
  }
  throw lastErr || new Error('OpenAI request failed');
}

async function generateWithGemini(prompt) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;

  const preferred = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
  const candidates = Array.from(new Set([preferred, 'gemini-3.5-flash-lite', 'gemini-flash-lite-latest', 'gemini-3-flash-preview']));
  const body = {
    contents: [{ parts: [{ text: prompt }] }],
    generationConfig: {
      temperature: 0.4,
      responseMimeType: 'application/json'
    }
  };

  let lastErr = null;
  for (const model of candidates) {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const res = await postJsonHttps(endpoint, body, 90000);
        if (res.status >= 200 && res.status < 300) {
          const payload = JSON.parse(res.text);
          const rawText = payload?.candidates?.[0]?.content?.parts?.[0]?.text || '{}';
          return parseQuestionsJson(rawText);
        }

        lastErr = new Error(`Gemini (${model}) HTTP ${res.status}: ${res.text.slice(0, 240)}`);
        if (res.status === 404) break;
        if (res.status === 429 || res.status === 503 || res.status >= 500) {
          await new Promise(r => setTimeout(r, (attempt + 1) * 3000));
          continue;
        }
        throw lastErr;
      } catch (err) {
        lastErr = err;
        if (attempt === 0) {
          await new Promise(r => setTimeout(r, 2000));
          continue;
        }
      }
    }
  }
  throw lastErr || new Error('Gemini request failed');
}

async function generateWithAI(prompt) {
  const mode = String(process.env.AI_PROVIDER || 'auto').toLowerCase().trim();
  const order = mode === 'gemini'
    ? [['gemini', generateWithGemini], ['openai', generateWithOpenAI]]
    : [['openai', generateWithOpenAI], ['gemini', generateWithGemini]];

  let lastErr = null;
  for (const [name, fn] of order) {
    if (name === 'openai' && !process.env.OPENAI_API_KEY) continue;
    if (name === 'gemini' && !process.env.GEMINI_API_KEY) continue;
    try {
      const items = await fn(prompt);
      if (Array.isArray(items) && items.length > 0) return items;
    } catch (err) {
      lastErr = err;
      console.warn(`[ai] ${name} failed, checking next provider: ${err.message}`);
    }
  }
  if (lastErr) throw lastErr;
  return null;
}

function buildAiPrompt({ subKey, cfg, count, headlines = [] }) {
  const langClause = cfg.onlyEnglish
    ? 'Provide ONLY English fields (questionText_en, a_en, b_en, c_en, d_en, explanation_en). Leave _hi and _as empty strings.'
    : (cfg.includeAssamese
      ? 'Provide English (_en), Hindi (_hi), and Assamese (_as) fields for every question, option, and explanation.'
      : 'Provide English (_en) and Hindi (_hi) fields for every question, option, and explanation.');

  const sourceBlock = headlines.length > 0
    ? `Use ONLY verifiable facts grounded in these recent news headlines/snippets (do NOT invent dates, names, or figures outside them):\n${headlines.map((h, i) => `${i + 1}. ${h.title}${h.description ? ' — ' + h.description : ''} (${h.pubDate || 'recent'})`).join('\n')}`
    : `Generate authentic Indian competitive-exam MCQs (ADRE, SSC, Railways, APSC, Banking standard) on: ${cfg.focus}. Vary subtopics broadly without repeating clichés.`;

  return `Create ${count} high-quality exam-level multiple-choice questions for "${cfg.title}" (category key: ${subKey}).
${sourceBlock}

Quality Rules:
- Test genuine conceptual, current-affairs, or exam-pattern understanding rather than trivial trivia.
- Provide exactly 4 distinct, plausible options (a_en, b_en, c_en, d_en) of similar length and grammar so the answer is never obvious.
- Balance correct randomly across "a", "b", "c", "d".
- Never use "All of the above" / "None of the above" unless strictly essential.
- ${langClause}
- Include a crisp 1-2 sentence explanation (explanation_en, etc.) explaining WHY the answer is correct.

Return a JSON object with a "questions" array matching this exact shape:
{
  "questions": [
    {
      "questionText_en": "...",
      "a_en": "...", "b_en": "...", "c_en": "...", "d_en": "...",
      "questionText_hi": "...",
      "a_hi": "...", "b_hi": "...", "c_hi": "...", "d_hi": "...",
      "questionText_as": "...",
      "a_as": "...", "b_as": "...", "c_as": "...", "d_as": "...",
      "correct": "a",
      "explanation_en": "...",
      "explanation_hi": "...",
      "explanation_as": "..."
    }
  ]
}`;
}

async function fetchRecentStems(db, subKey, preserveNumbers = false) {
  const stems = new Set();
  if (!db) return stems;
  const snap = await db.collection('questions')
    .where('exam', '==', EXAM_ID)
    .where('subCategory', '==', subKey)
    .limit(200)
    .get();
  snap.forEach(doc => {
    const s = normalizeStem(doc.data().questionText_en, preserveNumbers);
    if (s) stems.add(s);
  });
  return stems;
}

async function commitOperations(db, ops) {
  const CHUNK = 400;
  for (let i = 0; i < ops.length; i += CHUNK) {
    const batch = db.batch();
    for (const op of ops.slice(i, i + CHUNK)) {
      if (op.type === 'set') batch.set(op.ref, op.data, op.opts || {});
      else if (op.type === 'update') batch.update(op.ref, op.data);
    }
    await batch.commit();
  }
}

async function publishWeeklySet(store, { subKey, cfg, weekMeta, questionsList }) {
  const { db, FieldValue } = store;
  const testDocId = `${EXAM_ID}_${subKey}_${weekMeta.testId}`;
  const ops = [];

  ops.push({
    type: 'set',
    ref: db.collection('tests').doc(testDocId),
    data: {
      exam: EXAM_ID,
      subCategory: subKey,
      section: cfg.section,
      subject: cfg.title,
      testId: weekMeta.testId,
      testName: `${cfg.title} • ${weekMeta.weekLabel}`,
      weekKey: weekMeta.weekKey,
      weekRangeLabel: weekMeta.rangeLabel,
      questionCount: questionsList.length,
      isAutoGenerated: true,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp()
    },
    opts: { merge: true }
  });

  questionsList.forEach((q, idx) => {
    const qDocId = `${EXAM_ID}_${subKey}_${weekMeta.testId}_q${idx + 1}`;
    ops.push({
      type: 'set',
      ref: db.collection('questions').doc(qDocId),
      data: {
        exam: EXAM_ID,
        subCategory: subKey,
        section: cfg.section,
        testId: weekMeta.testId,
        weekKey: weekMeta.weekKey,
        ...q,
        isAutoGenerated: true,
        createdAt: FieldValue.serverTimestamp()
      }
    });
  });

  await commitOperations(db, ops);
}

async function prepareNewsSubject(subKey, cfg, count, recentStems) {
  const headlines = await fetchTopicHeadlines(subKey, 20);
  console.log(`[${subKey}] fetched ${headlines.length} RSS headlines`);
  if (headlines.length < 5) {
    return { items: [], reason: `insufficient RSS headlines (${headlines.length})` };
  }

  if (!hasAnyAiKey()) {
    return { items: [], headlinesCount: headlines.length, reason: 'OPENAI_API_KEY / GEMINI_API_KEY not set' };
  }

  const prompt = buildAiPrompt({ subKey, cfg, count: count + 5, headlines });
  const rawList = await generateWithAI(prompt);
  const valid = dedupeQuestions(rawList || [], recentStems).slice(0, count);
  return { items: valid, headlinesCount: headlines.length, reason: valid.length ? 'ok' : 'failed validation' };
}

async function topUpPoolIfNeeded(store, subKey, cfg, forceSeed, dryRun = false) {
  const { db, FieldValue } = store || {};
  let unusedSnap = db
    ? await db.collection('weekly_bank')
        .where('subCategory', '==', subKey)
        .where('usedWeek', '==', null)
        .limit(BANK_TARGET_SIZE)
        .get()
    : { size: 0, docs: [] };

  const needTopUp = forceSeed || unusedSnap.size < BANK_LOW_WATERMARK;
  if (!needTopUp) return unusedSnap.docs;

  const toAdd = Math.max(15, BANK_TARGET_SIZE - unusedSnap.size);
  let generated = [];

  if (cfg.track === 'parametric') {
    generated = generateParametricBatch(subKey, toAdd);
  } else if (cfg.track === 'ai_bank' && hasAnyAiKey()) {
    const raw = await generateWithAI(buildAiPrompt({ subKey, cfg, count: Math.min(toAdd, 30) }));
    generated = raw || [];
  }

  if (generated.length === 0) return unusedSnap.docs;

  const isParametric = cfg.track === 'parametric';
  const recentStems = await fetchRecentStems(db, subKey, isParametric);
  unusedSnap.docs.forEach(d => recentStems.add(normalizeStem(d.data().questionText_en, isParametric)));
  const valid = dedupeQuestions(generated, recentStems, isParametric);

  if (dryRun) {
    return [...unusedSnap.docs.map(d => ({ data: () => d.data(), ref: d.ref })), ...valid.map(q => ({ data: () => q, ref: null }))];
  }

  if (db && valid.length > 0) {
    const ops = valid.map((q, idx) => ({
      type: 'set',
      ref: db.collection('weekly_bank').doc(),
      data: {
        subCategory: subKey,
        section: cfg.section,
        ...q,
        usedWeek: null,
        seedOrder: Date.now() + idx,
        createdAt: FieldValue.serverTimestamp()
      }
    }));
    await commitOperations(db, ops);
    unusedSnap = await db.collection('weekly_bank')
      .where('subCategory', '==', subKey)
      .where('usedWeek', '==', null)
      .limit(BANK_TARGET_SIZE)
      .get();
    console.log(`[${subKey}] topped up ${valid.length} items into weekly_bank`);
  }
  return unusedSnap.docs;
}

async function prepareBankSubject(store, subKey, cfg, count, weekMeta, opts) {
  if (!store) {
    if (cfg.track === 'parametric') {
      const items = generateParametricBatch(subKey, count);
      return { items, source: 'parametric-dry-run' };
    }
    if (hasAnyAiKey()) {
      const raw = await generateWithAI(buildAiPrompt({ subKey, cfg, count }));
      const valid = dedupeQuestions(raw || [], new Set()).slice(0, count);
      return { items: valid, source: 'ai-dry-run' };
    }
    return { items: [], source: 'skipped (no Firestore / AI API key in dry-run)' };
  }

  const { db } = store;
  const unusedDocs = await topUpPoolIfNeeded(store, subKey, cfg, opts.seedBank, opts.dryRun);
  let chosenDocs = unusedDocs.slice(0, count);

  // Fallback: recycle oldest used questions sorted in-memory (no Firestore composite index required)
  if (chosenDocs.length < MIN_PUBLISH_QUESTIONS) {
    const allSnap = await db.collection('weekly_bank')
      .where('subCategory', '==', subKey)
      .limit(120)
      .get();
    if (allSnap.size >= MIN_PUBLISH_QUESTIONS) {
      chosenDocs = [...allSnap.docs]
        .sort((a, b) => String(a.data().usedWeek || '').localeCompare(String(b.data().usedWeek || '')))
        .slice(0, count);
    }
  }

  const isParametric = cfg.track === 'parametric';
  const recentStems = await fetchRecentStems(db, subKey, isParametric);
  const validItems = [];
  const pickedRefs = [];
  for (const docSnap of chosenDocs) {
    const v = validateQuestion(docSnap.data());
    if (!v.ok) continue;
    const stem = normalizeStem(v.question.questionText_en, isParametric);
    if (recentStems.has(stem) && unusedDocs.length >= count) continue;
    recentStems.add(stem);
    validItems.push(v.question);
    if (docSnap.ref) pickedRefs.push(docSnap.ref);
  }

  if (!opts.dryRun && pickedRefs.length > 0 && validItems.length >= MIN_PUBLISH_QUESTIONS) {
    await commitOperations(
      db,
      pickedRefs.map(ref => ({ type: 'update', ref, data: { usedWeek: weekMeta.weekKey } }))
    );
  }

  return { items: validItems.slice(0, count), source: `weekly_bank (${validItems.length})` };
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const weekMeta = getIstWeekMeta();
  console.log(`=== Weekly Quiz Refresh (${weekMeta.weekKey} • ${weekMeta.rangeLabel}) dryRun=${opts.dryRun} ===`);

  const store = initFirestoreIfAvailable(opts.dryRun);
  const targetKeys = opts.subjects
    ? opts.subjects.filter(k => SUBJECT_CONFIG[k])
    : Object.keys(SUBJECT_CONFIG);

  const gsBuckets = new Map();
  const report = [];

  // Process regular subjects first, then Mega GS (`gk`)
  const orderedKeys = [
    ...targetKeys.filter(k => k !== 'gk'),
    ...targetKeys.filter(k => k === 'gk')
  ];

  for (const subKey of orderedKeys) {
    const cfg = SUBJECT_CONFIG[subKey];
    try {
      if (cfg.track === 'mega_gs') {
        const combined = [];
        const perBucket = Math.max(2, Math.floor(opts.count / cfg.gsSources.length));
        for (const gsKey of cfg.gsSources) {
          let pool = gsBuckets.get(gsKey) || [];
          if (pool.length === 0 && store) {
            const qSnap = await store.db.collection('questions')
              .where('exam', '==', EXAM_ID)
              .where('subCategory', '==', gsKey)
              .where('weekKey', '==', weekMeta.weekKey)
              .limit(perBucket)
              .get();
            pool = qSnap.docs.map(d => d.data());
          }
          combined.push(...pool.slice(0, perBucket));
        }

        if (combined.length >= MIN_PUBLISH_QUESTIONS) {
          if (!opts.dryRun && store) {
            await publishWeeklySet(store, { subKey, cfg, weekMeta, questionsList: combined.slice(0, opts.count) });
          }
          report.push({ subKey, status: opts.dryRun ? 'dry-ok' : 'published', count: Math.min(combined.length, opts.count) });
        } else {
          report.push({ subKey, status: 'skipped', reason: `collected ${combined.length} GS items` });
        }
        continue;
      }

      if (cfg.track === 'news') {
        const recentStems = await fetchRecentStems(store?.db, subKey);
        const res = await prepareNewsSubject(subKey, cfg, opts.count, recentStems);
        if (res.items.length >= MIN_PUBLISH_QUESTIONS) {
          if (!opts.dryRun && store) {
            await publishWeeklySet(store, { subKey, cfg, weekMeta, questionsList: res.items });
          }
          report.push({ subKey, status: opts.dryRun ? 'dry-ok' : 'published', count: res.items.length, headlines: res.headlinesCount });
        } else {
          report.push({ subKey, status: 'skipped', reason: res.reason, headlines: res.headlinesCount || 0 });
        }
        continue;
      }

      // Parametric or AI Bank track
      const res = await prepareBankSubject(store, subKey, cfg, opts.count, weekMeta, opts);
      if (['history_culture', 'polity', 'geography', 'general_science', 'economy_budget'].includes(subKey)) {
        gsBuckets.set(subKey, res.items);
      }

      if (res.items.length >= MIN_PUBLISH_QUESTIONS) {
        if (!opts.dryRun && store) {
          await publishWeeklySet(store, { subKey, cfg, weekMeta, questionsList: res.items });
        }
        report.push({ subKey, status: opts.dryRun ? 'dry-ok' : 'published', count: res.items.length, source: res.source });
      } else {
        report.push({ subKey, status: 'skipped', reason: res.source });
      }
    } catch (err) {
      console.error(`[${subKey}] ERROR:`, err.message);
      report.push({ subKey, status: 'error', reason: err.message });
    }
  }

  console.table(report);
}

main().catch(err => {
  console.error('Fatal weekly-quiz-refresh error:', err);
  process.exit(1);
});
