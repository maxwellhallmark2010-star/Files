'use strict';
const T = THREE, TAU = Math.PI * 2, V = T.Vector3;
const $ = id => document.getElementById(id);
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;

let seed = 11;
const rnd = (a = 1, b) => { seed = (seed * 16807) % 2147483647; const r = seed / 2147483647; return b === undefined ? r * a : a + r * (b - a); };

function noise(x, z) {
  const xi = Math.floor(x), zi = Math.floor(z), h = (i, j) => { const s = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return s - Math.floor(s); };
  const u = smooth(0, 1, x - xi), v = smooth(0, 1, z - zi);
  return lerp(lerp(h(xi, zi), h(xi + 1, zi), u), lerp(h(xi, zi + 1), h(xi + 1, zi + 1), u), v);
}

// ---------- mountain layout ----------
// A cone, so any path at radius r sits naturally at height cone(r).
const TURNS = 3.5, R_BASE = 425, R_TOP = 60, PEAK = 180;
const GAP = (R_BASE - R_TOP) / TURNS;                       // radial distance between road loops
const cone = r => r < 45 ? PEAK + 14 * (1 - r / 45) : PEAK * clamp((R_BASE - r) / (R_BASE - 45), 0, 1);
const roadR = turn => R_BASE - GAP * turn;
const polar = (r, turn) => ({ x: Math.cos(turn * TAU) * r, z: Math.sin(turn * TAU) * r });

// resample a parametric curve to evenly spaced points
function path(fn, step = 2) {
  const raw = [];
  for (let i = 0; i <= 3000; i++) raw.push(fn(i / 3000));
  const pts = [raw[0]];
  let last = raw[0];
  for (const p of raw) if (Math.hypot(p.x - last.x, p.z - last.z) >= step) { pts.push(p); last = p; }
  return pts;
}

const road = path(t => { const p = polar(roadR(t * TURNS), t * TURNS); p.y = cone(Math.hypot(p.x, p.z)); return p; });

// ---------- terrain grid ----------
const HALF = 480, CELL = 3.2, N = Math.round(HALF * 2 / CELL) + 1;
const height = new Float32Array(N * N), clearance = new Float32Array(N * N).fill(99);
for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
  const x = i * CELL - HALF, z = j * CELL - HALF, r = Math.hypot(x, z);
  height[j * N + i] = cone(r) + (noise(x / 38, z / 38) - .5) * 11 + (noise(x / 11, z / 11) - .5) * 2.4 + (r > 440 ? (r - 440) * .12 * noise(x / 90, z / 90) : 0);
}

// flatten the grid toward a set of points; `half` marks how much of it is clear of trees
function carve(pts, half, flat, blend) {
  const dist = new Float32Array(N * N).fill(1e9), target = new Float32Array(N * N), reach = Math.ceil(blend / CELL);
  for (const p of pts) {
    const ci = Math.round((p.x + HALF) / CELL), cj = Math.round((p.z + HALF) / CELL);
    for (let j = cj - reach; j <= cj + reach; j++) for (let i = ci - reach; i <= ci + reach; i++) {
      if (i < 0 || j < 0 || i >= N || j >= N) continue;
      const d = Math.hypot(i * CELL - HALF - p.x, j * CELL - HALF - p.z), k = j * N + i;
      if (d < dist[k]) { dist[k] = d; target[k] = p.y; }
    }
  }
  for (let k = 0; k < N * N; k++) if (dist[k] < blend) {
    height[k] = lerp(height[k], target[k], 1 - smooth(flat, blend, dist[k]));
    clearance[k] = Math.min(clearance[k], dist[k] - half);
  }
}

function sample(grid, x, z) {                               // matches the mesh triangles exactly
  const fx = clamp((x + HALF) / CELL, 0, N - 1.001), fz = clamp((z + HALF) / CELL, 0, N - 1.001);
  const i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, k = j * N + i;
  const a = grid[k], b = grid[k + 1], c = grid[k + N], d = grid[k + N + 1];
  return u + v < 1 ? a + (b - a) * u + (c - a) * v : d + (c - d) * (1 - u) + (b - d) * (1 - v);
}
const ground = (x, z) => sample(height, x, z);

// bike trails: cut from one road loop up to the next, with wiggles and kicker jumps
const nearRoad = p => road.reduce((best, q) => { const d = (q.x - p.x) ** 2 + (q.z - p.z) ** 2; return d < best.d ? { d, y: q.y } : best; }, { d: 1e9, y: 0 });
const trails = [[.08, .34], [.55, .4], [1.02, .45], [1.6, .38], [2.05, .42]].map(([from, span], n) => {
  const pts = path(u => {
    const turn = from + span * u;
    return polar(roadR(turn) - GAP * smooth(0, 1, u) + Math.sin(u * Math.PI * (5 + n % 3)) * 11 * Math.sin(u * Math.PI), turn);
  });
  pts.forEach((p, i) => {
    const near = nearRoad(p), w = smooth(10, 30, Math.sqrt(near.d));
    const kick = [.33, .66].reduce((s, f) => { const d = (i - f * pts.length) * 2; return s + (d > -12 && d < 2 ? 1.8 * smooth(-12, 2, d) : 0); }, 0);
    p.y = lerp(near.y, cone(Math.hypot(p.x, p.z)) + kick, w);
  });
  return pts;
});
const summit = path(u => { const p = polar(lerp(R_TOP, 6, u), TURNS + u * 1.25); p.y = cone(Math.hypot(p.x, p.z)); return p; });

