// Axisymmetric anelastic fluid solver for the fireball -> thermal -> mushroom cloud.
//
// The mushroom shape is not drawn anywhere: a hot, light bubble is released in a
// stratified atmosphere and the shape comes out of the equations.
//
//   div(rho0 u) = 0                        rho0(z) falls with altitude (anelastic)
//   Du/Dt = -grad(phi) + g*a*z             a = 1 - rho/rho0, the lightness of the gas
//   Da/Dt = -(N^2/g) w                     N^2(z) from the standard atmosphere
//   Ds/Dt = 0, Dd/Dt = 0                   s: soot + condensate, d: lofted ground dust
//
// Staggered (MAC) grid, semi-Lagrangian advection with MacCormack correction for the
// scalars, red-black SOR for the pressure. The cell size grows as the cloud grows.
// Runs in a Web Worker in the page and directly in Node for the validation tests.

export const G0 = 9.81;
const N2T = 1.1e-4, N2S = 3.8e-4;
const LATENT = 1.9e-4;

// US standard atmosphere, density (kg/m3)
export function airDensity(z) {
  if (z < 11000) return 1.225 * Math.pow(1 - 2.25577e-5 * z, 4.2559);
  if (z < 20000) return 0.36391 * Math.exp(-(z - 11000) / 6341.6);
  if (z < 32000) return 0.08803 * Math.exp(-(z - 20000) / 6700);
  return 0.01322 * Math.exp(-(z - 32000) / 7400);
}
// Buoyancy frequency squared. Inside the cloud LATENT
// is taken off it in the troposphere: water condensing out of the entrained air gives back
// more heat than the climb costs, which is what carries real clouds past the dry limit.
export function buoyancyFreq2(z) {
  const t = Math.min(Math.max((z - 10500) / 2500, 0), 1), s = t * t * (3 - 2 * t);
  return N2T * (1 - s) + N2S * s;
}

export class CloudSim {
  // R0 fireball radius at pressure equilibrium (m), zc its centre height, a0 lightness,
  // top expected stabilised height (sets the final cell size), dustR/dustH/dustM lofted layer
  constructor({ R0, zc, a0 = 0.9, top, dustR = 0, dustH = 0, dustM = 0, warm = 0, nr = 128, nz = 208, seed = 1, ct = .003 }) {
    this.ct = ct;
    this.nr = nr; this.nz = nz; this.n = nr * nz;
    this.R0 = R0; this.time = 0; this.seed = seed;
    this.h = Math.max(R0 / 11, (zc + R0 * 2.2) / nz);
    this.hMax = Math.max(this.h, 1.32 * top / nz);
    const F = () => new Float32Array(this.n);
    // u at left (r) faces, w at bottom (z) faces, scalars at centres
    this.u = F(); this.w = F(); this.p = F();
    this.a = F(); this.s = F(); this.d = F();
    this.q1r = F(); this.q1z = F(); this.q2r = F(); this.q2z = F();   // carried texture coordinates
    this.t1 = F(); this.t2 = F(); this.t3 = F();
    this.rho = new Float32Array(nz + 1); this.rhoF = new Float32Array(nz + 1); this.N2 = new Float32Array(nz + 1);
    this.phase1 = 0; this.phase2 = 0.5; this.L1 = this.L2 = R0;
    this.dustR = dustR; this.dustH = dustH; this.dustM = dustM;
    this.setAtmos();
    const h = this.h;
    for (let j = 0; j < nz; j++) for (let i = 0; i < nr; i++) {
      const r = (i + .5) * h, z = (j + .5) * h, k = j * nr + i;
      const dd = Math.hypot(r, z - zc) / R0;
      const wob = 1 + 0.05 * Math.sin(5 * Math.atan2(z - zc, r) + seed) + 0.03 * Math.sin(11 * Math.atan2(z - zc, r) + seed * 3);
      const f = 1 - smooth(0.82, 1.06, dd * wob);
      this.a[k] = a0 * f;
      this.s[k] = f;
      this.d[k] = this.dustAt(r, z);
      // the scorched ground warms the dusty air above it, which is what makes the stem climb
      if (warm) this.a[k] = Math.max(this.a[k], warm * this.dustAt(r, z) / this.dustM);
      this.q1r[k] = this.q2r[k] = r; this.q1z[k] = this.q2z[k] = z;
    }
  }
  dustAt(r, z) {
    if (!this.dustM) return 0;
    return this.dustM * Math.exp(-z / this.dustH) * (1 - smooth(0.55, 1, r / this.dustR));
  }
  setAtmos() {
    for (let j = 0; j <= this.nz; j++) {
      this.rho[j] = airDensity((j + .5) * this.h) / 1.225;
      this.rhoF[j] = airDensity(j * this.h) / 1.225;
      this.N2[j] = buoyancyFreq2((j + .5) * this.h);
    }
  }
  maxSpeed() {
    let m = 0; const { u, w, n } = this;
    for (let k = 0; k < n; k++) { const a = Math.abs(u[k]), b = Math.abs(w[k]); if (a > m) m = a; if (b > m) m = b; }
    return m;
  }
  // bilinear sample of a centre field at grid coordinates (in cells)
  static samp(f, nr, nz, x, y) {
    x -= .5; y -= .5;
    if (x < 0) x = 0; if (y < 0) y = 0;
    if (x > nr - 1.001) x = nr - 1.001; if (y > nz - 1.001) y = nz - 1.001;
    const i = x | 0, j = y | 0, fx = x - i, fy = y - j, k = j * nr + i;
    return (f[k] * (1 - fx) + f[k + 1] * fx) * (1 - fy) + (f[k + nr] * (1 - fx) + f[k + nr + 1] * fx) * fy;
  }
  static sampU(f, nr, nz, x, y) { // faces at i, j+.5
    y -= .5; if (x < 0) x = 0; if (y < 0) y = 0;
    if (x > nr - 1.001) x = nr - 1.001; if (y > nz - 1.001) y = nz - 1.001;
    const i = x | 0, j = y | 0, fx = x - i, fy = y - j, k = j * nr + i;
    return (f[k] * (1 - fx) + f[k + 1] * fx) * (1 - fy) + (f[k + nr] * (1 - fx) + f[k + nr + 1] * fx) * fy;
  }
  static sampW(f, nr, nz, x, y) { // faces at i+.5, j
    x -= .5; if (x < 0) x = 0; if (y < 0) y = 0;
    if (x > nr - 1.001) x = nr - 1.001; if (y > nz - 1.001) y = nz - 1.001;
    const i = x | 0, j = y | 0, fx = x - i, fy = y - j, k = j * nr + i;
    return (f[k] * (1 - fx) + f[k + 1] * fx) * (1 - fy) + (f[k + nr] * (1 - fx) + f[k + nr + 1] * fx) * fy;
  }

