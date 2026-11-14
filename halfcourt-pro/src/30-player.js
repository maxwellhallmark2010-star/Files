/* ============================================================
   Baller — procedural player model, face/hair/jersey options,
   two-bone arm IK and the pose engine that animates everything
   ============================================================ */
const GEO = {
  _s: null, _h: null,
  sphere() { if (!this._s) { this._s = new THREE.SphereGeometry(1, 14, 10); this._s.userData.shared = true; } return this._s; },
  taper(g) { // narrow the jaw: the same deformation is applied to the skull and to anything that hugs it
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const y = p.getY(i); if (y < 0) { const k = Math.pow(-y, 1.6); p.setX(i, p.getX(i) * (1 - 0.3 * k)); p.setZ(i, p.getZ(i) * (1 - 0.14 * k) + 0.05 * k); } }
    g.computeVertexNormals(); return g;
  },
  head() { if (!this._h) { this._h = this.taper(new THREE.SphereGeometry(1, 22, 16)); this._h.userData.shared = true; } return this._h; },
};
function latheLimb(len, prof, mat, seg) {
  const pts = [], r0 = prof[0][1], r1 = prof[prof.length - 1][1];
  pts.push(new THREE.Vector2(0.0004, -len - r1 * 0.75), new THREE.Vector2(r1 * 0.72, -len - r1 * 0.42));
  for (let i = prof.length - 1; i >= 0; i--) pts.push(new THREE.Vector2(prof[i][1], -prof[i][0] * len));
  pts.push(new THREE.Vector2(r0 * 0.72, r0 * 0.42), new THREE.Vector2(0.0004, r0 * 0.75));
  const m = new THREE.Mesh(new THREE.LatheGeometry(pts, seg || 12), mat); m.castShadow = true; return m;
}
function ringTube(rings, seg) {
  const pos = [], uv = [], idx = [], n = rings.length;
  for (let i = 0; i < n; i++) { const r = rings[i]; for (let j = 0; j <= seg; j++) { const th = (j / seg) * TAU; pos.push(r.rx * Math.cos(th), r.y, r.rz * Math.sin(th) + (r.cz || 0)); uv.push(1 - j / seg, r.v); } }
  for (let i = 0; i < n - 1; i++) for (let j = 0; j < seg; j++) { const a = i * (seg + 1) + j, b = a + 1, d = a + seg + 1, c = d + 1; idx.push(a, d, b, b, d, c); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  const nm = g.attributes.normal;
  for (let i = 0; i < n; i++) { // weld the UV seam so lighting stays smooth
    const a = i * (seg + 1), b = a + seg, x = nm.getX(a) + nm.getX(b), y = nm.getY(a) + nm.getY(b), z = nm.getZ(a) + nm.getZ(b), l = Math.hypot(x, y, z) || 1;
    nm.setXYZ(a, x / l, y / l, z / l); nm.setXYZ(b, x / l, y / l, z / l);
  }
  return g;
}

function drawJersey(ap) {
  const cv = mkCanvas(1024, 512), g = cv.getContext('2d'), jc = jerseyColors(ap), team = TEAMS[ap.team], skin = SKINS[ap.skin];
  const font = JERSEY_FONTS[ap.jersey.font], fs = ap.jersey.size;
  g.fillStyle = jc.body; g.fillRect(0, 0, 1024, 512);
  for (const x of [0, 512, 1024]) { g.fillStyle = jc.trim; g.fillRect(x - 24, 140, 48, 372); g.fillStyle = jc.accent; g.fillRect(x - 33, 140, 5, 372); g.fillRect(x + 28, 140, 5, 372); }
  const hole = (x, rx, ry) => { g.beginPath(); g.ellipse(x, -8, rx, ry, 0, 0, TAU); g.fillStyle = skin; g.fill(); g.lineWidth = 14; g.strokeStyle = jc.trim; g.stroke(); g.lineWidth = 4; g.strokeStyle = jc.accent; g.beginPath(); g.ellipse(x, -8, rx + 10, ry + 10, 0, 0, TAU); g.stroke(); };
  for (const x of [0, 512, 1024]) hole(x, 96, 168);
  hole(768, 70, 76); hole(256, 60, 46);
  g.fillStyle = jc.trim; g.fillRect(0, 430, 1024, 10);
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
  const text = (str, x, y, size, maxW) => {
    g.font = `${font.w} ${size}px ${font.css}`;
    if (jc.accent !== jc.text && jc.accent !== jc.body) { g.lineWidth = Math.max(3, size * 0.07); g.strokeStyle = jc.accent; g.strokeText(str, x, y, maxW); }
    g.fillStyle = jc.text; g.fillText(str, x, y, maxW);
  };
  text(team.name.toUpperCase(), 768, 148, 42 * fs, 230);
  text(String(ap.num), 768, 248, 128 * fs, 220);
  text(ap.name, 256, 122, 46 * fs, 250);
  text(String(ap.num), 256, 258, 170 * fs, 250);
  return cv;
}

const _m4 = new THREE.Matrix4(), _vX = new V3(), _vY = new V3(), _vZ = new V3(), _t1 = new V3(), _t2 = new V3(), _t3 = new V3();

class Baller {
  constructor(ap) {
    this.group = new THREE.Group(); this.J = {}; this.dims = {}; this.ap = null; this.own = [];
    this.arm = { R: { p: new V3(), pole: new V3(), set: false }, L: { p: new V3(), pole: new V3(), set: false } };
    this.ballL = new V3(); this.ballSet = false; this.lastMode = ''; this.modeT = 0;
    this.pose = { hxL: 0, kxL: 0, hzL: 0, hxR: 0, kxR: 0, hzR: 0, lean: 0, twist: 0, tilt: 0, set: false };
    this.blob = new THREE.Mesh(new THREE.CircleGeometry(0.42, 16), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.32, depthWrite: false }));
    this.blob.rotation.x = -Math.PI / 2; this.blob.position.y = 0.012; this.blob.visible = false;
    this.build(ap);
  }

  dispose() {
    this.group.remove(this.blob);
    this.group.traverse((o) => {
      if (o.geometry && !o.geometry.userData.shared) o.geometry.dispose();
      const ms = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
      ms.forEach((m) => { if (m.map) m.map.dispose(); m.dispose(); });
    });
    while (this.group.children.length) this.group.remove(this.group.children[0]);
  }

  refreshJersey() {
    if (!this.jerseyMat) return; if (this.jerseyMat.map) this.jerseyMat.map.dispose();
    this.jerseyMat.map = canvasTex(drawJersey(this.ap), 4); this.jerseyMat.needsUpdate = true;
  }

  build(apIn) {
    this.dispose();
    const ap = (this.ap = JSON.parse(JSON.stringify(apIn)));
    const H = ap.height * 0.0254, s = H / 1.98, bw = [0.92, 1, 1.09][ap.build], lt = [0.9, 1, 1.12][ap.build];
    const D = (this.dims = {
      H, s, hipY: 0.53 * H, thigh: 0.245 * H, shin: 0.24 * H, ankle: 0.045 * H, shY: 0.285 * H, neckY: 0.322 * H, headY: 0.405 * H,
      sw: 0.108 * H * bw, ua: 0.175 * H, fa: 0.155 * H, palm: 0.05 * H, hs: 0.86 + 0.14 * s,
    });
    D.fa2 = D.fa + D.palm; D.reach = D.hipY + D.shY + D.ua + D.fa + 0.095 * H; D.shAbs = D.hipY + D.shY;
    const jc = jerseyColors(ap), std = (c, o) => new THREE.MeshStandardMaterial(Object.assign({ color: c, roughness: 0.7, metalness: 0 }, o || {}));
    const skin = std(SKINS[ap.skin], { roughness: 0.62 }), hairC = HAIR_COLORS[ap.hairColor];
    const hairM = std(hairC, { roughness: 0.92 }), shortsM = std(jc.shorts, { roughness: 0.85 }), trimM = std(jc.trim, { roughness: 0.85 });
    this.jerseyMat = std('#ffffff', { roughness: 0.82, map: canvasTex(drawJersey(ap), 4) });
    const J = (this.J = {}), grp = (n, parent, x, y, z) => { const g = new THREE.Group(); g.position.set(x || 0, y || 0, z || 0); parent.add(g); J[n] = g; return g; };
    const sph = (mat, sx, sy, sz, x, y, z, parent) => { const m = new THREE.Mesh(GEO.sphere(), mat); m.scale.set(sx, sy, sz); m.position.set(x, y, z); m.castShadow = true; parent.add(m); return m; };
    this.group.add(this.blob);
    const body = grp('body', this.group, 0, D.hipY, 0), spine = grp('spine', body);

    // torso (jersey)
    const tr = (y, rx, rz, cz) => ({ y: y * s, rx: rx * s * bw, rz: rz * s * (0.9 + 0.1 * bw), cz: (cz || 0) * s });
    const rings = [tr(-0.06, 0.13, 0.088), tr(0.05, 0.146, 0.098), tr(0.18, 0.148, 0.1), tr(0.33, 0.172, 0.114), tr(0.46, 0.198, 0.124, 0.008), tr(0.545, 0.203, 0.112, 0.004), tr(0.598, 0.15, 0.092), tr(0.632, 0.07, 0.068), tr(0.64, 0.004, 0.004)];
    const y0 = rings[0].y, y1 = rings[rings.length - 1].y; rings.forEach((r) => { r.v = (r.y - y0) / (y1 - y0); });
    const torso = new THREE.Mesh(ringTube(rings, 20), this.jerseyMat); torso.castShadow = true; spine.add(torso);
    // neck + head
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.05 * s * bw, 0.058 * s * bw, 0.13 * s, 12), skin); neck.position.y = D.neckY + 0.045 * s; neck.castShadow = true; spine.add(neck);
    const head = grp('head', spine, 0, D.headY, 0.008 * s); this.buildHead(head, ap, D.hs, skin, hairM, sph, trimM);

    // arms
    const sleeveM = ap.sleeve ? std(lum(jc.body) > 0.6 ? '#15161a' : '#f2f2f2', { roughness: 0.9 }) : null;
    for (const side of ['R', 'L']) {
      const sg = side === 'R' ? -1 : 1, shoot = (side === 'R');
      const sh = grp('sh' + side, spine, sg * D.sw, D.shY, 0);
      sph(skin, 0.051 * s * lt, 0.054 * s * lt, 0.052 * s * lt, -sg * 0.02 * s, -0.018 * s, 0, sh);
      sh.add(latheLimb(D.ua, [[0, 0.052 * s * lt], [0.3, 0.056 * s * lt], [0.75, 0.046 * s * lt], [1, 0.04 * s * lt]], skin));
      const el = grp('el' + side, sh, 0, -D.ua, 0);
      el.add(latheLimb(D.fa, [[0, 0.041 * s * lt], [0.28, 0.046 * s * lt], [0.75, 0.035 * s * lt], [1, 0.029 * s * lt]], skin));
      if (sleeveM && shoot) {
        const up = latheLimb(D.ua * 0.5, [[0, 0.049 * s * lt], [1, 0.043 * s * lt]], sleeveM); up.position.y = -D.ua * 0.5; sh.add(up);
        el.add(latheLimb(D.fa * 0.92, [[0, 0.044 * s * lt], [0.3, 0.048 * s * lt], [1, 0.032 * s * lt]], sleeveM));
      }
      const ha = grp('ha' + side, el, 0, -D.fa, 0);
      sph(skin, 0.043 * s, 0.05 * s, 0.021 * s, 0, -0.045 * s, 0, ha); sph(skin, 0.04 * s, 0.05 * s, 0.017 * s, 0, -0.115 * s, 0.006 * s, ha);
      sph(skin, 0.014 * s, 0.034 * s, 0.014 * s, -sg * 0.046 * s, -0.055 * s, 0.012 * s, ha).rotation.z = -sg * 0.5;
    }
    // pelvis / shorts
    const pr = (y, rx, rz) => ({ y: y * s, rx: rx * s * bw, rz: rz * s });
    const pr2 = [pr(-0.135, 0.1, 0.07), pr(-0.125, 0.158, 0.112), pr(-0.04, 0.17, 0.12), pr(0.06, 0.168, 0.118), pr(0.105, 0.162, 0.114), pr(0.11, 0.12, 0.08)];
    pr2.forEach((r, i) => { r.v = i / 5; });
    const pelvis = new THREE.Mesh(ringTube(pr2, 16), shortsM); pelvis.castShadow = true; body.add(pelvis);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.166 * s * bw, 0.171 * s * bw, 0.034 * s, 18, 1, true), trimM); band.scale.z = 0.71 / bw; band.position.y = 0.088 * s; body.add(band);
    // legs
    const shoeC = SHOE_COLORS[ap.shoes], shoeM = std(shoeC, { roughness: 0.55 }), soleM = std(lum(shoeC) > 0.6 ? '#d9d9d9' : '#f3f3f3', { roughness: 0.8 }), sockM = std('#f4f4f4', { roughness: 0.95 });
    for (const side of ['R', 'L']) {
      const sg = side === 'R' ? -1 : 1;
      const hip = grp('hip' + side, body, sg * 0.092 * s * bw, 0, 0);
      hip.add(latheLimb(D.thigh, [[0, 0.086 * s * lt], [0.3, 0.09 * s * lt], [0.8, 0.066 * s * lt], [1, 0.056 * s * lt]], skin));
      const sl = new THREE.Mesh(new THREE.CylinderGeometry(0.102 * s * lt, 0.098 * s * lt, D.thigh * 0.74, 14, 1, true), shortsM); sl.position.y = -D.thigh * 0.36; sl.castShadow = true; sl.material.side = THREE.DoubleSide; hip.add(sl);
      const hem = new THREE.Mesh(new THREE.CylinderGeometry(0.1 * s * lt, 0.1 * s * lt, 0.022 * s, 14, 1, true), trimM); hem.position.y = -D.thigh * 0.72; hip.add(hem);
      const kn = grp('kn' + side, hip, 0, -D.thigh, 0);
      kn.add(latheLimb(D.shin, [[0, 0.056 * s * lt], [0.25, 0.064 * s * lt], [0.7, 0.045 * s * lt], [1, 0.037 * s * lt]], skin));
      const sock = latheLimb(D.shin * 0.24, [[0, 0.044 * s * lt], [1, 0.042 * s * lt]], sockM); sock.position.y = -D.shin * 0.76; kn.add(sock);
      const ft = grp('ft' + side, kn, 0, -D.shin, 0);
      sph(shoeM, 0.054 * s, 0.05 * s, 0.07 * s, 0, -0.01 * s, -0.005 * s, ft);
      sph(shoeM, 0.052 * s, 0.043 * s, 0.13 * s, 0, -0.045 * s, 0.085 * s, ft);
      const sole = new THREE.Mesh(new THREE.BoxGeometry(0.1 * s, 0.03 * s, 0.3 * s), soleM); sole.position.set(0, -0.075 * s, 0.065 * s); sole.castShadow = true; ft.add(sole);
      sph(trimM, 0.056 * s, 0.012 * s, 0.05 * s, 0, -0.03 * s, 0.1 * s, ft);
    }
    this.arm.R.set = this.arm.L.set = false; this.pose.set = false; this.ballSet = false;
    linearize(this.group);
  }

  buildHead(head, ap, hs, skin, hairM, sph, trimM) {
    const rx = 0.092 * hs, ry = 0.118 * hs, rz = 0.105 * hs, lam = (c, o) => new THREE.MeshLambertMaterial(Object.assign({ color: c }, o || {}));
    const skull = new THREE.Mesh(GEO.head(), skin); skull.scale.set(rx, ry, rz); skull.castShadow = true; head.add(skull);
    const zAt = (x, y) => rz * Math.sqrt(Math.max(0.05, 1 - (x / rx) * (x / rx) - (y / ry) * (y / ry))) + (y < 0 ? 0.05 * rz * Math.pow(-y / ry, 1.6) : 0);
    const hairC = HAIR_COLORS[ap.hairColor], browC = ap.hairColor > 7 ? '#1c1410' : hairC;
    // ears
    for (const sg of [-1, 1]) sph(skin, 0.009 * hs, 0.021 * hs, 0.013 * hs, sg * rx * 0.97, -0.004 * hs, -0.01 * hs, head);
    // eyes
    const ed = [{ sx: 1.05, sy: 1, tilt: 0, gap: 0.035 }, { sx: 1.3, sy: 0.74, tilt: 0.16, gap: 0.036 }, { sx: 1.36, sy: 0.5, tilt: 0.06, gap: 0.036 }, { sx: 1.3, sy: 1.08, tilt: 0, gap: 0.04 }, { sx: 1.22, sy: 0.8, tilt: -0.05, gap: 0.035, lid: 1 }][ap.eyes];
    const white = lam('#f3efe8'), iris = lam(EYE_COLORS[ap.eyeColor]), pupil = lam('#0a0808'), lash = lam('#161010'), brow = lam(browC);
    for (const sg of [-1, 1]) {
      const ex = sg * ed.gap * hs, ey = 0.014 * hs, ez = zAt(ex, ey) - 0.004 * hs;
      const w = sph(white, 0.0148 * hs * ed.sx, 0.0118 * hs * ed.sy, 0.0046 * hs, ex, ey, ez, head); w.rotation.z = sg * ed.tilt; w.castShadow = false;
      sph(iris, 0.0072 * hs, Math.min(0.0072, 0.0112 * ed.sy) * hs, 0.0024 * hs, ex, ey, ez + 0.003 * hs, head).castShadow = false;
      sph(pupil, 0.0034 * hs, Math.min(0.0034, 0.009 * ed.sy) * hs, 0.0016 * hs, ex, ey, ez + 0.0044 * hs, head).castShadow = false;
      const l = new THREE.Mesh(new THREE.BoxGeometry(0.031 * hs * ed.sx, 0.0022 * hs, 0.005 * hs), lash); l.position.set(ex, ey + 0.0122 * hs * ed.sy, ez + 0.001 * hs); l.rotation.z = sg * ed.tilt; head.add(l);
      if (ed.lid) { const lid = new THREE.Mesh(new THREE.BoxGeometry(0.034 * hs * ed.sx, 0.008 * hs, 0.008 * hs), skin); lid.position.set(ex, ey + 0.0098 * hs, ez + 0.003 * hs); lid.rotation.z = sg * -0.08; head.add(lid); }
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.033 * hs, 0.0046 * hs, 0.007 * hs), brow); b.position.set(ex * 1.04, ey + 0.031 * hs, zAt(ex, ey + 0.031 * hs) - 0.0015 * hs); b.rotation.z = sg * -0.05; b.rotation.y = sg * 0.3; head.add(b);
    }
    // nose
    const nd = [{ bw: 0.011, tip: 0.0115, ala: 0.008, ax: 0.012, out: 0.022, up: 0, hump: 0 }, { bw: 0.015, tip: 0.014, ala: 0.0118, ax: 0.0168, out: 0.019, up: 0, hump: 0 }, { bw: 0.009, tip: 0.0088, ala: 0.0064, ax: 0.0098, out: 0.029, up: -0.002, hump: 0 }, { bw: 0.0105, tip: 0.0122, ala: 0.008, ax: 0.011, out: 0.016, up: 0.007, hump: 0 }, { bw: 0.012, tip: 0.011, ala: 0.008, ax: 0.012, out: 0.026, up: -0.003, hump: 0.0085 }][ap.nose];
    const ny = (-0.03 + nd.up) * hs, nz = zAt(0, ny);
    const bridge = new THREE.Mesh(new THREE.CylinderGeometry(nd.bw * 0.4 * hs, nd.bw * 0.82 * hs, 0.044 * hs, 8), skin); bridge.scale.z = 0.8; bridge.position.set(0, ny + 0.021 * hs, nz + nd.out * 0.2 * hs); bridge.rotation.x = -0.3 - nd.out * 6; head.add(bridge);
    sph(skin, nd.tip * hs, nd.tip * 0.85 * hs, nd.tip * hs, 0, ny, nz + nd.out * 0.5 * hs, head);
    for (const sg of [-1, 1]) sph(skin, nd.ala * hs, nd.ala * 0.72 * hs, nd.ala * 1.15 * hs, sg * nd.ax * 0.92 * hs, ny - 0.004 * hs, nz + nd.out * 0.1 * hs, head);
    if (nd.hump) sph(skin, nd.hump * hs, nd.hump * hs, nd.hump * hs, 0, ny + 0.02 * hs, nz + nd.out * 0.42 * hs, head);
    // mouth
    const lipC = mixHex(SKINS[ap.skin], '#7c2f2f', 0.45), my = -0.062 * hs;
    sph(lam(lipC), 0.024 * hs, 0.0056 * hs, 0.008 * hs, 0, my, zAt(0, my) - 0.002 * hs + (ap.facial === 5 ? 0.006 * hs : 0), head).castShadow = false;
    // facial hair
    const fh = ap.facial, beard = lam(browC), cap = (th0, thL, ph0, phL, k, mat) => { const m = new THREE.Mesh(GEO.taper(new THREE.SphereGeometry(1, 18, 10, ph0, phL, th0, thL)), mat); m.scale.set(rx * k, ry * k, rz * k); head.add(m); return m; };
    const stache = () => { const m = sph(beard, 0.026 * hs, 0.006 * hs, 0.009 * hs, 0, -0.049 * hs, zAt(0, -0.049 * hs) + 0.001 * hs, head); m.castShadow = false; };
    if (fh === 1) for (const [th, op] of [[0.66, 0.13], [0.73, 0.15]]) cap(Math.PI * th, Math.PI * (1 - th), -0.2, Math.PI + 0.4, 1.01, new THREE.MeshLambertMaterial({ color: browC, transparent: true, opacity: op, depthWrite: false })).position.z = 0.003 * hs;
    if (fh === 2 || fh === 3 || fh === 5) stache();
    if (fh === 3) { sph(beard, 0.026 * hs, 0.026 * hs, 0.018 * hs, 0, -0.094 * hs, zAt(0, -0.094 * hs) - 0.012 * hs, head); for (const sg of [-1, 1]) { const c = new THREE.Mesh(new THREE.BoxGeometry(0.006 * hs, 0.036 * hs, 0.008 * hs), beard); c.position.set(sg * 0.026 * hs, -0.07 * hs, zAt(sg * 0.026 * hs, -0.07 * hs) - 0.002 * hs); head.add(c); } }
    if (fh === 4) { const t = new THREE.Mesh(new THREE.TorusGeometry(1, 0.055, 6, 22, Math.PI), beard); t.scale.set(rx * 0.99, 0.1 * hs, 0.1 * hs); t.position.set(0, -0.012 * hs, 0); t.rotation.x = 2.5; head.add(t); }
    if (fh === 5) { const b = cap(Math.PI * 0.645, Math.PI * 0.355, -0.2, Math.PI + 0.4, 1.03, beard); b.position.z = 0.004 * hs; sph(beard, 0.04 * hs, 0.03 * hs, 0.03 * hs, 0, -0.1 * hs, 0.05 * hs, head); }
    if (fh === 6) { const m = new THREE.Mesh(new THREE.BoxGeometry(0.012 * hs, 0.014 * hs, 0.006 * hs), beard); m.position.set(0, -0.076 * hs, zAt(0, -0.076 * hs) - 0.001 * hs); head.add(m); }
    // hair
    const hs2 = ap.hair, top = (th, k, tilt, mat) => { const m = cap(0, th, 0, TAU, k, mat || hairM); m.rotation.x = -(tilt == null ? 0.32 : tilt); m.position.set(0, 0.004 * hs, -0.006 * hs); m.castShadow = true; return m; };
    const fadeM = new THREE.MeshStandardMaterial({ color: mixHex(hairC, SKINS[ap.skin], 0.45), roughness: 0.9 });
    if (hs2 === 1) top(Math.PI * 0.5, 1.018);
    if (hs2 === 2) { top(Math.PI * 0.52, 1.012, 0.32, fadeM); top(Math.PI * 0.36, 1.05, 0.2); }
    if (hs2 === 3) { top(Math.PI * 0.5, 1.03); sph(hairM, 0.128 * hs, 0.108 * hs, 0.122 * hs, 0, 0.078 * hs, -0.03 * hs, head); for (let i = 0; i < 10; i++) { const a = (i / 10) * TAU; sph(hairM, 0.05 * hs, 0.05 * hs, 0.05 * hs, Math.cos(a) * 0.09 * hs, 0.112 * hs + Math.sin(i * 2.4) * 0.018 * hs, -0.034 * hs + Math.sin(a) * 0.082 * hs, head); } }
    if (hs2 === 4) { top(Math.PI * 0.52, 1.012, 0.32, fadeM); for (let i = 0; i < 17; i++) { const a = i * 2.4, r = Math.sqrt(i / 17) * 0.072 * hs; sph(hairM, 0.03 * hs, 0.03 * hs, 0.03 * hs, Math.cos(a) * r, 0.108 * hs - (r * r) / (0.19 * hs) + 0.012 * hs, Math.sin(a) * r * 1.1 - 0.004 * hs, head); } }
    if (hs2 === 5) { top(Math.PI * 0.52, 1.012, 0.32, fadeM); const b = new THREE.Mesh(new THREE.CylinderGeometry(0.083 * hs, 0.078 * hs, 0.075 * hs, 14), hairM); b.scale.z = 1.12; b.position.set(0, 0.125 * hs, -0.004 * hs); b.castShadow = true; head.add(b); }
    if (hs2 === 6) { top(Math.PI * 0.5, 1.012, 0.32, fadeM); for (let i = 0; i < 8; i++) { const a = -0.55 + i * 0.36; sph(hairM, 0.022 * hs, 0.036 * hs, 0.034 * hs, 0, Math.cos(a) * 0.125 * hs, Math.sin(-a) * 0.112 * hs + 0.0 * hs, head); } }
    if (hs2 === 7) { top(Math.PI * 0.5, 1.012, 0.32, fadeM); for (let i = -3; i <= 3; i++) { const x = i * 0.024 * hs, k = Math.sqrt(Math.max(0.1, 1 - (x / rx) * (x / rx))); const t = new THREE.Mesh(new THREE.TorusGeometry(1, 0.085, 5, 18, Math.PI * 1.08), hairM); t.scale.set(rz * k * 1.02, ry * k * 1.03, 0.1 * hs); t.rotation.y = -Math.PI / 2; t.rotation.x = 0; t.position.set(x, 0.002 * hs, -0.004 * hs); t.rotation.z = 0.0; const pv = new THREE.Group(); pv.rotation.x = -0.42; pv.add(t); head.add(pv); } }
    if (hs2 === 8) { top(Math.PI * 0.5, 1.04); for (let i = 0; i < 20; i++) { const a = Math.PI * 0.08 + (i / 19) * Math.PI * 0.84 + Math.PI, len = (0.1 + Math.random() * 0.1) * hs; const l = new THREE.Mesh(new THREE.CylinderGeometry(0.011 * hs, 0.009 * hs, len, 6), hairM); l.position.set(Math.cos(a) * rx * 1.02, 0.02 * hs - len / 2, Math.sin(a) * rz * 1.0 - 0.006 * hs); l.rotation.z = Math.cos(a) * -0.16; l.rotation.x = Math.sin(a) * 0.16; l.castShadow = true; head.add(l); } for (let i = 0; i < 9; i++) { const a = (i / 9) * TAU; sph(hairM, 0.02 * hs, 0.016 * hs, 0.02 * hs, Math.cos(a) * 0.05 * hs, 0.118 * hs, Math.sin(a) * 0.055 * hs - 0.01 * hs, head); } }
    if (hs2 === 9) { top(Math.PI * 0.5, 1.03); sph(hairM, 0.038 * hs, 0.038 * hs, 0.038 * hs, 0, 0.1 * hs, -0.085 * hs, head); }
    if (hs2 === 10) { top(Math.PI * 0.52, 1.045); sph(hairM, 0.098 * hs, 0.14 * hs, 0.06 * hs, 0, -0.06 * hs, -0.07 * hs, head); }
    if (hs2 === 11) { top(Math.PI * 0.5, 1.03); sph(hairM, 0.028 * hs, 0.028 * hs, 0.028 * hs, 0, 0.05 * hs, -0.112 * hs, head); const t = new THREE.Mesh(new THREE.CylinderGeometry(0.02 * hs, 0.008 * hs, 0.16 * hs, 8), hairM); t.position.set(0, -0.03 * hs, -0.13 * hs); t.rotation.x = -0.25; t.castShadow = true; head.add(t); }
    if (ap.band) { const b = new THREE.Mesh(new THREE.TorusGeometry(1, 0.12, 6, 24), trimM); b.scale.set(rx * 1.03, rz * 1.04, 0.1 * hs); b.rotation.x = Math.PI / 2 - 0.2; b.position.set(0, 0.052 * hs, -0.004 * hs); head.add(b); }
  }

  /* ---- two-bone IK: put the palm on a point given in spine space ---- */
  solveArm(side, T, P) {
    const J = this.J, D = this.dims, sh = J['sh' + side], el = J['el' + side];
    let dx = T.x - sh.position.x, dy = T.y - sh.position.y, dz = T.z - sh.position.z, d = Math.hypot(dx, dy, dz);
    if (d < 1e-5) { dx = 0; dy = -1; dz = 0; d = 1; }
    const a = D.ua, b = D.fa2, dc = clamp(d, Math.abs(a - b) + 0.02, (a + b) * 0.999); dx /= d; dy /= d; dz /= d;
    const cosA = clamp((a * a + dc * dc - b * b) / (2 * a * dc), -1, 1), sinA = Math.sqrt(1 - cosA * cosA);
    let dot = P.x * dx + P.y * dy + P.z * dz, qx = P.x - dot * dx, qy = P.y - dot * dy, qz = P.z - dot * dz, ql = Math.hypot(qx, qy, qz);
    if (ql < 1e-4) { dot = -dz; qx = dot * -dx; qy = dot * -dy; qz = -1 - dot * dz; ql = Math.hypot(qx, qy, qz) || 1; }
    qx /= ql; qy /= ql; qz /= ql;
    const ux = cosA * dx + sinA * qx, uy = cosA * dy + sinA * qy, uz = cosA * dz + sinA * qz;
    const fx = (dc * dx - a * ux) / b, fy = (dc * dy - a * uy) / b, fz = (dc * dz - a * uz) / b;
    const fu = fx * ux + fy * uy + fz * uz; let zx = fx - fu * ux, zy = fy - fu * uy, zz = fz - fu * uz, zl = Math.hypot(zx, zy, zz);
    if (zl < 1e-5) { zx = -qx; zy = -qy; zz = -qz; zl = 1; }
    const th = Math.atan2(zl, fu); zx /= zl; zy /= zl; zz /= zl;
    _vY.set(-ux, -uy, -uz); _vZ.set(zx, zy, zz); _vX.crossVectors(_vY, _vZ);
    _m4.makeBasis(_vX, _vY, _vZ); sh.quaternion.setFromRotationMatrix(_m4); el.rotation.x = -th;
  }
  armTo(side, tx, ty, tz, px, py, pz, rate, dt) {
    const A = this.arm[side];
    if (!A.set) { A.p.set(tx, ty, tz); A.pole.set(px, py, pz); A.set = true; } else {
      const k = 1 - Math.exp(-rate * dt), kp = 1 - Math.exp(-10 * dt);
      A.p.x += (tx - A.p.x) * k; A.p.y += (ty - A.p.y) * k; A.p.z += (tz - A.p.z) * k;
      A.pole.x += (px - A.pole.x) * kp; A.pole.y += (py - A.pole.y) * kp; A.pole.z += (pz - A.pole.z) * kp;
    }
    this.solveArm(side, A.p, A.pole);
  }
  handWorld(side, out) { const D = this.dims, h = this.J['ha' + side]; h.updateWorldMatrix(true, false); out.set(0, -D.palm - 0.03, 0); return h.localToWorld(out); }

  /* ---- pose engine ----
     a: { speed, vf, vs, stride, hasBall, hand(+1 right,-1 left), mode('dribble'|'hold'), act, t, T, released, relT,
          jumpH, def, dribPh, style:{h,T}, shot:{T,jump,set}, reach(V3 world|null), swipe(V3 world|null), slam(V3 world|null), time }
     sets joints + group.position.y; writes a.ballW (world V3) when a.hasBall                                        */
  animate(a, dt) {
    const J = this.J, D = this.dims, H = D.H, s = D.s, P = this.pose, hd = a.hand, act = a.act, t = a.t;
    const sp = a.speed, run = clamp(sp / 5.6, 0, 1.15), mv = sp > 0.25 ? 1 : 0;
    const fwd = mv ? clamp(a.vf / Math.max(sp, 0.6), -1, 1) : 0, str = mv ? clamp(a.vs / Math.max(sp, 0.6), -1, 1) : 0;
    const amp = mv * (0.2 + 0.66 * run), ph = a.stride;
    let flex = 0.07, knee = 0.14, spread = 0.03, lean = 0.03 + 0.07 * run * fwd, twist = 0, tilt = -0.06 * run * str, jumpY = 0, air = 0, headX = 0;
    if (a.hasBall && !act) { flex = 0.22; knee = 0.42; lean += 0.12; }
    if (a.def && !act) { flex = 0.5; knee = 0.98; spread = 0.2; lean += 0.16; }
    let kneeUp = 0; // extra knee drive on the hand-side leg (layups/dunks)
    const jump = (t0, h) => { const v0 = Math.sqrt(2 * GRAV * h), ta = t - t0; if (ta > 0 && ta < (2 * v0) / GRAV) { jumpY = v0 * ta - 0.5 * GRAV * ta * ta; air = 1; } return ta; };
    const tau = (h) => Math.sqrt((2 * h) / GRAV);
    if (act === 'shoot') {
      const T = a.T, t0 = T - tau(a.jumpH), ta = jump(t0, a.jumpH), load = sstep(0, t0 * 0.85, t) * (1 - sstep(t0 * 0.85, t0 + 0.06, t));
      flex = lerp(flex, 0.62, load); knee = lerp(knee, 1.2, load); lean = 0.1 * load - 0.05 * air;
      if (air) { flex = 0.1; knee = 0.3; } else if (ta > 0) { const ld = 1 - sstep(0, 0.22, ta - (2 * tau(a.jumpH))); flex = lerp(0.07, 0.45, ld); knee = lerp(0.14, 0.85, ld); }
      headX = -0.12;
    } else if (act === 'layup' || act === 'dunk') {
      const T = a.T, t0 = T - tau(a.jumpH), ta = jump(t0, a.jumpH), load = sstep(0, t0, t) * (1 - sstep(t0, t0 + 0.05, t));
      flex = lerp(flex, 0.5, load); knee = lerp(knee, 0.95, load); lean = 0.18 * load;
      if (air) { flex = 0.05; knee = act === 'dunk' ? 0.55 : 0.2; kneeUp = act === 'dunk' ? 0.5 : 1; lean = act === 'dunk' ? -0.1 : 0.02; }
      else if (ta > 0) { const ld = 1 - sstep(0, 0.25, ta - 2 * tau(a.jumpH)); flex = lerp(0.07, 0.5, ld); knee = lerp(0.14, 0.95, ld); }
      headX = -0.25;
    } else if (act === 'contest') {
      const ta = jump(0.07, a.jumpH), load = 1 - sstep(0, 0.07, t);
      if (air) { flex = 0.05; knee = 0.18; lean = -0.03; } else if (ta > 0) { const ld = 1 - sstep(0, 0.22, ta - 2 * tau(a.jumpH)); flex = lerp(0.3, 0.55, ld); knee = lerp(0.6, 1.0, ld); } else { flex = lerp(0.3, 0.6, load); knee = lerp(0.6, 1.15, load); }
      headX = -0.2;
    } else if (act === 'pump') { const k = Math.sin(clamp(t / a.T, 0, 1) * Math.PI); flex = lerp(flex, 0.45, k); knee = lerp(knee, 0.9, k); }
    else if (act === 'step') { lean = -0.14; flex = 0.4; knee = 0.8; }
    else if (act === 'spin') { lean += 0.16; flex = 0.4; knee = 0.8; }
    else if (act === 'cross' || act === 'behind') { const k = Math.sin(clamp(t / a.T, 0, 1) * Math.PI); flex = 0.34 + 0.2 * k; knee = 0.7 + 0.35 * k; lean += 0.1 * k; tilt += -hd * 0.12 * k; spread = 0.14; }
    else if (act === 'steal') { const k = Math.sin(clamp(t / 0.32, 0, 1) * Math.PI); lean += 0.38 * k; flex = 0.55; knee = 1.0; spread = 0.18; }
    else if (act === 'stripped') { const k = Math.sin(clamp(t / 0.45, 0, 1) * Math.PI); lean -= 0.22 * k; flex = 0.3; knee = 0.6; }

    // legs
    const legs = { L: 0, R: Math.PI }, tgt = {};
    for (const side of ['L', 'R']) {
      const th = ph + legs[side], sg = side === 'R' ? -1 : 1, isHandSide = (side === 'R') === (hd > 0);
      let hx = -flex - amp * fwd * Math.sin(th), kx = knee + (0.2 + 1.15 * run) * Math.pow(Math.max(0, Math.cos(th + 0.4)), 1.3) * mv * (0.35 + 0.65 * Math.abs(fwd));
      let hz = sg * (0.03 + spread) + amp * 0.42 * str * Math.sin(th);
      if (air) { hx = -flex + (isHandSide ? 0.1 : -0.12); kx = knee + (isHandSide ? 0.1 : 0.3); if (kneeUp && isHandSide) { hx = -1.25 * kneeUp; kx = 1.45 * kneeUp; } hz = sg * 0.05; }
      tgt['hx' + side] = hx; tgt['kx' + side] = kx; tgt['hz' + side] = hz;
    }
    tgt.lean = lean; tgt.twist = twist + (mv ? 0.1 * run * Math.sin(ph) : 0); tgt.tilt = tilt;
    const kr = P.set ? 1 - Math.exp(-(air || act ? 22 : 14) * dt) : 1; P.set = true;
    for (const k in tgt) P[k] += (tgt[k] - P[k]) * kr;
    let ext = 0;
    for (const side of ['L', 'R']) {
      const hx = P['hx' + side], kx = P['kx' + side], hz = P['hz' + side], hip = J['hip' + side], kn = J['kn' + side], ft = J['ft' + side];
      hip.rotation.set(hx, 0, hz); kn.rotation.x = kx;
      const toe = mv ? 0.35 * amp * Math.max(0, -Math.sin(ph + legs[side] - 0.5)) * Math.max(0, fwd) : 0;
      ft.rotation.x = -(hx + kx) + toe + (air ? 0.45 : 0);
      ext = Math.max(ext, (D.thigh * Math.cos(hx) + D.shin * Math.cos(hx + kx)) * Math.cos(hz));
    }
    const breathe = Math.sin(a.time * 1.7) * 0.004;
    J.body.position.y = D.ankle + ext + breathe - (mv ? Math.abs(Math.sin(ph)) * 0.035 * run : 0);
    this.group.position.y = jumpY;
    J.spine.rotation.set(P.lean, P.twist, P.tilt);
    J.head.rotation.set(-P.lean * 0.7 + headX, -P.twist * 0.8, -P.tilt * 0.5);
    this.blob.scale.setScalar(1 / (1 + jumpY * 0.6)); this.blob.position.y = 0.012 - jumpY;
    J.spine.updateWorldMatrix(true, false);

    // ---- where is the ball (root-local), and where do the hands go ----
    const sR = J.shR.position, sL = J.shL.position, handSide = hd > 0 ? 'R' : 'L', offSide = hd > 0 ? 'L' : 'R', hx0 = -hd; // hx0: x sign of the ball-hand side
    const A = { R: null, L: null }; // [tx,ty,tz, px,py,pz, rate] in spine space unless .w (world)
    const swing = (side) => {
      const sg = side === 'R' ? -1 : 1, th = ph + (side === 'R' ? 0 : Math.PI), shp = side === 'R' ? sR : sL;
      return [shp.x + sg * 0.07 * s, shp.y - (D.ua + D.fa2) * (0.8 - 0.12 * run), 0.08 * s + amp * 0.34 * s * Math.sin(th) * fwd, sg * 0.4, -0.2, -1, 13];
    };
    A.R = swing('R'); A.L = swing('L');
    if (a.def && !act) for (const side of ['R', 'L']) { const sg = side === 'R' ? -1 : 1; A[side] = [sg * (D.sw + 0.5 * s), D.shY - 0.1 * s + Math.sin(a.time * 5 + sg) * 0.03, 0.3 * s, sg * 0.3, -1, -0.3, 12]; }
    const ballL = _t1, bw = _t2; let ballMode = '';
    const gather = () => ballL.set(hx0 * 0.12 * s, 0.585 * H, 0.25 * s);
    const cyw = Math.cos(this.group.rotation.y), syw = Math.sin(this.group.rotation.y);
    const palmOn = (side, lx, ly, lz, rate) => { // palm on the ball, at direction (lx,ly,lz) from its centre in the player's facing frame
      const l = Math.hypot(lx, ly, lz) || 1, r = (BALL_R + 0.012) / l;
      _t3.set(bw.x + (lx * cyw + lz * syw) * r, bw.y + ly * r, bw.z + (-lx * syw + lz * cyw) * r); J.spine.worldToLocal(_t3); return [_t3.x, _t3.y, _t3.z, 0, 0, 0, rate];
    };
    if (a.hasBall) {
      const st = a.style, h0 = H * st.h * (1 + 0.1 * run);
      if (act === 'shoot' || act === 'pump') {
        let u = t / a.T; if (act === 'pump') u = 0.62 * Math.sin(clamp(u, 0, 1) * Math.PI);
        const k1 = sstep(0.16, 0.8, u), k2 = sstep(0.78, 1.0, u); gather();
        const sx = hx0 * 0.075 * s, sy = 0.94 * H + 0.07 + a.shot.set, sz = 0.13 * s, rx_ = hx0 * 0.05 * s, ry_ = D.shAbs + (D.ua + D.fa2) * 0.94, rz_ = 0.21 * s;
        ballL.x = lerp(lerp(ballL.x, sx, k1), rx_, k2); ballL.y = lerp(lerp(ballL.y, sy, k1), ry_, k2) - 0.05 * H * Math.sin(Math.PI * clamp(u / 0.42, 0, 1)); ballL.z = lerp(lerp(ballL.z, sz, k1), rz_, k2);
        ballMode = 'shoot';
      } else if (act === 'layup') {
        const u = clamp(t / a.T, 0, 1.1), k = sstep(0.12, 1.0, u); gather(); ballL.x = lerp(ballL.x, hx0 * 0.14 * s, k); ballL.y = lerp(0.5 * H, D.shAbs + (D.ua + D.fa2) * 0.97, k); ballL.z = lerp(0.25 * s, 0.26 * s, k); ballMode = 'one';
      } else if (act === 'dunk') {
        const u = clamp(t / a.T, 0, 1), k = sstep(0.1, 0.72, u), k2 = sstep(0.74, 1.0, u);
        ballL.set(hx0 * 0.16 * s, lerp(0.5 * H, D.shAbs + (D.ua + D.fa2) * 0.9, k), lerp(0.24 * s, -0.12 * s, k)); ballL.z = lerp(ballL.z, 0.34 * s, k2); ballL.y = lerp(ballL.y, D.shAbs + (D.ua + D.fa2) * 0.96, k2); ballMode = 'one';
      } else if (act === 'cross' || act === 'behind') {
        const u = clamp(t / a.T, 0, 1), back = act === 'behind';
        ballL.set(lerp(hx0, -hx0, smooth(u)) * 0.29 * s, BALL_R + (h0 * 0.62 - BALL_R) * Math.abs(Math.cos(Math.PI * u)), back ? 0.24 * s - 0.5 * s * Math.sin(Math.PI * u) : 0.3 * s + 0.08 * s * Math.sin(Math.PI * u)); ballMode = 'cross';
      } else if (a.mode === 'hold') { gather(); ballL.y += Math.sin(a.time * 2.1) * 0.006; ballMode = 'hold'; }
      else {
        const phd = a.dribPh, lead = act === 'spin' ? 0.1 : 0.25 + 0.14 * run * Math.max(0, fwd);
        ballL.set(hx0 * (0.28 * s + 0.03), BALL_R + (h0 - BALL_R) * Math.abs(Math.cos(Math.PI * phd)), lead * s + (act === 'step' ? 0.05 : 0)); ballMode = 'dribble';
      }
      if (ballMode !== this.lastMode) { this.lastMode = ballMode; this.modeT = 0; } else this.modeT += dt;
      if (!this.ballSet) { this.ballL.copy(ballL); this.ballSet = true; }
      else { const snap = (ballMode === 'dribble' || ballMode === 'cross') && this.modeT > 0.16; this.ballL.lerp(ballL, snap ? 1 : 1 - Math.exp(-24 * dt)); }
      bw.copy(this.ballL); this.group.localToWorld(bw);
      if (a.slam && act === 'dunk') { const k = sstep(0.8, 1.0, t / a.T); bw.lerp(a.slam, k); }
      a.ballW.copy(bw);
      if (ballMode === 'shoot' || ballMode === 'hold') {
        const up = ballMode === 'shoot' ? sstep(0.2, 0.8, t / a.T) : 0;
        A[handSide] = palmOn(handSide, hx0 * lerp(0.75, 0.12, up), lerp(-0.1, -0.72, up), lerp(-0.45, -0.8, up), 50);
        A[offSide] = palmOn(offSide, -hx0 * lerp(0.75, 1, up), lerp(-0.1, 0.05, up), lerp(-0.45, -0.3, up), 50);
        A[handSide][3] = hx0 * 0.3; A[handSide][4] = -1; A[handSide][5] = lerp(-0.3, 0.55, up);
        A[offSide][3] = -hx0 * 1; A[offSide][4] = -0.7; A[offSide][5] = -0.2;
      } else if (ballMode === 'one') {
        A[handSide] = palmOn(handSide, 0, -0.5, -0.85, 50); A[handSide][3] = hx0 * 0.4; A[handSide][4] = -0.6; A[handSide][5] = -0.7;
        const osg = -hx0; A[offSide] = [osg * (D.sw + 0.16 * s), D.shY - 0.18 * s, 0.26 * s, osg * 0.6, -0.7, -0.4, 14];
      } else {
        const hiY = BALL_R + (H * st.h * (1 + 0.1 * run) - BALL_R) * 0.8, onBall = this.ballL.y > hiY;
        const side = ballMode === 'cross' ? (t / a.T < 0.5 ? handSide : offSide) : handSide, other = side === 'R' ? 'L' : 'R';
        if (onBall) A[side] = palmOn(side, 0, 1, -0.15, 70);
        else { _t3.set(this.ballL.x, hiY + BALL_R, this.ballL.z); this.group.localToWorld(_t3); J.spine.worldToLocal(_t3); A[side] = [_t3.x, _t3.y, _t3.z, 0, 0, 0, 30]; }
        const sg1 = side === 'R' ? -1 : 1; A[side][3] = sg1 * 0.7; A[side][4] = -0.2; A[side][5] = -0.9;
        const sg2 = -sg1; if (!(a.def)) A[other] = [sg2 * (D.sw + 0.12 * s), D.shY - 0.3 * s, 0.24 * s, sg2 * 0.5, -0.8, -0.5, 14];
      }
    } else {
      this.ballSet = false; this.lastMode = '';
      if ((act === 'shoot' || act === 'layup' || act === 'dunk') && a.released) {
        const sg = hx0, hold = 1 - sstep(0.4, 0.75, a.relT), shp = handSide === 'R' ? sR : sL;
        const up = act === 'dunk' ? [shp.x, shp.y + (D.ua + D.fa2) * 0.75, 0.32 * s] : [shp.x - sg * 0.02, shp.y + (D.ua + D.fa2) * 0.9, 0.33 * s];
        const sw = swing(handSide); A[handSide] = [lerp(sw[0], up[0], hold), lerp(sw[1], up[1], hold), lerp(sw[2], up[2], hold), sg * 0.3, -1, 0.4, 26];
        if (act === 'shoot') { const sw2 = swing(offSide), osh = offSide === 'R' ? sR : sL; A[offSide] = [lerp(sw2[0], osh.x * 0.9, hold), lerp(sw2[1], osh.y + 0.22 * s, hold), lerp(sw2[2], 0.3 * s, hold), -sg * 1, -0.8, -0.1, 18]; }
      } else if (act === 'contest') {
        for (const side of ['R', 'L']) { const sg = side === 'R' ? -1 : 1, shp = side === 'R' ? sR : sL, lead = side === handSide; A[side] = [shp.x * 0.75, shp.y + (D.ua + D.fa2) * (lead ? 0.97 : 0.7), 0.2 * s, sg * 0.5, -1, 0.2, 30]; }
      } else if (act === 'steal' && a.swipe) {
        _t3.copy(a.swipe); J.spine.worldToLocal(_t3); const k = Math.sin(clamp(t / 0.3, 0, 1) * Math.PI), sw = swing(handSide);
        A[handSide] = [lerp(sw[0], _t3.x, k), lerp(sw[1], _t3.y, k), lerp(sw[2], _t3.z, k), hx0 * 0.6, -0.5, -0.6, 45];
      } else if (act === 'stripped') {
        for (const side of ['R', 'L']) { const sg = side === 'R' ? -1 : 1; A[side] = [sg * (D.sw + 0.3 * s), D.shY + 0.1 * s, 0.1 * s, sg * 0.5, -1, -0.4, 20]; }
      } else if (a.reach) {
        _t3.copy(a.reach); J.spine.worldToLocal(_t3);
        for (const side of ['R', 'L']) { const sg = side === 'R' ? -1 : 1; A[side] = [_t3.x + sg * 0.11, _t3.y, _t3.z, sg * 0.6, -1, -0.2, 22]; }
      }
    }
    for (const side of ['R', 'L']) { const v = A[side]; this.armTo(side, v[0], v[1], v[2], v[3] || (side === 'R' ? -0.4 : 0.4), v[4] || -0.2, v[5] || -1, v[6], dt); }
    // wrists: follow-through flick, dribble push
    const flick = (act === 'shoot' && a.released) ? sstep(0, 0.12, a.relT) * (1 - sstep(0.5, 0.8, a.relT)) * 1.25 : 0;
    const wr = a.hasBall && (ballMode === 'dribble' || ballMode === 'cross') ? 0.55 : flick;
    J['ha' + handSide].rotation.x = damp(J['ha' + handSide].rotation.x, wr, 20, dt); J['ha' + offSide].rotation.x = damp(J['ha' + offSide].rotation.x, 0, 14, dt);
  }
}
