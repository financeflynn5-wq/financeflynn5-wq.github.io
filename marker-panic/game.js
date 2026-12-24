'use strict';
const cv = document.getElementById('c'), g = cv.getContext('2d'), $ = id => document.getElementById(id);
const INK = '#23282b', TEAL = '#0b8f8a', RED = '#d2323c', BLUE = '#2b62c4';
const H = 720, GRAV = 1500, RUN = 285, JUMP = 640, REACH = 660, GRAB = 720, TALL = 165, RIDE = 78, INK_MAX = 1500, INK_REGEN = 165, LINE_LIFE = 8.5, STEP = 1 / 120;
const FEET = (DRAWINGS.guy.feet - DRAWINGS.guy.origin[1]) * DRAWINGS.guy.scale; // body centre to soles
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const rnd = (a, b) => a + Math.random() * (b - a), clamp = (v, a, b) => Math.max(a, Math.min(b, v)), lerp = (a, b, t) => a + (b - a) * t;
const hash = (i, s) => { const v = Math.sin(i * 127.1 + s * 311.7) * 43758.5453; return (v - Math.floor(v)) * 2 - 1; };

// ---------- view ----------
let W = 1280, scale = 1, offY = 0, dpr = 1;
function resize() {
  dpr = Math.min(2, devicePixelRatio || 1);
  cv.width = innerWidth * dpr; cv.height = innerHeight * dpr;
  scale = Math.min(innerHeight / (H + 44), innerWidth / 940);
  W = innerWidth / scale; offY = (innerHeight / scale - H - 44) / 2 + 14;
}
addEventListener('resize', resize); resize();

// ---------- state ----------
let mode = 'title', S, clock = 0, boil = 0, zoom = 1;
let best = 0; try { best = +localStorage.getItem('mp-best') || 0; } catch {}
const keys = { left: false, right: false, jump: false, tall: false, flat: false, grab: false }, mouse = { x: 0, y: 0, down: false, seen: false, right: false };

function newGame(from) {
  S = { t: 0, cam: 0, p: null, strokes: [], cur: null, ink: INK_MAX, lives: 3, foes: [], warns: [], bits: [], pows: [], drops: [], ghosts: [],
    maxX: 0, diverted: 0, nextDrops: 900, nextBoss: 5000, nextBig: 9600, burn: [], level: null, eraser: null, room: null, nextRoom: 2200, rooms: 0, popCd: 0, kick: 0, big: null, cat: null, nextCat: 1560, nextFinal: 32940, suns: [], nextSun: 3500, pal: null, nextPal: 4500, lava: null, icy: [], goo: [], lift: null, nextLift: 6600, toks: [], giver: null, nextGive: 5800, bank: 0, portals: [null, null, null], water: null, axe: null, axeCd: 0, nextAxe: 9300, waves: [], smudges: [], gust: null, wind: 0, ban: null, shut: null, by: null, pen: 0, loop: null, ghost: null, seen: {}, note: '', noteT: 0, beastT: 9, intro: 0, bossN: 0, drill: null, banner: 0, tip: 0, won: 0, practice: false, dropY: 400, threat: 2, script: 0, shake: 0, combo: 0, comboT: 0, dry: 0 };
  const x = from ? from.x : 250;
  if (from) { S.lives = from.lives; S.diverted = from.diverted; S.maxX = x; S.nextDrops = x + 700; S.nextBoss = Math.max(5000, x + 1500); S.nextBig = from.practice === 'fuzz' ? x - 1 : Math.max(9600, x + 900); S.nextRoom = Math.max(2200, x + 1500); if (x > 2200) S.rooms = 1; if (from.practice === 'bells' || from.practice === 'memo') { S.nextRoom = x - 1; S.rooms = 0; }; S.practice = from.practice || false; if (x > S.nextFinal - 200) S.nextFinal = from.practice === 'final' ? x - 1 : x + 600; if (from.practice === 'final') S.nextBig = S.nextBoss = 1e9; S.crabbed = x > 3250; S.nextCat = x + 1500; S.nextSun = x + 2500; S.nextPal = x + (from.practice ? 1e9 : 3200); S.nextLift = x + (from.practice ? 1e9 : 5200); S.nextGive = x + (from.practice ? 1e9 : 2600); S.intro = INTRO.findIndex(q => q[1] > x); if (S.intro < 0) S.intro = INTRO.length;
    if (from.practice && from.practice !== 'fuzz' && from.practice !== 'final') { S.drill = from.practice; S.nextBig = 1e9; S.nextCat = 1e9; S.beastT = 1; S.script = 9; } S.script = 2; }
  S.p = { x, y: 470, vx: 0, vy: 0, ground: true, on: null, coyote: 0, buffer: 0, safe: 0, hurt: 0, run: 0, squash: 0, land: 0, fear: 0.4, look: 0, tip: [x + 80, 440], hx: x + 80, hy: 440, axis: -Math.PI / 2, blink: 2, air: 0, tall: 0, tallT: 0, tired: false, flat: 0, grab: null, ride: 0 };
  S.cam = Math.max(0, x - W * 0.36);
  S.strokes.push(ledge(from ? x - 180 : -80, from ? x + (from.practice ? 700 : 260) : 560, 470, from && from.practice ? 16 : 1e9));
}
// A line that is already on the board (black, does not fade).
function ledge(x0, x1, y, life = 1e9) {
  const pts = []; for (let x = x0; x <= x1; x += 9) pts.push({ x, y: y + hash(x * 0.013 | 0, 3) * 1.5 + Math.sin(x * 0.02) * 2, t: S.t, on: true });
  return { pts, color: INK, life, seed: x0 };
}

// ---------- lines ----------
function segs(fn) { // fn(a, b, stroke, i) for every line piece that still exists
  for (const s of S.strokes) for (let i = 1; i < s.pts.length; i++) { const a = s.pts[i - 1], b = s.pts[i]; if (a.on && b.on && fn(a, b, s, i) === true) return true; }
}
function wipe(x, y, r) {
  let n = 0;
  for (const s of S.strokes) if (!s.fixed) for (const q of s.pts) if (q.on && (q.x - x) ** 2 + (q.y - y) ** 2 < r * r) { q.on = false; if (n++ % 2 === 0) dust(q.x, q.y, 1, s.color, 60); }
}
// Height of walkable line under/over x, nearest to y within [y-up, y+down]. Steep pieces are walls, not floors.
function floorAt(x, y, up, down) {
  let hit = null, bd = 1e9;
  segs((a, b, s) => {
    const lo = Math.min(a.x, b.x), hi = Math.max(a.x, b.x); if (x < lo || x > hi) return;
    const dx = b.x - a.x, m = (b.y - a.y) / (dx || 1e-6); if (Math.abs(m) > 1.9) return;
    const fy = a.y + m * (x - a.x); if (fy < y - up || fy > y + down) return;
    const score = fy <= y ? fy - y : 1000 + fy - y; // the highest line he can step onto wins, so a fresh line over an old one carries him
    if (score < bd) { bd = score; hit = { y: fy, m, s }; }
  });
  return hit;
}
function steepAhead(s, x0, x1, y) { // the line he walks on turns into a wall
  const lo = Math.min(x0, x1) - 1, hi = Math.max(x0, x1) + 5 * Math.sign(x1 - x0 || 1);
  for (let i = 1; i < s.pts.length; i++) { const a = s.pts[i - 1], b = s.pts[i]; if (!a.on || !b.on) continue;
    if (Math.max(a.x, b.x) < Math.min(lo, hi) || Math.min(a.x, b.x) > Math.max(lo, hi)) continue;
    if (Math.abs(b.y - a.y) > 1.9 * Math.abs(b.x - a.x) && Math.min(a.y, b.y) < y - 3 && Math.max(a.y, b.y) > y - 22) return true; }
  return false;
}

// ---------- the pen ----------
const bodyY = p => p.y - FEET - TALL * p.tall + 33 * p.flat - RIDE * p.ride; // he is made of rubber: tall legs lift him, flat puts him on the floor
const shoulder = () => [S.p.x + 36, bodyY(S.p) - 13];
function penStep(dt) {
  const p = S.p, [sx, sy] = shoulder();
  let tx = p.x + 92, ty = bodyY(p) + 22;
  if (mouse.seen) { tx = mouse.x / scale + S.cam; ty = mouse.y / scale - offY; }
  let dx = tx - sx, dy = ty - sy; const d = Math.hypot(dx, dy) || 1;
  if (d > REACH) { tx = sx + dx / d * REACH; ty = sy + dy / d * REACH; }
  ty = clamp(ty, 8, H + 20);
  const ox = p.tip[0], oy = p.tip[1], k = 1 - Math.exp(-dt * 38);
  p.tip = [lerp(ox, tx, k), lerp(oy, ty, k)];
  let speed = 0;
  if (mouse.down && S.ink > 0 && !memoClick()) {
    if (!S.cur) { S.cur = { pts: [], color: S.pen ? penColor(S.pen) : TEAL, portal: S.pen, life: LINE_LIFE, seed: Math.random() * 99 }; if (!S.pen) S.strokes.push(S.cur); }
    const c = S.cur.pts, l = c[c.length - 1], len = l ? Math.hypot(p.tip[0] - l.x, p.tip[1] - l.y) : 99;
    if (len >= 7) {
      const n = l ? Math.max(1, Math.round(len / 9)) : 1;
      for (let i = 1; i <= n; i++) c.push({ x: l ? lerp(l.x, p.tip[0], i / n) : p.tip[0], y: l ? lerp(l.y, p.tip[1], i / n) : p.tip[1], t: S.t, on: !greasy(l ? lerp(l.x, p.tip[0], i / n) : p.tip[0], l ? lerp(l.y, p.tip[1], i / n) : p.tip[1]) });
      if (l) S.ink = Math.max(0, S.ink - len);
    }
    speed = clamp(Math.hypot(p.tip[0] - ox, p.tip[1] - oy) / dt / 1100, 0, 1);
    if (S.ink <= 0) { S.cur = null; mouse.dry = true; S.dry = 1; Sound.fx.dry(); }
  } else S.cur = null;
  if (mouse.dry && S.ink > 90 && !mouse.down) mouse.dry = false;
  if (!mouse.down || S.ink <= 0) S.ink = Math.min(INK_MAX, S.ink + INK_REGEN * dt * (mouse.down ? 0 : 1.6)); else S.ink = Math.min(INK_MAX, S.ink + INK_REGEN * dt * 0.6);
  S.dry = Math.max(0, S.dry - dt);
  p.pen = lerp(p.pen || 0, speed, 0.2);
}

// ---------- the guy ----------
function guyStep(dt) {
  const p = S.p;
  stretchStep(dt); if (p.grab && p.grab.hit) { slingStep(dt); return guyLook(dt); }
  const want = ((keys.right ? 1 : 0) - (keys.left ? 1 : 0)) * (1 - p.flat * 0.4) * (p.dizzy > 0 ? -1 : 1);
  const top = want * RUN * (1 + 0.32 * p.ride);
  p.vx += Math.sign(top - p.vx) * Math.min(Math.abs(top - p.vx), (p.ground ? p.slick ? 330 : 2100 : 1250) * dt);
  p.buffer -= dt; p.coyote -= dt; p.safe -= dt; p.hurt -= dt; p.land -= dt;
  const x0 = p.x, y0 = p.y;
  if (p.ground) {
    let nx = Math.max(30, p.x + p.vx * dt / Math.sqrt(1 + (p.slope || 0) ** 2 * 0.6));
    const f = floorAt(nx, p.y, Math.abs(nx - p.x) * 2 + 16, Math.abs(nx - p.x) * 2 + 9);
    if (f) { p.x = nx; p.y = f.y; p.on = f.s; p.slope = f.m; p.vy = 0; p.coyote = 0.1; }
    else if (p.on && p.vx && steepAhead(p.on, p.x, nx, p.y)) { p.vx = 0; const h = floorAt(p.x, p.y, 7, 9); if (!h) { p.ground = false; p.slope = 0; } p.coyote = 0.1; }
    else { p.x = nx; p.ground = false; p.slope = 0; p.vy = 0; }
  } else {
    p.vy = Math.min(1000, p.vy + GRAV * dt * (p.vy < 0 && !keys.jump && !((p.free = (p.free || 0) - dt) > 0) ? 2.1 : 1)); p.air += dt;
    p.x = Math.max(30, p.x + p.vx * dt); p.y += p.vy * dt;
    if (p.vy >= 0) {
      const f = floorAt(p.x, y0, 6 + Math.abs(p.x - x0) * 2, p.y - y0 + 1);
      if (f) { p.y = f.y; p.ground = true; p.on = f.s; p.slope = f.m; if (p.vy > 260) { p.squash = clamp(p.vy / 1600, 0, 0.4); Sound.fx.land(); dust(p.x, p.y, 4, '#9aa4a8', 80); } p.vy = 0; p.air = 0; }
    }
  }
  if (p.buffer > 0 && (p.ground || p.coyote > 0)) { p.vy = -JUMP * (1 + p.flat * 0.12 + p.ride * 0.17); p.ground = false; p.coyote = p.buffer = 0; p.squash = -0.22; p.slope = 0; p.air = 0; Sound.fx.jump(); }
  p.squash *= Math.exp(-dt * 11);
  if (p.ground) p.run += Math.abs(p.x - x0) / 15; else p.run += dt * 13;
  guyLook(dt);
}
function guyLook(dt) {
  const p = S.p; p.blink -= dt; if (p.blink < -0.12) p.blink = rnd(1.5, 4);
  // how scared he looks
  let near = p.ground ? 0 : 0.5; const cy = bodyY(p);
  for (const f of S.foes) if (!f.mine) near = Math.max(near, 1 - Math.hypot(f.x - p.x, f.y - cy) / 420);
  if (S.warns.length) near = Math.max(near, 0.45);
  p.fear = lerp(p.fear, near, 1 - Math.exp(-dt * 7)); p.look = lerp(p.look, clamp((p.tip[0] - p.x) / 200, -1, 1), 1 - Math.exp(-dt * 9));
  S.maxX = Math.max(S.maxX, p.x);
  if (p.y - FEET > H + 40) hurt(true);
}
function stretchStep(dt) {
  const p = S.p, down = keys.flat || p.low, up = keys.tall && !p.tired && !down; 
  if (up) { if (p.tall < 0.05) Sound.fx.stretch(); p.tallT += dt; if (p.tallT > 2.2) { p.tired = true; Sound.fx.snap(); } } else p.tallT = Math.max(0, p.tallT - dt * 2);
  if (p.tired && !keys.tall && p.tallT <= 0) p.tired = false;
  if (keys.flat && p.flat < 0.02) Sound.fx.snap();
  p.tallV = (p.tallV || 0) + ((up ? 1 : 0) - p.tall) * 420 * dt; p.tallV *= Math.exp(-dt * 19); p.tall = clamp(p.tall + p.tallV * dt, -0.06, 1.15);
  p.flat = lerp(p.flat, down ? 1 : 0, 1 - Math.exp(-dt * 20));
  // throw the free hand at a line
  if (keys.grab && !p.grab && !p.grabbed) {
    p.grabbed = true; const sx = p.x - 40, sy = bodyY(p), mx = mouse.seen ? mouse.x / scale + S.cam : p.x + 300, my = mouse.seen ? mouse.y / scale - offY : sy - 100;
    let q = null, bd = 150; for (const s of S.strokes) for (const a of s.pts) if (a.on && Math.hypot(a.x - sx, a.y - sy) < GRAB) { const d = Math.hypot(a.x - mx, a.y - my); if (d < bd) { bd = d; q = a; } }
    const d = Math.hypot(mx - sx, my - sy) || 1, k = Math.min(1, GRAB / d); p.grab = { x: q ? q.x : sx + (mx - sx) * k, y: q ? q.y : sy + (my - sy) * k, q, t: 0, out: 0, hit: false }; Sound.fx.stretch();
  }
  if (!keys.grab) p.grabbed = false;
  const h = p.grab; if (!h) return; h.t += dt;
  if (h.hit) return; if (h.back) { h.out -= dt * 7; if (h.out <= 0) p.grab = null; return; }
  h.out = Math.min(1, h.out + dt * 9);
  if (h.out >= 1) { if (h.q && h.q.on) { h.hit = true; h.t = 0; h.left = Math.hypot(h.x - p.x, h.y - bodyY(p)); p.ground = false; p.slope = 0; p.on = null; Sound.fx.tock(); } else h.back = true; }
}
function slingStep(dt) { // pulled along by his own rubber arm
  const p = S.p, h = p.grab, dx = h.x - p.x, dy = h.y - bodyY(p), d = Math.hypot(dx, dy) || 1, v = Math.min(1050, 380 + h.t * 2600);
  p.vx = dx / d * v; p.vy = dy / d * v; p.x = Math.max(30, p.x + p.vx * dt); p.y += p.vy * dt; p.safe -= dt; p.hurt -= dt; p.run += dt * 13;
  if (d < 46 || h.t > 1 || !h.q.on) { p.vx = clamp(p.vx, -RUN * 1.5, RUN * 1.5); p.vy = Math.min(p.vy * 0.4, -590); h.hit = false; h.back = true; h.out = 0.5; p.free = 0.4; Sound.fx.snap(); }
}
function hurt(fell, from) {
  const p = S.p; if (mode !== 'play') return;
  if (!fell && p.safe > 0) return; p.grab = null;
  if (S.cat && S.cat.state === 'ride') return catLeaves(fell, from);
  S.lives--; p.hurt = 0.7; S.shake = 0.35; Sound.fx.ouch(); dust(p.x, Math.min(bodyY(p), H - 20), 14, INK, 260);
  if (S.lives <= 0) return gameOver(fell);
  if (fell) {
    const x = p.x; S.strokes.push(ledge(x - 150, x + 190, 420, 5)); Object.assign(p, { y: 230, vx: 0, vy: 0, ground: false, slope: 0, safe: 2.6 }); if (S.level) for (const b of S.level.L.blocks || []) if (p.x > b[0] - 30 && p.x < b[1] + 30 && b[2] < 250) p.x = b[0] - 80;
    S.foes = S.foes.filter(f => f.kind === 'grump' || f.kind === 'hydra' || f.kind === 'mage' || f.kind === 'tall' || (f.beast && BEASTS[f.kind].hp) || Math.abs(f.x - x) > 500); S.ink = Math.max(S.ink, INK_MAX * 0.6);
  } else { p.safe = 1.7; p.vy = -330; p.ground = false; p.vx = from * 260; }
}

