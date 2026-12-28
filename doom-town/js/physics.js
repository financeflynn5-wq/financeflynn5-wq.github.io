// Weapon effects. SI units throughout: metres, seconds, kilograms, pascals, joules.
//
// Sources, all open literature:
//  [KB]   Kingery & Bulmash 1984, in the simplified metric form of Swisdak 1994. Air blast
//         from conventional explosives, fitted to field tests from under 1 kg to 400 t.
//  [DNA]  Defense Nuclear Agency 1-kiloton standard with height-of-burst corrections, as
//         published with the NRDC's "The U.S. Nuclear War Plan" (2001).
//  [GD]   Glasstone & Dolan, "The Effects of Nuclear Weapons", 3rd edition, 1977.
//  [TNO]  TNO "Green Book" (CPR 16E, 1992): injury probabilities from blast and heat.
//  [Biggs] J. M. Biggs, "Introduction to Structural Dynamics", 1964: single-degree-of-freedom
//         response of a structure to a pressure pulse.

export const P0 = 101325, C0 = 340.3, RHO0 = 1.225, KT = 4.184e12, CAL = 41840; // CAL: 1 cal/cm2 in J/m2
export const PSI = 6894.76;
const { exp, log, sqrt, pow, min, max, abs, PI, sin, atan } = Math;
export const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const poly = (Z, c) => { const l = log(Z); let s = 0, p = 1; for (const k of c) { s += k * p; p *= l; } return exp(s); };

// ---------------------------------------------------------------- shock relations
// Everything about the shock front follows from its strength (Rankine-Hugoniot).
export const shockMach = p => sqrt(1 + 6 * p / (7 * P0));
export const windBehind = p => 5 * p / (7 * P0) * C0 / sqrt(1 + 6 * p / (7 * P0));
export const dynPressure = p => 2.5 * p * p / (7 * P0 + p);
export const reflectedPressure = p => 2 * p * (7 * P0 + 4 * p) / (7 * P0 + p);

// ---------------------------------------------------------------- conventional [KB]
const KB = {
  p(Z) { return 1e3 * (Z < .2 ? poly(.2, [7.2106, -2.1069, -.3229, .1117, .0685]) * pow(.2 / Z, 1.4)
    : Z < 2.9 ? poly(Z, [7.2106, -2.1069, -.3229, .1117, .0685])
    : Z < 23.8 ? poly(Z, [7.5938, -3.0523, .40977, .0261, -.01267])
    : poly(Z, [6.0536, -1.4066])); },
  t(Z) { return 1e-3 * (Z < .06 ? poly(.06, [-.7604, 1.8058, .1257, -.0437, -.031, -.00669]) * Z / .06
    : Z < 1.5 ? poly(Z, [-.7604, 1.8058, .1257, -.0437, -.031, -.00669])
    : Z < 40 ? poly(Z, [-.7137, 1.5732, .5561, -.4213, .1054, -.00929])
    : poly(40, [-.7137, 1.5732, .5561, -.4213, .1054, -.00929]) + (Z - 40) / C0 * 1e3); },
  i(Z) { return Z < .2 ? poly(.2, [5.522, 1.117, .6, -.292, -.087])
    : Z < .96 ? poly(Z, [5.522, 1.117, .6, -.292, -.087])
    : Z < 2.38 ? poly(Z, [5.465, -.308, -1.464, 1.362, -.432])
    : Z < 33.7 ? poly(Z, [5.2749, -.4677, -.2499, .0588, -.00554])
    : poly(Z, [5.9825, -1.062]); },                                    // Pa s per kg^1/3
  d(Z) { return 1e-3 * (Z < .2 ? .25 : Z < 1.02 ? poly(Z, [.5426, 3.2299, -1.5931, -5.9667, -4.0815, -.9149])
    : Z < 2.8 ? poly(Z, [.544, 2.7082, -9.7354, 14.3425, -9.7791, 2.8535])
    : Z < 40 ? poly(Z, [-2.4608, 7.1639, -5.6215, 2.2711, -.44994, .03486])
    : poly(40, [-2.4608, 7.1639, -5.6215, 2.2711, -.44994, .03486]) * pow(Z / 40, .12)); },
};

