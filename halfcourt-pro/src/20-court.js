/* ============================================================
   Court — half court, one hoop, indoor arena / outdoor park,
   customisable floor, live net, practice ball rack
   ============================================================ */
const FLOOR = { x0: -10.5, z0: -3, size: 21 };

function canvasTex(cv, aniso) {
  const t = new THREE.CanvasTexture(cv); t.encoding = THREE.sRGBEncoding; t.anisotropy = aniso || 1; return t;
}
function mkCanvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
function courtColors(cfg, team) {
  const list = cfg.env === 'indoor' ? FLOORS.indoor : FLOORS.outdoor, id = cfg.env === 'indoor' ? cfg.floorIn : cfg.floorOut;
  const floor = (list.find((f) => f.id === id) || list[0]).c;
  const paint = cfg.teamColors ? team.c1 : cfg.paint;
  const accent = cfg.teamColors ? team.c2 : mixHex(cfg.paint, lum(cfg.paint) > 0.5 ? '#000000' : '#ffffff', 0.55);
  return { floor, paint, accent, lines: cfg.lines };
}

function drawFloor(cfg, team, px) {
  const cv = mkCanvas(px, px), g = cv.getContext('2d'), S = px / FLOOR.size;
  const X = (x) => (x - FLOOR.x0) * S, Z = (z) => (z - FLOOR.z0) * S;
  const C = COURT, col = courtColors(cfg, team), indoor = cfg.env === 'indoor';
  g.fillStyle = col.floor; g.fillRect(0, 0, px, px);
  if (indoor) {
    const pw = 0.09 * S;
    for (let x = 0; x < px; x += pw) {
      let z = -Math.random() * 2 * S;
      while (z < px) {
        const len = (0.9 + Math.random() * 1.5) * S;
        g.fillStyle = mixHex(col.floor, Math.random() < 0.5 ? '#fff2d6' : '#3a2410', Math.random() * 0.12);
        g.fillRect(x, z, pw, len); g.fillStyle = 'rgba(40,22,8,0.22)'; g.fillRect(x, z + len - 1, pw, 1); z += len;
      }
      g.fillStyle = 'rgba(40,22,8,0.14)'; g.fillRect(x, 0, 1, px);
    }
  } else {
    for (let i = 0; i < 16000; i++) {
      g.fillStyle = Math.random() < 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.09)';
      g.fillRect(Math.random() * px, Math.random() * px, 1 + Math.random() * 2, 1 + Math.random() * 2);
    }
    g.strokeStyle = 'rgba(0,0,0,0.28)'; g.lineWidth = 1.5;
    for (let i = 0; i < 7; i++) {
      let x = Math.random() * px, y = Math.random() * px; g.beginPath(); g.moveTo(x, y);
      for (let k = 0; k < 9; k++) { x += rand(-70, 70); y += rand(-70, 70); g.lineTo(x, y); } g.stroke();
    }
  }
  // run-off apron around the playing surface
  g.beginPath(); g.rect(0, 0, px, px); g.rect(X(-C.HW), Z(0), C.W * S, C.L * S);
  g.fillStyle = indoor ? col.paint : 'rgba(0,0,0,0.3)'; g.globalAlpha = indoor ? 0.9 : 1; g.fill('evenodd'); g.globalAlpha = 1;
  // paint + centre circle
  g.fillStyle = col.paint; g.globalAlpha = 0.92; g.fillRect(X(-C.keyHW), Z(0), C.keyHW * 2 * S, C.ftZ * S);
  g.beginPath(); g.arc(X(0), Z(C.L), 1.83 * S, Math.PI, TAU); g.closePath(); g.fill();
  g.fillStyle = col.accent; g.beginPath(); g.arc(X(0), Z(C.L), 0.61 * S, Math.PI, TAU); g.closePath(); g.fill();
  g.globalAlpha = 1;
  // lines
  g.strokeStyle = col.lines; g.lineWidth = Math.max(3, 0.05 * S); g.lineCap = 'butt';
  g.strokeRect(X(-C.HW), Z(0), C.W * S, C.L * S);
  g.strokeRect(X(-C.keyHW), Z(0), C.keyHW * 2 * S, C.ftZ * S);
  g.beginPath(); g.arc(X(0), Z(C.ftZ), 1.83 * S, 0, Math.PI); g.stroke();
  g.setLineDash([0.35 * S, 0.3 * S]); g.beginPath(); g.arc(X(0), Z(C.ftZ), 1.83 * S, Math.PI, TAU); g.stroke(); g.setLineDash([]);
  g.beginPath(); g.moveTo(X(-1.22), Z(C.boardZ)); g.lineTo(X(-1.22), Z(C.hoopZ)); g.arc(X(0), Z(C.hoopZ), 1.22 * S, Math.PI, 0, true); g.lineTo(X(1.22), Z(C.boardZ)); g.stroke();
  const a3 = Math.atan2(CORNER_Z - C.hoopZ, C.corner3);
  g.beginPath(); g.moveTo(X(-C.corner3), Z(0)); g.lineTo(X(-C.corner3), Z(CORNER_Z));
  g.arc(X(0), Z(C.hoopZ), C.R3 * S, Math.PI - a3, a3, true); g.lineTo(X(C.corner3), Z(0)); g.stroke();
  g.beginPath(); g.arc(X(0), Z(C.L), 1.83 * S, Math.PI, TAU); g.stroke();
  for (const z of [2.13, 3.0, 3.9, 4.8]) for (const s of [-1, 1]) { g.beginPath(); g.moveTo(X(s * C.keyHW), Z(z)); g.lineTo(X(s * (C.keyHW + 0.18)), Z(z)); g.stroke(); }
  // logo + wordmark
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = inkOn(col.paint); g.font = `400 ${0.62 * S}px 'Anton', Impact, 'Arial Narrow', sans-serif`;
  g.fillText((cfg.logo || team.abbr).toUpperCase(), X(0), Z(C.L - 1.12), 3.2 * S);
  g.fillStyle = indoor ? inkOn(col.paint) : 'rgba(255,255,255,0.55)';
  g.font = `400 ${0.7 * S}px 'Anton', Impact, 'Arial Narrow', sans-serif`;
  g.fillText(indoor ? (team.city + ' ' + team.name).toUpperCase() : 'HALFCOURT PARK', X(0), Z(-1.0), 13 * S);
  if (!indoor) { // scuffs so the paint looks played on
    for (let i = 0; i < 2600; i++) { g.fillStyle = Math.random() < 0.6 ? col.floor : 'rgba(0,0,0,0.25)'; g.globalAlpha = 0.35; g.fillRect(Math.random() * px, Math.random() * px, 2 + Math.random() * 3, 1 + Math.random() * 2); }
    g.globalAlpha = 1;
  }
  return cv;
}

