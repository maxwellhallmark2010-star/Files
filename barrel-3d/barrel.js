'use strict';
const T = THREE, TAU = Math.PI * 2, view = document.getElementById('view');
const renderer = new T.WebGLRenderer({ canvas: view, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = T.PCFSoftShadowMap;
renderer.outputEncoding = T.sRGBEncoding;
const scene = new T.Scene();
scene.background = new T.Color(0x24262a);
const camera = new T.PerspectiveCamera(35, 1, .1, 50);
scene.add(new T.HemisphereLight(0xfff4e4, 0x30281f, .75));
const sun = new T.DirectionalLight(0xffffff, 1.1);
sun.position.set(3, 5, 4);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.bias = -.0005;
Object.assign(sun.shadow.camera, { left: -2.5, right: 2.5, top: 2.5, bottom: -2.5 });
scene.add(sun);

// wood grain painted on a canvas, running vertically
function wood(tone) {
  const c = document.createElement('canvas'); c.width = 128; c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = `hsl(28, 52%, ${tone}%)`; g.fillRect(0, 0, 128, 512);
  for (let i = 0; i < 110; i++) {
    const x = Math.random() * 128, sway = () => x + Math.random() * 8 - 4;
    g.strokeStyle = Math.random() < .65 ? `rgba(45,22,6,${.08 + Math.random() * .22})` : `rgba(230,180,120,${.05 + Math.random() * .15})`;
    g.lineWidth = .5 + Math.random() * 2;
    g.beginPath(); g.moveTo(x, 0); g.bezierCurveTo(sway(), 170, sway(), 340, sway(), 512); g.stroke();
  }
  const t = new T.CanvasTexture(c);
  t.encoding = T.sRGBEncoding; t.anisotropy = 8;
  return t;
}
const woods = [30, 33, 36, 39].map(tone => new T.MeshStandardMaterial({ map: wood(tone), roughness: .8, side: T.DoubleSide }));
const iron = new T.MeshStandardMaterial({ color: 0x4a4b4f, metalness: .75, roughness: .45, side: T.DoubleSide });

const barrel = new T.Group(); scene.add(barrel);
function add(geo, mat, x = 0, y = 0, z = 0) {
  const m = new T.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = m.receiveShadow = true;
  barrel.add(m);
  return m;
}
const HEIGHT = 2, END = .68, BELLY = .88;
const radius = y => END + (BELLY - END) * Math.sin(y / HEIGHT * Math.PI);    // y from 0 to HEIGHT
const lathe = (from, to, offset, start, length, segments) => new T.LatheGeometry(
  Array.from({ length: 25 }, (_, i) => { const y = from + (to - from) * i / 24; return new T.Vector2(radius(y) + offset, y); }),
  segments, start, length);

// staves, each a curved slice with a small gap; a dark liner behind fills the seams
const STAVES = 22, slice = TAU / STAVES;
for (let i = 0; i < STAVES; i++) add(lathe(0, HEIGHT, 0, i * slice + .006, slice - .012, 3), woods[(i * 7) % woods.length]);
add(lathe(.02, HEIGHT - .02, -.035, 0, TAU, 66), new T.MeshStandardMaterial({ color: 0x1d1007, roughness: 1, side: T.DoubleSide }));
for (const y of [0, HEIGHT]) {                              // rounded-off stave ends
  const lip = add(new T.TorusGeometry(END - .02, .022, 8, 88), woods[0], 0, y, 0);
  lip.rotation.x = Math.PI / 2;
}

// sunken lids made of boards
for (const y of [.09, HEIGHT - .09]) {
  const r = radius(y) - .03, boards = 6, w = r * 2 / boards;
  for (let i = 0; i < boards; i++) {
    const x0 = -r + i * w + .005, x1 = x0 + w - .01, shape = new T.Shape();
    const edge = x => Math.sqrt(Math.max(0, r * r - x * x));
    for (let k = 0; k <= 8; k++) { const x = x0 + (x1 - x0) * k / 8; shape[k ? 'lineTo' : 'moveTo'](x, edge(x)); }
    for (let k = 8; k >= 0; k--) { const x = x0 + (x1 - x0) * k / 8; shape.lineTo(x, -edge(x)); }
    const geo = new T.ShapeGeometry(shape), uv = geo.attributes.uv;
    for (let n = 0; n < uv.count; n++) uv.setXY(n, (uv.getX(n) - x0) / w, uv.getY(n) / 2 + .5);
    add(geo, woods[(i * 3) % woods.length], 0, y, 0).rotation.x = -Math.PI / 2;
  }
}

// iron hoops with rivets
for (const [y, h] of [[.06, .09], [.42, .085], [HEIGHT - .42, .085], [HEIGHT - .06, .09]]) {
  const a = y - h / 2, b = y + h / 2;
  add(lathe(a, b, .018, 0, TAU, 88), iron);
  for (const edge of [a, b]) add(new T.TorusGeometry(radius(edge) + .01, .009, 8, 88), iron, 0, edge, 0).rotation.x = Math.PI / 2;
  for (let i = 0; i < 4; i++) {
    const t = i / 4 * TAU + .3, r = radius(y) + .02;
    add(new T.SphereGeometry(.022, 10, 8), iron, Math.sin(t) * r, y, Math.cos(t) * r);
  }
}

const floor = new T.Mesh(new T.CircleGeometry(6, 64), new T.MeshStandardMaterial({ color: 0x3c3e42, roughness: 1 }));
floor.rotation.x = -Math.PI / 2; floor.position.y = -.025; floor.receiveShadow = true;
scene.add(floor);

// drag to rotate, wheel or pinch to zoom
let yaw = .6, pitch = .38, zoom = 1, pinch = 0;
const pointers = new Map();
const setZoom = z => zoom = Math.min(2, Math.max(.6, z));
view.addEventListener('pointerdown', e => { view.setPointerCapture(e.pointerId); pointers.set(e.pointerId, [e.clientX, e.clientY]); });
view.addEventListener('pointermove', e => {
  const prev = pointers.get(e.pointerId);
  if (!prev) return;
  pointers.set(e.pointerId, [e.clientX, e.clientY]);
  if (pointers.size > 1) {
    const [a, b] = [...pointers.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
    if (pinch) setZoom(zoom * pinch / d);
    pinch = d;
  } else {
    yaw -= (e.clientX - prev[0]) * .008;
    pitch = Math.min(1.45, Math.max(.02, pitch + (e.clientY - prev[1]) * .008));
  }
});
for (const type of ['pointerup', 'pointercancel']) view.addEventListener(type, e => { pointers.delete(e.pointerId); pinch = 0; });
view.addEventListener('wheel', e => { e.preventDefault(); setZoom(zoom * (1 + e.deltaY * .001)); }, { passive: false });

function resize() {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();
(function frame() {
  requestAnimationFrame(frame);
  const d = zoom * Math.max(5.6, 4.6 / camera.aspect);
  camera.position.set(Math.sin(yaw) * Math.cos(pitch) * d, 1 + Math.sin(pitch) * d, Math.cos(yaw) * Math.cos(pitch) * d);
  camera.lookAt(0, 1, 0);
  renderer.render(scene, camera);
})();