// ---------------------------------------------------------------- nuclear [DNA]
const D = {
  free(r) { return 3.04e11 / r ** 3 + 1.13e9 / r ** 2 + 7.9e6 / (r * sqrt(log(r / 445.42 + 3 * exp(sqrt(r / 445.42) / -3)))); },
  gamma(p) { const x = p / P0 + 1, t = 1e-12 * x ** 6, z = log(x) - .47 * t / (100 + t); return 1.402 - 3.4e-4 * z ** 4 / (1 + 2.22e-5 * z ** 6); },
  dens(p) { const x = p / P0 + 1, g = D.gamma(p), mu = (g + 1) / (g - 1); return (1 + mu * x) / (5.975 + x); },
  toa(r) { const r2 = r * r; return r2 * (6.7 + r) / (7.12e6 + 7.32e4 * r + 340.5 * r2); },
  sigma(sgr, sh) {
    const al = atan(sh / sgr), pf = D.free(sqrt(sgr * sgr + sh * sh)), t = 340 / pow(pf, .55);
    const m = atan(1 / (t + 1 / (7782 * pow(pf, .7) + .9)));
    const w = 1 / (7473 * sqrt(pf) + 6.6), wd = atan(1 / (t + 1 / (647 * pow(pf, .8) + w)));
    return .5 * (sin(.5 * PI * clamp((al - m) / wd, -1, 1)) + 1);
  },
  peak(sgr, sh) {
    sgr = max(sgr, 1.5);
    const s = D.sigma(sgr, sh), al = atan(sh / sgr);
    let pm = 0, pr = 0;
    if (s < 1) {
      // No Mach stem can form close under the burst, so its fit is held at the edge of the
      // region where one exists; left alone it grows without limit toward ground zero.
      const m = max(sgr, .75 * sh), a = min(3.7 - .94 * log(m), .7), b = .77 * log(m) - 3.8 - 18 / m;
      pm = D.free(m / 1.259921) / (1 - max(a, b) * sin(atan(sh / m)));
    }
    if (s > 0) {
      const pf = D.free(sqrt(sgr * sgr + sh * sh)), rn = 2 + (D.gamma(pf) + 1) * (D.dens(pf) - 1) / 2;
      const f = pf / 75842, d = f ** 6 * (1.2 + .07 * sqrt(f)) / (f ** 6 + 1);
      pr = pf * ((rn - 2) * pow(sin(al), d) + 2);
    }
    return pr * s + pm * (1 - s);
  },
  dyn(sgr, sh) { sgr = max(sgr, 1.5); const p = D.peak(sgr, sh), s = D.sigma(sgr, sh); return .5 * p * (D.dens(p) - 1) * (1 - s * sin(atan(sh / sgr)) ** 2); },
  machRange: sh => sh ** 2.5 / 5822 + 2.09 * pow(sh, .75),
  v(sgr, sh) { const x = D.machRange(sh); return sgr <= x ? 1 : 1.26 - .26 * x / sgr; },
  arrival(sgr, sh) { const v = D.v(sgr, sh); return D.toa(sqrt(sgr * sgr + sh * sh) / v) * v; },
  dur(sgr, sh) {
    const ta = max(D.arrival(sgr, sh), 1e-4), t0 = log(1000 * ta) / 3.77;
    const ds = (155 * exp(-20.8 * ta) + exp(-t0 * t0 + 4.86 * t0 + .25)) / 1000;
    return ds * (1 - (1 - 1 / (1 + 4.5e-8 * sh ** 7)) * (.04 + .61 / (1 + pow(ta, 1.5) / .027))) * 1.16 * exp(-abs(sh / .3048 - 156) / 1062);
  },
};
export const DNA = D;

