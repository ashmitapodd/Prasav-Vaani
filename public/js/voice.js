// Speech in and out. Two engines:
//  - BrowserEngine: the browser's own speech recognition (Chrome/Edge). Needs no key.
//  - SarvamEngine: records an utterance with a simple loudness detector and sends it to
//    /api/stt (Sarvam saaras:v4, translate mode), which works for Odia, Tamil and 20 other languages.
// Both emit the same events, so the rest of the app does not care which one is running.

export class BrowserEngine {
  constructor({ lang, onFinal, onInterim, onState }) {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    this.supported = !!SR;
    this.lang = lang;
    this.onFinal = onFinal;
    this.onInterim = onInterim;
    this.onState = onState;
    this.wanted = false;
    this.paused = false;
    if (!SR) return;
    this.rec = new SR();
    this.rec.continuous = true;
    this.rec.interimResults = true;
    this.rec.maxAlternatives = 1;
    this.rec.lang = lang;
    this.rec.onresult = (e) => {
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        const text = r[0].transcript.trim();
        if (!text) continue;
        if (r.isFinal) this.onFinal(text, r[0].confidence);
        else this.onInterim(text);
      }
    };
    this.rec.onend = () => {
      this.running = false;
      if (this.wanted && !this.paused) setTimeout(() => this._start(), 150);
      else this.onState('stopped');
    };
    this.rec.onerror = (e) => {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
        this.wanted = false;
        this.onState('denied');
      } else if (e.error !== 'no-speech' && e.error !== 'aborted') {
        this.onState(`error:${e.error}`);
      }
    };
  }

  _start() {
    if (this.running || !this.rec) return;
    try { this.rec.lang = this.lang; this.rec.start(); this.running = true; this.onState('listening'); }
    catch { /* already started */ }
  }

  start() { this.wanted = true; this.paused = false; this._start(); }
  stop() { this.wanted = false; try { this.rec?.stop(); } catch { /* noop */ } }
  pause() { this.paused = true; try { this.rec?.abort(); } catch { /* noop */ } }
  resume() { this.paused = false; if (this.wanted) this._start(); }
  setLang(lang) { this.lang = lang; if (this.running) { try { this.rec.abort(); } catch { /* restarts in onend */ } } }
}

export class SarvamEngine {
  constructor({ lang, onFinal, onInterim, onState }) {
    this.supported = !!(navigator.mediaDevices && window.MediaRecorder);
    this.lang = lang;
    this.onFinal = onFinal;
    this.onInterim = onInterim;
    this.onState = onState;
    this.paused = false;
  }

  async start() {
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({ audio: { noiseSuppression: true, echoCancellation: true } });
    } catch {
      this.onState('denied');
      return;
    }
    const ctx = new AudioContext();
    const src = ctx.createMediaStreamSource(this.stream);
    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 1024;
    src.connect(this.analyser);
    this.buf = new Uint8Array(this.analyser.fftSize);
    this.onState('listening');
    this.loop();
  }

  level() {
    this.analyser.getByteTimeDomainData(this.buf);
    let sum = 0;
    for (const v of this.buf) sum += ((v - 128) / 128) ** 2;
    return Math.sqrt(sum / this.buf.length);
  }

  loop() {
    const THRESH = 0.045, SILENCE_MS = 1100, MAX_MS = 15000;
    let recorder = null, chunks = [], lastLoud = 0, startedAt = 0;
    const tick = () => {
      if (!this.stream) return;
      const loud = !this.paused && this.level() > THRESH;
      const now = performance.now();
      if (loud) lastLoud = now;
      if (!recorder && loud) {
        chunks = [];
        recorder = new MediaRecorder(this.stream);
        recorder.ondataavailable = (e) => chunks.push(e.data);
        recorder.onstop = () => this.send(new Blob(chunks, { type: recorder.mimeType }));
        recorder.start();
        startedAt = now;
        this.onInterim('…');
      } else if (recorder && (now - lastLoud > SILENCE_MS || now - startedAt > MAX_MS || this.paused)) {
        const r = recorder;
        recorder = null;
        if (now - startedAt > 500 && !this.paused) r.stop();
        else { r.onstop = null; r.stop(); }
      }
      this.raf = requestAnimationFrame(tick);
    };
    tick();
  }

  async send(blob) {
    this.onInterim('Sarvam sun raha hai…');
    try {
      const res = await fetch('/api/stt', { method: 'POST', headers: { 'Content-Type': blob.type || 'audio/webm' }, body: blob });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'stt failed');
      if (data.transcript) this.onFinal(data.transcript, 1);
    } catch (e) {
      this.onState(`error:${e.message}`);
    }
  }

  stop() { cancelAnimationFrame(this.raf); this.stream?.getTracks().forEach((t) => t.stop()); this.stream = null; this.onState('stopped'); }
  pause() { this.paused = true; }
  resume() { this.paused = false; }
  setLang(lang) { this.lang = lang; }
}

// Text to speech with the browser's built-in voices. The microphone is paused while speaking
// so the app never hears and acts on its own voice.
export class Speaker {
  constructor({ beforeSpeak, afterSpeak }) {
    this.beforeSpeak = beforeSpeak;
    this.afterSpeak = afterSpeak;
    this.queue = Promise.resolve();
    this.muted = false;
    this.voices = [];
    const load = () => { this.voices = window.speechSynthesis?.getVoices() ?? []; };
    load();
    if (window.speechSynthesis) window.speechSynthesis.onvoiceschanged = load;
  }

  pickVoice(lang) {
    const exact = this.voices.filter((v) => v.lang === lang || v.lang.replace('_', '-') === lang);
    const google = exact.find((v) => /google/i.test(v.name));
    return google || exact[0] || this.voices.find((v) => v.lang.startsWith(lang.slice(0, 2))) || null;
  }

  say(text, lang = 'hi-IN') {
    this.queue = this.queue.then(() => this._say(text, lang));
    return this.queue;
  }

  _say(text, lang) {
    return new Promise((resolve) => {
      if (this.muted || !window.speechSynthesis) return resolve();
      this.beforeSpeak?.();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = lang;
      const v = this.pickVoice(lang);
      if (v) u.voice = v;
      u.rate = 0.95;
      let done = false;
      const finish = () => { if (done) return; done = true; this.afterSpeak?.(); resolve(); };
      u.onend = finish;
      u.onerror = finish;
      setTimeout(finish, 3000 + text.length * 120);
      window.speechSynthesis.speak(u);
    });
  }

  chime() {
    try {
      const ctx = this._ctx || (this._ctx = new AudioContext());
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.value = 880;
      g.gain.setValueAtTime(0.0001, ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.2, ctx.currentTime + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.25);
      o.connect(g).connect(ctx.destination);
      o.start();
      o.stop(ctx.currentTime + 0.3);
    } catch { /* audio not available */ }
  }
}
