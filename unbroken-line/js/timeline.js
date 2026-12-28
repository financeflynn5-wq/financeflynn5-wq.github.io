// The script: what each moment is called, when it happened, how big it was,
// and the world around it. Playback time runs 0-180 s for the past and
// 180-300 s for the speculative future.
import * as THREE from 'three';
import { KEYS } from './genome.js';

export const NOW = 180, END = 300;
// years: negative = ago. size: real length or height in metres.
const T = [
  [-4.2e9, 'The first cell', 'LUCA, the last universal common ancestor', 1e-6, 'A bag of salt water and copied instructions, living on chemical energy near a deep-sea vent. Everything alive descends from it.'],
  [-2.6e9, 'The reaching cell', 'An Asgard-type archaeon', 2e-6, 'Long arms trade food with neighbouring bacteria. One of those neighbours is about to move in for good.'],
  [-1.9e9, 'The merger', 'First eukaryote', 1.2e-5, 'The bacterium inside becomes the mitochondrion. With power to spare, the DNA gets its own room: a nucleus.'],
  [-1.0e9, 'One tail at the back', 'Opisthokont', 8e-6, 'A single whip pushes from behind. Human sperm still swim this way.'],
  [-8.0e8, 'Cells that stay together', 'Choanoflagellate-like colony', 3e-5, 'Daughters divide but stop separating. Sticking together makes them harder to swallow.'],
  [-6.5e8, 'The hollow ball', 'Earliest animal', 4e-4, 'Dozens of cells share one skin and one inside. Every human embryo still passes through this shape.'],
  [-5.55e8, 'A front and a back', 'Ikaria-like bilaterian', 5e-3, 'The ball stretches into a worm. Now there is a head end, a tail end, a left and a right.'],
  [-5.3e8, 'The stiff rod', 'Early chordate', 0.04, 'A springy notochord runs down the back so muscles have something to bend. It is still in the discs of your spine.'],
  [-5.18e8, 'Eyes and gills', 'Haikouichthys', 0.03, 'Two light-sensing pits sink in and become eyes. The skin folds behind the head become gills.'],
  [-4.6e8, 'Bone', 'Jawless armoured fish', 0.2, 'Mineral plates form in the skin. The same tissue will make teeth and skull.'],
  [-4.35e8, 'The bite', 'Early jawed fish', 0.2, 'The front gill arches hinge forward and become jaws. Paired fins push out from the flanks.'],
  [-4.25e8, 'The bony fish', 'Guiyu', 0.33, 'Light internal bone, fast tail, true scales. Each paired fin now has a fleshy root.'],
  [-3.85e8, 'Arm bones in a fin', 'Eusthenopteron', 1.5, 'One bone, then two bones, then many. That is the pattern inside your own arm.'],
  [-3.75e8, 'The push-up', 'Tiktaalik', 2.0, 'The head flattens, the neck comes free, and the front fins prop the body up in the shallows.'],
  [-3.65e8, 'Fingers', 'Acanthostega', 0.6, 'Fin rays are lost and digits spread out. Early limbs experimented with up to eight before five stuck.'],
  [-3.48e8, 'Walking on land', 'Pederpes', 1.0, 'Feet turn to face forward. The tail fin shrinks away because there is no water left to push.'],
  [-3.18e8, 'Leaving the water behind', 'Early amniote', 0.25, 'Waterproof skin, and an egg that carries its own pond. The coast is no longer a limit.'],
  [-2.95e8, 'Our side of the family', 'Early synapsid', 1.5, 'A single opening behind the eye marks the line that leads to mammals, not to dinosaurs or birds.'],
  [-2.65e8, 'Legs swing under', 'Early therapsid', 1.2, 'Elbows and knees rotate beneath the body. It can now run and breathe at the same time.'],
  [-2.5e8, 'Warm and whiskered', 'Thrinaxodon', 0.45, 'It survives the worst extinction ever by digging in. Fur keeps the heat it now makes for itself.'],
  [-2.05e8, 'Small, and awake at night', 'Morganucodon', 0.12, 'Dinosaurs own the day. Two spare jaw bones shrink and become the tiny bones of the ear.'],
  [-1.6e8, 'The placenta line', 'Juramaia', 0.1, 'Light, quick and at home in branches. Its young develop inside the mother for longer.'],
  [-6.6e7, 'After the asteroid', 'Purgatorius', 0.15, 'The dinosaurs are gone and the trees are empty. Claws begin to flatten and thumbs begin to stray.'],
  [-5.5e7, 'Eyes to the front', 'Early primate', 0.14, 'Both eyes swing forward to judge a leap. Fingertips trade claws for nails and sensitive pads.'],
  [-3.3e7, 'Life in colour', 'Aegyptopithecus', 0.6, 'Active by day again. The snout shortens as sight takes over from smell.'],
  [-1.8e7, 'The tail goes', 'Ekembo', 1.0, 'One small genetic insertion, and the tail stops growing. The arms take over the climbing.'],
  [-4.4e6, 'Standing up', 'Ardipithecus', 1.2, 'It walks upright on the ground but keeps a grasping big toe for the trees.'],
  [-3.2e6, 'Built to walk', 'Australopithecus', 1.1, 'Bowl-shaped pelvis, angled knees, arched foot. The brain is still the size of a chimpanzee’s.'],
  [-1.7e6, 'Long legs, bare skin', 'Homo erectus', 1.7, 'It sheds heat by sweating, so the fur thins. It keeps fire, and walks out of Africa.'],
  [-6.0e5, 'The bigger brain', 'Homo heidelbergensis', 1.72, 'Cooked food and shared hunts feed a brain close to ours. Hides replace the fur that was lost.'],
  [-3.0e5, 'Us, almost', 'Early Homo sapiens', 1.7, 'A small face tucks under a tall round skull. The brow ridge fades and a chin appears.'],
  [0, 'You are here', 'Homo sapiens, today', 1.7, 'Four billion years without one broken link. Every ancestor you have lived long enough to have a child.'],
  [1e6, 'Built for heat', 'Homo caloris', 1.9, 'A hotter world favours long limbs that shed warmth, larger eyes and a smaller jaw.'],
  [1e7, 'Back to the shore', 'Homo litoralis', 1.8, 'Cities are long gone. The best food is in the shallows, so webbed hands and sleek skin win.'],
  [5e7, 'Letting go of the land', 'Thalassanthropus', 1.9, 'Kicking feet become flippers. Your walking gait turns into a swimming stroke.'],
  [1.2e8, 'The third ocean', 'Halianthropus', 2.6, 'The two feet work as one pair of flukes, as whales did before them. Five fingers still sit inside the flipper.'],
  [2.5e8, 'The second landing', 'Reditus noctis', 1.4, 'All land joins into Pangaea Ultima and the seas turn stale. It hauls out by night and sheds heat through a sail.'],
  [4e8, 'Off the cliffs', 'Volanthropus', 0.7, 'Days on the ground are lethal. Skin stretches between the fingers, and falling becomes gliding.'],
  [6e8, 'Feeding on light', 'Photovolans', 0.9, 'Falling carbon dioxide starves the plants. Algae taken into the wings now feed the animal that carries them.'],
  [8e8, 'Never coming down', 'Nephelanthropus', 1.6, 'The ground is too hot to touch. It floats on its own gas and drinks from clouds.'],
  [1e9, 'The last drifter', 'Nebulocyta ultima', 0.02, 'Oceans boil away under a brighter sun. What is left is small, clear and round, much like the first cell.'],
];
export const STAGES = KEYS.map((k, i) => ({ t: k.t, year: T[i][0], title: T[i][1], name: T[i][2], size: T[i][3], text: T[i][4] }));

