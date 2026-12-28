// The script: what each moment is called, when it happened, how big it was,
// and the world around it. Playback time runs 0-52 s for the past and
// 52-240 s for the speculative future.
import * as THREE from 'three';
import { KEYS } from './genome.js';

export const NOW = 52, END = 240;
// years: negative = ago. size: real length or height in metres.
const T = [
  [-3.3e6, 'The first cut', 'A toolmaker of Lomekwi, Kenya', 1.2, 'Someone strikes one stone with another and keeps the sharp piece. Teeth and claws now have a rival that can be put down and picked up again.'],
  [-1.76e6, 'A shape held in the mind', 'Homo erectus, with a hand axe', 1.7, 'Both faces are worked to a plan before the first blow lands. Better food from better tools helps pay for a larger brain.'],
  [-4e5, 'Fire on demand', 'Homo heidelbergensis and its kin', 1.72, 'The oldest known traces of people striking their own fire are about this old. Cooking does part of the work that jaws and gut used to do.'],
  [-4.5e4, 'Borrowed fur, borrowed claws', 'Homo sapiens', 1.7, 'Bone needles stitch fitted clothes. A stone point on a long shaft puts the claw two metres from the hand.'],
  [-740, 'Repairing the senses', 'Homo sapiens, Italy', 1.68, 'Two ground lenses in a frame give old eyes back their reading years. For the first time a tool is worn on the face to mend the body.'],
  [0, 'Never out of reach', 'Homo sapiens, today', 1.7, 'Memory, maps and voices sit in the hand all day. Pacemakers, implanted hearing and powered limbs are already inside millions of us.'],
  [60, 'The first replacements', 'Homo sapiens, mended', 1.72, 'A lost arm is rebuilt with one that feels. Then people with healthy arms start to ask for it.'],
  [600, 'The second spine', 'Homo auctus', 1.86, 'A frame grows along the back and carries the load that ruins human backs. It is fitted in childhood and changes with the body.'],
  [2.5e4, 'Every part replaced once', 'Homo fabricatus', 1.95, 'Cells are swapped for machines of the same size, a few at a time. Nobody can name the day the old body ended. The face is kept, out of affection.'],
  [1e6, 'A mind with no walls', 'Homo communis', 2.1, 'Speech is too slow, so the mouth goes. The ring listens to a billion others. The skull swells to hold the part that stays private.'],
  [8e6, 'Any ground will do', 'Areanthropus', 2.6, 'Sealed skin needs no air. Fins on the back throw away heat, and long sprung feet suit a world with a third of the weight.'],
  [5e7, 'Letting go of the ground', 'Orbitanthropus', 5, 'With nothing to stand on, feet turn back into hands. Meals are over too: it unfolds black wings and eats sunlight.'],
  [1.5e8, 'Sailing on light', 'Velanthropus', 2400, 'Light pushes, very gently and for ever. The fingers become masts, and foil thinner than a cell wall is stretched between them.'],
  [3.5e8, 'The ark', 'Arcanthropus', 9000, 'Life on Earth is fading as the Sun brightens. The sails are drawn in and the body closes around a living piece of the old world.'],
  [6e8, 'One mind, many bodies', 'Pluranthropus', 4e5, 'One body can be lost, so it stops being one. Each new one carries its own garden, and a thought takes seconds to cross them all.'],
  [8.2e8, 'Taking their places', 'Globanthropus', 3e6, 'The drifting bodies lock into a single shell the size of a moon. What was a crowd is an individual again.'],
  [1e9, 'The first cell, again', 'Cellula secunda', 3.4e6, 'The oceans of Earth are gone. At the centre of the last body there is still a strand of DNA, copied without a break since the first cell. Now it lets go of its seeds.'],
];
export const STAGES = KEYS.map((k, i) => ({ t: k.t, year: T[i][0], title: T[i][1], name: T[i][2], size: T[i][3], text: T[i][4] }));

