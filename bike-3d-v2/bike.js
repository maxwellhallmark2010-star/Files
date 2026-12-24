'use strict';
const T = THREE, TAU = Math.PI * 2, $ = id => document.getElementById(id);
const V = (x, y, z = 0) => new T.Vector3(x, y, z);
const view = $('view');

// ---------- renderer, studio reflections, lights ----------
const renderer = new T.WebGLRenderer({ canvas: view, antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = T.PCFSoftShadowMap;
renderer.outputEncoding = T.sRGBEncoding;
renderer.toneMapping = T.ACESFilmicToneMapping;
const scene = new T.Scene(), camera = new T.PerspectiveCamera(32, 1, .1, 50);

{ // softboxes rendered into an environment map, so paint and chrome have something to reflect
  const studio = new T.Scene();
  studio.background = new T.Color(0x3a4048);
  for (const [color, x, y, z, w, h] of [[0xffffff, 0, 6, 1, 8, 4], [0xfff0dd, -6, 2, 3, 2, 6], [0xcfe2ff, 6, 2, -3, 2, 6], [0x8a8f96, 0, -5, 0, 14, 14]]) {
    const p = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color, side: T.DoubleSide }));
    p.position.set(x, y, z); p.lookAt(0, 0, 0); studio.add(p);
  }
  scene.environment = new T.PMREMGenerator(renderer).fromScene(studio, .03).texture;
}
scene.add(new T.HemisphereLight(0xffffff, 0x444450, .35));
const key = new T.DirectionalLight(0xfff4e6, 1.3);
key.position.set(1.5, 4, 2.5);
key.castShadow = true;
key.shadow.mapSize.set(2048, 2048);
key.shadow.radius = 4; key.shadow.bias = -.0005;
Object.assign(key.shadow.camera, { left: -1.6, right: 1.6, top: 1.6, bottom: -1.6 });
scene.add(key);

// ---------- materials and builders ----------
const std = (color, roughness, metalness = 0) => new T.MeshStandardMaterial({ color: new T.Color(color).convertSRGBToLinear(), roughness, metalness });
const M = {
  paint: std(0x0f7c78, .22, .55), chrome: std(0xe6e9ee, .16, 1), alloy: std(0x9ba1a8, .38, .9),
  black: std(0x17181a, .5, .3), rubber: std(0x121213, .92), tan: std(0xb98a55, .8), tape: std(0x6b3f22, .75), leather: std(0x7a4a28, .55),
};
function mesh(geo, mat, parent, pos) {
  const m = new T.Mesh(geo, mat);
  if (pos) m.position.copy(pos);
  m.castShadow = m.receiveShadow = true;
  parent.add(m);
  return m;
}
function tube(parent, a, b, r, mat = M.paint, r2 = r) {     // tapered rod from a to b
  const d = b.clone().sub(a), m = mesh(new T.CylinderGeometry(r2, r, d.length(), 16), mat, parent, a.clone().add(b).multiplyScalar(.5));
  m.quaternion.setFromUnitVectors(V(0, 1), d.normalize());
  return m;
}
const curve = (parent, pts, r, mat) => mesh(new T.TubeGeometry(new T.CatmullRomCurve3(pts), pts.length * 12, r, 10), mat, parent);
const joint = (parent, p, r, mat = M.paint) => mesh(new T.SphereGeometry(r, 16, 12), mat, parent, p);
function disc(parent, r, depth, mat, pos, seg = 32) {       // cylinder facing sideways (axis = z)
  const m = mesh(new T.CylinderGeometry(r, r, depth, seg), mat, parent, pos);
  m.rotation.x = Math.PI / 2;
  return m;
}
function sprocket(parent, r, teeth, hole, mat, z) {
  const s = new T.Shape();
  for (let i = 0; i <= teeth * 4; i++) {
    const a = i / (teeth * 4) * TAU, rr = r + (i % 4 < 2 ? .004 : -.003);
    s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * rr, Math.sin(a) * rr);
  }
  s.holes.push(new T.Path().absarc(0, 0, hole, 0, TAU, true));
  return mesh(new T.ExtrudeGeometry(s, { depth: .004, bevelEnabled: false }), mat, parent, V(0, 0, z));
}

// ---------- geometry of the frame (side view in XY, facing +x) ----------
const R = .34;
const rear = V(-.51, R), front = V(.52, R), bb = V(-.09, .275);
const seatTop = V(-.255, .82), headBot = V(.37, .68), headTop = V(.323, .83);
const axis = headTop.clone().sub(headBot).normalize();      // steering axis

