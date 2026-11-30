// Prasav Vaani: hands-free voice partograph for the labour room.
// Flow: wake word -> nurse speaks a reading -> app reads it back -> nurse says yes/no -> chart + alerts.
import { parse, tokenize, hasWakeWord, stripWakeWord, isYes, isNo, isAck } from './parser.js';
import { mergeNumbers } from './numbers.js';
import { applyReading, validate, schedule, status, hoursInLabour, lastValue, alertLineAt, MIN } from './partograph.js';
import { loadWard, saveWard, resetWard, admit, activePatient, audit } from './store.js';
import { partographSVG } from './chart.js';
import { BrowserEngine, SarvamEngine, Speaker } from './voice.js';
import { T, readback, alertText, ALERT_LABEL, fieldName } from './i18n.js';

const REPEAT_ALERT_MS = 2 * MIN;
const ESCALATE_UNACKED_MS = 5 * MIN;
const REMIND_EVERY_MS = 10 * MIN;
const ANSWER_WAIT_MS = 8000;

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const hhmm = (t) => new Date(t).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: false });

const app = {
  ward: loadWard(),
  lang: localStorage.getItem('pv-lang') || 'hi',
  engineKind: 'browser',
  sarvamAvailable: false,
  started: false,
  mode: 'idle',          // idle | command | confirm | which_field | which_bed
  pending: null,         // { intent, bed, name, primi, fields, raw, typed }
  silences: 0,
  waitTimer: null,
  selectedBed: null,
  conversation: [],
  calls: [],
  micState: 'off',
};

const t = () => T[app.lang];
const speechLang = () => (app.lang === 'hi' ? 'hi-IN' : 'en-IN');
const displayName = (p) => (app.lang === 'hi' ? p.nameHi || p.name : p.name);

// ---------- speech ----------

const speaker = new Speaker({
  beforeSpeak: () => app.engine?.pause(),
  afterSpeak: () => setTimeout(() => app.engine?.resume(), 250),
});

function say(text) {
  log('vaani', text);
  return speaker.say(text, speechLang());
}

function makeEngine() {
  app.engine?.stop();
  const opts = {
    lang: speechLang(),
    onFinal: (text) => handle(text, { typed: false }),
    onInterim: (text) => { $('#interim').textContent = text; },
    onState: (s) => { app.micState = s; renderMic(); },
  };
  app.engine = app.engineKind === 'sarvam' ? new SarvamEngine(opts) : new BrowserEngine(opts);
  if (!app.engine.supported) {
    app.micState = 'unsupported';
    renderMic();
  }
}

// ---------- LLM-powered intent extraction with fallback to local parser ----------

async function smartParse(text, { mode = 'idle', bed = null } = {}) {
  if (!app.sarvamAvailable) return parse(text);
  try {
    const r = await fetch('/api/extract', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, mode, pendingBed: bed, conversationHistory: app.conversation.slice(0, 6) }),
    });
    if (!r.ok) return parse(text);
    const result = await r.json();
    if (result.error) return parse(text);
    return result;
  } catch {
    return parse(text);
  }
}

// ---------- conversation ----------

function log(who, text) {
  app.conversation.unshift({ who, text, at: Date.now() });
  app.conversation = app.conversation.slice(0, 40);
  renderConversation();
}

function setMode(mode) {
  app.mode = mode;
  clearTimeout(app.waitTimer);
  renderMode();
}

function waitForAnswer(onSilence) {
  clearTimeout(app.waitTimer);
  app.waitTimer = setTimeout(onSilence, ANSWER_WAIT_MS);
}

function resetConversation() {
  app.pending = null;
  app.silences = 0;
  setMode('idle');
}

