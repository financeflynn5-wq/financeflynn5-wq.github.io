// The Daily Swing (first released as The Daily Putt).
// One hole per day, generated from the New York date, so every player gets
// the same hole and nothing has to run on a server to "drop" it at midnight.
import * as THREE from "./vendor/three.module.min.js";
import { EffectComposer } from "./vendor/postprocessing/EffectComposer.js";
import { RenderPass } from "./vendor/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "./vendor/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "./vendor/postprocessing/OutputPass.js";
import { RoundedBoxGeometry } from "./vendor/postprocessing/RoundedBoxGeometry.js";

// ───────────────────────── Tuning (the numbers worth playing with) ─────────────────────────
const TUNE = {
  penalty: 10,          // seconds added for water / out of bounds
  maxDrive: 150,        // full swing distance from fairway, in yards
  maxPutt: 55,          // full putt distance
  carry: 0.8,          // share of a full shot spent in the air
  windPush: 0.4,        // sideways acceleration per mph while the ball is in the air
  friction: { green: 12, fairway: 14, rough: 38, sand: 110, path: 9 },
  bounce: { green: 0.3, fairway: 0.38, rough: 0.22, sand: 0.05, path: 0.6 },   // how much a landing ball springs back up
  grip: { green: 0.5, fairway: 0.6, rough: 0.4, sand: 0.15, path: 0.8 },        // forward speed kept on landing
  slopePull: 28,        // how hard hills pull a rolling ball downhill
  lie: { fairway: 1, green: 1, path: 1, rough: 0.8, sand: 0.55 }, // distance multiplier by lie
  cupRadius: 1.2,
  cupSpeed: 14,         // faster than this and the ball rolls over the cup
  cartSpeed: 36,
  cartTurn: 4.0,        // radians per second
  cartRadius: 2.2,
  arrive: 7,            // how close the cart must get to the ball
  walk: 16,             // shots shorter than this: no cart needed
};
const TZ = "America/New_York";
const LAUNCH = "2026-11-27"; // hole #1

// ───────────────────────── Dates and seeded randomness ─────────────────────────
function nyDate(d = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}
function secondsToNyMidnight() {
  const p = new Intl.DateTimeFormat("en-US", { timeZone: TZ, hourCycle: "h23", hour: "numeric", minute: "numeric", second: "numeric" })
    .formatToParts(new Date());
  const n = (t) => +p.find((x) => x.type === t).value;
  return 86400 - (n("hour") * 3600 + n("minute") * 60 + n("second"));
}
function holeNumber(date) {
  const u = (s) => { const [y, m, d] = s.split("-").map(Number); return Date.UTC(y, m - 1, d); };
  return Math.round((u(date) - u(LAUNCH)) / 864e5) + 1;
}
function hashStr(s) {
  let h = 1779033703 ^ s.length;
  for (let i = 0; i < s.length; i++) { h = Math.imul(h ^ s.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
  h = Math.imul(h ^ (h >>> 16), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909);
  return (h ^= h >>> 16) >>> 0;
}
function mulberry32(a) {
  return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// ───────────────────────── Hole generation ─────────────────────────
const dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);
const clamp01 = (t) => Math.max(0, Math.min(1, t));
const smooth = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); }; // works for a > b too
const lerp = (a, b, t) => a + (b - a) * t;
function ellM(e, x, y) { // 0 at the centre of an ellipse, 1 on its edge
  const c = Math.cos(-e.rot), s = Math.sin(-e.rot), dx = x - e.x, dy = y - e.y;
  const lx = dx * c - dy * s, ly = dx * s + dy * c;
  return Math.sqrt((lx * lx) / (e.rx * e.rx) + (ly * ly) / (e.ry * e.ry));
}
function inEllipse(e, x, y, pad = 0) {
  return ellM({ x: e.x, y: e.y, rot: e.rot, rx: e.rx + pad, ry: e.ry + pad }, x, y) < 1;
}
function distToLine(line, x, y) {
  let best = Infinity;
  for (let i = 0; i < line.length - 1; i++) {
    const [ax, ay] = line[i], [bx, by] = line[i + 1];
    const vx = bx - ax, vy = by - ay;
    const t = clamp01(((x - ax) * vx + (y - ay) * vy) / (vx * vx + vy * vy));
    best = Math.min(best, dist(x, y, ax + vx * t, ay + vy * t));
  }
  return best;
}

// The day's weather. Wind is the main challenge, so each kind has its own range of wind speeds.
// wet slows a rolling ball and deadens its bounce. The rest is how the day looks.
const WEATHER = {
  sunny:  { name: "Sunny", chance: 0.3, wind: [4, 11], wet: 1, tint: [1, 1, 1], sat: 1.35, haze: 0, fog: ["#a3adc4", 1.45, 420, 2400], sun: ["#ffe9c0", 3.2], sky: 1.5, rain: 0 },
  golden: { name: "Golden hour", chance: 0.2, wind: [3, 10], wet: 1, tint: [1.2, 0.84, 0.62], sat: 1.25, haze: 0.3, fog: ["#f0b98c", 1.25, 300, 1900], sun: ["#ffae66", 3.3], sky: 1.15, rain: 0 },
  windy:  { name: "Windy", chance: 0.22, wind: [13, 22], wet: 1, tint: [0.86, 0.9, 1], sat: 0.85, haze: 0.1, fog: ["#a6b0c2", 1.2, 380, 2200], sun: ["#fff4e0", 2.5], sky: 1.7, rain: 0 },
  rain:   { name: "Rain", chance: 0.16, wind: [7, 16], wet: 1.35, tint: [0.5, 0.55, 0.63], sat: 0.25, haze: 0.6, fog: ["#8e98a8", 0.8, 50, 750], sun: ["#dfe6f0", 0.9], sky: 2.0, rain: 1 },
  mist:   { name: "Morning mist", chance: 0.12, wind: [0, 5], wet: 1.12, tint: [1, 1, 1], sat: 0.7, haze: 1, fog: ["#e3e9ee", 1.15, 20, 400], sun: ["#fff1d8", 1.9], sky: 1.8, rain: 0 },
};
// Holes before TYPES_FROM are the first design (one recipe, a gentle S-curve) and must never change: their leaderboards
// and replays were played on them. From TYPES_FROM on, each day is one of several hole types, with set pieces on it.
const TYPES_FROM = "2026-12-05";
// From LOOP_FIX_FROM on, a loop-the-loop runs straight down the fairway, square across its creek, with its track level
// with the banks (before, it sat at an angle down in the creek bed, its run-up buried in the banks). Earlier days keep
// the old loop, so their replays still line up. A practice hole always gets the new one.
const LOOP_FIX_FROM = "2026-12-08";
const isDate = (s) => /^\d{4}-\d\d-\d\d$/.test(s);
function generateHole(seed) {
  const H = isDate(seed) && seed < TYPES_FROM && !urlArg("type") && !urlArg("pieces") ? classicHole(seed) : typedHole(seed); // a link asking for a type or pieces gets them on any day
  H.bridges ||= H.bridge ? [Object.assign(H.bridge, { over: H.creek, rise: 0.5 })] : [];
  for (const k of ["pieces", "loops", "boosts", "pads"]) H[k] ||= [];
  H.par ||= 4;
  buildHeights(H);
  finishPieces(H);
  return H;
}
function classicHole(seed) {
  const r = mulberry32(hashStr("daily-putt:" + seed)); // the old name stays in the seed so every day's hole stays the same
  const rand = (a, b) => a + (b - a) * r();
  const sign = () => (r() < 0.5 ? -1 : 1);

  const L = rand(330, 430); // a par 4
  const ctrl = [[0, 0]];
  for (let i = 1, x = 0; i <= 4; i++) { x += sign() * rand(14, 50); ctrl.push([x, (L * i) / 4]); } // up to four bends
  const o3 = ctrl[4][0];
  const line = [];
  for (let i = 0; i < 4; i++) {
    const p0 = ctrl[Math.max(i - 1, 0)], p1 = ctrl[i], p2 = ctrl[i + 1], p3 = ctrl[Math.min(i + 2, 4)];
    for (let k = 0; k < 16; k++) {
      const t = k / 16, t2 = t * t, t3 = t2 * t;
      const cr = (a, b, c, d) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (3 * b - a - 3 * c + d) * t3);
      line.push([cr(p0[0], p1[0], p2[0], p3[0]), cr(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  line.push(ctrl[4]);
  const at = (t) => { // point and sideways normal at 0..1 along the fairway
    const i = Math.min(line.length - 2, Math.floor(t * (line.length - 1)));
    const [ax, ay] = line[i], [bx, by] = line[i + 1], l = dist(ax, ay, bx, by) || 1;
    return { x: ax, y: ay, nx: -(by - ay) / l, ny: (bx - ax) / l };
  };

  const hw = rand(14, 19);
  const green = { x: o3, y: L, r: rand(15, 20) };
  const ca = rand(0, Math.PI * 2), cd = rand(0, green.r * 0.55);
  const cup = { x: green.x + Math.cos(ca) * cd, y: green.y + Math.sin(ca) * cd };
  const xs = line.map((p) => p[0]);
  const bounds = { minX: Math.min(...xs) - 55, maxX: Math.max(...xs) + 55, minY: -28, maxY: L + green.r + 22 };

  const ponds = [];
  // Most days a creek cuts right across the fairway, with one bridge for the cart.
  let creek = null, bridge = null;
  if (r() < 0.65) {
    const p = at(rand(0.3, 0.62));
    creek = { x: p.x, y: p.y, rx: rand(50, 62), ry: rand(3.5, 5), rot: Math.atan2(p.ny, p.nx), creek: true };
    ponds.push(creek);
    bridge = { x: p.x, y: p.y, tx: p.ny, ty: -p.nx, half: creek.ry + 4, w: 4.6 };
  }
  const wantPonds = ponds.length + 1 + (r() < 0.6 ? 1 : 0) + (r() < 0.3 ? 1 : 0);
  for (let tries = 0; tries < 60 && ponds.length < wantPonds; tries++) {
    const p = at(rand(0.2, 0.85));
    const off = r() < 0.3 ? rand(-5, 5) : sign() * rand(hw * 0.6, hw + 18);
    const e = { x: p.x + p.nx * off, y: p.y + p.ny * off, rx: rand(13, 24), ry: rand(9, 17), rot: rand(0, Math.PI) };
    if (dist(e.x, e.y, 0, 0) < e.rx + 30) continue;
    if (dist(e.x, e.y, green.x, green.y) < green.r + e.rx + 5) continue;
    if (ponds.some((q) => dist(e.x, e.y, q.x, q.y) < e.rx + q.rx + 8)) continue;
    ponds.push(e);
  }

  const bunkers = [];
  const greenside = 1 + (r() < 0.7 ? 1 : 0) + (r() < 0.3 ? 1 : 0);
  for (let tries = 0; tries < 40 && bunkers.length < greenside; tries++) {
    const a = rand(0, Math.PI * 2), ry = rand(4, 6);
    const e = { x: green.x + Math.cos(a) * (green.r + ry + 2), y: green.y + Math.sin(a) * (green.r + ry + 2),
      rx: rand(6, 10), ry, rot: a + Math.PI / 2 };
    if (bunkers.some((q) => dist(e.x, e.y, q.x, q.y) < e.rx + q.rx + 2)) continue;
    bunkers.push(e);
  }
  const wantBunkers = bunkers.length + 2 + (r() < 0.6 ? 1 : 0) + (r() < 0.4 ? 1 : 0);
  for (let tries = 0; tries < 90 && bunkers.length < wantBunkers; tries++) {
    const p = at(rand(0.2, 0.9)), off = sign() * rand(hw - 3, hw + 6);
    const e = { x: p.x + p.nx * off, y: p.y + p.ny * off, rx: rand(6, 10), ry: rand(4, 7), rot: rand(0, Math.PI) };
    if (dist(e.x, e.y, green.x, green.y) < green.r + e.rx + 6) continue;
    if (ponds.some((q) => dist(e.x, e.y, q.x, q.y) < e.rx + q.rx + 3)) continue;
    if (bunkers.some((q) => dist(e.x, e.y, q.x, q.y) < e.rx + q.rx + 3)) continue;
    bunkers.push(e);
  }
  const clearOfHazards = (x, y, pad) =>
    !ponds.some((q) => inEllipse(q, x, y, pad)) && !bunkers.some((q) => inEllipse(q, x, y, pad));

  // A cart path down one side of the fairway, when a side is free of water and sand.
  let path = null;
  for (const side of creek ? [] : r() < 0.5 ? [1, -1] : [-1, 1]) {
    const pts = [];
    for (let i = 0; i <= 40; i++) {
      const p = at((i / 40) * 0.93);
      pts.push([p.x + p.nx * side * (hw + 6), p.y + p.ny * side * (hw + 6)]);
    }
    if (pts.every(([x, y]) => clearOfHazards(x, y, 3))) { path = pts; break; }
  }

  // Things the cart (and the ball) bump into.
  const obstacles = [];
  for (let tries = 0; tries < 900 && obstacles.length < 85; tries++) {
    const x = rand(bounds.minX + 5, bounds.maxX - 5), y = rand(bounds.minY + 5, bounds.maxY - 5), rad = rand(3, 5.5);
    const pine = r() < 0.6;
    if (distToLine(line, x, y) < hw + rad + 5) continue;
    if (path && distToLine(path, x, y) < rad + 3) continue;
    if (dist(x, y, green.x, green.y) < green.r + rad + 7) continue;
    if (dist(x, y, 0, 0) < 16) continue;
    if (!clearOfHazards(x, y, rad + 2)) continue;
    if (obstacles.some((o) => dist(x, y, o.x, o.y) < rad + o.r + 6)) continue;
    obstacles.push({ x, y, r: rad, kind: "tree", pine, h: rad * (pine ? 3.4 : 2.7) });
  }
  const wantRocks = 2 + Math.floor(r() * 3);
  for (let tries = 0, n = 0; tries < 40 && n < wantRocks; tries++) {
    const p = at(rand(0.2, 0.85)), off = rand(-hw + 3, hw - 3);
    const x = p.x + p.nx * off, y = p.y + p.ny * off;
    if (!clearOfHazards(x, y, 5) || dist(x, y, green.x, green.y) < green.r + 10) continue;
    if (bridge && dist(x, y, bridge.x, bridge.y) < 16) continue;
    obstacles.push({ x, y, r: rand(1.8, 2.4), kind: "rock" }); n++;
  }

  // A mower that drives back and forth across the fairway. It blocks the cart and a rolling ball.
  for (let tries = 0; tries < 20; tries++) {
    const p = at(rand(0.18, 0.85)), span = hw + 6;
    if ([-1, -0.5, 0, 0.5, 1].some((k) => !clearOfHazards(p.x + p.nx * span * k, p.y + p.ny * span * k, 4))) continue;
    if (bridge && dist(p.x, p.y, bridge.x, bridge.y) < 30) continue;
    obstacles.push({ kind: "mower", cx: p.x, cy: p.y, nx: p.nx, ny: p.ny, span, period: rand(8, 12), x: p.x, y: p.y, r: 2.6, a: 0 });
    break;
  }

  let weather = "sunny";
  { // pick the day's weather, or take ?weather=rain and so on from the link
    let t = r();
    for (const k in WEATHER) { if (t < WEATHER[k].chance) { weather = k; break; } t -= WEATHER[k].chance; }
    const asked = typeof location !== "undefined" && new URLSearchParams(location.search).get("weather");
    if (WEATHER[asked]) weather = asked;
  }
  const wr = WEATHER[weather].wind;
  const wind = { angle: rand(0, Math.PI * 2), mph: Math.round(rand(wr[0], wr[1])) };
  // Trees turn colour on some days: autumn, blossom, or plain summer green.
  const season = ["summer", "autumn", "blossom"][Math.floor(r() * 3)];

  // Rolling ground: a few long waves, plus a tilt on the green so putts break.
  const waves = [[260, 3.8], [150, 2.5], [80, 1.3], [48, 0.6]].map(([len, amp]) => {
    const a = rand(0, Math.PI * 2), k = (Math.PI * 2) / len;
    return { kx: Math.cos(a) * k, ky: Math.sin(a) * k, ph: rand(0, 7), amp };
  });
  const ta = rand(0, Math.PI * 2), tilt = rand(0.012, 0.04);
  const greenTilt = { x: Math.cos(ta) * tilt, y: Math.sin(ta) * tilt };

  const ramp = rand(-0.022, 0.022); // the whole hole climbs or drops from tee to green
  return { seed, L, line, hw, green, cup, bounds, ponds, bunkers, obstacles, wind, weather, season, wet: WEATHER[weather].wet, path, waves, greenTilt, creek, bridge, ramp };
}

// ───────────────────────── Hole types and set pieces ─────────────────────────
const HOLE_TYPES = { classic: "Classic", dogleg: "Dogleg", cape: "Lake carry", island: "Island green", split: "Split fairway", long: "Long and windy" };
const TYPE_LIST = Object.keys(HOLE_TYPES);
const PIECES = { loop: "a loop-the-loop", tunnel: "a tunnel", windmill: "a windmill", tower: "a tower", castle: "a castle", boost: "booster pads" };
// A link can ask for a hole type, set pieces or weather, to try them out: ?type=island&pieces=loop,castle&weather=rain.
// A round on such a link is practice, so it never reaches the leaderboard.
const urlArg = (k) => (typeof location === "undefined" ? null : new URLSearchParams(location.search).get(k));
const TRYING = ["type", "pieces", "weather"].some((k) => urlArg(k));
function shuffled(list, r) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
// The days go through the hole types in a shuffled order, so each type comes up once every six days.
function holeType(seed) {
  if (HOLE_TYPES[urlArg("type")]) return urlArg("type");
  if (!isDate(seed)) return TYPE_LIST[hashStr("type:" + seed) % TYPE_LIST.length];
  const k = TYPE_LIST.length, n = holeNumber(seed) - holeNumber(TYPES_FROM), cycle = Math.floor(n / k);
  const order = (c) => shuffled(TYPE_LIST, mulberry32(hashStr("hole-types:" + c)));
  const o = order(cycle);
  if (cycle > 0 && o[0] === order(cycle - 1)[k - 1]) [o[0], o[1]] = [o[1], o[0]]; // never the same type two days running
  return o[((n % k) + k) % k];
}
// A line along the ground, with lookups by distance along it.
function mkPath(pts) {
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + dist(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]));
  const len = cum[cum.length - 1];
  const seg = (s) => { let lo = 0, hi = pts.length - 2; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (cum[m] <= s) lo = m; else hi = m - 1; } return lo; };
  return {
    pts, len,
    at(s) { // the point at distance s, the way the line runs (tx, ty) and the side to its left (nx, ny)
      s = Math.max(0, Math.min(len, s));
      const i = seg(s), [ax, ay] = pts[i], [bx, by] = pts[i + 1], l = cum[i + 1] - cum[i] || 1, k = (s - cum[i]) / l, tx = (bx - ax) / l, ty = (by - ay) / l;
      return { x: ax + (bx - ax) * k, y: ay + (by - ay) * k, tx, ty, nx: -ty, ny: tx };
    },
    cut(s0, s1) { // the part of the line between two distances
      const out = [];
      for (let s = s0; s < s1; s += 4) { const p = this.at(s); out.push([p.x, p.y]); }
      const p = this.at(s1); out.push([p.x, p.y]);
      return out;
    },
    near(x, y) { // distance along the line of the point on it closest to (x, y)
      let best = Infinity, at = 0;
      for (let i = 0; i < pts.length - 1; i++) {
        const [ax, ay] = pts[i], [bx, by] = pts[i + 1], vx = bx - ax, vy = by - ay;
        const t = clamp01(((x - ax) * vx + (y - ay) * vy) / (vx * vx + vy * vy || 1)), d = dist(x, y, ax + vx * t, ay + vy * t);
        if (d < best) { best = d; at = cum[i] + t * (cum[i + 1] - cum[i]); }
      }
      return at;
    },
  };
}
// Walk out from the tee (heading up the map): each leg goes straight, or bends by `turn` radians (+ is to the left).
function walkPath(legs) {
  let x = 0, y = 0, a = Math.PI / 2;
  const pts = [[0, 0]];
  for (const { len, turn = 0 } of legs) {
    const n = Math.max(1, Math.ceil(len / 4)), da = turn / n, s = len / n;
    for (let i = 0; i < n; i++) { a += da / 2; x += Math.cos(a) * s; y += Math.sin(a) * s; a += da / 2; pts.push([x, y]); }
  }
  return pts;
}
// Distance to the middle of the fairway, measured as if every fairway were H.hw wide. A hole can have more than one
// fairway (a split fairway's two routes), each with its own width; the first holes have just H.line.
function fairD(H, x, y) {
  if (!H.fair) return distToLine(H.line, x, y);
  let best = Infinity;
  for (const f of H.fair) best = Math.min(best, distToLine(f.line, x, y) - f.hw + H.hw);
  return best;
}
function inWater(e, x, y, pad = 0) { // inside a pond, but not on its island
  return inEllipse(e, x, y, pad) && !(e.isle && dist(x, y, e.isle.x, e.isle.y) < e.isle.r - pad);
}
function inRect(k, x, y, pad = 0) { // k: centre, unit direction (ux, uy), half length hl and half width hw
  const dx = x - k.x, dy = y - k.y;
  return Math.abs(dx * k.ux + dy * k.uy) < k.hl + pad && Math.abs(-dx * k.uy + dy * k.ux) < k.hw + pad;
}
function ellipsesTouch(a, b, pad) {
  if (inEllipse(b, a.x, a.y, pad) || inEllipse(a, b.x, b.y, pad)) return true;
  const c = Math.cos(a.rot), s = Math.sin(a.rot);
  for (let i = 0; i < 24; i++) {
    const t = (i / 24) * Math.PI * 2, lx = Math.cos(t) * (a.rx + pad), ly = Math.sin(t) * (a.ry + pad);
    if (inEllipse(b, a.x + lx * c - ly * s, a.y + lx * s + ly * c)) return true;
  }
  return false;
}

function typedHole(seed) {
  const r = mulberry32(hashStr("daily-swing:" + seed));
  const rand = (a, b) => a + (b - a) * r(), sign = () => (r() < 0.5 ? -1 : 1);
  const type = holeType(seed), side = sign(); // side: the way a dogleg or the lake's bend turns (1 = right)
  let hw = rand(14, 18), par = 4, typeName = HOLE_TYPES[type], pts, elbow = null, firstLeg = 0;
  if (type === "classic") { // the first design: a gentle S-curve
    const L = rand(330, 430), ctrl = [[0, 0]];
    for (let i = 1, x = 0; i <= 4; i++) { x += sign() * rand(14, 50); ctrl.push([x, (L * i) / 4]); }
    pts = [];
    for (let i = 0; i < 4; i++) {
      const p0 = ctrl[Math.max(i - 1, 0)], p1 = ctrl[i], p2 = ctrl[i + 1], p3 = ctrl[Math.min(i + 2, 4)];
      for (let k = 0; k < 16; k++) {
        const t = k / 16, t2 = t * t, t3 = t2 * t, cr = (a, b, c, d) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (3 * b - a - 3 * c + d) * t3);
        pts.push([cr(p0[0], p1[0], p2[0], p3[0]), cr(p0[1], p1[1], p2[1], p3[1])]);
      }
    }
    pts.push(ctrl[4]);
  } else if (type === "dogleg") { // straight out, then a sharp bend round a wood
    const L = rand(350, 420), turn = rand(1.0, 1.4), arc = rand(30, 42) * turn;
    firstLeg = L * rand(0.5, 0.57) - arc / 2;
    pts = walkPath([{ len: firstLeg }, { len: arc, turn: -side * turn }, { len: L - firstLeg - arc }]);
    typeName = side > 0 ? "Dogleg right" : "Dogleg left";
    elbow = firstLeg + arc / 2;
  } else if (type === "cape") { // a long bend round a lake: go the long way, or carry the water
    const L = rand(340, 400), a0 = rand(60, 85), a2 = rand(40, 60);
    pts = walkPath([{ len: a0 }, { len: L - a0 - a2, turn: -side * rand(1.35, 1.7) }, { len: a2 }]);
    elbow = a0 + (L - a0 - a2) / 2;
  } else if (type === "island") {
    const L = rand(330, 390);
    pts = walkPath([{ len: L * 0.4 }, { len: L * 0.25, turn: sign() * rand(0.15, 0.4) }, { len: L * 0.35 }]);
  } else if (type === "split") {
    pts = walkPath([{ len: rand(360, 420), turn: sign() * rand(0, 0.25) }]);
  } else { // long, straight, and into the wind
    const L = rand(445, 490);
    par = 5; hw = rand(13, 16);
    pts = walkPath([0.35, 0.3, 0.35].map((k) => ({ len: L * k, turn: rand(-0.12, 0.12) })));
  }
  let P = mkPath(pts), fair = null, split = null;
  const end = P.at(P.len), green = { x: end.x, y: end.y, r: rand(15, 19) };
  const ca = rand(0, Math.PI * 2), cd = rand(0, green.r * 0.55);
  const cup = { x: green.x + Math.cos(ca) * cd, y: green.y + Math.sin(ca) * cd };
  if (type === "split") { // two ways round the middle: a wide route that is longer, and a narrow one that is shorter
    const f = P.len * rand(0.27, 0.32), m = f + P.len * rand(0.38, 0.44), wide = rand(44, 54), tight = rand(15, 21), hw2 = rand(8, 10.5);
    const branch = (o) => Array.from({ length: 41 }, (_, i) => {
      const t = i / 40, q = P.at(f + (m - f) * t), k = (o * (1 - Math.cos(t * Math.PI * 2))) / 2;
      return [q.x + q.nx * k, q.y + q.ny * k];
    });
    const risky = branch(-side * tight);
    split = { f, m, wide, tight, hw2, risky: mkPath(risky), axis: P };
    pts = [...P.cut(0, f), ...branch(side * wide).slice(1, -1), ...P.cut(m, P.len)];
    P = mkPath(pts);
    fair = [{ line: pts, hw }, { line: risky, hw: hw2 }];
  }
  const all = fair ? fair.flatMap((f) => f.line) : pts, xs = all.map((p) => p[0]), ys = all.map((p) => p[1]);
  const bounds = { minX: Math.min(...xs) - 55, maxX: Math.max(...xs) + 55, minY: Math.min(-28, Math.min(...ys) - 40), maxY: Math.max(Math.max(...ys) + 40, green.y + green.r + 24) };

  const ponds = [], bridges = [], loops = [], keep = []; // keep: room taken by set pieces and bridges
  const ask = (urlArg("pieces") || "").split(",").filter((k) => PIECES[k]);
  const taken = (x, y, rad) => keep.some((k) => (k.ux == null ? dist(x, y, k.x, k.y) < rad + k.r : inRect(k, x, y, rad)));
  const soaked = (x, y, pad) => ponds.some((q) => inEllipse(q, x, y, pad));
  let creek = null, isle = null, lastS = P.len - 40; // set pieces stand before lastS
  if (type === "island") { // water all round the green, and a bridge out to it
    const d = P.at(P.len), back = rand(4, 9);
    const lake = { x: green.x - d.tx * back, y: green.y - d.ty * back, rx: green.r + rand(22, 28), ry: green.r + back + rand(26, 32), rot: Math.atan2(d.ny, d.nx) };
    isle = lake.isle = { x: green.x, y: green.y, r: green.r + 7 };
    ponds.push(lake);
    let s = isle.r;
    while (inEllipse(lake, green.x - d.tx * s, green.y - d.ty * s)) s += 0.5; // the shore, straight back toward the tee
    bridges.push({ x: green.x - d.tx * ((isle.r + s) / 2), y: green.y - d.ty * ((isle.r + s) / 2), tx: d.tx, ty: d.ty, half: (s - isle.r) / 2 + 2, w: 4.6, over: lake, rise: 1.4, wood: true });
    fair = [{ line: P.cut(0, P.len - s - 5), hw }];
    lastS = P.len - s - 30;
  }
  if (type === "cape") { // the biggest lake that fits inside the bend
    const e = P.at(elbow), ix = -side * e.nx, iy = -side * e.ny;
    let lake = null;
    for (let d = hw + 18; d < hw + 80; d += 5) {
      for (let size = 72; size >= 26; size -= 3) {
        const c = { x: e.x + ix * d, y: e.y + iy * d, rx: size, ry: size * 0.72, rot: Math.atan2(e.ty, e.tx) };
        if (pts.some(([x, y]) => inEllipse(c, x, y, hw + 5)) || inEllipse(c, 0, 0, 30) || inEllipse(c, green.x, green.y, green.r + 12)) continue;
        if (!lake || size > lake.rx) lake = c;
        break;
      }
    }
    if (lake) {
      ponds.push(lake);
      if (r() < 0.5) { // sometimes a long wooden bridge straight across, a short cut for the cart
        const span = (P.len - elbow) * 0.55, A = P.at(elbow - span), B = P.at(elbow + span), l = dist(A.x, A.y, B.x, B.y), tx = (B.x - A.x) / l, ty = (B.y - A.y) / l;
        let first = -1, last = -1;
        for (let s = 0; s <= l; s += 0.5) if (inEllipse(lake, A.x + tx * s, A.y + ty * s)) { if (first < 0) first = s; last = s; }
        const half = (last - first) / 2 + 3, mid = (first + last) / 2;
        if (first > 0 && half < 60) bridges.push({ x: A.x + tx * mid, y: A.y + ty * mid, tx, ty, half, w: 4.6, over: lake, rise: 1.3, wood: true });
      }
    }
  }
  for (const q of bridges) keep.push({ x: q.x, y: q.y, ux: q.tx, uy: q.ty, hl: q.half + 6, hw: q.w + 3 });
  // A creek right across the hole that the cart can only cross through a loop-the-loop.
  const range = type === "dogleg" ? [110, firstLeg - 25] : type === "classic" || type === "long" ? [P.len * 0.3, P.len * 0.55] : type === "island" ? [P.len * 0.3, P.len * 0.48] : null;
  if (range && range[1] > range[0] + 10 && (ask.length ? ask.includes("loop") : r() < 0.45)) {
    const fix = !isDate(seed) || seed >= LOOP_FIX_FROM || urlArg("type") || urlArg("pieces");
    const p = P.at(rand(range[0], range[1])), was = sign() * rand(0.45, 0.7), tilt = fix ? 0 : was; // old loops: at an angle, so they showed from the tee
    creek = { x: p.x, y: p.y, rx: 0, ry: rand(3.8, 4.6), rot: Math.atan2(p.ny, p.nx), creek: true };
    const c = Math.cos(creek.rot), s = Math.sin(creek.rot);
    creek.rx = Math.max(...[bounds.minX, bounds.maxX].flatMap((x) => [bounds.minY, bounds.maxY].map((y) => Math.abs((x - p.x) * c + (y - p.y) * s)))) + 30;
    ponds.push(creek);
    const turn = (t) => [p.tx * Math.cos(t) - p.ty * Math.sin(t), p.tx * Math.sin(t) + p.ty * Math.cos(t)];
    const [wx, wy] = turn(was), [ux, uy] = turn(tilt), wl = Math.sign(wx * p.ty - wy * p.tx) || 1, E = 15, sig = 5.6;
    const ls = wl; // the loop shifts its track sideways as it goes round, to the same side as the old one
    const L = { x: p.x, y: p.y, ux, uy, sx: -uy * ls, sy: ux * ls, E, rho: 6.5, sig, fix: !!fix };
    loops.push(L);
    // Room kept clear round the loop and a run-up at each end. It is still worked out from the old, angled loop, so the
    // rest of the hole (pieces, trees, water) comes out exactly as it did before the fix.
    keep.push({ x: p.x, y: p.y, r: 24 }, { x: p.x - wy * wl * sig / 2, y: p.y + wx * wl * sig / 2, ux: wx, uy: wy, hl: E + 22, hw: sig / 2 + 5 });
  }
  if (split) { // water between the two routes, or room for a set piece
    const { f, m, wide, tight, hw2, axis } = split, mid = axis.at((f + m) / 2);
    const half = (wide - hw + tight - hw2) / 2, off = (side * (wide - hw - (tight - hw2))) / 2, x = mid.x + mid.nx * off, y = mid.y + mid.ny * off;
    const tmp = { line: pts, hw, fair };
    if (half > 9 && r() < 0.65) {
      const e = { x, y, rx: (m - f) * rand(0.22, 0.3), ry: half - 3, rot: Math.atan2(mid.ty, mid.tx) };
      const dry = () => Array.from({ length: 24 }, (_, i) => i / 24 * Math.PI * 2).every((t) => {
        const lx = Math.cos(t) * e.rx, ly = Math.sin(t) * e.ry, c = Math.cos(e.rot), s = Math.sin(e.rot);
        return fairD(tmp, e.x + lx * c - ly * s, e.y + lx * s + ly * c) > hw + 1.5;
      });
      while (e.rx > 12 && !dry()) { e.rx *= 0.9; e.ry = Math.max(6, e.ry * 0.95); }
      if (dry()) ponds.push(e);
    } else split.middle = { x, y, tx: mid.tx, ty: mid.ty, room: half };
  }

  // Set pieces. Each needs room on or beside the fairway, away from the tee, the green, water and each other.
  const free = (x, y, rad) => dist(x, y, 0, 0) > rad + 32 && dist(x, y, green.x, green.y) > rad + green.r + 16 && !taken(x, y, rad) && !soaked(x, y, rad + 3);
  const spot = (s0, s1, offK, rad) => {
    for (let i = 0; i < 40; i++) {
      const s = rand(P.len * s0, Math.min(P.len * s1, lastS)), p = P.at(s), off = rand(-offK, offK) * hw, x = p.x + p.nx * off, y = p.y + p.ny * off;
      if (free(x, y, rad)) return { p, x, y };
    }
    return null;
  };
  const straight = (s, span) => { const a = P.at(s - span), b = P.at(s + span); return a.tx * b.tx + a.ty * b.ty > 0.97; };
  const across = (kind, W, D, extra) => { // a piece that stands right across the fairway: a castle or a tunnel through a hill
    const rad = Math.hypot(W / 2, D / 2);
    for (let i = 0; i < 30; i++) {
      const s = rand(P.len * 0.32, Math.min(P.len * 0.7, lastS)), p = P.at(s);
      if (!straight(s, D) || !free(p.x, p.y, rad + 6)) continue;
      return { kind, x: p.x, y: p.y, ux: p.tx, uy: p.ty, W, D, rect: { hl: D / 2 + 12, hw: W / 2 + 6 }, ...extra };
    }
    return null;
  };
  const make = {
    tower: (q = spot(0.22, 0.8, 0.65, 20)) => q && { kind: "tower", x: q.x, y: q.y, r: rand(3.3, 4.1), h: rand(16, 25), roof: Math.floor(r() * 4), keep: 20 },
    windmill: (q = spot(0.3, 0.82, 0.45, 22)) => q && { kind: "windmill", x: q.x, y: q.y, ux: -q.p.tx, uy: -q.p.ty, r: 4.4, h: 15, keep: 22, spin: sign() * rand(0.8, 1.25), phase: rand(0, 6.3) },
    castle: () => across("castle", 2 * hw + rand(6, 12), rand(13, 17), { T: 2, G: 8.5, wallH: rand(6, 7.5), gateH: 5.6, tr: 3.1 }),
    tunnel: () => across("tunnel", 2 * hw + rand(14, 22), rand(15, 19), { Cw: 9, Hh: rand(7.5, 9), roof: 6.3 }),
  };
  const pieces = [];
  const put = (pc) => {
    pieces.push(pc);
    keep.push(pc.rect ? { x: pc.x, y: pc.y, ux: pc.ux, uy: pc.uy, ...pc.rect } : { x: pc.x, y: pc.y, r: pc.keep });
  };
  if (split?.middle && !ask.length && split.middle.room > 8) { // a landmark between the two routes
    const m = split.middle, pc = r() < 0.5 ? make.tower({ x: m.x, y: m.y, p: { tx: m.tx, ty: m.ty } }) : make.windmill({ x: m.x, y: m.y, p: { tx: m.tx, ty: m.ty } });
    if (free(m.x, m.y, 4)) put(pc);
  }
  const pool = ask.length ? ask.filter((k) => make[k]) : shuffled({ classic: ["tunnel", "castle", "windmill", "tower"], dogleg: ["windmill", "tower", "castle", "tunnel"],
    cape: ["windmill", "tower", "castle"], island: ["windmill", "tower", "castle", "tunnel"], split: ["windmill", "tower"], long: ["tunnel", "castle", "windmill", "tower"] }[type], r);
  const want = ask.length ? pool.length + pieces.length : pieces.length + (loops.length ? 1 : 2) + (r() < 0.4 ? 1 : 0);
  for (const kind of pool) {
    if (pieces.length >= want) break;
    if ((kind === "castle" || kind === "tunnel") && pieces.some((p) => p.rect)) continue; // one wall across the fairway is plenty
    if (pieces.some((p) => p.kind === kind)) continue; // and one of each
    const pc = make[kind]();
    if (pc) put(pc);
  }
  // Hot Wheels booster pads: drive over one the way its arrows point for a burst of speed.
  const boosts = [], wantBoost = ask.length ? (ask.includes("boost") ? 2 : 0) : r() < 0.55 ? 1 + (r() < 0.35 ? 1 : 0) : 0;
  for (let i = 0; i < 6 && boosts.length < wantBoost; i++) {
    const q = spot(0.12, 0.8, 0.35, 8);
    if (!q) continue;
    boosts.push({ x: q.x, y: q.y, ux: q.p.tx, uy: q.p.ty, hl: 3.6, hw: 2.4 });
    keep.push({ x: q.x, y: q.y, r: 8 });
  }

  // Smaller ponds beside the fairway.
  const wantPonds = ponds.length + (type === "cape" || type === "island" || type === "split" ? (r() < 0.4 ? 1 : 0) : 1 + (r() < 0.45 ? 1 : 0));
  for (let tries = 0; tries < 60 && ponds.length < wantPonds; tries++) {
    const p = P.at(P.len * rand(0.2, 0.85)), off = r() < 0.25 ? rand(-5, 5) : sign() * rand(hw * 0.6, hw + 18);
    const e = { x: p.x + p.nx * off, y: p.y + p.ny * off, rx: rand(12, 21), ry: rand(8, 14), rot: rand(0, Math.PI) };
    if (dist(e.x, e.y, 0, 0) < e.rx + 30 || dist(e.x, e.y, green.x, green.y) < green.r + e.rx + 8) continue;
    if (ponds.some((q) => ellipsesTouch(e, q, 8)) || taken(e.x, e.y, e.rx + 4)) continue;
    ponds.push(e);
  }

  const bunkers = [];
  const bunkerOk = (e, pad) => !soaked(e.x, e.y, e.rx + pad) && !taken(e.x, e.y, e.rx + 2) && !bunkers.some((q) => dist(e.x, e.y, q.x, q.y) < e.rx + q.rx + pad);
  if (!isle) {
    const greenside = 1 + (r() < 0.7 ? 1 : 0) + (r() < 0.3 ? 1 : 0);
    for (let tries = 0; tries < 40 && bunkers.length < greenside; tries++) {
      const a = rand(0, Math.PI * 2), ry = rand(4, 6);
      const e = { x: green.x + Math.cos(a) * (green.r + ry + 2), y: green.y + Math.sin(a) * (green.r + ry + 2), rx: rand(6, 10), ry, rot: a + Math.PI / 2 };
      if (bunkerOk(e, 2)) bunkers.push(e);
    }
  }
  const wantBunkers = bunkers.length + 2 + (r() < 0.6 ? 1 : 0) + (r() < 0.35 ? 1 : 0);
  for (let tries = 0; tries < 90 && bunkers.length < wantBunkers; tries++) {
    const p = P.at(P.len * rand(0.18, 0.88)), off = sign() * rand(hw - 3, hw + 6);
    const e = { x: p.x + p.nx * off, y: p.y + p.ny * off, rx: rand(6, 10), ry: rand(4, 7), rot: rand(0, Math.PI) };
    if (dist(e.x, e.y, green.x, green.y) < green.r + e.rx + 6 || (isle && soaked(e.x, e.y, e.rx + 8))) continue;
    if (bunkerOk(e, 3)) bunkers.push(e);
  }
  if (elbow != null && type === "dogleg") { // a bunker through the bend, for drives that run on too far
    const p = P.at(elbow + rand(0, 15)), off = side * (hw + rand(3, 8));
    const e = { x: p.x + p.nx * off, y: p.y + p.ny * off, rx: rand(9, 13), ry: rand(5, 7), rot: Math.atan2(p.ty, p.tx) };
    if (bunkerOk(e, 2)) bunkers.push(e);
  }
  if (split) for (let tries = 0, n = 0; tries < 30 && n < 2; tries++) { // pot bunkers along the outside of the short route
    const R = split.risky, p = R.at(R.len * rand(0.2, 0.8)), off = -side * (split.hw2 + rand(1, 5));
    const e = { x: p.x + p.nx * off, y: p.y + p.ny * off, rx: rand(4.5, 7), ry: rand(3.5, 5), rot: rand(0, Math.PI) };
    if (bunkerOk(e, 2)) { bunkers.push(e); n++; }
  }
  const clearOfHazards = (x, y, pad) => !soaked(x, y, pad) && !bunkers.some((q) => inEllipse(q, x, y, pad));

  // A cart path down one side, when a side is free of water, sand and set pieces.
  let path = null;
  for (const s of creek || type === "split" || isle ? [] : r() < 0.5 ? [1, -1] : [-1, 1]) {
    const line = [];
    for (let i = 0; i <= 40; i++) { const p = P.at((i / 40) * P.len * 0.93); line.push([p.x + p.nx * s * (hw + 6), p.y + p.ny * s * (hw + 6)]); }
    if (line.every(([x, y]) => clearOfHazards(x, y, 3) && !taken(x, y, 3) && !onBridge({ bridges }, x, y, 3))) { path = line; break; }
  }

  // Trees: a wood filling the inside of a dogleg, then trees all round.
  const shape = { line: pts, hw, fair }, obstacles = [];
  const treeOk = (x, y, rad, gap) => fairD(shape, x, y) >= hw + rad + gap && !(path && distToLine(path, x, y) < rad + 3) &&
    dist(x, y, green.x, green.y) >= green.r + rad + 7 && dist(x, y, 0, 0) >= 16 && clearOfHazards(x, y, rad + 2) && !taken(x, y, rad + 2) &&
    x > bounds.minX + 3 && x < bounds.maxX - 3 && y > bounds.minY + 3 && y < bounds.maxY - 3;
  if (type === "dogleg") {
    const e = P.at(elbow), ix = -side * e.nx, iy = -side * e.ny;
    for (let tries = 0, n = 0; tries < 500 && n < 28; tries++) {
      const d = rand(hw + 6, hw + 75), along = rand(-60, 25), x = e.x + ix * d + e.tx * along, y = e.y + iy * d + e.ty * along, rad = rand(3.4, 5.4), pine = r() < 0.7;
      if (!treeOk(x, y, rad, 2) || obstacles.some((o) => dist(x, y, o.x, o.y) < rad + o.r + 1.5)) continue;
      obstacles.push({ x, y, r: rad, kind: "tree", pine, h: rad * (pine ? 3.5 : 2.8) }); n++;
    }
  }
  const area = (bounds.maxX - bounds.minX) * (bounds.maxY - bounds.minY), wantTrees = obstacles.length + Math.min(160, Math.round(area / 900));
  for (let tries = 0; tries < 1500 && obstacles.length < wantTrees; tries++) {
    const x = rand(bounds.minX + 5, bounds.maxX - 5), y = rand(bounds.minY + 5, bounds.maxY - 5), rad = rand(3, 5.5), pine = r() < 0.6;
    if (!treeOk(x, y, rad, 5) || obstacles.some((o) => dist(x, y, o.x, o.y) < rad + o.r + 6)) continue;
    obstacles.push({ x, y, r: rad, kind: "tree", pine, h: rad * (pine ? 3.4 : 2.7) });
  }
  const wantRocks = 2 + Math.floor(r() * 3);
  for (let tries = 0, n = 0; tries < 40 && n < wantRocks; tries++) {
    const p = P.at(P.len * rand(0.2, 0.85)), off = rand(-hw + 3, hw - 3), x = p.x + p.nx * off, y = p.y + p.ny * off;
    if (!clearOfHazards(x, y, 5) || dist(x, y, green.x, green.y) < green.r + 10 || taken(x, y, 6)) continue;
    obstacles.push({ x, y, r: rand(1.8, 2.4), kind: "rock" }); n++;
  }
  for (let tries = 0; tries < 30; tries++) { // the mower, sweeping across a clear stretch of fairway
    const p = P.at(P.len * rand(0.18, 0.85)), span = hw + 6;
    if ([-1, -0.5, 0, 0.5, 1].some((k) => { const x = p.x + p.nx * span * k, y = p.y + p.ny * span * k; return !clearOfHazards(x, y, 4) || taken(x, y, 6); })) continue;
    obstacles.push({ kind: "mower", cx: p.x, cy: p.y, nx: p.nx, ny: p.ny, span, period: rand(8, 12), x: p.x, y: p.y, r: 2.6, a: 0 });
    break;
  }

  let weather = "sunny";
  {
    let t = r();
    for (const k in WEATHER) { if (t < WEATHER[k].chance) { weather = k; break; } t -= WEATHER[k].chance; }
    if (type === "long" && weather === "mist") weather = "windy"; // a still, misty day would not be into the wind
    if (WEATHER[urlArg("weather")]) weather = urlArg("weather");
  }
  const wr = WEATHER[weather].wind;
  const wind = { angle: rand(0, Math.PI * 2), mph: Math.round(rand(wr[0], wr[1])) };
  if (type === "long") { wind.angle = Math.atan2(-green.y, -green.x) + rand(-0.3, 0.3); wind.mph = Math.max(wind.mph, Math.round(rand(11, 17))); } // from the green, in your face
  const season = ["summer", "autumn", "blossom"][Math.floor(r() * 3)];
  const waves = [[260, 3.8], [150, 2.5], [80, 1.3], [48, 0.6]].map(([len, amp]) => {
    const a = rand(0, Math.PI * 2), k = (Math.PI * 2) / len;
    return { kx: Math.cos(a) * k, ky: Math.sin(a) * k, ph: rand(0, 7), amp };
  });
  const ta = rand(0, Math.PI * 2), tilt = rand(0.012, 0.04);
  const greenTilt = { x: Math.cos(ta) * tilt, y: Math.sin(ta) * tilt };
  const ramp = rand(-0.022, 0.022);
  // Set pieces, loops and booster pads stand on ground levelled for them.
  const pads = pieces.map((p) => ({ x: p.x, y: p.y, r: p.kind === "tower" ? p.r + 3 : p.kind === "windmill" ? 7 : Math.hypot(p.W / 2, p.D / 2) + 1 }));
  for (const l of loops) pads.push({ x: l.x, y: l.y, r: l.E + 3 });
  for (const b of boosts) pads.push({ x: b.x, y: b.y, r: 5 });
  return { seed, typed: true, type, typeName, par, L: P.len, yards: Math.round(P.len), line: pts, guide: P, hw, fair, green, cup, bounds, ponds, bunkers,
    obstacles, wind, weather, season, wet: WEATHER[weather].wet, path, waves, greenTilt, creek, bridge: null, bridges, ramp, isle, pieces, loops, boosts, pads };
}