// what the body is doing between two keys, called out while it happens
export const CHANGES = [
  'Arms extend from the membrane', 'A bacterium is taken in; a nucleus forms', 'Arms retract, one tail remains', 'One cell becomes two, four, eight', 'The cells close into a hollow ball', 'The ball lengthens and picks a direction',
  'A stiffening rod, muscle blocks, a tail fin', 'Eye pits sink in, gill slits open', 'Skin hardens into plates', 'Gill arches hinge into jaws, fins bud', 'The body deepens, scales overlap', 'Fin roots grow bone and muscle', 'Head flattens, neck frees, fins bear weight', 'Fin rays vanish, digits appear', 'Feet turn forward, tail fin fades', 'Skin seals, claws form, neck lifts', 'Skull deepens, jaw muscles grow', 'Limbs rotate under the body, tail shortens', 'Down becomes fur', 'Body shrinks, ears lift, eyes widen', 'Fingers lengthen for climbing', 'Thumbs diverge, muzzle shortens', 'Eyes rotate forward, nails replace claws', 'Snout recedes, limbs lengthen', 'The tail disappears', 'The spine tips upright', 'The pelvis turns, the big toe comes in line', 'Legs lengthen, fur thins', 'The braincase swells', 'Face tucks in, brow fades', 'The chin forms',
  'Limbs lengthen, jaw shrinks', 'Skin webs the fingers, hair is lost', 'The spine tips forward again', 'Feet become flukes', 'Flippers become legs, a sail rises', 'Fingers stretch, skin joins them', 'Wings widen and turn green', 'The body fills with gas, legs vanish', 'Everything not needed is let go',
];