// ---------- missiles, spiky balls, ink drops ----------
function warn(kind, side, slow) { S.warns.push({ kind, side, t: 0.95, x: kind !== 'missile' ? S.p.x + rnd(230, Math.min(560, S.cam + W - S.p.x - 40)) : 0, slow }); Sound.fx.warn(); }
function launch(w) {
  const p = S.p, cy = bodyY(p), lvl = hard();
  if (w.kind === 'crab') { S.foes.push({ kind: 'crab', x: Math.max(w.x, p.x + 200), y: -40, vx: 0, vy: 80, a: 0, r: 30, dir: -1, life: 24, cd: 0, snip: 0.4, air: true }); return; }
  if (w.kind === 'spiky') { S.foes.push(newBall({ x: w.x, y: -40, vx: -rnd(50, 150), vy: 60 })); return; }
  const v = w.slow ? 270 : lerp(290, 460, lvl) * rnd(0.92, 1.08);
  let x, y; if (w.side === 'right') { x = S.cam + W + 50; y = clamp(cy + rnd(-60, 60), 40, H - 60); } else if (w.side === 'left') { x = S.cam - 50; y = clamp(cy + rnd(-60, 60), 40, H - 60); } else { x = p.x + rnd(-100, 420); y = -50; }
  const a = Math.atan2(cy - y, p.x - x);
  S.foes.push({ kind: 'missile', x, y, a, v, turn: lerp(0.8, 1.5, lvl), r: 17, life: 8, mine: false, puff: 0 }); Sound.fx.whoosh();
}
function bigDrops(dt) { if ((S.dropT -= dt) < 0) { S.dropT = 2.6; if (S.drops.length < 7) S.drops.push({ x: S.arena + rnd(80, W - 80), y: rnd(200, 520), s: rnd(0, 9) }); } }
const INTRO = [['shark', 2700], ['mage', 3900], ['frog', 4600], ['mush', 5400], ['bug', 6100], ['horse', 6800], ['bat', 7500], ['dino', 8200], ['eraser', 8800], ['beast', 10700], ['vinc', 11070], ['knife', 11440], ['neck', 12180], ['surfer', 12920], ['nose', 13290], ['boom', 13660], ['elf', 14400], ['tall', 15140], ['grin', 15510], ['cook', 15880], ['ghost', 16620], ['liz', 17360], ['ice', 18100], ['cap', 18840], ['fisher', 19580], ['box', 20320], ['sharp', 21060], ['spy', 21800], ['santa', 22540], ['hollow', 23280], ['ramp', 24020], ['eyeg', 24760], ['angel', 25500], ['pencil', 26240], ['lord', 26980], ['dummy', 27720], ['scrib', 28460], ['stone', 29200], ['maw', 29940], ['blaze', 30680], ['sepk', 31420], ['air', 32160]]; // where each pencil creature first shows up
function drillStep(dt) { // practice with one creature, or with the bells
  if (S.drill === 'hero') { if (!S.pal) { palStart(S.p.x + 420, 470); S.strokes.push(ledge(S.p.x + 260, S.p.x + 620, 470)); } S.nextPal = 1e9; for (const w of S.warns) if ((w.t -= dt) <= 0) launch(w); S.warns = S.warns.filter(w => w.t > 0); if (S.pal.st === 'fight' && !S.foes.some(f => f.beast && !f.out) && (S.beastT -= dt) < 0) { S.beastT = 2.4; const k = ['spiky', 'frog', 'missile', 'bug', 'crab', 'ramp'][S.bossN++ % 6]; if (BEASTS[k]) spawnBeast(k); else warn(k, k === 'missile' ? 'right' : 'top'); } moreDrops(); return; }
  if (S.drill === 'tri') { if (!S.lift) S.nextLift = S.maxX + 500; for (const w of S.warns) if ((w.t -= dt) <= 0) launch(w); S.warns = S.warns.filter(w => w.t > 0); if ((S.beastT -= dt) < 0) { S.beastT = 4; warn('spiky', 'top'); } moreDrops(); return; }
  if (S.drill === 'tokens') { if (!S.giver && !S.toks.length) S.nextGive = S.maxX - 1; for (const w of S.warns) if ((w.t -= dt) <= 0) launch(w); S.warns = S.warns.filter(w => w.t > 0); if ((S.beastT -= dt) < 0) { S.beastT = 5; warn('spiky', 'top'); } moreDrops(); return; }
  if (S.drill === 'axe') { if (!S.axe) S.nextAxe = S.maxX + 300; for (const w of S.warns) if ((w.t -= dt) <= 0) launch(w); S.warns = S.warns.filter(w => w.t > 0); if ((S.beastT -= dt) < 0) { S.beastT = 2.2; const k = ['missile', 'spiky', 'crab', 'missile', 'frog', 'bug'][S.bossN++ % 6]; if (BEASTS[k]) { if (!S.foes.some(f => f.beast && !f.out)) spawnBeast(k); } else warn(k, k === 'missile' ? 'right' : 'top'); } moreDrops(); return; }
  if (S.drill === 'memo') { if (S.maxX > S.nextRoom && S.p.ground) { memoStart(S.rooms++); S.nextRoom = S.maxX + 900; } moreDrops(); return; }
  if (S.drill === 'bells') { if (S.maxX > S.nextRoom && S.p.ground) { roomStart(S.rooms++); S.nextRoom = S.maxX + 900; } moreDrops(); return; }
  if (S.foes.some(f => f.kind === S.drill && !f.out) || S.warns.length) { for (const w of S.warns) if ((w.t -= dt) <= 0) launch(w); S.warns = S.warns.filter(w => w.t > 0); }
  else if ((S.beastT -= dt) < 0) { S.beastT = 2.2; if (BEASTS[S.drill]) spawnBeast(S.drill); else if (S.drill === 'grump') spawnGrump(); else warn(S.drill, 'top'); }
  moreDrops();
}
function spawnGrump() { S.foes.push({ kind: 'grump', x: S.cam + W + 160, y: 220, a: 0, r: 50, hp: 2, life: 1e9, t: 0, wind: 0, throwT: 0, throws: 0, rest: 1.2, flash: 0 }); S.foes.at(-1).hp = 6; Sound.fx.growl(); }
function director(dt) {
  if (S.level) return levelStep(dt);
  S.noteT -= dt; if (S.drill) return drillStep(dt);
  if (S.maxX > S.nextFinal && (S.intro >= INTRO.length || S.maxX > 48000) && !boss()) return finalStart();
  if (S.maxX > S.nextBig && !boss()) return bigStart();
  if (S.maxX > S.nextRoom && !boss() && !S.foes.some(f => f.beast && !f.out) && S.p.ground && Math.abs(S.nextBig - S.maxX) > 700 && Math.abs(S.nextFinal - S.maxX) > 700) { if (S.rooms % 2) memoStart((S.rooms - 1) / 2); else roomStart(S.rooms / 2); S.rooms++; S.nextRoom = S.maxX + [3400, 4600, 5200][S.rooms % 3]; return; }
  const beastly = S.foes.some(f => f.beast && !f.out);
  if (!beastly && !boss() && S.script >= 2) {
    const next = INTRO[S.intro]; if (next && S.maxX > next[1]) { if (S.nextBig - S.maxX > 500 || S.maxX > S.nextBig) { S.intro++; spawnBeast(next[0]); S.threat = Math.max(S.threat, 2.5); S.beastT = rnd(8, 13); } }
    else if (S.intro > 0 && S.nextBig - S.maxX > 900 && (S.beastT -= dt) < 0) { spawnBeast(INTRO[Math.random() * Math.min(S.intro, INTRO.length) | 0][0]); S.beastT = rnd(8, 13); }
  }
  if (S.script === 0 && S.maxX > 1000) { S.script = 1; warn('missile', 'right', true); }
  if (S.script === 1 && S.maxX > 2150) { S.script = 2; warn('spiky', 'top'); S.threat = 4; }
  if (S.maxX > S.nextBoss && S.nextBig - S.maxX > 1500 && Math.abs(S.nextFinal - S.maxX) > 1300) { S.nextBoss = S.maxX + rnd(3600, 5000); if (S.bossN++ % 2) spawnBeast('hydra'); else spawnGrump(); }
  if (S.script >= 2 && !S.crabbed && S.maxX > 3250) { S.crabbed = true; warn('crab', 'top'); S.threat = Math.max(S.threat, 3); }
  if (S.script === 2 && (S.threat -= dt * (boss() ? 0.4 : 1)) < 0) {
    const lvl = hard(), side = Math.random();
    if (Math.random() < 0.55) warn('missile', S.maxX > 6000 && side < 0.2 ? 'left' : S.maxX > 4200 && side < 0.42 ? 'top' : 'right'); else warn(S.crabbed && Math.random() < 0.45 ? 'crab' : 'spiky', 'top');
    S.threat = rnd(0.8, 1.2) * lerp(3.6, 1.35, lvl);
  }
  for (const w of S.warns) if ((w.t -= dt) <= 0) launch(w);
  S.warns = S.warns.filter(w => w.t > 0);
  moreDrops();
}
function moreDrops() {
  while (S.nextDrops < S.cam + W + 200) {
    const y = clamp(S.dropY + rnd(-190, 190), 170, 560), n = 3 + (Math.random() * 3 | 0), bend = rnd(-40, 40);
    for (let i = 0; i < n; i++) S.drops.push({ x: S.nextDrops + i * 58, y: lerp(y, y + bend, i / n) - Math.sin(i / (n - 1) * Math.PI) * 26, s: Math.random() * 9 });
    if (S.level) S.drops = S.drops.filter(d => !(S.level.L.blocks || []).some(b => d.x > b[0] - 20 && d.x < b[1] + 20 && d.y > b[2] - 20 && d.y < b[3] + 15));
    S.dropY = y; S.nextDrops += n * 58 + rnd(260, 480);
  }
}
function lob(f, x0, y0, x1, y1, T) { f.x = x0; f.y = y0; f.vx = (x1 - x0) / T; f.vy = (y1 - y0 - 450 * T * T) / T; }
function newBall(o) { return Object.assign({ kind: 'spiky', x: 0, y: 0, vx: 0, vy: 0, a: 0, r: DRAWINGS.spiky.radius, dir: -1, life: 14, cd: 0 }, o); }
const boss = () => S.foes.find(f => (f.kind === 'grump' || f.kind === 'hydra' || f.kind === 'mage') && !f.out);
const target = () => S.big && S.big.state !== 'out' ? { x: S.big.x, y: S.big.y - (S.big.kind === 'final' ? 285 : 170) } : boss() || S.foes.find(f => f.beast && !f.out && BEASTS[f.kind].aim); // where bounced things fly
// The grump scuttles over the board ahead of the guy and throws balls. Two of them bounced back finish him.
function grumpStep(f, dt) {
  const p = S.p; f.t += dt; f.flash -= dt; f.throwT = Math.max(0, f.throwT - dt * 3.2);
  if (f.out) { f.vy += 1400 * dt; f.x += f.vx * dt; f.y += f.vy * dt; f.a += 5 * dt; return; }
  const leave = f.throws >= 7, tx = leave ? S.cam + W + 700 : S.cam + W - 170 + Math.sin(f.t * 0.9) * 50, ty = clamp(bodyY(p) - 70, 190, 470) + Math.sin(f.t * 1.7) * 70;
  f.x += (tx - f.x) * (1 - Math.exp(-dt * 3.4)); f.y += (ty - f.y) * (1 - Math.exp(-dt * 1.8)); f.a = Math.sin(f.t * 1.7) * 0.08;
  if (leave) { f.wind = 0; if (f.x > S.cam + W + 300) f.life = 0; return; }
  f.rest -= dt; if (f.rest > 0 || f.flash > 0) return;
  f.wind += dt / 0.95;
  if (f.wind >= 1) { f.wind = 0; f.throwT = 1; f.throws++; f.rest = rnd(1, 1.7); const T = 1.15, b = newBall({ thrown: true }); lob(b, f.x + grump.ballAt[0], f.y + grump.ballAt[1], p.x + p.vx * T * 0.85, bodyY(p), T); S.foes.push(b); Sound.fx.whoosh(); }
}
// The crab paddles down onto a line, scuttles at the guy and snips away the line behind him.
// A wall turns him round; a jump on his back finishes him.
const CRAB_FOOT = (DRAWINGS.crab.feet - DRAWINGS.crab.origin[1]) * DRAWINGS.crab.scale;
function crabStep(f, dt) {
  const p = S.p; f.cd -= dt;
  if (f.out) { f.vy += 1500 * dt; f.x += f.vx * dt; f.y += f.vy * dt; f.a += 7 * dt; return; }
  f.near = lerp(f.near || 0, Math.abs(p.x - f.x) < 260 ? 1 : 0, 1 - Math.exp(-dt * 6)); const foot = f.y + CRAB_FOOT;
  if (f.air) {
    f.vy = Math.min(250, f.vy + 700 * dt); f.x += f.vx * dt; f.vx *= Math.exp(-dt * 2); f.a = Math.sin(clock * 5) * 0.12; const fl = floorAt(f.x, foot, 5, f.vy * dt + 2);
    if (fl) { f.y = fl.y - CRAB_FOOT; f.air = false; f.vy = 0; f.dir = p.x < f.x ? -1 : 1; Sound.fx.land(); } else f.y += f.vy * dt;
    return;
  }
  const v = lerp(85, 150, hard()), nx = f.x + f.dir * v * dt, fl = floorAt(nx, foot, v * dt * 2 + 14, v * dt * 2 + 10);
  if (f.cd <= 0) { let wall = null; segs((a, b) => { if (Math.abs(b.y - a.y) > 1.9 * Math.abs(b.x - a.x) && ((a.x + b.x) / 2 - f.x) * f.dir > 10 && ((a.x + b.x) / 2 - f.x) * f.dir < 62 && Math.min(a.y, b.y) < foot - 12 && Math.max(a.y, b.y) > foot - 60) { wall = a; return true; } });
    if (wall) { f.dir *= -1; f.cd = 0.5; divert(wall.x, wall.y); Sound.fx.tock(); return; } }
  if (!fl) { f.air = true; f.vx = f.dir * v; f.vy = 0; return; }
  f.x = nx; f.y = fl.y - CRAB_FOOT; f.a = lerp(f.a, Math.atan(fl.m), 1 - Math.exp(-dt * 12));
  if ((f.snip -= dt) < 0) { f.snip = 0.16; const bx = f.x - f.dir * 44, b = floorAt(bx, foot, 60, 60); if (b) { wipe(bx, b.y, 18); if (Math.random() < 0.5) Sound.fx.snip(); } }
}
function stomp(f) {
  const p = S.p; f.out = true; f.mine = true; f.vx = p.vx * 0.3; f.vy = -260; f.life = 3; p.vy = -780; p.free = 0.45; p.ground = false; p.squash = -0.25; p.air = 0;
  S.diverted++; S.ink = Math.min(INK_MAX, S.ink + 400); S.pows.push({ x: f.x, y: f.y - 50, t: 0, text: 'Squish!', c: BLUE }); dust(f.x, f.y, 10, INK, 220); Sound.fx.boing();
}
function hitGrump(f, n) {
  f.hp -= n; f.flash = n > 2 ? 0.7 : 0.15; if (n > 2 || f.hp <= 0) { f.wind = 0; f.rest = 1.2; S.shake = 0.3; Sound.fx.growl(); } else Sound.fx.tock();
  if (f.hp > 0) { if (n < 3) return; S.pows.push({ x: f.x, y: f.y - 90, t: 0, text: f.hp > 3 ? 'Ouch!' : 'One more!', c: BLUE }); return; }
  f.out = true; f.vx = 180; f.vy = -520; f.mine = true; S.diverted += 3; S.ink = INK_MAX; S.lives = Math.min(3, S.lives + 1); S.pows.push({ x: f.x, y: f.y - 90, t: 0, text: 'Extra life!', c: TEAL });
}
function foeStep(dt) {
  const p = S.p, cy = bodyY(p), gr = target();
  for (const f of [...S.foes]) {
    f.life -= dt;
    if (f.skin === 'pop') { popStep(f, dt); continue; }
    if (f.beast) { beastStep(f, dt); if (mode !== 'play') return; continue; }
    if (f.kind === 'grump') grumpStep(f, dt); else if (f.kind === 'crab') { crabStep(f, dt); if (!f.out && mode === 'play' && !p.ground && p.vy > 40 && Math.abs(p.x - f.x) < 66 && p.y > f.y - 32 && p.y < f.y + 8) stomp(f); } else if (f.kind === 'missile') {
      if (!f.mine) { const d = Math.hypot(p.x - f.x, cy - f.y); if (d > 150) { let da = Math.atan2(cy - f.y, p.x - f.x) - f.a; da = Math.atan2(Math.sin(da), Math.cos(da)); if (Math.abs(da) < 1.5) f.a += clamp(da, -f.turn * dt, f.turn * dt); } }
      else if (gr) { let da = Math.atan2(gr.y - f.y, gr.x - f.x) - f.a; da = Math.atan2(Math.sin(da), Math.cos(da)); f.a += clamp(da, -3.5 * dt, 3.5 * dt); }
      const vx = Math.cos(f.a) * f.v, vy = Math.sin(f.a) * f.v, nx = f.x + vx * dt, ny = f.y + vy * dt, ex = Math.cos(f.a) * DRAWINGS.missile.nose, ey = Math.sin(f.a) * DRAWINGS.missile.nose;
      let hit = null, ht = 2; f.cd = (f.cd || 0) - dt;
      if (f.cd <= 0) segs((a, b) => { const t = cross(f.x, f.y, nx + ex, ny + ey, a, b); if (t !== null && t < ht) { ht = t; hit = [a, b]; } });
      if (hit && f.skin === 'spike' && !f.mine && (hit[0].y > cy + 8 || Math.abs(hit[1].y - hit[0].y) > 1.5 * Math.abs(hit[1].x - hit[0].x))) { wipe(hit[0].x, hit[0].y, 24); f.dead = true; dust(f.x, f.y, 6, INK, 180); Sound.fx.tock(); continue; }
      if (hit && f.skin === 'meteor' && !f.mine && (S.shake = 0.3, Sound.fx.boom(), !isWall(hit))) { wipe(hit[0].x, hit[0].y, 62); f.dead = true; dust(f.x, f.y, 18, '#e8590c', 320); continue; }
      if (hit && f.skin === 'fire' && !f.mine && Math.abs(hit[1].y - hit[0].y) < Math.abs(hit[1].x - hit[0].x)) { ignite(hit[0]); f.dead = true; dust(f.x, f.y, 8, '#e8590c', 200); continue; }
      if (hit) {
        const [a, b] = hit; let tx = b.x - a.x, ty = b.y - a.y; const l = Math.hypot(tx, ty) || 1; tx /= l; ty /= l;
        const dot = Math.cos(f.a) * tx + Math.sin(f.a) * ty; f.a = Math.atan2(2 * dot * ty - Math.sin(f.a), 2 * dot * tx - Math.cos(f.a));
        f.v *= 1.12; f.cd = 0.09; wipe(a.x, a.y, 30); S.pows.push({ x: a.x, y: a.y, t: 0, r: 30, c: TEAL }); Sound.fx.boing();
        if (!f.mine) { f.mine = true; f.life = Math.min(f.life, 3.5); divert(a.x, a.y); }
      } else { f.x = nx; f.y = ny; }
      if ((f.puff -= dt) < 0) { f.puff = 0.055; S.bits.push({ x: f.x - ex * 2.6, y: f.y - ey * 2.6, vx: -vx * 0.08, vy: -vy * 0.08, t: 0.5, m: 0.5, c: f.mine ? TEAL : '#8d979b', r: 5, ring: true }); }
    } else {
      f.vy += 900 * dt; f.cd -= dt; f.x += f.vx * dt; f.y += f.vy * dt; let best = null, bd = f.r;
      if (!(f.mine && f.thrown)) segs((a, b) => { const dx = b.x - a.x, dy = b.y - a.y, t = clamp(((f.x - a.x) * dx + (f.y - a.y) * dy) / (dx * dx + dy * dy || 1), 0, 1), qx = a.x + dx * t, qy = a.y + dy * t, d = Math.hypot(f.x - qx, f.y - qy); if (d < bd) { bd = d; best = [qx, qy]; } });
      if (best) {
        let nx = (f.x - best[0]) / (bd || 1), ny = (f.y - best[1]) / (bd || 1); if (!bd) { nx = 0; ny = -1; }
        f.x = best[0] + nx * f.r; f.y = best[1] + ny * f.r; const vn = f.vx * nx + f.vy * ny;
        if (vn < 0) { const e = vn < -70 ? 0.68 : 0; f.vx -= (1 + e) * vn * nx; f.vy -= (1 + e) * vn * ny; if (landed(f, best[0], best[1], ny, vn)) continue; if (vn < -120) Sound.fx.tock();
          if (f.thrown && !f.mine && Math.abs(nx) > 0.45 && vn < -60 && gr) { f.mine = true; f.life = 2.5; lob(f, f.x, f.y, gr.x, gr.y, 0.7); divert(best[0], best[1]); Sound.fx.boing(); }
          else if (Math.abs(nx) > 0.75 && vn < -60 && f.cd <= 0) { f.dir = Math.sign(nx); f.vx = nx * Math.max(190, Math.abs(f.vx)); f.cd = 0.6; divert(best[0], best[1]); Sound.fx.boing(); } }
        if (ny < -0.5) f.vx += (f.dir * 175 - f.vx) * Math.min(1, dt * 1.6);
      }
      f.a += f.vx / f.r * dt;
    }
    const hx = f.x - p.x, hy = f.y - cy;
    if (!f.mine && !f.dead && mode === 'play' && p.safe <= 0 && (hx / (f.r + 31 + 14 * p.flat)) ** 2 + (hy / (f.r + 31 - 21 * p.flat)) ** 2 < 1) { if (f.kind === 'missile') boom(f, true); hurt(false, Math.sign(-hx) || -1); }
  }
  for (const m of S.foes) if (m.mine && !m.dead && !m.out) for (const o of S.foes) if (o !== m && !o.dead && !o.mine && !m.out && (o.kind === 'tall' ? Math.abs(o.x - m.x) < o.r + m.r && m.y > o.y - 310 && m.y < o.y + 70 : Math.hypot(o.x - m.x, o.y - m.y) < o.r + m.r + 14)) { S.by = m; const pop = m.skin === 'pop', n = pop ? popHurt(m) : 3, end = () => pop ? popEnd(m) : boom(m); if (o.beast && o.kind === 'shark' && o.state === 'stalk') continue; if (o.beast) { end(); knock(o, n > 2 && BEASTS[o.kind].hp ? 5 : n); break; } if (o.kind === 'grump') { end(); hitGrump(o, n); break; } if (pop && o.skin === 'rock' && o.r > 40 && (o.chips = (o.chips || 0) + n) < 5) { end(); Sound.fx.tock(); dust(m.x, m.y, 5, INK, 220); break; } end(); boom(o, pop); S.diverted++; S.pows.push({ x: o.x, y: o.y - 40, t: 0, text: 'Got it!', c: BLUE }); }
  for (const f of S.foes) if (f.kind === 'missile' && f.life <= 0 && !f.dead) boom(f);
  S.foes = S.foes.filter(f => !f.dead && f.life > 0 && (f.y < H + 120 || (f.beast && !f.out && (f.kind === 'shark' || f.kind === 'hydra' || f.kind === 'mage' || f.kind === 'tall' || BEASTS[f.kind].deep || f.y < H + 200))) && f.y > -500 && f.x > S.cam - 400 && f.x < S.cam + W + 500);
}
function cross(x0, y0, x1, y1, a, b) {
  const rx = x1 - x0, ry = y1 - y0, sx = b.x - a.x, sy = b.y - a.y, d = rx * sy - ry * sx; if (Math.abs(d) < 1e-6) return null;
  const t = ((a.x - x0) * sy - (a.y - y0) * sx) / d, u = ((a.x - x0) * ry - (a.y - y0) * rx) / d; return t >= 0 && t <= 1 && u >= -0.05 && u <= 1.05 ? t : null;
}
function divert(x, y) { S.diverted++; S.ink = Math.min(INK_MAX, S.ink + 160); S.pows.push({ x, y: y - 46, t: 0, text: ['Boing!', 'Nope!', 'Denied!', 'Bonk!'][Math.random() * 4 | 0], c: TEAL }); }
function boom(f, keepLines) { f.dead = true; if (!keepLines) wipe(f.x, f.y, 52); S.pows.push({ x: f.x, y: f.y, t: 0, r: 58, c: RED }); dust(f.x, f.y, 16, RED, 330); S.shake = Math.max(S.shake, 0.22); Sound.fx.boom(); }
function dust(x, y, n, c, v) { for (let i = 0; i < n && S.bits.length < 260; i++) { const a = rnd(0, 6.28), s = rnd(0.2, 1) * v, m = rnd(0.3, 0.8); S.bits.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - v * 0.3, t: m, m, c, r: rnd(1.2, 3), g: 500 }); } }