// Heights are stored on a grid. The ground mesh and the physics read the same grid.
const CELL = 3, MARGIN = 120;
function buildHeights(H) {
  const b = H.bounds;
  const ext = H.ext = { minX: b.minX - MARGIN, minY: b.minY - MARGIN, maxX: b.maxX + MARGIN, maxY: b.maxY + MARGIN };
  ext.w = ext.maxX - ext.minX; ext.h = ext.maxY - ext.minY;
  const nx = H.nx = Math.ceil(ext.w / CELL) + 1, ny = H.ny = Math.ceil(ext.h / CELL) + 1;
  const raw = (x, y) => {
    let h = 0;
    for (const w of H.waves) h += w.amp * Math.sin(w.kx * x + w.ky * y + w.ph);
    return h * lerp(0.4, 1.25, smooth(H.hw * 0.5, H.hw + 50, fairD(H, x, y))) + H.ramp * (y - H.L / 2); // gentler on the fairway
  };
  const teeH = raw(0, 0) + 1.2, greenH = raw(H.green.x, H.green.y) + 1;
  for (const p of H.ponds) p.level = raw(p.x, p.y) - 1.2;
  for (const q of H.bridges) q.level = q.over.level + q.rise;
  for (const p of H.pads) p.level = raw(p.x, p.y);
  const g = H.grid = new Float32Array(nx * ny);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const x = ext.minX + i * CELL, y = ext.minY + j * CELL;
    let h = raw(x, y);
    h = lerp(h, teeH, smooth(24, 9, dist(x, y, 0, 0)));
    for (const p of H.pads) h = lerp(h, p.level, smooth(p.r + 8, p.r, dist(x, y, p.x, p.y))); // level ground under set pieces
    for (const p of H.ponds) {
      const m = ellM(p, x, y);
      h = lerp(h, p.level, smooth(2.1, 1.2, m)) - 2.4 * smooth(1.05, 0.72, m);
    }
    for (const q of H.bridges) { // a strip of land across the water
      const dx = x - q.x, dy = y - q.y, along = Math.abs(dx * q.tx + dy * q.ty), side = Math.abs(-dx * q.ty + dy * q.tx);
      h = lerp(h, q.level, smooth(q.w + 4, q.w + 0.5, side) * smooth(q.half + 9, q.half + 1, along));
    }
    const gd = dist(x, y, H.green.x, H.green.y) / H.green.r, greenAt = greenH + H.greenTilt.x * (x - H.green.x) + H.greenTilt.y * (y - H.green.y);
    if (H.isle) h = lerp(h, greenAt, smooth(H.isle.r + 1.5, H.isle.r - 0.5, dist(x, y, H.isle.x, H.isle.y))); // an island green stands up out of its lake
    else h = lerp(h, greenAt, smooth(1.7, 1.05, gd));
    for (const e of H.bunkers) {
      const m = ellM(e, x, y);
      h += 0.45 * smooth(1.6, 1.15, m) * smooth(0.85, 1.15, m) - 1.1 * smooth(1.0, 0.5, m); // raised lip, sunken sand
    }
    const edge = Math.min(x - ext.minX, ext.maxX - x, y - ext.minY, ext.maxY - y);
    g[j * nx + i] = lerp(-7, h, smooth(0, 50, edge)); // the land falls away at the far edge
  }
}
function heightAt(H, x, y) {
  const fx = Math.max(0, Math.min(H.nx - 1.001, (x - H.ext.minX) / CELL)), fy = Math.max(0, Math.min(H.ny - 1.001, (y - H.ext.minY) / CELL));
  const i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j, g = H.grid, k = j * H.nx + i;
  return lerp(lerp(g[k], g[k + 1], u), lerp(g[k + H.nx], g[k + H.nx + 1], u), v);
}
function slopeAt(H, x, y) {
  return { x: (heightAt(H, x + 1, y) - heightAt(H, x - 1, y)) / 2, y: (heightAt(H, x, y + 1) - heightAt(H, x, y - 1)) / 2 };
}

function onBridge(H, x, y, pad = 0) {
  for (const q of H.bridges) {
    const dx = x - q.x, dy = y - q.y;
    if (Math.abs(dx * q.tx + dy * q.ty) < q.half + pad && Math.abs(-dx * q.ty + dy * q.tx) < q.w) return true;
  }
  return false;
}
function terrainAt(H, x, y) {
  const b = H.bounds;
  if (x < b.minX || x > b.maxX || y < b.minY || y > b.maxY) return "ob";
  if (onBridge(H, x, y)) return "path";
  if (H.ponds.some((e) => inWater(e, x, y))) return "water";
  if (dist(x, y, H.green.x, H.green.y) < H.green.r) return "green";
  if (H.bunkers.some((e) => inEllipse(e, x, y))) return "sand";
  if (H.path && distToLine(H.path, x, y) < 1.5) return "path";
  if (dist(x, y, 0, 0) < 9 || fairD(H, x, y) < H.hw || (H.isle && dist(x, y, H.isle.x, H.isle.y) < H.isle.r)) return "fairway";
  return "rough";
}

// ───────────────────────── Set pieces: what the ball and the cart run into ─────────────────────────
// A set piece is made of solids: upright cylinders (round) and boxes, standing on the ground at z0 and reaching up to z1.
// A ball in the air bounces off their sides and hops off their tops; a rolling ball bounces off; the cart bumps into them.
// A solid with a bottom (zb) is an arch or a roof, and anything lower than that passes under it.
function finishPieces(H) {
  H.solids = []; H.blades = []; H.corridors = [];
  for (const p of H.pieces) {
    const z0 = (p.z0 = heightAt(H, p.x, p.y)), ux = p.ux ?? 1, uy = p.uy ?? 0;
    const add = (s) => H.solids.push({ ball: true, cart: true, zb: -Infinity, z0, piece: p, ...s });
    // a box in the piece's own frame: a along its length (ux, uy), c across it
    const box = (a, c, hl, hw, top, bottom) => add({ x: p.x + ux * a - uy * c, y: p.y + uy * a + ux * c, ax: ux, ay: uy, hl, hw, z1: z0 + top, zb: bottom == null ? -Infinity : z0 + bottom });
    if (p.kind === "tower") add({ round: true, x: p.x, y: p.y, r: p.r, z1: z0 + p.h + p.r });
    else if (p.kind === "windmill") {
      add({ round: true, x: p.x, y: p.y, r: p.r, z1: z0 + p.h * 0.5, door: { ux, uy, w: 1.3, h: 3.2 } }); // a ball can roll in its front door and out the back
      add({ round: true, x: p.x, y: p.y, r: p.r * 0.8, zb: z0 + p.h * 0.5, z1: z0 + p.h + 4.6 }); // the body narrows toward the cap
      H.corridors.push({ x: p.x, y: p.y, ux, uy, hl: p.r + 0.6, hw: 1.3 });
      const hub = p.r * 0.72 + 1.3; // the sails turn just in front of the cap
      // each sail runs out along its arm and hangs to one side of it, from lo to hi (ball's size included)
      H.blades.push({ x: p.x + ux * hub, y: p.y + uy * hub, z: z0 + p.h - 1.5, nx: ux, ny: uy, R: 9.5, lo: -0.7, hi: 2.5, spin: p.spin, phase: p.phase });
    } else if (p.kind === "castle") {
      const { W, D, T, G, wallH, gateH, tr } = p, seg = (W / 2 - G / 2) / 2;
      for (const a of [-D / 2, D / 2]) { // front and back walls, each with a gate through the middle
        box(a, -(G / 2 + seg), T / 2, seg, wallH); box(a, G / 2 + seg, T / 2, seg, wallH);
        box(a, 0, T / 2, G / 2, wallH, gateH);
      }
      for (const c of [-W / 2, W / 2]) box(0, c, D / 2, T / 2, wallH);
      for (const a of [-D / 2, D / 2]) for (const c of [-W / 2, W / 2]) add({ round: true, x: p.x + ux * a - uy * c, y: p.y + uy * a + ux * c, r: tr, z1: z0 + wallH + 4.5 });
    } else if (p.kind === "tunnel") {
      const { W, D, Cw, Hh, roof } = p, side = (W / 2 - Cw / 2) / 2;
      box(0, -(Cw / 2 + side), D / 2, side, Hh); box(0, Cw / 2 + side, D / 2, side, Hh);
      box(0, 0, D / 2, Cw / 2, Hh, roof);
      H.corridors.push({ x: p.x, y: p.y, ux, uy, hl: D / 2, hw: Cw / 2 });
    }
  }
  for (const l of H.loops) { // the track starts and ends at the height of the banks, and crosses the creek like a bridge
    l.z0 = heightAt(H, l.x, l.y);
    if (l.fix) for (let a = 2; a <= l.E; a += 1) for (const [aa, s] of [[-a, 0], [a, l.sig]]) l.z0 = Math.max(l.z0, heightAt(H, l.x + l.ux * aa + l.sx * s, l.y + l.uy * aa + l.sy * s) - 0.1);
  }
  for (const b of H.boosts) b.z0 = heightAt(H, b.x, b.y);
}
// Where a circle at (x, y) overlaps a solid's footprint: the way out, and how far. null when it is clear.
function solidHit(s, x, y, pad) {
  if (s.round) {
    const d = dist(x, y, s.x, s.y), m = s.r + pad;
    return d >= m ? null : { nx: (x - s.x) / (d || 1), ny: (y - s.y) / (d || 1), depth: m - d };
  }
  const dx = x - s.x, dy = y - s.y, a = dx * s.ax + dy * s.ay, c = -dx * s.ay + dy * s.ax;
  const pa = s.hl + pad - Math.abs(a), pc = s.hw + pad - Math.abs(c);
  if (pa <= 0 || pc <= 0) return null;
  const sa = a < 0 ? -1 : 1, sc = c < 0 ? -1 : 1;
  return pa < pc ? { nx: s.ax * sa, ny: s.ay * sa, depth: pa } : { nx: -s.ay * sc, ny: s.ax * sc, depth: pc };
}
const throughDoor = (s, x, y) => s.door && Math.abs(-(x - s.x) * s.door.uy + (y - s.y) * s.door.ux) < s.door.w;
// A ball in the air that has just moved from (px, py, pz). Returns the solid it hit, if any.
function airSolids(b, px, py, pz) {
  let hit = null;
  for (const s of H.solids) {
    if (b.z > s.z1 || b.z < s.zb || (s.door && b.z < s.z0 + s.door.h && throughDoor(s, b.x, b.y))) continue;
    const o = solidHit(s, b.x, b.y, 0.4);
    if (!o) continue;
    if (pz >= s.z1 - 0.05) { // came down on top: it hops off toward the nearest edge
      const sp = Math.max(6, Math.hypot(b.vx, b.vy) * 0.5);
      b.z = s.z1 + 0.05; b.vx = o.nx * sp; b.vy = o.ny * sp; b.vz = Math.max(5, Math.abs(b.vz) * 0.4);
    } else if (pz <= s.zb + 0.05) { b.z = s.zb - 0.05; b.vz = -Math.abs(b.vz) * 0.3; b.vx *= 0.7; b.vy *= 0.7; } // the underside of an arch
    else { // the side of a wall or tower: it bounces back off
      b.x += o.nx * o.depth; b.y += o.ny * o.depth;
      const vn = b.vx * o.nx + b.vy * o.ny;
      if (vn < 0) { b.vx = (b.vx - 2 * vn * o.nx) * 0.45; b.vy = (b.vy - 2 * vn * o.ny) * 0.45; b.vz = Math.min(b.vz, 3); }
    }
    hit = s;
  }
  return hit;
}
function rollSolids(b) {
  for (const s of H.solids) {
    if (s.zb - s.z0 > 1 || throughDoor(s, b.x, b.y)) continue; // roofs and arches are above a rolling ball
    const o = solidHit(s, b.x, b.y, 0.5);
    if (!o) continue;
    b.x += o.nx * o.depth; b.y += o.ny * o.depth;
    const dot = b.vx * o.nx + b.vy * o.ny;
    if (dot < 0) { b.vx = (b.vx - 2 * dot * o.nx) * 0.35; b.vy = (b.vy - 2 * dot * o.ny) * 0.35; }
  }
  for (const k of H.corridors) { // a ball never stops inside a tunnel or a windmill: it rolls on out the other end
    if (!inRect(k, b.x, b.y)) continue;
    const along = b.vx * k.ux + b.vy * k.uy;
    if (Math.hypot(b.vx, b.vy) < 6) { const d = along < 0 ? -1 : 1; b.vx = k.ux * 6 * d; b.vy = k.uy * 6 * d; }
  }
}
// Windmill sails. They turn with the clock, so everyone playing at the same moment sees them in the same place.
const bladeAngle = (w) => w.phase + (Date.now() / 1000) * w.spin;
function bladeHit(b, px, py, pz) { // did a ball in the air cross the sails' circle where a sail was? Then it is swatted back
  for (const w of H.blades) {
    const d0 = (px - w.x) * w.nx + (py - w.y) * w.ny, d1 = (b.x - w.x) * w.nx + (b.y - w.y) * w.ny;
    if (d0 > 0 === d1 > 0) continue;
    const k = d0 / (d0 - d1), cx = px + (b.x - px) * k, cy = py + (b.y - py) * k, cz = pz + (b.z - pz) * k;
    const u = -(cx - w.x) * w.ny + (cy - w.y) * w.nx, v = cz - w.z, rho = Math.hypot(u, v);
    if (rho > w.R + 0.4) continue;
    let hit = rho < 1.6;
    for (let i = 0, al = Math.atan2(v, u) - bladeAngle(w); i < 4 && !hit; i++) {
      const da = al - (i * Math.PI) / 2, side = Math.sin(da) * rho;
      hit = Math.cos(da) > 0 && side > w.lo && side < w.hi && rho > 1.2;
    }
    if (!hit) continue;
    const back = d0 > 0 ? 1 : -1, vn = b.vx * w.nx + b.vy * w.ny;
    b.x = cx + w.nx * back * 0.6; b.y = cy + w.ny * back * 0.6; b.z = cz;
    b.vx = (b.vx - 2 * vn * w.nx) * 0.3; b.vy = (b.vy - 2 * vn * w.ny) * 0.3; b.vz = Math.min(b.vz, 0) - 4;
    return w;
  }
  return null;
}
// The loop-the-loop: an orange track that runs straight for E, goes once round a loop of radius rho (shifting sig sideways
// so it clears itself), then runs straight again. u is the distance along the track.
const LOOP_DECK = 0.35;
const loopLen = (L) => 2 * L.E + 2 * Math.PI * L.rho;
function loopAt(L, u) { // a: along the loop's line, s: across it, z: height above the start, ang: how far round
  const P = 2 * Math.PI * L.rho;
  if (u <= L.E) return { a: u - L.E, s: 0, z: 0, ang: 0 };
  if (u >= L.E + P) return { a: u - L.E - P, s: L.sig, z: 0, ang: 0 };
  const f = (u - L.E) / L.rho;
  return { a: L.rho * Math.sin(f), s: (L.sig * f) / (Math.PI * 2), z: L.rho * (1 - Math.cos(f)), ang: f };
}
// Where the cart is on the map while it rides the track. In the loop it only slides across, so a replay can tell from
// a recorded position alone how far round the loop the cart was.
function loopGround(L, u) {
  const q = loopAt(L, u), a = q.ang ? 0 : q.a;
  return { x: L.x + L.ux * a + L.sx * q.s, y: L.y + L.uy * a + L.sy * q.s };
}
function onLoop(H, x, y, heading) { // the reverse: is a cart at (x, y) on a loop's track, and how far along?
  for (const L of H.loops) {
    const dx = x - L.x, dy = y - L.y, a = dx * L.ux + dy * L.uy, s = dx * L.sx + dy * L.sy, head = Math.cos(heading) * L.ux + Math.sin(heading) * L.uy;
    const dir = head < 0 ? -1 : 1;
    if (Math.abs(a) < 0.4 && s > 0.05 && s < L.sig - 0.05) return { L, u: L.E + ((Math.PI * 2 * s) / L.sig) * L.rho, dir };
    if (Math.abs(head) < 0.7) continue;
    if (a >= -L.E && a <= 0.4 && Math.abs(s) < 0.4) return { L, u: a + L.E, dir };
    if (a <= L.E && a >= -0.4 && Math.abs(s - L.sig) < 0.4) return { L, u: L.E + 2 * Math.PI * L.rho + a, dir };
  }
  return null;
}

