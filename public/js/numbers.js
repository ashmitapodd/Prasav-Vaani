// Converts spoken numbers in Hindi (Devanagari and Roman) and English into digits.
// Speech recognisers return a mix: "6 सेंटीमीटर", "छह सेंटीमीटर", "chhe centimetre",
// "one forty", "ek sau chalis", "एक चार शून्य". All of these must become numbers.

export function normDev(s) {
  return s
    .normalize('NFC')
    .replace(/\u093C/g, '') // nukta: ड़ -> ड, ज़ -> ज
    .replace(/\u0901/g, '\u0902'); // chandrabindu -> anusvara: पाँच -> पांच
}

const HI_DEV = [
  'शून्य', 'एक', 'दो', 'तीन', 'चार', 'पांच', 'छह', 'सात', 'आठ', 'नौ',
  'दस', 'ग्यारह', 'बारह', 'तेरह', 'चौदह', 'पंद्रह', 'सोलह', 'सत्रह', 'अठारह', 'उन्नीस',
  'बीस', 'इक्कीस', 'बाईस', 'तेईस', 'चौबीस', 'पच्चीस', 'छब्बीस', 'सत्ताईस', 'अट्ठाईस', 'उनतीस',
  'तीस', 'इकतीस', 'बत्तीस', 'तैंतीस', 'चौंतीस', 'पैंतीस', 'छत्तीस', 'सैंतीस', 'अडतीस', 'उनतालीस',
  'चालीस', 'इकतालीस', 'बयालीस', 'तैंतालीस', 'चवालीस', 'पैंतालीस', 'छियालीस', 'सैंतालीस', 'अडतालीस', 'उनचास',
  'पचास', 'इक्यावन', 'बावन', 'तिरपन', 'चौवन', 'पचपन', 'छप्पन', 'सत्तावन', 'अट्ठावन', 'उनसठ',
  'साठ', 'इकसठ', 'बासठ', 'तिरसठ', 'चौंसठ', 'पैंसठ', 'छियासठ', 'सडसठ', 'अडसठ', 'उनहत्तर',
  'सत्तर', 'इकहत्तर', 'बहत्तर', 'तिहत्तर', 'चौहत्तर', 'पचहत्तर', 'छिहत्तर', 'सतहत्तर', 'अठहत्तर', 'उन्यासी',
  'अस्सी', 'इक्यासी', 'बयासी', 'तिरासी', 'चौरासी', 'पचासी', 'छियासी', 'सत्तासी', 'अट्ठासी', 'नवासी',
  'नब्बे', 'इक्यानवे', 'बानवे', 'तिरानवे', 'चौरानवे', 'पचानवे', 'छियानवे', 'सत्तानवे', 'अट्ठानवे', 'निन्यानवे',
];

const HI_ROMAN = [
  'shunya', 'ek', 'do', 'teen', 'chaar', 'paanch', 'chhe', 'saat', 'aath', 'nau',
  'das', 'gyarah', 'barah', 'terah', 'chaudah', 'pandrah', 'solah', 'satrah', 'atharah', 'unnis',
  'bees', 'ikkis', 'bais', 'teis', 'chaubis', 'pachchis', 'chhabbis', 'sattais', 'atthais', 'untis',
  'tees', 'ikatis', 'battis', 'taintis', 'chauntis', 'paintis', 'chhattis', 'saintis', 'adtis', 'untalis',
  'chalis', 'iktalis', 'bayalis', 'taintalis', 'chavalis', 'paintalis', 'chhiyalis', 'saintalis', 'adtalis', 'unchas',
  'pachas', 'ikyavan', 'baavan', 'tirpan', 'chauvan', 'pachpan', 'chhappan', 'sattavan', 'atthavan', 'unsath',
  'saath', 'iksath', 'baasath', 'tirsath', 'chaunsath', 'painsath', 'chhiyasath', 'sadsath', 'adsath', 'unhattar',
  'sattar', 'ikhattar', 'bahattar', 'tihattar', 'chauhattar', 'pachhattar', 'chhihattar', 'sathattar', 'athhattar', 'unyasi',
  'assi', 'ikyasi', 'bayasi', 'tirasi', 'chaurasi', 'pachasi', 'chhiyasi', 'sattasi', 'atthasi', 'navasi',
  'nabbe', 'ikyanve', 'baanve', 'tiranve', 'chauranve', 'pachanve', 'chhiyanve', 'sattanve', 'atthanve', 'ninyanve',
];

// "no"/"नो" and "sath" (with) are deliberately absent: they collide with everyday words.
const VARIANTS = {
  'छः': 6, 'छे': 6, 'छ': 6, 'छै': 6, 'अठ्ठाईस': 28, 'अठ्ठावन': 58, 'अठ्ठासी': 88,
  char: 4, panch: 5, che: 6, chhah: 6, chah: 6, chha: 6, chhai: 6, sat: 7, ath: 8, nao: 9,
  dus: 10, gyara: 11, bara: 12, tera: 13, chauda: 14, pandra: 15, sola: 16, satra: 17, athara: 18,
  unnees: 19, bis: 20, tis: 30, chalees: 40, chaalis: 40, pachaas: 50, nabe: 90, shuny: 0,
};

