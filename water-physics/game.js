/* ============================================================================
   RIPPLE — a little water sandbox.

   A position-based particle fluid (overlap projection + viscosity, in the
   spirit of Clavet's double-density relaxation) rendered as screen-space
   metaballs: particles accumulate a density field into a render target, and a
   fullscreen shader thresholds it into shaded, glassy water. Built on the
   three.js copy already vendored in this repository.
   ========================================================================== */
(function () {
'use strict';
const THREE = window.THREE;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const rand = (a, b) => a + Math.random() * (b - a);
const TAU = Math.PI * 2;

/* ------------------------------------------------------------------ DOM */
const canvas = document.getElementById('c');
const statsEl = document.getElementById('stats');
const introEl = document.getElementById('intro');
const goBtn = document.getElementById('go');
const modeBtns = Array.prototype.slice.call(document.querySelectorAll('.tool[data-mode]'));
const actBtns = Array.prototype.slice.call(document.querySelectorAll('.tool[data-act]'));

/* ------------------------------------------------------- simulation tuning */
const R = 4.2;              // particle radius (px)
const SEP = R * 1.92;       // target centre-to-centre separation
const NR = R * 3.1;         // neighbour radius (viscosity / cohesion)
const NR2 = NR * NR;
const GRAV = 1650;          // px / s^2
const DAMP = 0.995;
const ITER = 2;             // relaxation iterations
const VISC = 0.32;          // viscosity strength
const COH = 240;            // cohesion acceleration (px / s^2)
const MAXV = 2600;          // speed clamp (px / s)
const CAP = 3200;           // hard particle cap
const DT = 1 / 60;          // fixed physics step

const STIR_R = 88;          // stir brush radius
const ERASE_R = 34;         // erase brush radius
const POUR_RATE = 230;      // particles per second while pouring

/* ----------------------------------------------------------------- state */
let VW = 1, VH = 1;
const ps = [];              // particles: {x, y, vx, vy, xp, yp}
let pegs = [];              // obstacles: {x, y, r}
let mode = 'pour';
let pointerDown = false;
let started = false;
let mx = 0, my = 0, pmx = 0, pmy = 0, mvx = 0, mvy = 0;
let pourBudget = 0;

/* -------------------------------------------------------------- particles */
function addParticle(x, y, vx, vy) {
  if (ps.length >= CAP) return false;
  ps.push({ x: x, y: y, vx: vx || 0, vy: vy || 0, xp: x, yp: y });
  return true;
}

function seedPool(count) {
  ps.length = 0;
  const step = SEP * 1.02;
  let placed = 0;
  for (let row = 0; placed < count && row < 400; row++) {
    const y = VH - R - 8 - row * step;
    if (y < R) break;
    const off = (row & 1) * step * 0.5;
    for (let x = R + 8 + off; x < VW - R - 8 && placed < count; x += step) {
      addParticle(x, y, 0, 0);
      placed++;
    }
  }
}

/* ------------------------------------------------------------ spatial grid */
const cellSize = NR;
const grid = new Map();
function cellKey(cx, cy) { return ((cx + 2048) << 13) + (cy + 2048); }

function buildGrid() {
  grid.clear();
  for (let i = 0; i < ps.length; i++) {
    const p = ps[i];
    const k = cellKey(Math.floor(p.x / cellSize), Math.floor(p.y / cellSize));
    const arr = grid.get(k);
    if (arr) arr.push(i); else grid.set(k, [i]);
  }
}

function forPairs(cb) {
  for (let i = 0; i < ps.length; i++) {
    const p = ps[i];
    const cx = Math.floor(p.x / cellSize);
    const cy = Math.floor(p.y / cellSize);
    for (let ox = -1; ox <= 1; ox++) {
      for (let oy = -1; oy <= 1; oy++) {
        const arr = grid.get(cellKey(cx + ox, cy + oy));
        if (!arr) continue;
        for (let n = 0; n < arr.length; n++) {
          const j = arr[n];
          if (j <= i) continue;
          cb(p, ps[j], i, j);
        }
      }
    }
  }
}

/* --------------------------------------------------------------- solver */
function solveSeparation() {
  forPairs(function (a, b) {
    let dx = b.x - a.x, dy = b.y - a.y;
    const d2 = dx * dx + dy * dy;
    if (d2 >= SEP * SEP) return;
    let d = Math.sqrt(d2);
    if (d < 0.0001) { dx = rand(-1, 1); dy = rand(-1, 1); d = Math.sqrt(dx * dx + dy * dy) || 1; }
    const overlap = Math.min(SEP - d, SEP * 0.9);
    const nx = dx / d, ny = dy / d;
    const push = overlap * 0.5 * 0.85;
    a.x -= nx * push; a.y -= ny * push;
    b.x += nx * push; b.y += ny * push;
  });
}

function solveBounds() {
  for (let i = 0; i < ps.length; i++) {
    const p = ps[i];
    if (p.x < R) p.x = R; else if (p.x > VW - R) p.x = VW - R;
    if (p.y < R) p.y = R; else if (p.y > VH - R) p.y = VH - R;
    for (let k = 0; k < pegs.length; k++) {
      const o = pegs[k];
      const dx = p.x - o.x, dy = p.y - o.y;
      const rr = o.r + R;
      const d2 = dx * dx + dy * dy;
      if (d2 < rr * rr && d2 > 0.0001) {
        const d = Math.sqrt(d2);
        const f = (rr - d) / d;
        p.x += dx * f; p.y += dy * f;
      }
    }
  }
}

function applyViscosity(dt) {
  forPairs(function (a, b) {
    const dx = b.x - a.x, dy = b.y - a.y;
    const d2 = dx * dx + dy * dy;
    if (d2 >= NR2) return;
    const d = Math.sqrt(d2);
    const w = 1 - d / NR;
    const k = VISC * w * 0.5;
    const dvx = b.vx - a.vx, dvy = b.vy - a.vy;
    a.vx += dvx * k; a.vy += dvy * k;
    b.vx -= dvx * k; b.vy -= dvy * k;
    if (d > SEP && d > 0.0001) {
      const t = (d - SEP) / (NR - SEP);
      const pull = COH * dt * (1 - t) * 0.5;
      const nx = dx / d, ny = dy / d;
      a.vx += nx * pull; a.vy += ny * pull;
      b.vx -= nx * pull; b.vy -= ny * pull;
    }
  });
}

function clampSpeed(p) {
  const s2 = p.vx * p.vx + p.vy * p.vy;
  if (s2 > MAXV * MAXV) {
    const s = MAXV / Math.sqrt(s2);
    p.vx *= s; p.vy *= s;
  }
}

function step(dt) {
  const g = GRAV * dt;
  for (let i = 0; i < ps.length; i++) {
    const p = ps[i];
    p.vy += g;
    p.vx *= DAMP; p.vy *= DAMP;
    clampSpeed(p);
    p.xp = p.x + p.vx * dt;
    p.yp = p.y + p.vy * dt;
    p.x = p.xp; p.y = p.yp;
  }
  for (let it = 0; it < ITER; it++) {
    buildGrid();
    solveSeparation();
    solveBounds();
  }
  const inv = 1 / dt;
  for (let i = 0; i < ps.length; i++) {
    const p = ps[i];
    p.vx += (p.x - p.xp) * inv;
    p.vy += (p.y - p.yp) * inv;
    clampSpeed(p);
  }
  buildGrid();
  applyViscosity(dt);
}

/* ------------------------------------------------------------ interactions */
function pourAt(x, y, vx, vy, n) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * TAU;
    const rr = Math.sqrt(Math.random()) * R * 1.1;
    addParticle(
      x + Math.cos(a) * rr,
      y + Math.sin(a) * rr,
      vx * 0.25 + rand(-30, 30),
      Math.max(70, 150 + vy * 0.1) + rand(-15, 25)
    );
  }
}

