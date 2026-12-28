// Everything rigid: the tool in the hand, then the parts that move into the
// body, then the structures the body becomes. Every piece is built from small
// solids that assemble in order, so nothing pops into place.
import * as THREE from 'three';
import { NOISE } from './body.js';
import { add, sub, mul, mad, dot, cross, len, norm, mix3, mix, clamp, smooth, rad, perp, rotAxis } from './vec.js';

const X = [1, 0, 0], Y = [0, 1, 0], TAU = Math.PI * 2;
// finishes: colour, metalness, roughness, light
const FIN = {
  steel: [0x9aa2a8, 1, 0.32, 0], dark: [0x1b1f23, 0.7, 0.42, 0], shell: [0xe6e4dd, 0.05, 0.36, 0], gold: [0xd9a441, 1, 0.28, 0], rubber: [0x141618, 0, 0.8, 0], glow: [0xffffff, 0, 0.5, 1], wood: [0x6a4a2c, 0, 0.8, 0], bark: [0x4a3422, 0, 0.9, 0],
  hide: [0x5a3a22, 0, 0.85, 0], glass: [0x0a0e12, 0.2, 0.06, 0], copper: [0xb8693a, 1, 0.35, 0], moss: [0x3e5e22, 0, 0.9, 0], leaf: [0x5c8a34, 0, 0.8, 0], leaf2: [0x86a848, 0, 0.8, 0], water: [0x2a6a7a, 0.1, 0.08, 0], soil: [0x4a3624, 0, 0.95, 0], cell: [0x0d1c3e, 0.55, 0.22, 0.02],
};
class Build {
  constructor() { this.p = []; this.n = []; this.c = []; this.f = []; this.v = []; this.o = []; }
  // add a solid with finish f, assembled at moment ord (0..1) out of point piv
  put(g, f, ord = 0, piv = null, m = null) {
    g = g.index ? g.toNonIndexed() : g; if (m) g.applyMatrix4(m); g.computeBoundingBox(); const q = piv || g.boundingBox.getCenter(new THREE.Vector3()).toArray(), P = g.attributes.position, N = g.attributes.normal, F = FIN[f], c = new THREE.Color(F[0]);
    for (let i = 0; i < P.count; i++) { this.p.push(P.getX(i), P.getY(i), P.getZ(i)); this.n.push(N.getX(i), N.getY(i), N.getZ(i)); this.c.push(c.r, c.g, c.b); this.f.push(F[1], F[2], F[3]); this.v.push(q[0], q[1], q[2]); this.o.push(ord); }
    return this;
  }
  box(w, h, d, x, y, z, f, ord, piv, rot, bev = 0.12) { const g = chamfer(w, h, d, Math.min(w, h, d) * bev); return this.put(g, f, ord, piv, mat4([x, y, z], rot)); }
  cyl(r0, r1, h, x, y, z, f, ord, piv, rot, s = 20) { return this.put(new THREE.CylinderGeometry(r1, r0, h, s), f, ord, piv, mat4([x, y, z], rot)); }
  tor(R, r, x, y, z, f, ord, piv, rot, arc = TAU, s = 48) { return this.put(new THREE.TorusGeometry(R, r, 10, s, arc), f, ord, piv, mat4([x, y, z], rot)); }
  lathe(pts, f, ord, piv, m, s = 40) { return this.put(new THREE.LatheGeometry(pts.map(q => new THREE.Vector2(...q)), s), f, ord, piv, m); }
  geo() {
    const g = new THREE.InstancedBufferGeometry(), S = (n, a, k) => g.setAttribute(n, new THREE.Float32BufferAttribute(a, k)); S('position', this.p, 3); S('normal', this.n, 3); S('color', this.c, 3); S('aFin', this.f, 3); S('aPiv', this.v, 3); S('aOrd', this.o, 1);
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4); return g;
  }
}
const mat4 = (p, r = [0, 0, 0]) => new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...(r || [0, 0, 0]))).setPosition(...p);
function chamfer(w, h, d, b) { // a box with cut edges, so edges catch light
  const s = new THREE.Shape(), x = w / 2 - b, y = h / 2 - b; s.moveTo(-x, -y); s.lineTo(x, -y); s.lineTo(x, y); s.lineTo(-x, y); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: Math.max(d - 2 * b, 1e-4), bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 1, steps: 1 }); g.translate(0, 0, -(d - 2 * b) / 2); g.deleteAttribute('uv'); return g;
}

const GU = { uTime: { value: 0 }, uGlowC: { value: new THREE.Color(0x50c8ff) }, uShell: { value: new THREE.Color(0xe6e4dd) }, uMorph: { value: 0 } };
const VS_HEAD = /* glsl */`attribute vec3 aFin,aPiv; attribute float aOrd; attribute vec4 iA,iX,iY,iZ; varying vec3 vFin,vL; varying float vG;
vec3 fit3(vec3 p, out float s){ float g=iA.x; s=smoothstep(aOrd*.8,aOrd*.8+.2,g); vec3 q=aPiv+(p-aPiv)*s; return iX.w*vec3(1.,0.,0.)+iY.w*vec3(0.,1.,0.)+iZ.w*vec3(0.,0.,1.)+q.x*iX.xyz+q.y*iY.xyz+q.z*iZ.xyz; }`;
export class Part {
  constructor(scene, b, count, o = {}) {
    const g = b.geo(); this.n = count; this.g = g; this.D = {};
    for (const k of ['iA', 'iX', 'iY', 'iZ']) { const a = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, a); this.D[k] = a; } g.instanceCount = count;
    const hook = (s, depth) => {
      Object.assign(s.uniforms, GU);
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${VS_HEAD}`).replace('#include <begin_vertex>', 'float gs; vec3 transformed=fit3(position,gs); if(gs<.002) transformed=vec3(0.,-90.,0.); vFin=aFin; vL=position; vG=iA.y;');
      if (!depth) s.vertexShader = s.vertexShader.replace('#include <beginnormal_vertex>', 'vec3 objectNormal=normal.x*normalize(iX.xyz)+normal.y*normalize(iY.xyz)+normal.z*normalize(iZ.xyz);');
      if (!depth) s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${NOISE}\nvarying vec3 vFin,vL; varying float vG; uniform float uTime; uniform vec3 uGlowC,uShell;`)
        .replace('#include <color_fragment>', `#include <color_fragment>\n { float n=fbm(vL*${(o.nz || 9).toFixed(1)}), n2=vn(vL*${((o.nz || 9) * 7).toFixed(1)}); ${o.col || 'diffuseColor.rgb*=.78+.34*n+.12*n2;'} }`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=clamp(vFin.y+(vn(vL*23.)-.5)*.14,.04,1.);').replace('#include <metalnessmap_fragment>', 'float metalnessFactor=vFin.x;')
        .replace('#include <opaque_fragment>', `outgoingLight=mix(outgoingLight,uGlowC*(.6+vG*3.4),step(.5,vFin.z));${o.post || ''}\n#include <opaque_fragment>\n if(!(dot(gl_FragColor.rgb,vec3(1.))<200.)) gl_FragColor.rgb=vec3(.02);`);
    };
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, side: o.side ?? THREE.DoubleSide, flatShading: !!o.flat, transparent: !!o.tr, depthWrite: !o.tr, envMapIntensity: 1.15 }); m.onBeforeCompile = s => hook(s, false); m.customProgramCacheKey = () => 'gear-' + (o.key || '') + !!o.flat;
    const d = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide }); d.onBeforeCompile = s => hook(s, true); d.customProgramCacheKey = () => 'gear-d';
    this.me = new THREE.Mesh(g, m); this.me.customDepthMaterial = d; this.me.frustumCulled = false; this.me.castShadow = o.shadow ?? true; this.me.receiveShadow = true; this.me.renderOrder = o.order ?? 5; this.me.visible = false; scene.add(this.me); this.live = 0;
  }
  begin() { this.live = 0; this.any = false; }
  // place one copy: assembly g, origin p, axes x,y,z with lengths
  set(g, glow, p, x, y, z) {
    if (g < 0.004 || this.live >= this.n) return; const i = this.live++, D = this.D; this.any = true;
    D.iA.setXYZW(i, g, glow, 0, 0); D.iX.setXYZW(i, x[0], x[1], x[2], p[0]); D.iY.setXYZW(i, y[0], y[1], y[2], p[1]); D.iZ.setXYZW(i, z[0], z[1], z[2], p[2]);
  }
  end() { this.me.visible = this.any; this.g.instanceCount = this.live; if (this.any) for (const k in this.D) this.D[k].needsUpdate = true; }
}

