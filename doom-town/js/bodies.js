// Moving bodies: articulated mannequins, cars as rigid boxes, and pieces of buildings.
import { G0, airDensity } from './cloudsim.js';
import { STAND } from './models.js';
const { sin, cos, sqrt, hypot, abs, min, max, PI } = Math;

export const qmul = (a, b, o) => { const [x, y, z, w] = a, [p, q, r, s] = b; o[0] = w * p + x * s + y * r - z * q; o[1] = w * q - x * r + y * s + z * p; o[2] = w * r + x * q - y * p + z * s; o[3] = w * s - x * p - y * q - z * r; return o; };
export const qaxis = (x, y, z, a) => { const s = sin(a / 2); return [x * s, y * s, z * s, cos(a / 2)]; };
export function qrot(q, x, y, z) { const [a, b, c, w] = q, tx = b * z - c * y + w * x, ty = c * x - a * z + w * y, tz = a * y - b * x + w * z; return [x + 2 * (b * tz - c * ty), y + 2 * (c * tx - a * tz), z + 2 * (a * ty - b * tx)]; }
const T4 = [0, 0, 0, 1];
export function qspin(q, w, dt) { const h = dt / 2, r = qmul([w[0] * h, w[1] * h, w[2] * h, 0], q, T4); let l = 0; for (let i = 0; i < 4; i++) { q[i] += r[i]; l += q[i] * q[i]; } l = 1 / sqrt(l); for (let i = 0; i < 4; i++) q[i] *= l; }
// quaternion whose y axis is u and whose x axis is as near as possible to f
export function basis(ux, uy, uz, fx, fy, fz, o, k) {
  let l = 1 / (hypot(ux, uy, uz) || 1); ux *= l; uy *= l; uz *= l; let d = fx * ux + fy * uy + fz * uz; fx -= d * ux; fy -= d * uy; fz -= d * uz; l = hypot(fx, fy, fz);
  if (l < 1e-4) { fx = uy; fy = -ux; fz = 0; d = fx * ux + fy * uy; l = hypot(fx, fy, fz) || 1; } fx /= l; fy /= l; fz /= l;
  const zx = fy * uz - fz * uy, zy = fz * ux - fx * uz, zz = fx * uy - fy * ux, t = fx + uy + zz; let x, y, z, w;
  if (t > 0) { const s = sqrt(t + 1) * 2; w = s / 4; x = (uz - zy) / s; y = (zx - fz) / s; z = (fy - ux) / s; }
  else if (fx > uy && fx > zz) { const s = sqrt(1 + fx - uy - zz) * 2; w = (uz - zy) / s; x = s / 4; y = (ux + fy) / s; z = (zx + fz) / s; }
  else if (uy > zz) { const s = sqrt(1 + uy - fx - zz) * 2; w = (zx - fz) / s; x = (ux + fy) / s; y = s / 4; z = (zy + uz) / s; }
  else { const s = sqrt(1 + zz - fx - uy) * 2; w = (fy - ux) / s; x = (zx + fz) / s; y = (zy + uz) / s; z = s / 4; }
  o[k] = x; o[k + 1] = y; o[k + 2] = z; o[k + 3] = w;
}

