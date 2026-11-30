// Prasav Vaani server. Node standard library only: serves the app and, if SARVAM_API_KEY
// is set, forwards recorded audio to Sarvam speech-to-text. Starts fine without any key.
import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(new URL('./public', import.meta.url)));
const PORT = Number(process.env.PORT) || 3000;
const SARVAM_KEY = (process.env.SARVAM_API_KEY || '').trim();
const SARVAM_URL = 'https://api.sarvam.ai/speech-to-text';
const SARVAM_CHAT_URL = 'https://api.sarvam.ai/v1/chat/completions';
const KEYTERMS = ['Vaani', 'bed', 'centimetre', 'heart rate', 'contractions', 'seconds', 'pulse', 'BP', 'temperature', 'meconium', 'liquor', 'refer', 'delivery', 'new patient', 'first baby'];
const MAX_AUDIO_BYTES = 5 * 1024 * 1024;

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.json': 'application/json',
};

const hasSarvamKey = () => SARVAM_KEY !== '' && !SARVAM_KEY.startsWith('your_');

function sendJSON(res, code, body) {
  res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}

async function serveStatic(req, res) {
  const url = new URL(req.url, 'http://localhost');
  let path;
  try { path = decodeURIComponent(url.pathname); } catch { return sendJSON(res, 400, { error: 'bad path' }); }
  if (path === '/') path = '/index.html';
  const file = normalize(join(ROOT, path));
  if (!file.startsWith(ROOT + sep) && file !== ROOT) return sendJSON(res, 403, { error: 'forbidden' });
  try {
    const s = await stat(file);
    if (!s.isFile()) throw new Error('not a file');
    const body = await readFile(file);
    res.writeHead(200, {
      'Content-Type': TYPES[extname(file)] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
      'X-Content-Type-Options': 'nosniff',
    });
    res.end(body);
  } catch {
    sendJSON(res, 404, { error: 'not found' });
  }
}

function readBody(req, limit) {
  return new Promise((ok, fail) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) { fail(new Error('audio too large')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => ok(Buffer.concat(chunks)));
    req.on('error', fail);
  });
}

// Sarvam translate mode returns English text for speech in any of its supported Indian
// languages, so one English/Hindi parser covers nurses who speak Odia, Tamil, Bengali and others.
async function speechToText(req, res) {
  if (!hasSarvamKey()) return sendJSON(res, 503, { error: 'SARVAM_API_KEY not set' });
  let audio;
  try { audio = await readBody(req, MAX_AUDIO_BYTES); } catch (e) { return sendJSON(res, 413, { error: e.message }); }
  if (!audio.length) return sendJSON(res, 400, { error: 'empty audio' });

  const type = (req.headers['content-type'] || 'audio/webm').split(';')[0];
  const form = new FormData();
  form.append('file', new Blob([audio], { type }), type.includes('ogg') ? 'speech.ogg' : type.includes('mp4') ? 'speech.mp4' : 'speech.webm');
  form.append('model', 'saaras:v4');
  form.append('mode', 'translate');
  form.append('language_code', 'unknown');
  form.append('keyterms', JSON.stringify(KEYTERMS));

  try {
    const r = await fetch(SARVAM_URL, {
      method: 'POST',
      headers: { 'api-subscription-key': SARVAM_KEY },
      body: form,
      signal: AbortSignal.timeout(15000),
    });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) return sendJSON(res, 502, { error: data?.error?.message || `Sarvam returned ${r.status}` });
    sendJSON(res, 200, { transcript: data.transcript || '', language: data.language_code || null });
  } catch (e) {
    sendJSON(res, 502, { error: `Sarvam request failed: ${e.message}` });
  }
}

