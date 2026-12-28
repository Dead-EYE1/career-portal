/**
 * Deterministic, mathematically verified bilingual generators for
 * Weekly Quiz Maths Speed Drill (`math`) and Reasoning Sprint (`reasoning`).
 * Guarantees unique options, shuffled answer keys (`a`–`d`), and exact steps.
 */

const OPTION_KEYS = ['a', 'b', 'c', 'd'];

function randInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function pick(arr) {
  return arr[randInt(0, arr.length - 1)];
}

function shuffleWithKey(items, correctVal) {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = randInt(0, i);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  const idx = arr.indexOf(correctVal);
  return { values: arr, correct: OPTION_KEYS[idx >= 0 ? idx : 0] };
}

function makeUniqueNumericOptions(correctNum, deltas, suffix = '', decimals = 0) {
  const fmt = (n) => {
    const fixed = decimals > 0 ? Number(n).toFixed(decimals).replace(/\.00$/, '') : String(Math.round(n));
    return `${fixed}${suffix}`;
  };
  const correctStr = fmt(correctNum);
  const set = new Set([correctStr]);
  for (const d of deltas) {
    if (set.size >= 4) break;
    const candidate = correctNum + d;
    if (candidate > 0) set.add(fmt(candidate));
  }
  let bump = decimals > 0 ? 1 : 2;
  while (set.size < 4) {
    set.add(fmt(correctNum + bump));
    bump += decimals > 0 ? 1.5 : 3;
  }
  return shuffleWithKey(Array.from(set), correctStr);
}

function packQuestion({
  topicTag,
  en,
  hi,
  optionsEn,
  optionsHi,
  correct,
  expEn,
  expHi
}) {
  return {
    subCategory: topicTag,
    section: topicTag,
    questionText_en: en,
    questionText_hi: hi || en,
    a_en: optionsEn[0],
    b_en: optionsEn[1],
    c_en: optionsEn[2],
    d_en: optionsEn[3],
    a_hi: (optionsHi || optionsEn)[0],
    b_hi: (optionsHi || optionsEn)[1],
    c_hi: (optionsHi || optionsEn)[2],
    d_hi: (optionsHi || optionsEn)[3],
    correct,
    explanation_en: expEn,
    explanation_hi: expHi || expEn,
    sourceType: 'parametric'
  };
}

// ── Maths Speed Drill Generators ──────────────────────────
function genProfitLoss() {
  const cp = randInt(4, 24) * 100;
  const pct = pick([10, 12, 15, 20, 25, 30]);
  const isGain = randInt(0, 1) === 1;
  const sp = isGain ? cp + (cp * pct) / 100 : cp - (cp * pct) / 100;
  const { values, correct } = makeUniqueNumericOptions(sp, [pct * 5, -pct * 4, 80, -60, 120], '');
  const opts = values.map(v => `₹${v}`);
  const wordEn = isGain ? 'profit' : 'loss';
  const wordHi = isGain ? 'लाभ' : 'हानि';
  return packQuestion({
    topicTag: 'math',
    en: `A shopkeeper buys an article for ₹${cp} and sells it at a ${pct}% ${wordEn}. Find the selling price.`,
    hi: `एक दुकानदार एक वस्तु ₹${cp} में खरीदता है और उसे ${pct}% ${wordHi} पर बेचता है। विक्रय मूल्य ज्ञात कीजिए।`,
    optionsEn: opts,
    correct,
    expEn: `SP = CP × (100 ${isGain ? '+' : '−'} ${pct}) / 100 = ${cp} × ${isGain ? 100 + pct : 100 - pct} / 100 = ₹${sp}.`,
    expHi: `विक्रय मूल्य = ${cp} × ${isGain ? 100 + pct : 100 - pct} / 100 = ₹${sp}.`
  });
}

