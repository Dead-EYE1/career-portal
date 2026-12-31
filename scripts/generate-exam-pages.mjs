import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const OUT_DIR = path.join(ROOT, 'mock-test', 'exams');

const EXAM_PAGES = [
  {
    slug: 'assam-police',
    shortName: 'Assam Police',
    badge: 'SLPRB ASSAM • 2027 CBT',
    title: 'Assam Police Constable & SI Free Mock Test 2027 | MockOla by NJ Hub',
    h1: 'Assam Police Free Mock Test 2027 (Constable AB/UB & SI)',
    description: 'Practice free Assam Police Constable AB/UB & Sub-Inspector (SLPRB) mock tests and previous year OMR/CBT papers on MockOla by NJ Hub. Includes Assamese, English & Bengali support with official +0.5 / +1 marking.',
    keywords: 'Assam Police mock test 2027, SLPRB Assam mock test, Assam Police Constable question paper, অসম পুলিচ মক টেষ্ট, Assam Police SI mock test, MockOla Assam Police',
    regionalLine: 'Assam & Northeast Aspirants: Practice bilingual sets including Assamese (অসম পুলিচ মক টেষ্ট), English & Bengali.',
    targetQuery: 'exam=assam_police',
    overview: 'Preparing for the SLPRB Assam Police Constable (AB/UB) and Sub-Inspector (SI) recruitment drive in 2027 requires speed in Assam History, Geography, Logical Reasoning, and Elementary Arithmetic. MockOla provides full-length papers and previous year shift sets patterned on real SLPRB question papers so you can check your accuracy before exam day.',
    stats: [
      { label: 'Constable (AB/UB)', val: '+0.5 Marks / Question · No Negative Marking' },
      { label: 'Sub-Inspector (SI)', val: '+1 Mark / Question · −0.5 Negative Marking' },
      { label: 'Languages', val: 'Assamese, English, Bengali & Bodo' },
      { label: 'Paper Types', val: 'Full Mock Tests, Subject Sets & Previous Year OMR Papers' }
    ],
    syllabus: [
      'Elementary Arithmetic & Quantitative Reasoning',
      'Assam History, Culture, Polity & Geography',
      'General Awareness & Current Affairs (Assam + National)',
      'Logical Reasoning & Mental Ability',
      'General English & Comprehension'
    ],
    faqs: [
      {
        q: 'Is MockOla Assam Police Mock Test free for all students?',
        a: 'Yes. All Assam Police Constable AB/UB, SI, and SLPRB previous year practice tests on MockOla by NJ Hub (newjobupdates.in/mockola) are 100% free.'
      },
      {
        q: 'What is the negative marking in Assam Police mock tests?',
        a: 'MockOla follows the official SLPRB marking scheme: Assam Police Constable carries +0.5 marks per correct answer with zero negative marking, while Sub-Inspector (SI) carries +1 mark and −0.5 penalty.'
      },
      {
        q: 'Are questions available in Assamese language?',
        a: 'Yes. You can switch between English, Assamese (অসমীয়া), Bengali, and Bodo directly inside the instructions screen or live exam header.'
      }
    ]
  },
  {
    slug: 'adre',
    shortName: 'ADRE Grade 3 & 4',
    badge: 'SLRC ASSAM • GRADE III & IV',
    title: 'ADRE Grade 3 & 4 Free Mock Test 2027 | ADRE PYQ — MockOla by NJ Hub',
    h1: 'ADRE Grade 3 & Grade 4 Free Mock Test 2027 & PYQ Papers',
    description: 'Practice free timed ADRE Grade 3 & 4 CBT mock tests and 2022–2026 previous year question papers (ADRE প্ৰশ্নকাকত) on MockOla by NJ Hub with +1 / −0.25 marking and bilingual Assamese/English support.',
    keywords: 'ADRE mock test 2027, ADRE Grade 3 mock test, ADRE Grade 4 question paper, ADRE প্ৰশ্নকাকত, ADRE মক টেষ্ট, SLRC Assam mock test, MockOla ADRE',
    regionalLine: 'Bilingual Assam Practice: Includes Assamese (ADRE মক টেষ্ট & ADRE প্ৰশ্নকাকত), English, Bengali & Bodo.',
    targetQuery: 'exam=adre',
    overview: 'Assam Direct Recruitment Examination (ADRE Grade 3 and Grade 4 by SLRC Assam) tests lakhs of candidates across Social Studies, General Mathematics, Logical Reasoning, Assam GK, and English Comprehension. MockOla lets you practice full-length ADRE papers and past shift sets with instant net score calculation and detailed bilingual solutions.',
    stats: [
      { label: 'Official Marking', val: '+1 Mark Correct · −0.25 Negative Marking' },
      { label: 'Paper Duration', val: '120 Mins (HSLC/HS) · 150 Mins (Bachelor Degree)' },
      { label: 'Languages', val: 'English, Assamese (অসমীয়া), Bengali & Bodo' },
      { label: 'Modes', val: 'Timed Exam Mode & No-Timer Study Mode' }
    ],
    syllabus: [
      'Social Studies, Indian & Assam History & Geography',
      'General Knowledge & Assam Current Affairs',
      'General Mathematics (Class 10 & Bachelor Level)',
      'Mental Ability & Logical Reasoning',
      'General English Reading & Grammar'
    ],
    faqs: [
      {
        q: 'Does MockOla cover both ADRE Grade 3 and Grade 4 patterns?',
        a: 'Yes. MockOla includes ADRE full-length mock tests, subject drills, and previous year shift papers covering HSLC, HS, and Graduate-level SLRC syllabi.'
      },
      {
        q: 'What marking rule does MockOla use for ADRE?',
        a: 'MockOla applies +1 mark for every correct answer and deducts −0.25 marks for each incorrect response, matching the negative marking pattern.'
      },
      {
        q: 'Can I read ADRE previous year questions without a timer?',
        a: 'Yes. Select Study Mode on MockOla to browse questions with step-by-step explanations and zero time pressure.'
      }
    ]
  },
  {
    slug: 'ssc-gd',
    shortName: 'SSC GD Constable',
    badge: 'SSC CENTRAL GOVT • 2027 CBT',
    title: 'SSC GD Constable Free Mock Test 2027 (Hindi/English) | MockOla by NJ Hub',
    h1: 'SSC GD Constable Free Mock Test 2027 & Shift PYQs',
    description: 'Attempt free SSC GD Constable 2027 online CBT mock tests and 2023–2026 previous year shift papers in Hindi, English, Assamese & Bengali on MockOla. Includes 15-min sectional & subject tests.',
    keywords: 'SSC GD mock test 2027, SSC GD free CBT test, एसएससी जीडी मॉक टेस्ट, SSC GD constable previous year paper, SSC GD Assamese mock test, MockOla SSC GD',
    regionalLine: 'Multilingual SSC GD CBT: Practice in English, Hindi (एसएससी जीडी मॉक टेस्ट), Assamese & Bengali.',
    targetQuery: 'exam=ssc_gd',
    overview: 'SSC GD Constable (CAPFs, NIA, SSF & Rifleman GD in Assam Rifles) evaluates speed and accuracy across 80 questions in 60 minutes. MockOla mirrors the official CBT workstation with 15-minute sectional timers (plus customizable 10–45 minute or No-Timer options on subject-wise sets) and official +2 / −0.25 marking.',
    stats: [
      { label: 'Official Marking', val: '+2 Marks Correct · −0.25 Negative Marking' },
      { label: 'Official Timer', val: '60 Mins Total (15 Mins / Section) · Flexible Subject Timer' },
      { label: 'Subjects Covered', val: 'Reasoning, GK/GA, Elementary Maths & English / Hindi' },
      { label: 'Languages', val: 'English, Hindi, English+Hindi, Assamese & Bengali' }
    ],
    syllabus: [
      'General Intelligence & Reasoning (Analogies, Series, Coding-Decoding)',
      'General Knowledge & General Awareness (Static GK + Current Affairs)',
      'Elementary Mathematics (Percentage, Ratio, Profit/Loss, Mensuration)',
      'English or Hindi Grammar, Cloze Test & Vocabulary'
    ],
    faqs: [
      {
        q: 'How is SSC GD scoring calculated on MockOla?',
        a: 'Each correct answer awards +2 marks and every wrong answer carries a −0.25 negative penalty, matching the official SSC GD Constable CBT pattern.'
      },
      {
        q: 'Are SSC GD mock tests available in Hindi and Assamese?',
        a: 'Yes. MockOla supports English, Hindi, Bilingual (English + Hindi), Assamese, and Bengali where translations are available.'
      },
      {
        q: 'Can I change the timer for SSC GD subject-wise tests?',
        a: 'Yes. Subject-wise tests default to 15 minutes matching SSC sectional pacing, and you can pick 10m, 20m, 30m, 45m, or No Timer on the instructions screen.'
      }
    ]
  },
  {
    slug: 'ssc-cgl',
    shortName: 'SSC CGL',
    badge: 'SSC GRADUATE • TIER-I & TIER-II',
    title: 'SSC CGL Free Mock Test 2027 (Tier-I & Tier-II) | MockOla by NJ Hub',
    h1: 'SSC CGL 2027 Free Mock Test (Tier-I, Tier-II & PYQ Papers)',
    description: 'Practice free SSC CGL 2027 Tier-I (+2/−0.5) & Tier-II (+3/−1) CBT mock tests, Quant, Reasoning, English & GK tests with rendered math fractions & exponents on MockOla.',
    keywords: 'SSC CGL mock test 2027, SSC CGL Tier 1 free mock test, SSC CGL Tier 2 CBT test, SSC CGL PYQ paper, MockOla SSC CGL',
    regionalLine: 'Bilingual SSC CGL CBT: Clean English & Hindi dual display with formatted mathematical equations.',
    targetQuery: 'exam=ssc_cgl',
    overview: 'SSC Combined Graduate Level (CGL) demands razor-sharp calculation speed in Tier-I and strict session management in Tier-II. MockOla features both Tier-I 15-minute sectional timing (+2 / −0.5) and authentic Tier-II multi-session timers (60m + 60m + 15m with +3 / −1 marking) plus clean stacked fractions and exponents.',
    stats: [
      { label: 'Tier-I Marking', val: '+2 Marks Correct · −0.5 Negative Marking' },
      { label: 'Tier-II Marking', val: '+3 Marks Correct · −1 Negative Marking' },
      { label: 'Timing Structure', val: 'Tier-I: 60m (15m/sec) · Tier-II: 60m + 60m + 15m Sessions' },
      { label: 'Languages', val: 'English, Hindi & English + Hindi Bilingual' }
    ],
    syllabus: [
      'Quantitative Aptitude (Algebra, Trigonometry, Geometry, DI, Arithmetic)',
      'General Intelligence & Reasoning (Puzzles, Syllogism, Mirror/Paper Folding)',
      'English Comprehension (Error Spotting, Narration, Active/Passive, Cloze)',
      'General Awareness & Tier-II Computer Knowledge'
    ],
    faqs: [
      {
        q: 'Does MockOla support separate SSC CGL Tier-I and Tier-II patterns?',
        a: 'Yes. Tier-I papers run +2 / −0.5 with 60-minute overall or 15-minute sectional timers, while Tier-II papers automatically switch to Section I/II/III timed sessions with +3 / −1 marking.'
      },
      {
        q: 'Are SSC CGL subject-wise tests timed at 15 minutes?',
        a: 'Yes, matching SSC sectional speed (15 min default), with optional timer presets on the instructions screen.'
      }
    ]
  },
  {
    slug: 'rrb-ntpc',
    shortName: 'RRB NTPC & Railways',
    badge: 'INDIAN RAILWAYS • CBT-1 & CBT-2',
    title: 'RRB NTPC & Group D Free Mock Test 2027 | MockOla by NJ Hub',
    h1: 'RRB NTPC, Group D & ALP Free CBT Mock Test 2027',
    description: 'Attempt free Railway RRB NTPC, Group D, ALP & RPF CBT mock tests and shift papers with official +1 / −1/3 negative marking and 90-minute timer on MockOla by NJ Hub.',
    keywords: 'RRB NTPC mock test 2027, RRB Group D free mock test, Railway CBT mock test, आरआरबी एनटीपीसी मॉक टेस्ट, RRB ALP mock test, MockOla Railways',
    regionalLine: 'Bilingual Railway CBT: Switch anytime between English, Hindi (आरआरबी एनटीपीसी मॉक टेस्ट) or English+Hindi.',
    targetQuery: 'exam=railways&sub=rrb_ntpc',
    overview: 'Railway Recruitment Board (RRB) exams like NTPC (Graduate & UG), Group D, ALP, Technician, and RPF strictly penalize guesswork with 1/3 negative marking. MockOla replicates the official 90-minute CBT-1 environment (60 minutes for ALP/JE) with exact +1 / −0.33 (1/3) fractional negative scoring.',
    stats: [
      { label: 'Official Marking', val: '+1 Mark Correct · −1/3 (−0.33) Negative Marking' },
      { label: 'Official Duration', val: '90 Mins (NTPC/Group D/RPF) · 60 Mins (ALP CBT-1)' },
      { label: 'Posts Covered', val: 'RRB NTPC, Group D, ALP, Technician, JE & RPF' },
      { label: 'Languages', val: 'English, Hindi & English + Hindi' }
    ],
    syllabus: [
      'Mathematics (Number System, Time & Work, Mensuration, SI/CI, Algebra)',
      'General Intelligence & Reasoning (Syllogism, Venn Diagrams, Data Sufficiency)',
      'General Awareness & General Science (NCERT Physics, Chemistry & Life Science)'
    ],
    faqs: [
      {
        q: 'Does MockOla apply exact 1/3 negative marking for RRB NTPC?',
        a: 'Yes. Every wrong answer on Railway (RRB) tests deducts exact 1/3 (0.333...) marks, and every right answer adds +1 mark.'
      },
      {
        q: 'Can I save Railway mock tests for offline practice?',
        a: 'Yes. Use the "Save Offline" button on any test card to download questions and diagrams for practice without internet.'
      }
    ]
  },
  {
    slug: 'banking',
    shortName: 'Banking (IBPS, RRB & SBI)',
    badge: 'IBPS • RRB • SBI • 2027 CBT',
    title: 'Banking Free Mock Test 2027 (RRB Clerk, PO, IBPS & SBI) | MockOla',
    h1: 'IBPS RRB Clerk, PO, IBPS & SBI Free CBT Mock Tests 2027',
    description: 'Practice realistic split-screen Banking CBT mock tests for IBPS RRB Clerk (25m Reasoning / 20m Maths), RRB PO, IBPS PO/Clerk & SBI PO with official +1 / −0.25 marking on MockOla.',
    keywords: 'RRB Clerk free mock test 2027, IBPS PO mock test, SBI Clerk mock test, Banking CBT interface online free, MockOla Banking',
    regionalLine: 'Real IBPS Split-Screen Workstation: Left-pane puzzles & DI charts paired with right-pane questions.',
    targetQuery: 'exam=banking',
    overview: 'MockOla’s Banking CBT workstation replicates the real IBPS exam interface—including the question-palette legend badges, split-screen puzzle/DI layout, 5 options (A–E), and official sectional lockouts (such as 25 min Reasoning / 20 min Maths for IBPS RRB Prelims and 20 min/section for IBPS & SBI Prelims).',
    stats: [
      { label: 'Prelims Marking', val: '+1 Mark Correct · −0.25 Negative Marking' },
      { label: 'Sectional Timers', val: 'RRB Prelims: 25m Reas / 20m Math · IBPS/SBI: 20m / Section' },
      { label: 'Mains Support', val: 'RRB Mains (1.25 / 0.5 / 1 marks) & IBPS/SBI PO/Clerk Mains' },
      { label: 'Options Layout', val: '5 Options (A–E) with Bilingual Hindi/English Toggle' }
    ],
    syllabus: [
      'Reasoning Ability (Floor/Month Puzzles, Seating Arrangement, Syllogism, Inequalities)',
      'Quantitative Aptitude / Numerical Ability (Simplification, Quadratic, DI Sets, Arithmetic)',
      'English / Hindi Language (Reading Comprehension, Cloze Test, Para Jumbles)',
      'Banking & Financial Awareness & Computer Knowledge (for Mains)'
    ],
    faqs: [
      {
        q: 'Does MockOla have the 25-min Reasoning and 20-min Quant RRB Prelims timer?',
        a: 'Yes. Selecting an IBPS RRB Clerk or RRB PO Prelims test automatically starts a locked 25-minute Reasoning timer followed by a 20-minute Numerical Ability timer.'
      },
      {
        q: 'Are Mains papers scored differently from Prelims?',
        a: 'Yes. MockOla automatically detects RRB/IBPS/SBI Mains tests and applies section-wise Mains marks and sectional timers.'
      }
    ]
  },
  {
    slug: 'apsc-cce',
    shortName: 'APSC CCE',
    badge: 'ASSAM PSC • GS PAPER I & CSAT',
    title: 'APSC CCE Prelims GS & CSAT Free Mock Test 2027 | MockOla by NJ Hub',
    h1: 'APSC CCE (ACS / APS) Prelims GS Paper-I & CSAT Mock Tests 2027',
    description: 'Practice free APSC Combined Competitive Examination (CCE) Prelims GS Paper-I (+2/−0.5) & CSAT Paper-II (+2.5/−0.625) multi-statement mock tests with Assam GK on MockOla.',
    keywords: 'APSC CCE mock test 2027, APSC Prelims GS Paper 1 test, APSC CSAT mock test, Assam civil service mock test, MockOla APSC',
    regionalLine: 'Statement-Style Civil Services UI: Formatted multi-statement questions with Assam & Northeast focus.',
    targetQuery: 'exam=apsc_cce',
    overview: 'Assam Public Service Commission (APSC) Combined Competitive Examination requires thorough command of Indian Polity, Economy, History, Assam-specific current events (30–35% weightage), and CSAT comprehension. MockOla formats multi-statement APSC & UPSC-style questions cleanly and scores GS Paper-I and CSAT Paper-II using official APSC weights.',
    stats: [
      { label: 'GS Paper-I Marking', val: '+2 Marks Correct · −0.5 Negative Marking' },
      { label: 'CSAT Paper-II', val: '+2.5 Marks Correct · −0.625 Negative Marking' },
      { label: 'Duration', val: '120 Mins Combined Prelims · 180 Mins Mains' },
      { label: 'Languages', val: 'English & Assamese (অসমীয়া) Support' }
    ],
    syllabus: [
      'Current Events of National, International & Assam Importance',
      'History of India, Indian National Movement & Ahom / Assam History',
      'Indian & Assam Geography, Ecology, Biodiversity & Climate Change',
      'Indian Polity, Governance, Constitution & Panchayati Raj',
      'CSAT Comprehension, Logical Reasoning & Quantitative Numeracy'
    ],
    faqs: [
      {
        q: 'What negative marking is used for APSC CCE on MockOla?',
        a: 'GS Paper-I uses +2 / −0.5 (1/4th penalty) and CSAT Paper-II uses +2.5 / −0.625 over a 120-minute Prelims exam timer.'
      },
      {
        q: 'Does APSC MockOla include Assam-specific current affairs?',
        a: 'Yes, alongside full APSC Prelims GS tests, you can also practice weekly Assam & NE Pulse quizzes refreshed every Sunday.'
      }
    ]
  },
  {
    slug: 'rrb-clerk',
    shortName: 'IBPS RRB Clerk',
    badge: 'IBPS RRB • OFFICE ASSISTANT 2027',
    title: 'IBPS RRB Clerk Prelims & Mains Free Mock Test 2027 | MockOla',
    h1: 'IBPS RRB Clerk (Office Assistant) Prelims & Mains Mock Tests 2027',
    description: 'Practice free IBPS RRB Clerk Prelims (25m Reasoning / 20m Maths) & Mains CBT mock tests in English and Hindi on MockOla by NJ Hub with real IBPS palette & +1 / −0.25 marking.',
    keywords: 'RRB Clerk free mock test 2027, IBPS RRB Office Assistant mock test, RRB Clerk Prelims 25 min reasoning timer, RRB Clerk Mains mock test, MockOla RRB Clerk',
    regionalLine: 'Real IBPS RRB Clock & UI: Locked 25m Reasoning + 20m Numerical Ability sectional timers matching exam day.',
    targetQuery: 'exam=banking&sub=rrb_clerk',
    overview: 'IBPS RRB Office Assistant (Clerk) demands extreme speed across 80 questions in 45 minutes with sectional lockouts (25 minutes for Reasoning Ability and 20 minutes for Numerical Ability). MockOla provides both Prelims full mocks and Mains papers with bilingual English/Hindi view and IBPS-authentic question palette indicators.',
    stats: [
      { label: 'Prelims Pattern', val: '25m Reasoning (40 Q) + 20m Numerical Ability (40 Q)' },
      { label: 'Prelims Marking', val: '+1 Mark Correct · −0.25 Negative Marking' },
      { label: 'Mains Scoring', val: '1.25 (Reas/Quant) · 0.5 (Computer) · 1 (GA/Eng/Hindi)' },
      { label: 'Languages', val: 'English & Hindi Bilingual Toggle' }
    ],
    syllabus: [
      'Reasoning Ability (Puzzles, Seating Arrangement, Syllogism, Alphanumeric Series)',
      'Numerical Ability (Simplification, Number Series, Quadratic Equations, DI)',
      'Mains: General Awareness, Computer Knowledge, English & Hindi Language'
    ],
    faqs: [
      {
        q: 'Does MockOla enforce the 25-min and 20-min RRB Clerk Prelims timers?',
        a: 'Yes. Selecting an RRB Clerk Prelims test locks section switching and runs 25 minutes for Reasoning followed by 20 minutes for Quant.'
      },
      {
        q: 'Does MockOla include IBPS RRB Clerk Mains mock tests?',
        a: 'Yes. Use the Prelims/Mains stage filter tabs in RRB Clerk to practice full Mains mocks and Reasoning Mains sectional tests.'
      }
    ]
  },
  {
    slug: 'ssc-chsl',
    shortName: 'SSC CHSL',
    badge: 'SSC 10+2 • TIER-I & TIER-II',
    title: 'SSC CHSL (10+2) Free Mock Test 2027 | MockOla by NJ Hub',
    h1: 'SSC CHSL 2027 Free Mock Test & Subject Practice Sets',
    description: 'Practice free SSC CHSL (LDC / DEO) 2027 Tier-I (+2/−0.5) & Tier-II (+3/−1) CBT mock tests, English, Quant & Reasoning sets on MockOla by NJ Hub.',
    keywords: 'SSC CHSL mock test 2027, SSC 10+2 LDC DEO free test, SSC CHSL Tier 1 CBT mock, MockOla SSC CHSL',
    regionalLine: 'Bilingual SSC CHSL CBT: Switch smoothly between English, Hindi & Bilingual modes.',
    targetQuery: 'exam=ssc_chsl',
    overview: 'SSC Combined Higher Secondary Level (CHSL) recruits LDC, JSA, and DEO posts across central ministries. MockOla mirrors the 60-minute Tier-I pattern (15 minutes per section, +2 / −0.5 marking) and 15-minute subject-wise sets for rapid accuracy drills.',
    stats: [
      { label: 'Tier-I Marking', val: '+2 Marks Correct · −0.5 Negative Marking' },
      { label: 'Tier-II Marking', val: '+3 Marks Correct · −1 Negative Marking' },
      { label: 'Timing Mode', val: '15 Mins / Section (Switchable to 60m Overall)' },
      { label: 'Subjects', val: 'English, General Intelligence, Quantitative Aptitude & GA' }
    ],
    syllabus: [
      'English Language (Spot the Error, Cloze Passage, Idioms, Active/Passive)',
      'General Intelligence (Coding-Decoding, Analogy, Figure Series)',
      'Quantitative Aptitude (Percentage, Geometry, Trigonometry, Mensuration)',
      'General Awareness & Static GK'
    ],
    faqs: [
      {
        q: 'Can I attempt SSC CHSL with either sectional or 60-min overall timer?',
        a: 'Yes. SSC CHSL allows switching between 15-min sectional timing and 60-min overall timing right on the instructions screen.'
      },
      {
        q: 'What is the negative marking on SSC CHSL Tier-I?',
        a: 'Every wrong response deducts −0.5 marks against +2 marks for each correct answer.'
      }
    ]
  },
  {
    slug: 'ssc-mts',
    shortName: 'SSC MTS & Havaldar',
    badge: 'SSC MATRIC • SESSION I & II',
    title: 'SSC MTS & Havaldar Free Mock Test 2027 & PYQ | MockOla',
    h1: 'SSC MTS & Havaldar 2027 Free CBT Mock Test (Session I & II)',
    description: 'Practice SSC MTS & Havaldar 2027 two-session CBT mock tests (No Negative in Session I, +3/−1 in Session II) and previous year papers on MockOla by NJ Hub.',
    keywords: 'SSC MTS mock test 2027, SSC Havaldar previous year paper, SSC MTS Session 1 Session 2 test, MockOla SSC MTS',
    regionalLine: 'Official Two-Session Timer: Session I (45m, Zero Negative) followed by Session II (45m, +3 / −1).',
    targetQuery: 'exam=ssc_mts',
    overview: 'SSC Multi-Tasking Staff (MTS) and Havaldar follows a distinct two-session pattern: Session I (Numerical & Reasoning) has 45 minutes with no negative marking, while Session II (General Awareness & English) has 45 minutes with −1 negative penalty per wrong answer. MockOla automates both sessions seamlessly.',
    stats: [
      { label: 'Session I (Math & Reas)', val: '+3 Marks · No Negative Marking · 45 Mins' },
      { label: 'Session II (GA & English)', val: '+3 Marks · −1 Negative Marking · 45 Mins' },
      { label: 'PYQ Support', val: 'Includes SSC MTS Previous Year Question Sets' },
      { label: 'Languages', val: 'English, Hindi & Bilingual Display' }
    ],
    syllabus: [
      'Session I: Numerical & Mathematical Ability, Reasoning Ability & Problem Solving',
      'Session II: General Awareness (History, Polity, Culture, Science) & English Comprehension'
    ],
    faqs: [
      {
        q: 'Does MockOla enforce zero negative marking in SSC MTS Session I?',
        a: 'Yes. Reasoning and Quantitative Aptitude in SSC MTS carry +3 marks and 0 penalty, while GA and English deduct −1 per wrong answer.'
      },
      {
        q: 'Are SSC MTS subject-wise sets 15 minutes long?',
        a: 'Yes, subject-wise practice sets default to 15 minutes with optional custom timer durations.'
      }
    ]
  },
  {
    slug: 'ssc-cpo',
    shortName: 'SSC CPO (SI)',
    badge: 'SSC CAPF & DELHI POLICE • SI',
    title: 'SSC CPO Sub-Inspector Free Mock Test 2027 | MockOla by NJ Hub',
    h1: 'SSC CPO (Delhi Police & CAPF SI) Mock Tests 2027',
    description: 'Practice SSC CPO Paper-I (+1/−0.25) & Paper-II English CBT mock tests and Quant/Reasoning speed boosters free on MockOla by NJ Hub.',
    keywords: 'SSC CPO mock test 2027, Delhi Police SI mock test, CAPF SI free CBT test, MockOla SSC CPO',
    regionalLine: 'Paper-I & Paper-II Coverage: Includes speed boosters and bilingual English/Hindi questions.',
    targetQuery: 'exam=ssc_cpo',
    overview: 'SSC Central Police Organisation (CPO) recruits Sub-Inspectors for Delhi Police and CAPFs (BSF, CISF, CRPF, ITBP, SSB). MockOla supports Paper-I (200 questions, +1 / −0.25) and Paper-II English tests alongside focused speed drills.',
    stats: [
      { label: 'Marking Scheme', val: '+1 Mark Correct · −0.25 Negative Marking' },
      { label: 'Paper Structure', val: 'Paper-I (120m Combined or 15m/sec) · Paper-II (120m English)' },
      { label: 'Subjects', val: 'Reasoning, General Knowledge, Quant & English Comprehension' },
      { label: 'Speed Drills', val: '15-Min Subject-Wise & Speed Boosters' }
    ],
    syllabus: [
      'General Intelligence & Reasoning (Verbal + Non-Verbal)',
      'General Knowledge & Current Affairs',
      'Quantitative Aptitude (Arithmetic, Geometry, Trigonometry, Mensuration)',
      'English Comprehension (Paper-I & intensive Paper-II)'
    ],
    faqs: [
      {
        q: 'What marking rule applies in SSC CPO mock tests?',
        a: 'Every right answer earns +1 mark and each incorrect option deducts −0.25 marks.'
      },
      {
        q: 'Are Paper-II English tests automatically timed for 120 minutes?',
        a: 'Yes, Paper-II / Mains English tests are detected automatically and run on a 120-minute English timer.'
      }
    ]
  },
  {
    slug: 'assam-tet',
    shortName: 'Assam TET & CTET',
    badge: 'TEACHING EXAMS • LP, UP & GT/PGT',
    title: 'Assam TET (LP/UP) & CTET Free Mock Test 2027 & PYQ | MockOla',
    h1: 'Assam TET (Lower & Upper Primary), GT/PGT & CTET Mock Tests',
    description: 'Practice free Assam TET (LP/UP), Graduate Teacher (GT/PGT), and CTET Child Development, Pedagogy, English & Assamese PYQ papers with zero negative marking on MockOla.',
    keywords: 'Assam TET mock test 2027, Assam TET LP UP previous year paper, CTET free mock test, অসম টেট মক টেষ্ট, MockOla TET',
    regionalLine: 'Zero Negative Marking Teaching CBT: Multilingual English, Assamese, Bengali & Bodo support.',
    targetQuery: 'exam=assam_tet',
    overview: 'Assam Teacher Eligibility Test (LP & UP), High School GT/PGT, and CTET emphasize Child Development & Pedagogy alongside language comprehension and Mathematics/Environmental Studies. MockOla mirrors the official zero-negative-marking +1 scoring and includes real PYQ sets.',
    stats: [
      { label: 'Official Marking', val: '+1 Mark Correct · No Negative Marking' },
      { label: 'Exam Duration', val: '150 Mins Combined Full Paper' },
      { label: 'Categories', val: 'Assam TET (LP/UP), GT/PGT & CTET Paper I & II' },
      { label: 'Languages', val: 'English, Assamese (অসমীয়া), Bengali & Bodo' }
    ],
    syllabus: [
      'Child Development & Pedagogy (CDP & Inclusive Education)',
      'Language I (Assamese / Bengali / Bodo / Hindi) & Language II (English)',
      'Mathematics, Environmental Studies, Science & Social Studies'
    ],
    faqs: [
      {
        q: 'Is there any negative marking in Assam TET or CTET on MockOla?',
        a: 'No. Both Assam TET and CTET carry +1 mark per correct answer with zero negative penalty.'
      },
      {
        q: 'Are Assamese and Bodo languages supported for Assam TET?',
        a: 'Yes. Bilingual and regional language options (Assamese, Bengali, Bodo, Hindi, English) are supported per paper.'
      }
    ]
  },
  {
    slug: 'agniveer',
    shortName: 'Agniveer Defence',
    badge: 'ARMY • NAVY • AIR FORCE 2027',
    title: 'Agniveer Army, Navy & Air Force Free Mock Test 2027 | MockOla',
    h1: 'Agniveer Army (GD/Clerk/Tech), Navy & Air Force Mock Tests 2027',
    description: 'Practice free Agniveer Army GD (+2/−0.5), Army Clerk/Tech (+4/−1), Navy SSR/MR & Air Force Vayu CBT mock tests on MockOla by NJ Hub.',
    keywords: 'Agniveer Army GD mock test 2027, Agniveer Navy SSR MR test, Agniveer Vayu mock test, Indian Army CEE online test, MockOla Agniveer',
    regionalLine: 'Accurate Branch Marking: Automatically adjusts between GD (+2/−0.5), Tech/Clerk (+4/−1), and Navy/Vayu (+1/−0.25).',
    targetQuery: 'exam=agniveer',
    overview: 'Agnipath recruitment requires passing the Common Entrance Exam (CEE) first. MockOla supports Agniveer Army (GD, Technical, Clerk/SKT, Tradesman), Indian Navy SSR/MR, and Air Force Agniveer Vayu (X & Y Groups) with branch-accurate scoring.',
    stats: [
      { label: 'Army GD / Tradesman', val: '+2 Marks · −0.5 Negative Marking' },
      { label: 'Army Tech / Clerk', val: '+4 Marks · −1 Negative Marking' },
      { label: 'Navy & Air Force', val: '+1 Mark · −0.25 Negative Marking' },
      { label: 'Duration', val: '60 Mins (30 Mins for Navy MR)' }
    ],
    syllabus: [
      'General Knowledge & Current Defence Affairs',
      'General Science (Physics, Chemistry & Biology — Class 10/12)',
      'Mathematics, Technical Maths & Logical Reasoning',
      'General English (for Clerk & Air Force)'
    ],
    faqs: [
      {
        q: 'Does MockOla use different marks for Army GD vs Clerk/Technical?',
        a: 'Yes. Army GD uses +2 / −0.5, Army Clerk & Technical use +4 / −1, and Navy/Air Force use +1 / −0.25.'
      },
      {
        q: 'Can I practice defence reasoning subject sets in 15 minutes?',
        a: 'Yes, Agniveer subject tests and full mock tests can be filtered directly inside the Agniveer exam screen.'
      }
    ]
  },
  {
    slug: 'upsc',
    shortName: 'UPSC CSE, CDS & NDA',
    badge: 'UPSC CIVIL SERVICES & DEFENCE',
    title: 'UPSC CSE Prelims GS, CSAT, CDS & NDA Free Mock Test 2027 | MockOla',
    h1: 'UPSC CSE Prelims (GS & CSAT), CDS, NDA & CAPF Mock Tests 2027',
    description: 'Attempt free multi-statement UPSC CSE Prelims GS Paper-I (+2/−0.67), CSAT, CDS, NDA & CAPF CBT mock tests with 1/3rd negative marking on MockOla.',
    keywords: 'UPSC Prelims mock test 2027, UPSC CSAT mock test, UPSC CDS free test, UPSC NDA CBT mock, MockOla UPSC',
    regionalLine: 'Formatted Statement Questions: Clean line-by-line display for Statement I/II, Assertion-Reason & "How many pairs" MCQs.',
    targetQuery: 'exam=upsc',
    overview: 'UPSC Civil Services (IAS/IPS), CDS, NDA, CAPF (AC), and EPFO demand multi-statement elimination accuracy and strict control over 1/3rd negative marking. MockOla auto-formats Statement I/II & Reason (R) items and calculates exact +2 / −0.67 and +2.5 / −0.83 scores.',
    stats: [
      { label: 'UPSC Prelims GS & CAPF', val: '+2 Marks · −2/3 (−0.67) Negative Marking' },
      { label: 'CSAT / NDA / EPFO', val: '+2.5 Marks · −2.5/3 (−0.83) Negative Marking' },
      { label: 'UPSC CDS', val: '+1 Mark · −1/3 (−0.33) Negative Marking' },
      { label: 'Duration', val: '120 Mins Prelims Combined' }
    ],
    syllabus: [
      'Indian Polity, Governance, Economy & International Relations',
      'Modern & Ancient Indian History, Art & Culture',
      'Environment, Ecology, Geography & Science & Technology',
      'CSAT Comprehension, Logical Reasoning & Numeracy'
    ],
    faqs: [
      {
        q: 'Does MockOla apply UPSC exact 1/3rd negative marking?',
        a: 'Yes. MockOla applies exact −2/3 (−0.67) on 2-mark papers, −2.5/3 (−0.83) on 2.5-mark papers, and −1/3 on CDS.'
      },
      {
        q: 'Are assertion-reason and multi-statement UPSC questions readable on mobile?',
        a: 'Yes. Statement-I, Statement-II, numbered statements, and question stems are automatically broken onto clean lines.'
      }
    ]
  },
  {
    slug: 'weekly-quiz',
    shortName: 'Sunday Weekly Quiz',
    badge: 'WEEKLY CURRENT AFFAIRS • ASSAM & INDIA',
    title: 'Free Weekly Current Affairs, Assam GK & GS Quiz 2027 | MockOla',
    h1: 'Sunday Weekly Quiz — Current Affairs, Assam & NE Pulse & GS Drills',
    description: 'Attempt fresh 10-minute Sunday quizzes across Current Affairs, Assam & NE GK, Banking RBI, Computer, NCERT Science & Hindi every week free on MockOla.',
    keywords: 'Assam current affairs weekly quiz 2027, weekly GK quiz Assam, banking RBI weekly quiz, MockOla Weekly Quiz',
    regionalLine: 'Refreshed Every Sunday Morning: 10 focused subjects with bilingual English & Hindi explanations.',
    targetQuery: 'exam=weekly_quiz',
    overview: 'Stay consistent all year with MockOla’s automated Sunday Weekly Quiz series covering past-7-day National & World Current Affairs, Assam & Northeast Pulse (Bihu GK, state cabinet & schemes), Maths Speed Drill, Reasoning Sprint, English/Hindi Boosters, NCERT Science, Banking & RBI, Computer Quiz, and GS Mega Quiz.',
    stats: [
      { label: 'Quiz Schedule', val: 'Updated Every Sunday Morning (IST)' },
      { label: 'Timer & Length', val: '10 Mins Quick Drill · 15–20 High-Yield Questions' },
      { label: 'Marking Scheme', val: '+1 Mark Correct · −0.25 Negative Marking' },
      { label: 'Subjects', val: '10 Rotating Domains Including Assam & NE Current Affairs' }
    ],
    syllabus: [
      'Weekly National, International & Sports Current Affairs',
      'Assam & Northeast Cabinet Decisions, National Parks & Culture',
      'Core GS (History, Polity, Geography, Economy & NCERT Science)',
      'Quant, Reasoning, English, Hindi, Banking RBI & Computer Shortcuts'
    ],
    faqs: [
      {
        q: 'When are new Weekly Quizzes added on MockOla?',
        a: 'New bilingual quizzes across all 10 tracks are published automatically every Sunday morning with a "NEW THIS WEEK" badge.'
      },
      {
        q: 'Can I attempt past weeks’ quizzes as well?',
        a: 'Yes, all archived weekly quizzes remain available under Weekly Quiz in both timed mode and Study Mode.'
      }
    ]
  },
  {
    slug: 'assam-police-pyq',
    shortName: 'Assam Police Previous Year Papers',
    badge: 'SLPRB PYQ • PREVIOUS YEAR PAPERS',
    title: 'Assam Police Previous Year Question Paper & Mock Test | MockOla',
    h1: 'Assam Police Previous Year Question Papers (AB/UB & SI Archive)',
    description: 'Solve real Assam Police Constable & SI previous year question papers (SLPRB PYQ) and GK speed boosters free on MockOla with Assamese, English & Bengali solutions.',
    keywords: 'Assam Police previous year question paper, SLPRB PYQ PDF mock test, অসম পুলিচ পুৰণি প্ৰশ্নকাকত, Assam Police solved paper, MockOla PYQ',
    regionalLine: 'Real SLPRB Past Paper Drill: Attempt previous year questions in timed CBT mode or read answers in Study Mode.',
    targetQuery: 'exam=assam_police&sub=previous_year',
    overview: 'Practicing authentic SLPRB previous year papers is the fastest way to spot recurring Assam History, Geography, Wildlife, and Arithmetic patterns. MockOla hosts full Assam Police PYQ papers alongside focused GK Speed Boosters.',
    stats: [
      { label: 'Paper Tag', val: 'PYP (Previous Year Paper) + Speed Boosters' },
      { label: 'Marking', val: '+0.5 (Constable, 0 Neg) · +1 / −0.5 (SI)' },
      { label: 'Languages', val: 'English, Assamese (অসমীয়া), Bengali & Bodo' },
      { label: 'Study Mode', val: 'Reveal step-by-step explanations anytime' }
    ],
    syllabus: [
      'Assam History, Art, Literature & Freedom Struggle',
      'Elementary Arithmetic & Logical Number Series',
      'SLPRB General Knowledge & North East GK',
      'English Comprehension & Vocabulary'
    ],
    faqs: [
      {
        q: 'How do I find Assam Police Previous Year Papers on MockOla?',
        a: 'Click Start Test above or open Assam Police on MockOla and filter by the PYP badge or Previous Year Paper.'
      },
      {
        q: 'Can I compare my Assam Police score against safe cutoffs?',
        a: 'Yes, use the MockOla Cutoff Predictor at newjobupdates.in/cutoff-predictor right after finishing your paper.'
      }
    ]
  },
  {
    slug: 'ssc-mts-pyq',
    shortName: 'SSC MTS Previous Year Papers',
    badge: 'SSC MTS PYQ • SHIFT PAPERS',
    title: 'SSC MTS Previous Year Shift Papers & Mock Test (Hindi/Eng) | MockOla',
    h1: 'SSC MTS & Havaldar Previous Year Question Papers (2023–2026)',
    description: 'Practice SSC MTS previous year shift papers (English, Hindi, GK & Math) in official two-session CBT format free on MockOla by NJ Hub.',
    keywords: 'SSC MTS previous year question paper, SSC MTS shift paper mock test, एसएससी एमटीएस पिछले साल के पेपर, MockOla SSC MTS PYQ',
    regionalLine: 'Shift-Based PYQ Practice: Switch freely between English and Hindi during review or live exam.',
    targetQuery: 'exam=ssc_mts&sub=previous_year',
    overview: 'Previous year SSC MTS papers show exact vocabulary difficulty, static GK trends, and Session-II scoring pressure. MockOla preserves official two-session rules and includes detailed Hindi/English explanations.',
    stats: [
      { label: 'Paper Tag', val: 'PYP (Previous Year Paper)' },
      { label: 'Session Rules', val: 'Session I (No Negative) · Session II (+3 / −1)' },
      { label: 'Languages', val: 'English & Hindi Bilingual' },
      { label: 'Offline Ready', val: 'Save paper offline for revision anywhere' }
    ],
    syllabus: [
      'Session I Speed Maths & Reasoning',
      'Session II Static GK, Current Affairs, Polity & Science',
      'Cloze Test, Synonyms, Antonyms & Idioms'
    ],
    faqs: [
      {
        q: 'Does SSC MTS PYQ on MockOla include bilingual solutions?',
        a: 'Yes, switch to Hindi or Bilingual in Solutions Review to study step-by-step explanations.'
      },
      {
        q: 'Are SSC MTS previous year papers completely free?',
        a: 'Yes, every mock test and previous year paper on MockOla is free with instant analysis.'
      }
    ]
  },
  {
    slug: 'assam-tet-pyq',
    shortName: 'Assam TET Previous Year Papers',
    badge: 'TET PYQ • LP, UP & ENGLISH',
    title: 'Assam TET Previous Year Question Papers (Solved) | MockOla',
    h1: 'Assam TET LP/UP Previous Year Solved Papers & English PYP',
    description: 'Attempt solved Assam TET & CTET previous year papers covering Child Development & Pedagogy, English, Assamese & Maths with zero negative marking on MockOla.',
    keywords: 'Assam TET previous year question paper, Assam TET solved paper PDF mock, অসম টেট পুৰণি প্ৰশ্নকাকত, MockOla TET PYQ',
    regionalLine: 'Zero Negative Marking: Authentic Assam TET practice in Assamese, English, Bengali & Bodo.',
    targetQuery: 'exam=assam_tet&sub=previous_year',
    overview: 'Reviewing previous year Assam TET papers helps aspirants master Pedagogy concept questions and passage comprehension without losing marks. Practice solved Assam TET PYP sets timed or untimed on MockOla.',
    stats: [
      { label: 'Paper Tag', val: 'PYP (Previous Year Paper)' },
      { label: 'Marking', val: '+1 Mark Correct · Zero Negative Marking' },
      { label: 'Languages', val: 'English, Assamese, Bengali & Bodo' },
      { label: 'Mode', val: 'Full Exam CBT or Question-by-Question Study Mode' }
    ],
    syllabus: [
      'Child Development & Inclusive Pedagogy',
      'English Comprehension, Pedagogy & Grammar',
      'Regional Language & Environmental Studies'
    ],
    faqs: [
      {
        q: 'Is there negative marking on Assam TET PYQ sets?',
        a: 'No, Assam TET tests follow zero negative marking (+1 per correct answer).'
      },
      {
        q: 'Can I review explanations in Assamese or English?',
        a: 'Yes, switch languages at any time during the Solutions Review screen.'
      }
    ]
  },
  {
    slug: 'ssc-gd-hindi-mock-test',
    shortName: 'SSC GD Hindi Mock',
    badge: 'SSC GD SUBJECT DRILL • HINDI',
    title: 'SSC GD Hindi Free Mock Test 2027 (व्याकरण & गद्यांश) | MockOla',
    h1: 'SSC GD General Hindi (सामान्य हिन्दी) Free Timed Mock Tests 2027',
    description: 'Attempt 15-min SSC GD Hindi mock tests (मुहावरे, विलोम, पर्यायवाची, शुद्ध वर्तनी & क्लोज टेस्ट गद्यांश) free on MockOla with custom timer options.',
    keywords: 'SSC GD Hindi mock test 2027, एसएससी जीडी हिंदी मॉक टेस्ट, SSC GD cloze test Hindi, MockOla Hindi test',
    regionalLine: 'Cloze Test Split Screen: Read the entire Hindi गद्यांश side-by-side while answering blanks 11–18.',
    targetQuery: 'exam=ssc_gd&sub=subject_wise',
    overview: 'General Hindi is the highest-scoring section in SSC GD Constable when you master मुहावरे, विलोम, वाक्यांश, वर्तनी शुद्धि, and क्लोज टेस्ट गद्यांश. Practice 15-minute timed Hindi sets on MockOla with customizable 10–45 minute or No-Timer practice options.',
    stats: [
      { label: 'Default Timer', val: '15 Mins (Custom 10m / 20m / 30m / No Timer Available)' },
      { label: 'Marking', val: '+2 Marks Correct · −0.25 Negative Marking' },
      { label: 'Language', val: 'Pure Hindi (हिन्दी) Cloze & Grammar Sets' },
      { label: 'Split Passage', val: 'Passage pinned on left, active blank question on right' }
    ],
    syllabus: [
      'क्लोज टेस्ट (गद्यांश रिक्त स्थान)',
      'पर्यायवाची एवं विलोम शब्द',
      'मुहावरे, लोकोक्तियाँ एवं शुद्ध वर्तनी',
      'वाक्यांश के लिए एक शब्द एवं वाक्य शुद्धि'
    ],
    faqs: [
      {
        q: 'Can I practice SSC GD Hindi tests without a timer?',
        a: 'Yes! Select "No Timer (Practice)" or pick 10m–45m inside the Test Timer selector on the instructions screen.'
      },
      {
        q: 'How are Hindi Cloze Test passages shown?',
        a: 'MockOla splits Hindi cloze passages onto the left pane while keeping the current question and options visible on the right.'
      }
    ]
  },
  {
    slug: 'rrb-clerk-mains',
    shortName: 'IBPS RRB Clerk Mains',
    badge: 'IBPS RRB MAINS • 120M SECTIONAL',
    title: 'IBPS RRB Clerk Mains Free Mock Test 2027 & Reasoning Sets | MockOla',
    h1: 'IBPS RRB Clerk (Office Assistant) Mains Free Mock Tests 2027',
    description: 'Practice free IBPS RRB Clerk Mains CBT full mocks & Reasoning Mains tests with official 1.25/0.5/1 marks, sectional 120-minute timer & puzzle split view on MockOla.',
    keywords: 'IBPS RRB Clerk Mains mock test 2027, RRB Clerk Mains Reasoning test, RRB Office Assistant Mains CBT, MockOla Mains',
    regionalLine: 'Mains Exact Marking: +1.25 Reasoning/Quant, +0.5 Computer, +1 GA/English/Hindi across locked sections.',
    targetQuery: 'exam=banking&sub=rrb_clerk',
    overview: 'IBPS RRB Clerk Mains uses differential section weights: 1.25 marks per question in Reasoning & Numerical Ability, 0.5 marks in Computer Knowledge, and 1 mark in General Awareness, English, and Hindi over a 120-minute sectional timer. MockOla simulates this exact scoring and split-screen puzzle layout.',
    stats: [
      { label: 'Sectional Timing', val: '30m Reas · 30m Quant · 15m GA · 30m Eng/Hin · 15m Comp' },
      { label: 'Differential Marks', val: '+1.25 Reas/Quant · +0.5 Computer · +1 GA/Eng/Hindi' },
      { label: 'Negative Penalty', val: '25% (1/4th) Negative Marking Per Question' },
      { label: 'Layout', val: 'IBPS Split-Screen Puzzle Pane + 5 Options (A–E)' }
    ],
    syllabus: [
      'Mains Level Puzzles, Floor/Flat Seating, Input-Output & Coding',
      'Data Interpretation (Bar, Pie, Caselet) & Quadratic Equations',
      'Banking & Financial Awareness, Static GK & Current Affairs',
      'MS Office Shortcuts, Networking, DBMS & Computer Security'
    ],
    faqs: [
      {
        q: 'Does MockOla calculate exact 1.25 and 0.5 marks in RRB Clerk Mains?',
        a: 'Yes! Reasoning & Quant automatically score +1.25/−0.3125, Computer scores +0.5/−0.125, and GA/Language scores +1/−0.25.'
      },
      {
        q: 'How do I filter only RRB Clerk Mains papers?',
        a: 'Open RRB Clerk on MockOla and click the "Mains" filter tab at the top of the test list.'
      }
    ]
  }
];

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildExamPageHtml(exam, allExams) {
  const canonicalUrl = `https://www.newjobupdates.in/mockola/${exam.slug}`;
  const siblingLinks = allExams
    .filter(other => other.slug !== exam.slug)
    .map(other => `<a href="/mockola/${other.slug}" class="guide-pill">${escapeHtml(other.shortName)} Mock Test →</a>`)
    .join('\n          ');

  const schemaJson = JSON.stringify({
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebPage',
        name: exam.title,
        url: canonicalUrl,
        description: exam.description,
        isPartOf: {
          '@type': 'WebSite',
          name: 'MockOla by NJ Hub',
          url: 'https://www.newjobupdates.in/mockola'
        }
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'NJ Hub', item: 'https://www.newjobupdates.in/' },
          { '@type': 'ListItem', position: 2, name: 'MockOla', item: 'https://www.newjobupdates.in/mockola' },
          { '@type': 'ListItem', position: 3, name: `${exam.shortName} Mock Test`, item: canonicalUrl }
        ]
      },
      {
        '@type': 'FAQPage',
        mainEntity: exam.faqs.map(f => ({
          '@type': 'Question',
          name: f.q,
          acceptedAnswer: { '@type': 'Answer', text: f.a }
        }))
      }
    ]
  }, null, 2);

  return `<!DOCTYPE html>
<html lang="en">

<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
  <title>${escapeHtml(exam.title)}</title>
  <meta name="description" content="${escapeHtml(exam.description)}" />
  <meta name="keywords" content="${escapeHtml(exam.keywords)}" />
  <meta name="robots" content="index, follow, max-image-preview:large" />
  <meta name="theme-color" content="#0F172A" />
  <link rel="canonical" href="${canonicalUrl}" />

  <meta property="og:locale" content="en_IN" />
  <meta property="og:type" content="website" />
  <meta property="og:url" content="${canonicalUrl}" />
  <meta property="og:site_name" content="MockOla by NJ Hub" />
  <meta property="og:title" content="${escapeHtml(exam.title)}" />
  <meta property="og:description" content="${escapeHtml(exam.description)}" />
  <meta property="og:image" content="https://www.newjobupdates.in/assets/og-image.png" />

  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${escapeHtml(exam.title)}" />
  <meta name="twitter:description" content="${escapeHtml(exam.description)}" />
  <meta name="twitter:image" content="https://www.newjobupdates.in/assets/og-image.png" />

  <script type="application/ld+json">
${schemaJson}
  </script>

  <link rel="icon" type="image/png" sizes="96x96" href="/assets/favicon-96x96.png">
  <link rel="icon" type="image/png" sizes="48x48" href="/assets/favicon-48x48.png">
  <link rel="icon" href="/favicon.ico" type="image/x-icon" sizes="any">
  <link rel="apple-touch-icon" sizes="180x180" href="/assets/apple-touch-icon.png">
  <link rel="manifest" href="/site.webmanifest">
  <style>
    :root {
      --bg: #0f172a;
      --surface: #1e293b;
      --surface-soft: rgba(255, 255, 255, 0.04);
      --border: rgba(148, 163, 184, 0.22);
      --text: #f8fafc;
      --muted: #94a3b8;
      --accent: #10b981;
      --accent-2: #059669;
    }
    html.light-theme {
      --bg: #f8fafc;
      --surface: #ffffff;
      --surface-soft: #f1f5f9;
      --border: #cbd5e1;
      --text: #0f172a;
      --muted: #475569;
    }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      background: var(--bg);
      color: var(--text);
      line-height: 1.6;
      padding: 20px 16px 48px;
    }
    .wrap { max-width: 920px; margin: 0 auto; }
    .topbar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      margin-bottom: 20px;
      flex-wrap: wrap;
    }
    .brand-link {
      display: inline-flex;
      align-items: center;
      gap: 10px;
      color: var(--text);
      text-decoration: none;
      font-weight: 800;
      font-size: 1.05rem;
    }
    .brand-link img { width: 34px; height: 34px; }
    .top-nav { display: flex; gap: 10px; flex-wrap: wrap; }
    .nav-pill {
      padding: 7px 14px;
      border-radius: 999px;
      border: 1px solid var(--border);
      color: var(--text);
      text-decoration: none;
      font-size: 0.84rem;
      font-weight: 600;
      background: var(--surface);
    }
    .nav-pill:hover { border-color: var(--accent); }
    .hero-card, .section-card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 16px;
      padding: 24px 22px;
      margin-bottom: 18px;
    }
    .badge {
      display: inline-block;
      padding: 4px 11px;
      border-radius: 999px;
      background: rgba(16, 185, 129, 0.14);
      border: 1px solid rgba(16, 185, 129, 0.35);
      color: #34d399;
      font-size: 0.72rem;
      font-weight: 800;
      letter-spacing: 0.04em;
      margin-bottom: 12px;
    }
    html.light-theme .badge { color: #047857; background: #d1fae5; }
    h1 { font-size: clamp(1.45rem, 3.2vw, 2rem); line-height: 1.25; margin-bottom: 10px; }
    .lead { color: var(--muted); font-size: 0.96rem; margin-bottom: 14px; }
    .regional-note {
      padding: 10px 14px;
      border-radius: 10px;
      background: var(--surface-soft);
      border: 1px solid var(--border);
      font-size: 0.86rem;
      margin-bottom: 18px;
    }
    .cta-row { display: flex; gap: 12px; flex-wrap: wrap; }
    .cta-primary, .cta-secondary {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      padding: 13px 22px;
      border-radius: 10px;
      font-weight: 700;
      font-size: 0.95rem;
      text-decoration: none;
      transition: transform 0.15s ease;
    }
    .cta-primary {
      background: linear-gradient(135deg, var(--accent), var(--accent-2));
      color: #fff;
      box-shadow: 0 6px 20px rgba(16, 185, 129, 0.25);
    }
    .cta-secondary {
      background: var(--surface-soft);
      border: 1px solid var(--border);
      color: var(--text);
    }
    .cta-primary:hover, .cta-secondary:hover { transform: translateY(-1px); }
    h2 { font-size: 1.15rem; margin-bottom: 12px; }
    .stats-table { width: 100%; border-collapse: collapse; font-size: 0.9rem; }
    .stats-table th, .stats-table td {
      text-align: left;
      padding: 10px 12px;
      border-bottom: 1px solid var(--border);
    }
    .stats-table th { color: var(--muted); width: 34%; font-weight: 600; }
    .syllabus-list { padding-left: 20px; display: grid; gap: 8px; font-size: 0.92rem; }
    .faq-item + .faq-item { margin-top: 14px; padding-top: 14px; border-top: 1px solid var(--border); }
    .faq-item h3 { font-size: 0.98rem; margin-bottom: 5px; }
    .faq-item p { font-size: 0.9rem; color: var(--muted); }
    .guide-grid { display: flex; flex-wrap: wrap; gap: 8px; }
    .guide-pill {
      padding: 8px 13px;
      border-radius: 10px;
      background: var(--surface-soft);
      border: 1px solid var(--border);
      color: var(--text);
      text-decoration: none;
      font-size: 0.84rem;
      font-weight: 600;
    }
    .guide-pill:hover { border-color: var(--accent); }
    .footer { text-align: center; color: var(--muted); font-size: 0.82rem; margin-top: 24px; }
    .footer a { color: var(--accent); text-decoration: none; }
  </style>
  <script>
    (function () {
      if (localStorage.getItem('mocktest_theme') === 'light') {
        document.documentElement.classList.add('light-theme');
      }
    })();
  </script>
</head>

<body>
  <div class="wrap">
    <header class="topbar">
      <a href="/mockola" class="brand-link" data-mockola-link>
        <img src="/logo.svg?v=95" alt="MockOla by NJ Hub Logo" width="34" height="34" />
        <span>MockOla by NJ Hub</span>
      </a>
      <nav class="top-nav" aria-label="Breadcrumb navigation">
        <a href="/" class="nav-pill">🏠 NJ Hub Jobs</a>
        <a href="/mockola" class="nav-pill" data-mockola-link>📝 All Mock Tests</a>
      </nav>
    </header>

    <main>
      <section class="hero-card">
        <span class="badge">${escapeHtml(exam.badge)}</span>
        <h1>${escapeHtml(exam.h1)}</h1>
        <p class="lead">${escapeHtml(exam.overview)}</p>
        <div class="regional-note">${escapeHtml(exam.regionalLine)}</div>
        <div class="cta-row">
          <a href="/mockola?${exam.targetQuery}" class="cta-primary" data-mockola-query="${exam.targetQuery}">Start Free ${escapeHtml(exam.shortName)} Mock Test →</a>
          <a href="/mockola?${exam.targetQuery}&amp;mode=study" class="cta-secondary" data-mockola-query="${exam.targetQuery}&mode=study">📖 Practice in Study Mode</a>
        </div>
      </section>

      <section class="section-card">
        <h2>Exam Pattern &amp; Official Marking Scheme</h2>
        <table class="stats-table">
          <tbody>
            ${exam.stats.map(s => `<tr><th>${escapeHtml(s.label)}</th><td>${escapeHtml(s.val)}</td></tr>`).join('\n            ')}
          </tbody>
        </table>
      </section>

      <section class="section-card">
        <h2>Key Syllabus Topics Covered</h2>
        <ul class="syllabus-list">
          ${exam.syllabus.map(topic => `<li>${escapeHtml(topic)}</li>`).join('\n          ')}
        </ul>
      </section>

      <section class="section-card">
        <h2>Frequently Asked Questions — ${escapeHtml(exam.shortName)} on MockOla</h2>
        ${exam.faqs.map(f => `
        <div class="faq-item">
          <h3>${escapeHtml(f.q)}</h3>
          <p>${escapeHtml(f.a)}</p>
        </div>`).join('')}
      </section>

      <section class="section-card">
        <h2>Explore More MockOla 2027 Free Exam Guides</h2>
        <div class="guide-grid">
          ${siblingLinks}
        </div>
      </section>
    </main>

    <footer class="footer">
      © 2027 <a href="/">NJ Hub (newjobupdates.in)</a> · <a href="/mockola" data-mockola-link>MockOla Free CBT Mock Tests</a>
    </footer>
  </div>

  <script>
    (function () {
      var h = window.location.hostname;
      if (h === 'localhost' || h === '127.0.0.1' || window.location.protocol === 'file:') {
        document.querySelectorAll('[data-mockola-query]').forEach(function (a) {
          a.setAttribute('href', '/mock-test/mocktest.html?' + a.getAttribute('data-mockola-query'));
        });
        document.querySelectorAll('[data-mockola-link]').forEach(function (a) {
          a.setAttribute('href', '/mock-test/mocktest.html');
        });
      }
    })();
  </script>
</body>

</html>
`;
}

fs.mkdirSync(OUT_DIR, { recursive: true });
for (const exam of EXAM_PAGES) {
  const outPath = path.join(OUT_DIR, `${exam.slug}.html`);
  fs.writeFileSync(outPath, buildExamPageHtml(exam, EXAM_PAGES), 'utf8');
  console.log(`Generated ${path.relative(ROOT, outPath)}`);
}
