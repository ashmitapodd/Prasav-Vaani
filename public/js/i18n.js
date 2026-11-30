// Everything Prasav Vaani says out loud. Short, number first, in the nurse's language.
import { hindiDigits, englishDigits } from './numbers.js';

const FIELD = {
  hi: { fhr: 'धड़कन', contractions: 'कॉन्ट्रैक्शन', pulse: 'पल्स', tempC: 'तापमान', bpSys: 'बीपी', dilatation: 'अंदरूनी जांच', contractionSec: 'सेकंड', bpDia: 'बीपी', liquor: 'पानी' },
  en: { fhr: 'heart rate', contractions: 'contractions', pulse: 'pulse', tempC: 'temperature', bpSys: 'BP', dilatation: 'vaginal exam', contractionSec: 'seconds', bpDia: 'BP', liquor: 'liquor' },
};

const LIQUOR = { hi: { C: 'साफ', M: 'मेकोनियम', B: 'खून' }, en: { C: 'clear', M: 'meconium', B: 'blood stained' } };

export const fieldName = (f, lang) => FIELD[lang][f] ?? f;

export function readback(bed, name, f, lang) {
  if (lang === 'hi') {
    const parts = [`बेड ${bed}${name ? `, ${name}` : ''}।`];
    if (f.dilatation != null) parts.push(`${f.dilatation} सेंटीमीटर।`);
    if (f.fhr != null) parts.push(`धड़कन ${hindiDigits(f.fhr)}।`);
    if (f.contractions != null) parts.push(`${f.contractions} कॉन्ट्रैक्शन${f.contractionSec != null ? `, ${f.contractionSec} सेकंड` : ''}।`);
    if (f.pulse != null) parts.push(`पल्स ${hindiDigits(f.pulse)}।`);
    if (f.bpSys != null) parts.push(`बीपी ${f.bpSys}${f.bpDia != null ? ` बाय ${f.bpDia}` : ''}।`);
    if (f.tempC != null) parts.push(`तापमान ${f.tempC} डिग्री।`);
    if (f.liquor) parts.push(`पानी ${LIQUOR.hi[f.liquor]}।`);
    parts.push('सही है?');
    return parts.join(' ');
  }
  const parts = [`Bed ${bed}${name ? `, ${name}` : ''}.`];
  if (f.dilatation != null) parts.push(`${f.dilatation} centimetres.`);
  if (f.fhr != null) parts.push(`Heart rate ${englishDigits(f.fhr)}.`);
  if (f.contractions != null) parts.push(`${f.contractions} contractions${f.contractionSec != null ? `, ${f.contractionSec} seconds` : ''}.`);
  if (f.pulse != null) parts.push(`Pulse ${englishDigits(f.pulse)}.`);
  if (f.bpSys != null) parts.push(`BP ${f.bpSys}${f.bpDia != null ? ` over ${f.bpDia}` : ''}.`);
  if (f.tempC != null) parts.push(`Temperature ${f.tempC} degrees.`);
  if (f.liquor) parts.push(`Liquor ${LIQUOR.en[f.liquor]}.`);
  parts.push('Correct?');
  return parts.join(' ');
}

export function alertText(a, lang, name = a.name) {
  const b = a.bed, r = a.reading;
  const hi = {
    ALERT_LINE: `बेड ${b}, ${name}, अलर्ट लाइन पार। डॉक्टर को बुलाइए, रेफर की तैयारी कीजिए।`,
    ACTION_LINE: `बेड ${b}, ${name}, एक्शन लाइन पार। तुरंत डॉक्टर को बुलाइए।`,
    FHR_LOW: `बेड ${b}, बच्चे की धड़कन कम है, ${r.fhr}। करवट दिलाइए और दोबारा सुनिए।`,
    FHR_HIGH: `बेड ${b}, बच्चे की धड़कन ज़्यादा है, ${r.fhr}।`,
    BP_HIGH: `बेड ${b}, बीपी ज़्यादा है, ${r.bpSys} बाय ${r.bpDia ?? ''}।`,
    TEMP_HIGH: `बेड ${b}, बुखार है, ${r.tempC} डिग्री।`,
    MECONIUM: `बेड ${b}, पानी में मेकोनियम है। धड़कन पर नज़र रखिए।`,
    PULSE_HIGH: `बेड ${b}, पल्स ज़्यादा है, ${r.pulse}।`,
    FULL_DILATATION: `बेड ${b}, पूरा खुल गया, दस सेंटीमीटर। दूसरी स्टेज।`,
  };
  const en = {
    ALERT_LINE: `Bed ${b}, ${name}, alert line crossed. Call the doctor and prepare referral.`,
    ACTION_LINE: `Bed ${b}, ${name}, action line crossed. Call the doctor now.`,
    FHR_LOW: `Bed ${b}, fetal heart rate low, ${r.fhr}. Turn her on her side and recheck.`,
    FHR_HIGH: `Bed ${b}, fetal heart rate high, ${r.fhr}.`,
    BP_HIGH: `Bed ${b}, BP high, ${r.bpSys} over ${r.bpDia ?? ''}.`,
    TEMP_HIGH: `Bed ${b}, fever, ${r.tempC} degrees.`,
    MECONIUM: `Bed ${b}, meconium in the liquor. Watch the heart rate.`,
    PULSE_HIGH: `Bed ${b}, pulse high, ${r.pulse}.`,
    FULL_DILATATION: `Bed ${b}, fully dilated, 10 centimetres. Second stage.`,
  };
  return (lang === 'hi' ? hi : en)[a.type];
}

