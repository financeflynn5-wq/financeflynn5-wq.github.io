// Procedural meshes: cars, the mannequins, trees, lamps, fragments.
import * as THREE from '../vendor/three.module.js';
import { rng } from './city.js';

class Mesh {
  constructor() { this.p = []; this.n = []; this.x = []; this.i = []; this.e = {}; }
  v(p, n, t, extra) { this.p.push(...p); this.n.push(...n); this.x.push(t); if (extra) for (const k in extra) (this.e[k] || (this.e[k] = [])).push(...extra[k]); return this.x.length - 1; }
  // grid of points f(u,v) -> [x,y,z]; normals from the surface
  grid(nu, nv, f, t, flip = false, extra) {
    const b = this.x.length, P = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) P.push(f(i / nu, j / nv));
    const at = (i, j) => P[Math.min(Math.max(j, 0), nv) * (nu + 1) + Math.min(Math.max(i, 0), nu)];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const a = at(i - 1, j), c = at(i + 1, j), d = at(i, j - 1), e = at(i, j + 1);
      const u = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], v = [e[0] - d[0], e[1] - d[1], e[2] - d[2]];
      let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; const l = Math.hypot(...n) || 1; n = n.map(q => q / l * (flip ? -1 : 1));
      const p = P[j * (nu + 1) + i]; this.v(p, n, t, extra ? extra(p) : null);
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = b + j * (nu + 1) + i, c = a + 1, d = a + nu + 1, e = d + 1; flip ? this.i.push(a, d, c, c, d, e) : this.i.push(a, c, d, c, e, d); }
  }
  box(x, y, z, a, b, c, t) { const g = new THREE.BoxGeometry(a, b, c), o = this.x.length, P = g.attributes.position, N = g.attributes.normal; for (let k = 0; k < P.count; k++) this.v([P.getX(k) + x, P.getY(k) + y, P.getZ(k) + z], [N.getX(k), N.getY(k), N.getZ(k)], t); for (const q of g.index.array) this.i.push(q + o); }
  geo(name) { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); if (name) g.setAttribute(name, new THREE.Float32BufferAttribute(this.x, 1)); for (const k in this.e) g.setAttribute(k, new THREE.Float32BufferAttribute(this.e[k], 3)); g.setIndex(this.i); return g; }
}
const lerpK = (K, x) => { for (let i = 1; i < K.length; i++) if (x <= K[i][0] || i === K.length - 1) { const a = K[i - 1], b = K[i], t = Math.min(Math.max((x - a[0]) / (b[0] - a[0]), 0), 1), s = t * t * (3 - 2 * t); return a[1] + (b[1] - a[1]) * s; } };

