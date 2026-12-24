'use strict';
const T = THREE, $ = id => document.getElementById(id), V = (x, y, z = 0) => new T.Vector3(x, y, z);
const v = $('view');
const renderer = new T.WebGLRenderer({ canvas: v, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
if (T.sRGBEncoding) renderer.outputEncoding = T.sRGBEncoding;
const scene = new T.Scene();
scene.background = new T.Color(0x26323a);
scene.fog = new T.Fog(0x26323a, 12, 32);
const camera = new T.PerspectiveCamera(40, 1, .1, 100);
scene.add(new T.HemisphereLight(0xe8f2ff, 0x3a3328, .7));
const sun = new T.DirectionalLight(0xffffff, 1);
sun.position.set(3, 6, 4);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -3, right: 3, top: 3, bottom: -3 });
scene.add(sun);

// road: a canvas texture we scroll to fake riding
const rc = document.createElement('canvas'); rc.width = rc.height = 256;
{
  const g = rc.getContext('2d');
  g.fillStyle = '#3b3e43'; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 1500; i++) { g.fillStyle = `rgba(${Math.random() < .5 ? 255 : 0},${Math.random() < .5 ? 255 : 0},${Math.random() < .5 ? 255 : 0},.05)`; g.fillRect(Math.random() * 256, Math.random() * 256, 2, 2); }
}
const roadTex = new T.CanvasTexture(rc);
roadTex.wrapS = roadTex.wrapT = T.RepeatWrapping;
roadTex.repeat.set(24, 24);
if (T.sRGBEncoding) roadTex.encoding = T.sRGBEncoding;
const road = new T.Mesh(new T.PlaneGeometry(60, 60), new T.MeshStandardMaterial({ map: roadTex, roughness: .95 }));
road.rotation.x = -Math.PI / 2; road.receiveShadow = true;
scene.add(road);
const lc = document.createElement('canvas'); lc.width = 64; lc.height = 8;
{ const g = lc.getContext('2d'); g.fillStyle = '#e8c93a'; g.fillRect(0, 0, 32, 8); }
const lineTex = new T.CanvasTexture(lc);
lineTex.wrapS = lineTex.wrapT = T.RepeatWrapping; lineTex.repeat.set(30, 1);
if (T.sRGBEncoding) lineTex.encoding = T.sRGBEncoding;
const centre = new T.Mesh(new T.PlaneGeometry(60, .16), new T.MeshBasicMaterial({ map: lineTex, transparent: true, alphaTest: .5 }));
centre.rotation.x = -Math.PI / 2; centre.position.set(0, .002, -1.6);
scene.add(centre);

const mats = {
  frame: new T.MeshStandardMaterial({ color: 0xc8281e, metalness: .5, roughness: .35 }),
  metal: new T.MeshStandardMaterial({ color: 0xc9ced4, metalness: .9, roughness: .3 }),
  dark: new T.MeshStandardMaterial({ color: 0x1b1b1d, roughness: .8 }),
  rubber: new T.MeshStandardMaterial({ color: 0x151516, roughness: .95 }),
  seat: new T.MeshStandardMaterial({ color: 0x2a2018, roughness: .7 }),
};
const bike = new T.Group();
scene.add(bike);
const shade = m => { m.castShadow = true; return m; };

// a tube between two points (bike lies in the XY plane, facing +x)
function tube(a, b, r, mat = mats.frame, parent = bike, z = 0) {
  const d = new T.Vector3().subVectors(b, a), m = shade(new T.Mesh(new T.CylinderGeometry(r, r, d.length(), 12), mat));
  m.position.copy(a).add(b).multiplyScalar(.5);
  m.position.z += z;
  m.quaternion.setFromUnitVectors(V(0, 1), d.normalize());
  parent.add(m);
  return m;
}
const ball = (p, r, mat = mats.frame) => { const m = shade(new T.Mesh(new T.SphereGeometry(r, 12, 8), mat)); m.position.copy(p); bike.add(m); };

const R = .34, WB = .5;                                     // wheel radius, half wheelbase
const rear = V(-WB, R), front = V(WB, R), bb = V(-.1, .3);
const seatTop = V(-.2, .86), headTop = V(.36, .84), headBot = V(.4, .68);

function wheel(center) {
  const g = new T.Group(); g.position.copy(center);
  g.add(shade(new T.Mesh(new T.TorusGeometry(R - .03, .03, 12, 56), mats.rubber)));
  g.add(shade(new T.Mesh(new T.TorusGeometry(R - .068, .008, 8, 56), mats.metal)));
  const hub = shade(new T.Mesh(new T.CylinderGeometry(.03, .03, .12, 14), mats.metal));
  hub.rotation.x = Math.PI / 2; g.add(hub);
  for (let i = 0; i < 32; i++) {                            // crossed spokes on both sides of the hub
    const a = i / 32 * Math.PI * 2, side = i % 2 ? .035 : -.035, len = R - .075;
    const s = new T.Mesh(new T.CylinderGeometry(.0035, .0035, len, 4), mats.metal);
    s.position.set(-Math.sin(a + side * 1.5) * len / 2, Math.cos(a + side * 1.5) * len / 2, side);
    s.rotation.z = a + side * 1.5;
    g.add(s);
  }
  bike.add(g);
  return g;
}
const rearWheel = wheel(rear), frontWheel = wheel(front);

