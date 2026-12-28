// The dance. Steps are written the way a dancer counts them, six quick beats to the bar of a jig.
//   "2:F>3.2"  land on beat 2 in position F, leave the floor at 3.2
//   "1.8^kickH" foot passes through a high kick at 1.8        "0~TO" the toe brushes the floor
//   "0=B>.6"   keep standing where you are until .6            "!" stamp it
// `a` is the leading foot, `b` the other. Every phrase is danced on the right foot, then again on the left.
import * as THREE from 'three';
import { clamp, lerp, sstep } from './sdf.js';

// ground positions: x out from the centre line, z forward, turnout, heel lift in degrees
const G = {
  F: [0.036, 0.150, 38, 48], B: [0.036, -0.080, 38, 48], N: [0.075, 0.03, 26, 42], S: [0.150, 0.03, 34, 46],
  P: [0.0, 0.40, 14, 66], FF: [0.055, 0.12, 34, 6], FB: [0.060, -0.02, 34, 8], TO: [0.040, 0.32, 16, 34], TI: [0.045, 0.19, 24, 40],
  TF: [0.050, 0.105, 16, 86, 'tip'], TB: [0.050, -0.060, 16, 86, 'tip'], H: [0.070, 0.17, 16, -24, 'heel'], ST: [0.080, 0.100, 36, 4], SB: [0.066, -0.080, 36, 6],
};
// positions in the air: ankle x out, height, z forward, point of the toe, knee [out, up, forward]
const A = {
  low: [0.05, 0.20, 0.08, 0.9, [0.35, 0, 1]], lift: [0.03, 0.44, 0.26, 1, [0.35, 0, 1]], cut: [-0.065, 0.80, 0.20, 1, [0.55, 0.35, 1]],
  kickM: [0.02, 0.52, 0.70, 1, [0.25, 0.6, 1]], kick: [0.02, 0.90, 0.85, 1, [0.35, 0.15, 0.6]], kickH: [0.03, 1.06, 0.86, 1, [0.35, 0.15, 0.6]],
  bum: [0.07, 0.80, -0.31, 1, [0.12, -1, 0.35]], hook: [0.03, 0.36, -0.15, 1, [0.40, -0.2, 1]], back: [0.05, 0.50, -0.62, 1, [0.4, -0.6, 0.8]],
  tuck: [0.06, 0.46, 0.08, 1, [0.5, 0.2, 1]], cO: [0.17, 0.42, 0.66, 1, [0.4, 0.8, 1]], cC: [0.046, 0.44, 0.68, 1, [0.4, 0.8, 1]],
  side: [0.50, 0.60, 0.22, 1, [0.9, 0.5, 0.6]],
};