// ---------- the friendly cat ----------
// He waits on a ledge, hops under the guy when he comes near, runs faster and jumps higher with him,
// bats balls and crabs away, takes one hit for him, and springs back up if they fall.
function catStep(dt) {
  const p = S.p, c = S.cat; p.ride = lerp(p.ride, c && c.state === 'ride' ? 1 : 0, 1 - Math.exp(-dt * 12)); if (p.ride < 0.002) p.ride = 0;
  if (!c) { if (!S.big && !S.room && S.cam + W + 160 > S.nextCat) { const x = Math.max(S.nextCat, S.cam + W + 160), y = clamp(p.y, 380, 500); S.strokes.push(ledge(x - 130, x + 130, y)); S.cat = { x, y, state: 'wait', t: 0, u: 0, ph: 0, swat: 0, cd: 0, face: -1, a: 0 }; } return; }
  c.t += dt; c.swat = Math.max(0, c.swat - dt * 3.4); c.cd -= dt;
  if (c.state === 'wait') {
    c.face = p.x < c.x ? -1 : 1; if (Math.abs(p.x - c.x) < 250) { c.state = 'hop'; c.t = 0; c.x0 = c.x; c.y0 = c.y; Sound.fx.meow(); S.pows.push({ x: c.x, y: c.y - 150, t: 0, text: 'Meow!', c: BLUE }); }
    else if (c.x < S.cam - 260) { S.cat = null; S.nextCat = S.maxX + 3500; }
  } else if (c.state === 'hop') {
    const k = Math.min(1, c.t / 0.45); c.u = k; c.x = lerp(c.x0, p.x, k); c.y = lerp(c.y0, p.y, k) - Math.sin(k * 3.14) * 90; c.ph += dt * 9; if (p.vx) c.face = Math.sign(p.vx); if (k >= 1) { c.state = 'ride'; p.squash = 0.2; Sound.fx.drop(3); }
  } else if (c.state === 'ride') {
    const dx = p.x - c.x; c.x = p.x; c.y = p.y; c.u = 1; if (Math.abs(p.vx) > 30) c.face = Math.sign(p.vx); c.ph += p.ground ? Math.abs(dx) / 30 : dt * 3; c.a = lerp(c.a, p.ground ? Math.atan(p.slope || 0) * 0.8 : clamp(p.vy / 1800, -0.35, 0.35) * c.face, 1 - Math.exp(-dt * 10));
    if (c.cd <= 0) for (const f of S.foes) {
      if (f.mine || f.dead || f.out || (f.kind !== 'spiky' && f.kind !== 'crab') || Math.abs(f.x - p.x) > 125 || f.y < p.y - 175 || f.y > p.y + 30) continue;
      c.swat = 1; c.cd = 0.5; c.side = Math.sign(f.x - p.x) || 1; S.diverted++; Sound.fx.boing(); S.pows.push({ x: f.x, y: f.y - 46, t: 0, text: 'Swat!', c: BLUE });
      const gr = target(); f.mine = true; if (f.kind === 'crab') { f.out = true; f.vx = c.side * 420; f.vy = -420; f.life = 3; } else { f.life = 2.5; f.thrown = true; if (gr) lob(f, f.x, f.y, gr.x, gr.y, 0.7); else { f.vx = c.side * 560; f.vy = -420; } } break;
    }
  } else { c.vy += 1300 * dt; c.x += c.vx * dt; c.y += c.vy * dt; c.ph += dt * 9; c.a = clamp(c.vy / 1500, -0.4, 0.5) * c.face; if (c.t > 1.8) { S.cat = null; S.nextCat = S.maxX + rnd(3500, 5000); } }
}
function catLeaves(fell, from) {
  const p = S.p, c = S.cat; Object.assign(c, { state: 'off', t: 0, vx: c.face * 430, vy: -620 }); Sound.fx.meow(); S.shake = 0.25; p.safe = 1.8; p.ground = false;
  if (fell) { p.y = H + 20; p.vy = -1180; p.free = 1; p.air = 0; S.ink = Math.max(S.ink, INK_MAX * 0.5); c.vy = -300; c.y = H + 60; S.pows.push({ x: p.x, y: H - 130, t: 0, text: 'The cat saved you!', c: BLUE }); Sound.fx.boing(); }
  else { p.vy = -420; p.free = 0.3; p.vx = (from || 1) * 160; S.pows.push({ x: p.x, y: bodyY(p) - 70, t: 0, text: 'The cat took the hit!', c: BLUE }); }
}