// ───────────────────────── Leaderboard (local stub) ─────────────────────────
// Same two calls a real backend (Supabase / Firebase) would provide.
const store = {
  get(k, fallback) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : fallback; } catch { return fallback; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } },
};
// The shared leaderboard lives in a small Supabase database. Paste its two values here
// (daily-swing/LEADERBOARD.md has the steps). While they are empty, times stay on this device.
const BOARD = { url: "https://glqdmfzjslzjmiabnrnj.supabase.co", key: "sb_publishable_HUWiNDZZxqFch-oI3Xp1ow_cH11MS8W" }; // both are public values
// Times and replays are only sent from the real site. A copy of the game run on someone's own computer (where the
// testing handle __dp exists) still reads the board, but its rounds are practice.
const POSTS = location.hostname === "financeflynn5-wq.github.io";
const deviceId = (() => {
  let id = store.get("dailyputt:device", null);
  if (!id) { id = (crypto.randomUUID ? crypto.randomUUID() : Date.now() + "-" + Math.random().toString(36).slice(2)); store.set("dailyputt:device", id); }
  return id;
})();
// Rounds are timed by the database as well as by the game, so a made-up time cannot be posted (see SECURITY.md).
// start() is called on the first swing and finish() when the ball drops; the board then takes the time from that round,
// after checking the round's recording could really have been played (SECURITY.md).
// Until the database has been given those functions, `legacy` is true and times are posted the old way.
const Round = {
  id: null, done: null, track: null, legacy: false,
  async rpc(fn, body) {
    const r = await Leaderboard.call("rpc/" + fn, { method: "POST", body: JSON.stringify(body) });
    if (r.status === 404) { this.legacy = true; return null; }
    return r.ok ? r.json() : null;
  },
  start() {
    this.done = null;
    this.id = Leaderboard.online && POSTS ? this.rpc("start_round", { device: deviceId }).catch(() => null) : null;
  },
  finish(entry, track) {
    const id = this.id; this.id = null; this.track = track;
    this.done = (async () => {
      const round = await id;
      if (!round) return null;
      const ok = await this.rpc("finish_round", { round, score: Math.round(entry.score * 10) / 10, strokes: entry.strokes, penalties: entry.pen }).catch(() => null);
      return ok ? round : null;
    })();
  },
};
const Leaderboard = {
  online: !!(BOARD.url && BOARD.key),
  call(path, options = {}) {
    return fetch(BOARD.url.replace(/\/$/, "") + "/rest/v1/" + path, { ...options,
      headers: { apikey: BOARD.key, Authorization: "Bearer " + BOARD.key, "Content-Type": "application/json", ...options.headers } });
  },
  local(date) { return store.get("dailyputt:lb:" + date, []); },
  // Save a time. Returns false if it could not reach the shared board (the time is still kept on this device).
  async submit(date, entry) {
    const list = this.local(date);
    list.push(entry);
    store.set("dailyputt:lb:" + date, list);
    if (!this.online || !POSTS) return true;
    try {
      const round = await Round.done;
      if (round) {
        // The server replays every swing through the game's physics before the time goes up (server/post-score.ts).
        // Until that function is set up in Supabase, the round goes straight to post_score as before.
        const body = { round, name: entry.name, track: Round.track };
        const f = await fetch(BOARD.url.replace(/\/$/, "") + "/functions/v1/bright-handler", { method: "POST",
          headers: { apikey: BOARD.key, "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
        if (f && f.ok) return !!(await f.json());
        return !!(await Round.rpc("post_score", body)); // works only until the server is locked to the function
      }
      if (!Round.legacy) return false; // the database is timing rounds and did not accept this one
      const r = await this.call("scores", { method: "POST", headers: { Prefer: "return=minimal" },
        body: JSON.stringify({ day: date, name: entry.name, score: Math.round(entry.score * 10) / 10, strokes: entry.strokes, penalties: entry.pen, device: deviceId }) });
      return r.ok;
    } catch { return false; }
  },
  async top(date) {
    const mine = this.local(date);
    if (this.online) {
      try {
        const r = await this.call(`scores?day=eq.${encodeURIComponent(date)}&select=name,score,strokes,device&order=score.asc,created_at.asc&limit=400`);
        if (r.ok) {
          // Rows come best first, so each player's first row is their best. A player is their name (any capitals), so
          // someone who plays on a phone and a computer shows once, with the faster time, not with whichever device they used last.
          const key = (n) => String(n || "").trim().toLowerCase(), me = key(store.get("dailyputt:name", "")), seen = new Set();
          return (await r.json()).filter((e) => !seen.has(key(e.name)) && seen.add(key(e.name))).slice(0, 25)
            .map((e) => ({ name: e.name, score: e.score, strokes: e.strokes, me: (!!me && key(e.name) === me) || e.device === deviceId }));
        }
      } catch { /* fall back to this device's times */ }
    }
    return mine.sort((a, b) => a.score - b.score).slice(0, 1).map((e) => ({ ...e, me: true })); // offline: just this device's best
  },
};

// ───────────────────────── Replays: recording ─────────────────────────
// Every finished round on today's hole is saved as a small track of where the ball and cart were, so the
// owner can watch all of a day's rounds side by side (REPLAYS.md). Players can add tracks but not read them.
// A track is flat lists of whole numbers: b = ball [time, x, y, z], c = cart [time, x, y, heading],
// m = [time, mode], h = swings [time, direction, power]. Times are 1/100 s from the first swing, positions 1/10 yd.
const Replays = {
  rec: null, pending: null, last: null,
  start() { this.rec = { t0: Date.now(), b: [], c: [], m: [], h: [], mode: -1, next: 0, prev: 0 }; },
  now() { return Math.round((Date.now() - this.rec.t0) / 10); },
  swing(dx, dy, p) { if (this.rec) this.rec.h.push(this.now(), Math.round(Math.atan2(dy, dx) * 100), Math.round(p * 100)); },
  tick() {
    const r = this.rec;
    if (!r || r.b.length + r.c.length > 24000) return; // a round left open for ages stops being tracked
    const t = this.now(), m = G.mode === "flight" ? 1 : G.mode === "drive" ? 2 : G.mode === "done" ? 3 : 0;
    if (m !== r.mode) { r.m.push(t, m); r.mode = m; }
    else if (t < r.next) return;
    r.next = t + (m === 1 ? 8 : G.cart.loop ? 4 : 20); // a cart on a loop is kept closely, so a replay rides the loop smoothly
    const q = (v) => Math.round(v * 10);
    this.key(r.b, t, r.prev, q(G.ball.x), q(G.ball.y), q(G.ball.z));
    this.key(r.c, t, r.prev, q(G.cart.x), q(G.cart.y), Math.round(G.cart.a * 100));
    r.prev = t;
  },
  key(arr, t, prev, a, b, c) { // written only when it moved; a still stretch is closed with one extra key
    const n = arr.length;
    if (n && arr[n - 3] === a && arr[n - 2] === b && arr[n - 1] === c) return;
    if (n && arr[n - 4] < prev) arr.push(prev, arr[n - 3], arr[n - 2], arr[n - 1]);
    arr.push(t, a, b, c);
  },
  finish(date, entry) {
    const r = this.rec;
    if (!r) return;
    this.tick(); this.rec = null;
    // w: how long after the round opened the first swing came (1/100 s), so the server can replay the wind's gusts
    this.last = { v: 1, b: r.b, c: r.c, m: r.m, h: r.h, w: Math.round((r.t0 - G.began) / 10) }; // the board checks this recording before it takes the time
    this.pending = { day: date, score: Math.round(entry.score * 10) / 10, strokes: entry.strokes, penalties: entry.pen, track: this.last };
    if (entry.name) this.send(entry.name);
  },
  send(name) {
    const p = this.pending; this.pending = null;
    if (!p || !Leaderboard.online || !POSTS) return;
    Leaderboard.call("replays", { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ ...p, name: name || "Player", device: deviceId }) }).catch(() => {});
  },
};

// ───────────────────────── Scene ─────────────────────────
// The game logic is flat (x, y on the ground). Drawing is 3D with z as height.
// Two quality levels: "high" for computers, "low" for phones. Add ?q=high or ?q=low to the link to force one.
const QUALITY = (() => {
  const q = new URLSearchParams(location.search).get("q");
  if (q === "low" || q === "high") return q;
  return matchMedia("(pointer: coarse)").matches || Math.min(window.innerWidth, window.innerHeight) < 700 ? "low" : "high";
})();
const HI = QUALITY === "high";
// Shorts mode for the replay viewer (?replay&shorts): a 9:16 frame for YouTube Shorts and TikTok, a ramped speed so the day
// fits in about half a minute, and a Top 3 finish. &shorts=wide does the same in the full window. &len=32 sets the length,
// &top=5 shows a Top 5 instead (1 to 5).
// &rec is for the recording script (tools/record-replay.mjs): no controls, and the script moves the clock itself.
const SH = (() => {
  const q = new URLSearchParams(location.search), on = q.has("replay") && q.has("shorts");
  return { on, wide: on && q.get("shorts") === "wide", rec: q.has("rec"), len: Math.max(15, Math.min(90, +q.get("len") || 32)),
    topN: Math.max(1, Math.min(5, Math.round(+q.get("top")) || 3)), vt: 0, vEnd: 0, plan: null, top: [], popped: false };
})();
const $ = (id) => document.getElementById(id);
const canvas = $("c");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, HI ? 2 : 1.5));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
// The sky is a real photo (free from Poly Haven, see assets/CREDITS.md). The sun sits where it is in the photo.
const SKY_GAIN = 1.45;
const SKY = { zenith: new THREE.Color("#0f55c8"), horizon: new THREE.Color("#a3adc4").multiplyScalar(SKY_GAIN), sun: new THREE.Color("#fff0cc") };
const SUN_EL = 47.3 * Math.PI / 180, SUN_AZ = Math.atan2(-0.35, -0.6);
const SUN_DIR = new THREE.Vector3(Math.cos(SUN_AZ) * Math.cos(SUN_EL), Math.sin(SUN_AZ) * Math.cos(SUN_EL), Math.sin(SUN_EL));
const loader = new THREE.TextureLoader();
function loadTex(file, { srgb = false, repeat = 0, done = null } = {}) {
  const t = loader.load("assets/" + file, done || undefined);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat, repeat); }
  t.anisotropy = 8;
  return t;
}
const scene = new THREE.Scene();
scene.fog = new THREE.Fog(SKY.horizon, 420, 2400);
const skyLight = new THREE.HemisphereLight("#cfe2ff", "#8a9a5c", 1.5);
skyLight.position.set(0, 0, 1);
const sun = new THREE.DirectionalLight("#ffe9c0", 3.2);
sun.castShadow = true;
sun.shadow.mapSize.setScalar(HI ? 2048 : 1024);
const SHADOW = HI ? 130 : 95;
Object.assign(sun.shadow.camera, { left: -SHADOW, right: SHADOW, top: SHADOW, bottom: -SHADOW, near: 1, far: 800 });
sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.7;
scene.add(skyLight, sun, sun.target);
const camera = new THREE.PerspectiveCamera(60, 1, 0.5, 6000);
camera.up.set(0, 0, 1);
// rot is the camera's heading: "up the screen" points along (-sin rot, cos rot) on the ground.
const cam = { rot: 0, rotTarget: null, pos: new THREE.Vector3(), look: new THREE.Vector3(), snap: true,
  back: 26, height: 17, ahead: 36, fx: 0, fy: 0 };
// On computers the picture goes through a glow pass before it reaches the screen.
let composer = null;
if (HI) {
  composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 }));
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(new UnrealBloomPass(new THREE.Vector2(1, 1), 0.2, 0.8, 0.92));
  composer.addPass(new OutputPass());
}
let W = 1, Hpx = 1;
function resize() {
  W = window.innerWidth; Hpx = window.innerHeight;
  let left = 0, top = 0;
  if (SH.on && !SH.wide) { // the biggest 9:16 frame that fits, in the middle of the window
    const w = Math.min(W, Math.round((Hpx * 9) / 16)), h = Math.min(Hpx, Math.round((w * 16) / 9));
    left = Math.round((W - w) / 2); top = Math.round((Hpx - h) / 2); W = w; Hpx = h;
  }
  if (SH.on) for (const el of [canvas, $("rpTags"), $("sh")]) Object.assign(el.style, { inset: "auto", left: left + "px", top: top + "px", width: W + "px", height: Hpx + "px" });
  if (SH.on) $("sh").style.fontSize = Hpx / 100 + "px"; // the Shorts overlay is sized in hundredths of the frame's height
  renderer.setSize(W, Hpx, false);
  if (composer) { composer.setPixelRatio(renderer.getPixelRatio()); composer.setSize(W, Hpx); }
  camera.aspect = W / Hpx;
  camera.fov = camera.aspect < 1 ? 70 : 52; // taller view on a phone held upright
  // In a Short the action sits a little above the middle, clear of the captions and buttons at the bottom.
  if (SH.on && !SH.wide) camera.setViewOffset(W, Hpx, 0, Hpx * 0.06, W, Hpx); else camera.clearViewOffset();
  camera.updateProjectionMatrix();
}
window.addEventListener("resize", resize);
resize();

const CIRCLE = new THREE.CircleGeometry(1, 40), CIRCLE_FINE = new THREE.CircleGeometry(1, 160);
const PLANE = new THREE.PlaneGeometry(1, 1);
const CYL = new THREE.CylinderGeometry(1, 1, 1, 12);
const TRUNK = new THREE.CylinderGeometry(0.65, 1, 1, 8);
const CONE = new THREE.ConeGeometry(1, 1, 11);
const BOX = new THREE.BoxGeometry(1, 1, 1);
const SPHERE = new THREE.SphereGeometry(1, 20, 14);
// Lumpy shapes for leaves and rocks: a ball with its surface pushed in and out.
function lumpy(detail, amount, seed, faceted = false) {
  const g = new THREE.IcosahedronGeometry(1, detail), p = g.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const n = Math.sin(v.x * 5.1 + seed) * Math.sin(v.y * 4.3 + seed * 2) * Math.sin(v.z * 4.7 + seed * 3);
    v.multiplyScalar(1 + n * amount); p.setXYZ(i, v.x, v.y, v.z);
  }
  if (faceted) g.computeVertexNormals();
  else g.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(p.array).map((_, i, a) => { const k = i - (i % 3); return a[i] / Math.hypot(a[k], a[k + 1], a[k + 2]); }), 3)); // rounded shading
  return g;
}
const LEAF = lumpy(3, 0.3, 1.3), ROCK = lumpy(1, 0.3, 4.1, true);
let plainRock = null;
const std = (c, rough = 0.85) => new THREE.MeshStandardMaterial({ color: c, roughness: rough, metalness: 0 });
const lam = std;
plainRock = std("#8d9299", 0.9);
const basic = (c, opacity = 1) => new THREE.MeshBasicMaterial({ color: c, transparent: opacity < 1, opacity, depthWrite: opacity >= 1 });
// A solid standing on the ground: w wide, h tall, with its base at height z.
function solid(geo, material, w, h, z = 0, d = w) {
  const m = new THREE.Mesh(geo, material);
  m.rotation.x = Math.PI / 2; m.scale.set(w, h, d); m.position.z = z + h / 2; m.castShadow = true;
  return m;
}
const TONE = "\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n";

// Sky with a sun and far hills. These never change between holes.
const skyU = { skyTint: { value: new THREE.Vector3(1, 1, 1) }, skySat: { value: 1 }, skyHaze: { value: 0 }, skyMap: { value: null }, skyOn: { value: 0 }, skyTurn: { value: 0.5947 - SUN_AZ / (Math.PI * 2) }, skyGain: { value: SKY_GAIN },
  zenith: { value: SKY.zenith }, horizon: { value: SKY.horizon }, sunCol: { value: SKY.sun }, sunDir: { value: SUN_DIR } };
skyU.skyMap.value = loadTex(HI ? "sky-8k.jpg" : "sky-4k.jpg", { srgb: true, done: () => { skyU.skyOn.value = 1; } });
skyU.skyMap.value.wrapS = THREE.RepeatWrapping; skyU.skyMap.value.generateMipmaps = false; skyU.skyMap.value.minFilter = THREE.LinearFilter;
// Colour of the sky in direction d: the photo once it has loaded, a plain gradient until then.
const SKY_GLSL = `uniform sampler2D skyMap; uniform float skyOn, skyTurn, skyGain, skySat, skyHaze; uniform vec3 skyTint; uniform vec3 zenith, horizon, sunCol, sunDir;
  vec3 skyColor(vec3 d){
    float h = clamp(d.z, 0.0, 1.0);
    vec3 grad = mix(horizon, zenith, pow(h, 0.5));
    float t = 0.5 - asin(clamp(d.z, -1.0, 1.0)) * 0.31830989;
    vec2 uv = vec2(atan(d.y, d.x) * 0.15915494 + skyTurn, 1.0 - min(t, 0.56) / 0.5625);
    vec3 photo = texture2D(skyMap, uv).rgb * skyGain;
    vec3 col = mix(grad, photo, skyOn);
    col = mix(vec3(dot(col, vec3(0.3, 0.6, 0.1))), col, skySat) * skyTint;
    col = mix(col, horizon, skyHaze * (1.0 - smoothstep(0.0, 0.55, d.z)));
    return mix(col, horizon, smoothstep(0.03, -0.04, d.z));
  }`;
const skyDome = new THREE.Mesh(new THREE.SphereGeometry(4500, 32, 20), new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, fog: false, uniforms: skyU,
  vertexShader: "varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
  fragmentShader: `${SKY_GLSL} varying vec3 vDir;
    void main(){
      vec3 d = normalize(vDir);
      vec3 col = skyColor(d);
      float s = max(dot(d, sunDir), 0.0);
      col += sunCol * (pow(s, 1500.0) * 6.0 + pow(s, 90.0) * 0.25) * (1.0 - skyHaze) * min(1.0, skySat * 1.5 - 0.3);
      gl_FragColor = vec4(col, 1.0);${TONE}}`,
}));
skyDome.renderOrder = -10; skyDome.frustumCulled = false;
scene.add(skyDome);
{
  const r = mulberry32(11);
  const hillMats = [std("#4f8f5c", 1), std("#4a7d74", 1), std("#5a9468", 1)];
  const HILL = lumpy(4, 0.16, 2.2);
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * Math.PI * 2 + r() * 0.2, d = 1500 + r() * 900, s = 240 + r() * 300;
    const hill = new THREE.Mesh(HILL, hillMats[i % 3]);
    hill.scale.set(s * 1.8, s, s * (0.1 + r() * 0.16)); hill.position.set(Math.cos(a) * d, Math.sin(a) * d + 250, -25); hill.rotation.z = r() * 6;
    scene.add(hill);
  }
  const far = new THREE.Mesh(PLANE, std("#3c7a35", 1)); far.scale.set(12000, 12000, 1); far.position.z = -6.5;
  scene.add(far);
}

// Fine grass grain, repeated across the ground so it still looks sharp up close.
const detailTex = loadTex("grass.jpg", { repeat: 1 }), sandTex = loadTex("sand.jpg", { repeat: 1 });
const grassNormal = loadTex("grass-normal.jpg", { repeat: 1 });
const barkTex = loadTex("bark.jpg", { srgb: true, repeat: 1 });
barkTex.repeat.set(2, 3);
const leafNormal = loadTex("grass-normal.jpg", { repeat: 3 });
// A real scanned rock, loaded in the background; plain lumpy rocks stand in until it arrives.
const rockLook = { geo: null, mat: null, waiting: [] };
fetch("assets/rock.bin").then((r) => (r.ok ? r.arrayBuffer() : Promise.reject())).then((buf) => {
  const [nv, ni] = new Uint32Array(buf, 0, 2), f = (off, n) => new Float32Array(buf, 8 + off * 4, n);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(f(0, nv * 3), 3));
  g.setAttribute("normal", new THREE.BufferAttribute(f(nv * 3, nv * 3), 3));
  g.setAttribute("uv", new THREE.BufferAttribute(f(nv * 6, nv * 2), 2));
  g.setIndex(new THREE.BufferAttribute(new Uint16Array(buf, 8 + nv * 32, ni), 1));
  const map = loadTex("rock.jpg", { srgb: true }), normalMap = loadTex("rock-normal.jpg");
  map.flipY = normalMap.flipY = false;
  rockLook.geo = g; rockLook.mat = new THREE.MeshStandardMaterial({ map, normalMap, roughness: 0.95, metalness: 0, color: "#f4f1ec" });
  for (const fn of rockLook.waiting.splice(0)) fn();
}).catch(() => {});
// Tall golden grass for the rough: two crossed cards with blades painted on.
const tuftTex = (() => {
  const cv = document.createElement("canvas"); cv.width = cv.height = 128;
  const c = cv.getContext("2d"), r = mulberry32(9);
  for (let i = 0; i < 46; i++) {
    const x0 = 64 + (r() - 0.5) * 50, lean = (r() - 0.5) * 70, top = 8 + r() * 60;
    const g = c.createLinearGradient(0, 128, 0, top);
    g.addColorStop(0, "#3f7a2c"); g.addColorStop(0.55, "#7f9c40"); g.addColorStop(1, "#cdbd72");
    c.strokeStyle = g; c.lineWidth = 2 + r() * 2.5; c.lineCap = "round";
    c.beginPath(); c.moveTo(x0, 128); c.quadraticCurveTo(x0 + lean * 0.2, 70, x0 + lean, top); c.stroke();
  }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace;
  return t;
})();
const TUFT = (() => {
  const g = new THREE.BufferGeometry(), p = [], uv = [], n = [], idx = [];
  for (const [ax, ay] of [[1, 0], [0, 1], [0.7, 0.7]]) {
    const k = p.length / 3;
    p.push(-ax / 2, -ay / 2, 0, ax / 2, ay / 2, 0, ax / 2, ay / 2, 1, -ax / 2, -ay / 2, 1);
    uv.push(0, 0, 1, 0, 1, 1, 0, 1); n.push(0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1);
    idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
  }
  g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(n, 3));
  g.setIndex(idx);
  return g;
})();
// Flower heads: pale dots that each patch tints its own colour.
const flowerMat = (() => {
  const cv = document.createElement("canvas"); cv.width = cv.height = 64;
  const c = cv.getContext("2d"), r = mulberry32(21);
  for (let i = 0; i < 7; i++) {
    const x = 8 + r() * 48, y = 6 + r() * 30;
    c.strokeStyle = "#5d8f3c"; c.lineWidth = 1.5; c.beginPath(); c.moveTo(x, y); c.lineTo(32 + (x - 32) * 0.4, 64); c.stroke();
    c.fillStyle = "#ffffff"; c.beginPath(); c.arc(x, y, 4.5, 0, 7); c.fill();
    c.fillStyle = "#fff2b0"; c.beginPath(); c.arc(x, y, 1.6, 0, 7); c.fill();
  }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshBasicMaterial({ map: t, alphaTest: 0.4, side: THREE.DoubleSide });
})();
const tuftMat = new THREE.MeshBasicMaterial({ map: tuftTex, alphaTest: 0.35, side: THREE.DoubleSide }); // unlit, so both faces match
// Water that ripples, mirrors the sky and glints in the sun.
const waterMat = new THREE.ShaderMaterial({
  transparent: true,
  uniforms: { time: { value: 0 }, ...skyU },
  vertexShader: "varying vec3 wp; varying vec2 vUv; void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); wp = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }",
  fragmentShader: `${SKY_GLSL} uniform float time; varying vec3 wp; varying vec2 vUv;
    void main(){
      vec2 p = wp.xy * 0.55;
      vec2 g = vec2(cos(p.x * 1.3 + time * 1.3) * 1.3 + cos((p.x + p.y) * 0.9 + time * 0.8) * 0.9 + cos(p.x * 3.7 - time * 2.1) * 0.6,
                    cos(p.y * 1.7 - time * 1.1) * 1.7 + cos((p.x + p.y) * 0.9 + time * 0.8) * 0.9 + cos(p.y * 4.1 + time * 1.7) * 0.6);
      vec3 N = normalize(vec3(-g * 0.045, 1.0));
      vec3 V = normalize(cameraPosition - wp);
      float fres = pow(1.0 - max(dot(N, V), 0.0), 3.0);
      vec3 R = reflect(-V, N);
      vec3 skyc = skyColor(normalize(vec3(R.xy, max(R.z, 0.03))));
      vec3 col = mix(vec3(0.02, 0.3, 0.4), skyc, 0.12 + 0.7 * fres);
      col += sunCol * pow(max(dot(R, sunDir), 0.0), 260.0) * 5.0 * (1.0 - skyHaze) * min(1.0, skySat);
      float edge = smoothstep(1.0, 0.9, length(vUv - 0.5) * 2.0);
      gl_FragColor = vec4(col, 0.93 * edge);${TONE}}`,
});