// name: [beats, a, b, changes lead?, options]
const M = {
  skip:   [6, '0:F>1.6 2.4^low 3:F>4.3 5:F>5.6', '0.9^hook 2:B>3.2 4.2^cut 5.3^kickM', 1],
  cutj:   [6, '0.9^cut 2.0^cut 3:F>4.3 5:F>5.6', '0:B>1.35 2:B>3.2 4:B>4.8 5.45^lift', 1],
  kick:   [6, '0.6^lift 1.7^kickH 3.1:F>4.3 5:F>5.6', '0:B>1.0 2:B>3.3 4.05:B>4.8 5.45^lift', 1],
  leap:   [6, '0.5^lift 1.7^kick 3.7:F>4.9 5.5:F>5.85', '0:B>1.1 2.4^back 4.5:B>5.3 5.75^low', 1],
  clicks: [6, '0:F>1.25 2.05^cO 2.5^cC 2.95^cO 3.4^cC 4.7:F>5.6', '0:B>1.25 2.05^cO 2.5^cC 2.95^cO 3.4^cC 4.5:B>5.75', 0, { click: [2.5, 3.4] }],
  treb:   [6, '0~TO 0.5~TI 1.2^hook 2:B>3.6 4:F>5.15', '0=B>0.62 1:F>2.35 3~TO 3.5~TI 4.2^hook 5:B>6', 0],
  rally:  [12, '0~TO 0.5~TI 1:F>2.7 3~TO 3.5~TI 4:F>5.6 6:ST>8.6! 9:ST>11.5!', '0=B>1.3 1.5~TO 2~TI 2.5:F>4.2 4.5~TO 5~TI 5.5:F>7.3 7.5:SB>11.4!', 1],
  drum:   [6, '0:H>0.7 1:ST>2.6! 3:ST>3.8 4:H>4.7 5:ST>5.8!', '0=SB>0.4 0.5:SB>0.9! 1.5:H>2.2 2.5:SB>3.3! 3.5:SB>5.3! 5.5:SB>5.9', 1],
  rock:   [6, '0:TF>1.4 2:TB>2.6 3:TF>4.4 5:TB>5.6', '0:TB>1.4 2:TF>2.6 3:TB>4.4 5:TF>5.6', 0],
  twalk:  [6, '0:TF>1.25 2:TF>3.25 4:TF>5.25', '0=TB>0.25 1:TF>2.25 3:TF>4.25 5:TF>6.15', 0],
  sevens: [12, '0:S>1.15 2:S>3.15 4:S>5.15 6:S>7.5 8.3^cut 9:F>10.3 11:F>11.6', '0=B>0.2 1:B>2.15 3:B>4.15 5:B>6.15 7:B>9.2 10:B>10.8 11.4^lift', 1, { tv: [0, 0.62] }],
  bumk:   [6, '1.0^bum 2:N>2.75 3.9^bum 5:N>5.7', '0:N>1.4 2.2^bum 3:N>4.4 5.4^low', 1],
  spin:   [6, '0:F>1.1 2:F>3.1 4:F>5.1', '0=B>0.3 1:B>2.1 3:B>4.1 5:B>5.75', 0, { turn: [0, 6] }],
  aspin:  [6, '0:F>1.2 2.6^cut 4.2:F>5.6', '0:B>1.2 2.6^tuck 4:B>5.75', 1, { turn: [0.6, 4.3] }],
  sciss:  [6, '0:F>0.62 1:B>1.62 2:F>2.62 3:B>3.62 4:F>4.62 5:B>5.6', '0:B>0.62 1:F>1.62 2:B>2.62 3:F>3.62 4:B>4.62 5:F>5.6', 0],
  point:  [6, '0:P>1.1 2.0^cut 3:F>4.3 5:F>5.6', '0:B>1.3 2:B>3.2 4:B>4.8 5.45^lift', 1],
  fin:    [12, '0:F>1.25 2.05^cO 2.5^cC 2.95^cO 3.4^cC 4.7:F>5.5 6:ST>7.6! 9:P>11.4', '0:B>1.25 2.05^cO 2.5^cC 2.95^cO 3.4^cC 4.5:B>5.7 5.7^low 7:SB>11.3!', 1, { click: [2.5, 3.4] }],
  trebk:  [6, '0~TO 0.5~TI 1.6^kickH 3:F>4.2 5:F>5.6', '0=B>0.62 1:B>3.2 3.5^low 4:B>4.8 5.45^lift', 1],
};

