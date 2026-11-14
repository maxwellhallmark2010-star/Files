/* ============================================================
   Online — what gets replicated and how conflicts resolve.
   Every client simulates its own player. Each ball has one
   authority (whoever last handled it) and a version number:
   grabbing, stealing or blocking bumps the version, and the
   higher version wins everywhere. The host runs the 1v1 rules.
   ============================================================ */
const Online = {
  lastEv: {}, evq: [], evSeq: 0, pubT: 0, started: false, lobbyMode: '1v1', lastSwish: 0, target: 21,
  reset() { this.lastEv = {}; this.evq = []; this.evSeq = 0; this.started = false; this.lobbyMode = '1v1'; },
  emit(ev) { ev.unshift(++this.evSeq); this.evq.push(ev); if (this.evq.length > 8) this.evq.shift(); },
  packBall(b) {
    const f = (b.live ? 1 : 0) | (b.touchedRim ? 2 : 0) | (b.touchedBoard ? 4 : 0) | (b.touchedFloor ? 8 : 0) | (b.scored ? 16 : 0) | (b.dunk ? 32 : 0) | (b.blocked ? 64 : 0);
    return [b.id, b.ver, b.state === 'held' ? 0 : 1, b.holder, r3(b.pos.x), r3(b.pos.y), r3(b.pos.z), r2(b.vel.x), r2(b.vel.y), r2(b.vel.z), r2(b.spin.x), r2(b.spin.y), r2(b.spin.z), f, b.shooter, b.shotVal, r2(b.shotT), b.lastToucher];
  },
  state() {
    const G = Game, me = G.me, S = Store.data, st = { n: S.ap.name, ap: S.ap, e: this.evq, sm: [G.stats.makes, G.stats.att] };
    if (G.mode === 'online' && me) {
      const a = me.a;
      st.p = [r2(me.pos.x), r2(me.pos.z), r2(me.yaw), r2(me.vel.x), r2(me.vel.z), ACTS.indexOf(a.act), r2(a.t), a.hand, (a.def ? 1 : 0) | (a.released ? 2 : 0) | (a.mode === 'hold' ? 8 : 0), r2(a.T), r2(a.jumpH), r2(a.dribPh)];
      st.b = G.balls.filter((b) => b.auth === Net.myId).map(this.packBall);
    }
    if (Net.isHost) st.g = { m: this.lobbyMode, st: this.started ? 1 : 0, c: S.court, tm: S.ap.team, max: Net.max, lock: Net.locked ? 1 : 0, tg: S.settings.target, r: G.rules ? G.rules.s : null };
    return st;
  },
  publish() { const now = performance.now(); if (now - this.pubT > 45) { this.pubT = now; Net.publish(this.state()); } },

  // lobby / menus: keep my name visible and wait for the host's start signal
  lobby() {
    this.publish();
    if (!Net.isHost) { const h = Net.peers.get(Net.hostId); if (h && h.s && h.s.g) this.applyHost(h.s.g); }
    else if (Net.quick && !this.started && Net.peers.size >= 1 && [...Net.peers.values()].every((p) => p.s && p.s.ap)) this.hostStart('1v1');
  },
  hostStart(mode) { this.lobbyMode = mode; this.started = true; Net.lock(mode === '1v1'); Game.startOnline(mode); UI.show('hud'); this.pubT = 0; this.publish(); },
  hostStop() { this.started = false; Net.lock(false); Game.enterMenu(); UI.show('lobby'); },
  rematch() { const G = Game; if (!Net.isHost || !G.rules) return; const ids = G.rules.ids; G.rules.begin(ids[0], ids[1], Math.random() < 0.5 ? ids[0] : ids[1]); },
  applyHost(g) {
    const G = Game, court = sanitizeCourt(g.c), tm = clamp(g.tm | 0, 0, TEAMS.length - 1), key = JSON.stringify(court) + '|' + tm;
    this.lobbyMode = g.m === 'shoot' ? 'shoot' : '1v1'; this.target = g.tg || 21;
    if (g.st && G.mode !== 'online') { if (G.courtKey !== key) G.buildCourt(court, tm); G.startOnline(this.lobbyMode); UI.show('hud'); }
    else if (!g.st && G.mode === 'online') { G.enterMenu(); UI.show('lobby'); }
    else if (G.mode === 'online' && G.courtKey !== key) G.buildCourt(court, tm);
    if (g.r && G.rules && G.mode === 'online') G.rules.s = g.r;
  },

  // network -> world, before the local simulation step
  pre() {
    const G = Game, now = performance.now();
    for (const [id, pr] of Net.peers) {
      const s = pr.s; if (!s || !s.ap) continue;
      let p = G.players.get(id); const key = JSON.stringify(s.ap);
      if (!p) { if (G.sub === '1v1' && G.players.size >= 2) continue; p = G.addPlayer(id, s.ap, 'remote'); p.net.apKey = key; }
      else if (p.net.apKey !== key) { p.setAp(s.ap); p.rig.blob.visible = !App.q.shadows; p.net.apKey = key; }
      if (s.p && pr.t !== p.net.stamp) {
        p.net.stamp = pr.t; const v = s.p, n = p.net, a = p.a, act = ACTS[v[5]] || '';
        n.x = v[0]; n.z = v[1]; n.yaw = v[2]; n.vx = v[3]; n.vz = v[4]; n.t = 0;
        if (act !== a.act || Math.abs(a.t - v[6]) > 0.14) a.t = v[6]; a.act = act; a.hand = v[7] < 0 ? -1 : 1;
        const rel = !!(v[8] & 2); if (rel && !a.released) a.relT = 0; a.released = rel; a.def = !!(v[8] & 1); a.mode = v[8] & 8 ? 'hold' : 'dribble';
        a.T = v[9] || 1; a.jumpH = v[10] || 0.4; if (Math.abs(a.dribPh - v[11]) > 0.3 && Math.abs(a.dribPh - v[11]) < 0.7) a.dribPh = v[11];
      }
      if (Array.isArray(s.sm)) { p.stat.m = s.sm[0] | 0; p.stat.a = s.sm[1] | 0; }
      if (Array.isArray(s.b)) for (const rec of s.b) this.applyBall(id, rec, now);
      this.readEvents(id, s.e);
    }
    for (const [id, p] of [...G.players]) if (p.control === 'remote' && !Net.peers.has(id)) { G.say(p.ap.name + ' LEFT', 2); G.removePlayer(id); if (G.sub === '1v1') UI.opponentLeft(); }
    for (const b of [...G.balls]) if (b.auth !== Net.myId && b.id !== 'g' && now - b.seen > 2500) G.removeBall(b);
    if (!Net.isHost) { const h = Net.peers.get(Net.hostId); if (h && h.s && h.s.g) this.applyHost(h.s.g); }
  },
  post() { this.publish(); },

  readEvents(id, list) {
    if (!Array.isArray(list)) return; let last = this.lastEv[id];
    if (last == null) { this.lastEv[id] = list.length ? list[list.length - 1][0] : 0; return; }
    for (const ev of list) { if (!Array.isArray(ev) || ev[0] <= last) continue; last = ev[0]; this.onEvent(id, ev); }
    this.lastEv[id] = last;
  },
  onEvent(id, ev) {
    const G = Game;
    if (ev[1] === 'made') {
      const shooter = String(ev[2]), pts = ev[3] === 3 ? 3 : 2, sh = G.players.get(shooter);
      if (performance.now() - this.lastSwish > 900) { Sfx.swish(Court.cfg && Court.cfg.net === 'chain', !!ev[4]); this.lastSwish = performance.now(); if (Court.net) Court.net.kick(1.2); }
      if (G.rules && Net.isHost && shooter === id) G.rules.made(shooter, pts);
      if (sh && sh !== G.me) G.say(sh.ap.name + (ev[5] ? ' THROWS IT DOWN' : pts === 3 ? ' HITS THE THREE' : ' SCORES'), 1.5);
    }
  },
  applyBall(pub, r, now) {
    const G = Game, id = String(r[0]), ver = r[1] | 0; let b = G.balls.find((x) => x.id === id);
    if (!b) {
      if (G.sub === '1v1' || G.balls.length > 24) return;
      b = new BallObj(id); b.auth = pub; b.ver = ver; b.addTo(G.scene); b.blob.visible = !App.q.shadows; G.balls.push(b); this.copyBall(b, r, true); b.seen = now; return;
    }
    if (b.auth === Net.myId) {
      if (!(ver > b.ver || (ver === b.ver && pub < Net.myId))) return; // I keep it; they will yield
      const mine = G.me && G.me.ball === b; b.auth = pub; b.ver = ver; this.copyBall(b, r, true);
      if (mine) { G.strip(G.me); if (b.state === 'free') G.feedback('STRIPPED', 'bad'); }
    } else if (pub === b.auth) { if (ver >= b.ver) { b.ver = ver; this.copyBall(b, r, false); } }
    else if (ver > b.ver || (ver === b.ver && pub < b.auth)) { b.auth = pub; b.ver = ver; this.copyBall(b, r, true); }
    b.seen = now;
  },
  copyBall(b, r, snap) {
    const was = b.state, st = r[2] ? 'free' : 'held', f = r[13] | 0, newShot = st === 'free' && (was !== 'free' || (r[16] < b.shotT - 0.2 && f & 1));
    if (newShot || st === 'held') b.clearShot();
    b.state = st; b.holder = String(r[3] || '');
    b.live = !!(f & 1); b.touchedRim = b.touchedRim || !!(f & 2); b.touchedBoard = b.touchedBoard || !!(f & 4); b.touchedFloor = b.touchedFloor || !!(f & 8);
    b.scored = b.scored || !!(f & 16); b.dunk = !!(f & 32); b.blocked = !!(f & 64);
    b.shooter = String(r[14] || ''); b.shotVal = r[15] | 0; b.shotT = +r[16] || 0; b.lastToucher = String(r[17] || '');
    if (st === 'free') {
      const dx = r[4] - b.pos.x, dy = r[5] - b.pos.y, dz = r[6] - b.pos.z;
      if (snap || was !== 'free' || dx * dx + dy * dy + dz * dz > 0.5) { b.pos.set(r[4], r[5], r[6]); b.prevY = b.pos.y; } else { b.pos.x += dx * 0.35; b.pos.y += dy * 0.35; b.pos.z += dz * 0.35; }
      b.vel.set(r[7], r[8], r[9]); b.spin.set(r[10], r[11], r[12]); if (was !== 'free') b.freeT = 0;
    }
  },
};