// Paint the whole course, seen from above, into one texture laid over the ground.
function paintCourse(H, trees) {
  const e = H.ext, cap = Math.min(renderer.capabilities.maxTextureSize, HI ? 4096 : 3072);
  const s = Math.min(HI ? 5 : 4, cap / Math.max(e.w, e.h));
  const cv = document.createElement("canvas"); cv.width = Math.round(e.w * s); cv.height = Math.round(e.h * s);
  const c = cv.getContext("2d");
  const X = (x) => (x - e.minX) * s, Y = (y) => (e.maxY - y) * s;
  const r = mulberry32(hashStr("paint:" + H.seed));
  const poly = (k, pts) => { k.beginPath(); pts.forEach(([x, y], i) => (i ? k.lineTo(X(x), Y(y)) : k.moveTo(X(x), Y(y)))); };
  const ell = (k, q, pad) => { k.beginPath(); k.ellipse(X(q.x), Y(q.y), Math.max(0.1, q.rx + pad) * s, Math.max(0.1, q.ry + pad) * s, -q.rot, 0, 7); };
  const circ = (k, x, y, rad) => { k.beginPath(); k.arc(X(x), Y(y), rad * s, 0, 7); };
  // Draw a shape on its own layer, then lay criss-cross mowing stripes over just that shape.
  const striped = (shape, base, stripe, width, angle) => {
    const o = document.createElement("canvas"); o.width = cv.width; o.height = cv.height;
    const k = o.getContext("2d");
    k.fillStyle = k.strokeStyle = base; k.lineCap = k.lineJoin = "round";
    shape(k);
    k.globalCompositeOperation = "source-atop"; k.fillStyle = stripe;
    const far = o.width + o.height;
    for (const a of [angle, angle + Math.PI / 2]) {
      k.setTransform(1, 0, 0, 1, 0, 0); k.translate(o.width / 2, o.height / 2); k.rotate(a);
      for (let x = -far; x < far; x += width * s * 2) k.fillRect(x, -far, width * s, far * 2);
    }
    c.drawImage(o, 0, 0);
  };
  const b = H.bounds;
  c.fillStyle = "#3a7732"; c.fillRect(0, 0, cv.width, cv.height);
  c.fillStyle = "#3f923c"; c.fillRect(X(b.minX), Y(b.maxY), (b.maxX - b.minX) * s, (b.maxY - b.minY) * s);
  for (let i = 0; i < 5200; i++) { // darker, lighter and dry patches in the rough
    const t = r();
    c.fillStyle = t < 0.45 ? "rgba(20,60,20,0.10)" : t < 0.85 ? "rgba(150,200,90,0.08)" : "rgba(200,190,110,0.07)";
    circ(c, e.minX + r() * e.w, e.minY + r() * e.h, 2 + r() * 8); c.fill();
  }
  c.strokeStyle = "rgba(255,255,255,0.7)"; c.lineWidth = 0.5 * s;
  c.strokeRect(X(b.minX), Y(b.maxY), (b.maxX - b.minX) * s, (b.maxY - b.minY) * s);

  c.lineCap = c.lineJoin = "round";
  const fairs = H.fair || [{ line: H.line, hw: H.hw }];
  c.strokeStyle = c.fillStyle = "#53983f"; // first cut around the fairway
  for (const f of fairs) { poly(c, f.line); c.lineWidth = (f.hw * 2 + 5) * s; c.stroke(); }
  circ(c, 0, 0, Math.max(9, H.hw) + 2.5); c.fill();
  striped((k) => {
    for (const f of fairs) { poly(k, f.line); k.lineWidth = f.hw * 2 * s; k.stroke(); }
    k.beginPath(); k.arc(X(0), Y(0), Math.max(9, H.hw) * s, 0, 7); k.fill();
  }, "#5cbc42", "rgba(255,255,255,0.07)", 4, 0.6);
  if (H.path) {
    c.strokeStyle = "#8d8778"; poly(c, H.path); c.lineWidth = 3.4 * s; c.stroke();
    c.strokeStyle = "#c9c2ae"; poly(c, H.path); c.lineWidth = 2.6 * s; c.stroke();
  }
  c.fillStyle = "#86cf62"; c.fillRect(X(-5), Y(3), 10 * s, 6 * s); // tee box
  for (const p of H.ponds) {
    c.fillStyle = "#4f8a3c"; ell(c, p, 2.5); c.fill();
    c.fillStyle = "#8c8259"; ell(c, p, 0.5); c.fill();
    c.fillStyle = "#1a4f6e"; ell(c, p, -0.6); c.fill();
  }
  if (H.isle) { // the island's sandy shore and its ring of fairway
    c.fillStyle = "#8c8259"; circ(c, H.isle.x, H.isle.y, H.isle.r + 1); c.fill();
    c.fillStyle = "#5cbc42"; circ(c, H.isle.x, H.isle.y, H.isle.r - 0.3); c.fill();
  }
  for (const q of H.bridges) { // a stone bridge over a creek, or wooden planks
    const corner = (a, l) => [q.x + q.tx * a - q.ty * l, q.y + q.ty * a + q.tx * l], hl = q.half + 3;
    c.fillStyle = q.wood ? "#a8743f" : "#b9b3a2"; poly(c, [corner(-hl, -q.w), corner(hl, -q.w), corner(hl, q.w), corner(-hl, q.w)]); c.fill();
    c.strokeStyle = q.wood ? "rgba(60,32,12,0.5)" : "rgba(60,55,45,0.35)"; c.lineWidth = 0.18 * s;
    for (let a = -hl; a <= hl; a += q.wood ? 0.9 : 1.2) { poly(c, [corner(a, -q.w), corner(a, q.w)]); c.stroke(); }
  }
  c.fillStyle = "#6bb850"; circ(c, H.green.x, H.green.y, H.green.r + 2.4); c.fill(); // fringe
  striped((k) => { k.beginPath(); k.arc(X(H.green.x), Y(H.green.y), H.green.r * s, 0, 7); k.fill(); },
    "#8fe05c", "rgba(255,255,255,0.09)", 2.5, -0.5);
  for (const q of H.bunkers) {
    c.fillStyle = "#6fb052"; ell(c, q, 1.4); c.fill();
    c.fillStyle = "#c2ad72"; ell(c, q, 0.3); c.fill();
    const g = c.createRadialGradient(X(q.x), Y(q.y), 0, X(q.x), Y(q.y), q.rx * s);
    g.addColorStop(0, "#f6ebbe"); g.addColorStop(0.7, "#eddc9f"); g.addColorStop(1, "#d6c285");
    c.fillStyle = g; ell(c, q, -0.5); c.fill();
  }
  c.fillStyle = "#0c1a0c"; circ(c, H.cup.x, H.cup.y, 0.9); c.fill();
  // Soft painted shadows under every tree, so far-off trees still sit on the ground.
  const sx = -SUN_DIR.x / SUN_DIR.z, sy = -SUN_DIR.y / SUN_DIR.z, ang = Math.atan2(-sy, sx);
  for (const t of trees) {
    const len = t.h * 0.55, px = X(t.x + sx * len * 0.5), py = Y(t.y + sy * len * 0.5);
    c.save(); c.translate(px, py); c.rotate(ang); c.scale(len * 0.75 * s, t.r * 1.05 * s);
    const g = c.createRadialGradient(0, 0, 0, 0, 0, 1);
    g.addColorStop(0, "rgba(8,30,18,0.34)"); g.addColorStop(0.6, "rgba(8,30,18,0.22)"); g.addColorStop(1, "rgba(8,30,18,0)");
    c.fillStyle = g; c.beginPath(); c.arc(0, 0, 1, 0, 7); c.fill(); c.restore();
  }
  for (let i = 0; i < (HI ? 160000 : 70000); i++) { // fine grain everywhere
    c.fillStyle = r() < 0.5 ? "rgba(0,0,0,0.045)" : "rgba(255,255,255,0.045)";
    c.fillRect(r() * cv.width, r() * cv.height, 1 + r() * 2, 1 + r() * 2);
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return tex;
}

let course = null; // group holding the current hole's meshes
const Q_UP = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2), Q_ID = new THREE.Quaternion();
const AXIS_Z = new THREE.Vector3(0, 0, 1);
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
function buildCourse(H) {
  if (course) {
    scene.remove(course);
    course.traverse((o) => { if (o.userData.own) { o.geometry.dispose(); o.material.map?.dispose(); o.material.dispose(); } });
    for (const t of course.userData.trash) t.dispose();
  }
  course = new THREE.Group();
  const trash = (course.userData.trash = []); // set piece materials and shapes made for this hole only
  const add = (m) => (course.add(m), m), hAt = (x, y) => heightAt(H, x, y);
  const { nx, ny, ext } = H, b = H.bounds, r = mulberry32(hashStr("trees:" + H.seed));

  // Every tree: the ones in play, plus a forest around the course just for looks.
  const trees = H.obstacles.filter((o) => o.kind === "tree").map((o) => ({ ...o, src: o }));
  for (let tries = 0; tries < 1500 && trees.length < (HI ? 330 : 190); tries++) {
    const x = ext.minX + 15 + r() * (ext.w - 30), y = ext.minY + 15 + r() * (ext.h - 30);
    if (x > b.minX - 6 && x < b.maxX + 6 && y > b.minY - 6 && y < b.maxY + 6) continue;
    if (H.typed && H.ponds.some((q) => inEllipse(q, x, y, 5))) continue; // a creek can run on out into the woods
    const rad = 3 + r() * 4.5, pine = r() < 0.6;
    trees.push({ x, y, r: rad, pine, h: rad * (pine ? 3.4 : 2.7) });
  }

  // Ground mesh from the height grid.
  const pos = new Float32Array(nx * ny * 3), uv = new Float32Array(nx * ny * 2), idx = [];
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const k = j * nx + i, x = ext.minX + i * CELL, y = ext.minY + j * CELL;
    pos[k * 3] = x; pos[k * 3 + 1] = y; pos[k * 3 + 2] = H.grid[k];
    uv[k * 2] = (x - ext.minX) / ext.w; uv[k * 2 + 1] = (y - ext.minY) / ext.h;
    if (i < nx - 1 && j < ny - 1) idx.push(k, k + 1, k + nx, k + 1, k + nx + 1, k + nx);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  geo.setIndex(idx); geo.computeVertexNormals();
  grassNormal.repeat.set(ext.w / 6, ext.h / 6);
  const groundMat = new THREE.MeshStandardMaterial({ map: paintCourse(H, trees), roughness: 1, metalness: 0, normalMap: grassNormal, normalScale: new THREE.Vector2(0.55, 0.55) });
  groundMat.onBeforeCompile = (sh) => { // multiply in the repeating grass grain, at two sizes
    sh.uniforms.detailMap = { value: detailTex }; sh.uniforms.sandMap = { value: sandTex };
    sh.uniforms.detailScale = { value: new THREE.Vector2(ext.w / 6, ext.h / 6) };
    sh.fragmentShader = "uniform sampler2D detailMap, sandMap; uniform vec2 detailScale;\n" + sh.fragmentShader.replace("#include <map_fragment>",
      `#include <map_fragment>
      float sandy = smoothstep(0.0, 0.05, diffuseColor.r - diffuseColor.g);
      vec3 near = mix(texture2D(detailMap, vMapUv * detailScale).rgb, texture2D(sandMap, vMapUv * detailScale * 1.7).rgb, sandy) * 1.99;
      vec3 fine = mix(texture2D(detailMap, vMapUv * detailScale * 4.3).rgb, texture2D(sandMap, vMapUv * detailScale * 5.9).rgb, sandy) * 1.99;
      vec3 wide = texture2D(detailMap, vMapUv * detailScale * 0.11).rgb * 1.99;
      diffuseColor.rgb *= max(vec3(0.3), 1.0 + (near - 1.0) * 1.3) * max(vec3(0.3), 1.0 + (fine - 1.0) * 0.9) * mix(vec3(1.0), wide, 0.5);`);
  };
  const ground = new THREE.Mesh(geo, groundMat);
  ground.receiveShadow = true; ground.userData.own = true;
  add(ground);

  for (const p of H.ponds) {
    const w = new THREE.Mesh(p.rx > 80 ? CIRCLE_FINE : CIRCLE, waterMat);
    w.position.set(p.x, p.y, p.level - 0.6); w.scale.set(p.rx + 1, p.ry + 1, 1); w.rotation.z = p.rot;
    add(w);
  }
  for (const q of H.bridges) {
    if (!q.wood) { // low stone walls along the bridge
      const wall = std("#a9a393", 0.95);
      for (const side of [-1, 1]) {
        const m = new THREE.Mesh(BOX, wall), x = q.x - q.ty * side * q.w, y = q.y + q.tx * side * q.w;
        m.scale.set((q.half + 3) * 2, 0.7, 1.3); m.position.set(x, y, hAt(q.x, q.y) + 0.5); m.rotation.z = Math.atan2(q.ty, q.tx);
        m.castShadow = m.receiveShadow = true; add(m);
      }
      continue;
    }
    // a wooden bridge with bright red railings
    const g = new THREE.Group(), red = std("#d8392b", 0.55), len = (q.half + 1) * 2;
    trash.push(red);
    g.position.set(q.x, q.y, q.level); g.rotation.z = Math.atan2(q.ty, q.tx); add(g);
    for (const side of [-1, 1]) {
      pm(g, BOX, red, 0, side * (q.w - 0.2), 1.75, len, 0.35, 0.35);
      pm(g, BOX, red, 0, side * (q.w - 0.2), 0.9, len, 0.2, 0.2);
      for (let a = -len / 2; a <= len / 2 + 0.01; a += len / Math.max(2, Math.round(len / 3.2))) pm(g, BOX, red, a, side * (q.w - 0.2), 0.9, 0.4, 0.4, 2.0);
    }
  }

  const cupZ = hAt(H.cup.x, H.cup.y);
  const hole = new THREE.Mesh(CIRCLE, new THREE.MeshBasicMaterial({ color: "#050a05", polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
  hole.position.set(H.cup.x, H.cup.y, cupZ + 0.02); hole.scale.setScalar(0.9); add(hole);
  const pin = new THREE.Group();
  pin.add(solid(CYL, std("#f4f4f4", 0.4), 0.11, 10));
  const flag = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, 10, 1), new THREE.MeshStandardMaterial({ color: "#e8281c", side: THREE.DoubleSide, roughness: 0.8 }));
  flag.rotation.x = Math.PI / 2; flag.scale.set(3.6, 2, 1); flag.position.set(1.8, 0, 9); flag.castShadow = true; flag.userData.own = true;
  pin.add(flag); pin.position.set(H.cup.x, H.cup.y, cupZ);
  H.pin = add(pin); H.flag = flag;
  for (const tx of [-3.5, 3.5]) { // tee markers
    const m = new THREE.Mesh(SPHERE, std("#d8281c", 0.4)); m.scale.setScalar(0.45); m.position.set(tx, 1.5, hAt(tx, 1.5) + 0.4); m.castShadow = true; add(m);
  }

  // Trees, bushes and long grass are drawn in a few big batches, which keeps hundreds of them cheap.
  const batch = { trunk: [], cone: [], leaf: [] };
  const M = (x, y, z, q, sx, sy, sz) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(sx, sy, sz));
  const tint = (a, c2, t) => new THREE.Color(a).lerp(new THREE.Color(c2), t);
  const spin = () => new THREE.Quaternion().setFromAxisAngle(AXIS_Z, r() * 6.3);
  const accent = { summer: [["#2f8f3a", "#8fd14a"]], autumn: [["#c8501e", "#f2a03a"], ["#b02a20", "#e8642c"], ["#d9a21e", "#f6d24a"]],
    blossom: [["#e86aa6", "#ffc1dc"], ["#f29ac0", "#fff0f6"]] }[H.season], accentShare = H.season === "summer" ? 0.25 : 0.6;
  for (const t of trees) {
    const z = hAt(t.x, t.y) - 0.3, h = t.h, parts = [];
    const put = (name, m, col) => { batch[name].push([m, col]); parts.push([name, batch[name].length - 1, m]); };
    if (t.pine) {
      const shade = r() * 0.5;
      put("trunk", M(t.x, t.y, z + h * 0.14, Q_UP, t.r * 0.17, h * 0.28, t.r * 0.17), tint("#5c3d22", "#7a5634", r()));
      for (let k = 0; k < 4; k++) { // four tiers of branches, smaller and lighter toward the top
        const base = h * (0.16 + 0.19 * k), th = h * (0.36 - k * 0.02), rad = t.r * (1 - k * 0.21);
        put("cone", M(t.x, t.y, z + base + th / 2, spin().multiply(Q_UP), rad, th, rad), tint("#17512a", "#3f9146", k * 0.22 + shade * 0.5));
      }
    } else {
      const shade = r(), pal = r() < accentShare ? accent[Math.floor(r() * accent.length)] : ["#2c7a2e", "#6fbb45"];
      put("trunk", M(t.x, t.y, z + h * 0.25, Q_UP, t.r * 0.16, h * 0.5, t.r * 0.16), tint("#5a4630", "#7d6548", r()));
      put("leaf", M(t.x, t.y, z + h * 0.64, spin(), t.r * 0.95, t.r * 0.95, h * 0.36), tint(pal[0], pal[1], shade * 0.5));
      for (let k = 0; k < 5; k++) { // smaller clumps around the crown
        const a = r() * 6.3, d = t.r * (0.35 + r() * 0.3), s2 = t.r * (0.45 + r() * 0.25);
        put("leaf", M(t.x + Math.cos(a) * d, t.y + Math.sin(a) * d, z + h * (0.52 + r() * 0.34), spin(), s2, s2, s2 * 0.85), tint(pal[0], pal[1], shade * 0.6 + r() * 0.4));
      }
    }
    if (t.src) { t.src.parts = parts; t.src.shown = true; }
  }
  for (let tries = 0, n = 0; tries < 600 && n < (HI ? 110 : 60); tries++) { // bushes in the rough
    const x = b.minX + r() * (b.maxX - b.minX), y = b.minY + r() * (b.maxY - b.minY), s2 = 1 + r() * 1.3;
    if (terrainAt(H, x, y) !== "rough" || fairD(H, x, y) < H.hw + 5) continue;
    batch.leaf.push([M(x, y, hAt(x, y) + s2 * 0.45, spin(), s2 * 1.3, s2 * 1.3, s2 * 0.8), tint("#2f6f2c", "#5c9a3a", r())]); n++;
  }
  const mats = { trunk: std("#ffffff", 0.95), cone: std("#ffffff", 0.9), leaf: std("#ffffff", 0.9) };
  mats.trunk.map = barkTex; mats.trunk.color.set("#d8cbbd");
  mats.leaf.normalMap = mats.cone.normalMap = leafNormal; mats.leaf.normalScale.setScalar(1.6); mats.cone.normalScale.setScalar(1.3);
  const geos = { trunk: TRUNK, cone: CONE, leaf: LEAF };
  H.batches = {};
  for (const name in batch) {
    const im = new THREE.InstancedMesh(geos[name], mats[name], Math.max(1, batch[name].length));
    batch[name].forEach(([m, col], i) => { im.setMatrixAt(i, m); im.setColorAt(i, col); });
    im.count = batch[name].length; im.castShadow = true; im.receiveShadow = true; im.frustumCulled = false;
    H.batches[name] = add(im);
  }
  // Clumps of tall grass in the rough.
  const tufts = [];
  for (let tries = 0; tries < 900 && tufts.length < (HI ? 5200 : 1800); tries++) {
    const cx = b.minX - 20 + r() * (b.maxX - b.minX + 40), cy = b.minY - 20 + r() * (b.maxY - b.minY + 40), spread = 4 + r() * 9;
    const inPlay = (x, y) => x > b.minX && x < b.maxX && y > b.minY && y < b.maxY;
    if (inPlay(cx, cy) && (terrainAt(H, cx, cy) !== "rough" || fairD(H, cx, cy) < H.hw + 14)) continue;
    for (let k = 0; k < 10 + r() * 18; k++) {
      const a = r() * 6.3, d = Math.sqrt(r()) * spread, x = cx + Math.cos(a) * d, y = cy + Math.sin(a) * d;
      if (inPlay(x, y) ? terrainAt(H, x, y) !== "rough" : H.typed && H.ponds.some((q) => inEllipse(q, x, y, 1))) continue;
      const w = 1.2 + r() * 1.2;
      tufts.push([M(x, y, hAt(x, y) - 0.1, spin(), w, w, 0.8 + r() * 1.0), tint("#8f9a5c", "#d9d6a0", r())]);
    }
  }
  const blooms = [], petals = ["#ff5fa2", "#ffd23f", "#ffffff", "#ff8a3d", "#b47cff", "#5fc8ff"];
  for (let tries = 0; tries < 400 && blooms.length < (HI ? 1500 : 600); tries++) { // patches of wild flowers
    const cx = b.minX + r() * (b.maxX - b.minX), cy = b.minY + r() * (b.maxY - b.minY), spread = 3 + r() * 6, col = petals[Math.floor(r() * petals.length)];
    if (terrainAt(H, cx, cy) !== "rough" || fairD(H, cx, cy) < H.hw + 6) continue;
    for (let k = 0; k < 14 + r() * 22; k++) {
      const a = r() * 6.3, d = Math.sqrt(r()) * spread, x = cx + Math.cos(a) * d, y = cy + Math.sin(a) * d;
      if (terrainAt(H, x, y) !== "rough") continue;
      const w = 0.7 + r() * 0.5;
      blooms.push([M(x, y, hAt(x, y) - 0.05, spin(), w, w, 0.55 + r() * 0.4), new THREE.Color(col)]);
    }
  }
  const flowers = new THREE.InstancedMesh(TUFT, flowerMat, Math.max(1, blooms.length));
  blooms.forEach(([m, col], i) => { flowers.setMatrixAt(i, m); flowers.setColorAt(i, col); });
  flowers.count = blooms.length; flowers.frustumCulled = false;
  add(flowers);
  const grass = new THREE.InstancedMesh(TUFT, tuftMat, Math.max(1, tufts.length));
  tufts.forEach(([m, col], i) => { grass.setMatrixAt(i, m); grass.setColorAt(i, col); });
  grass.count = tufts.length; grass.frustumCulled = false; grass.receiveShadow = true;
  add(grass);

  const rocks = [];
  const addRock = (x, y, size, sink) => {
    const rock = new THREE.Mesh(ROCK, plainRock);
    rock.userData = { size, sink, x, y }; rock.rotation.z = x * 1.7 + y;
    rock.castShadow = rock.receiveShadow = true; rocks.push(add(rock));
  };
  for (const o of H.obstacles) if (o.kind === "rock") addRock(o.x, o.y, o.r, 0.12);
  for (const p of H.ponds) { // loose stones around the water's edge
    for (let k = 0, n = HI ? 5 : 2; k < n; k++) {
      const a = r() * 6.3, ca = Math.cos(a), sa = Math.sin(a), cr = Math.cos(p.rot), sr = Math.sin(p.rot);
      const ex = ca * (p.rx + 1.2), ey = sa * (p.ry + 1.2), x = p.x + ex * cr - ey * sr, y = p.y + ex * sr + ey * cr;
      if (terrainAt(H, x, y) !== "rough") continue;
      addRock(x, y, 0.7 + r() * 0.9, 0.3);
    }
  }
  const dress = () => { // swap in the scanned rock once it is here
    for (const m of rocks) {
      const { size, sink, x, y } = m.userData, real = !!rockLook.geo;
      if (real) { m.geometry = rockLook.geo; m.material = rockLook.mat; m.scale.setScalar(size * 1.45); m.position.set(x, y, hAt(x, y) - size * sink); }
      else { m.scale.set(size * 1.1, size * 1.1, size * 0.8); m.position.set(x, y, hAt(x, y) + size * 0.3); }
    }
  };
  dress();
  if (!rockLook.geo) rockLook.waiting.push(dress);
  buildPieces(H, add, trash);
  scene.add(course);
}
// ───────────────────────── Set pieces: how they look ─────────────────────────
// Simple shapes in the same toy style as the cart and the golfers. Each piece has its own materials, so it can fade
// when it stands between the camera and the ball.
const UNIT = new Map(); // shared unit shapes: 1 tall, standing on z = 0
const unitGeo = (key, make) => UNIT.get(key) || UNIT.set(key, make()).get(key);
const ucyl = (top, sides) => unitGeo(`c${top}:${sides}`, () => new THREE.CylinderGeometry(top, 1, 1, sides).rotateX(Math.PI / 2).translate(0, 0, 0.5));
const ucone = (sides) => unitGeo(`k${sides}`, () => new THREE.ConeGeometry(1, 1, sides).rotateX(Math.PI / 2).translate(0, 0, 0.5));
const FLAG_TRI = new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute([0, 0, 0.55, 0, 0, -0.55, 2.1, 0, 0], 3));
FLAG_TRI.computeVertexNormals();
function pm(parent, geo, mat, x, y, z, sx = 1, sy = sx, sz = sx) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.castShadow = m.receiveShadow = true; parent.add(m);
  return m;
}
const PIECE_COLORS = { roofs: ["#d8452f", "#3b6fd8", "#8f55d6", "#2f9e57"], flags: ["#ffd23f", "#ffffff", "#ffd23f", "#ff8a1f"] };
function buildPieces(H, add, trash) {
  H.fades = []; H.anims = [];
  const kit = (x, y, rad) => { // a group on the ground at (x, y), and a maker for its own fading materials
    const f = { x, y, rad, mats: [], fade: 1 };
    H.fades.push(f);
    const mat = (color, rough = 0.8, extra = {}) => {
      const m = new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: 0, flatShading: true, transparent: true, ...extra });
      f.mats.push(m); trash.push(m);
      return m;
    };
    return { mat, f };
  };
  const flag = (g, mat, x, y, z, seed) => { // a pole with a pennant that flaps in the wind
    pm(g, ucyl(1, 5), mat("#e9e4da", 0.5), x, y, z - 0.4, 0.08, 0.08, 3.3);
    const f = pm(g, FLAG_TRI, mat(PIECE_COLORS.flags[seed % 4], 0.7, { side: THREE.DoubleSide }), x, y, z + 2.5);
    f.castShadow = false;
    H.anims.push((t) => { f.rotation.z = H.wind.angle - g.rotation.z + Math.sin(t * 5 + seed) * 0.35; f.scale.x = 0.85 + Math.sin(t * 9 + seed) * 0.15; });
  };
  for (const p of H.pieces) {
    const g = new THREE.Group();
    g.position.set(p.x, p.y, p.z0 - 0.05); g.rotation.z = Math.atan2(p.uy ?? 0, p.ux ?? 1);
    const { mat } = kit(p.x, p.y, p.kind === "tower" ? p.r + 2 : p.kind === "windmill" ? 9 : Math.hypot(p.W, p.D) / 2);
    if (p.kind === "tower") {
      const { r, h } = p, stone = mat("#ddd2bf", 0.95), band = mat("#b9ab94", 0.95), dark = mat("#2d2724", 0.9);
      pm(g, ucyl(0.92, 12), stone, 0, 0, 0, r, r, h);
      for (const k of [0, 0.36, 0.7]) { const rk = r * (1 - 0.08 * k) * 1.04; pm(g, ucyl(1, 12), band, 0, 0, h * k, rk, rk, 0.7); }
      pm(g, ucyl(1, 12), band, 0, 0, h - 0.5, r * 1.02, r * 1.02, 0.8);
      pm(g, ucone(12), mat(PIECE_COLORS.roofs[p.roof], 0.7), 0, 0, h + 0.2, r * 1.32, r * 1.32, r * 2.4); // pointed roof
      flag(g, mat, 0, 0, h + 0.2 + r * 2.4, p.roof);
      const face = Math.atan2(-p.y, -p.x); // the door looks back toward the tee
      const at = (a, z, w, tall, depth, m) => { const rr = r * (1 - 0.08 * (z / h)); pm(g, BOX, m, Math.cos(a) * rr, Math.sin(a) * rr, z, depth, w, tall).rotation.z = a; };
      at(face, 1.7, 2.4, 3.4, 0.7, mat("#6b4428", 0.85));
      for (const [k, a] of [[0.3, 0.5], [0.55, -0.8], [0.8, 2.4], [0.62, 3.6]]) at(face + a, h * k, 0.9, 1.7, 0.5, dark);
    } else if (p.kind === "windmill") {
      const { r, h } = p, rt = r * 0.72, wall = mat("#f1e6cf", 0.9), red = mat("#d8402f", 0.6), stone = mat("#a99c86", 0.95);
      const dark = mat("#2b2522", 0.9), wood = mat("#7a5232", 0.85), sail = mat("#fbf7ee", 0.7, { side: THREE.DoubleSide });
      const radAt = (z) => lerp(r, rt, clamp01((z - 1.4) / (h - 1.4)));
      pm(g, ucyl(1, 8), stone, 0, 0, 0, r * 1.08, r * 1.08, 1.4);                     // plinth
      pm(g, ucyl(rt / r, 8), wall, 0, 0, 1.4, r, r, h - 1.4);                         // the tapering body
      for (const k of [0.34, 0.64]) { const rk = radAt(h * k) * 1.04; pm(g, ucyl(1, 8), red, 0, 0, h * k, rk, rk, 0.5); }
      pm(g, ucyl(1, 8), red, 0, 0, h - 0.4, rt * 1.12, rt * 1.12, 0.6);
      pm(g, ucone(8), red, 0, 0, h + 0.2, rt * 1.2, rt * 1.2, 4.4);                   // cap
      for (const s of [1, -1]) { // a door at the front and the back: a ball can roll right through
        pm(g, BOX, dark, s * r * 1.03, 0, 1.6, 0.5, 2.5, 3.2);
        pm(g, BOX, red, s * r * 1.07, 0, 3.35, 0.4, 3.1, 0.45);
      }
      for (const z of [h * 0.48, h * 0.78]) { pm(g, BOX, dark, radAt(z) * 0.98, 0, z, 0.5, 1.0, 1.4); pm(g, BOX, wall, radAt(z) * 1.0, 0, z, 0.3, 1.25, 0.18); }
      const hubX = rt + 1.3, hub = new THREE.Group();
      hub.position.set(hubX, 0, h - 1.5); g.add(hub);
      pm(g, BOX, wood, (rt + hubX) / 2, 0, h - 1.5, hubX - rt + 0.6, 0.55, 0.55);      // axle
      pm(hub, SPHERE, red, 0.2, 0, 0, 0.8);
      const spin = new THREE.Group(), w = H.blades.find((b) => dist(b.x, b.y, p.x + p.ux * hubX, p.y + p.uy * hubX) < 0.5);
      hub.add(spin);
      for (let i = 0; i < 4; i++) { // four sails: a wooden arm, a cloth hanging to one side, and cross bars
        const arm = new THREE.Group();
        arm.rotation.x = (i * Math.PI) / 2; spin.add(arm);
        pm(arm, BOX, wood, 0.15, 4.75, 0, 0.3, 9.5, 0.45);
        pm(arm, BOX, sail, 0.22, 5.7, 1.05, 0.08, 7.0, 1.9);
        for (const y of [2.3, 4.6, 6.9, 9.1]) pm(arm, BOX, red, 0.3, y, 1.05, 0.1, 0.22, 2.1);
        pm(arm, BOX, red, 0.3, 5.7, 2.0, 0.1, 7.0, 0.2);
      }
      if (w) H.anims.push(() => { spin.rotation.x = bladeAngle(w); });
    } else if (p.kind === "castle") {
      const { W, D, T, G, wallH, gateH, tr } = p, seg = (W / 2 - G / 2) / 2;
      const stone = mat("#d8cdb6", 0.95), base = mat("#b6a88f", 0.95), dark = mat("#2b2522", 0.9), banner = mat("#c8322a", 0.8), gold = mat("#ffd23f", 0.6);
      for (const a of [-D / 2, D / 2]) {
        for (const s of [-1, 1]) pm(g, BOX, stone, a, s * (G / 2 + seg), wallH / 2, T, seg * 2, wallH);
        pm(g, BOX, stone, a, 0, (gateH + wallH) / 2, T, G, wallH - gateH);              // over the gate
        for (let k = -3; k <= 3; k++) pm(g, BOX, dark, a, (k * G) / 7.5, gateH - 0.55, 0.25, 0.2, 1.1); // the raised portcullis
        for (const s of [-1, 1]) pm(g, BOX, base, a, s * (G / 2 + 0.5), gateH / 2, T + 0.3, 1.0, gateH); // gate posts
      }
      for (const s of [-1, 1]) pm(g, BOX, stone, 0, (s * W) / 2, wallH / 2, D, T, wallH);
      // battlements along the top of every wall, as one batch
      const spots = [];
      for (const a of [-D / 2, D / 2]) for (let c = -W / 2 + tr + 1; c <= W / 2 - tr - 1; c += 2.2) spots.push([a, c, T * 0.9, 1.1]);
      for (const c of [-W / 2, W / 2]) for (let a = -D / 2 + tr + 1; a <= D / 2 - tr - 1; a += 2.2) spots.push([a, c, 1.1, T * 0.9]);
      const merlons = new THREE.InstancedMesh(BOX, stone, spots.length);
      spots.forEach(([a, c, sx, sy], i) => merlons.setMatrixAt(i, new THREE.Matrix4().compose(new THREE.Vector3(a, c, wallH + 0.55), Q_ID, new THREE.Vector3(sx, sy, 1.1))));
      merlons.castShadow = merlons.receiveShadow = true; g.add(merlons);
      let i = 0;
      for (const a of [-D / 2, D / 2]) for (const c of [-W / 2, W / 2]) { // round towers at the corners, with pointed roofs
        pm(g, ucyl(0.94, 10), stone, a, c, 0, tr, tr, wallH + 4.5);
        pm(g, ucyl(1, 10), base, a, c, wallH + 3.9, tr * 1.08, tr * 1.08, 0.6);
        pm(g, ucone(10), mat(PIECE_COLORS.roofs[i % 2], 0.7), a, c, wallH + 4.5, tr * 1.3, tr * 1.3, tr * 2.6);
        if (i % 3 === 0) flag(g, mat, a, c, wallH + 4.5 + tr * 2.6, i);
        i++;
      }
      for (const s of [-1, 1]) for (const a of [-D / 2, D / 2]) { // banners either side of each gate
        const o = a < 0 ? -1 : 1;
        pm(g, BOX, banner, a + o * (T / 2 + 0.08), s * (G / 2 + 2.6), wallH - 2.1, 0.12, 1.7, 3.2);
        pm(g, BOX, gold, a + o * (T / 2 + 0.12), s * (G / 2 + 2.6), wallH - 1.4, 0.1, 0.6, 0.6);
      }
    } else if (p.kind === "tunnel") {
      const { W, D, Cw, Hh, roof } = p, side = W / 2 - Cw / 2;
      const grass = mat("#5aa848", 0.95), stone = mat("#b8ad98", 0.95), dark = mat("#1f1c1a", 1), moss = mat("#3f8a35", 0.95);
      for (const s of [-1, 1]) { // the hill either side of the tunnel
        const hill = new RoundedBoxGeometry(D, side, Hh + 2, 4, Math.min(3.6, side / 2.2));
        trash.push(hill);
        pm(g, hill, grass, 0, s * (Cw / 2 + side / 2), Hh / 2 - 1);
      }
      const top = new RoundedBoxGeometry(D, Cw + 3, Hh - roof + 1, 3, 0.9);
      trash.push(top);
      pm(g, top, grass, 0, 0, (roof + Hh) / 2 - 0.5);                                   // over the tunnel
      for (const s of [-1, 1]) pm(g, BOX, dark, 0, s * (Cw / 2 - 0.15), roof / 2, D - 0.3, 0.3, roof); // dark inside
      pm(g, BOX, dark, 0, 0, roof - 0.15, D - 0.3, Cw, 0.3);
      for (const a of [-D / 2, D / 2]) { // a stone mouth at each end
        for (const s of [-1, 1]) pm(g, BOX, stone, a, s * (Cw / 2 + 0.6), roof / 2, 1.5, 1.4, roof);
        pm(g, BOX, stone, a, 0, roof + 0.6, 1.5, Cw + 2.6, 1.4);
        pm(g, BOX, mat("#cfc6b2", 0.95), a, 0, roof + 0.9, 1.7, 1.3, 2.0);
      }
      const rr = mulberry32(hashStr("tunnel:" + H.seed));
      for (let k = 0; k < 7; k++) { // bushes on the hilltop
        const s = rr() < 0.5 ? -1 : 1, x = (rr() - 0.5) * (D - 5), y = s * (Cw / 2 + 2 + rr() * (side - 4)), z = Hh - 0.4, k2 = 1.4 + rr() * 1.4;
        pm(g, LEAF, moss, x, y, z, k2, k2, k2 * 0.7);
      }
    }
    add(g);
  }
  for (const L of H.loops) buildLoop(H, L, add, trash, kit);
  for (const p of H.boosts) { // Hot Wheels style booster: a pad with arrows, between two spinning tyres
    const g = new THREE.Group(), z0 = p.z0;
    g.position.set(p.x, p.y, z0); g.rotation.z = Math.atan2(p.uy, p.ux);
    const padGeo = new RoundedBoxGeometry(p.hl * 2, p.hw * 2, 0.3, 1, 0.12), padMat = std("#2b2f36", 0.6), housing = std("#e8352b", 0.5);
    trash.push(padGeo, padMat, housing);
    pm(g, padGeo, padMat, 0, 0, 0.1).castShadow = false;
    const arrows = [];
    for (let k = 0; k < 3; k++) { // three chevrons that light up in turn
      const m = basic("#ffd21f"); trash.push(m); arrows.push(m);
      for (const s of [-1, 1]) { const bar = pm(g, BOX, m, -1.9 + k * 1.9 - 0.35, s * 0.62, 0.3, 0.4, 1.5, 0.08); bar.rotation.z = s * 0.75; bar.castShadow = false; }
    }
    const tyres = [-1, 1].map((s) => {
      const w = makeWheel(g, 0, s * (p.hw + 1.25), 0.4, 1.05, "#ffd21f");
      w.holder.rotation.x = Math.PI / 2;
      pm(g, BOX, housing, 0, s * (p.hw + 2.6), 0.75, 2.6, 0.7, 1.5);                     // the housing behind each tyre
      return w;
    });
    H.anims.push((t) => {
      arrows.forEach((m, k) => m.color.set(Math.floor(t * 6) % 3 === k ? "#fff6b0" : "#e0a400"));
      tyres.forEach((w, k) => { w.spin.rotation.y = t * 18 * (k ? -1 : 1); });
    });
    add(g);
  }
}
// The loop's orange track, swept along its length with a U-shaped cross section, on blue legs.
function buildLoop(H, L, add, trash, kit) {
  const { mat } = kit(L.x, L.y, L.rho + 4), total = loopLen(L), n = Math.ceil(total / 0.5), W = 2.4, rail = 0.75, T = 0.3;
  const prof = [[-W - 0.3, rail], [-W, rail], [-W, 0], [-0.25, 0], [0.25, 0], [W, 0], [W, rail], [W + 0.3, rail], [W + 0.3, -T], [-W - 0.3, -T]];
  const C = { rail: new THREE.Color("#d9500b"), side: new THREE.Color("#ff7a1f"), deck: new THREE.Color("#ff6a13"), mid: new THREE.Color("#ffe14d"), under: new THREE.Color("#b84308") };
  const edge = ["rail", "side", "deck", "mid", "deck", "side", "rail", "under", "under", "under"];
  const ring = (u) => {
    const q = loopAt(L, u), ca = Math.cos(q.ang), sa = Math.sin(q.ang);
    const cx = L.x + L.ux * q.a + L.sx * q.s, cy = L.y + L.uy * q.a + L.sy * q.s, cz = L.z0 + LOOP_DECK + q.z;
    return prof.map(([c, nn]) => [cx + L.sx * c - L.ux * sa * nn, cy + L.sy * c - L.uy * sa * nn, cz + ca * nn]);
  };
  const pos = [], col = [];
  let prev = ring(0);
  for (let i = 1; i <= n; i++) {
    const next = ring((i / n) * total);
    for (let k = 0; k < prof.length; k++) {
      const k2 = (k + 1) % prof.length, a = prev[k], b = prev[k2], c = next[k2], d = next[k];
      pos.push(...a, ...b, ...c, ...a, ...c, ...d);
      const cc = edge[k] === "mid" && i % 6 >= 3 ? C.deck : C[edge[k]]; // a dashed yellow line down the middle
      for (let v = 0; v < 6; v++) col.push(cc.r, cc.g, cc.b);
    }
    prev = next;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  geo.computeVertexNormals(); trash.push(geo);
  const track = new THREE.Mesh(geo, mat("#ffffff", 0.45, { vertexColors: true, side: THREE.DoubleSide }));
  track.castShadow = track.receiveShadow = true; add(track);
  const blue = mat("#2f6cff", 0.5), g = new THREE.Group();
  g.position.set(L.x, L.y, 0); g.rotation.z = Math.atan2(L.uy, L.ux);
  const left = L.sx * -L.uy + L.sy * L.ux; // 1 when the loop shifts to the track's left, -1 to its right
  const leg = (a, s, top) => { const z = heightAt(H, L.x + L.ux * a + L.sx * s, L.y + L.uy * a + L.sy * s) - 2; pm(g, ucyl(1, 8), blue, a, s * left, z, 0.35, 0.35, top - z); };
  // legs under the ends of the track and up the sides of the loop
  for (const [a, s] of [[-2, 0], [2, L.sig], [-L.E + 2, 0], [L.E - 2, L.sig]]) leg(a, s, L.z0 + LOOP_DECK - T);
  if (L.fix) for (const [a, s] of [[-7, 0], [7, L.sig]]) leg(a, s, L.z0 + LOOP_DECK - T); // the new loop stands on legs under its track only
  else {
    leg(L.rho + T + 0.4, L.sig / 4, L.z0 + LOOP_DECK + L.rho);
    leg(-L.rho - T - 0.4, (3 * L.sig) / 4, L.z0 + LOOP_DECK + L.rho);
  }
  add(g);
}
function showTree(o, shown) {
  if (o.shown === shown) return;
  o.shown = shown;
  for (const [name, i, m] of o.parts) { H.batches[name].setMatrixAt(i, shown ? m : ZERO); H.batches[name].instanceMatrix.needsUpdate = true; }
}

// Rain: streaks that fall around the camera.
const RAIN_N = HI ? 900 : 420;
const rain = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: "#d6e6f5", transparent: true, opacity: 0.5, fog: false, depthWrite: false }));
rain.geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(RAIN_N * 6), 3));
rain.frustumCulled = false; rain.visible = false;
const drops = Array.from({ length: RAIN_N }, () => ({ x: (Math.random() - 0.5) * 70, y: (Math.random() - 0.5) * 70, z: Math.random() * 40 }));
scene.add(rain);
function stepRain(dt, wind) {
  if (!rain.visible) return;
  const p = rain.geometry.attributes.position.array, wx = Math.cos(wind.angle) * wind.mph * 0.5, wy = Math.sin(wind.angle) * wind.mph * 0.5;
  drops.forEach((d, i) => {
    d.z -= 60 * dt; d.x += wx * dt; d.y += wy * dt;
    if (d.z < -6) { d.z += 40; d.x = (Math.random() - 0.5) * 70; d.y = (Math.random() - 0.5) * 70; }
    const x = cam.pos.x + d.x, y = cam.pos.y + d.y, z = cam.pos.z - 14 + d.z, k = i * 6;
    p[k] = x; p[k + 1] = y; p[k + 2] = z; p[k + 3] = x + wx * 0.03; p[k + 4] = y + wy * 0.03; p[k + 5] = z + 1.8;
  });
  rain.geometry.attributes.position.needsUpdate = true;
}
// Set the light, sky and haze for the day's weather.
function applyWeather(w) {
  skyU.skyTint.value.set(...w.tint); skyU.skySat.value = w.sat; skyU.skyHaze.value = w.haze;
  SKY.horizon.set(w.fog[0]).multiplyScalar(w.fog[1]);
  scene.fog.color.copy(SKY.horizon); scene.fog.near = w.fog[2]; scene.fog.far = w.fog[3];
  sun.color.set(w.sun[0]); sun.intensity = w.sun[1]; skyLight.intensity = w.sky;
  rain.visible = !!w.rain;
}