// phrases of eight bars: [step, x, z, facing in degrees] is where that step ends
const ring = (names, rx, rz, z0) => names.map((n, i) => { const k = i + 1, t = (k / names.length) * Math.PI * 2, last = k === names.length; return [n, last ? 0 : rx * Math.sin(t), last ? z0 : z0 - rz + rz * Math.cos(t), last ? 360 : 90 + (Math.atan2(rz * Math.sin(t), rx * Math.cos(t)) * 180 / Math.PI + 360) % 360]; });
const PH = {
  lead: ring(['skip', 'skip', 'skip', 'leap', 'skip', 'skip', 'leap', 'cutj'], 1.75, 0.95, 0.2),
  rise: [['point', 0, 0.35, 0], ['cutj', 0.25, 0.4, 15], ['point', 0.2, 0.5, 0], ['cutj', -0.1, 0.5, -15], ['leap', 0, 1.2, 0], ['kick', 0, 1.0, 0], ['spin', 0, 0.5, 0], ['cutj', 0, 0.2, 0]],
  side: [['sevens', 1.45, 0.2, 0], ['sevens', 0, 0.2, 0], ['leap', 0.55, 0.9, 25], ['leap', -0.3, 0.9, -25], ['fin', 0, 0.3, 0]],
  cuts: [['cutj', 0, 0.35, 0], ['bumk', 0, 0.5, 0], ['sciss', 0, 0.6, 0], ['kick', 0.2, 0.7, 12], ['cutj', 0, 0.7, -12], ['bumk', 0, 0.6, 0], ['clicks', 0, 0.7, 0], ['skip', 0, 0.3, 0]],
  treb: [['treb', 0, 0.35, 0], ['treb', 0, 0.45, 0], ['rally', 0, 0.55, 0], ['treb', 0.35, 0.5, 20], ['treb', 0, 0.55, 0], ['rally', 0, 0.4, 0]],
  drum: [['drum', 0, 0.4, 0], ['drum', 0, 0.4, 0], ['rock', 0, 0.45, 0], ['twalk', 0, 0.95, 0], ['twalk', 0, 1.35, 0], ['rock', 0, 1.3, 0], ['rally', 0, 0.7, 0]],
  fly:  [['sevens', 1.5, 0.4, 0], ['aspin', 1.3, 0.6, 0], ['kick', 0.9, 0.7, 0], ['sevens', -0.5, 0.5, 0], ['aspin', -0.3, 0.7, 0], ['kick', 0, 0.7, 0]],
  mix:  [['treb', 0, 0.7, 0], ['clicks', 0, 0.8, 0], ['trebk', 0, 0.8, 0], ['leap', 0.7, 0.3, 60], ['spin', 0.2, 0.1, 0], ['sciss', 0, 0.3, 0], ['fin', 0, 0.4, 0]],
  storm: ring(['leap', 'leap', 'leap', 'aspin', 'leap', 'leap', 'leap', 'spin'], 2.05, 1.1, 0.4),
  last: [['sciss', 0, 0.5, 0], ['trebk', 0, 0.6, 0], ['treb', 0, 0.7, 0], ['clicks', 0, 0.8, 0], ['aspin', 0, 0.8, 0], ['sciss', 0, 0.9, 0], ['fin', 0, 0.8, 0]],
};
export const SECTIONS = [
  { name: 'Standing in line', bars: 8, bpm: 112 },
  { name: 'The Kesh', tune: 'kesh', bpm: 116, ph: ['lead', 'rise'] },
  { name: 'The Swallowtail', tune: 'swallow', bpm: 121, ph: ['side', 'cuts'] },
  { name: 'Morrison’s', tune: 'morrison', bpm: 126, ph: ['treb', 'drum'] },
  { name: 'The Irish Washerwoman', tune: 'washer', bpm: 131, ph: ['fly', 'mix'] },
  { name: 'The Kesh, flat out', tune: 'kesh2', bpm: 139, ph: ['storm', 'last'] },
  { name: 'Finish', bars: 12, bpm: 139 },
];
SECTIONS.forEach((s) => { if (s.ph) s.bars = 32; });
{ let e = 0, t = 2.0; for (const s of SECTIONS) { s.e0 = e; s.t0 = t; s.beat = 60 / s.bpm / 3; e += s.bars * 6; t += s.bars * 6 * s.beat; s.e1 = e; s.t1 = t; } }
export const DURATION = SECTIONS.at(-1).t1;
export const tOf = (e) => { const s = SECTIONS.find((q) => e < q.e1) || SECTIONS.at(-1); return s.t0 + (e - s.e0) * s.beat; };
export const eOf = (t) => { const s = SECTIONS.find((q) => t < q.t1) || SECTIONS.at(-1); return s.e0 + (t - s.t0) / s.beat; };

const D = Math.PI / 180, TR = /([\d.]+)([:^~=])(\w+?)(?:>([\d.]+))?(!?)(?:\s|$)/g;
const JOINT = { flat: 0.024, tip: 0.076 };
const v3 = (x, y, z) => new THREE.Vector3(x, y, z), X = v3(1, 0, 0), YY = v3(0, 1, 0);

// ankle position and foot rotation for a grounded foot
function plant(key, side, pitch) {
  const yaw = key.psi + side * key.turn * D, q = new THREE.Quaternion().setFromAxisAngle(YY, yaw), qp = new THREE.Quaternion().setFromAxisAngle(X, pitch * D), foot = q.clone().multiply(qp);
  let ankle;
  if (key.mode === 'heel') ankle = v3(0, 0.09, 0.055).applyQuaternion(foot).add(v3(key.wx, 0.002, key.wz)); // rolls on the heel
  else ankle = v3(0, 0.066, -0.118).applyQuaternion(foot).add(v3(key.wx, key.mode === 'tip' ? JOINT.tip : JOINT.flat, key.wz));
  return { ankle, foot, toe: key.mode === 'tip' || key.mode === 'heel' ? foot.clone() : q };
}