// ---------- the boss: Big Fuzz ----------
// He stands on the marker tray. His goggle beams bounce off fresh ink, his spiky balls bounce off walls,
// and the top of his goggles can be jumped on. He is not in S.foes; everything about him is in S.big.
const FZ = DRAWINGS.fuzz, TRAY = H - 5, FZ_HP = 60, fz = (x, y) => [(x - FZ.origin[0]) * FZ.scale, (y - FZ.origin[1]) * FZ.scale];
const eyeAt = (b, i) => { const q = fz(...FZ.eyes[i].pupil); return [b.x + q[0] + b.sway * 60, b.y + q[1] + b.duck * 40]; };
const inFuzz = (b, x, y, pad) => ((x - b.x) / (150 + pad)) ** 2 + ((y - (b.y - 138)) / (66 + pad)) ** 2 < 1 || ((x - b.x - 19) / (112 + pad)) ** 2 + ((y - (b.y - 304)) / (46 + pad)) ** 2 < 1;
function bigStart() {
  S.foes = []; S.warns = []; S.arena = S.cam; const a = S.cam;
  S.big = { x: a + W + 230, y: TRAY, hp: FZ_HP, state: 'enter', t: 0, sway: 0, swayV: 0, duck: 0, arm: 0, step: 0, flash: 0, look: [0, 0], n: 0, beam: null, tx: 0, rage: false, hold: 0 };
  S.strokes.push(ledge(a + 20, Math.max(a + W * 0.5, S.p.x + 160), clamp(S.p.ground ? S.p.y + 12 : 470, 380, 520), 13)); S.ink = INK_MAX; S.banner = 2.4; S.dropT = 3; S.tip = 9; Sound.fx.growl(); Sound.fx.warn();
}
function bigNext(b) { b.state = 'walk'; b.t = 0; b.rest = b.rage ? 0.75 : 1.25; b.beam = null; }
function bigStep(dt) {
  const b = S.big, p = S.p, cy = bodyY(p), a = S.arena, fast = b.rage ? 1.3 : 1; b.t += dt; b.flash -= dt;
  const ox = b.x, d = p.x - b.x; let duck = 0, arm = 0;
  if (b.state === 'out') { b.vy += 900 * dt; b.y += b.vy * dt; b.x += 60 * dt; b.spin = (b.spin || 0) + dt * 2.6; if (Math.random() < 0.5) dust(b.x + rnd(-140, 140), b.y - rnd(80, 260), 2, INK, 200); if (b.y > H + 520) bigGone(); return; }
  if (b.state === 'enter') { b.x += (a + W - 250 - b.x) * (1 - Math.exp(-dt * 2.2)); if (b.t > 2.4) bigNext(b); }
  else if (b.state === 'walk') {
    const want = clamp(p.x + (d < 0 ? 470 : -470), a + 190, a + W - 190); b.x += clamp(want - b.x, -150 * fast * dt, 150 * fast * dt);
    if (b.t > b.rest) { const pick = ['beam', 'throw', 'leap']; b.state = pick[b.n++ % 3]; b.t = 0; b.shots = 0; if (b.state === 'leap') { b.from = b.x; Sound.fx.stretch(); } if (b.state === 'beam') Sound.fx.charge(); }
  } else if (b.state === 'throw') {
    arm = 1; const gap = 0.62 / fast, max = b.rage ? 4 : 3; b.hold = b.shots < max ? clamp((b.t - 0.35) * 3, 0, 1) : 0;
    if (b.t > 0.8 + b.shots * gap && b.shots < max) { const s = b.shots % 2 ? 1 : -1, T = 1.2, f = newBall({ thrown: true }); lob(f, b.x + s * 120, b.y - 235, p.x + p.vx * T * 0.7 + rnd(-40, 40), cy, T); S.foes.push(f); b.shots++; b.toss = 1; Sound.fx.whoosh(); }
    if (b.t > 1.1 + max * gap) bigNext(b);
  } else if (b.state === 'leap') {
    const crouch = 1 / fast, T = 1.1;
    if (b.t < crouch) { duck = 1; b.tx = clamp(p.x + p.vx * 0.35, a + 170, a + W - 170); }
    else if (b.t < crouch + T) { const k = (b.t - crouch) / T; if (!b.up) { b.up = Math.max(170, TRAY - 140 - cy + 30); Sound.fx.jump(); } b.x = lerp(b.from, b.tx, k); b.y = TRAY - 4 * b.up * k * (1 - k); wipe(b.x, b.y - 150, 95); }
    else { if (b.up) { b.up = 0; b.y = TRAY; S.shake = 0.5; Sound.fx.boom(); dust(b.x, TRAY - 8, 18, '#9aa4a8', 320); b.duckV = 1; for (let i = 0; i < 2; i++) wipe(a + rnd(60, W - 60), p.y, 28); } duck = 0.8; if (b.t > crouch + T + 1.15 / fast) bigNext(b); }
  } else if (b.state === 'beam') {
    const warm = 1.15 / fast, e = [0, 1].map(i => eyeAt(b, i)), mid = [(e[0][0] + e[1][0]) / 2, (e[0][1] + e[1][1]) / 2];
    if (!b.beam) b.beam = { aim: [p.x, cy], on: false, block: 0, back: 0, ends: [], away: false };
    const m = b.beam; if (b.t < warm - 0.25) m.aim = [lerp(m.aim[0], p.x, 1 - Math.exp(-dt * 9)), lerp(m.aim[1], cy, 1 - Math.exp(-dt * 9))]; else if (m.on && !m.back) m.aim = [m.aim[0] + clamp(p.x - m.aim[0], -110 * dt, 110 * dt), m.aim[1] + clamp(cy - m.aim[1], -110 * dt, 110 * dt)];
    if (b.t > warm && !m.on) { m.on = true; Sound.fx.zap(); }
    m.ends = e.map(q => beamHit(q, m.aim)); const mirror = m.on && !m.back && m.ends.find(q => q.fresh);
    if (m.back) { m.back -= dt; if (m.back <= 0) { bigNext(b); } }
    else if (mirror) { m.back = 0.42; m.at = [mirror.x, mirror.y]; S.diverted++; S.pows.push({ x: mirror.x, y: mirror.y - 46, t: 0, text: 'Right back at you!', c: TEAL }); wipe(mirror.x, mirror.y, 34); Sound.fx.boing(); hitBig(12); }
    else if (m.on) { for (const q of m.ends) { if (q.old) { m.block += dt; if (m.block > 0.12) { wipe(q.x, q.y, 24); m.block = 0; } } if (q.guy) hurt(false, Math.sign(p.x - mid[0]) || -1); } if (b.t > warm + 0.95) bigNext(b); }
  }
  if (S.big !== b || b.state === 'out' || mode !== 'play') return;
  b.arm = lerp(b.arm, arm, 1 - Math.exp(-dt * 9)); if (arm === 0) b.hold = 0; b.toss = Math.max(0, (b.toss || 0) - dt * 4); b.duck = lerp(b.duck, duck, 1 - Math.exp(-dt * 12));
  const vx = (b.x - ox) / dt; if (b.y >= TRAY) b.step += Math.abs(b.x - ox) / 26; b.walk = lerp(b.walk || 0, b.y >= TRAY ? clamp(Math.abs(vx) / 90, 0, 1) : 0, 1 - Math.exp(-dt * 10));
  b.swayV += (-b.sway * 90 - vx * 0.02 - b.swayV * 5) * dt; b.sway = clamp(b.sway + b.swayV * dt, -0.3, 0.3);
  const lk = Math.hypot(p.x - b.x, cy - b.y + 300) || 1; b.look = [lerp(b.look[0], (p.x - b.x) / lk, 0.06), lerp(b.look[1], (cy - b.y + 300) / lk, 0.06)];
  // bounced things hit him; the guy can jump on his goggles
  for (const f of S.foes) if (f.mine && !f.out && !f.dead && inFuzz(b, f.x, f.y, f.r)) { if (f.skin === 'pop') { popEnd(f); hitBig(popHurt(f)); } else { boom(f, true); hitBig(6); } if (S.big.state === 'out') return; }
  const top = b.y - 362 + b.duck * 40;
  if (!p.ground && p.vy > 40 && Math.abs(p.x - b.x - 19) < 140 && p.y > top - 10 && p.y < top + 34 && b.flash <= 0.15) { p.vy = -820; p.free = 0.5; p.air = 0; p.squash = -0.25; p.safe = Math.max(p.safe, 0.5); b.swayV += 4; Sound.fx.boing(); S.pows.push({ x: p.x, y: top - 40, t: 0, text: 'Bonk!', c: BLUE }); hitBig(6); }
  else if (p.safe <= 0 && b.state !== 'enter' && inFuzz(b, p.x, cy, 20)) hurt(false, Math.sign(p.x - b.x) || -1);
}
// How far one goggle beam gets: to the first line, to the guy, or off the board.
function beamHit(e, aim) {
  const p = S.p, cy = bodyY(p), l = Math.hypot(aim[0] - e[0], aim[1] - e[1]) || 1, ux = (aim[0] - e[0]) / l, uy = (aim[1] - e[1]) / l, L = 1700; let t = 1, hit = null;
  segs((a, b) => { const k = cross(e[0], e[1], e[0] + ux * L, e[1] + uy * L, a, b); if (k !== null && k < t) { t = k; hit = a; } });
  const along = (p.x - e[0]) * ux + (cy - e[1]) * uy, off = Math.abs((p.x - e[0]) * uy - (cy - e[1]) * ux), guy = along > 0 && off < 30 * (1 - 0.5 * p.flat) && along < t * L, end = guy ? along - 24 : t * L;
  return { x: e[0] + ux * end, y: e[1] + uy * end, guy, fresh: !guy && hit && S.t - hit.t < 2.6 && hit.t > 0, old: !guy && !!hit };
}
function hitBig(n) {
  const b = S.big; if (b.kind === 'final') return hitFinal(n); if (b.state === 'out') return; b.hp -= n; if (n > 2) { b.flash = 0.6; b.swayV += rnd(-3, 3); S.shake = 0.35; Sound.fx.growl(); dust(b.x, b.y - 160, 16, INK, 320); } else { b.flash = Math.max(b.flash, 0.12); Sound.fx.tock(); }
  if (b.hp <= 0) { b.state = 'out'; b.vy = -620; b.beam = null; b.hp = 0; S.foes = []; S.lives = 3; S.ink = INK_MAX; S.shake = 0.7; S.p.safe = 3; S.diverted += 10; S.won = 3.2; S.strokes.push(ledge(S.arena + 20, S.arena + W + 240, clamp(S.p.y + 60, 330, 540), 9)); Sound.fx.win(); }
  else if (!b.rage && b.hp <= FZ_HP / 2) { b.rage = true; S.lives = Math.min(3, S.lives + 1); S.pows.push({ x: b.x, y: b.y - 400, t: 0, text: 'Now he is mad!', c: RED }, { x: S.p.x, y: 300, t: 0, text: '+1 life', c: TEAL }); }
}
function bigGone() { S.big = null; if (S.level) return clearLevel(); S.beastT = 7; S.nextBig = S.maxX + 17000; S.nextBoss = S.maxX + 3000; S.nextDrops = Math.max(S.nextDrops, S.p.x + 500); S.threat = 4; }

function step(dt) {
  S.t += dt; penStep(dt); guyStep(dt); portalStep(dt); if (mode !== 'play') return;
  if (S.big) { S.banner -= dt; S.tip -= dt; bigDrops(dt); if (S.big.kind === 'final') finalStep(dt); else bigStep(dt); if (mode !== 'play') return; } else if (S.room) { roomStep(dt); S.noteT -= dt; } else director(dt);
  if (S.level) { levelWorld(dt); if (mode !== 'play') return; } gunStep(dt); burnStep(dt); catStep(dt); palStep(dt); sunStep(dt); cast3Step(dt); giverStep(dt); cast4Step(dt); waterStep(dt); axeStep(dt); cast7Step(dt); if (mode !== 'play') return; icyStep(dt); gooStep(dt); lavaStep(dt); if (mode !== 'play') return; liftStep(dt); S.won = Math.max(0, (S.won || 0) - dt); foeStep(dt); if (mode !== 'play') return;
  if (S.big && S.big.state !== 'out') S.p.x = clamp(S.p.x, S.arena + 34, S.arena + W - 34);
  const p = S.p, cy = bodyY(p);
  S.comboT -= dt; if (S.comboT < 0) S.combo = 0;
  S.drops = S.drops.filter(d => { if (Math.hypot(d.x - p.x, d.y - cy) < 54) { S.ink = Math.min(INK_MAX, S.ink + 210); Sound.fx.drop(S.combo++); S.comboT = 1.2; dust(d.x, d.y, 5, TEAL, 120); return false; } return d.x > S.cam - 100; });
  worldFx(dt);
  if ((!S.big || S.big.state === 'out') && !(S.room && S.room.open < 1)) S.cam = Math.max(0, lerp(S.cam, p.x - W * 0.36 + clamp(p.vx * 0.12, -40, 60), 1 - Math.exp(-dt * 5)));
}
function worldFx(dt) {
  for (const s of S.strokes) for (const q of s.pts) if (q.on && S.t - q.t > s.life) q.on = false;
  S.strokes = S.strokes.filter(s => s === S.cur || s.hide || (s.pts.some(q => q.on) && s.pts[s.pts.length - 1].x > S.cam - 700));
  for (const b of S.bits) { b.t -= dt; b.vy += (b.g || 0) * dt; b.x += b.vx * dt; b.y += b.vy * dt; } S.bits = S.bits.filter(b => b.t > 0);
  for (const q of S.pows) q.t += dt; S.pows = S.pows.filter(q => q.t < (q.text ? 0.9 : 0.35)); S.shake = Math.max(0, S.shake - dt);
}

