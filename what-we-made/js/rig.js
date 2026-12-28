// Turns a genome (a flat bag of numbers) plus a life clock into a skeleton,
// a list of soft-body segments, and the ray rows that skin them.
//
// The creature is one implicit surface. Each segment is a tapered elliptical
// capsule; segments in a chain melt into one tube, and chains blend into each
// other. Nothing is swapped between stages: the same arm chain is a fin, a leg,
// an arm, a flipper and a wing.
import { add, sub, mul, mad, dot, cross, len, norm, mix3, mix, clamp, smooth, rad, perp, rotAxis, pchip } from './vec.js';

export const NT = 11, MAXSEG = 240, MAXBIN = 96, BINROWS = 8;
const HD = n => n === 'head' || n.startsWith('eye');
const TAU = Math.PI * 2, Y = [0, 1, 0], X = [1, 0, 0];

export const PATCHES = (() => {
  const P = [];
  const add = (name, rows, cols) => P.push({ name, rows, cols });
  add('trunk', 208, 96); add('head', 248, 224); add('ear0', 32, 32); add('ear1', 32, 32); add('eye0', 48, 128); add('eye1', 48, 128);
  for (const s of [0, 1]) { add('arm' + s, 88, 40); add('palm' + s, 32, 40); for (let i = 0; i < 5; i++) add(`fing${s}${i}`, 32, 18); }
  for (const s of [0, 1]) { add('leg' + s, 96, 48); add('foot' + s, 40, 40); for (let i = 0; i < 5; i++) add(`toe${s}${i}`, 24, 16); }
  let row = 0, vert = 0;
  for (const p of P) { p.row0 = row; p.vert0 = vert; row += p.rows; vert += p.rows * p.cols; }
  P.rows = row; P.verts = vert;
  return P;
})();
const patchBy = Object.fromEntries(PATCHES.map(p => [p.name, p]));
export const NBINS = PATCHES.reduce((n, p) => n + Math.ceil(p.rows / BINROWS), 0);
{ let b = 0; for (const p of PATCHES) { p.bin0 = b; b += Math.ceil(p.rows / BINROWS); } }

// directions of a dividing embryo: a binary tree of splits
const CELLS = (() => {
  const lv = [[[0, 0, 0]]];
  let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647 - 0.5;
  for (let L = 1; L <= 5; L++) {
    const prev = lv[L - 1], out = [];
    prev.forEach((c, i) => {
      let ax = L === 1 ? [1, 0.1, 0] : L === 2 ? [0, 0.15, 1] : L === 3 ? [0, 1, 0.1] : norm([rnd(), rnd(), rnd()]);
      if (L > 3) ax = perp(ax, norm(c));
      const sp = [0, 0.5, 0.52, 0.5, 0.36, 0.28][L];
      out.push(mad(c, ax, sp), mad(c, ax, -sp));
    });
    // relax on a shell
    if (L >= 3) for (let it = 0; it < 40; it++) {
      const f = out.map(() => [0, 0, 0]);
      for (let i = 0; i < out.length; i++) for (let j = 0; j < out.length; j++) if (i !== j) {
        const d = sub(out[i], out[j]), l = Math.max(len(d), 0.05); f[i] = mad(f[i], d, 0.012 / (l * l * l) / out.length);
      }
      const R = [0, 0, 0, 0.86, 1.0, 1.08][L];
      for (let i = 0; i < out.length; i++) out[i] = mul(norm(add(out[i], f[i])), R);
    }
    lv.push(out);
  }
  return lv;
})();

export class Rig {
  constructor() {
    this.seg = new Float32Array(MAXSEG * NT * 4);
    this.rest = new Float32Array(MAXSEG * 12);
    this.rows = new Float32Array(PATCHES.rows * 4 * 4);
    this.bins = new Float32Array(NBINS * MAXBIN);
    this.n = 0; this.restMode = false; this.ang = new Float32Array(PATCHES.rows * 2); this.axs = [];
  }

  // one segment. a,b ends; x lateral axis hint; ra,rb = [side, up] radii
  s(a, b, x, ra, rb, o = {}) {
    let z = sub(b, a), L = len(z);
    z = L > 1e-5 ? mul(z, 1 / L) : (o.z || X);
    const xa = perp(x, z), i = this.n++;
    if (i >= MAXSEG) throw new Error('too many segments');
    if (this.restMode) {
      this.rest.set([a[0], a[1], a[2], z[0], z[1], z[2], xa[0], xa[1], xa[2]], i * 12);
      return i;
    }
    const D = this.seg, k = i * NT * 4, e = 1e-4;
    const m = o.m || this.mask, m2 = o.m2 || m;
    D.set([a[0], a[1], a[2], L,
      z[0], z[1], z[2], this.chain,
      xa[0], xa[1], xa[2], (o.beta || 14 / Math.max(L * L, 1e-5)) * (o.mir ? -1 : 1),
      Math.max(ra[0], e), Math.max(ra[1], e), Math.max(rb[0], e), Math.max(rb[1], e),
      o.ca ?? 1, o.cb ?? 1, Math.max(o.za ?? Math.min(ra[0], ra[1]), e), Math.max(o.zb ?? Math.min(rb[0], rb[1]), e),
      Math.max(o.k ?? 0.05, 1e-4), o.op ?? 1, o.amt ?? 0, Math.max(o.kb ?? o.k ?? 0.05, 1e-4)], k);
    D.set([m[0], m[1], m[2], m[3]], k + 36);
    // how far this segment has turned into machine at each end, and where it sits on its limb
    const T = o.T ?? this.T ?? 0; D[k + 27] = T; D[k + 31] = o.T2 ?? T; D[k + 35] = 0; D.set([o.al ?? 0, o.al2 ?? o.al ?? 0, o.reg ?? 0, 0], k + 40);
    // bounding data for culling
    this.bound[i] = { a, b, r: Math.max(ra[0], ra[1], rb[0], rb[1], o.za || 0, o.zb || 0), k: o.k ?? 0.05, mir: !!o.mir, grp: this.grp };
    return i;
  }
  nextChain() { this.chain++; }
  blob(c, z, x, r, o = {}) { this.nextChain(); const h = 0.02 * r[2]; return this.s(mad(c, z, -h), mad(c, z, h), x, [r[0], r[1]], [r[0], r[1]], { za: r[2], zb: r[2], ...o }); }

  // tube through nodes {p, r:[w,h], x}
  tube(nodes, o = {}) {
    this.nextChain(); const g0 = this.grp;
    let lmin = 1e9;
    for (let i = 0; i < nodes.length - 1; i++) lmin = Math.min(lmin, len(sub(nodes[i + 1].p, nodes[i].p)));
    const beta = o.beta || 5 / Math.max(lmin * lmin, 1e-6);
    const bend = i => {
      if (i <= 0 || i >= nodes.length - 1) return 1;
      const c = dot(norm(sub(nodes[i].p, nodes[i - 1].p)), norm(sub(nodes[i + 1].p, nodes[i].p)));
      return smooth(0.985, 0.8, c);
    };
    for (let i = 0; i < nodes.length - 1; i++) {
      const A = nodes[i], B = nodes[i + 1]; if (o.lim) this.grp = o.lim + (i < 3 ? 0 : 0.5);
      this.s(A.p, B.p, A.x, A.r, B.r, {
        ...o, beta, T: A.T ?? this.T, T2: B.T ?? this.T, al: i / (nodes.length - 1), al2: (i + 1) / (nodes.length - 1), m: A.m || o.m, m2: B.m || o.m, k: A.k ?? o.k, kb: B.k ?? o.k, ca: bend(i), cb: bend(i + 1),
        za: i === 0 ? (o.zA ?? Math.min(A.r[0], A.r[1])) : Math.min(A.r[0], A.r[1]), zb: i === nodes.length - 2 ? (o.zB ?? Math.min(B.r[0], B.r[1])) : Math.min(B.r[0], B.r[1])
      });
    }
    this.grp = g0;
  }