async function extractIntent(req, res) {
  if (!hasSarvamKey()) return sendJSON(res, 503, { error: 'SARVAM_API_KEY not set' });
  let body;
  try {
    const raw = await readBody(req, 50000);
    body = JSON.parse(raw.toString());
  } catch { return sendJSON(res, 400, { error: 'bad json' }); }

  const { text, mode, pendingBed, conversationHistory = [] } = body;

  const recentTurns = conversationHistory.slice(0, 6).reverse().map(c => ({
    role: c.who === 'nurse' ? 'user' : 'assistant',
    content: c.text,
  }));

  const system = `You are Vaani, an AI assistant for Indian labour room nurses recording WHO partograph data.
Understand nurse speech (Hindi/English/mixed) and extract intent + data.
Return ONLY a single valid JSON object. No explanation, no markdown, no code blocks.

Schema:
{"intent":"reading"|"admit"|"status"|"refer"|"deliver"|"correct"|"ack"|"cancel"|"name"|null,
 "bed":number|null,"name":string|null,"primi":true|false|null,
 "fields":{"dilatation":number|null,"fhr":number|null,"contractions":number|null,
           "contractionSec":number|null,"pulse":number|null,"bpSys":number|null,
           "bpDia":number|null,"tempC":number|null,"liquor":"C"|"M"|"B"|null},
 "clarify":string|null}

RULES:
1. If intent is null, ALWAYS set clarify to a short helpful question in the same language as input.
2. If mode=which_bed and input is any number or number word → extract as bed number.
3. If mode=ask_name → intent="name", put full spoken text as name.
4. If mode=confirm and input means yes (हाँ/ha/yes/correct/sahi/theek/okay/right) → intent="ack".
5. If mode=confirm and input means no (नहीं/no/nahi/galat/wrong/incorrect) → intent="cancel".
6. STT errors to tolerate: "bad X"→"bed X", "Bedford"→"bed 4", "bet X"→"bed X".
7. omit null fields inside "fields" object.

Hindi numbers: एक=1,दो=2,तीन=3,चार=4,पांच=5,छह=6,सात=7,आठ=8,नौ=9,दस=10,
ग्यारह=11,बारह=12,तेरह=13,चौदह=14,पंद्रह=15,सोलह=16,सत्रह=17,अठारह=18,उन्नीस=19,
बीस=20,तीस=30,चालीस=40,पचास=50,साठ=60,सत्तर=70,अस्सी=80,नब्बे=90,सौ=100,
डेढ़=1.5,ढाई=2.5,साढ़े X=X+0.5. Compound: "एक सौ छत्तीस"=136,"एक सौ दस"=110.

Current context: mode=${mode || 'idle'}${pendingBed ? `, pending bed=${pendingBed}` : ''}

Examples:
"बेड तीन, छह सेंटीमीटर, धड़कन एक सौ छत्तीस" → {"intent":"reading","bed":3,"fields":{"dilatation":6,"fhr":136},"clarify":null}
"bed 2 heart rate 140 BP 150 by 90" → {"intent":"reading","bed":2,"fields":{"fhr":140,"bpSys":150,"bpDia":90},"clarify":null}
"new patient bed 4 first baby" → {"intent":"admit","bed":4,"primi":true,"fields":{},"clarify":null}
"नया मरीज़ बेड चार पहला बच्चा" → {"intent":"admit","bed":4,"primi":true,"fields":{},"clarify":null}
"4" (mode=which_bed) → {"intent":"reading","bed":4,"fields":{},"clarify":null}
"चार" (mode=which_bed) → {"intent":"reading","bed":4,"fields":{},"clarify":null}
"अनीता देवी" (mode=ask_name) → {"intent":"name","name":"अनीता देवी","fields":{},"clarify":null}
"हाँ" (mode=confirm) → {"intent":"ack","fields":{},"clarify":null}
"yes correct" (mode=confirm) → {"intent":"ack","fields":{},"clarify":null}
"नहीं" (mode=confirm) → {"intent":"cancel","fields":{},"clarify":null}
"सुन लिया" → {"intent":"ack","fields":{},"clarify":null}
"bad four status" → {"intent":"status","bed":4,"fields":{},"clarify":null}
"what does pressure mean" → {"intent":null,"fields":{},"clarify":"क्या आप BP रिकॉर्ड करना चाहती हैं? जैसे: बेड एक, बीपी एक सौ चालीस नब्बे"}`;

  try {
    const r = await fetch(SARVAM_CHAT_URL, {
      method: 'POST',
      headers: { 'api-subscription-key': SARVAM_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: 'sarvam-105b-conversations', messages: [{ role: 'system', content: system }, ...recentTurns, { role: 'user', content: text }], max_tokens: 200, temperature: 0 }),
      signal: AbortSignal.timeout(10000),
    });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) return sendJSON(res, 502, { error: data?.error?.message || `LLM ${r.status}` });

    const content = data.choices?.[0]?.message?.content || '{}';
    const match = content.match(/\{[\s\S]*\}/);
    if (!match) return sendJSON(res, 200, { intent: null, bed: null, name: null, primi: null, fields: {} });

    const p = JSON.parse(match[0]);
    sendJSON(res, 200, {
      intent: p.intent ?? null,
      bed: typeof p.bed === 'number' ? p.bed : null,
      name: p.name ?? null,
      primi: p.primi ?? null,
      fields: p.fields ?? {},
      clarify: p.clarify ?? null,
    });
  } catch (e) {
    sendJSON(res, 502, { error: `LLM failed: ${e.message}` });
  }
}

const server = http.createServer(async (req, res) => {
  const { pathname } = new URL(req.url, 'http://localhost');
  if (pathname === '/api/health') return sendJSON(res, 200, { ok: true });
  if (pathname === '/api/config') return sendJSON(res, 200, { sarvam: hasSarvamKey() });
  if (pathname === '/api/stt' && req.method === 'POST') return speechToText(req, res);
  if (pathname === '/api/extract' && req.method === 'POST') return extractIntent(req, res);
  if (req.method !== 'GET' && req.method !== 'HEAD') return sendJSON(res, 405, { error: 'method not allowed' });
  return serveStatic(req, res);
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Prasav Vaani running on http://localhost:${PORT}`);
  console.log(hasSarvamKey() ? 'Sarvam speech-to-text: enabled' : 'Sarvam speech-to-text: SARVAM_API_KEY not set (browser speech still works)');
});