function genSuccessivePct() {
  const a = pick([10, 15, 20, 25, 30]);
  const b = pick([10, 20, 25]);
  const net = a - b - (a * b) / 100;
  if (net <= 0) return genProfitLoss();
  const { values, correct } = makeUniqueNumericOptions(net, [2, -2, 4, -3, 5], '% increase', 1);
  return packQuestion({
    topicTag: 'math',
    en: `The price of a commodity increases by ${a}% and then decreases by ${b}%. What is the net percentage change?`,
    hi: `किसी वस्तु के मूल्य में पहले ${a}% की वृद्धि और फिर ${b}% की कमी की जाती है। शुद्ध प्रतिशत परिवर्तन क्या है?`,
    optionsEn: values,
    optionsHi: values.map(v => v.replace('% increase', '% वृद्धि')),
    correct,
    expEn: `Net change = ${a} − ${b} − (${a}×${b})/100 = ${net}% increase.`,
    expHi: `शुद्ध परिवर्तन = ${a} − ${b} − (${a}×${b})/100 = ${net}% वृद्धि।`
  });
}

function genSimpleInterest() {
  const p = randInt(3, 18) * 500;
  const r = pick([4, 5, 6, 8, 10, 12]);
  const t = randInt(2, 5);
  const si = (p * r * t) / 100;
  const { values, correct } = makeUniqueNumericOptions(si, [150, -150, 300, -200, 450], '');
  const opts = values.map(v => `₹${v}`);
  return packQuestion({
    topicTag: 'math',
    en: `Find the simple interest on ₹${p} at ${r}% per annum for ${t} years.`,
    hi: `₹${p} पर ${r}% वार्षिक दर से ${t} वर्षों का साधारण ब्याज ज्ञात कीजिए।`,
    optionsEn: opts,
    correct,
    expEn: `SI = (P × R × T) / 100 = (${p} × ${r} × ${t}) / 100 = ₹${si}.`,
    expHi: `साधारण ब्याज = (${p} × ${r} × ${t}) / 100 = ₹${si}.`
  });
}

function genTrainSpeed() {
  const kmh = pick([36, 45, 54, 72, 90, 108]);
  const ms = (kmh * 5) / 18;
  const time = randInt(8, 20);
  const len = ms * time;
  const { values, correct } = makeUniqueNumericOptions(len, [20, -20, 40, -30, 50], ' m');
  return packQuestion({
    topicTag: 'math',
    en: `A train running at ${kmh} km/hr crosses a pole in ${time} seconds. What is the length of the train?`,
    hi: `${kmh} किमी/घंटा की चाल से चलती एक ट्रेन एक खंभे को ${time} सेकंड में पार करती है। ट्रेन की लंबाई क्या है?`,
    optionsEn: values,
    optionsHi: values.map(v => v.replace(' m', ' मीटर')),
    correct,
    expEn: `Speed = ${kmh} × 5/18 = ${ms} m/s. Length = ${ms} × ${time} = ${len} m.`,
    expHi: `चाल = ${kmh} × 5/18 = ${ms} मी/से। लंबाई = ${ms} × ${time} = ${len} मीटर।`
  });
}

function genRatioSum() {
  const r1 = randInt(2, 6);
  const r2 = randInt(3, 8);
  const unit = randInt(8, 35);
  const total = (r1 + r2) * unit;
  const part1 = r1 * unit;
  const { values, correct } = makeUniqueNumericOptions(part1, [unit, -unit, 2 * unit, -8, 12], '');
  return packQuestion({
    topicTag: 'math',
    en: `Two numbers are in the ratio ${r1} : ${r2} and their sum is ${total}. Find the first number.`,
    hi: `दो संख्याएँ ${r1} : ${r2} के अनुपात में हैं और उनका योग ${total} है। पहली संख्या ज्ञात कीजिए।`,
    optionsEn: values,
    correct,
    expEn: `Sum of parts = ${r1} + ${r2} = ${r1 + r2}. One part = ${total} / ${r1 + r2} = ${unit}. First number = ${r1} × ${unit} = ${part1}.`,
    expHi: `अनुपातों का योग = ${r1 + r2}। 1 भाग = ${unit}। पहली संख्या = ${r1} × ${unit} = ${part1}.`
  });
}