// frame, both sides of the rear triangle and fork
tube(bb, seatTop, .017);
tube(seatTop, headTop, .017);
tube(bb, headBot, .022);
tube(headBot, headTop, .024);
for (const z of [-.05, .05]) {
  tube(bb, rear, .011, mats.frame, bike, z);                // chain stays
  tube(seatTop.clone().add(V(-.01, -.06)), rear, .01, mats.frame, bike, z);   // seat stays
  tube(headBot, front, .014, mats.metal, bike, z * 1.3);    // fork legs
}
for (const [p, r] of [[bb, .03], [seatTop, .02], [headTop, .026], [headBot, .026]]) ball(p, r);
const stemTop = V(.35, .95);
tube(headTop, stemTop, .012, mats.metal);

// handlebars: a drop bar built from three tubes per side
const bar = new T.Group(); bar.position.copy(stemTop); bike.add(bar);
tube(V(0, 0, -.2), V(0, 0, .2), .012, mats.metal, bar);
for (const s of [-1, 1]) {
  tube(V(0, 0, .2 * s), V(.09, 0, .2 * s), .012, mats.metal, bar);
  tube(V(.09, 0, .2 * s), V(.13, -.1, .2 * s), .012, mats.metal, bar);
  tube(V(.13, -.1, .2 * s), V(.02, -.16, .2 * s), .012, mats.metal, bar);
  tube(V(0, 0, .2 * s), V(.12, 0, .2 * s), .018, mats.dark, bar);
}

// seat post and saddle
const postTop = V(-.235, 1);
tube(seatTop, postTop, .014, mats.metal);
const saddle = shade(new T.Mesh(new T.SphereGeometry(.1, 16, 10), mats.seat));
saddle.scale.set(1.6, .4, .75); saddle.position.set(-.22, 1.03, 0);
bike.add(saddle);

// drivetrain: crank group turns, pedals stay level
const crank = new T.Group(); crank.position.copy(bb); bike.add(crank);
const ring = shade(new T.Mesh(new T.CylinderGeometry(.095, .095, .012, 40), mats.metal));
ring.rotation.x = Math.PI / 2; ring.position.z = .06; crank.add(ring);
const pedals = [];
for (const s of [1, -1]) {
  const arm = new T.Group(); arm.rotation.z = s > 0 ? 0 : Math.PI; crank.add(arm);
  tube(V(0, 0), V(0, -.17), .01, mats.metal, arm, .08 * s);
  const pedal = shade(new T.Mesh(new T.BoxGeometry(.1, .018, .06), mats.dark));
  pedal.position.set(0, -.17, .11 * s); arm.add(pedal); pedals.push([pedal, arm]);
}
const cog = shade(new T.Mesh(new T.CylinderGeometry(.04, .04, .012, 20), mats.metal));
cog.rotation.x = Math.PI / 2; cog.position.set(rear.x, rear.y, .06); bike.add(cog);
tube(V(bb.x, bb.y + .095), V(rear.x, rear.y + .04), .004, mats.dark, bike, .06);
tube(V(bb.x, bb.y - .095), V(rear.x, rear.y - .04), .004, mats.dark, bike, .06);

// a small bell and light for personality
ball(V(.33, .97, .1), .018, mats.metal);
const lamp = shade(new T.Mesh(new T.CylinderGeometry(.025, .03, .05, 12), mats.dark));
lamp.rotation.z = Math.PI / 2; lamp.position.set(.42, .93, 0); bike.add(lamp);

// ---- animation, ride toggle, orbit camera ----
let riding = false, speed = 0, yaw = .9, pitch = .25, dist = 3.4, spin = true;
const pts = new Map();
let pinch = 0;
v.addEventListener('pointerdown', e => { v.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]); spin = false; });
v.addEventListener('pointermove', e => {
  const p = pts.get(e.pointerId); if (!p) return;
  if (pts.size === 2) { const [a, b] = [...pts.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch) dist = Math.min(8, Math.max(1.8, dist * pinch / d)); pinch = d; }
  else { yaw -= (e.clientX - p[0]) * .008; pitch = Math.min(1.45, Math.max(.02, pitch + (e.clientY - p[1]) * .008)); }
  pts.set(e.pointerId, [e.clientX, e.clientY]);
});
const up = e => { pts.delete(e.pointerId); pinch = 0; };
v.addEventListener('pointerup', up); v.addEventListener('pointercancel', up);
v.addEventListener('wheel', e => { e.preventDefault(); dist = Math.min(8, Math.max(1.8, dist * (1 + e.deltaY * .001))); }, { passive: false });
$('ride').onclick = () => { riding = !riding; $('ride').textContent = riding ? 'Stop' : 'Ride'; };
$('spin').onclick = () => spin = !spin;
function resize() {
  const w = v.clientWidth || innerWidth, h = v.clientHeight || innerHeight;
  renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
}
new ResizeObserver(resize).observe(v); resize();

let last = performance.now();
(function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min((now - last) / 1000, .05); last = now;
  speed += ((riding ? 6 : 0) - speed) * Math.min(1, dt * 2);   // metres per second
  const roll = speed * dt / R;
  rearWheel.rotation.z -= roll; frontWheel.rotation.z -= roll;
  crank.rotation.z -= roll * .42;
  for (const [pedal, arm] of pedals) pedal.rotation.z = -arm.rotation.z - crank.rotation.z;
  roadTex.offset.x += speed * dt / 60 * 24;
  lineTex.offset.x += speed * dt / 60 * 30;
  bike.position.y = Math.sin(now * .02) * .002 * (speed / 6);
  if (spin) yaw += dt * .3;
  camera.position.set(Math.sin(yaw) * Math.cos(pitch) * dist, .5 + Math.sin(pitch) * dist, Math.cos(yaw) * Math.cos(pitch) * dist);
  camera.lookAt(0, .5, 0);
  renderer.render(scene, camera);
})(performance.now());
window.__bike = { ride: () => $('ride').click() };
