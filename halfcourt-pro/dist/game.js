(function(){
'use strict';
/* ---------- 00-core.js ---------- */
/* ============================================================
   HALFCOURT PRO — core constants, helpers, data, storage
   Units are metres. Baseline is z = 0, half-court line z = 14.33.
   ============================================================ */
const TAU = Math.PI * 2, GRAV = 9.81, V3 = THREE.Vector3;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (t) => t * t * (3 - 2 * t);
const sstep = (a, b, x) => smooth(clamp((x - a) / (b - a), 0, 1));
const damp = (cur, target, rate, dt) => cur + (target - cur) * (1 - Math.exp(-rate * dt));
const angDiff = (a, b) => { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };
const dampAngle = (cur, target, rate, dt) => cur + angDiff(cur, target) * (1 - Math.exp(-rate * dt));
const rand = (a, b) => a + Math.random() * (b - a);
const pick = (arr) => arr[(Math.random() * arr.length) | 0];
const gauss = () => { let u = 0; while (!u) u = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(TAU * Math.random()); };
const r2 = (n) => Math.round(n * 100) / 100;
const r3 = (n) => Math.round(n * 1000) / 1000;

const COURT = {
  W: 15.24, L: 14.33, HW: 7.62, hoopZ: 1.6, rimY: 3.048, rimR: 0.2286, tubeR: 0.0095,
  boardZ: 1.22, boardW: 1.83, boardH: 1.07, boardY: 2.9, R3: 7.24, corner3: 6.7, ftZ: 5.79, keyHW: 2.44,
};
const HOOP = new V3(0, COURT.rimY, COURT.hoopZ);
const BALL_R = 0.119;
const CORNER_Z = COURT.hoopZ + Math.sqrt(COURT.R3 * COURT.R3 - COURT.corner3 * COURT.corner3);
function isThree(x, z) {
  if (z < CORNER_Z) return Math.abs(x) > COURT.corner3;
  const dz = z - COURT.hoopZ; return x * x + dz * dz > COURT.R3 * COURT.R3;
}
const hoopDist = (x, z) => Math.hypot(x, z - COURT.hoopZ);
const toFeet = (m) => m / 0.3048;
const fmtHeight = (inches) => Math.floor(inches / 12) + "'" + (inches % 12) + '"';

/* ---------- colour helpers ---------- */
function hexRgb(h) { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
function rgbHex(r, g, b) { return '#' + [r, g, b].map((v) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0')).join(''); }
function mixHex(a, b, t) { const A = hexRgb(a), B = hexRgb(b); return rgbHex(lerp(A[0], B[0], t), lerp(A[1], B[1], t), lerp(A[2], B[2], t)); }
function lum(h) { const [r, g, b] = hexRgb(h); return (0.299 * r + 0.587 * g + 0.114 * b) / 255; }
const inkOn = (h) => (lum(h) > 0.6 ? '#14161c' : '#ffffff');
/* three r128 treats material/light colours as linear; our palette is sRGB. Convert once per object so
   solid-coloured meshes match the (already decoded) canvas textures next to them. */
function linearize(root) {
  root.traverse((o) => {
    if (o.isLight) { if (!o.userData.lin) { o.userData.lin = 1; o.color.convertSRGBToLinear(); if (o.groundColor) o.groundColor.convertSRGBToLinear(); } return; }
    const ms = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
    for (const m of ms) if (m.color && !m.userData.lin) { m.userData.lin = 1; m.color.convertSRGBToLinear(); }
  });
}

/* ---------- the league (all teams are original) ---------- */
const LEAGUE = { name: 'Pro Halfcourt League', abbr: 'PHL' };
const TEAMS = [
  // East
  ['Boston', 'Beacons', 'BOS', '#12355b', '#f2c14e'], ['New York', 'Skyline', 'NYS', '#1f2430', '#3ad0e6'],
  ['Brooklyn', 'Bridges', 'BKB', '#5a2d0c', '#f0e6d2'], ['Philadelphia', 'Founders', 'PHF', '#7a1f2b', '#d9c08a'],
  ['Toronto', 'Frost', 'TOF', '#1b2a49', '#7fd3f7'], ['Chicago', 'Gusts', 'CHG', '#2b6777', '#f2f2f2'],
  ['Cleveland', 'Forge', 'CLF', '#b3541e', '#2b2b2b'], ['Detroit', 'Dynamos', 'DTD', '#0f4c81', '#ffd23f'],
  ['Indiana', 'Harvest', 'INH', '#c58b1a', '#3b2a1a'], ['Milwaukee', 'Anchors', 'MLA', '#1c4e4f', '#e9d8a6'],
  ['Atlanta', 'Embers', 'ATE', '#2e1f3b', '#f46036'], ['Charlotte', 'Aviators', 'CHA', '#5f6caf', '#ffb347'],
  ['Miami', 'Riptide', 'MIR', '#00a6a6', '#ff5d8f'], ['Orlando', 'Solar', 'ORS', '#3a0ca3', '#f9c80e'],
  ['Washington', 'Sentinels', 'WAS', '#3d405b', '#e07a5f'], ['Montreal', 'Voyageurs', 'MTV', '#7b2d26', '#f0f3bd'],
  // West
  ['Denver', 'Summit', 'DNS', '#4a6fa5', '#f4f1de'], ['Minnesota', 'Blizzard', 'MNB', '#1d3557', '#a8dadc'],
  ['Oklahoma', 'Stampede', 'OKS', '#9c4a1a', '#f2e8cf'], ['Portland', 'Pines', 'PTP', '#1b4332', '#d8f3dc'],
  ['Utah', 'Canyons', 'UTC', '#bc4b51', '#f4a259'], ['Bay Area', 'Fog', 'BAF', '#2b2d42', '#8d99ae'],
  ['Los Angeles', 'Palms', 'LAP', '#2a9d8f', '#e9c46a'], ['Hollywood', 'Lights', 'HWL', '#111111', '#f7d046'],
  ['Phoenix', 'Mirage', 'PXM', '#264653', '#e76f51'], ['Sacramento', 'Miners', 'SCM', '#495057', '#ffd60a'],
  ['Dallas', 'Wranglers', 'DLW', '#3a5a40', '#dad7cd'], ['Houston', 'Launch', 'HOL', '#0b132b', '#ff9f1c'],
  ['Memphis', 'Rhythm', 'MMR', '#5e548e', '#e0b1cb'], ['New Orleans', 'Krewe', 'NOK', '#4a148c', '#ffca3a'],
  ['Seattle', 'Rain', 'SER', '#2f6690', '#9bc53d'], ['Las Vegas', 'Jackpots', 'LVJ', '#b5179e', '#ffd166'],
].map((t, i) => ({ id: i, city: t[0], name: t[1], abbr: t[2], c1: t[3], c2: t[4], conf: i < 16 ? 'East' : 'West' }));

/* ---------- player options ---------- */
const POSITIONS = {
  PG: { name: 'Point Guard', h: 75, r: { spd: 92, thr: 88, mid: 86, fin: 84, dnk: 52, hdl: 95, stl: 88, blk: 40 } },
  SG: { name: 'Shooting Guard', h: 77, r: { spd: 88, thr: 92, mid: 90, fin: 84, dnk: 68, hdl: 86, stl: 82, blk: 48 } },
  SF: { name: 'Small Forward', h: 80, r: { spd: 84, thr: 84, mid: 85, fin: 88, dnk: 82, hdl: 78, stl: 76, blk: 62 } },
  PF: { name: 'Power Forward', h: 82, r: { spd: 76, thr: 74, mid: 80, fin: 90, dnk: 90, hdl: 64, stl: 62, blk: 80 } },
  C: { name: 'Center', h: 84, r: { spd: 68, thr: 60, mid: 72, fin: 92, dnk: 95, hdl: 52, stl: 52, blk: 92 } },
};
const RATING_NAMES = { spd: 'Speed', thr: 'Three', mid: 'Mid-Range', fin: 'Layup', dnk: 'Dunk', hdl: 'Handles', stl: 'Steal', blk: 'Block' };
const SKINS = ['#f6d7bd', '#eec3a0', '#dba77f', '#c68c5f', '#a8703f', '#8a5630', '#6b3f22', '#4a2a17'];
const HAIR_COLORS = ['#0e0c0b', '#2a1a10', '#4b2e17', '#7a4a22', '#b98a3c', '#e3cf9a', '#8f2a14', '#c8c8cc', '#2b5fd9', '#d43d8a', '#22a06b'];
const HAIR_STYLES = ['Bald', 'Buzz Cut', 'Fade', 'Afro', 'Curls', 'Flat Top', 'Mohawk', 'Cornrows', 'Locs', 'Man Bun', 'Long', 'Ponytail'];
const EYE_TYPES = ['Round', 'Almond', 'Narrow', 'Wide', 'Hooded'];
const EYE_COLORS = ['#3b2414', '#5a3a1e', '#7a5a2a', '#3f7a4a', '#3a6ea8', '#6b7780'];
const NOSE_TYPES = ['Straight', 'Broad', 'Pointed', 'Button', 'Roman'];
const FACIAL = ['Clean', 'Stubble', 'Mustache', 'Goatee', 'Chin Strap', 'Full Beard', 'Soul Patch'];
const BUILDS = ['Slim', 'Athletic', 'Strong'];
const JERSEY_STYLES = ['Home', 'Away', 'Alternate', 'Custom'];
const JERSEY_FONTS = [
  { name: 'Block', css: "'Anton', Impact, 'Arial Narrow Bold', sans-serif", w: '400' },
  { name: 'Varsity', css: "'Graduate', Rockwell, Georgia, serif", w: '400' },
  { name: 'Arena', css: "'Bebas Neue', 'Arial Narrow', sans-serif", w: '400' },
  { name: 'Script', css: "'Pacifico', 'Brush Script MT', cursive", w: '400' },
  { name: 'Tech', css: "'Orbitron', 'Courier New', monospace", w: '800' },
  { name: 'Heavy', css: "'Russo One', 'Arial Black', sans-serif", w: '400' },
];
const SHOE_COLORS = ['#f4f4f4', '#15161a', '#d7263d', '#1f6feb', '#f9c80e', '#22a06b', '#ff7a1a', '#8e44ad'];
const SHOT_STYLES = [
  { name: 'Classic', T: 0.74, jump: 0.42, set: 0.0 },
  { name: 'Quick Release', T: 0.6, jump: 0.3, set: -0.03 },
  { name: 'High Release', T: 0.86, jump: 0.52, set: 0.06 },
  { name: 'Set Shot', T: 0.68, jump: 0.12, set: -0.02 },
];
const SHOT_ARCS = [{ name: 'Flat', deg: 45 }, { name: 'Standard', deg: 51 }, { name: 'Rainbow', deg: 58 }];
const DRIBBLE_STYLES = [
  { name: 'Low & Tight', h: 0.4, T: 0.44 }, { name: 'Standard', h: 0.5, T: 0.52 }, { name: 'High & Loose', h: 0.57, T: 0.6 },
];
const DIFFICULTY = [
  { name: 'Rookie', sig: 0.24, react: 0.42, contest: 0.45, stl: 0.5 },
  { name: 'Pro', sig: 0.16, react: 0.3, contest: 0.65, stl: 0.8 },
  { name: 'All-Star', sig: 0.1, react: 0.2, contest: 0.82, stl: 1.0 },
  { name: 'Legend', sig: 0.06, react: 0.13, contest: 0.95, stl: 1.25 },
];

function defaultAppearance() {
  return {
    name: 'ROOKIE', num: 7, pos: 'SG', height: 77, build: 1, skin: 4, hair: 2, hairColor: 0, eyes: 1, eyeColor: 0,
    nose: 0, facial: 0, team: 0, jersey: { style: 0, color: '#d7263d', trim: '#ffffff', font: 0, size: 1 },
    shoes: 0, band: 0, sleeve: 0, shot: 0, arc: 1, dribble: 1,
  };
}
function randomAppearance(team) {
  const ap = defaultAppearance(), pos = pick(Object.keys(POSITIONS));
  Object.assign(ap, {
    name: pick(['ACE', 'JET', 'DUKE', 'RIO', 'KNOX', 'ZEKE', 'TREY', 'COLE', 'MAX', 'DASH', 'BLAZE', 'NOVA']), num: (Math.random() * 56) | 0,
    pos, height: POSITIONS[pos].h + ((Math.random() * 5) | 0) - 2, build: (Math.random() * 3) | 0, skin: (Math.random() * SKINS.length) | 0,
    hair: (Math.random() * HAIR_STYLES.length) | 0, hairColor: (Math.random() * 5) | 0, eyes: (Math.random() * 5) | 0,
    eyeColor: (Math.random() * 6) | 0, nose: (Math.random() * 5) | 0, facial: (Math.random() * FACIAL.length) | 0, team,
    shoes: (Math.random() * SHOE_COLORS.length) | 0, band: Math.random() < 0.3 ? 1 : 0, sleeve: Math.random() < 0.3 ? 1 : 0,
    shot: (Math.random() * 4) | 0, arc: (Math.random() * 3) | 0, dribble: (Math.random() * 3) | 0,
  });
  ap.jersey.font = (Math.random() * JERSEY_FONTS.length) | 0;
  return ap;
}
function sanitizeAppearance(src) {
  const d = defaultAppearance(); if (!src || typeof src !== 'object') return d;
  const int = (v, lo, hi, def) => (Number.isFinite(+v) ? clamp(Math.round(+v), lo, hi) : def);
  const col = (v, def) => (typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v) ? v : def);
  const j = src.jersey || {};
  return {
    name: String(src.name || d.name).replace(/[^A-Za-z0-9 .'-]/g, '').slice(0, 12).toUpperCase() || d.name,
    num: int(src.num, 0, 99, d.num), pos: POSITIONS[src.pos] ? src.pos : d.pos, height: int(src.height, 67, 89, d.height),
    build: int(src.build, 0, 2, 1), skin: int(src.skin, 0, SKINS.length - 1, 4), hair: int(src.hair, 0, HAIR_STYLES.length - 1, 2),
    hairColor: int(src.hairColor, 0, HAIR_COLORS.length - 1, 0), eyes: int(src.eyes, 0, 4, 1), eyeColor: int(src.eyeColor, 0, 5, 0),
    nose: int(src.nose, 0, 4, 0), facial: int(src.facial, 0, FACIAL.length - 1, 0), team: int(src.team, 0, TEAMS.length - 1, 0),
    jersey: { style: int(j.style, 0, 3, 0), color: col(j.color, d.jersey.color), trim: col(j.trim, d.jersey.trim), font: int(j.font, 0, JERSEY_FONTS.length - 1, 0), size: clamp(+j.size || 1, 0.6, 1.4) },
    shoes: int(src.shoes, 0, SHOE_COLORS.length - 1, 0), band: int(src.band, 0, 1, 0), sleeve: int(src.sleeve, 0, 1, 0),
    shot: int(src.shot, 0, 3, 0), arc: int(src.arc, 0, 2, 1), dribble: int(src.dribble, 0, 2, 1),
  };
}
function ratingsFor(ap) {
  const base = POSITIONS[ap.pos], r = Object.assign({}, base.r), dh = ap.height - base.h;
  r.spd -= dh * 0.9; r.hdl -= dh * 0.7; r.thr -= Math.max(0, dh) * 0.6; r.dnk += dh * 1.7; r.blk += dh * 1.4; r.fin += dh * 0.4;
  if (ap.build === 0) { r.spd += 2; r.blk -= 2; } else if (ap.build === 2) { r.spd -= 2; r.fin += 2; r.blk += 2; }
  for (const k in r) r[k] = clamp(Math.round(r[k]), 35, 99);
  return r;
}
function jerseyColors(ap) {
  const t = TEAMS[ap.team] || TEAMS[0], s = ap.jersey.style;
  if (s === 0) return { body: '#f7f7f5', trim: t.c1, text: t.c1, accent: t.c2, shorts: '#f7f7f5' };
  if (s === 1) return { body: t.c1, trim: t.c2, text: lum(t.c1) > 0.55 ? '#14161c' : '#ffffff', accent: t.c2, shorts: t.c1 };
  if (s === 2) return { body: t.c2, trim: t.c1, text: lum(t.c2) > 0.55 ? t.c1 : '#ffffff', accent: t.c1, shorts: t.c2 };
  return { body: ap.jersey.color, trim: ap.jersey.trim, text: lum(ap.jersey.color) > 0.55 ? (lum(ap.jersey.trim) < 0.5 ? ap.jersey.trim : '#14161c') : (lum(ap.jersey.trim) > 0.5 ? ap.jersey.trim : '#ffffff'), accent: ap.jersey.trim, shorts: ap.jersey.color };
}

/* ---------- court options ---------- */
const FLOORS = {
  indoor: [{ id: 'maple', name: 'Maple', c: '#d9a868' }, { id: 'honey', name: 'Honey Oak', c: '#c48a44' }, { id: 'walnut', name: 'Walnut', c: '#8b5d38' }, { id: 'graphite', name: 'Graphite', c: '#5f5a55' }],
  outdoor: [{ id: 'blacktop', name: 'Blacktop', c: '#3d4046' }, { id: 'blue', name: 'Blue Court', c: '#2d5f9c' }, { id: 'green', name: 'Green Court', c: '#2c6e4c' }, { id: 'clay', name: 'Red Clay', c: '#a04d38' }],
};
const PAINT_COLORS = ['#c0392b', '#1f6feb', '#14161c', '#1e8449', '#f39c12', '#6c3483', '#f4f4f4', '#0e7c86'];
const LINE_COLORS = ['#ffffff', '#14161c', '#f9c80e', '#e74c3c'];
function defaultCourt() {
  return { env: 'indoor', floorIn: 'maple', floorOut: 'blacktop', teamColors: true, paint: '#c0392b', lines: '#ffffff', net: 'nylon', board: 'glass', tod: 'day', logo: '' };
}
function sanitizeCourt(src) {
  const d = defaultCourt(); if (!src || typeof src !== 'object') return d;
  const oneOf = (v, list, def) => (list.includes(v) ? v : def);
  const col = (v, def) => (typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v) ? v : def);
  return {
    env: oneOf(src.env, ['indoor', 'outdoor'], d.env), floorIn: oneOf(src.floorIn, FLOORS.indoor.map((f) => f.id), d.floorIn),
    floorOut: oneOf(src.floorOut, FLOORS.outdoor.map((f) => f.id), d.floorOut), teamColors: !!src.teamColors,
    paint: col(src.paint, d.paint), lines: col(src.lines, d.lines), net: oneOf(src.net, ['nylon', 'chain'], d.net),
    board: oneOf(src.board, ['glass', 'white'], d.board), tod: oneOf(src.tod, ['day', 'sunset', 'night'], d.tod),
    logo: String(src.logo || '').replace(/[^A-Za-z0-9 ]/g, '').slice(0, 8).toUpperCase(),
  };
}

/* ---------- persistent profile ---------- */
const Store = {
  KEY: 'halfcourt-pro.v1',
  data: null,
  defaults() {
    return {
      created: false, ap: defaultAppearance(), court: defaultCourt(),
      settings: { controls: 'auto', quality: 'auto', volume: 0.8, meter: true, trail: true, camera: 1, difficulty: 1, target: 21, invertX: false },
      stats: { makes: 0, attempts: 0, swishes: 0, wins: 0, losses: 0, best: 0 },
    };
  },
  load() {
    const d = this.defaults();
    try {
      const raw = localStorage.getItem(this.KEY);
      if (raw) {
        const s = JSON.parse(raw);
        d.created = !!s.created; d.ap = sanitizeAppearance(s.ap); d.court = sanitizeCourt(s.court);
        Object.assign(d.settings, s.settings || {}); Object.assign(d.stats, s.stats || {});
      }
    } catch (e) { /* storage unavailable: play with defaults */ }
    this.data = d; return d;
  },
  save() { try { localStorage.setItem(this.KEY, JSON.stringify(this.data)); } catch (e) { /* ignore */ } },
};

/* ---------- 10-audio.js ---------- */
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

/* ---------- 20-court.js ---------- */
/* ============================================================
   Court — half court, one hoop, indoor arena / outdoor park,
   customisable floor, live net, practice ball rack
   ============================================================ */
const FLOOR = { x0: -10.5, z0: -3, size: 21 };

function canvasTex(cv, aniso) {
  const t = new THREE.CanvasTexture(cv); t.encoding = THREE.sRGBEncoding; t.anisotropy = aniso || 1; return t;
}
function mkCanvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
function courtColors(cfg, team) {
  const list = cfg.env === 'indoor' ? FLOORS.indoor : FLOORS.outdoor, id = cfg.env === 'indoor' ? cfg.floorIn : cfg.floorOut;
  const floor = (list.find((f) => f.id === id) || list[0]).c;
  const paint = cfg.teamColors ? team.c1 : cfg.paint;
  const accent = cfg.teamColors ? team.c2 : mixHex(cfg.paint, lum(cfg.paint) > 0.5 ? '#000000' : '#ffffff', 0.55);
  return { floor, paint, accent, lines: cfg.lines };
}

function drawFloor(cfg, team, px) {
  const cv = mkCanvas(px, px), g = cv.getContext('2d'), S = px / FLOOR.size;
  const X = (x) => (x - FLOOR.x0) * S, Z = (z) => (z - FLOOR.z0) * S;
  const C = COURT, col = courtColors(cfg, team), indoor = cfg.env === 'indoor';
  g.fillStyle = col.floor; g.fillRect(0, 0, px, px);
  if (indoor) {
    const pw = 0.09 * S;
    for (let x = 0; x < px; x += pw) {
      let z = -Math.random() * 2 * S;
      while (z < px) {
        const len = (0.9 + Math.random() * 1.5) * S;
        g.fillStyle = mixHex(col.floor, Math.random() < 0.5 ? '#fff2d6' : '#3a2410', Math.random() * 0.12);
        g.fillRect(x, z, pw, len); g.fillStyle = 'rgba(40,22,8,0.22)'; g.fillRect(x, z + len - 1, pw, 1); z += len;
      }
      g.fillStyle = 'rgba(40,22,8,0.14)'; g.fillRect(x, 0, 1, px);
    }
  } else {
    for (let i = 0; i < 16000; i++) {
      g.fillStyle = Math.random() < 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.09)';
      g.fillRect(Math.random() * px, Math.random() * px, 1 + Math.random() * 2, 1 + Math.random() * 2);
    }
    g.strokeStyle = 'rgba(0,0,0,0.28)'; g.lineWidth = 1.5;
    for (let i = 0; i < 7; i++) {
      let x = Math.random() * px, y = Math.random() * px; g.beginPath(); g.moveTo(x, y);
      for (let k = 0; k < 9; k++) { x += rand(-70, 70); y += rand(-70, 70); g.lineTo(x, y); } g.stroke();
    }
  }
  // run-off apron around the playing surface
  g.beginPath(); g.rect(0, 0, px, px); g.rect(X(-C.HW), Z(0), C.W * S, C.L * S);
  g.fillStyle = indoor ? col.paint : 'rgba(0,0,0,0.3)'; g.globalAlpha = indoor ? 0.9 : 1; g.fill('evenodd'); g.globalAlpha = 1;
  // paint + centre circle
  g.fillStyle = col.paint; g.globalAlpha = 0.92; g.fillRect(X(-C.keyHW), Z(0), C.keyHW * 2 * S, C.ftZ * S);
  g.beginPath(); g.arc(X(0), Z(C.L), 1.83 * S, Math.PI, TAU); g.closePath(); g.fill();
  g.fillStyle = col.accent; g.beginPath(); g.arc(X(0), Z(C.L), 0.61 * S, Math.PI, TAU); g.closePath(); g.fill();
  g.globalAlpha = 1;
  // lines
  g.strokeStyle = col.lines; g.lineWidth = Math.max(3, 0.05 * S); g.lineCap = 'butt';
  g.strokeRect(X(-C.HW), Z(0), C.W * S, C.L * S);
  g.strokeRect(X(-C.keyHW), Z(0), C.keyHW * 2 * S, C.ftZ * S);
  g.beginPath(); g.arc(X(0), Z(C.ftZ), 1.83 * S, 0, Math.PI); g.stroke();
  g.setLineDash([0.35 * S, 0.3 * S]); g.beginPath(); g.arc(X(0), Z(C.ftZ), 1.83 * S, Math.PI, TAU); g.stroke(); g.setLineDash([]);
  g.beginPath(); g.moveTo(X(-1.22), Z(C.boardZ)); g.lineTo(X(-1.22), Z(C.hoopZ)); g.arc(X(0), Z(C.hoopZ), 1.22 * S, Math.PI, 0, true); g.lineTo(X(1.22), Z(C.boardZ)); g.stroke();
  const a3 = Math.atan2(CORNER_Z - C.hoopZ, C.corner3);
  g.beginPath(); g.moveTo(X(-C.corner3), Z(0)); g.lineTo(X(-C.corner3), Z(CORNER_Z));
  g.arc(X(0), Z(C.hoopZ), C.R3 * S, Math.PI - a3, a3, true); g.lineTo(X(C.corner3), Z(0)); g.stroke();
  g.beginPath(); g.arc(X(0), Z(C.L), 1.83 * S, Math.PI, TAU); g.stroke();
  for (const z of [2.13, 3.0, 3.9, 4.8]) for (const s of [-1, 1]) { g.beginPath(); g.moveTo(X(s * C.keyHW), Z(z)); g.lineTo(X(s * (C.keyHW + 0.18)), Z(z)); g.stroke(); }
  // logo + wordmark
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = inkOn(col.paint); g.font = `400 ${0.62 * S}px 'Anton', Impact, 'Arial Narrow', sans-serif`;
  g.fillText((cfg.logo || team.abbr).toUpperCase(), X(0), Z(C.L - 1.12), 3.2 * S);
  g.fillStyle = indoor ? inkOn(col.paint) : 'rgba(255,255,255,0.55)';
  g.font = `400 ${0.7 * S}px 'Anton', Impact, 'Arial Narrow', sans-serif`;
  g.fillText(indoor ? (team.city + ' ' + team.name).toUpperCase() : 'HALFCOURT PARK', X(0), Z(-1.0), 13 * S);
  if (!indoor) { // scuffs so the paint looks played on
    for (let i = 0; i < 2600; i++) { g.fillStyle = Math.random() < 0.6 ? col.floor : 'rgba(0,0,0,0.25)'; g.globalAlpha = 0.35; g.fillRect(Math.random() * px, Math.random() * px, 2 + Math.random() * 3, 1 + Math.random() * 2); }
    g.globalAlpha = 1;
  }
  return cv;
}

function drawBoard(style, team) {
  const cv = mkCanvas(512, 300), g = cv.getContext('2d'), glass = style === 'glass';
  if (!glass) { g.fillStyle = '#f1f1ee'; g.fillRect(0, 0, 512, 300); } else { g.fillStyle = 'rgba(200,225,240,0.10)'; g.fillRect(0, 0, 512, 300); }
  g.strokeStyle = glass ? '#ffffff' : '#14161c'; g.lineWidth = 12; g.strokeRect(6, 6, 500, 288);
  const sw = (0.61 / COURT.boardW) * 512, sh = (0.457 / COURT.boardH) * 300, by = 300 - (0.148 / COURT.boardH) * 300;
  g.lineWidth = 10; g.strokeStyle = glass ? '#ffffff' : '#d9541e'; g.strokeRect(256 - sw / 2, by - sh, sw, sh);
  return cv;
}
function drawNetTex(chain) {
  const cv = mkCanvas(64, 64), g = cv.getContext('2d');
  g.strokeStyle = chain ? '#b9c0c8' : '#ffffff'; g.lineWidth = chain ? 9 : 7; g.lineCap = 'square';
  for (const o of [-64, 0, 64]) { g.beginPath(); g.moveTo(o, 0); g.lineTo(o + 64, 64); g.moveTo(o + 64, 0); g.lineTo(o, 64); g.stroke(); }
  return cv;
}
function drawBallTex() {
  const cv = mkCanvas(512, 256), g = cv.getContext('2d');
  g.fillStyle = '#c8622a'; g.fillRect(0, 0, 512, 256);
  for (let i = 0; i < 5200; i++) { g.fillStyle = Math.random() < 0.5 ? 'rgba(255,190,120,0.16)' : 'rgba(70,25,5,0.2)'; g.fillRect(Math.random() * 512, Math.random() * 256, 1.6, 1.6); }
  g.strokeStyle = '#17110e'; g.lineWidth = 5; g.lineCap = 'round';
  g.beginPath(); g.moveTo(0, 128); g.lineTo(512, 128); g.stroke();
  for (const x of [0, 256, 512]) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 256); g.stroke(); }
  for (const cx of [128, 384]) for (const s of [-1, 1]) {
    g.beginPath();
    for (let y = 0; y <= 256; y += 8) { const w = 34 + 44 * Math.cos(((y - 128) / 256) * Math.PI); const x = cx + s * w; if (y === 0) g.moveTo(x, y); else g.lineTo(x, y); }
    g.stroke();
  }
  return cv;
}
function drawBanner(lines, bg, fg, w, h) {
  const cv = mkCanvas(w, h), g = cv.getContext('2d'); g.fillStyle = bg; g.fillRect(0, 0, w, h);
  g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
  lines.forEach((ln, i) => { g.font = `400 ${ln.size}px 'Anton', Impact, 'Arial Narrow', sans-serif`; g.fillText(ln.text, w / 2, ln.y * h, w * 0.92); });
  return cv;
}
function drawWindows(night) {
  const cv = mkCanvas(128, 256), g = cv.getContext('2d'), wall = pick(['#59606b', '#6b5d52', '#4d5560', '#75695c']);
  g.fillStyle = night ? mixHex(wall, '#05070f', 0.72) : wall; g.fillRect(0, 0, 128, 256);
  for (let y = 8; y < 250; y += 20) for (let x = 8; x < 120; x += 20) {
    const lit = Math.random() < (night ? 0.45 : 0.12);
    g.fillStyle = lit ? (night ? pick(['#ffd98a', '#ffe9b8', '#bfe3ff']) : '#dfe9f2') : (night ? '#0a0e16' : '#2c3542'); g.fillRect(x, y, 12, 13);
  }
  return cv;
}
function drawFence() {
  const cv = mkCanvas(64, 64), g = cv.getContext('2d'); g.strokeStyle = 'rgba(175,182,190,0.95)'; g.lineWidth = 3.2;
  for (const o of [-64, 0, 64]) { g.beginPath(); g.moveTo(o, 0); g.lineTo(o + 64, 64); g.moveTo(o + 64, 0); g.lineTo(o, 64); g.stroke(); }
  return cv;
}

const Court = {
  group: null, colliders: [], cfg: null, team: null, net: null, rim: null, rimKickV: 0, rimAng: 0,
  rackPos: new V3(-6.95, 0, 6.9), blockers: [], rackBalls: [], rackGroup: null, outdoor: false, sun: null, shadows: false,

  build(scene, cfg, team, q) {
    this.dispose(scene);
    const grp = (this.group = new THREE.Group()); scene.add(grp);
    this.cfg = cfg; this.team = team; this.outdoor = cfg.env === 'outdoor'; this.colliders = []; this.shadows = q.shadows;
    const C = COURT, lam = (c, o) => new THREE.MeshLambertMaterial(Object.assign({ color: c }, o || {}));
    const box = (w, h, d, m, x, y, z, parent) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); (parent || grp).add(b); return b; };
    const col = courtColors(cfg, team);

    // ---- floor ----
    const ftex = canvasTex(drawFloor(cfg, team, q.floorPx), q.aniso);
    const fmat = new THREE.MeshStandardMaterial({ map: ftex, color: this.outdoor ? '#e2e2e2' : '#cdcdcd', roughness: this.outdoor ? 0.95 : 0.38, metalness: 0 });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(FLOOR.size, FLOOR.size), fmat);
    floor.rotation.x = -Math.PI / 2; floor.position.set(0, 0, FLOOR.z0 + FLOOR.size / 2); floor.receiveShadow = true; grp.add(floor);

    // ---- hoop ----
    const hoop = new THREE.Group(); grp.add(hoop);
    const steel = new THREE.MeshStandardMaterial({ color: this.outdoor ? '#5d6670' : '#22262e', roughness: 0.5, metalness: 0.6 });
    const pad = lam(team.c1);
    if (this.outdoor) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.085, 3.75, 12), steel); pole.position.set(0, 1.875, -0.75); pole.castShadow = true; hoop.add(pole);
      box(0.1, 0.12, 1.95, steel, 0, 3.55, 0.2, hoop); box(0.08, 0.5, 0.08, steel, 0, 3.3, 1.14, hoop);
      this.colliders.push({ min: new V3(-0.085, 0, -0.835), max: new V3(0.085, 3.75, -0.665), e: 0.5 });
    } else {
      const base = box(1.3, 1.0, 1.7, pad, 0, 0.5, -2.05, hoop); base.castShadow = true;
      box(1.1, 0.55, 0.25, lam(mixHex(team.c1, '#000000', 0.3)), 0, 0.75, -1.12, hoop);
      const arm = box(0.22, 0.26, 3.5, steel, 0, 2.25, -0.55, hoop); arm.rotation.x = -0.72; arm.castShadow = true;
      box(0.18, 0.2, 0.9, steel, 0, 3.45, 0.75, hoop); box(0.9, 0.7, 0.08, steel, 0, 3.4, 1.14, hoop);
      this.colliders.push({ min: new V3(-0.65, 0, -2.9), max: new V3(0.65, 1.0, -1.2), e: 0.4 });
    }
    const btex = canvasTex(drawBoard(cfg.board, team), q.aniso);
    const board = new THREE.Mesh(new THREE.BoxGeometry(C.boardW, C.boardH, 0.04), [
      steel, steel, steel, steel,
      new THREE.MeshBasicMaterial({ map: btex, transparent: cfg.board === 'glass' }),
      new THREE.MeshBasicMaterial({ map: btex, transparent: cfg.board === 'glass' }),
    ]);
    board.position.set(0, C.boardY + C.boardH / 2, C.boardZ - 0.02); hoop.add(board);
    if (cfg.board === 'glass') {
      const glass = new THREE.Mesh(new THREE.PlaneGeometry(C.boardW - 0.04, C.boardH - 0.04), new THREE.MeshStandardMaterial({ color: '#bcd6e6', transparent: true, opacity: 0.16, roughness: 0.05, metalness: 0.2 }));
      glass.position.set(0, C.boardY + C.boardH / 2, C.boardZ - 0.02); hoop.add(glass);
    } else board.castShadow = true;
    box(1.83, 0.06, 0.07, lam(team.c1), 0, C.boardY - 0.02, C.boardZ - 0.02, hoop);
    this.colliders.push({ min: new V3(-C.boardW / 2, C.boardY, C.boardZ - 0.04), max: new V3(C.boardW / 2, C.boardY + C.boardH, C.boardZ), e: 0.62, board: true });
    this.colliders.push({ min: new V3(-0.07, C.rimY - 0.03, C.boardZ), max: new V3(0.07, C.rimY + 0.012, C.hoopZ - C.rimR), e: 0.5, rim: true });
    const rimMat = new THREE.MeshStandardMaterial({ color: '#e4521b', roughness: 0.45, metalness: 0.5 });
    const rim = (this.rim = new THREE.Group()); rim.position.set(0, C.rimY, C.boardZ); hoop.add(rim);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(C.rimR, C.tubeR, 8, 40), rimMat); ring.rotation.x = Math.PI / 2; ring.position.z = C.hoopZ - C.boardZ; ring.castShadow = true; rim.add(ring);
    const brk = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.03, C.hoopZ - C.rimR - C.boardZ + 0.02), rimMat); brk.position.z = (C.hoopZ - C.rimR - C.boardZ) / 2; rim.add(brk);
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.14, 0.012), rimMat); plate.position.set(0, -0.05, 0.007); rim.add(plate);
    this.net = this.makeNet(cfg.net === 'chain', q.aniso); grp.add(this.net.mesh);

    // ---- ball rack ----
    const rack = (this.rackGroup = new THREE.Group()); rack.position.copy(this.rackPos); rack.rotation.y = Math.PI / 2; grp.add(rack);
    const chrome = new THREE.MeshStandardMaterial({ color: '#c9ced6', roughness: 0.3, metalness: 0.85 });
    for (const sx of [-0.72, 0.72]) {
      for (const sz of [-0.17, 0.17]) { const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 1.28, 8), chrome); leg.position.set(sx, 0.7, sz); leg.castShadow = true; rack.add(leg); }
      for (const sz of [-0.17, 0.17]) { const wh = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.03, 10), lam('#14161c')); wh.rotation.z = Math.PI / 2; wh.position.set(sx, 0.04, sz); rack.add(wh); }
    }
    this.rackBalls = [];
    [0.3, 0.68, 1.06].forEach((y) => {
      for (const sz of [-0.105, 0.105]) { const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1.46, 6), chrome); rail.rotation.z = Math.PI / 2; rail.position.set(0, y, sz); rack.add(rail); }
      for (let i = 0; i < 5; i++) {
        const b = new THREE.Mesh(Ball.geo(), Ball.mat()); b.position.set(-0.52 + i * 0.26, y + 0.108, 0); b.rotation.set(Math.random() * 6, Math.random() * 6, 0); b.castShadow = true; rack.add(b); this.rackBalls.push(b);
      }
    });
    this.colliders.push({ min: new V3(this.rackPos.x - 0.25, 0, this.rackPos.z - 0.75), max: new V3(this.rackPos.x + 0.25, 1.3, this.rackPos.z + 0.75), e: 0.4 });
    // things players walk around
    this.blockers = [{ x0: this.rackPos.x - 0.6, x1: this.rackPos.x + 0.6, z0: this.rackPos.z - 1.05, z1: this.rackPos.z + 1.05, rack: true }, this.outdoor ? { x0: -0.42, x1: 0.42, z0: -1.17, z1: -0.33 } : { x0: -1.0, x1: 1.0, z0: -3.3, z1: -0.82 }];

    if (this.outdoor) this.buildOutdoor(scene, grp, cfg, team, q, lam, box); else this.buildIndoor(scene, grp, cfg, team, q, lam, box, col);
    linearize(grp); if (scene.fog) scene.fog.color.convertSRGBToLinear();
    if (this.sun) {
      const s = this.sun; s.castShadow = q.shadows;
      if (q.shadows) {
        s.shadow.mapSize.set(q.shadowPx, q.shadowPx); const c = s.shadow.camera; c.left = -12; c.right = 12; c.top = 13; c.bottom = -11; c.near = 1; c.far = 60;
        s.shadow.bias = -0.0006; s.shadow.normalBias = 0.02; s.target.position.set(0, 0, 7); grp.add(s.target);
      }
    }
  },

  buildIndoor(scene, grp, cfg, team, q, lam, box, col) {
    scene.background = new THREE.Color('#0a0c12'); scene.fog = null;
    grp.add(new THREE.HemisphereLight('#fff8ec', '#8a7460', 0.78));
    const sun = (this.sun = new THREE.DirectionalLight('#fff6e6', 0.78)); sun.position.set(5, 16, 13); grp.add(sun);
    const fill = new THREE.DirectionalLight('#dfe9ff', 0.3); fill.position.set(-8, 9, -6); grp.add(fill);
    const wall = lam('#1b2030'), dark = lam('#10131b');
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), lam('#161a24')); ground.rotation.x = -Math.PI / 2; ground.position.set(0, -0.01, 7); grp.add(ground);
    box(30, 11, 0.4, wall, 0, 5.5, -5.2); box(30, 11, 0.4, wall, 0, 5.5, 18.4); box(0.4, 11, 24, wall, -14.6, 5.5, 6.6); box(0.4, 11, 24, wall, 14.6, 5.5, 6.6);
    box(30, 0.3, 24, dark, 0, 11, 6.6);
    // padded lower walls in team colours
    box(29, 1.8, 0.2, lam(team.c1), 0, 0.9, -4.95); box(29, 1.8, 0.2, lam(team.c1), 0, 0.9, 18.15);
    // baseline banner wall + hanging banners
    const bt = canvasTex(drawBanner([{ text: (team.city + ' ' + team.name).toUpperCase(), size: 150, y: 0.5 }], team.c1, inkOn(team.c1), 2048, 256), q.aniso);
    const ban = new THREE.Mesh(new THREE.PlaneGeometry(20, 2.5), new THREE.MeshBasicMaterial({ map: bt })); ban.position.set(0, 6.6, -4.98); grp.add(ban);
    const ht = canvasTex(drawBanner([{ text: 'MY BALLER GYM', size: 120, y: 0.36 }, { text: LEAGUE.name.toUpperCase() + '  •  HALF COURT', size: 54, y: 0.76 }], '#10131b', team.c2, 2048, 256), q.aniso);
    const hb = new THREE.Mesh(new THREE.PlaneGeometry(18, 2.25), new THREE.MeshBasicMaterial({ map: ht })); hb.position.set(0, 5.2, 18.17); hb.rotation.y = Math.PI; grp.add(hb);
    for (let i = 0; i < 6; i++) {
      const bm = lam(i % 2 ? team.c2 : team.c1); const b = box(1.3, 2.2, 0.04, bm, -8.5 + i * 3.4, 9.2, -4.6); b.rotation.x = 0.04;
    }
    // bleachers
    for (const s of [-1, 1]) for (let r = 0; r < 6; r++) {
      box(0.9, 0.42, 21, lam(r % 2 ? '#232a3a' : '#1a2030'), s * (10.2 + r * 0.9), 0.21 + r * 0.42, 6.6);
      box(0.5, 0.1, 20.6, lam(r % 2 ? team.c1 : team.c2), s * (10.25 + r * 0.9), 0.47 + r * 0.42, 6.6);
    }
    // scorer benches
    for (const s of [-1, 1]) box(0.5, 0.45, 4.2, lam('#2a3040'), s * 9.2, 0.225, 4.5);
    // ceiling light banks
    const lampMat = new THREE.MeshBasicMaterial({ color: '#fff7df' });
    for (const x of [-6, 0, 6]) for (const z of [0.5, 6.5, 12.5]) { box(2.2, 0.08, 0.7, lampMat, x, 10.8, z); }
  },

  buildOutdoor(scene, grp, cfg, team, q, lam, box) {
    const tod = cfg.tod, night = tod === 'night';
    const sky = { day: ['#2f7fd6', '#bfe0f5', '#d9ecf7'], sunset: ['#2e2b63', '#f08a5d', '#ffd29a'], night: ['#03050c', '#0f1830', '#1b2748'] }[tod];
    const sc = mkCanvas(4, 256), sg = sc.getContext('2d'), gr = sg.createLinearGradient(0, 0, 0, 256);
    gr.addColorStop(0, sky[0]); gr.addColorStop(0.47, sky[1]); gr.addColorStop(0.5, sky[2]); gr.addColorStop(1, sky[2]); sg.fillStyle = gr; sg.fillRect(0, 0, 4, 256);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(190, 24, 16), new THREE.MeshBasicMaterial({ map: canvasTex(sc), side: THREE.BackSide, fog: false })); grp.add(dome);
    scene.background = new THREE.Color(sky[1]); scene.fog = new THREE.Fog(sky[2], 55, 210);
    const L = { day: ['#ffffff', '#6f7a66', 0.78, '#fff5e0', 0.95, [9, 18, 12]], sunset: ['#ffd9b8', '#4a3a40', 0.6, '#ffb070', 0.9, [-14, 7, 15]], night: ['#7d8fb8', '#141822', 0.42, '#9db4e8', 0.22, [6, 16, 12]] }[tod];
    grp.add(new THREE.HemisphereLight(L[0], L[1], L[2]));
    const sun = (this.sun = new THREE.DirectionalLight(L[3], L[4])); sun.position.set(L[5][0], L[5][1], L[5][2]); grp.add(sun);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(420, 420), lam(night ? '#1c2420' : tod === 'sunset' ? '#5d6048' : '#5f7f52')); ground.rotation.x = -Math.PI / 2; ground.position.set(0, -0.02, 7); grp.add(ground);
    const side = new THREE.Mesh(new THREE.PlaneGeometry(60, 9), lam(night ? '#2a2d33' : '#8c8f93')); side.rotation.x = -Math.PI / 2; side.position.set(0, -0.012, -8.6); grp.add(side);
    // chain-link fence on all four sides
    const ft = canvasTex(drawFence(), q.aniso); ft.wrapS = ft.wrapT = THREE.RepeatWrapping;
    const post = new THREE.MeshStandardMaterial({ color: '#6d7680', roughness: 0.5, metalness: 0.7 });
    const fence = (len, x, z, ry) => {
      const t = ft.clone(); t.needsUpdate = true; t.repeat.set(len / 0.16, 3.6 / 0.16);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(len, 3.6), new THREE.MeshBasicMaterial({ map: t, transparent: true, side: THREE.DoubleSide, depthWrite: false, opacity: night ? 0.55 : 0.85 }));
      m.position.set(x, 1.8, z); m.rotation.y = ry; grp.add(m);
      const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, len, 6), post); rail.rotation.z = Math.PI / 2; rail.rotation.y = ry; rail.position.set(x, 3.6, z); grp.add(rail);
      const n = Math.round(len / 3.5);
      for (let i = 0; i <= n; i++) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 3.65, 6), post); const o = -len / 2 + (len * i) / n; p.position.set(x + Math.cos(ry) * o, 1.82, z - Math.sin(ry) * o); grp.add(p); }
    };
    fence(21, 0, -2.95, 0); fence(21, 0, 17.95, 0); fence(20.9, -10.45, 7.5, Math.PI / 2); fence(20.9, 10.45, 7.5, Math.PI / 2);
    // skyline
    const wins = [0, 1, 2].map(() => canvasTex(drawWindows(night)));
    const spots = [[-34, -38, 16, 30], [-16, -44, 12, 44], [2, -40, 15, 24], [20, -46, 13, 52], [38, -36, 16, 28], [-48, -8, 14, 34], [-46, 20, 16, 22], [48, -4, 14, 40], [46, 26, 15, 26], [-30, 52, 18, 30], [-6, 56, 14, 46], [18, 54, 16, 34], [40, 50, 14, 24], [-58, -34, 14, 48], [60, -30, 14, 36]];
    spots.forEach((s, i) => {
      const t = wins[i % 3].clone(); t.needsUpdate = true; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(Math.round(s[2] / 6), Math.round(s[3] / 12) || 1);
      const m = night ? new THREE.MeshBasicMaterial({ map: t }) : new THREE.MeshLambertMaterial({ map: t });
      const b = new THREE.Mesh(new THREE.BoxGeometry(s[2], s[3], s[2] * 0.8), m); b.position.set(s[0], s[3] / 2, s[1]); grp.add(b);
    });
    // trees
    const trunk = lam('#4a3323'), leaf = lam(night ? '#16301f' : tod === 'sunset' ? '#5a6a2c' : '#3f7d3a');
    [[-13.5, -6], [13.8, -5], [-14, 6], [14.2, 9], [-13, 16], [13.2, 20], [-5, 22], [7, 23]].forEach(([x, z]) => {
      const t = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.24, 2.6, 7), trunk); t.position.set(x, 1.3, z); grp.add(t);
      const c1 = new THREE.Mesh(new THREE.IcosahedronGeometry(1.7, 1), leaf); c1.position.set(x, 3.6, z); c1.scale.y = 1.15; grp.add(c1);
      const c2 = new THREE.Mesh(new THREE.IcosahedronGeometry(1.15, 1), leaf); c2.position.set(x + 0.6, 4.7, z - 0.3); grp.add(c2);
    });
    // street lamps (they carry the scene at night)
    const lampM = new THREE.MeshBasicMaterial({ color: night ? '#ffe7b0' : '#d8dde2' });
    [[-9.7, 3], [9.7, 3], [-9.7, 13], [9.7, 13]].forEach(([x, z], i) => {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 6.5, 8), post); p.position.set(x, 3.25, z); grp.add(p);
      const a = box(1.3, 0.07, 0.07, post, x - Math.sign(x) * 0.6, 6.45, z); a.castShadow = false;
      box(0.55, 0.1, 0.3, lampM, x - Math.sign(x) * 1.15, 6.38, z);
      if (night && (q.lights > 1 || i < 2)) { const pl = new THREE.PointLight('#ffd9a0', 0.9, 26, 1.6); pl.position.set(x - Math.sign(x) * 1.15, 6.2, z); grp.add(pl); }
    });
    if (night) {
      const n = 500, pos = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { const a = Math.random() * TAU, e = rand(0.12, 1.5), r = 180; pos[i * 3] = Math.cos(a) * Math.cos(e) * r; pos[i * 3 + 1] = Math.sin(e) * r; pos[i * 3 + 2] = Math.sin(a) * Math.cos(e) * r; }
      const sg2 = new THREE.BufferGeometry(); sg2.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      grp.add(new THREE.Points(sg2, new THREE.PointsMaterial({ color: '#dfe8ff', size: 1.4, sizeAttenuation: false, fog: false })));
    }
    // bench
    box(2.4, 0.07, 0.45, lam('#7a5a3a'), -9.2, 0.48, 6.5).rotation.y = Math.PI / 2;
    for (const o of [-0.9, 0.9]) box(0.07, 0.48, 0.4, post, -9.2, 0.24, 6.5 + o);
  },

  makeNet(chain, aniso) {
    const COLS = 14, ROWS = 7, LEN = 0.43, C = COURT;
    const n = COLS * ROWS, rest = new Float32Array(n * 3), pos = new Float32Array(n * 3), vel = new Float32Array(n * 3);
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      const t = r / (ROWS - 1), rad = lerp(C.rimR, 0.128, Math.pow(t, 0.75)), a = (c / COLS) * TAU, i = (r * COLS + c) * 3;
      rest[i] = Math.cos(a) * rad; rest[i + 1] = C.rimY - 0.01 - t * LEN; rest[i + 2] = C.hoopZ + Math.sin(a) * rad;
    }
    pos.set(rest);
    const geo = new THREE.BufferGeometry(), vp = new Float32Array((COLS + 1) * ROWS * 3), uv = new Float32Array((COLS + 1) * ROWS * 2), idx = [];
    for (let r = 0; r < ROWS; r++) for (let c = 0; c <= COLS; c++) { const k = r * (COLS + 1) + c; uv[k * 2] = c / COLS; uv[k * 2 + 1] = 1 - r / (ROWS - 1); }
    for (let r = 0; r < ROWS - 1; r++) for (let c = 0; c < COLS; c++) { const a = r * (COLS + 1) + c, b = a + 1, d = a + COLS + 1, e = d + 1; idx.push(a, d, b, b, d, e); }
    geo.setAttribute('position', new THREE.BufferAttribute(vp, 3)); geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); geo.setIndex(idx);
    const tex = canvasTex(drawNetTex(chain), aniso); tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(COLS / 2, 4);
    const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: THREE.DoubleSide, depthWrite: false, alphaTest: 0.08 }));
    mesh.frustumCulled = false;
    const net = {
      mesh, chain, COLS, ROWS, rest, pos, vel, energy: 0,
      kick(s) { for (let i = COLS * 3; i < n * 3; i += 3) { vel[i] += rand(-1, 1) * s; vel[i + 1] += rand(-0.3, 1) * s; vel[i + 2] += rand(-1, 1) * s; } },
      step(dt, balls) {
        const k = chain ? 420 : 250, cdmp = chain ? 7 : 8.5, rr = BALL_R + 0.014;
        for (let r = 1; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
          const i = (r * COLS + c) * 3, up = ((r - 1) * COLS + c) * 3, w = r / (ROWS - 1);
          for (let a = 0; a < 3; a++) {
            const pull = (rest[i + a] - pos[i + a]) * k * (1.25 - w * 0.6) + (pos[up + a] - rest[up + a]) * k * 0.55;
            vel[i + a] += (pull - vel[i + a] * cdmp) * dt; pos[i + a] += vel[i + a] * dt;
          }
          for (const b of balls) {
            if (b.state !== 'free') continue;
            const dx = pos[i] - b.pos.x, dy = pos[i + 1] - b.pos.y, dz = pos[i + 2] - b.pos.z, d2 = dx * dx + dy * dy + dz * dz;
            if (d2 < rr * rr && d2 > 1e-6) {
              const d = Math.sqrt(d2), s = rr / d; pos[i] = b.pos.x + dx * s; pos[i + 1] = b.pos.y + dy * s; pos[i + 2] = b.pos.z + dz * s;
              vel[i] = lerp(vel[i], b.vel.x, 0.5); vel[i + 1] = lerp(vel[i + 1], b.vel.y, 0.5); vel[i + 2] = lerp(vel[i + 2], b.vel.z, 0.5);
            }
          }
        }
      },
      sync() {
        for (let r = 0; r < ROWS; r++) for (let c = 0; c <= COLS; c++) { const s = (r * COLS + (c % COLS)) * 3, d = (r * (COLS + 1) + c) * 3; vp[d] = pos[s]; vp[d + 1] = pos[s + 1]; vp[d + 2] = pos[s + 2]; }
        geo.attributes.position.needsUpdate = true;
      },
    };
    net.sync(); return net;
  },

  update(dt, balls) {
    if (!this.net) return;
    const h = Math.min(dt, 0.033) / 2; this.net.step(h, balls); this.net.step(h, balls); this.net.sync();
    // breakaway rim: a damped spring you can see flex on dunks and hard hits
    this.rimKickV += (-this.rimAng * 380 - this.rimKickV * 14) * dt; this.rimAng += this.rimKickV * dt;
    if (this.rim) this.rim.rotation.x = this.rimAng;
  },
  kickRim(s) { this.rimKickV += s; if (this.net) this.net.kick(s * 0.35); },
  rackCount() { return this.rackBalls.filter((b) => b.visible).length; },
  takeFromRack() { for (let i = this.rackBalls.length - 1; i >= 0; i--) if (this.rackBalls[i].visible) { this.rackBalls[i].visible = false; return true; } return false; },
  returnToRack() { for (const b of this.rackBalls) if (!b.visible) { b.visible = true; return true; } return false; },
  showRack(v) { if (this.rackGroup) this.rackGroup.visible = v; },

  dispose(scene) {
    if (!this.group) return;
    this.group.traverse((o) => {
      if (o.geometry && !o.geometry.userData.shared) o.geometry.dispose();
      const ms = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
      ms.forEach((m) => { if (m.userData.shared) return; if (m.map) m.map.dispose(); m.dispose(); });
    });
    scene.remove(this.group); this.group = null; this.net = null; this.sun = null; this.rim = null;
  },
};