// Moving things.
const ballShadow = new THREE.Mesh(CIRCLE, new THREE.MeshBasicMaterial({ color: "#000000", transparent: true, opacity: 0.3, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
ballShadow.scale.setScalar(0.7);
const ballMesh = new THREE.Mesh(SPHERE, new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.35, emissive: "#555555" }));
ballMesh.scale.setScalar(0.6); ballMesh.castShadow = true;
const TRAIL_N = 26;
const trail = new THREE.Line(new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(new Float32Array(TRAIL_N * 3), 3)),
  new THREE.LineBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0.55 }));
trail.frustumCulled = false; trail.visible = false;
const beacon = solid(CYL, basic("#ffe14d", 0.4), 0.6, 40); beacon.castShadow = false;
// ── People and vehicles: low-poly figures with joints, so they can swing, sit, steer and wave. ──
const flat = (c, rough = 0.8) => new THREE.MeshStandardMaterial({ color: c, roughness: rough, metalness: 0, flatShading: true });
const part = (geo, mat, parent, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; parent.add(m); return m; };
const joint = (parent, x = 0, y = 0, z = 0) => { const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g); return g; };
const rbox = (parent, mat, x, y, z, sx, sy, sz, rad = 0.12) => part(new RoundedBoxGeometry(sx, sy, sz, 1, Math.min(rad, sx / 2.1, sy / 2.1, sz / 2.1)), mat, parent, x, y, z);
const limbGeo = (rad, len) => new THREE.CapsuleGeometry(rad, len, 2, 7).rotateX(Math.PI / 2).translate(0, 0, -len / 2); // hangs down from its joint
const ball3 = (rad, detail = 1) => new THREE.IcosahedronGeometry(rad, detail);
const tube = (r1, r2, len, sides = 8) => new THREE.CylinderGeometry(r1, r2, len, sides).rotateX(Math.PI / 2); // stands along z
const DOME = new THREE.SphereGeometry(1, 9, 4, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2);
const dark = flat("#1b1b1f", 0.6), chrome = new THREE.MeshStandardMaterial({ color: "#d5d9de", roughness: 0.3, metalness: 0.1, flatShading: true });

// A person facing +x with feet at height 0. Returns the joints that the animation turns.
function makePerson(o) {
  const root = new THREE.Group(), J = { root };
  const shirt = flat(o.shirt), trim = flat(o.trim || "#ffffff"), pants = flat(o.pants), skin = flat(o.skin || "#f2c49c", 0.65), hat = flat(o.hat, 0.7), shoe = flat(o.shoes || "#ffffff", 0.5), ink = flat("#2a2320");
  const body = J.body = joint(root, 0, 0, 1.72); // the hips: everything hangs off this
  part(ball3(0.42), pants, body).scale.set(0.85, 1.05, 0.72);
  part(tube(0.4, 0.4, 0.13, 9), flat(o.belt || "#3a2a1c"), body, 0, 0, 0.2).scale.set(0.82, 1, 1);
  J.legs = [-1, 1].map((s) => {
    const hip = joint(body, 0, s * 0.24, -0.05); part(limbGeo(0.2, 0.62), pants, hip);
    const knee = joint(hip, 0, 0, -0.78); part(limbGeo(0.16, 0.6), pants, knee);
    part(tube(0.19, 0.17, 0.16, 7), trim, knee, 0, 0, -0.62);                  // sock
    part(ball3(0.2), shoe, knee, 0.14, 0, -0.8).scale.set(1.9, 1.05, 0.8);
    part(ball3(0.2), ink, knee, 0.14, 0, -0.9).scale.set(1.95, 1.08, 0.3);      // sole
    return { hip, knee };
  });
  const torso = J.torso = joint(body, 0, 0, 0.12); torso.rotation.order = "YZX";
  part(new THREE.CapsuleGeometry(0.42, 0.6, 2, 8).rotateX(Math.PI / 2), shirt, torso, 0, 0, 0.62).scale.set(0.8, 1.06, 1);
  part(tube(0.345, 0.35, 0.12, 9), trim, torso, 0, 0, 0.72).scale.set(0.82, 1.08, 1); // chest stripe
  part(tube(0.19, 0.25, 0.16, 8), trim, torso, 0, 0, 1.3);                    // collar
  const head = J.head = joint(torso, 0, 0, 1.36);
  part(tube(0.15, 0.17, 0.2, 7), skin, head, 0, 0, 0.04);
  part(ball3(0.5), skin, head, 0, 0, 0.52);
  part(ball3(0.5), flat(o.hair || "#5b3b22", 0.9), head, -0.09, 0, 0.56).scale.set(1, 1.03, 0.98);
  for (const s of [-1, 1]) {
    part(ball3(0.07, 0), ink, head, 0.45, s * 0.18, 0.56);                    // eyes
    part(ball3(0.11, 0), skin, head, 0.02, s * 0.5, 0.5);                     // ears
  }
  part(ball3(0.08, 0), skin, head, 0.5, 0, 0.44);                             // nose
  if (o.straw) { // wide straw hat
    part(tube(0.95, 0.95, 0.06, 12), hat, head, 0, 0, 0.82);
    part(DOME, hat, head, 0, 0, 0.82).scale.set(0.5, 0.5, 0.42);
    part(tube(0.51, 0.51, 0.1, 12), flat(o.band || "#c8321e"), head, 0, 0, 0.88);
  } else { // golf cap with a brim
    part(DOME, hat, head, 0, 0, 0.66).scale.set(0.54, 0.54, 0.44);
    part(tube(0.4, 0.4, 0.06, 10), hat, head, 0.42, 0, 0.68).scale.set(1.15, 0.95, 1);
    part(ball3(0.07, 0), trim, head, 0, 0, 1.1);
  }
  // Both arms hang from one rig at the shoulders, so a two-handed swing is a single turn.
  const rig = J.rig = joint(torso, 0, 0, 1.12);
  J.arms = [-1, 1].map((s) => {
    const sh = joint(rig, 0, s * 0.5, 0); part(limbGeo(0.15, 0.42), shirt, sh);
    part(tube(0.16, 0.16, 0.08, 7), trim, sh, 0, 0, -0.5);                    // sleeve cuff
    const el = joint(sh, 0, 0, -0.6); part(limbGeo(0.12, 0.5), skin, el);
    part(ball3(0.16, 0), s > 0 && o.glove ? trim : skin, el, 0, 0, -0.62);
    return { sh, el };
  });
  if (o.club) {
    for (const [i, a] of J.arms.entries()) a.sh.rotation.x = (i ? -1 : 1) * 0.42; // hands meet on the grip
    const club = J.club = joint(rig, 0, 0, -1.08); club.rotation.y = -0.12;
    part(tube(0.05, 0.05, 0.5, 6), ink, club, 0, 0, 0.05);                    // grip
    part(tube(0.03, 0.03, 2.1, 5), chrome, club, 0, 0, -1.05);
    J.wood = part(ball3(0.2), flat("#22262e", 0.4), club, 0.12, 0, -2.08); J.wood.scale.set(1.25, 0.8, 0.7);
    J.putter = rbox(club, chrome, 0.1, 0, -2.1, 0.16, 0.5, 0.14, 0.04);
  }
  return J;
}
// Sit a person down: seat height is where its root is placed.
function sit(J, reach = 1.0) {
  J.body.position.z = 0.3;
  for (const l of J.legs) { l.hip.rotation.y = -1.42; l.knee.rotation.y = 1.3; }
  J.torso.rotation.y = 0.04;
  J.rig.rotation.y = -reach;
  for (const [i, a] of J.arms.entries()) { a.sh.rotation.x = (i ? -1 : 1) * 0.16; a.el.rotation.y = -0.35; }
}
// A wheel that can spin: a chunky tyre, a hub and spokes.
function makeWheel(parent, x, y, z, rad, hubCol = "#f4f4f4") {
  const holder = joint(parent, x, y, z), spin = joint(holder);
  part(new THREE.CylinderGeometry(rad, rad, rad * 0.62, 12), dark, spin);
  part(new THREE.CylinderGeometry(rad * 0.55, rad * 0.55, rad * 0.68, 8), flat(hubCol, 0.4), spin);
  for (const a of [0, Math.PI / 2]) { const sp = part(BOX, dark, spin); sp.scale.set(rad * 1.02, rad * 0.7, rad * 0.16); sp.rotation.y = a; }
  return { holder, spin, rad };
}
function steeringWheel(parent, x, y, z) {
  const col = part(tube(0.05, 0.05, 1.1, 5), dark, parent, x + 0.42, y, z - 0.36); col.rotation.y = 0.85;
  const g = joint(parent, x, y, z); g.rotation.y = -0.6;
  part(new THREE.TorusGeometry(0.33, 0.06, 5, 10), dark, g).rotation.y = Math.PI / 2;
  return g;
}

const golfer = makePerson({ shirt: "#2f7bff", trim: "#ffffff", pants: "#f4ead2", hat: "#e5352b", glove: true, club: true });
const golferMesh = golfer.root; golferMesh.scale.setScalar(1.0);

// The golf cart. The shell rides on springs above the wheels; body is built facing +x.
const cartMesh = new THREE.Group(), cartBody = new THREE.Group(), cartShell = new THREE.Group();
cartMesh.add(cartBody); cartBody.add(cartShell);
const cartWheels = [], driver = makePerson({ shirt: "#2f7bff", trim: "#ffffff", pants: "#f4ead2", hat: "#e5352b", glove: true });
let cartSteer = null, pennant = null;
const cartBags = [];
{
  const white = flat("#fbf7ee", 0.35), teal = flat("#12b3a6", 0.45), tan = flat("#e9a15c", 0.8), glass = new THREE.MeshStandardMaterial({ color: "#bfe9ff", transparent: true, opacity: 0.35, roughness: 0.1 });
  const s = cartShell;
  rbox(s, dark, 0, 0, 0.78, 4.7, 2.3, 0.3, 0.1);                 // chassis
  rbox(s, white, -0.15, 0, 1.2, 4.5, 2.55, 0.6, 0.22);           // tub
  rbox(s, teal, -0.15, 0, 0.98, 4.56, 2.61, 0.16, 0.06);         // colour band
  rbox(s, teal, 1.75, 0, 1.62, 1.3, 2.35, 0.75, 0.3);            // front cowl
  rbox(s, white, 1.78, 0, 1.98, 0.9, 1.5, 0.12, 0.05);           // cowl badge
  rbox(s, dark, 2.42, 0, 0.82, 0.22, 2.5, 0.26, 0.1);            // bumpers
  rbox(s, dark, -2.42, 0, 0.82, 0.22, 2.5, 0.26, 0.1);
  for (const y of [-0.78, 0.78]) { part(ball3(0.24), basic("#fff3a0"), s, 2.36, y, 1.6).scale.set(0.5, 1, 1); part(ball3(0.13, 0), basic("#ff4a3a"), s, -2.4, y * 1.3, 1.25); }
  rbox(s, white, -0.75, 0, 1.6, 1.35, 2.3, 0.36, 0.12);          // seat base
  rbox(s, tan, -0.72, 0, 1.87, 1.25, 2.2, 0.22, 0.1);            // cushion
  rbox(s, tan, -1.3, 0, 2.5, 0.3, 2.2, 1.1, 0.13).rotation.y = -0.12; // backrest
  for (const y of [-1.2, 1.2]) rbox(s, dark, -0.9, y, 2.25, 1.0, 0.08, 0.08, 0.03); // arm rails
  rbox(s, white, -2.0, 0, 1.6, 0.95, 2.4, 0.5, 0.15);            // bag deck
  for (const [y, col, lean] of [[0.55, "#e5352b", 0.1], [-0.55, "#ffb81f", -0.06]]) { // two golf bags with clubs
    const bag = joint(s, -2.0, y, 1.8); bag.rotation.y = -0.16; bag.rotation.x = lean; cartBags.push(bag);
    part(tube(0.4, 0.34, 1.9, 8), flat(col), bag, 0, 0, 0.95);
    part(tube(0.42, 0.42, 0.16, 8), white, bag, 0, 0, 1.5); part(tube(0.38, 0.38, 0.14, 8), white, bag, 0, 0, 0.5);
    rbox(bag, flat(col), 0.36, 0, 0.9, 0.2, 0.4, 0.7, 0.08);     // pocket
    for (const [cx, cy, h] of [[0.14, 0.1, 2.5], [-0.12, 0.14, 2.7], [0, -0.16, 2.35]]) {
      part(tube(0.03, 0.03, h - 1.6, 5), chrome, bag, cx, cy, 1.6 + (h - 1.6) / 2);
      part(ball3(0.14, 0), h > 2.6 ? flat("#22262e") : chrome, bag, cx + 0.08, cy, h).scale.set(1.3, 0.8, 0.8);
    }
  }
  for (const [x, y, lean] of [[1.25, 1.18, 0.16], [1.25, -1.18, 0.16], [-1.75, 1.18, 0], [-1.75, -1.18, 0]]) {
    const post = part(tube(0.06, 0.06, 3.0, 6), chrome, s, x - lean * 1.2, y, 3.0); post.rotation.y = -lean;
  }
  rbox(s, teal, -0.3, 0, 4.58, 4.0, 2.85, 0.2, 0.09);            // roof
  for (const y of [-0.95, 0, 0.95]) rbox(s, white, -0.3, y, 4.6, 4.04, 0.45, 0.2, 0.09); // roof stripes
  rbox(s, white, -0.3, 0, 4.44, 3.8, 2.6, 0.12, 0.05);
  const shield = part(new THREE.BoxGeometry(0.06, 2.25, 2.3), glass, s, 1.05, 0, 3.25); shield.rotation.y = -0.16; shield.castShadow = false;
  cartSteer = steeringWheel(s, 0.36, 0.5, 2.62);
  const pole = part(tube(0.025, 0.025, 2.2, 5), chrome, s, -2.2, -1.2, 5.6);
  pennant = joint(s, -2.2, -1.2, 6.5);
  const tri = new THREE.Mesh(new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute([0, 0, 0.3, 0, 0, -0.3, -1.1, 0, 0], 3)), new THREE.MeshBasicMaterial({ color: "#ff8a1f", side: THREE.DoubleSide }));
  pennant.add(tri);
  for (const [x, y] of [[1.55, 1.3], [1.55, -1.3], [-1.55, 1.3], [-1.55, -1.3]]) {
    cartWheels.push(makeWheel(cartBody, x, y, 0.62, 0.62));
    rbox(s, teal, x, y * 0.98, 1.36, 1.5, 0.5, 0.14, 0.06);       // fender
  }
  sit(driver, 1.0); driver.root.scale.setScalar(0.8); driver.root.position.set(-0.6, 0.5, 1.98); s.add(driver.root);
}

// The greenkeeper's ride-on mower, which drives back and forth across the fairway.
const mowerMesh = new THREE.Group(), mowerShell = new THREE.Group(), mowerWheels = [];
mowerMesh.add(mowerShell);
const keeper = makePerson({ shirt: "#ff9a2e", trim: "#fff3c4", pants: "#2f8f4a", hat: "#f1cf6b", straw: true, hair: "#3a2a1c", shoes: "#6b4a2c" });
const mowerLamp = basic("#ff9d1c");
{
  const red = flat("#e0352b", 0.4), yellow = flat("#ffcf2e", 0.5), s = mowerShell;
  rbox(s, red, -0.15, 0, 0.98, 3.1, 1.6, 0.6, 0.2);              // body
  rbox(s, red, 1.0, 0, 1.55, 1.5, 1.45, 0.75, 0.28);             // engine hood
  rbox(s, yellow, 1.0, 0, 1.95, 1.2, 0.3, 0.06, 0.02);           // hood stripe
  rbox(s, dark, 1.78, 0, 1.5, 0.1, 1.1, 0.5, 0.04);              // grille
  for (const y of [-0.5, 0.5]) part(ball3(0.14, 0), basic("#fff3a0"), s, 1.8, y, 1.78);
  rbox(s, yellow, 2.05, 0, 0.5, 1.3, 2.9, 0.34, 0.12);           // cutting deck
  rbox(s, dark, 2.05, 0, 0.36, 1.36, 2.96, 0.12, 0.04);
  rbox(s, yellow, 2.05, -1.65, 0.55, 0.7, 0.5, 0.3, 0.08).rotation.x = 0.4; // chute where the cuttings fly out
  part(tube(0.07, 0.07, 1.0, 6), chrome, s, 1.15, 0.5, 2.3); part(tube(0.1, 0.1, 0.3, 6), dark, s, 1.15, 0.5, 2.85); // exhaust
  rbox(s, dark, -0.95, 0, 1.62, 0.95, 1.15, 0.36, 0.14);         // seat
  rbox(s, dark, -1.42, 0, 2.3, 0.24, 1.15, 1.1, 0.1).rotation.y = -0.1;
  for (const y of [-1.02, 1.02]) rbox(s, red, -1.0, y, 1.6, 1.7, 0.55, 0.14, 0.06); // rear fenders
  part(tube(0.04, 0.04, 1.4, 5), dark, s, -1.6, 0.5, 3.3);
  part(ball3(0.17, 0), mowerLamp, s, -1.6, 0.5, 4.05);            // flashing lamp
  steeringWheel(s, -0.1, 0, 2.5);
  for (const [x, y, rad] of [[1.0, 0.95, 0.48], [1.0, -0.95, 0.48], [-1.0, 1.02, 0.74], [-1.0, -1.02, 0.74]]) mowerWheels.push(makeWheel(mowerMesh, x, y, rad, rad, "#ffcf2e"));
  sit(keeper, 1.0); keeper.root.scale.setScalar(0.78); keeper.root.position.set(-0.95, 0, 1.8); s.add(keeper.root);
}
// Bring the people and vehicles to life each frame.
const anim = { arm: 0, from: -2, steer: 0, lastA: 0, lastV: 0, acc: 0, mx: 0, my: 0, puff: 0 };
function animate(dt, now) {
  const clampN = (v, a, b) => Math.max(a, Math.min(b, v)), ease = (cur, to, rate) => cur + (to - cur) * Math.min(1, dt * rate);
  // Golfer: address the ball, wind up with the drag, swing through and hold the finish.
  const J = golfer, putting = onGreen(), finish = putting ? 0.7 : 2.75;
  if (G.swing === 0) anim.from = anim.arm;
  G.swing = Math.min(1, G.swing + dt * (putting ? 2.4 : 3.4));
  let A;
  if (G.mode === "done") A = 0;
  else if (G.swing < 1) A = lerp(anim.from, finish, 1 - Math.pow(1 - G.swing, 2.4));
  else if (G.mode === "flight") A = ease(anim.arm, finish * 0.9, 3);
  else A = ease(anim.arm, G.mode === "aim" && G.aim ? (putting ? -0.12 - G.aim.p * 0.6 : -0.5 - G.aim.p * 2.1) : Math.sin(now * 2.3) * 0.06, 14);
  anim.arm = A;
  const cheer = G.mode === "done", breathe = Math.sin(now * 2.1) * 0.02, through = Math.max(0, A);
  J.wood.visible = !putting; J.putter.visible = putting;
  J.body.position.z = 1.66 + breathe + (cheer ? Math.abs(Math.sin(now * 7)) * 0.9 : 0);
  J.body.rotation.z = clampN(A * 0.14, -0.3, 0.45);
  J.torso.rotation.set(0, cheer ? 0 : putting ? 0.42 : 0.3, clampN(A * 0.3, -0.75, 0.9));
  J.rig.rotation.set(cheer ? Math.sin(now * 14) * 0.25 : A, cheer ? -2.7 : -0.2, 0);
  J.head.rotation.set(0, through > 1.2 || cheer ? -0.25 : 0.1, through > 1.2 ? ease(J.head.rotation.z, 1.0, 8) : clampN(-A * 0.3, -0.5, 0.6));
  J.legs.forEach((l, i) => { // knees flex; the back foot comes up on its toe in the finish
    const back = i === 0 ? through * 0.22 : 0;
    l.hip.rotation.y = cheer ? 0 : -0.28 - back * 0.4; l.knee.rotation.y = cheer ? 0 : 0.46 + back;
  });

  // Cart: springs, leaning into turns, spinning wheels, a driver who steers and bounces.
  const c = G.cart, speed = Math.abs(c.v) / TUNE.cartSpeed;
  let da = c.a - anim.lastA; da = Math.atan2(Math.sin(da), Math.cos(da));
  anim.steer = ease(anim.steer, dt > 0 ? clampN(da / dt / TUNE.cartTurn, -1, 1) : 0, 8);
  anim.acc = ease(anim.acc, dt > 0 ? clampN((c.v - anim.lastV) / dt / 60, -1, 1) : 0, 6);
  anim.lastA = c.a; anim.lastV = c.v;
  const rough = terrainAt(H, c.x, c.y) === "rough" ? 2 : 1, bump = (Math.sin(now * 13) * 0.03 + Math.sin(now * 21.7) * 0.02) * speed * rough;
  cartShell.position.z = bump + Math.sin(now * 2) * 0.008;
  cartShell.rotation.set(-anim.steer * speed * 0.09, -anim.acc * 0.07 + Math.sin(now * 17) * 0.006 * speed * rough, 0);
  cartWheels.forEach((w, i) => { w.spin.rotation.y += (c.v * dt) / w.rad; if (i < 2) w.holder.rotation.z = anim.steer * 0.5; });
  cartSteer.rotation.x = -anim.steer * 1.6;
  cartBags.forEach((bag, i) => { bag.rotation.x = (i ? -0.06 : 0.1) + Math.sin(now * 15 + i * 2) * 0.05 * speed * rough + anim.steer * speed * 0.1; });
  pennant.rotation.z = Math.sin(now * 9) * 0.35 + anim.steer * 0.6; pennant.scale.x = 0.85 + Math.sin(now * 13) * 0.15;
  driver.root.visible = G.mode === "drive";
  driver.root.position.z = 1.98 + Math.abs(bump) * 1.5;
  driver.torso.rotation.set(anim.steer * speed * 0.16, 0.04 - anim.acc * 0.1, 0);
  driver.head.rotation.set(0, 0, anim.steer * 0.55);
  driver.rig.rotation.set(-anim.steer * 0.35, -1.0, 0);
  if (speed > 0.55 && !c.loop && Math.random() < dt * 9) burst(c.x - Math.cos(c.a) * 2.4, c.y - Math.sin(c.a) * 2.4, heightAt(H, c.x, c.y), BITS[terrainAt(H, c.x, c.y)] || BITS.rough, 1, 4);

  // Mower: shakes, puffs smoke, throws cuttings, and the greenkeeper waves when you come close.
  const o = H.mower;
  if (o) {
    const moved = Math.hypot(o.x - anim.mx, o.y - anim.my), near = dist(o.x, o.y, cam.fx, cam.fy);
    anim.mx = o.x; anim.my = o.y;
    for (const w of mowerWheels) w.spin.rotation.y += Math.min(moved, 2) / w.rad;
    mowerShell.position.z = Math.sin(now * 46) * 0.018; mowerShell.rotation.x = Math.sin(now * 31) * 0.008;
    mowerLamp.color.set(Math.sin(now * 8) > 0 ? "#ffb21c" : "#7a3a00");
    const wave = near < 40;
    keeper.rig.rotation.set(0, -1.0, 0);
    keeper.arms[1].sh.rotation.set(wave ? -0.9 + Math.sin(now * 10) * 0.35 : -0.16, wave ? -1.5 : 0, 0);
    keeper.arms[1].el.rotation.y = wave ? -0.2 : -0.35;
    const look = Math.atan2(cam.fy - o.y, cam.fx - o.x) - o.a;
    keeper.head.rotation.z = wave ? clampN(Math.atan2(Math.sin(look), Math.cos(look)), -1.3, 1.3) : Math.sin(now * 0.7) * 0.3;
    keeper.root.position.z = 1.8 + Math.abs(Math.sin(now * 23)) * 0.02;
    anim.puff -= dt;
    if (anim.puff < 0 && near < 160) {
      anim.puff = 0.12;
      const ca = Math.cos(o.a), sa = Math.sin(o.a), z = heightAt(H, o.x, o.y);
      burst(o.x + ca * 2 + sa * 1.9, o.y + sa * 2 - ca * 1.9, z + 0.3, ["#6fb84f", "#9bd45c", "#4c9a3c"], 1, 6);
      if (Math.random() < 0.4) burst(o.x + ca * 1.1 - sa * 0.5, o.y + sa * 1.1 + ca * 0.5, z + 2.9, ["#d9d9d9", "#bdbdbd"], 1, 2.5);
    }
  }
}
// Bits that fly up: turf, sand, splashes, confetti.
const bits = [];
for (let i = 0; i < 60; i++) { const m = new THREE.Mesh(SPHERE, basic("#ffffff")); m.visible = false; bits.push({ m, life: 0, vx: 0, vy: 0, vz: 0 }); scene.add(m); }
function burst(x, y, z, colors, n, speed = 9) {
  for (const p of bits) {
    if (n <= 0) break;
    if (p.life > 0) continue;
    const a = Math.random() * 6.3, s = speed * (0.3 + Math.random() * 0.7);
    p.m.position.set(x, y, z + 0.3); p.m.scale.setScalar(0.12 + Math.random() * 0.2); p.m.material.color.set(colors[n % colors.length]);
    p.vx = Math.cos(a) * s * 0.5; p.vy = Math.sin(a) * s * 0.5; p.vz = s; p.life = 0.9 + Math.random() * 0.5; p.m.visible = true; n--;
  }
}
// The aim preview: dots along the ball's path, a landing spot, and where it should stop.
const dotMat = basic("#ffffff", 0.9), dots = [];
for (let i = 0; i < 34; i++) { const d = new THREE.Mesh(SPHERE, dotMat); d.scale.setScalar(0.32); d.visible = false; dots.push(d); scene.add(d); }
const landMark = new THREE.Mesh(SPHERE, basic("#ffe14d")); landMark.scale.set(1.2, 1.2, 0.35);
const endMark = new THREE.Mesh(SPHERE, basic("#ffffff", 0.8)); endMark.scale.set(1.6, 1.6, 0.3);
scene.add(ballShadow, ballMesh, trail, beacon, golferMesh, cartMesh, mowerMesh, landMark, endMark);