const EN = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
  ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16,
  seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fourty: 40,
  fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
};

const WORD_VALUE = new Map();
HI_DEV.forEach((w, i) => WORD_VALUE.set(normDev(w), { v: i, lang: 'hi' }));
HI_ROMAN.forEach((w, i) => WORD_VALUE.set(w, { v: i, lang: 'hi' }));
for (const [w, v] of Object.entries(VARIANTS)) WORD_VALUE.set(normDev(w), { v, lang: 'hi' });
for (const [w, v] of Object.entries(EN)) WORD_VALUE.set(w, { v, lang: 'en' });

const HUNDRED = new Set(['sau', 'सौ', 'hundred']);
const POINT = new Set(['point', 'प्वाइंट', 'पॉइंट', 'पाइंट', 'दशमलव', 'dashamlav']);

function classify(raw) {
  const t = normDev(raw);
  if (/^\d+(\.\d+)?$/.test(t)) return { t: raw, n: parseFloat(t), word: false, single: t.length === 1 };
  if (HUNDRED.has(t)) return { t: raw, kind: 'hundred' };
  if (POINT.has(t)) return { t: raw, kind: 'point' };
  const hit = WORD_VALUE.get(t);
  if (hit) return { t: raw, n: hit.v, word: true, lang: hit.lang, single: hit.v < 10 };
  return { t: raw };
}

// Takes an array of raw tokens, returns tokens where number words are merged into values.
export function mergeNumbers(rawTokens) {
  let toks = rawTokens.map(classify);

  // English tens + unit: "forty two" -> 42
  toks = pass(toks, (a, b) =>
    a.n != null && a.lang === 'en' && a.n >= 20 && a.n % 10 === 0 && b && b.lang === 'en' && b.n > 0 && b.n < 10
      ? { t: `${a.t} ${b.t}`, n: a.n + b.n, word: true, lang: 'en' }
      : null);

  // Digit-by-digit read-back: "ek chaar shunya" -> 140 (three single-digit words in a row)
  const out = [];
  for (let i = 0; i < toks.length; i++) {
    const a = toks[i], b = toks[i + 1], c = toks[i + 2];
    if (a?.word && b?.word && c?.word && a.single && b.single && c.single && a.n > 0) {
      out.push({ t: `${a.t} ${b.t} ${c.t}`, n: a.n * 100 + b.n * 10 + c.n, word: true });
      i += 2;
    } else out.push(a);
  }
  toks = out;

  // "ek sau chalis" -> 140, "sau" -> 100, "one hundred twenty" -> 120
  const out2 = [];
  for (let i = 0; i < toks.length; i++) {
    const a = toks[i], b = toks[i + 1];
    if (a.kind === 'hundred' || (a.n != null && a.n >= 1 && a.n <= 9 && b?.kind === 'hundred')) {
      let v = a.kind === 'hundred' ? 100 : a.n * 100;
      let j = a.kind === 'hundred' ? i + 1 : i + 2;
      if (toks[j]?.n != null && toks[j].n < 100) { v += toks[j].n; j++; }
      out2.push({ t: toks.slice(i, j).map((x) => x.t).join(' '), n: v, word: true });
      i = j - 1;
    } else out2.push(a);
  }
  toks = out2;

  // "one forty" -> 140 (common way nurses say heart rate in English)
  toks = pass(toks, (a, b) =>
    a.lang === 'en' && (a.n === 1 || a.n === 2) && b?.n != null && b.n >= 10 && b.n < 100
      ? { t: `${a.t} ${b.t}`, n: a.n * 100 + b.n, word: true }
      : null);

  // Decimals: "98 point 6" -> 98.6
  const out3 = [];
  for (let i = 0; i < toks.length; i++) {
    const a = toks[i], p = toks[i + 1], b = toks[i + 2];
    if (a.n != null && p?.kind === 'point' && b?.n != null && b.n < 10) {
      out3.push({ t: `${a.t} ${p.t} ${b.t}`, n: parseFloat(`${a.n}.${b.n}`) });
      i += 2;
    } else out3.push(a);
  }
  return out3;
}

function pass(toks, merge) {
  const out = [];
  for (let i = 0; i < toks.length; i++) {
    const m = merge(toks[i], toks[i + 1]);
    if (m) { out.push(m); i++; } else out.push(toks[i]);
  }
  return out;
}

export function hindiDigits(n) {
  return String(n).split('').map((d) => (d === '.' ? 'दशमलव' : HI_DEV[Number(d)])).join(', ');
}

export function englishDigits(n) {
  const names = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];
  return String(n).split('').map((d) => (d === '.' ? 'point' : names[Number(d)])).join('-');
}