async function handle(text, { typed }) {
  $('#interim').textContent = '';
  let heard = text.trim();
  // Sarvam's translate mode can render the wake word "वाणी" as its meaning, "voice".
  if (app.engineKind === 'sarvam' && !typed) heard = heard.replace(/^\s*voice\b/i, 'Vaani');
  // Fix common Sarvam STT mis-transcriptions
  if (app.engineKind === 'sarvam' && !typed) {
    heard = heard
      .replace(/\bbad\s+(one|two|three|four|five|six|seven|eight|nine|ten|\d+)\b/gi, 'bed $1')
      .replace(/\bBedford\b/gi, 'bed four')
      .replace(/\bBedroom\b/gi, 'bed room')
      .replace(/\bbet\s+(one|two|three|four|five|six|seven|eight|nine|ten|\d+)\b/gi, 'bed $1')
      .replace(/\bbed\s+number\s+/gi, 'bed ');
  }
  if (!heard) return;

  if (app.mode === 'idle') {
    const hasOpenAlert = openAlerts().some((a) => !a.ack);
    if (!typed && !hasWakeWord(heard) && hasOpenAlert && isAck(heard)) {
      log('nurse', heard); return acknowledge(null);
    }
    log('nurse', heard);
    const rest = hasWakeWord(heard) ? stripWakeWord(heard) : heard;
    return command(rest, typed);
  }

  log('nurse', heard);
  const body = hasWakeWord(heard) ? stripWakeWord(heard) : heard;

  if (parse(body).intent === 'cancel') {
    resetConversation();
    return say(t().cancelled);
  }
  if (app.mode === 'command') return command(body, typed);
  if (app.mode === 'confirm') return answerConfirm(body);
  if (app.mode === 'ask_name') return answerName(body);
  if (app.mode === 'which_field') return answerWhichField(body);
  if (app.mode === 'which_bed') return answerWhichBed(body);
}

async function command(text, typed) {
  const p = await smartParse(text, { mode: app.mode, bed: app.pending?.bed });
  if (p.intent === 'ack') return acknowledge(p.bed);
  if (p.intent === 'cancel') { resetConversation(); return say(t().cancelled); }

  // LLM understood this as a name response (e.g. while in ask_name mode but arrived here)
  if (p.intent === 'name' && p.name && app.pending?.intent === 'admit') {
    app.pending.name = p.name;
    app.pending.raw += ` → ${text}`;
    return continuePending();
  }

  if (p.intent === 'status' && p.bed == null) return wardStatus();
  if (!p.intent) {
    resetConversation();
    return say(p.clarify || t().notUnderstood);
  }

  app.pending = { intent: p.intent, bed: p.bed, name: p.name, primi: p.primi, fields: { ...p.fields }, raw: text, typed };
  if (p.bed == null) {
    setMode('which_bed');
    await say(t().whichBed);
    waitForAnswer(resetConversation);
    return;
  }
  return continuePending();
}

async function continuePending() {
  const pd = app.pending;
  if (pd.intent === 'admit') {
    if (!pd.name) {
      setMode('ask_name');
      await say(app.lang === 'hi' ? `बेड ${pd.bed}, मरीज़ का नाम क्या है?` : `Bed ${pd.bed}, what is the patient's name?`);
      waitForAnswer(resetConversation);
      return;
    }
    return askConfirm(admitReadback(pd));
  }

  const patient = activePatient(app.ward, pd.bed);
  if (!patient) {
    resetConversation();
    return say(t().noPatient(pd.bed));
  }
  app.selectedBed = pd.bed;

  // Wrong-bed guard: the nurse named a woman who is on a different bed.
  if (pd.name) {
    const other = app.ward.patients.find((x) => x.status === 'labour' && x.bed !== pd.bed && sameName(x, pd.name));
    if (other && !sameName(patient, pd.name)) {
      pd.bed = null;
      setMode('which_bed');
      await say(t().wrongName(patient.bed, displayName(patient), pd.name));
      waitForAnswer(resetConversation);
      return;
    }
  }

  if (pd.intent === 'status') { resetConversation(); return bedStatus(patient); }
  if (pd.intent === 'refer') return askConfirm(app.lang === 'hi' ? `बेड ${pd.bed}, ${displayName(patient)} को रेफर करें? सही है?` : `Refer bed ${pd.bed}, ${displayName(patient)}? Correct?`);
  if (pd.intent === 'deliver') return askConfirm(app.lang === 'hi' ? `बेड ${pd.bed}, ${displayName(patient)}, डिलीवरी दर्ज करें? सही है?` : `Record delivery for bed ${pd.bed}, ${displayName(patient)}? Correct?`);

  // reading or correction
  const issues = validate(patient, pd.fields).filter((i) => !(pd.intent === 'correct' && i.kind === 'dropped'));
  if (issues.length) {
    const is = issues[0];
    delete pd.fields[is.field];
    if (is.field === 'bpDia') delete pd.fields.bpSys;
    pd.askField = is.field === 'bpDia' ? null : is.field;
    setMode('which_field');
    await say(is.kind === 'dropped' ? t().dropped(is.prev, is.value) : t().impossible(is.field, is.value));
    waitForAnswer(resetConversation);
    return;
  }
  if (!Object.keys(pd.fields).length) {
    resetConversation();
    return say(t().notUnderstood);
  }
  return askConfirm(readback(pd.bed, displayName(patient), pd.fields, app.lang));
}