// ---------- drawing with a marker ----------
function path(pts, closed, jit = 0, seed = 0) {
  const P = jit && !calm ? pts.map((q, i) => [q[0] + hash(i + boil * 17, seed) * jit, q[1] + hash(i + boil * 17, seed + 5) * jit]) : pts, n = P.length;
  g.beginPath();
  if (closed) { g.moveTo((P[n - 1][0] + P[0][0]) / 2, (P[n - 1][1] + P[0][1]) / 2); for (let i = 0; i < n; i++) { const q = P[(i + 1) % n]; g.quadraticCurveTo(P[i][0], P[i][1], (P[i][0] + q[0]) / 2, (P[i][1] + q[1]) / 2); } g.closePath(); }
  else { g.moveTo(P[0][0], P[0][1]); for (let i = 1; i < n - 1; i++) g.quadraticCurveTo(P[i][0], P[i][1], (P[i][0] + P[i + 1][0]) / 2, (P[i][1] + P[i + 1][1]) / 2); g.lineTo(P[n - 1][0], P[n - 1][1]); }
}
function ink(pts, w = 3.6, color = INK, closed = false, seed = 1, jit = 0.45) { path(pts, closed, jit, seed); g.strokeStyle = color; g.lineWidth = w; g.stroke(); }
function sharp(pts, w, color, seed) { g.beginPath(); pts.forEach((q, i) => { const x = q[0] + (calm ? 0 : hash(i + boil * 17, seed) * 0.5), y = q[1] + (calm ? 0 : hash(i + boil * 17, seed + 5) * 0.5); i ? g.lineTo(x, y) : g.moveTo(x, y); }); g.strokeStyle = color; g.lineWidth = w; g.stroke(); }
const bez = (a, b, c, d) => Array.from({ length: 11 }, (_, i) => { const t = i / 10, u = 1 - t; return [0, 1].map(k => u * u * u * a[k] + 3 * u * u * t * b[k] + 3 * u * t * t * c[k] + t * t * t * d[k]); });

const G = DRAWINGS.guy, local = pts => pts.map(q => [(q[0] - G.origin[0]) * G.scale, (q[1] - G.origin[1]) * G.scale]);
const guy = Object.fromEntries(Object.entries(G).filter(([k]) => !['scale', 'origin', 'feet', 'handL', 'handR'].includes(k)).map(([k, v]) => [k, local(v)]));
guy.handL = G.handL.map(local); guy.handR = G.handR.map(local);

const SOLE = 5;
function drawGuy() {
  g.save(); g.translate(0, -SOLE); guyInk(); g.restore();
}
function guyInk() {
  const p = S.p, cy = bodyY(p), moving = p.ground && Math.abs(p.vx) > 25, air = !p.ground && mode === 'play';
  if (p.safe > 0 && mode === 'play' && Math.floor(clock * 14) % 2) g.globalAlpha = 0.35;
  const bob = moving ? Math.abs(Math.sin(p.run)) * 4 : Math.sin(clock * 2.6) * 0.8, lean = clamp(p.vx / RUN, -1, 1) * (p.ground ? 0.1 : 0.16);
  // legs: the drawn hips and feet, swung by the run
  const face = Math.abs(p.vx) > 40 ? Math.sign(p.vx) : 0;
  [['legL', 0, -1], ['legR', Math.PI, 1]].forEach(([k, ph, out]) => {
    const L = guy[k], hip = [p.x + L[0][0], cy + L[0][1] - bob - 3];
    if (p.ride > 0.5) { const f = S.cat ? S.cat.face : 1, sw = Math.sin((S.cat ? S.cat.ph : 0) * 2 + ph) * 3, kx = p.x + f * (4 + out * 7), ky = hip[1] + 11, ex = kx - f * 3 + sw, ey = ky + 13; if (out * f > 0) { ink([[p.x + f * 6, hip[1]], [kx, ky], [ex, ey]], 3.8, INK, false, 3, 0.3); sharp([[ex, ey], [ex + f * 10, ey + 1]], 3.8, INK, 4); } return; }
    if (!moving && !air) { const foot = (G.feet - G.origin[1]) * G.scale; ink([hip, ...L.slice(1).map(q => [p.x + q[0], lerp(hip[1], p.y, clamp((q[1] - L[0][1]) / (foot - L[0][1]), 0, 1))])], 3.8, INK, false, k.length + ph, 0.3); return; }
    const a = p.run + ph, s = face || 1; let fx, fy;
    if (air) { fx = p.x + out * 11 + Math.sin(a) * 7; fy = p.y - 3 + Math.cos(a) * 5 + clamp(-p.vy * 0.045, -7, 34); } else { fx = p.x + Math.cos(a) * (17 + 26 * p.tall) * s + out * 3; fy = p.y - Math.max(0, Math.sin(a)) * 13 + (p.slope || 0) * Math.cos(a) * 17 * s; }
    const kx = (hip[0] + fx) / 2 + s * (5 + 9 * p.tall), ky = (hip[1] + fy) / 2, d = face || out;
    ink([hip, [kx, ky], [fx, fy]], 3.8, INK, false, 3 + ph, 0.3); sharp([[fx, fy], [fx + d * 10, fy + (p.slope || 0) * d * 10 * (air ? 0 : 1)]], 3.8, INK, 4);
  });
  // body, as drawn
  const pull = p.grab && p.grab.hit, st = pull ? 0.42 : air ? clamp(Math.abs(p.vy) / 2600, 0, 0.26) : 0, sq = p.squash, va = pull ? Math.atan2(p.vy, p.vx) : Math.PI / 2;
  g.save(); g.translate(p.x, cy - bob + sq * 30); g.rotate(lean);
  g.rotate(va); g.scale(1 + st, 1 - st * 0.55); g.rotate(-va); g.scale((1 + sq * 0.6) * (1 + 0.55 * p.flat) * (1 - 0.1 * p.tall), (1 - sq) * (1 - 0.54 * p.flat) * (1 + 0.1 * p.tall));
  // free arm behind
  if (!p.grab && mode === 'title') { g.save(); const s0 = guy.armL[0]; g.translate(s0[0], s0[1]); g.rotate(air ? 0.75 + Math.sin(clock * 26) * 0.35 : moving ? Math.sin(p.run) * 0.34 + 0.12 : Math.sin(clock * 2.6) * 0.04); g.translate(-s0[0], -s0[1]);
  ink(guy.armL, 3.4, INK, false, 11, 0.3); guy.handL.forEach((h, i) => ink(h, 3.4, INK, false, 12 + i, 0.3)); g.restore(); }
  Chalk.body = true; path(guy.body, true, 0.4, 2); g.fillStyle = '#fff'; g.fill(); g.strokeStyle = INK; g.lineWidth = 3.4; g.stroke();
  if (crowned) { Chalk.body = false; g.save(); g.translate(2, Math.min(...guy.body.map(q => q[1])) + 5); crownShape(0.78); g.restore(); Chalk.body = true; }
  // face looks where the marker goes
  const fear = p.fear, fx = p.look * 3.2 - 0.6; g.translate(fx, 0);
  const mouthY = guy.mouth.reduce((a, q) => a + q[1], 0) / guy.mouth.length, mouthX = guy.mouth.reduce((a, q) => a + q[0], 0) / guy.mouth.length;
  g.save(); g.translate(mouthX, mouthY); const ms = mode === 'title' ? 1 : lerp(0.72, 1.16, fear) + (fear > 0.6 ? Math.sin(clock * 38) * 0.04 : 0); g.scale(lerp(0.94, 1.03, fear), ms); g.translate(-mouthX, -mouthY); ink(guy.mouth, 3.2, INK, true, 7, 0.35 + fear * 0.4); g.restore();
  const brow = mode === 'title' ? 0 : lerp(1.6, -3.2, fear); g.save(); g.translate(0, brow); ink(guy.browL, 3.2, INK, false, 8, 0.3); ink(guy.browR, 3.2, INK, false, 9, 0.3); g.restore();
  for (const [k, e] of [['eyeL', guy.eyeL], ['eyeR', guy.eyeR]]) {
    const cx = e.reduce((a, q) => a + q[0], 0) / e.length, ey = e.reduce((a, q) => a + q[1], 0) / e.length;
    if (p.hurt > 0) { sharp([[cx - 5, ey - 5], [cx + 5, ey + 5]], 3, INK, 1); sharp([[cx + 5, ey - 5], [cx - 5, ey + 5]], 3, INK, 2); continue; }
    g.save(); g.translate(cx, ey); g.scale(1, p.blink < 0 ? 0.15 : lerp(1, 1.18, fear)); g.translate(-cx, -ey); path(e, true); g.fillStyle = INK; g.fill(); g.restore();
  }
  Chalk.body = false; if (S.smudges.length) drawSmudges(); g.restore();
  if (!p.grab && mode !== 'title') drawHeldGun(p.x - 33, cy - bob - 4);
  if (p.grab) { // the free hand, thrown across the board
    const h = p.grab, k = h.hit ? 1 : h.out, ax = p.x - 38, ay = cy - bob, ex = lerp(ax, h.x, k), ey = lerp(ay, h.y, k), a = Math.atan2(ey - ay, ex - ax), n = h.hit ? 0 : 16 * Math.sin(k * 3.1), ux = Math.cos(a), uy = Math.sin(a), L = Math.hypot(ex - ax, ey - ay);
    ink(Array.from({ length: 15 }, (_, i) => { const t = i / 14, w = Math.sin(t * 9 - clock * 30) * n * Math.sin(t * 3.14); return [ax + ux * L * t - uy * w, ay + uy * L * t + ux * w]; }), 3.2, INK, false, 40, 0.3);
    for (let i = -1; i <= 1; i++) ink([[ex, ey], [ex + ux * 4 - uy * i * 8, ey + uy * 4 + ux * i * 8], [ex + ux * 15 - uy * i * 9, ey + uy * 15 + ux * i * 9]], 3.3, INK, false, 41 + i, 0.2);
  }
  // the drawing arm: a rubber hose from his shoulder to the marker
  const c = Math.cos(lean), s = Math.sin(lean), sh = guy.armR[0], ry = sh[1] * (1 - 0.54 * p.flat) - bob, sx = p.x + sh[0] * c - ry * s * 0.4, sy = cy + ry + sh[0] * s, [tx, ty0] = p.tip, lift = mouse.down && S.ink > 0 ? 0 : 5, ty = ty0 - lift + SOLE;
  const dir = Math.atan2(ty - sy, tx - sx); let want = Math.cos(dir) >= 0 ? dir - Math.PI / 2 : dir + Math.PI / 2; want += Math.cos(dir) >= 0 ? -0.35 : 0.35;
  let da = want - p.axis; da = Math.atan2(Math.sin(da), Math.cos(da)); p.axis += da * 0.18;
  const ax = Math.cos(p.axis), ay = Math.sin(p.axis); let px = -ay, py = ax; if (px * Math.cos(dir) + py * Math.sin(dir) < 0) { px = -px; py = -py; }
  const hx = tx + ax * 25 - px * 11, hy = ty + ay * 25 - py * 11, d = Math.hypot(hx - sx, hy - sy), arch = 34 * Math.exp(-d / 190) + 7;
  const arm = bez([sx, sy], [sx + (hx - sx) * 0.18 + 5, sy + (hy - sy) * 0.18 - arch * 1.35], [hx - px * Math.min(34, d * 0.35), hy - py * Math.min(34, d * 0.35) - arch * 0.7], [hx, hy]);
  ink(arm, lerp(3.6, 2.7, clamp(d / REACH, 0, 1)), INK, false, 14, 0.3);
  // the marker
  g.save(); g.translate(tx, ty); g.rotate(p.axis); g.lineWidth = 2.6; g.strokeStyle = INK;
  const tipC = S.pen ? penColor(S.pen) : TEAL; g.fillStyle = tipC; g.beginPath(); g.moveTo(0, -2); g.lineTo(7, -3.4); g.lineTo(7, 3.4); g.lineTo(0, 2); g.closePath(); g.fill();
  const lvl = S.ink / INK_MAX;
  if (Chalk.on) { const l = 16 + 28 * lvl; g.fillStyle = tipC; g.beginPath(); g.roundRect(0, -5.5, Math.max(l, 32), 11, 3); g.fill(); } // on the chalkboard it is a stick of chalk that gets shorter
  else { g.fillStyle = '#fff'; g.beginPath(); g.roundRect(7, -5.5, 41, 11, 2); g.fill(); g.stroke(); g.fillStyle = tipC; g.fillRect(43, -5.5, 6, 11); g.globalAlpha *= 0.75; g.fillRect(10, 1, 30 * lvl, 3); } g.restore();
  // three fingers wrapped round it
  for (let i = -1; i <= 1; i++) ink([[hx, hy], [hx + ax * i * 6.5 + px * 3, hy + ay * i * 6.5 + py * 3], [hx + ax * i * 7.5 + px * 11, hy + ay * i * 7.5 + py * 11], [hx + ax * i * 6.6 + px * 17.5, hy + ay * i * 6.6 + py * 17.5]], 3.2, INK, false, 15 + i, 0.2);
  g.globalAlpha = 1;
}

