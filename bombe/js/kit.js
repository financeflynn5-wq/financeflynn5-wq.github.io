// Small modelling kit: metric UVs, a merge-by-material builder and the shared material set.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as T from './tex.js';

export const M4 = (x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) =>
  new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));

export function metricUV(g, scale = 1) {            // planar UVs in metres, projected along the main normal axis
  const p = g.attributes.position, n = g.attributes.normal, u = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    const [a, b] = az >= ax && az >= ay ? [p.getX(i), p.getY(i)] : ax >= ay ? [p.getZ(i), p.getY(i)] : [p.getX(i), p.getZ(i)];
    u[i * 2] = a * scale; u[i * 2 + 1] = b * scale;
  }
  g.setAttribute('uv', new THREE.BufferAttribute(u, 2)); return g;
}
export const box = (w, h, d) => metricUV(new THREE.BoxGeometry(w, h, d));
export const rbox = (w, h, d, r = .002, s = 2) => metricUV(new RoundedBoxGeometry(w, h, d, s, Math.min(r, w / 2.01, h / 2.01, d / 2.01)));
export const cyl = (r0, r1, h, seg = 24, open = false) => new THREE.CylinderGeometry(r0, r1, h, seg, 1, open);
export const cylZ = (r0, r1, h, seg = 24, open = false) => cyl(r0, r1, h, seg, open).rotateX(Math.PI / 2);   // r0 faces +z
export const cylX = (r, h, seg = 16) => cyl(r, r, h, seg).rotateZ(Math.PI / 2);
export const lathe = (pts, seg = 48) => new THREE.LatheGeometry(pts.map(([r, z]) => new THREE.Vector2(r, z)), seg).rotateX(Math.PI / 2);  // profile runs along +z
export const tube = (pts, r, seg = 12, rad = 6) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => p.isVector3 ? p : new THREE.Vector3(...p))), seg, r, rad);
export const extrude = (shape, depth, bevel = 0, curve = 12) => metricUV(new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2, curveSegments: curve }));
export function gearShape(teeth, r, depth, hole = 0) {
  const s = new THREE.Shape(); const n = teeth * 4;
  for (let i = 0; i <= n; i++) { const k = i % 4, a = (i + (k === 1 ? -.15 : k === 2 ? .15 : 0)) / n * Math.PI * 2, q = k === 1 || k === 2 ? r : r - depth; i ? s.lineTo(Math.cos(a) * q, Math.sin(a) * q) : s.moveTo(Math.cos(a) * q, Math.sin(a) * q); }
  if (hole) { const h = new THREE.Path(); h.absarc(0, 0, hole, 0, Math.PI * 2, true); s.holes.push(h); }
  return s;
}
export function ratchetShape(teeth, r, depth) {
  const s = new THREE.Shape();
  for (let i = 0; i < teeth; i++) { const a = i / teeth * Math.PI * 2, b = (i + .85) / teeth * Math.PI * 2; i ? s.lineTo(Math.cos(a) * r, Math.sin(a) * r) : s.moveTo(r, 0); s.lineTo(Math.cos(b) * (r - depth), Math.sin(b) * (r - depth)); }
  s.closePath(); return s;
}
export function screwGeo(r = .0036, h = .0018) {    // cheese-head slotted screw, faces +z
  const a = cylZ(r * .92, r, h, 14).translate(0, 0, h / 2), parts = [a];
  return merge(parts);
}
export function clean(g) { const o = g.index ? g.toNonIndexed() : g.clone(); for (const k of Object.keys(o.attributes)) if (!['position', 'normal', 'uv'].includes(k)) o.deleteAttribute(k); if (!o.attributes.uv) metricUV(o); o.morphAttributes = {}; return o; }
export const merge = list => { const g = mergeGeometries(list.map(clean), false); g.clearGroups?.(); return g; };

export class Builder {
  constructor() { this.b = {}; }
  add(mat, geo, m) { const g = clean(geo); if (m) g.applyMatrix4(m); (this.b[mat] ||= []).push(g); return this; }
  at(mat, geo, ...a) { return this.add(mat, geo, M4(...a)); }
  geos() { return Object.fromEntries(Object.entries(this.b).map(([k, v]) => [k, merge(v)])); }
  build(mats, parent, { cast = true, receive = true } = {}) {
    const out = {}; for (const [k, g] of Object.entries(this.geos())) { const m = new THREE.Mesh(g, mats[k]); m.castShadow = cast && !mats[k].userData.noCast; m.receiveShadow = receive; m.name = k; parent.add(m); out[k] = m; } return out;
  }
  instanced(mats, parent, n, { cast = true } = {}) {
    return Object.entries(this.geos()).map(([k, g]) => { const m = new THREE.InstancedMesh(g, mats[k], n); m.castShadow = cast; m.receiveShadow = true; m.frustumCulled = false; parent.add(m); return m; });
  }
}
export function place(meshes, matrices) { matrices.forEach((m, i) => meshes.forEach(k => k.setMatrixAt(i, m))); meshes.forEach(k => { k.count = matrices.length; k.instanceMatrix.needsUpdate = true; k.computeBoundingSphere(); k.frustumCulled = true; }); }