function admitReadback(pd) {
  const kid = pd.primi === true ? (app.lang === 'hi' ? 'पहला बच्चा' : 'first baby') : pd.primi === false ? (app.lang === 'hi' ? 'पहले भी बच्चा हुआ है' : 'has had a baby before') : '';
  return app.lang === 'hi'
    ? `बेड ${pd.bed}, नई मरीज़ ${pd.name}${kid ? `, ${kid}` : ''}। सही है?`
    : `Bed ${pd.bed}, new patient ${pd.name}${kid ? `, ${kid}` : ''}. Correct?`;
}

async function askConfirm(text) {
  setMode('confirm');
  app.silences = 0;
  await say(text);
  waitForAnswer(onConfirmSilence);
}

async function onConfirmSilence() {
  app.silences += 1;
  if (app.silences === 1) {
    await say(t().askAgain);
    waitForAnswer(onConfirmSilence);
    return;
  }
  // Two silences: a reading is kept but flagged amber; anything else is dropped.
  if (app.pending?.intent === 'reading') return commit(false);
  resetConversation();
  await say(t().cancelled);
}

async function answerConfirm(text) {
  if (isYes(text)) { clearTimeout(app.waitTimer); return commit(true); }
  const p = await smartParse(text, { mode: 'confirm', bed: app.pending?.bed });
  if (p.intent === 'ack') { clearTimeout(app.waitTimer); return commit(true); }
  if (Object.keys(p.fields).length) {
    Object.assign(app.pending.fields, p.fields);
    app.pending.raw += ` → ${text}`;
    return continuePending();
  }
  if (isNo(text)) {
    if (app.pending.intent === 'reading' || app.pending.intent === 'correct') {
      setMode('which_field');
      await say(t().whichField);
      waitForAnswer(resetConversation);
    } else {
      resetConversation();
      await say(t().cancelled);
    }
    return;
  }
  await say(t().askAgain);
  waitForAnswer(onConfirmSilence);
}

async function answerName(text) {
  const p = await smartParse(text, { mode: 'ask_name', bed: app.pending?.bed });
  const name = p.name || text.trim();
  if (!name) {
    await say(app.lang === 'hi' ? 'नाम समझ नहीं आया, फिर से बोलिए।' : 'Name not understood, please say it again.');
    waitForAnswer(resetConversation);
    return;
  }
  app.pending.name = name;
  app.pending.raw += ` → ${name}`;
  return continuePending();
}

async function answerWhichField(text) {
  const p = await smartParse(text, { mode: 'which_field', bed: app.pending?.bed });
  if (!Object.keys(p.fields).length && app.pending.askField) {
    const n = mergeNumbers(tokenize(text)).find((x) => x.n != null)?.n;
    if (n != null) p.fields[app.pending.askField] = n;
  }
  app.pending.askField = null;
  if (!Object.keys(p.fields).length) {
    await say(t().notUnderstood);
    waitForAnswer(resetConversation);
    return;
  }
  Object.assign(app.pending.fields, p.fields);
  app.pending.raw += ` → ${text}`;
  return continuePending();
}

async function answerWhichBed(text) {
  const p = await smartParse(text, { mode: 'which_bed' });
  let bed = p.bed;
  if (bed == null) bed = mergeNumbers(tokenize(text)).find((x) => x.n != null && x.n >= 1 && x.n <= 30)?.n ?? null;
  // fallback: plain digit like "4" or "04"
  if (bed == null) { const n = parseInt(text.trim(), 10); if (!isNaN(n) && n >= 1 && n <= 30) bed = n; }
  if (bed == null) {
    await say(t().whichBed);
    waitForAnswer(resetConversation);
    return;
  }
  app.pending.bed = bed;
  app.pending.raw += ` → ${text}`;
  if (p.name) app.pending.name = p.name;
  else if (app.pending.intent !== 'admit') app.pending.name = null;
  Object.assign(app.pending.fields, p.fields);
  return continuePending();
}

function sameName(patient, spoken) {
  const s = spoken.toLowerCase();
  return [patient.name, patient.nameHi].some((n) => n && n.toLowerCase() === s);
}

