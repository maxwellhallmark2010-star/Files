'use strict';
const T = THREE, $ = id => document.getElementById(id);
const renderer = new T.WebGLRenderer({ canvas: $('view'), antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
if (T.sRGBEncoding) renderer.outputEncoding = T.sRGBEncoding;
const scene = new T.Scene();
scene.background = new T.Color(0x2b2622);
const camera = new T.PerspectiveCamera(45, 1, .1, 100);

// lights
scene.add(new T.HemisphereLight(0xfff1dd, 0x3a2c20, .6));
const sun = new T.DirectionalLight(0xffffff, .9);
sun.position.set(4, 7, 5);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4 });
scene.add(sun);

// procedural wood: base colour, grain streaks, knots, and a matching bump map
function woodTexture(base, bump) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = bump ? '#808080' : base; g.fillRect(0, 0, 512, 256);
  for (let i = 0; i < 60; i++) {
    const y = Math.random() * 256, a = Math.random() * .12;
    g.strokeStyle = bump ? `rgba(${Math.random() < .5 ? '0,0,0' : '255,255,255'},${a})` : `rgba(${Math.random() < .5 ? '40,20,5' : '210,160,100'},${a})`;
    g.lineWidth = 1 + Math.random() * 3;
    g.beginPath(); g.moveTo(0, y);
    g.bezierCurveTo(150, y + Math.random() * 12 - 6, 350, y + Math.random() * 12 - 6, 512, y + Math.random() * 10 - 5);
    g.stroke();
  }
  for (let i = 0; i < 3; i++) {                              // knots
    const x = Math.random() * 512, y = 30 + Math.random() * 196;
    for (let r = 14; r > 2; r -= 3) {
      g.strokeStyle = bump ? 'rgba(0,0,0,.35)' : 'rgba(50,25,8,.35)'; g.lineWidth = 2;
      g.beginPath(); g.ellipse(x, y, r * 1.8, r, 0, 0, 7); g.stroke();
    }
  }
  const t = new T.CanvasTexture(c);
  t.anisotropy = 8; t.wrapS = t.wrapT = T.RepeatWrapping;
  if (T.sRGBEncoding) t.encoding = T.sRGBEncoding;
  if (T.SRGBColorSpace) t.colorSpace = T.SRGBColorSpace;
  return t;
}
const mat = (base, rough = .85) => new T.MeshStandardMaterial({ map: woodTexture(base), roughness: rough });
const plankMat = mat('#b9854e'), frameMat = mat('#8a5a30');
const nailMat = new T.MeshStandardMaterial({ color: 0x9a9a9a, metalness: .9, roughness: .35 });

// crate: 2 x 2 x 2, pivoting lid so it can open
const S = 2, H = S / 2, crate = new T.Group();
scene.add(crate);
function part(geo, m, x, y, z, parent = crate, rx = 0, ry = 0, rz = 0) {
  const mesh = new T.Mesh(geo, m);
  mesh.position.set(x, y, z); mesh.rotation.set(rx, ry, rz);
  mesh.castShadow = mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}
const B = .16;                                               // beam thickness
// box with world-scaled UVs, grain running along the longest side (no stretching on thin beams)
function beam(w, h, d) {
  const g = new T.BoxGeometry(w, h, d), p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    const [a, b] = ax > .5 ? [p.getZ(i), p.getY(i)] : ay > .5 ? [p.getX(i), p.getZ(i)] : [p.getX(i), p.getY(i)];
    const [da, db] = ax > .5 ? [d, h] : ay > .5 ? [w, d] : [w, h];
    uv.setXY(i, (da >= db ? a : b) * .5, (da >= db ? b : a) * .5 + (w + h + d));
  }
  return g;
}
function nail(parent, x, y, z, axis) {
  const n = part(new T.CylinderGeometry(.03, .03, .03, 8), nailMat, x, y, z, parent);
  if (axis === 'x') n.rotation.z = Math.PI / 2; if (axis === 'z') n.rotation.x = Math.PI / 2;
}