// --- the parts -----------------------------------------------------------------
function joint() { // unit radius, hinge along z, one cap on each side
  const b = new Build(); for (const s of [1, -1]) {
    const M = o => new THREE.Matrix4().makeRotationX(Math.PI / 2 * s).setPosition(0, 0, o * s);
    b.lathe([[0, 0], [0.86, 0], [0.92, 0.05], [0.92, 0.12], [0.8, 0.2], [0.62, 0.22], [0.6, 0.17], [0.34, 0.17], [0.32, 0.24], [0, 0.26]], 'steel', 0, [0, 0, 0.5 * s], M(0.74));
    b.lathe([[0.84, 0.1], [1.0, 0.08], [1.0, 0.02], [0.84, 0]], 'dark', 0.2, [0, 0, 0.7 * s], M(0.76)); b.tor(0.47, 0.035, 0, 0, 0.925 * s, 'glow', 0.7);
    for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; b.cyl(0.055, 0.055, 0.07, Math.cos(a) * 0.71, Math.sin(a) * 0.71, 0.955 * s, 'dark', 0.4 + i * 0.05, null, [Math.PI / 2, 0, 0], 6); }
  } return b;
}
function vertebra() { // x along the spine, y out of the back
  const b = new Build(); b.box(0.74, 0.5, 1.5, 0, 0.1, 0, 'shell', 0, [0, -0.3, 0]).box(0.5, 0.62, 0.62, 0, 0.36, 0, 'dark', 0.2, [0, 0, 0]).box(0.42, 0.16, 0.34, -0.06, 0.72, 0, 'steel', 0.45, [0, 0.4, 0]).box(0.1, 0.05, 0.2, 0.12, 0.79, 0, 'glow', 0.75);
  for (const s of [1, -1]) b.box(0.3, 0.26, 0.5, 0, -0.02, 0.92 * s, 'steel', 0.35, [0, 0, 0.5 * s], [0.35 * s, 0, 0]).cyl(0.06, 0.06, 1.05, 0, 0.3, 0.42 * s, 'copper', 0.55, null, [0, 0, Math.PI / 2], 8); return b;
}
function piston() { // from (0,0,0) to (0,1,0); unit radius r is x,z scale
  const b = new Build(); b.cyl(1, 1, 0.5, 0, 0.27, 0, 'dark', 0, [0, 0, 0]).cyl(1.25, 1.25, 0.06, 0, 0.52, 0, 'steel', 0.2).cyl(0.55, 0.55, 0.46, 0, 0.76, 0, 'steel', 0.35, [0, 0.5, 0]).cyl(1.3, 1.1, 0.07, 0, 0.02, 0, 'steel', 0.1).cyl(1.05, 1.05, 0.05, 0, 0.98, 0, 'steel', 0.5).cyl(1.06, 1.06, 0.03, 0, 0.16, 0, 'glow', 0.7); return b;
}
function implant() { // sits over the ear; z out of the head
  const b = new Build(), M = new THREE.Matrix4().makeRotationX(Math.PI / 2); b.lathe([[0, 0], [1, 0], [1.02, 0.12], [0.9, 0.3], [0.62, 0.36], [0.6, 0.28], [0, 0.28]], 'shell', 0, [0, 0, 0], M).tor(0.61, 0.05, 0, 0, 0.36, 'glow', 0.6).cyl(0.3, 0.26, 0.16, 0, 0, 0.36, 'steel', 0.4, null, [Math.PI / 2, 0, 0]);
  for (let i = 0; i < 9; i++) { const u = i / 8, a = 2.2 + u * 1.5; b.box(0.3, 0.2, 0.2, Math.cos(a) * (1 + u * 0.55), Math.sin(a) * (1 + u * 0.4) - u * 1.4, 0.12 - u * 0.5, 'dark', 0.35 + u * 0.4, null, [0, 0, a + 1.57]); } b.cyl(0.035, 0.02, 1.5, -0.55, 1.15, 0.16, 'steel', 0.7, [-0.4, 0.6, 0.16], [0, 0, 0.35], 8); return b;
}
function monocle() { const b = new Build(); b.tor(1, 0.09, 0, 0, 0, 'steel', 0).tor(1.12, 0.05, 0, 0, -0.08, 'dark', 0.2).tor(0.9, 0.028, 0, 0, 0.05, 'glow', 0.5); for (let i = 0; i < 4; i++) { const a = i / 4 * TAU + 0.4; b.box(0.26, 0.14, 0.14, Math.cos(a) * 1.18, Math.sin(a) * 1.18, -0.05, 'steel', 0.4 + i * 0.1, null, [0, 0, a]); } return b; }
function halo() { // unit circle in the xy plane, built segment by segment from the bottom
  const b = new Build(), n = 36; for (let i = 0; i < n; i++) { const a = -Math.PI / 2 + (i % 2 ? 1 : -1) * Math.ceil(i / 2) / n * TAU, o = i / n * 0.85, c = Math.cos(a), s = Math.sin(a), big = i % 6 === 0; b.box(0.158, 0.05, 0.036, c, s, 0, big ? 'dark' : 'shell', o, null, [0, 0, a + Math.PI / 2]).box(0.12, 0.012, 0.04, c * 0.955, s * 0.955, 0, 'glow', o + 0.1, null, [0, 0, a + Math.PI / 2]); if (big) b.box(0.05, 0.13, 0.05, c * 1.05, s * 1.05, 0, 'steel', o + 0.1, null, [0, 0, a + Math.PI / 2]); } return b;
}
function panel() { // unit square in xz, hinge edge at z=0, reaching +z
  const b = new Build(); b.box(0.94, 0.012, 0.92, 0, 0, 0.5, 'cell', 0, [0, 0, 0]); for (const s of [1, -1]) b.box(0.035, 0.03, 1, 0.485 * s, 0, 0.5, 'steel', 0, [0, 0, 0]).box(1, 0.03, 0.03, 0, 0, 0.5 + 0.485 * s, 'steel', 0, [0, 0, 0]); b.cyl(0.035, 0.035, 1.04, 0, 0, 0, 'gold', 0, [0, 0, 0], [0, 0, Math.PI / 2], 8).box(0.03, 0.05, 1, 0, -0.02, 0.5, 'dark', 0, [0, 0, 0]); return b;
}
function thruster() { const b = new Build(); b.lathe([[0.36, 1], [0.5, 0.9], [0.62, 0.55], [0.66, 0.2], [0.5, 0.0], [0.42, -0.1], [0.62, -0.55], [0.56, -0.56], [0.34, -0.12], [0, -0.1]], 'shell', 0, [0, 0.4, 0]).tor(0.62, 0.05, 0, 0.36, 0, 'dark', 0.3, null, [Math.PI / 2, 0, 0]).tor(0.42, 0.04, 0, -0.2, 0, 'glow', 0.6, null, [Math.PI / 2, 0, 0]); for (let i = 0; i < 3; i++) { const a = i / 3 * TAU; b.box(0.08, 0.7, 0.3, Math.cos(a) * 0.68, 0.3, Math.sin(a) * 0.68, 'steel', 0.4, null, [0, -a, 0]); } return b; }
function ring() { // unit radius in the xz plane: a station that closes on itself
  const b = new Build(), n = 56; for (let i = 0; i < n; i++) { const a = i / n * TAU, o = Math.abs(i / n * 2 - 1) * 0.8, c = Math.cos(a), s = Math.sin(a), k = i % 7; b.box(0.108, 0.024, 0.05, c, 0, s, k === 0 ? 'dark' : 'shell', o, null, [0, -a + Math.PI / 2, 0]).box(0.112, 0.008, 0.012, c * 0.968, 0, s * 0.968, 'glow', o + 0.1, null, [0, -a + Math.PI / 2, 0]).box(0.1, 0.01, 0.014, c * 1.02, 0.018, s * 1.02, 'steel', o + 0.06, null, [0, -a + Math.PI / 2, 0]); if (k === 0) b.box(0.05, 0.07, 0.085, c * 1.015, 0, s * 1.015, 'steel', o + 0.1, null, [0, -a, 0]).box(0.012, 0.1, 0.012, c * 1.02, 0.07, s * 1.02, 'steel', o + 0.16); if (k === 3) b.box(0.075, 0.004, 0.13, c * 1.1, 0, s * 1.1, 'cell', o + 0.18, [c, 0, s], [0, -a + Math.PI / 2, 0]); } return b;
}
function rod() { const b = new Build(), pts = []; for (let i = 0; i <= 26; i++) { const u = i / 26; pts.push([1 + 0.1 * Math.sin(u * 23) + 0.07 * Math.sin(u * 61 + 1), u]); } b.lathe([[0, 0], ...pts, [0, 1]], 'wood', 0, [0, 0.5, 0], null, 14); return b; }
function stone() { // a struck cobble; the second shape is the finished hand axe, held in aFin until morphed
  const g = new THREE.IcosahedronGeometry(1, 3).toNonIndexed(), b = new Build(), P = g.attributes.position, q = []; const cut = [[0.7, 0.5, 0.5, 0.62], [-0.2, 0.9, -0.5, 0.6], [0.4, -0.6, 0.7, 0.68], [-0.8, 0.2, 0.5, 0.7], [0.1, 0.3, -1, 0.6], [0.6, -0.5, -0.6, 0.66]].map(c => [norm(c.slice(0, 3)), c[3]]);
  for (let i = 0; i < P.count; i++) { let v = [P.getX(i), P.getY(i), P.getZ(i)], w = [...v]; for (const [n, d] of cut) { const e = dot(v, n) - d; if (e > 0) v = mad(v, n, -e); } v = [v[0] * 0.95, v[1] * 0.8, v[2] * 0.55]; const y = w[1], t = (y + 1) / 2, wd = 0.74 * Math.pow(Math.max(1 - Math.pow(t, 1.9), 0), 0.62) * Math.min(1, Math.sqrt(Math.max(t, 0)) * 2.6), rr = Math.hypot(w[0], w[2]) || 1e-4, f = 1 + 0.10 * Math.sin(w[0] * 9 + y * 7) * Math.cos(y * 13 + w[2] * 5); q.push([w[0] / rr * wd * f * Math.min(1, rr * 1.35 + 0.1), y * 1.42 + 0.15, w[2] / rr * wd * 0.34 * f * (1 - Math.abs(w[0] / rr) * 0.75)]); P.setXYZ(i, ...v); }
  g.computeVertexNormals(); b.put(g, 'hide', 0, [0, 0, 0]); b.m2 = q.flat(); return b;
}
function slab() { const b = new Build(); b.box(1, 1, 1, 0, 0, 0, 'shell', 0, [0, 0, 0], null, 0.1); return b; }
function visor() { // a dark curved window across the face, unit head
  const b = new Build(), S = (r, y0, y1, a1, n = 40, m = 8) => { const g = new THREE.PlaneGeometry(1, 1, n, m), P = g.attributes.position; for (let i = 0; i < P.count; i++) { const u = P.getX(i) * 2, v = P.getY(i) + 0.5, a = u * a1, e = 1 - Math.pow(Math.abs(u), 5) * 0.55, ym = (y0 + y1) / 2, y = ym + (mix(y0, y1, v) - ym) * e, k = r * (1 - 0.35 * (y - 0.05) * (y - 0.05)); P.setXYZ(i, Math.cos(a) * k, y, -Math.sin(a) * k); } g.computeVertexNormals(); return g; };
  b.put(S(1.0, -0.24, 0.24, 1.2), 'glass', 0, [0.9, 0, 0]).put(S(0.985, -0.29, 0.29, 1.27), 'dark', 0, [0.9, 0, 0]).put(S(1.004, -0.012, 0.012, 0.75, 40, 2), 'glow', 0.5, [1, 0, 0]); return b;
}
function specs() { // local head units: x forward, y up, z out
  const b = new Build(); for (const s of [1, -1]) b.tor(0.235, 0.02, 0, 0, 0.32 * s, 'gold', 0, null, [0, Math.PI / 2, 0]).cyl(0.018, 0.018, 0.85, -0.42, 0.03, 0.62 * s, 'gold', 0.4, [0, 0.03, 0.58 * s], [0, -0.09 * s, Math.PI / 2 + 0.03], 8).box(0.03, 0.03, 0.09, 0, 0.04, 0.585 * s, 'gold', 0.3); b.tor(0.09, 0.017, 0, 0.03, 0, 'gold', 0.1, null, [0, Math.PI / 2, 0], Math.PI, 14); return b;
}
function lenses() { const b = new Build(); for (const s of [1, -1]) b.put(new THREE.CylinderGeometry(0.225, 0.225, 0.012, 40), 'glow', 0, null, mat4([0, 0, 0.32 * s], [0, 0, Math.PI / 2])); return b; }
function bud() { const b = new Build(); b.put(new THREE.SphereGeometry(0.085, 20, 14), 'shell', 0).cyl(0.03, 0.034, 0.2, 0.03, -0.11, 0.03, 'shell', 0.2, null, [0, 0, 0.18], 14); return b; }
function band() { const b = new Build(); b.put(new THREE.CylinderGeometry(1.06, 1.06, 0.5, 40, 1, true), 'rubber', 0, [0, 0, 0]).box(0.24, 0.72, 1.05, 1.1, 0, 0, 'dark', 0.2, [0.8, 0, 0], null, 0.25).box(0.03, 0.56, 0.86, 1.22, 0, 0, 'glass', 0.3, [1, 0, 0]); return b; }
function tree() { const b = new Build(); b.cyl(0.05, 0.03, 0.6, 0, 0.3, 0, 'bark', 0, [0, 0, 0], null, 7); for (const [x, y, z, r, f] of [[0, 0.78, 0, 0.3, 'leaf'], [0.17, 0.64, 0.08, 0.2, 'moss'], [-0.15, 0.68, -0.1, 0.22, 'leaf2'], [0.02, 0.98, 0.03, 0.2, 'leaf2'], [-0.06, 0.62, 0.17, 0.18, 'leaf']]) { const g = new THREE.IcosahedronGeometry(r, 2), P = g.attributes.position; for (let i = 0; i < P.count; i++) { const v = [P.getX(i), P.getY(i), P.getZ(i)], k = 1 + 0.16 * Math.sin(v[0] * 40) * Math.cos(v[1] * 37 + v[2] * 31); P.setXYZ(i, v[0] * k, v[1] * k * 0.86, v[2] * k); } g.computeVertexNormals(); b.put(g, f, 0.25, [0, 0.4, 0], mat4([x, y, z])); } return b; }
function land() { // an island with hills and a lake, unit radius
  const b = new Build(), N = 40, g = new THREE.CircleGeometry(1, 72, 0, TAU), h = (x, z) => 0.10 * Math.sin(x * 4 + 1) * Math.cos(z * 3.4) + 0.05 * Math.sin(x * 9 + z * 7) - 0.16 * Math.exp(-((x - 0.25) ** 2 + (z - 0.3) ** 2) * 9);
  const P = [], ix = []; for (let i = 0; i <= N; i++) for (let j = 0; j <= 72; j++) { const r = i / N, a = j / 72 * TAU; P.push(Math.cos(a) * r, h(Math.cos(a) * r, Math.sin(a) * r), Math.sin(a) * r); } for (let i = 0; i < N; i++) for (let j = 0; j < 72; j++) { const a = i * 73 + j; ix.push(a, a + 1, a + 73, a + 1, a + 74, a + 73); }
  const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); G.setIndex(ix); G.computeVertexNormals(); b.put(G, 'moss', 0, [0, 0, 0]); g.dispose();
  const R = [[0, -0.62], [0.2, -0.52], [0.45, -0.34], [0.72, -0.2], [0.93, -0.08], [1, 0.0]]; b.lathe(R, 'soil', 0, [0, 0, 0], null, 72); b.put(new THREE.CircleGeometry(0.36, 40).rotateX(-Math.PI / 2), 'water', 0.5, null, mat4([0.25, -0.075, 0.3])); b.h = h; return b;
}
function pod() { // a body like the ark, small: cage, lit core, collar
  const b = new Build(), e = new THREE.IcosahedronGeometry(1, 1), P = e.attributes.position, seen = new Set(); b.put(new THREE.IcosahedronGeometry(0.42, 2), 'moss', 0.1).put(new THREE.SphereGeometry(0.2, 16, 12), 'glow', 0.2, null, mat4([0, 0.36, 0]));
  for (let i = 0; i < P.count; i += 3) for (const [p, q] of [[0, 1], [1, 2], [2, 0]]) { const A = [P.getX(i + p), P.getY(i + p), P.getZ(i + p)], B = [P.getX(i + q), P.getY(i + q), P.getZ(i + q)], k = [A, B].map(v => v.map(w => w.toFixed(2)).join()).sort().join('|'); if (seen.has(k)) continue; seen.add(k); const d = norm(sub(B, A)), m = new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(...d))).setPosition(...mix3(A, B, 0.5)); b.put(new THREE.CylinderGeometry(0.035, 0.035, len(sub(B, A)), 6), 'shell', 0.15 + 0.5 * (A[1] + 1) / 2, null, m); }
  b.tor(1.1, 0.05, 0, 0, 0, 'steel', 0.6, null, [Math.PI / 2, 0, 0]).tor(1.1, 0.02, 0, 0.07, 0, 'glow', 0.7, null, [Math.PI / 2, 0, 0]); return b;
}
function strut() { const b = new Build(); b.cyl(1, 1, 1, 0, 0.5, 0, 'shell', 0, [0, 0, 0], null, 8).cyl(0.42, 0.42, 1, 0, 0.5, 0, 'glow', 0, [0, 0, 0], null, 6); for (const y of [0.2, 0.5, 0.8]) b.cyl(1.7, 1.7, 0.035, 0, y, 0, 'dark', 0.2, null, null, 10); return b; }
function thread() { const b = new Build(); b.cyl(1, 1, 1, 0, 0.5, 0, 'glow', 0, [0, 0, 0], null, 6); return b; }
function seed() { const b = new Build(); b.put(new THREE.OctahedronGeometry(1, 0), 'shell', 0, [0, 0, 0], new THREE.Matrix4().makeScale(0.5, 1.4, 0.5)).put(new THREE.OctahedronGeometry(0.62, 0), 'glow', 0, [0, 0, 0], new THREE.Matrix4().makeScale(0.5, 1.1, 0.5).setPosition(0, -1.2, 0)); return b; }
function glassBall() { const b = new Build(); b.put(new THREE.SphereGeometry(0.97, 28, 20), 'glass', 0, [0, 0, 0]); return b; }