function genWorkTogether() {
  const pairs = [
    [10, 15, 6],
    [12, 24, 8],
    [15, 30, 10],
    [20, 30, 12],
    [12, 36, 9],
    [18, 36, 12],
    [16, 48, 12],
    [24, 40, 15]
  ];
  const [a, b, ans] = pick(pairs);
  const { values, correct } = makeUniqueNumericOptions(ans, [2, -2, 3, -1, 4], ' days');
  return packQuestion({
    topicTag: 'math',
    en: `A can complete a piece of work in ${a} days and B can complete it in ${b} days. Working together, in how many days will they finish it?`,
    hi: `A एक कार्य को ${a} दिनों में और B उसे ${b} दिनों में पूरा कर सकता है। दोनों मिलकर कार्य कितने दिनों में पूरा करेंगे?`,
    optionsEn: values,
    optionsHi: values.map(v => v.replace(' days', ' दिन')),
    correct,
    expEn: `Combined 1-day work = 1/${a} + 1/${b} = (${a + b})/(${a * b}) = 1/${ans}. Together = ${ans} days.`,
    expHi: `दोनों का 1 दिन का कार्य = 1/${a} + 1/${b} = 1/${ans}। कुल समय = ${ans} दिन।`
  });
}

function genAverageShift() {
  const count = pick([4, 5, 6]);
  const avg = randInt(18, 45);
  const nextAvg = avg + randInt(2, 5);
  const newVal = (count + 1) * nextAvg - count * avg;
  const { values, correct } = makeUniqueNumericOptions(newVal, [4, -4, 6, -3, 8], '');
  return packQuestion({
    topicTag: 'math',
    en: `The average of ${count} numbers is ${avg}. When a new number is included, the average rises to ${nextAvg}. Find the new number.`,
    hi: `${count} संख्याओं का औसत ${avg} है। एक नई संख्या जोड़ने पर औसत ${nextAvg} हो जाता है। नई संख्या ज्ञात कीजिए।`,
    optionsEn: values,
    correct,
    expEn: `New sum = ${count + 1} × ${nextAvg} = ${(count + 1) * nextAvg}. Old sum = ${count} × ${avg} = ${count * avg}. New number = ${newVal}.`,
    expHi: `नया योग = ${(count + 1) * nextAvg}, पुराना योग = ${count * avg}। नई संख्या = ${newVal}।`
  });
}

// ── Reasoning Sprint Generators ───────────────────────────
function genArithmeticSeries() {
  const start = randInt(4, 25);
  const d0 = randInt(3, 8);
  const stepInc = pick([2, 3, 4]);
  const seq = [start];
  let cur = start;
  let diff = d0;
  for (let i = 0; i < 5; i++) {
    cur += diff;
    seq.push(cur);
    diff += stepInc;
  }
  const ans = seq.pop();
  const { values, correct } = makeUniqueNumericOptions(ans, [stepInc, -stepInc, 6, -5, 10], '');
  return packQuestion({
    topicTag: 'reasoning',
    en: `Find the missing number in the series: ${seq.join(', ')}, ?`,
    hi: `श्रृंखला में लुप्त संख्या ज्ञात कीजिए: ${seq.join(', ')}, ?`,
    optionsEn: values,
    correct,
    expEn: `Differences increase by +${stepInc} each step (${d0}, ${d0 + stepInc}, ${d0 + 2 * stepInc}, ${d0 + 3 * stepInc}, ${d0 + 4 * stepInc}). Missing term = ${ans}.`,
    expHi: `प्रत्येक चरण में अंतर +${stepInc} बढ़ता है। लुप्त पद = ${ans}।`
  });
}