// what the body is doing between two keys, called out while it happens
export const CHANGES = [
  'The flake becomes an axe; the brain grows', 'The axe goes on a stick, and the stick is lit', 'The torch grows a point; hides become clothes', 'The spear is put down for a book', 'The page lights up',
  'The phone sinks into the hand', 'Metal climbs the limbs and the spine', 'Plates close over the last skin', 'The skull opens out, a ring assembles', 'The chest seals, heels lift, fins unfold', 'Feet become hands, wings of cells unfold', 'Fingers become masts, foil fills the gaps',
  'The sails are drawn in around a garden', 'New bodies bud from the first', 'The swarm locks into a lattice', 'The lattice grows a skin',
];

// --- the sampler: monotone cubics through every number ------------------------
const ts = KEYS.map(k => k.t), names = Object.keys(KEYS[5].g), N = KEYS.length;
for (const k of KEYS) for (const n of names) if (typeof k.g[n] !== 'number' || Number.isNaN(k.g[n])) k.g[n] = KEYS[5].g[n];
// Parts of a body do not change in lockstep: heads lead, hands and skin follow.
const lag = n => /^(e[A-Z]|m[LWHYZ]|j|br|fo|zy|cY|cW|cH|cB|cF|hs|rh|n[sbto])/.test(n) ? -0.05 : /^(a[A-Z\d]|web|fin|pat)/.test(n) ? 0.03 : /^(l[A-Z\d])/.test(n) ? -0.02 : /^(cloth|shirt)/.test(n) ? 0.1 : /^(t[ABLMTH]$)/.test(n) ? -0.04 : /^g[A-Z]/.test(n) ? 0.03 : /^(fur|furL|headFur|faceFur|sA|pA|scalp|hairL)/.test(n) ? 0.07 : 0;
function track(ys) {
  const m = new Float64Array(N), d = i => (ys[i + 1] - ys[i]) / (ts[i + 1] - ts[i]);
  for (let i = 1; i < N - 1; i++) { const a = d(i - 1), b = d(i), h0 = ts[i] - ts[i - 1], h1 = ts[i + 1] - ts[i]; if (a * b > 0) { const w1 = 2 * h1 + h0, w2 = h1 + 2 * h0; m[i] = (w1 + w2) / (w1 / a + w2 / b); } }
  return { ys, m };
}
const tracks = names.map(n => ({ n, lag: lag(n), ...track(KEYS.map(k => k.g[n])) }));
const cols = Object.keys(KEYS[5].c), ctracks = cols.map(n => { const c = KEYS.map(k => new THREE.Color(k.c[n])); return ['r', 'g', 'b'].map(ch => track(c.map(x => Math.sqrt(x[ch])))); });
const seg = t => { let i = 0; while (i < N - 2 && t > ts[i + 1]) i++; return i; };
const herm = (tr, i, u) => { const h = ts[i + 1] - ts[i], y = tr.ys, u2 = u * u, u3 = u2 * u; if (y[i] === y[i + 1]) return y[i]; return y[i] * (2 * u3 - 3 * u2 + 1) + h * tr.m[i] * (u3 - 2 * u2 + u) + y[i + 1] * (3 * u2 - 2 * u3) + h * tr.m[i + 1] * (u3 - u2); };
const G = {}, C = {}; cols.forEach(c => C[c] = new THREE.Color());
export function sample(t) {
  const i = seg(t), u0 = Math.min(1, Math.max(0, (t - ts[i]) / (ts[i + 1] - ts[i])));
  // settle a little on each species without ever stopping
  const u = u0 + 0.42 * (u0 * u0 * (3 - 2 * u0) - u0), w = 4 * u * (1 - u);
  for (const tr of tracks) G[tr.n] = herm(tr, i, Math.min(1, Math.max(0, u - tr.lag * w)));
  cols.forEach((c, k) => { const v = ctracks[k].map(tr => { const x = herm(tr, i, u); return x * x; }); C[c].setRGB(v[0], v[1], v[2]); });
  return { g: G, c: C, i, u: u0 };
}