/* ---------- 30-player.js ---------- */
/* ============================================================
   Baller — procedural player model, face/hair/jersey options,
   two-bone arm IK and the pose engine that animates everything
   ============================================================ */
const GEO = {
  _s: null, _h: null,
  sphere() { if (!this._s) { this._s = new THREE.SphereGeometry(1, 14, 10); this._s.userData.shared = true; } return this._s; },
  taper(g) { // narrow the jaw: the same deformation is applied to the skull and to anything that hugs it
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const y = p.getY(i); if (y < 0) { const k = Math.pow(-y, 1.6); p.setX(i, p.getX(i) * (1 - 0.3 * k)); p.setZ(i, p.getZ(i) * (1 - 0.14 * k) + 0.05 * k); } }
    g.computeVertexNormals(); return g;
  },
  head() { if (!this._h) { this._h = this.taper(new THREE.SphereGeometry(1, 22, 16)); this._h.userData.shared = true; } return this._h; },
};
function latheLimb(len, prof, mat, seg) {
  const pts = [], r0 = prof[0][1], r1 = prof[prof.length - 1][1];
  pts.push(new THREE.Vector2(0.0004, -len - r1 * 0.75), new THREE.Vector2(r1 * 0.72, -len - r1 * 0.42));
  for (let i = prof.length - 1; i >= 0; i--) pts.push(new THREE.Vector2(prof[i][1], -prof[i][0] * len));
  pts.push(new THREE.Vector2(r0 * 0.72, r0 * 0.42), new THREE.Vector2(0.0004, r0 * 0.75));
  const m = new THREE.Mesh(new THREE.LatheGeometry(pts, seg || 12), mat); m.castShadow = true; return m;
}
function ringTube(rings, seg) {
  const pos = [], uv = [], idx = [], n = rings.length;
  for (let i = 0; i < n; i++) { const r = rings[i]; for (let j = 0; j <= seg; j++) { const th = (j / seg) * TAU; pos.push(r.rx * Math.cos(th), r.y, r.rz * Math.sin(th) + (r.cz || 0)); uv.push(1 - j / seg, r.v); } }
  for (let i = 0; i < n - 1; i++) for (let j = 0; j < seg; j++) { const a = i * (seg + 1) + j, b = a + 1, d = a + seg + 1, c = d + 1; idx.push(a, d, b, b, d, c); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  const nm = g.attributes.normal;
  for (let i = 0; i < n; i++) { // weld the UV seam so lighting stays smooth
    const a = i * (seg + 1), b = a + seg, x = nm.getX(a) + nm.getX(b), y = nm.getY(a) + nm.getY(b), z = nm.getZ(a) + nm.getZ(b), l = Math.hypot(x, y, z) || 1;
    nm.setXYZ(a, x / l, y / l, z / l); nm.setXYZ(b, x / l, y / l, z / l);
  }
  return g;
}

function drawJersey(ap) {
  const cv = mkCanvas(1024, 512), g = cv.getContext('2d'), jc = jerseyColors(ap), team = TEAMS[ap.team], skin = SKINS[ap.skin];
  const font = JERSEY_FONTS[ap.jersey.font], fs = ap.jersey.size;
  g.fillStyle = jc.body; g.fillRect(0, 0, 1024, 512);
  for (const x of [0, 512, 1024]) { g.fillStyle = jc.trim; g.fillRect(x - 24, 140, 48, 372); g.fillStyle = jc.accent; g.fillRect(x - 33, 140, 5, 372); g.fillRect(x + 28, 140, 5, 372); }
  const hole = (x, rx, ry) => { g.beginPath(); g.ellipse(x, -8, rx, ry, 0, 0, TAU); g.fillStyle = skin; g.fill(); g.lineWidth = 14; g.strokeStyle = jc.trim; g.stroke(); g.lineWidth = 4; g.strokeStyle = jc.accent; g.beginPath(); g.ellipse(x, -8, rx + 10, ry + 10, 0, 0, TAU); g.stroke(); };
  for (const x of [0, 512, 1024]) hole(x, 96, 168);
  hole(768, 70, 76); hole(256, 60, 46);
  g.fillStyle = jc.trim; g.fillRect(0, 430, 1024, 10);
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
  const text = (str, x, y, size, maxW) => {
    g.font = `${font.w} ${size}px ${font.css}`;
    if (jc.accent !== jc.text && jc.accent !== jc.body) { g.lineWidth = Math.max(3, size * 0.07); g.strokeStyle = jc.accent; g.strokeText(str, x, y, maxW); }
    g.fillStyle = jc.text; g.fillText(str, x, y, maxW);
  };
  text(team.name.toUpperCase(), 768, 148, 42 * fs, 230);
  text(String(ap.num), 768, 248, 128 * fs, 220);
  text(ap.name, 256, 122, 46 * fs, 250);
  text(String(ap.num), 256, 258, 170 * fs, 250);
  return cv;
}

const _m4 = new THREE.Matrix4(), _vX = new V3(), _vY = new V3(), _vZ = new V3(), _t1 = new V3(), _t2 = new V3(), _t3 = new V3();

class Baller {
  constructor(ap) {
    this.group = new THREE.Group(); this.J = {}; this.dims = {}; this.ap = null; this.own = [];
    this.arm = { R: { p: new V3(), pole: new V3(), set: false }, L: { p: new V3(), pole: new V3(), set: false } };
    this.ballL = new V3(); this.ballSet = false; this.lastMode = ''; this.modeT = 0;
    this.pose = { hxL: 0, kxL: 0, hzL: 0, hxR: 0, kxR: 0, hzR: 0, lean: 0, twist: 0, tilt: 0, set: false };
    this.blob = new THREE.Mesh(new THREE.CircleGeometry(0.42, 16), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.32, depthWrite: false }));
    this.blob.rotation.x = -Math.PI / 2; this.blob.position.y = 0.012; this.blob.visible = false;
    this.build(ap);
  }

  dispose() {
    this.group.remove(this.blob);
    this.group.traverse((o) => {
      if (o.geometry && !o.geometry.userData.shared) o.geometry.dispose();
      const ms = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
      ms.forEach((m) => { if (m.map) m.map.dispose(); m.dispose(); });
    });
    while (this.group.children.length) this.group.remove(this.group.children[0]);
  }

  refreshJersey() {
    if (!this.jerseyMat) return; if (this.jerseyMat.map) this.jerseyMat.map.dispose();
    this.jerseyMat.map = canvasTex(drawJersey(this.ap), 4); this.jerseyMat.needsUpdate = true;
  }

  build(apIn) {
    this.dispose();
    const ap = (this.ap = JSON.parse(JSON.stringify(apIn)));
    const H = ap.height * 0.0254, s = H / 1.98, bw = [0.92, 1, 1.09][ap.build], lt = [0.9, 1, 1.12][ap.build];
    const D = (this.dims = {
      H, s, hipY: 0.53 * H, thigh: 0.245 * H, shin: 0.24 * H, ankle: 0.045 * H, shY: 0.285 * H, neckY: 0.322 * H, headY: 0.405 * H,
      sw: 0.108 * H * bw, ua: 0.175 * H, fa: 0.155 * H, palm: 0.05 * H, hs: 0.86 + 0.14 * s,
    });
    D.fa2 = D.fa + D.palm; D.reach = D.hipY + D.shY + D.ua + D.fa + 0.095 * H; D.shAbs = D.hipY + D.shY;
    const jc = jerseyColors(ap), std = (c, o) => new THREE.MeshStandardMaterial(Object.assign({ color: c, roughness: 0.7, metalness: 0 }, o || {}));
    const skin = std(SKINS[ap.skin], { roughness: 0.62 }), hairC = HAIR_COLORS[ap.hairColor];
    const hairM = std(hairC, { roughness: 0.92 }), shortsM = std(jc.shorts, { roughness: 0.85 }), trimM = std(jc.trim, { roughness: 0.85 });
    this.jerseyMat = std('#ffffff', { roughness: 0.82, map: canvasTex(drawJersey(ap), 4) });
    const J = (this.J = {}), grp = (n, parent, x, y, z) => { const g = new THREE.Group(); g.position.set(x || 0, y || 0, z || 0); parent.add(g); J[n] = g; return g; };
    const sph = (mat, sx, sy, sz, x, y, z, parent) => { const m = new THREE.Mesh(GEO.sphere(), mat); m.scale.set(sx, sy, sz); m.position.set(x, y, z); m.castShadow = true; parent.add(m); return m; };
    this.group.add(this.blob);
    const body = grp('body', this.group, 0, D.hipY, 0), spine = grp('spine', body);

    // torso (jersey)
    const tr = (y, rx, rz, cz) => ({ y: y * s, rx: rx * s * bw, rz: rz * s * (0.9 + 0.1 * bw), cz: (cz || 0) * s });
    const rings = [tr(-0.06, 0.13, 0.088), tr(0.05, 0.146, 0.098), tr(0.18, 0.148, 0.1), tr(0.33, 0.172, 0.114), tr(0.46, 0.198, 0.124, 0.008), tr(0.545, 0.203, 0.112, 0.004), tr(0.598, 0.15, 0.092), tr(0.632, 0.07, 0.068), tr(0.64, 0.004, 0.004)];
    const y0 = rings[0].y, y1 = rings[rings.length - 1].y; rings.forEach((r) => { r.v = (r.y - y0) / (y1 - y0); });
    const torso = new THREE.Mesh(ringTube(rings, 20), this.jerseyMat); torso.castShadow = true; spine.add(torso);
    // neck + head
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.05 * s * bw, 0.058 * s * bw, 0.13 * s, 12), skin); neck.position.y = D.neckY + 0.045 * s; neck.castShadow = true; spine.add(neck);
    const head = grp('head', spine, 0, D.headY, 0.008 * s); this.buildHead(head, ap, D.hs, skin, hairM, sph, trimM);

    // arms
    const sleeveM = ap.sleeve ? std(lum(jc.body) > 0.6 ? '#15161a' : '#f2f2f2', { roughness: 0.9 }) : null;
    for (const side of ['R', 'L']) {
      const sg = side === 'R' ? -1 : 1, shoot = (side === 'R');
      const sh = grp('sh' + side, spine, sg * D.sw, D.shY, 0);
      sph(skin, 0.051 * s * lt, 0.054 * s * lt, 0.052 * s * lt, -sg * 0.02 * s, -0.018 * s, 0, sh);
      sh.add(latheLimb(D.ua, [[0, 0.052 * s * lt], [0.3, 0.056 * s * lt], [0.75, 0.046 * s * lt], [1, 0.04 * s * lt]], skin));
      const el = grp('el' + side, sh, 0, -D.ua, 0);
      el.add(latheLimb(D.fa, [[0, 0.041 * s * lt], [0.28, 0.046 * s * lt], [0.75, 0.035 * s * lt], [1, 0.029 * s * lt]], skin));
      if (sleeveM && shoot) {
        const up = latheLimb(D.ua * 0.5, [[0, 0.049 * s * lt], [1, 0.043 * s * lt]], sleeveM); up.position.y = -D.ua * 0.5; sh.add(up);
        el.add(latheLimb(D.fa * 0.92, [[0, 0.044 * s * lt], [0.3, 0.048 * s * lt], [1, 0.032 * s * lt]], sleeveM));
      }
      const ha = grp('ha' + side, el, 0, -D.fa, 0);
      sph(skin, 0.043 * s, 0.05 * s, 0.021 * s, 0, -0.045 * s, 0, ha); sph(skin, 0.04 * s, 0.05 * s, 0.017 * s, 0, -0.115 * s, 0.006 * s, ha);
      sph(skin, 0.014 * s, 0.034 * s, 0.014 * s, -sg * 0.046 * s, -0.055 * s, 0.012 * s, ha).rotation.z = -sg * 0.5;
    }
    // pelvis / shorts
    const pr = (y, rx, rz) => ({ y: y * s, rx: rx * s * bw, rz: rz * s });
    const pr2 = [pr(-0.135, 0.1, 0.07), pr(-0.125, 0.158, 0.112), pr(-0.04, 0.17, 0.12), pr(0.06, 0.168, 0.118), pr(0.105, 0.162, 0.114), pr(0.11, 0.12, 0.08)];
    pr2.forEach((r, i) => { r.v = i / 5; });
    const pelvis = new THREE.Mesh(ringTube(pr2, 16), shortsM); pelvis.castShadow = true; body.add(pelvis);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.166 * s * bw, 0.171 * s * bw, 0.034 * s, 18, 1, true), trimM); band.scale.z = 0.71 / bw; band.position.y = 0.088 * s; body.add(band);
    // legs
    const shoeC = SHOE_COLORS[ap.shoes], shoeM = std(shoeC, { roughness: 0.55 }), soleM = std(lum(shoeC) > 0.6 ? '#d9d9d9' : '#f3f3f3', { roughness: 0.8 }), sockM = std('#f4f4f4', { roughness: 0.95 });
    for (const side of ['R', 'L']) {
      const sg = side === 'R' ? -1 : 1;
      const hip = grp('hip' + side, body, sg * 0.092 * s * bw, 0, 0);
      hip.add(latheLimb(D.thigh, [[0, 0.086 * s * lt], [0.3, 0.09 * s * lt], [0.8, 0.066 * s * lt], [1, 0.056 * s * lt]], skin));
      const sl = new THREE.Mesh(new THREE.CylinderGeometry(0.102 * s * lt, 0.098 * s * lt, D.thigh * 0.74, 14, 1, true), shortsM); sl.position.y = -D.thigh * 0.36; sl.castShadow = true; sl.material.side = THREE.DoubleSide; hip.add(sl);
      const hem = new THREE.Mesh(new THREE.CylinderGeometry(0.1 * s * lt, 0.1 * s * lt, 0.022 * s, 14, 1, true), trimM); hem.position.y = -D.thigh * 0.72; hip.add(hem);
      const kn = grp('kn' + side, hip, 0, -D.thigh, 0);
      kn.add(latheLimb(D.shin, [[0, 0.056 * s * lt], [0.25, 0.064 * s * lt], [0.7, 0.045 * s * lt], [1, 0.037 * s * lt]], skin));
      const sock = latheLimb(D.shin * 0.24, [[0, 0.044 * s * lt], [1, 0.042 * s * lt]], sockM); sock.position.y = -D.shin * 0.76; kn.add(sock);
      const ft = grp('ft' + side, kn, 0, -D.shin, 0);
      sph(shoeM, 0.054 * s, 0.05 * s, 0.07 * s, 0, -0.01 * s, -0.005 * s, ft);
      sph(shoeM, 0.052 * s, 0.043 * s, 0.13 * s, 0, -0.045 * s, 0.085 * s, ft);
      const sole = new THREE.Mesh(new THREE.BoxGeometry(0.1 * s, 0.03 * s, 0.3 * s), soleM); sole.position.set(0, -0.075 * s, 0.065 * s); sole.castShadow = true; ft.add(sole);
      sph(trimM, 0.056 * s, 0.012 * s, 0.05 * s, 0, -0.03 * s, 0.1 * s, ft);
    }
    this.arm.R.set = this.arm.L.set = false; this.pose.set = false; this.ballSet = false;
    linearize(this.group);
  }

  buildHead(head, ap, hs, skin, hairM, sph, trimM) {
    const rx = 0.092 * hs, ry = 0.118 * hs, rz = 0.105 * hs, lam = (c, o) => new THREE.MeshLambertMaterial(Object.assign({ color: c }, o || {}));
    const skull = new THREE.Mesh(GEO.head(), skin); skull.scale.set(rx, ry, rz); skull.castShadow = true; head.add(skull);
    const zAt = (x, y) => rz * Math.sqrt(Math.max(0.05, 1 - (x / rx) * (x / rx) - (y / ry) * (y / ry))) + (y < 0 ? 0.05 * rz * Math.pow(-y / ry, 1.6) : 0);
    const hairC = HAIR_COLORS[ap.hairColor], browC = ap.hairColor > 7 ? '#1c1410' : hairC;
    // ears
    for (const sg of [-1, 1]) sph(skin, 0.009 * hs, 0.021 * hs, 0.013 * hs, sg * rx * 0.97, -0.004 * hs, -0.01 * hs, head);
    // eyes
    const ed = [{ sx: 1.05, sy: 1, tilt: 0, gap: 0.035 }, { sx: 1.3, sy: 0.74, tilt: 0.16, gap: 0.036 }, { sx: 1.36, sy: 0.5, tilt: 0.06, gap: 0.036 }, { sx: 1.3, sy: 1.08, tilt: 0, gap: 0.04 }, { sx: 1.22, sy: 0.8, tilt: -0.05, gap: 0.035, lid: 1 }][ap.eyes];
    const white = lam('#f3efe8'), iris = lam(EYE_COLORS[ap.eyeColor]), pupil = lam('#0a0808'), lash = lam('#161010'), brow = lam(browC);
    for (const sg of [-1, 1]) {
      const ex = sg * ed.gap * hs, ey = 0.014 * hs, ez = zAt(ex, ey) - 0.004 * hs;
      const w = sph(white, 0.0148 * hs * ed.sx, 0.0118 * hs * ed.sy, 0.0046 * hs, ex, ey, ez, head); w.rotation.z = sg * ed.tilt; w.castShadow = false;
      sph(iris, 0.0072 * hs, Math.min(0.0072, 0.0112 * ed.sy) * hs, 0.0024 * hs, ex, ey, ez + 0.003 * hs, head).castShadow = false;
      sph(pupil, 0.0034 * hs, Math.min(0.0034, 0.009 * ed.sy) * hs, 0.0016 * hs, ex, ey, ez + 0.0044 * hs, head).castShadow = false;
      const l = new THREE.Mesh(new THREE.BoxGeometry(0.031 * hs * ed.sx, 0.0022 * hs, 0.005 * hs), lash); l.position.set(ex, ey + 0.0122 * hs * ed.sy, ez + 0.001 * hs); l.rotation.z = sg * ed.tilt; head.add(l);
      if (ed.lid) { const lid = new THREE.Mesh(new THREE.BoxGeometry(0.034 * hs * ed.sx, 0.008 * hs, 0.008 * hs), skin); lid.position.set(ex, ey + 0.0098 * hs, ez + 0.003 * hs); lid.rotation.z = sg * -0.08; head.add(lid); }
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.033 * hs, 0.0046 * hs, 0.007 * hs), brow); b.position.set(ex * 1.04, ey + 0.031 * hs, zAt(ex, ey + 0.031 * hs) - 0.0015 * hs); b.rotation.z = sg * -0.05; b.rotation.y = sg * 0.3; head.add(b);
    }
    // nose
    const nd = [{ bw: 0.011, tip: 0.0115, ala: 0.008, ax: 0.012, out: 0.022, up: 0, hump: 0 }, { bw: 0.015, tip: 0.014, ala: 0.0118, ax: 0.0168, out: 0.019, up: 0, hump: 0 }, { bw: 0.009, tip: 0.0088, ala: 0.0064, ax: 0.0098, out: 0.029, up: -0.002, hump: 0 }, { bw: 0.0105, tip: 0.0122, ala: 0.008, ax: 0.011, out: 0.016, up: 0.007, hump: 0 }, { bw: 0.012, tip: 0.011, ala: 0.008, ax: 0.012, out: 0.026, up: -0.003, hump: 0.0085 }][ap.nose];
    const ny = (-0.03 + nd.up) * hs, nz = zAt(0, ny);
    const bridge = new THREE.Mesh(new THREE.CylinderGeometry(nd.bw * 0.4 * hs, nd.bw * 0.82 * hs, 0.044 * hs, 8), skin); bridge.scale.z = 0.8; bridge.position.set(0, ny + 0.021 * hs, nz + nd.out * 0.2 * hs); bridge.rotation.x = -0.3 - nd.out * 6; head.add(bridge);
    sph(skin, nd.tip * hs, nd.tip * 0.85 * hs, nd.tip * hs, 0, ny, nz + nd.out * 0.5 * hs, head);
    for (const sg of [-1, 1]) sph(skin, nd.ala * hs, nd.ala * 0.72 * hs, nd.ala * 1.15 * hs, sg * nd.ax * 0.92 * hs, ny - 0.004 * hs, nz + nd.out * 0.1 * hs, head);
    if (nd.hump) sph(skin, nd.hump * hs, nd.hump * hs, nd.hump * hs, 0, ny + 0.02 * hs, nz + nd.out * 0.42 * hs, head);
    // mouth
    const lipC = mixHex(SKINS[ap.skin], '#7c2f2f', 0.45), my = -0.062 * hs;
    sph(lam(lipC), 0.024 * hs, 0.0056 * hs, 0.008 * hs, 0, my, zAt(0, my) - 0.002 * hs + (ap.facial === 5 ? 0.006 * hs : 0), head).castShadow = false;
    // facial hair
    const fh = ap.facial, beard = lam(browC), cap = (th0, thL, ph0, phL, k, mat) => { const m = new THREE.Mesh(GEO.taper(new THREE.SphereGeometry(1, 18, 10, ph0, phL, th0, thL)), mat); m.scale.set(rx * k, ry * k, rz * k); head.add(m); return m; };
    const stache = () => { const m = sph(beard, 0.026 * hs, 0.006 * hs, 0.009 * hs, 0, -0.049 * hs, zAt(0, -0.049 * hs) + 0.001 * hs, head); m.castShadow = false; };
    if (fh === 1) for (const [th, op] of [[0.66, 0.13], [0.73, 0.15]]) cap(Math.PI * th, Math.PI * (1 - th), -0.2, Math.PI + 0.4, 1.01, new THREE.MeshLambertMaterial({ color: browC, transparent: true, opacity: op, depthWrite: false })).position.z = 0.003 * hs;
    if (fh === 2 || fh === 3 || fh === 5) stache();
    if (fh === 3) { sph(beard, 0.026 * hs, 0.026 * hs, 0.018 * hs, 0, -0.094 * hs, zAt(0, -0.094 * hs) - 0.012 * hs, head); for (const sg of [-1, 1]) { const c = new THREE.Mesh(new THREE.BoxGeometry(0.006 * hs, 0.036 * hs, 0.008 * hs), beard); c.position.set(sg * 0.026 * hs, -0.07 * hs, zAt(sg * 0.026 * hs, -0.07 * hs) - 0.002 * hs); head.add(c); } }
    if (fh === 4) { const t = new THREE.Mesh(new THREE.TorusGeometry(1, 0.055, 6, 22, Math.PI), beard); t.scale.set(rx * 0.99, 0.1 * hs, 0.1 * hs); t.position.set(0, -0.012 * hs, 0); t.rotation.x = 2.5; head.add(t); }
    if (fh === 5) { const b = cap(Math.PI * 0.645, Math.PI * 0.355, -0.2, Math.PI + 0.4, 1.03, beard); b.position.z = 0.004 * hs; sph(beard, 0.04 * hs, 0.03 * hs, 0.03 * hs, 0, -0.1 * hs, 0.05 * hs, head); }
    if (fh === 6) { const m = new THREE.Mesh(new THREE.BoxGeometry(0.012 * hs, 0.014 * hs, 0.006 * hs), beard); m.position.set(0, -0.076 * hs, zAt(0, -0.076 * hs) - 0.001 * hs); head.add(m); }
    // hair
    const hs2 = ap.hair, top = (th, k, tilt, mat) => { const m = cap(0, th, 0, TAU, k, mat || hairM); m.rotation.x = -(tilt == null ? 0.32 : tilt); m.position.set(0, 0.004 * hs, -0.006 * hs); m.castShadow = true; return m; };
    const fadeM = new THREE.MeshStandardMaterial({ color: mixHex(hairC, SKINS[ap.skin], 0.45), roughness: 0.9 });
    if (hs2 === 1) top(Math.PI * 0.5, 1.018);
    if (hs2 === 2) { top(Math.PI * 0.52, 1.012, 0.32, fadeM); top(Math.PI * 0.36, 1.05, 0.2); }
    if (hs2 === 3) { top(Math.PI * 0.5, 1.03); sph(hairM, 0.128 * hs, 0.108 * hs, 0.122 * hs, 0, 0.078 * hs, -0.03 * hs, head); for (let i = 0; i < 10; i++) { const a = (i / 10) * TAU; sph(hairM, 0.05 * hs, 0.05 * hs, 0.05 * hs, Math.cos(a) * 0.09 * hs, 0.112 * hs + Math.sin(i * 2.4) * 0.018 * hs, -0.034 * hs + Math.sin(a) * 0.082 * hs, head); } }
    if (hs2 === 4) { top(Math.PI * 0.52, 1.012, 0.32, fadeM); for (let i = 0; i < 17; i++) { const a = i * 2.4, r = Math.sqrt(i / 17) * 0.072 * hs; sph(hairM, 0.03 * hs, 0.03 * hs, 0.03 * hs, Math.cos(a) * r, 0.108 * hs - (r * r) / (0.19 * hs) + 0.012 * hs, Math.sin(a) * r * 1.1 - 0.004 * hs, head); } }
    if (hs2 === 5) { top(Math.PI * 0.52, 1.012, 0.32, fadeM); const b = new THREE.Mesh(new THREE.CylinderGeometry(0.083 * hs, 0.078 * hs, 0.075 * hs, 14), hairM); b.scale.z = 1.12; b.position.set(0, 0.125 * hs, -0.004 * hs); b.castShadow = true; head.add(b); }
    if (hs2 === 6) { top(Math.PI * 0.5, 1.012, 0.32, fadeM); for (let i = 0; i < 8; i++) { const a = -0.55 + i * 0.36; sph(hairM, 0.022 * hs, 0.036 * hs, 0.034 * hs, 0, Math.cos(a) * 0.125 * hs, Math.sin(-a) * 0.112 * hs + 0.0 * hs, head); } }
    if (hs2 === 7) { top(Math.PI * 0.5, 1.012, 0.32, fadeM); for (let i = -3; i <= 3; i++) { const x = i * 0.024 * hs, k = Math.sqrt(Math.max(0.1, 1 - (x / rx) * (x / rx))); const t = new THREE.Mesh(new THREE.TorusGeometry(1, 0.085, 5, 18, Math.PI * 1.08), hairM); t.scale.set(rz * k * 1.02, ry * k * 1.03, 0.1 * hs); t.rotation.y = -Math.PI / 2; t.rotation.x = 0; t.position.set(x, 0.002 * hs, -0.004 * hs); t.rotation.z = 0.0; const pv = new THREE.Group(); pv.rotation.x = -0.42; pv.add(t); head.add(pv); } }
    if (hs2 === 8) { top(Math.PI * 0.5, 1.04); for (let i = 0; i < 20; i++) { const a = Math.PI * 0.08 + (i / 19) * Math.PI * 0.84 + Math.PI, len = (0.1 + Math.random() * 0.1) * hs; const l = new THREE.Mesh(new THREE.CylinderGeometry(0.011 * hs, 0.009 * hs, len, 6), hairM); l.position.set(Math.cos(a) * rx * 1.02, 0.02 * hs - len / 2, Math.sin(a) * rz * 1.0 - 0.006 * hs); l.rotation.z = Math.cos(a) * -0.16; l.rotation.x = Math.sin(a) * 0.16; l.castShadow = true; head.add(l); } for (let i = 0; i < 9; i++) { const a = (i / 9) * TAU; sph(hairM, 0.02 * hs, 0.016 * hs, 0.02 * hs, Math.cos(a) * 0.05 * hs, 0.118 * hs, Math.sin(a) * 0.055 * hs - 0.01 * hs, head); } }
    if (hs2 === 9) { top(Math.PI * 0.5, 1.03); sph(hairM, 0.038 * hs, 0.038 * hs, 0.038 * hs, 0, 0.1 * hs, -0.085 * hs, head); }
    if (hs2 === 10) { top(Math.PI * 0.52, 1.045); sph(hairM, 0.098 * hs, 0.14 * hs, 0.06 * hs, 0, -0.06 * hs, -0.07 * hs, head); }
    if (hs2 === 11) { top(Math.PI * 0.5, 1.03); sph(hairM, 0.028 * hs, 0.028 * hs, 0.028 * hs, 0, 0.05 * hs, -0.112 * hs, head); const t = new THREE.Mesh(new THREE.CylinderGeometry(0.02 * hs, 0.008 * hs, 0.16 * hs, 8), hairM); t.position.set(0, -0.03 * hs, -0.13 * hs); t.rotation.x = -0.25; t.castShadow = true; head.add(t); }
    if (ap.band) { const b = new THREE.Mesh(new THREE.TorusGeometry(1, 0.12, 6, 24), trimM); b.scale.set(rx * 1.03, rz * 1.04, 0.1 * hs); b.rotation.x = Math.PI / 2 - 0.2; b.position.set(0, 0.052 * hs, -0.004 * hs); head.add(b); }
  }

  /* ---- two-bone IK: put the palm on a point given in spine space ---- */
  solveArm(side, T, P) {
    const J = this.J, D = this.dims, sh = J['sh' + side], el = J['el' + side];
    let dx = T.x - sh.position.x, dy = T.y - sh.position.y, dz = T.z - sh.position.z, d = Math.hypot(dx, dy, dz);
    if (d < 1e-5) { dx = 0; dy = -1; dz = 0; d = 1; }
    const a = D.ua, b = D.fa2, dc = clamp(d, Math.abs(a - b) + 0.02, (a + b) * 0.999); dx /= d; dy /= d; dz /= d;
    const cosA = clamp((a * a + dc * dc - b * b) / (2 * a * dc), -1, 1), sinA = Math.sqrt(1 - cosA * cosA);
    let dot = P.x * dx + P.y * dy + P.z * dz, qx = P.x - dot * dx, qy = P.y - dot * dy, qz = P.z - dot * dz, ql = Math.hypot(qx, qy, qz);
    if (ql < 1e-4) { dot = -dz; qx = dot * -dx; qy = dot * -dy; qz = -1 - dot * dz; ql = Math.hypot(qx, qy, qz) || 1; }
    qx /= ql; qy /= ql; qz /= ql;
    const ux = cosA * dx + sinA * qx, uy = cosA * dy + sinA * qy, uz = cosA * dz + sinA * qz;
    const fx = (dc * dx - a * ux) / b, fy = (dc * dy - a * uy) / b, fz = (dc * dz - a * uz) / b;
    const fu = fx * ux + fy * uy + fz * uz; let zx = fx - fu * ux, zy = fy - fu * uy, zz = fz - fu * uz, zl = Math.hypot(zx, zy, zz);
    if (zl < 1e-5) { zx = -qx; zy = -qy; zz = -qz; zl = 1; }
    const th = Math.atan2(zl, fu); zx /= zl; zy /= zl; zz /= zl;
    _vY.set(-ux, -uy, -uz); _vZ.set(zx, zy, zz); _vX.crossVectors(_vY, _vZ);
    _m4.makeBasis(_vX, _vY, _vZ); sh.quaternion.setFromRotationMatrix(_m4); el.rotation.x = -th;
  }
  armTo(side, tx, ty, tz, px, py, pz, rate, dt) {
    const A = this.arm[side];
    if (!A.set) { A.p.set(tx, ty, tz); A.pole.set(px, py, pz); A.set = true; } else {
      const k = 1 - Math.exp(-rate * dt), kp = 1 - Math.exp(-10 * dt);
      A.p.x += (tx - A.p.x) * k; A.p.y += (ty - A.p.y) * k; A.p.z += (tz - A.p.z) * k;
      A.pole.x += (px - A.pole.x) * kp; A.pole.y += (py - A.pole.y) * kp; A.pole.z += (pz - A.pole.z) * kp;
    }
    this.solveArm(side, A.p, A.pole);
  }
  handWorld(side, out) { const D = this.dims, h = this.J['ha' + side]; h.updateWorldMatrix(true, false); out.set(0, -D.palm - 0.03, 0); return h.localToWorld(out); }

  /* ---- pose engine ----
     a: { speed, vf, vs, stride, hasBall, hand(+1 right,-1 left), mode('dribble'|'hold'), act, t, T, released, relT,
          jumpH, def, dribPh, style:{h,T}, shot:{T,jump,set}, reach(V3 world|null), swipe(V3 world|null), slam(V3 world|null), time }
     sets joints + group.position.y; writes a.ballW (world V3) when a.hasBall                                        */
  animate(a, dt) {
    const J = this.J, D = this.dims, H = D.H, s = D.s, P = this.pose, hd = a.hand, act = a.act, t = a.t;
    const sp = a.speed, run = clamp(sp / 5.6, 0, 1.15), mv = sp > 0.25 ? 1 : 0;
    const fwd = mv ? clamp(a.vf / Math.max(sp, 0.6), -1, 1) : 0, str = mv ? clamp(a.vs / Math.max(sp, 0.6), -1, 1) : 0;
    const amp = mv * (0.2 + 0.66 * run), ph = a.stride;
    let flex = 0.07, knee = 0.14, spread = 0.03, lean = 0.03 + 0.07 * run * fwd, twist = 0, tilt = -0.06 * run * str, jumpY = 0, air = 0, headX = 0;
    if (a.hasBall && !act) { flex = 0.22; knee = 0.42; lean += 0.12; }
    if (a.def && !act) { flex = 0.5; knee = 0.98; spread = 0.2; lean += 0.16; }
    let kneeUp = 0; // extra knee drive on the hand-side leg (layups/dunks)
    const jump = (t0, h) => { const v0 = Math.sqrt(2 * GRAV * h), ta = t - t0; if (ta > 0 && ta < (2 * v0) / GRAV) { jumpY = v0 * ta - 0.5 * GRAV * ta * ta; air = 1; } return ta; };
    const tau = (h) => Math.sqrt((2 * h) / GRAV);
    if (act === 'shoot') {
      const T = a.T, t0 = T - tau(a.jumpH), ta = jump(t0, a.jumpH), load = sstep(0, t0 * 0.85, t) * (1 - sstep(t0 * 0.85, t0 + 0.06, t));
      flex = lerp(flex, 0.62, load); knee = lerp(knee, 1.2, load); lean = 0.1 * load - 0.05 * air;
      if (air) { flex = 0.1; knee = 0.3; } else if (ta > 0) { const ld = 1 - sstep(0, 0.22, ta - (2 * tau(a.jumpH))); flex = lerp(0.07, 0.45, ld); knee = lerp(0.14, 0.85, ld); }
      headX = -0.12;
    } else if (act === 'layup' || act === 'dunk') {
      const T = a.T, t0 = T - tau(a.jumpH), ta = jump(t0, a.jumpH), load = sstep(0, t0, t) * (1 - sstep(t0, t0 + 0.05, t));
      flex = lerp(flex, 0.5, load); knee = lerp(knee, 0.95, load); lean = 0.18 * load;
      if (air) { flex = 0.05; knee = act === 'dunk' ? 0.55 : 0.2; kneeUp = act === 'dunk' ? 0.5 : 1; lean = act === 'dunk' ? -0.1 : 0.02; }
      else if (ta > 0) { const ld = 1 - sstep(0, 0.25, ta - 2 * tau(a.jumpH)); flex = lerp(0.07, 0.5, ld); knee = lerp(0.14, 0.95, ld); }
      headX = -0.25;
    } else if (act === 'contest') {
      const ta = jump(0.07, a.jumpH), load = 1 - sstep(0, 0.07, t);
      if (air) { flex = 0.05; knee = 0.18; lean = -0.03; } else if (ta > 0) { const ld = 1 - sstep(0, 0.22, ta - 2 * tau(a.jumpH)); flex = lerp(0.3, 0.55, ld); knee = lerp(0.6, 1.0, ld); } else { flex = lerp(0.3, 0.6, load); knee = lerp(0.6, 1.15, load); }
      headX = -0.2;
    } else if (act === 'pump') { const k = Math.sin(clamp(t / a.T, 0, 1) * Math.PI); flex = lerp(flex, 0.45, k); knee = lerp(knee, 0.9, k); }
    else if (act === 'step') { lean = -0.14; flex = 0.4; knee = 0.8; }
    else if (act === 'spin') { lean += 0.16; flex = 0.4; knee = 0.8; }
    else if (act === 'cross' || act === 'behind') { const k = Math.sin(clamp(t / a.T, 0, 1) * Math.PI); flex = 0.34 + 0.2 * k; knee = 0.7 + 0.35 * k; lean += 0.1 * k; tilt += -hd * 0.12 * k; spread = 0.14; }
    else if (act === 'steal') { const k = Math.sin(clamp(t / 0.32, 0, 1) * Math.PI); lean += 0.38 * k; flex = 0.55; knee = 1.0; spread = 0.18; }
    else if (act === 'stripped') { const k = Math.sin(clamp(t / 0.45, 0, 1) * Math.PI); lean -= 0.22 * k; flex = 0.3; knee = 0.6; }

    // legs
    const legs = { L: 0, R: Math.PI }, tgt = {};
    for (const side of ['L', 'R']) {
      const th = ph + legs[side], sg = side === 'R' ? -1 : 1, isHandSide = (side === 'R') === (hd > 0);
      let hx = -flex - amp * fwd * Math.sin(th), kx = knee + (0.2 + 1.15 * run) * Math.pow(Math.max(0, Math.cos(th + 0.4)), 1.3) * mv * (0.35 + 0.65 * Math.abs(fwd));
      let hz = sg * (0.03 + spread) + amp * 0.42 * str * Math.sin(th);
      if (air) { hx = -flex + (isHandSide ? 0.1 : -0.12); kx = knee + (isHandSide ? 0.1 : 0.3); if (kneeUp && isHandSide) { hx = -1.25 * kneeUp; kx = 1.45 * kneeUp; } hz = sg * 0.05; }
      tgt['hx' + side] = hx; tgt['kx' + side] = kx; tgt['hz' + side] = hz;
    }
    tgt.lean = lean; tgt.twist = twist + (mv ? 0.1 * run * Math.sin(ph) : 0); tgt.tilt = tilt;
    const kr = P.set ? 1 - Math.exp(-(air || act ? 22 : 14) * dt) : 1; P.set = true;
    for (const k in tgt) P[k] += (tgt[k] - P[k]) * kr;
    let ext = 0;
    for (const side of ['L', 'R']) {
      const hx = P['hx' + side], kx = P['kx' + side], hz = P['hz' + side], hip = J['hip' + side], kn = J['kn' + side], ft = J['ft' + side];
      hip.rotation.set(hx, 0, hz); kn.rotation.x = kx;
      const toe = mv ? 0.35 * amp * Math.max(0, -Math.sin(ph + legs[side] - 0.5)) * Math.max(0, fwd) : 0;
      ft.rotation.x = -(hx + kx) + toe + (air ? 0.45 : 0);
      ext = Math.max(ext, (D.thigh * Math.cos(hx) + D.shin * Math.cos(hx + kx)) * Math.cos(hz));
    }
    const breathe = Math.sin(a.time * 1.7) * 0.004;
    J.body.position.y = D.ankle + ext + breathe - (mv ? Math.abs(Math.sin(ph)) * 0.035 * run : 0);
    this.group.position.y = jumpY;
    J.spine.rotation.set(P.lean, P.twist, P.tilt);
    J.head.rotation.set(-P.lean * 0.7 + headX, -P.twist * 0.8, -P.tilt * 0.5);
    this.blob.scale.setScalar(1 / (1 + jumpY * 0.6)); this.blob.position.y = 0.012 - jumpY;
    J.spine.updateWorldMatrix(true, false);

    // ---- where is the ball (root-local), and where do the hands go ----
    const sR = J.shR.position, sL = J.shL.position, handSide = hd > 0 ? 'R' : 'L', offSide = hd > 0 ? 'L' : 'R', hx0 = -hd; // hx0: x sign of the ball-hand side
    const A = { R: null, L: null }; // [tx,ty,tz, px,py,pz, rate] in spine space unless .w (world)
    const swing = (side) => {
      const sg = side === 'R' ? -1 : 1, th = ph + (side === 'R' ? 0 : Math.PI), shp = side === 'R' ? sR : sL;
      return [shp.x + sg * 0.07 * s, shp.y - (D.ua + D.fa2) * (0.8 - 0.12 * run), 0.08 * s + amp * 0.34 * s * Math.sin(th) * fwd, sg * 0.4, -0.2, -1, 13];
    };
    A.R = swing('R'); A.L = swing('L');
    if (a.def && !act) for (const side of ['R', 'L']) { const sg = side === 'R' ? -1 : 1; A[side] = [sg * (D.sw + 0.5 * s), D.shY - 0.1 * s + Math.sin(a.time * 5 + sg) * 0.03, 0.3 * s, sg * 0.3, -1, -0.3, 12]; }
    const ballL = _t1, bw = _t2; let ballMode = '';
    const gather = () => ballL.set(hx0 * 0.12 * s, 0.585 * H, 0.25 * s);
    const cyw = Math.cos(this.group.rotation.y), syw = Math.sin(this.group.rotation.y);
    const palmOn = (side, lx, ly, lz, rate) => { // palm on the ball, at direction (lx,ly,lz) from its centre in the player's facing frame
      const l = Math.hypot(lx, ly, lz) || 1, r = (BALL_R + 0.012) / l;
      _t3.set(bw.x + (lx * cyw + lz * syw) * r, bw.y + ly * r, bw.z + (-lx * syw + lz * cyw) * r); J.spine.worldToLocal(_t3); return [_t3.x, _t3.y, _t3.z, 0, 0, 0, rate];
    };
    if (a.hasBall) {
      const st = a.style, h0 = H * st.h * (1 + 0.1 * run);
      if (act === 'shoot' || act === 'pump') {
        let u = t / a.T; if (act === 'pump') u = 0.62 * Math.sin(clamp(u, 0, 1) * Math.PI);
        const k1 = sstep(0.16, 0.8, u), k2 = sstep(0.78, 1.0, u); gather();
        const sx = hx0 * 0.075 * s, sy = 0.94 * H + 0.07 + a.shot.set, sz = 0.13 * s, rx_ = hx0 * 0.05 * s, ry_ = D.shAbs + (D.ua + D.fa2) * 0.94, rz_ = 0.21 * s;
        ballL.x = lerp(lerp(ballL.x, sx, k1), rx_, k2); ballL.y = lerp(lerp(ballL.y, sy, k1), ry_, k2) - 0.05 * H * Math.sin(Math.PI * clamp(u / 0.42, 0, 1)); ballL.z = lerp(lerp(ballL.z, sz, k1), rz_, k2);
        ballMode = 'shoot';
      } else if (act === 'layup') {
        const u = clamp(t / a.T, 0, 1.1), k = sstep(0.12, 1.0, u); gather(); ballL.x = lerp(ballL.x, hx0 * 0.14 * s, k); ballL.y = lerp(0.5 * H, D.shAbs + (D.ua + D.fa2) * 0.97, k); ballL.z = lerp(0.25 * s, 0.26 * s, k); ballMode = 'one';
      } else if (act === 'dunk') {
        const u = clamp(t / a.T, 0, 1), k = sstep(0.1, 0.72, u), k2 = sstep(0.74, 1.0, u);
        ballL.set(hx0 * 0.16 * s, lerp(0.5 * H, D.shAbs + (D.ua + D.fa2) * 0.9, k), lerp(0.24 * s, -0.12 * s, k)); ballL.z = lerp(ballL.z, 0.34 * s, k2); ballL.y = lerp(ballL.y, D.shAbs + (D.ua + D.fa2) * 0.96, k2); ballMode = 'one';
      } else if (act === 'cross' || act === 'behind') {
        const u = clamp(t / a.T, 0, 1), back = act === 'behind';
        ballL.set(lerp(hx0, -hx0, smooth(u)) * 0.29 * s, BALL_R + (h0 * 0.62 - BALL_R) * Math.abs(Math.cos(Math.PI * u)), back ? 0.24 * s - 0.5 * s * Math.sin(Math.PI * u) : 0.3 * s + 0.08 * s * Math.sin(Math.PI * u)); ballMode = 'cross';
      } else if (a.mode === 'hold') { gather(); ballL.y += Math.sin(a.time * 2.1) * 0.006; ballMode = 'hold'; }
      else {
        const phd = a.dribPh, lead = act === 'spin' ? 0.1 : 0.25 + 0.14 * run * Math.max(0, fwd);
        ballL.set(hx0 * (0.28 * s + 0.03), BALL_R + (h0 - BALL_R) * Math.abs(Math.cos(Math.PI * phd)), lead * s + (act === 'step' ? 0.05 : 0)); ballMode = 'dribble';
      }
      if (ballMode !== this.lastMode) { this.lastMode = ballMode; this.modeT = 0; } else this.modeT += dt;
      if (!this.ballSet) { this.ballL.copy(ballL); this.ballSet = true; }
      else { const snap = (ballMode === 'dribble' || ballMode === 'cross') && this.modeT > 0.16; this.ballL.lerp(ballL, snap ? 1 : 1 - Math.exp(-24 * dt)); }
      bw.copy(this.ballL); this.group.localToWorld(bw);
      if (a.slam && act === 'dunk') { const k = sstep(0.8, 1.0, t / a.T); bw.lerp(a.slam, k); }
      a.ballW.copy(bw);
      if (ballMode === 'shoot' || ballMode === 'hold') {
        const up = ballMode === 'shoot' ? sstep(0.2, 0.8, t / a.T) : 0;
        A[handSide] = palmOn(handSide, hx0 * lerp(0.75, 0.12, up), lerp(-0.1, -0.72, up), lerp(-0.45, -0.8, up), 50);
        A[offSide] = palmOn(offSide, -hx0 * lerp(0.75, 1, up), lerp(-0.1, 0.05, up), lerp(-0.45, -0.3, up), 50);
        A[handSide][3] = hx0 * 0.3; A[handSide][4] = -1; A[handSide][5] = lerp(-0.3, 0.55, up);
        A[offSide][3] = -hx0 * 1; A[offSide][4] = -0.7; A[offSide][5] = -0.2;
      } else if (ballMode === 'one') {
        A[handSide] = palmOn(handSide, 0, -0.5, -0.85, 50); A[handSide][3] = hx0 * 0.4; A[handSide][4] = -0.6; A[handSide][5] = -0.7;
        const osg = -hx0; A[offSide] = [osg * (D.sw + 0.16 * s), D.shY - 0.18 * s, 0.26 * s, osg * 0.6, -0.7, -0.4, 14];
      } else {
        const hiY = BALL_R + (H * st.h * (1 + 0.1 * run) - BALL_R) * 0.8, onBall = this.ballL.y > hiY;
        const side = ballMode === 'cross' ? (t / a.T < 0.5 ? handSide : offSide) : handSide, other = side === 'R' ? 'L' : 'R';
        if (onBall) A[side] = palmOn(side, 0, 1, -0.15, 70);
        else { _t3.set(this.ballL.x, hiY + BALL_R, this.ballL.z); this.group.localToWorld(_t3); J.spine.worldToLocal(_t3); A[side] = [_t3.x, _t3.y, _t3.z, 0, 0, 0, 30]; }
        const sg1 = side === 'R' ? -1 : 1; A[side][3] = sg1 * 0.7; A[side][4] = -0.2; A[side][5] = -0.9;
        const sg2 = -sg1; if (!(a.def)) A[other] = [sg2 * (D.sw + 0.12 * s), D.shY - 0.3 * s, 0.24 * s, sg2 * 0.5, -0.8, -0.5, 14];
      }
    } else {
      this.ballSet = false; this.lastMode = '';
      if ((act === 'shoot' || act === 'layup' || act === 'dunk') && a.released) {
        const sg = hx0, hold = 1 - sstep(0.4, 0.75, a.relT), shp = handSide === 'R' ? sR : sL;
        const up = act === 'dunk' ? [shp.x, shp.y + (D.ua + D.fa2) * 0.75, 0.32 * s] : [shp.x - sg * 0.02, shp.y + (D.ua + D.fa2) * 0.9, 0.33 * s];
        const sw = swing(handSide); A[handSide] = [lerp(sw[0], up[0], hold), lerp(sw[1], up[1], hold), lerp(sw[2], up[2], hold), sg * 0.3, -1, 0.4, 26];
        if (act === 'shoot') { const sw2 = swing(offSide), osh = offSide === 'R' ? sR : sL; A[offSide] = [lerp(sw2[0], osh.x * 0.9, hold), lerp(sw2[1], osh.y + 0.22 * s, hold), lerp(sw2[2], 0.3 * s, hold), -sg * 1, -0.8, -0.1, 18]; }
      } else if (act === 'contest') {
        for (const side of ['R', 'L']) { const sg = side === 'R' ? -1 : 1, shp = side === 'R' ? sR : sL, lead = side === handSide; A[side] = [shp.x * 0.75, shp.y + (D.ua + D.fa2) * (lead ? 0.97 : 0.7), 0.2 * s, sg * 0.5, -1, 0.2, 30]; }
      } else if (act === 'steal' && a.swipe) {
        _t3.copy(a.swipe); J.spine.worldToLocal(_t3); const k = Math.sin(clamp(t / 0.3, 0, 1) * Math.PI), sw = swing(handSide);
        A[handSide] = [lerp(sw[0], _t3.x, k), lerp(sw[1], _t3.y, k), lerp(sw[2], _t3.z, k), hx0 * 0.6, -0.5, -0.6, 45];
      } else if (act === 'stripped') {
        for (const side of ['R', 'L']) { const sg = side === 'R' ? -1 : 1; A[side] = [sg * (D.sw + 0.3 * s), D.shY + 0.1 * s, 0.1 * s, sg * 0.5, -1, -0.4, 20]; }
      } else if (a.reach) {
        _t3.copy(a.reach); J.spine.worldToLocal(_t3);
        for (const side of ['R', 'L']) { const sg = side === 'R' ? -1 : 1; A[side] = [_t3.x + sg * 0.11, _t3.y, _t3.z, sg * 0.6, -1, -0.2, 22]; }
      }
    }
    for (const side of ['R', 'L']) { const v = A[side]; this.armTo(side, v[0], v[1], v[2], v[3] || (side === 'R' ? -0.4 : 0.4), v[4] || -0.2, v[5] || -1, v[6], dt); }
    // wrists: follow-through flick, dribble push
    const flick = (act === 'shoot' && a.released) ? sstep(0, 0.12, a.relT) * (1 - sstep(0.5, 0.8, a.relT)) * 1.25 : 0;
    const wr = a.hasBall && (ballMode === 'dribble' || ballMode === 'cross') ? 0.55 : flick;
    J['ha' + handSide].rotation.x = damp(J['ha' + handSide].rotation.x, wr, 20, dt); J['ha' + offSide].rotation.x = damp(J['ha' + offSide].rotation.x, 0, 14, dt);
  }
}