// ───────────────────────── Game state ─────────────────────────
let H = null;
const G = {
  mode: "title", // title | aim | flight | drive | done
  date: nyDate(), seed: null, practice: false,
  ball: { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, air: false },
  last: { x: 0, y: 0 }, golfer: { x: 0, y: 0 }, cart: { x: 0, y: 0, a: Math.PI / 2, v: 0 },
  strokes: 0, penalties: 0, start: 0, time: 0, swing: 1,
  aim: null,  // { sx, sy, dx, dy, p } while dragging a swing
  stick: null, // { sx, sy, x, y } while dragging the cart joystick
  keys: {},
};

function loadHole(seed) {
  G.seed = seed;
  H = generateHole(seed);
  buildCourse(H);
  applyWeather(WEATHER[H.weather]);
  Object.assign(G.ball, { x: 0, y: 0, z: heightAt(H, 0, 0), vx: 0, vy: 0, vz: 0, air: false });
  G.last = { x: 0, y: 0 }; G.golfer = { x: 0, y: 0 };
  Object.assign(G.cart, { x: -7, y: -4, a: Math.PI / 2, v: 0, loop: null, lift: 0, boost: 0, pad: null });
  G.strokes = 0; G.penalties = 0; G.aim = null; G.stick = null; G.preview = null;
  H.mower = H.obstacles.find((o) => o.kind === "mower") || null;
  cam.rot = aimAngle(); cam.snap = true;
  $("windMph").textContent = H.wind.mph;
}
function aimAngle() {
  let tx = H.cup.x, ty = H.cup.y;
  if (H.guide && dist(G.ball.x, G.ball.y, tx, ty) > 170) { // far out on a bending hole: face down the fairway, not at the flag
    const p = H.guide.at(H.guide.near(G.ball.x, G.ball.y) + 135);
    tx = p.x; ty = p.y;
  }
  const dx = tx - G.ball.x, dy = ty - G.ball.y;
  return Math.hypot(dx, dy) > 3 ? Math.atan2(dy, dx) - Math.PI / 2 : cam.rot;
}
const onGreen = () => terrainAt(H, G.ball.x, G.ball.y) === "green";

function toast(msg) {
  const t = $("toast"); t.textContent = msg; t.classList.add("on");
  clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove("on"), 1300);
}
function setHint(s) { $("hint").textContent = s; }
function enterAim() {
  G.mode = "aim"; G.aim = null; G.stick = null; G.preview = null;
  G.golfer = { x: G.ball.x, y: G.ball.y };
  setHint(onGreen() ? "Putt: drag back and let go. Watch the slope." : G.start ? "Drag back and let go to swing" : "Drag back and let go to swing. The clock starts when you do.");
}
function enterDrive() {
  G.mode = "drive"; G.stick = null;
  setHint("Hold and drag to drive to your ball");
}

// ───────────────────────── Ball physics ─────────────────────────
function shotPlan(p, b = G.ball) { // how far a swing of power p (0..1) goes on flat ground from this lie
  const lie = terrainAt(H, b.x, b.y), curve = Math.pow(p, 1.3);
  if (lie === "green") return { putt: true, D: TUNE.maxPutt * curve };
  return { putt: false, D: TUNE.maxDrive * (TUNE.lie[lie] ?? 1) * curve };
}
function launch(b, dx, dy, p) {
  const plan = shotPlan(p, b);
  b.z = heightAt(H, b.x, b.y); b.bounces = 0; b.landed = null;
  if (plan.putt) {
    const v = Math.sqrt(2 * TUNE.friction.green * H.wet * plan.D);
    b.vx = dx * v; b.vy = dy * v; b.vz = 0; b.air = false;
  } else {
    // Softer swings fly higher for their length and bite more when they land.
    const T = 0.7 + 1.5 * p, apex = 4 + 22 * p, v = (plan.D * TUNE.carry) / T;
    b.g = (8 * apex) / (T * T);
    b.vx = dx * v; b.vy = dy * v; b.vz = (b.g * T) / 2; b.air = true;
    b.spin = 0.5 + 0.5 * p;
  }
  return plan;
}
// Move a ball forward by dt. Returns "water", "ob", "holed", "stopped" or null while it is still moving.
// The aim preview passes no wind, and it does not know where the windmill's sails will be either: timing them is up to you.
function stepPhysics(b, dt, wind) {
  if (b.air) {
    const px = b.x, py = b.y, pz = b.z;
    if (wind) {
      b.vx += Math.cos(wind.angle) * wind.mph * TUNE.windPush * dt;
      b.vy += Math.sin(wind.angle) * wind.mph * TUNE.windPush * dt;
    }
    b.vz -= b.g * dt;
    b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
    for (const o of H.obstacles) { // branches knock the ball down
      if (o.kind !== "tree") continue;
      const d = dist(b.x, b.y, o.x, o.y);
      if (d > o.r) continue;
      const rel = (b.z - heightAt(H, o.x, o.y)) / o.h;
      if (rel > 0.2 && rel < 1 && d < o.r * 0.85 * (o.pine ? 1 - rel * 0.8 : 1)) {
        b.vx *= 0.15; b.vy *= 0.15; b.vz = Math.min(b.vz, 0); b.hitTree = true;
      }
    }
    if (wind && H.blades.length && bladeHit(b, px, py, pz)) b.swat = true; // the sails turn in front of the body, so they come first
    else if (H.solids.length) { const s = airSolids(b, px, py, pz); if (s) b.bonk = s.piece; }
    const gh = heightAt(H, b.x, b.y);
    if (b.z > gh) return null;
    const lie = terrainAt(H, b.x, b.y);
    if (lie === "water" || lie === "ob") return lie;
    if (!b.landed) b.landed = { x: b.x, y: b.y };
    // Bounce off the slope: lose some speed into the ground, and some along it.
    const s = slopeAt(H, b.x, b.y), nl = Math.hypot(s.x, s.y, 1), nx = -s.x / nl, ny = -s.y / nl, nz = 1 / nl;
    const vn = b.vx * nx + b.vy * ny + b.vz * nz;
    const grip = TUNE.grip[lie] * (b.bounces === 0 ? b.spin : 1), e = TUNE.bounce[lie] / (H.wet * H.wet);
    b.vx = (b.vx - vn * nx) * grip - e * vn * nx;
    b.vy = (b.vy - vn * ny) * grip - e * vn * ny;
    b.vz = (b.vz - vn * nz) * grip - e * vn * nz;
    b.z = gh; b.bounces++;
    if (b.vz < 3.5 || b.bounces > 4) { b.air = false; b.vz = 0; }
    return null;
  }
  const N = 4, h = dt / N;
  for (let i = 0; i < N; i++) {
    const lie = terrainAt(H, b.x, b.y);
    if (lie === "water" || lie === "ob") return lie;
    const sp = Math.hypot(b.vx, b.vy);
    if (dist(b.x, b.y, H.cup.x, H.cup.y) < TUNE.cupRadius && sp < TUNE.cupSpeed) return "holed";
    const s = slopeAt(H, b.x, b.y), pull = TUNE.slopePull * Math.hypot(s.x, s.y), fr = TUNE.friction[lie] * H.wet;
    if (sp < 0.5 && pull <= fr * 0.8) { b.z = heightAt(H, b.x, b.y); return "stopped"; }
    if (sp > 0) { const ns = Math.max(0, sp - fr * h); b.vx *= ns / sp; b.vy *= ns / sp; }
    b.vx -= TUNE.slopePull * s.x * h; b.vy -= TUNE.slopePull * s.y * h; // gravity pulls it downhill
    b.x += b.vx * h; b.y += b.vy * h;
    for (const o of H.obstacles) {
      const d = dist(b.x, b.y, o.x, o.y), min = (o.kind === "tree" ? o.r * 0.25 : o.r) + 0.5;
      if (d < min && d > 0) {
        const nx = (b.x - o.x) / d, ny = (b.y - o.y) / d, dot = b.vx * nx + b.vy * ny;
        b.x = o.x + nx * min; b.y = o.y + ny * min;
        if (dot < 0) { b.vx = (b.vx - 2 * dot * nx) * 0.35; b.vy = (b.vy - 2 * dot * ny) * 0.35; }
      }
    }
    if (H.solids.length) rollSolids(b);
  }
  b.z = heightAt(H, b.x, b.y);
  return null;
}
// Play a shot forward with no wind, for the aim preview.
function simulate(dx, dy, p) {
  const b = { ...G.ball }, plan = launch(b, dx, dy, p), pts = [];
  if (plan.putt) { // putts show a straight line: reading the slope is the player's job
    for (let i = 1; i <= 12; i++) { const x = b.x + dx * plan.D * (i / 12), y = b.y + dy * plan.D * (i / 12); pts.push([x, y, heightAt(H, x, y) + 0.3]); }
    return { putt: true, pts, end: pts[pts.length - 1] };
  }
  let ev = null, i = 0;
  for (; i < 1200 && !ev; i++) {
    ev = stepPhysics(b, 1 / 60, null);
    if (!b.landed && i % 4 === 0) pts.push([b.x, b.y, b.z + 0.6]);
  }
  return { putt: false, pts, land: b.landed, end: [b.x, b.y, heightAt(H, b.x, b.y)], bad: ev === "water" || ev === "ob" };
}

function shoot(dx, dy, p) {
  if (!G.start) { G.start = Date.now(); if (!G.practice) { Replays.start(); Round.start(); } } // the clock starts on the first swing
  Replays.swing(dx, dy, p);
  const b = G.ball;
  G.last = { x: b.x, y: b.y };
  G.strokes++; G.swing = 0; G.preview = null; b.hitTree = false; b.bonk = null; b.swat = false;
  launch(b, dx, dy, p);
  G.mode = "flight"; setHint("");
}
function penalty(msg) {
  G.penalties += TUNE.penalty;
  toast(`${msg} +${TUNE.penalty}s`);
  Object.assign(G.ball, { x: G.last.x, y: G.last.y, z: heightAt(H, G.last.x, G.last.y), vx: 0, vy: 0, vz: 0, air: false });
  enterAim();
}
function ballStopped() {
  const b = G.ball; b.vx = b.vy = b.vz = 0;
  cam.rotTarget = aimAngle();
  const cartClose = dist(b.x, b.y, G.cart.x, G.cart.y) < TUNE.arrive + 3;
  if (dist(b.x, b.y, G.golfer.x, G.golfer.y) < TUNE.walk || cartClose || (onGreen() && dist(G.golfer.x, G.golfer.y, H.green.x, H.green.y) < H.green.r + 10)) enterAim();
  else enterDrive();
}
// The wind gusts: its strength and direction drift while you play.
function windNow() {
  const t = G.mode === "title" ? 0 : (Date.now() - G.began) / 1000, w = H.wind;
  return { angle: w.angle + 0.3 * Math.sin(t * 0.21 + w.mph), mph: Math.max(0, w.mph * (1 + 0.45 * Math.sin(t * 0.47 + w.angle))) };
}
function stepMower() {
  const o = H.mower;
  if (!o) return;
  const t = (Date.now() / 1000 / o.period) * Math.PI * 2, s = Math.sin(t);
  o.x = o.cx + o.nx * o.span * s; o.y = o.cy + o.ny * o.span * s;
  o.a = Math.atan2(o.ny, o.nx) + (Math.cos(t) < 0 ? Math.PI : 0);
}
const BITS = { fairway: ["#4c9a3c", "#6fb84f"], rough: ["#3f7f33", "#5c9a3a"], green: ["#7fcf5c"], sand: ["#f0e2ad", "#d9c78c"], path: ["#c9c2ae"] };
function stepBall(dt) {
  const b = G.ball, wasHit = b.hitTree, wasBonk = b.bonk, wasSwat = b.swat, bounces = b.bounces, ev = stepPhysics(b, dt, windNow());
  if (b.hitTree && !wasHit) { toast("Tree!"); burst(b.x, b.y, b.z, ["#2f8a3b", "#1f6a2c"], 10, 6); }
  if (b.swat && !wasSwat) { toast("Windmill!"); burst(b.x, b.y, b.z, ["#ffffff", "#e0352b"], 12, 7); }
  else if (b.bonk && b.bonk !== wasBonk) { toast(b.bonk.kind === "tunnel" ? "Boing!" : "Bonk!"); burst(b.x, b.y, b.z, b.bonk.kind === "tunnel" ? ["#58a447", "#7cc45c"] : ["#d9cfbd", "#b9ad98"], 10, 6); }
  if (b.bounces > bounces) burst(b.x, b.y, b.z, BITS[terrainAt(H, b.x, b.y)] || BITS.rough, b.bounces === 1 ? 12 : 5, b.bounces === 1 ? 8 : 4);
  if (ev === "water") { burst(b.x, b.y, heightAt(H, b.x, b.y) + 0.5, ["#ffffff", "#bfe3ff"], 22, 12); penalty("Splash!"); }
  else if (ev === "ob") penalty("Out of bounds!");
  else if (ev === "holed") { burst(H.cup.x, H.cup.y, b.z, ["#ffe14d", "#ff5b3a", "#56a8ec", "#ffffff", "#8ad25f"], 40, 14); finish(); }
  else if (ev === "stopped") ballStopped();
}

function driveInput() { // joystick or keys, as a world-space vector with length 0..1
  let sx = 0, sy = 0;
  if (G.stick) { sx = (G.stick.x - G.stick.sx) / 50; sy = -(G.stick.y - G.stick.sy) / 50; }
  const k = G.keys;
  if (k.ArrowLeft || k.a) sx -= 1; if (k.ArrowRight || k.d) sx += 1;
  if (k.ArrowUp || k.w) sy += 1; if (k.ArrowDown || k.s) sy -= 1;
  const l = Math.hypot(sx, sy);
  if (l > 1) { sx /= l; sy /= l; }
  const c = Math.cos(cam.rot), s = Math.sin(cam.rot);
  return { x: sx * c - sy * s, y: sx * s + sy * c, len: Math.min(1, l) };
}
function stepCart(dt) {
  const c = G.cart;
  if (c.loop) return stepLoop(dt);
  const inp = driveInput(), lie = terrainAt(H, c.x, c.y);
  const sl = slopeAt(H, c.x, c.y), climb = sl.x * Math.cos(c.a) + sl.y * Math.sin(c.a); // slower uphill, quicker down
  let maxV = TUNE.cartSpeed * (lie === "sand" ? 0.45 : lie === "rough" ? 0.8 : lie === "path" ? 1.25 : 1) * Math.max(0.6, Math.min(1.25, 1 - climb * 1.5));
  if (c.boost > 0) { c.boost -= dt; maxV *= 1.6; } // just off a booster pad or out of a loop
  let target = 0;
  if (inp.len > 0.08) {
    let diff = Math.atan2(inp.y, inp.x) - c.a;
    diff = Math.atan2(Math.sin(diff), Math.cos(diff));
    const turn = TUNE.cartTurn * dt;
    c.a += Math.max(-turn, Math.min(turn, diff));
    target = maxV * inp.len * Math.max(0.15, Math.cos(diff));
  }
  c.v += Math.max(-70 * dt, Math.min(45 * dt, target - c.v));
  c.x += Math.cos(c.a) * c.v * dt; c.y += Math.sin(c.a) * c.v * dt;

  const R = TUNE.cartRadius;
  const pushFrom = (ox, oy, min) => {
    const d = dist(c.x, c.y, ox, oy);
    if (d < min) { const nx = (c.x - ox) / (d || 1), ny = (c.y - oy) / (d || 1); c.x = ox + nx * min; c.y = oy + ny * min; return true; }
    return false;
  };
  for (const o of H.obstacles) if (pushFrom(o.x, o.y, (o.kind === "tree" ? o.r * 0.55 : o.r) + R)) c.v = Math.min(c.v, 10);
  pushFrom(H.green.x, H.green.y, H.green.r + R); // no carts on the green
  for (const s of H.solids) { // walls, towers and windmills (it drives under a tunnel's roof and a castle's gate arch)
    if (!s.cart || s.zb - s.z0 > 5.2) continue;
    const o = solidHit(s, c.x, c.y, R);
    if (o) { c.x += o.nx * o.depth; c.y += o.ny * o.depth; c.v = Math.min(c.v, 10); }
  }
  for (const e of H.ponds) {
    for (let i = 0; i < 30 && (H.typed ? inWater(e, c.x, c.y, R) : inEllipse(e, c.x, c.y, R)) && !onBridge(H, c.x, c.y, 6); i++) {
      if (!H.typed) { // the first holes push straight out from the pond's middle
        const d = dist(c.x, c.y, e.x, e.y) || 1;
        c.x += ((c.x - e.x) / d) * 0.4; c.y += ((c.y - e.y) / d) * 0.4;
      } else if (e.isle && dist(c.x, c.y, e.isle.x, e.isle.y) < e.isle.r + R + 2) { // back up onto the island
        const d = dist(c.x, c.y, e.isle.x, e.isle.y) || 1;
        c.x -= ((c.x - e.isle.x) / d) * 0.4; c.y -= ((c.y - e.isle.y) / d) * 0.4;
      } else { // out the nearest way, square to the shore, so the cart slides along a creek instead of being carried down it
        const cr = Math.cos(e.rot), sr = Math.sin(e.rot), dx = c.x - e.x, dy = c.y - e.y;
        const gx = (dx * cr + dy * sr) / (e.rx + R) ** 2, gy = (-dx * sr + dy * cr) / (e.ry + R) ** 2;
        const wx = gx * cr - gy * sr, wy = gx * sr + gy * cr, wl = Math.hypot(wx, wy) || 1;
        c.x += (wx / wl) * 0.4; c.y += (wy / wl) * 0.4;
      }
      c.v = Math.min(c.v, 10);
    }
  }
  const b = H.bounds;
  c.x = Math.max(b.minX + R, Math.min(b.maxX - R, c.x));
  c.y = Math.max(b.minY + R, Math.min(b.maxY - R, c.y));
  for (const p of H.boosts) { // booster pads: drive over one the way its arrows point
    const on = inRect(p, c.x, c.y);
    if (on && c.pad !== p && Math.cos(c.a) * p.ux + Math.sin(c.a) * p.uy > 0.3) {
      c.pad = p; c.boost = 1.4; c.v = Math.max(c.v, TUNE.cartSpeed * 1.6); toast("Boost!");
      burst(c.x, c.y, p.z0, ["#ffd21f", "#ff7a1f", "#ffffff"], 14, 8);
    } else if (!on && c.pad === p) c.pad = null;
  }
  for (const L of H.loops) { // drive onto either end of a loop's track, facing along it, and the loop takes over
    const dx = c.x - L.x, dy = c.y - L.y, a = dx * L.ux + dy * L.uy, head = Math.cos(c.a) * L.ux + Math.sin(c.a) * L.uy;
    let s = dx * L.sx + dy * L.sy;
    if (c.v < 3) continue;
    if (L.fix) { // the new loop draws a cart that heads for either end of its track onto the line, so it rides in smoothly
      const end = head > 0.5 && a > -L.E - 16 && a < -L.E + 6 && Math.abs(s) < 6 ? 0 : head < -0.5 && a < L.E + 16 && a > L.E - 6 && Math.abs(s - L.sig) < 6 ? L.sig : null;
      if (end !== null) {
        const k = Math.min(1, dt * 6), d = (end - s) * k, want = Math.atan2(L.uy, L.ux) + (head < 0 ? Math.PI : 0);
        c.x += L.sx * d; c.y += L.sy * d; s += d;
        c.a += Math.atan2(Math.sin(want - c.a), Math.cos(want - c.a)) * k;
      }
    }
    if (a > -L.E - 2 && a < -L.E + 8 && Math.abs(s) < 3.2 && head > 0.6) c.loop = { L, u: Math.max(0, a + L.E), dir: 1 };
    else if (a < L.E + 2 && a > L.E - 8 && Math.abs(s - L.sig) < 3.2 && head < -0.6) c.loop = { L, u: loopLen(L) - Math.max(0, L.E - a), dir: -1 };
    if (c.loop) { toast("Loop-the-loop!"); return stepLoop(0); }
  }

  const atBall = dist(c.x, c.y, G.ball.x, G.ball.y) < TUNE.arrive;
  const atGreen = onGreen() && dist(c.x, c.y, H.green.x, H.green.y) < H.green.r + R + 4;
  if (atBall || atGreen) { c.v = 0; enterAim(); }
}

// Riding a loop: the track steers, at a good clip, and sends the cart off the far end with a burst of speed.
function stepLoop(dt) {
  const c = G.cart, k = c.loop, L = k.L, total = loopLen(L);
  c.v = Math.max(32, c.v);
  k.u += k.dir * c.v * dt;
  const u = Math.max(0, Math.min(total, k.u)), g = loopGround(L, u);
  c.x = g.x; c.y = g.y; c.a = Math.atan2(L.uy, L.ux) + (k.dir < 0 ? Math.PI : 0);
  c.lift = loopAt(L, u).z;
  if (u === 0 || u === total) {
    c.loop = null; c.lift = 0; c.v = TUNE.cartSpeed * 1.5; c.boost = 1.2;
    burst(c.x, c.y, L.z0 + 1, ["#ff6a13", "#ffe14d", "#ffffff"], 16, 9);
  }
}

// ───────────────────────── Finish and leaderboard ─────────────────────────
const fmt = (s) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, "0")}`;
const officialKey = () => "dailyputt:official:" + G.date;
let lastEntry = null;

function finish() {
  G.mode = "done";
  G.time = G.start ? (Date.now() - G.start) / 1000 : 0;
  Object.assign(G.ball, { x: H.cup.x, y: H.cup.y, vx: 0, vy: 0, air: false });
  setHint("");
  const score = G.time + G.penalties;
  // Every round on today's hole counts, and your best time of the day is the one on the board.
  const best = store.get(officialKey(), null), counts = !G.practice, isBest = counts && (!best || score < best.score);
  const name = store.get("dailyputt:name", "");
  lastEntry = { name, score, time: G.time, pen: G.penalties, strokes: G.strokes, official: isBest, at: Date.now() };
  if (isBest) store.set(officialKey(), lastEntry);
  if (counts) { Replays.finish(G.date, lastEntry); Round.finish(lastEntry, Replays.last); }
  $("endTitle").textContent = !counts ? "In the hole! (practice)" : isBest && best ? "New best time!" : "In the hole!";
  $("endScore").textContent = fmt(score);
  $("endDetail").textContent = `${fmt(G.time)} on the clock` + (G.penalties ? `, plus ${G.penalties}s in penalties` : "") +
    `. ${G.strokes} stroke${G.strokes === 1 ? "" : "s"}.` + (counts && !isBest ? ` Your best today is ${fmt(best.score)}.` : "");
  $("nameRow").style.display = isBest && !name ? "flex" : "none"; // a name is asked for once, then remembered
  $("name").value = name;
  $("share").hidden = !counts;
  if (isBest && name) Leaderboard.submit(G.date, lastEntry).then((sent) => { if (!sent) toast("Could not reach the leaderboard"); showBoard(); });
  else showBoard();
  setTimeout(() => $("end").classList.add("on"), 700);
}
async function showBoard() {
  const list = G.practice ? [] : await Leaderboard.top(G.date);
  fillBoard($("board"), list);
}
function fillBoard(el, list) {
  el.innerHTML = "";
  list.forEach((e, i) => {
    const li = document.createElement("li");
    if (e.me) li.className = "me";
    const a = document.createElement("span"), b = document.createElement("span");
    a.textContent = `${i + 1}. ${e.name}`; b.textContent = `${fmt(e.score)}  (${e.strokes})`;
    li.append(a, b); el.append(li);
  });
}
// The leaderboard screen: today's board, with arrows back through earlier days.
let viewDay = null;
const shiftDay = (date, n) => { const [y, m, d] = date.split("-").map(Number); return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10); };
async function viewBoard(date) {
  const today = nyDate();
  viewDay = date < LAUNCH ? LAUNCH : date > today ? today : date;
  $("dayLine").textContent = `Hole #${holeNumber(viewDay)} · ${viewDay === today ? "Today" : viewDay}`;
  $("dayPrev").disabled = viewDay <= LAUNCH; $("dayNext").disabled = viewDay >= today;
  $("viewList").innerHTML = ""; $("viewEmpty").hidden = false; $("viewEmpty").textContent = "Loading...";
  $("boardView").classList.add("on");
  const asked = viewDay, list = await Leaderboard.top(asked);
  if (asked !== viewDay) return; // another day was picked while this one loaded
  fillBoard($("viewList"), list);
  $("viewEmpty").hidden = list.length > 0;
  $("viewEmpty").textContent = asked === today ? "No times yet today. Be the first!" : "No times were posted that day.";
}
$("openBoard").onclick = $("openBoard2").onclick = () => viewBoard(nyDate());
$("dayPrev").onclick = () => viewBoard(shiftDay(viewDay, -1));
$("dayNext").onclick = () => viewBoard(shiftDay(viewDay, 1));
$("closeBoard").onclick = () => $("boardView").classList.remove("on");
$("save").onclick = async () => {
  const name = $("name").value.trim().slice(0, 12);
  if (!name || !lastEntry) return $("name").focus();
  store.set("dailyputt:name", name);
  lastEntry.name = name;
  store.set(officialKey(), lastEntry);
  Replays.send(name);
  const sent = await Leaderboard.submit(G.date, lastEntry);
  if (!sent) toast("Could not reach the leaderboard");
  $("nameRow").style.display = "none";
  showBoard();
};
$("share").onclick = async () => {
  const e = store.get(officialKey(), lastEntry);
  const text = `⛳ The Daily Swing #${holeNumber(G.date)}: ${fmt(e.score)} in ${e.strokes} strokes`;
  try {
    if (navigator.share) await navigator.share({ text, url: location.href });
    else { await navigator.clipboard.writeText(`${text} ${location.href}`); toast("Copied!"); }
  } catch { /* cancelled */ }
};