export const ALERT_LABEL = {
  ALERT_LINE: 'Alert line crossed', ACTION_LINE: 'Action line crossed', FHR_LOW: 'Fetal heart rate low',
  FHR_HIGH: 'Fetal heart rate high', BP_HIGH: 'High BP', TEMP_HIGH: 'Fever', MECONIUM: 'Meconium-stained liquor',
  PULSE_HIGH: 'Maternal pulse high', FULL_DILATATION: 'Fully dilated',
};

export const T = {
  hi: {
    listening: 'जी, बोलिए।',
    whichBed: 'कौन सा बेड?',
    whichField: 'कौन सा गलत है? सिर्फ वही दोबारा बोलिए।',
    saved: 'दर्ज हो गया।',
    savedUnconfirmed: 'जवाब नहीं मिला। बिना पुष्टि के दर्ज, पीला निशान लगाया।',
    askAgain: 'सही है? हाँ या नहीं बोलिए।',
    cancelled: 'रद्द कर दिया।',
    notUnderstood: 'समझ नहीं आया। फिर से बोलिए।',
    noPatient: (b) => `बेड ${b} पर कोई मरीज़ नहीं है। नया मरीज़ बोलकर भर्ती कीजिए।`,
    wrongName: (b, have, said) => `बेड ${b} पर ${have} है, ${said} नहीं। कौन सा बेड?`,
    impossible: (f, v) => `${fieldName(f, 'hi')} ${v}? यह संभव नहीं लगता। फिर से बोलिए।`,
    dropped: (prev, v) => `पिछली बार ${prev} सेंटीमीटर था, अब ${v}? फिर से बोलिए।`,
    admitted: (b, n) => `बेड ${b}, ${n} भर्ती। चार्ट शुरू।`,
    referred: (b) => `बेड ${b}, रेफरल चार्ट तैयार। स्क्रीन पर है।`,
    delivered: (b) => `बेड ${b}, डिलीवरी दर्ज। चार्ट बंद।`,
    corrected: (b) => `बेड ${b}, पिछली जांच ठीक कर दी।`,
    ackd: 'ठीक है, अलर्ट दर्ज।',
    due: (b, what) => `बेड ${b}, ${what} चेक का समय।`,
    calling: 'मेडिकल ऑफिसर को कॉल जा रहा है।',
    status: (p, dil, fhr, mins, alert) =>
      `बेड ${p.bed}, ${p.name}। ${p.hours} घंटे से लेबर में। ${dil != null ? `आखिरी जांच ${dil} सेंटीमीटर` : 'अभी अंदरूनी जांच नहीं'}${fhr != null ? `, धड़कन ${fhr}` : ''}। ${alert ? 'अलर्ट खुला है।' : 'अलर्ट लाइन से पहले।'} अगला चेक ${mins} मिनट में।`,
  },
  en: {
    listening: 'Yes, go ahead.',
    whichBed: 'Which bed?',
    whichField: 'Which one is wrong? Say only that again.',
    saved: 'Saved.',
    savedUnconfirmed: 'No answer. Saved as unconfirmed with an amber flag.',
    askAgain: 'Is that correct? Say yes or no.',
    cancelled: 'Cancelled.',
    notUnderstood: 'Sorry, I did not get that. Please say it again.',
    noPatient: (b) => `No patient on bed ${b}. Say new patient to admit.`,
    wrongName: (b, have, said) => `Bed ${b} is ${have}, not ${said}. Which bed?`,
    impossible: (f, v) => `${fieldName(f, 'en')} ${v}? That does not look possible. Please say it again.`,
    dropped: (prev, v) => `Last time it was ${prev} centimetres, now ${v}? Please say it again.`,
    admitted: (b, n) => `Bed ${b}, ${n} admitted. Chart started.`,
    referred: (b) => `Bed ${b}, referral chart ready on screen.`,
    delivered: (b) => `Bed ${b}, delivery recorded. Chart closed.`,
    corrected: (b) => `Bed ${b}, last reading corrected.`,
    ackd: 'Okay, alert acknowledged.',
    due: (b, what) => `Bed ${b}, time for ${what} check.`,
    calling: 'Calling the medical officer.',
    status: (p, dil, fhr, mins, alert) =>
      `Bed ${p.bed}, ${p.name}. ${p.hours} hours in labour. ${dil != null ? `Last exam ${dil} centimetres` : 'No vaginal exam yet'}${fhr != null ? `, heart rate ${fhr}` : ''}. ${alert ? 'Alert open.' : 'Left of the alert line.'} Next check in ${mins} minutes.`,
  },
};