// Fraction of the heat that gets through the air to distance d for visibility V [GD 7.95 ff.]
export const transmittance = (d, V) => (1 + 1.4 * d / V) * exp(-2 * d / V);
// Ideal waveform (Friedlander) including the suction phase that follows the push
export function friedlander(p, td, t) {
  if (t < 0) return 0;
  if (t < td) return p * (1 - t / td) * exp(-1.1 * t / td);
  const pn = min(.28 * p, .30 * P0), tn = 3.2 * td, x = (t - td) / tn;     // underpressure is bounded by a vacuum
  return x > 1 ? 0 : -pn * 6.75 * x * (1 - x) * (1 - x);
}

const NR = 640;
export class Blast {
  // w: { kg: TNT equivalent (blast), nuclear, hob, frag:{n,v,m}, visibility, humidity }
  constructor(w, x = 0, z = 0) {
    Object.assign(this, { w, x, z, y: max(w.hob || 0, 0), kt: w.kg / 1e6, nuclear: !!w.nuclear });
    this.t0 = 0;
    const kt = this.kt, W = w.kg, c = this.c = this.nuclear ? pow(kt, 1 / 3) : pow(W, 1 / 3);
    const cr = this.cr = pow(W, 1 / 3);
    this.V = w.visibility || 20000;
    this.rMax = this.nuclear ? max(3000 * c, 60000) : max(260 * c, 2500);
    this.rMin = this.nuclear ? 2 * c : .06 * c;
    // ---- tables against ground range
    this.lr0 = log(this.rMin); this.dl = (log(this.rMax) - this.lr0) / (NR - 1);
    const T = n => this[n] = new Float32Array(NR);
    T('P'); T('Q'); T('T'); T('D'); T('H'); T('N');
    if (this.nuclear) {
      this.fbMax = 34 * pow(kt, .4) * 1.62;                   // [GD 2.127 f.]: luminous radius at its largest
      this.contact = this.y < 55 * pow(kt, .4);              // fireball reaches the ground
      this.tMax = .0417 * pow(kt, .44);                      // [GD 7.85] second thermal maximum
      this.tMin = this.tMax * .09;
      this.fTh = this.y >= 55 * pow(kt, .4) ? .35 : .18 + .17 * (this.y / (55 * pow(kt, .4)));  // [GD 7.88, 7.101]
      this.eTh = this.fTh * kt * KT;
      this.tGlow = this.tMax * 12;
      this.fbForm = 1.25 * pow(kt, .3) * .26;
    } else {
      this.fbMax = 1.55 * cr; this.contact = true;
      this.tMax = .018 * cr; this.tMin = 0;
      this.fTh = .12; this.eTh = this.fTh * W * 4.184e6; this.tGlow = .06 * cr; this.fbForm = .004 * cr;
    }
    const sh = this.y / c;
    for (let i = 0; i < NR; i++) {
      const r = exp(this.lr0 + i * this.dl), sl = sqrt(r * r + this.y * this.y);
      if (this.nuclear) {
        const s = r / c;
        this.P[i] = D.peak(s, sh); this.Q[i] = D.dyn(s, sh);
        this.T[i] = D.arrival(max(s, .5), sh) * c; this.D[i] = D.dur(max(s, .5), sh) * c;
      } else {
        const Z = sl / c;
        this.P[i] = min(KB.p(Z), 4e7); this.Q[i] = dynPressure(this.P[i]);
        this.T[i] = KB.t(Z) * c; this.D[i] = clamp(2.1 * KB.i(Z) * c / this.P[i], KB.d(min(max(Z, .2), 40)) * c * .3, .05 * c);
      }
      this.H[i] = this.eTh * transmittance(sl, this.V) / (4 * PI * sl * sl);
      // Prompt gamma and neutron dose, rad. Fitted to the Soviet and US charts: 500 rad at
      // 0.8 km for 1 kt, 1.3 km for 15 kt, 2.6 km for 1 Mt.
      this.N[i] = this.nuclear ? 3.6e9 * kt * (1 + pow(kt / 260, .55)) * exp(-sl / 330) / (sl * sl) : 0;
    }
    for (let i = 1; i < NR; i++) if (this.T[i] <= this.T[i - 1]) this.T[i] = this.T[i - 1] + 1e-7;
    this.crater();
    this.thresholds();
  }
  _i(r) { return clamp((log(max(r, this.rMin)) - this.lr0) / this.dl, 0, NR - 1.001); }
  _s(A, r) { const f = this._i(r), i = f | 0; return A[i] + (A[i + 1] - A[i]) * (f - i); }
  peak(r) { return this._s(this.P, r); }
  dyn(r) { return this._s(this.Q, r); }
  arrival(r) { return r < this.rMin ? this.T[0] * r / this.rMin : this._s(this.T, r); }
  duration(r) { return this._s(this.D, r); }
  // J/m2 on a surface facing the burst
  heat(r) { return this._s(this.H, r); }
  dose(r) { return this._s(this.N, r); }
  impulse(r) { return .42 * this.peak(r) * this.duration(r); }
  range(r) { return sqrt(r * r + this.y * this.y); }
  // where the front has got to on the ground at time t after burst
  front(t) {
    if (t <= this.T[0]) return this.y > 0 ? 0 : this.rMin * t / this.T[0];
    let a = 0, b = NR - 1; if (t >= this.T[b]) return this.rMax + (t - this.T[b]) * C0;
    while (b - a > 1) { const m = (a + b) >> 1; if (this.T[m] > t) b = m; else a = m; }
    return exp(this.lr0 + (a + (t - this.T[a]) / (this.T[b] - this.T[a])) * this.dl);
  }
  // radius of the free-air shock sphere at time t (what one sees in the sky)
  frontAir(t) {
    let a = 0, b = this.rMax; const s = r => this.nuclear ? D.toa(max(r / this.c, .01)) * this.c : KB.t(max(r / this.c * .82, .01)) * this.c;
    for (let i = 0; i < 40; i++) { const m = (a + b) / 2; if (s(m) > t) b = m; else a = m; } return (a + b) / 2;
  }
  overpressure(r, t) { return friedlander(this.peak(r), this.duration(r), t - this.arrival(r)); }
  // signed wind, m/s, positive away from the burst; includes the suck-back [GD 3.05 ff.]
  wind(r, t) {
    const ta = this.arrival(r), td = this.duration(r) * (this.nuclear ? 1.35 : 1.2); t -= ta;
    if (t < 0) return 0;
    const u = windBehind(this.peak(r)) * min(1, sqrt(this.dyn(r) / max(dynPressure(this.peak(r)), 1)));
    if (t < td) return u * (1 - t / td) * exp(-1.2 * t / td);
    const x = (t - td) / (3 * td); return x > 1 ? 0 : -.16 * min(u, 260) * 6.75 * x * (1 - x) * (1 - x);
  }
  // ---- fireball and heat pulse
  fireballRadius(t) {
    if (t <= 0) return 0;
    const R = this.fbMax;
    if (!this.nuclear) return R * min(1, pow(t / this.fbForm, .42)) * (1 + .12 * smooth(1, 14, t / this.fbForm));
    // strong-shock growth first (R ~ t^0.4), easing to the maximum of [GD 2.127]
    const k = this.tMax * 5.5, s = min(1, pow(t / k, .4)); return R * s * (1 - .14 * s * (1 - s) * 4);
  }
  // power leaving as heat and light at time t, W: two pulses for a nuclear burst [GD 7.85 ff.]
  power(t) {
    if (t < 0) return 0;
    const x = t / this.tMax, main = this.eTh / (PI / sqrt(2) * this.tMax) * 2 * x * x / (1 + x ** 4);
    if (!this.nuclear) return this.eTh / this.tGlow * exp(-t / this.tGlow) * min(1, t / this.fbForm);
    const y = t / (this.tMin * .3);
    return main + this.eTh * .01 / (this.tMin * .55) * y * y * exp(1 - y * y) ;
  }
  heatSoFar(r, t) { // share of the total delivered by time t
    if (!this.nuclear) return this.heat(r) * (1 - exp(-max(t, 0) / this.tGlow));
    if (t <= 0) return 0;
    if (!Blast.cum) { const n = 400; Blast.cum = new Float32Array(n + 1); let s = 0; for (let i = 1; i <= n; i++) { const x = (i - .5) * .1; s += 2 * x * x / (1 + x ** 4) * .1; Blast.cum[i] = s; } for (let i = 0; i <= n; i++) Blast.cum[i] /= s; }
    const f = clamp(t / this.tMax * 10, 0, 399.99), i = f | 0; return this.heat(r) * (Blast.cum[i] + (Blast.cum[i + 1] - Blast.cum[i]) * (f - i));
  }
  // surface temperature of the fireball, K
  temperature(t) {
    if (!this.nuclear) return 900 + 1900 * exp(-t / (this.tGlow * .8));
    const x = t / this.tMax;
    if (t < this.tMin) return 3000 + 40000 * pow(1 - t / this.tMin, 3) + 1500;
    return 1100 + 7000 * smooth(.02, .7, x) * exp(-pow(max(x - .8, 0) / 9, .8));
  }
  crater() {
    const kt = this.kt, g = 1 - smooth(0, this.nuclear ? 16 * pow(kt, .3) : .9 * this.cr, this.y);
    // [GD 6.70 ff.] contact burst, dry soil or soft rock; conventional from UFC 3-340-02 practice
    if (this.nuclear) { this.craterR = 19 * pow(kt, .3) * g; this.craterD = 9 * pow(kt, .3) * g; }
    else { this.craterR = .42 * this.cr * g * (this.w.kg < 2 ? .7 : 1); this.craterD = this.craterR * .42; }
    if (g < .02) this.craterR = this.craterD = 0;
  }
  // burn thresholds rise with yield because a slower pulse lets skin shed heat [GD fig. 7.41]
  thresholds() {
    const k = this.nuclear ? 5.5 * pow(max(this.kt, .01), .065) : 4.2;
    this.burn3 = k * CAL; this.burn2 = .62 * k * CAL; this.burn1 = .33 * k * CAL;
  }
  radiusFor(f, v) { // largest ground range at which f(r) >= v
    let a = 0, b = NR - 1; if (f.call(this, this.rMin) < v) return 0;
    if (f.call(this, this.rMax * .999) >= v) return this.rMax;
    for (let i = NR - 1; i > 0; i--) if (f.call(this, exp(this.lr0 + i * this.dl)) >= v) return exp(this.lr0 + (i + .5) * this.dl);
    return 0;
  }
  fragments() { return this.w.frag || null; }
}