function drawLines() {
  for (const s of S.strokes) {
    if (s.hide) continue; const col = s.color; g.lineCap = 'round';
    // whole stretches in one path, so the marker looks wet and even; the dying tail thins out piece by piece
    let run = [];
    const flush = () => { if (run.length > 1) { ink(run, 7, col, false, s.seed, 0.55); path(run); g.strokeStyle = 'rgba(255,255,255,.2)'; g.lineWidth = 2.2; g.stroke(); } run = []; };
    for (let i = 0; i < s.pts.length; i++) {
      const q = s.pts[i], left = s.life - (S.t - q.t);
      if (!q.on) { flush(); continue; }
      if (left > 1.7) { run.push([q.x, q.y]); continue; }
      flush(); const n = s.pts[i + 1]; if (n && n.on) { const k = clamp(left / 1.7, 0, 1); g.globalAlpha = 0.25 + 0.75 * k; g.beginPath(); g.moveTo(q.x, q.y); g.lineTo(n.x, n.y); g.strokeStyle = col; g.lineWidth = 1.5 + 5.5 * k * (0.7 + 0.3 * hash(i, 2)); g.stroke(); g.globalAlpha = 1; if (left - 1.7 > -0.03) run = [[n.x, n.y]]; }
    }
    flush();
  }
}
const toGame = D => q => [(q[0] - D.origin[0]) * D.scale, (q[1] - D.origin[1]) * D.scale];
const B = DRAWINGS.spiky, ball = { body: B.ball.map(toGame(B)), spikes: B.spikes.map(l => l.map(toGame(B))), shine: B.shine.map(toGame(B)) };
function drawBall(color) {
  ball.spikes.forEach((l, i) => { g.beginPath(); l.forEach((q, k) => k ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1])); g.fillStyle = '#fff'; g.fill(); sharp(l, 2.8, color, i); });
  path(ball.body, true, 0.5, 2); g.fillStyle = color; g.fill(); g.strokeStyle = color; g.lineWidth = 2; g.stroke(); ink(ball.shine, 1.8, 'rgba(255,255,255,.75)', false, 3, 0);
}
const Q = DRAWINGS.grump, qG = toGame(Q), grump = { body: Q.body.map(qG), mouth: Q.mouth.map(qG), teeth: Q.teeth.map(qG), ballAt: qG(Q.ballAt) };
for (const k of ['horns', 'eyes', 'armL', 'armR', 'legs']) grump[k] = Q[k].map(l => l.map(qG));
const about = (o, a, fn) => { g.save(); g.translate(o[0], o[1]); g.rotate(a); g.translate(-o[0], -o[1]); fn(); g.restore(); };
function drawGrump(f) {
  const dead = f.out, wind = f.wind, c = f.flash > 0 ? RED : INK, shake = wind > 0.6 && !calm ? rnd(-1.5, 1.5) : 0;
  g.save(); g.translate(f.x + shake, f.y); g.rotate(f.a + (dead ? 0 : Math.sin(clock * 5) * 0.03));
  grump.legs.forEach((l, i) => about(l[0], dead ? Math.sin(clock * 30 + i * 2) * 0.6 : Math.sin(clock * 13 + i * 1.9) * 0.3, () => ink(l, 3.6, c, false, 30 + i, 0.3)));
  const up = dead ? Math.sin(clock * 28) * 0.7 : wind * 0.55 - f.throwT * 1.5; // forks lift the ball, then fling it
  about(grump.armL[0][0], up + Math.sin(clock * 5) * 0.08, () => grump.armL.forEach((l, i) => { ink(l, i ? 4 : 3.6, c, false, 40 + i, 0.3); }));
  about(grump.armR[0][0], -up + Math.sin(clock * 5 + 1) * 0.08, () => grump.armR.forEach((l, i) => { ink(l, i ? 4 : 3.6, c, false, 50 + i, 0.3); }));
  grump.horns.forEach((l, i) => { path(l, false, 0.3, i); g.fillStyle = '#fff'; g.fill(); g.strokeStyle = c; g.lineWidth = 3.4; g.stroke(); });
  path(grump.body, true, 0.4, 5); g.fillStyle = '#fff'; g.fill(); g.strokeStyle = c; g.lineWidth = 3.6; g.stroke();
  grump.eyes.forEach((l, i) => { const x = i ? 9 : -9, y = -20; if (dead || f.flash > 0) { sharp([[x - 5, y - 5], [x + 5, y + 5]], 3, c, 1); sharp([[x + 5, y - 5], [x - 5, y + 5]], 3, c, 2); } else { g.beginPath(); l.forEach((q, k) => k ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1])); g.closePath(); g.fillStyle = c; g.fill(); } });
  g.save(); g.translate(0, 9); g.scale(1, 1 + wind * 0.35 + f.throwT * 0.6); g.translate(0, -9); path(grump.mouth, true, 0.4, 7); g.save(); g.clip(); sharp(grump.teeth, 1.6, c, 8); g.restore(); g.strokeStyle = c; g.lineWidth = 2.8; path(grump.mouth, true, 0.4, 7); g.stroke(); g.restore();
  if (wind > 0.02 && !dead) { g.translate(grump.ballAt[0], grump.ballAt[1] + Math.sin(clock * 8) * 2); g.rotate(clock * 5); g.scale(Math.min(1, wind * 2.5), Math.min(1, wind * 2.5)); drawBall(INK); }
  g.restore();
}
const C = DRAWINGS.crab, cG = toGame(C), crab = Object.fromEntries(['body', 'mouth', 'hook', 'armL', 'clawL', 'armR', 'clawR'].map(k => [k, C[k].map(cG)]));
crab.stalks = C.stalks.map(l => l.map(cG)); crab.legs = C.legs.map(l => l.map(cG));
function drawCrab(f) {
  const w = f.out ? 26 : f.air ? 18 : 15, t = clock * w, mad = f.near || 0;
  g.save(); g.translate(f.x, f.y - (f.air || f.out ? 0 : 4 + Math.abs(Math.sin(t)) * 1.6)); g.rotate(f.a); if (f.out) g.scale(1, 0.7);
  crab.legs.forEach((l, i) => about(l[0], Math.sin(t + i * 2.2) * (f.air || f.out ? 0.5 : 0.28), () => sharp(l, 3.4, INK, 60 + i)));
  const claw = (arm, c, side, ph) => about(arm[0], side * (0.1 + mad * 0.35) + Math.sin(clock * 6 + ph) * 0.12, () => {
    ink(arm, 3.2, INK, false, 64 + ph, 0.3); const o = arm[arm.length - 1], snap = Math.pow(Math.abs(Math.sin(clock * (5 + mad * 9) + ph)), 3);
    g.save(); g.translate(o[0], o[1]); g.rotate(side * snap * 0.35); g.scale(1.25, 1.25 - snap * 0.3); g.translate(-o[0], -o[1]); path(c, true, 0.3, 66); g.fillStyle = '#fff'; g.fill(); g.strokeStyle = INK; g.lineWidth = 2.6; g.stroke(); g.restore(); });
  claw(crab.armL, crab.clawL, 1, 0); claw(crab.armR, crab.clawR, -1, 1.7);
  crab.stalks.forEach((l, i) => about(l[0], Math.sin(clock * 7 + i) * 0.1 + clamp((S.p.x - f.x) / 900, -0.25, 0.25), () => { ink(l, 3.2, INK, false, 70 + i, 0.2); const e = l[2]; g.beginPath(); g.ellipse(e[0], e[1], 4, 3.4, 0, 0, 7); g.fillStyle = INK; g.fill(); }));
  path(crab.body, true, 0.4, 6); g.fillStyle = '#fff'; g.fill(); g.strokeStyle = INK; g.lineWidth = 3.6; g.stroke();
  ink(crab.mouth, 2.5, INK, false, 72, 0.3); ink(crab.hook, 2, INK, false, 73, 0.2);
  g.restore();
}
const tips = l => l.flatMap(q => q[2] ? [q, q] : [q]), F = l => tips(l).map(q => fz(q[0], q[1]));
const fuzz = { fur: F(FZ.fur), tuft: F(FZ.tuft), mouth: F(FZ.mouth), dots: FZ.dots.map(q => fz(...q)),
  eyes: FZ.eyes.map(e => ({ base: fz(...e.base), pupil: fz(...e.pupil), stalk: e.stalk.map(F), rim: F(e.rim), lens: F(e.lens), glint: F(e.glint) })),
  arms: FZ.arms.map(a => ({ at: fz(...a.at), line: F(a.line) })), legs: FZ.legs.map(l => ({ leg: l.leg.map(F), shoe: F(l.shoe), marks: l.marks.map(F), laces: l.laces.map(F) })) };
fuzz.fill = [...fuzz.fur, ...fuzz.tuft.slice(0, -3).reverse()];
function drawFuzz(b) {
  const c = b.flash > 0 && Math.floor(clock * 16) % 2 ? RED : INK, out = b.state === 'out', air = b.y < TRAY - 2 && !out, beam = b.beam, charge = beam && !beam.on ? clamp(b.t / 1.1, 0, 1) : beam ? 1 : 0;
  g.save(); g.translate(b.x, b.y); if (out) { g.translate(0, -170); g.rotate(b.spin || 0); g.translate(0, 170); }
  const bob = Math.sin(clock * 3) * 2 + Math.abs(Math.sin(b.step * 3.14)) * -7 * b.walk, sink = b.duck * 34, up = bob + sink;
  // sneakers
  fuzz.legs.forEach((l, i) => {
    const ph = b.step * 3.14 + i * 3.14, sx = (b.walk || 0) * Math.cos(ph) * 20, sy = -(b.walk || 0) * Math.max(0, Math.sin(ph)) * 20 + (air ? Math.sin(clock * 14 + i * 2) * 7 + 10 : 0) + (out ? Math.sin(clock * 24 + i * 2) * 14 : 0);
    l.leg.forEach((q, k) => ink(q.map((w, n) => { const t = n / (q.length - 1); return [w[0] + sx * t, lerp(w[1] + up, w[1] + sy, t)]; }), 4, c, false, 80 + i * 3 + k, 0.3));
    g.save(); g.translate(sx, sy); path(l.shoe, true, 0.3, 84 + i); g.fillStyle = '#fff'; g.fill(); g.strokeStyle = c; g.lineWidth = 4; g.stroke(); l.marks.forEach((q, k) => ink(q, 3.2, c, false, 86 + k, 0.2)); l.laces.forEach(q => sharp(q, 6, c, 89)); g.restore();
  });
  g.translate(0, up); g.scale(1 + b.duck * 0.05, 1 - b.duck * 0.07);
  // goggles on their stalks, behind the fur
  fuzz.eyes.forEach((e, i) => { g.save(); g.translate(e.base[0], e.base[1]); g.rotate(b.sway + Math.sin(clock * 2.2 + i) * 0.02 + (out ? Math.sin(clock * 20 + i) * 0.2 : 0)); g.translate(-e.base[0], -e.base[1]);
    g.beginPath(); g.moveTo(e.stalk[0][0][0], e.stalk[0][0][1]); g.lineTo(e.stalk[1][0][0], e.stalk[1][0][1]); g.lineTo(e.stalk[1].at(-1)[0], e.stalk[1].at(-1)[1]); g.lineTo(e.stalk[0].at(-1)[0], e.stalk[0].at(-1)[1]); g.fillStyle = '#fff'; g.fill();
    e.stalk.forEach((q, k) => ink(q, 4, c, false, 90 + k, 0.3)); path(e.rim, true, 0.5, 92 + i); g.fillStyle = '#fff'; g.fill(); g.strokeStyle = c; g.lineWidth = 4.2; g.stroke();
    path(e.lens, true, 0.4, 94 + i); if (charge) { g.fillStyle = `rgba(210,50,60,${0.12 + charge * 0.45})`; g.fill(); } g.lineWidth = 3.6; g.stroke(); ink(e.glint, 2.6, c, false, 96, 0.3);
    const x = e.pupil[0] + b.look[0] * 17, y = e.pupil[1] + b.look[1] * 17, R = 14.5 * (1 - charge * 0.25);
    if (out || b.flash > 0.25) { sharp([[x - 13, y - 13], [x + 13, y + 13]], 5, c, 1); sharp([[x + 13, y - 13], [x - 13, y + 13]], 5, c, 2); } else { g.beginPath(); g.arc(x, y, R, 0, 7); g.fillStyle = c; g.fill(); g.beginPath(); g.arc(x + 3, y - 5, 5, 0, 7); g.fillStyle = '#fff'; g.fill(); }
    g.restore(); });
  // fur
  path(fuzz.fill, true, 1.3, 98); g.fillStyle = '#fff'; g.fill(); path(fuzz.fur, false, 1.3, 98); g.strokeStyle = c; g.lineWidth = 4.2; g.stroke(); ink(fuzz.tuft, 4.2, c, false, 99, 1);
  // face
  fuzz.dots.forEach((q, i) => { g.beginPath(); g.ellipse(q[0] + b.look[0] * 3, q[1] + b.look[1] * 2, 3.8, b.flash > 0 ? 1 : 4.8, 0.4, 0, 7); g.fillStyle = c; g.fill(); });
  const mo = fuzz.mouth[0], big = b.rage ? 1.35 : 1, open = 1 + (b.state === 'leap' || b.arm > 0.5 ? 0.5 : 0) + (out ? 1 : 0); g.save(); g.translate(15, -144); g.scale(big, big * open); g.translate(-15, 144); path(fuzz.mouth, true, 0.4, 100); g.fillStyle = c; g.fill(); g.restore();
  // arms: up in the air when he throws
  fuzz.arms.forEach((a, i) => { const s = i ? 1 : -1, lift = out ? 2 + Math.sin(clock * 22) * 0.5 : b.arm * 2.75 * (1 - b.toss * 0.45) + (air ? 1.6 : 0) + Math.sin(clock * 3 + i) * 0.06; g.save(); g.translate(a.at[0] + s * b.arm * 58, a.at[1] - b.arm * 14); g.rotate(-s * lift); g.scale(1 + b.arm * 0.25, 1 + b.arm * 0.25); g.translate(-a.at[0], -a.at[1]); path(a.line, false, 0.4, 101 + i); g.fillStyle = '#fff'; g.fill(); g.strokeStyle = c; g.lineWidth = 3.8; g.stroke(); g.restore(); });
  if (b.hold > 0 && b.toss <= 0.1) { const s = b.shots % 2 ? 1 : -1; g.save(); g.translate(s * 120, -235); g.scale(b.hold, b.hold); g.rotate(clock * 4); drawBall(INK); g.restore(); }
  g.restore();
}
function drawBeams(b) {
  const m = b.beam; if (!m || !m.ends.length) return;
  m.ends.forEach((q, i) => { const e = eyeAt(b, i), w = calm ? 0 : rnd(-1.5, 1.5);
    if (m.back) { const at = m.at; g.strokeStyle = TEAL; g.lineWidth = 9 + w; g.beginPath(); g.moveTo(at[0], at[1]); g.lineTo(e[0], e[1]); g.stroke(); g.strokeStyle = '#fff'; g.lineWidth = 3; g.stroke(); return; }
    g.beginPath(); g.moveTo(e[0], e[1]); g.lineTo(q.x, q.y);
    if (!m.on) { g.setLineDash([10, 14]); g.lineDashOffset = -clock * 120; g.strokeStyle = 'rgba(210,50,60,.75)'; g.lineWidth = 2.5; g.stroke(); g.setLineDash([]); }
    else { g.strokeStyle = 'rgba(210,50,60,.25)'; g.lineWidth = 20 + w * 2; g.stroke(); g.strokeStyle = RED; g.lineWidth = 9 + w; g.stroke(); g.strokeStyle = '#fff'; g.lineWidth = 3; g.stroke(); for (let k = 0; k < 6; k++) { const a = rnd(0, 6.3); sharp([[q.x, q.y], [q.x + Math.cos(a) * 16, q.y + Math.sin(a) * 16]], 2.5, RED, k); } } });
}
const K = DRAWINGS.cat, kG = l => tips(l).map(toGame(K)), cat = { body: kG(K.body), tail: kG(K.tail), stripes: K.stripes.map(kG), head: kG(K.head), ears: K.ears.map(kG), eyes: K.eyes.map(kG), nose: toGame(K)(K.nose), mouth: K.mouth.map(kG), feet: K.feet.map(kG) };
function drawCat(c) {
  const p = S.p, ride = c.state === 'ride', off = c.state === 'off' || c.state === 'hop', air = off || (ride && !p.ground), run = ride && p.ground && Math.abs(p.vx) > 25, u = c.u, a = c.ph * 3.14 / 1.6;
  const lift = 28 * u + (ride ? TALL * p.tall - 22 * p.flat : 0), bob = run ? Math.sin(a * 2) * 3 : Math.sin(clock * 2.4) * 0.7;
  g.save(); g.translate(c.x, c.y - SOLE); if (ride && !air) g.rotate(c.a * 0.5); else if (air) { g.translate(0, -50); g.rotate(c.a); g.translate(0, 50); } g.scale(c.face, 1);
  if (u < 0.5) cat.feet.forEach((f, i) => { path(f, true, 0.3, 110 + i); g.fillStyle = '#fff'; g.fill(); g.strokeStyle = INK; g.lineWidth = 3.4; g.stroke(); });
  else {
    // the legs he did not have to draw: soft tubes with his rounded paws. Far pair first, near pair on top.
    const legs = [[46, -56, 0.9, 1, 0], [-22, -44, 3.6, -1, 0], [36, -52, 0, 1, 1], [-34, -44, 2.8, -1, 1]];
    for (const [hx, hy, ph, fr, near] of legs) {
      const top = hy + 28 - lift - bob, sw = near && fr > 0 ? c.swat : 0; let fx, fy, tilt = 0;
      if (air) { const reach = off || p.vy < 0 ? 1 : 0.35; fx = hx + fr * (30 * reach + 4) + near * 4; fy = Math.min(0, top + 34 + (1 - reach) * 14); tilt = fr * 0.35 * reach; }
      else if (run) { const q = a + ph; fx = hx + Math.cos(q) * 25; fy = -Math.max(0, Math.sin(q)) * 17; tilt = Math.sin(q) > 0 ? 0.4 : 0; }
      else { fx = hx + (near ? 3 : -3); fy = 0; }
      if (sw) { const s = c.side === c.face ? 1 : -1; fx = lerp(fx, hx + s * 62, Math.sin(sw * 3.14)); fy = lerp(fy, top - 18, Math.sin(sw * 3.14)); tilt = -0.6; }
      const kx = (hx + fx) / 2 + (fr > 0 ? 5 : -7) * (sw ? 0 : 1), ky = (top + fy) / 2, w = lerp(15, 11, clamp(lift / 190, 0, 1)), leg = [[hx, top], [kx, ky], [fx, fy - 6]];
      ink(leg, w, INK, false, 112, 0.2); ink(leg, w - 6.6, '#fff', false, 112, 0.2);
      g.save(); g.translate(fx + 3, fy - 5); g.rotate(tilt); path([[-9, -4], [2, -6.5], [11, -4], [13, 1], [10, 5], [-6, 5], [-10, 2]], true, 0.3, 113); g.fillStyle = '#fff'; g.fill(); g.strokeStyle = INK; g.lineWidth = 3.2; g.stroke(); g.restore();
    }
  }
  g.translate(0, -lift - bob); if (run) { g.translate(0, -40); g.rotate(Math.sin(a * 2 + 0.8) * 0.045); g.translate(0, 40); }
  // the tail bends more the farther it is from the body
  const base = cat.tail[0], wag = (run ? 0.35 : air ? 0.5 : 0.22), T = cat.tail.map(q => { const d = Math.hypot(q[0] - base[0], q[1] - base[1] - 4), r = Math.sin(clock * (run ? 11 : 3) - d * 0.045) * wag * clamp(d / 50, 0, 1) - (air ? 0.3 : 0), x = q[0] - base[0], y = q[1] - base[1]; return [base[0] + x * Math.cos(r) - y * Math.sin(r), base[1] + x * Math.sin(r) + y * Math.cos(r)]; });
  path(T, false, 0.3, 114); g.fillStyle = '#fff'; g.fill(); g.strokeStyle = INK; g.lineWidth = 3.5; g.stroke();
  path(cat.body, true, 0.4, 115); g.fillStyle = '#fff'; g.fill(); g.strokeStyle = INK; g.lineWidth = 3.6; g.stroke(); cat.stripes.forEach((l, i) => ink(l, 2.8, INK, false, 116 + i, 0.3));
  // head
  const n = cat.nose; g.save(); g.translate(n[0], n[1] + 20); g.rotate((run ? Math.sin(a * 2 + 2) * 0.06 : Math.sin(clock * 1.7) * 0.04) - (air ? 0.12 : 0)); g.translate(-n[0], -n[1] - 20);
  cat.ears.forEach((l, i) => { path(l, false, 0.3, 120 + i); g.fillStyle = '#fff'; g.fill(); g.strokeStyle = INK; g.lineWidth = 3.2; g.stroke(); });
  path(cat.head, true, 0.4, 122); g.fillStyle = '#fff'; g.fill(); g.strokeStyle = INK; g.lineWidth = 4.4; g.stroke();
  cat.eyes.forEach((l, i) => ink(l, 4, INK, false, 123 + i, 0.2)); g.beginPath(); g.ellipse(n[0], n[1], 4, 3.3, 0, 0, 7); g.fillStyle = INK; g.fill(); cat.mouth.forEach((l, i) => ink(l, 2.5, INK, false, 125 + i, 0.2)); g.restore();
  g.restore();
}
const M = DRAWINGS.missile, toM = q => { const x = (q[0] - M.origin[0]) * M.scale, y = (q[1] - M.origin[1]) * M.scale, c = Math.cos(-M.turn), s = Math.sin(-M.turn); return [x * c - y * s, x * s + y * c]; };
const rocket = { hull: M.hull.map(toM), lines: M.lines.map(l => l.map(toM)), dots: M.dots.map(toM), flame: M.flame.map(toM), ember: M.ember.map(toM), at: toM(M.flameAt) };
function drawFoe(f) {
  if (f.beast) return drawBeast(f);
  if (f.skin === 'pop') return drawPop(f);
  if (f.skin) return f.skin === 'spike' || f.skin === 'blade' ? drawSpike(f) : drawSkin(f);
  if (f.kind === 'grump') return drawGrump(f);
  if (f.kind === 'crab') return drawCrab(f);
  g.save(); g.translate(f.x, f.y); g.rotate(f.a);
  if (f.kind === 'missile') { // his drawing, with the flames flickering from the nozzle
    const col = f.mine ? TEAL : INK, hot = f.mine ? TEAL : RED, fl = calm ? 0 : Math.sin(clock * 31 + f.v), sway = calm ? 0 : Math.sin(clock * 23 + f.v) * 0.07;
    g.save(); g.translate(rocket.at[0], rocket.at[1]); g.transform(1 + fl * 0.13, sway, 0, 1 - fl * 0.05, 0, 0); g.translate(-rocket.at[0], -rocket.at[1]);
    path(rocket.flame, false, 0.9, 3); g.fillStyle = '#fff'; g.fill(); g.strokeStyle = hot; g.lineWidth = 2.6; g.stroke(); ink(rocket.ember, 2.3, hot, false, 6, 0.9); g.restore();
    path(rocket.hull, false, 0.4, 1); g.fillStyle = '#fff'; g.fill(); g.strokeStyle = col; g.lineWidth = 3.4; g.stroke(); rocket.lines.forEach((l, i) => ink(l, 2.6, col, false, i + 20, 0.3));
    g.fillStyle = col; for (const d of rocket.dots) { g.beginPath(); g.arc(d[0], d[1], 1.4, 0, 7); g.fill(); }
  } else drawBall(f.mine ? TEAL : INK);
  g.restore();
}
function text(s, x, y, size, color, rot = 0, align = 'left') { g.save(); g.translate(x, y); g.rotate(rot); g.font = `${size}px "Gochi Hand","Comic Sans MS",cursive`; g.textAlign = align; g.fillStyle = color; g.fillText(Chalk.words(s), 0, 0); g.restore(); }

