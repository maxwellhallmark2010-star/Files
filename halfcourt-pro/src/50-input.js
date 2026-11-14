/* ============================================================
   Input — keyboard + mouse (PC) and virtual stick + buttons
   (mobile). The scheme can be switched live from Settings.
   ============================================================ */
const Input = {
  mode: 'pc', keys: {}, edges: {}, held: {}, stick: { x: 0, y: 0, id: null, ox: 0, oy: 0 }, mouseShoot: false, enabled: false,
  KEYMAP: { KeyQ: 'cross', KeyR: 'behind', KeyF: 'spin', KeyX: 'step', KeyC: 'step', KeyE: 'grab', KeyK: 'grab', Escape: 'pause', KeyP: 'pause' },

  init() {
    window.addEventListener('keydown', (e) => {
      if (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
      if (!this.keys[e.code]) { const a = this.KEYMAP[e.code]; if (a) this.edges[a] = true; }
      this.keys[e.code] = true;
      if (this.enabled && /Space|Arrow|Tab/.test(e.code)) e.preventDefault();
    });
    window.addEventListener('keyup', (e) => { this.keys[e.code] = false; });
    window.addEventListener('blur', () => { this.keys = {}; this.held = {}; this.mouseShoot = false; this.stickEnd(); });
    const cv = document.getElementById('gl');
    cv.addEventListener('mousedown', (e) => { if (this.mode === 'pc' && this.enabled && e.button === 0) this.mouseShoot = true; });
    window.addEventListener('mouseup', () => { this.mouseShoot = false; });
    cv.addEventListener('contextmenu', (e) => e.preventDefault());

    // virtual stick: floats to wherever the left thumb lands
    const zone = document.getElementById('stickZone'), base = document.getElementById('stickBase'), knob = document.getElementById('stickKnob');
    const place = (e) => {
      const s = this.stick, r = 56; let dx = e.clientX - s.ox, dy = e.clientY - s.oy; const d = Math.hypot(dx, dy);
      if (d > r) { dx *= r / d; dy *= r / d; }
      s.x = dx / r; s.y = -dy / r; knob.style.transform = `translate(${dx}px, ${dy}px)`;
    };
    zone.addEventListener('pointerdown', (e) => {
      if (this.stick.id !== null) return; e.preventDefault();
      const s = this.stick, zr = zone.getBoundingClientRect(); s.id = e.pointerId; s.ox = e.clientX; s.oy = e.clientY;
      base.style.left = e.clientX - zr.left + 'px'; base.style.top = e.clientY - zr.top + 'px'; base.classList.add('on');
      try { zone.setPointerCapture(e.pointerId); } catch (err) { /* older browsers */ }
      place(e);
    });
    zone.addEventListener('pointermove', (e) => { if (e.pointerId === this.stick.id) place(e); });
    const end = (e) => { if (e.pointerId === this.stick.id) this.stickEnd(); };
    zone.addEventListener('pointerup', end); zone.addEventListener('pointercancel', end);

    document.querySelectorAll('#touch [data-act]').forEach((b) => {
      const act = b.dataset.act, hold = b.dataset.hold === '1';
      const down = (e) => { e.preventDefault(); b.classList.add('on'); if (hold) this.held[act] = true; else this.edges[act] = true; try { b.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ } };
      const up = () => { b.classList.remove('on'); if (hold) this.held[act] = false; };
      b.addEventListener('pointerdown', down); b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up); b.addEventListener('lostpointercapture', up);
      b.addEventListener('contextmenu', (e) => e.preventDefault());
    });
  },
  stickEnd() {
    const s = this.stick; s.id = null; s.x = 0; s.y = 0;
    const base = document.getElementById('stickBase'), knob = document.getElementById('stickKnob');
    if (base) base.classList.remove('on'); if (knob) knob.style.transform = '';
  },
  isTouchDevice() { return ('ontouchstart' in window || navigator.maxTouchPoints > 0) && window.matchMedia && window.matchMedia('(pointer: coarse)').matches; },
  applyMode(pref) {
    this.mode = pref === 'auto' ? (this.isTouchDevice() ? 'mobile' : 'pc') : pref;
    document.body.classList.toggle('touch-on', this.mode === 'mobile');
    this.held = {}; this.stickEnd();
  },
  // one snapshot per frame; edge-triggered actions are consumed here
  frame() {
    const k = this.keys, o = { mx: 0, my: 0, sprint: false, shoot: false };
    if (this.mode === 'pc') {
      o.mx = (k.KeyD || k.ArrowRight ? 1 : 0) - (k.KeyA || k.ArrowLeft ? 1 : 0); o.my = (k.KeyW || k.ArrowUp ? 1 : 0) - (k.KeyS || k.ArrowDown ? 1 : 0);
      const l = Math.hypot(o.mx, o.my); if (l > 1) { o.mx /= l; o.my /= l; }
      o.sprint = !!(k.ShiftLeft || k.ShiftRight); o.shoot = !!(k.Space || k.KeyJ || this.mouseShoot);
    } else {
      const s = this.stick, l = Math.hypot(s.x, s.y);
      if (l > 0.14) { const g = Math.min(1, (l - 0.14) / 0.7) / l; o.mx = s.x * g; o.my = s.y * g; }
      o.sprint = !!this.held.sprint || l > 0.93; o.shoot = !!this.held.shoot;
      // keyboards still work on tablets / hybrids
      if (k.Space) o.shoot = true;
    }
    for (const a of ['cross', 'behind', 'spin', 'step', 'grab', 'pause']) o[a] = !!this.edges[a];
    this.edges = {};
    return o;
  },
};