/* ---------- 40-ball.js ---------- */
/* ============================================================
   Ball — rigid-sphere physics with spin, a real torus rim,
   backboard, floor friction, net drag and make detection
   ============================================================ */
const Ball = {
  _geo: null, _mat: null,
  geo() { if (!this._geo) { this._geo = new THREE.SphereGeometry(BALL_R, 28, 18); this._geo.userData.shared = true; } return this._geo; },
  mat() { if (!this._mat) { this._mat = new THREE.MeshStandardMaterial({ map: canvasTex(drawBallTex(), 4), roughness: 0.8, metalness: 0 }); this._mat.userData.shared = true; } return this._mat; },
  bounds: { x: 9.7, z0: -4.6, z1: 17.9 },
};
const _bq = new THREE.Quaternion(), _bax = new V3();

class BallObj {
  constructor(id) {
    this.id = id; this.ver = 1; this.auth = ''; this.state = 'free'; this.holder = '';
    this.pos = new V3(0, BALL_R, 9); this.vel = new V3(); this.spin = new V3(); this.prevY = this.pos.y;
    this.mesh = new THREE.Mesh(Ball.geo(), Ball.mat()); this.mesh.castShadow = true;
    this.blob = new THREE.Mesh(new THREE.CircleGeometry(BALL_R * 1.15, 14), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.35, depthWrite: false }));
    this.blob.rotation.x = -Math.PI / 2; this.blob.visible = false;
    this.clearShot(); this.lastToucher = ''; this.age = 0; this.freeT = 0; this.seen = 0; this.ev = [];
  }
  clearShot() {
    this.shooter = ''; this.shotVal = 0; this.shotT = 99; this.live = false; this.dunk = false; this.valid = true;
    this.touchedRim = false; this.touchedBoard = false; this.touchedFloor = false; this.passedTop = false; this.scored = false; this.blocked = false;
  }
  addTo(scene) { scene.add(this.mesh); scene.add(this.blob); }
  removeFrom(scene) { scene.remove(this.mesh); scene.remove(this.blob); }
  syncMesh(dt) {
    this.mesh.position.copy(this.pos);
    const w = this.spin.length();
    if (w > 0.01 && dt > 0) { _bax.copy(this.spin).multiplyScalar(1 / w); _bq.setFromAxisAngle(_bax, w * dt); this.mesh.quaternion.premultiply(_bq); }
    if (this.blob.visible) { this.blob.position.set(this.pos.x, 0.013, this.pos.z); const k = clamp(1 - (this.pos.y - BALL_R) * 0.16, 0.35, 1); this.blob.scale.setScalar(1 / k); this.blob.material.opacity = 0.36 * k; }
  }
}