const bike = new T.Group(); scene.add(bike);
const steer = new T.Group(); steer.position.copy(headBot); bike.add(steer);
const nose = new T.Group(); nose.position.copy(headBot).negate(); steer.add(nose); // front end, in bike coordinates

function wheel(parent, at) {
  const w = new T.Group(); w.position.copy(at); parent.add(w);
  const ring = (r, t, mat, z = 0) => mesh(new T.TorusGeometry(r, t, 14, 96), mat, w, V(0, 0, z));
  ring(R - .019, .019, M.rubber);
  for (const z of [-.012, .012]) { ring(R - .034, .0085, M.tan, z); ring(R - .056, .004, M.chrome, z * .8); }
  ring(R - .052, .012, M.black);
  disc(w, .012, .13, M.chrome, V(0, 0, 0), 12);
  for (const z of [-.036, .036]) disc(w, .03, .007, M.alloy, V(0, 0, z));
  for (let i = 0; i < 28; i++) {                            // tangentially laced spokes
    const side = i % 2 ? 1 : -1, a = i / 28 * TAU, b = a + (i % 4 < 2 ? .5 : -.5);
    tube(w, V(Math.cos(b) * .028, Math.sin(b) * .028, .036 * side), V(Math.cos(a) * (R - .055), Math.sin(a) * (R - .055), .004 * side), .0016, M.chrome);
  }
  tube(w, V(0, R - .058), V(0, R - .085), .003, M.alloy);   // valve stem
  return w;
}
const rearWheel = wheel(bike, rear), frontWheel = wheel(nose, front);

// main triangle
tube(bike, bb, seatTop, .018);
tube(bike, V(-.243, .78), V(.338, .782), .0155);
tube(bike, bb, V(.362, .707), .023);
tube(bike, headBot, headTop, .026);
joint(bike, bb, .027);
disc(bike, .034, .085, M.paint, bb);
for (const p of [V(-.243, .78), V(.338, .782), V(.362, .707)]) joint(bike, p, .021);
for (const [a, b] of [[headBot, -.02], [headTop, .02]]) tube(bike, a, a.clone().addScaledVector(axis, b), .03, M.chrome);
for (const s of [-1, 1]) {
  const drop = V(rear.x, rear.y, .052 * s);
  tube(bike, V(bb.x, bb.y, .032 * s), drop, .012, M.paint, .008);
  tube(bike, V(-.243, .775, .016 * s), drop, .01, M.paint, .007);
  joint(bike, drop, .012, M.chrome);
  // curved fork blades
  curve(nose, [V(.374, .665, .032 * s), V(.425, .53, .045 * s), V(.478, .415, .052 * s), V(front.x, front.y, .052 * s)], .0115, M.paint);
  disc(nose, .012, .012, M.chrome, V(front.x, front.y, .06 * s), 8);
}
tube(nose, V(.37, .668, -.038), V(.37, .668, .038), .018);   // fork crown
tube(nose, headBot, headTop, .012, M.chrome);

// stem and curved drop bars
const stemTop = headTop.clone().addScaledVector(axis, .055), clamp = V(.405, .893);
tube(nose, headTop, stemTop, .015, M.chrome);
tube(nose, stemTop, clamp, .014, M.chrome);
joint(nose, stemTop, .018, M.chrome);
tube(nose, V(.405, .893, -.07), V(.405, .893, .07), .0125, M.chrome);
for (const s of [-1, 1]) {
  const P = (x, y, z) => V(x, y, z * s);
  curve(nose, [P(.405, .893, .065), P(.41, .893, .17), P(.45, .892, .2), P(.505, .875, .205), P(.52, .825, .207), P(.49, .77, .209), P(.42, .762, .21)], .0145, M.tape);
  disc(nose, .0165, .012, M.chrome, P(.42, .762, .21), 16).rotation.set(0, 0, Math.PI / 2);
  curve(nose, [P(.492, .877, .205), P(.52, .9, .206), P(.54, .915, .207)], .017, M.black);   // hood
  curve(nose, [P(.532, .9, .207), P(.562, .86, .208), P(.55, .8, .208)], .006, M.chrome);    // lever
}
curve(nose, [V(.535, .915, .2), V(.53, .99, .1), V(.43, .83, .03), V(.4, .73, .012)], .0033, M.black);
curve(bike, [V(.32, .805, .03), V(.05, .81, .02), V(-.21, .805, .02), V(-.27, .73, .015)], .0033, M.black);