const landmarks = [
  ['Ranger Cabin', .3], ['Campsite', .8], ['Stone Circle', 1.3], ['Old Ruins', 1.85],
  ['Mirror Pond', 2.3], ['Fire Tower', .02], ['Giant Cedar', 2.75], ['Summit Flag', null],
].map(([name, turn]) => {
  const p = turn === null ? { x: 0, z: 0 } : polar(name === 'Fire Tower' ? R_BASE + 30 : roadR(turn) - GAP / 2, turn);
  p.y = turn === null ? PEAK + 13 : cone(Math.hypot(p.x, p.z));
  return { name, x: p.x, y: p.y, z: p.z, found: false };
});

for (const l of landmarks) carve([l], 11, l.name === 'Summit Flag' ? 6 : 10, 20);
for (const t of trails) carve(t, 2.2, 4.5, 11);
carve(summit, 2, 4.5, 11);
carve(road, 6.5, 9.5, 22);
carve([road[0], road[road.length - 1]], 12, 12, 22);       // turnaround pads

// ---------- renderer, sky, light ----------
const touch = matchMedia('(pointer: coarse)').matches;
document.body.classList.toggle('touch', touch);
const renderer = new T.WebGLRenderer({ canvas: $('view'), antialias: !touch, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
const scene = new T.Scene(), SKY = 0xbfdcf0;
scene.background = new T.Color(SKY);
scene.fog = new T.Fog(SKY, 90, touch ? 480 : 620);
const camera = new T.PerspectiveCamera(72, 1, .1, 1200);
camera.rotation.order = 'YXZ';
scene.add(camera, new T.HemisphereLight(0xdfefff, 0x5a6b3a, .85));
const sun = new T.DirectionalLight(0xfff0d0, .85);
sun.position.set(120, 200, 60);
scene.add(sun);
function resize() {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.fov = camera.aspect < 1 ? 84 : 72;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();

// ---------- meshes ----------
const flatMat = new T.MeshLambertMaterial({ vertexColors: true });

// merge coloured primitives into one geometry: parts = [geometry, colour, x, y, z, rx, ry, rz]
function merge(parts) {
  const pos = [], nor = [], col = [];
  for (const [g, color, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0] of parts) {
    const q = g.index ? g.toNonIndexed() : g.clone(), c = new T.Color(color);
    q.applyMatrix4(new T.Matrix4().compose(new V(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz)), new V(1, 1, 1)));
    pos.push(...q.attributes.position.array);
    nor.push(...q.attributes.normal.array);
    for (let i = 0; i < q.attributes.position.count; i++) col.push(c.r, c.g, c.b);
  }
  const out = new T.BufferGeometry();
  [['position', pos], ['normal', nor], ['color', col]].forEach(([n, a]) => out.setAttribute(n, new T.Float32BufferAttribute(a, 3)));
  return out;
}
const box = (w, h, d) => new T.BoxGeometry(w, h, d);
const cyl = (a, b, h, s = 7) => new T.CylinderGeometry(a, b, h, s);
const cone3 = (r, h, s = 7) => new T.ConeGeometry(r, h, s);
const ball = r => new T.IcosahedronGeometry(r, 0);
function add(geo, x = 0, y = 0, z = 0, mat = flatMat) {
  const m = new T.Mesh(geo, mat);
  m.position.set(x, y, z);
  scene.add(m);
  return m;
}

{ // terrain, in chunks so off-screen parts are culled
  const CH = 30, grass = new T.Color(0x5d8a3a), dry = new T.Color(0x93954a), rock = new T.Color(0x7d766c), snow = new T.Color(0xdde6ee), dirt = new T.Color(0x8a6f4a), c = new T.Color();
  for (let cz = 0; cz < N - 1; cz += CH) for (let cx = 0; cx < N - 1; cx += CH) {
    const w = Math.min(CH, N - 1 - cx), h = Math.min(CH, N - 1 - cz), pos = [], col = [], idx = [];
    for (let j = 0; j <= h; j++) for (let i = 0; i <= w; i++) {
      const gi = cx + i, gj = cz + j, k = gj * N + gi, x = gi * CELL - HALF, z = gj * CELL - HALF, y = height[k];
      const slope = Math.hypot(height[k + (gi < N - 1 ? 1 : 0)] - y, height[k + (gj < N - 1 ? N : 0)] - y) / CELL;
      c.copy(grass).lerp(dry, noise(x / 25, z / 25));
      c.lerp(rock, smooth(.75, 1.25, slope));
      c.lerp(dirt, 1 - smooth(0, 2.5, clearance[k]));
      c.lerp(snow, smooth(150, 172, y + noise(x / 14, z / 14) * 14));
      pos.push(x, y, z); col.push(c.r, c.g, c.b);
    }
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const a = j * (w + 1) + i, b = a + 1, d = a + w + 1;
      idx.push(a, d, b, b, d, d + 1);
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new T.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    add(g, 0, 0, 0, new T.MeshLambertMaterial({ vertexColors: true }));
  }
}

const tangent = (pts, i) => {
  const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
  return { x: (b.x - a.x) / l, z: (b.z - a.z) / l, slope: (b.y - a.y) / l };
};
function ribbon(pts, from, to, color, lift, dashed) {       // strip between two sideways offsets
  const pos = [], idx = [], across = Math.ceil((to - from) / 2.5);
  pts.forEach((p, i) => {
    const t = tangent(pts, i);
    for (let a = 0; a <= across; a++) {
      const o = lerp(from, to, a / across), x = p.x - t.z * o, z = p.z + t.x * o;
      pos.push(x, ground(x, z) + lift, z);
    }
    if (i < pts.length - 1 && !(dashed && i % 4 > 1)) for (let a = 0; a < across; a++) {
      const v = i * (across + 1) + a, n = v + across + 1;
      idx.push(v, v + 1, n, v + 1, n + 1, n);
    }
  });
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  add(g, 0, 0, 0, new T.MeshLambertMaterial({ color, side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -lift * 20, polygonOffsetUnits: -4 }));
}
ribbon(road, -5, 5, 0x45484d, .18);
ribbon(road, -.15, .15, 0xf3c623, .25, true);
for (const e of [-4.7, 4.45]) ribbon(road, e, e + .25, 0xeeeeee, .24);
for (const t of trails) ribbon(t, -1.4, 1.4, 0xa5713f, .14);
ribbon(summit, -1.1, 1.1, 0xb79a72, .14);

// instanced scatter, split into map tiles for culling
const scattered = [];
function scatter(geo, spots, mat = flatMat) {
  const tiles = new Map(), o = new T.Object3D();
  for (const s of spots) { const k = Math.floor(s.x / 160) + ',' + Math.floor(s.z / 160); (tiles.get(k) || tiles.set(k, []).get(k)).push(s); }
  for (const list of tiles.values()) {
    const g = geo.clone(), m = new T.InstancedMesh(g, mat, list.length), box3 = new T.Box3();
    list.forEach((s, i) => {
      o.position.set(s.x, s.y, s.z); o.rotation.y = s.r; o.scale.setScalar(s.s); o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
      box3.expandByPoint(o.position);
    });
    box3.expandByScalar(14);
    g.boundingSphere = box3.getBoundingSphere(new T.Sphere());   // r128-style instanced culling
    m.boundingSphere = g.boundingSphere;
    scene.add(m);
    scattered.push(m);
  }
}
const spot = (x, z, s) => ({ x, z, y: ground(x, z) - .2, s, r: rnd(TAU) });
const solids = new Map();                                    // trunks and boulders you bump into
const solid = (x, z, r) => { const k = (x >> 3) + ',' + (z >> 3); (solids.get(k) || solids.set(k, []).get(k)).push({ x, z, r }); };
{
  const pines = [], oaks = [], rocks = [], tufts = [], flowers = [];
  for (let n = 0; n < (touch ? 7000 : 13000); n++) {
    const x = rnd(-470, 470), z = rnd(-470, 470), s = rnd(.7, 1.5), y = ground(x, z);
    if (sample(clearance, x, z) < 3 || y > 162 || noise(x / 60 + 9, z / 60) < .3) continue;
    (y > 60 || rnd() < .65 ? pines : oaks).push(spot(x, z, s));
    solid(x, z, .45 * s);
  }
  for (let n = 0; n < 900; n++) {
    const x = rnd(-460, 460), z = rnd(-460, 460), s = rnd(.4, 2);
    if (sample(clearance, x, z) < 3) continue;
    rocks.push(spot(x, z, s));
    if (s > .9) solid(x, z, s * .9);
  }
  // undergrowth hugs the paths, where you actually see it
  for (const pts of [road, summit, ...trails]) pts.forEach((p, i) => {
    for (let n = 0; n < 2; n++) {
      const x = p.x + rnd(-16, 16), z = p.z + rnd(-16, 16);
      if (sample(clearance, x, z) > .4 && ground(x, z) < 160) (i % 9 ? tufts : flowers).push(spot(x, z, rnd(.6, 1.3)));
    }
  });
  scatter(merge([[cyl(.22, .35, 2.4), 0x5b3d26, 0, 1.2], [cone3(2.3, 3.6), 0x2f5d33, 0, 3.4], [cone3(1.8, 3.2), 0x376b39, 0, 5.1], [cone3(1.1, 2.6), 0x437a3f, 0, 6.7]]), pines);
  scatter(merge([[cyl(.25, .4, 3), 0x6a4a2e, 0, 1.5], [ball(2.2), 0x5f8f34, 0, 4.2], [ball(1.5), 0x739f3a, 1.2, 3.6, .5], [ball(1.4), 0x4f7f2e, -1.1, 3.8, -.6]]), oaks);
  scatter(merge([[ball(1), 0x8b867d, 0, .3]]), rocks);
  scatter(merge([[cone3(.12, .8, 3), 0x86ad45, 0, .4], [cone3(.1, .6, 3), 0x75a03c, .2, .3, .1, 0, 0, -.35], [cone3(.1, .65, 3), 0x9ab952, -.18, .32, -.12, 0, 0, .35]]), tufts);
  scatter(merge([[cyl(.03, .03, .5, 3), 0x4d7a30, 0, .25], [ball(.14), 0xf2d43a, 0, .55], [ball(.11), 0xd94f8a, .3, .42, .15]]), flowers);
}

// trail flags and roadside guard posts
{
  const flags = [], posts = [];
  for (const t of trails) t.forEach((p, i) => { if (i % 14 === 3 && nearRoad(p).d > 130) { const d = tangent(t, i); flags.push(spot(p.x - d.z * 2.1, p.z + d.x * 2.1, 1)); } });
  road.forEach((p, i) => { if (i % 5 === 0 && i > 8) { const d = tangent(road, i), x = p.x * (1 + 6.2 / Math.hypot(p.x, p.z)), z = p.z * (1 + 6.2 / Math.hypot(p.x, p.z)); if (sample(clearance, x, z) > -1.5 && d) posts.push(spot(x, z, 1)); } });
  scatter(merge([[cyl(.06, .06, 1.6, 5), 0x6b4a2a, 0, .8], [box(.5, .34, .06), 0xff7a18, .26, 1.45]]), flags);
  scatter(merge([[box(.18, 1, .18), 0xe9e9e9, 0, .5], [box(.2, .16, .2), 0xc0392b, 0, .85]]), posts);
}

// ---------- landmarks ----------
const fire = [];
function landmark(l) {
  const parts = [], wood = 0x7a4f2c, stone = 0x9a958b;
  const at = (...p) => parts.push(p);
  if (l.name === 'Ranger Cabin') {
    at(box(7, 3.4, 5), wood, 0, 1.7); at(cyl(3.6, 3.6, 7.6, 3), 0x8e3b2a, 0, 4.9, 0, 0, 0, Math.PI / 2);
    at(box(1.2, 2.2, .2), 0x3b2616, 0, 1.1, 2.55); for (const x of [-2.2, 2.2]) at(box(1.2, 1, .2), 0xffdf85, x, 2, 2.55);
    solid(l.x - 2, l.z, 2.8); solid(l.x + 2, l.z, 2.8);
  } else if (l.name === 'Campsite') {
    for (const x of [-4, 4]) { at(cone3(2.4, 2.6, 4), x < 0 ? 0xd9722c : 0x2d7f9d, x, 1.3, -1, 0, Math.PI / 4); solid(l.x + x, l.z - 1, 1.7); }
    for (let a = 0; a < 8; a++) at(ball(.3), stone, Math.cos(a * .785), .15, 2 + Math.sin(a * .785));
    at(cyl(.15, .15, 1.6), wood, 0, .25, 2, Math.PI / 2, 0, .6); at(cyl(.15, .15, 1.6), wood, 0, .25, 2, Math.PI / 2, 0, -.6);
    for (const x of [0, .3, -.3]) fire.push(add(merge([[cone3(.35, 1.1, 5), x ? 0xff8a1e : 0xffd23c, 0, .55]]), l.x + x, l.y + .2, l.z + 2, new T.MeshBasicMaterial({ vertexColors: true })));
  } else if (l.name === 'Stone Circle') {
    for (let a = 0; a < 9; a++) { const x = Math.cos(a * .698) * 6, z = Math.sin(a * .698) * 6; at(box(1.2, 3 + a % 3, .8), stone, x, 1.5, z, 0, -a * .698, (a % 2 - .5) * .12); solid(l.x + x, l.z + z, .8); }
  } else if (l.name === 'Old Ruins') {
    for (let i = 0; i < 6; i++) { const x = (i % 3 - 1) * 4, z = i < 3 ? -3 : 3, h = 2 + (i * 7) % 5; at(cyl(.6, .7, h, 9), 0xc9c1ac, x, h / 2, z); solid(l.x + x, l.z + z, .8); }
    at(box(9, .8, 1.3), 0xbdb49d, -.5, .4, 0, 0, .35);
  } else if (l.name === 'Mirror Pond') {
    at(cyl(8.5, 8.5, .1, 24), 0x3f93c4, 0, .12);
    for (let a = 0; a < 18; a++) at(ball(.7), stone, Math.cos(a * .35) * 8.8, .1, Math.sin(a * .35) * 8.8);
  } else if (l.name === 'Fire Tower') {
    for (const x of [-2, 2]) for (const z of [-2, 2]) { at(cyl(.2, .3, 14), wood, x, 7, z); solid(l.x + x, l.z + z, .4); }
    at(box(6, .4, 6), wood, 0, 12); at(box(4.6, 2.4, 4.6), 0xb5482f, 0, 13.4); at(cone3(4.4, 2.2, 4), 0x444444, 0, 15.7, 0, 0, Math.PI / 4);
  } else if (l.name === 'Giant Cedar') {
    at(cyl(1.4, 2.4, 12, 10), 0x6e3f27, 0, 6);
    for (let i = 0; i < 5; i++) at(cone3(9 - i * 1.4, 7, 10), 0x2c5a38, 0, 11 + i * 3.6);
    solid(l.x, l.z, 2.3);
  } else {
    at(cyl(.15, .2, 9), 0xdddddd, 0, 4.5); at(box(3.2, 2, .1), 0xd8262c, 1.7, 7.9);
    for (let a = 0; a < 5; a++) at(ball(.7 - a * .08), stone, a % 2 * .3, .3 + a * .5, 1.6);
    solid(l.x, l.z, .4);
  }
  add(merge(parts), l.x, l.y, l.z);
}
landmarks.forEach(landmark);

// clouds and far ridges
for (let i = 0; i < 26; i++) {
  const m = add(merge([[ball(14), 0xffffff], [ball(10), 0xffffff, 14, -2, 3], [ball(9), 0xffffff, -13, -3, -2]]), rnd(-600, 600), rnd(230, 300), rnd(-600, 600), new T.MeshBasicMaterial({ color: 0xf6fbff }));
  m.scale.y = .4;
}
for (let i = 0; i < 16; i++) {
  const a = i / 16 * TAU, h = rnd(90, 210);
  add(merge([[cone3(h * 1.2, h, 6), 0x6f8fa6, 0, h / 2]]), Math.cos(a) * 720, -5, Math.sin(a) * 720, new T.MeshBasicMaterial({ color: new T.Color(0x86a9c4), fog: false }));
}

// ---------- traffic ----------
const PAINT = [0xd33b32, 0x2f6fd6, 0xf2b01e, 0xf4f4f4, 0x2b2f36, 0x2f9e62, 0x8a4fc4];
const cars = Array.from({ length: 16 }, (_, i) => {
  const paint = PAINT[i % PAINT.length], truck = i % 5 === 4, parts = [
    [box(2.1, .7, 4.4), paint, 0, .85], [box(1.9, .72, truck ? 1.5 : 2.3), 0x9fd0e8, 0, 1.55, truck ? -.9 : .2],
    [box(1.95, .1, truck ? 1.55 : 2.35), paint, 0, 1.95, truck ? -.9 : .2]];
  for (const x of [-1.05, 1.05]) for (const z of [-1.45, 1.45]) parts.push([cyl(.45, .45, .34, 10), 0x17181a, x, .45, z, 0, 0, Math.PI / 2]);
  for (const x of [-.7, .7]) parts.push([box(.4, .2, .08), 0xfff6c0, x, .95, -2.22], [box(.4, .2, .08), 0xe02020, x, .95, 2.22]);
  const mesh = add(merge(parts));
  mesh.rotation.order = 'YXZ';
  return { mesh, color: '#' + paint.toString(16).padStart(6, '0'), dir: i % 2 ? -1 : 1, s: (i + .5) / 16 * (road.length - 1), max: rnd(9, 14), v: 0, honk: 0 };
});

function moveCars(dt) {
  const end = road.length - 1;
  for (const c of cars) {
    const fx = -Math.sin(c.mesh.rotation.y), fz = -Math.cos(c.mesh.rotation.y);
    const dx = player.x - c.mesh.position.x, dz = player.z - c.mesh.position.z;
    const ahead = dx * fx + dz * fz, side = Math.abs(dx * fz - dz * fx);
    const blocked = ahead > 0 && ahead < 14 && side < 2.2 && Math.abs(player.y - c.mesh.position.y) < 4;
    const queued = cars.some(o => o !== c && o.dir === c.dir && (o.s - c.s) * c.dir > 0 && (o.s - c.s) * c.dir < 5);
    c.v += clamp((blocked || queued ? 0 : c.max) - c.v, -20 * dt, 4 * dt);
    if (blocked && performance.now() > c.honk) { c.honk = performance.now() + 3000; beep(330, .35); }
    c.s += c.dir * c.v * dt / 2;                             // road points are 2 m apart
    if (c.s >= end || c.s <= 0) { c.s = clamp(c.s, 0, end); c.dir *= -1; }
    const i = Math.min(end - 1, c.s | 0), f = c.s - i, a = road[i], b = road[i + 1], t = tangent(road, i);
    const tx = t.x * c.dir, tz = t.z * c.dir, x = lerp(a.x, b.x, f) - tz * 2.4, z = lerp(a.z, b.z, f) + tx * 2.4;
    c.mesh.position.set(x, ground(x, z) + .18, z);
    c.mesh.rotation.set(Math.atan(t.slope * c.dir), Math.atan2(-tx, -tz), 0);
    if (Math.hypot(x - player.x, z - player.z) < 2 && Math.abs(player.y - c.mesh.position.y) < 2) {   // nudge aside
      const k = dx * fz - dz * fx > 0 ? 1 : -1;
      player.x += fz * k * 12 * dt; player.z -= fx * k * 12 * dt;
    }
  }
}

// ---------- handlebars (child of the camera) ----------
const handlebars = new T.Mesh(merge([
  [cyl(.022, .022, .78), 0x222222, 0, 0, 0, 0, 0, Math.PI / 2], [cyl(.032, .032, .15), 0x111111, -.39, 0, 0, 0, 0, Math.PI / 2],
  [cyl(.032, .032, .15), 0x111111, .39, 0, 0, 0, 0, Math.PI / 2], [cyl(.035, .035, .5), 0x1f8f5f, 0, -.22, -.06, .25],
  [cyl(.028, .028, .5), 0xc9c9c9, -.07, -.55, -.2, .4], [cyl(.028, .028, .5), 0xc9c9c9, .07, -.55, -.2, .4],
  [new T.TorusGeometry(.33, .045, 6, 20), 0x151515, 0, -.85, -.32, 0, Math.PI / 2], [box(.11, .05, .08), 0x333333, 0, .02, 0],
]), flatMat);
handlebars.visible = false;
camera.add(handlebars);

// ---------- player and input ----------
const start = road[12];
const player = { x: start.x + 3, z: start.z, y: ground(start.x + 3, start.z), vy: 0, yaw: Math.PI, pitch: 0, speed: 0, bike: false, air: false, bob: 0 };
const keys = {}, stick = { id: null, x: 0, y: 0, ox: 0, oy: 0 };
let look = null, run = false, jump = false, playing = false, audio;

function beep(freq, len, vol = .08) {
  if (!audio) return;
  const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime;
  o.type = 'triangle'; o.frequency.value = freq;
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + len);
  o.connect(g).connect(audio.destination); o.start(); o.stop(t + len);
}
let toastTimer;
function toast(text) {
  $('toast').textContent = text; $('toast').style.opacity = 1;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => $('toast').style.opacity = 0, 2600);
}
function toggleBike() {
  player.bike = !player.bike; handlebars.visible = player.bike;
  $('bBike').textContent = player.bike ? 'WALK' : 'BIKE';
  toast(player.bike ? 'On your bike' : 'Walking');
}
function toRoad() {
  const i = road.reduce((b, p, n) => Math.hypot(p.x - player.x, p.z - player.z) < Math.hypot(road[b].x - player.x, road[b].z - player.z) ? n : b, 0);
  const t = tangent(road, i);
  player.x = road[i].x - t.z * 4.2; player.z = road[i].z + t.x * 4.2; player.y = ground(player.x, player.z);
  player.yaw = Math.atan2(-t.x, -t.z); player.speed = player.vy = 0;
}