// ---------- applying changes ----------

async function commit(confirmed) {
  const pd = app.pending;
  const now = Date.now();
  const source = pd.typed ? 'typed' : app.engineKind;

  if (pd.intent === 'admit') {
    const isDev = /[\u0900-\u097F]/.test(pd.name);
    const p = admit(app.ward, pd.bed, pd.name, pd.primi, now);
    if (isDev) p.nameHi = pd.name;
    audit(app.ward, { bed: pd.bed, action: 'admit', detail: pd.name, heard: pd.raw, confirmed, source });
    app.selectedBed = pd.bed;
    persist();
    resetConversation();
    return say(t().admitted(pd.bed, pd.name));
  }

  const patient = activePatient(app.ward, pd.bed);
  if (!patient) { resetConversation(); return; }

  if (pd.intent === 'refer') {
    patient.status = 'referred';
    patient.referredAt = now;
    audit(app.ward, { bed: pd.bed, action: 'refer', detail: openAlerts(pd.bed).map((a) => ALERT_LABEL[a.type]).join(', '), heard: pd.raw, confirmed, source });
    persist();
    resetConversation();
    showReferral(patient);
    return say(t().referred(pd.bed));
  }

  if (pd.intent === 'deliver') {
    patient.status = 'delivered';
    patient.deliveredAt = now;
    patient.openAlerts = [];
    audit(app.ward, { bed: pd.bed, action: 'delivery', detail: `${hoursInLabour(patient, now).toFixed(1)} h in labour`, heard: pd.raw, confirmed, source });
    persist();
    resetConversation();
    return say(t().delivered(pd.bed));
  }

  if (pd.intent === 'correct') {
    const alerts = correctLast(patient, pd.fields, now);
    audit(app.ward, { bed: pd.bed, action: 'correct', detail: describe(pd.fields), heard: pd.raw, confirmed, source });
    persist();
    resetConversation();
    await say(t().corrected(pd.bed));
    return raise(alerts);
  }

  const reading = { t: now, ...pd.fields, confirmed, source, heard: pd.raw };
  const alerts = applyReading(patient, reading);
  audit(app.ward, { bed: pd.bed, action: 'reading', detail: describe(pd.fields), heard: pd.raw, confirmed, source });
  persist();
  resetConversation();
  await say(confirmed ? t().saved : t().savedUnconfirmed);
  return raise(alerts);
}

// Replaces the most recent value of each corrected field, then replays the chart so
// alert/action lines are recomputed from the corrected data.
function correctLast(patient, fields, now) {
  let target = null;
  for (let i = patient.readings.length - 1; i >= 0; i--) {
    const r = patient.readings[i];
    if (Object.keys(fields).some((k) => r[k] != null)) { target = r; break; }
  }
  if (!target) {
    return applyReading(patient, { t: now, ...fields, confirmed: true, source: 'correction' });
  }
  target.corrections = [...(target.corrections || []), { at: now, before: pick(target, Object.keys(fields)), after: { ...fields } }];
  Object.assign(target, fields);

  const readings = patient.readings;
  patient.readings = [];
  patient.activeStart = null;
  let alerts = [];
  for (const r of readings) {
    const a = applyReading(patient, r);
    if (r === target) alerts = a;
  }
  // Alerts raised by the old value that no longer hold are closed.
  patient.openAlerts = (patient.openAlerts || []).filter((a) => a.raisedAt !== target.t || alerts.some((n) => n.type === a.type));
  return alerts;
}

const pick = (o, keys) => Object.fromEntries(keys.map((k) => [k, o[k]]));

function describe(f) {
  return Object.entries(f).map(([k, v]) => `${fieldName(k, 'en')} ${k === 'liquor' ? { C: 'clear', M: 'meconium', B: 'blood' }[v] : v}`).join(', ');
}

async function raise(alerts) {
  const now = Date.now();
  for (const a of alerts) {
    const p = activePatient(app.ward, a.bed);
    if (!p) continue;
    const dup = p.openAlerts.find((x) => x.type === a.type && !x.ack);
    if (dup) { dup.reading = a.reading; continue; }
    a.raisedAt = now;
    a.lastSpokenAt = now;
    p.openAlerts.push(a);
    audit(app.ward, { bed: a.bed, action: 'alert', detail: ALERT_LABEL[a.type], confirmed: true, source: 'rules' });
    speaker.chime();
    await say(alertText(a, app.lang, displayName(p)));
    if (a.escalateNow) await escalate(a, p);
  }
  persist();
}

