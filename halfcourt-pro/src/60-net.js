/* ============================================================
   Net — tiny state-replication layer with two transports:
   • PeerJS (WebRTC) when the game is hosted on a normal web page
   • the Claude artifact "room" when it runs inside claude.ai
   Every player publishes one small state object ~15-20x a second;
   the host relays. Sessions are found by a short join code.
   ============================================================ */
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const Net = {
  PREFIX: 'hcpro1-', ROOMP: 'hcp-', kind: null, detecting: null,
  active: false, isHost: false, myId: '', hostId: '', code: '', max: 2, locked: false, quick: false,
  peers: new Map(), my: null, onClosed: null, seq: 0,
  _peer: null, _conns: new Map(), _hc: null, _room: null, _ns: null, _lobby: null, _lastSend: 0, _hadHost: false, _released: false,

  detect() {
    if (this.detecting) return this.detecting;
    this.detecting = (async () => {
      try {
        if (window.claude && typeof window.claude.use === 'function') {
          const ns = await Promise.race([window.claude.use('room'), sleep(11000).then(() => null)]);
          if (ns) { this._ns = ns; this.kind = 'room'; return this.kind; }
        }
      } catch (e) { /* fall through */ }
      if (window.Peer && window.RTCPeerConnection) this.kind = 'peer';
      return this.kind;
    })();
    return this.detecting;
  },
  genCode() { const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; let s = ''; for (let i = 0; i < 5; i++) s += A[(Math.random() * A.length) | 0]; return s; },
  normCode(c) { return String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8); },
  err(code, message) { return { code, message }; },

  /* ---------- public API ---------- */
  async host(max) {
    await this.detect(); if (!this.kind) throw this.err('unavailable', 'Online play is not available here.');
    this.leave();
    for (let i = 0; i < 6; i++) {
      const code = this.genCode();
      try { if (this.kind === 'peer') await this._hostPeer(code, max); else await this._hostRoom(code, max); return code; }
      catch (e) { if (!e || e.code !== 'taken') throw e; }
    }
    throw this.err('network', 'Could not open a session. Try again.');
  },
  async join(code) {
    await this.detect(); if (!this.kind) throw this.err('unavailable', 'Online play is not available here.');
    code = this.normCode(code); if (code.length < 4) throw this.err('notfound', 'Enter the 5-character code from the host.');
    this.leave();
    if (this.kind === 'peer') await this._joinPeer(code); else await this._joinRoom(code);
  },
  async quickPlay() {
    await this.detect(); if (!this.kind) throw this.err('unavailable', 'Online play is not available here.');
    this.leave();
    const r = this.kind === 'peer' ? await this._quickPeer() : await this._quickRoom();
    this.quick = true; return r;
  },
  publish(state) { this.my = state; },
  lock(v) {
    this.locked = v;
    if (v && this._lobby) { const l = this._lobby; this._lobby = null; l.presence({ qp: null }).catch(() => {}).then(() => l.leave()).catch(() => {}); }
    if (v && this.quick && this.isHost && this._peer && !this._released) { this._released = true; try { this._peer.disconnect(); } catch (e) { /* frees the quick-play slot for the next pair */ } }
  },
  leave() {
    this.active = false;
    try { if (this._hc) this._hc.close(); } catch (e) { /* ignore */ }
    for (const c of this._conns.values()) { try { c.close(); } catch (e) { /* ignore */ } }
    try { if (this._peer) this._peer.destroy(); } catch (e) { /* ignore */ }
    try { if (this._room) this._room.leave().catch(() => {}); } catch (e) { /* ignore */ }
    try { if (this._lobby) this._lobby.leave().catch(() => {}); } catch (e) { /* ignore */ }
    this._peer = null; this._hc = null; this._room = null; this._lobby = null; this._conns.clear(); this.peers.clear();
    this.isHost = false; this.myId = ''; this.hostId = ''; this.code = ''; this.locked = false; this.quick = false; this._hadHost = false; this._released = false;
  },
  _closed(reason) { if (!this.active) return; this.leave(); if (this.onClosed) this.onClosed(reason); },
  _recv(id, s) {
    if (!s || typeof s !== 'object') return;
    const prev = this.peers.get(id);
    if (prev && prev.s.q != null && s.q != null && s.q < prev.s.q && prev.s.q - s.q < 2000) return; // stale packet
    this.peers.set(id, { s, t: performance.now() });
  },
  tick(now) {
    if (!this.active) return;
    if (this.kind === 'room' && this._room) this._roomPeers(this._room.peers());
    const hz = this.kind === 'room' ? 14 : 20; if (now - this._lastSend < 1000 / hz) return; this._lastSend = now;
    if (!this.my) return; this.my.q = ++this.seq;
    if (this.kind === 'peer') {
      if (this.isHost) {
        for (const [id, conn] of this._conns) {
          if (!conn.open) continue; const a = {}; a[this.myId] = this.my;
          for (const [pid, p] of this.peers) if (pid !== id) a[pid] = p.s;
          try { conn.send({ a }); } catch (e) { /* dropped frame */ }
        }
        for (const [id, p] of this.peers) if (now - p.t > 8000) { this.peers.delete(id); const c = this._conns.get(id); if (c) { try { c.close(); } catch (e) { /* ignore */ } this._conns.delete(id); } }
      } else if (this._hc) {
        if (this._hc.open) { try { this._hc.send({ s: this.my }); } catch (e) { /* dropped frame */ } }
        const h = this.peers.get(this.hostId); if (h && now - h.t > 9000) this._closed('Lost connection to the host.');
      }
    } else if (this._room) this._room.presence({ r: this.isHost ? 'h' : 'c', s: this.my }).catch(() => {});
  },

  /* ---------- PeerJS transport ---------- */
  _peerOpts() {
    let o = { debug: 0 };
    try { const q = new URLSearchParams(location.search).get('broker'); if (q) { const [h, p] = q.split(':'); o = { host: h, port: +p || 9000, path: '/', secure: false, debug: 0 }; } } catch (e) { /* default broker */ }
    return o;
  },
  _openPeer(id) {
    return new Promise((res, rej) => {
      let done = false; const peer = id ? new Peer(id, this._peerOpts()) : new Peer(this._peerOpts());
      const to = setTimeout(() => { if (done) return; done = true; try { peer.destroy(); } catch (e) { /* ignore */ } rej(this.err('network', 'Could not reach the matchmaking server. Check your connection.')); }, 13000);
      peer.on('open', () => { if (done) return; done = true; clearTimeout(to); res(peer); });
      peer.on('error', (er) => {
        if (done) return; done = true; clearTimeout(to); try { peer.destroy(); } catch (e) { /* ignore */ }
        rej(er && er.type === 'unavailable-id' ? this.err('taken', 'Code in use.') : this.err('network', 'Could not reach the matchmaking server (' + ((er && er.type) || 'error') + ').'));
      });
    });
  },
  async _hostPeer(code, max) {
    const peer = await this._openPeer(this.PREFIX + code);
    this._peer = peer; this.myId = peer.id; this.hostId = peer.id; this.isHost = true; this.code = code; this.max = max; this.active = true;
    peer.on('connection', (conn) => {
      conn.on('open', () => {
        if (this.locked || this._conns.size + 1 >= this.max) { try { conn.send({ full: 1 }); } catch (e) { /* ignore */ } setTimeout(() => { try { conn.close(); } catch (e) { /* ignore */ } }, 500); return; }
        this._conns.set(conn.peer, conn);
      });
      conn.on('data', (d) => { if (d && d.s && this._conns.has(conn.peer)) this._recv(conn.peer, d.s); });
      const drop = () => { if (this._conns.get(conn.peer) === conn) { this._conns.delete(conn.peer); this.peers.delete(conn.peer); } };
      conn.on('close', drop); conn.on('error', drop);
    });
    peer.on('disconnected', () => { if (this.active && !this._released && this._peer === peer) { try { peer.reconnect(); } catch (e) { /* ignore */ } } });
  },
  async _joinPeer(code) {
    const peer = await this._openPeer(null);
    await new Promise((res, rej) => {
      let done = false;
      const fail = (c, m) => { if (done) return; done = true; clearTimeout(to); try { peer.destroy(); } catch (e) { /* ignore */ } rej(this.err(c, m)); };
      const to = setTimeout(() => fail('notfound', 'No session answered that code.'), 13000);
      peer.on('error', (er) => { if (er && er.type === 'peer-unavailable') fail('notfound', 'No session found with that code.'); else fail('network', 'Connection problem (' + ((er && er.type) || 'error') + ').'); });
      const conn = peer.connect(this.PREFIX + code, { reliable: false, serialization: 'json' });
      conn.on('open', () => { try { conn.send({ s: this.my || { hello: 1 } }); } catch (e) { /* ignore */ } });
      conn.on('data', (d) => {
        if (!d) return;
        if (d.full) return fail('full', 'That session is full or already playing.');
        if (!d.a) return;
        if (!done) { done = true; clearTimeout(to); this._peer = peer; this._hc = conn; this.myId = peer.id; this.hostId = this.PREFIX + code; this.isHost = false; this.code = code; this.active = true; res(); }
        for (const id in d.a) this._recv(id, d.a[id]);
        for (const id of [...this.peers.keys()]) if (!(id in d.a)) this.peers.delete(id);
      });
      conn.on('close', () => { if (!done) fail('notfound', 'The session closed.'); else if (this._hc === conn) this._closed('The host left the session.'); });
      conn.on('error', () => { if (!done) fail('network', 'Connection failed.'); });
    });
  },
  async _quickPeer() {
    for (let slot = 1; slot <= 6; slot++) {
      const code = 'QUICK' + slot;
      try { await this._joinPeer(code); return { role: 'c' }; }
      catch (e) {
        if (e.code === 'notfound') { try { await this._hostPeer(code, 2); return { role: 'h' }; } catch (e2) { if (e2.code !== 'taken') throw e2; } }
        else if (e.code !== 'full') throw e;
      }
    }
    throw this.err('full', 'Every quick-play court is busy right now. Try again in a moment.');
  },

  /* ---------- Claude artifact room transport ---------- */
  async _waitFor(fn, ms) { const t0 = performance.now(); for (;;) { const v = fn(); if (v) return v; if (performance.now() - t0 > ms) return null; await sleep(120); } },
  async _openRoom(name) {
    let r; try { r = await this._ns.join(name); } catch (e) { throw this.err('network', 'Could not open the room (' + ((e && e.code) || 'error') + ').'); }
    const me = await this._waitFor(() => r.peers().find((p) => p.sameTab), 6000);
    if (!me) { r.leave().catch(() => {}); throw this.err('network', 'The room did not answer.'); }
    return { r, me };
  },
  async _hostRoom(code, max) {
    const { r, me } = await this._openRoom(this.ROOMP + code.toLowerCase());
    await sleep(900);
    if (r.peers().some((p) => !p.sameTab && p.presence && p.presence.r === 'h')) { r.leave().catch(() => {}); throw this.err('taken', 'Code in use.'); }
    this._room = r; this.myId = me.peer; this.hostId = me.peer; this.isHost = true; this.code = code; this.max = max; this.active = true;
    r.presence({ r: 'h', s: this.my || { hello: 1 } }).catch(() => {});
  },
  async _joinRoom(code) {
    const { r, me } = await this._openRoom(this.ROOMP + code.toLowerCase());
    const isHost = (p) => !p.sameTab && p.presence && p.presence.r === 'h';
    const host = await this._waitFor(() => r.peers().find(isHost), 4500);
    if (!host) { r.leave().catch(() => {}); throw this.err('notfound', 'No session found with that code.'); }
    const hs = (host.presence.s && host.presence.s.g) || {}, n = r.peers().filter((p) => !p.sameTab && p.presence && p.presence.r).length;
    if (hs.lock || n >= (hs.max || 2)) { r.leave().catch(() => {}); throw this.err('full', 'That session is full or already playing.'); }
    this._room = r; this.myId = me.peer; this.hostId = host.peer; this.isHost = false; this.code = code; this.active = true; this._hadHost = true;
    r.presence({ r: 'c', s: this.my || { hello: 1 } }).catch(() => {});
  },
  _roomPeers(list) {
    const seen = new Set(); let hostSeen = this.isHost;
    for (const p of list) {
      if (p.sameTab) continue; const pr = p.presence; if (!pr || !pr.r) continue;
      if (pr.r === 'h') { hostSeen = true; if (!this.isHost) this.hostId = p.peer; }
      seen.add(p.peer);
      const cur = this.peers.get(p.peer); if (pr.s && (!cur || cur.raw !== pr.s)) { this._recv(p.peer, pr.s); const c2 = this.peers.get(p.peer); if (c2) c2.raw = pr.s; }
    }
    for (const id of [...this.peers.keys()]) if (!seen.has(id)) this.peers.delete(id);
    if (!hostSeen && this._hadHost) this._closed('The host left the session.');
  },
  async _quickRoom() {
    const { r: lobby } = await this._openRoom(this.ROOMP + 'quickplay');
    await sleep(1300);
    const waiting = lobby.peers().filter((p) => !p.sameTab && p.presence && typeof p.presence.qp === 'string').sort((a, b) => (a.peer < b.peer ? -1 : 1));
    for (const w of waiting) { try { await this._joinRoom(this.normCode(w.presence.qp)); lobby.leave().catch(() => {}); return { role: 'c' }; } catch (e) { /* try the next one */ } }
    let code = '';
    for (let i = 0; i < 4 && !code; i++) { const c = this.genCode(); try { await this._hostRoom(c, 2); code = c; } catch (e) { if (!e || e.code !== 'taken') { lobby.leave().catch(() => {}); throw e; } } }
    if (!code) { lobby.leave().catch(() => {}); throw this.err('network', 'Could not open a quick-play court.'); }
    this._lobby = lobby; lobby.presence({ qp: code }).catch(() => {});
    return { role: 'h' };
  },
};