// ------------------------------------------------------------------ mannequin
// particles: 0 pelvis 1 neck 2 crown 3,4 shoulders 5,6 elbows 7,8 hands 9,10 hips 11,12 knees 13,14 feet
const J0 = [[0, .95, 0], [0, 1.48, 0], [0, 1.76, 0], [0, 1.43, .2], [0, 1.43, -.2], [0, 1.14, .23], [0, 1.14, -.23], [0, .74, .24], [0, .74, -.24], [0, .9, .1], [0, .9, -.1], [.01, .47, .1], [.01, .47, -.1], [0, .06, .1], [0, .06, -.1]];
const JM = [1, 1.2, 1.4, 1.3, 1.3, 2.4, 2.4, 3, 3, 1.1, 1.1, 1.7, 1.7, 2.4, 2.4];   // inverse mass weights
const LINKS = [[0, 1], [1, 2], [1, 3], [1, 4], [3, 4], [3, 5], [4, 6], [5, 7], [6, 8], [0, 9], [0, 10], [9, 10], [9, 11], [10, 12], [11, 13], [12, 14], [3, 9], [4, 10], [3, 10], [4, 9], [2, 3], [2, 4], [0, 3], [0, 4]].map(([a, b]) => [a, b, hypot(J0[a][0] - J0[b][0], J0[a][1] - J0[b][1], J0[a][2] - J0[b][2])]);
const LIMIT = [[2, 0, .55], [7, 3, .2], [8, 4, .2], [13, 9, .4], [14, 10, .4], [11, 12, .13], [13, 14, .1], [11, 1, .35], [12, 1, .35]];