// Cars run along x, front towards +x, wheels on y = 0. part: 0 paint 1 glass 2 tyre 3 rim 4 headlamp 5 tail lamp 6 underside
export const CARS = [
  { name: 'saloon', L: 4.7, W: 1.84, H: 1.46, m: 1500, belt: .92, top: [[-2.35, .84], [-1.7, .98], [-1.2, .97], [1, .95], [1.9, .8], [2.35, .62]], cab: [-1.75, -.95, .35, 1.12] },
  { name: 'SUV', L: 4.8, W: 1.94, H: 1.78, m: 2100, belt: 1.08, top: [[-2.4, 1.05], [-2, 1.12], [1, 1.1], [1.9, .99], [2.4, .78]], cab: [-2.25, -1.85, .5, 1.15] },
  { name: 'bus', L: 11.6, W: 2.55, H: 3.1, m: 12500, belt: 1.35, top: [[-5.8, 1.35], [5.8, 1.35]], cab: [-5.7, -5.62, 5.3, 5.66] },
];
export function carGeo(c, hi) {
  const M = new Mesh(), nu = hi ? 26 : 8, nv = hi ? 8 : 4, hl = c.L / 2, hw = c.W / 2, bus = c.L > 8;
  const low = x => .24 + .1 * Math.pow(Math.abs(x) / hl, 6);
  const half = x => hw * (1 - (bus ? .02 : .13) * Math.pow(Math.abs(x) / hl, 5));
  for (const s of [1, -1]) M.grid(nu, nv, (u, v) => { // flank rising to the shoulder then over to the middle
    const x = -hl + c.L * u, t = lerpK(c.top, x), y0 = low(x), w = half(x); let y, z;
    if (v < .7) { const k = v / .7; y = y0 + (t - .1 - y0) * k; z = w * (1 - .05 * Math.pow(1 - k, 2) - .035 * k * k); } else { const k = (v - .7) / .3, a = k * Math.PI / 2; y = t - .1 + .1 * Math.sin(a); z = w * .965 * (k < 1 ? 1 - .12 * (1 - Math.cos(a)) : 0); if (v === 1) z = 0; }
    return [x, y, z * s]; }, 0, s > 0);
  for (const e of [1, -1]) M.grid(4, 2, (u, v) => { const x = e * hl, y0 = low(x), t = lerpK(c.top, x); return [x + e * .05 * Math.sin(v * Math.PI) - e * .01, y0 + (t - .02 - y0) * v, (u * 2 - 1) * half(x) * .97]; }, 0, e > 0);
  const [a, b, d, f] = c.cab, yb = c.belt, yt = c.H, wi = bus ? .98 : .78, X = v => [a + (b - a) * v, f + (d - f) * v];
  const side = hi ? 10 : 3;
  for (const s of [1, -1]) M.grid(side, 2, (u, v) => { const [x0, x1] = X(v); return [x0 + (x1 - x0) * u, yb - .06 + (yt - .05 - yb + .06) * v, s * hw * (.93 + (wi - .93) * v)]; }, 1, s > 0);
  for (const e of [0, 1]) M.grid(4, 2, (u, v) => { const x = X(v)[e], w = hw * (.93 + (wi - .93) * v); return [x + (e ? 1 : -1) * .07 * (1 - Math.pow(u * 2 - 1, 2)), yb - .06 + (yt - .05 - yb + .06) * v, (u * 2 - 1) * w]; }, 1, !!e);
  M.grid(hi ? 6 : 2, hi ? 6 : 2, (u, v) => { const x = b - .1 + (d - b + .2) * u, z = (v * 2 - 1) * hw * (wi + .015); const e = Math.max(Math.abs(u * 2 - 1), Math.abs(v * 2 - 1)); return [x, yt - .055 * Math.pow(e, 5), z]; }, 0, true);
  if (hi) { // pillars
    const pil = bus ? [-4, -2.4, -.8, .8, 2.4, 4] : [-.42]; for (const x of pil) for (const s of [1, -1]) M.grid(1, 2, (u, v) => [x + (u - .5) * .09, yb - .05 + (yt - yb) * v, s * (hw * (.93 + (wi - .93) * v) + .008)], 0, s > 0);
    for (const s of [1, -1]) for (const e of [0, 1]) M.grid(1, 2, (u, v) => { const x = X(v)[e]; return [x + (e ? -1 : 1) * (u * .09 - .02), yb - .05 + (yt - .03 - yb) * v, s * (hw * (.93 + (wi - .93) * v) + .008)]; }, 0, (s > 0) !== !!e);
  }
  M.box(0, .27, 0, c.L * .94, .12, c.W * .9, 6);
  const wr = bus ? .48 : .33, wx = bus ? [-3.2, 3.6] : [-c.L * .29, c.L * .31], sg = hi ? 16 : 8;
  for (const x of wx) for (const s of [1, -1]) {
    M.grid(sg, 1, (u, v) => [x + Math.cos(u * 6.2832) * wr, wr + Math.sin(u * 6.2832) * wr, s * (hw - .2 + v * .21)], 2, s < 0);
    M.grid(sg, 1, (u, v) => [x + Math.cos(u * 6.2832) * wr * (v || .001), wr + Math.sin(u * 6.2832) * wr * (v || .001), s * (hw + .012)], 2, s > 0);
    if (hi) M.grid(sg, 1, (u, v) => [x + Math.cos(u * 6.2832) * wr * .62 * (v || .001), wr + Math.sin(u * 6.2832) * wr * .62 * (v || .001), s * (hw + .018 + .02 * v)], 3, s > 0);
  }
  for (const s of [1, -1]) { const yh = bus ? .75 : lerpK(c.top, hl) - .02; M.box(hl - .06, yh - .06, s * hw * .66, .14, .13, .36, 4); M.box(-hl + .05, bus ? .9 : lerpK(c.top, -hl) - .14, s * hw * .72, .12, .14, .32, 5); }
  M.box(hl + .01, .42, 0, .08, .16, c.W * .5, 6);
  return M.geo('part');
}

