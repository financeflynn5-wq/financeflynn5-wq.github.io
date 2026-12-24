// Inverse kinematics and gaits. Rest poses have identity rotations, so a bone's
// rest direction is just its child's offset.
import * as THREE from 'three';
import { clamp, lerp, damp, dampAngle, smooth } from './core.js';
import * as T from './terrain.js';
const V3 = THREE.Vector3, Q = THREE.Quaternion;
const a = new V3(), b = new V3(), c = new V3(), d = new V3(), e = new V3(), f = new V3(), q = new Q(), q2 = new Q(), q3 = new Q(), m = new THREE.Matrix4();
/** two-bone reach. A,B bones; endOff: end point in B's space; target & pole in world space; returns reach 0..1 */
export function ik2(A, B, endOff, target, pole) {
  A.parent.updateWorldMatrix(true, false); const pw = A.parent.matrixWorld; a.copy(A.position).applyMatrix4(pw); pw.decompose(d, q, e); const s = e.x, L1 = B.position.length() * s, L2 = endOff.length() * s; b.copy(target).sub(a); let D = b.length(); const mx = (L1 + L2) * .999; const over = D / mx; if (D > mx) D = mx; D = Math.max(D, Math.abs(L1 - L2) * 1.02 + 1e-4); b.normalize();
  const x = (L1 * L1 - L2 * L2 + D * D) / (2 * D), h = Math.sqrt(Math.max(0, L1 * L1 - x * x)); c.copy(pole).addScaledVector(b, -pole.dot(b)).normalize(); const kn = d.copy(a).addScaledVector(b, x).addScaledVector(c, h), end = e.copy(a).addScaledVector(b, D);
  // upper: rest dir -> knee dir, expressed in the parent's frame
  const inv = q2.copy(q).invert(); f.copy(kn).sub(a).normalize().applyQuaternion(inv); A.quaternion.setFromUnitVectors(c.copy(B.position).normalize(), f); q.multiply(A.quaternion); inv.copy(q).invert(); f.copy(end).sub(kn).normalize().applyQuaternion(inv); B.quaternion.setFromUnitVectors(c.copy(endOff).normalize(), f); return over;
}
/** set a bone's world orientation */
export function setWorldQ(bone, wq) { bone.parent.updateWorldMatrix(true, false); bone.parent.matrixWorld.decompose(a, q, e); bone.quaternion.copy(q.invert()).multiply(wq); }

/**
 * Many-legged walker. legs: [{A,B,C (foot bone), phase, pole:+1 knee forward / -1 back}]. Feet stay planted while the body moves over them.
 */