function stirAt(x, y, vx, vy) {
  const r2 = STIR_R * STIR_R;
  const tvx = clamp(vx, -2200, 2200) * 0.9;
  const tvy = clamp(vy, -2200, 2200) * 0.9;
  for (let i = 0; i < ps.length; i++) {
    const p = ps[i];
    const dx = p.x - x, dy = p.y - y;
    const d2 = dx * dx + dy * dy;
    if (d2 > r2) continue;
    const w = 1 - Math.sqrt(d2) / STIR_R;
    p.vx += (tvx - p.vx) * 0.4 * w;
    p.vy += (tvy - p.vy) * 0.4 * w;
  }
}

function eraseAt(x, y) {
  const r2 = ERASE_R * ERASE_R;
  let i = 0;
  while (i < ps.length) {
    const p = ps[i];
    const dx = p.x - x, dy = p.y - y;
    if (dx * dx + dy * dy < r2) { ps[i] = ps[ps.length - 1]; ps.pop(); }
    else i++;
  }
}

function wave() {
  for (let i = 0; i < ps.length; i++) {
    const p = ps[i];
    p.vy -= rand(260, 620);
    p.vx += (p.x - VW * 0.5) * 0.5 + rand(-70, 70);
  }
}

/* ------------------------------------------------------------- renderer */
const renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true, alpha: false });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setClearColor(0x04070d, 1);
renderer.autoClear = false;