// limb frames: origin at the joint nearer the body; arms and legs hang down -y
export const LIMBS = ['pelvis', 'chest', 'head', 'armL', 'armR', 'foreL', 'foreR', 'thighL', 'thighR', 'shinL', 'shinR'];
export const STAND = [[0, .93, 0], [0, 1.02, 0], [0, 1.5, 0], [0, 1.43, .2], [0, 1.43, -.2], [0, 1.14, .225], [0, 1.14, -.225], [0, .9, .095], [0, .9, -.095], [0, .47, .1], [0, .47, -.1]];
function limbProfile(l) { // [y, half depth (x), half width (z), x offset]
  if (l === 0) return [[-.1, .075, .11], [-.06, .1, .155], [.02, .105, .16], [.1, .09, .14]];
  if (l === 1) return [[-.02, .085, .135], [.1, .09, .135], [.25, .112, .152], [.36, .1, .165], [.41, .075, .15], [.455, .05, .075], [.52, .043, .045]];
  if (l === 2) return [[-.02, .045, .045], [.03, .055, .05, .01], [.07, .085, .066, .012], [.13, .1, .076, .006], [.2, .098, .077, 0], [.255, .07, .058, -.004], [.28, .02, .02, -.004]];
  if (l === 3 || l === 4) return [[.03, .026, .026], [0, .046, .044], [-.1, .044, .042], [-.2, .042, .04], [-.29, .036, .035]];
  if (l === 5 || l === 6) return [[.02, .034, .033], [-.06, .042, .038], [-.18, .032, .028], [-.25, .024, .026], [-.29, .036, .018], [-.36, .034, .015], [-.42, .014, .01]];
  if (l === 7 || l === 8) return [[.05, .05, .05], [-.02, .085, .08], [-.18, .078, .072], [-.34, .058, .055], [-.43, .052, .05]];
  return [[.02, .05, .048], [-.1, .056, .05], [-.25, .044, .04], [-.37, .034, .034], [-.42, .04, .036]];
}
export function manGeo(posed, seg = 10) {
  const M = new Mesh();
  for (let l = 0; l < 11; l++) {
    const K = limbProfile(l), o = posed ? STAND[l] : [0, 0, 0];
    const ex = p => ({ lpos: [p[0] - o[0], p[1] - o[1], p[2] - o[2]] });
    const ny = seg > 7 ? (K.length - 1) * 2 : K.length - 1;
    M.grid(seg, ny, (u, v) => { const f = v * (K.length - 1), i = Math.min(f | 0, K.length - 2), t = f - i, a = K[i], b = K[i + 1], c = a.map((q, k) => q + ((b[k] || 0) - q) * t), th = u * 6.28318; const e = v === 0 || v === 1 ? .02 : 1; return [o[0] + (c[3] || 0) + Math.cos(th) * c[1] * e, o[1] + c[0], o[2] + Math.sin(th) * c[2] * e]; }, l, K[0][0] < K[1][0] ? true : false, ex);
    if (l > 8) M.grid(seg, 3, (u, v) => { const th = u * 6.28318, k = Math.sin(v * Math.PI) || .02; return [o[0] + .06 - .13 * Math.cos(v * Math.PI), o[1] - .43 + .045 * Math.sin(th) * k * (1.25 - v * .5), o[2] + .045 * Math.cos(th) * k]; }, l, false, ex);
  }
  return M.geo('limb');
}