const CELLS_SOLAR = 'if(vFin.z>.01&&vFin.z<.5){ vec2 q=vL.xz*vec2(8.,8.); vec2 f=abs(fract(q)-.5); vec2 w=fwidth(q); float g=max(smoothstep(.46-w.x,.46+w.x,f.x),smoothstep(.46-w.y,.46+w.y,f.y)); g=mix(g,.12,smoothstep(.25,.8,max(w.x,w.y))); diffuseColor.rgb=mix(vec3(.008,.022,.075)*(.7+.9*vn(vec3(floor(q),3.))),vec3(.45,.42,.36),g*.55); } else diffuseColor.rgb*=.8+.3*n;';

// the nodes and edges of a geodesic sphere, shared by the swarm and the lattice
const GEO = (() => { const g = new THREE.IcosahedronGeometry(1, 2), P = g.attributes.position, id = new Map(), v = [], e = new Map(); const at = i => { const p = [P.getX(i), P.getY(i), P.getZ(i)], k = p.map(q => (Math.round(q * 500) / 500 + 0).toFixed(3)).join(); if (!id.has(k)) { id.set(k, v.length); v.push(p); } return id.get(k); }; for (let i = 0; i < P.count; i += 3) { const a = at(i), b = at(i + 1), c = at(i + 2); for (const [p, q] of [[a, b], [b, c], [c, a]]) e.set(Math.min(p, q) + '_' + Math.max(p, q), [p, q]); } return { v, e: [...e.values()] }; })();