export function gait(P, x, y, z, hd, ph, amp, run, crouch) { // walking joints in world space
  const c = cos(hd), s = sin(hd), put = (i, a, b, d) => { P[i * 3] = x + a * c - d * s; P[i * 3 + 1] = y + b; P[i * 3 + 2] = z + a * s + d * c; };
  const lean = run * .16 + crouch * .5, bob = amp * .025 * abs(sin(ph)) - crouch * .38, k = J0; const L = (i, dy) => put(i, k[i][0] + (k[i][1] - .95) * lean, k[i][1] + bob - (k[i][1] - .95) * lean * lean * .5 + dy, k[i][2]);
  L(0, 0); L(1, 0); L(2, 0); L(3, 0); L(4, 0); L(9, 0); L(10, 0);
  for (const [sh, el, ha, sg] of [[3, 5, 7, 1], [4, 6, 8, -1]]) { const a = -sg * sin(ph) * (.42 + run * .5) * amp + crouch * 1.9, b = .18 + run * 1.2 + amp * .12 + crouch * 1.2, bx = (1.43 - .95) * lean, by = 1.43 + bob; const ex = bx + sin(a) * .29, ey = by - cos(a) * .29; put(el, ex, ey, sg * .235); put(ha, ex + sin(a + b) * .4, ey - cos(a + b) * .4, sg * (.235 - .07 * (run + crouch))); }
  for (const [hi, kn, ft, sg] of [[9, 11, 13, 1], [10, 12, 14, -1]]) { const q = ph + (sg > 0 ? 0 : PI), a = sin(q) * (.44 + run * .42) * amp + crouch * 1.1, b = max(0, cos(q)) * (.75 + run * .8) * amp + .05 + crouch * 1.75; const hx = 0, hy = .9 + bob, kx = hx + sin(a) * .43, ky = hy - cos(a) * .43; put(kn, kx, ky, sg * .1); put(ft, kx + sin(a - b) * .42, max(ky - cos(a - b) * .42, .055), sg * .1); }
}
// joints -> 11 limb transforms (position, quaternion), written at o in a float texture row
export function limbs(P, o, k, hx, hz) {
  const g = i => i * 3; let fx, fy, fz; { // facing from the shoulder line and spine
    const a = g(3), b = g(4), p = g(0), n = g(1), sx = P[a] - P[b], sy = P[a + 1] - P[b + 1], sz = P[a + 2] - P[b + 2], ux = P[n] - P[p], uy = P[n + 1] - P[p + 1], uz = P[n + 2] - P[p + 2]; fx = uy * sz - uz * sy; fy = uz * sx - ux * sz; fz = ux * sy - uy * sx; }
  const set = (l, j, a, b, sg, ox = 0) => { const q = k + l * 8, A = g(a), B = g(b), Q = g(j); o[q] = P[Q]; o[q + 1] = P[Q + 1]; o[q + 2] = P[Q + 2]; basis((P[B] - P[A]) * sg, (P[B + 1] - P[A + 1]) * sg, (P[B + 2] - P[A + 2]) * sg, fx, fy, fz, o, q + 4); };
  set(0, 0, 0, 1, 1); set(1, 0, 0, 1, 1); set(2, 1, 1, 2, 1); set(3, 3, 3, 5, -1); set(4, 4, 4, 6, -1); set(5, 5, 5, 7, -1); set(6, 6, 6, 8, -1); set(7, 9, 9, 11, -1); set(8, 10, 10, 12, -1); set(9, 11, 11, 13, -1); set(10, 12, 12, 14, -1);
}
export class Ragdoll {
  constructor(P, vx, vy, vz, spin) {
    this.p = Float32Array.from(P); this.v = new Float32Array(45); this.quiet = 0; this.done = false; this.loose = 1;
    const cx = P[0], cy = P[1], cz = P[2]; for (let i = 0; i < 15; i++) { const y = P[i * 3 + 1] - cy, k = 1 + y * spin; this.v[i * 3] = vx * k + (Math.random() - .5) * .6; this.v[i * 3 + 1] = vy + (Math.random() - .5) * .4; this.v[i * 3 + 2] = vz * k + (Math.random() - .5) * .6; }
  }
  // wind(x,z) -> speed along (dx,dz); ground(x,z) -> height
  step(dt, wx, wz, ground, wall) {
    const { p, v } = this, N = 15, o = this.o || (this.o = new Float32Array(45)); o.set(p); let ke = 0;
    for (let i = 0; i < N; i++) { const k = i * 3; const rx = wx - v[k], ry = -v[k + 1], rz = wz - v[k + 2], s = hypot(rx, ry, rz) * .0056 * dt; const e = min(s, .9); v[k] += rx * e; v[k + 1] += ry * e - G0 * dt; v[k + 2] += rz * e; for (let a = 0; a < 3; a++) p[k + a] += v[k + a] * dt; }
    for (let it = 0; it < 7; it++) {
      for (const [a, b, L] of LINKS) { const i = a * 3, j = b * 3, dx = p[j] - p[i], dy = p[j + 1] - p[i + 1], dz = p[j + 2] - p[i + 2], d = hypot(dx, dy, dz) || 1e-6, wa = JM[a], wb = JM[b], f = (d - L) / d / (wa + wb); p[i] += dx * f * wa; p[i + 1] += dy * f * wa; p[i + 2] += dz * f * wa; p[j] -= dx * f * wb; p[j + 1] -= dy * f * wb; p[j + 2] -= dz * f * wb; }
      for (const [a, b, L] of LIMIT) { const i = a * 3, j = b * 3, dx = p[j] - p[i], dy = p[j + 1] - p[i + 1], dz = p[j + 2] - p[i + 2], d = hypot(dx, dy, dz) || 1e-6; if (d < L) { const f = (d - L) / d * .5; p[i] += dx * f; p[i + 1] += dy * f; p[i + 2] += dz * f; p[j] -= dx * f; p[j + 1] -= dy * f; p[j + 2] -= dz * f; } }
      for (let i = 0; i < N; i++) { const k = i * 3, g = ground(p[k], p[k + 2]) + (i === 2 ? .1 : i < 5 ? .11 : .05); if (p[k + 1] < g) { p[k + 1] = g; const f = .45; p[k] += (o[k] - p[k]) * f; p[k + 2] += (o[k + 2] - p[k + 2]) * f; } }
    }
    let hit = 0; if (wall(p[0], p[1], p[2])) { hit = hypot(v[0], v[2]); for (let i = 0; i < 45; i += 3) { p[i] = o[i] - v[i] * dt * .3; p[i + 2] = o[i + 2] - v[i + 2] * dt * .3; } }
    for (let i = 0; i < 45; i++) { v[i] = (p[i] - o[i]) / dt * .995; } for (let i = 0; i < 45; i += 3) { const s = hypot(v[i], v[i + 1], v[i + 2]); if (s > 260) { const f = 260 / s; v[i] *= f; v[i + 1] *= f; v[i + 2] *= f; } ke += s * s; }
    this.quiet = ke / N < .06 ? this.quiet + dt : 0; if (this.quiet > .7) this.done = true; return hit;
  }
}