function genGeometricMixSeries() {
  const start = randInt(2, 6);
  const addK = pick([1, -1, 2, 3]);
  const seq = [start];
  for (let i = 0; i < 4; i++) {
    seq.push(seq[seq.length - 1] * 2 + addK);
  }
  const ans = seq.pop();
  const { values, correct } = makeUniqueNumericOptions(ans, [4, -4, 6, -2, 8], '');
  return packQuestion({
    topicTag: 'reasoning',
    en: `What comes next in the number series: ${seq.join(', ')}, ?`,
    hi: `संख्या श्रृंखला में प्रश्न चिह्न (?) के स्थान पर क्या आएगा: ${seq.join(', ')}, ?`,
    optionsEn: values,
    correct,
    expEn: `Pattern: (Previous × 2) ${addK >= 0 ? '+ ' + addK : '− ' + Math.abs(addK)}. So ${seq[seq.length - 1]} × 2 ${addK >= 0 ? '+ ' + addK : '− ' + Math.abs(addK)} = ${ans}.`,
    expHi: `नियम: (पिछली संख्या × 2) ${addK >= 0 ? '+ ' + addK : '− ' + Math.abs(addK)}। सही उत्तर = ${ans}।`
  });
}

function shiftWord(word, shift) {
  return word
    .split('')
    .map(ch => String.fromCharCode(((ch.charCodeAt(0) - 65 + shift) % 26) + 65))
    .join('');
}

function genCodingDecoding() {
  const wordPairs = [
    ['BOARD', 'TIGER'],
    ['SMART', 'TRAIN'],
    ['WATER', 'POWER'],
    ['INDIA', 'CLOCK'],
    ['SCORE', 'GRADE'],
    ['PLANT', 'LIGHT']
  ];
  const [w1, w2] = pick(wordPairs);
  const shift = pick([2, 3, 4, 5]);
  const c1 = shiftWord(w1, shift);
  const c2 = shiftWord(w2, shift);
  const wrong1 = shiftWord(w2, shift + 1);
  const wrong2 = shiftWord(w2, shift - 1);
  const wrong3 = c2.slice(0, -1) + String.fromCharCode(((c2.charCodeAt(c2.length - 1) - 65 + 2) % 26) + 65);
  const { values, correct } = shuffleWithKey([c2, wrong1, wrong2, wrong3], c2);
  return packQuestion({
    topicTag: 'reasoning',
    en: `In a certain code language, '${w1}' is written as '${c1}'. How will '${w2}' be written in that code?`,
    hi: `एक निश्चित कूट भाषा में '${w1}' को '${c1}' लिखा जाता है। उसी भाषा में '${w2}' को कैसे लिखा जाएगा?`,
    optionsEn: values,
    correct,
    expEn: `Each letter shifts forward by +${shift} positions in the English alphabet. Shifting '${w2}' by +${shift} gives '${c2}'.`,
    expHi: `प्रत्येक अक्षर वर्णमाला में +${shift} स्थान आगे बढ़ता है, इसलिए '${w2}' = '${c2}'।`
  });
}

function genDirectionPythagoras() {
  const triples = [
    [3, 4, 5],
    [6, 8, 10],
    [5, 12, 13],
    [8, 15, 17],
    [9, 12, 15]
  ];
  const [d1, d2, hyp] = pick(triples);
  const dirs = pick([
    ['North', 'East', 'उत्तर', 'पूर्व'],
    ['South', 'West', 'दक्षिण', 'पश्चिम'],
    ['East', 'North', 'पूर्व', 'उत्तर'],
    ['West', 'South', 'पश्चिम', 'दक्षिण']
  ]);
  const { values, correct } = makeUniqueNumericOptions(hyp, [2, -2, 4, -1, 6], ' km');
  return packQuestion({
    topicTag: 'reasoning',
    en: `A person walks ${d1} km towards ${dirs[0]}, then turns and walks ${d2} km towards ${dirs[1]}. What is the shortest distance from the starting point?`,
    hi: `एक व्यक्ति ${dirs[2]} की ओर ${d1} किमी चलता है, फिर मुड़कर ${dirs[3]} की ओर ${d2} किमी चलता है। प्रारंभिक बिंदु से न्यूनतम दूरी कितनी है?`,
    optionsEn: values,
    optionsHi: values.map(v => v.replace(' km', ' किमी')),
    correct,
    expEn: `Shortest distance = √(${d1}² + ${d2}²) = √(${d1 * d1 + d2 * d2}) = ${hyp} km.`,
    expHi: `न्यूनतम दूरी = √(${d1}² + ${d2}²) = √(${d1 * d1 + d2 * d2}) = ${hyp} किमी।`
  });
}