// ---------------------------------------------------------------- people [TNO], 75 kg adult
const erf = x => { const s = x < 0 ? -1 : 1; x = abs(x); const t = 1 / (1 + .3275911 * x); return s * (1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - .284496736) * t + .254829592) * t * exp(-x * x)); };
export const probit = pr => .5 * (1 + erf((pr - 5) / Math.SQRT2));
export const eardrum = p => p < 500 ? 0 : probit(-12.6 + 1.524 * log(p));
export function lungDeath(p, i) { // p Pa on the body, i Pa s
  if (p < 2e4) return 0; const pb = p / P0, ib = i / (sqrt(P0) * pow(75, 1 / 3)); return probit(5 - 5.74 * log(4.2 / pb + 1.3 / ib));
}
export function throwDeath(v) { return v < 3 ? 0 : probit(5 + 2.44 * log(v / 16.5) * 1.55); } // hitting something hard at v m/s: 50 % at ~16.5 m/s

// ---------------------------------------------------------------- glass
// Strength of ordinary panes is widely scattered; 50 % break at ~3 kPa of long-pulse load.
// A short pulse moves the pane less than a long one of the same height, hence the factor.
export const paneLoad = (p, td, T = .04) => p * min(1, PI * td / T);
export const paneBreak = (p, td, T) => { const q = paneLoad(p, td, T); return q < 200 ? 0 : .5 * (1 + erf(log(q / 3000) / (.6 * Math.SQRT2))); };