const rt = new THREE.WebGLRenderTarget(1, 1, {
  minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
  format: THREE.RGBAFormat, type: THREE.UnsignedByteType,
  depthBuffer: false, stencilBuffer: false
});

const worldCam = new THREE.OrthographicCamera(0, 1, 0, 1, 0.1, 1000);
worldCam.position.set(0, 0, 10);

const fsCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 10);
fsCam.position.set(0, 0, 1);

/* --- particle density pass --- */
const posArr = new Float32Array(CAP * 3);
const pGeo = new THREE.BufferGeometry();
const posAttr = new THREE.BufferAttribute(posArr, 3);
posAttr.setUsage(THREE.DynamicDrawUsage);
pGeo.setAttribute('position', posAttr);
pGeo.setDrawRange(0, 0);

const pMat = new THREE.ShaderMaterial({
  uniforms: { uSize: { value: 18 } },
  vertexShader:
    'uniform float uSize;\n' +
    'void main(){\n' +
    '  gl_PointSize = uSize;\n' +
    '  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);\n' +
    '}',
  fragmentShader:
    'void main(){\n' +
    '  vec2 c = gl_PointCoord - 0.5;\n' +
    '  float d = length(c) * 2.0;\n' +
    '  if (d > 1.0) discard;\n' +
    '  float f = 1.0 - d;\n' +
    '  f = f * f;\n' +
    '  gl_FragColor = vec4(f, 0.0, 0.0, 1.0);\n' +
    '}',
  transparent: true, blending: THREE.AdditiveBlending,
  depthTest: false, depthWrite: false
});
const points = new THREE.Points(pGeo, pMat);
points.frustumCulled = false;
const pointsScene = new THREE.Scene();
pointsScene.add(points);

/* --- fullscreen background --- */
const FS_VERT =
  'varying vec2 vUv;\n' +
  'void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

const bgMat = new THREE.ShaderMaterial({
  uniforms: { uRes: { value: new THREE.Vector2(1, 1) }, uTime: { value: 0 } },
  vertexShader: FS_VERT,
  fragmentShader:
    'varying vec2 vUv;\n' +
    'uniform vec2 uRes;\n' +
    'uniform float uTime;\n' +
    'void main(){\n' +
    '  float t = vUv.y;\n' +
    '  vec3 top = vec3(0.015,0.045,0.075);\n' +
    '  vec3 bot = vec3(0.035,0.11,0.15);\n' +
    '  vec3 col = mix(bot, top, pow(t, 0.85));\n' +
    '  vec2 p = vUv - vec2(0.5,0.32);\n' +
    '  p.x *= uRes.x / max(uRes.y, 1.0);\n' +
    '  float d = length(p);\n' +
    '  col += vec3(0.02,0.07,0.09) * smoothstep(0.9,0.0,d);\n' +
    '  float ca = sin(vUv.x*10.0 + sin(vUv.y*7.0 + uTime*0.6)*1.6);\n' +
    '  ca = ca*0.5+0.5;\n' +
    '  col += vec3(0.0,0.018,0.03) * ca * smoothstep(0.85,0.1,vUv.y);\n' +
    '  gl_FragColor = vec4(col, 1.0);\n' +
    '}',
  depthTest: false, depthWrite: false
});
const bgMesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), bgMat);
bgMesh.frustumCulled = false;
const bgScene = new THREE.Scene();
bgScene.add(bgMesh);