// --- dates ------------------------------------------------------------------
export function yearAt(t) {
  const i = seg(t), u = Math.min(1, Math.max(0, (t - ts[i]) / (ts[i + 1] - ts[i]))), a = STAGES[i].year, b = STAGES[i + 1].year;
  if (a < 0 && b < 0) return -Math.exp(Math.log(-a) + (Math.log(-b) - Math.log(-a)) * u);
  if (a >= 0 && b > 0) { if (a === 0) return b * (Math.exp(3 * u) - 1) / (Math.exp(3) - 1); return Math.exp(Math.log(a) + (Math.log(b) - Math.log(a)) * u); }
  return a + (b - a) * u;
}
export function sizeAt(t) { const i = seg(t), u = Math.min(1, Math.max(0, (t - ts[i]) / (ts[i + 1] - ts[i]))); return Math.exp(Math.log(STAGES[i].size) + (Math.log(STAGES[i + 1].size) - Math.log(STAGES[i].size)) * u); }

// --- the world, keyed on the same clock ----------------------------------------
// zen/hor: sky; fog density; sun [elevation, azimuth, strength]; water surface height; ground height
// flora: kelp, reef, fern, scale trees, conifer, broadleaf, grass, savanna tree, rock, spire
const E = (t, o) => ({ t, space: 0, pl: [215, -40, 0], plG: 1, plH: 0, plC: 0, plM: 0, sunR: 1, ...o });
const F = (kelp = 0, reef = 0, fern = 0, lyco = 0, coni = 0, leaf = 0, grass = 0, acac = 0, rock = 0, spire = 0, o = {}) => ({ kelp, reef, fern, lyco, coni, leaf, grass, acac, rock, spire, house: 0, tower: 0, arco: 0, dome: 0, ...o });
const DRY = { caus: 0, micro: 0, water: -2, gy: 0 }, VOID = { caus: 0, micro: 0, water: -90, gy: -75, rough: 1, cloud: 0, star: 1, space: 1, zen: 0x010206, hor: 0x02040a, fog: 0.0006, rays: 0, gA: 0x05060a, gB: 0x0a0c12 };
const W = [
  E(0, { ...DRY, zen: 0x4a88c0, hor: 0xe0d8b0, fog: 0.03, sun: [40, 40, 5.2], sunC: 0xffe8b8, amb: 1.05, gA: 0x6a5830, gB: 0x8c7a42, rough: 0.5, rays: 0.5, part: 0.6, pSize: 0.4, pCol: 0xfff0c0, cloud: 0.45, star: 0, cam: [3.6, 6, 34], ...F(0, 0, 0.2, 0, 0, 0.35, 0.9, 0.7, 0.7) }),
  E(10, { ...DRY, zen: 0x4486c8, hor: 0xecd0a0, fog: 0.022, sun: [24, 38, 5.2], sunC: 0xffd090, amb: 1, gA: 0x7c6434, gB: 0xa88c4c, rough: 0.5, rays: 0.35, part: 0.5, pSize: 0.4, pCol: 0xffe8b0, cloud: 0.4, star: 0, cam: [4.1, 5, 36], ...F(0, 0, 0, 0, 0, 0, 1, 1, 0.6) }),
  E(20, { ...DRY, zen: 0x142647, hor: 0x5a5a78, fog: 0.045, sun: [26, 62, 1.7], sunC: 0xa8bcf0, amb: 0.7, gA: 0x2e2a1e, gB: 0x4a4430, rough: 0.5, rays: 0.2, part: 0.8, pSize: 0.4, pCol: 0xffa050, cloud: 0.35, star: 0.85, cam: [4.1, 5, 34], ...F(0, 0, 0.1, 0, 0.4, 0.2, 0.9, 0.2, 0.8) }),
  E(30, { ...DRY, zen: 0x6e96bc, hor: 0xe6e4e0, fog: 0.034, sun: [20, 44, 4.8], sunC: 0xffe2b8, amb: 1.1, gA: 0x8a8c80, gB: 0xd8dcdc, rough: 0.55, rays: 0.3, part: 1, pSize: 0.6, pCol: 0xffffff, cloud: 0.65, star: 0, cam: [4.5, 5, 32], ...F(0, 0, 0, 0, 0.8, 0, 0.3, 0, 1) }),
  E(41, { ...DRY, zen: 0x5a90c4, hor: 0xf0d8a8, fog: 0.026, sun: [30, 44, 5.2], sunC: 0xffe0a8, amb: 1.05, gA: 0x5c5a2c, gB: 0x8c8444, rough: 0.45, rays: 0.4, part: 0.6, pSize: 0.4, pCol: 0xffe8b0, cloud: 0.45, star: 0, cam: [4.1, 5, 34], ...F(0, 0, 0, 0, 0.15, 0.45, 0.8, 0, 0.4, 0, { house: 1 }) }),
  E(52, { ...DRY, zen: 0x3f86d0, hor: 0xd6e0e0, fog: 0.019, sun: [38, 42, 5.2], sunC: 0xfff0d4, amb: 1.1, gA: 0x4e5a2a, gB: 0x7a8440, rough: 0.35, rays: 0.3, part: 0.4, pSize: 0.4, pCol: 0xffffff, cloud: 0.5, star: 0, cam: [4.1, 5, 32], ...F(0, 0, 0, 0, 0, 0.5, 0.8, 0, 0.2, 0, { tower: 0.75 }) }),
  E(63, { ...DRY, zen: 0x3c5c96, hor: 0xf0a878, fog: 0.019, sun: [14, 46, 4.8], sunC: 0xffb87a, amb: 1.05, gA: 0x4a5030, gB: 0x747a48, rough: 0.3, rays: 0.4, part: 0.4, pSize: 0.4, pCol: 0xffd8b0, cloud: 0.45, star: 0.15, cam: [4.1, 5, 34], ...F(0, 0, 0, 0, 0, 0.35, 0.6, 0, 0.1, 0, { tower: 1, arco: 0.2 }) }),
  E(76, { ...DRY, zen: 0x16305c, hor: 0x6a7ca0, fog: 0.026, sun: [22, 60, 2.9], sunC: 0xb8ccff, amb: 1.05, gA: 0x34402a, gB: 0x5a6840, rough: 0.35, rays: 0.4, part: 0.7, pSize: 0.5, pCol: 0x9ae0ff, cloud: 0.35, star: 0.7, cam: [4.4, 5, 36], ...F(0, 0, 0.35, 0, 0, 0.3, 0.55, 0, 0.1, 0, { tower: 0.35, arco: 0.85 }) }),
  E(90, { ...DRY, zen: 0x5aa0c8, hor: 0xe8ecd8, fog: 0.028, sun: [42, 40, 5], sunC: 0xfff0d0, amb: 1.15, gA: 0x4a5c34, gB: 0x869a58, rough: 0.4, rays: 0.8, part: 0.8, pSize: 0.45, pCol: 0xf8ffd8, cloud: 0.45, star: 0, cam: [4.5, 5, 34], ...F(0, 0, 1, 0, 0, 0.55, 0.6, 0, 0.2, 0, { arco: 1 }) }),
  E(104, { ...DRY, zen: 0x0c1f3a, hor: 0x8a7468, fog: 0.028, sun: [16, 58, 3.2], sunC: 0xffd8b0, amb: 1.05, gA: 0x2c3230, gB: 0x5c5a4c, rough: 0.45, rays: 0.3, part: 0.9, pSize: 0.5, pCol: 0xc0c8ff, cloud: 0.2, star: 1, cam: [4.8, 4, 34], ...F(0, 0, 0.3, 0, 0, 0, 0.12, 0, 0.6, 0.15, { arco: 0.6 }) }),
  E(119, { ...DRY, zen: 0x5e3c2e, hor: 0xd89468, fog: 0.026, sun: [26, 48, 4.6], sunC: 0xffe0c4, amb: 1.05, gA: 0x7a3e22, gB: 0xb06a3c, rough: 1.0, rays: 0.1, part: 0.6, pSize: 0.4, pCol: 0xffb888, cloud: 0.06, star: 0.35, sunR: 0.66, cam: [5.4, 5, 36], ...F(0, 0, 0, 0, 0, 0, 0, 0, 1, 0.35, { dome: 1 }) }),
  E(126, { ...DRY, zen: 0x140c10, hor: 0x5a3626, fog: 0.028, sun: [26, 48, 4.8], sunC: 0xffeedd, amb: 1, water: -30, gy: -14, gA: 0x7a3e22, gB: 0xb06a3c, rough: 1.4, rays: 0, part: 0.3, pSize: 0.4, pCol: 0xffc8a0, cloud: 0, star: 0.9, space: 0.6, sunR: 0.7, pl: [205, -70, 52], plM: 1, cam: [6.0, 12, 34], ...F(0, 0, 0, 0, 0, 0, 0, 0, 0, 0) }),
  E(135, { ...VOID, sun: [34, 62, 5.2], sunC: 0xfff6ea, amb: 1.0, part: 0.12, pSize: 0.3, pCol: 0xffffff, pl: [212, -40, 44], plC: 1, cam: [7.0, 14, 30], ...F() }),
  E(152, { ...VOID, sun: [30, 78, 5.6], sunC: 0xfff2dc, amb: 0.95, part: 0.2, pSize: 0.35, pCol: 0xffe8c0, pl: [203, -3, 9], plC: 1, cam: [7.6, 22, 38], ...F() }),
  E(171, { ...VOID, zen: 0x02040a, hor: 0x040810, sun: [36, 66, 5.4], sunC: 0xfff0d8, amb: 1.05, part: 0.25, pSize: 0.35, pCol: 0xd8ffe8, pl: [196, -16, 17], plG: 0.45, plH: 0.2, cam: [4.6, 12, 32], ...F() }),
  E(191, { ...VOID, zen: 0x03050e, hor: 0x060a18, sun: [30, 70, 5.2], sunC: 0xffecd0, amb: 1.05, part: 0.4, pSize: 0.4, pCol: 0xb8e8ff, pl: [178, -8, 8], plG: 0.12, plH: 0.5, cam: [6.4, 14, 34], ...F() }),
  E(213, { ...VOID, zen: 0x05050c, hor: 0x0a0a16, sun: [28, 66, 5.2], sunC: 0xffe4bc, amb: 1.05, part: 0.4, pSize: 0.4, pCol: 0xffe8c0, pl: [184, 6, 6], plG: 0, plH: 0.8, sunR: 1.2, cam: [6.0, 12, 34], ...F() }),
  E(240, { ...VOID, zen: 0x0a0608, hor: 0x140c0c, sun: [30, 58, 5.2], sunC: 0xffdcaa, amb: 1.15, part: 0.8, pSize: 0.7, pCol: 0xfff0c0, pl: [190, -14, 9], plG: 0, plH: 1, sunR: 1.4, cam: [4.9, 10, 30], ...F() }),
];
const wk = Object.keys(W[0]).filter(k => k !== 't'), WC = ['zen', 'hor', 'sunC', 'gA', 'gB', 'pCol'];
for (const w of W) for (const k of WC) w[k] = new THREE.Color(w[k]);
const out = {}; for (const k of wk) out[k] = WC.includes(k) ? new THREE.Color() : Array.isArray(W[0][k]) ? [0, 0, 0] : 0;
export function world(t) {
  let i = 0; while (i < W.length - 2 && t > W[i + 1].t) i++;
  const A = W[i], B = W[i + 1], x = Math.min(1, Math.max(0, (t - A.t) / (B.t - A.t))), u = x * x * (3 - 2 * x);
  for (const k of wk) { if (WC.includes(k)) out[k].copy(A[k]).lerp(B[k], u); else if (Array.isArray(A[k])) for (let j = 0; j < 3; j++) out[k][j] = A[k][j] + (B[k][j] - A[k][j]) * u; else out[k] = A[k] + (B[k] - A[k]) * u; }
  return out;
}