  step(dt) {
    const { nr, nz, n } = this, S = CloudSim;
    // grow the grid while the cloud approaches its edge
    let topJ = 0, sideI = 0;
    for (let j = 0; j < nz; j += 2) for (let i = 0; i < nr; i += 2) if (this.s[j * nr + i] > 0.004) { if (j > topJ) topJ = j; if (i > sideI) sideI = i; }
    this.topZ = topJ * this.h; this.sideR = sideI * this.h;
    const want = Math.max(topJ / (nz * 0.72), sideI / (nr * 0.72));
    const hOld = this.h;
    let hNew = hOld;
    if (want > 1) hNew = Math.min(this.hMax * 1.6, hOld * Math.min(want, 1.02));
    this.h = hNew;
    if (hNew !== hOld) this.setAtmos();
    const g = hNew / hOld;             // new cell index -> old cell index
    const c = dt / hOld;               // m/s -> old cells
    const { u, w } = this;

    // --- velocity advection (RK2 backtrace)
    const nu = this.t1, nw = this.t2;
    for (let j = 0; j < nz; j++) for (let i = 0; i < nr; i++) {
      const k = j * nr + i;
      let x = i * g, y = (j + .5) * g;
      let uu = S.sampU(u, nr, nz, x, y), ww = S.sampW(w, nr, nz, x, y);
      let mx = x - .5 * c * uu, my = y - .5 * c * ww;
      uu = S.sampU(u, nr, nz, Math.abs(mx), my) * (mx < 0 ? -1 : 1); ww = S.sampW(w, nr, nz, Math.abs(mx), my);
      nu[k] = i === 0 ? 0 : S.sampU(u, nr, nz, Math.abs(x - c * uu), y - c * ww);
      x = (i + .5) * g; y = j * g;
      uu = S.sampU(u, nr, nz, x, y); ww = S.sampW(w, nr, nz, x, y);
      mx = x - .5 * c * uu; my = y - .5 * c * ww;
      uu = S.sampU(u, nr, nz, Math.abs(mx), my); ww = S.sampW(w, nr, nz, Math.abs(mx), my);
      nw[k] = j === 0 ? 0 : S.sampW(w, nr, nz, Math.abs(x - c * uu), y - c * ww);
    }

    this.advectCentres(g, c);
    this.t1 = u; this.t2 = w; this.u = nu; this.w = nw;

    // --- buoyancy, and the loss of lightness on climbing through a stable atmosphere
    const { a, s, d, N2, rho } = this, h = this.h;
    for (let j = 1; j < nz; j++) for (let i = 0; i < nr; i++) {
      const k = j * nr + i;
      // suspended dust and water weigh the gas down a little
      const b = .5 * (a[k] + a[k - nr]);
      nw[k] += dt * G0 * Math.max(-0.35, Math.min(b, .97));
    }
    for (let j = 0; j < nz; j++) {
      const q = dt * N2[j] / G0, lat = dt * LATENT / G0 * (1 - smooth(6500, 11500, (j + .5) * h));
      for (let i = 0; i < nr; i++) {
        const k = j * nr + i, wc = .5 * (nw[k] + (j + 1 < nz ? nw[k + nr] : 0));
        const sat = s[k] > .02 ? 1 : s[k] * 50;           // inside the cloud: condensation gives heat back
        a[k] -= (q - lat * sat) * wc;
        // sponge near the outer edge so gravity waves leave the domain
        const e = Math.max(i / nr - .88, j / nz - .9, 0) * 6;
        if (e > 0) { const m = 1 - Math.min(e * dt * .2, .6); a[k] *= m; nu[k] *= m; nw[k] *= m; }
      }
    }
    // surface drag keeps the inflow from sliding on a frictionless floor
    const drag = Math.exp(-dt * .02 * Math.min(1, 200 / h) * 2);
    for (let i = 0; i < nr; i++) nu[i] *= drag;

    this.mix(dt);
    this.project(30);

    // --- texture coordinates: two sets, restarted out of phase, so detail rolls with the
    //     flow but never stretches into threads
    const T = this.turn = Math.max(1.7 * Math.sqrt(this.R0 / G0) * 2.2, 14 * this.h / Math.max(this.maxSpeed(), .5));
    this.phase1 += dt / T; this.phase2 += dt / T;
    if (this.phase1 >= 1) { this.phase1 -= 1; this.L1 = this.capSize(); this.resetCoords(this.q1r, this.q1z); }
    if (this.phase2 >= 1) { this.phase2 -= 1; this.L2 = this.capSize(); this.resetCoords(this.q2r, this.q2z); }
    this.time += dt;
  }
  capSize() { return Math.max(this.R0, (this.sideR || 0) * .62); }   // the size billows are drawn at
  resetCoords(qr, qz) {
    const { nr, nz, h } = this;
    for (let j = 0; j < nz; j++) for (let i = 0; i < nr; i++) { qr[j * nr + i] = (i + .5) * h; qz[j * nr + i] = (j + .5) * h; }
  }

