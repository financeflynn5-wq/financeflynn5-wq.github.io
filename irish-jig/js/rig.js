// Skeleton: flat list of bones posed directly in world space, plus the bind-pose joint positions.
import * as THREE from 'three';
import { sstep, clamp } from './sdf.js';

const A = 0.384; // bind-pose arm abduction in radians
export const J = {
  hips: [0, 0.98, 0], spine: [0, 1.09, 0], chest: [0, 1.22, 0], neck: [0, 1.465, -0.016], head: [0, 1.555, -0.012], eye: [0, 1.632, 0.012], cm: 0.0112,
  shoulder: [0.153, 1.396, -0.014], armDir: [Math.sin(A), -Math.cos(A), 0], upper: 0.275, fore: 0.245,
  hip: [0.09, 0.95, 0], knee: [0.09, 0.50, 0], ankle: [0.09, 0.09, 0], ball: [0.09, 0.024, 0.118],
  thigh: 0.45, shin: 0.41, A,
};
const along = (s) => [J.shoulder[0] + J.armDir[0] * s, J.shoulder[1] + J.armDir[1] * s, J.shoulder[2]];
J.elbow = along(J.upper); J.wrist = along(J.upper + J.fore);

export const BONES = ['hips', 'spine', 'chest', 'neck', 'head'];
for (const s of ['L', 'R']) for (const b of ['upper', 'fore', 'hand', 'hipMid', 'thigh', 'kneeMid', 'shin', 'foot', 'toe']) BONES.push(b + s);
export const BI = Object.fromEntries(BONES.map((b, i) => [b, i]));

export function makeSkeleton() {
  const at = { hips: J.hips, spine: J.spine, chest: J.chest, neck: J.neck, head: J.head };
  for (const [s, q] of [['L', 1], ['R', -1]]) {
    const m = (p) => [p[0] * q, p[1], p[2]];
    Object.assign(at, { ['upper' + s]: m(J.shoulder), ['fore' + s]: m(J.elbow), ['hand' + s]: m(J.wrist), ['hipMid' + s]: m(J.hip), ['thigh' + s]: m(J.hip), ['kneeMid' + s]: m(J.knee), ['shin' + s]: m(J.knee), ['foot' + s]: m(J.ankle), ['toe' + s]: m(J.ball) });
  }
  const bones = BONES.map((n) => { const b = new THREE.Bone(); b.name = n; b.position.fromArray(at[n]); b.updateMatrixWorld(true); return b; });
  const skel = new THREE.Skeleton(bones);
  const root = new THREE.Group(); bones.forEach((b) => root.add(b));
  return { skel, root, bone: Object.fromEntries(bones.map((b) => [b.name, b])), bind: at };
}

// Attach up to four weights per vertex; fn(x,y,z) returns [[boneName, weight], ...]
export function weigh(geo, fn) {
  const p = geo.attributes.position, n = p.count, si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const w = fn(p.getX(i), p.getY(i), p.getZ(i)).filter((e) => e[1] > 0.001).sort((a, b) => b[1] - a[1]).slice(0, 4);
    const t = w.reduce((a, e) => a + e[1], 0) || 1;
    w.forEach((e, k) => { si[i * 4 + k] = BI[e[0]]; sw[i * 4 + k] = e[1] / t; });
  }
  geo.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); geo.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
  return geo;
}

export function skinned(geo, mat, rig) {
  const m = new THREE.SkinnedMesh(geo, mat); m.bind(rig.skel, new THREE.Matrix4());
  m.castShadow = m.receiveShadow = true; m.frustumCulled = false; return m;
}

export function mirrorX(geo) {
  const g = geo.clone(), p = g.attributes.position, n = g.attributes.normal, ix = g.index.array;
  for (let i = 0; i < p.count; i++) { p.setX(i, -p.getX(i)); n.setX(i, -n.getX(i)); }
  for (let i = 0; i < ix.length; i += 3) { const t = ix[i]; ix[i] = ix[i + 1]; ix[i + 1] = t; }
  return g;
}

// weight helpers
export const torsoW = (y) => {
  const a = sstep(1.02, 1.12, y), b = sstep(1.14, 1.27, y), c = sstep(1.44, 1.50, y);
  return [['hips', 1 - a], ['spine', a * (1 - b)], ['chest', b * (1 - c)], ['neck', c]];
};
// a joint split over 3 bones (upper, half-rotated middle, lower) keeps volume in deep bends
export const jointW = (t, w) => { const u = clamp(t / w, -1, 1); return [sstep(-0.15, -1, u), 1 - Math.abs(sstep(-1, -0.15, u) + sstep(0.15, 1, u) - 1), sstep(0.15, 1, u)]; };