async function acknowledge(bed) {
  const list = openAlerts(bed).filter((a) => !a.ack);
  if (!list.length) return;
  const now = Date.now();
  list.forEach((a) => { a.ack = true; a.ackAt = now; });
  audit(app.ward, { bed: bed ?? list[0].bed, action: 'acknowledge', detail: list.map((a) => ALERT_LABEL[a.type]).join(', '), confirmed: true, source: 'voice' });
  persist();
  await say(t().ackd);
}

// Calls and texts the medical officer. In this prototype the call is simulated on screen;
// in production this would go through a telephony API (for example Exotel) to the MO's phone.
async function escalate(a, p) {
  if (a.escalated) return;
  a.escalated = true;
  const mo = app.ward.mo;
  const last = lastValue(p, 'dilatation');
  const fhr = lastValue(p, 'fhr');
  const sms = `Labour room: Bed ${p.bed} ${p.name}, ${ALERT_LABEL[a.type]} at ${hhmm(Date.now())}. ` +
    `${last ? `Cervix ${last.v} cm` : ''}${p.activeStart ? ` (was ${p.activeStart.d} cm at ${hhmm(p.activeStart.t)})` : ''}` +
    `${fhr ? `, FHR ${fhr.v}` : ''}. ${hoursInLabour(p, Date.now()).toFixed(1)} h since admission. Please come / advise referral. - Prasav Vaani`;
  app.calls.unshift({ at: Date.now(), to: mo.name, phone: mo.phone, bed: p.bed, type: a.type, sms });
  audit(app.ward, { bed: p.bed, action: 'call MO', detail: `${mo.name}: ${ALERT_LABEL[a.type]}`, confirmed: true, source: 'rules' });
  persist();
  renderCalls();
  await say(t().calling);
}

function openAlerts(bed = null) {
  return app.ward.patients
    .filter((p) => p.status === 'labour' && (bed == null || p.bed === bed))
    .flatMap((p) => p.openAlerts || []);
}

// ---------- spoken status ----------

function bedStatus(p) {
  const now = Date.now();
  const dil = lastValue(p, 'dilatation');
  const fhr = lastValue(p, 'fhr');
  const { nextAt } = schedule(p, now);
  const mins = Math.max(0, Math.round((nextAt - now) / MIN));
  const alert = (p.openAlerts || []).some((a) => !a.ack) || (dil && p.activeStart && dil.v < alertLineAt(p, now) - 0.05);
  return say(t().status({ bed: p.bed, name: displayName(p), hours: Math.floor(hoursInLabour(p, now)) }, dil?.v, fhr?.v, mins, alert));
}

function wardStatus() {
  resetConversation();
  const now = Date.now();
  const active = app.ward.patients.filter((p) => p.status === 'labour');
  const red = active.filter((p) => status(p, now) === 'red').map((p) => p.bed);
  const due = active.filter((p) => schedule(p, now).due.length).map((p) => p.bed);
  const text = app.lang === 'hi'
    ? `${active.length} मरीज़ लेबर में। ${red.length ? `अलर्ट: बेड ${red.join(', ')}।` : 'कोई अलर्ट नहीं।'} ${due.length ? `चेक बाकी: बेड ${due.join(', ')}।` : ''}`
    : `${active.length} women in labour. ${red.length ? `Alert on bed ${red.join(', ')}.` : 'No alerts.'} ${due.length ? `Checks due on bed ${due.join(', ')}.` : ''}`;
  return say(text);
}

// ---------- background loop: reminders, repeated alerts, escalation ----------

const DUE_WORD = {
  hi: { fhr: 'धड़कन', contractions: 'कॉन्ट्रैक्शन', pulse: 'पल्स', tempC: 'तापमान', bpSys: 'बीपी', dilatation: 'अंदरूनी जांच' },
  en: { fhr: 'heart rate', contractions: 'contractions', pulse: 'pulse', tempC: 'temperature', bpSys: 'BP', dilatation: 'vaginal exam' },
};