function begin(seed, practice) {
  G.practice = practice;
  Replays.send(""); Replays.rec = null;
  loadHole(seed);
  $("title").classList.remove("on"); $("end").classList.remove("on");
  G.began = Date.now(); G.start = 0; // the clock waits for the first swing
  enterAim();
}
if (Leaderboard.online) $("boardNote").hidden = true;
// Only today's hole counts: a hole opened with ?date= or a random one is practice.
$("start").onclick = () => begin(G.date, G.date !== nyDate() || TRYING);
$("again").onclick = () => begin(G.date, G.date !== nyDate() || TRYING);
const randomHole = () => begin("practice-" + Math.random().toString(36).slice(2, 8), true);
$("random").onclick = randomHole; $("random2").onclick = randomHole;

function showTitle() {
  G.date = new URLSearchParams(location.search).get("date") || nyDate();
  loadHole(G.date);
  $("holeLine").textContent = `Hole #${holeNumber(G.date)} · ${G.date}` + (TRYING ? " · practice" : "");
  const water = H.typed ? waterWords(H) : `${H.ponds.length} pond${H.ponds.length === 1 ? "" : "s"}`;
  const facts = [...(H.typed ? [["Hole", H.typeName]] : []), ["Length", `${H.yards || Math.round(dist(0, 0, H.cup.x, H.cup.y))} yds`], ["Par", String(H.par)],
    ["Weather", WEATHER[H.weather].name], ["Wind", `${H.wind.mph} mph`], ["Water", water]];
  $("facts").innerHTML = "";
  for (const [k, v] of facts) {
    const d = document.createElement("div"); d.className = "chip";
    const s = document.createElement("small"), b = document.createElement("b");
    s.textContent = k; b.textContent = v; d.append(s, b); $("facts").append(d);
  }
  const kinds = [...H.pieces.map((p) => p.kind), ...(H.loops.length ? ["loop"] : []), ...(H.boosts.length ? ["boost"] : [])];
  $("extras").hidden = !kinds.length;
  $("extras").textContent = kinds.length ? `Look out for ${listWords([...new Set(kinds)].map((k) => PIECES[k]))}.` : "";
  const done = store.get(officialKey(), null);
  if (done) {
    $("already").hidden = false;
    $("already").textContent = `Your best time today: ${fmt(done.score)}. Play again to beat it.`;
    $("random").hidden = false;
  }
}
function listWords(a) { return a.length < 2 ? a.join("") : `${a.slice(0, -1).join(", ")} and ${a[a.length - 1]}`; }
function waterWords(H) {
  const rest = H.ponds.filter((p) => !p.creek && !p.isle), lakes = rest.filter((p) => p.rx > 30).length, ponds = rest.length - lakes, bits = [];
  if (H.isle || lakes) bits.push("lake");
  if (H.creek) bits.push("creek");
  if (ponds) bits.push(`${ponds} pond${ponds === 1 ? "" : "s"}`);
  return bits.join(" + ") || "none";
}
setInterval(() => {
  const s = secondsToNyMidnight();
  $("next").textContent = `Next hole in ${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m (midnight Eastern).`;
}, 1000);

// ───────────────────────── Replay viewer ─────────────────────────
// Opened with ?replay. It plays every recorded round of a day at once, each starting on its first swing.
// Reading the rounds needs the owner's passcode, which is checked by the database and never stored in this code.
const RP = { on: new URLSearchParams(location.search).has("replay"), runs: [], total: 0, t: 0, dur: 0, playing: false, speed: 1, follow: -1,
  orbit: 0, zoom: 1, drag: null, day: null, code: "", note: "", clock: 0, base: 0, view: { x: 0, y: 0, back: 34, height: 22, ahead: 12, rot: 0 } };
const RP_COLORS = ["#ff5b3a", "#ffe14d", "#56a8ec", "#c77dff", "#ff8fc7", "#7be0c3", "#ff9a2e", "#ffffff", "#9be564", "#5d6bff", "#e5352b", "#22d3ee"];
const RP_MAX = 60, RP_TRAIL = 18; // every round loads; past RP_MAX the rest start hidden (Players panel) to keep phones smooth
// Index of the last key at or before time t in a flat list with `n` numbers per key (-1 if t is before them all).
function rpLast(arr, n, t) {
  let lo = -1, hi = arr.length / n - 1;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (arr[mid * n] <= t) lo = mid; else hi = mid - 1; }
  return lo;
}
// Where a ball or cart was at time t, between the two keys around it.
function rpPos(arr, t, out, heading) {
  if (!arr.length) { out.x = out.y = out.z = out.a = 0; return out; }
  const i = Math.max(0, rpLast(arr, 4, t)) * 4, j = Math.min(i + 4, arr.length - 4), span = arr[j] - arr[i];
  let k = span > 0 ? clamp01((t - arr[i]) / span) : 0;
  // A jump faster than any shot is the ball being put back after a penalty: snap, don't glide.
  if (!heading && span > 0 && Math.hypot(arr[j + 1] - arr[i + 1], arr[j + 2] - arr[i + 2]) / span > 25) k = k < 1 ? 0 : 1;
  out.x = lerp(arr[i + 1], arr[j + 1], k) / 10; out.y = lerp(arr[i + 2], arr[j + 2], k) / 10;
  if (heading) { const a = arr[i + 3] / 100, d = arr[j + 3] / 100 - a; out.a = a + Math.atan2(Math.sin(d), Math.cos(d)) * k; }
  else out.z = lerp(arr[i + 3], arr[j + 3], k) / 10;
  return out;
}
const rpOk = (k) => k && [k.b, k.c, k.m, k.h].every((a) => Array.isArray(a) && a.every(Number.isFinite)) && k.b.length >= 8 && k.b.length % 4 === 0 && k.c.length % 4 === 0 && k.m.length % 2 === 0 && k.h.length % 3 === 0;
function rpAdd(row, i) {
  const k = row.track, col = RP_COLORS[i % RP_COLORS.length];
  const run = { name: String(row.name), score: +row.score, strokes: row.strokes, col, k, P: {}, C: {}, focus: { x: 0, y: 0, z: 0 }, done: false, label: "" };
  const lastMode = k.m.length - 2;
  run.dur = lastMode >= 0 && k.m[lastMode + 1] === 3 ? k.m[lastMode] : k.b[k.b.length - 4];
  run.shots = [];
  for (let s = 0; s < k.h.length; s += 3) { const at = rpPos(k.b, k.h[s], {}); run.shots.push({ t: k.h[s], a: k.h[s + 1] / 100, p: k.h[s + 2] / 100, x: at.x, y: at.y }); }
  run.ball = new THREE.Mesh(SPHERE, new THREE.MeshStandardMaterial({ color: col, roughness: 0.35, emissive: col, emissiveIntensity: 0.45 }));
  run.ball.scale.setScalar(0.75); run.ball.castShadow = true;
  run.trail = new THREE.Line(new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(new Float32Array(RP_TRAIL * 3), 3)),
    new THREE.LineBasicMaterial({ color: col, transparent: true, opacity: 0.8 }));
  run.trail.frustumCulled = false;
  run.J = makePerson({ shirt: col, trim: "#ffffff", pants: "#f4ead2", hat: col, glove: true, club: true });
  // Its own copy of the cart, with a ball in the player's colour on the roof.
  const seat = cartShell.children.indexOf(driver.root);
  run.cart = cartMesh.clone(true); run.cart.visible = true;
  run.cartBody = run.cart.children[0];
  const shell = run.cartBody.children[0];
  run.driver = shell.children[seat]; run.driver.visible = false;
  part(ball3(0.42), basic(col), shell, -0.3, 0, 5.15);
  run.tag = document.createElement("div"); run.tag.className = "rpTag"; run.tag.style.borderColor = col;
  $("rpTags").append(run.tag);
  scene.add(run.ball, run.trail, run.J.root, run.cart);
  return run;
}
function rpClear() {
  for (const r of RP.runs) { scene.remove(r.ball, r.trail, r.J.root, r.cart); r.tag.remove(); }
  RP.runs = []; RP.t = 0; RP.dur = 0; RP.playing = false; RP.follow = -1;
  if (SH.on) shReset();
}
// Place everyone for the current moment of the replay.
const rpQ = {};
function rpUpdate(now) {
  const dt = Math.min(0.25, RP.clock ? now - RP.clock : 0); RP.clock = now;
  if (SH.on && SH.plan) { // Shorts: the clock is video time, and the plan turns it into replay time
    if (RP.playing) { SH.vt = Math.min(SH.vEnd, SH.vt + dt); if (SH.vt >= SH.vEnd) RP.playing = false; }
    RP.t = shT(SH.vt);
  } else if (RP.playing) { RP.t = Math.min(RP.dur, RP.t + dt * RP.speed * 100); if (RP.t >= RP.dur) RP.playing = false; }
  const T = RP.t, hAt = (x, y) => heightAt(H, x, y), clampN = (v, a, b) => Math.max(a, Math.min(b, v));
  for (const r of RP.runs) {
    if (r.hidden) { r.ball.visible = r.trail.visible = r.J.root.visible = r.cart.visible = false; continue; }
    r.cart.visible = true;
    const k = r.k, done = (r.done = T >= r.dur), mi = rpLast(k.m, 2, T), m = done ? 3 : mi < 0 ? 0 : k.m[mi * 2 + 1];
    const P = rpPos(k.b, Math.min(T, r.dur), r.P), C = rpPos(k.c, T, r.C, true);
    r.ball.visible = !done; r.ball.position.set(P.x, P.y, P.z + 0.6);
    // The streak behind a ball in the air.
    const si = rpLast(k.h, 3, T), flying = m === 1 && si >= 0 && P.z - hAt(P.x, P.y) > 0.4;
    r.trail.visible = flying;
    if (flying) {
      const tp = r.trail.geometry.attributes.position;
      for (let i = 0, n = r.trailN || RP_TRAIL; i < n; i++) { const q = rpPos(k.b, Math.max(r.shots[si].t, T - i * 5), rpQ); tp.setXYZ(i, q.x, q.y, q.z + 0.6); }
      tp.needsUpdate = true;
    }
    // The cart, leaning with the hill; someone is at the wheel only while it is being driven.
    const cs = slopeAt(H, C.x, C.y), track = H.loops.length && onLoop(H, C.x, C.y, C.a);
    if (track) placeOnLoop(r.cart, r.cartBody, track); // a recorded cart going round a loop
    else {
      r.cart.position.set(C.x, C.y, hAt(C.x, C.y));
      r.cart.quaternion.setFromUnitVectors(UPZ, tmp.set(-cs.x, -cs.y, 1).normalize());
      r.cartBody.rotation.z = C.a;
    }
    r.driver.visible = m === 2;
    // The golfer stands at the ball, winds up before each recorded swing, swings, and cheers at the end.
    const J = r.J, shot = m === 0 ? r.shots[si + 1] || r.shots[si] : r.shots[Math.max(0, si)];
    const at = m === 0 || !shot ? P : shot, rot = shot ? shot.a - Math.PI / 2 : RP.base;
    const putting = terrainAt(H, at.x, at.y) === "green", fin = putting ? 0.7 : 2.75, wind = shot ? (putting ? -0.12 - shot.p * 0.6 : -0.5 - shot.p * 2.1) : 0;
    const cheer = done && T - r.dur < 400;
    let A = 0;
    if (m === 1 && shot) A = lerp(wind, fin, 1 - Math.pow(1 - Math.min(1, ((T - shot.t) / 100) * (putting ? 2.4 : 3.4)), 2.4));
    else if (m === 0 && shot && shot.t > T) { const until = (shot.t - T) / 100; A = until < 0.7 ? wind * (1 - until / 0.7) : Math.sin(now * 2.3) * 0.06; }
    const gx = at.x - Math.cos(rot) * 2.1, gy = at.y - Math.sin(rot) * 2.1, through = Math.max(0, A);
    J.root.visible = m !== 2; J.root.position.set(gx, gy, hAt(gx, gy)); J.root.rotation.z = rot;
    J.wood.visible = !putting; J.putter.visible = putting;
    J.body.position.z = 1.66 + (cheer ? Math.abs(Math.sin(now * 7)) * 0.9 : 0);
    J.body.rotation.z = clampN(A * 0.14, -0.3, 0.45);
    J.torso.rotation.set(0, cheer ? 0 : putting ? 0.42 : 0.3, clampN(A * 0.3, -0.75, 0.9));
    J.rig.rotation.set(cheer ? Math.sin(now * 14) * 0.25 : A, cheer ? -2.7 : -0.2, 0);
    J.head.rotation.set(0, through > 1.2 || cheer ? -0.25 : 0.1, through > 1.2 ? 1.0 : clampN(-A * 0.3, -0.5, 0.6));
    J.legs.forEach((l, i) => { const back = i === 0 ? through * 0.22 : 0; l.hip.rotation.y = cheer ? 0 : -0.28 - back * 0.4; l.knee.rotation.y = cheer ? 0 : 0.46 + back; });
    const f = r.focus;
    if (m === 2) { f.x = C.x; f.y = C.y; f.z = hAt(C.x, C.y) + 7; }
    else if (m === 3) { f.x = gx; f.y = gy; f.z = hAt(gx, gy) + 5.5; }
    else { f.x = P.x; f.y = P.y; f.z = Math.max(P.z + 2, m === 0 ? hAt(gx, gy) + 5.5 : 0); }
    const label = done ? `${r.name} ✓ ${fmt(r.score)}` : r.name;
    if (label !== r.label) r.tag.textContent = r.label = label;
    if (SH.on) shFade(r);
  }
  if (SH.on) { shCamera(); shOverlay(); return; }
  // Camera: one player close up, or everyone who is still playing, pulled back far enough to fit them.
  const v = RP.view, one = RP.runs[RP.follow];
  if (one) {
    const f = one.focus;
    if (dist(f.x, f.y, H.cup.x, H.cup.y) > 8) RP.near = Math.atan2(H.cup.y - f.y, H.cup.x - f.x) - Math.PI / 2;
    Object.assign(v, { x: f.x, y: f.y, back: 28 * RP.zoom, height: 18 * RP.zoom, ahead: 5, rot: (RP.near ?? RP.base) + RP.orbit });
  } else {
    const shown = RP.runs.filter((r) => !r.hidden);
    let live = shown.filter((r) => !r.done);
    if (!live.length) live = shown;
    let x = 0, y = 0, spread = 0;
    if (!live.length) { x = v.x; y = v.y; }
    for (const r of live) { x += r.focus.x / live.length; y += r.focus.y / live.length; }
    for (const r of live) spread = Math.max(spread, dist(r.focus.x, r.focus.y, x, y));
    Object.assign(v, { x, y, back: (34 + spread * 1.25) * RP.zoom, height: (22 + spread * 0.8) * RP.zoom, ahead: 4 + spread * 0.15, rot: RP.base + RP.orbit });
  }
  $("rpSeek").value = RP.dur ? Math.round((RP.t / RP.dur) * 1000) : 0;
  $("rpTime").textContent = `${fmt(RP.t / 100)} / ${fmt(RP.dur / 100)}`;
  $("rpPlay").textContent = RP.playing ? "⏸" : "▶";
}
// Name tags, pinned on the screen above each player.
// RP_NAMES: "stack" lifts tags that would overlap, "overlap" leaves each above its player, "off" hides them
// (except the player being followed). The choice is kept on this device.
const RP_NAMES = { stack: "🏷 Stacked", overlap: "🏷 Overlap", off: "🏷 Off" };
function rpTags() {
  const placed = [], mode = RP.names;
  for (const r of RP.runs) {
    const f = r.focus, s = r.tag.style;
    tmp.set(f.x, f.y, f.z).applyMatrix4(camera.matrixWorldInverse);
    if (r.hidden || tmp.z > -0.5 || (mode === "off" && RP.runs[RP.follow] !== r)) { s.display = "none"; continue; }
    tmp.set(f.x, f.y, f.z).project(camera);
    const x = ((tmp.x + 1) / 2) * W; let y = ((1 - tmp.y) / 2) * Hpx;
    if (mode === "stack") for (let i = 0; i < placed.length; i++) if (Math.abs(placed[i][0] - x) < 70 && Math.abs(placed[i][1] - y) < 20) { y = placed[i][1] - 22; i = -1; } // stack tags that would overlap
    placed.push([x, y]);
    s.display = "block"; s.left = x + "px"; s.top = y + "px";
    s.opacity = RP.follow < 0 || RP.runs[RP.follow] === r ? 1 : 0.55;
  }
}
function rpList(note) {
  const el = $("rpList"); el.innerHTML = "";
  const chip = (text, col, i) => {
    const b = document.createElement("button"); b.className = "rpChip" + (RP.follow === i ? " on" : "");
    if (col) { const d = document.createElement("i"); d.style.background = col; b.append(d); }
    b.append(text); b.onclick = () => { RP.follow = i; RP.orbit = 0; rpList(note); }; el.append(b);
  };
  const shown = RP.runs.filter((r) => !r.hidden).length;
  if (shown) chip(shown === RP.runs.length ? "Everyone" : `All ${shown} shown`, null, -1);
  RP.runs.forEach((r, i) => { if (!r.hidden) chip(`${r.name} ${fmt(r.score)}`, r.col, i); });
  $("rpPickOpen").hidden = !RP.runs.length;
  $("rpPickOpen").textContent = shown === RP.runs.length ? "👥 Players" : `👥 ${shown} of ${RP.runs.length}`;
  if (note) { const p = document.createElement("span"); p.className = "rpNote"; p.textContent = note; el.append(p); }
}
// The Players panel: choose who is on screen. A player's box shows or hides all their tries; each try can also be picked alone.
function rpApply() {
  const shown = RP.runs.filter((r) => !r.hidden);
  RP.dur = Math.max(0, ...shown.map((r) => r.dur)); RP.t = Math.min(RP.t, RP.dur);
  if (RP.follow >= 0 && (!RP.runs[RP.follow] || RP.runs[RP.follow].hidden)) RP.follow = -1;
  rpList(RP.note); rpPick();
}
function rpPick() {
  const el = $("rpPickList"); el.innerHTML = "";
  const players = new Map();
  for (const r of RP.runs) players.set(r.name, [...(players.get(r.name) || []), r]);
  for (const [name, tries] of players) {
    const row = document.createElement("div"); row.className = "rpWho";
    const all = document.createElement("label"), box = document.createElement("input"); box.type = "checkbox";
    const on = tries.filter((r) => !r.hidden).length;
    box.checked = on > 0; box.indeterminate = on > 0 && on < tries.length;
    box.onchange = () => { for (const r of tries) r.hidden = !box.checked; rpApply(); };
    all.append(box, ` ${name}`); row.append(all);
    const list = document.createElement("div"); list.className = "rpTries";
    for (const r of tries) {
      const b = document.createElement("button"); b.className = "rpChip" + (r.hidden ? "" : " on");
      const d = document.createElement("i"); d.style.background = r.col; b.append(d, fmt(r.score));
      b.title = "Show or hide this try"; b.onclick = () => { r.hidden = !r.hidden; rpApply(); };
      const only = document.createElement("button"); only.className = "rpOnly"; only.textContent = "only";
      only.title = "Show just this try"; only.onclick = () => { for (const o of RP.runs) o.hidden = o !== r; rpApply(); };
      list.append(b, only);
    }
    row.append(list); el.append(row);
  }
}
function rpGate(msg) { $("rpMsg").textContent = msg; $("rpGate").classList.add("on"); $("rpCode").focus(); }
async function rpLoad(date) {
  const today = nyDate();
  RP.day = date < LAUNCH ? LAUNCH : date > today ? today : date;
  rpClear();
  loadHole(RP.day); G.mode = "replay"; G.began = Date.now(); H.mower = null; // the mower's place was not recorded, so it stays in the shed
  RP.base = Math.atan2(H.cup.y, H.cup.x) - Math.PI / 2; RP.orbit = 0; RP.near = null;
  Object.assign(RP.view, { x: 0, y: 0, rot: RP.base }); cam.snap = true;
  const head = `Hole #${holeNumber(RP.day)} · ${RP.day === today ? "Today" : RP.day}`;
  $("rpDay").textContent = head; $("rpPrev").disabled = RP.day <= LAUNCH; $("rpNext").disabled = RP.day >= today;
  rpList("Loading...");
  if (!RP.code) return rpGate("Enter your replay passcode.");
  const asked = RP.day;
  let rows = null, problem = "Could not reach the database.";
  try {
    const r = await Leaderboard.call("rpc/get_replays", { method: "POST", body: JSON.stringify({ d: asked, code: RP.code }) });
    if (asked !== RP.day) return; // another day was picked while this one loaded
    if (r.ok) rows = await r.json();
    else if (r.status === 404) problem = "Replays are not set up in the database yet (see REPLAYS.md).";
    else if (/passcode/.test(await r.text())) { RP.code = ""; store.set("dailyswing:replaycode", ""); rpList(""); return rpGate("That passcode did not work. Try again."); }
  } catch { /* offline */ }
  if (asked !== RP.day) return;
  if (!rows) return rpList(problem);
  rows = rows.filter((row) => rpOk(row.track));
  RP.total = rows.length;
  const first = new Set(rpChoose(rows));
  RP.runs = rows.map(rpAdd);
  RP.runs.forEach((r, i) => { r.hidden = !first.has(rows[i]); });
  RP.dur = Math.max(0, ...RP.runs.filter((r) => !r.hidden).map((r) => r.dur));
  $("rpDay").textContent = `${head} · ${RP.total} round${RP.total === 1 ? "" : "s"}`;
  RP.note = !RP.total ? "No rounds were recorded this day." : RP.total > RP_MAX ? `Playing ${RP_MAX} of ${RP.total} to start: everyone's best, then the fastest tries. Tap 👥 then Everyone to play every round.` : "";
  rpPick();
  rpList(!RP.total ? "No rounds were recorded this day." : RP.total > RP_MAX ? `Playing ${RP_MAX} of ${RP.total} to start: everyone's best, then the fastest tries. Tap 👥 then Everyone to play every round.` : "");
  RP.playing = RP.runs.length > 0 && !SH.rec;
  if (SH.on) shPrepare();
}
// Which rounds start on screen when there are more than RP_MAX: every player's best round first, so nobody is left out,
// then the fastest of the other tries. Rows come fastest first and keep that order.
function rpChoose(rows) {
  if (rows.length <= RP_MAX) return rows;
  const seen = new Set(), keep = new Set();
  for (const row of rows) if (!seen.has(row.name)) { seen.add(row.name); if (keep.size < RP_MAX) keep.add(row); }
  for (const row of rows) if (keep.size < RP_MAX) keep.add(row);
  return rows.filter((row) => keep.has(row));
}

function rpInit() {
  document.body.classList.add("replay");
  if (SH.rec) document.body.classList.add("shRec"); // the recording script hides the controls
  $("title").classList.remove("on"); $("rp").hidden = false;
  const q = new URLSearchParams(location.search), given = q.get("replay") || "";
  if (given.length >= 6) { // a link that carries the passcode: remember it on this device and take it out of the address bar
    store.set("dailyswing:replaycode", given);
    q.set("replay", ""); history.replaceState(null, "", location.pathname + "?" + q.toString().replace(/=(&|$)/g, "$1"));
  }
  RP.code = store.get("dailyswing:replaycode", "");
  $("rpPrev").onclick = () => rpLoad(shiftDay(RP.day, -1));
  $("rpNext").onclick = () => rpLoad(shiftDay(RP.day, 1));
  const toggle = () => {
    if (SH.on && SH.plan) { if (!RP.playing && SH.vt >= SH.vEnd) SH.vt = 0; RP.playing = !RP.playing; return; }
    if (!RP.playing && RP.t >= RP.dur) RP.t = 0; RP.playing = !RP.playing && RP.dur > 0;
  };
  $("rpPlay").onclick = toggle;
  RP.names = RP_NAMES[store.get("dailyswing:replaynames", "stack")] ? store.get("dailyswing:replaynames", "stack") : "stack";
  $("rpNames").textContent = RP_NAMES[RP.names];
  $("rpNames").onclick = () => {
    const modes = Object.keys(RP_NAMES); RP.names = modes[(modes.indexOf(RP.names) + 1) % modes.length];
    store.set("dailyswing:replaynames", RP.names); $("rpNames").textContent = RP_NAMES[RP.names];
  };
  $("rpSpeed").onclick = () => { RP.speed = RP.speed >= 4 ? 0.5 : RP.speed * 2; $("rpSpeed").textContent = RP.speed + "×"; };
  $("rpPickOpen").onclick = () => $("rpPick").classList.add("on");
  $("rpPickClose").onclick = () => $("rpPick").classList.remove("on");
  $("rpAll").onclick = () => { for (const r of RP.runs) r.hidden = false; rpApply(); };
  $("rpNone").onclick = () => { for (const r of RP.runs) r.hidden = true; rpApply(); };
  $("rpBest").onclick = () => { const seen = new Set(); for (const r of RP.runs) { r.hidden = seen.has(r.name); seen.add(r.name); } rpApply(); }; // runs come fastest first
  $("rpSeek").oninput = () => { if (SH.on && SH.plan) SH.vt = ($("rpSeek").value / 1000) * SH.vEnd; else RP.t = ($("rpSeek").value / 1000) * RP.dur; };
  $("rpOpen").onclick = () => {
    const code = $("rpCode").value.trim();
    if (!code) return $("rpCode").focus();
    RP.code = code; store.set("dailyswing:replaycode", code); $("rpGate").classList.remove("on"); rpLoad(RP.day);
  };
  $("rpCode").addEventListener("keydown", (e) => { if (e.key === "Enter") $("rpOpen").click(); });
  window.addEventListener("keydown", (e) => { if (e.key === " " && e.target === document.body) { e.preventDefault(); toggle(); } });
  canvas.addEventListener("wheel", (e) => { e.preventDefault(); RP.zoom = Math.max(0.35, Math.min(3, RP.zoom * Math.exp(e.deltaY * 0.001))); }, { passive: false });
  if (SH.on) shInit(toggle);
  rpLoad(G.date);
}