// --- the sampler: monotone cubics through every number ------------------------
const ts = KEYS.map(k => k.t), names = Object.keys(KEYS[31].g), N = KEYS.length;
for (const k of KEYS) for (const n of names) if (typeof k.g[n] !== 'number' || Number.isNaN(k.g[n])) k.g[n] = KEYS[31].g[n];
// Parts of a body do not change in lockstep: heads lead, hands and skin follow.
const lag = n => /^(e[A-Z]|m[LWHYZ]|j|br|fo|zy|cY|cW|cH|cB|cF|hs|rh|n[sbto])/.test(n) ? -0.05 : /^(a[A-Z\d]|web|fin|pat)/.test(n) ? 0.03 : /^(l[A-Z\d])/.test(n) ? -0.02 : /^(fur|furL|headFur|faceFur|sA|pA|scalp|hairL)/.test(n) ? 0.07 : 0;
function track(ys) {
  const m = new Float64Array(N), d = i => (ys[i + 1] - ys[i]) / (ts[i + 1] - ts[i]);
  for (let i = 1; i < N - 1; i++) { const a = d(i - 1), b = d(i), h0 = ts[i] - ts[i - 1], h1 = ts[i + 1] - ts[i]; if (a * b > 0) { const w1 = 2 * h1 + h0, w2 = h1 + 2 * h0; m[i] = (w1 + w2) / (w1 / a + w2 / b); } }
  return { ys, m };
}
const tracks = names.map(n => ({ n, lag: lag(n), ...track(KEYS.map(k => k.g[n])) }));
const cols = Object.keys(KEYS[31].c), ctracks = cols.map(n => { const c = KEYS.map(k => new THREE.Color(k.c[n])); return ['r', 'g', 'b'].map(ch => track(c.map(x => Math.sqrt(x[ch])))); });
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
  if (a > 0 && b > 0) return Math.exp(Math.log(a) + (Math.log(b) - Math.log(a)) * u);
  return a + (b - a) * u;
}
export function sizeAt(t) { const i = seg(t), u = Math.min(1, Math.max(0, (t - ts[i]) / (ts[i + 1] - ts[i]))); return Math.exp(Math.log(STAGES[i].size) + (Math.log(STAGES[i + 1].size) - Math.log(STAGES[i].size)) * u); }