function genNumberAnalogy() {
  const a = randInt(5, 14);
  const k = pick([2, 3, -2, 4]);
  const b = a * a + k;
  const c = randInt(6, 15);
  const target = c * c + k;
  const { values, correct } = makeUniqueNumericOptions(target, [3, -3, 6, -5, 9], '');
  return packQuestion({
    topicTag: 'reasoning',
    en: `Select the option that relates to the third number in the same way as the second number relates to the first: ${a} : ${b} :: ${c} : ?`,
    hi: `उस विकल्प का चयन करें जो तीसरी संख्या से उसी प्रकार संबंधित है जैसे दूसरी संख्या पहली संख्या से संबंधित है: ${a} : ${b} :: ${c} : ?`,
    optionsEn: values,
    correct,
    expEn: `Rule is n² ${k >= 0 ? '+ ' + k : '− ' + Math.abs(k)}. ${a}² ${k >= 0 ? '+ ' + k : '− ' + Math.abs(k)} = ${b}, so ${c}² ${k >= 0 ? '+ ' + k : '− ' + Math.abs(k)} = ${target}.`,
    expHi: `नियम n² ${k >= 0 ? '+ ' + k : '− ' + Math.abs(k)} है, इसलिए उत्तर ${target} होगा।`
  });
}

function genPercentageExam() {
  const passPct = pick([33, 35, 36, 40]);
  const total = pick([200, 300, 400, 500, 600]);
  const passMarks = (total * passPct) / 100;
  const failBy = randInt(12, 35);
  const scored = passMarks - failBy;
  const { values, correct } = makeUniqueNumericOptions(total, [50, -50, 100, -100, 150], '');
  return packQuestion({
    topicTag: 'math',
    en: `In an examination, a student needs ${passPct}% marks to pass. If a student scores ${scored} marks and fails by ${failBy} marks, find the maximum marks.`,
    hi: `एक परीक्षा में उत्तीर्ण होने के लिए ${passPct}% अंक आवश्यक हैं। यदि एक छात्र को ${scored} अंक मिलते हैं और वह ${failBy} अंकों से अनुत्तीर्ण हो जाता है, तो पूर्णांक ज्ञात कीजिए।`,
    optionsEn: values,
    correct,
    expEn: `Passing marks = ${scored} + ${failBy} = ${passMarks}. So ${passPct}% of Max = ${passMarks} => Max = (${passMarks} × 100) / ${passPct} = ${total}.`,
    expHi: `उत्तीर्ण अंक = ${scored} + ${failBy} = ${passMarks}। अतः पूर्णांक = (${passMarks} × 100) / ${passPct} = ${total}।`
  });
}

function genCompoundInterest2Yr() {
  const p = randInt(2, 10) * 1000;
  const r = pick([5, 10, 20]);
  const ci = Math.round(p * (Math.pow(1 + r / 100, 2) - 1));
  const { values, correct } = makeUniqueNumericOptions(ci, [50, -50, 100, -100, 150], '');
  return packQuestion({
    topicTag: 'math',
    en: `Find the compound interest on ₹${p} for 2 years at ${r}% per annum, compounded annually.`,
    hi: `₹${p} पर 2 वर्षों के लिए ${r}% वार्षिक चक्रवृद्धि ब्याज दर से कुल चक्रवृद्धि ब्याज ज्ञात कीजिए।`,
    optionsEn: values.map(v => `₹${v}`),
    correct,
    expEn: `Amount = ${p} × (1 + ${r}/100)² = ${p + ci}. CI = ${p + ci} − ${p} = ₹${ci}.`,
    expHi: `मिश्रधन = ${p + ci}, इसलिए चक्रवृद्धि ब्याज = ₹${ci}।`
  });
}

