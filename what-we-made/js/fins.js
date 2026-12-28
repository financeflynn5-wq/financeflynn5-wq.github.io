// Thin tissue: median fins, the fan that starts as a fin and ends as a wing,
// the patagium, and free filaments such as flagella and tendrils.
import * as THREE from 'three';
import { add, sub, mul, mad, dot, cross, len, norm, mix3, mix, clamp, smooth, rad, perp, rotAxis } from './vec.js';
import { NOISE } from './body.js';

const MED = 5, MU = 40, MV = 9, FAN = 4, FU = 29, FV = 13, PAT = 2, PU = 26, PV = 12, FIL = 40, FS = 26;
export class Fins {
  constructor(body) {
    const nV = MED * MU * MV + FAN * FU * FV + PAT * PU * PV + FIL * FS * 2, ix = [];
    this.pos = new Float32Array(nV * 3); this.nor = new Float32Array(nV * 3); this.att = new Float32Array(nV * 4);
    this.sheets = []; let o = 0;
    const sheet = (U, V) => { const s = { o, U, V }; for (let i = 0; i < U - 1; i++) for (let j = 0; j < V - 1; j++) { const a = o + i * V + j; ix.push(a, a + 1, a + V, a + 1, a + V + 1, a + V); } o += U * V; this.sheets.push(s); return s; };
    this.med = Array.from({ length: MED }, () => sheet(MU, MV)); this.fan = Array.from({ length: FAN }, () => sheet(FU, FV));
    this.pat = Array.from({ length: PAT }, () => sheet(PU, PV)); this.fil = Array.from({ length: FIL }, () => sheet(FS, 2));
    const g = this.geo = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('normal', new THREE.BufferAttribute(this.nor, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('aF', new THREE.BufferAttribute(this.att, 4).setUsage(THREE.DynamicDrawUsage)); g.setIndex(ix); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4);
    this.u = { uTime: body.u.uTime, uFin: { value: new THREE.Color(0x887755) }, uFin2: { value: new THREE.Color(0x443322) }, uFinV: { value: new THREE.Vector4(0.85, 26, 0, 0) }, uFGlow: { value: new THREE.Color(0) }, uCaus: body.u.uCaus };
    const m = this.mat = new THREE.MeshPhysicalMaterial({ side: THREE.DoubleSide, transparent: true, roughness: 0.42, clearcoat: 0.35, clearcoatRoughness: 0.3, depthWrite: true });
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, this.u);
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aF; varying vec4 vFn; varying vec3 vWq;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vFn=aF; vWq=position;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${NOISE}\nvarying vec4 vFn; varying vec3 vWq; uniform vec3 uFin,uFin2,uFGlow; uniform vec4 uFinV; uniform float uTime; float fRay;`)
        .replace('#include <map_fragment>', `if(vFn.w<.004) discard; {
          float n=fbm(vec3(vFn.x*5.,vFn.y*3.,vFn.z)); float fw=fwidth(vFn.x*uFinV.y); float ph=vFn.x*uFinV.y; float ray=smoothstep(.1,.42,abs(fract(ph)-.5)); ray=mix(ray,.5,smoothstep(.3,.9,fw)); 
          float split=smoothstep(.18,.5,abs(fract(ph*2.)-.5)); ray=mix(ray,mix(split,.5,smoothstep(.15,.5,fw)),smoothstep(.45,.8,vFn.y));
          float seg=.85+.15*sin(vFn.y*70.); fRay=ray*seg;
          float vv=abs(vn(vec3(vFn.x*9.,vFn.y*6.,3.)+n*2.)-.5)*2.; float vein=(1.-smoothstep(0.,.13,vv))*uFinV.z;
          vec3 c=mix(uFin,uFin2,clamp(.25+.6*n*smoothstep(0.,1.,vFn.y)+.25*fRay*(1.-uFinV.z),0.,1.)); c=mix(c,uFin2,vein*.8); c*=.6+.62*fRay;
          float edge=smoothstep(1.,.86,vFn.y+(n-.5)*.12*step(vFn.z,2.5));
          diffuseColor=vec4(c,vFn.w*uFinV.x*mix(.78,1.,fRay)*mix(1.,.72,smoothstep(.2,1.,vFn.y))*mix(1.,edge,.8)); if(diffuseColor.a<.01) discard; }`)
        .replace('#include <aomap_fragment>', `
          #if NUM_DIR_LIGHTS > 0
          { vec3 L=directionalLights[0].direction; float b=clamp(-dot(normal,L),0.,1.)*.8+pow(clamp(dot(-geometryViewDir,L),0.,1.),4.)*.8; reflectedLight.directDiffuse+=directionalLights[0].color*diffuseColor.rgb*b*.5; }
          #endif`)
        .replace('#include <opaque_fragment>', 'outgoingLight+=uFGlow*(.25+fRay)*(.4+.6*sin(uTime*1.3-vFn.y*5.+vFn.x*3.)*.5+.3); \n#include <opaque_fragment>\n if(!(dot(gl_FragColor.rgb,vec3(1.))<400.)) discard;');
    };
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 8; this.mesh.castShadow = true;
  }
  put(s, i, j, p, a, b, k, al) { const v = s.o + i * s.V + j; this.pos.set(p, v * 3); const q = v * 4; this.att[q] = a; this.att[q + 1] = b; this.att[q + 2] = k; this.att[q + 3] = al; }
  hide(s) { if (s.hid) return; for (let i = 0; i < s.U * s.V; i++) { this.pos.set([0, -99, 0], (s.o + i) * 3); this.att[(s.o + i) * 4 + 3] = 0; } s.hid = true; }
  normals(s) {
    const P = this.pos, N = this.nor, V = s.V;
    for (let i = 0; i < s.U; i++) for (let j = 0; j < V; j++) {
      const v = s.o + i * V + j, a = s.o + Math.min(i + 1, s.U - 1) * V + j, b = s.o + Math.max(i - 1, 0) * V + j, c = s.o + i * V + Math.min(j + 1, V - 1), d = s.o + i * V + Math.max(j - 1, 0);
      const x = [P[a * 3] - P[b * 3], P[a * 3 + 1] - P[b * 3 + 1], P[a * 3 + 2] - P[b * 3 + 2]], y = [P[c * 3] - P[d * 3], P[c * 3 + 1] - P[d * 3 + 1], P[c * 3 + 2] - P[d * 3 + 2]];
      N.set(norm(cross(x, y)), v * 3);
    }
  }
  // fin along the body axis. f: {a,b range of s, h height, sw0,sw1 sweep deg, dir +1/-1, roll deg, prof}
  median(s, K, f, t) {
    if (f.h < 0.003) return this.hide(s); s.hid = false;
    for (let i = 0; i < MU; i++) {
      const u = i / (MU - 1), q = K.at(mix(f.a, f.b, u)), sw = rad(mix(f.sw0, f.sw1, f.pow ? Math.pow(u, f.pow) : u)), rl = rad(f.roll || 0);
      const up = add(mul(q.y, Math.cos(rl) * f.dir), mul(q.x, Math.sin(rl) * f.dir)), side = cross(q.z, up);
      const L = f.h * f.prof(u), wob = v => side && Math.sin(t * 2.2 - v * 2.4 - u * 3) * 0.045 * L * v * v;
      const ray = add(mul(up, Math.cos(sw)), mul(q.z, -Math.sin(sw))), base = mad(q.p, up, (f.roll ? q.r[0] : q.r[1]) * 0.55 * (f.pow ? 1 - u * u : 1));
      for (let j = 0; j < MV; j++) { const v = j / (MV - 1); const p = mad(mad(base, ray, L * v), side, wob(v)); this.put(s, i, j, p, u * (f.n || 1), v, 0, smooth(0.003, 0.03, L)); }
    }
    this.normals(s);
  }
  fanOut(s, D, L, web, finL, prof, t, sg) {
    if (web < 0.02 && finL < 0.004) return this.hide(s); s.hid = false;
    const pt = (d, x, fl) => { const seg = [d.base, d.kn, d.mid, d.tip], l = [0]; for (let i = 1; i < 4; i++) l.push(l[i - 1] + len(sub(seg[i], seg[i - 1]))); if (x >= l[3]) return mad(d.tip, d.dir, x - l[3]); let i = 0; while (x > l[i + 1]) i++; return mix3(seg[i], seg[i + 1], (x - l[i]) / Math.max(l[i + 1] - l[i], 1e-6)); };
    for (let i = 0; i < FU; i++) {
      const u = i / (FU - 1) * 4, a = Math.min(3, Math.floor(u)), f = u - a, A = D[a], B = D[a + 1];
      // webbing dips between the digits; a full fan does not
      const w = web * (1 - (1 - web) * 0.7 * Math.sin(Math.PI * f)), nr = norm(mix3(A.nrm, B.nrm, f));
      const la = A.ln * w + finL * prof(u / 4), lb = B.ln * w + finL * prof(u / 4);
      for (let j = 0; j < FV; j++) { const v = j / (FV - 1); let p = mix3(pt(A, la * v), pt(B, lb * v), f); p = mad(p, nr, sg * (Math.sin(t * 2 - v * 2.2 + u) * 0.05 * v * v - 0.08 * Math.sin(Math.PI * f) * v * (web > 0.5 ? 1 : 0)) * (la + lb) * 0.35); this.put(s, i, j, p, u / 4, v, 1, Math.max(smooth(0.02, 0.2, web), smooth(0.004, 0.03, finL))); }
    }
    this.normals(s);
  }
  wing(s, K, lm, pat, t, tail) {
    if (pat < 0.02) return this.hide(s); s.hid = false;
    const d = lm.aD[4], path = [lm.arm.J, lm.arm.E, lm.arm.W, d.base, d.kn, d.mid, d.tip], cl = [0]; for (let i = 1; i < 7; i++) cl.push(cl[i - 1] + len(sub(path[i], path[i - 1])));
    const T = cl[6] * pat, side = lm.side;
    for (let i = 0; i < PU; i++) {
      const x = i / (PU - 1) * T; let k = 0; while (k < 5 && x > cl[k + 1]) k++; const a = mix3(path[k], path[k + 1], clamp((x - cl[k]) / Math.max(cl[k + 1] - cl[k], 1e-6)));
      const u = i / (PU - 1), q = K.at(mix(0.88, mix(0.6, tail, pat), Math.pow(u, 0.75))), b = add(q.p, mul(q.x, -side * q.r[0] * 0.8));
      const l = len(sub(b, a));
      for (let j = 0; j < PV; j++) { const v = j / (PV - 1); let p = mix3(a, b, v); const sag = Math.sin(Math.PI * v) * l * (0.1 * u * u); p = add(p, mul(q.z, sag * 2.2)); p[1] += Math.sin(Math.PI * v) * l * 0.05 * Math.sin(t * 2.3 - u * 3); this.put(s, i, j, p, u, 0.5 + 0.35 * Math.sin(Math.PI * v), 2, smooth(0.02, 0.1, pat)); }
    }
    this.normals(s);
  }
  filament(s, f, cam, t) {
    if (!f || f.L < 0.003 || f.w < 1e-5) return this.hide(s); s.hid = false;
    let x = perp([0.3, 1, 0.2], f.d), y = cross(f.d, x), P = [];
    for (let i = 0; i < FS; i++) { const u = i / (FS - 1), a = f.A * u * f.L, ph = u * f.k - t * f.w0 + f.ph; P.push(add(add(mad(f.p, f.d, u * f.L), mul(x, a * Math.sin(ph))), add(mul(y, a * Math.cos(ph * 0.9 + 1) * f.hel), [0, -f.g * u * u * f.L, 0]))); }
    for (let i = 0; i < FS; i++) {
      const u = i / (FS - 1), T = norm(sub(P[Math.min(i + 1, FS - 1)], P[Math.max(i - 1, 0)])), sd = norm(cross(T, sub(cam, P[i]))), w = f.w * (f.taper ? 1 - u * 0.85 : 1 - Math.pow(u, 6));
      this.put(s, i, 0, mad(P[i], sd, w), 0.02, u * 0.5, 3, f.a); this.put(s, i, 1, mad(P[i], sd, -w), 0.06, u * 0.5, 3, f.a);
      const n = norm(cross(sd, T)); this.nor.set(n, (s.o + i * 2) * 3); this.nor.set(n, (s.o + i * 2 + 1) * 3);
    }
  }
  update(g, rig, cam, t) {
    const K = rig.k, bump = (p, w) => u => Math.pow(Math.max(Math.sin(Math.PI * Math.pow(u, p)), 0), w);
    const fk = g.cfF, cau = u => mix(Math.pow(u, 0.45), Math.pow(Math.sin(Math.PI * Math.min(u * 0.72, 1)), 1.2) * 1.0, fk) * (0.35 + 0.65 * smooth(0, 0.35, u));
    this.median(this.med[0], K, { a: g.cfB, b: -1, h: g.cfL * g.cfU, sw0: 28, sw1: 90, dir: 1, roll: g.cfR, prof: cau, pow: 0.7, n: 0.9 }, t);
    this.median(this.med[1], K, { a: g.cfB, b: -1, h: g.cfL * g.cfD, sw0: 28, sw1: 90, dir: -1, roll: g.cfR, prof: cau, pow: 0.7, n: 0.9 }, t);
    this.median(this.med[2], K, { a: g.d1 + g.dW, b: g.d1 - g.dW, h: g.dH, sw0: g.dS, sw1: g.dS + 25, dir: 1, prof: bump(g.dP, 0.6), n: 0.8 }, t);
    this.median(this.med[3], K, { a: g.d2 + g.d2W, b: g.d2 - g.d2W, h: g.d2H, sw0: 35, sw1: 65, dir: 1, prof: bump(0.7, 0.6), n: 0.5 }, t);
    this.median(this.med[4], K, { a: g.an + g.anW, b: g.an - g.anW, h: g.anH, sw0: 35, sw1: 65, dir: -1, prof: bump(0.7, 0.6), n: 0.5 }, t);
    for (const i of [0, 1]) {
      const L = K.limb[i], sg = i ? -1 : 1, pf = u => 0.45 + 0.55 * Math.pow(Math.sin(Math.PI * clamp(u * 0.8 + 0.16)), 0.8);
      this.fanOut(this.fan[i], L.aD, L, g.webA, g.finA, pf, t, sg); this.fanOut(this.fan[2 + i], L.lD, L, g.webL, g.finL, pf, t + 1, sg);
      this.wing(this.pat[i], K, L, g.pat, t, g.patE);
    }
    // filaments: archaeal arms, flagella on every cell, tendrils of the last drifters
    const F = [], c = K.at(0.5);
    if (g.flg > 0.004) { const q = K.at(-1); F.push({ p: q.p, d: mul(q.z, -1), L: g.flg, w: g.flgW, A: 0.13, k: 11, w0: 7, ph: 0, hel: 0.4, g: 0, a: 1, taper: 1 }); }
    if (g.arms > 0.004) for (let i = 0; i < 16; i++) { const y = 1 - (i + 0.5) / 8, r = Math.sqrt(1 - y * y), a = i * 2.4, d = norm([Math.cos(a) * r, y, Math.sin(a) * r]), e = Math.max(c.r[0], c.r[1]); F.push({ p: mad(add(c.p, mul(c.z, d[0] * e * 0.4)), d, e * 0.9), d, L: g.arms * (0.6 + 0.5 * ((i * 7) % 5) / 5), w: g.armsW, A: 0.16, k: 6, w0: 0.9, ph: i, hel: 0.7, g: 0, a: 1, taper: 1 }); }
    if (g.cil > 0.004 && K.cells) { const S = K.cells, st = Math.max(1, Math.round(S.length / 32)); for (let i = 0; i < S.length && F.length < FIL; i += st) { const v = sub(S[i].p, c.p), l = len(v), d = l > 1e-3 ? norm(v) : [-1, 0, 0]; F.push({ p: mad(S[i].p, d, S[i].r * 0.9), d, L: g.cil, w: g.armsW, A: 0.14, k: 9, w0: 6, ph: i * 1.3, hel: 0.5, g: 0, a: smooth(0.004, 0.05, g.cil), taper: 1 }); } }
    if (g.ten > 0.004) for (let i = 0; i < 18; i++) { const u = i / 17, q = K.at(mix(g.tenA, g.tenB, u)), a = (i % 3 - 1) * 0.75, n = add(mul(q.y, -Math.cos(a)), mul(q.x, Math.sin(a))); F.push({ p: mad(q.p, n, (Math.abs(a) > 0.1 ? q.r[0] : q.r[1]) * 0.85), d: norm(add(n, [-0.25, -0.5, 0])), L: g.ten * (0.6 + 0.55 * ((i * 11) % 7) / 7), w: g.tenW, A: 0.11, k: 7, w0: 1.1, ph: i * 1.9, hel: 0.8, g: 0.25, a: 1, taper: 1 }); }
    this.fil.forEach((s, i) => this.filament(s, F[i], cam, t));
    for (const k of ['position', 'normal', 'aF']) this.geo.attributes[k].needsUpdate = true;
  }
}