function board() {
  // wall, then the white board with its shine and the ghosts of old lessons
  g.fillStyle = Chalk.on ? ' #2e2721' : '#aeb9bd'; g.fillRect(-20, -offY - 20, W + 40, innerHeight / scale + 40);
  if (Chalk.on) Chalk.back(-20, 0, W + 40, H, S.cam); else { g.fillStyle = '#fdfefe'; g.fillRect(-20, 0, W + 40, H);
  const sh = g.createLinearGradient(0, 0, W, H); sh.addColorStop(0, 'rgba(205,218,224,.34)'); sh.addColorStop(0.3, 'rgba(255,255,255,0)'); sh.addColorStop(0.62, 'rgba(255,255,255,0)'); sh.addColorStop(1, 'rgba(196,210,217,.32)'); g.fillStyle = sh; g.fillRect(-20, 0, W + 40, H); }
  g.save(); g.translate(-S.cam, 0);
  const c0 = Math.floor(S.cam / 620) - 1, c1 = Math.ceil((S.cam + W) / 620);
  for (let c = c0; c <= c1; c++) { const x = c * 620 + hash(c, 1) * 130 + 300, y = 200 + (hash(c, 2) + 1) * 190; g.globalAlpha = 0.075; const kind = ((c % 5) + 5) % 5;
    if (kind === 0) { for (const o of [0, 44]) { sharp([[x + o, y], [x + o + 3, y + 130]], 6, BLUE, c); sharp([[x - 44, y + 42 + o], [x + 88, y + 40 + o]], 6, BLUE, c + 1); } text('x', x + 8, y + 74, 50, RED); text('o', x - 36, y + 36, 50, INK); text('o', x + 52, y + 122, 50, INK); }
    else if (kind === 1) text('7 x 8 = 54 ?', x, y, 58, INK, -0.05); else if (kind === 2) { g.strokeStyle = '#5f7680'; g.lineCap = 'round'; for (let i = 0; i < 5; i++) { g.lineWidth = 34; g.beginPath(); g.moveTo(x - 90, y + i * 30); g.quadraticCurveTo(x, y + i * 30 - 26, x + 120, y + i * 30 + 6); g.globalAlpha = 0.028; g.stroke(); } }
    else if (kind === 3) text('DO NOT ERASE', x - 60, y, 54, RED, 0.03); else text('a² + b² = c²', x, y, 56, BLUE, 0.04); }
  g.globalAlpha = 1; g.restore();
}
function notes() {
  if (S.level) return drawLevelBack(); if (mode === 'title' || S.practice) return;
  text('Hold the mouse button', 610, 250, 34, BLUE, -0.03); text('and draw him a floor!', 624, 288, 34, BLUE, -0.03); ink([[690, 306], [680, 350], [640, 400], [588, 446]], 4, BLUE, false, 30); sharp([[612, 442], [584, 450], [592, 420]], 4, BLUE, 31);
  text('Missile! Draw a wall', 1250, 170, 34, RED, 0.02); text('to bounce it away.', 1258, 208, 34, RED, 0.02);
  text('He has a gun! F shoots at the mouse.', 1010, 640, 32, BLUE, 0.02); text('Shots bounce off your lines.', 1020, 676, 32, BLUE, 0.02);
  text('Ink drops refill the marker.', 1720, 640, 32, TEAL, -0.02);
  if (S.cat && S.cat.state === 'wait') text('A friendly cat! Go hop on.', S.cat.x, S.cat.y - 165, 32, BLUE, -0.02, 'center');
  text('He is stretchy! W: long legs', 1700, 130, 34, BLUE, -0.02); text('S: pancake', 1716, 168, 34, BLUE, -0.02);
  text('Crab! He snips your line.', 3480, 640, 34, RED, -0.02); text('Jump on his back!', 3500, 676, 34, RED, -0.02);
  text('He throws! Draw a wall', 5400, 640, 34, RED, 0.02); text('and send it back at him.', 5408, 676, 34, RED, 0.02);
  text('Falling? Right-click a line', 2960, 170, 34, BLUE, 0.02); text('and he grabs it from far away!', 2966, 208, 34, BLUE, 0.02);
  text('Spiky balls roll on your lines.', 2330, 150, 34, RED, -0.02); text('Jump them or block them!', 2345, 188, 34, RED, -0.02);
}
function frame() {
  g.setTransform(dpr * scale, 0, 0, dpr * scale, 0, 0); g.lineCap = g.lineJoin = 'round';
  g.translate(0, offY); const k = calm ? 0 : S.shake * 26; if (k) g.translate(rnd(-k, k), rnd(-k, k));
  if (zoom > 1.001) { const cx = W / 2, cy = H * 0.45, px = S.p.x - S.cam, py = bodyY(S.p), t = (zoom - 1) / (TZ - 1); g.translate(lerp(px, cx, t), lerp(py, cy, t)); g.scale(zoom, zoom); g.translate(-px, -py); }
  board();
  g.save(); g.translate(-S.cam, 0); drawScenery(); notes(); drawPortals(); drawLines(); drawIcy(); drawGoo(); drawBurn(); drawSuns(); drawGiver(); drawWater(); if (S.room) drawRoom();
  for (const d of S.drops) { const b = Math.sin(clock * 3 + d.s) * 3; g.save(); g.translate(d.x, d.y + b); path([[0, -15], [6, -5], [10, 3], [7, 11], [0, 14], [-7, 11], [-10, 3], [-6, -5]], true, 0.4, d.s); g.fillStyle = TEAL; g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 2.4; g.beginPath(); g.arc(-1, 4, 5, 1.8, 3.1); g.stroke(); g.restore(); }
  for (const b of S.bits) { if (b.coin) { drawCoin(b); continue; } g.globalAlpha = b.t / b.m * (b.ring ? 0.7 : 1); g.beginPath(); g.arc(b.x, b.y, b.ring ? b.r * (2.2 - b.t / b.m) : b.r, 0, 7); if (b.ring) { g.strokeStyle = b.c; g.lineWidth = 1.8; g.stroke(); } else { g.fillStyle = b.c; g.fill(); } } g.globalAlpha = 1;
  if (S.big) { if (S.big.kind === 'final') drawFinal(S.big); else drawFuzz(S.big); if (S.big.state === 'leap' && S.big.t < 1.6) { const x = S.big.tx, y = TRAY - 6; sharp([[x - 26, y - 34], [x, y - 6], [x + 26, y - 34]], 7, RED, 1); sharp([[x - 26, y - 62], [x, y - 34], [x + 26, y - 62]], 7, RED, 2); } }
  g.save(); g.beginPath(); g.rect(S.cam - 60, -300, W + 120, H + 303); g.clip(); S.foes.forEach(drawFoe); g.restore(); drawBoat(); if (S.cat) drawCat(S.cat); drawPal(); drawLiftBack(); if (!S.ban) drawGuy(); drawAxe(); drawWind(); drawDizzy(); drawLift(); drawLava(); if (S.big && S.big.kind !== 'final') drawBeams(S.big);
  drawEraser();
  for (const q of S.pows) { if (q.text) { g.globalAlpha = clamp((0.9 - q.t) * 3, 0, 1); text(q.text, q.x, q.y - q.t * 40, 40, q.c, -0.1, 'center'); } else { const r = q.r * (0.5 + q.t * 2.6); g.globalAlpha = 1 - q.t / 0.35; for (let i = 0; i < 9; i++) { const a = i * 0.698 + q.x; sharp([[q.x + Math.cos(a) * r * 0.55, q.y + Math.sin(a) * r * 0.55], [q.x + Math.cos(a) * r, q.y + Math.sin(a) * r]], 4, q.c, i); } } g.globalAlpha = 1; }
  g.restore(); if (Chalk.on) Chalk.grain(-20, 0, W + 40, H, S.cam);
  // aluminium frame and tray, or wood round the chalkboard
  if (mode !== 'title') {
    const fr = (y, h) => { const m = g.createLinearGradient(0, y, 0, y + h); m.addColorStop(0, '#eef2f3'); m.addColorStop(0.45, '#c4ccd0'); m.addColorStop(1, '#8e999e'); g.fillStyle = m; g.fillRect(-30, y, W + 60, h); };
    if (Chalk.on) woodFrame(); else { fr(-14, 14); fr(H - 4, 26); g.fillStyle = 'rgba(40,55,62,.16)'; g.fillRect(-30, H + 22, W + 60, 7); }
    hud();
  }
  // where the mouse is when it is farther than his arm
  if (mode === 'play' && mouse.seen) { const mx = mouse.x / scale, my = mouse.y / scale - offY; if (Math.hypot(mx + S.cam - S.p.tip[0], my - S.p.tip[1]) > 26) { g.strokeStyle = 'rgba(11,143,138,.55)'; g.lineWidth = 2.5; g.beginPath(); g.arc(mx, my, 8, 0, 7); g.stroke(); } }
}
function woodFrame() { // colours go through Chalk.tint, so they are written with a space in front, which it leaves alone
  for (const [y, h] of [[-14, 14], [H - 4, 26]]) { const m = g.createLinearGradient(0, y, 0, y + h); m.addColorStop(0, ' #a87a4c'); m.addColorStop(0.35, ' #8a5f38'); m.addColorStop(1, ' #5d3d22'); g.fillStyle = m; g.fillRect(-30, y, W + 60, h); g.fillStyle = ' #4b3019'; g.globalAlpha = 0.35; for (let i = 0; i < 40; i++) { const x = ((i * 137.5 - S.cam) % (W + 200) + W + 200) % (W + 200) - 100; g.fillRect(x, y + 3 + (i * 7 % (h - 6)), 60 + i * 13 % 90, 1); } g.globalAlpha = 1; }
  const c0 = Math.floor(S.cam / 430), c1 = Math.ceil((S.cam + W) / 430); for (let c = c0; c <= c1; c++) { const x = c * 430 + 120 + hash(c, 4) * 90 - S.cam, l = 26 + hash(c, 5) * 9; g.fillStyle = ' ' + ['#f1efe5', '#62dccb', '#ff7d7a', '#8dbcff', '#ffe08a'][((c % 5) + 5) % 5]; g.beginPath(); g.roundRect(x, H + 1, l, 8, 3); g.fill(); } // sticks of chalk on the tray
}
function hud() {
  // lives are little heads
  for (let i = 0; i < 3; i++) { g.save(); g.translate(44 + i * 52, 42); g.scale(0.5, 0.5); g.globalAlpha = i < S.lives ? 1 : 0.16; Chalk.body = true; path(guy.body, true); g.fillStyle = '#fff'; g.fill(); g.strokeStyle = INK; g.lineWidth = 5.5; g.stroke(); for (const e of [guy.eyeL, guy.eyeR]) { path(e, true); g.fillStyle = INK; g.fill(); } ink(guy.mouth, 5, INK, true, 1, 0); Chalk.body = false; g.restore(); }
  // ink left, as a marker
  const x = 202, y = 30, w = 210, l = S.ink / INK_MAX, low = l < 0.18; g.lineWidth = 3; g.strokeStyle = low && Math.floor(clock * 6) % 2 ? RED : INK; g.fillStyle = '#fff'; g.beginPath(); g.roundRect(x, y, w, 24, 5); g.fill(); g.fillStyle = low ? RED : TEAL; g.fillRect(x + 5, y + 5, (w - 10) * l, 14); g.beginPath(); g.roundRect(x, y, w, 24, 5); g.stroke();
  g.fillStyle = low ? RED : TEAL; g.beginPath(); g.moveTo(x + w + 2, y + 6); g.lineTo(x + w + 16, y + 9); g.lineTo(x + w + 16, y + 15); g.lineTo(x + w + 2, y + 18); g.fill();
  if (S.dry > 0) text('Marker is dry! Let go to refill', x, y + 54, 26, RED);
  bigHud(); roomHud(); penHud(); axeHud(); drawBan();
  if (S.level) levelHud(); else text(feet() + ' ft', W - 26, 56, 46, INK, 0, 'right'); if (!S.level) text(S.diverted + ' diverted', W - 26, 88, 27, TEAL, 0, 'right');
  for (const w of S.warns) { if (Math.floor(w.t * 9) % 2) continue; const yy = clamp(bodyY(S.p), 60, H - 60); let q = w.side === 'right' ? [W - 46, yy] : w.side === 'left' ? [46, yy] : [clamp((w.kind !== 'missile' ? w.x : S.p.x + 160) - S.cam, 40, W - 40), 130]; text('!', q[0], q[1] + 24, 96, RED, 0, 'center'); }
}
function bigHud() {
  const b = S.big;
  if (b) { const w = 300, x = W / 2 - w / 2 + 30, y = 70; text(b.kind === 'final' ? 'Final boss' : 'Big Fuzz', x - 14, y + 21, 32, RED, 0, 'right'); g.fillStyle = '#fff'; g.strokeStyle = INK; g.lineWidth = 3; g.beginPath(); g.roundRect(x, y, w, 24, 5); g.fill(); g.fillStyle = RED; g.fillRect(x + 5, y + 5, (w - 10) * b.hp / (b.kind === 'final' ? FB_HP : FZ_HP), 14); g.beginPath(); g.roundRect(x, y, w, 24, 5); g.stroke();
    if (S.banner > 0) { g.globalAlpha = clamp(S.banner * 2, 0, 1); text(b.kind === 'final' ? 'The final boss!' : 'Boss fight!', W / 2, 230, 118, RED, -0.04, 'center'); g.globalAlpha = 1; }
    else if (b.kind === 'final') { if (S.noteT > 0) text(S.note, W / 2, 142, 34, BLUE, 0, 'center'); }
    else if (S.tip > 0 && b.state !== 'out') { text('When his goggles glow, draw a fresh line in the beam.', W / 2, 140, 32, BLUE, 0, 'center'); text('Bounce his balls back, or jump on his goggles!', W / 2, 176, 32, BLUE, 0, 'center'); } }
  if (!b && S.noteT > 0) { g.font = '34px "Gochi Hand","Comic Sans MS",cursive'; const w = g.measureText(S.note).width + 30; g.fillStyle = 'rgba(253,254,254,.86)'; g.beginPath(); g.roundRect(W / 2 - w / 2, 90, w, 44, 12); g.fill(); text(S.note, W / 2, 122, 34, RED, 0, 'center'); }
  if (S.won > 0) { text('Wiped off the board!', W / 2, 220, 92, TEAL, -0.03, 'center'); text(S.level ? 'The board is yours.' : 'All lives back. Keep running!', W / 2, 272, 38, INK, -0.02, 'center'); }
}
const feet = () => Math.max(0, Math.floor((S.maxX - 250) / 60));