export function materials(loader) {
  const S = THREE.MeshStandardMaterial, P = THREE.MeshPhysicalMaterial, V = (x, y) => new THREE.Vector2(x, y ?? x);
  const rep = (t, k) => { t.repeat.set(k, k); return t; };
  const set = (o, k) => { for (const t of Object.values(o)) rep(t, k); return o; };
  const cr = set(T.crackle(), 6.5), bk = set(T.bakelite(), 4), st = set(T.brushed(.92), 5), wire = T.strands(), brv = set(T.brushed(.92, 0), 5);
  const m = {
    crackle: new S({ map: cr.map, normalMap: cr.normal, roughnessMap: cr.rough, roughness: 1, metalness: .12, normalScale: V(.62) }),
    satin: new S({ color: 0x191817, roughness: .62, metalness: .2, normalMap: cr.normal, normalScale: V(.16) }),
    frame: new S({ color: 0x0b0b0c, roughness: .48, metalness: .35, normalMap: cr.normal, normalScale: V(.12) }),
    bakelite: new P({ map: bk.map, roughnessMap: bk.rough, normalMap: bk.normal, roughness: 1.15, metalness: 0, normalScale: V(.5), clearcoat: .35, clearcoatRoughness: .22 }),
    redboard: new S({ map: bk.map, color: 0xffffff, roughnessMap: bk.rough, roughness: 1.6, normalMap: bk.normal }),
    steel: new S({ map: st.map, roughnessMap: st.rough, normalMap: st.normal, normalScale: V(.35), metalness: 1, roughness: 1.0, color: 0xc9c5bd }),
    steelV: new S({ map: brv.map, roughnessMap: brv.rough, normalMap: brv.normal, normalScale: V(.35), metalness: 1, roughness: 1.05, color: 0xb5aea3 }),
    shaft: new S({ color: 0xb9b2a6, metalness: 1, roughness: .24, roughnessMap: null }),
    chrome: new S({ color: 0xd9d7d2, metalness: 1, roughness: .17 }),
    alu: new S({ color: 0xc9c9c6, metalness: 1, roughness: .36, normalMap: st.normal, normalScale: V(.2) }),
    tin: new S({ color: 0xb9b19c, metalness: 1, roughness: .34 }),
    brass: new S({ color: 0xd6ae62, metalness: 1, roughness: .27 }),
    brassDull: new S({ color: 0xa88a52, metalness: 1, roughness: .46 }),
    iron: new S({ color: 0x35312d, metalness: .85, roughness: .5, normalMap: cr.normal, normalScale: V(.18) }),
    oily: new S({ color: 0x4d463c, metalness: 1, roughness: .28 }),
    black: new P({ color: 0x0a0a0b, roughness: .32, metalness: 0, clearcoat: .4, clearcoatRoughness: .3 }),
    rubber: new S({ color: 0x0d0d0d, roughness: .86, metalness: 0 }),
    cream: new P({ color: 0xcdb87e, roughness: .38, clearcoat: .3, clearcoatRoughness: .35 }),
    ivory: new S({ color: 0xd9ceb0, roughness: .6 }),
    coil: new S({ color: 0x3f5a42, roughness: .42, metalness: .05 }),
    orange: new S({ color: 0xc46a12, roughness: .45 }), blue: new S({ color: 0x1a3f9c, roughness: .45 }), yellow: new S({ color: 0xc9a318, roughness: .45 }),
    copper: new S({ color: 0xa65a36, metalness: 1, roughness: .35 }),
    red: new S({ color: 0xa8101c, roughness: .55 }),
    loom: new S({ map: wire.map, normalMap: wire.normal, normalScale: V(.9), roughness: .52 }),
    lacing: new S({ color: 0xcfc4a0, roughness: .8 }),
    paper: new S({ color: 0xb8ad90, roughness: .92 }),
    glass: new P({ color: 0xffffff, roughness: .06, metalness: 0, transparent: true, opacity: .10, envMapIntensity: 1.6, depthWrite: false }),
  };
  m.wireTex = wire; m.glass.userData.noCast = true;
  return m;
}
