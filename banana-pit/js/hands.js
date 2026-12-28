// Gloved hands, the banana you are holding, peeling and eating.
import * as THREE from 'three/webgpu';
import * as T from 'three/tsl';
import { FLAG } from './sim.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), Q = () => new THREE.Quaternion(), M4 = () => new THREE.Matrix4(), clamp = THREE.MathUtils.clamp, ss = THREE.MathUtils.smoothstep, damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const FING = ['thumb', 'index-finger', 'middle-finger', 'ring-finger', 'pinky-finger'];

class Hand {
  constructor(glb, side, mat, sleeve) {
    this.root = new THREE.Group(); this.root.add(glb.scene); this.side = side; this.bones = {}; this.rest = {};
    glb.scene.traverse(o => { if (o.isSkinnedMesh) { o.material = mat; o.frustumCulled = false; o.castShadow = o.receiveShadow = true; o.layers.enable(1); } if (o.name) this.bones[o.name] = o; }); glb.scene.updateMatrixWorld(true);
    for (const n in this.bones) if (/finger|thumb|wrist/.test(n)) this.rest[n] = M4().compose(this.bones[n].position, this.bones[n].quaternion, V(1, 1, 1));
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(.0305, .043, .34, 32, 1, true).translate(0, .17 + .012, 0), sleeve); const cuff = new THREE.Mesh(new THREE.TorusGeometry(.0300, .0042, 12, 40).rotateX(Math.PI / 2).translate(0, .014, 0), mat); for (const m of [arm, cuff]) { m.position.copy(this.bones.wrist.position); m.castShadow = m.receiveShadow = true; m.layers.enable(1); this.root.add(m); }
  }
  pose(c) { // c: per finger [base, middle, end] flex in radians; thumb first
    FING.forEach((f, i) => { const names = i ? ['metacarpal', 'phalanx-proximal', 'phalanx-intermediate', 'phalanx-distal', 'tip'] : ['metacarpal', 'phalanx-proximal', 'phalanx-distal', 'tip']; const a = c[i]; let W = this.rest[`${f}-metacarpal`].clone(), R = W.clone(); if (!i) W.multiply(M4().makeRotationFromEuler(new THREE.Euler(a[2] || 0, a[3] || 0, 0))); this.set(`${f}-metacarpal`, W);
      for (let k = 1; k < names.length; k++) { const r = this.rest[`${f}-${names[k]}`]; W = W.clone().multiply(R.clone().invert().multiply(r)); if (k < names.length - 1) W.multiply(M4().makeRotationFromEuler(new THREE.Euler(-(a[k - 1] || 0), k === 1 && i ? (a[3] || 0) : 0, 0))); this.set(`${f}-${names[k]}`, W); R = r; } });
  }
  set(n, m) { const b = this.bones[n]; m.decompose(b.position, b.quaternion, b.scale); }
  tip(n) { return this.bones[n].position; }
}

