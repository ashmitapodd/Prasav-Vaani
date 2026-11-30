// Prasav Vaani server. Node standard library only: serves the app and, if SARVAM_API_KEY
// is set, forwards recorded audio to Sarvam speech-to-text. Starts fine without any key.
import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(new URL('./public', import.meta.url)));
const PORT = Number(process.env.PORT) || 3000;
const SARVAM_KEY = (process.env.SARVAM_API_KEY || '').trim();
const SARVAM_URL = 'https://api.sarvam.ai/speech-to-text';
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
  if (!file.startsWith(ROOT + '/') && file !== ROOT) return sendJSON(res, 403, { error: 'forbidden' });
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

const server = http.createServer(async (req, res) => {
  const { pathname } = new URL(req.url, 'http://localhost');
  if (pathname === '/api/health') return sendJSON(res, 200, { ok: true });
  if (pathname === '/api/config') return sendJSON(res, 200, { sarvam: hasSarvamKey() });
  if (pathname === '/api/stt' && req.method === 'POST') return speechToText(req, res);
  if (req.method !== 'GET' && req.method !== 'HEAD') return sendJSON(res, 405, { error: 'method not allowed' });
  return serveStatic(req, res);
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Prasav Vaani running on http://localhost:${PORT}`);
  console.log(hasSarvamKey() ? 'Sarvam speech-to-text: enabled' : 'Sarvam speech-to-text: SARVAM_API_KEY not set (browser speech still works)');
});
