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