$('go').onclick = () => {
  $('menu').style.display = 'none'; playing = true;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (AC) { audio = audio || new AC(); audio.resume(); }
  if (!touch && $('view').requestPointerLock) $('view').requestPointerLock();
};
addEventListener('keydown', e => {
  keys[e.code] = true;
  if (e.code === 'Space') { jump = true; e.preventDefault(); }
  if (e.repeat) return;
  if (e.code === 'KeyB') toggleBike();
  if (e.code === 'KeyR') toRoad();
  if (e.code === 'KeyM') $('map').classList.toggle('big');
});
addEventListener('keyup', e => keys[e.code] = false);
addEventListener('blur', () => { for (const k in keys) keys[k] = false; });
const turnBy = (dx, dy, k) => { player.yaw -= dx * k; player.pitch = clamp(player.pitch - dy * k, -1.35, 1.35); };

const view = $('view');
const showStick = on => {
  $('stick').style.display = $('nub').style.display = on ? 'block' : 'none';
  if (!on) return;
  Object.assign($('stick').style, { left: stick.ox - 60 + 'px', top: stick.oy - 60 + 'px' });
  Object.assign($('nub').style, { left: stick.ox + stick.x * 55 - 26 + 'px', top: stick.oy + stick.y * 55 - 26 + 'px' });
};
view.addEventListener('pointerdown', e => {
  view.setPointerCapture && e.pointerType !== 'mouse' && view.setPointerCapture(e.pointerId);
  if (e.pointerType === 'mouse') { if (playing && view.requestPointerLock) view.requestPointerLock(); look = { id: e.pointerId, x: e.clientX, y: e.clientY }; }
  else if (e.clientX < innerWidth / 2 && stick.id === null) { Object.assign(stick, { id: e.pointerId, ox: e.clientX, oy: e.clientY, x: 0, y: 0 }); showStick(true); }
  else look = { id: e.pointerId, x: e.clientX, y: e.clientY };
});
addEventListener('pointermove', e => {
  if (document.pointerLockElement) return turnBy(e.movementX, e.movementY, .0023);
  if (e.pointerId === stick.id) {
    const dx = (e.clientX - stick.ox) / 55, dy = (e.clientY - stick.oy) / 55, l = Math.max(1, Math.hypot(dx, dy));
    stick.x = dx / l; stick.y = dy / l; showStick(true);
  } else if (look && e.pointerId === look.id) {
    turnBy(e.clientX - look.x, e.clientY - look.y, .0055);
    look.x = e.clientX; look.y = e.clientY;
  }
});
const release = e => {
  if (e.pointerId === stick.id) { stick.id = null; stick.x = stick.y = 0; showStick(false); }
  if (look && e.pointerId === look.id) look = null;
};
addEventListener('pointerup', release);
addEventListener('pointercancel', release);
const press = (id, fn) => $(id).addEventListener('pointerdown', e => { e.preventDefault(); fn(); });
press('bJump', () => jump = true);
press('bBike', toggleBike);
press('bRoad', toRoad);
press('bRun', () => { run = !run; $('bRun').classList.toggle('on', run); });
$('map').addEventListener('pointerdown', () => $('map').classList.toggle('big'));

