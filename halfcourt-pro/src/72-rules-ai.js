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
