// Twenty-six-way cables: each is hung as a rope, then skinned with laid-up red wire.
import * as THREE from 'three';
import { jackPos, ZJ } from './machine.js';
import { rbox, tube, cylX, merge, clean, M4, extrude } from './kit.js';
import { rnd } from './tex.js';

const plugShape = (() => { const s = new THREE.Shape(), w = .050, r = .0125; s.absarc(w, 0, r, -Math.PI / 2, Math.PI / 2, false); s.absarc(-w, 0, r, Math.PI / 2, Math.PI * 1.5, false); s.closePath(); return s; })();
const plugGeo = () => merge([extrude(plugShape, .013, .0022, 8).rotateX(Math.PI / 2).translate(0, .004, 0), rbox(.108, .006, .012, .001).translate(0, 0, .014), rbox(.086, .004, .010, .0015).translate(0, .0075, 0)]);
let PG;
function hang(a, b, len, floorZ, n = 22) {
  const p = [], q = []; for (let i = 0; i <= n; i++) { const t = i / n, v = a.clone().lerp(b, t); v.y -= Math.sin(Math.PI * t) * len * .30; v.z -= Math.sin(Math.PI * t) * .02; p.push(v); q.push(v.clone()); }
  const seg = len / n, d = new THREE.Vector3();
  for (let k = 0; k < 90; k++) {
    for (let i = 1; i < n; i++) { const o = p[i].clone(); p[i].x += (p[i].x - q[i].x) * .92; p[i].y += (p[i].y - q[i].y) * .92 - .0016; p[i].z += (p[i].z - q[i].z) * .92; q[i].copy(o); }
    for (let j = 0; j < 14; j++) for (let i = 0; i < n; i++) { d.subVectors(p[i + 1], p[i]); const l = d.length() || 1e-6, f = (l - seg) / l; if (i === 0) p[1].addScaledVector(d, -f); else if (i === n - 1) p[i].addScaledVector(d, f); else { p[i].addScaledVector(d, f / 2); p[i + 1].addScaledVector(d, -f / 2); } }
    for (let i = 1; i < n; i++) { if (p[i].y < .016) { p[i].y = .016; q[i].lerp(p[i], .5); } if (p[i].z > floorZ) p[i].z = floorZ; }
  }
  return p;
}
export class Cables {
  constructor(parent, mats) { this.g = new THREE.Group(); parent.add(this.g); this.mats = mats; this.list = []; PG ||= plugGeo(); this.n = 0; }
  end(id) { const p = jackPos(id); return { plug: new THREE.Vector3(p.x, p.y - .0140, ZJ - .012), k: 1 }; }
  add(c) {
    const layer = this.n++ % 7, A = this.end(c.a), B = this.end(c.b), side = -1, geos = [], dark = [], ends = [];
    for (const E of [A, B]) {
      const off = .050 + rnd() * .030, g1 = E.plug.clone().add(new THREE.Vector3(side * off, -.040 - rnd() * .02, -.030 - layer * .004)); E.gather = g1; ends.push(g1);
      dark.push(clean(PG).applyMatrix4(M4(E.plug.x, E.plug.y, E.plug.z)));
      for (let i = 0; i < 11; i++) { const x = (i - 5) * .0088, s = E.plug.clone().add(new THREE.Vector3(x, -.006, -.008)); geos.push(clean(tube([s, s.clone().add(new THREE.Vector3(side * .004, -.010, -.010)), s.clone().lerp(g1, .55).add(new THREE.Vector3(0, -.006, -.008)), g1.clone().add(new THREE.Vector3((i - 5) * .0011, 0, Math.sin(i * 2.4) * .004)), g1.clone().add(new THREE.Vector3((i - 5) * .0009, -.03, Math.sin(i * 2.4) * .0035))], .0021, 12, 5))); }
    }
    const a = A.gather.clone(), b = B.gather.clone(), len = a.distanceTo(b) * 1.10 + .20 + rnd() * .16 + layer * .012;
    const pts = hang(a, b, len, ZJ - .040 - layer * .010), curve = new THREE.CatmullRomCurve3(pts), L = curve.getLength(), tg = new THREE.TubeGeometry(curve, Math.min(150, Math.ceil(L * 75)), .0083, 10);
    { const u = tg.attributes.uv; for (let i = 0; i < u.count; i++) { const x = u.getX(i), y = u.getY(i); u.setXY(i, y, x * L / .062); } }
    geos.push(clean(tg));
    for (const t of [.028 / L, 1 - .028 / L]) { const c0 = [curve.getPointAt(Math.max(0, t - .016 / L)), curve.getPointAt(t), curve.getPointAt(Math.min(1, t + .016 / L))]; dark.push(clean(tube(c0, .0094, 6, 10))); }
    const mat = this.mats.loom.clone(); mat.color.set(0xb8a6a6); mat.emissive = new THREE.Color(0xff5a18); mat.emissiveIntensity = 0;
    const m = new THREE.Mesh(merge(geos), mat), k = new THREE.Mesh(merge(dark), this.mats.black); for (const o of [m, k]) { o.castShadow = o.receiveShadow = true; this.g.add(o); }
    const it = { ...c, m, k, mat }; this.list.push(it); return it;
  }
  remove(it) { this.g.remove(it.m, it.k); it.m.geometry.dispose(); it.k.geometry.dispose(); it.mat.dispose(); this.list.splice(this.list.indexOf(it), 1); }
  clear() { while (this.list.length) this.remove(this.list[0]); this.n = 0; }
  at(id) { return this.list.find(c => c.a === id || c.b === id); }
  loose(id, hand) {                                  // a cable plugged at one end and held at the other
    this.dropLoose(); const E = this.end(id), g = E.plug.clone().add(new THREE.Vector3(-.05, -.04, -.04)), mid = g.clone().lerp(hand, .5); mid.y = Math.min(g.y, hand.y) - .22;
    const tg = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([E.plug, g, mid, hand]), 40, .0083, 8), u = tg.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getY(i), u.getX(i) * 14);
    this.lm = new THREE.Mesh(tg, this.mats.loom); this.lp = new THREE.Mesh(merge([clean(PG).applyMatrix4(M4(...E.plug.toArray())), clean(PG).applyMatrix4(M4(...hand.toArray()))]), this.mats.black); this.g.add(this.lm, this.lp);
  }
  dropLoose() { if (this.lm) { this.g.remove(this.lm, this.lp); this.lm.geometry.dispose(); this.lp.geometry.dispose(); this.lm = this.lp = null; } }
}