function movePlayer(dt) {
  let mx = stick.x + (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0);
  let mz = -stick.y + (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0);
  const len = Math.max(1, Math.hypot(mx, mz)); mx /= len; mz /= len;
  const fx = -Math.sin(player.yaw), fz = -Math.cos(player.yaw), fast = run || keys.ShiftLeft || keys.ShiftRight;
  let vx, vz;
  if (player.bike) {                                        // momentum, gravity on slopes, steer by looking
    const slope = (ground(player.x + fx, player.z + fz) - ground(player.x - fx, player.z - fz)) / 2;
    player.yaw -= mx * 1.8 * dt;
    if (!player.air) {
      const target = mz > 0 ? (fast ? 21 : 14) * mz : mz * 4;
      const drive = mz !== 0 && Math.sign(target - player.speed) === Math.sign(mz) ? (target - player.speed) * 1.1 : 0;
      player.speed += (drive - slope * 14 - player.speed * (mz < 0 ? 2.5 : .07)) * dt;
    }
    player.speed = clamp(player.speed, -5, 30);
    vx = fx * player.speed; vz = fz * player.speed;
  } else {
    const s = fast ? 11 : 5.5;
    vx = (fx * mz - fz * mx) * s; vz = (fz * mz + fx * mx) * s;
    player.speed = Math.hypot(vx, vz);
  }
  let x = clamp(player.x + vx * dt, -465, 465), z = clamp(player.z + vz * dt, -465, 465);
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const o of solids.get((x >> 3) + i + ',' + ((z >> 3) + j)) || []) {
    const dx = x - o.x, dz = z - o.z, d = Math.hypot(dx, dz), min = o.r + .4;
    if (d < min && d > .001) { x = o.x + dx / d * min; z = o.z + dz / d * min; player.speed *= .9; }
  }
  player.x = x; player.z = z;
  const g = ground(x, z);
  if (jump && !player.air) { player.vy = Math.max(player.vy, 0) + (player.bike ? 5 : 6); player.air = true; }
  jump = false;
  const prev = player.y;
  player.vy -= 16 * dt; player.y += player.vy * dt;
  // stay glued on gentle descents, fly off crests and kickers
  if (player.y <= g || (!player.air && player.y - g < .06 + Math.abs(player.speed) * dt * .35)) {
    player.y = g; player.air = false;
    player.vy = clamp((g - prev) / dt, -8, 7);
  } else player.air = true;

  player.bob += dt * (player.air ? 0 : Math.abs(player.speed));
  const bob = player.bike ? Math.sin(player.bob * 3) * .006 : Math.sin(player.bob * 1.9) * .07 * Math.min(1, player.speed / 4);
  camera.position.set(x, player.y + (player.bike ? 1.55 : 1.7) + bob, z);
  camera.rotation.set(player.pitch, player.yaw, player.bike ? -mx * .07 : 0);
  if (player.bike) {   // keep the bars in frame in portrait and landscape
    handlebars.position.set(0, -.43, -.78);
    handlebars.scale.setScalar(clamp(camera.aspect, .62, 1));
    handlebars.rotation.set(-player.pitch * .6, -mx * .25, 0);
  }
}