// brake calipers
for (const [parent, x, y] of [[nose, .405, .662], [bike, -.335, .655]]) {
  for (const s of [-1, 1]) curve(parent, [V(x, y, .01 * s), V(x + (x > 0 ? .022 : -.028), y - .012, .034 * s), V(x + (x > 0 ? .032 : -.04), y - .045, .022 * s)], .006, M.alloy);
  disc(parent, .012, .03, M.chrome, V(x, y, 0), 10);
}

// seat post and leather saddle
const postTop = V(-.285, .92);
tube(bike, seatTop, V(-.262, .843), .022);
tube(bike, seatTop, postTop, .0125, M.chrome);
{
  const s = new T.Shape();                                  // outline seen from above, nose at +x
  s.moveTo(.135, 0);
  s.bezierCurveTo(.135, .022, .06, .02, .01, .03);
  s.bezierCurveTo(-.05, .085, -.135, .085, -.135, 0);
  s.bezierCurveTo(-.135, -.085, -.05, -.085, .01, -.03);
  s.bezierCurveTo(.06, -.02, .135, -.022, .135, 0);
  const seat = mesh(new T.ExtrudeGeometry(s, { depth: .014, bevelThickness: .012, bevelSize: .008, bevelSegments: 4, curveSegments: 24 }), M.leather, bike, V(-.28, .958, 0));
  seat.rotation.x = Math.PI / 2;
  for (const z of [-.028, .028]) curve(bike, [V(-.375, .933, z), V(-.3, .917, z * .6), V(-.23, .918, z * .5), V(-.175, .938, 0)], .004, M.chrome);
}

// bottle and cage on the down tube
{
  const g = new T.Group(), dir = V(.362, .707).sub(bb).normalize(), up = V(-dir.y, dir.x);
  g.position.copy(bb).addScaledVector(dir, .27).addScaledVector(up, .058);
  g.quaternion.setFromUnitVectors(V(0, 1), dir);
  bike.add(g);
  mesh(new T.CylinderGeometry(.033, .033, .16, 24), std(0xf1ece0, .35), g);
  mesh(new T.CylinderGeometry(.034, .034, .04, 24), M.paint, g);
  mesh(new T.CylinderGeometry(.014, .026, .035, 16), M.black, g, V(0, .097));
  for (const y of [-.05, .045]) mesh(new T.TorusGeometry(.036, .003, 8, 32), M.chrome, g, V(0, y)).rotation.x = Math.PI / 2;
}

// ---------- drivetrain ----------
const RING = .098, COG = .042, CHAIN_Z = .055;
const cassette = new T.Group(); cassette.position.copy(rear); bike.add(cassette);
[[COG, 0], [.035, .007], [.029, .014]].forEach(([r, z]) => sprocket(cassette, r, Math.round(r * 380), .012, M.alloy, CHAIN_Z - .002 + z - (z ? .022 : 0)));

const crank = new T.Group(); crank.position.copy(bb); bike.add(crank);
sprocket(crank, RING, 44, .076, M.chrome, CHAIN_Z - .002);
for (let i = 0; i < 5; i++) { const a = i / 5 * TAU; tube(crank, V(0, 0, CHAIN_Z), V(Math.cos(a) * .08, Math.sin(a) * .08, CHAIN_Z), .008, M.chrome, .005); }
disc(crank, .024, .14, M.chrome, V(0, 0, .005));
const pedals = [1, -1].map(s => {
  const end = V(.165 * s, 0, .082 * s);
  tube(crank, V(0, 0, .072 * s), end, .012, M.chrome, .008);
  const p = new T.Group(); p.position.set(end.x, 0, .125 * s); crank.add(p);
  tube(p, V(0, 0, -.045 * s), V(0, 0, .035 * s), .006, M.chrome);
  for (const x of [-.04, .04]) mesh(new T.BoxGeometry(.008, .024, .075), M.alloy, p, V(x, 0));
  for (const z of [-.035, .035]) mesh(new T.BoxGeometry(.088, .016, .006), M.black, p, V(0, 0, z));
  return p;
});