export class Walker {
  constructor(rig, legs, o) { this.r = rig; this.o = o; this.legs = legs.map((l) => { const A = rig.bones[l.A], B = rig.bones[l.B], C = rig.bones[l.C]; return { ...l, A, B, C, home: rig.rest[l.C].clone(), plant: new V3(), from: new V3(), to: new V3(), pos: new V3(), t: 1, sw: false }; }); this.ph = Math.random(); this.pos = new V3(); this.yaw = 0; this.v = 0; this.bob = 0; this.pit = 0; this.rol = 0; this.first = true; this.onStep = null; }
  update(dt) { // caller sets pos (ground), yaw, v (m/s), turn
    const o = this.o, S = o.scale || 1, g = this.r.root, sp = Math.abs(this.v); const run = smooth(o.walk, o.run, sp); const stride = lerp(o.stride[0], o.stride[1], run) * S, duty = lerp(.70, .46, run); const cad = sp / stride + Math.min(.6, Math.abs(this.turn || 0) * .5) * (sp < .3 ? 1 : 0); this.ph = (this.ph + cad * dt) % 1; const mov = sp > .05 || Math.abs(this.turn || 0) > .15;
    const sn = Math.sin(this.yaw), cs = Math.cos(this.yaw); const W = (l, x, z, out) => { out.set(this.pos.x + (x * cs + z * sn) * S, 0, this.pos.z + (-x * sn + z * cs) * S); out.y = T.height(out.x, out.z); return out; };
    let hF = 0, hB = 0, hL = 0, hR = 0, nF = 0, nB = 0, nL = 0, nR = 0, low = 1e9, avg = 0;
    for (const l of this.legs) { const p = (this.ph + l.phase) % 1; W(l, l.home.x, l.home.z, a); if (this.first || l.plant.distanceTo(a) > stride * 2.2) { l.plant.copy(a); l.pos.copy(a); l.sw = false; }
      const want = mov && p > duty; if (want && !l.sw) { l.sw = true; l.from.copy(l.plant); } if (l.sw) { const t = want ? (p - duty) / (1 - duty) : 1; const lead = stride * duty * .5 / S; W(l, l.home.x * (1 + 0), l.home.z + lead * Math.sign(this.v || 1) * Math.min(1, sp), l.to); const k = t * t * (3 - 2 * t); l.pos.lerpVectors(l.from, l.to, k); const mh = Math.max(l.from.y, l.to.y); l.pos.y = lerp(l.from.y, l.to.y, k) + Math.sin(t * Math.PI) * (o.lift[0] + (o.lift[1] - o.lift[0]) * run) * S + (mh - lerp(l.from.y, l.to.y, k)) * Math.sin(t * Math.PI); l.t = t; if (!want) { l.sw = false; l.plant.copy(l.to); l.pos.copy(l.to); this.onStep && this.onStep(l, sp); } } else { l.pos.copy(l.plant); l.t = 0; }
      const y = l.sw ? lerp(l.from.y, l.to.y, .5) : l.plant.y; avg += y; low = Math.min(low, y); if (l.home.z > 0) { hF += y; nF++; } else { hB += y; nB++; } if (l.home.x > 0) { hL += y; nL++; } else { hR += y; nR++; } }
    const n = this.legs.length; avg /= n; const f1 = this.first; this.first = false; const by = lerp(avg, low, .55) + (o.bob || 0) * S * Math.sin(this.ph * Math.PI * 4) * Math.min(1, sp) * (.4 + run) - (this.crouch || 0) * S; this.y = f1 ? by : damp(this.y, by, 9, dt); const pit = Math.atan2(hB / nB - hF / nF, o.len * S) * .8, rol = Math.atan2(hL / nL - hR / nR, o.wid * S) * .35; this.pit = f1 ? pit : damp(this.pit, pit, 5, dt); this.rol = f1 ? rol : damp(this.rol, rol, 5, dt);
    g.position.set(this.pos.x, this.y, this.pos.z); g.rotation.set(0, 0, 0); g.quaternion.setFromEuler(new THREE.Euler(this.pit + (this.lean || 0), this.yaw, this.rol + Math.sin(this.ph * Math.PI * 2) * .02 * Math.min(1, sp), 'YXZ')); g.scale.setScalar(S); g.updateMatrixWorld(true);
  }
  /** call after the spine has been posed */
  solve() { const S = this.o.scale || 1, sn = Math.sin(this.yaw), cs = Math.cos(this.yaw); for (const l of this.legs) { const lift = l.home.y * S; const heel = l.sw ? Math.sin(l.t * Math.PI) : 0; const ank = d.set(l.pos.x, l.pos.y + lift * (1 - heel * .12), l.pos.z).addScaledVector(c.set(sn, 0, cs), (l.off || 0) * S - heel * lift * .35); const T_ = _t.copy(ank); _p.set(sn * l.pole, .12, cs * l.pole).normalize(); _o.copy(l.C.position); ik2(l.A, l.B, _o, T_, _p); _e.set(this.pit * .5 + heel * .75, this.yaw, 0, 'YXZ'); setWorldQ(l.C, _q.setFromEuler(_e)); } }
}
const _t = new V3(), _p = new V3(), _o = new V3(), _q = new Q(), _e = new THREE.Euler();