// --- the world, keyed on the same clock ----------------------------------------
// zen/hor: sky; fog density; sun [elevation, azimuth, strength]; water surface height; ground height
// flora: kelp, reef, fern, scale trees, conifer, broadleaf, grass, savanna tree, rock, spire
const E = (t, o) => ({ t, ...o });
const F = (kelp = 0, reef = 0, fern = 0, lyco = 0, coni = 0, leaf = 0, grass = 0, acac = 0, rock = 0, spire = 0) => ({ kelp, reef, fern, lyco, coni, leaf, grass, acac, rock, spire });
const W = [
  E(0, { zen: 0x02070d, hor: 0x07222b, fog: 0.16, sun: [62, 40, 2.6], sunC: 0xffd9a8, amb: 0.75, water: 40, gy: -7, gA: 0x1c1712, gB: 0x3a2a1c, rough: 1, caus: 0, rays: 0.25, part: 1, pSize: 1.6, pCol: 0x9fe8d0, cloud: 0, star: 0, micro: 1, cam: [3.6, 8, 24], ...F() }),
  E(17, { zen: 0x04101a, hor: 0x0c3440, fog: 0.15, sun: [62, 35, 2.8], sunC: 0xffe0bc, amb: 0.8, water: 40, gy: -7, gA: 0x1c1712, gB: 0x3a2a1c, rough: 1, caus: 0, rays: 0.35, part: 1, pSize: 1.6, pCol: 0xbfe8d8, cloud: 0, star: 0, micro: 1, cam: [4.2, 10, 32], ...F() }),
  E(32, { zen: 0x072334, hor: 0x125064, fog: 0.13, sun: [64, 30, 3.0], sunC: 0xffeccc, amb: 0.9, water: 30, gy: -6, gA: 0x3a3426, gB: 0x5c4e36, rough: 0.8, caus: 0, rays: 0.5, part: 1, pSize: 1.5, pCol: 0xcdeee0, cloud: 0, star: 0, micro: 0.9, cam: [4.2, 10, 20], ...F() }),
  E(39, { zen: 0x0a3247, hor: 0x18657a, fog: 0.12, sun: [66, 30, 3.2], sunC: 0xfff0d4, amb: 0.95, water: 16, gy: -3.6, gA: 0x4a4230, gB: 0x7a6a48, rough: 0.7, caus: 0.4, rays: 0.6, part: 1, pSize: 1.2, pCol: 0xd6f2e6, cloud: 0, star: 0, micro: 0.6, cam: [3.7, 11, 14], ...F() }),
  E(46, { zen: 0x0e4257, hor: 0x1f7a8c, fog: 0.095, sun: [66, 35, 3.8], sunC: 0xfff2da, amb: 1, water: 9, gy: 0, gA: 0x6a5a3c, gB: 0x9a8558, rough: 0.35, caus: 0.75, rays: 0.8, part: 0.9, pSize: 0.8, pCol: 0xdcf4ec, cloud: 0, star: 0, micro: 0.15, cam: [3.6, 16, 26], ...F(0.1, 0.6, 0, 0, 0, 0, 0, 0, 0.5) }),
  E(59, { zen: 0x10506a, hor: 0x2890a4, fog: 0.08, sun: [62, 40, 4.2], sunC: 0xfff4de, amb: 1.05, water: 6.5, gy: 0, gA: 0x7a6844, gB: 0xb09a6a, rough: 0.4, caus: 1, rays: 1, part: 0.8, pSize: 0.6, pCol: 0xe2f6f0, cloud: 0.2, star: 0, micro: 0, cam: [3.5, 6, 22], ...F(0.5, 1, 0, 0, 0, 0, 0, 0, 0.7) }),
  E(71, { zen: 0x14587a, hor: 0x2f98b0, fog: 0.075, sun: [58, 45, 4.4], sunC: 0xfff2da, amb: 1.05, water: 5.4, gy: 0, gA: 0x74684a, gB: 0xa89670, rough: 0.5, caus: 1, rays: 1, part: 0.8, pSize: 0.6, pCol: 0xe2f6f0, cloud: 0.3, star: 0, micro: 0, cam: [3.6, 6, 30], ...F(1, 0.8, 0, 0, 0, 0, 0, 0, 0.8) }),
  E(83, { zen: 0x1c5a62, hor: 0x4a9a8c, fog: 0.095, sun: [50, 48, 4.4], sunC: 0xffecc4, amb: 1.05, water: 2.6, gy: 0, gA: 0x5e5236, gB: 0x8a7a50, rough: 0.5, caus: 1, rays: 0.9, part: 0.9, pSize: 0.6, pCol: 0xe6eccc, cloud: 0.4, star: 0, micro: 0, cam: [3.6, 8, 36], ...F(1, 0.2, 0.1, 0, 0, 0, 0, 0, 0.8) }),
  E(90, { zen: 0x3f6f8c, hor: 0xa9bfae, fog: 0.05, sun: [34, 52, 4.6], sunC: 0xffe2b0, amb: 1.05, water: 0.13, gy: 0, gA: 0x54462c, gB: 0x7c6a46, rough: 0.5, caus: 0.4, rays: 0.3, part: 0.6, pSize: 0.5, pCol: 0xf0e8c8, cloud: 0.55, star: 0, micro: 0, cam: [3.5, 10, 40], ...F(0.1, 0, 0.7, 0.12, 0, 0, 0, 0, 0.8) }),
  E(97, { zen: 0x46789a, hor: 0xb4c6b4, fog: 0.05, sun: [36, 55, 4.6], sunC: 0xffe4b8, amb: 1.05, water: 0.06, gy: 0, gA: 0x4c4228, gB: 0x6e6038, rough: 0.55, caus: 0.1, rays: 0.3, part: 0.6, pSize: 0.5, pCol: 0xf0ecc8, cloud: 0.55, star: 0, micro: 0, cam: [3.5, 12, 34], ...F(0, 0, 1, 0.4, 0, 0, 0, 0, 0.8) }),
  E(109, { zen: 0x4a7f94, hor: 0xc2ccac, fog: 0.065, sun: [40, 48, 4.4], sunC: 0xffe6b4, amb: 1.05, water: -0.25, gy: 0, gA: 0x3c3420, gB: 0x5a5430, rough: 0.6, caus: 0, rays: 0.7, part: 0.8, pSize: 0.5, pCol: 0xfff0c0, cloud: 0.5, star: 0, micro: 0, cam: [3.4, 11, 30], ...F(0, 0, 1, 1, 0, 0, 0, 0, 0.7) }),
  E(118, { zen: 0x5a8ab0, hor: 0xe2c49a, fog: 0.035, sun: [30, 44, 5], sunC: 0xffd8a0, amb: 1, water: -1.5, gy: 0, gA: 0x78543a, gB: 0xa67a50, rough: 0.6, caus: 0, rays: 0.2, part: 0.5, pSize: 0.45, pCol: 0xffe0b0, cloud: 0.35, star: 0, micro: 0, cam: [3.5, 10, 32], ...F(0, 0, 0.35, 0, 0.55, 0, 0, 0, 1) }),
  E(127, { zen: 0x4a6e98, hor: 0xe8a878, fog: 0.035, sun: [16, 40, 4.8], sunC: 0xffb878, amb: 0.95, water: -2, gy: 0, gA: 0x7e5638, gB: 0xa4744a, rough: 0.6, caus: 0, rays: 0.3, part: 0.7, pSize: 0.45, pCol: 0xffc890, cloud: 0.5, star: 0, micro: 0, cam: [3.2, 10, 34], ...F(0, 0, 0.3, 0, 0.6, 0, 0, 0, 1) }),
  E(134, { zen: 0x12223f, hor: 0x3a5c7e, fog: 0.06, sun: [38, 56, 2.5], sunC: 0xa8c8ff, amb: 0.95, water: -2, gy: 0, gA: 0x2c2c24, gB: 0x44432e, rough: 0.6, caus: 0, rays: 0.5, part: 0.6, pSize: 0.5, pCol: 0xc8f0a0, cloud: 0.25, star: 1, micro: 0, cam: [3.0, 9, 36], ...F(0, 0, 1, 0.1, 1, 0, 0, 0, 0.8) }),
  E(139, { zen: 0x1c3050, hor: 0x5a7486, fog: 0.06, sun: [30, 54, 2.9], sunC: 0xc8d4f0, amb: 1, water: -2, gy: 0, gA: 0x34301f, gB: 0x4e4a2c, rough: 0.6, caus: 0, rays: 0.7, part: 0.7, pSize: 0.5, pCol: 0xd8f0b0, cloud: 0.35, star: 0.6, micro: 0, cam: [3.0, 9, 32], ...F(0, 0, 1, 0, 0.9, 0.2, 0, 0, 0.7) }),
  E(144, { zen: 0x5c7a8c, hor: 0xd8b890, fog: 0.06, sun: [24, 48, 4.2], sunC: 0xffcf98, amb: 1, water: -2, gy: 0, gA: 0x3c331e, gB: 0x5c5230, rough: 0.6, caus: 0, rays: 1, part: 0.9, pSize: 0.5, pCol: 0xffe8b0, cloud: 0.45, star: 0, micro: 0, cam: [3.1, 9, 28], ...F(0, 0, 1, 0, 0.3, 0.8, 0.1, 0, 0.6) }),
  E(153, { zen: 0x4c86a8, hor: 0xc8d8b0, fog: 0.05, sun: [48, 42, 4.8], sunC: 0xffeec4, amb: 1.1, water: -2, gy: 0, gA: 0x3e3a1e, gB: 0x5e6230, rough: 0.55, caus: 0, rays: 1, part: 0.9, pSize: 0.45, pCol: 0xfff4c0, cloud: 0.4, star: 0, micro: 0, cam: [3.3, 9, 30], ...F(0, 0, 0.8, 0, 0, 1, 0.35, 0, 0.5) }),
  E(163, { zen: 0x4a88c0, hor: 0xe0d8b0, fog: 0.03, sun: [40, 40, 5.2], sunC: 0xffe8b8, amb: 1.05, water: -2, gy: 0, gA: 0x6a5830, gB: 0x8c7a42, rough: 0.5, caus: 0, rays: 0.5, part: 0.6, pSize: 0.4, pCol: 0xfff0c0, cloud: 0.45, star: 0, micro: 0, cam: [3.9, 6, 34], ...F(0, 0, 0.2, 0, 0, 0.35, 0.9, 0.7, 0.5) }),
  E(171, { zen: 0x4486c8, hor: 0xecd0a0, fog: 0.022, sun: [22, 38, 5.2], sunC: 0xffd090, amb: 1, water: -2, gy: 0, gA: 0x7c6434, gB: 0xa88c4c, rough: 0.5, caus: 0, rays: 0.35, part: 0.5, pSize: 0.4, pCol: 0xffe8b0, cloud: 0.4, star: 0, micro: 0, cam: [4.2, 5, 36], ...F(0, 0, 0, 0, 0, 0, 1, 1, 0.5) }),
  E(180, { zen: 0x3f86d0, hor: 0xd6e0e0, fog: 0.02, sun: [38, 42, 5.2], sunC: 0xfff0d4, amb: 1.1, water: -2, gy: 0, gA: 0x4e5a2a, gB: 0x7a8440, rough: 0.5, caus: 0, rays: 0.3, part: 0.4, pSize: 0.4, pCol: 0xffffff, cloud: 0.5, star: 0, micro: 0, cam: [4.2, 5, 32], ...F(0, 0, 0, 0, 0.35, 0.3, 1, 0.3, 0.4) }),
  E(192, { zen: 0x4f88b8, hor: 0xf0c890, fog: 0.03, sun: [32, 40, 5.6], sunC: 0xffd498, amb: 1, water: -1.4, gy: 0, gA: 0x9a7240, gB: 0xc89c60, rough: 0.5, caus: 0, rays: 0.3, part: 0.7, pSize: 0.4, pCol: 0xffe0a8, cloud: 0.3, star: 0, micro: 0, cam: [4.5, 5, 30], ...F(0, 0, 0, 0, 0, 0, 0.35, 0.5, 0.8, 0.1) }),
  E(204, { zen: 0x4a96b4, hor: 0xe4dcb8, fog: 0.035, sun: [42, 44, 5.2], sunC: 0xffeabc, amb: 1.1, water: 0.42, gy: 0, gA: 0x8a7a50, gB: 0xc0a874, rough: 0.35, caus: 0.7, rays: 0.3, part: 0.4, pSize: 0.4, pCol: 0xffffff, cloud: 0.5, star: 0, micro: 0, cam: [4.4, 7, 34], ...F(0.2, 0.3, 0, 0, 0, 0, 0, 0.2, 0.8, 0.1) }),
  E(216, { zen: 0x0f5672, hor: 0x2aa0b0, fog: 0.07, sun: [60, 42, 4.6], sunC: 0xfff4dc, amb: 1.1, water: 5, gy: -0.4, gA: 0x7a6c4a, gB: 0xb8a878, rough: 0.45, caus: 1, rays: 1, part: 0.8, pSize: 0.6, pCol: 0xe2f6f0, cloud: 0.4, star: 0, micro: 0, cam: [3.9, 8, 34], ...F(0.8, 1, 0, 0, 0, 0, 0, 0, 0.8) }),
  E(228, { zen: 0x0a3f60, hor: 0x1c7c98, fog: 0.07, sun: [64, 42, 4.4], sunC: 0xf4f8e8, amb: 1.05, water: 8, gy: -1.8, gA: 0x5a5644, gB: 0x86806a, rough: 0.7, caus: 0.9, rays: 1, part: 0.9, pSize: 0.6, pCol: 0xd8f0f0, cloud: 0.4, star: 0, micro: 0, cam: [3.9, 6, 36], ...F(0.3, 0.5, 0, 0, 0, 0, 0, 0, 1) }),
  E(241, { zen: 0x2a2648, hor: 0xa8705e, fog: 0.035, sun: [24, 46, 4.2], sunC: 0xffc8a4, amb: 1.15, water: -0.05, gy: 0, gA: 0x66483a, gB: 0x9c765a, rough: 0.7, caus: 0, rays: 0.3, part: 0.7, pSize: 0.45, pCol: 0xffb890, cloud: 0.4, star: 0.8, micro: 0, cam: [3.5, 10, 34], ...F(0, 0, 0, 0, 0, 0, 0, 0, 1, 1) }),
  E(254, { zen: 0x3a5880, hor: 0xf0a070, fog: 0.022, sun: [18, 44, 5], sunC: 0xffc490, amb: 1.1, water: -14, gy: -5.5, gA: 0x8a6248, gB: 0xb88a66, rough: 1.6, caus: 0, rays: 0.4, part: 0.4, pSize: 0.4, pCol: 0xffd0a0, cloud: 0.55, star: 0.1, micro: 0, cam: [3.9, 26, 40], ...F(0, 0, 0, 0, 0, 0, 0, 0, 0.6, 1) }),
  E(267, { zen: 0x5a90b0, hor: 0xf6d49a, fog: 0.022, sun: [34, 44, 5.4], sunC: 0xffe0a0, amb: 1.1, water: -20, gy: -6.5, gA: 0xc09070, gB: 0xe8c8a0, rough: 1.4, caus: 0, rays: 0.5, part: 0.4, pSize: 0.4, pCol: 0xfff0c8, cloud: 0.7, star: 0, micro: 0, cam: [4.9, 30, 40], ...F(0, 0, 0, 0, 0, 0, 0, 0, 0, 0.5) }),
  E(283, { zen: 0x6a9a90, hor: 0xffe2a0, fog: 0.035, sun: [40, 42, 5.4], sunC: 0xffe6a8, amb: 1.15, water: -20, gy: -5.5, gA: 0xf0d0a0, gB: 0xfff0d0, rough: 1.2, caus: 0, rays: 0.7, part: 0.7, pSize: 0.7, pCol: 0xf4ffc8, cloud: 0.9, star: 0, micro: 0.1, cam: [4.8, 20, 36], ...F() }),
  E(300, { zen: 0x5a3c34, hor: 0xf2a862, fog: 0.07, sun: [30, 42, 4.6], sunC: 0xffd890, amb: 1.1, water: -20, gy: -6, gA: 0xf0b070, gB: 0xffd8a0, rough: 1, caus: 0, rays: 1, part: 1, pSize: 1.5, pCol: 0xfff0b0, cloud: 0.8, star: 0, micro: 0.9, cam: [3.9, 8, 26], ...F() }),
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
