'use strict';
const T = THREE, view = document.getElementById('view');
const renderer = new T.WebGLRenderer({ canvas: view, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
if (T.sRGBEncoding) renderer.outputEncoding = T.sRGBEncoding;
const scene = new T.Scene();
scene.background = new T.Color(0x2a2724);
const camera = new T.PerspectiveCamera(38, 1, .1, 50);
scene.add(new T.HemisphereLight(0xfff1dd, 0x3a2c20, .7));
const sun = new T.DirectionalLight(0xffffff, 1);
sun.position.set(3, 6, 4);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -3, right: 3, top: 3, bottom: -3 });
scene.add(sun);

// one canvas texture: vertical staves, each with its own tone, grain and dark seams
function staveTexture() {
  const W = 1024, H = 256, N = 20, c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d'), w = W / N;
  for (let i = 0; i < N; i++) {
    g.fillStyle = `hsl(${26 + Math.random() * 6}, 50%, ${30 + Math.random() * 10}%)`;
    g.fillRect(i * w, 0, w, H);
    for (let k = 0; k < 14; k++) {
      const x = i * w + Math.random() * w;
      g.strokeStyle = `rgba(${Math.random() < .6 ? '40,20,6' : '225,175,115'},${.07 + Math.random() * .16})`;
      g.lineWidth = .5 + Math.random() * 1.6;
      g.beginPath(); g.moveTo(x, 0); g.bezierCurveTo(x + 3, 80, x - 3, 170, x + 1, H); g.stroke();
    }
    g.fillStyle = 'rgba(15,6,0,.75)'; g.fillRect(i * w - 1, 0, 2.5, H);   // seam
  }
  const t = new T.CanvasTexture(c);
  t.anisotropy = 8;
  if (T.sRGBEncoding) t.encoding = T.sRGBEncoding;
  return t;
}
const woodMat = new T.MeshStandardMaterial({ map: staveTexture(), roughness: .8 });
const ironMat = new T.MeshStandardMaterial({ color: 0x45464a, metalness: .8, roughness: .4 });
const barrel = new T.Group(); scene.add(barrel);
function add(geo, mat, x = 0, y = 0, z = 0) {
  const m = new T.Mesh(geo, mat);
  m.position.set(x, y, z); m.castShadow = m.receiveShadow = true;
  barrel.add(m);
  return m;
}

// body: one lathed bulge
const H = 2, TOP = .66, BELLY = .86, r = y => TOP + (BELLY - TOP) * Math.sin(y / H * Math.PI);
const profile = Array.from({ length: 41 }, (_, i) => new T.Vector2(r(H * i / 40), H * i / 40));
add(new T.LatheGeometry(profile, 80), woodMat);

// end caps, slightly sunken, with a raised rim
for (const [y, dir] of [[.07, 1], [H - .07, -1]]) {
  add(new T.CylinderGeometry(TOP - .03, TOP - .03, .05, 48), woodMat, 0, y, 0);
  add(new T.TorusGeometry(TOP - .01, .035, 8, 64), woodMat, 0, y - dir * .07, 0).rotation.x = Math.PI / 2;
}

// four iron hoops that follow the curve, each with a few rivets
for (const y of [.12, .5, H - .5, H - .12]) {
  const band = Array.from({ length: 6 }, (_, i) => new T.Vector2(r(y - .05 + i * .02) + .02, y - .05 + i * .02));
  add(new T.LatheGeometry(band, 80), ironMat).material.side = T.DoubleSide;
  add(new T.TorusGeometry(r(y) + .022, .012, 8, 80), ironMat, 0, y + .052, 0).rotation.x = Math.PI / 2;
  add(new T.TorusGeometry(r(y) + .022, .012, 8, 80), ironMat, 0, y - .052, 0).rotation.x = Math.PI / 2;
  for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3 + y; add(new T.SphereGeometry(.024, 10, 8), ironMat, Math.sin(a) * (r(y) + .03), y, Math.cos(a) * (r(y) + .03)); }
}

const floor = new T.Mesh(new T.PlaneGeometry(30, 30), new T.MeshStandardMaterial({ color: 0x3a3836, roughness: 1 }));
floor.rotation.x = -Math.PI / 2; floor.position.y = -.01; floor.receiveShadow = true;
scene.add(floor);

// drag to rotate, wheel or pinch to zoom
let yaw = .6, pitch = .4, zoom = 1, pinch = 0;
const pointers = new Map(), setZoom = z => zoom = Math.min(2, Math.max(.6, z));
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
for (const t of ['pointerup', 'pointercancel']) view.addEventListener(t, e => { pointers.delete(e.pointerId); pinch = 0; });
view.addEventListener('wheel', e => { e.preventDefault(); setZoom(zoom * (1 + e.deltaY * .001)); }, { passive: false });

function resize() {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
}
addEventListener('resize', resize); resize();
(function frame() {
  requestAnimationFrame(frame);
  const d = zoom * Math.max(5.4, 4.6 / camera.aspect);
  camera.position.set(Math.sin(yaw) * Math.cos(pitch) * d, 1 + Math.sin(pitch) * d, Math.cos(yaw) * Math.cos(pitch) * d);
  camera.lookAt(0, 1, 0);
  renderer.render(scene, camera);
})();