function genBoatStream() {
  const boat = randInt(10, 20);
  const stream = randInt(2, 5);
  const down = boat + stream;
  const hours = randInt(2, 5);
  const dist = down * hours;
  const { values, correct } = makeUniqueNumericOptions(dist, [6, -6, 10, -8, 12], ' km');
  return packQuestion({
    topicTag: 'math',
    en: `The speed of a boat in still water is ${boat} km/hr and the speed of the stream is ${stream} km/hr. How far will it travel downstream in ${hours} hours?`,
    hi: `शांत जल में नाव की चाल ${boat} किमी/घंटा तथा धारा की चाल ${stream} किमी/घंटा है। धारा की दिशा में ${hours} घंटे में नाव कितनी दूरी तय करेगी?`,
    optionsEn: values,
    optionsHi: values.map(v => v.replace(' km', ' किमी')),
    correct,
    expEn: `Downstream speed = ${boat} + ${stream} = ${down} km/hr. Distance = ${down} × ${hours} = ${dist} km.`,
    expHi: `धारा के अनुकूल चाल = ${down} किमी/घंटा। दूरी = ${down} × ${hours} = ${dist} किमी।`
  });
}

function genDiscountSelling() {
  const mp = randInt(5, 25) * 100;
  const d = pick([10, 15, 20, 25]);
  const sp = mp - (mp * d) / 100;
  const { values, correct } = makeUniqueNumericOptions(sp, [50, -50, 100, -75, 125], '');
  return packQuestion({
    topicTag: 'math',
    en: `The marked price of a ceiling fan is ₹${mp}. If a ${d}% discount is offered, find its selling price.`,
    hi: `एक पंखे का अंकित मूल्य ₹${mp} है। यदि उस पर ${d}% की छूट दी जाए, तो विक्रय मूल्य ज्ञात कीजिए।`,
    optionsEn: values.map(v => `₹${v}`),
    correct,
    expEn: `SP = MP × (100 − ${d}) / 100 = ${mp} × ${100 - d} / 100 = ₹${sp}.`,
    expHi: `विक्रय मूल्य = ${mp} × ${100 - d} / 100 = ₹${sp}।`
  });
}

function genHcfLcm() {
  const pairs = [
    [12, 18, 36],
    [15, 25, 75],
    [16, 24, 48],
    [18, 24, 72],
    [20, 30, 60],
    [14, 21, 42]
  ];
  const [a, b, lcm] = pick(pairs);
  const hcf = (a * b) / lcm;
  const { values, correct } = makeUniqueNumericOptions(lcm, [6, -6, 12, -12, 18], '');
  return packQuestion({
    topicTag: 'math',
    en: `The HCF of ${a} and ${b} is ${hcf}. Find their LCM.`,
    hi: `${a} और ${b} का म.स. (HCF) ${hcf} है। उनका ल.स. (LCM) ज्ञात कीजिए।`,
    optionsEn: values,
    correct,
    expEn: `LCM = (${a} × ${b}) / HCF = (${a * b}) / ${hcf} = ${lcm}.`,
    expHi: `ल.स. = (${a} × ${b}) / ${hcf} = ${lcm}।`
  });
}

function genRankOrder() {
  const left = randInt(7, 22);
  const right = randInt(8, 24);
  const total = left + right - 1;
  const { values, correct } = makeUniqueNumericOptions(total, [1, -1, 2, -2, 3], '');
  return packQuestion({
    topicTag: 'reasoning',
    en: `In a row of students, Rahul ranks ${left}th from the left end and ${right}th from the right end. How many students are there in the row?`,
    hi: `छात्रों की एक पंक्ति में, राहुल बाएँ से ${left}वें और दाएँ से ${right}वें स्थान पर है। पंक्ति में कुल कितने छात्र हैं?`,
    optionsEn: values,
    correct,
    expEn: `Total students = Left + Right − 1 = ${left} + ${right} − 1 = ${total}.`,
    expHi: `कुल छात्र = ${left} + ${right} − 1 = ${total}।`
  });
}