async function tick() {
  render();
  if (!app.started || app.mode !== 'idle' || app.busy || app.micPaused) return;
  app.busy = true;
  try {
    const now = Date.now();
    for (const p of app.ward.patients.filter((x) => x.status === 'labour')) {
      for (const a of p.openAlerts || []) {
        if (a.ack) continue;
        if (!a.escalated && now - a.raisedAt > ESCALATE_UNACKED_MS) await escalate(a, p);
        if (now - a.lastSpokenAt > REPEAT_ALERT_MS) {
          a.lastSpokenAt = now;
          speaker.chime();
          await say(alertText(a, app.lang, displayName(p)));
        }
      }
      const { due } = schedule(p, now);
      p.remindedAt = p.remindedAt || {};
      const toRemind = due.filter((d) => now - (p.remindedAt[d.field] || 0) > REMIND_EVERY_MS);
      if (toRemind.length) {
        toRemind.forEach((d) => { p.remindedAt[d.field] = now; });
        const what = [...new Set(toRemind.map((d) => DUE_WORD[app.lang][d.field]))].join(app.lang === 'hi' ? ', ' : ', ');
        await say(t().due(p.bed, what));
      }
    }
    persist();
  } finally {
    app.busy = false;
  }
}

function persist() {
  saveWard(app.ward);
  render();
}

// ---------- rendering ----------

function render() {
  renderBeds();
  renderChart();
  renderAlerts();
  renderAudit();
  $('#clock').textContent = hhmm(Date.now());
}

function renderBeds() {
  const now = Date.now();
  const list = app.ward.patients.filter((p) => p.status === 'labour').sort((a, b) => a.bed - b.bed);
  if (app.selectedBed == null || !list.some((p) => p.bed === app.selectedBed)) app.selectedBed = list[0]?.bed ?? null;
  $('#beds').innerHTML = list.map((p) => {
    const st = status(p, now);
    const dil = lastValue(p, 'dilatation');
    const fhr = lastValue(p, 'fhr');
    const { due, nextAt } = schedule(p, now);
    const mins = Math.round((nextAt - now) / MIN);
    const alerts = (p.openAlerts || []).filter((a) => !a.ack);
    const unconf = p.readings.some((r) => r.confirmed === false);
    return `<button class="bed ${st} ${p.bed === app.selectedBed ? 'selected' : ''}" data-bed="${p.bed}">
      <div class="bed-top"><span class="bed-no">${p.bed}</span><span class="bed-name">${esc(p.name)}${p.nameHi && p.nameHi !== p.name ? ` <small>${esc(p.nameHi)}</small>` : ''}</span></div>
      <div class="bed-meta">${p.primi === true ? 'First baby' : p.primi === false ? 'Had baby before' : ''} · ${hoursInLabour(p, now).toFixed(1)} h</div>
      <div class="bed-vitals"><span><b>${dil ? dil.v : '–'}</b> cm</span><span><b class="${fhr && (fhr.v < 110 || fhr.v > 160) ? 'bad' : ''}">${fhr ? fhr.v : '–'}</b> FHR</span></div>
      ${alerts.length ? `<div class="bed-alert">${alerts.map((a) => esc(ALERT_LABEL[a.type])).join(' · ')}</div>` : ''}
      <div class="bed-next">${due.length ? `Due now: ${due.map((d) => esc(fieldName(d.field, 'en'))).join(', ')}` : `Next check in ${mins} min`}</div>
      ${unconf ? '<div class="bed-unconf">Has unconfirmed reading</div>' : ''}
    </button>`;
  }).join('') || '<p class="empty">No women in labour. Say "Vaani, new patient bed one, name …" to admit.</p>';
}

function renderChart() {
  const p = activePatient(app.ward, app.selectedBed);
  if (!p) { $('#chart').innerHTML = ''; $('#chart-title').textContent = 'Partograph'; return; }
  $('#chart-title').textContent = `Partograph · Bed ${p.bed} · ${p.name}`;
  $('#chart').innerHTML = partographSVG(p, Date.now());
}

function renderAlerts() {
  const list = openAlerts().filter((a) => !a.ack);
  const el = $('#alert-banner');
  if (!list.length) { el.hidden = true; return; }
  el.hidden = false;
  const a = list[list.length - 1];
  const p = activePatient(app.ward, a.bed);
  $('#alert-text').textContent = `Bed ${a.bed} · ${p?.name ?? ''} · ${ALERT_LABEL[a.type]}${list.length > 1 ? `  (+${list.length - 1} more)` : ''}`;
  $('#alert-hint').textContent = app.lang === 'hi' ? 'बोलिए "सुन लिया"' : 'Say "got it"';
}

