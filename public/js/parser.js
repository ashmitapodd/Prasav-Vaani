// Rule-based parser for what a labour-room nurse says. Deterministic on purpose:
// every number on the chart must come from the nurse's own words, never from a guess.
import { mergeNumbers, normDev } from './numbers.js';

const WAKE = ['vaani', 'vani', 'wani', 'waani', 'vaanee', 'वाणी', 'वानी', 'वाणि', 'बानी', 'वाडी'];

const KW = {
  bed: ['bed', 'beds', 'बेड', 'बैड', 'बेद', 'पलंग', 'palang'],
  cm: ['cm', 'सेमी', 'senti', 'centi', 'सेंटी'],
  cmPrefix: ['centimet', 'centimeter', 'सेंटीमी', 'सेन्टीमी', 'सेंटिमी'],
  dil: ['dilatation', 'dilation', 'os', 'khula', 'खुला', 'डाइलेटेशन', 'cervix', 'सर्विक्स'],
  fhr: ['dhadkan', 'धडकन', 'धड़कन', 'fhr', 'एफएचआर', 'heartbeat', 'heart', 'हार्ट', 'हार्टबीट', 'हृदय'],
  contrPrefix: ['contraction', 'कॉन्ट्रैक्शन', 'कांट्रेक्शन', 'कॉन्ट्रेक्शन', 'कंट्रक्शन', 'कॉन्ट्रक्शन', 'संकुचन', 'contra'],
  contrWords: ['dard', 'दर्द', 'pain', 'pains'],
  secPrefix: ['sec', 'सेकंड', 'सेकेंड', 'सेकण्ड', 'second'],
  pulse: ['pulse', 'पल्स', 'नाडी', 'नब्ज', 'nadi', 'nabz', 'नब्ज़'],
  bp: ['bp', 'बीपी', 'pressure', 'प्रेशर'],
  bpSep: ['/', 'by', 'बाय', 'over', 'पर', 'upon', 'बटा', 'bata'],
  tempPrefix: ['temp', 'टेम्प', 'तापमान', 'बुखार', 'bukhar', 'fever', 'टेंपरेचर', 'टेम्परेचर'],
  meconium: ['meconium', 'मेकोनियम', 'हरा', 'hara', 'green'],
  clear: ['clear', 'साफ', 'saaf', 'saf'],
  blood: ['blood', 'खून', 'khoon'],
  newWords: ['naya', 'नया', 'नई', 'new', 'admit', 'एडमिट'],
  patientWords: ['patient', 'पेशेंट', 'मरीज', 'mareez', 'marij'],
  refer: ['refer', 'रेफर', 'referral', 'रेफरल'],
  deliver: ['delivery', 'डिलीवरी', 'delivered', 'प्रसव'],
  status: ['status', 'स्टेटस', 'हाल', 'haal', 'update', 'अपडेट'],
  correct: ['galat', 'गलत', 'wrong', 'pichhla', 'पिछला', 'correction', 'करेक्शन', 'badlo', 'बदलो'],
  cancel: ['cancel', 'कैंसल', 'रद्द', 'chhodo', 'छोडो'],
  yes: ['haan', 'han', 'haa', 'हां', 'हा', 'हाँ', 'sahi', 'सही', 'yes', 'yeah', 'correct', 'theek', 'ठीक', 'ok', 'okay', 'ओके', 'जी', 'ji', 'right'],
  no: ['nahi', 'nahin', 'nai', 'नहीं', 'नही', 'no', 'galat', 'गलत', 'wrong', 'mat'],
  primi: ['pehla', 'पहला', 'pahla', 'first', 'primi', 'प्राइमी'],
  multi: ['doosra', 'दूसरा', 'dusra', 'teesra', 'तीसरा', 'multi', 'मल्टी'],
  stop: ['naam', 'नाम', 'name', 'ka', 'की', 'का', 'के', 'ki', 'hai', 'है', 'aur', 'और', 'and', 'baby', 'bachcha', 'बच्चा', 'बच्ची'],
};

const norm = (s) => normDev(String(s).toLowerCase());
const SETS = Object.fromEntries(Object.entries(KW).map(([k, v]) => [k, new Set(v.map(norm))]));
const is = (tok, key) => tok != null && SETS[key].has(norm(tok));
const starts = (tok, key) => tok != null && KW[key].some((p) => norm(tok).startsWith(norm(p)));