/* Collision response for a hollow sphere (I = 2/3 m R^2) against an immovable surface.
   n points from the surface into the ball. Friction couples spin and travel, so backspin
   really does soften a shot off the back iron. Returns the impact speed. */
function ballImpulse(b, nx, ny, nz, e, mu) {
  const v = b.vel, w = b.spin, R = BALL_R, vn = v.x * nx + v.y * ny + v.z * nz;
  if (vn >= 0) return 0;
  const rx = -nx * R, ry = -ny * R, rz = -nz * R;
  const cx = v.x + (w.y * rz - w.z * ry), cy = v.y + (w.z * rx - w.x * rz), cz = v.z + (w.x * ry - w.y * rx);
  const cn = cx * nx + cy * ny + cz * nz, tx = cx - cn * nx, ty = cy - cn * ny, tz = cz - cn * nz;
  const jn = -(1 + e) * vn; let jx = -0.4 * tx, jy = -0.4 * ty, jz = -0.4 * tz;
  const jt = Math.hypot(jx, jy, jz), mx = mu * jn; if (jt > mx && jt > 1e-9) { const s = mx / jt; jx *= s; jy *= s; jz *= s; }
  v.x += jn * nx + jx; v.y += jn * ny + jy; v.z += jn * nz + jz;
  const k = 1 / (0.6667 * R * R);
  w.x += (ry * jz - rz * jy) * k; w.y += (rz * jx - rx * jz) * k; w.z += (rx * jy - ry * jx) * k;
  return -vn;
}

/* One fixed physics step for a free ball. fx collects events for sound/visuals: fx(type, strength, ball). */
function stepBall(b, h, colliders, fx) {
  const C = COURT, R = BALL_R, p = b.pos, v = b.vel;
  b.prevY = p.y;
  v.y -= GRAV * h; p.x += v.x * h; p.y += v.y * h; p.z += v.z * h;
  // tiny aerodynamic losses on spin only (flight stays ballistic, so the shot solver is exact)
  b.spin.multiplyScalar(1 - 0.08 * h);

  // floor
  if (p.y < R) {
    p.y = R;
    if (v.y < -0.55) {
      const imp = ballImpulse(b, 0, 1, 0, Court.outdoor ? 0.74 : 0.79, 0.6); fx('floor', imp, b);
      if (!b.touchedFloor) { b.touchedFloor = true; }
    } else {
      if (v.y < 0) v.y = 0; // resting contact: roll, slow down, stop
      const sp = Math.hypot(v.x, v.z);
      if (sp > 0.02) { const dec = Math.min(sp, (0.38 + sp * 0.12) * h); v.x -= (v.x / sp) * dec; v.z -= (v.z / sp) * dec; b.spin.set(v.z / R, b.spin.y * (1 - 2 * h), -v.x / R); }
      else { v.x = 0; v.z = 0; b.spin.set(0, 0, 0); }
      b.touchedFloor = true;
    }
  }
  // rim: closest point on the ring circle, then sphere-vs-tube contact
  const dx = p.x - HOOP.x, dz = p.z - HOOP.z, hd = Math.hypot(dx, dz), reach = R + C.tubeR;
  if (Math.abs(p.y - C.rimY) < reach && hd > C.rimR - reach && hd < C.rimR + reach) {
    const s = hd > 1e-6 ? C.rimR / hd : 0, cx = HOOP.x + (hd > 1e-6 ? dx * s : C.rimR), cz = HOOP.z + dz * s;
    const px = p.x - cx, py = p.y - C.rimY, pz = p.z - cz, d = Math.hypot(px, py, pz);
    if (d < reach && d > 1e-6) {
      const nx = px / d, ny = py / d, nz = pz / d; p.x = cx + nx * reach; p.y = C.rimY + ny * reach; p.z = cz + nz * reach;
      const imp = ballImpulse(b, nx, ny, nz, 0.5, 0.32);
      if (imp > 0.05) { b.touchedRim = true; fx('rim', imp, b); }
    }
  }
  // boxes: backboard, rim bracket, stanchion, rack
  for (let i = 0; i < colliders.length; i++) {
    const c = colliders[i], qx = clamp(p.x, c.min.x, c.max.x), qy = clamp(p.y, c.min.y, c.max.y), qz = clamp(p.z, c.min.z, c.max.z);
    let ex = p.x - qx, ey = p.y - qy, ez = p.z - qz; const d2 = ex * ex + ey * ey + ez * ez;
    if (d2 >= R * R) continue;
    let d = Math.sqrt(d2);
    if (d < 1e-6) { ex = 0; ey = 0; ez = 1; d = 1; }
    ex /= d; ey /= d; ez /= d; p.x = qx + ex * R; p.y = qy + ey * R; p.z = qz + ez * R;
    const imp = ballImpulse(b, ex, ey, ez, c.e, 0.42);
    if (ey > 0.7 && !c.board && !c.rim) { // sitting on top of something: lose speed and roll off the nearest edge instead of perching there
      const k = 1 - 1.5 * h; v.x *= k; v.z *= k; const mx = (c.min.x + c.max.x) / 2, mz = (c.min.z + c.max.z) / 2; v.x += Math.sign(p.x - mx || 1) * 1.6 * h; v.z += Math.sign(p.z - mz || 1) * 1.6 * h;
    }
    if (imp > 0.05) { if (c.board) { b.touchedBoard = true; fx('board', imp, b); } else if (c.rim) { b.touchedRim = true; fx('rim', imp, b); } else fx('thud', imp, b); }
  }
  // keep stray balls retrievable
  const B = Ball.bounds;
  if (p.x < -B.x + R) { p.x = -B.x + R; if (ballImpulse(b, 1, 0, 0, 0.5, 0.3) > 0.6) fx('thud', 0.5, b); }
  if (p.x > B.x - R) { p.x = B.x - R; if (ballImpulse(b, -1, 0, 0, 0.5, 0.3) > 0.6) fx('thud', 0.5, b); }
  if (p.z < B.z0 + R) { p.z = B.z0 + R; if (ballImpulse(b, 0, 0, 1, 0.5, 0.3) > 0.6) fx('thud', 0.5, b); }
  if (p.z > B.z1 - R) { p.z = B.z1 - R; if (ballImpulse(b, 0, 0, -1, 0.5, 0.3) > 0.6) fx('thud', 0.5, b); }
  if (p.y > 10.2) { p.y = 10.2; if (v.y > 0) v.y *= -0.4; }

  // through the hoop? top plane first, then out the bottom of the net
  const hd2 = Math.hypot(p.x - HOOP.x, p.z - HOOP.z);
  if (b.prevY >= C.rimY && p.y < C.rimY && hd2 < C.rimR - 0.004) b.passedTop = true;
  if (b.passedTop) {
    if (p.y < C.rimY && p.y > C.rimY - 0.46 && hd2 < 0.27) { // the net grabs the ball
      const k = 1 - 15 * h; v.x *= k; v.z *= k; v.x -= (p.x - HOOP.x) * 9 * h; v.z -= (p.z - HOOP.z) * 9 * h;
      const term = Court.cfg && Court.cfg.net === 'chain' ? -2.9 : -2.3; if (v.y < term) v.y += (term - v.y) * Math.min(1, 24 * h);
      b.spin.multiplyScalar(1 - 4 * h);
    }
    if (!b.scored && p.y < C.rimY - 0.3 && hd2 < 0.3) { b.scored = true; fx('score', 1, b); }
    else if (p.y > C.rimY + 0.03 || hd2 > 0.34) b.passedTop = false;
  }
}
function ballPairs(balls) {
  for (let i = 0; i < balls.length; i++) for (let j = i + 1; j < balls.length; j++) {
    const a = balls[i], b = balls[j]; if (a.state !== 'free' || b.state !== 'free') continue;
    const dx = b.pos.x - a.pos.x, dy = b.pos.y - a.pos.y, dz = b.pos.z - a.pos.z, d2 = dx * dx + dy * dy + dz * dz, m = 2 * BALL_R;
    if (d2 >= m * m || d2 < 1e-8) continue;
    const d = Math.sqrt(d2), nx = dx / d, ny = dy / d, nz = dz / d, pen = (m - d) / 2;
    a.pos.x -= nx * pen; a.pos.y -= ny * pen; a.pos.z -= nz * pen; b.pos.x += nx * pen; b.pos.y += ny * pen; b.pos.z += nz * pen;
    const rv = (b.vel.x - a.vel.x) * nx + (b.vel.y - a.vel.y) * ny + (b.vel.z - a.vel.z) * nz; if (rv > 0) continue;
    const j2 = (-(1 + 0.75) * rv) / 2; a.vel.x -= nx * j2; a.vel.y -= ny * j2; a.vel.z -= nz * j2; b.vel.x += nx * j2; b.vel.y += ny * j2; b.vel.z += nz * j2;
  }
}

/* Launch velocity that drops the ball through `tgt` when released from p0 at angle `ang` (radians). */
function solveShot(p0, tgt, ang, out) {
  let dx = tgt.x - p0.x, dz = tgt.z - p0.z, d = Math.hypot(dx, dz); const h = tgt.y - p0.y;
  if (d < 0.12) { dx = 0; dz = -0.12; d = 0.12; }
  const th = clamp(Math.max(ang, Math.atan2(h, d) + 0.3), 0.2, 1.42), c = Math.cos(th);
  const sp = Math.sqrt((GRAV * d * d) / (2 * c * c * (d * Math.tan(th) - h)));
  return (out || new V3()).set((dx / d) * sp * c, sp * Math.sin(th), (dz / d) * sp * c);
}

/* ---------- 50-input.js ---------- */
/* ============================================================
   Input — keyboard + mouse (PC) and virtual stick + buttons
   (mobile). The scheme can be switched live from Settings.
   ============================================================ */
const Input = {
  mode: 'pc', keys: {}, edges: {}, held: {}, stick: { x: 0, y: 0, id: null, ox: 0, oy: 0 }, mouseShoot: false, enabled: false,
  KEYMAP: { KeyQ: 'cross', KeyR: 'behind', KeyF: 'spin', KeyX: 'step', KeyC: 'step', KeyE: 'grab', KeyK: 'grab', Escape: 'pause', KeyP: 'pause' },

  init() {
    window.addEventListener('keydown', (e) => {
      if (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
      if (!this.keys[e.code]) { const a = this.KEYMAP[e.code]; if (a) this.edges[a] = true; }
      this.keys[e.code] = true;
      if (this.enabled && /Space|Arrow|Tab/.test(e.code)) e.preventDefault();
    });
    window.addEventListener('keyup', (e) => { this.keys[e.code] = false; });
    window.addEventListener('blur', () => { this.keys = {}; this.held = {}; this.mouseShoot = false; this.stickEnd(); });
    const cv = document.getElementById('gl');
    cv.addEventListener('mousedown', (e) => { if (this.mode === 'pc' && this.enabled && e.button === 0) this.mouseShoot = true; });
    window.addEventListener('mouseup', () => { this.mouseShoot = false; });
    cv.addEventListener('contextmenu', (e) => e.preventDefault());

    // virtual stick: floats to wherever the left thumb lands
    const zone = document.getElementById('stickZone'), base = document.getElementById('stickBase'), knob = document.getElementById('stickKnob');
    const place = (e) => {
      const s = this.stick, r = 56; let dx = e.clientX - s.ox, dy = e.clientY - s.oy; const d = Math.hypot(dx, dy);
      if (d > r) { dx *= r / d; dy *= r / d; }
      s.x = dx / r; s.y = -dy / r; knob.style.transform = `translate(${dx}px, ${dy}px)`;
    };
    zone.addEventListener('pointerdown', (e) => {
      if (this.stick.id !== null) return; e.preventDefault();
      const s = this.stick, zr = zone.getBoundingClientRect(); s.id = e.pointerId; s.ox = e.clientX; s.oy = e.clientY;
      base.style.left = e.clientX - zr.left + 'px'; base.style.top = e.clientY - zr.top + 'px'; base.classList.add('on');
      try { zone.setPointerCapture(e.pointerId); } catch (err) { /* older browsers */ }
      place(e);
    });
    zone.addEventListener('pointermove', (e) => { if (e.pointerId === this.stick.id) place(e); });
    const end = (e) => { if (e.pointerId === this.stick.id) this.stickEnd(); };
    zone.addEventListener('pointerup', end); zone.addEventListener('pointercancel', end);

    document.querySelectorAll('#touch [data-act]').forEach((b) => {
      const act = b.dataset.act, hold = b.dataset.hold === '1';
      const down = (e) => { e.preventDefault(); b.classList.add('on'); if (hold) this.held[act] = true; else this.edges[act] = true; try { b.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ } };
      const up = () => { b.classList.remove('on'); if (hold) this.held[act] = false; };
      b.addEventListener('pointerdown', down); b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up); b.addEventListener('lostpointercapture', up);
      b.addEventListener('contextmenu', (e) => e.preventDefault());
    });
  },
  stickEnd() {
    const s = this.stick; s.id = null; s.x = 0; s.y = 0;
    const base = document.getElementById('stickBase'), knob = document.getElementById('stickKnob');
    if (base) base.classList.remove('on'); if (knob) knob.style.transform = '';
  },
  isTouchDevice() { return ('ontouchstart' in window || navigator.maxTouchPoints > 0) && window.matchMedia && window.matchMedia('(pointer: coarse)').matches; },
  applyMode(pref) {
    this.mode = pref === 'auto' ? (this.isTouchDevice() ? 'mobile' : 'pc') : pref;
    document.body.classList.toggle('touch-on', this.mode === 'mobile');
    this.held = {}; this.stickEnd();
  },
  // one snapshot per frame; edge-triggered actions are consumed here
  frame() {
    const k = this.keys, o = { mx: 0, my: 0, sprint: false, shoot: false };
    if (this.mode === 'pc') {
      o.mx = (k.KeyD || k.ArrowRight ? 1 : 0) - (k.KeyA || k.ArrowLeft ? 1 : 0); o.my = (k.KeyW || k.ArrowUp ? 1 : 0) - (k.KeyS || k.ArrowDown ? 1 : 0);
      const l = Math.hypot(o.mx, o.my); if (l > 1) { o.mx /= l; o.my /= l; }
      o.sprint = !!(k.ShiftLeft || k.ShiftRight); o.shoot = !!(k.Space || k.KeyJ || this.mouseShoot);
    } else {
      const s = this.stick, l = Math.hypot(s.x, s.y);
      if (l > 0.14) { const g = Math.min(1, (l - 0.14) / 0.7) / l; o.mx = s.x * g; o.my = s.y * g; }
      o.sprint = !!this.held.sprint || l > 0.93; o.shoot = !!this.held.shoot;
      // keyboards still work on tablets / hybrids
      if (k.Space) o.shoot = true;
    }
    for (const a of ['cross', 'behind', 'spin', 'step', 'grab', 'pause']) o[a] = !!this.edges[a];
    this.edges = {};
    return o;
  },
};