  // ray rows along a node path. dens = extra density at [start, end]
  patch(name, nodes, o = {}) {
    if (this.restMode) return;
    const P = patchBy[name], N = nodes.length, R = this.rows, W = PATCHES.rows;
    const fr = nodes.map((n, i) => {
      const z = norm(sub(nodes[Math.min(i + 1, N - 1)].p, nodes[Math.max(i - 1, 0)].p));
      const x = perp(n.x, z); return { p: n.p, x, y: cross(z, x), z, r: n.r };
    });
    const cum = [0]; for (let i = 1; i < N; i++) cum.push(cum[i - 1] + len(sub(nodes[i].p, nodes[i - 1].p)));
    const La = cum[N - 1], Ra = Math.max(nodes[0].r[0], nodes[0].r[1]), Rb = Math.max(nodes[N - 1].r[0], nodes[N - 1].r[1]);
    const [da, db] = o.dens || [1, 1], ha = Math.PI / 2 * Ra * da, hb = Math.PI / 2 * Rb * db, T = ha + La + hb;
    const reach = o.reach || 1.5, pad = o.pad || 0;
    let c = 0;
    for (let j = 0; j < P.rows; j++) {
      const u = j / (P.rows - 1) * T;
      let f, tilt = 0, g;
      if (u < ha) { g = 0; f = fr[0]; tilt = -(1 - u / ha) * Math.PI / 2; }
      else if (u > ha + La) { f = fr[N - 1]; tilt = (u - ha - La) / hb * Math.PI / 2; if (o.warp) tilt = o.warp(tilt / (Math.PI / 2)) * Math.PI / 2; }
      else {
        const s = u - ha; while (c < N - 2 && s > cum[c + 1]) c++;
        const t = clamp((s - cum[c]) / Math.max(cum[c + 1] - cum[c], 1e-6)), A = fr[c], B = fr[c + 1];
        f = { p: mix3(A.p, B.p, t), x: mix3(A.x, B.x, t), y: mix3(A.y, B.y, t), z: mix3(A.z, B.z, t), r: [mix(A.r[0], B.r[0], t), mix(A.r[1], B.r[1], t)] };
      }
      const ct = Math.cos(tilt), st = Math.sin(tilt), rm = Math.max(f.r[0], f.r[1], 1e-5);
      const sx = f.r[0] / rm * ct, sy = f.r[1] / rm * ct;
      const i = P.row0 + j, put = (row, a, w) => { const k = (row * W + i) * 4; R[k] = a[0]; R[k + 1] = a[1]; R[k + 2] = a[2]; R[k + 3] = w; };
      put(0, f.p, rm * reach + pad);
      put(1, mul(f.x, sx), P.bin0 + Math.floor(j / BINROWS));
      put(2, mul(f.y, sy), rm);
      put(3, mul(f.z, st), o.off ? 0 : 1);
      this.ang[i * 2] = Math.atan2(Math.min(sx, sy), st); this.ang[i * 2 + 1] = Math.atan2(Math.max(sx, sy), st);
      this.axs[i] = f.z;
    }
    this.used[name] = !o.off;
  }