  // All centre fields share one backtrace, so the paths and weights are found once.
  advectCentres(g, c) {
    const { nr, nz, u, w, a, s, d, q1r, q1z, q2r, q2z } = this, S = CloudSim;
    const o = this.out || (this.out = Array.from({ length: 7 }, () => new Float32Array(this.n)));
    const [oa, os, od, o1r, o1z, o2r, o2z] = o;
    const xm = nr - 1.001, ym = nz - 1.001, toM = this.h / g;
    for (let j = 0; j < nz; j++) for (let i = 0; i < nr; i++) {
      const k = j * nr + i, x = (i + .5) * g, y = (j + .5) * g;
      // midpoint backtrace; at a centre the face velocities average directly when g = 1
      let uu = S.sampU(u, nr, nz, x, y), ww = S.sampW(w, nr, nz, x, y);
      const mx = x - .5 * c * uu, my = y - .5 * c * ww, amx = mx < 0 ? -mx : mx;
      uu = S.sampU(u, nr, nz, amx, my); if (mx < 0) uu = -uu; ww = S.sampW(w, nr, nz, amx, my);
      let bx = x - c * uu; if (bx < 0) bx = -bx; const by = y - c * ww;
      let px = bx - .5, py = by - .5;
      px = px < 0 ? 0 : px > xm ? xm : px; py = py < 0 ? 0 : py > ym ? ym : py;
      const i0 = px | 0, j0 = py | 0, fx = px - i0, fy = py - j0, m = j0 * nr + i0, m1 = m + nr;
      const w00 = (1 - fx) * (1 - fy), w10 = fx * (1 - fy), w01 = (1 - fx) * fy, w11 = fx * fy;
      if (bx > nr || by > nz) {
        oa[k] = os[k] = od[k] = 0; o1r[k] = o2r[k] = bx * toM; o1z[k] = o2z[k] = by * toM; continue;
      }
      o1r[k] = q1r[m] * w00 + q1r[m + 1] * w10 + q1r[m1] * w01 + q1r[m1 + 1] * w11;
      o1z[k] = q1z[m] * w00 + q1z[m + 1] * w10 + q1z[m1] * w01 + q1z[m1 + 1] * w11;
      o2r[k] = q2r[m] * w00 + q2r[m + 1] * w10 + q2r[m1] * w01 + q2r[m1 + 1] * w11;
      o2z[k] = q2z[m] * w00 + q2z[m + 1] * w10 + q2z[m1] * w01 + q2z[m1 + 1] * w11;
      const A = a[m], B = a[m + 1], C = a[m1], D = a[m1 + 1], A2 = s[m], B2 = s[m + 1], C2 = s[m1], D2 = s[m1 + 1], A3 = d[m], B3 = d[m + 1], C3 = d[m1], D3 = d[m1 + 1];
      let va = A * w00 + B * w10 + C * w01 + D * w11, vs = A2 * w00 + B2 * w10 + C2 * w01 + D2 * w11, vd = A3 * w00 + B3 * w10 + C3 * w01 + D3 * w11;
      if (vs > 1e-5 || vd > 1e-5 || va > 1e-5 || va < -1e-5) {
        // MacCormack: trace forward again and undo half of the smoothing error, limited
        // to the values around the departure point
        let qx = bx + c * S.sampU(u, nr, nz, bx, by) - .5, qy = by + c * S.sampW(w, nr, nz, bx, by) - .5;
        if (qx < 0) qx = -qx; qx = qx > xm ? xm : qx; qy = qy < 0 ? 0 : qy > ym ? ym : qy;
        const i2 = qx | 0, j2 = qy | 0, gx = qx - i2, gy = qy - j2, e = j2 * nr + i2, e1 = e + nr;
        const v00 = (1 - gx) * (1 - gy), v10 = gx * (1 - gy), v01 = (1 - gx) * gy, v11 = gx * gy;
        let hx = x - .5, hy = y - .5; hx = hx > xm ? xm : hx < 0 ? 0 : hx; hy = hy > ym ? ym : hy < 0 ? 0 : hy;
        const i3 = hx | 0, j3 = hy | 0, kx = hx - i3, ky = hy - j3, q = j3 * nr + i3, q1 = q + nr;
        const z00 = (1 - kx) * (1 - ky), z10 = kx * (1 - ky), z01 = (1 - kx) * ky, z11 = kx * ky;
        const L = (f, v, a, b, c, d) => {
          v += .5 * (f[q] * z00 + f[q + 1] * z10 + f[q1] * z01 + f[q1 + 1] * z11 - f[e] * v00 - f[e + 1] * v10 - f[e1] * v01 - f[e1 + 1] * v11);
          const lo = Math.min(a, b, c, d), hi = Math.max(a, b, c, d); return v < lo ? lo : v > hi ? hi : v;
        };
        va = L(a, va, A, B, C, D); vs = L(s, vs, A2, B2, C2, D2); vd = L(d, vd, A3, B3, C3, D3);
      }
      oa[k] = va; os[k] = vs; od[k] = vd;
    }
    this.out = [a, s, d, q1r, q1z, q2r, q2z];
    [this.a, this.s, this.d, this.q1r, this.q1z, this.q2r, this.q2z] = o;
  }