export function buildDance() {
  const feet = [[], []], root = [], taps = [], turns = [], steps = [];
  let e = 0, sign = -1; // first phrase on the right foot
  root.push({ e: 0, x: 0, z: 0.2, h: 0 });
  // opening: stand in first position, show the point, gather
  const S = SECTIONS;
  feet[1].push({ e: -9, g: 1, p: 'F', up: 23.2 }, { e: 24, g: 1, p: 'P', up: 40.6 }, { e: 42, g: 1, p: 'F', up: 46.6 });
  feet[0].push({ e: -9, g: 1, p: 'B', up: 46.4 });
  feet[1].push({ e: 47.2, g: 0, p: 'low' }); feet[0].push({ e: 47.2, g: 0, p: 'low' });
  root.push({ e: 42, x: 0, z: 0.2, h: 0 }, { e: 48, x: 0, z: 0.2, h: 0 });
  e = 48; let H = 0;
  for (const s of S) if (s.ph) for (const name of s.ph) for (const rep of [0, 1]) {
    const mir = rep ? 1 : -1; let lead = rep ? 0 : 1; const H0 = H;
    steps.push({ e, name, side: rep ? 'left' : 'right' });
    for (const [m, x, z, face] of PH[name]) {
      const [len, ka, kb, swap, o = {}] = M[m], other = 1 - lead;
      for (const [f, str] of [[lead, ka], [other, kb]]) for (const c of (str + ' ').matchAll(TR)) {
        const [, at, op, p, up, bang] = c, k = { e: e + +at, p, g: op === '^' ? 0 : 1, brush: op === '~', keep: op === '=', bang: !!bang };
        if (k.g) k.up = up ? e + +up : k.e + (k.brush ? 0.12 : 0.8);
        feet[f].push(k);
      }
      if (o.click) for (const c of o.click) taps.push({ e: e + c, kind: 'click', v: 0.9, foot: lead });
      // the ring is danced sunwise on the right, the other way on the left
      let nh = H0 + mir * face * -1 * -1;
      if (o.turn) { const d = (lead ? -1 : 1) * 360; turns.push({ a: e + o.turn[0], b: e + o.turn[1], d }); }
      root.push({ e: e + len, x: mir * x, z, h: nh, tv: o.tv });
      H = nh; e += len; if (swap) lead = other;
    }
  }
  // finish: one last flying click, two stamps, hold, then a bow
  const f0 = e;
  const last = [['0:F>1.2 2.3^cO 2.8^cC 3.2^cO 3.6^cC 5:ST>5.8! 6.5:ST>7.6! 9:P>66', 1], ['0:B>1.2 2.4^cO 2.8^cC 3.2^cO 3.6^cC 4.8:SB>6.3! 7.5:SB>66!', 0]];
  for (const [str, f] of last) for (const c of (str + ' ').matchAll(TR)) { const [, at, op, p, up, bang] = c; feet[f].push({ e: f0 + +at, p, g: op === '^' ? 0 : 1, up: up ? f0 + +up : 0, bang: !!bang }); }
  taps.push({ e: f0 + 2.8, kind: 'click', v: 1, foot: 0 }, { e: f0 + 3.6, kind: 'click', v: 1, foot: 0 });
  root.push({ e: f0 + 5, x: 0, z: 0.9, h: H }, { e: f0 + 90, x: 0, z: 0.9, h: H });
  for (const r of root) r.t = tOf(r.e);
  for (const r of turns) { r.a = tOf(r.a); r.b = tOf(r.b); }

  // ---- where the body is ----
  const idx = (a, t) => { let lo = 0, hi = a.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (a[m].t <= t) lo = m; else hi = m - 1; } return lo; };
  const slope = (i, c) => { const a = root[Math.max(0, i - 1)], b = root[Math.min(root.length - 1, i + 1)], k = root[i]; if (a === k || b === k) return 0; const s0 = (k[c] - a[c]) / (k.t - a.t), s1 = (b[c] - k[c]) / (b.t - k.t); return s0 * s1 <= 0 && c === 'h' ? 0 : (s0 + s1) * 0.5 * (s0 * s1 <= 0 ? 0.3 : 0.9); };
  function rootAt(t) {
    const i = Math.min(idx(root, t), root.length - 2), a = root[i], b = root[i + 1], L = b.t - a.t; let u = clamp((t - a.t) / L, 0, 1);
    const o = { x: 0, z: 0, h: 0 };
    if (b.tv) { u = clamp(u / b.tv[1], 0, 1); const s = u < 0.12 ? (u * u) / 0.24 : u > 0.85 ? 1 - Math.pow(1 - u, 2) / 0.3 * 1 : 0; const f = lerp(sstep(0, 1, u), u, 0.75); o.x = lerp(a.x, b.x, f); o.z = lerp(a.z, b.z, f); o.h = lerp(a.h, b.h, u); }
    else for (const c of ['x', 'z', 'h']) { const m0 = a.tv ? 0 : slope(i, c), m1 = root[i + 2] && root[i + 2].tv ? 0 : slope(i + 1, c), u2 = u * u, u3 = u2 * u; o[c] = (2 * u3 - 3 * u2 + 1) * a[c] + (u3 - 2 * u2 + u) * L * m0 + (3 * u2 - 2 * u3) * b[c] + (u3 - u2) * L * m1; }
    for (const k of turns) if (t > k.a) o.h += k.d * (t >= k.b ? 1 : sstep(0, 1, (t - k.a) / (k.b - k.a)) * 0.6 + 0.4 * ((t - k.a) / (k.b - k.a)));
    o.psi = o.h * D; return o;
  }

  // ---- resolve foot keys to seconds and world positions ----
  const resolved = [];
  for (let f = 0; f < 2; f++) {
    const side = f === 0 ? 1 : -1, K = feet[f].sort((a, b) => a.e - b.e), out = [];
    for (const k of K) {
      const prev = out.at(-1);
      if (k.keep && prev && prev.g && !prev.brush && k.e - prev.up < 1.2) { prev.up = Math.max(prev.up, k.up); continue; }
      out.push(k);
    }
    for (let i = 0; i < out.length; i++) {
      const k = out[i], n = out[i + 1];
      if (k.g && n && k.up > n.e - 0.22) k.up = Math.max(k.e + 0.05, n.e - 0.36);
    }
    for (const k of out) {
      k.t = k.e < 0 ? k.e : tOf(k.e);
      if (!k.g) { const a = A[k.p]; Object.assign(k, { x: a[0], y: a[1], z: a[2], pt: a[3], pole: a[4] }); continue; }
      k.tu = tOf(k.up); const g = G[k.p], r = rootAt(Math.max(0, k.t)), c = Math.cos(r.psi), s = Math.sin(r.psi), x = side * g[0], z = g[1];
      Object.assign(k, { psi: r.psi, wx: r.x + c * x + s * z, wz: r.z - s * x + c * z, turn: g[2], pitch: g[3], mode: g[4] || 'flat' });
      if (k.t > 0) taps.push({ t: k.t, kind: k.brush ? 'brush' : k.bang ? 'stamp' : g[4] === 'heel' ? 'heel' : g[4] === 'tip' ? 'tip' : 'toe', v: k.brush ? 0.45 : k.bang ? 1 : k.p === 'P' ? 0.5 : k.p === 'F' || k.p === 'S' ? 0.8 : 0.66, foot: f, x: k.wx, z: k.wz });
    }
    resolved.push(out);
  }
  // while travelling, keep the front foot in front of, and the back foot behind, the one already down
  { const SP = { F: 0.23, B: -0.23, ST: 0.18, SB: -0.18 }, all = resolved.flatMap((o, f) => o.filter((k) => k.g && SP[k.p] && k.t > 0).map((k) => [k, f])).sort((a, b) => a[0].t - b[0].t);
    for (const [k, f] of all) { const o = resolved[1 - f].find((q) => q.g && !q.brush && q.t <= k.t - 1e-4 && q.tu > k.t + 0.01); if (!o) continue; const c = Math.cos(k.psi), s = Math.sin(k.psi), dz = s * (k.wx - o.wx) + c * (k.wz - o.wz), sp = SP[k.p], fix = sp > 0 ? clamp(sp - dz, 0, 0.12) : clamp(sp - dz, -0.12, 0); k.wx += s * fix; k.wz += c * fix; } }
  for (let f = 0; f < 2; f++) {
    const out = resolved[f];
    // glue in a small rounded step wherever a foot goes from floor to floor
    const full = [];
    for (let i = 0; i < out.length; i++) { full.push(out[i]); const a = out[i], b = out[i + 1]; if (b && a.g && b.g && !b.brush && !a.brush) { const gap = b.t - a.tu; full.push({ g: 0, auto: 1, t: a.tu + gap * 0.5, from: a, to: b, lift: 0.035 + 0.16 * Math.min(gap, 0.35), pt: 0.7, pole: [0.38, 0, 1], out: Math.abs(G[a.p][1] - G[b.p][1]) > 0.08 ? 0.055 : 0.015 }); } }
    feet[f] = full;
  }
  for (const k of taps) if (k.t === undefined) k.t = tOf(k.e);
  taps.sort((a, b) => a.t - b.t);

  // ---- body height: ballistic while airborne, a soft knee and ankle spring on the floor ----
  const sup = []; for (const K of feet) for (const k of K) if (k.g && !k.brush) sup.push([k.t, k.tu]);
  sup.sort((a, b) => a[0] - b[0]); const con = [];
  for (const s of sup) { const l = con.at(-1); if (l && s[0] <= l[1] + 0.012) l[1] = Math.max(l[1], s[1]); else con.push([...s]); }
  const g0 = 11.8, hSeg = [];
  for (let i = 0; i < con.length; i++) {
    const [a, b] = con[i], T0 = i ? a - con[i - 1][1] : 0, T1 = i < con.length - 1 ? con[i + 1][0] - b : 0, L = b - a, v0 = -g0 * T0 / 2, v1 = g0 * T1 / 2;
    if (L < 0.3) hSeg.push({ t: a, L, y0: 0, v0, y1: 0, v1 }); else { const l0 = Math.min(L * 0.5, 0.26), l1 = Math.min(L * 0.45, 0.22); hSeg.push({ t: a, L: l0, y0: 0, v0, y1: 0, v1: 0 }, { t: a + l0, L: L - l0 - l1, y0: 0, v0: 0, y1: 0, v1: 0 }, { t: b - l1, L: l1, y0: 0, v0: 0, y1: 0, v1 }); }
    if (T1) hSeg.push({ t: b, L: T1, air: 1, v: v1 });
  }
  // sink a little into flat-footed stamps and heel work
  const flats = []; for (const K of feet) for (const k of K) if (k.g && !k.brush && k.pitch < 20) flats.push([k.t, k.tu]); flats.sort((a, b) => a[0] - b[0]);
  const drop = (t) => { let d = 0; for (const [a, b] of flats) { if (a > t + 0.2) break; if (b < t - 0.2) continue; d = Math.max(d, sstep(a - 0.12, a + 0.02, t) * (1 - sstep(b - 0.02, b + 0.13, t))); } return d; };
  const height = (t) => hop(t) - 0.050 * drop(t);
  const hop = (t) => { const s = hSeg[idx(hSeg, t)], x = clamp(t - s.t, 0, s.L || 1); if (s.air) return s.v * x - g0 * x * x / 2; if (!s.L) return 0; const u = x / s.L, u2 = u * u, u3 = u2 * u; return Math.max(-0.062, (u3 - 2 * u2 + u) * s.L * s.v0 + (u3 - u2) * s.L * s.v1); };

  const cos = Math.cos, sin = Math.sin;
  function footAt(f, t, r, h) {
    const K = feet[f], side = f === 0 ? 1 : -1, i = Math.max(0, idx(K, t)), k = K[i];
    const c = cos(r.psi), s = sin(r.psi);
    const toLocal = (p) => { const x = p.x - r.x, z = p.z - r.z; return v3(c * x - s * z, p.y - h, s * x + c * z); };
    const toWorld = (p) => v3(r.x + c * p.x + s * p.z, p.y + h, r.z - s * p.x + c * p.z);
    if (k.g && t <= k.tu) {
      const soft = k.mode === 'flat' && k.pitch > 20 ? clamp(h, -0.06, 0) * 230 : 0, pl = plant(k, side, k.pitch + soft);
      return { ...pl, ground: 1, key: k, w: 0, pole: v3(side * 0.62, 0, 1) };
    }
    // in the air: spline in the body's own frame, so jumps carry the feet with them
    const node = (n) => {
      if (n.g) return toLocal(plant(n, side, n.pitch).ankle);
      if (n.auto) { const a = toLocal(plant(n.from, side, n.from.pitch).ankle), b = toLocal(plant(n.to, side, n.to.pitch).ankle), m = a.add(b).multiplyScalar(0.5); m.x += side * n.out; m.y += n.lift; return m; }
      return v3(side * n.x, n.y - 0.012, n.z);
    };
    const n1 = K[Math.min(i + 1, K.length - 1)], n0 = K[Math.max(0, i - 1)], n2 = K[Math.min(i + 2, K.length - 1)];
    const ta = k.g ? k.tu : k.t, tb = n1.t, L = Math.max(1e-3, tb - ta), u = clamp((t - ta) / L, 0, 1), pa = node(k), pb = node(n1);
    const ma = v3(0, 0, 0), mb = v3(0, 0, 0);
    if (!k.g) ma.subVectors(pb, node(n0)).divideScalar(Math.max(0.05, tb - (n0.g ? n0.tu : n0.t))).multiplyScalar(0.8); else ma.set(0, 0.6, 0);
    if (!n1.g) mb.subVectors(node(n2), pa).divideScalar(Math.max(0.05, n2.t - ta)).multiplyScalar(0.8); else mb.set((pb.x - pa.x) / L * 0.2, -0.9, (pb.z - pa.z) / L * 0.2);
    const u2 = u * u, u3 = u2 * u, p = pa.multiplyScalar(2 * u3 - 3 * u2 + 1).addScaledVector(ma, (u3 - 2 * u2 + u) * L).addScaledVector(pb, 3 * u2 - 2 * u3).addScaledVector(mb, (u3 - u2) * L);
    // how much the foot follows the shin (1) or the floor it is leaving / meeting (0)
    let w = 1, gk = null; if (k.g) { w = sstep(0, Math.min(0.09, L * 0.8), t - ta); gk = k; } if (n1.g) { const w1 = sstep(0, Math.min(0.10, L * 0.8), tb - t); if (w1 < w || !k.g) gk = n1; w = Math.min(w, w1); }
    const mix = sstep(0, 1, u), pA = k.g ? [0.62, 0, 1] : k.pole, pB = n1.g ? [0.62, 0, 1] : n1.pole;
    const pole = v3(side * lerp(pA[0], pB[0], mix), lerp(pA[1], pB[1], mix), lerp(pA[2], pB[2], mix));
    const gp = gk ? plant(gk, side, gk.pitch) : null;
    return { ankle: toWorld(p), ground: 0, w, foot: gp && gp.foot, toe: gp && gp.toe, pole, free: Math.min(k.g ? t - ta : 9, n1.g ? tb - t : 9) };
  }
  // a passing foot goes round the outside of the other leg, never through it
  function part(F, r, h) {
    const c = cos(r.psi), s = sin(r.psi), L = F.map((f) => ({ x: c * (f.ankle.x - r.x) - s * (f.ankle.z - r.z), y: f.ankle.y, z: s * (f.ankle.x - r.x) + c * (f.ankle.z - r.z) })), a = L[0], b = L[1];
    const gap = a.x - b.x, dz = Math.abs(a.z - b.z), near = sstep(0.50, 0.26, Math.abs(a.y - b.y)), need = 0.135 - Math.max(0, dz - 0.05) * 1.7, k = 0.05, diff = need - gap;
    const push = near * (diff > k ? diff : diff < -k ? 0 : ((diff + k) * (diff + k)) / (4 * k)); if (push < 1e-5) return;
    const fa = F[0].ground ? 0 : F[0].w * Math.min(1, F[0].free / 0.05), fb = F[1].ground ? 0 : F[1].w * Math.min(1, F[1].free / 0.05), tot = Math.max(1, fa + fb);
    for (const [f, w, q] of [[F[0], fa, 1], [F[1], fb, -1]]) if (w) { const m = (push * w * q) / tot; f.ankle.x += c * m; f.ankle.z -= s * m; }
  }
  function pose(t) {
    t = clamp(t, 0, DURATION); const r = rootAt(t), h = height(t);
    const F = [footAt(0, t, r, h), footAt(1, t, r, h)]; part(F, r, h); return { t, root: r, h, feet: F };
  }
  const bowT = tOf(f0 + 30), endT = tOf(f0 + 9);
  return { plant, pose, taps, rootAt, height, steps: steps.map((s) => ({ ...s, t: tOf(s.e) })), bowT, endT, feet, con };
}