  solve(g, clock, restPass) {
    this.restMode = restPass; this.n = 0; this.chain = 0; this.grp = 0;
    if (!restPass) { this.bound = []; this.used = {}; }
    this.mask = [1, 0, 0, 0]; this.T = 0;
    const ph = restPass ? 0 : clock.gait, sw = restPass ? 0 : 1, br = restPass ? 0 : Math.sin(clock.t * 1.7) * g.breath;
    const bob = g.walk * sw * Math.cos(ph * TAU * 2) * g.bob;
    const K = this.k = {}; // landmarks for the rest of the scene

    // ---- axial chain ------------------------------------------------------
    const hip = [0, g.hipY - bob + (sw ? Math.sin(clock.t * 0.9) * g.hover : 0), 0];
    const NTAIL = 11, NTOR = 10, NNECK = 4;
    const wave = s => { // s: distance ahead of the shoulders, negative toward the tail
      const total = g.Lt + g.Lq + g.Ln, u = clamp((g.Lt - s) / total + 0.12, 0, 1.2);
      const A = g.und * mix(g.undH, 1, u * u) * sw;
      return A * Math.sin(u * TAU * g.undK - clock.swim * TAU);
    };
    const dirAt = (th, w) => {
      const c = Math.cos(w * (1 - g.undV)), sn = Math.sin(w * (1 - g.undV)), t = th + w * g.undV;
      return [Math.cos(t) * c, Math.sin(t) * c, sn];
    };
    const tor = [], neck = [], tail = [];
    let p = hip; const dl = g.Lt / NTOR;
    const thT = u => rad(mix(g.aPel, g.aChe, u) + g.lord * Math.sin(u * TAU));
    tor.push({ p, s: 0, z: dirAt(thT(0), wave(0)) });
    for (let i = 0; i < NTOR; i++) { const u = (i + 0.5) / NTOR, z = dirAt(thT(u), wave(u * g.Lt)); p = mad(p, z, dl); tor.push({ p, s: (i + 1) / NTOR, z }); }
    const dn = g.Ln / NNECK;
    for (let i = 0; i < NNECK; i++) { const u = (i + 0.5) / NNECK, z = dirAt(rad(mix(g.aChe, g.aNek, smooth(0, 0.7, u))), wave(g.Lt + u * g.Ln) + (sw ? Math.sin(clock.t * 0.37) * g.look * 0.3 * u : 0)); p = mad(p, z, dn); neck.push({ p, s: 1 + (i + 1) / NNECK, z }); }
    p = hip; const dq = g.Lq / NTAIL;
    for (let i = 0; i < NTAIL; i++) {
      const u = (i + 0.5) / NTAIL, th = rad(g.aPel + mix(g.aT0, g.aT1, u)), z = dirAt(th, wave(-u * g.Lq) + g.tWag * sw * Math.sin(clock.t * 1.3 - u * 2.5) * u);
      p = mad(p, z, -dq); tail.push({ p, s: -(i + 1) / NTAIL, z });
    }
    const all = [...tail.reverse(), ...tor, ...neck];
    const XS = [-1, -0.55, -0.12, 0, 0.32, 0.72, 1, 1.5, 2];
    const WS = [g.w0, g.w1, g.w2, g.w3, g.w4, g.w5 + br, g.w6, g.w7, g.w8], HS = [g.h0, g.h1, g.h2, g.h3, g.h4, g.h5 + br, g.h6, g.h7, g.h8];
    for (const A of [WS, HS]) { A[1] = Math.max(A[1], A[0]); A[2] = Math.max(A[2], A[1]); } // tails taper
    const OS = [0, 0, 0, 0, g.o4, g.o5, g.o6, 0, 0];
    const LAT = [0, 0, -1];
    const nodes = all.map((n, i) => {
      const z = n.z, x = perp(LAT, z), y = cross(z, x);
      return { p: mad(n.p, y, pchip(XS, OS, n.s)), r: [pchip(XS, WS, n.s), pchip(XS, HS, n.s)], x, y, z, s: n.s };
    });
    const at = s => { let i = 0; while (i < nodes.length - 2 && s > nodes[i + 1].s) i++; const A = nodes[i], B = nodes[i + 1], t = clamp((s - A.s) / (B.s - A.s)); return { p: mix3(A.p, B.p, t), x: norm(mix3(A.x, B.x, t)), y: norm(mix3(A.y, B.y, t)), z: norm(mix3(A.z, B.z, t)), r: [mix(A.r[0], B.r[0], t), mix(A.r[1], B.r[1], t)] }; };
    K.nodes = nodes; K.at = at;
    const cl = g.cloth;
    nodes.forEach(n => { n.m = [n.s > 1.6 ? g.headFur : 1, 0, cl * smooth(mix(0.35, 1.32, g.shirt), mix(0.25, 1.1, g.shirt), n.s), 0]; });
    // resample evenly so the tube stays smooth whatever the proportions
    const LL_ = [0]; for (let i = 1; i < nodes.length; i++) LL_.push(LL_[i - 1] + len(sub(nodes[i].p, nodes[i - 1].p)));
    const NS = 30, even = []; { let j = 0; const tot = LL_[LL_.length - 1]; for (let i = 0; i <= NS; i++) { const d = tot * i / NS; while (j < nodes.length - 2 && d > LL_[j + 1]) j++; const t = clamp((d - LL_[j]) / Math.max(LL_[j + 1] - LL_[j], 1e-6)), A = nodes[j], B = nodes[j + 1]; even.push({ p: mix3(A.p, B.p, t), x: norm(mix3(A.x, B.x, t)), r: [mix(A.r[0], B.r[0], t), mix(A.r[1], B.r[1], t)], m: A.m.map((v, c) => mix(v, B.m[c], t)) }); } }
    const evL = LL_[LL_.length - 1] / NS;
    // a radius can only fall away as fast as a cone, so a body never pinches into two
    for (const [a, b, d] of [[1, NS + 1, -1], [NS - 1, -1, 1]]) for (let i = a; i !== b; i -= d) for (const c of [0, 1]) even[i].r[c] = Math.max(even[i].r[c], even[i + d].r[c] - 0.72 * evL);
    even.forEach((n, i) => { n.T = clamp(g.tT * 1.5 - Math.abs(i / NS - 0.62) * 0.9 * (1 - g.tT * 0.4), 0, 1.2); });
    this.T = clamp(g.tT * 1.5 - 0.2, 0, 1.2);
    this.tube(even, { reg: 1, k: g.kT, beta: 2.6 / Math.max(evL, 0.2 * Math.max(...even.map(n => n.r[1]))) ** 2, zA: Math.max(g.w0, g.h0) * g.zTail, zB: Math.max(g.w8, g.h8) * g.zNose });
    this.patch('trunk', nodes, { reach: g.reachT, pad: 0.06, dens: [1, 1 + g.cellD * 0.2] });

    // dividing cells
    if (g.div > 0.01 && g.melt < 0.97) {
      const L = Math.min(5, Math.ceil(g.div)), f = smooth(0, 1, g.div - (L - 1)), A = CELLS[L - 1], B = CELLS[L], c = at(0.5);
      K.cells = [];
      const jit = sw ? 0.03 : 0;
      for (let i = 0; i < B.length; i++) {
        const q = mix3(A[i >> 1], B[i], f), r = g.cR * Math.pow(0.5, (L - 1 + f) / 3.6) * (1 - 0.72 * (1 - (1 - g.melt) ** 2));
        const w = 1 + jit * Math.sin(clock.t * 1.4 + i * 1.7);
        const m = 1 - (1 - g.melt) ** 2, sq = 1 - 0.8 * m, P = add(c.p, mul(add(add(mul(c.z, q[0] * (1 + 0.7 * m)), mul(c.y, q[1] * sq)), mul(c.x, q[2] * sq)), g.cR * g.cS * w));
        K.cells.push({ p: P, r });
        this.blob(P, c.z, c.x, [r, r, r], { k: (0.32 + 1.2 * g.melt) * r * clamp(f * 2 + (L > 1 ? 0 : 0.05)) + 0.004 });
      }
    } else K.cells = null;

    // trunk muscle and fat masses
    const T = (s, l, u, side) => { const f = at(s); return { f, p: add(f.p, add(mul(f.x, -side * l * f.r[0]), mul(f.y, u * f.r[1]))) }; };
    for (const side of [1, -1]) {
      if (g.pec > 0.003) { const { f, p } = T(0.78, 0.46, -0.62, side); this.mask = [1, 0, cl * g.shirt, 0]; this.blob(p, f.z, f.x, [g.pec * 1.25, g.pec * 0.62, g.pec * 1.0], { k: g.pec * 0.9 }); }
      if (g.trap > 0.003) { const { f, p } = T(1.06, 0.5, 0.35, side); this.mask = [1, 0, cl * g.shirt * 0.6, 0]; this.blob(p, f.z, f.x, [g.trap * 1.5, g.trap, g.trap * 1.1], { k: g.trap * 1.2 }); }
      if (g.glut > 0.003) { const { f, p } = T(-0.02, 0.48, 0.55, side); this.mask = [1, 0, cl, 0]; this.blob(p, f.z, f.x, [g.glut * 0.95, g.glut * 0.9, g.glut * 1.15], { k: g.glut * 0.8 }); }
    }

    this.T = 0;
    // ---- limbs ------------------------------------------------------------
    const gaitPt = off => {
      const c = ((ph + off) % 1 + 1) % 1, d = g.duty;
      if (!sw) return { x: 0, y: 0, l: 0 };
      if (c < d) return { x: g.stride * (0.5 - c / d), y: 0, l: smooth(0.62, 1, c / d) };
      const u = (c - d) / (1 - d); return { x: g.stride * (-0.5 + smooth(0, 1, u)), y: Math.sin(Math.PI * u) * g.lift, l: 1 - smooth(0, 0.55, u) - 0.35 * smooth(0.6, 1, u) };
    };
    K.limb = {};
    // a limb converts from its far end toward the body
    const front = (T, i) => T < 0.002 ? 0 : clamp((T * 1.45 - (1 - i)) / 0.45, 0, 1.2);
    for (const side of [1, -1]) {
      const si = side > 0 ? 0 : 1, out = [0, 0, side], med = [0, 0, -side];
      const limb = (A) => {
        const f = at(A.s), J = add(f.p, add(mul(f.x, -side * A.z), mul(f.y, A.y)));
        const gp = gaitPt(A.off), wv = sw ? Math.sin(ph * TAU + A.sph) : 0, fl = sw ? Math.sin(clock.swim * TAU + A.fph) : 0;
        const P = rad(A.P + A.Sw * wv + A.FlP * fl), S = rad(A.S + A.Fl * fl);
        const dF = [Math.sin(P) * Math.cos(S), -Math.cos(P) * Math.cos(S), side * Math.sin(S)];
        const LL = A.L1 + A.L2;
        const free = mad(J, dF, LL * A.R);
        // planted end: ball of the foot or hand on the ground
        const lift = A.pitch + A.heel * gp.l, pr = rad(lift), toe = rad(A.toeOut);
        const fw = [Math.cos(toe), 0, side * Math.sin(toe)];
        const ball = [J[0] + A.fx + gp.x * A.str, A.gy + gp.y, side * A.stz + J[2] * 0.0];
        const plantDir = [fw[0] * Math.cos(pr), -Math.sin(pr), fw[2] * Math.cos(pr)];
        const plantA = mad(ball, plantDir, -A.LH);
        const W = clamp(A.W);
        const tgt = mix3(free, plantA, W);
        // two-bone reach
        let d = sub(tgt, J), l = len(d); const mx = LL * 0.995; if (l > mx) { d = mul(d, mx / l); l = mx; } l = Math.max(l, Math.abs(A.L1 - A.L2) + 1e-3 * LL + 1e-5);
        const dz = norm(d), ca = clamp((A.L1 * A.L1 + l * l - A.L2 * A.L2) / (2 * A.L1 * l), -1, 1), sa = Math.sqrt(1 - ca * ca);
        const pole = perp(A.pole, dz);
        const E = add(J, add(mul(dz, A.L1 * ca), mul(pole, A.L1 * sa))), Wp = mad(J, dz, l);
        const lo = norm(sub(Wp, E));
        const hP = rad(A.hP + A.FlH * (sw ? Math.sin(clock.swim * TAU + A.fph - 1.1) : 0));
        const freeH = norm(add(mul(lo, Math.cos(hP)), mul(perp(A.hBend, lo), Math.sin(hP))));
        const hd = norm(mix3(freeH, plantDir, W)), tw = rad(A.tw);
        const wAx = perp(mix3(add(mul(med, Math.cos(tw)), mul(A.twd, Math.sin(tw))), med, W), hd);
        return { J, E, W: Wp, hd, wAx, pole, gp, f };
      };
      const chain = (L, R, mk) => { // R: [root, bulge1, mid, bulge2, end] radii, each with flattening
        const u = norm(sub(L.E, L.J)), v = norm(sub(L.W, L.E)), xh = cross(L.pole, u), fl = R.fl;
        const n = (p, r, z, i) => ({ p, r: [r * mix(1, 1.0 + fl, i), r * mix(1, 1 - fl * 0.55, i)], x: i > 0.55 ? perp(mix3(xh, L.wAx, i), z) : perp(xh, z), m: mk && mk(i) });
        if (dot(xh, L.wAx) < 0) { /* keep the twist short */ }
        const xw = dot(perp(xh, v), perp(L.wAx, v)) < 0 ? mul(L.wAx, -1) : L.wAx, L2 = { ...L, wAx: xw };
        const nn = (p, r, z, i) => ({ p, r: [r * mix(1, 1 + fl, i), r * mix(1, 1 - fl * 0.55, i)], x: perp(mix3(xh, L2.wAx, i), z), m: mk && mk(i) });
        const out_ = [nn(L.J, R.r0, u, 0), nn(mix3(L.J, L.E, 0.42), R.r1, u, 0), nn(mix3(L.J, L.E, 0.8), mix(R.r1, R.r2, 0.72), u, 0.05), nn(L.E, R.r2, norm(add(u, v)), 0.12),
        nn(mix3(L.E, L.W, 0.28), R.r3, v, 0.3), nn(mix3(L.E, L.W, 0.66), mix(R.r3, R.r4, 0.62), v, 0.65), nn(L.W, R.r4, v, 1)];
        out_.forEach((n, i) => { n.k = i < 2 ? R.k : i === 2 ? mix(R.k, R.k1, 0.6) : R.k1; }); return out_;
      };
      const digits = (A, L, end, W, H, kind) => {
        const rx = side > 0 ? L.wAx : mul(L.wAx, -1), nrm = cross(L.hd, rx), res = []; // nrm: back of hand
        const prof = A.prof, down = mul(nrm, -1);
        for (let i = 0; i < 5; i++) {
          const o = (2 - i) / 2, th = i === 0 ? A.thB : 0;
          const base = add(mad(end, L.wAx, o * W * 0.8 * (1 + th * 0.25)), mul(L.hd, -A.LH * 0.62 * th - Math.abs(o) * W * 0.18 * (1 - th)));
          const spr = rad(o * A.dS + (i === 0 ? A.thA : 0)), ln = A.dL * prof[i] * (i === 0 ? mix(1, 0.9, th) : 1), r = A.dR * [1.12, 1, 1.03, 1, 0.88][i] * (i === 0 ? A.thR : 1);
          let dr = norm(add(mul(L.hd, Math.cos(spr)), mul(L.wAx, Math.sin(spr)))), q = base;
          // plantar contact keeps digits level with the ground
          const flat = norm([L.hd[0], 0, L.hd[2]]), drG = norm(add(mul(flat, Math.cos(spr)), mul(perp(L.wAx, flat), Math.sin(spr))));
          dr = norm(mix3(dr, drG, clamp(A.W) * A.dig));
          const ax = norm(cross(dr, down)), cu = rad(A.dC * (i === 0 ? 0.6 : 1) + (sw && !A.W ? 3 * Math.sin(clock.t * 0.8 + i) : 0) * (1 - clamp(A.W)));
          const cq = i === 0 && th > 0 ? 0.6 : 1, nds = [{ p: q, r: [r * 1.05, r * 0.98], x: rx }];
          const sg = [0.46, 0.32, 0.22]; let dd = dr;
          sg.forEach((fr, j) => { dd = rotAxis(dd, ax, cu * cq * (j === 0 ? 0.55 : 1)); q = mad(q, dd, ln * fr); const t = [0.94, 0.88, mix(0.8, 0.5, A.taper)][j]; nds.push({ p: q, r: [r * t, r * t * 0.92], x: rx, m: j === 2 ? [0, 0.35, 0, 0] : undefined }); });
          const cw = rotAxis(dd, ax, rad(A.clawC));
          res.push({ base, tip: q, dir: dd, nrm, r, ln, mid: nds[2].p, kn: nds[1].p });
          if (r > 0.002 && ln > 0.004) {
            this.mask = [A.dF, 0.25, 0, 0]; this.T = clamp(A.T * 1.35);
            this.tube(nds, { reg: 4, k: r * 1.1, beta: 14 / Math.pow(ln * 0.24, 2) });
            const cl0 = A.claw * r;
            this.mask = [0, 0, 0, 1]; this.nextChain();
            const nb = add(mad(q, dd, r * mix(0.05, 0.3, A.taper)), mul(nrm, r * 0.42));
            this.s(nb, mad(nb, cw, cl0 + r * 0.25), rx, [r * mix(0.74, 0.42, A.taper), r * mix(0.26, 0.42, A.taper)], [r * mix(0.7, 0.1, A.taper), r * mix(0.2, 0.12, A.taper)], { k: r * 0.12 });
            this.patch(`${kind}${si}${i}`, [...nds, { p: mad(nds[3].p, cw, cl0 * 0.6), r: mul(nds[3].r, 0.7), x: rx }], { reach: 1.5, pad: r * 0.5 });
          } else this.patch(`${kind}${si}${i}`, nds, { off: true });
        }
        return res;
      };
      // arm = pectoral fin = foreleg = wing
      const aA = { s: g.sArm, z: g.zArm, y: g.yArm, off: side > 0 ? 0.25 : 0.75, sph: side > 0 ? Math.PI : 0, fph: g.flSym > 0.5 ? 0 : side > 0 ? 0 : Math.PI, T: side > 0 ? g.tA : g.tB, P: g.aP + (side > 0 ? g.xP : 0), S: g.aS + (side > 0 ? g.xS : 0), R: g.aR + (side > 0 ? g.xR : 0), Sw: g.aSw * (side > 0 ? 1 - g.xSw : 1), Fl: g.aFl, FlP: g.aFlP, FlH: g.aFlH, L1: g.a1, L2: g.a2, LH: g.aH, W: g.aW, pitch: g.aPit, heel: g.aHeel, toeOut: g.aToe, fx: g.aFx, stz: g.aStz, gy: g.gy, str: 1, hP: g.aHp, hBend: X, tw: g.aTw + (side > 0 ? g.xTw : 0), twd: side > 0 ? norm([1 - g.xUp, g.xUp, 0]) : X, pole: norm([-(1 - g.aSpr), g.aPolY, side * g.aSpr]), prof: [g.aThL, 0.93, 1.04, 0.96, 0.76], thB: g.aThB, thA: g.aThA, thR: g.aThR, dL: g.aDL, dR: g.aDR, dS: g.aDS * (side > 0 ? 1 - 0.75 * g.xGr : 1), dC: g.aDC + (side > 0 ? g.xDC : 0), claw: g.claw, clawC: g.clawC, taper: g.taper, dF: 0.35, dig: 1 };
      const aL = limb(aA);
      const clA = i => [1, 0, cl * g.shirt * (i < 0.02 ? 1 : 0), 0];
      const aN = chain(aL, { r0: g.aR0, r1: g.aR1, r2: g.aR2, r3: g.aR3, r4: g.aR4, fl: g.aFla, k: g.kA, k1: Math.min(g.kA, g.aR4 * 0.5 + 0.002) }, clA);
      const armOn = g.a1 + g.a2 > 0.01 && g.aR1 > 0.002;
      if (armOn) {
        this.mask = [1, 0, 0, 0]; this.grp = 1 + si; this.tube(aN.map((n, i) => ({ ...n, T: front(aA.T, i / 6) })), { reg: 2, k: g.kA, lim: 1 + si }); this.patch('arm' + si, aN, { reach: 1.45, pad: g.kA * 0.35 });
        if (g.delt > 0.003) { this.T = front(aA.T, 0.1); this.grp = 0; this.mask = [1, 0, cl * g.shirt, 0]; this.blob(mad(add(aL.J, mul(out, g.delt * 0.28)), Y, g.delt * 0.05), norm(sub(aL.E, aL.J)), X, [g.delt * 0.85, g.delt * 0.8, g.delt * 1.25], { k: g.delt * 0.7 }); }
      } else this.patch('arm' + si, aN, { off: true });
      this.grp = 1.5 + si;
      const hend = mad(aL.W, aL.hd, g.aH), hx = side > 0 ? aL.wAx : mul(aL.wAx, -1);
      const hN = [{ p: aL.W, r: [mix(g.aR4, g.aHW, 0.45), mix(g.aR4, g.aHT, 0.6)], x: hx }, { p: mad(aL.W, aL.hd, g.aH * 0.5), r: [g.aHW * 0.95, g.aHT * 1.05], x: hx }, { p: hend, r: [g.aHW, g.aHT * 0.8], x: hx }];
      if (armOn && g.aHW > 0.002) { this.mask = [0.6, 0.15, 0, 0]; this.T = clamp(aA.T * 1.35); this.tube(hN, { reg: 6, k: g.aHT * 1.3, zB: g.aHT * 0.8 }); this.patch('palm' + si, hN, { reach: 1.4, pad: g.aHT * 0.4 }); } else this.patch('palm' + si, hN, { off: true });
      const aD = digits(aA, aL, hend, g.aHW, g.aHT, 'fing');

      this.grp = 0;
      // leg = pelvic fin = flipper
      const lA = { s: g.sLeg, z: g.zLeg, y: g.yLeg, off: side > 0 ? 0 : 0.5, sph: side > 0 ? 0 : Math.PI, fph: g.flSym > 0.5 ? 0.6 : side > 0 ? Math.PI : 0, T: side > 0 ? g.tL : g.tM, P: g.lP, S: g.lS, R: g.lR, Sw: g.lSw, Fl: g.lFl, FlP: g.lFlP, FlH: g.lFl + g.lFlP * 1.2, L1: g.l1, L2: g.l2, LH: g.lH, W: g.lW, pitch: g.lPit, heel: g.lHeel, toeOut: g.lToe, fx: g.lFx, stz: g.lStz, gy: g.gy, str: 1, hP: g.lHp, hBend: [1, 0.2, 0], tw: g.lTw, twd: X, pole: norm([(1 - g.lSpr), 0.0, side * g.lSpr]), prof: [g.lThL, 0.92, 0.95, 0.86, 0.72], thB: g.lThB, thA: g.lThA, thR: g.lThR, dL: g.lDL, dR: g.lDR, dS: g.lDS, dC: g.lDC, claw: g.claw, clawC: g.clawC, taper: g.taper, dF: 0.35, dig: 1 };
      this.T = 0;
      const lL = limb(lA), legOn = g.l1 + g.l2 > 0.01 && g.lR1 > 0.002;
      const lN = chain(lL, { r0: g.lR0, r1: g.lR1, r2: g.lR2, r3: g.lR3, r4: g.lR4, fl: g.lFla, k: g.kL, k1: Math.min(g.kL, g.lR4 * 0.5 + 0.002) }, i => [1, 0, cl * (i < 0.05 ? 1 : i < 0.2 ? smooth(0.5, 1, g.shirt) : 0), 0]);
      if (legOn) {
        this.mask = [1, 0, 0, 0]; this.grp = 3 + si; this.tube(lN.map((n, i) => ({ ...n, T: front(lA.T, i / 6) })), { reg: 3, k: g.kL, lim: 3 + si }); this.patch('leg' + si, lN, { reach: 1.45, pad: g.kL * 0.35 });
        if (g.calf > 0.003) { this.T = front(lA.T, 0.7); this.grp = 3.5 + si; this.mask = [1, 0, 0, 0]; const cz = norm(sub(lL.W, lL.E)), c = add(mix3(lL.E, lL.W, 0.3), mul(lL.pole, -g.calf * 0.55)); this.blob(c, cz, out, [g.calf * 0.92, g.calf * 0.85, g.calf * 1.9], { k: g.calf * 0.8 }); }
        this.grp = 3 + si; if (g.quad > 0.003) { this.T = front(lA.T, 0.25); this.mask = [1, 0, cl, 0]; const cz = norm(sub(lL.E, lL.J)), c = add(mix3(lL.J, lL.E, 0.45), mul(lL.pole, g.quad * 0.4)); this.blob(c, cz, out, [g.quad, g.quad * 0.8, g.quad * 2.1], { k: g.quad * 0.9 }); }
      } else this.patch('leg' + si, lN, { off: true });
      this.grp = 3.5 + si;
      const fend = mad(lL.W, lL.hd, g.lH), fx = side > 0 ? lL.wAx : mul(lL.wAx, -1);
      const heel = add(mad(lL.W, lL.hd, -g.heel), mul(norm(sub(lL.W, lL.E)), g.heel * 0.55));
      const fN = [{ p: heel, r: [mix(g.lR4, g.lHW, 0.45), mix(g.lR4, g.lHT, 0.4)], x: fx }, { p: mad(mix3(lL.W, heel, 0.25), lL.hd, g.lH * 0.4), r: [g.lHW * 0.82, g.lHT * 1.15], x: fx }, { p: fend, r: [g.lHW, g.lHT * 0.8], x: fx }];
      if (legOn && g.lHW > 0.002) { this.mask = [0.6, 0.15, 0, 0]; this.T = clamp(lA.T * 1.35); this.tube(fN, { reg: 7, k: g.lHT * 1.2, zB: g.lHT * 0.8 }); this.patch('foot' + si, fN, { reach: 1.45, pad: g.lHT * 0.5 }); } else this.patch('foot' + si, fN, { off: true });
      const lD = digits(lA, lL, fend, g.lHW, g.lHT, 'toe');
      this.grp = 0; this.T = 0;
      K.limb[si] = { arm: aL, leg: lL, hand: hend, foot: fend, aD, lD, side };
    }

    this.head(g, clock, nodes[nodes.length - 1], sw, K);
    if (!restPass) this.cull(g);
  }