// ---------------------------------------------------------------- buildings [Biggs]
// Each building is an elasto-plastic oscillator pushed by the diffraction and drag loads.
// fy: resistance per frontal area (Pa), m: mass per frontal area (kg/m2), T: sway period (s),
// open: share of the front that is glass and lets the pressure through, mu: ductility at collapse
export const STRUCT = {
  house:    { name: 'wood-frame house',      fy: 12500, m: 1300,  T: .22, open: .22, mu: 7 },
  brick:    { name: 'brick walk-up',         fy: 20000, m: 4600,  T: .35, open: .28, mu: 5 },
  concrete: { name: 'concrete mid-rise',     fy: 21000, m: 7000,  T: .75, open: .42, mu: 8 },
  tower:    { name: 'steel-frame skyscraper',fy: 13000, m: 10500, T: 3.6, open: .62, mu: 4 },
};
export function sdof(s, b, r, depth, height, width) {
  const p = b.peak(r), td = b.duration(r), q = b.dyn(r), pr = reflectedPressure(p), U = C0 * shockMach(p);
  const S = min(height, width / 2), tc = 3 * S / U, tb = (depth + 4 * S) / U;     // clearing and back-face times
  const w = 2 * PI / s.T, k = s.m * w * w, xy = s.fy / k, share = 1 - s.open * .75;
  let x = 0, v = 0, xm = 0, xp = 0, t = 0; const dt = min(s.T / 60, max(td / 40, 2e-4)), end = min(td * 1.4 + s.T * 1.2, 40);
  let n = 0;
  while (t < end && n++ < 1500) {
    const ps = friedlander(p, td, t), qs = q * max(0, 1 - t / td) ** 2, front = t < tc ? pr + (p - pr) * t / tc : ps + qs;
    const back = t < tb ? ps * smooth(depth / U, tb, t) : ps - .5 * qs;
    const F = (max(front, ps) - back) * share * (t < td ? 1 : 0) + (t >= td ? 0 : 0);
    const R = clamp(k * (x - xp), -s.fy, s.fy); if (abs(k * (x - xp)) > s.fy) xp = x - R / k;
    v += (F - R - .06 * w * s.m * v) / s.m * dt; x += v * dt; t += dt;
    if (abs(x) > xm) xm = abs(x);
    if (xm > xy * 60) break;
  }
  return { mu: xm / xy, x: xm, xy };
}
// P-I table per structure class for one blast, so 60,000 buildings cost nothing
export function responseTable(b) {
  const out = {}, N = 72;
  for (const [k, s] of Object.entries(STRUCT)) {
    const dim = { house: [10, 7, 11], brick: [16, 15, 20], concrete: [24, 34, 32], tower: [42, 160, 42] }[k];
    const mu = new Float32Array(N), xm = new Float32Array(N), l0 = log(max(b.rMin, 1)), l1 = log(b.rMax);
    for (let i = 0; i < N; i++) { const r = exp(l0 + (l1 - l0) * i / (N - 1)), q = sdof(s, b, r, ...dim); mu[i] = q.mu; xm[i] = q.x; }
    const f = A => r => { const q = clamp((log(max(r, 1)) - l0) / (l1 - l0), 0, .9999) * (N - 1), i = q | 0; return A[i] + (A[i + 1] - A[i]) * (q - i); };
    out[k] = { mu: f(mu), x: f(xm), s };
  }
  return out;
}