/* ---------- 60-net.js ---------- */
/* ============================================================
   Net — tiny state-replication layer with two transports:
   • PeerJS (WebRTC) when the game is hosted on a normal web page
   • the Claude artifact "room" when it runs inside claude.ai
   Every player publishes one small state object ~15-20x a second;
   the host relays. Sessions are found by a short join code.
   ============================================================ */
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const Net = {
  PREFIX: 'hcpro1-', ROOMP: 'hcp-', kind: null, detecting: null,
  active: false, isHost: false, myId: '', hostId: '', code: '', max: 2, locked: false, quick: false,
  peers: new Map(), my: null, onClosed: null, seq: 0,
  _peer: null, _conns: new Map(), _hc: null, _room: null, _ns: null, _lobby: null, _lastSend: 0, _hadHost: false, _released: false,

  detect() {
    if (this.detecting) return this.detecting;
    this.detecting = (async () => {
      try {
        if (window.claude && typeof window.claude.use === 'function') {
          const ns = await Promise.race([window.claude.use('room'), sleep(11000).then(() => null)]);
          if (ns) { this._ns = ns; this.kind = 'room'; return this.kind; }
        }
      } catch (e) { /* fall through */ }
      if (window.Peer && window.RTCPeerConnection) this.kind = 'peer';
      return this.kind;
    })();
    return this.detecting;
  },
  genCode() { const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; let s = ''; for (let i = 0; i < 5; i++) s += A[(Math.random() * A.length) | 0]; return s; },
  normCode(c) { return String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8); },
  err(code, message) { return { code, message }; },

  /* ---------- public API ---------- */
  async host(max) {
    await this.detect(); if (!this.kind) throw this.err('unavailable', 'Online play is not available here.');
    this.leave();
    for (let i = 0; i < 6; i++) {
      const code = this.genCode();
      try { if (this.kind === 'peer') await this._hostPeer(code, max); else await this._hostRoom(code, max); return code; }
      catch (e) { if (!e || e.code !== 'taken') throw e; }
    }
    throw this.err('network', 'Could not open a session. Try again.');
  },
  async join(code) {
    await this.detect(); if (!this.kind) throw this.err('unavailable', 'Online play is not available here.');
    code = this.normCode(code); if (code.length < 4) throw this.err('notfound', 'Enter the 5-character code from the host.');
    this.leave();
    if (this.kind === 'peer') await this._joinPeer(code); else await this._joinRoom(code);
  },
  async quickPlay() {
    await this.detect(); if (!this.kind) throw this.err('unavailable', 'Online play is not available here.');
    this.leave();
    const r = this.kind === 'peer' ? await this._quickPeer() : await this._quickRoom();
    this.quick = true; return r;
  },
  publish(state) { this.my = state; },
  lock(v) {
    this.locked = v;
    if (v && this._lobby) { const l = this._lobby; this._lobby = null; l.presence({ qp: null }).catch(() => {}).then(() => l.leave()).catch(() => {}); }
    if (v && this.quick && this.isHost && this._peer && !this._released) { this._released = true; try { this._peer.disconnect(); } catch (e) { /* frees the quick-play slot for the next pair */ } }
  },
  leave() {
    this.active = false;
    try { if (this._hc) this._hc.close(); } catch (e) { /* ignore */ }
    for (const c of this._conns.values()) { try { c.close(); } catch (e) { /* ignore */ } }
    try { if (this._peer) this._peer.destroy(); } catch (e) { /* ignore */ }
    try { if (this._room) this._room.leave().catch(() => {}); } catch (e) { /* ignore */ }
    try { if (this._lobby) this._lobby.leave().catch(() => {}); } catch (e) { /* ignore */ }
    this._peer = null; this._hc = null; this._room = null; this._lobby = null; this._conns.clear(); this.peers.clear();
    this.isHost = false; this.myId = ''; this.hostId = ''; this.code = ''; this.locked = false; this.quick = false; this._hadHost = false; this._released = false;
  },
  _closed(reason) { if (!this.active) return; this.leave(); if (this.onClosed) this.onClosed(reason); },
  _recv(id, s) {
    if (!s || typeof s !== 'object') return;
    const prev = this.peers.get(id);
    if (prev && prev.s.q != null && s.q != null && s.q < prev.s.q && prev.s.q - s.q < 2000) return; // stale packet
    this.peers.set(id, { s, t: performance.now() });
  },
  tick(now) {
    if (!this.active) return;
    if (this.kind === 'room' && this._room) this._roomPeers(this._room.peers());
    const hz = this.kind === 'room' ? 14 : 20; if (now - this._lastSend < 1000 / hz) return; this._lastSend = now;
    if (!this.my) return; this.my.q = ++this.seq;
    if (this.kind === 'peer') {
      if (this.isHost) {
        for (const [id, conn] of this._conns) {
          if (!conn.open) continue; const a = {}; a[this.myId] = this.my;
          for (const [pid, p] of this.peers) if (pid !== id) a[pid] = p.s;
          try { conn.send({ a }); } catch (e) { /* dropped frame */ }
        }
        for (const [id, p] of this.peers) if (now - p.t > 8000) { this.peers.delete(id); const c = this._conns.get(id); if (c) { try { c.close(); } catch (e) { /* ignore */ } this._conns.delete(id); } }
      } else if (this._hc) {
        if (this._hc.open) { try { this._hc.send({ s: this.my }); } catch (e) { /* dropped frame */ } }
        const h = this.peers.get(this.hostId); if (h && now - h.t > 9000) this._closed('Lost connection to the host.');
      }
    } else if (this._room) this._room.presence({ r: this.isHost ? 'h' : 'c', s: this.my }).catch(() => {});
  },

  /* ---------- PeerJS transport ---------- */
  _peerOpts() {
    let o = { debug: 0 };
    try { const q = new URLSearchParams(location.search).get('broker'); if (q) { const [h, p] = q.split(':'); o = { host: h, port: +p || 9000, path: '/', secure: false, debug: 0 }; } } catch (e) { /* default broker */ }
    return o;
  },
  _openPeer(id) {
    return new Promise((res, rej) => {
      let done = false; const peer = id ? new Peer(id, this._peerOpts()) : new Peer(this._peerOpts());
      const to = setTimeout(() => { if (done) return; done = true; try { peer.destroy(); } catch (e) { /* ignore */ } rej(this.err('network', 'Could not reach the matchmaking server. Check your connection.')); }, 13000);
      peer.on('open', () => { if (done) return; done = true; clearTimeout(to); res(peer); });
      peer.on('error', (er) => {
        if (done) return; done = true; clearTimeout(to); try { peer.destroy(); } catch (e) { /* ignore */ }
        rej(er && er.type === 'unavailable-id' ? this.err('taken', 'Code in use.') : this.err('network', 'Could not reach the matchmaking server (' + ((er && er.type) || 'error') + ').'));
      });
    });
  },
  async _hostPeer(code, max) {
    const peer = await this._openPeer(this.PREFIX + code);
    this._peer = peer; this.myId = peer.id; this.hostId = peer.id; this.isHost = true; this.code = code; this.max = max; this.active = true;
    peer.on('connection', (conn) => {
      conn.on('open', () => {
        if (this.locked || this._conns.size + 1 >= this.max) { try { conn.send({ full: 1 }); } catch (e) { /* ignore */ } setTimeout(() => { try { conn.close(); } catch (e) { /* ignore */ } }, 500); return; }
        this._conns.set(conn.peer, conn);
      });
      conn.on('data', (d) => { if (d && d.s && this._conns.has(conn.peer)) this._recv(conn.peer, d.s); });
      const drop = () => { if (this._conns.get(conn.peer) === conn) { this._conns.delete(conn.peer); this.peers.delete(conn.peer); } };
      conn.on('close', drop); conn.on('error', drop);
    });
    peer.on('disconnected', () => { if (this.active && !this._released && this._peer === peer) { try { peer.reconnect(); } catch (e) { /* ignore */ } } });
  },
  async _joinPeer(code) {
    const peer = await this._openPeer(null);
    await new Promise((res, rej) => {
      let done = false;
      const fail = (c, m) => { if (done) return; done = true; clearTimeout(to); try { peer.destroy(); } catch (e) { /* ignore */ } rej(this.err(c, m)); };
      const to = setTimeout(() => fail('notfound', 'No session answered that code.'), 13000);
      peer.on('error', (er) => { if (er && er.type === 'peer-unavailable') fail('notfound', 'No session found with that code.'); else fail('network', 'Connection problem (' + ((er && er.type) || 'error') + ').'); });
      const conn = peer.connect(this.PREFIX + code, { reliable: false, serialization: 'json' });
      conn.on('open', () => { try { conn.send({ s: this.my || { hello: 1 } }); } catch (e) { /* ignore */ } });
      conn.on('data', (d) => {
        if (!d) return;
        if (d.full) return fail('full', 'That session is full or already playing.');
        if (!d.a) return;
        if (!done) { done = true; clearTimeout(to); this._peer = peer; this._hc = conn; this.myId = peer.id; this.hostId = this.PREFIX + code; this.isHost = false; this.code = code; this.active = true; res(); }
        for (const id in d.a) this._recv(id, d.a[id]);
        for (const id of [...this.peers.keys()]) if (!(id in d.a)) this.peers.delete(id);
      });
      conn.on('close', () => { if (!done) fail('notfound', 'The session closed.'); else if (this._hc === conn) this._closed('The host left the session.'); });
      conn.on('error', () => { if (!done) fail('network', 'Connection failed.'); });
    });
  },
  async _quickPeer() {
    for (let slot = 1; slot <= 6; slot++) {
      const code = 'QUICK' + slot;
      try { await this._joinPeer(code); return { role: 'c' }; }
      catch (e) {
        if (e.code === 'notfound') { try { await this._hostPeer(code, 2); return { role: 'h' }; } catch (e2) { if (e2.code !== 'taken') throw e2; } }
        else if (e.code !== 'full') throw e;
      }
    }
    throw this.err('full', 'Every quick-play court is busy right now. Try again in a moment.');
  },

  /* ---------- Claude artifact room transport ---------- */
  async _waitFor(fn, ms) { const t0 = performance.now(); for (;;) { const v = fn(); if (v) return v; if (performance.now() - t0 > ms) return null; await sleep(120); } },
  async _openRoom(name) {
    let r; try { r = await this._ns.join(name); } catch (e) { throw this.err('network', 'Could not open the room (' + ((e && e.code) || 'error') + ').'); }
    const me = await this._waitFor(() => r.peers().find((p) => p.sameTab), 6000);
    if (!me) { r.leave().catch(() => {}); throw this.err('network', 'The room did not answer.'); }
    return { r, me };
  },
  async _hostRoom(code, max) {
    const { r, me } = await this._openRoom(this.ROOMP + code.toLowerCase());
    await sleep(900);
    if (r.peers().some((p) => !p.sameTab && p.presence && p.presence.r === 'h')) { r.leave().catch(() => {}); throw this.err('taken', 'Code in use.'); }
    this._room = r; this.myId = me.peer; this.hostId = me.peer; this.isHost = true; this.code = code; this.max = max; this.active = true;
    r.presence({ r: 'h', s: this.my || { hello: 1 } }).catch(() => {});
  },
  async _joinRoom(code) {
    const { r, me } = await this._openRoom(this.ROOMP + code.toLowerCase());
    const isHost = (p) => !p.sameTab && p.presence && p.presence.r === 'h';
    const host = await this._waitFor(() => r.peers().find(isHost), 4500);
    if (!host) { r.leave().catch(() => {}); throw this.err('notfound', 'No session found with that code.'); }
    const hs = (host.presence.s && host.presence.s.g) || {}, n = r.peers().filter((p) => !p.sameTab && p.presence && p.presence.r).length;
    if (hs.lock || n >= (hs.max || 2)) { r.leave().catch(() => {}); throw this.err('full', 'That session is full or already playing.'); }
    this._room = r; this.myId = me.peer; this.hostId = host.peer; this.isHost = false; this.code = code; this.active = true; this._hadHost = true;
    r.presence({ r: 'c', s: this.my || { hello: 1 } }).catch(() => {});
  },
  _roomPeers(list) {
    const seen = new Set(); let hostSeen = this.isHost;
    for (const p of list) {
      if (p.sameTab) continue; const pr = p.presence; if (!pr || !pr.r) continue;
      if (pr.r === 'h') { hostSeen = true; if (!this.isHost) this.hostId = p.peer; }
      seen.add(p.peer);
      const cur = this.peers.get(p.peer); if (pr.s && (!cur || cur.raw !== pr.s)) { this._recv(p.peer, pr.s); const c2 = this.peers.get(p.peer); if (c2) c2.raw = pr.s; }
    }
    for (const id of [...this.peers.keys()]) if (!seen.has(id)) this.peers.delete(id);
    if (!hostSeen && this._hadHost) this._closed('The host left the session.');
  },
  async _quickRoom() {
    const { r: lobby } = await this._openRoom(this.ROOMP + 'quickplay');
    await sleep(1300);
    const waiting = lobby.peers().filter((p) => !p.sameTab && p.presence && typeof p.presence.qp === 'string').sort((a, b) => (a.peer < b.peer ? -1 : 1));
    for (const w of waiting) { try { await this._joinRoom(this.normCode(w.presence.qp)); lobby.leave().catch(() => {}); return { role: 'c' }; } catch (e) { /* try the next one */ } }
    let code = '';
    for (let i = 0; i < 4 && !code; i++) { const c = this.genCode(); try { await this._hostRoom(c, 2); code = c; } catch (e) { if (!e || e.code !== 'taken') { lobby.leave().catch(() => {}); throw e; } } }
    if (!code) { lobby.leave().catch(() => {}); throw this.err('network', 'Could not open a quick-play court.'); }
    this._lobby = lobby; lobby.presence({ qp: code }).catch(() => {});
    return { role: 'h' };
  },
};

/* ---------- 70-game.js ---------- */
/* ============================================================
   Game — players, shooting, dribble moves, defence, camera
   ============================================================ */
const ACTS = ['', 'shoot', 'layup', 'dunk', 'cross', 'behind', 'spin', 'step', 'pump', 'contest', 'steal', 'stripped'];
const SLAM = new V3(HOOP.x, COURT.rimY + 0.14, HOOP.z);
const rad = (d) => (d * Math.PI) / 180;
const _g1 = new V3(), _g2 = new V3(), _g3 = new V3();

class Player {
  constructor(id, ap, control) {
    this.id = id; this.control = control; this.ap = sanitizeAppearance(ap); this.rat = ratingsFor(this.ap); this.rig = new Baller(this.ap);
    this.pos = new V3(0, 0, 9); this.vel = new V3(); this.yaw = Math.PI; this.ball = null;
    this.inp = { mx: 0, mz: 0, sprint: false, shoot: false, cross: false, behind: false, spin: false, step: false, grab: false };
    this.prevShoot = false; this.cool = { move: 0, jump: 0, steal: 0, pickup: 0 }; this.actData = {}; this.shot3 = false; this.shotMove = 0; this.shotD = 0;
    this.a = {
      speed: 0, vf: 0, vs: 0, stride: 0, hasBall: false, hand: 1, mode: 'hold', act: '', t: 0, T: 1, released: false, relT: 0, jumpH: 0.4, def: false, dribPh: 0,
      style: DRIBBLE_STYLES[this.ap.dribble], shot: SHOT_STYLES[this.ap.shot], reach: null, swipe: null, slam: null, time: Math.random() * 10, ballW: new V3(),
    };
    this.net = { x: 0, z: 9, yaw: Math.PI, vx: 0, vz: 0, t: 0, apKey: '', got: false }; this.stat = { m: 0, a: 0 };
    this.reachV = new V3(); this.swipeV = new V3();
  }
  setAp(ap) { this.ap = sanitizeAppearance(ap); this.rat = ratingsFor(this.ap); this.rig.build(this.ap); this.a.style = DRIBBLE_STYLES[this.ap.dribble]; this.a.shot = SHOT_STYLES[this.ap.shot]; }
  place(x, z, yaw) { this.pos.set(x, 0, z); this.vel.set(0, 0, 0); this.yaw = yaw; const a = this.a; a.act = ''; a.t = 0; a.released = false; a.speed = 0; a.swipe = null; a.slam = null; this.actData = {}; this.rig.arm.R.set = this.rig.arm.L.set = false; this.rig.pose.set = false; }
  get airborne() { return this.rig.group.position.y > 0.04; }
}