  // Eddy mixing. The real flow is turbulent in three dimensions; in an axisymmetric solver
  // that shows up as an effective viscosity of the size (eddy speed) x (eddy length).
  // Without it a thin laminar jet, which no real cloud has, shoots up the axis.
  mix(dt) {
    const { nr, nz, h, u, w, a, s, d } = this;
    const L = Math.max(this.sideR || 0, this.R0), U = this.maxSpeed();
    const K = Math.min(.21, this.ct * U * L * dt / (h * h));
    this.nut = K * h * h / dt;
    const jm = Math.min(nz - 1, Math.ceil(Math.max(this.topZ || 0, this.R0 * 3) / h * 1.25) + 4);
    const im = Math.min(nr - 1, Math.ceil(L / h * 1.5) + 6);
    const run = (f, out, face) => {
      for (let j = 0; j < jm; j++) for (let i = 0; i < im; i++) {
        const k = j * nr + i, c = f[k];
        if (face === 1 && i === 0 || face === 2 && j === 0) { out[k] = 0; continue; }
        const l = i ? f[k - 1] : c, b = j ? f[k - nr] : c;
        const rr = face === 1 ? .5 / i : .5 / (i + .5);
        let v = c + K * ((f[k + 1] - c) * (1 + rr) + (l - c) * (1 - rr) + f[k + nr] - 2 * c + b);
        if (face === 1) v = c + (v - c) / (1 + K / (i * i));
        out[k] = v;
      }
      for (let j = 0; j < jm; j++) for (let i = 0, k = j * nr; i < im; i++, k++) f[k] = out[k];
    };
    const o = this.t3; run(u, o, 1); run(w, o, 2); run(a, o, 0); run(s, o, 0); run(d, o, 0);
  }

