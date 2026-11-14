/* ============================================================
   Audio — every sound is synthesised with WebAudio (no files)
   ============================================================ */
const Sfx = {
  ctx: null, out: null, noiseBuf: null, vol: 0.8, last: {},
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    try {
      this.ctx = new AC();
      this.out = this.ctx.createGain(); this.out.gain.value = this.vol;
      const comp = this.ctx.createDynamicsCompressor();
      this.out.connect(comp); comp.connect(this.ctx.destination);
      const len = this.ctx.sampleRate, buf = this.ctx.createBuffer(1, len, len), d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this.noiseBuf = buf;
    } catch (e) { this.ctx = null; }
  },
  setVolume(v) { this.vol = v; if (this.out) this.out.gain.value = v; },
  // rate-limit helper so physics chatter doesn't stack hundreds of voices
  gate(key, ms) { const n = performance.now(); if (this.last[key] && n - this.last[key] < ms) return false; this.last[key] = n; return true; },
  tone(type, f0, f1, dur, gain, delay) {
    const c = this.ctx; if (!c) return; const t = c.currentTime + (delay || 0);
    const o = c.createOscillator(), g = c.createGain(); o.type = type;
    o.frequency.setValueAtTime(f0, t); if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.out); o.start(t); o.stop(t + dur + 0.02);
  },
  noise(type, f0, f1, q, dur, gain, delay, attack) {
    const c = this.ctx; if (!c) return; const t = c.currentTime + (delay || 0);
    const s = c.createBufferSource(); s.buffer = this.noiseBuf; s.loop = true;
    const f = c.createBiquadFilter(); f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(f0, t); if (f1 !== f0) f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t + (attack || 0.008)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(this.out); s.start(t, Math.random() * 0.8); s.stop(t + dur + 0.02);
  },
  bounce(i, outdoor) {
    if (!this.ctx || i < 0.04 || !this.gate('b', 45)) return; i = clamp(i, 0, 1);
    this.tone('sine', outdoor ? 190 : 165, 62, 0.16, 0.75 * i);
    this.noise('lowpass', outdoor ? 1900 : 1100, 300, 0.7, 0.07, 0.45 * i);
  },
  rim(i) {
    if (!this.ctx || i < 0.03 || !this.gate('r', 40)) return; i = clamp(i, 0, 1);
    [[523, 0.3], [1247, 0.22], [1870, 0.16], [2733, 0.1], [3620, 0.06]].forEach(([f, g]) => this.tone('sine', f * rand(0.99, 1.01), f * 0.995, 0.5 + Math.random() * 0.25, g * i));
    this.noise('bandpass', 2400, 1800, 2, 0.05, 0.35 * i);
    this.tone('sine', 140, 90, 0.2, 0.3 * i);
  },
  board(i) {
    if (!this.ctx || i < 0.04 || !this.gate('bd', 60)) return; i = clamp(i, 0, 1);
    this.tone('sine', 120, 70, 0.22, 0.7 * i); this.tone('triangle', 310, 240, 0.12, 0.25 * i);
    this.noise('bandpass', 520, 380, 1.2, 0.1, 0.5 * i);
  },
  swish(chain, clean) {
    if (!this.ctx || !this.gate('sw', 250)) return;
    if (chain) {
      for (let k = 0; k < 9; k++) {
        const d = k * 0.034 + Math.random() * 0.02;
        this.noise('bandpass', rand(5200, 8200), rand(4200, 6000), 9, 0.09, 0.4 * (1 - k / 12), d);
        this.tone('sine', rand(3100, 5200), rand(2600, 3400), 0.08, 0.05, d);
      }
    } else {
      this.noise('bandpass', clean ? 5200 : 4200, 1100, 0.9, clean ? 0.42 : 0.34, clean ? 0.75 : 0.6, 0, 0.03);
      this.noise('highpass', 6000, 3000, 0.6, 0.2, 0.22, 0.02, 0.02);
      this.tone('sine', 210, 120, 0.12, 0.12, 0.05);
    }
  },
  squeak() {
    if (!this.ctx || !this.gate('sq', 320)) return; const f = rand(1900, 2700);
    this.tone('sawtooth', f, f * rand(1.15, 1.4), rand(0.05, 0.09), 0.035);
  },
  step() { if (this.ctx && this.gate('st', 120)) this.noise('lowpass', 500, 200, 0.8, 0.05, 0.1); },
  whoosh() { if (this.ctx) this.noise('bandpass', 700, 1700, 0.8, 0.22, 0.2, 0, 0.08); },
  buzzer() { if (!this.ctx) return; [196, 247, 294].forEach((f) => this.tone('sawtooth', f, f, 0.95, 0.16)); },
  whistle() { if (!this.ctx) return; this.tone('square', 2350, 2300, 0.28, 0.06); this.tone('square', 2480, 2440, 0.28, 0.05); },
  click() { if (this.ctx && this.gate('ck', 30)) this.tone('triangle', 880, 660, 0.05, 0.14); },
  good() { if (!this.ctx) return; this.tone('triangle', 660, 660, 0.09, 0.14); this.tone('triangle', 990, 990, 0.14, 0.14, 0.08); },
  bad() { if (this.ctx) this.tone('triangle', 220, 160, 0.2, 0.14); },
};