  head(g, clock, nk, sw, K) {
    const hs = g.hs, pitch = rad(g.aHd) + (sw ? Math.sin(clock.t * 0.61) * g.look * 0.25 : 0), yaw = (sw ? Math.sin(clock.t * 0.37 + 0.5) * g.look : 0) + Math.atan2(nk.z[2], Math.hypot(nk.z[0], nk.z[1])) * g.yawF;
    const F = [Math.cos(pitch) * Math.cos(yaw), Math.sin(pitch), Math.cos(pitch) * Math.sin(yaw)], S = perp([0, 0, -1], F), U = cross(F, S);
    const c0 = add(nk.p, add(mul(F, g.hX * hs), mul(U, g.hY * hs)));
    const P = (f, u, l = 0) => add(c0, add(mul(F, f * hs), add(mul(U, u * hs), mul(S, l * hs))));
    K.head = { c: c0, F, U, S, hs, on: hs > 0.01 };
    if (!sw || !this.restMode) this.hc = c0, this.hsd = S;
    if (hs < 0.004) { this.patch('head', [{ p: c0, r: [.01, .01], x: S }, { p: mad(c0, F, .01), r: [.01, .01], x: S }], { off: true }); this.earPatches(null); this.lidPatches(null); K.eyes = null; return; }
    this.T = clamp(g.tH * 1.1);
    const M = this.mask, fur = g.headFur, fa = g.faceFur;
    const seg = (a, b, ra, rb, o = {}) => { this.nextChain(); const pa = P(...a), pb = P(...b); this.s(pa, pb, o.x || (dot(cross(norm(sub(pb, pa)), S), U) < 0 ? mul(S, -1) : S), mul(ra, hs), mul(rb, hs), { ...o, k: (o.k ?? 0.2) * hs, za: o.za !== undefined ? o.za * hs : undefined, zb: o.zb !== undefined ? o.zb * hs : undefined, amt: (o.amt || 0) * hs, z: F, reg: 5 }); };
    const ell = (c, r, o = {}) => seg([c[0] - 0.01, c[1], c[2] || 0], [c[0] + 0.01, c[1], c[2] || 0], [r[2], r[1]], [r[2], r[1]], { za: r[0], zb: r[0], ...o });
    const scalp = [1 + g.scalp, 0, 0, 0], face = [fa, 0, 0, 0], bare = [0, 1, 0, 0];

    // braincase, forehead
    seg([-0.01, g.cY], [0.01, g.cY], [g.cW, g.cH], [g.cW, g.cH], { za: g.cB, zb: g.cF, k: g.kH, m: scalp });
    if (g.foR > 0.01) ell([g.foX, g.foY], [g.foR, g.foR, g.foR * 1.15], { k: 0.35, m: [Math.max(fa * 0.6 + 0.4 * (1 - g.naked), 0.35 * g.scalp * g.naked), 0, 0, 0] });
    // upper face and muzzle
    seg([g.m0, g.mY0], [g.mL, g.mY1], [g.mW0, g.mH0], [g.mW1, g.mH1], { k: g.kM, m: face, za: g.mW0 * 0.8, zb: g.mZ });
    // cheekbone, flesh of the cheek
    if (g.zyR > 0.01) seg([g.zyX, g.zyY, g.zyZ], [g.zyX - 0.55, g.zyY + 0.02, g.zyZ + 0.1], [g.zyR * 0.8, g.zyR], [g.zyR * 0.5, g.zyR * 0.6], { k: 0.3, mir: 1, m: face });
    if (g.chkR > 0.01) ell([g.chkX, g.chkY, g.chkZ], [g.chkR, g.chkR * 1.1, g.chkR * 0.8], { k: 0.32, mir: 1, m: face });
    // lower jaw: two rami meeting at the chin
    const gp = g.gape + (sw ? g.pump * (0.5 + 0.5 * Math.sin(clock.t * 2.1)) : 0), jr = rad(-gp), jv = (x, y, z) => { const dx = x - g.jX0, dy = y - g.jY0; return [g.jX0 + dx * Math.cos(jr) - dy * Math.sin(jr), g.jY0 + dx * Math.sin(jr) + dy * Math.cos(jr), z]; };
    const jm = [fa * (1 - g.beard) + g.beard * 1.0, 0, 0, 0];
    seg(jv(g.jX0, g.jY0, g.jZ0), jv(g.jL, g.jY1, g.jZ1), [g.jW0, g.jH0], [g.jW1, g.jH1], { k: g.kJ, mir: 1, m: jm, zb: g.jZe });
    // tongue and floor of the mouth keep the head solid between the jaws
    { const mx = Math.min(g.mL, g.jL), h = Math.abs(g.mY1 - g.jY1) * 0.55, y1 = (g.mY1 + g.jY1) / 2; seg([g.m0, (g.mY0 + g.jY0) / 2], [mx, y1], [g.mW0 * 0.75, Math.max(g.mH0, 0.05) * 0.8], [Math.max(g.mW1 * 0.72, 0.02), Math.max(h * 0.8, 0.02)], { k: 0.12, m: face, op: 0.2, zb: Math.min(g.mZ, g.jZe) * 0.9 }); }
    if (g.chR > 0.01) ell(jv(g.chX, g.chY, 0), [g.chR * 0.8, g.chR, g.chR * 1.25], { k: 0.2, m: jm });
    // brow ridge
    if (g.brR > 0.01) seg([g.brX, g.brY, 0.0], [g.brX - 0.22, g.brY - 0.03, g.brZ], [g.brR, g.brR * 0.9], [g.brR * 0.8, g.brR * 0.7], { k: 0.2, mir: 1, m: face });
    if (g.ebw > 0.01) { const bw = [(1 + 0.3 * g.ebw) * (1 - g.naked), 0, 0, 0], bx = g.brX + g.brR * 0.72; seg([bx + 0.02, g.brY + 0.02, 0.13], [bx - 0.1, g.brY + 0.075, g.brZ * 0.85], [0.03, 0.045], [0.022, 0.026], { k: 0.05, mir: 1, m: bw }); }
    // gill cover
    if (g.opR > 0.01) ell([g.opX, g.opY, g.opZ], [g.opR, g.opR * 1.15, g.opR * 0.3], { k: 0.1, mir: 1, m: face });
    // nose
    if (g.nsR > 0.01) {
      seg([g.nbX, g.nbY], [g.ntX - g.nsR * 0.3, g.ntY + g.nsR * 0.3], [g.nsR * 0.62, g.nsR * 0.62], [g.nsR * 0.85, g.nsR * 0.8], { k: 0.14, m: [0, 0, 0, 0] });
      seg([g.ntX - g.nsR * 4, g.ntY + g.nsR * 0.2], [g.ntX - g.nsR * 0.2, g.ntY], [g.nsR * 1.3, g.nsR * 0.95], [g.nsR * 0.72, g.nsR * 0.78], { k: 0.1, m: [0, 0, 0, 0], op: 0.3 });
      ell([g.ntX, g.ntY], [g.nsR, g.nsR * 0.9, g.nsR * 0.98], { k: 0.09, m: [0, 0.12, 0, 0] });
      ell([g.ntX - g.nsR * 0.75, g.ntY - g.nsR * 0.12, g.nsR * 1.12], [g.nsR * 0.85, g.nsR * 0.72, g.nsR * 0.58], { k: 0.07, mir: 1, m: [0, 0.1, 0, 0] });
    }
    if (g.rhR > 0.01) ell([g.rhX, g.rhY], [g.rhR * 0.8, g.rhR * 0.85, g.rhR * 1.15], { k: g.rhR * 0.6, m: bare });
    // lips
    if (g.lpR > 0.005) {
      const lm = [0, 0.95 * (1 - 0.9 * g.naked), 0, 0];
      ell([g.lpX - g.lcZ * 0.98, g.lpY, 0], [g.lcZ * 0.88, g.lcZ * 0.9, g.lcZ * 1.05], { k: 0.16, m: face, op: 0.12 });
      seg([g.lpX, g.lpY + g.lpR * 0.62, 0], [g.lpX - g.lcD, g.lpY + g.lpR * 0.1, g.lcZ], [g.lpR * 0.9, g.lpR * 0.72], [g.lpR * 0.5, g.lpR * 0.28], { k: 0.05, mir: 1, m: lm });
      seg([g.lpX - 0.015, g.lpY - g.lpR * 0.72, 0], [g.lpX - g.lcD, g.lpY - g.lpR * 0.1, g.lcZ], [g.lpR, g.lpR * 0.9], [g.lpR * 0.5, g.lpR * 0.28], { k: 0.05, mir: 1, m: lm });
    }
    // eyes: socket, lids, opening
    K.eyes = null;
    if (g.eR > 0.006) {
      const blink = sw ? smooth(0.965, 1, Math.sin(clock.t * 0.83) * 0.5 + 0.5 + 0.03 * Math.sin(clock.t * 5.1)) * g.blink : 0;
      const ga = rad(g.eA), gd = [Math.cos(ga), g.eU, Math.sin(ga)], E = [g.eX, g.eY, g.eZ], r = g.eR;
      if (g.eS > 0.01) ell([E[0] + gd[0] * r * 0.8, E[1], E[2] + gd[2] * r * 0.8], [r * 1.25, r * 1.1, r * 1.5].map(v => v * (0.75 + g.eS * 0.5)), { k: 0.16, op: -1, mir: 1 });
      const W = v => norm(add(add(mul(F, v[0]), mul(U, v[1])), mul(S, v[2]))), gW = W(gd), gW2 = W([gd[0], gd[1], -gd[2]]);
      this.nextChain(); const lr = r * mix(1.02, 1.17, g.lid) * hs, e0 = P(...E), lm = [fa * 0.5, 0.18, 0, 0];
      this.s(mad(e0, gW, -0.01 * hs), mad(e0, gW, 0.01 * hs), U, [lr, lr], [lr, lr], { za: lr, zb: lr, k: r * hs * mix(0.25, 0.7, g.lid), mir: 1, m: lm });
      this.nextChain(); const ap = Math.max(g.eO * (1 - blink), 0.02), oc = mad(mad(e0, gW, r * hs * 1.05), U, -g.eLow * r * hs);
      const tilt = rad(g.eT), hx = perp(cross(U, gW), gW), wx = rotAxis(hx, gW, tilt);
      this.s(mad(oc, gW, -0.01 * hs), mad(oc, gW, 0.01 * hs), wx, [r * hs * g.eW, r * hs * ap], [r * hs * g.eW, r * hs * ap], { za: r * hs * mix(0.75, 1.1, g.naked), zb: r * hs * 1.1, k: r * hs * 0.12, op: -1, mir: 1 });
      const E2 = P(E[0], E[1], -E[2]);
      this.lidPatches({ a: e0, g: gW, r: r * hs, x: hx, c: c0, S });
      K.eyes = { a: e0, b: E2, ga: gW, gb: gW2, r: r * hs, U, up: U };
    }
    if (!K.eyes) this.lidPatches(null);
    // carved lines: mouth, nostrils, gill slits, folds
    const groove = (a, b, ra, rb, w, amt, o = {}) => seg(a, b, ra, rb, { op: -2, k: w, amt, mir: 1, ...o });
    if (g.mtD > 0.001) groove([g.mtX, g.mtY, 0], [g.mcX, g.mcY, g.mcZ], [g.mtW, 0.012], [g.mtW, 0.008], g.mtT, g.mtD, { za: 0.03, zb: 0.02, x: [S[0] + F[0] * 0.01, S[1], S[2]] });
    if (g.noD > 0.001) groove([g.noX, g.noY, g.noZ], [g.noX - 0.02, g.noY + 0.01, g.noZ], [g.noR, g.noR * 0.8], [g.noR, g.noR * 0.8], g.noR * 0.8, g.noD, { za: g.noR, zb: g.noR });
    if (g.giD > 0.001) for (let i = 0; i < 5; i++) { const x = g.giX - i * g.giS; groove([x, g.giY + g.giH, g.giZ], [x - g.giH * 0.25, g.giY - g.giH, g.giZ], [0.5, 0.01], [0.5, 0.01], 0.05, g.giD * (sw ? 1 + 0.3 * Math.sin(clock.t * 2.1 - i * 0.6) : 1), { x: S }); }
    // ears
    if (g.erL > 0.01) {
      const er = [g.erX, g.erY, g.erZ], ta = rad(g.erT), fl = rad(g.erFl), long = norm(add(add(mul(U, Math.cos(ta)), mul(F, -Math.sin(ta))), mul(S, g.erO)));
      const fwd0 = perp(F, long), outw0 = cross(long, fwd0), sg = dot(outw0, S) > 0 ? 1 : -1, outw = mul(outw0, sg);
      const wx = norm(add(mul(fwd0, -Math.cos(fl)), mul(outw, Math.sin(fl)))), nn = norm(add(mul(fwd0, Math.sin(fl)), mul(outw, Math.cos(fl)))); // wx: toward the back rim; nn: face of the bowl
      const c = P(...er), L = g.erL * hs, W = g.erW * hs, th = Math.max(0.035 * hs, W * 0.2);
      const o1 = mad(mad(c, wx, W * 0.35), long, L * 0.25);
      this.mask = [g.erF, 0.3, 0, 0]; this.nextChain();
      this.s(mad(o1, long, -L * 0.5), mad(o1, long, L * 0.35), wx, [W * 0.6, th], [W * mix(1, 0.75, g.erP), th * 0.9], { za: L * 0.35, zb: L * mix(0.62, 1.0, g.erP), k: 0.07 * hs, mir: 1 });
      this.nextChain(); const o2 = add(mad(o1, nn, th * 1.15), mul(wx, -W * 0.05));
      this.s(mad(o2, long, -L * 0.35), mad(o2, long, L * 0.3), wx, [W * 0.4, th * 0.95], [W * mix(0.72, 0.5, g.erP), th * 0.85], { za: L * 0.25, zb: L * mix(0.42, 0.75, g.erP), k: 0.03 * hs, op: -1, mir: 1 });
      this.earPatches({ a: mad(o1, long, -L * 0.6), b: mad(o1, long, L * mix(0.6, 0.85, g.erP)), x: wx, r: [W * 0.85, th], c: c0, S });
      this.mask = M;
    } else this.earPatches(null);
    // skinning rays: from the back of the skull to the front of the face
    const fx = Math.max(g.hAx, g.mL - g.mZ * 1.1 - g.mH1 * 0.7), hy = mix(g.mY1 * 0.75 + g.jY1 * 0.25, g.hAy, g.naked);
    const back = P(-g.cB * 0.25, mix(g.cY * 0.9, g.hAy, g.naked)), front = P(fx, hy), midp = mix3(back, front, 0.5);
    const hn = [{ p: back, r: [g.cW * hs, g.cH * hs], x: S }, { p: midp, r: [g.cW * hs, g.cH * hs], x: S }, { p: front, r: [Math.max(g.mW1, 0.25 * g.cW) * hs, Math.max(g.mH1 + g.jH1, 0.25 * g.cH) * hs], x: S }];
    const wd = Math.max(...hn[2].r); hn[2].r = [mix(hn[2].r[0], g.cW * hs, g.naked), mix(hn[2].r[1], g.cH * hs, g.naked)];
    this.T = 0;
    this.patch('head', hn, { reach: 1.0, pad: hs * g.hReach, dens: [0.8, 1.7] });
  }
  lidPatches(e) {
    this.eyeR = e ? e.r : 0;
    for (const i of [0, 1]) {
      if (!e) { this.patch('eye' + i, [{ p: [0, 0, 0], r: [.01, .01], x: X }, { p: [0.01, 0, 0], r: [.01, .01], x: X }], { off: true }); this['eye' + i] = [0, 0, 0]; continue; }
      const fp = v => i ? mad(v, e.S, -2 * dot(sub(v, e.c), e.S)) : v, f = v => i ? mad(v, e.S, -2 * dot(v, e.S)) : v, p = fp(e.a), gd = f(e.g);
      this['eye' + i] = p;
      this.patch('eye' + i, [{ p, r: [e.r, e.r], x: f(e.x) }, { p: mad(p, gd, e.r * 0.02), r: [e.r, e.r], x: f(e.x) }], { reach: 1.9, dens: [0.12, 1] });
    }
  }
  earPatches(e) {
    for (const i of [0, 1]) {
      const z0 = { p: [0, 0, 0], r: [.01, .01], x: X };
      if (!e) { this.patch('ear' + i, [z0, { ...z0, p: [0.01, 0, 0] }], { off: true }); continue; }
      const f = v => i ? mad(v, e.S, -2 * dot(v, e.S)) : v, fp = v => i ? mad(v, e.S, -2 * dot(sub(v, e.c), e.S)) : v;
      this.patch('ear' + i, [{ p: fp(e.a), r: e.r, x: f(e.x) }, { p: fp(e.b), r: e.r, x: f(e.x) }], { reach: 1.35, pad: e.r[1] });
    }
  }