export class Gear {
  constructor(scene) {
    const P = (b, n, o) => new Part(scene, b, n, o), S = this; this.scene = scene;
    S.rod = P(rod(), 1, { nz: 30, key: 'rod', col: 'float g=vn(vec3(vL.x*9.,vL.y*3.,vL.z*9.)); diffuseColor.rgb*=.5+.9*g+.2*n2;' });
    const st = stone(); S.stone = P(st, 1, { flat: true, nz: 3, key: 'stone', col: 'diffuseColor.rgb=mix(vec3(.17,.155,.14),vec3(.36,.33,.29),n)*(.75+.5*n2); ' }); S.stone.g.setAttribute('aP2', new THREE.Float32BufferAttribute(st.m2, 3)); { const m = S.stone.me; for (const q of [m.material, m.customDepthMaterial]) { const h = q.onBeforeCompile; q.onBeforeCompile = s => { h(s); s.vertexShader = s.vertexShader.replace('attribute vec3 aFin,aPiv;', 'attribute vec3 aFin,aPiv,aP2; uniform float uMorph;').replace('fit3(position,gs)', 'fit3(mix(position,aP2,uMorph),gs)'); }; } m.material.customProgramCacheKey = () => 'gear-stone'; m.customDepthMaterial.customProgramCacheKey = () => 'gear-dstone'; }
    GU.uScr = { value: 0 }; S.slab = P(slab(), 1, { nz: 6, key: 'slab', col: 'diffuseColor.rgb=mix(vec3(.17,.075,.035)*(.6+.7*n),vec3(.02,.022,.026),uScr); float pg=step(.36,abs(vL.x)+.0*n)*0.; if(abs(vL.z)<.36&&uScr<.5) diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.55,.48,.36)*(.75+.25*sin(vL.z*160.)),step(.485,max(abs(vL.x),abs(vL.y)))*(1.-uScr*2.));',
      post: 'if(vL.z<-.47&&max(abs(vL.x),abs(vL.y))<.46){ vec2 q=vL.xy; float ln=step(.4,fract(q.y*14.))*step(abs(q.x),.36*(.55+.45*vn(vec3(floor(q.y*14.),2.,1.)))); vec3 s=mix(vec3(.10,.20,.34),vec3(.75,.85,.95),ln*.55)+vec3(.35,.18,.05)*smoothstep(.1,.0,abs(q.y-.26)-.08); outgoingLight=mix(outgoingLight,s*1.7,uScr*uScr); }' }); S.slab.me.material.onBeforeCompile = (h => s => { h(s); s.fragmentShader = s.fragmentShader.replace('uniform vec3 uGlowC', 'uniform float uScr; uniform vec3 uGlowC'); })(S.slab.me.material.onBeforeCompile);
    S.vis = P(visor(), 1, { key: 's' }); S.specs = P(specs(), 1, { key: 's' }); S.lens = P(lenses(), 1, { key: 'lens', tr: true, shadow: false, order: 8, post: ' outgoingLight=vec3(.10,.13,.15)+reflectedLight.directSpecular*3.+reflectedLight.indirectSpecular*1.6; diffuseColor.a=.18;' }); S.bud = P(bud(), 2, { key: 's' }); S.band = P(band(), 1, { key: 's' });
    S.joint = P(joint(), 8, { key: 's' }); S.vert = P(vertebra(), 30, { key: 's' }); S.pis = P(piston(), 8, { key: 's' }); S.imp = P(implant(), 2, { key: 's' }); S.mono = P(monocle(), 2, { key: 's' }); S.halo = P(halo(), 2, { key: 's' }); S.thr = P(thruster(), 6, { key: 's' }); S.ring = P(ring(), 5, { key: 'sol', col: CELLS_SOLAR, nz: 14 });
    S.pan = P(panel(), 40, { key: 'pan', col: CELLS_SOLAR, nz: 14, post: ' if(vG>1.001) outgoingLight+=vec3(1.,.18,.03)*(vG-1.)*(.5+.5*vL.z)*step(.005,vFin.z);' });
    const L = land(); S.land = P(L, 1, { nz: 7, key: 'land', col: 'if(vFin.y>.85&&vL.y>-.2&&vColor.g>vColor.r) diffuseColor.rgb=mix(vec3(.10,.17,.05),vec3(.32,.38,.14),n)*(.7+.6*n2); else if(vFin.y>.5) diffuseColor.rgb*=.5+.8*n+.3*sin(vL.y*60.+n*6.)*.3;' }); S.tree = P(tree(), 170, { key: 'tree', nz: 6 }); S.trees = []; let s = 91; const R = () => (s = (s * 16807) % 2147483647) / 2147483647; while (S.trees.length < 170) { const a = R() * TAU, r = Math.sqrt(R()) * 0.93, x = Math.cos(a) * r, z = Math.sin(a) * r; if (Math.hypot(x - 0.25, z - 0.3) < 0.4) continue; S.trees.push([x, L.h(x, z), z, 0.10 + 0.13 * R() * R(), R() * TAU, R()]); }
    S.pod = P(pod(), GEO.v.length, { key: 's' }); S.glass = P(glassBall(), GEO.v.length + 1, { key: 'ball', tr: true, shadow: false, order: 8, side: THREE.FrontSide, post: ' { float fr=pow(1.-abs(dot(normalize(vViewPosition),normal)),2.4); outgoingLight=uGlowC*(.04+fr*.55)+reflectedLight.directSpecular*2.+reflectedLight.indirectSpecular; diffuseColor.a=.10+fr*.5; }' });
    S.strut = P(strut(), GEO.e.length, { key: 's' }); S.link = P(thread(), 96, { key: 'th', shadow: false }); S.seed = P(seed(), 46, { key: 's' });
    S.parts = Object.values(S).filter(q => q instanceof Part);
    // flame: a card that always faces the eye
    this.fl = new THREE.Mesh(new THREE.PlaneGeometry(1, 1.9).translate(0, 0.72, 0), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uT: GU.uTime, uA: { value: 0 } }, vertexShader: 'varying vec2 vU; void main(){ vU=uv; vec4 c=modelMatrix*vec4(0.,0.,0.,1.); float s=length(modelMatrix[0].xyz); vec3 r=vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]); gl_Position=projectionMatrix*viewMatrix*vec4(c.xyz+r*position.x*s+vec3(0.,1.,0.)*position.y*s,1.); }', fragmentShader: `${NOISE} varying vec2 vU; uniform float uT,uA; void main(){ vec2 q=vec2(vU.x*2.-1.,vU.y); float n=fbm(vec3(q.x*2.6,q.y*2.4-uT*2.3,uT*.6)), n2=fbm(vec3(q.x*5.,q.y*4.-uT*3.7,4.)); q.x+=(n-.5)*.9*q.y; float w=.62*pow(max(1.-q.y,0.),.75)*smoothstep(-.02,.16,q.y); float d=1.-abs(q.x)/max(w,.001); float f=smoothstep(.0,.55,d+(n2-.5)*.8*q.y+(n-.55)*.5); float core=smoothstep(.35,1.,d-(q.y*.55)); vec3 c=mix(vec3(1.,.16,.015),vec3(1.,.55,.12),f); c=mix(c,vec3(1.,.9,.55),core); gl_FragColor=vec4(c*f*uA*(1.7+3.2*core)*smoothstep(1.,.55,vU.y),1.); }` })); this.fl.frustumCulled = false; this.fl.renderOrder = 12; scene.add(this.fl);
    this.lamp = new THREE.PointLight(0xff8a3a, 0, 9, 1.6); scene.add(this.lamp);
    // exhaust
    const jg = new THREE.InstancedBufferGeometry().copy(new THREE.ConeGeometry(0.36, 1, 20, 6, true).translate(0, -0.5, 0).rotateX(Math.PI).translate(0, 0, 0)); this.jet = new THREE.InstancedMesh(jg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uT: GU.uTime, c: GU.uGlowC }, vertexShader: 'varying float v; varying vec3 vN,vV; void main(){ v=position.y; vec4 m=modelViewMatrix*instanceMatrix*vec4(position,1.); vN=mat3(modelViewMatrix)*mat3(instanceMatrix)*normal; vV=-m.xyz; gl_Position=projectionMatrix*m; }', fragmentShader: 'uniform vec3 c; uniform float uT; varying float v; varying vec3 vN,vV; void main(){ float f=pow(abs(dot(normalize(vN),normalize(vV))),1.6); gl_FragColor=vec4(c*f*pow(1.-v,1.8)*2.4*(.85+.15*sin(uT*37.+v*20.)),1.); }' }), 6); this.jet.frustumCulled = false; this.jet.renderOrder = 12; scene.add(this.jet); this.jm = new THREE.Matrix4();
  }
  update(g, c, K, t) {
    GU.uTime.value = t; GU.uGlowC.value.copy(c.tecG); for (const p of this.parts) p.begin(); const S = this, gl = 0.35 + 0.65 * clamp(g.tGl), H = K.head, near = K.limb[0]; let lamp = 0, nj = 0;
    // ---- in the hand ----
    const A = near.arm, W = A.wAx, D = A.hd, B = cross(D, W); // B: back of the hand
    const grip = mad(mad(near.hand, D, g.aHW * 0.35), B, -(g.aHT + g.pRr * 0.95 + 0.004));
    if (g.pRl > 0.02) { const ax = norm(mix3(W, mix3(norm([W[0] * 0.2, 1, W[2] * 0.2]), W, 0.15), g.xUp)), x = perp(D, ax), z = cross(x, ax), base = mad(grip, ax, -g.pRl * g.pRg); S.rod.set(1, 0, base, mul(x, g.pRr), mul(ax, g.pRl), mul(z, g.pRr)); this.tipR = mad(base, ax, g.pRl); this.ax = ax; } else { this.tipR = grip; this.ax = W; }
    if (g.pSs > 0.004) { const tip = mix3(mad(grip, W, 0.02), this.tipR, g.pSt), y = norm(mix3(W, this.ax, g.pSt)), x = perp(D, y); GU.uMorph.value = clamp(g.pSm); const s = g.pSs, k = mix(1, 0.62, g.pSt); S.stone.set(1, 0, mad(tip, y, s * 0.55), mul(x, s * k), mul(y, s), mul(cross(x, y), s * k)); }
    const fire = clamp(g.pFi); this.fl.visible = fire > 0.01; if (this.fl.visible) { this.fl.position.set(...mad(this.tipR, this.ax, -0.03)); this.fl.scale.setScalar(0.24 * fire + 0.001); this.fl.material.uniforms.uA.value = smooth(0, 0.3, fire); const fk = 0.85 + 0.12 * Math.sin(t * 13) + 0.08 * Math.sin(t * 29 + 1); this.lamp.position.set(...mad(this.tipR, this.ax, 0.12)); this.lamp.color.set(0xff8436); lamp = 5.5 * fire * fk; }
    if (g.pBk > 0.01) { GU.uScr.value = clamp(g.pOn); const up = W, s = g.pBk, w = mix(0.13, 0.078, g.pOn) * s, h = mix(0.17, 0.158, g.pOn) * s, th = mix(0.034, 0.009, g.pOn) * s, p = mad(mad(near.hand, D, g.aHW * 0.9), B, -(g.aHT + th * 0.6)); S.slab.set(1, 0, p, mul(up, w), mul(D, h), mul(B, th)); if (g.pOn > 0.5) { this.lamp.position.set(...mad(p, B, -0.16)); this.lamp.color.set(0x9fc4ff); lamp = Math.max(lamp, 0.10 * (g.pOn - 0.5) * 2 * s); } }
    // ---- on the head ----
    if (H.on) {
      const hs = H.hs, hp = (f, u, l) => add(H.c, add(mul(H.F, f * hs), add(mul(H.U, u * hs), mul(H.S, l * hs)))), F = mul(H.F, hs), U = mul(H.U, hs), Z = mul(H.S, hs);
      if (g.pGl > 0.01) { const p = hp(g.eX + 0.24, g.eY - 0.02, 0); S.specs.set(g.pGl, 0, p, F, U, Z); S.lens.set(g.pGl, 0, p, F, U, Z); }
      for (const s of [1, -1]) { const e = hp(g.erX + 0.05, g.erY - 0.02, g.erZ * s); if (g.pEb > 0.01) S.bud.set(g.pEb, 0, hp(g.erX + 0.17, g.erY - 0.10, (g.erZ + 0.015) * s), F, U, mul(Z, s)); if (g.gEa > 0.01) { const r = 0.21; S.imp.set(g.gEa, gl, hp(-0.10, -0.06, (g.gEz) * s), mul(F, r), mul(U, r), mul(Z, s * r)); } }
      if (g.gVi > 0.01) S.vis.set(g.gVi, gl * (0.8 + 0.4 * Math.sin(t * 1.7)), hp(g.eX - 0.62, g.eY + 0.03, 0), mul(F, g.gVx), mul(U, 1.35), mul(Z, g.gVz));
      if (g.gEy > 0.01 && K.eyes) for (const [p, d] of [[K.eyes.a, K.eyes.ga], [K.eyes.b, K.eyes.gb]]) { const r = K.eyes.r * 1.28, x = perp(H.U, d); S.mono.set(g.gEy, gl, mad(p, d, K.eyes.r * 0.62), mul(x, r), mul(cross(d, x), r), mul(d, r)); }
      if (g.gHa > 0.01) { const r = hs * g.gHr, p = hp(-0.95, 0.35, 0), y = norm(add(mul(H.U, 1), mul(H.F, -0.18))), x = H.S, z = cross(x, y); S.halo.set(g.gHa, gl, p, mul(x, r), mul(y, r), mul(z, r)); const q = Math.sin(t * 0.15) * 0.6 + t * 0.08, r2 = r * 0.74, x2 = rotAxis(x, z, q), y2 = rotAxis(y, z, q); S.halo.set(clamp(g.gHa * 1.4 - 0.4), gl, mad(p, z, -hs * 0.12), mul(x2, r2), mul(y2, r2), mul(z, r2)); }
    }
    if (g.pWa > 0.01) { const L = K.limb[1].arm, u = norm(sub(L.W, L.E)), p = mix3(L.E, L.W, 0.93), x = cross(L.hd, L.wAx), z = cross(x, u), r = g.aR4 * 1.02; S.band.set(g.pWa, 0, p, mul(perp(x, u), -r * 0.92), mul(u, r * 1.25), mul(cross(perp(x, u), u), r * 1.05)); }
    // ---- in the body ----
    [[near.arm, g.tA, g.aR2, 0], [K.limb[1].arm, g.tB, g.aR2, 0], [near.leg, g.tL, g.lR2, 1], [K.limb[1].leg, g.tM, g.lR2, 1]].forEach(([L, T, r]) => {
      const v = clamp((T * 1.45 - 0.62) / 0.4) * g.gJo; if (v > 0.01) { const u = norm(sub(L.E, L.J)), w = norm(sub(L.W, L.E)), dn = norm(add(u, w)), h = perp(cross(L.pole, dn), dn), R = r * 1.02; S.joint.set(v, gl, L.E, mul(dn, R), mul(cross(h, dn), R), mul(h, R)); }
      const q = clamp((T * 1.45 - 0.3) / 0.4) * g.gPi; if (q > 0.01) { const w = norm(sub(L.W, L.E)), bk = mul(perp(L.pole, w), -1), a = add(mix3(L.E, L.W, 0.16), mul(bk, r * 1.02)), b = add(mix3(L.E, L.W, 0.9), mul(bk, r * 0.78)), y = sub(b, a), x = perp(bk, norm(y)), z = cross(x, norm(y)), rr = r * 0.15; for (const k of [1, -1]) S.pis.set(q, gl, mad(a, z, k * r * 0.34), mul(x, rr), y, mul(z, rr)); }
    });
    const nv = 26; if (g.gSp > 0.01) for (let i = 0; i < nv; i++) { const u = i / (nv - 1), q = K.at(mix(-0.04, 1.82, u)), v = clamp((g.gSp * 1.5 - Math.abs(u - 0.5)) / 0.5), sz = (g.Lt + g.Ln) * 0.052 * mix(1, 0.7, smooth(0.6, 1, u)) * mix(0.8, 1, Math.sin(Math.PI * u)); S.vert.set(v, gl * (0.55 + 0.45 * Math.sin(t * 2.4 - i * 0.55)), mad(q.p, q.y, q.r[1] * 0.985), mul(q.z, sz), mul(q.y, sz * g.gSh), mul(q.x, sz)); }
    // panels: folded against the back, then opened one hinge at a time
    if (g.gPa > 0.01) for (const s of [1, -1]) for (let r = 0; r < 2; r++) { const dep = r ? g.gP2 * g.gPa : g.gPa; if (dep < 0.01) continue;
      const q = K.at(0.86 - r * 0.42 * g.gPx), sd = mul(q.x, -s), el = rad(g.gPe), out = norm(add(add(mul(sd, Math.cos(el)), mul(q.y, Math.sin(el))), mul(q.z, -0.25 * g.gPs))), ax = rotAxis(q.z, out, rad(g.gPt) * s); let p = add(q.p, add(mul(sd, q.r[0] * 0.55), mul(q.y, q.r[1] * 0.8)));
      const n = 8, L = g.gPl / n; for (let i = 0; i < n; i++) { const o = clamp(dep * (n * 0.5 + 1) - i * 0.5), f = (1 - smooth(0, 1, o)) * 1.5 * (i % 2 ? 1 : -1), d = rotAxis(out, ax, f + 0.05 * Math.sin(t * 0.7 + i * 0.5) * g.gPa), nn = cross(ax, d), w = g.gPw * (0.86 + 0.14 * Math.cos(i * 0.4)); S.pan.set(o, 1 + g.gPh * (1 - i / n), p, mul(ax, w), mul(nn, w), mul(d, L)); p = mad(p, d, L); }
    }
    // thrusters on calves and back, with exhaust
    if (g.gTh > 0.01) for (const i of [0, 1]) { const L = K.limb[i].leg, u = norm(sub(L.W, L.E)), bk = mul(perp(L.pole, u), -1), r = g.lR3 * 1.25 * g.gTs, p = add(mix3(L.E, L.W, 0.42), mul(bk, g.lR3 * 1.35)), y = mul(u, -1), x = perp(bk, y), z = cross(x, y); const put = (p, x, y, z, r, v, o) => { S.thr.set(v, gl, p, mul(x, r), mul(y, r), mul(z, r)); const l = r * 5 * g.gJt * o; if (l > 0.004 && nj < 6) { const q = mad(p, y, -0.3 * r); this.jm.set(x[0] * r, -y[0] * l, z[0] * r, q[0], x[1] * r, -y[1] * l, z[1] * r, q[1], x[2] * r, -y[2] * l, z[2] * r, q[2], 0, 0, 0, 1); this.jet.setMatrixAt(nj++, this.jm); } };
      put(p, x, y, z, r, g.gTh, 1); const q = K.at(0.7), s = i ? -1 : 1, bp = add(q.p, add(mul(q.x, -s * q.r[0] * 0.55), mul(q.y, q.r[1] * 1.12))); put(bp, q.x, q.z, cross(q.x, q.z), g.gTs * q.r[0] * 0.30, clamp(g.gTh * 1.5 - 0.5), 0.9); }
    this.jet.count = nj; this.jet.visible = nj > 0; this.jet.instanceMatrix.needsUpdate = true;
    // ---- what the body becomes ----
    const C = K.at(0.5), R = Math.max(C.r[0], C.r[1]);
    if (g.gRi > 0.01) for (let i = 0; i < 4; i++) { const v = clamp((g.gRi * 1.6 - i * 0.2)), r = g.gRr * (1 + i * 0.17), sp = t * (0.10 - 0.035 * i) * (i % 2 ? -1 : 1), tl = [0.12, 0.95, -0.7, 1.5][i], y = norm(rotAxis(C.y, C.z, tl + 0.05 * Math.sin(t * 0.13 + i))), x = rotAxis(perp(C.z, y), y, sp); S.ring.set(v, gl, C.p, mul(x, r), mul(y, r * 1.1), mul(cross(x, y), r)); }
    if (g.gGa > 0.01) { const k = g.gGa, w = [C.r[0] + 0 * R, C.r[1]], lx = (g.Lt * 0.5 + R * 0.55) * 0.93, q = add(C.p, mul(C.y, -w[1] * 0.24)); S.land.set(1, 0, q, mul(C.z, lx * k), mul(C.y, w[1] * 0.86 * k), mul(C.x, w[0] * 0.90 * k)); this.trees.forEach(e => { const v = clamp((k - 0.35 - 0.4 * e[5]) / 0.25), h = w[1] * e[3] * 2.5, x = rotAxis(C.z, C.y, e[4]); S.tree.set(v, 0, add(q, add(mul(C.z, e[0] * lx * k), add(mul(C.y, e[1] * w[1] * 0.86 * k), mul(C.x, e[2] * w[0] * 0.9 * k)))), mul(x, h), mul(C.y, h), mul(cross(x, C.y), h)); }); this.lamp.position.set(...mad(C.p, C.y, w[1] * 0.62)); this.lamp.color.set(0xfff0c8); lamp = Math.max(lamp, 1.5 * k * R / 0.35); }
    // bodies that bud from the first one, drift, and then take their places in a lattice
    const nodes = []; if (g.gPo > 0.004) { const n = GEO.v.length, sp = t * 0.02, or = clamp(g.gLo); GEO.v.forEach((v, i) => {
      const o = ((i * 37) % n) / n, k = clamp((g.gPo * 1.35 - o * 0.95) / 0.4); if (k <= 0) { nodes.push(null); return; } const e = smooth(0, 1, k), sh = [1, 0.66, 1.34][i % 3], w = 0.8; const dr = rotAxis(v, norm([0.2 * ((i % 5) - 2), 1, 0.15 * ((i % 3) - 1)]), (t * 0.02 * w + 0.32 * Math.sin(i * 1.7)) * (1 - or)); const v2 = rotAxis(norm(mix3(dr, v, or)), Y, sp * or), rad_ = mix(sh, 1, or) * g.gPr, v3 = mad(v2, C.z, dot(v2, C.z) * (g.gLx - 1)), p = add(C.p, mul(v3, mix(R * 0.7, rad_, e))), s = g.gPk * (0.35 + 0.65 * e) * mix(0.6 + 0.8 * ((i * 11) % 9) / 9, 1, or); nodes.push(p);
      const y = norm(mix3(Y, v2, or)), x = perp([0.3, 0.1, 1], y); S.pod.set(clamp(k * 1.5), gl, p, mul(x, s), mul(y, s), mul(cross(x, y), s)); S.glass.set(clamp(k * 1.5 - 0.5) * (1 - 0.0 * or), gl, p, mul(x, s), mul(y, s), mul(cross(x, y), s)); });
      const lk = (part, a, b, r, k, v) => { const d = sub(b, a), l = len(d), y = mul(d, 1 / l), x = perp(X, y); part.set(v, gl, a, mul(x, r), mul(d, k), mul(cross(x, y), r)); };
      if (g.gLa > 0.01) GEO.e.forEach(([a, b], i) => { if (!nodes[a] || !nodes[b]) return; const o = ((i * 61) % GEO.e.length) / GEO.e.length, k = clamp((g.gLa * 1.3 - o * 0.9) / 0.4); if (k > 0) lk(S.strut, nodes[a], nodes[b], g.gPk * 0.13, k, 1); });
      if (g.gLk > 0.01) for (let i = 0; i < 90; i++) { const [a, b] = GEO.e[(i * 3) % GEO.e.length]; if (!nodes[a] || !nodes[b]) continue; const k = clamp(g.gLk * 1.6 - ((i * 7) % 90) / 90 * 0.6), pu = 0.5 + 0.5 * Math.sin(t * 1.1 + i * 2.1); if (k > 0) lk(S.link, nodes[a], nodes[b], g.gPk * 0.022 * (0.5 + pu), k, 1); } }
    if (g.gSe > 0.01) for (let i = 0; i < 46; i++) { const y = 1 - 2 * (i + 0.5) / 46, q = Math.sqrt(1 - y * y), a = i * 2.4, u = ((t * 0.05 + i * 0.618) % 1), d = norm([Math.cos(a) * q, y, Math.sin(a) * q]), p = mad(C.p, d, g.gPr * (1 + 2.6 * u * u)), s = g.gPk * 0.55 * smooth(0, 0.08, u) * smooth(1, 0.7, u) * g.gSe, x = perp(X, d); S.seed.set(1, gl * 1.6, p, mul(x, s), mul(d, s), mul(cross(x, d), s)); }
    this.lamp.intensity = lamp; for (const p of this.parts) p.end();
  }
}