const Game = {
  scene: null, cam: null, mode: 'boot', sub: '', players: new Map(), me: null, cpu: null, balls: [], rules: null, ai: null,
  time: 0, acc: 0, paused: false, ballSeq: 0, myShot: null, trackBall: null, trail: null, trailN: 0, _blocker: null,
  stats: null, fb: { rel: '', cls: '', res: '', resCls: '', sub: '', t: 0 }, toast: { msg: '', t: 0 }, meter: { on: false, u: 0, c: 1, hw: 0.05, flash: 0, cls: '', x: 0, y: 0 },
  camAng: 0, camPos: new V3(0, 4, 17), camLook: new V3(0, 2, 6), menuCam: { ang: 0.35, dist: 5.2, h: 1.45, ty: 1.1, tx: 0, auto: 0.12, top: 0 }, preview: null, menuAnim: 'hold',

  init(scene, cam) {
    this.scene = scene; this.cam = cam; this.resetStats();
    const N = 46, g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3)); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
    this.trail = new THREE.Line(g, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.85, depthWrite: false })); this.trail.frustumCulled = false; this.trail.visible = false; this.trailMax = N; scene.add(this.trail);
  },
  resetStats() { this.stats = { att: 0, makes: 0, att3: 0, makes3: 0, streak: 0, best: 0, swish: 0, pts: 0 }; },
  myId() { return Net.active ? Net.myId : 'me'; },
  ownsBall(b) { return !Net.active || b.auth === Net.myId; },
  claim(b) { if (Net.active && b.auth !== Net.myId) { b.ver++; b.auth = Net.myId; } },
  hasRack() { return this.mode === 'practice' || (this.mode === 'online' && this.sub === 'shoot'); },
  isRuleAuth() { return !Net.active || Net.isHost; },
  opponentOf(p) { for (const o of this.players.values()) if (o !== p) return o; return null; },
  say(msg, secs) { this.toast.msg = msg; this.toast.t = secs || 2; },
  feedback(rel, cls, sub) { const f = this.fb; f.rel = rel; f.cls = cls; f.sub = sub || ''; f.res = ''; f.resCls = ''; f.t = 2.6; },
  result(res, cls) { const f = this.fb; f.res = res; f.resCls = cls; f.t = 2.4; },

  /* ---------- world management ---------- */
  buildCourt(cfg, teamIdx) {
    const c = cfg || Store.data.court, team = TEAMS[teamIdx == null ? Store.data.ap.team : teamIdx];
    Court.build(this.scene, c, team, App.q);
    Ball.bounds = c.env === 'outdoor' ? { x: 10.3, z0: -2.8, z1: 17.8 } : { x: 9.65, z0: -4.8, z1: 17.95 };
    this.courtKey = JSON.stringify(c) + '|' + team.id;
    Court.showRack(this.hasRack() || this.mode === 'menu' || this.mode === 'boot');
    this.applyBlobs();
  },
  applyBlobs() { const v = !App.q.shadows; for (const p of this.players.values()) p.rig.blob.visible = v; for (const b of this.balls) b.blob.visible = v; },
  addPlayer(id, ap, control) { const p = new Player(id, ap, control); this.players.set(id, p); this.scene.add(p.rig.group); p.rig.blob.visible = !App.q.shadows; return p; },
  removePlayer(id) { const p = this.players.get(id); if (!p) return; if (p.ball) { p.ball.state = 'free'; p.ball.holder = ''; } this.scene.remove(p.rig.group); p.rig.dispose(); this.players.delete(id); },
  newBall(id) { const b = new BallObj(id || this.myId() + '#' + ++this.ballSeq); b.auth = this.myId(); b.addTo(this.scene); b.blob.visible = !App.q.shadows; this.balls.push(b); return b; },
  removeBall(b) { const i = this.balls.indexOf(b); if (i >= 0) this.balls.splice(i, 1); b.removeFrom(this.scene); for (const p of this.players.values()) if (p.ball === b) { p.ball = null; p.a.hasBall = false; } if (this.myShot === b) this.myShot = null; if (this.trackBall === b) this.trackBall = null; },
  giveBall(p, b) {
    this.claim(b); b.state = 'held'; b.holder = p.id; b.vel.set(0, 0, 0); b.spin.set(0, 0, 0); b.clearShot(); b.lastToucher = p.id;
    p.ball = b; const a = p.a; a.hasBall = true; a.mode = 'hold'; a.dribPh = 0;
    p.rig.group.updateWorldMatrix(true, false); p.rig.ballL.copy(b.pos); p.rig.group.worldToLocal(p.rig.ballL); p.rig.ballSet = true; p.rig.lastMode = '';
  },
  clearWorld() {
    for (const id of [...this.players.keys()]) if (this.players.get(id) !== this.me) this.removePlayer(id);
    for (const b of [...this.balls]) this.removeBall(b);
    while (Court.returnToRack()) { /* refill */ }
    this.rules = null; this.ai = null; this.cpu = null; this.camWho = null; this.myShot = null; this.trackBall = null; this.trail.visible = false; this.preview = null;
    this.fb.t = 0; this.toast.t = 0; this.meter.on = false; this.seenSeq = -1; this.seenMsg = -1; this.over = false; this.paused = false;
  },
  spawnMe(id) {
    if (this.me) { this.players.delete(this.me.id); this.me.id = id; this.players.set(id, this.me); this.me.control = 'local'; this.me.ball = null; this.me.a.hasBall = false; return this.me; }
    this.me = this.addPlayer(id, Store.data.ap, 'local'); return this.me;
  },
  rebuildMe() { if (this.me) { this.me.setAp(Store.data.ap); this.me.rig.blob.visible = !App.q.shadows; } },

  enterMenu() {
    this.clearWorld(); this.mode = 'menu'; this.sub = ''; const me = this.spawnMe('me'); me.control = 'pose'; me.place(0, 8.6, 0);
    const b = this.newBall(); this.giveBall(me, b); this.menuAnim = 'hold'; Court.showRack(true); Input.enabled = false;
    if (this.courtKey !== JSON.stringify(Store.data.court) + '|' + Store.data.ap.team) this.buildCourt();
  },
  startPractice() {
    this.clearWorld(); this.mode = 'practice'; this.sub = ''; this.resetStats(); const me = this.spawnMe('me'); me.place(0, 7.6, Math.PI);
    this.giveBall(me, this.newBall()); Court.showRack(true); Input.enabled = true; this.camAng = 0; this.snapCam();
    this.say(Store.data.court.env === 'indoor' ? 'My Baller Gym' : 'Halfcourt Park', 2.2);
  },
  startCpu() {
    this.clearWorld(); this.mode = 'cpu'; this.sub = '1v1'; this.resetStats(); const me = this.spawnMe('me'), S = Store.data;
    let t = (Math.random() * TEAMS.length) | 0; if (t === S.ap.team) t = (t + 1) % TEAMS.length;
    const ap = randomAppearance(t); ap.jersey.style = lum(jerseyColors(S.ap).body) > 0.6 ? 1 : 0;
    this.cpu = this.addPlayer('cpu', ap, 'ai'); this.ai = new AI(this.cpu, S.settings.difficulty);
    const b = this.newBall('g'); b.pos.set(0, BALL_R, 9.6);
    this.rules = new Rules(S.settings.target); this.rules.begin('me', 'cpu', Math.random() < 0.5 ? 'me' : 'cpu');
    Court.showRack(false); Input.enabled = true; this.camAng = 0; this.snapCam();
  },
  startOnline(sub) {
    this.clearWorld(); this.mode = 'online'; this.sub = sub; this.resetStats(); const me = this.spawnMe(Net.myId); me.control = 'local';
    if (sub === '1v1') {
      const b = this.newBall('g'); b.auth = Net.hostId; b.ver = 1; b.pos.set(0, BALL_R, 9.6); b.seen = performance.now();
      this.rules = new Rules(Net.isHost ? Store.data.settings.target : Online.target);
      if (Net.isHost) { const other = [...Net.peers.keys()][0]; this.rules.begin(Net.myId, other, Math.random() < 0.5 ? Net.myId : other); }
      me.place(Net.isHost ? -1.2 : 1.2, 9.2, Math.PI); Court.showRack(false);
    } else { me.place(rand(-3.5, 3.5), rand(7, 9.5), Math.PI); this.giveBall(me, this.newBall()); Court.showRack(true); this.say('Shootaround', 2.2); }
    Input.enabled = true; this.snapCam();
  },
  endToMenu() { if (Net.active) Net.leave(); Online.reset(); this.enterMenu(); },
  /* everyone resets for the check ball; the new offence takes the rock at the top of the key */
  applyCheck(s) {
    const b = this.balls[0];
    for (const p of this.players.values()) {
      if (p.control === 'remote') continue; const off = p.id === s.off;
      if (p.ball && !off) { p.ball.state = 'free'; p.ball.holder = ''; p.ball.vel.set(0, 0, 0); p.ball = null; p.a.hasBall = false; }
      p.place(0, off ? 9.9 : 7.5, Math.PI);
      if (off && b) { b.pos.set(p.pos.x, 1.1, p.pos.z - 0.25); this.giveBall(p, b); }
    }
    if (b && b.state === 'free' && this.ownsBall(b)) { b.pos.set(0, BALL_R, 9.65); b.vel.set(0, 0, 0); b.clearShot(); }
    const o = this.players.get(s.off); this.say(o === this.me ? 'YOUR BALL' : (o ? o.ap.name : 'OPPONENT') + ' BALL', 1.6);
    this.meter.on = false; if (this.me) this.snapCamSoft = 0.4;
  },
  watchRules() {
    const s = this.rules.s;
    if (s.seq !== this.seenSeq) { this.seenSeq = s.seq; if (s.phase === 'check') this.applyCheck(s); }
    if (s.mseq !== this.seenMsg) { const first = this.seenMsg < 0; this.seenMsg = s.mseq; if (s.msg && !first) { this.say(s.msg, 2.3); Sfx.whistle(); } }
    if (s.phase === 'over' && !this.over) {
      this.over = true; Sfx.buzzer(); const won = s.win === this.me.id, S = Store.data.stats; if (won) S.wins++; else S.losses++; Store.save(); UI.showEnd(won);
    } else if (s.phase !== 'over' && this.over) { this.over = false; this.resetStats(); for (const p of this.players.values()) p.stat = { m: 0, a: 0 }; UI.hideEnd(); }
  },

  /* ---------- per-frame ---------- */
  update(dt) {
    this.time += dt;
    if (this.fb.t > 0) this.fb.t -= dt; if (this.toast.t > 0) this.toast.t -= dt; if (this.meter.flash > 0) this.meter.flash -= dt;
    if (this.mode === 'menu' || this.mode === 'boot') { this.updateMenu(dt); return; }
    if (this.paused && !Net.active) return;
    const me = this.me, inp = Input.frame();
    if (inp.pause) UI.togglePause();
    // camera-relative stick -> world move vector
    _g1.subVectors(this.camLook, this.camPos); _g1.y = 0; if (_g1.lengthSq() < 1e-6) _g1.set(0, 0, -1); _g1.normalize();
    const block = this.paused || UI.blocking();
    me.inp.mx = block ? 0 : -_g1.z * inp.mx + _g1.x * inp.my; me.inp.mz = block ? 0 : _g1.x * inp.mx + _g1.z * inp.my;
    me.inp.sprint = inp.sprint; me.inp.shoot = !block && inp.shoot;
    for (const k of ['cross', 'behind', 'spin', 'step', 'grab']) me.inp[k] = !block && inp[k];
    if (Input.mode === 'mobile' && me.inp.cross && inp.my < -0.4) { me.inp.cross = false; me.inp.behind = true; } // stick pulled back: go behind the back
    if (this.ai) this.ai.update(dt, this);
    if (Net.active) Online.pre(dt);
    for (const p of this.players.values()) { if (p.control === 'remote') this.updateRemote(p, dt); else this.updateLocal(p, dt); }
    this.collidePlayers();
    for (const p of this.players.values()) this.pose(p, dt);
    this.updateBalls(dt);
    if (this.rules) { if (this.isRuleAuth()) this.rules.update(dt, this); this.watchRules(); }
    if (Net.active) Online.post(dt);
    Court.update(dt, this.balls);
    this.updateCamera(dt); this.updateTrail(); this.updateMeter();
    if (this.myShot) { const b = this.myShot; if (b.scored || this.balls.indexOf(b) < 0) this.myShot = null; else if (!b.live) { this.myMiss(b); this.myShot = null; } }
  },

  isFrozen(p) { return p.control === 'pose' || (this.rules && this.rules.s.phase !== 'live'); },

  updateLocal(p, dt) {
    const a = p.a, inp = p.inp; a.time += dt;
    for (const k in p.cool) if (p.cool[k] > 0) p.cool[k] -= dt;
    const frozen = this.isFrozen(p);
    let hx = HOOP.x - p.pos.x, hz = HOOP.z - p.pos.z; const dh = Math.hypot(hx, hz) || 0.001; hx /= dh; hz /= dh;
    const foe = this.rules ? this.opponentOf(p) : null, foeD = foe ? Math.hypot(foe.pos.x - p.pos.x, foe.pos.z - p.pos.z) : 99;
    a.def = !!(foe && foe.ball && !p.ball && foeD < 7);
    let mx = frozen ? 0 : inp.mx, mz = frozen ? 0 : inp.mz, ml = Math.hypot(mx, mz); if (ml > 1) { mx /= ml; mz /= ml; ml = 1; }
    const press = inp.shoot && !p.prevShoot; p.prevShoot = inp.shoot;
    const topSp = (2.9 + (p.rat.spd / 100) * 2.75) * (p.ball ? 0.93 : 1);
    let maxSp = topSp * (inp.sprint ? 1 : 0.62) * (a.def ? 0.95 : 1), accel = 26, steer = true, yawT = p.yaw, yawRate = 11;
    const hoopYaw = Math.atan2(hx, hz), slow = (k) => { const f = Math.exp(-k * dt); p.vel.x *= f; p.vel.z *= f; };

    if (a.act) {
      a.t += dt; if (a.released) a.relT += dt;
      const act = a.act, tj = Math.sqrt((2 * a.jumpH) / GRAV);
      if (act === 'shoot') {
        steer = false; slow(7); yawT = hoopYaw; yawRate = 16;
        if (!a.released) {
          if (p.control === 'pose') { if (a.t >= a.T) this.releaseShot(p, 0); }
          else if (!inp.shoot && a.t < a.T * 0.3) { a.act = 'pump'; a.t = 0; a.T = 0.34; }
          else if (!inp.shoot || a.t >= a.T * 1.25) this.releaseShot(p);
        } else if (a.relT > 0.45 && a.t > a.T + tj + 0.1) this.endAct(p);
      } else if (act === 'pump') { steer = false; slow(7); yawT = hoopYaw; if (a.t >= a.T) this.endAct(p); }
      else if (act === 'layup' || act === 'dunk') {
        steer = false; yawT = hoopYaw; yawRate = 14; const d = p.actData;
        if (a.t <= a.T) { const u = a.t / a.T, k = u * (1.7 - 0.7 * u); p.vel.x = (lerp(d.sx, d.ex, k) - p.pos.x) / dt; p.vel.z = (lerp(d.sz, d.ez, k) - p.pos.z) / dt; } else slow(5);
        if (!a.released) { if (act === 'dunk') { if (a.t >= a.T) this.slam(p); } else if ((!inp.shoot && a.t > a.T * 0.5) || a.t >= a.T) this.releaseShot(p); }
        else if (a.t > a.T + tj + 0.14) this.endAct(p);
      } else if (act === 'contest') { steer = false; slow(2.5); if (a.t > 0.07 + 2 * tj + 0.16) this.endAct(p); }
      else if (act === 'steal') { maxSp *= 0.4; if (!p.actData.done && a.t >= 0.12) { p.actData.done = true; this.resolveSteal(p); } if (a.t >= 0.36) this.endAct(p); }
      else if (act === 'stripped') { steer = false; slow(6); if (a.t >= 0.45) this.endAct(p); }
      else if (act === 'cross' || act === 'behind') {
        maxSp = topSp * 1.04; accel = 34;
        if (!p.actData.b && a.t >= a.T * 0.5) { p.actData.b = true; this.bounceSfx(p, 0.5); }
        if (a.t >= a.T) { a.hand = -a.hand; a.dribPh = 0; this.endAct(p); }
      } else if (act === 'spin') { maxSp = topSp; accel = 30; p.yaw += ((TAU * p.actData.dir) / a.T) * dt; if (a.t >= a.T) { a.hand = -a.hand; this.endAct(p); } }
      else if (act === 'step') { steer = false; const k = Math.max(0, 1 - a.t / a.T); p.vel.x = p.actData.dx * 6.2 * k; p.vel.z = p.actData.dz * 6.2 * k; yawT = hoopYaw; if (a.t >= a.T) this.endAct(p); }
    } else if (!frozen) {
      if (p.ball) {
        if (press) this.beginShot(p, hx, hz, dh);
        else if (p.cool.move <= 0 && (inp.cross || inp.behind || inp.spin || inp.step)) this.beginMove(p, inp.cross ? 'cross' : inp.behind ? 'behind' : inp.spin ? 'spin' : 'step', mx, mz, ml, hx, hz);
      } else if (press && p.cool.jump <= 0) this.beginContest(p);
      else if (inp.grab) this.tryGrab(p, foe);
    }

    if (steer) {
      const dvx = mx * maxSp - p.vel.x, dvz = mz * maxSp - p.vel.z, dl = Math.hypot(dvx, dvz), stp = Math.min(dl, accel * dt);
      if (dl > 1e-5) { p.vel.x += (dvx / dl) * stp; p.vel.z += (dvz / dl) * stp; }
      if (p === this.me && ml > 0.5 && a.speed > 3.3 && p.vel.x * mx + p.vel.z * mz < a.speed * 0.25) Sfx.squeak();
      if (!a.act && p.control !== 'pose') {
        const mvYaw = a.speed > 0.5 ? Math.atan2(p.vel.x, p.vel.z) : p.yaw;
        if (p.ball) yawT = inp.sprint && ml > 0.2 ? mvYaw : hoopYaw;
        else if (a.def) yawT = inp.sprint && ml > 0.2 && foeD > 2.6 ? mvYaw : Math.atan2(foe.pos.x - p.pos.x, foe.pos.z - p.pos.z);
        else if (a.speed > 0.5) yawT = mvYaw;
        else if (this.rules && !frozen) { const gb = this.balls[0]; if (gb) yawT = Math.atan2(gb.pos.x - p.pos.x, gb.pos.z - p.pos.z); }
        if (frozen && this.rules && p.control !== 'pose') yawT = p.ball || !foe ? hoopYaw : Math.atan2(foe.pos.x - p.pos.x, foe.pos.z - p.pos.z);
      }
    }
    if (a.act !== 'spin') p.yaw = dampAngle(p.yaw, yawT, yawRate, dt);
    p.pos.x += p.vel.x * dt; p.pos.z += p.vel.z * dt; this.bound(p);
    a.speed = Math.hypot(p.vel.x, p.vel.z); const sy = Math.sin(p.yaw), cy = Math.cos(p.yaw);
    a.vf = p.vel.x * sy + p.vel.z * cy; a.vs = p.vel.x * cy - p.vel.z * sy;
    if (a.speed > 0.25) a.stride += dt * TAU * (0.85 + 0.15 * a.speed);
    if (p.ball) {
      if (a.mode === 'hold' && !a.act && ml > 0.15) { a.mode = 'dribble'; a.dribPh = 0; }
      if (a.mode === 'dribble' && (!a.act || a.act === 'spin' || a.act === 'step')) {
        const prev = a.dribPh; a.dribPh += dt / (a.style.T * (1 - 0.22 * clamp(a.speed / 5.5, 0, 1)));
        if (prev < 0.5 && a.dribPh >= 0.5) this.bounceSfx(p, 0.42); if (a.dribPh >= 1) a.dribPh -= 1;
      }
    }
    a.reach = null;
    if (!p.ball && !frozen) {
      if (!a.act || a.act === 'contest') for (const b of this.balls) {
        if (b.state !== 'free' || b.pos.y < 1.5) continue; const d = Math.hypot(b.pos.x - p.pos.x, b.pos.z - p.pos.z);
        if (d < 1.6 && (!b.live || b.touchedRim || b.touchedBoard)) { a.reach = p.reachV.copy(b.pos); break; }
      }
      this.pickups(p);
    }
  },

  bound(p) {
    const game = !!this.rules, bx = game ? COURT.HW - 0.2 : Ball.bounds.x - 0.45, z0 = game ? 0.3 : Ball.bounds.z0 + 0.5, z1 = game ? COURT.L - 0.2 : Ball.bounds.z1 - 0.9;
    if (p.pos.x < -bx) { p.pos.x = -bx; if (p.vel.x < 0) p.vel.x = 0; } if (p.pos.x > bx) { p.pos.x = bx; if (p.vel.x > 0) p.vel.x = 0; }
    if (p.pos.z < z0) { p.pos.z = z0; if (p.vel.z < 0) p.vel.z = 0; } if (p.pos.z > z1) { p.pos.z = z1; if (p.vel.z > 0) p.vel.z = 0; }
    for (const k of Court.blockers) {
      if (k.rack && !(Court.rackGroup && Court.rackGroup.visible)) continue;
      if (p.pos.x <= k.x0 || p.pos.x >= k.x1 || p.pos.z <= k.z0 || p.pos.z >= k.z1) continue;
      const l = p.pos.x - k.x0, r = k.x1 - p.pos.x, n = p.pos.z - k.z0, f = k.z1 - p.pos.z, m = Math.min(l, r, n, f);
      if (m === l) p.pos.x = k.x0; else if (m === r) p.pos.x = k.x1; else if (m === n) p.pos.z = k.z0; else p.pos.z = k.z1;
    }
  },
  collidePlayers() {
    const ps = [...this.players.values()];
    for (let i = 0; i < ps.length; i++) for (let j = i + 1; j < ps.length; j++) {
      const a = ps[i], b = ps[j], dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z, d = Math.hypot(dx, dz), min = 0.7;
      if (d >= min || d < 1e-5) continue; const nx = dx / d, nz = dz / d, pen = min - d;
      const wa = a.control === 'remote' ? 0 : b.control === 'remote' ? 1 : 0.5, wb = b.control === 'remote' ? 0 : a.control === 'remote' ? 1 : 0.5;
      a.pos.x -= nx * pen * wa; a.pos.z -= nz * pen * wa; b.pos.x += nx * pen * wb; b.pos.z += nz * pen * wb;
      const va = a.vel.x * nx + a.vel.z * nz, vb = b.vel.x * nx + b.vel.z * nz;
      if (va > 0 && wa) { a.vel.x -= nx * va * 0.8; a.vel.z -= nz * va * 0.8; } if (vb < 0 && wb) { b.vel.x -= nx * vb * 0.8; b.vel.z -= nz * vb * 0.8; }
    }
  },
  pose(p, dt) {
    const g = p.rig.group; g.position.x = p.pos.x; g.position.z = p.pos.z; g.rotation.y = p.yaw;
    p.rig.animate(p.a, Math.max(dt, 1e-4));
    if (p.ball) { const b = p.ball; b.vel.subVectors(p.a.ballW, b.pos).multiplyScalar(1 / Math.max(dt, 1e-3)); b.pos.copy(p.a.ballW); b.spin.set(b.vel.z * 3, 0, -b.vel.x * 3 - b.vel.y * 4); }
  },
  bounceSfx(p, s) { const d = this.me ? Math.hypot(p.pos.x - this.me.pos.x, p.pos.z - this.me.pos.z) : 0; Sfx.bounce(s / (1 + d * 0.12), Court.outdoor); },
  endAct(p) { const a = p.a; a.act = ''; a.t = 0; a.released = false; a.relT = 0; a.swipe = null; a.slam = null; p.actData = {}; },

  /* ---------- offence ---------- */
  beginShot(p, hx, hz, dh) {
    const a = p.a, sp = a.speed, vdot = sp > 0.3 ? (p.vel.x * hx + p.vel.z * hz) / sp : 0, front = p.pos.z > COURT.boardZ + 0.3;
    const drive = p.control !== 'pose' && front && dh > 0.45 && ((dh < 4.3 && sp > 2.4 && vdot > 0.5) || dh < 1.9);
    a.t = 0; a.released = false; a.relT = 0; a.mode = 'dribble'; p.shotMove = clamp(sp / 5.5, 0, 1); p.shot3 = isThree(p.pos.x, p.pos.z); p.shotD = dh;
    if (drive) {
      const need = COURT.rimY + 0.05 - p.rig.dims.reach, vert = 0.6 + ((p.rat.dnk - 50) / 100) * 0.6, contest = this.contestOn(p);
      const canDunk = p.rat.dnk >= 60 && need <= vert && dh > 0.9 && (sp > 2.8 || dh < 2.3) && contest < 0.85;
      p.actData = { sx: p.pos.x, sz: p.pos.z };
      if (canDunk && Math.random() < 0.4 + (p.rat.dnk - 60) / 50) {
        a.act = 'dunk'; a.jumpH = Math.max(need + 0.1, 0.55); a.T = Math.max(0.6, Math.sqrt((2 * a.jumpH) / GRAV) + 0.24); a.slam = SLAM;
        p.actData.ex = HOOP.x - hx * 0.4; p.actData.ez = Math.max(HOOP.z - hz * 0.4, COURT.boardZ + 0.42);
      } else {
        a.act = 'layup'; a.jumpH = 0.4 + ((p.rat.fin - 60) / 100) * 0.3; a.T = 0.6;
        p.actData.ex = HOOP.x - hx * 0.95; p.actData.ez = Math.max(HOOP.z - hz * 0.95, COURT.boardZ + 0.5);
      }
      p.shot3 = false;
    } else { a.act = 'shoot'; a.T = a.shot.T; a.jumpH = a.shot.jump; }
    if (p === this.me && p.control !== 'pose') { this.meter.on = true; this.meter.flash = 0; this.meter.cls = ''; const lay = a.act === 'layup', win = this.shotWindow(p, lay).win; this.meter.u = 0; this.meter.c = lay ? 0.9 : 1; this.meter.hw = (lay ? 0.6 : 0.45) * win; if (a.act === 'dunk') this.meter.on = false; }
  },
  shotWindow(p, layup) {
    const three = p.shot3 && !layup, rt = layup ? p.rat.fin : three ? p.rat.thr : p.shotD > 3.4 ? p.rat.mid : (p.rat.mid + p.rat.fin) / 2;
    const skill = clamp((rt - 35) / 64, 0, 1), contest = this.contestOn(p), deep = Math.max(0, p.shotD - 8.4);
    let win = layup ? (0.42 + 0.3 * skill) * (1 - 0.55 * contest) : (0.07 + 0.1 * skill) * (1 - 0.6 * contest) * (1 - 0.4 * p.shotMove) * (1 - clamp(deep * 0.22, 0, 0.7));
    if (p.pos.z < COURT.boardZ) win = 0;
    return { win, skill, contest, three };
  },
  contestOn(p) {
    let best = 0; this._blocker = null;
    let hx = HOOP.x - p.pos.x, hz = HOOP.z - p.pos.z; const dh = Math.hypot(hx, hz) || 1; hx /= dh; hz /= dh;
    for (const o of this.players.values()) {
      if (o === p) continue; const dx = o.pos.x - p.pos.x, dz = o.pos.z - p.pos.z, d = Math.hypot(dx, dz); if (d > 2.6) continue;
      const base = clamp(1 - (d - 0.7) / 1.9, 0, 1), front = d < 0.01 || (dx * hx + dz * hz) / d > 0.15 ? 1 : 0.45, up = o.a.act === 'contest' && o.airborne;
      const c = base * front * (up ? 1 : o.a.def ? 0.6 : 0.45) * (0.8 + (o.rat.blk / 100) * 0.4);
      if (c > best) best = c; if (up && d < 1.7) this._blocker = o;
    }
    return clamp(best, 0, 1);
  },
  releaseShot(p, forcedE) {
    const a = p.a, b = p.ball; if (!b) { this.endAct(p); return; }
    const layup = a.act === 'layup', o = a.ballW, d = Math.hypot(HOOP.x - o.x, HOOP.z - o.z);
    const e = forcedE != null ? forcedE : layup ? clamp((a.t / a.T - 0.9) / 0.6, -1, 1) : clamp((a.t / a.T - 1) / 0.45, -1, 1);
    const w = this.shotWindow(p, layup), ae = Math.abs(e), perfect = ae <= w.win, over = ae - w.win; let se, ye;
    if (perfect) { const tough = Math.max(0, w.contest - 0.5) * 2; se = gauss() * (0.0012 + 0.006 * tough); ye = gauss() * (0.0012 + 0.006 * tough); } // a hand in your face can still bother a well-timed shot
    else {
      // early leaves it short, late sends it long; the further outside the window, the faster it falls apart
      const sloppy = (1 - w.skill) * 0.8 + w.contest * 1.2 + p.shotMove * 0.5;
      if (layup) { se = Math.sign(e) * over * 0.25 + gauss() * (0.015 + 0.09 * w.contest); ye = gauss() * (0.02 + 0.1 * w.contest); }
      else { se = Math.sign(e) * (over * 0.03 + over * over * 0.45) + gauss() * (0.0025 + 0.006 * sloppy); ye = gauss() * (0.004 + 0.022 * over + 0.008 * sloppy); }
    }
    const ang = layup ? rad(66 + clamp((1.4 - d) * 10, -6, 8)) : rad(SHOT_ARCS[p.ap.arc].deg + clamp((4.6 - d) * 3.6, 0, 15));
    b.clearShot(); solveShot(o, HOOP, ang, b.vel);
    const c = Math.cos(ye), s = Math.sin(ye), vx = b.vel.x * c + b.vel.z * s, vz = -b.vel.x * s + b.vel.z * c; b.vel.set(vx * (1 + se), b.vel.y * (1 + se), vz * (1 + se));
    b.state = 'free'; b.holder = ''; b.pos.copy(o); b.prevY = o.y; b.shooter = p.id; b.shotVal = w.three ? 3 : 2; b.shotT = 0; b.live = true; b.lastToucher = p.id; b.freeT = 0;
    const hl = Math.hypot(b.vel.x, b.vel.z) || 1; b.spin.set((-b.vel.z / hl) * 13, 0, (b.vel.x / hl) * 13);
    p.ball = null; a.hasBall = false; a.released = true; a.relT = 0; p.cool.pickup = 0.45;
    let blocked = false; const bl = this._blocker;
    if (bl) { bl.rig.handWorld(bl.a.hand > 0 ? 'R' : 'L', _g2); if (_g2.distanceTo(o) < 0.55 && Math.random() < 0.18 + (bl.rat.blk / 100) * 0.55) blocked = true; }
    if (blocked) {
      const hx = (HOOP.x - o.x) / (d || 1), hz = (HOOP.z - o.z) / (d || 1); b.vel.set(-hx * rand(1.5, 3.2) + rand(-1.6, 1.6), rand(0.4, 2.4), -hz * rand(1.5, 3.2) + rand(-1.6, 1.6));
      b.live = false; b.blocked = true; b.lastToucher = bl.id; Sfx.board(0.6);
      if (bl === this.me) this.feedback('BLOCKED IT!', 'good'); else if (p === this.me) this.feedback('BLOCKED', 'bad');
    }
    if (p.control !== 'pose') p.stat.a++;
    if (p === this.me && p.control !== 'pose') {
      const st = this.stats; st.att++; if (w.three) st.att3++; Store.data.stats.attempts++;
      this.meter.flash = 0.9; this.meter.cls = perfect ? 'good' : over < 0.12 ? 'ok' : 'bad';
      if (!blocked) {
        const lbl = perfect ? 'PERFECT RELEASE' : (over < 0.12 ? 'SLIGHTLY ' : over > 0.4 ? 'VERY ' : '') + (e < 0 ? 'EARLY' : 'LATE');
        this.feedback(lbl, perfect ? 'good' : over < 0.12 ? 'ok' : 'bad', (w.contest > 0.6 ? 'Smothered' : w.contest > 0.28 ? 'Contested' : 'Open') + ' · ' + Math.round(toFeet(p.shotD)) + ' ft' + (layup ? ' layup' : w.three ? ' three' : ''));
        this.myShot = b;
      }
    }
    if (p === this.me && !blocked) { this.trackBall = b; this.trailN = 0; }
  },
  slam(p) {
    const a = p.a, b = p.ball; if (!b) return; const contest = this.contestOn(p), bl = this._blocker;
    const fail = Math.random() < contest * 0.45 * (bl ? bl.rat.blk / 100 + 0.3 : 0.5);
    b.clearShot(); b.state = 'free'; b.holder = ''; b.shooter = p.id; b.shotVal = 2; b.shotT = 0; b.live = true; b.dunk = true; b.lastToucher = p.id; b.freeT = 0; b.spin.set(0, 0, 0);
    if (!fail) { b.pos.copy(SLAM); b.prevY = SLAM.y; b.vel.set(0, -6.5, 0); } else { b.pos.set(SLAM.x, SLAM.y + 0.06, SLAM.z + 0.19); b.prevY = b.pos.y; b.vel.set(rand(-1, 1), 2.4, 2.8); b.blocked = !!bl; }
    Court.kickRim(fail ? 1.4 : 2.8); Sfx.rim(0.9); Sfx.board(0.45);
    p.ball = null; a.hasBall = false; a.released = true; a.relT = 0; p.cool.pickup = 0.6; p.stat.a++;
    if (p === this.me) { this.stats.att++; Store.data.stats.attempts++; this.feedback(fail ? 'REJECTED AT THE RIM' : 'SLAM DUNK', fail ? 'bad' : 'good'); this.myShot = b; this.meter.on = false; }
  },
  beginMove(p, type, mx, mz, ml, hx, hz) {
    const a = p.a; if (a.mode === 'hold') { a.mode = 'dribble'; a.dribPh = 0; }
    a.act = type; a.t = 0; p.actData = {}; p.cool.move = type === 'spin' ? 0.85 : 0.6;
    const rx = Math.cos(p.yaw), rz = -Math.sin(p.yaw);
    if (type === 'cross' || type === 'behind') { a.T = type === 'cross' ? 0.34 : 0.42; p.vel.x += rx * a.hand * 2.7; p.vel.z += rz * a.hand * 2.7; }
    else if (type === 'spin') { a.T = 0.5; p.actData.dir = a.hand > 0 ? 1 : -1; if (ml > 0.1) { p.vel.x += mx * 1.8; p.vel.z += mz * 1.8; } }
    else { a.T = 0.38; p.actData.dx = -hx; p.actData.dz = -hz; }
    if (p === this.me) Sfx.squeak();
  },

  /* ---------- defence / loose balls ---------- */
  beginContest(p) { const a = p.a; a.act = 'contest'; a.t = 0; a.jumpH = 0.42 + ((p.rat.blk - 40) / 100) * 0.4; p.cool.jump = 0.95; },
  nearRack(p) { return this.hasRack() && Math.abs(p.pos.x - Court.rackPos.x) < 1.6 && Math.abs(p.pos.z - Court.rackPos.z) < 1.9; },
  tryGrab(p, foe) {
    if (this.nearRack(p)) {
      if (!p.ball) {
        const mine = this.balls.filter((b) => b.state === 'free' && this.ownsBall(b)), cap = Net.active ? 4 : 9;
        if (mine.length >= cap) { mine.sort((x, y) => y.freeT - x.freeT); this.removeBall(mine[0]); Court.returnToRack(); }
        if (!Court.takeFromRack()) { while (Court.returnToRack()) { /* restock */ } Court.takeFromRack(); }
        const b = this.newBall(); b.pos.copy(Court.rackPos); b.pos.y = 1.0; this.giveBall(p, b); Sfx.click();
      }
    } else if (foe && foe.ball && p.cool.steal <= 0 && !p.ball) { const a = p.a; a.act = 'steal'; a.t = 0; p.actData = { done: false }; a.swipe = p.swipeV.copy(foe.ball.pos); p.cool.steal = 1.25; }
  },
  resolveSteal(p) {
    const foe = this.opponentOf(p); if (!foe || !foe.ball) return; const b = foe.ball, d = Math.hypot(b.pos.x - p.pos.x, b.pos.z - p.pos.z); if (d > 1.4) return;
    let ch = 0.14 + (p.rat.stl - foe.rat.hdl) * 0.004; const fa = foe.a.act;
    if (fa === 'cross' || fa === 'behind') ch += 0.2; else if (fa === 'spin') ch += 0.1; else if (fa === 'shoot' || fa === 'layup') ch += 0.08;
    if (foe.a.mode === 'hold' && !fa) ch -= 0.06; if (d < 0.85) ch += 0.08; if (p.control === 'ai' && this.ai) ch *= this.ai.d.stl * 0.8;
    if (Math.random() > clamp(ch, 0.04, 0.6)) return;
    this.claim(b); b.state = 'free'; b.holder = ''; b.clearShot(); b.lastToucher = p.id; b.freeT = 0;
    const dx = (p.pos.x - foe.pos.x) / (d || 1), dz = (p.pos.z - foe.pos.z) / (d || 1); b.vel.set(dx * 2 + rand(-1.2, 1.2), 1.7, dz * 2 + rand(-1.2, 1.2)); b.spin.set(0, 0, 0);
    this.strip(foe); Sfx.bounce(0.5);
    if (p === this.me) this.feedback('STEAL!', 'good'); else if (foe === this.me) this.feedback('STRIPPED', 'bad');
  },
  strip(p) { p.ball = null; const a = p.a; a.hasBall = false; if (p.control !== 'remote') { a.act = 'stripped'; a.t = 0; a.released = false; p.cool.pickup = 0.7; if (p === this.me) this.meter.on = false; } },
  pickups(p) {
    if (p.cool.pickup > 0) return; const a = p.a; if (a.act && a.act !== 'contest') return;
    const reach = p.rig.dims.reach + p.rig.group.position.y + 0.12;
    for (const b of this.balls) {
      if (b.state !== 'free' || b.pos.y > reach) continue;
      const d = Math.hypot(b.pos.x - p.pos.x, b.pos.z - p.pos.z); if (d > (b.pos.y > 1.6 ? 0.62 : 0.8)) continue;
      if (b.passedTop && b.pos.y > COURT.rimY - 0.5) continue; // it is in the net
      if (b.live && !b.touchedRim && !b.touchedBoard && !b.touchedFloor && !(b.pos.y < COURT.rimY - 0.45 && b.vel.y < 0 && b.shotT > 0.5)) continue; // can't catch a shot on its way up
      if (this.rules && this.rules.s.phase !== 'live') continue;
      this.giveBall(p, b); if (p === this.me) Sfx.click(); return;
    }
  },

  /* ---------- remote players (state comes from the network) ---------- */
  updateRemote(p, dt) {
    const a = p.a, n = p.net; a.time += dt; n.t += dt;
    const tx = n.x + n.vx * Math.min(n.t, 0.25), tz = n.z + n.vz * Math.min(n.t, 0.25), k = 1 - Math.exp(-14 * dt);
    if (!n.got || Math.hypot(tx - p.pos.x, tz - p.pos.z) > 3) { p.pos.x = tx; p.pos.z = tz; n.got = true; } else { p.pos.x += (tx - p.pos.x) * k; p.pos.z += (tz - p.pos.z) * k; }
    p.vel.x = n.vx; p.vel.z = n.vz; p.yaw = dampAngle(p.yaw, n.yaw, 16, dt);
    a.speed = Math.hypot(n.vx, n.vz); const sy = Math.sin(p.yaw), cy = Math.cos(p.yaw); a.vf = n.vx * sy + n.vz * cy; a.vs = n.vx * cy - n.vz * sy;
    if (a.speed > 0.25) a.stride += dt * TAU * (0.85 + 0.15 * a.speed);
    if (a.act) { a.t += dt; if (a.released) a.relT += dt; }
    if (a.mode === 'dribble') { const prev = a.dribPh; a.dribPh += dt / (a.style.T * (1 - 0.22 * clamp(a.speed / 5.5, 0, 1))); if (prev < 0.5 && a.dribPh >= 0.5 && a.hasBall && !a.act) this.bounceSfx(p, 0.42); if (a.dribPh >= 1) a.dribPh -= 1; }
    let held = null; for (const b of this.balls) if (b.state === 'held' && b.holder === p.id) { held = b; break; }
    p.ball = held; a.hasBall = !!held; a.slam = a.act === 'dunk' ? SLAM : null; a.reach = null;
    if (a.act === 'steal') { const f = this.opponentOf(p); a.swipe = f && f.ball ? p.swipeV.copy(f.ball.pos) : a.swipe; } else a.swipe = null;
  },

  /* ---------- balls ---------- */
  fx(type, s, b) {
    const G = Game, d = G.me ? Math.hypot(b.pos.x - G.me.pos.x, b.pos.z - G.me.pos.z) : 0, att = 1 / (1 + d * 0.07);
    if (type === 'floor') Sfx.bounce(clamp(s / 6, 0, 1) * att, Court.outdoor);
    else if (type === 'rim') { Sfx.rim(clamp(s / 5, 0, 1) * att); Court.kickRim(clamp(s * 0.1, 0, 0.8)); }
    else if (type === 'board') Sfx.board(clamp(s / 6, 0, 1) * att);
    else if (type === 'thud') Sfx.bounce(clamp(s / 8, 0, 0.6) * att, true);
    else if (type === 'score') G.onScore(b);
  },
  updateBalls(dt) {
    const H = 1 / 240; this.acc = Math.min(this.acc + dt, 0.1); let steps = 0;
    while (this.acc >= H) {
      this.acc -= H; steps++;
      for (const b of this.balls) if (b.state === 'free') stepBall(b, H, Court.colliders, this.fx);
      if (this.balls.length > 1) ballPairs(this.balls);
    }
    for (const b of this.balls) {
      b.age += dt; if (b.state === 'free') { b.freeT += dt; b.shotT += dt; if (b.live && this.ownsBall(b) && b.touchedFloor && !b.passedTop) b.live = false; }
      b.syncMesh(b.state === 'free' ? steps * H : dt);
    }
  },
  onScore(b) {
    const swish = !b.touchedRim && !b.touchedBoard; Sfx.swish(Court.cfg && Court.cfg.net === 'chain', swish); Online.lastSwish = performance.now();
    if (!this.ownsBall(b) || !b.live) return; b.live = false;
    const sh = this.players.get(b.shooter); if (sh) sh.stat.m++;
    if (sh === this.me) this.myMade(b, swish);
    if (this.rules) { if (this.isRuleAuth()) this.rules.made(b.shooter, b.shotVal, this); else Online.emit(['made', b.shooter, b.shotVal, swish ? 1 : 0, b.dunk ? 1 : 0]); }
    else if (Net.active) Online.emit(['made', b.shooter, b.shotVal, swish ? 1 : 0, b.dunk ? 1 : 0]);
  },
  myMade(b, swish) {
    const st = this.stats, S = Store.data.stats; st.makes++; st.streak++; st.best = Math.max(st.best, st.streak); st.pts += b.shotVal; if (b.shotVal === 3) st.makes3++; if (swish) { st.swish++; S.swishes++; }
    S.makes++; S.best = Math.max(S.best, st.streak); Store.save();
    this.result(b.dunk ? 'THROWN DOWN  +2' : (swish ? 'SWISH' : b.touchedBoard && !b.touchedRim ? 'OFF THE GLASS' : b.touchedBoard ? 'BANK AND IN' : 'RATTLED IN') + '  +' + b.shotVal, 'good');
    if (st.streak >= 3 && !this.rules) this.say(st.streak + ' IN A ROW', 1.6);
  },
  myMiss(b) {
    this.stats.streak = 0; if (b.blocked) return;
    this.result(!b.touchedRim && !b.touchedBoard ? 'AIRBALL' : b.touchedRim ? 'RIMMED OUT' : 'OFF THE BOARD', 'bad');
  },
  updateTrail() {
    const b = this.trackBall, tr = this.trail;
    if (!b || !Store.data.settings.trail) { tr.visible = false; return; }
    if (!b.live && b.freeT > 0.2 && (b.touchedFloor || b.state !== 'free')) { this.trackBall = null; tr.visible = false; return; }
    const pos = tr.geometry.attributes.position, col = tr.geometry.attributes.color, N = this.trailMax;
    if (this.trailN === 0) for (let i = 0; i < N; i++) pos.setXYZ(i, b.pos.x, b.pos.y, b.pos.z);
    this.trailN++;
    for (let i = N - 1; i > 0; i--) pos.setXYZ(i, pos.getX(i - 1), pos.getY(i - 1), pos.getZ(i - 1));
    pos.setXYZ(0, b.pos.x, b.pos.y, b.pos.z);
    for (let i = 0; i < N; i++) { const k = 1 - i / N; col.setXYZ(i, 1 * k, 0.72 * k, 0.25 * k); }
    pos.needsUpdate = true; col.needsUpdate = true; tr.visible = true;
  },
  updateMeter() {
    const m = this.meter, me = this.me, a = me.a;
    if (m.on) {
      if ((a.act === 'shoot' || a.act === 'layup') && !a.released) m.u = a.t / a.T; else if (m.flash <= 0) m.on = false;
      if (a.act === 'dunk' || a.act === 'pump') m.on = false;
    }
    if (!m.on && m.flash <= 0) return;
    _g1.set(0, me.rig.dims.H * 0.8 + me.rig.group.position.y, 0); _g2.subVectors(this.camLook, this.camPos); _g2.y = 0; _g2.normalize();
    _g1.x = me.pos.x - _g2.z * 0.62 * a.hand; _g1.z = me.pos.z + _g2.x * 0.62 * a.hand; _g1.project(this.cam);
    m.x = (_g1.x * 0.5 + 0.5) * App.w; m.y = (-_g1.y * 0.5 + 0.5) * App.h;
  },

  /* ---------- cameras ---------- */
  camPreset() { return [{ d: 3.7, h: 2.15 }, { d: 4.9, h: 2.7 }, { d: 6.8, h: 3.6 }][Store.data.settings.camera] || { d: 4.9, h: 2.7 }; },
  camFocus() { // in a game the camera sits behind whoever has the ball, so on defence you see the play in front of you
    const me = this.me, foe = this.rules ? this.opponentOf(me) : null;
    if (me.ball || !foe) this.camWho = me; else if (foe.ball) this.camWho = foe; else if (!this.camWho || !this.players.has(this.camWho.id)) this.camWho = me;
    return this.camWho;
  },
  camTarget(out, look) {
    const p = this.camFocus(), cs = this.camPreset(), portrait = App.h > App.w * 1.1, d = cs.d * (portrait ? 1.3 : 1), h = cs.h * (portrait ? 1.2 : 1);
    out.set(p.pos.x + Math.sin(this.camAng) * d, h + p.rig.group.position.y * 0.35, p.pos.z + Math.cos(this.camAng) * d);
    const B = Ball.bounds; out.x = clamp(out.x, -B.x + 0.4, B.x - 0.4); out.z = clamp(out.z, B.z0 + 0.5, B.z1 - 0.35);
    look.set(lerp(p.pos.x, HOOP.x, 0.3), lerp(1.55, HOOP.y, 0.3), lerp(p.pos.z, HOOP.z, 0.3));
  },
  snapCam() { const p = this.camFocus(); this.camAng = Math.atan2(p.pos.x - HOOP.x, p.pos.z - HOOP.z); this.camTarget(this.camPos, this.camLook); this.cam.position.copy(this.camPos); this.cam.lookAt(this.camLook); },
  updateCamera(dt) {
    const p = this.camFocus(), dx = p.pos.x - HOOP.x, dz = p.pos.z - HOOP.z, d = Math.hypot(dx, dz);
    if (d > 1.7 && p.pos.z > COURT.boardZ) this.camAng = dampAngle(this.camAng, clamp(Math.atan2(dx, dz), -1.25, 1.25), 3.0, dt);
    this.camTarget(_g1, _g2); const k = 1 - Math.exp(-6.5 * dt);
    this.camPos.lerp(_g1, k); this.camLook.lerp(_g2, k); this.cam.position.copy(this.camPos); this.cam.lookAt(this.camLook);
    const fov = App.h > App.w * 1.1 ? 68 : 54; if (this.cam.fov !== fov) { this.cam.fov = fov; this.cam.updateProjectionMatrix(); }
  },

  /* ---------- menu scene: your baller on the court, orbit camera ---------- */
  updateMenu(dt) {
    const me = this.me; if (!me) return; const a = me.a; Input.frame();
    me.inp.mx = me.inp.mz = 0; a.def = false;
    const pv = this.preview;
    if (pv) {
      pv.t += dt;
      if (pv.phase === 'turn') { me.yaw = dampAngle(me.yaw, Math.PI, 10, dt); if (pv.t > 0.45) { pv.phase = 'shoot'; pv.t = 0; if (!me.ball) this.giveBall(me, this.balls[0] || this.newBall()); this.beginShot(me, 0, -1, hoopDist(me.pos.x, me.pos.z)); } }
      else if (pv.phase === 'shoot') { if (pv.t > 3.1) { pv.phase = 'back'; pv.t = 0; const b = this.balls[0]; if (b) this.giveBall(me, b); } }
      else { me.yaw = dampAngle(me.yaw, 0, 8, dt); if (pv.t > 0.6) this.preview = null; }
    }
    if (!pv && !a.act) a.mode = this.menuAnim === 'dribble' ? 'dribble' : 'hold';
    this.updateLocal(me, dt); this.pose(me, dt); this.updateBalls(dt); Court.update(dt, this.balls);
    const mc = this.menuCam; if (mc.auto && !pv) mc.ang += mc.auto * dt * 0.25 * Math.sin(this.time * 0.25);
    const cam = this.cam, k = 1 - Math.exp(-4 * dt);
    if (mc.top) { _g1.set(0, 17, 15.5); _g2.set(0, 0, 5.6); }
    else if (pv && pv.phase !== 'back') { _g1.set(me.pos.x + 2.6, 2.6, me.pos.z + 4.6); _g2.set(0, 2.2, 3.2); }
    else { _g1.set(me.pos.x + mc.tx + Math.sin(mc.ang) * mc.dist, mc.h, me.pos.z + Math.cos(mc.ang) * mc.dist); _g2.set(me.pos.x + mc.tx, mc.ty, me.pos.z); }
    this.camPos.lerp(_g1, k); this.camLook.lerp(_g2, k); cam.position.copy(this.camPos); cam.lookAt(this.camLook);
    const fov = App.h > App.w * 1.1 ? 58 : 42; if (cam.fov !== fov) { cam.fov = fov; cam.updateProjectionMatrix(); }
    this.updateTrail();
  },
  previewShot() { if (this.mode === 'menu' && !this.preview) this.preview = { phase: 'turn', t: 0 }; },
  setMenuView(v) {
    const mc = this.menuCam, H = this.me ? this.me.rig.dims.H : 1.95, portrait = App.h > App.w * 1.1; mc.top = 0;
    if (v === 'face') { mc.dist = 1.15; mc.h = H * 0.945; mc.ty = H * 0.925; mc.ang = 0.14; mc.auto = 0; }
    else if (v === 'body') { mc.dist = 4.3; mc.h = 1.5; mc.ty = H * 0.52; mc.ang = 0.3; mc.auto = 0; }
    else if (v === 'jersey') { mc.dist = 2.5; mc.h = H * 0.78; mc.ty = H * 0.7; mc.ang = 0.2; mc.auto = 0; }
    else if (v === 'gear') { mc.dist = 3.4; mc.h = 1.0; mc.ty = H * 0.42; mc.ang = 0.5; mc.auto = 0; }
    else if (v === 'moves') { mc.dist = 5.2; mc.h = 1.7; mc.ty = H * 0.55; mc.ang = 0.75; mc.auto = 0; }
    else if (v === 'court') { mc.top = 1; }
    else { mc.dist = 5.4; mc.h = 1.6; mc.ty = H * 0.56; mc.ang = 0.42; mc.auto = 1.2; }
    mc.tx = portrait ? 0 : v === 'hub' ? -0.95 : v === 'court' ? 0 : -0.5 * (mc.dist / 4.3);
    if (portrait && v !== 'court') { mc.ty -= mc.dist * 0.2; mc.dist *= 1.18; }
  },
};