function drawBoard(style, team) {
  const cv = mkCanvas(512, 300), g = cv.getContext('2d'), glass = style === 'glass';
  if (!glass) { g.fillStyle = '#f1f1ee'; g.fillRect(0, 0, 512, 300); } else { g.fillStyle = 'rgba(200,225,240,0.10)'; g.fillRect(0, 0, 512, 300); }
  g.strokeStyle = glass ? '#ffffff' : '#14161c'; g.lineWidth = 12; g.strokeRect(6, 6, 500, 288);
  const sw = (0.61 / COURT.boardW) * 512, sh = (0.457 / COURT.boardH) * 300, by = 300 - (0.148 / COURT.boardH) * 300;
  g.lineWidth = 10; g.strokeStyle = glass ? '#ffffff' : '#d9541e'; g.strokeRect(256 - sw / 2, by - sh, sw, sh);
  return cv;
}
function drawNetTex(chain) {
  const cv = mkCanvas(64, 64), g = cv.getContext('2d');
  g.strokeStyle = chain ? '#b9c0c8' : '#ffffff'; g.lineWidth = chain ? 9 : 7; g.lineCap = 'square';
  for (const o of [-64, 0, 64]) { g.beginPath(); g.moveTo(o, 0); g.lineTo(o + 64, 64); g.moveTo(o + 64, 0); g.lineTo(o, 64); g.stroke(); }
  return cv;
}
function drawBallTex() {
  const cv = mkCanvas(512, 256), g = cv.getContext('2d');
  g.fillStyle = '#c8622a'; g.fillRect(0, 0, 512, 256);
  for (let i = 0; i < 5200; i++) { g.fillStyle = Math.random() < 0.5 ? 'rgba(255,190,120,0.16)' : 'rgba(70,25,5,0.2)'; g.fillRect(Math.random() * 512, Math.random() * 256, 1.6, 1.6); }
  g.strokeStyle = '#17110e'; g.lineWidth = 5; g.lineCap = 'round';
  g.beginPath(); g.moveTo(0, 128); g.lineTo(512, 128); g.stroke();
  for (const x of [0, 256, 512]) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 256); g.stroke(); }
  for (const cx of [128, 384]) for (const s of [-1, 1]) {
    g.beginPath();
    for (let y = 0; y <= 256; y += 8) { const w = 34 + 44 * Math.cos(((y - 128) / 256) * Math.PI); const x = cx + s * w; if (y === 0) g.moveTo(x, y); else g.lineTo(x, y); }
    g.stroke();
  }
  return cv;
}
function drawBanner(lines, bg, fg, w, h) {
  const cv = mkCanvas(w, h), g = cv.getContext('2d'); g.fillStyle = bg; g.fillRect(0, 0, w, h);
  g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
  lines.forEach((ln, i) => { g.font = `400 ${ln.size}px 'Anton', Impact, 'Arial Narrow', sans-serif`; g.fillText(ln.text, w / 2, ln.y * h, w * 0.92); });
  return cv;
}
function drawWindows(night) {
  const cv = mkCanvas(128, 256), g = cv.getContext('2d'), wall = pick(['#59606b', '#6b5d52', '#4d5560', '#75695c']);
  g.fillStyle = night ? mixHex(wall, '#05070f', 0.72) : wall; g.fillRect(0, 0, 128, 256);
  for (let y = 8; y < 250; y += 20) for (let x = 8; x < 120; x += 20) {
    const lit = Math.random() < (night ? 0.45 : 0.12);
    g.fillStyle = lit ? (night ? pick(['#ffd98a', '#ffe9b8', '#bfe3ff']) : '#dfe9f2') : (night ? '#0a0e16' : '#2c3542'); g.fillRect(x, y, 12, 13);
  }
  return cv;
}
function drawFence() {
  const cv = mkCanvas(64, 64), g = cv.getContext('2d'); g.strokeStyle = 'rgba(175,182,190,0.95)'; g.lineWidth = 3.2;
  for (const o of [-64, 0, 64]) { g.beginPath(); g.moveTo(o, 0); g.lineTo(o + 64, 64); g.moveTo(o + 64, 0); g.lineTo(o, 64); g.stroke(); }
  return cv;
}