export class Hands {
  constructor(scene, camera, sim, gl, gr, geo, meta) {
    this.sim = sim; this.cam = camera; this.geo = geo; this.meta = meta; this.held = null; this.t = 0; this.events = [];
    const mat = new THREE.MeshPhysicalNodeMaterial({ color: 0x1f5f9e, roughness: .46, clearcoat: .25, clearcoatRoughness: .5 }); const p = T.positionGeometry.mul(420); mat.bumpNode = null; const n = T.mx_noise_float(p).mul(.35).add(T.mx_noise_float(p.mul(.31)).mul(.9)); mat.normalNode = T.bumpMap(n, .22); mat.roughnessNode = T.float(.44).add(n.mul(.05));
    const sleeve = new THREE.MeshPhysicalNodeMaterial({ color: 0x232b3b, roughness: .92, sheen: .35, sheenColor: new THREE.Color(0x5a6a88), side: THREE.DoubleSide });
    this.L = new Hand(gl, 'left', mat, sleeve); this.R = new Hand(gr, 'right', mat, sleeve); this.grp = new THREE.Group(); this.grp.add(this.L.root, this.R.root); scene.add(this.grp); this.grp.visible = false; this.L.root.visible = this.R.root.visible = false; this.mouth = 0; this.show = 0; this.rShow = 0; this.sway = V();
  }
  async grab(id) { if (this.held || this.busy) return; this.busy = true; const b = await this.sim.read(id); this.busy = false; if (!(b.flags & FLAG.LIVE) || b.flags & FLAG.HELD) return;
    const peel = [0, 1, 2, 3].map(k => (b.peel >>> (k * 8) & 255) / 255); this.held = { id, s: b.s, va: b.flags & 3, bite: b.flags >>> 16 & 15, peel, k: Math.max(0, peel.findIndex(v => v < .985)), slot: b.slot, p0: V(...b.p), q0: new THREE.Quaternion(...b.q), age: 0, roll: 0 }; if (peel.every(v => v >= .985)) this.held.k = 4; this.held.roll = this.rollFor(Math.min(3, this.held.k)); this.events.push(['grab', 1]); this.show = 0; }
  get flags() { const h = this.held; return h.va | FLAG.LIVE | (h.bite << 16); }
  release(speed) { const h = this.held; if (!h) return; const d = this.cam.getWorldDirection(V()); const v = d.multiplyScalar(speed); if (speed) v.y += .8; const sp = speed ? V(Math.random() - .5, Math.random() - .5, Math.random() - .5).multiplyScalar(14) : V(); this.sim.write(h.id, h.pos, h.s, h.q, v, sp, this.flags); this.held = null; this.events.push([speed ? 'throw' : 'grab', .7]); }
  rollFor(k) { const c = this.meta[this.held.va].cuts; const a = k < 3 ? (c[k] + c[k + 1]) / 2 : (c[3] + c[0] + 1) / 2; return a * Math.PI * 2; }
  peel(amount) { const h = this.held; if (!h || h.k > 3 || h.age < .45) return false; const was = h.peel[h.k]; h.peel[h.k] = Math.min(1, was + amount); if (was < .02 && h.peel[h.k] >= .02) this.events.push(['snap', h.k ? .5 : 1]); this.peeling = .15; if (h.peel[h.k] >= 1) { h.k++; this.events.push(['tear', 1]); } return true; }
  bite() { const h = this.held; if (!h || this.mouthT > 0) return; if (h.peel.filter(v => v > .4).length < 2) { this.events.push(['need', 1]); return; } if (h.bite >= 7) return; this.mouthT = .55; }
  // position on the peel strip, mirrors the vertex shader closely enough to put a hand on it
  strip(k, p) { const h = this.held, g = this.geo, va = h.va, U0 = .165, uf = U0 + (.935 - U0) * p; const c = this.meta[va].cuts, tc = k < 3 ? (c[k] + c[k + 1]) / 2 : (c[3] + c[0] + 1) / 2; const at = (u, n) => { const i = clamp(Math.round(u * 127), 0, 127), j = Math.round(tc * 64) & 63, o = (va * 16384 + (n ? 8192 : 0) + i * 64 + j) * 4; return V(g[o], g[o + 1], g[o + 2]); };
    const f = at(uf), t0 = at(uf - .03).sub(f).normalize(), nr = at(uf, 1), n0 = nr.addScaledVector(t0, -nr.dot(t0)).normalize(); const s = (uf - U0) * .265 * .92, open = ss(p, 0, .12), gl = V(0, -1, 0).applyQuaternion(h.q.clone().invert()); const lam = .021 + .006 * Math.sin(h.id * 1.7 + k * 2.1), ph = (2.25 + .3 * Math.sin(h.id * .9 + k * 3.7)) * open; const pos = f.clone(); let d = t0.clone(); for (let j = 0; j < 10; j++) { const sj = (j + .5) / 10 * s, a = ph * (1 - Math.exp(-sj / lam)); d = t0.clone().multiplyScalar(Math.cos(a)).addScaledVector(n0, Math.sin(a)); d.addScaledVector(gl, 1.5 * ss(sj, .012, .085) * clamp(gl.dot(n0) + .5, 0, 1) * open).normalize(); pos.addScaledVector(d, s / 10); } return { pos: pos.multiplyScalar(h.s), dir: d, n: n0 }; }
  swim(dt, pl) { // breaststroke while you are in deep and moving, with hands that shove bananas aside
    const c = this.cam, on = !this.held && pl.swim > .5 && pl.moving > .4; this.sw = damp(this.sw || 0, on ? 1 : 0, 7, dt); pl.arms = null; if (this.held || this.sw < .03) return false;
    this.ph = ((this.ph || 0) + dt * (.42 + .22 * pl.moving)) % 1; const t = this.ph, kf = [[0, .07, -.17, -.40, 0], [.16, .06, -.15, -.54, .1], [.46, .36, -.20, -.36, .9], [.66, .24, -.27, -.17, .5], [.84, .09, -.24, -.22, .1], [1, .07, -.17, -.40, 0]]; let i = 0; while (kf[i + 1][0] < t) i++; const a = kf[i], b = kf[i + 1], e = ss(t, a[0], b[0]), m = a.map((v, k) => v + (b[k] - v) * e);
    this.grp.visible = true; const cq = c.quaternion, o = [];
    for (const [H, s] of [[this.L, -1], [this.R, 1]]) { const w = V(s * m[1], m[2] - .45 * (1 - this.sw), m[3] + .15 * (1 - this.sw)), y = V(s * .19, -.34, .12).sub(w).normalize(), out = V(-s * m[4], -1, m[4] * .55).normalize(); // out: where the palm faces
      const pn = out.addScaledVector(y, -out.dot(y)).normalize(), x = pn.multiplyScalar(-s), z = x.clone().cross(y); H.root.visible = true; H.pose([[.1, .15, .1, .05], [.16, .2, .12], [.18, .22, .14], [.2, .24, .14], [.24, .26, .16]]); const rq = Q().setFromRotationMatrix(M4().makeBasis(x, y, z)); H.root.quaternion.copy(cq).multiply(rq);
      const W = w.applyQuaternion(cq).add(c.position); H.root.position.copy(W).sub(H.bones.wrist.position.clone().applyQuaternion(H.root.quaternion)); const f = W.clone().addScaledVector(y.applyQuaternion(cq), -.10), v = f.clone().sub(H.was || f).divideScalar(Math.max(dt, .004)).clampLength(0, 3.5); H.was = f; o.push({ a: f.toArray(), b: W.toArray(), r: .058, v: v.toArray() }); }
    pl.arms = this.sw > .6 ? o : null; return true;
  }
  update(dt, vel, pl) {
    const h = this.held, c = this.cam; this.t += dt; this.peeling = Math.max(0, (this.peeling || 0) - dt); this.grp.visible = !!h; if (this.swim(dt, pl) || !h) return; h.age += dt; const big = h.s;
    if (this.mouthT > 0) { const a = this.mouthT; this.mouthT -= dt; if (a > .25 && this.mouthT <= .25) { h.bite++; this.events.push(['bite', 1]); } } this.mouth = damp(this.mouth, this.mouthT > .18 ? 1 : 0, 13, dt);
    h.roll = (() => { let t = this.rollFor(Math.min(3, h.k)), d = ((t - h.roll + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI; return h.roll + d * (1 - Math.exp(-7 * dt)); })();
    this.sway.lerp(V(-vel.x * .006, -vel.y * .008, 0), 1 - Math.exp(-8 * dt)); const far = .19 + .145 * big;
    // banana upright in the left hand, the strip being peeled turned to the right and towards you
    const face = -.55, up = V(.10, 1, .16).normalize(); const tgtP = V(.01 + this.sway.x, -.030 - .024 * big + this.sway.y + Math.sin(this.t * 1.6) * .0015, -far).lerp(V(.0, -.115 * big - .02, -.17 - .03 * big), this.mouth); const zAxis = up.clone().negate().lerp(V(0, -.75, -.66).normalize(), this.mouth).normalize();
    // local +z of the banana runs from stem to tip; angle theta=0 is its local side normal
    const a = face - 0; const e0 = V(Math.cos(a), 0, -Math.sin(a)); const x0 = e0.addScaledVector(zAxis, -e0.dot(zAxis)).normalize(), y0 = zAxis.clone().cross(x0); // frame (x0,y0,z)
    const rr = h.roll; const bx = x0.clone().multiplyScalar(Math.cos(rr)).addScaledVector(y0, -Math.sin(rr)), by = zAxis.clone().cross(bx); const qb = Q().setFromRotationMatrix(M4().makeBasis(bx, by, zAxis)); const cq = c.quaternion, wP = tgtP.clone().applyQuaternion(cq).add(c.position), wQ = cq.clone().multiply(qb); const e = ss(h.age, 0, .42); h.pos = h.p0.clone().lerp(wP, e); h.q = h.q0.clone().slerp(wQ, e); this.show = ss(h.age, .12, .42);
    this.sim.write(h.id, h.pos, h.s, h.q, null, null, this.flags | FLAG.HELD); const pk = h.peel.map(v => Math.round(v * 255)); this.sim.writePeel(h.id, pk[0] | pk[1] << 8 | pk[2] << 16 | pk[3] << 24);
    // left hand closes around the lower half
    const R = .021 * big, open = clamp((big - 1) * .5, -.35, .8), cu = 1.02 - open * .45; this.L.root.visible = this.show > .02; this.L.pose([[.35, .35, .1, .35], [cu * .95, cu * 1.05, cu * .55], [cu, cu * 1.08, cu * .55], [cu * 1.02, cu * 1.1, cu * .55], [cu * .80, cu * .95, cu * .5]]);
    const hx = V(1, 0, .15).normalize(), hz = zAxis.clone(), hy = hz.clone().cross(hx).normalize(); hx.copy(hy).cross(hz); const lq = Q().setFromRotationMatrix(M4().makeBasis(hx, hy, hz)); const grip = tgtP.clone().addScaledVector(zAxis, .040 * big); const off = V(.006 + R, -.022, .008).applyQuaternion(lq); this.L.root.quaternion.copy(cq).multiply(lq); this.L.root.position.copy(grip.sub(off).add(V(0, -.14 * (1 - this.show), .05 * (1 - this.show)))).applyQuaternion(cq).add(c.position);
    // right hand pinches the strip
    const busy = h.k < 4 && (this.peeling > 0) ? 1 : 0; this.rShow = damp(this.rShow, busy, 10, dt); this.R.root.visible = this.rShow > .03; if (this.R.root.visible) {
      const k = Math.min(3, h.k), s = this.strip(k, Math.max(h.peel[k], .02)); const wp = s.pos.clone().applyQuaternion(h.q).add(h.pos); this.R.pose([[.25, .35, .25, -.1], [.75, .75, .35], [.95, .95, .5], [1.1, 1.0, .55], [1.2, 1.0, .55]]); const fz = V(-.1, -.6, -.8).normalize(), fy0 = V(.75, -.55, -.05).normalize(), fx = fy0.clone().cross(fz).normalize(), fy = fz.clone().cross(fx); const rq = Q().setFromRotationMatrix(M4().makeBasis(fx, fy, fz)); this.R.root.quaternion.copy(cq).multiply(rq); const pin = this.R.tip('index-finger-tip').clone().lerp(this.R.tip('thumb-tip'), .5).applyQuaternion(this.R.root.quaternion); this.R.root.position.copy(wp).sub(pin).add(V(.12, -.14, .05).multiplyScalar(1 - this.rShow).applyQuaternion(cq)); }
  }
}