// ---------- map and HUD ----------
const map = $('map').getContext('2d');
function drawMap() {
  const big = $('map').classList.contains('big'), scale = big ? 200 / 480 : 1.5;
  const cx = big ? 0 : player.x, cz = big ? 0 : player.z;
  const X = x => 200 + (x - cx) * scale, Y = z => 200 + (z - cz) * scale;
  map.clearRect(0, 0, 400, 400);
  map.lineCap = 'round';
  const line = (pts, color, w) => {
    map.strokeStyle = color; map.lineWidth = w; map.beginPath();
    pts.forEach((p, i) => i ? map.lineTo(X(p.x), Y(p.z)) : map.moveTo(X(p.x), Y(p.z)));
    map.stroke();
  };
  line(road, '#cfd3d8', big ? 5 : 12);
  for (const t of trails) line(t, '#ff8c2e', big ? 3 : 6);
  line(summit, '#e8d2a6', big ? 2 : 4);
  const dot = (x, z, color, r) => { map.fillStyle = color; map.beginPath(); map.arc(X(x), Y(z), r, 0, TAU); map.fill(); };
  for (const l of landmarks) {
    dot(l.x, l.z, l.found ? '#5dff8a' : '#fff27a', 7);
    if (big) { map.fillStyle = '#fff'; map.font = 'bold 13px system-ui'; map.textAlign = 'center'; map.fillText(l.found ? l.name : '?', X(l.x), Y(l.z) - 11); }
  }
  for (const c of cars) dot(c.mesh.position.x, c.mesh.position.z, c.color, big ? 4 : 7);
  map.save(); map.translate(X(player.x), Y(player.z)); map.rotate(-player.yaw);
  map.fillStyle = '#35c8ff'; map.strokeStyle = '#000'; map.lineWidth = 2;
  map.beginPath(); map.moveTo(0, -16); map.lineTo(10, 10); map.lineTo(-10, 10); map.closePath(); map.fill(); map.stroke();
  map.restore();
}