/* --- water (metaball threshold) --- */
const waterMat = new THREE.ShaderMaterial({
  uniforms: {
    uDensity: { value: rt.texture },
    uTexel: { value: new THREE.Vector2(1, 1) },
    uTime: { value: 0 },
    uThreshold: { value: 0.30 }
  },
  vertexShader: FS_VERT,
  fragmentShader:
    'varying vec2 vUv;\n' +
    'uniform sampler2D uDensity;\n' +
    'uniform vec2 uTexel;\n' +
    'uniform float uTime;\n' +
    'uniform float uThreshold;\n' +
    'void main(){\n' +
    '  float d = texture2D(uDensity, vUv).r;\n' +
    '  float dn = texture2D(uDensity, vUv + vec2(uTexel.x,0.0)).r;\n' +
    '  float ds = texture2D(uDensity, vUv - vec2(uTexel.x,0.0)).r;\n' +
    '  float de = texture2D(uDensity, vUv + vec2(0.0,uTexel.y)).r;\n' +
    '  float dw = texture2D(uDensity, vUv - vec2(0.0,uTexel.y)).r;\n' +
    '  float db = (d*4.0 + dn + ds + de + dw) / 8.0;\n' +
    '  float dx = dn - ds;\n' +
    '  float dy = de - dw;\n' +
    '  float a = smoothstep(uThreshold, uThreshold + 0.10, db);\n' +
    '  if (a <= 0.004) discard;\n' +
    '  vec3 n = normalize(vec3(-dx*3.0, -dy*3.0, 0.5));\n' +
    '  vec3 L = normalize(vec3(-0.4,0.55,0.75));\n' +
    '  float diff = clamp(dot(n,L),0.0,1.0);\n' +
    '  vec3 V = vec3(0.0,0.0,1.0);\n' +
    '  float spec = pow(clamp(dot(reflect(-L,n),V),0.0,1.0), 42.0);\n' +
    '  float depth = smoothstep(uThreshold, uThreshold + 1.1, db);\n' +
    '  vec3 shallow = vec3(0.36,0.82,1.0);\n' +
    '  vec3 deep = vec3(0.02,0.22,0.62);\n' +
    '  vec3 col = mix(shallow, deep, depth);\n' +
    '  col *= (0.80 + 0.30*diff);\n' +
    '  col += spec * vec3(0.9,1.0,1.0) * 0.55;\n' +
    '  float rim = smoothstep(0.0,0.14,db-uThreshold) * (1.0 - smoothstep(0.14,0.5,db-uThreshold));\n' +
    '  col += rim * vec3(0.35,0.8,1.0) * 0.18;\n' +
    '  float sh = sin(vUv.x*46.0 + uTime*2.2 + db*10.0)*0.5+0.5;\n' +
    '  col += sh * 0.025 * depth;\n' +
    '  gl_FragColor = vec4(col, a*0.85);\n' +
    '}',
  transparent: true, depthTest: false, depthWrite: false
});
const waterMesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), waterMat);
waterMesh.frustumCulled = false;
const waterScene = new THREE.Scene();
waterScene.add(waterMesh);

/* --- pegs (static glass orbs) --- */
const worldScene = new THREE.Scene();
let pegMeshes = [];
const pegMat = new THREE.ShaderMaterial({
  uniforms: { uColor: { value: new THREE.Color(0xbfeeff) }, uRim: { value: new THREE.Color(0x1f6f97) } },
  vertexShader:
    'varying vec2 vUv;\n' +
    'void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
  fragmentShader:
    'varying vec2 vUv;\n' +
    'uniform vec3 uColor;\n' +
    'uniform vec3 uRim;\n' +
    'void main(){\n' +
    '  vec2 c = vUv - 0.5;\n' +
    '  float r = length(c) * 2.0;\n' +
    '  float edge = smoothstep(1.0, 0.9, r);\n' +
    '  vec3 n = vec3(c.x*2.0, c.y*2.0, sqrt(max(0.0, 1.0 - r*r)));\n' +
    '  float diff = clamp(dot(n, normalize(vec3(-0.4,0.5,0.8))), 0.0, 1.0);\n' +
    '  vec3 col = mix(uRim, uColor, 0.30 + 0.55*diff);\n' +
    '  float hl = smoothstep(0.45, 0.0, length(c - vec2(-0.17, 0.17)));\n' +
    '  col += hl * 0.4;\n' +
    '  float rim = smoothstep(0.75, 1.0, r);\n' +
    '  col += rim * 0.25;\n' +
    '  gl_FragColor = vec4(col, edge * 0.9);\n' +
    '}',
  transparent: true, depthTest: false, depthWrite: false
});