  // for each group of ray rows, list only the segments that can touch it
  cull(g) {
    const D = this.seg, n = this.n, W = PATCHES.rows, R = this.rows, B = this.bins, bd = this.bound;
    const S = this.hsd, hc = this.hc;
    this.maxBin = 0; const nTrunk = 30;
    const lm = { arm0: 1, arm1: 2, leg0: 3, leg1: 4 };
    for (const P of PATCHES) {
      const own = lm[P.name] || (/^(palm|fing)(\d)/.test(P.name) ? 1.5 + +RegExp.$2 : /^(foot|toe)(\d)/.test(P.name) ? 3.5 + +RegExp.$2 : 0);
      const nb = Math.ceil(P.rows / BINROWS);
      for (let b = 0; b < nb; b++) {
        const o = (P.bin0 + b) * MAXBIN; let m = 0;
        // a limb's far end never fuses with the trunk it swings past
        const see = (h, u) => own === 0 ? h % 1 === 0 : own % 1 === 0 ? (u < 0.5 ? h === 0 || Math.floor(h) === own : Math.floor(h) === own) : Math.floor(h) === Math.floor(own);
        if (this.used[P.name]) {
          const r0 = P.row0 + b * BINROWS, r1 = Math.min(r0 + BINROWS, P.row0 + P.rows) - 1;
          const a = [R[r0 * 4], R[r0 * 4 + 1], R[r0 * 4 + 2]], c = [R[r1 * 4], R[r1 * 4 + 1], R[r1 * 4 + 2]], q = mix3(a, c, 0.5);
          let rr = 0; for (let r = r0; r <= r1; r++) rr = Math.max(rr, R[r * 4 + 3]); rr += len(sub(a, c)) * 0.5;
          const qm = mad(q, S, -2 * Math.min(0, dot(sub(q, hc), S)));
          let a0 = 9, a1 = -9; for (let r = r0; r <= r1; r++) { a0 = Math.min(a0, this.ang[r * 2], this.ang[r * 2 + 1]); a1 = Math.max(a1, this.ang[r * 2], this.ang[r * 2 + 1]); }
          const ax = this.axs[(r0 + r1) >> 1], slack = HD(P.name) ? 0.12 : 0.35, sp = len(sub(a, c)) * 0.5 + 0.004;
          for (let i = 0; i < n; i++) {
            const e = bd[i]; if (!see(e.grp, b / nb)) continue;
            const pt = e.mir ? qm : q, ab = sub(e.b, e.a), t = clamp(dot(sub(pt, e.a), ab) / Math.max(dot(ab, ab), 1e-9)), rk = e.r + e.k + sp;
            if (len(sub(pt, mad(e.a, ab, t))) > rr + e.r + e.k) continue;
            // keep it only if it lies in the cone these rays sweep
            let hit = false; const La = len(ab), hl = La / 6;
            for (let j = 0; j < 3 && !hit; j++) {
              let v = sub(mad(e.a, ab, (j + 0.5) / 3), q), l = len(v), R = rk + hl;
              if (l <= R) { hit = true; break; }
              const w = Math.asin(R / l) + slack, an = Math.acos(clamp(dot(v, ax) / l, -1, 1));
              hit = an + w > a0 && an - w < a1;
              if (!hit && e.mir) { const v2 = mad(v, S, -2 * dot(add(v, sub(q, hc)), S)), l2 = len(v2), an2 = Math.acos(clamp(dot(v2, ax) / l2, -1, 1)); hit = l2 <= R || (an2 + w > a0 && an2 - w < a1); }
            }
            if (!hit && (HD(P.name) || i >= nTrunk)) continue;
            if (m >= MAXBIN - 1) { this.over = (this.over || 0) + 1; break; }
            B[o + m++] = i;
          }
        }
        B[o + m] = -1; this.maxBin = Math.max(this.maxBin, m);
      }
    }
    // rest frames follow each segment, for stable skin texture
    for (let i = 0; i < n; i++) { const k = i * NT * 4 + 24; for (let j = 0; j < 3; j++) for (let c = 0; c < 3; c++) D[k + j * 4 + c] = this.rest[i * 12 + j * 3 + c]; }
  }
}