function renderConversation() {
  $('#conversation').innerHTML = app.conversation.map((c) =>
    `<li class="${c.who}"><span class="who">${c.who === 'vaani' ? 'Vaani' : c.who === 'nurse' ? 'Nurse' : 'Heard (no wake word)'}</span> ${esc(c.text)}</li>`).join('');
}

function renderAudit() {
  $('#audit').innerHTML = app.ward.audit.slice(0, 30).map((e) =>
    `<tr><td>${hhmm(e.at)}</td><td>${e.bed ?? ''}</td><td>${esc(e.action)}</td><td>${esc(e.detail ?? '')}</td><td>${e.confirmed ? 'yes' : '<span class="bad">no</span>'}</td><td>${esc(e.source ?? '')}</td><td class="heard">${esc(e.heard ?? '')}</td></tr>`).join('');
}

function renderCalls() {
  $('#calls').innerHTML = app.calls.map((c) =>
    `<li><div class="call-head">Calling ${esc(c.to)} <span>${esc(c.phone)}</span> · ${hhmm(c.at)}</div><div class="sms">SMS: ${esc(c.sms)}</div></li>`).join('') ||
    '<li class="empty">No calls yet. Crossing the alert or action line, or leaving an alert unacknowledged for 5 minutes, calls the medical officer.</li>';
}

function renderMode() {
  const labels = { idle: app.lang === 'hi' ? 'सुन रही है…' : 'Listening…', command: 'Listening for command', confirm: 'Waiting for yes / no', ask_name: app.lang === 'hi' ? 'मरीज़ का नाम बोलिए' : 'Say patient name', which_field: 'Say the corrected value', which_bed: 'Which bed?' };
  $('#mode').textContent = labels[app.mode];
  $('#mode').className = `mode ${app.mode}`;
}

function renderMic() {
  const m = { off: 'Mic off', listening: 'Listening', stopped: 'Mic paused', denied: 'Mic blocked: allow microphone access', unsupported: 'Voice not supported in this browser: use Chrome or Edge, or type below' };
  const s = app.micState;
  $('#mic').textContent = m[s] ?? `Mic: ${s.replace('error:', 'error ')}`;
  $('#mic').className = `mic ${s.startsWith('error') ? 'error' : s}`;
}

// ---------- referral sheet ----------

function showReferral(p) {
  const now = Date.now();
  const dil = lastValue(p, 'dilatation');
  const reasons = (p.openAlerts || []).map((a) => ALERT_LABEL[a.type]);
  const rows = p.readings.slice(-12).reverse().map((r) =>
    `<tr><td>${hhmm(r.t)}</td><td>${r.dilatation ?? ''}</td><td>${r.fhr ?? ''}</td><td>${r.contractions != null ? `${r.contractions}${r.contractionSec ? ` × ${r.contractionSec}s` : ''}` : ''}</td><td>${r.pulse ?? ''}</td><td>${r.bpSys != null ? `${r.bpSys}/${r.bpDia ?? ''}` : ''}</td><td>${r.tempC ?? ''}</td><td>${r.confirmed === false ? 'unconfirmed' : ''}</td></tr>`).join('');
  const summary = `Referral: ${p.name}, ${p.primi ? 'primigravida' : 'multigravida'}, admitted ${hhmm(p.admittedAt)}, ${hoursInLabour(p, now).toFixed(1)} h. ` +
    `Cervix ${dil ? dil.v : '?'} cm${p.activeStart ? ` (${p.activeStart.d} cm at ${hhmm(p.activeStart.t)})` : ''}. Reason: ${reasons.join(', ') || 'clinical decision'}.`;
  $('#ref-body').innerHTML = `
    <p class="ref-summary">${esc(summary)}</p>
    ${partographSVG(p, now)}
    <table class="ref-table"><thead><tr><th>Time</th><th>cm</th><th>FHR</th><th>Contr.</th><th>Pulse</th><th>BP</th><th>Temp</th><th></th></tr></thead><tbody>${rows}</tbody></table>`;
  $('#ref-wa').href = `https://wa.me/?text=${encodeURIComponent(summary)}`;
  $('#referral').hidden = false;
}

// ---------- wiring ----------