export function treeGeo(hi) {
  const M = new Mesh(), R = rng(5); const s = hi ? 7 : 4;
  M.grid(s, 2, (u, v) => { const r = .022 * (1 - v * .5); return [Math.cos(u * 6.283) * r + .01 * v, v * .55, Math.sin(u * 6.283) * r]; }, 0, true);
  const n = hi ? 9 : 4;
  for (let k = 0; k < n; k++) {
    const a = k * 2.4, q = k / n, rr = hi ? .2 * Math.sqrt(1 - q * .6) : .16, c = [Math.cos(a) * rr * (q < .85 ? 1 : .2), .46 + q * .42, Math.sin(a) * rr * (q < .85 ? 1 : .2)], r = (hi ? .19 : .24) * (1 - .25 * q);
    M.grid(hi ? 10 : 6, hi ? 7 : 4, (u, v) => { const t = u * 6.283, f = v * Math.PI, w = r * (.88 + .24 * R()); return u === 1 || v === 0 || v === 1 ? [c[0] + Math.sin(f) * Math.cos(t) * r, c[1] - Math.cos(f) * r * .85, c[2] + Math.sin(f) * Math.sin(t) * r] : [c[0] + Math.sin(f) * Math.cos(t) * w, c[1] - Math.cos(f) * w * .85, c[2] + Math.sin(f) * Math.sin(t) * w]; }, 1, true);
  }
  return M.geo('leaf');
}
export function lampGeo() {
  const M = new Mesh(); M.grid(6, 1, (u, v) => { const r = .085 - .03 * v; return [Math.cos(u * 6.283) * r, v * 7.5, Math.sin(u * 6.283) * r]; }, 0, true);
  M.box(1.0, 7.5, 0, 2.0, .07, .07, 0); M.box(2.1, 7.46, 0, .75, .12, .26, 0); M.box(0, .3, 0, .26, .6, .26, 0); return M.geo();
}
export function moundGeo() {
  const M = new Mesh(), N = 10; M.grid(N, N, (u, v) => { const x = u - .5, z = v - .5, e = Math.max(Math.abs(x), Math.abs(z)) * 2; return [x * 1.25, e >= .999 ? -.05 : Math.pow(1 - e * e, .7), z * 1.25]; }, 0, true); return M.geo();
}
export function roofGeo() { // gable, ridge along x
  const M = new Mesh(); const q = (a, b, c, d, n) => { const o = M.x.length; for (const p of [a, b, c, d]) M.v(p, n, 0); M.i.push(o, o + 1, o + 2, o, o + 2, o + 3); };
  q([-.5, 0, .5], [.5, 0, .5], [.5, 1, 0], [-.5, 1, 0], [0, .5, .9]); q([.5, 0, -.5], [-.5, 0, -.5], [-.5, 1, 0], [.5, 1, 0], [0, .5, -.9]);
  const t = (a, b, c, n) => { const o = M.x.length; for (const p of [a, b, c]) M.v(p, n, 0); M.i.push(o, o + 1, o + 2); };
  t([.5, 0, .5], [.5, 0, -.5], [.5, 1, 0], [1, 0, 0]); t([-.5, 0, -.5], [-.5, 0, .5], [-.5, 1, 0], [-1, 0, 0]); return M.geo();
}
export function hillGeo() {
  const M = new Mesh(), n = (x, z) => { let s = 0, a = 1, f = 1 / 5200; for (let i = 0; i < 5; i++) { s += a * (Math.sin(x * f + i * 3.1) * Math.cos(z * f * 1.13 - i * 1.7) + .6 * Math.sin((x + z) * f * 1.7 + i)); a *= .5; f *= 2.1; } return s; };
  M.grid(220, 26, (u, v) => { const r = 10500 + 52000 * v * v, a = (u === 1 ? 0 : u) * 6.283185, x = Math.cos(a) * r, z = Math.sin(a) * r, k = Math.min(v * 2.6, 1); return [x, Math.max(0, (n(x, z) + .7) * 330 * k * (1 + 1.6 * v)) - 6 * (v === 0 ? 1 : 0), z]; }, 0, false); return M.geo();
}