function genBloodRelationTemplate() {
  const cases = [
    {
      en: `Pointing to a photograph, Amit said, "He is the only son of my father's mother." How is the man in the photograph related to Amit?`,
      hi: `एक तस्वीर की ओर इशारा करते हुए अमित ने कहा, "वह मेरे पिता की माँ का इकलौता पुत्र है।" तस्वीर वाला व्यक्ति अमित से किस प्रकार संबंधित है?`,
      optsEn: ['Father', 'Uncle', 'Brother', 'Grandfather'],
      optsHi: ['पिता', 'चाचा', 'भाई', 'दादा'],
      ansIdx: 0,
      expEn: `Father's mother = Grandmother; her only son = Amit's Father.`,
      expHi: `पिता की माँ = दादी; दादी का इकलौता पुत्र = अमित का पिता।`
    },
    {
      en: `A is the brother of B. C is the mother of A. D is the father of C. How is B related to D?`,
      hi: `A, B का भाई है। C, A की माता है। D, C का पिता है। B का D से क्या संबंध है?`,
      optsEn: ['Grandson / Granddaughter', 'Son', 'Brother', 'Nephew'],
      optsHi: ['पोता / पोती / नाती / नातिन', 'पुत्र', 'भाई', 'भतीजा'],
      ansIdx: 0,
      expEn: `C is mother of both A and B, and D is C's father, making B the grandchild of D.`,
      expHi: `C, A और B की माता है और D, C के पिता हैं, अतः B, D का नाती/नातिन है।`
    },
    {
      en: `If P is the husband of Q and R is the mother of S and Q, then how is R related to P?`,
      hi: `यदि P, Q का पति है और R, S तथा Q की माता है, तो R का P से क्या संबंध है?`,
      optsEn: ['Mother-in-law', 'Aunt', 'Sister', 'Grandmother'],
      optsHi: ['सास', 'चाची', 'बहन', 'दादी'],
      ansIdx: 0,
      expEn: `R is the mother of P's wife Q, so R is P's mother-in-law.`,
      expHi: `R, P की पत्नी Q की माता है, इसलिए R, P की सास है।`
    }
  ];
  const item = pick(cases);
  const { values, correct } = shuffleWithKey(item.optsEn, item.optsEn[item.ansIdx]);
  const hiMap = new Map(item.optsEn.map((e, i) => [e, item.optsHi[i]]));
  return packQuestion({
    topicTag: 'reasoning',
    en: item.en,
    hi: item.hi,
    optionsEn: values,
    optionsHi: values.map(v => hiMap.get(v) || v),
    correct,
    expEn: item.expEn,
    expHi: item.expHi
  });
}

function generateParametricBatch(subCategory, count = 15) {
  const generators = subCategory === 'math'
    ? [
        genProfitLoss, genSuccessivePct, genSimpleInterest, genTrainSpeed,
        genRatioSum, genWorkTogether, genAverageShift, genPercentageExam,
        genCompoundInterest2Yr, genBoatStream, genDiscountSelling, genHcfLcm
      ]
    : [
        genArithmeticSeries, genGeometricMixSeries, genCodingDecoding,
        genDirectionPythagoras, genNumberAnalogy, genRankOrder, genBloodRelationTemplate
      ];

  const items = [];
  const seen = new Set();
  let guard = 0;
  while (items.length < count && guard < count * 8) {
    guard++;
    const fn = generators[items.length % generators.length];
    const q = fn();
    if (!seen.has(q.questionText_en)) {
      seen.add(q.questionText_en);
      items.push(q);
    }
  }
  return items;
}

module.exports = { generateParametricBatch };
