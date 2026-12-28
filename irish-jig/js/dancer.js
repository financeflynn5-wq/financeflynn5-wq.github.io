// Puts the body together and turns a moment of the dance into a full pose: legs by inverse
// kinematics, arms held straight at the sides, spine tall, curls and skirt simulated on top.
import * as THREE from 'three';
import { clamp, lerp, sstep, rng } from './sdf.js';
import { makeSkeleton, J, weigh, skinned } from './rig.js';
import { buildHead } from './head.js';
import { buildBody } from './body.js';
import { buildHair } from './hair.js';
import { buildSkirt } from './skirt.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), Q = () => new THREE.Quaternion();
const tick = () => new Promise((r) => setTimeout(r, 0));

export async function buildDancer(dance, say = () => {}, q = 1) {
  const rig = makeSkeleton(), group = new THREE.Group(); group.add(rig.root);
  await say('Sculpting the face', 0.1); const head = buildHead({ h: 0.19 / q });
  await say('Cutting the dress', 0.35); const body = buildBody(rig, q);
  await say('Setting the curls', 0.6); const hair = buildHair(rig);
  await say('Hanging the skirt', 0.8); const skirt = buildSkirt();
  for (const k in body) group.add(body[k]);
  // neck bends with the head, the rest of the face rides on it
  const fg = head.face.geometry; fg.setAttribute('cmPos', fg.attributes.position.clone());
  fg.scale(J.cm, J.cm, J.cm); fg.translate(...J.eye);
  { const n = fg.attributes.normal, v = V(); for (let i = 0; i < n.count; i++) { v.fromBufferAttribute(n, i).normalize(); n.setXYZ(i, v.x, v.y, v.z); } }
  weigh(fg, (x, y, z) => { const a = sstep(1.475, 1.565, y + z * 0.5); return [['head', a], ['neck', 1 - a]]; });
  const face = skinned(fg, head.face.material, rig); group.add(face);
  const obc = face.material.onBeforeCompile; face.material.onBeforeCompile = (s) => { obc(s); s.vertexShader = s.vertexShader.replace('attribute float aoBake;', 'attribute float aoBake;attribute vec3 cmPos;').replace('vB=position;', 'vB=cmPos;'); };
  head.group.remove(head.face);
  const headRide = new THREE.Group(); head.group.scale.setScalar(J.cm); head.group.position.set(J.eye[0] - J.head[0], J.eye[1] - J.head[1], J.eye[2] - J.head[2]); headRide.add(head.group); head.group.add(hair.tiara); group.add(headRide);
  group.add(hair.cap, hair.curls, skirt.mesh);

  const B = rig.bone, s = { chestLag: V(), chestVel: V(), last: null, armL: V(), arm: V(), armV: V() };
  const pelvisQ = Q(), pelvisP = V(), chestQ = Q(), headQ = Q(), headP = V(), tmpQ = Q(), e = new THREE.Euler(0, 0, 0, 'YXZ');
  const m = new THREE.Matrix4(), ax = V(), ay = V(), az = V();
  const basis = (y, z, out) => { ay.copy(y).normalize(); ax.crossVectors(ay, z).normalize(); az.crossVectors(ax, ay); m.makeBasis(ax, ay, az); return out.setFromRotationMatrix(m); };
  const STAND = 0.972, R = rng(9), blinks = []; { let t = 1; while (t < 400) { t += 1.6 + R() * 3.4; blinks.push(t); if (R() < 0.15) blinks.push(t + 0.28); } }
  const knees = [V(), V()], hipsW = [V(), V()], ankles = [V(), V()], elbows = [V(), V()], hands = [V(), V()], shoulders = [V(), V()];
  const local = (b, p) => V(...p).sub(V(...b));

  function pose(t, life = t) {
    const P = dance.pose(t), c = P.root, psi = c.psi;
    // look half a beat ahead to know how the hips are being used
    const zL = P.feet[0].ankle, zR = P.feet[1].ankle, cs = Math.cos(psi), sn = Math.sin(psi), fwd = (p) => sn * (p.x - c.x) + cs * (p.z - c.z), up = (p) => p.y - P.h;
    const lead = clamp((fwd(zR) - fwd(zL)) * 0.16, -0.12, 0.12), hike = clamp((up(zL) - up(zR)) * 0.045, -0.05, 0.05), high = clamp(Math.max(up(zL), up(zR)) - 0.75, 0, 0.6);
    const bow = dance.bowT ? sstep(dance.bowT, dance.bowT + 0.9, t) * (1 - sstep(dance.bowT + 2.0, dance.bowT + 3.2, t)) : 0;
    const breath = Math.sin(life * 2.1) * 0.5 + 0.5, work = t > dance.endT ? 2.2 : 1;
    e.set(-0.02 - high * 0.45 + bow * 0.22, psi + lead, hike); pelvisQ.setFromEuler(e);
    pelvisP.set(c.x, STAND + (J.hips[1] - J.hip[1]) + P.h, c.z);
    pelvisP.x -= sn * bow * 0.07; pelvisP.z -= cs * bow * 0.07;
    const put = (n, p, qt) => { B[n].position.copy(p); B[n].quaternion.copy(qt); };
    put('hips', pelvisP, pelvisQ);
    // the back stays straight and still over the working legs
    const spineQ = Q(), spP = local(J.hips, J.spine).applyQuaternion(pelvisQ).add(pelvisP);
    e.set(-0.015 + bow * 0.55 + s.arm.z * 0.05, psi + lead * 0.35, hike * 0.3 + s.arm.x * 0.05); spineQ.setFromEuler(e); put('spine', spP, spineQ);
    const chP = local(J.spine, J.chest).applyQuaternion(spineQ).add(spP);
    e.set(-0.035 - breath * 0.012 * work + bow * 0.85, psi - lead * 0.12, -hike * 0.15); chestQ.setFromEuler(e); put('chest', chP, chestQ); B.chest.scale.set(1 + breath * 0.006 * work, 1, 1 + breath * 0.012 * work);
    const nkP = local(J.chest, J.neck).applyQuaternion(chestQ).add(chP), nkQ = Q(); e.set(0.0 + bow * 0.95, psi - lead * 0.1, 0); nkQ.setFromEuler(e); put('neck', nkP, nkQ);
    // on turns the head spots the audience
    let look = 0; if (t < dance.endT + 90) { let d = ((-psi) % (2 * Math.PI) + 3 * Math.PI) % (2 * Math.PI) - Math.PI; look = clamp(d, -0.62, 0.62) * sstep(2.6, 1.7, Math.abs(d)); }
    headP.copy(local(J.neck, J.head).applyQuaternion(nkQ).add(nkP));
    e.set(-0.02 + s.arm.y * 0.12 + bow * 1.05, psi + look + 0.03 * Math.sin(life * 0.9), 0.025 * Math.sin(life * 1.3 + 1)); headQ.setFromEuler(e); put('head', headP, headQ);
    headRide.position.copy(headP); headRide.quaternion.copy(headQ);
    // eyes
    let bl = 0; const lb = life % 390; for (const b of blinks) if (Math.abs(lb - b) < 0.12) bl = Math.max(bl, 1 - Math.abs(lb - b) / 0.12);
    const sac = Math.floor(life * 0.8), jx = (Math.sin(sac * 12.9) * 43758.5) % 1, jy = (Math.sin(sac * 78.2) * 43758.5) % 1;
    head.set(clamp(sstep(0, 0.7, bl) + bow * 0.5, 0, 1), clamp(-look * 0.0 + jx * 0.10, -0.3, 0.3), jy * 0.04 - 0.02 + bow * 0.2);

    // ---- arms: straight down, fists by the thighs ----
    for (let k = 0; k < 2; k++) {
      const S = k ? 'R' : 'L', d = k ? -1 : 1;
      const sh = local(J.chest, [J.shoulder[0] * d, J.shoulder[1], J.shoulder[2]]).applyQuaternion(chestQ).add(chP);
      const dir = V(d * (0.135 + s.arm.y * 0.02) + s.arm.x * 0.05, -1, -0.045 + s.arm.z * 0.05 + bow * 0.12).normalize(); e.set(bow * 0.45, psi - lead * 0.05, 0); dir.applyEuler(e);
      const f = V(0, 0, 1).applyEuler(e), bind = V(J.armDir[0] * d, J.armDir[1], 0);
      // rotation taking the bind-pose arm line and forward axis to the held ones
      const q0 = Q(), q1 = Q(); basis(bind.clone().negate(), V(0, 0, 1), q0); basis(dir.clone().negate(), f, q1); const qa = q1.clone().multiply(q0.invert());
      const bend = Q().setFromAxisAngle(V(1, 0, 0).applyQuaternion(qa), -0.07), qf = bend.multiply(qa);
      const el = sh.clone().addScaledVector(dir, J.upper), fd = bind.clone().applyQuaternion(qf), wr = el.clone().addScaledVector(fd, J.fore);
      put('upper' + S, sh, qa); put('fore' + S, el, qf);
      const qh = Q().setFromAxisAngle(V(0, 1, 0), 0).premultiply(qf); put('hand' + S, wr, qh);
      shoulders[k].copy(sh); elbows[k].copy(el); hands[k].copy(wr).addScaledVector(fd, 0.085);
    }

    // ---- legs ----
    for (let k = 0; k < 2; k++) {
      const S = k ? 'R' : 'L', d = k ? -1 : 1, F = P.feet[k], hp = local(J.hips, [J.hip[0] * d, J.hip[1], J.hip[2]]).applyQuaternion(pelvisQ).add(pelvisP);
      let an = F.ankle, foot = F.foot, toe = F.toe;
      const max = (J.thigh + J.shin) * 0.997;
      if (F.ground && F.key.mode === 'flat') { // rise further onto the toes rather than let the foot leave the floor
        for (let g = 0; g < 14 && an.distanceTo(hp) > max; g++) { const pl = dance.plant(F.key, d, Math.min(84, F.key.pitch + (g + 1) * 4)); an = pl.ankle; foot = pl.foot; toe = pl.toe; }
      }
      const pole = F.pole.clone().applyAxisAngle(V(0, 1, 0), psi), solve = () => {
        const v = an.clone().sub(hp); let L = v.length(); if (L > max) { v.multiplyScalar(max / L); L = max; an = hp.clone().add(v); }
        if (L < 0.17) { L = 0.17; v.setLength(L); an = hp.clone().add(v); }
        const u = v.clone().divideScalar(L), a = (J.thigh ** 2 - J.shin ** 2 + L * L) / (2 * L), hgt = Math.sqrt(Math.max(0, J.thigh ** 2 - a * a)), pr = pole.clone().addScaledVector(u, -pole.dot(u)).normalize();
        return { kn: hp.clone().addScaledVector(u, a).addScaledVector(pr, hgt), pr };
      };
      let { kn, pr } = solve();
      let footQ = foot, toeQ = toe;
      if (!F.ground) {
        const air = () => { const sd = an.clone().sub(kn).normalize(), kf = pr.clone().addScaledVector(sd, -pr.dot(sd)).normalize(), ph = 1.18; const ff = sd.clone().multiplyScalar(Math.sin(ph)).addScaledVector(kf, Math.cos(ph)), fu = kf.clone().multiplyScalar(Math.sin(ph)).addScaledVector(sd, -Math.cos(ph)); return basis(fu, ff, Q()); };
        const qa = air(); footQ = foot ? foot.clone().slerp(qa, F.w) : qa; toeQ = toe ? toe.clone().slerp(qa.clone().multiply(Q().setFromAxisAngle(V(1, 0, 0), 0.22)), F.w) : qa;
        // never dip below the boards
        let low = 9; for (const p of [[0, -0.066 - 0.0, 0.118], [0, -0.075, 0.185], [0, -0.09, -0.06], [0, -0.09, 0.12]]) low = Math.min(low, V(...p).applyQuaternion(footQ).y + an.y);
        if (low < 0.004) { an = an.clone(); an.y += 0.004 - low; ({ kn, pr } = solve()); }
      }
      const thQ = basis(hp.clone().sub(kn), pr, Q()), shQ = basis(kn.clone().sub(an), pr, Q());
      put('thigh' + S, hp, thQ); put('hipMid' + S, hp, pelvisQ.clone().slerp(thQ, 0.5)); put('shin' + S, kn, shQ); put('kneeMid' + S, kn, thQ.clone().slerp(shQ, 0.5)); put('foot' + S, an, footQ);
      put('toe' + S, V(0, J.ball[1] - J.ankle[1], J.ball[2]).applyQuaternion(footQ).add(an), toeQ);
      const bk = body['buckle' + S]; bk.position.set(-0.002 * d, 0.0838 - 0.09, 0.0425).applyQuaternion(footQ).add(an); bk.quaternion.copy(footQ).multiply(Q().setFromEuler(new THREE.Euler(-1.29, 0, 0)));
      knees[k].copy(kn); hipsW[k].copy(hp); ankles[k].copy(an);
    }
    rig.root.updateMatrixWorld(true); headRide.updateMatrixWorld(true);
    return P;
  }

  const spheres = [[0, 0, 0, 0.088], [0, 0, 0, 0.080], [0, 0, 0, 0.062], [0, 0, 0, 0.062], [0, 0, 0, 0.055]];
  function simulate(dt) {
    // small springs for the held upper body
    if (dt <= 0) return;
    const now = pelvisP.clone();
    if (s.last && s.last.distanceTo(now) < 0.5) {
      const vel = now.clone().sub(s.last).divideScalar(dt), acc = vel.clone().sub(s.vel || vel).divideScalar(dt); s.vel = vel; acc.clampLength(0, 60);
      const psi = -Math.atan2(2 * (pelvisQ.w * pelvisQ.y), 1 - 2 * pelvisQ.y * pelvisQ.y); acc.applyAxisAngle(V(0, 1, 0), psi);
      const n = Math.ceil(dt / 0.008); for (let i = 0; i < n; i++) { const h = dt / n; s.armV.addScaledVector(acc, -h * 0.55).addScaledVector(s.arm, -h * 420).multiplyScalar(Math.exp(-h * 14)); s.arm.addScaledVector(s.armV, h); }
      s.arm.clampLength(0, 1);
    } else s.vel = null;
    s.last = now;
    const cp = B.chest.position, off = (x, y, z, o) => { const v = V(x, y, z).applyQuaternion(chestQ).add(cp); o[0] = v.x; o[1] = v.y; o[2] = v.z; };
    off(0, 0.12, -0.02, spheres[0]); off(0, 0.02, -0.02, spheres[1]); off(0.115, 0.155, -0.018, spheres[2]); off(-0.115, 0.155, -0.018, spheres[3]); off(0, 0.215, -0.02, spheres[4]);
    const n = Math.max(1, Math.ceil(dt / 0.0085)), w = s.vel || V(); s.hp0 = s.hp0 || headP.clone(); s.hq0 = s.hq0 || headQ.clone();
    for (let i = 1; i <= n; i++) hair.step(dt / n, V().lerpVectors(s.hp0, headP, i / n), Q().slerpQuaternions(s.hq0, headQ, i / n), spheres, { x: w.x * 0.45, z: w.z * 0.45 });
    s.hp0.copy(headP); s.hq0.copy(headQ);
    const caps = [];
    for (let k = 0; k < 2; k++) { const a = hipsW[k], b = knees[k], c = ankles[k]; caps.push([a.x, a.y - 0.02, a.z, b.x, b.y, b.z, 0.100, 0.080], [b.x, b.y, b.z, c.x, c.y, c.z, 0.070, 0.050]); }
    const arms = []; for (let k = 0; k < 2; k++) { const a = elbows[k], b = hands[k]; arms.push([a.x, a.y, a.z, b.x, b.y, b.z, 0.040, 0.052]); }
    skirt.step(dt, pelvisP, pelvisQ, caps, arms);
  }
  const reset = () => { s.last = null; s.vel = null; s.arm.set(0, 0, 0); s.armV.set(0, 0, 0); s.hp0 = s.hq0 = null; skirt.reset(); };
  const upload = () => { hair.upload(); skirt.upload(); };
  return { group, pose, simulate, upload, reset, rig, head, hair, skirt, body, headP, pelvisP, knees, ankles, hipsW };
}