// ---------- screens ----------
const TZ = 3.3; let last = 0, acc = 0;
function show(m) { mode = m; for (const id of ['title', 'over', 'pause', 'win', 'map', 'clear', 'zoo']) $(id).classList.toggle('on', id === m); document.body.classList.toggle('menu', m !== 'play'); if (m !== 'play') { mouse.down = false; for (const k in keys) keys[k] = false; } }
function start(e, practice) { Sound.init(); if (practice) newGame({ x: practice === 'final' ? 32940 : practice === 'fuzz' ? 9600 : 3000, lives: 3, diverted: 0, practice }); else if (mode === 'over' || mode === 'win' || S.practice || S.level) newGame(); Sound.pause(false); show('play'); document.activeElement.blur(); }
function pause() { if (mode === 'play') { show('pause'); Sound.pause(true); } else if (mode === 'pause') { show('play'); Sound.pause(false); document.activeElement.blur(); } }
const retry = () => S.drill || (S.practice === 'final' || S.maxX > 32940 ? 'final' : 'fuzz');
function winGame() {
  if (S.level) return clearLevel();
  const f = feet(), t = Math.round(S.t); if (!S.practice && f > best) { best = f; try { localStorage.setItem('mp-best', f); } catch {} }
  $('ws').textContent = `Time: ${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}. Things diverted: ${S.diverted}.`; show('win'); Sound.pen(0); Sound.fx.win();
}
function gameOver(fell) {
  if (banned(fell)) return;
  $('again').textContent = S.level ? 'Try again' : 'Run from the start';
  if (S.level) { const L = S.level.L; $('oh').textContent = fell ? 'He fell off the line!' : S.eraser && S.p.x < S.eraser.x + 520 ? 'Rubbed out!' : 'Wiped out!'; $('os').textContent = `Level ${S.level.i + 1}: ${L.name}`; $('ob').textContent = L.len ? `He got ${Math.min(99, Math.round(100 * S.maxX / L.len))}% of the way.` : ''; $('boss2').textContent = 'Level map'; show('over'); Sound.pen(0); Sound.fx.end(); return; }
  const f = feet(), rec = !S.practice && f > best; if (rec) { best = f; try { localStorage.setItem('mp-best', f); } catch {} }
  $('oh').textContent = fell ? 'He fell off the line!' : 'Wiped out!'; $('os').textContent = S.drill ? `You diverted or beat ${S.diverted}.` : S.big && S.big.kind === 'final' ? `The final boss has ${Math.ceil(100 * S.big.hp / FB_HP)}% left.` : S.practice ? (S.big ? `Big Fuzz has ${Math.ceil(100 * S.big.hp / FZ_HP)}% left.` : 'You beat Big Fuzz!') : `He ran ${f} ft and diverted ${S.diverted}.`; $('ob').textContent = S.practice ? 'Practice runs do not count for your best.' : rec ? 'New best run!' : `Best run: ${best} ft`;
  $('boss2').textContent = S.drill ? 'Practice again' : retry() === 'final' ? 'Fight the final boss' : 'Fight the boss'; show('over'); Sound.pen(0); Sound.fx.end();
}
function loop(now) {
  const dt = Math.min(0.05, (now - last) / 1000 || 0); last = now; tick(dt); frame(); requestAnimationFrame(loop);
}
function tick(dt) {
  clock += dt; boil = Math.floor(clock * 7) % 4;
  zoom = mode === 'title' ? TZ : lerp(zoom, 1, 1 - Math.exp(-dt * 7));
  if (mode === 'play') { acc += dt; while (acc >= STEP && mode === 'play') { step(STEP); acc -= STEP; } Sound.pen(mouse.down && S.ink > 0 ? S.p.pen : 0); }
  else if (mode === 'ban') banStep(dt);
  else if (mode === 'over' || mode === 'win' || mode === 'clear') { worldFx(dt); if (mode !== 'over' && S.bits.length < 150) for (let i = 0; i < 2; i++) S.bits.push({ x: S.cam + rnd(0, W), y: -20, vx: rnd(-50, 50), vy: rnd(60, 160), t: 4, m: 4, c: [TEAL, RED, BLUE, '#ffd84d'][Math.random() * 4 | 0], r: rnd(3, 6), g: 60 }); }
}

// ---------- input ----------
const map = { KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right', Space: 'jump', KeyW: 'tall', ArrowUp: 'tall', KeyS: 'flat', ArrowDown: 'flat', KeyE: 'grab', KeyF: 'shoot' };
const press = k => { if (k === 'jump' && !keys.jump && S) S.p.buffer = 0.13; keys[k] = true; };
addEventListener('keydown', e => {
  if (e.code === 'KeyM' && !e.repeat) Sound.toggleMusic();
  if ((e.code === 'KeyP' || e.code === 'Escape') && !e.repeat) pause();
  if (mode === 'title' || mode === 'over') { if (e.code === 'Enter' && !e.repeat && e.target.tagName !== 'BUTTON') { if (S.level) startLevel(S.level.i); else start(); } return; }
  if (mode === 'play' && map[e.code]) { press(map[e.code]); e.preventDefault(); }
});
addEventListener('keyup', e => { if (map[e.code]) keys[map[e.code]] = false; });
const aim = e => { mouse.x = e.clientX; mouse.y = e.clientY; mouse.seen = true; };
addEventListener('pointermove', e => { if (!e.target.closest || !e.target.closest('#touch')) aim(e); });
// A second mouse button never sends its own pointerdown, so read the buttons from every event.
const buttons = e => { if (mode !== 'play') { mouse.down = false; return; } const b = e.type === 'pointercancel' ? 0 : e.buttons; if (!(b & 1)) mouse.lift = false; if (!(mouse.dry || mouse.lift) || !(b & 1)) mouse.down = !!(b & 1); if (e.pointerType === 'mouse' && !!(b & 2) !== mouse.right) keys.grab = mouse.right = !!(b & 2); };
cv.addEventListener('pointerdown', e => {
  if (e.pointerType === 'touch' && mode === 'play') { $('touch').classList.add('on'); aim(e); const x = e.clientX / scale + S.cam, y = e.clientY / scale - offY, [sx, sy] = shoulder(); if (Math.hypot(x - sx, y - sy) < REACH) S.p.tip = [x, y]; }
  if (penClick(e)) return; aim(e); buttons(e);
});
for (const t of ['pointermove', 'pointerup', 'pointercancel']) addEventListener(t, e => { if (!e.target.closest || !e.target.closest('#touch')) buttons(e); });
addEventListener('contextmenu', e => e.preventDefault());
addEventListener('blur', () => mode === 'play' && pause()); document.addEventListener('visibilitychange', () => document.hidden && mode === 'play' && pause());
$('touch').querySelectorAll('button').forEach(b => { b.addEventListener('pointerdown', e => { e.preventDefault(); press(b.dataset.k); }); for (const t of ['pointerup', 'pointerleave', 'pointercancel']) b.addEventListener(t, () => keys[b.dataset.k] = false); });
$('start').onclick = start; $('again').onclick = e => S.level ? startLevel(S.level.i) : start(e); document.querySelectorAll('[data-try]').forEach(b => b.onclick = e => start(e, b.dataset.try));
$('boss2').onclick = e => S.level ? openMap() : start(e, retry()); $('levels').onclick = openMap; $('portals').onclick = () => startLevel(LV.findIndex(L => L.portals)); $('back').onclick = $('back2').onclick = $('home').onclick = toTitle; $('zoob').onclick = () => show('zoo'); $('next').onclick = () => startLevel(S.level.i + 1); $('redo').onclick = () => startLevel(S.level.i); $('tomap').onclick = openMap; $('leave').onclick = () => S.level ? openMap() : toTitle(); $('resume').onclick = pause; $('again2').onclick = start;
$('keep').onclick = () => { S.practice = false; show('play'); document.activeElement.blur(); };

function toTitle() { newGame(); Sound.pause(false); show('title'); }
function boot(d) { newGame(d && d.x ? d : null); if (d && d.x) show('pause'); if (!window.__manual) requestAnimationFrame(loop); }
const hot = window.claude && window.claude.hot;
if (hot && hot.snapshot) hot.snapshot(() => !S.level && (mode === 'play' || mode === 'pause') ? { x: S.p.x, lives: S.lives, diverted: S.diverted } : {});
if (hot && hot.ready) hot.ready(boot); else boot(hot && hot.data);
