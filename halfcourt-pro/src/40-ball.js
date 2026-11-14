/* ============================================================
   Ball — rigid-sphere physics with spin, a real torus rim,
   backboard, floor friction, net drag and make detection
   ============================================================ */
const Ball = {
  _geo: null, _mat: null,
  geo() { if (!this._geo) { this._geo = new THREE.SphereGeometry(BALL_R, 28, 18); this._geo.userData.shared = true; } return this._geo; },
  mat() { if (!this._mat) { this._mat = new THREE.MeshStandardMaterial({ map: canvasTex(drawBallTex(), 4), roughness: 0.8, metalness: 0 }); this._mat.userData.shared = true; } return this._mat; },
  bounds: { x: 9.7, z0: -4.6, z1: 17.9 },
};
const _bq = new THREE.Quaternion(), _bax = new V3();

class BallObj {
  constructor(id) {
    this.id = id; this.ver = 1; this.auth = ''; this.state = 'free'; this.holder = '';
    this.pos = new V3(0, BALL_R, 9); this.vel = new V3(); this.spin = new V3(); this.prevY = this.pos.y;
    this.mesh = new THREE.Mesh(Ball.geo(), Ball.mat()); this.mesh.castShadow = true;
    this.blob = new THREE.Mesh(new THREE.CircleGeometry(BALL_R * 1.15, 14), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.35, depthWrite: false }));
    this.blob.rotation.x = -Math.PI / 2; this.blob.visible = false;
    this.clearShot(); this.lastToucher = ''; this.age = 0; this.freeT = 0; this.seen = 0; this.ev = [];
  }
  clearShot() {
    this.shooter = ''; this.shotVal = 0; this.shotT = 99; this.live = false; this.dunk = false; this.valid = true;
    this.touchedRim = false; this.touchedBoard = false; this.touchedFloor = false; this.passedTop = false; this.scored = false; this.blocked = false;
  }
  addTo(scene) { scene.add(this.mesh); scene.add(this.blob); }
  removeFrom(scene) { scene.remove(this.mesh); scene.remove(this.blob); }
  syncMesh(dt) {
    this.mesh.position.copy(this.pos);
    const w = this.spin.length();
    if (w > 0.01 && dt > 0) { _bax.copy(this.spin).multiplyScalar(1 / w); _bq.setFromAxisAngle(_bax, w * dt); this.mesh.quaternion.premultiply(_bq); }
    if (this.blob.visible) { this.blob.position.set(this.pos.x, 0.013, this.pos.z); const k = clamp(1 - (this.pos.y - BALL_R) * 0.16, 0.35, 1); this.blob.scale.setScalar(1 / k); this.blob.material.opacity = 0.36 * k; }
  }
}

/* Collision response for a hollow sphere (I = 2/3 m R^2) against an immovable surface.
   n points from the surface into the ball. Friction couples spin and travel, so backspin
   really does soften a shot off the back iron. Returns the impact speed. */
function ballImpulse(b, nx, ny, nz, e, mu) {
  const v = b.vel, w = b.spin, R = BALL_R, vn = v.x * nx + v.y * ny + v.z * nz;
  if (vn >= 0) return 0;
  const rx = -nx * R, ry = -ny * R, rz = -nz * R;
  const cx = v.x + (w.y * rz - w.z * ry), cy = v.y + (w.z * rx - w.x * rz), cz = v.z + (w.x * ry - w.y * rx);
  const cn = cx * nx + cy * ny + cz * nz, tx = cx - cn * nx, ty = cy - cn * ny, tz = cz - cn * nz;
  const jn = -(1 + e) * vn; let jx = -0.4 * tx, jy = -0.4 * ty, jz = -0.4 * tz;
  const jt = Math.hypot(jx, jy, jz), mx = mu * jn; if (jt > mx && jt > 1e-9) { const s = mx / jt; jx *= s; jy *= s; jz *= s; }
  v.x += jn * nx + jx; v.y += jn * ny + jy; v.z += jn * nz + jz;
  const k = 1 / (0.6667 * R * R);
  w.x += (ry * jz - rz * jy) * k; w.y += (rz * jx - rx * jz) * k; w.z += (rx * jy - ry * jx) * k;
  return -vn;
}