/* ---------- 72-rules-ai.js ---------- */
/* ============================================================
   Rules — 1-on-1 half court on a single hoop. There is no other
   basket: after a change of possession you clear the ball past
   the arc, then attack the same rim.
   AI — the CPU opponent drives the same inputs a human would.
   ============================================================ */
class Rules {
  constructor(target) {
    this.s = { phase: 'idle', seq: 0, off: '', def: '', sc: {}, clear: false, inv: false, clock: 24, t: 0, target: target || 21, win: '', msg: '', mseq: 0, next: '' };
    this.ids = []; this.prevState = 'held'; this.prevHolder = '';
  }
  begin(a, b, first) { this.ids = [a, b]; const s = this.s; s.sc = {}; s.sc[a] = 0; s.sc[b] = 0; s.win = ''; this.check(first); }
  other(id) { return this.ids[0] === id ? this.ids[1] : this.ids[0]; }
  check(off) { const s = this.s; s.phase = 'check'; s.seq++; s.off = off; s.def = this.other(off); s.clear = false; s.inv = false; s.clock = 24; s.t = 0; this.prevHolder = off; this.prevState = 'held'; }
  note(msg) { this.s.msg = msg; this.s.mseq++; }
  dead(next, msg) { const s = this.s; s.phase = 'dead'; s.t = 0; s.next = next; if (msg) this.note(msg); }
  made(shooter, pts) {
    const s = this.s; if (s.phase !== 'live' || this.ids.indexOf(shooter) < 0) return;
    if (s.inv) { this.dead(this.other(shooter), 'NO BASKET — CLEAR IT PAST THE ARC FIRST'); return; }
    s.sc[shooter] = (s.sc[shooter] || 0) + pts;
    if (s.sc[shooter] >= s.target) { s.phase = 'over'; s.win = shooter; s.t = 0; return; }
    this.dead(this.other(shooter), '');
  }
  update(dt, G) {
    const s = this.s, b = G.balls[0]; if (!b) return; s.t += dt;
    if (s.phase === 'check') { if (s.t > 1.7) { s.phase = 'live'; s.t = 0; } return; }
    if (s.phase === 'dead') { if (s.t > 1.9) this.check(s.next); return; }
    if (s.phase !== 'live') return;
    const holder = b.state === 'held' ? b.holder : '';
    if (holder && this.ids.indexOf(holder) >= 0) {
      if (holder !== s.off) { s.off = holder; s.def = this.other(holder); s.clear = true; s.clock = 24; }
      else if (this.prevState === 'free' && s.clock < 14) s.clock = 14; // offensive board
      s.inv = false;
      if (s.clear) { const p = G.players.get(holder); if (p && isThree(p.pos.x, p.pos.z)) s.clear = false; }
      s.clock -= dt; if (s.clock <= 0) this.dead(s.def, 'SHOT CLOCK VIOLATION');
      this.prevHolder = holder;
    } else if (!holder) {
      if (this.prevState === 'held' && b.live && s.clear) s.inv = true; // shot went up before the ball was cleared
      const out = Math.abs(b.pos.x) > COURT.HW + BALL_R || b.pos.z > COURT.L + BALL_R || b.pos.z < -BALL_R;
      if (out && b.pos.y < BALL_R + 0.06 && !b.passedTop) this.dead(this.other(b.lastToucher || s.off), 'OUT OF BOUNDS');
      else if (b.freeT > 9) this.dead(s.def, 'DEAD BALL');
    }
    this.prevState = b.state;
  }
}

class AI {
  constructor(p, diff) {
    this.p = p; this.d = DIFFICULTY[diff] || DIFFICULTY[1]; this.plan = null; this.pt = 0; this.rel = 0; this.tx = p.pos.x; this.tz = p.pos.z;
    this.jumped = false; this.sawShot = 0; this.stealT = rand(1.5, 3.5); this.moveT = 0; this.shootSoon = 0;
  }
  go(x, z, sprint, stopR) {
    const p = this.p, dx = x - p.pos.x, dz = z - p.pos.z, d = Math.hypot(dx, dz);
    if (d < (stopR || 0.25)) return d; const k = Math.min(1, d / 0.8); p.inp.mx = (dx / d) * k; p.inp.mz = (dz / d) * k; p.inp.sprint = !!sprint; return d;
  }
  shoot() { const p = this.p; p.inp.shoot = true; this.rel = p.a.shot.T * (1 + 0.45 * clamp(gauss() * this.d.sig * 2, -0.9, 0.5)); this.plan = null; this.shootSoon = 0; }
  update(dt, G) {
    const p = this.p, inp = p.inp, s = G.rules.s, foe = G.opponentOf(p), b = G.balls[0], a = p.a;
    inp.mx = inp.mz = 0; inp.sprint = inp.cross = inp.behind = inp.spin = inp.step = inp.grab = false;
    if (s.phase !== 'live' || !foe || !b) { inp.shoot = false; this.plan = null; this.jumped = false; this.shootSoon = 0; this.tx = p.pos.x; this.tz = p.pos.z; return; }
    if (a.act === 'shoot') { inp.shoot = a.t < this.rel; return; }
    if (a.act === 'layup') { inp.shoot = a.t < a.T * 0.92; return; }
    if (a.act === 'dunk') { inp.shoot = true; return; }
    inp.shoot = false;
    if (p.ball) this.offense(dt, s, foe); else if (foe.ball) this.defense(dt, foe); else this.loose(b);
  }
  offense(dt, s, foe) {
    const p = this.p, inp = p.inp, dh = hoopDist(p.pos.x, p.pos.z), fd = Math.hypot(foe.pos.x - p.pos.x, foe.pos.z - p.pos.z);
    this.pt += dt; this.moveT -= dt; this.tx = p.pos.x; this.tz = p.pos.z;
    if (s.clear) { // walk it back out past the arc before attacking
      const ang = clamp(Math.atan2(p.pos.x - HOOP.x, p.pos.z - HOOP.z), -1, 1), r = COURT.R3 + 0.9;
      this.go(HOOP.x + Math.sin(ang) * r, Math.min(HOOP.z + Math.cos(ang) * r, COURT.L - 0.6), fd < 2.6); this.plan = null; this.shootSoon = 0; return;
    }
    if (this.shootSoon > 0) { this.shootSoon -= dt; if (this.shootSoon <= 0) this.shoot(); return; }
    if (!this.plan) {
      const r = Math.random(), three = p.rat.thr / 100, kind = r < 0.2 + three * 0.22 ? 'three' : r < 0.5 + three * 0.12 ? 'mid' : 'drive';
      const ang = rand(-1, 1), rr = kind === 'three' ? COURT.R3 + 0.45 : rand(3.8, 5.6);
      this.plan = { kind, x: HOOP.x + Math.sin(ang) * rr, z: HOOP.z + Math.cos(ang) * rr, wait: rand(0.3, 1.0), side: Math.random() < 0.5 ? -1 : 1 }; this.pt = 0;
    }
    const pl = this.plan, hurry = s.clock < 5 || this.pt > 7.5;
    if (this.pt < pl.wait) return;
    if (pl.kind === 'drive') {
      let tx = HOOP.x, tz = HOOP.z + 0.9; const hx = (HOOP.x - p.pos.x) / (dh || 1), hz = (HOOP.z - p.pos.z) / (dh || 1);
      const between = fd < 1.7 && (foe.pos.x - p.pos.x) * hx + (foe.pos.z - p.pos.z) * hz > 0;
      if (between) {
        tx = p.pos.x + hx * 1.5 - hz * 1.7 * pl.side; tz = p.pos.z + hz * 1.5 + hx * 1.7 * pl.side;
        if (this.moveT <= 0 && fd < 1.5) { const m = Math.random(); if (m < 0.4) inp.cross = true; else if (m < 0.6) inp.spin = true; else if (m < 0.8) inp.behind = true; this.moveT = rand(0.9, 1.8); if (Math.random() < 0.5) pl.side = -pl.side; }
      }
      this.go(tx, tz, true, 0.1);
      if (dh < 3.5 || hurry || (this.pt > 3.6 && fd > 1.6 && dh < 6.2)) this.shoot();
    } else {
      const d = this.go(pl.x, pl.z, fd < 2.2, 0.35);
      if (d < 0.5 || hurry) {
        if (fd > 1.45 || hurry || this.pt > pl.wait + 2.8) this.shoot();
        else if (this.moveT <= 0) { if (Math.random() < 0.55) { inp.step = true; this.shootSoon = 0.44; } else this.plan = null; this.moveT = rand(0.8, 1.4); }
      }
    }
  }
  defense(dt, foe) {
    const p = this.p, inp = p.inp, fa = foe.a, fdh = hoopDist(foe.pos.x, foe.pos.z);
    let hx = HOOP.x - foe.pos.x, hz = HOOP.z - foe.pos.z; const l = Math.hypot(hx, hz) || 1; hx /= l; hz /= l;
    const gap = clamp(fdh * 0.2, 0.85, 1.7), gx = foe.pos.x + hx * gap + foe.vel.x * 0.22, gz = foe.pos.z + hz * gap + foe.vel.z * 0.22;
    const k = 1 - Math.exp(-dt / Math.max(0.05, this.d.react * 0.5)); this.tx += (gx - this.tx) * k; this.tz += (gz - this.tz) * k;
    const d = this.go(this.tx, this.tz, false, 0.12); if (d > 1.3) inp.sprint = true;
    const fd = Math.hypot(foe.pos.x - p.pos.x, foe.pos.z - p.pos.z), shooting = fa.act === 'shoot' || fa.act === 'layup' || fa.act === 'dunk';
    if (shooting) { this.sawShot += dt; if (!this.jumped && this.sawShot > this.d.react && fd < 2.4) { this.jumped = true; if (Math.random() < this.d.contest) inp.shoot = true; } }
    else if (fa.act === 'pump') { this.sawShot += dt; if (!this.jumped && this.sawShot > this.d.react * 0.8 && fd < 2.2) { this.jumped = true; if (Math.random() < (1 - this.d.contest) * 0.7) inp.shoot = true; } }
    else { this.sawShot = 0; this.jumped = false; }
    this.stealT -= dt; if (this.stealT <= 0 && fd < 1.25 && !shooting) { inp.grab = true; this.stealT = rand(1.8, 3.6) / this.d.stl; }
    this.plan = null; this.pt = 0;
  }
  loose(b) {
    const p = this.p; this.tx = p.pos.x; this.tz = p.pos.z; if (b.state !== 'free') return;
    if (b.live && !b.touchedRim && !b.touchedBoard && !b.touchedFloor) { this.go(HOOP.x + clamp(p.pos.x - HOOP.x, -1.5, 1.5), HOOP.z + 1.7, true, 0.3); return; } // box out while the shot is up
    const lead = b.pos.y > 1.2 ? 0.35 : 0.1, d = this.go(b.pos.x + b.vel.x * lead, b.pos.z + b.vel.z * lead, true, 0.15);
    if (d < 1.0 && b.pos.y > 2.2 && b.pos.y < 3.4 && b.vel.y < 0 && (b.touchedRim || b.touchedBoard)) p.inp.shoot = true;
  }
}

/* ---------- 74-online.js ---------- */
/* ============================================================
   Online — what gets replicated and how conflicts resolve.
   Every client simulates its own player. Each ball has one
   authority (whoever last handled it) and a version number:
   grabbing, stealing or blocking bumps the version, and the
   higher version wins everywhere. The host runs the 1v1 rules.
   ============================================================ */
const Online = {
  lastEv: {}, evq: [], evSeq: 0, pubT: 0, started: false, lobbyMode: '1v1', lastSwish: 0, target: 21,
  reset() { this.lastEv = {}; this.evq = []; this.evSeq = 0; this.started = false; this.lobbyMode = '1v1'; },
  emit(ev) { ev.unshift(++this.evSeq); this.evq.push(ev); if (this.evq.length > 8) this.evq.shift(); },
  packBall(b) {
    const f = (b.live ? 1 : 0) | (b.touchedRim ? 2 : 0) | (b.touchedBoard ? 4 : 0) | (b.touchedFloor ? 8 : 0) | (b.scored ? 16 : 0) | (b.dunk ? 32 : 0) | (b.blocked ? 64 : 0);
    return [b.id, b.ver, b.state === 'held' ? 0 : 1, b.holder, r3(b.pos.x), r3(b.pos.y), r3(b.pos.z), r2(b.vel.x), r2(b.vel.y), r2(b.vel.z), r2(b.spin.x), r2(b.spin.y), r2(b.spin.z), f, b.shooter, b.shotVal, r2(b.shotT), b.lastToucher];
  },
  state() {
    const G = Game, me = G.me, S = Store.data, st = { n: S.ap.name, ap: S.ap, e: this.evq, sm: [G.stats.makes, G.stats.att] };
    if (G.mode === 'online' && me) {
      const a = me.a;
      st.p = [r2(me.pos.x), r2(me.pos.z), r2(me.yaw), r2(me.vel.x), r2(me.vel.z), ACTS.indexOf(a.act), r2(a.t), a.hand, (a.def ? 1 : 0) | (a.released ? 2 : 0) | (a.mode === 'hold' ? 8 : 0), r2(a.T), r2(a.jumpH), r2(a.dribPh)];
      st.b = G.balls.filter((b) => b.auth === Net.myId).map(this.packBall);
    }
    if (Net.isHost) st.g = { m: this.lobbyMode, st: this.started ? 1 : 0, c: S.court, tm: S.ap.team, max: Net.max, lock: Net.locked ? 1 : 0, tg: S.settings.target, r: G.rules ? G.rules.s : null };
    return st;
  },
  publish() { const now = performance.now(); if (now - this.pubT > 45) { this.pubT = now; Net.publish(this.state()); } },

  // lobby / menus: keep my name visible and wait for the host's start signal
  lobby() {
    this.publish();
    if (!Net.isHost) { const h = Net.peers.get(Net.hostId); if (h && h.s && h.s.g) this.applyHost(h.s.g); }
    else if (Net.quick && !this.started && Net.peers.size >= 1 && [...Net.peers.values()].every((p) => p.s && p.s.ap)) this.hostStart('1v1');
  },
  hostStart(mode) { this.lobbyMode = mode; this.started = true; Net.lock(mode === '1v1'); Game.startOnline(mode); UI.show('hud'); this.pubT = 0; this.publish(); },
  hostStop() { this.started = false; Net.lock(false); Game.enterMenu(); UI.show('lobby'); },
  rematch() { const G = Game; if (!Net.isHost || !G.rules) return; const ids = G.rules.ids; G.rules.begin(ids[0], ids[1], Math.random() < 0.5 ? ids[0] : ids[1]); },
  applyHost(g) {
    const G = Game, court = sanitizeCourt(g.c), tm = clamp(g.tm | 0, 0, TEAMS.length - 1), key = JSON.stringify(court) + '|' + tm;
    this.lobbyMode = g.m === 'shoot' ? 'shoot' : '1v1'; this.target = g.tg || 21;
    if (g.st && G.mode !== 'online') { if (G.courtKey !== key) G.buildCourt(court, tm); G.startOnline(this.lobbyMode); UI.show('hud'); }
    else if (!g.st && G.mode === 'online') { G.enterMenu(); UI.show('lobby'); }
    else if (G.mode === 'online' && G.courtKey !== key) G.buildCourt(court, tm);
    if (g.r && G.rules && G.mode === 'online') G.rules.s = g.r;
  },

  // network -> world, before the local simulation step
  pre() {
    const G = Game, now = performance.now();
    for (const [id, pr] of Net.peers) {
      const s = pr.s; if (!s || !s.ap) continue;
      let p = G.players.get(id); const key = JSON.stringify(s.ap);
      if (!p) { if (G.sub === '1v1' && G.players.size >= 2) continue; p = G.addPlayer(id, s.ap, 'remote'); p.net.apKey = key; }
      else if (p.net.apKey !== key) { p.setAp(s.ap); p.rig.blob.visible = !App.q.shadows; p.net.apKey = key; }
      if (s.p && pr.t !== p.net.stamp) {
        p.net.stamp = pr.t; const v = s.p, n = p.net, a = p.a, act = ACTS[v[5]] || '';
        n.x = v[0]; n.z = v[1]; n.yaw = v[2]; n.vx = v[3]; n.vz = v[4]; n.t = 0;
        if (act !== a.act || Math.abs(a.t - v[6]) > 0.14) a.t = v[6]; a.act = act; a.hand = v[7] < 0 ? -1 : 1;
        const rel = !!(v[8] & 2); if (rel && !a.released) a.relT = 0; a.released = rel; a.def = !!(v[8] & 1); a.mode = v[8] & 8 ? 'hold' : 'dribble';
        a.T = v[9] || 1; a.jumpH = v[10] || 0.4; if (Math.abs(a.dribPh - v[11]) > 0.3 && Math.abs(a.dribPh - v[11]) < 0.7) a.dribPh = v[11];
      }
      if (Array.isArray(s.sm)) { p.stat.m = s.sm[0] | 0; p.stat.a = s.sm[1] | 0; }
      if (Array.isArray(s.b)) for (const rec of s.b) this.applyBall(id, rec, now);
      this.readEvents(id, s.e);
    }
    for (const [id, p] of [...G.players]) if (p.control === 'remote' && !Net.peers.has(id)) { G.say(p.ap.name + ' LEFT', 2); G.removePlayer(id); if (G.sub === '1v1') UI.opponentLeft(); }
    for (const b of [...G.balls]) if (b.auth !== Net.myId && b.id !== 'g' && now - b.seen > 2500) G.removeBall(b);
    if (!Net.isHost) { const h = Net.peers.get(Net.hostId); if (h && h.s && h.s.g) this.applyHost(h.s.g); }
  },
  post() { this.publish(); },

  readEvents(id, list) {
    if (!Array.isArray(list)) return; let last = this.lastEv[id];
    if (last == null) { this.lastEv[id] = list.length ? list[list.length - 1][0] : 0; return; }
    for (const ev of list) { if (!Array.isArray(ev) || ev[0] <= last) continue; last = ev[0]; this.onEvent(id, ev); }
    this.lastEv[id] = last;
  },
  onEvent(id, ev) {
    const G = Game;
    if (ev[1] === 'made') {
      const shooter = String(ev[2]), pts = ev[3] === 3 ? 3 : 2, sh = G.players.get(shooter);
      if (performance.now() - this.lastSwish > 900) { Sfx.swish(Court.cfg && Court.cfg.net === 'chain', !!ev[4]); this.lastSwish = performance.now(); if (Court.net) Court.net.kick(1.2); }
      if (G.rules && Net.isHost && shooter === id) G.rules.made(shooter, pts);
      if (sh && sh !== G.me) G.say(sh.ap.name + (ev[5] ? ' THROWS IT DOWN' : pts === 3 ? ' HITS THE THREE' : ' SCORES'), 1.5);
    }
  },
  applyBall(pub, r, now) {
    const G = Game, id = String(r[0]), ver = r[1] | 0; let b = G.balls.find((x) => x.id === id);
    if (!b) {
      if (G.sub === '1v1' || G.balls.length > 24) return;
      b = new BallObj(id); b.auth = pub; b.ver = ver; b.addTo(G.scene); b.blob.visible = !App.q.shadows; G.balls.push(b); this.copyBall(b, r, true); b.seen = now; return;
    }
    if (b.auth === Net.myId) {
      if (!(ver > b.ver || (ver === b.ver && pub < Net.myId))) return; // I keep it; they will yield
      const mine = G.me && G.me.ball === b; b.auth = pub; b.ver = ver; this.copyBall(b, r, true);
      if (mine) { G.strip(G.me); if (b.state === 'free') G.feedback('STRIPPED', 'bad'); }
    } else if (pub === b.auth) { if (ver >= b.ver) { b.ver = ver; this.copyBall(b, r, false); } }
    else if (ver > b.ver || (ver === b.ver && pub < b.auth)) { b.auth = pub; b.ver = ver; this.copyBall(b, r, true); }
    b.seen = now;
  },
  copyBall(b, r, snap) {
    const was = b.state, st = r[2] ? 'free' : 'held', f = r[13] | 0, newShot = st === 'free' && (was !== 'free' || (r[16] < b.shotT - 0.2 && f & 1));
    if (newShot || st === 'held') b.clearShot();
    b.state = st; b.holder = String(r[3] || '');
    b.live = !!(f & 1); b.touchedRim = b.touchedRim || !!(f & 2); b.touchedBoard = b.touchedBoard || !!(f & 4); b.touchedFloor = b.touchedFloor || !!(f & 8);
    b.scored = b.scored || !!(f & 16); b.dunk = !!(f & 32); b.blocked = !!(f & 64);
    b.shooter = String(r[14] || ''); b.shotVal = r[15] | 0; b.shotT = +r[16] || 0; b.lastToucher = String(r[17] || '');
    if (st === 'free') {
      const dx = r[4] - b.pos.x, dy = r[5] - b.pos.y, dz = r[6] - b.pos.z;
      if (snap || was !== 'free' || dx * dx + dy * dy + dz * dz > 0.5) { b.pos.set(r[4], r[5], r[6]); b.prevY = b.pos.y; } else { b.pos.x += dx * 0.35; b.pos.y += dy * 0.35; b.pos.z += dz * 0.35; }
      b.vel.set(r[7], r[8], r[9]); b.spin.set(r[10], r[11], r[12]); if (was !== 'free') b.freeT = 0;
    }
  },
};

/* ---------- 80-ui.js ---------- */
/* ============================================================
   UI — menus (team select, The Lab, court, settings, online)
   and the in-game HUD. Plain DOM, rebuilt per screen.
   ============================================================ */
const $ = (id) => document.getElementById(id);
function h(tag, props, ...kids) {
  const e = document.createElement(tag);
  if (props) for (const k in props) {
    const v = props[k]; if (v == null || v === false) continue;
    if (k === 'class') e.className = v; else if (k === 'text') e.textContent = v; else if (k === 'html') e.innerHTML = v;
    else if (k === 'value') e.value = v; else if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), v); else e.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat()) if (c != null && c !== false) e.append(c.nodeType ? c : document.createTextNode(String(c)));
  return e;
}
const slug = (s) => 'f-' + String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-');