async function startShift() {
  app.started = true;
  app.micPaused = false;
  $('#start').hidden = true;
  $('#pause-mic').hidden = false;
  makeEngine();
  app.engine.start?.();
  speaker.chime();
  await say(app.lang === 'hi' ? 'शिफ्ट शुरू। सीधे बोलिए।' : 'Shift started. Speak anytime, no wake word needed.');
}

function setup() {
  $('#start').disabled = true;
  $('#lang').value = app.lang;
  $('#lang').addEventListener('change', (e) => {
    app.lang = e.target.value;
    localStorage.setItem('pv-lang', app.lang);
    app.engine?.setLang(speechLang());
    renderMode();
    renderSamples();
  });
  $('#engine').addEventListener('change', (e) => {
    app.engineKind = e.target.value;
    if (app.started) { makeEngine(); app.engine.start(); }
  });
  $('#start').addEventListener('click', startShift);
  $('#pause-mic').addEventListener('click', () => {
    if (!app.started) return;
    app.micPaused = !app.micPaused;
    if (app.micPaused) {
      app.engine?.pause();
      $('#pause-mic').textContent = '▶ Resume mic';
      $('#pause-mic').classList.add('paused');
      resetConversation();
    } else {
      app.engine?.resume();
      $('#pause-mic').textContent = '⏸ Pause mic';
      $('#pause-mic').classList.remove('paused');
    }
  });
  $('#mute').addEventListener('click', () => {
    speaker.muted = !speaker.muted;
    $('#mute').textContent = speaker.muted ? 'Unmute voice' : 'Mute voice';
  });
  $('#reset').addEventListener('click', () => {
    if (!confirm('Reset the demo ward? All entered readings will be cleared.')) return;
    app.ward = resetWard();
    app.calls = [];
    resetConversation();
    renderCalls();
    render();
  });
  $('#beds').addEventListener('click', (e) => {
    const b = e.target.closest('.bed');
    if (b) { app.selectedBed = Number(b.dataset.bed); render(); }
  });
  $('#ack').addEventListener('click', () => acknowledge(null));
  $('#typed').addEventListener('submit', (e) => {
    e.preventDefault();
    const v = $('#typed-input').value;
    $('#typed-input').value = '';
    handle(v, { typed: true });
  });
  $('#samples').addEventListener('click', (e) => {
    const s = e.target.closest('[data-say]');
    if (s) handle(s.dataset.say, { typed: true });
  });
  $('#ref-close').addEventListener('click', () => { $('#referral').hidden = true; });
  $('#ref-print').addEventListener('click', () => window.print());
  $('#show-ref').addEventListener('click', () => {
    const p = activePatient(app.ward, app.selectedBed);
    if (p) showReferral(p);
  });

  fetch('/api/config').then((r) => r.json()).then((c) => {
    app.sarvamAvailable = !!c.sarvam;
    const opt = $('#engine option[value="sarvam"]');
    opt.disabled = !c.sarvam;
    opt.textContent = c.sarvam ? 'Sarvam (22 languages)' : 'Sarvam: SARVAM_API_KEY not set';
    $('#start').disabled = false;
  }).catch(() => { $('#start').disabled = false; });

  renderSamples();
  renderMode();
  renderMic();
  renderCalls();
  render();
  setInterval(tick, 5000);
}

const SAMPLES = {
  hi: [
    'वाणी, बेड तीन, छह सेंटीमीटर, धड़कन एक सौ छत्तीस',
    'वाणी, बेड एक, धड़कन एक सौ चालीस, तीन कॉन्ट्रैक्शन चालीस सेकंड',
    'वाणी, बेड दो, धड़कन एक सौ',
    'हाँ', 'नहीं', 'सुन लिया',
    'वाणी, बेड तीन का हाल',
    'वाणी, नया मरीज़ बेड चार, नाम अनीता, पहला बच्चा',
    'वाणी, बेड तीन रेफर',
  ],
  en: [
    'Vaani, bed three, six centimetres, heart rate one thirty six',
    'Vaani, bed one, heart rate one forty, three contractions forty seconds',
    'Vaani, bed two, BP one fifty by hundred',
    'yes', 'no', 'got it',
    'Vaani, bed three status',
    'Vaani, new patient bed four, name Anita, first baby',
    'Vaani, refer bed three',
  ],
};

function renderSamples() {
  $('#samples').innerHTML = SAMPLES[app.lang].map((s) => `<button type="button" data-say="${esc(s)}">${esc(s)}</button>`).join('');
}

setup();