// ------------------------------------------------------------------ rigid box (cars, thrown bodies far away)
export class Box {
  constructor(x, y, z, q, m, hx, hy, hz, cy) { Object.assign(this, { x, y, z, q, m, hx, hy, hz, cy, vx: 0, vy: 0, vz: 0, w: [0, 0, 0], quiet: 0, done: false, hit: 0 }); this.I = m / 3 * (hx * hx * .5 + hy * hy + hz * hz * .8); }
  impulse(jx, jy, jz, rx, ry, rz) { this.vx += jx / this.m; this.vy += jy / this.m; this.vz += jz / this.m; const k = 1 / this.I; this.w[0] += (ry * jz - rz * jy) * k; this.w[1] += (rz * jx - rx * jz) * k; this.w[2] += (rx * jy - ry * jx) * k; }
  step(dt, wx, wz, CdA, rho, ground, wall) {
    const rx = wx - this.vx, ry = -this.vy, rz = wz - this.vz, s = hypot(rx, ry, rz), F = .5 * rho * s * CdA; let jx = F * rx, jy = F * ry * .6, jz = F * rz; const cap = this.m * 220 / max(s, 1); // keeps one step from overshooting the wind
    const lim = min(1, this.m * .5 / dt / max(F, 1e-6)); jx *= lim; jy *= lim; jz *= lim;
    // a wind over the roof also lifts, which is what tips parked cars
    if (hypot(wx, wz) > 15) jy += F * hypot(rx, rz) * .35 * lim; this.impulse(jx * dt, jy * dt, jz * dt, 0, this.hy * .28, 0);
    this.vy -= G0 * dt; const o = [this.x, this.z]; this.x += this.vx * dt; this.y += this.vy * dt; this.z += this.vz * dt; qspin(this.q, this.w, dt); this.hit = 0; let n = 0;
    for (let c = 0; c < 8; c++) {
      const r = qrot(this.q, c & 1 ? this.hx : -this.hx, c & 2 ? this.hy : -this.hy, c & 4 ? this.hz : -this.hz), g = ground(this.x + r[0], this.z + r[2]), pen = g - (this.y + r[1]); if (pen <= 0) continue; n++;
      const w = this.w, ux = this.vx + w[1] * r[2] - w[2] * r[1], uy = this.vy + w[2] * r[0] - w[0] * r[2], uz = this.vz + w[0] * r[1] - w[1] * r[0]; const k = 1 / this.m + (r[0] * r[0] + r[2] * r[2]) / this.I, kt = 1 / this.m + (r[1] * r[1]) / this.I;
      let j = 0; if (uy < 0) { j = -uy * (uy < -2 ? 1.18 : 1) / k * .5; this.hit = max(this.hit, -uy); } j += pen * this.m * 3.5 * .25; const t = hypot(ux, uz) || 1e-6, f = min(.62 * j, t / kt * .4); this.impulse(-ux / t * f, j, -uz / t * f, r[0], r[1], r[2]); this.y += pen * .12;
    }
    if (wall(this.x, this.y, this.z)) { this.hit = max(this.hit, hypot(this.vx, this.vz)); [this.x, this.z] = o; this.vx *= -.18; this.vz *= -.18; this.w = this.w.map(a => a * .5); }
    const d = n ? Math.exp(-dt * 2.2) : 1; for (let i = 0; i < 3; i++) this.w[i] = min(max(this.w[i] * d, -14), 14); const e = this.vx ** 2 + this.vy ** 2 + this.vz ** 2 + this.w[0] ** 2 + this.w[1] ** 2 + this.w[2] ** 2; this.quiet = n && e < .12 ? this.quiet + dt : 0; if (this.quiet > .6) this.done = true;
  }
}
export { airDensity };