// a face of 5 planks plus a frame and a diagonal brace; `n` points outward along the given axis
function panel(parent, ax, sign, cx = 0, cy = 0, cz = 0) {
  const g = new T.Group(); g.position.set(cx, cy, cz); parent.add(g);
  if (ax === 'x') g.rotation.y = Math.PI / 2; if (ax === 'y') g.rotation.x = -Math.PI / 2;
  if (sign < 0) g.rotation.y += Math.PI;
  const w = S - .02, ph = w / 5;
  for (let i = 0; i < 5; i++) part(beam(w, ph - .012, .1), plankMat, 0, -H + ph * (i + .5) + .01, 0, g);
  const o = .07, f = H - B / 2;                              // frame on the outside
  for (const y of [-f, f]) part(beam(w, B, .09), frameMat, 0, y, o, g);
  for (const x of [-f, f]) part(beam(B, w, .09), frameMat, x, 0, o, g);
  part(beam(Math.hypot(w, w) - B * 2, B * .9, .09), frameMat, 0, 0, o + .005, g, 0, 0, Math.PI / 4);
  for (const x of [-f, f]) for (const y of [-f, f]) nail(g, x, y, o + .05, 'z');
  return g;
}
const body = new T.Group(); crate.add(body);
panel(body, 'z', 1, 0, 0, H); panel(body, 'z', -1, 0, 0, -H);
panel(body, 'x', 1, H, 0, 0); panel(body, 'x', -1, -H, 0, 0);
panel(body, 'y', -1, 0, -H, 0);                              // floor

// lid hinges along the back top edge
const hinge = new T.Group(); hinge.position.set(0, H, -H); crate.add(hinge);
const lid = new T.Group(); lid.position.set(0, 0, H); hinge.add(lid);
panel(lid, 'y', 1, 0, .02, 0);
lid.children[0].rotation.set(-Math.PI / 2, 0, 0);

// inside: dark floor so an open lid reads as a hollow crate, plus a treasure glow
const glow = new T.PointLight(0xffc45a, 0, 5); glow.position.set(0, -.2, 0); crate.add(glow);
const gem = part(new T.OctahedronGeometry(.35), new T.MeshStandardMaterial({ color: 0xffd34a, emissive: 0xff9d1a, emissiveIntensity: .8, metalness: .6, roughness: .25 }), 0, -.3, 0);
gem.castShadow = false;

crate.position.y = H;
const floor = new T.Mesh(new T.PlaneGeometry(40, 40), new T.ShadowMaterial({ opacity: .45 }));
floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true;
scene.add(floor);
const grid = new T.GridHelper(40, 40, 0x554a40, 0x3a322b);
grid.position.y = .001;
scene.add(grid);

// orbit camera: drag to rotate, wheel or pinch to zoom
let yaw = .8, pitch = .45, dist = 7, spin = true, openT = 0, openGoal = 0;
const pts = new Map();
let pinch = 0;
const v = $('view');
v.addEventListener('pointerdown', e => { v.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]); spin = false; });
v.addEventListener('pointermove', e => {
  if (!pts.has(e.pointerId)) return;
  const p = pts.get(e.pointerId);
  if (pts.size === 2) {
    const [a, b] = [...pts.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
    if (pinch) dist = Math.min(16, Math.max(3.5, dist * pinch / d)); pinch = d;
  } else { yaw -= (e.clientX - p[0]) * .008; pitch = Math.min(1.5, Math.max(-.1, pitch + (e.clientY - p[1]) * .008)); }
  pts.set(e.pointerId, [e.clientX, e.clientY]);
});
const up = e => { pts.delete(e.pointerId); pinch = 0; };
v.addEventListener('pointerup', up); v.addEventListener('pointercancel', up);
v.addEventListener('wheel', e => { e.preventDefault(); dist = Math.min(16, Math.max(3.5, dist * (1 + e.deltaY * .001))); }, { passive: false });
$('open').onclick = () => { openGoal = 1 - openGoal; $('open').textContent = openGoal ? 'Close lid' : 'Open lid'; };
$('spin').onclick = () => { spin = !spin; };

function resize() {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
}
addEventListener('resize', resize); resize();

let last = performance.now();
(function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min((now - last) / 1000, .05); last = now;
  if (spin) yaw += dt * .35;
  openT += (openGoal - openT) * Math.min(1, dt * 4);
  hinge.rotation.x = -openT * 1.9;                           // swings up and back
  glow.intensity = openT * 2.2;
  gem.rotation.y = now * .002; gem.position.y = -.3 + Math.sin(now * .003) * .04 + openT * 1.25;
  camera.position.set(Math.sin(yaw) * Math.cos(pitch) * dist, H + Math.sin(pitch) * dist, Math.cos(yaw) * Math.cos(pitch) * dist);
  camera.lookAt(0, H, 0);
  renderer.render(scene, camera);
})(performance.now());
window.__crate = { openGoal: () => $('open').click() };