// ───────────────────────── Replays: Shorts mode ─────────────────────────
// ?replay&shorts. Everyone tees off together with no name tags. As the leaders near the green, everyone outside the Top 3
// (&top=N for another size, up to 5) fades away and the Top 3 get name plates; the winner has a gold plate, a gold ring
// and a bright trail, and a gold burst when their putt drops. 2.5 s later a Top 3 board comes up. The speed ramps so the
// whole thing lasts about SH.len seconds: real speed for the tee-off, carts bunched up on bridges and loops, and the
// Top 3's putts; quicker everywhere else. A smaller top ends sooner, so it needs less speeding up.
// Everything on screen is worked out from the video clock SH.vt, so a recording can jump to any frame.
const SH_GOLD = "#ffd23f", SH_GOLDS = ["#ffd23f", "#fff2a8", "#ffb81c", "#ffffff"];
const SH_CROWN = '<svg viewBox="0 0 24 18" aria-hidden="true"><path d="M2 16h20l1.5-12-6.5 5-5-8-5 8L.5 4z" fill="#ffd23f" stroke="#7a5200" stroke-width="1.4" stroke-linejoin="round"/></svg>';
const shKey = (n) => String(n || "").trim().toLowerCase();
const shSec = (s) => `${(+s).toFixed(1)}s`;
const shEsc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
function shInit(toggle) {
  document.body.classList.add("shorts");
  if (SH.wide) document.body.classList.add("shWide");
  if (SH.rec) document.body.classList.add("shRec");
  $("sh").hidden = false;
  // The controls stay out of the picture: they show while the mouse moves or after a tap, then hide again.
  let idle = 0;
  const wake = () => { document.body.classList.add("shUi"); clearTimeout(idle); idle = setTimeout(() => document.body.classList.remove("shUi"), 2500); };
  if (!SH.rec) { window.addEventListener("pointermove", wake); window.addEventListener("pointerdown", wake); wake(); }
  window.addEventListener("keydown", (e) => { if ((e.key === "r" || e.key === "R") && SH.plan) { SH.vt = 0; RP.playing = true; } });
  SH.halo = new THREE.Mesh(new THREE.RingGeometry(1.2, 1.75, 40), basic(SH_GOLD, 0.9));
  SH.halo.visible = false; scene.add(SH.halo);
  resize();
}
function shReset() {
  SH.plan = null; SH.top = []; SH.win = null; SH.vt = 0; SH.vEnd = 0; SH.popped = false;
  $("shTags").innerHTML = ""; $("shBoard").innerHTML = ""; $("shBoard").style.opacity = 0; $("shHead").innerHTML = "";
}
// When a round's ball first got near the hole, and first sat on the green.
function shWhen(r, test) {
  const b = r.k.b;
  for (let i = 0; i < b.length; i += 4) if (test(b[i + 1] / 10, b[i + 2] / 10, b[i + 3] / 10)) return b[i];
  return r.dur;
}
function shPrepare() {
  shReset();
  const cup = H.cup, shown = RP.runs.filter((r) => !r.hidden);
  if (!shown.length) return;
  // The Top 3 (SH.topN) is each player's single best round. Runs come fastest first; a player is their name in any capitals.
  const seen = new Set();
  for (const r of RP.runs) {
    const k = shKey(r.name);
    if (seen.has(k)) continue;
    seen.add(k);
    if (SH.top.length < SH.topN) { r.rank = SH.top.length + 1; r.hidden = false; SH.top.push(r); }
  }
  const all = RP.runs.filter((r) => !r.hidden), win = (SH.win = SH.top[0]);
  // The winner: a brighter ball and a longer, pale gold trail.
  win.ball.material.emissiveIntensity = 1.1;
  scene.remove(win.trail); win.trailN = 40;
  win.trail = new THREE.Line(new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(new Float32Array(win.trailN * 3), 3)),
    new THREE.LineBasicMaterial({ color: "#fff2a8" }));
  win.trail.frustumCulled = false; scene.add(win.trail);

  // Key moments, in replay time (1/100 s).
  const near = SH.top.map((r) => shWhen(r, (x, y) => dist(x, y, cup.x, cup.y) < 45));
  SH.tPhase = Math.max(400, Math.min(Math.min(...near), win.dur - 150));
  SH.tEnd = Math.max(...SH.top.map((r) => r.dur)) + 60;
  const putts = SH.top.map((r) => shWhen(r, (x, y, z) => terrainAt(H, x, y) === "green" && z - heightAt(H, x, y) < 0.3));

  // Which moments play at real speed. Sampled every 0.1 s of replay time.
  const STEP = 10, n = Math.ceil(SH.tEnd / STEP) + 1, slow = new Uint8Array(n), c = {};
  for (let i = 0; i < n; i++) {
    const T = i * STEP;
    if (T < 380) { slow[i] = 1; continue; } // the tee-off
    if (SH.top.some((r, j) => T >= putts[j] - 50 && T <= r.dur + 60)) { slow[i] = 1; continue; } // a Top 3 putt
    const carts = [];
    for (const r of T < SH.tPhase ? all : SH.top) {
      if (T >= r.dur) continue;
      const mi = rpLast(r.k.m, 2, T);
      if (mi >= 0 && r.k.m[mi * 2 + 1] === 2) { rpPos(r.k.c, T, c, true); carts.push({ x: c.x, y: c.y, a: c.a }); }
    }
    let crowd = 0, narrow = false; // carts on the move bunched together, above all on a bridge or a loop
    for (const a of carts) {
      let k = 1;
      for (const b of carts) if (a !== b && Math.hypot(a.x - b.x, a.y - b.y) < 9) k++;
      crowd = Math.max(crowd, k);
      if (k >= 3 && (onBridge(H, a.x, a.y, 2) || (H.loops.length && onLoop(H, a.x, a.y, a.a)))) narrow = true;
    }
    if (crowd >= 5 || narrow) slow[i] = 1;
  }
  // Pick the quick speed (2.5x to 4x, more only if it must) so the video lands near SH.len seconds.
  const secs = (STEP / 100), aSlow = slow.reduce((a, b) => a + b, 0) * secs, aFast = n * secs - aSlow, hold = 3;
  let fast = Math.max(2.5, Math.min(8, aFast / Math.max(0.5, SH.len - hold - aSlow))), soft = 1;
  if (aSlow + aFast / fast + hold > SH.len + 2) soft = Math.min(2, aSlow / Math.max(1, SH.len - hold - aFast / fast)); // still too long: quicken the real-speed parts a little
  else if (aSlow + aFast / fast + hold < SH.len - 1) soft = Math.max(0.75, aSlow / Math.max(1, SH.len - hold - aFast / fast)); // too short: let them run slightly slow
  const sp = Array.from(slow, (v) => (v ? soft : fast));
  // Ease between speeds rather than jump: at most RATE x faster or slower per second of video.
  const RATE = 5;
  for (let i = n - 2; i >= 0; i--) sp[i] = Math.min(sp[i], sp[i + 1] + (RATE * secs) / sp[i + 1]);
  for (let i = 1; i < n; i++) sp[i] = Math.min(sp[i], sp[i - 1] + (RATE * secs) / sp[i - 1]);
  const vts = new Float64Array(n);
  for (let i = 1; i < n; i++) vts[i] = vts[i - 1] + secs / ((sp[i - 1] + sp[i]) / 2);
  SH.plan = { vts, sp, step: STEP, n };
  SH.vWin = shV(win.dur); SH.vPhase = shV(SH.tPhase); SH.vBoard = SH.vWin + 2.5;
  SH.vEnd = Math.max(vts[n - 1] + Math.max(2.5, Math.min(6, SH.len - vts[n - 1])), SH.vBoard + 3.5);
  SH.vt = 0; RP.t = 0; cam.snap = true;

  // The words on screen.
  const d = new Date(RP.day + "T12:00:00Z").toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
  $("shHead").innerHTML = `<small>THE DAILY SWING</small><b>Hole #${holeNumber(RP.day)} · ${d} · ${RP.total} ${RP.total === 1 ? "try" : "tries"}</b>`;
  for (const r of SH.top) {
    r.shTag = document.createElement("div"); r.shTag.className = "shTag" + (r.rank === 1 ? " gold" : "");
    r.shTag.style.borderColor = r.rank === 1 ? "#ffffff" : r.col;
    r.shTag.innerHTML = `${r.rank === 1 ? SH_CROWN : ""}<span class="rk">#${r.rank}</span><span class="nm">${shEsc(r.name)}</span><span class="tm"></span>`;
    $("shTags").append(r.shTag);
  }
  $("shBoard").innerHTML = `<h3>TOP ${SH.top.length}</h3>` + SH.top.map((r) =>
    `<div class="shRow${r.rank === 1 ? " gold" : ""}"><span class="rk">${r.rank === 1 ? SH_CROWN : r.rank}</span><i style="background:${r.col}"></i><span class="nm">${shEsc(r.name)}</span><span class="tm">${shSec(r.score)}</span></div>`).join("");
  SH.rows = [...$("shBoard").querySelectorAll(".shRow")];
}
// Video time to replay time, and back.
function shT(vt) {
  const P = SH.plan;
  if (!P) return 0;
  const { vts, step, n } = P;
  if (vt <= 0) return 0;
  if (vt >= vts[n - 1]) return (n - 1) * step;
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (vts[mid] <= vt) lo = mid; else hi = mid; }
  return (lo + (vt - vts[lo]) / (vts[hi] - vts[lo])) * step;
}
function shV(T) {
  const { vts, step, n } = SH.plan, f = Math.max(0, Math.min(n - 1, T / step)), i = Math.min(n - 2, Math.floor(f));
  return lerp(vts[i], vts[i + 1], f - i);
}
// Everyone outside the Top 3 fades away once the leaders near the green. Their materials are copied first, since a
// cart shares its materials with the game's own cart.
function shFade(r) {
  if (r.rank || !SH.plan) return;
  const o = 1 - clamp01((SH.vt - SH.vPhase) / 0.9);
  if (o <= 0.01) { r.ball.visible = r.trail.visible = r.J.root.visible = r.cart.visible = false; r.tag.style.display = "none"; }
  if (o === r.shO) return;
  r.shO = o;
  if (!r.shMats) {
    r.shMats = new Map();
    for (const root of [r.J.root, r.cart, r.ball, r.trail]) root.traverse((m) => {
      if (!m.material || Array.isArray(m.material)) return;
      let mat = r.shMats.get(m.material);
      if (!mat) { mat = root === r.ball || root === r.trail ? m.material : m.material.clone(); mat.userData.sh = { o: mat.opacity, t: mat.transparent, d: mat.depthWrite }; r.shMats.set(m.material, mat); }
      m.material = mat;
    });
  }
  for (const mat of r.shMats.values()) {
    const b = mat.userData.sh, t = b.t || o < 1;
    if (mat.transparent !== t) { mat.transparent = t; mat.needsUpdate = true; }
    mat.opacity = b.o * o; mat.depthWrite = o < 1 ? false : b.d;
  }
}
// The camera stays close to the action. Until the others fade it frames the field still playing, less the stragglers
// furthest from the leaders; then the Top 3 still playing; then the pin. Along the hole is up the screen, which has
// room in a tall frame, so mostly the width across the hole sets how far back it sits.
function shCamera() {
  const v = RP.view, cup = H.cup, vt = SH.vt;
  if (!SH.plan) return;
  const top = SH.top.filter((r) => !r.done), ux = -Math.sin(RP.base), uy = Math.cos(RP.base); // (ux, uy) points down the hole
  let x = cup.x, y = cup.y, back = 22, height = 12, up = 0, ahead = 2;
  if (top.length || vt < SH.vWin + 1.6) {
    let pool = vt < SH.vPhase + 0.4 ? RP.runs.filter((r) => !r.hidden && !r.done) : top;
    if (pool === top) { // the Top 3 still playing near the one nearest the hole; around the winning putt, near the winner
      const byCup = top.slice().sort((a, b) => dist(a.focus.x, a.focus.y, cup.x, cup.y) - dist(b.focus.x, b.focus.y, cup.x, cup.y));
      const onWin = vt > SH.vWin - 3 && vt < SH.vWin + 1.6; // stay on the winner's ball, then the cup, for the burst
      const lead = onWin ? (SH.win.done ? { focus: { x: cup.x, y: cup.y, z: heightAt(H, cup.x, cup.y) + 3 } } : SH.win) : byCup[0];
      pool = onWin ? [lead] : top.filter((r) => dist(r.focus.x, r.focus.y, lead.focus.x, lead.focus.y) < 50);
    }
    if (pool.length > 6) { // leave out the 20% furthest behind
      pool = pool.slice().sort((a, b) => dist(a.focus.x, a.focus.y, cup.x, cup.y) - dist(b.focus.x, b.focus.y, cup.x, cup.y));
      pool = pool.slice(0, Math.max(top.length, Math.ceil(pool.length * 0.8)));
      for (const r of top) if (!pool.includes(r)) pool.push(r);
    }
    let lo = Infinity, hi = -Infinity, cx = 0, cy = 0;
    for (const r of pool) { const a = r.focus.x * ux + r.focus.y * uy; lo = Math.min(lo, a); hi = Math.max(hi, a); cx += r.focus.x / pool.length; cy += r.focus.y / pool.length; }
    let across = 0;
    for (const r of pool) {
      across = Math.max(across, Math.abs((r.focus.x - cx) * uy - (r.focus.y - cy) * ux));
      up = Math.max(up, r.focus.z - heightAt(H, r.focus.x, r.focus.y) - 6); // a ball high in the air
    }
    const mid = lo + (hi - lo) * 0.42, along = hi - lo, off = mid - (cx * ux + cy * uy); // a little nearer the back of the pack
    x = cx + ux * off; y = cy + uy * off;
    back = Math.max(26, Math.min(80, 18 + Math.max(across * 1.9, along * 0.75)));
    height = back * 0.5; ahead = 4;
  } else { back = 26; height = 14; ahead = 13; } // everyone in: the pin, low in the frame, under the board
  if (vt > SH.vBoard - 0.3) ahead = Math.max(ahead, back * 0.55); // with the board up, the action sits lower, under it
  const orbit = vt > SH.vBoard ? (vt - SH.vBoard) * 0.06 : 0; // a slow turn round the pin under the board
  Object.assign(v, { x, y, back: back * RP.zoom, height: height * RP.zoom, ahead, lift: Math.max(0, up) * 0.35, lookZ: Math.max(0, up) * 0.5, rot: RP.base + RP.orbit + orbit });
}
// Everything drawn over the picture: header, ring, burst, flash, board, and the controls' clock.
function shOverlay() {
  const vt = SH.vt, P = SH.plan;
  if (!P) return;
  const win = SH.win, cup = H.cup;
  if (vt < SH.vWin) SH.popped = false;
  else if (!SH.popped && vt < SH.vWin + 0.5) { SH.popped = true; burst(cup.x, cup.y, heightAt(H, cup.x, cup.y) + 0.4, SH_GOLDS, 80, 14); }
  const fl = vt >= SH.vWin ? 1 - (vt - SH.vWin) / 0.8 : 0;
  $("shFlash").style.opacity = fl > 0 ? (fl * 0.85).toFixed(3) : 0;
  const ring = SH.halo;
  ring.visible = vt > SH.vPhase && !win.done && win.ball.visible;
  if (ring.visible) { const p = win.ball.position; ring.position.set(p.x, p.y, heightAt(H, p.x, p.y) + 0.15); ring.scale.setScalar(1 + Math.sin(vt * 7) * 0.12); }
  const a = clamp01((vt - SH.vBoard) / 0.45), board = $("shBoard");
  board.style.opacity = a.toFixed(3); board.style.transform = `translateY(${((1 - a) * -1.5).toFixed(2)}em) scale(${(0.96 + a * 0.04).toFixed(3)})`;
  SH.top.forEach((r, i) => SH.rows[i].classList.toggle("wait", !r.done));
  const i = Math.min(P.n - 1, Math.round(RP.t / P.step));
  $("rpSeek").value = SH.vEnd ? Math.round((vt / SH.vEnd) * 1000) : 0;
  $("rpTime").textContent = `${vt.toFixed(1)}s / ${SH.vEnd.toFixed(1)}s · ${vt >= P.vts[P.n - 1] ? "end" : P.sp[i].toFixed(1) + "×"}`;
  $("rpPlay").textContent = RP.playing ? "⏸" : "▶";
}
// Name plates for the Top 3 only, popping in one by one once the others fade. They keep inside the safe area:
// clear of the bottom 30% and the right-hand edge, where Shorts and TikTok put captions and buttons.
function shTags() {
  const vt = SH.vt, placed = [];
  for (const r of SH.top) {
    const el = r.shTag, s = el.style;
    if (!el) continue;
    const a = clamp01((vt - (SH.vPhase + 0.35 + (r.rank - 1) * 0.12)) / 0.35);
    const f = r.done ? { x: H.cup.x, y: H.cup.y, z: heightAt(H, H.cup.x, H.cup.y) + 3 } : r.focus; // holed out: the plate goes to the cup
    tmp.set(f.x, f.y, f.z).applyMatrix4(camera.matrixWorldInverse);
    const gone = r.done && vt > SH.vBoard - 0.2; // when the board comes up, finished players' plates go
    if (!a || r.hidden || tmp.z > -0.5 || gone) { s.display = "none"; continue; }
    tmp.set(f.x, f.y, f.z).project(camera);
    const tm = r.done ? `✓ ${shSec(r.score)}` : "";
    if (el.lastChild.textContent !== tm) el.lastChild.textContent = tm;
    s.display = "flex";
    const w = el.offsetWidth, h = el.offsetHeight;
    let x = ((tmp.x + 1) / 2) * W, y = ((1 - tmp.y) / 2) * Hpx;
    const right = SH.wide ? W * 0.97 : W * 0.84;
    x = Math.max(W * 0.04 + w / 2, Math.min(right - w / 2, x));
    const board = vt > SH.vBoard - 0.2 ? $("shBoard") : null, topY = board ? board.offsetTop + board.offsetHeight + 8 : Hpx * 0.16; // keep under the board
    y = Math.max(topY + h, Math.min(Hpx * 0.68, y));
    let down = false; // stack plates that would overlap: upwards, or downwards if that would run into the board
    for (let k = 0; k < placed.length; k++) {
      const [px, py, pw] = placed[k];
      if (Math.abs(px - x) < (pw + w) / 2 + 4 && Math.abs(py - y) < h + 3) {
        y = down ? py + h + 4 : py - h - 4;
        if (!down && y < topY + h) { down = true; y = py + h + 4; }
        k = -1;
      }
    }
    placed.push([x, y, w]);
    const pop = r.rank === 1 && vt >= SH.vWin && vt < SH.vWin + 0.6 ? Math.sin(((vt - SH.vWin) / 0.6) * Math.PI) * 0.35 : 0;
    const sc = (a < 1 ? 0.6 + 0.4 * a + Math.sin(a * Math.PI) * 0.15 : 1) + pop;
    s.opacity = a.toFixed(3);
    s.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%) scale(${sc.toFixed(3)})`;
  }
}

// ───────────────────────── Input ─────────────────────────
const maxPull = () => Math.min(W, Hpx) * 0.4;
canvas.addEventListener("pointerdown", (e) => {
  canvas.setPointerCapture(e.pointerId);
  if (G.mode === "replay") RP.drag = e.clientX;
  else if (G.mode === "aim") G.aim = { sx: e.clientX, sy: e.clientY, dx: 0, dy: 1, p: 0 };
  else if (G.mode === "drive") {
    G.stick = { sx: e.clientX, sy: e.clientY, x: e.clientX, y: e.clientY };
    const s = $("stick"); s.style.display = "block"; s.style.left = e.clientX + "px"; s.style.top = e.clientY + "px";
  }
});
canvas.addEventListener("pointermove", (e) => {
  if (RP.drag != null) { RP.orbit -= (e.clientX - RP.drag) * 0.006; RP.drag = e.clientX; }
  if (G.mode === "aim" && G.aim) {
    // Pull back like a slingshot: the shot goes opposite the drag.
    const px = G.aim.sx - e.clientX, py = -(G.aim.sy - e.clientY), len = Math.hypot(px, py);
    const c = Math.cos(cam.rot), s = Math.sin(cam.rot);
    if (len > 1) { G.aim.dx = (px * c - py * s) / len; G.aim.dy = (px * s + py * c) / len; }
    G.aim.p = Math.min(1, len / maxPull()); G.preview = null;
  } else if (G.mode === "drive" && G.stick) {
    let dx = e.clientX - G.stick.sx, dy = e.clientY - G.stick.sy;
    const l = Math.hypot(dx, dy);
    if (l > 50) { dx *= 50 / l; dy *= 50 / l; }
    G.stick.x = G.stick.sx + dx; G.stick.y = G.stick.sy + dy;
    $("stick").firstElementChild.style.transform = `translate(${dx}px, ${dy}px)`;
  }
});
function release() {
  RP.drag = null;
  if (G.mode === "aim" && G.aim) {
    const a = G.aim; G.aim = null;
    if (a.p >= 0.06) shoot(a.dx, a.dy, a.p); else if (a.p > 0) toast("Pull back further");
  }
  G.stick = null;
  $("stick").style.display = "none"; $("stick").firstElementChild.style.transform = "";
}
canvas.addEventListener("pointerup", release);
canvas.addEventListener("pointercancel", () => { G.aim = null; release(); });
window.addEventListener("keydown", (e) => { G.keys[e.key] = true; });
window.addEventListener("keyup", (e) => { G.keys[e.key] = false; });
document.addEventListener("contextmenu", (e) => e.preventDefault());

// ───────────────────────── Camera, drawing, loop ─────────────────────────
// Third person: behind the golfer for swings, behind the cart when driving.
function updateCamera(dt) {
  const b = G.ball;
  let fx = b.x, fy = b.y, lookZ = 0, lift = 0, turn = 4;
  if (G.mode === "aim" || G.mode === "title") {
    if (onGreen()) {
      const d = dist(b.x, b.y, H.cup.x, H.cup.y);
      cam.back = 9 + d * 0.3; cam.height = 5 + d * 0.2; cam.ahead = d * 0.6;
    } else { cam.back = 26; cam.height = 17; cam.ahead = 36; }
    if (!G.aim) cam.rotTarget = aimAngle();
  } else if (G.mode === "flight") {
    if (b.air) { const up = b.z - heightAt(H, b.x, b.y); cam.back = 26; cam.height = 17; cam.ahead = 24; lift = up * 0.4; lookZ = up * 0.8; }
  } else if (G.mode === "drive") {
    fx = G.cart.x; fy = G.cart.y; cam.back = 19; cam.height = 11; cam.ahead = 14; turn = 2.4;
    cam.rotTarget = G.cart.a - Math.PI / 2;
    if (G.cart.loop) { lookZ = G.cart.lift * 0.6; lift = G.cart.lift * 0.3; cam.ahead = 2; cam.back = 24; cam.rotTarget += 1.2; turn = 4; } // swing round to watch from the side
  } else if (G.mode === "done") {
    fx = H.cup.x; fy = H.cup.y; cam.back = 15; cam.height = 8; cam.ahead = 0; turn = 1;
    cam.rotTarget = cam.rot + 0.4; // slow orbit around the pin
  } else if (G.mode === "replay") {
    const v = RP.view; fx = v.x; fy = v.y; cam.back = v.back; cam.height = v.height; cam.ahead = v.ahead; cam.rotTarget = v.rot; turn = 2.5;
    lift = v.lift || 0; lookZ = v.lookZ || 0;
  }
  if (cam.rotTarget != null && !G.aim) { // hold still while the player is aiming
    const d = Math.atan2(Math.sin(cam.rotTarget - cam.rot), Math.cos(cam.rotTarget - cam.rot));
    cam.rot += cam.snap ? d : d * (1 - Math.exp(-dt * turn));
  }
  const ux = -Math.sin(cam.rot), uy = Math.cos(cam.rot), fz = heightAt(H, fx, fy);
  const gx = fx - ux * cam.back, gy = fy - uy * cam.back;
  const gz = Math.max(fz + cam.height + lift, heightAt(H, gx, gy) + 3); // never under a hill
  const k = cam.snap ? 1 : 1 - Math.exp(-dt * 5);
  cam.pos.x += (gx - cam.pos.x) * k; cam.pos.y += (gy - cam.pos.y) * k; cam.pos.z += (gz - cam.pos.z) * k;
  cam.look.x += (fx + ux * cam.ahead - cam.look.x) * k; cam.look.y += (fy + uy * cam.ahead - cam.look.y) * k;
  cam.look.z += (fz + lookZ - cam.look.z) * k;
  cam.fx = fx; cam.fy = fy; cam.snap = false;
  camera.position.copy(cam.pos); camera.lookAt(cam.look); camera.updateMatrixWorld();
  // The sun's shadow area follows the action.
  sun.target.position.set(cam.look.x, cam.look.y, fz);
  sun.position.copy(sun.target.position).addScaledVector(SUN_DIR, 400);
  skyDome.position.copy(cam.pos);
}

const tmp = new THREE.Vector3(), UPZ = new THREE.Vector3(0, 0, 1);
// Stand a cart on a loop's track, u along it, facing the way it is going (dir), wheels on the track even upside down.
const LX = new THREE.Vector3(), LY = new THREE.Vector3(), LZ = new THREE.Vector3(), LM = new THREE.Matrix4();
function placeOnLoop(mesh, body, { L, u, dir }) {
  const q = loopAt(L, u), ca = Math.cos(q.ang), sa = Math.sin(q.ang);
  mesh.position.set(L.x + L.ux * q.a + L.sx * q.s, L.y + L.uy * q.a + L.sy * q.s, L.z0 + LOOP_DECK + q.z);
  LX.set(L.ux * ca * dir, L.uy * ca * dir, sa * dir);
  LZ.set(-L.ux * sa, -L.uy * sa, ca);
  LY.crossVectors(LZ, LX);
  mesh.quaternion.setFromRotationMatrix(LM.makeBasis(LX, LY, LZ));
  body.rotation.z = 0;
}
function draw(dt) {
  const b = G.ball, hAt = (x, y) => heightAt(H, x, y), now = performance.now() / 1000;
  waterMat.uniforms.time.value = now;
  stepRain(dt, windNow());
  { // the flag ripples
    const p = H.flag.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) { const u = p.getX(i) + 0.5; p.setZ(i, Math.sin(u * 7 - now * 7) * 0.13 * u); }
    p.needsUpdate = true;
  }
  mowerMesh.visible = !!H.mower;
  if (H.mower) { const o = H.mower; mowerMesh.position.set(o.x, o.y, hAt(o.x, o.y)); mowerMesh.rotation.z = o.a; }
  for (const p of bits) { // flying turf, sand and spray
    if (p.life <= 0) continue;
    p.life -= dt; p.vz -= 26 * dt;
    p.m.position.x += p.vx * dt; p.m.position.y += p.vy * dt; p.m.position.z += p.vz * dt;
    if (p.life <= 0 || p.m.position.z < hAt(p.m.position.x, p.m.position.y)) { p.life = 0; p.m.visible = false; }
  }
  { // a white streak behind the ball in the air
    const tp = trail.geometry.attributes.position, flying = G.mode === "flight" && b.air;
    if (!flying) trail.userData.n = 0;
    else {
      const n = (trail.userData.n = Math.min(TRAIL_N, (trail.userData.n || 0) + 1));
      for (let i = TRAIL_N - 1; i > 0; i--) tp.setXYZ(i, tp.getX(i - 1), tp.getY(i - 1), tp.getZ(i - 1));
      tp.setXYZ(0, b.x, b.y, b.z + 0.6);
      for (let i = n; i < TRAIL_N; i++) tp.setXYZ(i, tp.getX(n - 1), tp.getY(n - 1), tp.getZ(n - 1));
      tp.needsUpdate = true;
    }
    trail.visible = flying && trail.userData.n > 1;
  }
  ballMesh.position.set(b.x, b.y, b.z + 0.6);
  ballShadow.position.set(b.x, b.y, hAt(b.x, b.y) + 0.05);
  ballMesh.visible = ballShadow.visible = G.mode !== "done";
  beacon.visible = G.mode === "drive"; beacon.position.set(b.x, b.y, b.z + 20);
  H.pin.visible = !(onGreen() && dist(b.x, b.y, H.cup.x, H.cup.y) < 6 && G.mode !== "done");

  const rx = Math.cos(cam.rot), ry = Math.sin(cam.rot);
  golferMesh.visible = G.mode !== "drive";
  const gx = G.golfer.x - rx * 2.1, gy = G.golfer.y - ry * 2.1;
  golferMesh.position.set(gx, gy, hAt(gx, gy));
  golferMesh.rotation.z = cam.rot;

  const c = G.cart, cs = slopeAt(H, c.x, c.y), track = c.loop || (H.loops.length && onLoop(H, c.x, c.y, c.a));
  if (track) placeOnLoop(cartMesh, cartBody, track);
  else {
    cartMesh.position.set(c.x, c.y, hAt(c.x, c.y));
    cartMesh.quaternion.setFromUnitVectors(UPZ, tmp.set(-cs.x, -cs.y, 1).normalize()); // lean with the hill
    cartBody.rotation.z = c.a;
  }
  animate(dt, now);
  cartMesh.visible = G.mode !== "replay";
  if (G.mode === "replay") { ballMesh.visible = ballShadow.visible = golferMesh.visible = false; if (SH.on) shTags(); else rpTags(); }

  // Set pieces standing between the camera and what it follows fade out of the way; sails turn, flags flap.
  for (const f of H.fades) {
    const vx = cam.fx - cam.pos.x, vy = cam.fy - cam.pos.y, t = ((f.x - cam.pos.x) * vx + (f.y - cam.pos.y) * vy) / (vx * vx + vy * vy || 1);
    const near = dist(f.x, f.y, cam.pos.x + vx * clamp01(t), cam.pos.y + vy * clamp01(t)) < f.rad + 3, want = t > -0.1 && t < 1.15 && near ? 0.3 : 1;
    if (Math.abs(f.fade - want) > 0.005) { f.fade += (want - f.fade) * Math.min(1, dt * 6); for (const m of f.mats) m.opacity = f.fade; }
  }
  for (const a of H.anims) a(now);
  // Hide trees standing between the camera and what it follows.
  for (const o of H.obstacles) {
    if (o.kind !== "tree") continue;
    const vx = cam.fx - cam.pos.x, vy = cam.fy - cam.pos.y;
    const t = clamp01(((o.x - cam.pos.x) * vx + (o.y - cam.pos.y) * vy) / (vx * vx + vy * vy || 1));
    showTree(o, dist(o.x, o.y, cam.pos.x + vx * t, cam.pos.y + vy * t) > o.r + 1.5);
  }

  // Aim preview
  const aiming = G.mode === "aim" && G.aim && G.aim.p >= 0.06;
  $("power").style.display = G.mode === "aim" && G.aim ? "block" : "none";
  if (G.mode === "aim" && G.aim) $("power").firstElementChild.style.width = G.aim.p * 100 + "%";
  const pv = aiming ? (G.preview ||= simulate(G.aim.dx, G.aim.dy, G.aim.p)) : null;
  const step = pv ? Math.max(1, Math.ceil(pv.pts.length / dots.length)) : 1;
  dots.forEach((d, i) => {
    const p = pv && pv.pts[i * step];
    d.visible = !!p;
    if (p) { d.position.set(p[0], p[1], p[2]); d.scale.setScalar(pv.putt ? 0.13 : 0.32); }
  });
  landMark.visible = !!(pv && pv.land); endMark.visible = !!pv;
  if (pv) {
    if (pv.land) landMark.position.set(pv.land.x, pv.land.y, hAt(pv.land.x, pv.land.y) + 0.2);
    endMark.position.set(pv.end[0], pv.end[1], hAt(pv.end[0], pv.end[1]) + 0.2);
    endMark.material.color.set(pv.bad ? "#ff4136" : "#ffffff"); // red: this shot ends in trouble
    endMark.scale.set(pv.putt ? 0.5 : 1.6, pv.putt ? 0.5 : 1.6, 0.3);
  }

  // HUD
  const running = G.mode === "aim" || G.mode === "flight" || G.mode === "drive";
  if (running) $("time").textContent = fmt(G.start ? (Date.now() - G.start) / 1000 : 0);
  $("pen").textContent = G.penalties ? `+${G.penalties}` : "";
  $("strokes").textContent = G.strokes;
  $("pin").textContent = Math.round(dist(b.x, b.y, H.cup.x, H.cup.y));
  // Arrow pointing up the screen means the wind blows away from you.
  const wn = windNow();
  $("windArrow").style.transform = `rotate(${(-(wn.angle - cam.rot) * 180) / Math.PI}deg)`;
  $("windMph").textContent = Math.round(wn.mph);

  const m = $("marker");
  if (G.mode === "drive") {
    tmp.set(b.x, b.y, b.z + 1).applyMatrix4(camera.matrixWorldInverse);
    let sx, sy;
    if (tmp.z < -0.1) {
      tmp.set(b.x, b.y, b.z + 1).project(camera);
      sx = ((tmp.x + 1) / 2) * W; sy = ((1 - tmp.y) / 2) * Hpx;
    } else { sx = tmp.x > 0 ? W : 0; sy = Hpx; } // the ball is behind you
    const pad = 34;
    m.style.display = "block";
    m.style.left = Math.max(pad, Math.min(W - pad, sx)) + "px";
    m.style.top = Math.max(pad + 60, Math.min(Hpx - pad - 50, sy)) + "px";
    m.firstElementChild.textContent = `${Math.round(dist(b.x, b.y, G.cart.x, G.cart.y))} yds`;
  } else m.style.display = "none";

  if (composer) composer.render(); else renderer.render(scene, camera);
}

let prev = performance.now();
function frame(now) {
  const dt = Math.min(0.033, (now - prev) / 1000); prev = now;
  stepMower();
  if (G.mode === "flight") stepBall(dt);
  else if (G.mode === "drive") stepCart(dt);
  else if (G.mode === "replay") rpUpdate(now / 1000);
  Replays.tick();
  updateCamera(dt);
  draw(dt);
  requestAnimationFrame(frame);
}

showTitle();
if (RP.on) rpInit();
requestAnimationFrame(frame);

// For testing and tuning from the browser console, on a developer's own machine only. The live site must not
// offer this: it would let anyone end a round or change the rules from the console.
if (["localhost", "127.0.0.1"].includes(location.hostname)) window.__dp = { finish, G, TUNE, cam, QUALITY, onBridge, simulate, generateHole, terrainAt, heightAt, hole: () => H, shoot, Replays, RP, SH, shT, frame,
  holeType, fairD, inWater, solidHit, onLoop, loopGround, loopLen, stepPhysics, launch, loadHole, begin, stepCart };