/* One fixed physics step for a free ball. fx collects events for sound/visuals: fx(type, strength, ball). */
function stepBall(b, h, colliders, fx) {
  const C = COURT, R = BALL_R, p = b.pos, v = b.vel;
  b.prevY = p.y;
  v.y -= GRAV * h; p.x += v.x * h; p.y += v.y * h; p.z += v.z * h;
  // tiny aerodynamic losses on spin only (flight stays ballistic, so the shot solver is exact)
  b.spin.multiplyScalar(1 - 0.08 * h);

  // floor
  if (p.y < R) {
    p.y = R;
    if (v.y < -0.55) {
      const imp = ballImpulse(b, 0, 1, 0, Court.outdoor ? 0.74 : 0.79, 0.6); fx('floor', imp, b);
      if (!b.touchedFloor) { b.touchedFloor = true; }
    } else {
      if (v.y < 0) v.y = 0; // resting contact: roll, slow down, stop
      const sp = Math.hypot(v.x, v.z);
      if (sp > 0.02) { const dec = Math.min(sp, (0.38 + sp * 0.12) * h); v.x -= (v.x / sp) * dec; v.z -= (v.z / sp) * dec; b.spin.set(v.z / R, b.spin.y * (1 - 2 * h), -v.x / R); }
      else { v.x = 0; v.z = 0; b.spin.set(0, 0, 0); }
      b.touchedFloor = true;
    }
  }
  // rim: closest point on the ring circle, then sphere-vs-tube contact
  const dx = p.x - HOOP.x, dz = p.z - HOOP.z, hd = Math.hypot(dx, dz), reach = R + C.tubeR;
  if (Math.abs(p.y - C.rimY) < reach && hd > C.rimR - reach && hd < C.rimR + reach) {
    const s = hd > 1e-6 ? C.rimR / hd : 0, cx = HOOP.x + (hd > 1e-6 ? dx * s : C.rimR), cz = HOOP.z + dz * s;
    const px = p.x - cx, py = p.y - C.rimY, pz = p.z - cz, d = Math.hypot(px, py, pz);
    if (d < reach && d > 1e-6) {
      const nx = px / d, ny = py / d, nz = pz / d; p.x = cx + nx * reach; p.y = C.rimY + ny * reach; p.z = cz + nz * reach;
      const imp = ballImpulse(b, nx, ny, nz, 0.5, 0.32);
      if (imp > 0.05) { b.touchedRim = true; fx('rim', imp, b); }
    }
  }
  // boxes: backboard, rim bracket, stanchion, rack
  for (let i = 0; i < colliders.length; i++) {
    const c = colliders[i], qx = clamp(p.x, c.min.x, c.max.x), qy = clamp(p.y, c.min.y, c.max.y), qz = clamp(p.z, c.min.z, c.max.z);
    let ex = p.x - qx, ey = p.y - qy, ez = p.z - qz; const d2 = ex * ex + ey * ey + ez * ez;
    if (d2 >= R * R) continue;
    let d = Math.sqrt(d2);
    if (d < 1e-6) { ex = 0; ey = 0; ez = 1; d = 1; }
    ex /= d; ey /= d; ez /= d; p.x = qx + ex * R; p.y = qy + ey * R; p.z = qz + ez * R;
    const imp = ballImpulse(b, ex, ey, ez, c.e, 0.42);
    if (ey > 0.7 && !c.board && !c.rim) { // sitting on top of something: lose speed and roll off the nearest edge instead of perching there
      const k = 1 - 1.5 * h; v.x *= k; v.z *= k; const mx = (c.min.x + c.max.x) / 2, mz = (c.min.z + c.max.z) / 2; v.x += Math.sign(p.x - mx || 1) * 1.6 * h; v.z += Math.sign(p.z - mz || 1) * 1.6 * h;
    }
    if (imp > 0.05) { if (c.board) { b.touchedBoard = true; fx('board', imp, b); } else if (c.rim) { b.touchedRim = true; fx('rim', imp, b); } else fx('thud', imp, b); }
  }
  // keep stray balls retrievable
  const B = Ball.bounds;
  if (p.x < -B.x + R) { p.x = -B.x + R; if (ballImpulse(b, 1, 0, 0, 0.5, 0.3) > 0.6) fx('thud', 0.5, b); }
  if (p.x > B.x - R) { p.x = B.x - R; if (ballImpulse(b, -1, 0, 0, 0.5, 0.3) > 0.6) fx('thud', 0.5, b); }
  if (p.z < B.z0 + R) { p.z = B.z0 + R; if (ballImpulse(b, 0, 0, 1, 0.5, 0.3) > 0.6) fx('thud', 0.5, b); }
  if (p.z > B.z1 - R) { p.z = B.z1 - R; if (ballImpulse(b, 0, 0, -1, 0.5, 0.3) > 0.6) fx('thud', 0.5, b); }
  if (p.y > 10.2) { p.y = 10.2; if (v.y > 0) v.y *= -0.4; }

  // through the hoop? top plane first, then out the bottom of the net
  const hd2 = Math.hypot(p.x - HOOP.x, p.z - HOOP.z);
  if (b.prevY >= C.rimY && p.y < C.rimY && hd2 < C.rimR - 0.004) b.passedTop = true;
  if (b.passedTop) {
    if (p.y < C.rimY && p.y > C.rimY - 0.46 && hd2 < 0.27) { // the net grabs the ball
      const k = 1 - 15 * h; v.x *= k; v.z *= k; v.x -= (p.x - HOOP.x) * 9 * h; v.z -= (p.z - HOOP.z) * 9 * h;
      const term = Court.cfg && Court.cfg.net === 'chain' ? -2.9 : -2.3; if (v.y < term) v.y += (term - v.y) * Math.min(1, 24 * h);
      b.spin.multiplyScalar(1 - 4 * h);
    }
    if (!b.scored && p.y < C.rimY - 0.3 && hd2 < 0.3) { b.scored = true; fx('score', 1, b); }
    else if (p.y > C.rimY + 0.03 || hd2 > 0.34) b.passedTop = false;
  }
}
function ballPairs(balls) {
  for (let i = 0; i < balls.length; i++) for (let j = i + 1; j < balls.length; j++) {
    const a = balls[i], b = balls[j]; if (a.state !== 'free' || b.state !== 'free') continue;
    const dx = b.pos.x - a.pos.x, dy = b.pos.y - a.pos.y, dz = b.pos.z - a.pos.z, d2 = dx * dx + dy * dy + dz * dz, m = 2 * BALL_R;
    if (d2 >= m * m || d2 < 1e-8) continue;
    const d = Math.sqrt(d2), nx = dx / d, ny = dy / d, nz = dz / d, pen = (m - d) / 2;
    a.pos.x -= nx * pen; a.pos.y -= ny * pen; a.pos.z -= nz * pen; b.pos.x += nx * pen; b.pos.y += ny * pen; b.pos.z += nz * pen;
    const rv = (b.vel.x - a.vel.x) * nx + (b.vel.y - a.vel.y) * ny + (b.vel.z - a.vel.z) * nz; if (rv > 0) continue;
    const j2 = (-(1 + 0.75) * rv) / 2; a.vel.x -= nx * j2; a.vel.y -= ny * j2; a.vel.z -= nz * j2; b.vel.x += nx * j2; b.vel.y += ny * j2; b.vel.z += nz * j2;
  }
}

/* Launch velocity that drops the ball through `tgt` when released from p0 at angle `ang` (radians). */
function solveShot(p0, tgt, ang, out) {
  let dx = tgt.x - p0.x, dz = tgt.z - p0.z, d = Math.hypot(dx, dz); const h = tgt.y - p0.y;
  if (d < 0.12) { dx = 0; dz = -0.12; d = 0.12; }
  const th = clamp(Math.max(ang, Math.atan2(h, d) + 0.3), 0.2, 1.42), c = Math.cos(th);
  const sp = Math.sqrt((GRAV * d * d) / (2 * c * c * (d * Math.tan(th) - h)));
  return (out || new V3()).set((dx / d) * sp * c, sp * Math.sin(th), (dz / d) * sp * c);
}