const Court = {
  group: null, colliders: [], cfg: null, team: null, net: null, rim: null, rimKickV: 0, rimAng: 0,
  rackPos: new V3(-6.95, 0, 6.9), blockers: [], rackBalls: [], rackGroup: null, outdoor: false, sun: null, shadows: false,

  build(scene, cfg, team, q) {
    this.dispose(scene);
    const grp = (this.group = new THREE.Group()); scene.add(grp);
    this.cfg = cfg; this.team = team; this.outdoor = cfg.env === 'outdoor'; this.colliders = []; this.shadows = q.shadows;
    const C = COURT, lam = (c, o) => new THREE.MeshLambertMaterial(Object.assign({ color: c }, o || {}));
    const box = (w, h, d, m, x, y, z, parent) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); (parent || grp).add(b); return b; };
    const col = courtColors(cfg, team);

    // ---- floor ----
    const ftex = canvasTex(drawFloor(cfg, team, q.floorPx), q.aniso);
    const fmat = new THREE.MeshStandardMaterial({ map: ftex, color: this.outdoor ? '#e2e2e2' : '#cdcdcd', roughness: this.outdoor ? 0.95 : 0.38, metalness: 0 });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(FLOOR.size, FLOOR.size), fmat);
    floor.rotation.x = -Math.PI / 2; floor.position.set(0, 0, FLOOR.z0 + FLOOR.size / 2); floor.receiveShadow = true; grp.add(floor);

    // ---- hoop ----
    const hoop = new THREE.Group(); grp.add(hoop);
    const steel = new THREE.MeshStandardMaterial({ color: this.outdoor ? '#5d6670' : '#22262e', roughness: 0.5, metalness: 0.6 });
    const pad = lam(team.c1);
    if (this.outdoor) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.085, 3.75, 12), steel); pole.position.set(0, 1.875, -0.75); pole.castShadow = true; hoop.add(pole);
      box(0.1, 0.12, 1.95, steel, 0, 3.55, 0.2, hoop); box(0.08, 0.5, 0.08, steel, 0, 3.3, 1.14, hoop);
      this.colliders.push({ min: new V3(-0.085, 0, -0.835), max: new V3(0.085, 3.75, -0.665), e: 0.5 });
    } else {
      const base = box(1.3, 1.0, 1.7, pad, 0, 0.5, -2.05, hoop); base.castShadow = true;
      box(1.1, 0.55, 0.25, lam(mixHex(team.c1, '#000000', 0.3)), 0, 0.75, -1.12, hoop);
      const arm = box(0.22, 0.26, 3.5, steel, 0, 2.25, -0.55, hoop); arm.rotation.x = -0.72; arm.castShadow = true;
      box(0.18, 0.2, 0.9, steel, 0, 3.45, 0.75, hoop); box(0.9, 0.7, 0.08, steel, 0, 3.4, 1.14, hoop);
      this.colliders.push({ min: new V3(-0.65, 0, -2.9), max: new V3(0.65, 1.0, -1.2), e: 0.4 });
    }
    const btex = canvasTex(drawBoard(cfg.board, team), q.aniso);
    const board = new THREE.Mesh(new THREE.BoxGeometry(C.boardW, C.boardH, 0.04), [
      steel, steel, steel, steel,
      new THREE.MeshBasicMaterial({ map: btex, transparent: cfg.board === 'glass' }),
      new THREE.MeshBasicMaterial({ map: btex, transparent: cfg.board === 'glass' }),
    ]);
    board.position.set(0, C.boardY + C.boardH / 2, C.boardZ - 0.02); hoop.add(board);
    if (cfg.board === 'glass') {
      const glass = new THREE.Mesh(new THREE.PlaneGeometry(C.boardW - 0.04, C.boardH - 0.04), new THREE.MeshStandardMaterial({ color: '#bcd6e6', transparent: true, opacity: 0.16, roughness: 0.05, metalness: 0.2 }));
      glass.position.set(0, C.boardY + C.boardH / 2, C.boardZ - 0.02); hoop.add(glass);
    } else board.castShadow = true;
    box(1.83, 0.06, 0.07, lam(team.c1), 0, C.boardY - 0.02, C.boardZ - 0.02, hoop);
    this.colliders.push({ min: new V3(-C.boardW / 2, C.boardY, C.boardZ - 0.04), max: new V3(C.boardW / 2, C.boardY + C.boardH, C.boardZ), e: 0.62, board: true });
    this.colliders.push({ min: new V3(-0.07, C.rimY - 0.03, C.boardZ), max: new V3(0.07, C.rimY + 0.012, C.hoopZ - C.rimR), e: 0.5, rim: true });
    const rimMat = new THREE.MeshStandardMaterial({ color: '#e4521b', roughness: 0.45, metalness: 0.5 });
    const rim = (this.rim = new THREE.Group()); rim.position.set(0, C.rimY, C.boardZ); hoop.add(rim);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(C.rimR, C.tubeR, 8, 40), rimMat); ring.rotation.x = Math.PI / 2; ring.position.z = C.hoopZ - C.boardZ; ring.castShadow = true; rim.add(ring);
    const brk = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.03, C.hoopZ - C.rimR - C.boardZ + 0.02), rimMat); brk.position.z = (C.hoopZ - C.rimR - C.boardZ) / 2; rim.add(brk);
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.14, 0.012), rimMat); plate.position.set(0, -0.05, 0.007); rim.add(plate);
    this.net = this.makeNet(cfg.net === 'chain', q.aniso); grp.add(this.net.mesh);

    // ---- ball rack ----
    const rack = (this.rackGroup = new THREE.Group()); rack.position.copy(this.rackPos); rack.rotation.y = Math.PI / 2; grp.add(rack);
    const chrome = new THREE.MeshStandardMaterial({ color: '#c9ced6', roughness: 0.3, metalness: 0.85 });
    for (const sx of [-0.72, 0.72]) {
      for (const sz of [-0.17, 0.17]) { const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 1.28, 8), chrome); leg.position.set(sx, 0.7, sz); leg.castShadow = true; rack.add(leg); }
      for (const sz of [-0.17, 0.17]) { const wh = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.03, 10), lam('#14161c')); wh.rotation.z = Math.PI / 2; wh.position.set(sx, 0.04, sz); rack.add(wh); }
    }
    this.rackBalls = [];
    [0.3, 0.68, 1.06].forEach((y) => {
      for (const sz of [-0.105, 0.105]) { const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1.46, 6), chrome); rail.rotation.z = Math.PI / 2; rail.position.set(0, y, sz); rack.add(rail); }
      for (let i = 0; i < 5; i++) {
        const b = new THREE.Mesh(Ball.geo(), Ball.mat()); b.position.set(-0.52 + i * 0.26, y + 0.108, 0); b.rotation.set(Math.random() * 6, Math.random() * 6, 0); b.castShadow = true; rack.add(b); this.rackBalls.push(b);
      }
    });
    this.colliders.push({ min: new V3(this.rackPos.x - 0.25, 0, this.rackPos.z - 0.75), max: new V3(this.rackPos.x + 0.25, 1.3, this.rackPos.z + 0.75), e: 0.4 });
    // things players walk around
    this.blockers = [{ x0: this.rackPos.x - 0.6, x1: this.rackPos.x + 0.6, z0: this.rackPos.z - 1.05, z1: this.rackPos.z + 1.05, rack: true }, this.outdoor ? { x0: -0.42, x1: 0.42, z0: -1.17, z1: -0.33 } : { x0: -1.0, x1: 1.0, z0: -3.3, z1: -0.82 }];

    if (this.outdoor) this.buildOutdoor(scene, grp, cfg, team, q, lam, box); else this.buildIndoor(scene, grp, cfg, team, q, lam, box, col);
    linearize(grp); if (scene.fog) scene.fog.color.convertSRGBToLinear();
    if (this.sun) {
      const s = this.sun; s.castShadow = q.shadows;
      if (q.shadows) {
        s.shadow.mapSize.set(q.shadowPx, q.shadowPx); const c = s.shadow.camera; c.left = -12; c.right = 12; c.top = 13; c.bottom = -11; c.near = 1; c.far = 60;
        s.shadow.bias = -0.0006; s.shadow.normalBias = 0.02; s.target.position.set(0, 0, 7); grp.add(s.target);
      }
    }
  },

  buildIndoor(scene, grp, cfg, team, q, lam, box, col) {
    scene.background = new THREE.Color('#0a0c12'); scene.fog = null;
    grp.add(new THREE.HemisphereLight('#fff8ec', '#8a7460', 0.78));
    const sun = (this.sun = new THREE.DirectionalLight('#fff6e6', 0.78)); sun.position.set(5, 16, 13); grp.add(sun);
    const fill = new THREE.DirectionalLight('#dfe9ff', 0.3); fill.position.set(-8, 9, -6); grp.add(fill);
    const wall = lam('#1b2030'), dark = lam('#10131b');
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), lam('#161a24')); ground.rotation.x = -Math.PI / 2; ground.position.set(0, -0.01, 7); grp.add(ground);
    box(30, 11, 0.4, wall, 0, 5.5, -5.2); box(30, 11, 0.4, wall, 0, 5.5, 18.4); box(0.4, 11, 24, wall, -14.6, 5.5, 6.6); box(0.4, 11, 24, wall, 14.6, 5.5, 6.6);
    box(30, 0.3, 24, dark, 0, 11, 6.6);
    // padded lower walls in team colours
    box(29, 1.8, 0.2, lam(team.c1), 0, 0.9, -4.95); box(29, 1.8, 0.2, lam(team.c1), 0, 0.9, 18.15);
    // baseline banner wall + hanging banners
    const bt = canvasTex(drawBanner([{ text: (team.city + ' ' + team.name).toUpperCase(), size: 150, y: 0.5 }], team.c1, inkOn(team.c1), 2048, 256), q.aniso);
    const ban = new THREE.Mesh(new THREE.PlaneGeometry(20, 2.5), new THREE.MeshBasicMaterial({ map: bt })); ban.position.set(0, 6.6, -4.98); grp.add(ban);
    const ht = canvasTex(drawBanner([{ text: 'MY BALLER GYM', size: 120, y: 0.36 }, { text: LEAGUE.name.toUpperCase() + '  •  HALF COURT', size: 54, y: 0.76 }], '#10131b', team.c2, 2048, 256), q.aniso);
    const hb = new THREE.Mesh(new THREE.PlaneGeometry(18, 2.25), new THREE.MeshBasicMaterial({ map: ht })); hb.position.set(0, 5.2, 18.17); hb.rotation.y = Math.PI; grp.add(hb);
    for (let i = 0; i < 6; i++) {
      const bm = lam(i % 2 ? team.c2 : team.c1); const b = box(1.3, 2.2, 0.04, bm, -8.5 + i * 3.4, 9.2, -4.6); b.rotation.x = 0.04;
    }
    // bleachers
    for (const s of [-1, 1]) for (let r = 0; r < 6; r++) {
      box(0.9, 0.42, 21, lam(r % 2 ? '#232a3a' : '#1a2030'), s * (10.2 + r * 0.9), 0.21 + r * 0.42, 6.6);
      box(0.5, 0.1, 20.6, lam(r % 2 ? team.c1 : team.c2), s * (10.25 + r * 0.9), 0.47 + r * 0.42, 6.6);
    }
    // scorer benches
    for (const s of [-1, 1]) box(0.5, 0.45, 4.2, lam('#2a3040'), s * 9.2, 0.225, 4.5);
    // ceiling light banks
    const lampMat = new THREE.MeshBasicMaterial({ color: '#fff7df' });
    for (const x of [-6, 0, 6]) for (const z of [0.5, 6.5, 12.5]) { box(2.2, 0.08, 0.7, lampMat, x, 10.8, z); }
  },

  buildOutdoor(scene, grp, cfg, team, q, lam, box) {
    const tod = cfg.tod, night = tod === 'night';
    const sky = { day: ['#2f7fd6', '#bfe0f5', '#d9ecf7'], sunset: ['#2e2b63', '#f08a5d', '#ffd29a'], night: ['#03050c', '#0f1830', '#1b2748'] }[tod];
    const sc = mkCanvas(4, 256), sg = sc.getContext('2d'), gr = sg.createLinearGradient(0, 0, 0, 256);
    gr.addColorStop(0, sky[0]); gr.addColorStop(0.47, sky[1]); gr.addColorStop(0.5, sky[2]); gr.addColorStop(1, sky[2]); sg.fillStyle = gr; sg.fillRect(0, 0, 4, 256);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(190, 24, 16), new THREE.MeshBasicMaterial({ map: canvasTex(sc), side: THREE.BackSide, fog: false })); grp.add(dome);
    scene.background = new THREE.Color(sky[1]); scene.fog = new THREE.Fog(sky[2], 55, 210);
    const L = { day: ['#ffffff', '#6f7a66', 0.78, '#fff5e0', 0.95, [9, 18, 12]], sunset: ['#ffd9b8', '#4a3a40', 0.6, '#ffb070', 0.9, [-14, 7, 15]], night: ['#7d8fb8', '#141822', 0.42, '#9db4e8', 0.22, [6, 16, 12]] }[tod];
    grp.add(new THREE.HemisphereLight(L[0], L[1], L[2]));
    const sun = (this.sun = new THREE.DirectionalLight(L[3], L[4])); sun.position.set(L[5][0], L[5][1], L[5][2]); grp.add(sun);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(420, 420), lam(night ? '#1c2420' : tod === 'sunset' ? '#5d6048' : '#5f7f52')); ground.rotation.x = -Math.PI / 2; ground.position.set(0, -0.02, 7); grp.add(ground);
    const side = new THREE.Mesh(new THREE.PlaneGeometry(60, 9), lam(night ? '#2a2d33' : '#8c8f93')); side.rotation.x = -Math.PI / 2; side.position.set(0, -0.012, -8.6); grp.add(side);
    // chain-link fence on all four sides
    const ft = canvasTex(drawFence(), q.aniso); ft.wrapS = ft.wrapT = THREE.RepeatWrapping;
    const post = new THREE.MeshStandardMaterial({ color: '#6d7680', roughness: 0.5, metalness: 0.7 });
    const fence = (len, x, z, ry) => {
      const t = ft.clone(); t.needsUpdate = true; t.repeat.set(len / 0.16, 3.6 / 0.16);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(len, 3.6), new THREE.MeshBasicMaterial({ map: t, transparent: true, side: THREE.DoubleSide, depthWrite: false, opacity: night ? 0.55 : 0.85 }));
      m.position.set(x, 1.8, z); m.rotation.y = ry; grp.add(m);
      const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, len, 6), post); rail.rotation.z = Math.PI / 2; rail.rotation.y = ry; rail.position.set(x, 3.6, z); grp.add(rail);
      const n = Math.round(len / 3.5);
      for (let i = 0; i <= n; i++) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 3.65, 6), post); const o = -len / 2 + (len * i) / n; p.position.set(x + Math.cos(ry) * o, 1.82, z - Math.sin(ry) * o); grp.add(p); }
    };
    fence(21, 0, -2.95, 0); fence(21, 0, 17.95, 0); fence(20.9, -10.45, 7.5, Math.PI / 2); fence(20.9, 10.45, 7.5, Math.PI / 2);
    // skyline
    const wins = [0, 1, 2].map(() => canvasTex(drawWindows(night)));
    const spots = [[-34, -38, 16, 30], [-16, -44, 12, 44], [2, -40, 15, 24], [20, -46, 13, 52], [38, -36, 16, 28], [-48, -8, 14, 34], [-46, 20, 16, 22], [48, -4, 14, 40], [46, 26, 15, 26], [-30, 52, 18, 30], [-6, 56, 14, 46], [18, 54, 16, 34], [40, 50, 14, 24], [-58, -34, 14, 48], [60, -30, 14, 36]];
    spots.forEach((s, i) => {
      const t = wins[i % 3].clone(); t.needsUpdate = true; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(Math.round(s[2] / 6), Math.round(s[3] / 12) || 1);
      const m = night ? new THREE.MeshBasicMaterial({ map: t }) : new THREE.MeshLambertMaterial({ map: t });
      const b = new THREE.Mesh(new THREE.BoxGeometry(s[2], s[3], s[2] * 0.8), m); b.position.set(s[0], s[3] / 2, s[1]); grp.add(b);
    });
    // trees
    const trunk = lam('#4a3323'), leaf = lam(night ? '#16301f' : tod === 'sunset' ? '#5a6a2c' : '#3f7d3a');
    [[-13.5, -6], [13.8, -5], [-14, 6], [14.2, 9], [-13, 16], [13.2, 20], [-5, 22], [7, 23]].forEach(([x, z]) => {
      const t = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.24, 2.6, 7), trunk); t.position.set(x, 1.3, z); grp.add(t);
      const c1 = new THREE.Mesh(new THREE.IcosahedronGeometry(1.7, 1), leaf); c1.position.set(x, 3.6, z); c1.scale.y = 1.15; grp.add(c1);
      const c2 = new THREE.Mesh(new THREE.IcosahedronGeometry(1.15, 1), leaf); c2.position.set(x + 0.6, 4.7, z - 0.3); grp.add(c2);
    });
    // street lamps (they carry the scene at night)
    const lampM = new THREE.MeshBasicMaterial({ color: night ? '#ffe7b0' : '#d8dde2' });
    [[-9.7, 3], [9.7, 3], [-9.7, 13], [9.7, 13]].forEach(([x, z], i) => {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 6.5, 8), post); p.position.set(x, 3.25, z); grp.add(p);
      const a = box(1.3, 0.07, 0.07, post, x - Math.sign(x) * 0.6, 6.45, z); a.castShadow = false;
      box(0.55, 0.1, 0.3, lampM, x - Math.sign(x) * 1.15, 6.38, z);
      if (night && (q.lights > 1 || i < 2)) { const pl = new THREE.PointLight('#ffd9a0', 0.9, 26, 1.6); pl.position.set(x - Math.sign(x) * 1.15, 6.2, z); grp.add(pl); }
    });
    if (night) {
      const n = 500, pos = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { const a = Math.random() * TAU, e = rand(0.12, 1.5), r = 180; pos[i * 3] = Math.cos(a) * Math.cos(e) * r; pos[i * 3 + 1] = Math.sin(e) * r; pos[i * 3 + 2] = Math.sin(a) * Math.cos(e) * r; }
      const sg2 = new THREE.BufferGeometry(); sg2.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      grp.add(new THREE.Points(sg2, new THREE.PointsMaterial({ color: '#dfe8ff', size: 1.4, sizeAttenuation: false, fog: false })));
    }
    // bench
    box(2.4, 0.07, 0.45, lam('#7a5a3a'), -9.2, 0.48, 6.5).rotation.y = Math.PI / 2;
    for (const o of [-0.9, 0.9]) box(0.07, 0.48, 0.4, post, -9.2, 0.24, 6.5 + o);
  },

  makeNet(chain, aniso) {
    const COLS = 14, ROWS = 7, LEN = 0.43, C = COURT;
    const n = COLS * ROWS, rest = new Float32Array(n * 3), pos = new Float32Array(n * 3), vel = new Float32Array(n * 3);
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      const t = r / (ROWS - 1), rad = lerp(C.rimR, 0.128, Math.pow(t, 0.75)), a = (c / COLS) * TAU, i = (r * COLS + c) * 3;
      rest[i] = Math.cos(a) * rad; rest[i + 1] = C.rimY - 0.01 - t * LEN; rest[i + 2] = C.hoopZ + Math.sin(a) * rad;
    }
    pos.set(rest);
    const geo = new THREE.BufferGeometry(), vp = new Float32Array((COLS + 1) * ROWS * 3), uv = new Float32Array((COLS + 1) * ROWS * 2), idx = [];
    for (let r = 0; r < ROWS; r++) for (let c = 0; c <= COLS; c++) { const k = r * (COLS + 1) + c; uv[k * 2] = c / COLS; uv[k * 2 + 1] = 1 - r / (ROWS - 1); }
    for (let r = 0; r < ROWS - 1; r++) for (let c = 0; c < COLS; c++) { const a = r * (COLS + 1) + c, b = a + 1, d = a + COLS + 1, e = d + 1; idx.push(a, d, b, b, d, e); }
    geo.setAttribute('position', new THREE.BufferAttribute(vp, 3)); geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); geo.setIndex(idx);
    const tex = canvasTex(drawNetTex(chain), aniso); tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(COLS / 2, 4);
    const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: THREE.DoubleSide, depthWrite: false, alphaTest: 0.08 }));
    mesh.frustumCulled = false;
    const net = {
      mesh, chain, COLS, ROWS, rest, pos, vel, energy: 0,
      kick(s) { for (let i = COLS * 3; i < n * 3; i += 3) { vel[i] += rand(-1, 1) * s; vel[i + 1] += rand(-0.3, 1) * s; vel[i + 2] += rand(-1, 1) * s; } },
      step(dt, balls) {
        const k = chain ? 420 : 250, cdmp = chain ? 7 : 8.5, rr = BALL_R + 0.014;
        for (let r = 1; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
          const i = (r * COLS + c) * 3, up = ((r - 1) * COLS + c) * 3, w = r / (ROWS - 1);
          for (let a = 0; a < 3; a++) {
            const pull = (rest[i + a] - pos[i + a]) * k * (1.25 - w * 0.6) + (pos[up + a] - rest[up + a]) * k * 0.55;
            vel[i + a] += (pull - vel[i + a] * cdmp) * dt; pos[i + a] += vel[i + a] * dt;
          }
          for (const b of balls) {
            if (b.state !== 'free') continue;
            const dx = pos[i] - b.pos.x, dy = pos[i + 1] - b.pos.y, dz = pos[i + 2] - b.pos.z, d2 = dx * dx + dy * dy + dz * dz;
            if (d2 < rr * rr && d2 > 1e-6) {
              const d = Math.sqrt(d2), s = rr / d; pos[i] = b.pos.x + dx * s; pos[i + 1] = b.pos.y + dy * s; pos[i + 2] = b.pos.z + dz * s;
              vel[i] = lerp(vel[i], b.vel.x, 0.5); vel[i + 1] = lerp(vel[i + 1], b.vel.y, 0.5); vel[i + 2] = lerp(vel[i + 2], b.vel.z, 0.5);
            }
          }
        }
      },
      sync() {
        for (let r = 0; r < ROWS; r++) for (let c = 0; c <= COLS; c++) { const s = (r * COLS + (c % COLS)) * 3, d = (r * (COLS + 1) + c) * 3; vp[d] = pos[s]; vp[d + 1] = pos[s + 1]; vp[d + 2] = pos[s + 2]; }
        geo.attributes.position.needsUpdate = true;
      },
    };
    net.sync(); return net;
  },

  update(dt, balls) {
    if (!this.net) return;
    const h = Math.min(dt, 0.033) / 2; this.net.step(h, balls); this.net.step(h, balls); this.net.sync();
    // breakaway rim: a damped spring you can see flex on dunks and hard hits
    this.rimKickV += (-this.rimAng * 380 - this.rimKickV * 14) * dt; this.rimAng += this.rimKickV * dt;
    if (this.rim) this.rim.rotation.x = this.rimAng;
  },
  kickRim(s) { this.rimKickV += s; if (this.net) this.net.kick(s * 0.35); },
  rackCount() { return this.rackBalls.filter((b) => b.visible).length; },
  takeFromRack() { for (let i = this.rackBalls.length - 1; i >= 0; i--) if (this.rackBalls[i].visible) { this.rackBalls[i].visible = false; return true; } return false; },
  returnToRack() { for (const b of this.rackBalls) if (!b.visible) { b.visible = true; return true; } return false; },
  showRack(v) { if (this.rackGroup) this.rackGroup.visible = v; },

  dispose(scene) {
    if (!this.group) return;
    this.group.traverse((o) => {
      if (o.geometry && !o.geometry.userData.shared) o.geometry.dispose();
      const ms = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
      ms.forEach((m) => { if (m.userData.shared) return; if (m.map) m.map.dispose(); m.dispose(); });
    });
    scene.remove(this.group); this.group = null; this.net = null; this.sun = null; this.rim = null;
  },
};