  project(iter) {
    const { nr, nz, u, w, p, rho, rhoF, h } = this;
    const div = this.t3;
    for (let j = 0; j < nz; j++) for (let i = 0; i < nr; i++) {
      const k = j * nr + i;
      const ur = i + 1 < nr ? u[k + 1] : u[k] * i / (i + 1);
      const wt = j + 1 < nz ? w[k + nr] : w[k];
      div[k] = rho[j] * ((i + 1) * ur - i * u[k]) / (i + .5) + rhoF[j + 1] * wt - rhoF[j] * w[k];
    }
    const om = 1.82;
    for (let it = 0; it < iter; it++) for (let c = 0; c < 2; c++)
      for (let j = 0; j < nz; j++) {
        const rj = rho[j], rt = rhoF[j + 1], rb = j > 0 ? rhoF[j] : 0;
        for (let i = (j + c) & 1; i < nr; i += 2) {
          const k = j * nr + i, cr = rj * (i + 1) / (i + .5), cl = rj * i / (i + .5);
          const pr = i + 1 < nr ? p[k + 1] : 0, pl = i > 0 ? p[k - 1] : 0, pt = j + 1 < nz ? p[k + nr] : 0, pb = j > 0 ? p[k - nr] : 0;
          const q = (cr * pr + cl * pl + rt * pt + rb * pb - div[k]) / (cr + cl + rt + rb);
          p[k] += om * (q - p[k]);
        }
      }
    for (let j = 0; j < nz; j++) for (let i = 0; i < nr; i++) {
      const k = j * nr + i;
      if (i > 0) u[k] -= p[k] - p[k - 1];
      if (j > 0) w[k] -= p[k] - p[k - nr];
    }
  }

  // advance by dt split into steps the scheme is accurate for
  advance(dt, maxSteps = 6) {
    let left = dt, k = 0;
    while (left > 1e-6 && k < maxSteps) {
      const v = Math.max(this.maxSpeed(), Math.sqrt(G0 * this.R0) * .3);
      const lim = 1.6 * this.h / v;
      const d = Math.min(left, Math.max(lim, left / (maxSteps - k)));
      this.step(d); left -= d; k++;
    }
    return k;
  }

  peakS() { let m = 0; const { s, n } = this; for (let k = 0; k < n; k++) if (s[k] > m) m = s[k]; return this.sMax = m; }
  stats() {
    const { nr, nz, s, h, w } = this; let top = 0, rad = 0, wm = 0;
    const thr = Math.min(.008, .06 * this.peakS());
    for (let j = 0; j < nz; j++) for (let i = 0; i < nr; i++) { const k = j * nr + i; if (s[k] > thr) { if (j > top) top = j; if (i > rad) rad = i; } if (w[k] > wm) wm = w[k]; }
    let hs = 0, hz = 0; for (let j = 0; j < nz; j++) for (let i = 0; i < nr; i += 2) { const a = this.a[j * nr + i]; if (a > .02) { const m = a * a * (i + .5); hs += m; hz += m * j; } }
    return { hotZ: hs > 0 ? (hz / hs + .5) * h : 0, L1: this.L1, L2: this.L2, sMax: this.sMax, blend: Math.abs(1 - 2 * this.phase1), edgeZ: (this.topZ || 0) + 6 * h, edgeR: (this.sideR || 0) + 6 * h, top: (top + 1) * h, radius: (rad + 1) * h, wmax: wm, h, time: this.time };
  }
  // two RGBA tiles for the renderer: [soot, dust, lightness, blend] [q1r,q1z,q2r,q2z]/h
  pack(A, B) {
    const { n, s, d, a, q1r, q1z, q2r, q2z } = this;
    const b = Math.abs(1 - 2 * this.phase1);          // weight of set 2
    for (let k = 0, o = 0; k < n; k++, o += 4) {
      A[o] = s[k]; A[o + 1] = d[k]; A[o + 2] = a[k]; A[o + 3] = b;
      B[o] = q1r[k]; B[o + 1] = q1z[k]; B[o + 2] = q2r[k]; B[o + 3] = q2z[k];
    }
  }
}
function smooth(a, b, x) { const t = Math.min(Math.max((x - a) / (b - a), 0), 1); return t * t * (3 - 2 * t); }