export function tokenize(text) {
  const t = normDev(String(text).toLowerCase())
    .replace(/(\d)\s*\/\s*(\d)/g, '$1 / $2')
    .replace(/(\d)(cm|सेमी)/g, '$1 $2')
    .replace(/(\d),(\d{3})/g, '$1$2')
    .replace(/[,।?!;:"“”()]/g, ' ')
    .replace(/\.(?!\d)/g, ' ')
    .replace(/(^|\s)\.(\d)/g, '$1$2');
  return t.split(/\s+/).filter(Boolean);
}

export function hasWakeWord(text) {
  return tokenize(text).some((t) => WAKE.includes(t));
}

export function stripWakeWord(text) {
  const toks = tokenize(text);
  const i = toks.findIndex((t) => WAKE.includes(t));
  return i === -1 ? text : toks.slice(i + 1).join(' ');
}

export function isYes(text) {
  const toks = tokenize(text);
  if (toks.some((t) => is(t, 'no'))) return false;
  return toks.some((t) => is(t, 'yes'));
}

export function isNo(text) {
  return tokenize(text).some((t) => is(t, 'no'));
}

export function isAck(text) {
  const t = tokenize(text).join(' ');
  return /(sun liya|सुन लिया|सुन ली|acknowledge|noted|सुना|got it)/.test(t);
}

function numberNear(toks, k, prefer, span = 2) {
  const after = () => { for (let j = k + 1; j <= k + span && j < toks.length; j++) if (toks[j].n != null) return toks[j].n; return null; };
  const before = () => { for (let j = k - 1; j >= k - span && j >= 0; j--) if (toks[j].n != null) return toks[j].n; return null; };
  return prefer === 'after' ? after() ?? before() : before() ?? after();
}

export function parse(text) {
  const raw = tokenize(text);
  const toks = mergeNumbers(raw);
  const words = toks.map((x) => x.t);
  const out = { intent: null, bed: null, name: null, primi: null, fields: {}, raw: text };
  const f = out.fields;

  for (let k = 0; k < toks.length; k++) {
    const w = words[k];
    if (is(w, 'bed') && out.bed == null) {
      const skip = /^(number|नंबर|नम्बर|no|num)$/.test(norm(words[k + 1] ?? '')) ? 1 : 0;
      const n = toks[k + 1 + skip]?.n;
      if (n != null && n >= 1 && n <= 30) out.bed = n;
    } else if (is(w, 'cm') || starts(w, 'cmPrefix')) {
      const n = numberNear(toks, k, 'before');
      if (n != null) f.dilatation = n;
    } else if (is(w, 'dil')) {
      const n = numberNear(toks, k, 'after');
      if (n != null && f.dilatation == null) f.dilatation = n;
    } else if (is(w, 'fhr')) {
      const n = numberNear(toks, k, 'after', 3);
      if (n != null) f.fhr = n;
    } else if (starts(w, 'contrPrefix') || is(w, 'contrWords')) {
      const n = numberNear(toks, k, 'before');
      if (n != null && f.contractions == null) f.contractions = n;
    } else if (starts(w, 'secPrefix') && !/baby|bachcha|बच्चा/.test(words[k + 1] ?? '')) {
      const n = toks[k - 1]?.n;
      if (n != null) f.contractionSec = n;
    } else if (is(w, 'pulse')) {
      const n = numberNear(toks, k, 'after', 3);
      if (n != null) f.pulse = n;
    } else if (is(w, 'bp')) {
      let j = k + 1;
      while (j < toks.length && toks[j].n == null && j < k + 3) j++;
      const s = toks[j]?.n;
      let d = null;
      if (toks[j + 1] && is(toks[j + 1].t, 'bpSep')) d = toks[j + 2]?.n ?? null;
      else if (toks[j + 1]?.n != null) d = toks[j + 1].n;
      if (s != null) { f.bpSys = s; if (d != null) f.bpDia = d; }
    } else if (starts(w, 'tempPrefix')) {
      const n = numberNear(toks, k, 'after', 3);
      if (n != null) f.tempC = n > 45 ? Math.round(((n - 32) * 5 / 9) * 10) / 10 : n;
    } else if (is(w, 'meconium')) f.liquor = 'M';
    else if (is(w, 'blood')) f.liquor = 'B';
    else if (is(w, 'clear') && f.liquor == null) f.liquor = 'C';
    else if (is(w, 'primi')) out.primi = true;
    else if (is(w, 'multi')) out.primi = false;
  }

  const has = (key) => words.some((w) => is(w, key));
  if (isAck(text)) out.intent = 'ack';
  else if (has('cancel')) out.intent = 'cancel';
  else if ((has('newWords') && has('patientWords')) || words.some((w) => /^(admit|एडमिट)$/.test(norm(w)))) out.intent = 'admit';
  else if (has('refer')) out.intent = 'refer';
  else if (has('deliver')) out.intent = 'deliver';
  else if (has('status')) out.intent = 'status';
  else if (has('correct') && Object.keys(f).length) out.intent = 'correct';
  else if (Object.keys(f).length) out.intent = 'reading';

  out.name = extractName(toks, words);
  return out;
}

function extractName(toks, words) {
  const nameIdx = words.findIndex((w) => /^(naam|नाम|name)$/.test(norm(w)));
  if (nameIdx !== -1 && words[nameIdx + 1] && toks[nameIdx + 1].n == null) return cap(words[nameIdx + 1]);
  const b = words.findIndex((w) => is(w, 'bed'));
  if (b === -1) return null;
  for (let j = b + 2; j < Math.min(words.length, b + 4); j++) {
    const w = words[j];
    if (is(w, 'stop')) continue;
    if (toks[j].n != null || isKeyword(w)) break;
    if (w.length >= 3) return cap(w);
  }
  return null;
}

function isKeyword(w) {
  return Object.keys(KW).some((k) => (k.endsWith('Prefix') ? starts(w, k) : is(w, k)));
}

const cap = (w) => (/^[a-z]/.test(w) ? w[0].toUpperCase() + w.slice(1) : w);
