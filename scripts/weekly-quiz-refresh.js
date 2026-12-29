/**
 * Automated Weekly Quiz Refresh Pipeline for RankKendra (NJ Hub).
 *
 * Hybrid architecture:
 *  - Track A (News / Current Affairs): Fetches past-7-day RSS headlines and
 *    generates grounded bilingual MCQs via two-step Maker ↔ Verifier AI.
 *  - Track B (Core / GS / Niche Bank): Maintains a rolling Firestore
 *    `weekly_bank` collection with parametric Maths & Reasoning generators
 *    plus automated two-step AI (Gemini ↔ OpenRouter) topic-batch top-ups.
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
  hindi: {
    track: 'ai_bank',
    title: 'Hindi Booster',
    section: 'hindi',
    onlyHindi: true,
    focus: 'General Hindi (सामान्य हिन्दी) — संधि, समास, पर्यायवाची, विलोम शब्द, मुहावरे एवं लोकोक्तियाँ, वाक्य शुद्धि, वाक्यांश के लिए एक शब्द (SSC GD / RRB / State exams standard)'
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
    .replace(/[^\p{L}\p{N}#\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function getQuestionStemText(raw, cfg = {}) {
  if (!raw) return '';
  return cfg.onlyHindi
    ? (raw.questionText_hi || raw.questionText_en || '')
    : (raw.questionText_en || raw.questionText_hi || '');
}

function validateQuestion(raw, cfg = {}) {
  if (!raw || typeof raw !== 'object') return { ok: false, reason: 'not object' };
  const qEn = String(raw.questionText_en || '').trim();
  const qHi = String(raw.questionText_hi || '').trim();
  const aEn = String(raw.a_en || '').trim();
  const bEn = String(raw.b_en || '').trim();
  const cEn = String(raw.c_en || '').trim();
  const dEn = String(raw.d_en || '').trim();
  const aHi = String(raw.a_hi || '').trim();
  const bHi = String(raw.b_hi || '').trim();
  const cHi = String(raw.c_hi || '').trim();
  const dHi = String(raw.d_hi || '').trim();
  const correct = String(raw.correct || '').toLowerCase().trim();
  const expEn = String(raw.explanation_en || '').trim();
  const expHi = String(raw.explanation_hi || '').trim();

  if (cfg.onlyHindi) {
    if (qHi.length < 10 || qHi.length > 900) return { ok: false, reason: 'questionText_hi length' };
    if (!aHi || !bHi || !cHi || !dHi) return { ok: false, reason: 'missing Hindi option' };
    if (new Set([aHi.toLowerCase(), bHi.toLowerCase(), cHi.toLowerCase(), dHi.toLowerCase()]).size < 4) {
      return { ok: false, reason: 'duplicate Hindi options' };
    }
    if (!VALID_ANSWERS.has(correct)) return { ok: false, reason: `invalid correct "${correct}"` };
    if (expHi.length < 8) return { ok: false, reason: 'missing Hindi explanation' };
    if (/check official website|lorem ipsum|placeholder|tbd/i.test(qHi + ' ' + expHi)) {
      return { ok: false, reason: 'placeholder text' };
    }
  } else {
    if (qEn.length < 15 || qEn.length > 900) return { ok: false, reason: 'questionText_en length' };
    if (!aEn || !bEn || !cEn || !dEn) return { ok: false, reason: 'missing option' };
    if (new Set([aEn.toLowerCase(), bEn.toLowerCase(), cEn.toLowerCase(), dEn.toLowerCase()]).size < 4) {
      return { ok: false, reason: 'duplicate options' };
    }
    if (!VALID_ANSWERS.has(correct)) return { ok: false, reason: `invalid correct "${correct}"` };
    if (expEn.length < 8) return { ok: false, reason: 'missing explanation' };
    if (/check official website|lorem ipsum|placeholder|tbd/i.test(qEn + ' ' + expEn)) {
      return { ok: false, reason: 'placeholder text' };
    }
  }

  const question = {
    questionText_en: qEn,
    questionText_hi: qHi,
    questionText_as: String(raw.questionText_as || '').trim(),
    a_en: aEn,
    b_en: bEn,
    c_en: cEn,
    d_en: dEn,
    a_hi: aHi,
    b_hi: bHi,
    c_hi: cHi,
    d_hi: dHi,
    a_as: String(raw.a_as || '').trim(),
    b_as: String(raw.b_as || '').trim(),
    c_as: String(raw.c_as || '').trim(),
    d_as: String(raw.d_as || '').trim(),
    correct,
    explanation_en: expEn,
    explanation_hi: expHi,
    explanation_as: String(raw.explanation_as || '').trim()
  };

  if (raw.aiMaker) question.aiMaker = String(raw.aiMaker).trim();
  if (raw.aiVerifier) question.aiVerifier = String(raw.aiVerifier).trim();

  return { ok: true, question };
}

function dedupeQuestions(candidates, recentStems, preserveNumbers = false, cfg = {}) {
  const accepted = [];
  for (const cand of candidates) {
    const res = validateQuestion(cand, cfg);
    if (!res.ok) continue;
    const stem = normalizeStem(getQuestionStemText(res.question, cfg), preserveNumbers || cand.sourceType === 'parametric');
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

function parseJsonPayload(rawText) {
  let text = String(rawText || '{}').trim();
  if (text.startsWith('```')) {
    text = text.replace(/^```(?:json)?\s*/i, '').replace(/```$/, '').trim();
  }
  try {
    return JSON.parse(text || '{}');
  } catch (err) {
    const firstObj = text.indexOf('{');
    const lastObj = text.lastIndexOf('}');
    if (firstObj !== -1 && lastObj > firstObj) {
      return JSON.parse(text.slice(firstObj, lastObj + 1));
    }
    throw err;
  }
}

function parseQuestionsJson(rawText) {
  const parsed = parseJsonPayload(rawText);
  if (Array.isArray(parsed)) return parsed;
  if (Array.isArray(parsed?.questions)) return parsed.questions;
  return [];
}

function parseReviewsJson(rawText) {
  const parsed = parseJsonPayload(rawText);
  if (Array.isArray(parsed)) return parsed;
  if (Array.isArray(parsed?.reviews)) return parsed.reviews;
  return [];
}

function hasAnyAiKey() {
  return Boolean(process.env.OPENROUTER_API_KEY || process.env.GEMINI_API_KEY);
}

async function callOpenRouterJson(systemPrompt, userPrompt, temperature = 0.35) {
  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) return null;

  const preferred = process.env.OPENROUTER_MODEL || 'nvidia/nemotron-3.5-super-vl:free';
  const candidates = Array.from(new Set([
    preferred,
    'nvidia/nemotron-3.5-super-vl:free',
    'google/gemma-4-31b-it:free',
    'z-ai/glm-5.3:free',
    'openrouter/free'
  ]));
  const endpoint = 'https://openrouter.ai/api/v1/chat/completions';

  let lastErr = null;
  for (const model of candidates) {
    const body = {
      model,
      temperature,
      max_tokens: 8192,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt }
      ]
    };

    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const res = await postJsonHttps(endpoint, body, 120000, {
          Authorization: `Bearer ${apiKey}`,
          'HTTP-Referer': 'https://www.newjobupdates.in',
          'X-Title': 'RankKendra Weekly Quiz'
        });
        if (res.status >= 200 && res.status < 300) {
          const payload = JSON.parse(res.text);
          const content = payload?.choices?.[0]?.message?.content;
          if (typeof content === 'string' && content.trim()) {
            return content;
          }
          lastErr = new Error(`OpenRouter (${model}) returned empty content`);
          break;
        }

        lastErr = new Error(`OpenRouter (${model}) HTTP ${res.status}: ${res.text.slice(0, 240)}`);
        if (res.status === 404 || res.status === 400 || res.status === 429) break;
        if (res.status === 503 || res.status >= 500) {
          await new Promise(r => setTimeout(r, (attempt + 1) * 2000));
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
  throw lastErr || new Error('OpenRouter request failed');
}

async function callGeminiJson(systemPrompt, userPrompt, temperature = 0.35) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;

  const preferred = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
  const candidates = Array.from(new Set([preferred, 'gemini-3.5-flash-lite', 'gemini-flash-lite-latest', 'gemini-3-flash-preview']));
  const combinedPrompt = systemPrompt ? `${systemPrompt}\n\n${userPrompt}` : userPrompt;
  const body = {
    contents: [{ parts: [{ text: combinedPrompt }] }],
    generationConfig: {
      temperature,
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
          return payload?.candidates?.[0]?.content?.parts?.[0]?.text || '{}';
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

function callProviderJson(provider, systemPrompt, userPrompt, temperature = 0.35) {
  return provider === 'openrouter'
    ? callOpenRouterJson(systemPrompt, userPrompt, temperature)
    : callGeminiJson(systemPrompt, userPrompt, temperature);
}

/**
 * Resolves the Maker (question generator) and Verifier (fact-checker & explainer) pair.
 * When both keys are set in `auto` mode, subjects alternate vice versa between
 * `gemini -> openrouter` and `openrouter -> gemini` so both AIs co-verify each other.
 */
function resolveAiPair(subjectIndex = 0) {
  const hasOpenRouter = Boolean(process.env.OPENROUTER_API_KEY);
  const hasGemini = Boolean(process.env.GEMINI_API_KEY);
  const coVerifyEnabled = String(process.env.AI_CO_VERIFY || 'true').toLowerCase().trim() !== 'false';
  const mode = String(process.env.AI_PROVIDER || 'auto').toLowerCase().trim();

  if (!hasOpenRouter && !hasGemini) return { maker: null, verifier: null };
  if (hasOpenRouter && !hasGemini) return { maker: 'openrouter', verifier: null };
  if (!hasOpenRouter && hasGemini) return { maker: 'gemini', verifier: null };

  let maker = 'gemini';
  if (mode === 'openrouter') maker = 'openrouter';
  else if (mode === 'gemini') maker = 'gemini';
  else maker = subjectIndex % 2 === 0 ? 'gemini' : 'openrouter';

  const verifier = coVerifyEnabled ? (maker === 'gemini' ? 'openrouter' : 'gemini') : null;
  return { maker, verifier };
}

function getLangInstructionClause(cfg) {
  if (cfg.onlyHindi) {
    return 'Provide ONLY pure Devanagari Hindi fields (questionText_hi, a_hi, b_hi, c_hi, d_hi, explanation_hi). Leave _en and _as as empty strings "".';
  }
  if (cfg.onlyEnglish) {
    return 'Provide ONLY English fields (questionText_en, a_en, b_en, c_en, d_en, explanation_en). Leave _hi and _as as empty strings "".';
  }
  if (cfg.includeAssamese) {
    return 'Provide English (_en), Hindi (_hi), and Assamese (_as) fields for every question, option, and explanation.';
  }
  return 'Provide English (_en) and Hindi (_hi) fields for every question, option, and explanation. Leave _as as empty strings "".';
}

function buildAiPrompt({ subKey, cfg, count, headlines = [] }) {
  const langClause = getLangInstructionClause(cfg);

  const sourceBlock = headlines.length > 0
    ? `Use ONLY verifiable facts grounded in these recent news headlines/snippets (do NOT invent dates, names, or figures outside them):\n${headlines.map((h, i) => `${i + 1}. ${h.title}${h.description ? ' — ' + h.description : ''} (${h.pubDate || 'recent'})`).join('\n')}`
    : `Generate authentic Indian competitive-exam MCQs (ADRE, SSC, Railways, APSC, Banking standard) on: ${cfg.focus}. Vary subtopics broadly without repeating clichés.`;

  return `Create ${count} high-quality exam-level multiple-choice questions for "${cfg.title}" (category key: ${subKey}).
${sourceBlock}

Quality Rules:
- Test genuine conceptual, current-affairs, or exam-pattern understanding rather than trivial trivia.
- Provide exactly 4 distinct, plausible options of similar length and grammar so the answer is never obvious.
- Balance correct randomly across "a", "b", "c", "d".
- Never use "All of the above" / "None of the above" unless strictly essential.
- ${langClause}
- Include a crisp 1-2 sentence explanation explaining WHY the answer is correct.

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

function buildCoVerifyPrompt({ subKey, cfg, drafts, headlines = [], makerName }) {
  const langClause = getLangInstructionClause(cfg);
  const headlineBlock = headlines.length > 0
    ? `Reference headlines from the past 7 days (verify news accuracy strictly against these):\n${headlines.map((h, i) => `${i + 1}. ${h.title}${h.description ? ' — ' + h.description : ''} (${h.pubDate || 'recent'})`).join('\n')}\n\n`
    : '';

  const compactDrafts = drafts.map((d, idx) => ({
    idx,
    questionText_en: d.questionText_en,
    a_en: d.a_en, b_en: d.b_en, c_en: d.c_en, d_en: d.d_en,
    questionText_hi: d.questionText_hi,
    a_hi: d.a_hi, b_hi: d.b_hi, c_hi: d.c_hi, d_hi: d.d_hi,
    questionText_as: d.questionText_as,
    a_as: d.a_as, b_as: d.b_as, c_as: d.c_as, d_as: d.d_as,
    correct: d.correct,
    draft_explanation_en: d.explanation_en,
    draft_explanation_hi: d.explanation_hi
  }));

  return `Perform strict Step-2 verification and write final exam-grade explanations for these ${drafts.length} draft MCQs generated by ${makerName} for "${cfg.title}" (${subKey}).

${headlineBlock}Your Two-Step Verification Duties:
1. FACT-CHECK & ANSWER CHECK: Solve each MCQ independently. If the marked "correct" option ("a"-"d") is wrong, fix "correct". If a question is factually wrong, outdated, ambiguous, or has multiple valid answers, set "keep": false and explain why in "reason".
2. WRITE EXPLANATIONS: Write a fresh, crisp 1-2 sentence exam explanation explaining WHY the correct answer is right (and ruling out the closest distractor when helpful).
3. LANGUAGE COMPLETENESS: ${langClause} If any required translation field in the draft is missing or awkward, supply the corrected field; otherwise you may omit unchanged question/option text or echo it cleanly.

Draft MCQs:
${JSON.stringify(compactDrafts)}

Return strictly valid JSON:
{
  "reviews": [
    {
      "idx": 0,
      "keep": true,
      "reason": "verified",
      "correct": "a",
      "explanation_en": "...",
      "explanation_hi": "...",
      "explanation_as": "..."
    }
  ]
}`;
}

async function verifyAndEnrichBatch({ subKey, cfg, drafts, headlines, maker, verifier }) {
  const verifierSystemPrompt =
    'You are an independent chief exam reviewer for UPSC, APSC, SSC, IBPS, RRB, and ADRE mock tests. Your job is to fact-check draft MCQs from another AI, reject flawed questions, fix wrong answer keys, and write crystal-clear explanations. Respond strictly in valid JSON.';

  const BATCH_SIZE = 15;
  const verifiedItems = [];
  let rejectedCount = 0;

  for (let start = 0; start < drafts.length; start += BATCH_SIZE) {
    const slice = drafts.slice(start, start + BATCH_SIZE);
    const prompt = buildCoVerifyPrompt({ subKey, cfg, drafts: slice, headlines, makerName: maker });
    const rawReviewText = await callProviderJson(verifier, verifierSystemPrompt, prompt, 0.25);
    const reviews = parseReviewsJson(rawReviewText);
    const reviewMap = new Map();
    for (const r of reviews) {
      if (r && Number.isInteger(r.idx)) reviewMap.set(r.idx, r);
    }

    slice.forEach((draft, localIdx) => {
      const review = reviewMap.get(localIdx);
      if (review && review.keep === false) {
        rejectedCount++;
        return;
      }

      const merged = { ...draft, aiMaker: maker, aiVerifier: verifier };
      if (review) {
        const maybeCopy = [
          'questionText_en', 'questionText_hi', 'questionText_as',
          'a_en', 'b_en', 'c_en', 'd_en',
          'a_hi', 'b_hi', 'c_hi', 'd_hi',
          'a_as', 'b_as', 'c_as', 'd_as',
          'explanation_en', 'explanation_hi', 'explanation_as'
        ];
        for (const field of maybeCopy) {
          const val = typeof review[field] === 'string' ? review[field].trim() : '';
          if (val) merged[field] = val;
        }
        const fixedAns = String(review.correct || '').toLowerCase().trim();
        if (VALID_ANSWERS.has(fixedAns)) merged.correct = fixedAns;
      }

      const check = validateQuestion(merged, cfg);
      if (check.ok) {
        verifiedItems.push(check.question);
      } else {
        rejectedCount++;
      }
    });
  }

  console.log(`[${subKey}] co-verify (${maker} -> ${verifier}): ${drafts.length} drafted -> ${verifiedItems.length} verified, ${rejectedCount} rejected`);
  return verifiedItems;
}

async function generateVerifiedQuestions({ subKey, cfg, count, headlines = [], subjectIndex = 0 }) {
  const { maker, verifier } = resolveAiPair(subjectIndex);
  if (!maker) return { items: [], aiPipeline: 'none' };

  const makerSystemPrompt =
    'You are a senior Indian competitive exam question setter (UPSC, APSC, SSC, IBPS, RRB, ADRE). Write accurate, tricky-yet-fair MCQs with closely matched, plausible distractors of similar length and clear 1-2 line explanations. Always respond strictly in valid JSON.';
  const makerPrompt = buildAiPrompt({ subKey, cfg, count, headlines });

  let actualMaker = maker;
  let rawDrafts = null;
  try {
    const rawText = await callProviderJson(maker, makerSystemPrompt, makerPrompt, 0.4);
    rawDrafts = parseQuestionsJson(rawText);
  } catch (err) {
    console.warn(`[${subKey}] maker ${maker} failed: ${err.message}`);
    if (verifier) {
      actualMaker = verifier;
      const rawText = await callProviderJson(verifier, makerSystemPrompt, makerPrompt, 0.4);
      rawDrafts = parseQuestionsJson(rawText);
    } else {
      throw err;
    }
  }

  const validDrafts = [];
  for (const item of rawDrafts || []) {
    const check = validateQuestion(item, cfg);
    if (check.ok) validDrafts.push(check.question);
  }

  if (validDrafts.length === 0) {
    return { items: [], aiPipeline: `${actualMaker}-empty` };
  }

  if (verifier && verifier !== actualMaker) {
    try {
      const verified = await verifyAndEnrichBatch({
        subKey,
        cfg,
        drafts: validDrafts,
        headlines,
        maker: actualMaker,
        verifier
      });
      if (verified.length > 0) {
        return { items: verified, aiPipeline: `${actualMaker}->${verifier}` };
      }
      console.warn(`[${subKey}] co-verify (${verifier}) kept 0 items; keeping validated drafts from ${actualMaker}`);
    } catch (err) {
      console.warn(`[${subKey}] co-verify (${verifier}) failed (${err.message}); keeping validated drafts from ${actualMaker}`);
    }
  }

  return {
    items: validDrafts.map(q => ({ ...q, aiMaker: actualMaker })),
    aiPipeline: `${actualMaker}-only`
  };
}

async function fetchRecentStems(db, subKey, preserveNumbers = false, cfg = {}) {
  const stems = new Set();
  if (!db) return stems;
  const snap = await db.collection('questions')
    .where('exam', '==', EXAM_ID)
    .where('subCategory', '==', subKey)
    .limit(200)
    .get();
  snap.forEach(doc => {
    const s = normalizeStem(getQuestionStemText(doc.data(), cfg), preserveNumbers);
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

async function publishWeeklySet(store, { subKey, cfg, weekMeta, questionsList, aiPipeline }) {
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
      ...(aiPipeline ? { aiPipeline } : {}),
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

async function prepareNewsSubject(subKey, cfg, count, recentStems, subjectIndex = 0) {
  const headlines = await fetchTopicHeadlines(subKey, 20);
  console.log(`[${subKey}] fetched ${headlines.length} RSS headlines`);
  if (headlines.length < 5) {
    return { items: [], reason: `insufficient RSS headlines (${headlines.length})` };
  }

  if (!hasAnyAiKey()) {
    return { items: [], headlinesCount: headlines.length, reason: 'OPENROUTER_API_KEY / GEMINI_API_KEY not set' };
  }

  const res = await generateVerifiedQuestions({
    subKey,
    cfg,
    count: count + 5,
    headlines,
    subjectIndex
  });
  const valid = dedupeQuestions(res.items || [], recentStems, false, cfg).slice(0, count);
  return {
    items: valid,
    headlinesCount: headlines.length,
    aiPipeline: res.aiPipeline,
    reason: valid.length ? 'ok' : 'failed validation'
  };
}

async function topUpPoolIfNeeded(store, subKey, cfg, forceSeed, dryRun = false, subjectIndex = 0) {
  const { db, FieldValue } = store || {};
  let unusedSnap = db
    ? await db.collection('weekly_bank')
        .where('subCategory', '==', subKey)
        .where('usedWeek', '==', null)
        .limit(BANK_TARGET_SIZE)
        .get()
    : { size: 0, docs: [] };

  const needTopUp = forceSeed || unusedSnap.size < BANK_LOW_WATERMARK;
  if (!needTopUp) return { docs: unusedSnap.docs, aiPipeline: cfg.track === 'parametric' ? 'parametric' : 'weekly_bank' };

  const toAdd = Math.max(15, BANK_TARGET_SIZE - unusedSnap.size);
  let generated = [];
  let aiPipeline = cfg.track === 'parametric' ? 'parametric' : 'weekly_bank';

  if (cfg.track === 'parametric') {
    generated = generateParametricBatch(subKey, toAdd);
  } else if (cfg.track === 'ai_bank' && hasAnyAiKey()) {
    const res = await generateVerifiedQuestions({
      subKey,
      cfg,
      count: Math.min(toAdd, 25),
      subjectIndex
    });
    generated = res.items || [];
    aiPipeline = res.aiPipeline;
  }

  if (generated.length === 0) return { docs: unusedSnap.docs, aiPipeline };

  const isParametric = cfg.track === 'parametric';
  const recentStems = await fetchRecentStems(db, subKey, isParametric, cfg);
  unusedSnap.docs.forEach(d => recentStems.add(normalizeStem(getQuestionStemText(d.data(), cfg), isParametric)));
  const valid = dedupeQuestions(generated, recentStems, isParametric, cfg);

  if (dryRun) {
    return {
      docs: [...unusedSnap.docs.map(d => ({ data: () => d.data(), ref: d.ref })), ...valid.map(q => ({ data: () => q, ref: null }))],
      aiPipeline
    };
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
    console.log(`[${subKey}] topped up ${valid.length} items into weekly_bank (${aiPipeline})`);
  }
  return { docs: unusedSnap.docs, aiPipeline };
}

async function prepareBankSubject(store, subKey, cfg, count, weekMeta, opts, subjectIndex = 0) {
  if (!store) {
    if (cfg.track === 'parametric') {
      const items = generateParametricBatch(subKey, count);
      return { items, source: 'parametric-dry-run', aiPipeline: 'parametric' };
    }
    if (hasAnyAiKey()) {
      const res = await generateVerifiedQuestions({ subKey, cfg, count, subjectIndex });
      const valid = dedupeQuestions(res.items || [], new Set(), false, cfg).slice(0, count);
      return { items: valid, source: 'ai-dry-run', aiPipeline: res.aiPipeline };
    }
    return { items: [], source: 'skipped (no Firestore / AI API key in dry-run)', aiPipeline: 'none' };
  }

  const { db } = store;
  const topUpRes = await topUpPoolIfNeeded(store, subKey, cfg, opts.seedBank, opts.dryRun, subjectIndex);
  const unusedDocs = topUpRes.docs;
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
  const recentStems = await fetchRecentStems(db, subKey, isParametric, cfg);
  const validItems = [];
  const pickedRefs = [];
  for (const docSnap of chosenDocs) {
    const v = validateQuestion(docSnap.data(), cfg);
    if (!v.ok) continue;
    const stem = normalizeStem(getQuestionStemText(v.question, cfg), isParametric);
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

  return {
    items: validItems.slice(0, count),
    source: `weekly_bank (${validItems.length})`,
    aiPipeline: topUpRes.aiPipeline
  };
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
  let aiSubjectIndex = 0;

  // Process regular subjects first, then Mega GS (`gk`)
  const orderedKeys = [
    ...targetKeys.filter(k => k !== 'gk'),
    ...targetKeys.filter(k => k === 'gk')
  ];

  for (const subKey of orderedKeys) {
    const cfg = SUBJECT_CONFIG[subKey];
    const currentAiIdx = (cfg.track === 'news' || cfg.track === 'ai_bank') ? aiSubjectIndex++ : 0;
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
            await publishWeeklySet(store, { subKey, cfg, weekMeta, questionsList: combined.slice(0, opts.count), aiPipeline: 'mega_gs' });
          }
          report.push({ subKey, status: opts.dryRun ? 'dry-ok' : 'published', count: Math.min(combined.length, opts.count), aiPipeline: 'mega_gs' });
        } else {
          report.push({ subKey, status: 'skipped', reason: `collected ${combined.length} GS items` });
        }
        continue;
      }

      if (cfg.track === 'news') {
        const recentStems = await fetchRecentStems(store?.db, subKey, false, cfg);
        const res = await prepareNewsSubject(subKey, cfg, opts.count, recentStems, currentAiIdx);
        if (res.items.length >= MIN_PUBLISH_QUESTIONS) {
          if (!opts.dryRun && store) {
            await publishWeeklySet(store, { subKey, cfg, weekMeta, questionsList: res.items, aiPipeline: res.aiPipeline });
          }
          report.push({ subKey, status: opts.dryRun ? 'dry-ok' : 'published', count: res.items.length, aiPipeline: res.aiPipeline, headlines: res.headlinesCount });
        } else {
          report.push({ subKey, status: 'skipped', reason: res.reason, headlines: res.headlinesCount || 0 });
        }
        continue;
      }

      // Parametric or AI Bank track
      const res = await prepareBankSubject(store, subKey, cfg, opts.count, weekMeta, opts, currentAiIdx);
      if (['history_culture', 'polity', 'geography', 'general_science', 'economy_budget'].includes(subKey)) {
        gsBuckets.set(subKey, res.items);
      }

      if (res.items.length >= MIN_PUBLISH_QUESTIONS) {
        if (!opts.dryRun && store) {
          await publishWeeklySet(store, { subKey, cfg, weekMeta, questionsList: res.items, aiPipeline: res.aiPipeline });
        }
        report.push({ subKey, status: opts.dryRun ? 'dry-ok' : 'published', count: res.items.length, aiPipeline: res.aiPipeline, source: res.source });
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
