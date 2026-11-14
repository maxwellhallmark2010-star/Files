/* ============================================================
   App — renderer, quality presets, main loop, boot
   ============================================================ */
const App = {
  renderer: null, scene: null, cam: null, w: 1, h: 1, q: null, qName: '', last: 0, slowT: 0, frames: 0,
  QUALITY: {
    low: { shadows: false, shadowPx: 0, floorPx: 1024, aniso: 2, pr: 1, lights: 1 },
    med: { shadows: true, shadowPx: 1024, floorPx: 2048, aniso: 4, pr: 1.5, lights: 1 },
    high: { shadows: true, shadowPx: 2048, floorPx: 2048, aniso: 8, pr: 2, lights: 2 },
  },
  setQuality(pref, rebuild) {
    const name = pref !== 'auto' ? pref : Input.isTouchDevice() || Math.min(window.innerWidth, window.innerHeight) < 560 ? 'med' : 'high';
    this.qName = name; this.q = Object.assign({}, this.QUALITY[name] || this.QUALITY.med);
    this.q.aniso = Math.min(this.q.aniso, this.renderer.capabilities.getMaxAnisotropy());
    this.renderer.shadowMap.enabled = this.q.shadows; this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.q.pr)); this.resize();
    if (rebuild) {
      const key = Game.courtKey; Game.courtKey = '';
      if (Net.active && !Net.isHost && Court.cfg) Game.buildCourt(Court.cfg, Court.team.id); else Game.buildCourt();
      if (Net.active && !Net.isHost) Game.courtKey = key;
      this.scene.traverse((o) => { const ms = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : []; ms.forEach((m) => { m.needsUpdate = true; }); });
    }
  },
  resize() {
    const r = $('app').getBoundingClientRect(), w = Math.max(1, Math.round(r.width)), hh = Math.max(1, Math.round(r.height));
    if (w === this.w && hh === this.h && this.sized) return; this.sized = true; this.w = w; this.h = hh;
    this.renderer.setSize(w, hh, false); this.cam.aspect = w / hh; this.cam.updateProjectionMatrix();
    if (Game.mode === 'menu' && UI.screen) { const v = { title: 'hub', hub: 'hub', team: 'body', court: 'court', settings: 'hub', online: 'hub', lobby: 'hub' }[UI.screen]; if (v) Game.setMenuView(v); }
  },
  boot() {
    Store.load();
    try { this.renderer = new THREE.WebGLRenderer({ canvas: $('gl'), antialias: true, powerPreference: 'high-performance' }); }
    catch (e) { $('ui').append(h('div', { class: 'panel center' }, h('h2', { text: 'Graphics unavailable' }), h('p', { class: 'note', text: 'This browser could not start WebGL, which the game needs to draw the court. Try another browser or turn on hardware acceleration.' }))); return; }
    this.renderer.outputEncoding = THREE.sRGBEncoding; this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.scene = new THREE.Scene(); this.cam = new THREE.PerspectiveCamera(46, 1, 0.1, 420);
    this.setQuality(Store.data.settings.quality, false);
    Input.init(); Input.applyMode(Store.data.settings.controls); Sfx.setVolume(Store.data.settings.volume);
    Game.init(this.scene, this.cam); UI.init(); Game.buildCourt(); Game.enterMenu(); UI.show('title');
    Game.camPos.set(3, 2.2, 14); Game.cam.position.copy(Game.camPos);
    window.addEventListener('resize', () => this.resize());
    if (window.ResizeObserver) new ResizeObserver(() => this.resize()).observe($('app'));
    // jersey + court lettering is drawn to canvas, so redraw once the web fonts have arrived
    if (document.fonts && document.fonts.load) {
      Promise.all(JERSEY_FONTS.map((f) => document.fonts.load(`${f.w} 40px ${f.css.split(',')[0]}`))).then(() => {
        for (const p of Game.players.values()) p.rig.refreshJersey();
        if (Game.mode === 'menu') { Game.courtKey = ''; Game.buildCourt(); }
      }).catch(() => {});
    }
    Net.detect();
    window.addEventListener('pointerdown', () => Sfx.init(), { once: true });
    requestAnimationFrame((t) => this.frame(t));
  },
  frame(t) {
    requestAnimationFrame((n) => this.frame(n));
    const dt = Math.min(0.05, Math.max(0.001, (t - (this.last || t)) / 1000)); this.last = t;
    Game.update(dt);
    Net.tick(performance.now()); if (Net.active && Game.mode !== 'online') Online.lobby();
    UI.tick(dt);
    this.renderer.render(this.scene, this.cam);
    // auto quality: if the device can't hold ~28 fps, drop a level once
    if (Store.data.settings.quality === 'auto' && this.qName !== 'low' && !document.hidden) {
      this.frames++; this.slowT += dt > 0.036 ? dt : -dt * 0.5; if (this.slowT < 0) this.slowT = 0;
      if (this.frames > 120 && this.slowT > 2.5) { this.slowT = 0; this.frames = 0; this.setQuality(this.qName === 'high' ? 'med' : 'low', true); }
    }
  },
};
window.__hcp = { App, Game, Net, Online, Store, Court, UI, Input, Sfx, Ball, stepBall, solveShot, BallObj, COURT, HOOP };
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => App.boot()); else App.boot();