function hud() {
  let next = null, best = 1e9, found = 0;
  for (const l of landmarks) {
    const d = Math.hypot(l.x - player.x, l.z - player.z);
    if (!l.found && d < 14) {
      l.found = true;
      [523, 659, 784].forEach((f, i) => setTimeout(() => beep(f, .3, .12), i * 120));
      toast('Discovered: ' + l.name);
      if (landmarks.every(o => o.found)) setTimeout(() => toast('You explored the whole mountain!'), 2800);
    }
    if (l.found) found++; else if (d < best) { best = d; next = l; }
  }
  $('info').innerHTML = `Landmarks <b>${found}/8</b><br>Altitude <b>${Math.round(player.y)} m</b><br>` +
    `${player.bike ? 'Bike' : 'On foot'} <b>${Math.round(Math.abs(player.speed) * 3.6)} km/h</b>` +
    (next ? `<br>Nearest ? <b>${Math.round(best)} m</b>` : '');
}

// ---------- loop ----------
let last = performance.now(), ui = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min((now - last) / 1000, .05); last = now;
  if (playing) { movePlayer(dt); moveCars(dt); }
  else {                                                    // slow fly-over behind the menu
    const a = now * .00006;
    camera.position.set(Math.cos(a) * 520, 260, Math.sin(a) * 520);
    camera.lookAt(0, 80, 0);
    moveCars(dt);
  }
  fire.forEach((f, i) => f.scale.y = .8 + Math.sin(now * .012 + i * 2) * .25);
  scene.fog.far = playing ? (touch ? 480 : 620) : 1100;
  if ((ui += dt) > .08) {
    ui = 0; hud(); drawMap();
    for (const m of scattered) {                             // skip tiles hidden by the fog
      const b = m.boundingSphere;
      m.visible = camera.position.distanceTo(b.center) - b.radius < scene.fog.far;
    }
  }
  renderer.render(scene, camera);
}
requestAnimationFrame(frame);
// keep progress if the page reloads for a new version
const hot = window.claude?.hot;
hot?.snapshot?.(() => ({ found: landmarks.filter(l => l.found).map(l => l.name), x: player.x, z: player.z, yaw: player.yaw }));
const restore = d => {
  if (!d?.found) return;
  for (const l of landmarks) l.found = d.found.includes(l.name);
  Object.assign(player, { x: d.x, z: d.z, y: ground(d.x, d.z), yaw: d.yaw });
};
hot?.ready ? hot.ready(restore) : restore(hot?.data);
window.__game = { player, cars, landmarks, renderer, road, trails, ground, start: () => $('go').click() };