function buildPegs() {
  for (let i = 0; i < pegMeshes.length; i++) {
    worldScene.remove(pegMeshes[i]);
    pegMeshes[i].geometry.dispose();
  }
  pegMeshes = [];
  pegs = [];
  const s = Math.min(VW, VH);
  const defs = [
    { x: VW * 0.30, y: VH * 0.72, r: s * 0.052 },
    { x: VW * 0.70, y: VH * 0.60, r: s * 0.044 },
    { x: VW * 0.50, y: VH * 0.40, r: s * 0.030 }
  ];
  for (let i = 0; i < defs.length; i++) {
    const d = defs[i];
    const m = new THREE.Mesh(new THREE.CircleGeometry(d.r, 40), pegMat);
    m.position.set(d.x, d.y, 0);
    worldScene.add(m);
    pegMeshes.push(m);
    pegs.push({ x: d.x, y: d.y, r: d.r });
  }
}

/* ------------------------------------------------------------------ sizing */
function resize() {
  const rect = canvas.getBoundingClientRect();
  VW = Math.max(1, Math.round(rect.width));
  VH = Math.max(1, Math.round(rect.height));
  renderer.setSize(VW, VH, false);
  rt.setSize(VW, VH);
  worldCam.left = 0; worldCam.right = VW; worldCam.top = 0; worldCam.bottom = VH;
  worldCam.updateProjectionMatrix();
  bgMat.uniforms.uRes.value.set(VW, VH);
  waterMat.uniforms.uTexel.value.set(1 / VW, 1 / VH);
  pMat.uniforms.uSize.value = clamp(Math.min(VW, VH) * 0.036, 16, 32);
  buildPegs();
  for (let i = 0; i < ps.length; i++) {
    const p = ps[i];
    p.x = clamp(p.x, R, VW - R);
    p.y = clamp(p.y, R, VH - R);
  }
}

/* -------------------------------------------------------------- rendering */
function uploadParticles() {
  const n = ps.length;
  const arr = posArr;
  for (let i = 0; i < n; i++) {
    const p = ps[i];
    const o = i * 3;
    arr[o] = p.x; arr[o + 1] = p.y; arr[o + 2] = 0;
  }
  pGeo.setDrawRange(0, n);
  posAttr.needsUpdate = true;
}

function render(time) {
  uploadParticles();

  renderer.setRenderTarget(rt);
  renderer.setClearColor(0x000000, 0);
  renderer.clear(true, true, true);
  renderer.render(pointsScene, worldCam);

  renderer.setRenderTarget(null);
  renderer.setClearColor(0x04070d, 1);
  renderer.clear(true, true, true);
  bgMat.uniforms.uTime.value = time;
  waterMat.uniforms.uTime.value = time;
  renderer.render(bgScene, fsCam);
  renderer.render(worldScene, worldCam);
  renderer.render(waterScene, fsCam);
}

/* ------------------------------------------------------------- interaction */
function setMode(m) {
  mode = m;
  for (let i = 0; i < modeBtns.length; i++) {
    modeBtns[i].classList.toggle('on', modeBtns[i].getAttribute('data-mode') === m);
  }
  canvas.style.cursor = m === 'erase' ? 'not-allowed' : (m === 'stir' ? 'grab' : 'crosshair');
}

function pointerPos(e) {
  const r = canvas.getBoundingClientRect();
  const src = (e.touches && e.touches[0]) ? e.touches[0] : e;
  mx = src.clientX - r.left;
  my = src.clientY - r.top;
}

canvas.addEventListener('pointerdown', function (e) {
  pointerDown = true;
  pointerPos(e);
  pmx = mx; pmy = my;
  try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
  e.preventDefault();
});
canvas.addEventListener('pointermove', function (e) {
  pointerPos(e);
  e.preventDefault();
});
function endPointer() { pointerDown = false; }
window.addEventListener('pointerup', endPointer);
window.addEventListener('pointercancel', endPointer);
canvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });

for (let i = 0; i < modeBtns.length; i++) {
  (function (b) { b.addEventListener('click', function () { setMode(b.getAttribute('data-mode')); }); })(modeBtns[i]);
}
for (let i = 0; i < actBtns.length; i++) {
  (function (b) {
    b.addEventListener('click', function () {
      const a = b.getAttribute('data-act');
      if (a === 'wave') wave();
      else if (a === 'clear') ps.length = 0;
    });
  })(actBtns[i]);
}

goBtn.addEventListener('click', function () {
  introEl.classList.add('hide');
  started = true;
});

window.addEventListener('keydown', function (e) {
  if (e.key === '1') setMode('pour');
  else if (e.key === '2') setMode('stir');
  else if (e.key === '3') setMode('erase');
  else if (e.key === ' ' || e.code === 'Space') { wave(); e.preventDefault(); }
  else if (e.key === 'c' || e.key === 'C') ps.length = 0;
});

/* ---------------------------------------------------------------- the loop */
let lastT = 0;
let acc = 0;
let fps = 0;
let fpsAcc = 0, fpsCount = 0;

function frame(now) {
  const t = now / 1000;
  let dt = lastT ? t - lastT : DT;
  lastT = t;
  if (dt > 0.05) dt = 0.05;
  if (dt < 0) dt = 0;

  const idt = dt > 0.0001 ? dt : DT;
  mvx = (mx - pmx) / idt;
  mvy = (my - pmy) / idt;
  pmx = mx; pmy = my;
  if (!isFinite(mvx)) mvx = 0;
  if (!isFinite(mvy)) mvy = 0;

  if (pointerDown && started) {
    if (mode === 'pour') {
      pourBudget += dt * POUR_RATE;
      const n = Math.floor(pourBudget);
      if (n > 0) { pourAt(mx, my, mvx, mvy, n); pourBudget -= n; }
    } else if (mode === 'stir') {
      stirAt(mx, my, mvx, mvy);
    } else if (mode === 'erase') {
      eraseAt(mx, my);
    }
  } else {
    pourBudget = 0;
  }

  acc += dt;
  let steps = 0;
  while (acc >= DT && steps < 4) { step(DT); acc -= DT; steps++; }

  render(t);

  fpsAcc += dt; fpsCount++;
  if (fpsAcc >= 0.3) {
    fps = Math.round(fpsCount / fpsAcc);
    fpsAcc = 0; fpsCount = 0;
    statsEl.innerHTML = '<b>' + ps.length + '</b> drops &middot; <b>' + fps + '</b> fps';
  }

  requestAnimationFrame(frame);
}

/* -------------------------------------------------------------------- boot */
resize();
seedPool(clamp(Math.round(VW * 1.4), 240, 1800));
setMode('pour');
requestAnimationFrame(frame);
window.addEventListener('resize', function () { resize(); });

/* ------------------------------------------------------------- debug hook */
window.__ripple = {
  stats: function () {
    let nan = 0, minx = 1e9, maxx = -1e9, miny = 1e9, maxy = -1e9, maxs = 0, sum = 0;
    for (let i = 0; i < ps.length; i++) {
      const p = ps[i];
      if (!isFinite(p.x) || !isFinite(p.y)) nan++;
      if (p.x < minx) minx = p.x;
      if (p.x > maxx) maxx = p.x;
      if (p.y < miny) miny = p.y;
      if (p.y > maxy) maxy = p.y;
      const s = Math.sqrt(p.vx * p.vx + p.vy * p.vy);
      if (s > maxs) maxs = s;
      sum += s;
    }
    return {
      count: ps.length, nan: nan, W: VW, H: VH, mode: mode,
      minx: minx, maxx: maxx, miny: miny, maxy: maxy,
      maxSpeed: maxs, avgSpeed: ps.length ? sum / ps.length : 0
    };
  },
  pour: function (x, y, n) { pourAt(x, y, 0, 0, n || 60); },
  stir: function (x, y, vx, vy) { stirAt(x, y, vx || 0, vy || 0); },
  erase: function (x, y) { eraseAt(x, y); },
  clear: function () { ps.length = 0; },
  wave: function () { wave(); },
  seed: function (n) { seedPool(n || 620); },
  setMode: function (m) { setMode(m); },
  ready: true
};

})();