// chain: the path wraps both sprockets along their common tangents, links slide along it
const chainPath = (() => {
  const d = bb.clone().sub(rear), phi = Math.atan2(d.y, d.x), beta = Math.acos((COG - RING) / d.length()), pts = [];
  const arc = (c, r, from, to) => { for (let i = 0; i <= 32; i++) { const a = from + (to - from) * i / 32; pts.push(V(c.x + Math.cos(a) * r, c.y + Math.sin(a) * r, CHAIN_Z)); } };
  arc(rear, COG, phi + beta, phi - beta + TAU);
  arc(bb, RING, phi - beta, phi + beta);
  pts.push(pts[0].clone());
  const at = [0];
  for (let i = 1; i < pts.length; i++) at.push(at[i - 1] + pts[i].distanceTo(pts[i - 1]));
  return { pts, at, length: at[at.length - 1] };
})();
const LINKS = Math.round(chainPath.length / .0127);
const chain = new T.InstancedMesh(new T.BoxGeometry(.0105, .008, .008), std(0x55585e, .35, 1), LINKS);
chain.castShadow = true; chain.frustumCulled = false; bike.add(chain);
const link = new T.Object3D();
function moveChain(offset) {
  const { pts, at, length } = chainPath;
  for (let n = 0; n < LINKS; n++) {
    const s = ((n / LINKS * length + offset) % length + length) % length;
    let i = 1; while (at[i] < s) i++;
    link.position.lerpVectors(pts[i - 1], pts[i], (s - at[i - 1]) / (at[i] - at[i - 1] || 1));
    link.rotation.z = Math.atan2(pts[i].y - pts[i - 1].y, pts[i].x - pts[i - 1].x);
    link.scale.y = n % 2 ? .7 : 1;
    link.updateMatrix(); chain.setMatrixAt(n, link.matrix);
  }
  chain.instanceMatrix.needsUpdate = true;
}

// ---------- floor ----------
const floor = mesh(new T.PlaneGeometry(20, 20), new T.ShadowMaterial({ opacity: .35 }), scene);
floor.rotation.x = -Math.PI / 2; floor.castShadow = false;
const dashes = Array.from({ length: 12 }, (_, i) => {
  const m = mesh(new T.PlaneGeometry(.22, .018), new T.MeshBasicMaterial({ color: 0xffffff, transparent: true }), scene, V(i * .45 - 2.7, .001, .42));
  m.rotation.x = -Math.PI / 2; m.castShadow = m.receiveShadow = false; m.visible = false;
  return m;
});

// ---------- controls and loop ----------
let riding = false, spinning = true, speed = 0, travel = 0, chainAt = 0, yaw = .55, pitch = .2, zoom = 1, pinch = 0;
const pointers = new Map();
const setZoom = z => zoom = Math.min(2.2, Math.max(.4, z));
view.addEventListener('pointerdown', e => { view.setPointerCapture(e.pointerId); pointers.set(e.pointerId, [e.clientX, e.clientY]); spinning = false; });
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
$('ride').onclick = () => { riding = !riding; $('ride').textContent = riding ? 'Stop' : 'Ride'; };
$('spin').onclick = () => spinning = !spinning;
for (const b of document.querySelectorAll('[data-paint]')) b.onclick = () => M.paint.color.set(b.dataset.paint).convertSRGBToLinear();

function resize() {
  renderer.setSize(view.clientWidth, view.clientHeight, false);
  camera.aspect = view.clientWidth / view.clientHeight;
  camera.updateProjectionMatrix();
}
new ResizeObserver(resize).observe(view);
resize();

let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min((now - last) / 1000, .05); last = now;
  speed += ((riding ? 3.2 : 0) - speed) * Math.min(1, dt * 1.6);
  const turn = speed * dt / R;                              // wheel radians this frame
  rearWheel.rotation.z -= turn; frontWheel.rotation.z -= turn; cassette.rotation.z -= turn;
  crank.rotation.z -= turn * COG / RING;                    // gearing, so the chain stays in step
  for (const p of pedals) p.rotation.z = -crank.rotation.z;
  chainAt -= turn * COG; moveChain(chainAt);
  steer.quaternion.setFromAxisAngle(axis, Math.sin(now * .0011) * .1 * speed / 3.2 - (riding ? 0 : .22));
  travel += speed * dt;
  dashes.forEach((m, i) => {
    m.position.x = (((i * .45 - travel) % 5.4) + 5.4) % 5.4 - 2.7;
    m.visible = speed > .05; m.material.opacity = Math.max(0, 1 - Math.abs(m.position.x) / 2.6) * .6;
  });
  if (spinning) yaw += dt * .25;
  const dist = zoom * Math.max(2.7, 3.3 / camera.aspect);     // whole bike fits in portrait too
  camera.position.set(Math.sin(yaw) * Math.cos(pitch) * dist, .5 + Math.sin(pitch) * dist, Math.cos(yaw) * Math.cos(pitch) * dist);
  camera.lookAt(0, .5, 0);
  renderer.render(scene, camera);
}
requestAnimationFrame(frame);