// ---------------------------------------------------------------- the arsenal
// frag: number of effective fragments, their launch speed (Gurney) and typical mass
// The grenade's fragment count and range are set to give the 5 m killing and 15 m casualty
// radii in US Army FM 3-23.30.
export const ARSENAL = [
  { id: 'grenade', name: 'M67 hand grenade', kg: .235, hob: 0, frag: { n: 3800, v: 1750, m: .00012, r: 14 }, note: '184 g of Composition B in a steel ball' },
  { id: 'shell', name: '155 mm artillery shell', kg: 7.8, hob: 0, frag: { n: 4200, v: 1400, m: .004, r: 50 }, note: 'M107, 6.9 kg of TNT in 36 kg of steel' },
  { id: 'mk82', name: 'Mk 82, 500 lb bomb', kg: 95, hob: 0, frag: { n: 9000, v: 2300, m: .008, r: 80 }, note: '89 kg of Tritonal' },
  { id: 'mk84', name: 'Mk 84, 2,000 lb bomb', kg: 460, hob: 0, frag: { n: 22000, v: 2350, m: .012, r: 110 }, note: '429 kg of Tritonal' },
  { id: 'moab', name: 'MOAB', kg: 11000, hob: 1.8, note: 'GBU-43/B, 8.5 t of H-6, the "mother of all bombs"' },
  { id: 'beirut', name: 'Beirut port blast, 2020', kg: 6e5, hob: 0, note: 'About 2,750 t of ammonium nitrate, roughly 0.6 kt of TNT' },
  { id: 'davy', name: 'Davy Crockett', kg: 2e4, nuclear: true, hob: 6, note: 'W54, 20 t, the smallest US nuclear weapon' },
  { id: 'hiroshima', name: 'Little Boy, Hiroshima', kg: 15e6, nuclear: true, hob: 580, note: '15 kt, burst at 580 m' },
  { id: 'nagasaki', name: 'Fat Man, Nagasaki', kg: 21e6, nuclear: true, hob: 503, note: '21 kt, burst at 503 m' },
  { id: 'w87', name: 'W87 warhead', kg: 300e6, nuclear: true, hob: 1400, note: '300 kt, a modern US missile warhead' },
  { id: 'b83', name: 'B83 hydrogen bomb', kg: 1200e6, nuclear: true, hob: 2200, note: '1.2 Mt, the largest bomb in US service' },
  { id: 'bravo', name: 'Castle Bravo', kg: 15e9, nuclear: true, hob: 2, note: '15 Mt on the ground, the largest US test' },
  { id: 'tsar', name: 'Tsar Bomba', kg: 50e9, nuclear: true, hob: 4000, note: '50 Mt at 4 km, the largest bomb ever set off' },
];
export function fmtYield(kg) {
  const f = (v, u) => (v >= 100 ? Math.round(v).toLocaleString('en-US') : +v.toPrecision(2)) + ' ' + u;
  return kg < 1 ? Math.round(kg * 1000) + ' g' : kg < 1000 ? f(kg, 'kg') : kg < 1e6 ? f(kg / 1e3, 't') : kg < 1e9 ? f(kg / 1e6, 'kt') : f(kg / 1e9, 'Mt');
}
// How much the fireball gas is worth to the fluid solver, set so that the solver's cloud
// tops land on the heights seen in atmospheric tests.
const CK = [[1e-6, 1], [.01, 1], [1, 1.32], [15, 1.4], [100, 1.35], [1000, 1.32], [15000, 1.48], [50000, 2.25]];
const CT = [[1e-7, .06], [1e-5, .13], [4e-4, .19], [.01, .33], [.6, 2.4], [1, 3.1], [15, 8.4], [100, 13.5], [1000, 20], [15000, 38], [50000, 60]];
const lerpT = (T, x) => { for (let i = 1; i < T.length; i++) if (x <= T[i][0] || i === T.length - 1) { const [a, u] = T[i - 1], [b, v] = T[i]; return u + (v - u) * clamp(log(x / a) / log(b / a), 0, 1.2); } };
export function cloudSetup(b) {
  const kt = b.kt, R = b.nuclear ? 55 * pow(kt, .4) * lerpT(CK, kt) : b.fbMax * 1.05;
  // Ground dust comes up only when the fireball or its afterwind reaches down to it
  const s = b.nuclear ? 1 - .6 * smooth(0, 120 * pow(kt, .4), b.y) : 1;
  return { R0: R, zc: max(b.y, R * .62), top: max(lerpT(CT, max(kt, 1e-7)) * 1000, R * 6), dustR: R * (b.nuclear ? 2.7 : 2.4), dustH: b.nuclear ? max(R * .3, min(b.y * .4, R * 1.6)) : R * .12, warm: b.nuclear ? .085 * smooth(20, 200, b.peak(1) / 1e3) : 0, dustM: s };
}
