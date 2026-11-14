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