const UI = {
  root: null, hud: null, overlay: null, screen: '', tab: 'body', first: false, pauseOpen: false, endOpen: false, cache: {}, rebuildT: 0, courtT: 0, lobbyTick: null, lobbyT: 0, helpT: 0, tags: new Map(),

  init() {
    this.root = $('ui'); this.hud = $('hud'); this.overlay = $('overlay');
    $('pauseBtn').addEventListener('click', () => { Sfx.init(); this.togglePause(); });
    Net.onClosed = (why) => { Game.endToMenu(); this.show('online', { msg: why || 'Disconnected.' }); };
    this.setTeamVars();
    // drag the court to orbit your player in the menus
    const cv = $('gl'); let drag = null;
    cv.addEventListener('pointerdown', (e) => { if (Game.mode === 'menu') { drag = { x: e.clientX, id: e.pointerId }; } });
    window.addEventListener('pointermove', (e) => { if (drag && e.pointerId === drag.id) { Game.menuCam.ang -= (e.clientX - drag.x) * 0.012; Game.menuCam.auto = 0; drag.x = e.clientX; } });
    window.addEventListener('pointerup', () => { drag = null; }); window.addEventListener('pointercancel', () => { drag = null; });
    document.addEventListener('visibilitychange', () => { if (document.hidden && this.screen === 'hud' && !Net.active && !this.pauseOpen && !this.endOpen) this.togglePause(); });
  },
  setTeamVars() { const t = TEAMS[Store.data.ap.team], st = document.documentElement.style; st.setProperty('--t1', t.c1); st.setProperty('--t2', t.c2); st.setProperty('--t1ink', inkOn(t.c1)); },
  click(fn) { return (e) => { Sfx.init(); Sfx.click(); fn(e); }; },
  queueRebuild() { clearTimeout(this.rebuildT); this.rebuildT = setTimeout(() => Game.rebuildMe(), 40); },
  queueCourt() { clearTimeout(this.courtT); this.courtT = setTimeout(() => Game.buildCourt(), 140); },

  show(name, arg) {
    this.screen = name; this.root.textContent = ''; this.closeOverlay(); this.lobbyTick = null;
    const inGame = name === 'hud'; this.hud.hidden = !inGame;
    if (inGame) { this.cache = {}; this.helpT = 9; this.buildHud(); return; }
    this.root.append(this['scr_' + name](arg || {}));
  },

  /* ---------- widgets ---------- */
  chips(label, opts, cur, pick) {
    const box = h('div', { class: 'chips', role: 'group', 'aria-label': label });
    opts.forEach((o, i) => box.append(h('button', { type: 'button', class: 'chip', 'aria-pressed': String(i === cur), onclick: this.click(() => { [...box.children].forEach((c, j) => c.setAttribute('aria-pressed', String(j === i))); pick(i); }) }, o)));
    return h('div', { class: 'field' }, h('div', { class: 'lbl', text: label }), box);
  },
  swatches(label, cols, cur, pick) {
    const box = h('div', { class: 'chips', role: 'group', 'aria-label': label });
    cols.forEach((c, i) => box.append(h('button', { type: 'button', class: 'sw', style: 'background:' + c, 'aria-label': label + ' ' + (i + 1), 'aria-pressed': String(i === cur), onclick: this.click(() => { [...box.children].forEach((x, j) => x.setAttribute('aria-pressed', String(j === i))); pick(i); }) })));
    return h('div', { class: 'field' }, h('div', { class: 'lbl', text: label }), box);
  },
  slider(label, min, max, step, val, fmt, input) {
    const out = h('i', { text: fmt(val) }), id = slug(label);
    const inp = h('input', { type: 'range', id, min, max, step, value: val, oninput: () => { const v = +inp.value; out.textContent = fmt(v); input(v); } });
    return h('div', { class: 'field' }, h('label', { for: id }, label, out), inp);
  },
  text(label, val, max, ph, input, type) {
    const id = slug(label), inp = h('input', { type: type || 'text', id, maxlength: max, placeholder: ph || '', value: val, autocomplete: 'off', spellcheck: 'false', inputmode: type === 'number' ? 'numeric' : null, oninput: () => input(inp.value) });
    return h('div', { class: 'field' }, h('label', { for: id, text: label }), inp);
  },
  btn(label, fn, cls) { return h('button', { type: 'button', class: 'btn ' + (cls || ''), onclick: this.click(fn) }, h('span', { text: label })); },

  /* ---------- screens ---------- */
  scr_title() {
    Game.setMenuView('hub'); Game.menuAnim = 'dribble';
    return h('div', { class: 'panel' },
      h('div', { class: 'kicker', text: LEAGUE.name + ' · one rim · half court' }),
      h('h1', { class: 'brand', html: 'Halfcourt<br><b>Pro</b>' }),
      h('p', { class: 'lede', text: 'Pick a team, build your baller, and get buckets on a single hoop. Work on your shot in the gym, play the CPU 1-on-1, or run it online with a join code.' }),
      h('div', { class: 'row end' }, this.btn('Tip off', () => (Store.data.created ? this.show('hub') : this.show('team', { first: true })))));
  },
  scr_hub() {
    Game.setMenuView('hub'); Game.menuAnim = 'dribble'; const S = Store.data, ap = S.ap, t = TEAMS[ap.team];
    const item = (title, sub, fn, cls) => h('button', { type: 'button', class: 'mi ' + (cls || ''), onclick: this.click(fn) }, h('b', { text: title }), h('span', { text: sub }));
    return h('div', { class: 'panel tall' },
      h('h1', { class: 'brand sm', html: 'Halfcourt <b>Pro</b>' }),
      h('div', { class: 'card' }, h('div', { class: 'num', text: '#' + ap.num }), h('div', { class: 'who' }, h('b', { text: ap.name }), h('span', { text: `${POSITIONS[ap.pos].name} · ${fmtHeight(ap.height)} · ${t.city} ${t.name}` }))),
      h('nav', { class: 'menu' },
        item('My Baller Gym', 'Practice with the ball rack', () => { Game.startPractice(); this.show('hud'); }, 'primary'),
        item('Quick Game', `1-on-1 vs CPU · first to ${S.settings.target}`, () => { Game.startCpu(); this.show('hud'); }),
        item('Online', 'Quick play, host, or join by code', () => this.show('online')),
        item('My Baller', 'Look, jersey, animations', () => this.show('creator')),
        item('Team', `${t.city} ${t.name}`, () => this.show('team')),
        item('Court', S.court.env === 'indoor' ? 'Indoor gym' : 'Outdoor park', () => this.show('court')),
        item('Settings', 'Controls, camera, sound', () => this.show('settings'))));
  },
  scr_team(arg) {
    Game.setMenuView('body'); Game.menuAnim = 'hold'; const S = Store.data; if (arg.first) this.first = true;
    const list = h('div', { class: 'teams' });
    const draw = () => {
      list.textContent = '';
      for (const conf of ['East', 'West']) {
        list.append(h('h3', { text: conf + 'ern Conference', style: 'grid-column:1/-1' }));
        TEAMS.filter((t) => t.conf === conf).forEach((t) => list.append(h('button', { type: 'button', class: 'team', 'aria-pressed': String(S.ap.team === t.id), onclick: this.click(() => { S.ap.team = t.id; Store.save(); this.setTeamVars(); Game.rebuildMe(); this.queueCourt(); draw(); }) },
          h('i', { class: 'dot', style: `background:${t.c1};border-color:${t.c2}` }), h('div', {}, h('b', { text: t.name }), h('span', { text: t.city + ' · ' + t.abbr })))));
      }
    };
    draw();
    return h('div', { class: 'panel wide tall' }, h('div', { class: 'kicker', text: LEAGUE.name }), h('h2', { text: 'Pick your team' }),
      h('p', { class: 'note', text: 'Your team sets your jersey and the colors of your home gym.' }), list,
      h('div', { class: 'row end' }, this.btn(this.first ? 'Next: build your baller' : 'Done', () => (this.first ? this.show('creator', { first: true }) : this.show('hub')))));
  },
  scr_creator(arg) {
    const S = Store.data, ap = S.ap; if (arg.first) { this.first = true; this.tab = 'body'; }
    const body = h('div', { class: 'stack' }), tabs = h('div', { class: 'tabs', role: 'tablist' });
    const TABS = [['body', 'Body'], ['face', 'Face'], ['hair', 'Hair'], ['jersey', 'Jersey'], ['gear', 'Gear'], ['moves', 'Moves']];
    const change = () => { Store.save(); this.queueRebuild(); };
    const render = () => {
      tabs.textContent = ''; TABS.forEach(([id, label]) => tabs.append(h('button', { type: 'button', class: 'tab', role: 'tab', 'aria-selected': String(this.tab === id), onclick: this.click(() => { this.tab = id; render(); }) }, label)));
      body.textContent = ''; Game.setMenuView({ body: 'body', face: 'face', hair: 'face', jersey: 'jersey', gear: 'gear', moves: 'moves' }[this.tab]); Game.menuAnim = this.tab === 'moves' ? 'dribble' : 'hold';
      this['tab_' + this.tab](body, ap, change, render);
    };
    render();
    return h('div', { class: 'panel tall' }, h('div', { class: 'kicker', text: 'My Baller' }), h('h2', { text: 'The Lab' }), tabs, body,
      h('div', { class: 'row end' }, this.btn(this.first ? 'Enter the league' : 'Done', () => { S.created = true; Store.save(); this.first = false; this.show('hub'); }), h('span', { class: 'note', text: 'Drag the court to turn your player.' })));
  },
  tab_body(el, ap, change, render) {
    const keys = Object.keys(POSITIONS), bars = h('div', { class: 'bars' });
    const draw = () => { bars.textContent = ''; const r = ratingsFor(ap); for (const k in RATING_NAMES) bars.append(h('span', { text: RATING_NAMES[k] }), h('i', {}, h('b', { style: `width:${r[k]}%` })), h('em', { text: r[k] })); };
    draw();
    el.append(
      this.chips('Position', keys, keys.indexOf(ap.pos), (i) => { ap.pos = keys[i]; ap.height = POSITIONS[ap.pos].h; change(); render(); }),
      this.slider('Height', 67, 89, 1, ap.height, fmtHeight, (v) => { ap.height = v; change(); draw(); }),
      this.chips('Build', BUILDS, ap.build, (i) => { ap.build = i; change(); draw(); }),
      this.swatches('Skin tone', SKINS, ap.skin, (i) => { ap.skin = i; change(); }),
      h('h3', { text: POSITIONS[ap.pos].name + ' ratings' }), bars);
  },
  tab_face(el, ap, change) {
    el.append(this.chips('Eye shape', EYE_TYPES, ap.eyes, (i) => { ap.eyes = i; change(); }), this.swatches('Eye color', EYE_COLORS, ap.eyeColor, (i) => { ap.eyeColor = i; change(); }),
      this.chips('Nose', NOSE_TYPES, ap.nose, (i) => { ap.nose = i; change(); }), this.chips('Facial hair', FACIAL, ap.facial, (i) => { ap.facial = i; change(); }));
  },
  tab_hair(el, ap, change) {
    el.append(this.chips('Hair style', HAIR_STYLES, ap.hair, (i) => { ap.hair = i; change(); }), this.swatches('Hair color', HAIR_COLORS, ap.hairColor, (i) => { ap.hairColor = i; change(); }));
  },
  tab_jersey(el, ap, change, render) {
    const j = ap.jersey, pal = ['#f7f7f5', '#14161c', '#d7263d', '#1f6feb', '#f9c80e', '#22a06b', '#ff7a1a', '#6c3483', '#0e7c86', '#e84393', '#7f8c8d', '#5a2d0c'];
    const pickCol = (label, key) => { const sw = this.swatches(label, pal, pal.indexOf(j[key]), (i) => { j[key] = pal[i]; inp.value = pal[i]; change(); }); const inp = h('input', { type: 'color', id: slug(label + ' custom'), value: j[key], 'aria-label': label + ' custom', oninput: () => { j[key] = inp.value; change(); } }); sw.lastChild.append(inp); return sw; };
    el.append(this.chips('Jersey', JERSEY_STYLES, j.style, (i) => { j.style = i; change(); render(); }));
    if (j.style === 3) el.append(pickCol('Jersey color', 'color'), pickCol('Trim color', 'trim'));
    el.append(
      h('div', { class: 'row', style: 'align-items:flex-start' },
        h('div', { style: 'flex:2 1 160px;min-width:0' }, this.text('Name on back', ap.name, 12, 'ROOKIE', (v) => { ap.name = v.toUpperCase().replace(/[^A-Z0-9 .'-]/g, '').slice(0, 12) || 'ROOKIE'; change(); })),
        h('div', { style: 'flex:1 1 80px;min-width:0' }, this.text('Number', ap.num, 2, '0', (v) => { ap.num = clamp(parseInt(v, 10) || 0, 0, 99); change(); }, 'number'))),
      this.chips('Lettering font', JERSEY_FONTS.map((f) => f.name), j.font, (i) => { j.font = i; change(); }),
      this.slider('Lettering size', 0.6, 1.4, 0.05, j.size, (v) => Math.round(v * 100) + '%', (v) => { j.size = v; change(); }));
  },
  tab_gear(el, ap, change) {
    el.append(this.swatches('Shoes', SHOE_COLORS, ap.shoes, (i) => { ap.shoes = i; change(); }), this.chips('Headband', ['Off', 'On'], ap.band, (i) => { ap.band = i; change(); }), this.chips('Shooting sleeve', ['Off', 'On'], ap.sleeve, (i) => { ap.sleeve = i; change(); }));
  },
  tab_moves(el, ap, change) {
    el.append(
      this.chips('Jump shot', SHOT_STYLES.map((s) => s.name), ap.shot, (i) => { ap.shot = i; change(); }),
      this.chips('Shot arc', SHOT_ARCS.map((s) => s.name), ap.arc, (i) => { ap.arc = i; change(); }),
      this.chips('Dribble style', DRIBBLE_STYLES.map((s) => s.name), ap.dribble, (i) => { ap.dribble = i; change(); }),
      h('div', { class: 'row' }, this.btn('Preview jump shot', () => setTimeout(() => Game.previewShot(), 80), 'ghost')),
      h('p', { class: 'note', text: 'Quick Release gets the ball out fast with a smaller window to time. High Release hangs longer and is harder to block.' }));
  },
  scr_court() {
    Game.setMenuView('court'); Game.menuAnim = 'hold'; const S = Store.data, c = S.court, box = h('div', { class: 'stack' }), TOD = ['day', 'sunset', 'night'];
    const change = () => { Store.save(); this.queueCourt(); };
    const render = () => {
      box.textContent = ''; const fl = FLOORS[c.env], key = c.env === 'indoor' ? 'floorIn' : 'floorOut';
      box.append(
        this.chips('Venue', ['Indoor gym', 'Outdoor park'], c.env === 'indoor' ? 0 : 1, (i) => { c.env = i ? 'outdoor' : 'indoor'; change(); render(); }),
        this.chips('Floor', fl.map((f) => f.name), fl.findIndex((f) => f.id === c[key]), (i) => { c[key] = fl[i].id; change(); }),
        c.env === 'outdoor' ? this.chips('Time of day', ['Day', 'Sunset', 'Night'], TOD.indexOf(c.tod), (i) => { c.tod = TOD[i]; change(); }) : null,
        this.chips('Paint', ['Team colors', 'Custom'], c.teamColors ? 0 : 1, (i) => { c.teamColors = !i; change(); render(); }),
        c.teamColors ? null : this.swatches('Paint color', PAINT_COLORS, PAINT_COLORS.indexOf(c.paint), (i) => { c.paint = PAINT_COLORS[i]; change(); }),
        this.swatches('Line color', LINE_COLORS, LINE_COLORS.indexOf(c.lines), (i) => { c.lines = LINE_COLORS[i]; change(); }),
        this.chips('Net', ['Nylon', 'Chain'], c.net === 'chain' ? 1 : 0, (i) => { c.net = i ? 'chain' : 'nylon'; change(); }),
        this.chips('Backboard', ['Glass', 'White steel'], c.board === 'white' ? 1 : 0, (i) => { c.board = i ? 'white' : 'glass'; change(); }),
        this.text('Center court logo', c.logo, 8, TEAMS[S.ap.team].abbr, (v) => { c.logo = v.toUpperCase().replace(/[^A-Z0-9 ]/g, '').slice(0, 8); change(); }));
    };
    render();
    return h('div', { class: 'panel tall' }, h('div', { class: 'kicker', text: 'Court' }), h('h2', { text: 'Home floor' }), box, h('div', { class: 'row end' }, this.btn('Done', () => this.show('hub'))));
  },
  settingsFields(inGame) {
    const s = Store.data.settings, save = () => Store.save(), C = ['auto', 'pc', 'mobile'], Q = ['auto', 'low', 'med', 'high'], T = [11, 15, 21];
    return [
      this.chips('Controls', ['Auto', 'PC keyboard', 'Mobile touch'], C.indexOf(s.controls), (i) => { s.controls = C[i]; Input.applyMode(s.controls); this.cache = {}; this.buildHelp(); save(); }),
      this.chips('Camera', ['Close', 'Broadcast', 'Far'], s.camera, (i) => { s.camera = i; save(); }),
      this.slider('Volume', 0, 100, 5, Math.round(s.volume * 100), (v) => v + '%', (v) => { s.volume = v / 100; Sfx.setVolume(s.volume); save(); }),
      this.chips('Shot meter', ['On', 'Off'], s.meter ? 0 : 1, (i) => { s.meter = !i; save(); }),
      this.chips('Shot arc trail', ['On', 'Off'], s.trail ? 0 : 1, (i) => { s.trail = !i; save(); }),
      this.chips('Graphics', ['Auto', 'Low', 'Medium', 'High'], Q.indexOf(s.quality), (i) => { s.quality = Q[i]; save(); App.setQuality(s.quality, true); }),
      inGame ? null : this.chips('CPU difficulty', DIFFICULTY.map((d) => d.name), s.difficulty, (i) => { s.difficulty = i; save(); }),
      inGame ? null : this.chips('Games to', T.map(String), T.indexOf(s.target), (i) => { s.target = T[i]; save(); }),
    ];
  },
  keysTable() {
    const rows = [['W A S D', 'Move'], ['Shift', 'Sprint'], ['Space / click', 'Hold to shoot, release at the top of the jump. Tap for a pump fake.'], ['Q · R', 'Crossover · behind the back'], ['F · X', 'Spin move · step back'], ['E', 'Grab a ball from the rack · steal on defense'], ['Space', 'Jump to contest or rebound (no ball)'], ['Esc', 'Menu']];
    const g = h('div', { class: 'keys' }); rows.forEach((r) => g.append(h('b', { text: r[0] }), h('span', { text: r[1] }))); return g;
  },
  scr_settings() {
    Game.setMenuView('hub'); Game.menuAnim = 'dribble';
    return h('div', { class: 'panel tall' }, h('div', { class: 'kicker', text: 'Settings' }), h('h2', { text: 'Game setup' }), h('div', { class: 'stack' }, ...this.settingsFields(false), h('h3', { text: 'Keyboard' }), this.keysTable(),
      h('p', { class: 'note', text: 'Touch: left thumb moves (push to the edge to sprint), hold SHOOT and let go at the top. CROSS with the stick pulled back goes behind the back.' })),
      h('div', { class: 'row end' }, this.btn('Done', () => this.show('hub'))));
  },
  scr_online(arg) {
    Game.setMenuView('hub'); Game.menuAnim = 'dribble';
    const status = h('p', { class: 'note', text: 'Checking the connection…' }), msg = h('p', { class: 'note err', role: 'status', text: arg.msg || '' });
    const code = h('input', { type: 'text', id: 'f-join-code', maxlength: 8, placeholder: 'CODE', autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', 'aria-label': 'Join code', style: 'flex:1 1 120px;width:auto' });
    const btns = [], busy = (v, text) => { btns.forEach((b) => { b.disabled = v; }); if (text != null) { msg.className = 'note'; msg.textContent = text; } };
    const fail = (e) => { busy(false); msg.className = 'note err'; msg.textContent = (e && e.message) || 'Something went wrong. Try again.'; };
    const run = (label, fn) => async () => { busy(true, label); try { Online.reset(); Net.publish(Online.state()); await fn(); if (this.screen === 'online') this.show('lobby'); else Net.leave(); } catch (e) { if (this.screen === 'online') fail(e); } };
    const q = this.btn('Quick play', run('Looking for an opponent…', () => Net.quickPlay())), hb = this.btn('Host a session', run('Opening a session…', () => Net.host(2)), 'ghost'), jb = this.btn('Join', run('Joining…', () => Net.join(code.value)), 'ghost');
    btns.push(q, hb, jb); busy(true);
    code.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !jb.disabled) jb.click(); });
    Net.detect().then((k) => {
      status.textContent = k === 'peer' ? 'Direct player-to-player connection. Share your code with a friend anywhere.' : k === 'room' ? 'Connected through this shared page. People you share it with can join while signed in to Claude.' : 'Online play is not available in this view. Open the standalone game page in a browser to play online.';
      if (k) busy(false);
    });
    return h('div', { class: 'panel tall' }, h('div', { class: 'kicker', text: 'Online' }), h('h2', { text: 'Run it with someone' }), status,
      h('h3', { text: 'Quick play' }), h('p', { class: 'note', text: '1-on-1 against the next player looking for a game.' }), h('div', { class: 'row' }, q),
      h('h3', { text: 'Private session' }), h('p', { class: 'note', text: 'Host to get a join code, or type a friend’s code.' }), h('div', { class: 'row' }, hb), h('div', { class: 'row' }, code, jb), msg,
      h('div', { class: 'row end' }, this.btn('Back', () => { Net.leave(); this.show('hub'); }, 'ghost')));
  },
  scr_lobby() {
    Game.setMenuView('hub'); Game.menuAnim = 'dribble'; const list = h('div', { class: 'plist' }), info = h('p', { class: 'note', role: 'status' }), S = Store.data;
    const start = this.btn('Start', () => { if (Net.isHost) Online.hostStart(Online.lobbyMode); });
    const mode = Net.isHost && !Net.quick ? this.chips('Mode', ['1-on-1 game', 'Shootaround'], Online.lobbyMode === 'shoot' ? 1 : 0, (i) => { Online.lobbyMode = i ? 'shoot' : '1v1'; Net.max = i ? 4 : 2; this.lobbyTick(); }) : null;
    this.lobbyTick = () => {
      list.textContent = ''; list.append(h('div', {}, S.ap.name + ' (you)', h('span', { text: Net.isHost ? 'Host' : 'Joined' })));
      for (const [id, p] of Net.peers) list.append(h('div', {}, (p.s && p.s.n) || 'Connecting…', h('span', { text: id === Net.hostId ? 'Host' : 'Joined' })));
      const n = Net.peers.size + 1, m = Online.lobbyMode;
      if (Net.quick) info.textContent = n < 2 ? 'Waiting for an opponent. Stay on this screen…' : 'Opponent found. Tipping off…';
      else if (Net.isHost) { info.textContent = m === '1v1' ? (n < 2 ? 'Share this code. Press Start once your opponent is in.' : n > 2 ? '1-on-1 needs exactly two players.' : 'Ready when you are.') : 'Up to 4 players. Start any time; friends can join mid-session.'; start.disabled = m === '1v1' && n !== 2; }
      else info.textContent = (m === '1v1' ? '1-on-1 game' : 'Shootaround') + ' · waiting for the host to start…';
    };
    this.lobbyTick();
    return h('div', { class: 'panel center' }, h('div', { class: 'kicker', text: Net.quick ? 'Quick play' : 'Join code' }), Net.quick ? h('h2', { text: 'Finding a game' }) : h('div', { class: 'code', text: Net.code }),
      mode, list, info, h('div', { class: 'row' }, Net.isHost && !Net.quick ? start : null, this.btn('Leave', () => { Game.endToMenu(); this.show('online'); }, 'ghost')));
  },

  /* ---------- overlays ---------- */
  closeOverlay() { this.overlay.hidden = true; this.overlay.textContent = ''; this.pauseOpen = false; this.endOpen = false; Game.paused = false; },
  blocking() { return this.pauseOpen || this.endOpen; },
  togglePause() {
    if (this.screen !== 'hud' || this.endOpen) return; if (this.pauseOpen) { this.closeOverlay(); return; }
    this.pauseOpen = true; Game.paused = true; this.overlay.hidden = false; this.overlay.textContent = '';
    this.overlay.append(h('div', { class: 'modal', role: 'dialog', 'aria-label': 'Menu' }, h('h2', { text: Net.active ? 'Menu' : 'Paused' }),
      Net.active ? h('p', { class: 'note', text: (Net.quick ? '' : 'Join code ' + Net.code + ' · ') + 'The game keeps running while this is open.' }) : null,
      h('div', { class: 'row' }, this.btn('Resume', () => this.closeOverlay()), Net.active && Net.isHost && !Net.quick ? this.btn('Back to lobby', () => Online.hostStop(), 'ghost') : null, this.btn('Quit to menu', () => { Game.endToMenu(); this.show('hub'); }, 'ghost')),
      ...this.settingsFields(true), Input.mode === 'pc' ? this.keysTable() : null));
  },
  showEnd(won) {
    const G = Game, s = G.rules.s, me = G.me, opp = G.opponentOf(me), st = G.stats; this.pauseOpen = false; this.endOpen = true; this.overlay.hidden = false; this.overlay.textContent = '';
    const again = !Net.active ? this.btn('Run it back', () => { Game.startCpu(); this.show('hud'); }) : Net.isHost ? this.btn('Rematch', () => Online.rematch()) : h('span', { class: 'note', text: 'Waiting for the host to start a rematch…' });
    this.overlay.append(h('div', { class: 'modal', role: 'dialog', 'aria-label': 'Final score' }, h('div', { class: 'kicker', text: 'Final' }), h('h2', { class: won ? 'good' : 'bad', text: won ? 'You win' : 'You lose' }),
      h('div', { class: 'final' }, h('div', {}, String(s.sc[me.id] || 0), h('small', { text: me.ap.name })), h('i', { text: 'to ' + s.target }), h('div', {}, String(opp ? s.sc[opp.id] || 0 : 0), h('small', { text: opp ? opp.ap.name : 'Opponent' }))),
      h('p', { class: 'note', text: `You shot ${st.makes}/${st.att} from the field, ${st.makes3}/${st.att3} from three, with ${st.swish} swishes.` }),
      h('div', { class: 'row' }, again, this.btn('Menu', () => { Game.endToMenu(); this.show('hub'); }, 'ghost'))));
  },
  hideEnd() { if (this.endOpen) this.closeOverlay(); },
  opponentLeft() {
    if (this.screen !== 'hud') return; this.pauseOpen = false; this.endOpen = true; this.overlay.hidden = false; this.overlay.textContent = '';
    this.overlay.append(h('div', { class: 'modal', role: 'dialog' }, h('h2', { text: 'Opponent left' }), h('p', { class: 'note', text: 'The other player disconnected, so this game is over.' }), h('div', { class: 'row' }, this.btn('Menu', () => { Game.endToMenu(); this.show('hub'); }))));
  },

  /* ---------- HUD ---------- */
  buildHud() {
    const bug = $('bug'); bug.textContent = '';
    const side = (cls) => { const ab = h('span', { class: 'ab' }), sc = h('span', { class: 'sc', text: '0' }); bug.append(h('div', { class: 'side ' + cls }, ab, sc)); return { ab, sc }; };
    this.bugL = side(''); this.bugClock = h('b', { text: '24' }); this.bugTo = h('span', { text: '' }); this.bugMid = h('div', { class: 'mid' }, this.bugClock, this.bugTo); bug.append(this.bugMid); this.bugR = side('r');
    const stat = $('stat'); stat.textContent = ''; this.statBig = h('b'); this.statSub = h('span'); stat.append(this.statBig, this.statSub);
    $('tags').textContent = ''; this.tags.clear(); this.buildHelp();
  },
  buildHelp() { const el = $('help'); if (!el) return; el.innerHTML = Input.mode === 'pc' ? '<b>WASD</b> move · <b>Shift</b> sprint · hold <b>Space</b> shoot · <b>Q R F X</b> dribble moves · <b>E</b> grab / steal · <b>Esc</b> menu' : ''; },
  tick(dt) {
    if (this.screen === 'hud') this.hudFrame(dt);
    else if (this.lobbyTick) { this.lobbyT += dt; if (this.lobbyT > 0.3) { this.lobbyT = 0; if (this.screen === 'lobby') this.lobbyTick(); } }
  },
  hudFrame(dt) {
    const G = Game, c = this.cache, me = G.me; if (!me) return;
    const set = (key, el, v) => { if (c[key] !== v) { c[key] = v; el.textContent = v; } }, vis = (id, v) => { if (c['v' + id] !== v) { c['v' + id] = v; $(id).hidden = !v; } };
    const r = G.rules, opp = r ? G.opponentOf(me) : null;
    vis('bug', !!r);
    if (r) {
      const s = r.s, paint = (side, p, key) => { if (!p) return; const t = TEAMS[p.ap.team], k = p.id + t.id + p.ap.name; if (c[key] !== k) { c[key] = k; side.ab.textContent = p.ap.name.slice(0, 8); side.ab.style.background = t.c1; side.ab.style.color = inkOn(t.c1); } };
      paint(this.bugL, me, 'bl'); paint(this.bugR, opp, 'br');
      set('sl', this.bugL.sc, String(s.sc[me.id] || 0)); set('sr', this.bugR.sc, String(opp ? s.sc[opp.id] || 0 : 0));
      const ck = Math.max(0, Math.ceil(s.clock)); set('ck', this.bugClock, String(ck)); set('to', this.bugTo, 'TO ' + s.target);
      if (c.low !== ck <= 5) { c.low = ck <= 5; this.bugMid.classList.toggle('low', c.low); }
      const st = s.phase === 'check' ? 'Check ball' : s.phase === 'live' && s.clear ? (s.off === me.id ? 'Clear it — take the ball past the arc' : 'Defend — they have to clear it') : '';
      vis('state', !!st); if (st) set('st', $('state'), st);
    } else vis('state', false);
    // stat block
    const st = G.stats, pct = st.att ? Math.round((st.makes / st.att) * 100) + '%' : '—';
    if (G.mode === 'practice') { set('sb', this.statBig, st.makes + '/' + st.att); set('ss', this.statSub, `FG ${pct} · 3PT ${st.makes3}/${st.att3}\nStreak ${st.streak} · Best ${st.best}`); }
    else if (G.mode === 'online' && G.sub === 'shoot') { let t = `You ${st.makes}/${st.att}`; for (const p of G.players.values()) if (p !== me) t += `\n${p.ap.name} ${p.stat.m}/${p.stat.a}`; set('sb', this.statBig, Net.code && !Net.quick ? Net.code : ''); set('ss', this.statSub, t); }
    else { set('sb', this.statBig, ''); set('ss', this.statSub, st.att ? `FG ${st.makes}/${st.att} · ${pct}` : ''); }
    // toast + shot feedback
    const tv = G.toast.t > 0 && !!G.toast.msg; vis('toast', tv); if (tv) set('tm', $('toast'), G.toast.msg);
    const f = G.fb, fv = f.t > 0; vis('fb', fv);
    if (fv) { set('f1', $('fbRel'), f.rel); set('f2', $('fbSub'), f.sub); set('f3', $('fbRes'), f.res); if (c.fc !== f.cls) { c.fc = f.cls; $('fbRel').className = f.cls; } if (c.fr !== f.resCls) { c.fr = f.resCls; $('fbRes').className = f.resCls; } }
    // shot meter
    const m = G.meter, mv = Store.data.settings.meter && (m.on || m.flash > 0); vis('meter', mv);
    if (mv) {
      const el = $('meter'), span = 1.3; el.style.left = Math.round(m.x) + 'px'; el.style.top = Math.round(m.y) + 'px';
      $('meterFill').style.height = clamp((m.u / span) * 100, 0, 100) + '%';
      const lo = clamp((m.c - m.hw) / span, 0, 1), hi = clamp((m.c + m.hw) / span, 0, 1), w = $('meterWin'); w.style.bottom = lo * 100 + '%'; w.style.height = Math.max(3, (hi - lo) * 100) + '%';
      const cls = m.flash > 0 && !m.on ? m.cls : m.flash > 0 ? m.cls : ''; if (c.mc !== cls) { c.mc = cls; el.className = cls; }
    }
    // prompts + touch labels
    const near = G.nearRack(me) && !me.ball, canSteal = !!(r && opp && opp.ball && !me.ball), touch = Input.mode === 'mobile';
    const pr = near ? (touch ? 'Tap GRAB for a ball' : '<b>E</b> — grab a ball') : G.hasRack() && !me.ball && !G.balls.some((b) => b.state === 'free') ? 'Head to the ball rack' : '';
    vis('prompt', !!pr); if (pr && c.pr !== pr) { c.pr = pr; $('prompt').innerHTML = pr; }
    if (this.helpT > 0) { this.helpT -= dt; if (this.helpT <= 0) $('help').textContent = ''; }
    if (touch) {
      set('b1', $('bShoot'), me.ball ? 'Shoot' : 'Jump'); set('b2', $('bGrab'), canSteal ? 'Steal' : 'Grab');
      const dis = (id, v) => { if (c['d' + id] !== v) { c['d' + id] = v; $(id).disabled = v; } };
      dis('bGrab', !(near || canSteal)); dis('bCross', !me.ball); dis('bSpin', !me.ball); dis('bStep', !me.ball);
    }
    // name tags over other players
    const seen = new Set();
    for (const p of G.players.values()) {
      if (p === me) continue; seen.add(p.id); let el = this.tags.get(p.id);
      if (!el) { el = h('span', { text: p.ap.name }); $('tags').append(el); this.tags.set(p.id, el); }
      if (el.textContent !== p.ap.name) el.textContent = p.ap.name;
      _g3.set(p.pos.x, p.rig.dims.H + 0.22 + p.rig.group.position.y, p.pos.z).project(G.cam);
      const on = _g3.z < 1 && Math.abs(_g3.x) < 1.1; el.hidden = !on;
      if (on) { el.style.left = Math.round((_g3.x * 0.5 + 0.5) * App.w) + 'px'; el.style.top = Math.round((-_g3.y * 0.5 + 0.5) * App.h) + 'px'; }
    }
    for (const [id, el] of this.tags) if (!seen.has(id)) { el.remove(); this.tags.delete(id); }
  },
};

/* ---------- 90-main.js ---------- */
/* ============================================================
   App — renderer, quality presets, main loop, boot
   ============================================================ */
const App = {
  renderer: null, scene: null, cam: null, w: 1, h: 1, q: null, qName: '', last: 0, slowT: 0, frames: 0,
  QUALITY: {
    low: { shadows: false, shadowPx: 0, floorPx: 1024, aniso: 2, pr: 1, lights: 1 },
    med: { shadows: true, shadowPx: 1024, floorPx: 2048, aniso: 4, pr: 1.5, lights: 1 },
    high: { shadows: true, shadowPx: 2048, floorPx: 2048, aniso: 8, pr: 2, lights: 2 },
  },
  setQuality(pref, rebuild) {
    const name = pref !== 'auto' ? pref : Input.isTouchDevice() || Math.min(window.innerWidth, window.innerHeight) < 560 ? 'med' : 'high';
    this.qName = name; this.q = Object.assign({}, this.QUALITY[name] || this.QUALITY.med);
    this.q.aniso = Math.min(this.q.aniso, this.renderer.capabilities.getMaxAnisotropy());
    this.renderer.shadowMap.enabled = this.q.shadows; this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.q.pr)); this.resize();
    if (rebuild) {
      const key = Game.courtKey; Game.courtKey = '';
      if (Net.active && !Net.isHost && Court.cfg) Game.buildCourt(Court.cfg, Court.team.id); else Game.buildCourt();
      if (Net.active && !Net.isHost) Game.courtKey = key;
      this.scene.traverse((o) => { const ms = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : []; ms.forEach((m) => { m.needsUpdate = true; }); });
    }
  },
  resize() {
    const r = $('app').getBoundingClientRect(), w = Math.max(1, Math.round(r.width)), hh = Math.max(1, Math.round(r.height));
    if (w === this.w && hh === this.h && this.sized) return; this.sized = true; this.w = w; this.h = hh;
    this.renderer.setSize(w, hh, false); this.cam.aspect = w / hh; this.cam.updateProjectionMatrix();
    if (Game.mode === 'menu' && UI.screen) { const v = { title: 'hub', hub: 'hub', team: 'body', court: 'court', settings: 'hub', online: 'hub', lobby: 'hub' }[UI.screen]; if (v) Game.setMenuView(v); }
  },
  boot() {
    Store.load();
    try { this.renderer = new THREE.WebGLRenderer({ canvas: $('gl'), antialias: true, powerPreference: 'high-performance' }); }
    catch (e) { $('ui').append(h('div', { class: 'panel center' }, h('h2', { text: 'Graphics unavailable' }), h('p', { class: 'note', text: 'This browser could not start WebGL, which the game needs to draw the court. Try another browser or turn on hardware acceleration.' }))); return; }
    this.renderer.outputEncoding = THREE.sRGBEncoding; this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.scene = new THREE.Scene(); this.cam = new THREE.PerspectiveCamera(46, 1, 0.1, 420);
    this.setQuality(Store.data.settings.quality, false);
    Input.init(); Input.applyMode(Store.data.settings.controls); Sfx.setVolume(Store.data.settings.volume);
    Game.init(this.scene, this.cam); UI.init(); Game.buildCourt(); Game.enterMenu(); UI.show('title');
    Game.camPos.set(3, 2.2, 14); Game.cam.position.copy(Game.camPos);
    window.addEventListener('resize', () => this.resize());
    if (window.ResizeObserver) new ResizeObserver(() => this.resize()).observe($('app'));
    // jersey + court lettering is drawn to canvas, so redraw once the web fonts have arrived
    if (document.fonts && document.fonts.load) {
      Promise.all(JERSEY_FONTS.map((f) => document.fonts.load(`${f.w} 40px ${f.css.split(',')[0]}`))).then(() => {
        for (const p of Game.players.values()) p.rig.refreshJersey();
        if (Game.mode === 'menu') { Game.courtKey = ''; Game.buildCourt(); }
      }).catch(() => {});
    }
    Net.detect();
    window.addEventListener('pointerdown', () => Sfx.init(), { once: true });
    requestAnimationFrame((t) => this.frame(t));
  },
  frame(t) {
    requestAnimationFrame((n) => this.frame(n));
    const dt = Math.min(0.05, Math.max(0.001, (t - (this.last || t)) / 1000)); this.last = t;
    Game.update(dt);
    Net.tick(performance.now()); if (Net.active && Game.mode !== 'online') Online.lobby();
    UI.tick(dt);
    this.renderer.render(this.scene, this.cam);
    // auto quality: if the device can't hold ~28 fps, drop a level once
    if (Store.data.settings.quality === 'auto' && this.qName !== 'low' && !document.hidden) {
      this.frames++; this.slowT += dt > 0.036 ? dt : -dt * 0.5; if (this.slowT < 0) this.slowT = 0;
      if (this.frames > 120 && this.slowT > 2.5) { this.slowT = 0; this.frames = 0; this.setQuality(this.qName === 'high' ? 'med' : 'low', true); }
    }
  },
};
window.__hcp = { App, Game, Net, Online, Store, Court, UI, Input, Sfx, Ball, stepBall, solveShot, BallObj, COURT, HOOP };
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => App.boot()); else App.boot();

})();
