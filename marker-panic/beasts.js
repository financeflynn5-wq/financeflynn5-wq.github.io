'use strict';
// The creatures cut from Flynn's pencil drawings. A beast's x, y is the centre of its body; every drawing but the hydra faces left.
const sheets = {}; // the same picture in ink, in red (hurt) and in teal (bounced)
{
  const im = new Image();
  im.onload = () => { sheets.ink = im; for (const [k, c] of [['red', '#d2323c'], ['teal', '#0b8f8a'], ['fire', '#e8590c']]) { const q = document.createElement('canvas'); q.width = im.width; q.height = im.height; const x = q.getContext('2d'); x.drawImage(im, 0, 0); x.globalCompositeOperation = 'lighten'; x.fillStyle = c; x.fillRect(0, 0, q.width, q.height); x.globalCompositeOperation = 'destination-in'; x.drawImage(im, 0, 0); sheets[k] = q; } Chalk.sprites(im, [['red', '#d2323c'], ['teal', '#0b8f8a'], ['fire', '#e8590c']], sheets); };
  im.src = 'sprites.png';
}
function part(name, at, rot = 0, tone = 'ink') { // draws one part, turned about `at`
  const s = sheets[tone], m = SPR[name]; if (!s) return; g.save(); if (rot) { g.translate(at[0], at[1]); g.rotate(rot); g.translate(-at[0], -at[1]); } g.drawImage(s, m[0], m[1], m[2], m[3], m[4], m[5], m[2] / 2, m[3] / 2); g.restore();
}
const BEASTS = {
  shark: { rx: 120, ry: 34, r: 44, tip: 'Shark! Run when you see the red arrows.', life: 16 },
  horse: { rx: 80, ry: 46, r: 46, tip: 'That horse kicks comets! Bounce one back.', life: 14 },
  dino: { rx: 92, ry: 62, r: 62, foot: 112, tip: 'A dinosaur! Walls stop him cold.', life: 26 },
  beast: { rx: 96, ry: 44, r: 56, foot: 75, tip: 'He smashes walls! Hold W so he runs between your legs.', life: 26 },
  tall: { rx: 40, ry: 165, r: 46, up: 130, tip: 'He pulls your lines down! Watch the red arrows and shoot him.', life: 30 },
  mage: { rx: 58, ry: 160, r: 90, tip: 'Fire burns your lines! Bounce it back at him.', life: 1e9 },
  hydra: { rx: 135, ry: 85, r: 95, tip: 'Hydra! Bounce a dart back for each head.', life: 1e9 },
};
function spawnBeast(kind) {
  const B = BEASTS[kind], f = { kind, beast: true, hp: 3, r: B.r, life: B.life, t: 0, a: 0, vx: 0, vy: 0, cd: 0, ph: 0, flash: 0, dir: -1, air: true, n: 0, x: S.cam + W + 190, y: 240 };
  if (kind === 'shark') { f.state = 'stalk'; f.y = H + 6; }
  if (kind === 'horse') { f.y = 128; f.rest = 1; }
  if (kind === 'hydra') { f.y = H - 282 + 300; f.hp = 9; f.heads = [0, 0, 0]; f.rest = 2; f.x = S.cam + W + 200; }
  if (kind === 'tall') { f.y = H - 214; f.hp = 15; f.rest = 1.2; f.oy = -140; }
  if (kind === 'mage') { f.y = H + 230; f.hp = 6; f.rest = 1.5; f.x = S.cam + W - 130; }
  if (DRAW[kind]) castSpawn(f); S.foes.push(f); if (!S.seen[kind]) { S.seen[kind] = true; S.note = B.tip; S.noteT = 6; } Sound.fx.growl(); return f;
}
function knock(f, n = 3) { // bounced things and jumps count 3, a shot 1, a shot that bounced 2
  if (BEASTS[f.kind] && BEASTS[f.kind].wet && !(S.by && S.by.wet)) return dry(f);
  if (BEASTS[f.kind] && BEASTS[f.kind].room && !f.caught) { Sound.fx.tock(); if (!(f.nope > S.t)) { f.nope = S.t + 1.6; say(f.x, f.y - 70, 'Draw all around him!', 'teal'); } return; }
  const was = Math.ceil(f.hp / 3); f.hp -= n * (f.soft || 1); if (n < 3 && f.hp > 0) { f.flash = 0.15; Sound.fx.tock(); dust(f.x, f.y, 4, INK, 160); if (Math.ceil(f.hp / 3) === was) return; }
  f.flash = 0.6; S.shake = 0.3; Sound.fx.growl(); dust(f.x, f.y, 12, INK, 280);
  if (f.kind === 'hydra' && f.hp > 0) { const left = Math.ceil(f.hp / 3); f.heads = [0, 1, 2].map(i => i < 3 - left ? 1 : 0); f.rest = 1.3; f.wind = 0; S.pows.push({ x: f.x, y: f.y - 120, t: 0, text: left + (left > 1 ? ' heads left!' : ' head left!'), c: BLUE }); return; }
  if (f.kind === 'tall') { f.stag = 0.5; if (f.hand && !f.hand.hit) f.hand = null; f.rest = Math.max(f.rest, 0.7); if (f.hp > 0) return; f.vx = 60; f.vy = -300; S.lives = Math.min(3, S.lives + 1); S.pows.push({ x: f.x, y: f.y - 200, t: 0, text: 'Extra life!', c: TEAL }); f.out = f.mine = true; f.life = 3; S.diverted += 3; return; }
  if (f.kind === 'mage' && f.hp > 0) { f.wind = 0; f.rest = 1.4; S.pows.push({ x: f.x, y: f.y - 200, t: 0, text: 'One more!', c: BLUE }); return; }
  if (f.kind === 'hydra') { f.heads = [1, 1, 1]; S.lives = Math.min(3, S.lives + 1); S.pows.push({ x: f.x, y: f.y - 130, t: 0, text: 'Extra life!', c: TEAL }); }
  if (DRAW[f.kind] && castKnock(f)) return;
  f.out = true; f.mine = true; f.vx = rnd(120, 220); f.vy = -430; f.life = 3; S.diverted += 2; S.ink = Math.min(INK_MAX, S.ink + 500);
}
function shoot(skin, x, y, v, turn) { const p = S.p; S.foes.push({ kind: 'missile', skin, x, y, a: Math.atan2(bodyY(p) - y, p.x + p.vx * 0.35 - x), v, turn, r: 17, life: 6, mine: false, puff: 9 }); Sound.fx.whoosh(); }
// Runs along the lines like the crab does. Returns the wall in front of him, if there is one.
function runOnLines(f, v, dt) {
  const F = BEASTS[f.kind].foot, foot = f.y + F, nx = f.x + f.dir * v * dt, fl = floorAt(nx, foot, v * dt * 2 + 18, v * dt * 2 + 14); let wall = null;
  segs((a, b) => { const m = ((a.x + b.x) / 2 - f.x) * f.dir; if (Math.abs(b.y - a.y) > 1.9 * Math.abs(b.x - a.x) && m > 40 && m < 118 && Math.max(a.y, b.y) > foot - 120 && Math.min(a.y, b.y) < foot - 14) { wall = a; return true; } });
  f.ph += v * dt / 34; if (!fl) { f.air = true; f.vx = f.dir * v; f.vy = 0; return wall; }
  f.x = nx; f.y = fl.y - F; f.a = lerp(f.a, Math.atan(fl.m), 1 - Math.exp(-dt * 10)); return wall;
}
function landing(f, dt) { const F = BEASTS[f.kind].foot, fl = f.vy >= 0 && floorAt(f.x, f.y + F, 6, f.vy * dt + 3); if (fl) { f.y = fl.y - F; f.air = false; f.vy = 0; f.a = 0; Sound.fx.land(); dust(f.x, fl.y, 6, '#9aa4a8', 140); } return !!fl; }
const THINK = {
  shark(f, dt) {
    const p = S.p;
    if (f.state === 'stalk') { f.x += clamp(p.x + p.vx * 0.9 + 250 - f.x, -620 * dt, 620 * dt); f.y = H + 6; f.a = 0; f.ph += dt * 6; f.warnX = f.x; if (f.t > 2.2) { f.state = 'leap'; const h = H + 40 - clamp(bodyY(p) - 10, 170, 640); f.vy = -Math.sqrt(2 * 820 * h); f.vx = -(f.x - (p.x + p.vx * 0.55)) / (-f.vy / 820); Sound.fx.whoosh(); dust(f.x, H - 8, 16, TEAL, 380); } return; }
    f.vy += 820 * dt; f.x += f.vx * dt; f.y += f.vy * dt; f.ph += dt * 14; f.a = Math.atan2(-f.vy, -f.vx); wipe(f.x + Math.cos(f.a) * -80, f.y - Math.sin(f.a) * 80, 34);
    if (f.y > H + 160 && f.vy > 0) { if (++f.n >= 2) f.life = 0; else { f.state = 'stalk'; f.t = 0.3; f.a = 0; } }
  },
  horse(f, dt) {
    f.ph += dt * 9; f.sx = (f.sx === undefined ? W + 190 : f.sx) - (W + 480) / 7.5 * dt; f.x = S.cam + f.sx; f.y = 128 + Math.abs(Math.sin(f.ph)) * -9; f.rest -= dt; f.kick = Math.max(0, (f.kick || 0) - dt * 3);
    if (f.rest < 0 && f.n < 4 && f.sx < W - 60 && f.sx > 60) { f.rest = 1.35; f.kick = 1; shoot('tail' + (1 + f.n++ % 3), f.x + 66, f.y + 40, 330, 0.35); }
    if (f.sx < -260) f.life = 0;
  },
  dino(f, dt) {
    const p = S.p; if (f.stun > 0) { f.stun -= dt; if (!floorAt(f.x, f.y + 112, 12, 12)) { f.stun = 0; f.air = true; } return; }
    if (f.air) { const want = p.x + 330; f.dir = p.x < f.x ? -1 : 1; f.vx = clamp((f.y + 112 < p.y - 20 ? want - f.x : -200) * 1.4, -420, 260); f.vy = Math.min(f.y + 112 < p.y - 90 ? 170 : 95, f.vy + 500 * dt); f.x += f.vx * dt; f.y += f.vy * dt; f.ph += dt * 5; f.a = Math.sin(f.t * 4) * 0.05; landing(f, dt); return; }
    const wall = runOnLines(f, lerp(235, 330, hard()), dt); if (wall && f.cd <= 0) { f.cd = 1; f.stun = 1.7; f.dir *= -1; divert(wall.x, wall.y); Sound.fx.boom(); S.shake = 0.25; }
  },
  beast(f, dt) {
    const p = S.p;
    if (f.air) { if (!f.vy && !f.jumped) { f.jumped = true; lob(f, f.x, f.y, p.x + p.vx * 1 + 340, p.y - 85, 1); } if (!f.jumped2 && f.landed && !f.vy) { f.jumped2 = true; f.dir = p.x < f.x ? -1 : 1; lob(f, f.x, f.y, p.x + p.vx * 0.9 - f.dir * 60, p.y - 85, 0.95); } f.vy += 900 * dt; f.x += f.vx * dt; f.y += f.vy * dt; f.a = clamp(-f.vy / 1500, -0.3, 0.3); f.ph += dt * 5; if (landing(f, dt)) { if (!f.landed) f.dir = p.x < f.x ? -1 : 1; f.landed = true; f.jumped2 = false; } return; }
    const wall = runOnLines(f, lerp(290, 400, hard()), dt); if (wall) { const y = f.y; for (let k = 0; k < 6; k++) wipeSteep(wall.x, y, 90); Sound.fx.boom(); S.shake = Math.max(S.shake, 0.2); S.pows.push({ x: wall.x, y: y - 60, t: 0, text: 'Smash!', c: RED }); }
  },
  tall(f, dt) { // walks on the marker tray, reaches up and slaps his hands down on the line under the guy
    const p = S.p, near = p.x - f.x, h = f.hand; f.stag = Math.max(0, (f.stag || 0) - dt); f.rest -= dt; const vx = f.stag > 0 ? -Math.sign(near) * 150 : h ? 0 : Math.abs(near) > 190 ? Math.sign(near) * clamp(Math.abs(near) - 120, 60, 210) : 0;
    f.x += vx * dt; f.ph += vx * dt / 38; f.walk = lerp(f.walk || 0, Math.min(1, Math.abs(vx) / 60), 1 - Math.exp(-dt * 8)); if (f.t > 26 && !h) { f.x += 260 * dt; f.ph += dt * 5; if (f.x > S.cam + W + 260) f.life = 0; return; }
    if (!h) { if (f.rest < 0 && !f.stag && Math.abs(near) < 330) { f.hand = { arm: near < 0 ? 0 : 1, x: p.x, y: p.y, t: 0, k: 0 }; Sound.fx.stretch(); } return; }
    h.t += dt; if (h.t < 0.55) { h.x = p.x + p.vx * 0.25; h.y = Math.min(p.y, H - 40); } h.k = h.t < 0.95 ? Math.min(1, h.t * 3) : 1; h.up = h.t < 0.85 ? 175 : h.t < 0.95 ? 175 * (0.95 - h.t) / 0.1 : 0;
    if (h.t >= 0.95 && !h.hit) {
      h.hit = true; const S1 = reachHand(f, h, h.y); let roof = null; segs((a, b) => { if (a.t > 0 && Math.min(a.y, b.y) > h.y - 175 && Math.max(a.y, b.y) < h.y - 48 && (a.x - S1[0]) * (b.x - S1[0]) <= 0) { roof = a; return true; } });
      if (roof) { h.y = roof.y; wipe(roof.x, roof.y, 42); divert(roof.x, roof.y); Sound.fx.tock(); } else { wipe(S1[0], S1[1], 62); S.shake = Math.max(S.shake, 0.2); Sound.fx.boom(); dust(S1[0], S1[1], 10, INK, 240); if (Math.hypot(S1[0] - p.x, (S1[1] - 40 - bodyY(p)) * 0.8) < 62) hurt(false, Math.sign(p.x - S1[0]) || -1); }
    }
    if (h.t > 1.3) h.k = Math.max(0, 1 - (h.t - 1.3) * 3); if (h.t > 1.65) { f.hand = null; f.rest = f.hp < 8 ? 0.5 : 0.95; }
  },
  mage(f, dt) { // comes up from behind the marker tray and throws the fire in his hand
    const gone = f.n >= 6 && !f.wind && f.rest < 0.3; f.x += (S.cam + W - 130 - f.x) * (1 - Math.exp(-dt * 3)); f.y += ((gone ? H + 300 : H - 187) - f.y) * (1 - Math.exp(-dt * 2.6)); if (gone && f.y > H + 215) f.life = 0;
    f.fire = Math.max(0, (f.fire || 0) - dt * 2.6); f.rest -= dt; if (f.rest > 0 || gone) return;
    if (!f.wind) Sound.fx.charge(); f.wind = (f.wind || 0) + dt / 0.9; if (f.wind < 1) return;
    f.wind = 0; f.fire = 1; f.n++; f.rest = f.n % 3 ? 0.55 : 1.5; const q = mageHand(f, 1); shoot('fire', q[0], q[1], lerp(290, 380, hard()), 0.8);
  },
  hydra(f, dt) {
    const up = f.n >= 10 && !f.wind ? H + 420 : H - 282; f.x += (S.cam + W - 215 - f.x) * (1 - Math.exp(-dt * 2.4)); f.y += (up - f.y) * (1 - Math.exp(-dt * 2)); if (f.n >= 10 && f.y > H + 300) f.life = 0;
    f.fire = Math.max(0, (f.fire || 0) - dt * 3.5); f.rest -= dt; if (f.rest > 0 || f.n >= 10) return;
    if (!f.wind) { const alive = [0, 1, 2].filter(i => !f.heads[i]); f.head = alive[f.n % alive.length]; } f.wind = (f.wind || 0) + dt / 0.75;
    if (f.wind >= 1) { const m = MOUTH[f.head]; f.wind = 0; f.fire = 1; f.n++; f.rest = lerp(0.5, 1, f.hp / 9); shoot('dart', f.x - m[0], f.y + m[1], 400, 0); }
  },
};
const MOUTH = [[74, -60], [96, -14], [90, 62]], NECK = [[-32, -64], [18, -20], [14, 36]]; // hydra heads, in the drawing's own direction
// His elbow, and where the flame in his palm is on the board (k = how far the arm is raised, 0 to 1).
const ELBOW = [71, 40], FLAME = [203, 24], FLAME_FILL = [[702,342],[702,342],[718,354],[728,378],[731,402],[742,386],[749,382],[752,420],[757,450],[745,468],[720,472],[700,462],[698,440],[703,400]].map(q => [(q[0] - 320) / 2, (q[1] - 420) / 2]);
const mageArm = f => -0.75 * (f.wind ? Math.min(1, f.wind * 1.6) : 0) + 0.3 * (f.fire || 0);
function mageHand(f) { const a = mageArm(f), x = FLAME[0] - ELBOW[0], y = FLAME[1] - 28 - ELBOW[1]; return [f.x - (ELBOW[0] + x * Math.cos(a) - y * Math.sin(a)), f.y + ELBOW[1] + x * Math.sin(a) + y * Math.cos(a)]; }
function flame(k, tone) { path(FLAME_FILL, true, 0.6, 210); g.fillStyle = tone === 'teal' ? '#bfeeea' : '#ffd84d'; g.fill(); part('mage.flame', [0, 0], 0, tone); }
// Fire that lands on a line eats it away in both directions.
function ignite(q) { const s = S.strokes.find(s => s.pts.includes(q)); if (!s || s.fixed) return; const i = s.pts.indexOf(q); for (const d of [-1, 1]) S.burn.push({ s, i, d, t: 0, n: 22 }); Sound.fx.charge(); }
function burnStep(dt) {
  for (const b of S.burn) { b.t += dt; const v = b.v || 0.034; while (b.t > v && b.n > 0) { b.t -= v; b.i += b.d; const q = b.s.pts[b.i]; if (!q || !q.on) { b.n = 0; break; } q.on = false; b.n--; b.x = q.x; b.y = q.y; if (b.n % 2) S.bits.push({ x: q.x, y: q.y, vx: rnd(-20, 20), vy: -rnd(40, 110), t: 0.45, m: 0.45, c: Math.random() < 0.5 ? '#e8590c' : '#f5a623', r: rnd(2, 5) }); } }
  S.burn = S.burn.filter(b => b.n > 0);
}
function drawBurn() { for (const b of S.burn) if (b.x) { g.save(); g.translate(b.x, b.y + 4); g.scale(0.5, 0.5 + Math.sin(clock * 30 + b.d) * 0.1); g.translate(-FLAME[0], -FLAME[1] - 2); flame(1, 'fire'); g.restore(); } }
// The tall one's joints in game units from his centre, in the drawing: shoulder, elbow, palm; hip, knee.
const TJ = (x, y) => [(x - 262) * 0.74, (y - 420) * 0.74], TALL_ARM = [[TJ(222, 147), TJ(124, 355), TJ(140, 655)], [TJ(302, 130), TJ(340, 283), TJ(355, 655)]], TALL_LEG = [[TJ(250, 322), TJ(239, 456)], [TJ(278, 330), TJ(290, 469)]];
function tallArm(i, tx, ty, k) { // how far shoulder and elbow turn so that the palm gets to tx, ty (k = how much of the way)
  const [s, e, w] = TALL_ARM[i], a = Math.hypot(e[0] - s[0], e[1] - s[1]), b = Math.hypot(w[0] - e[0], w[1] - e[1]), d = clamp(Math.hypot(tx - s[0], ty - s[1]), Math.abs(a - b) + 4, a + b - 2), dir = Math.atan2(ty - s[1], tx - s[0]), c = Math.acos(clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1)), side = i ? -1 : 1;
  const up = dir + side * c, ex = s[0] + Math.cos(up) * a, ey = s[1] + Math.sin(up) * a, wx = s[0] + Math.cos(dir) * d, wy = s[1] + Math.sin(dir) * d, wrap = q => Math.atan2(Math.sin(q), Math.cos(q)), r1 = wrap(up - Math.atan2(e[1] - s[1], e[0] - s[0])), r2 = wrap(Math.atan2(wy - ey, wx - ex) - Math.atan2(w[1] - e[1], w[0] - e[0]));
  return { r1: r1 * k, r2: r2 * k, palm: [wx, wy] };
}
const reachHand = (f, h, y) => { const q = tallArm(h.arm, h.x - f.x, y - f.y, 1).palm; return [f.x + q[0], f.y + q[1]]; };
function limb(names, j, r1, r2, tone) { const [a, b] = j, c = Math.cos(r1), s = Math.sin(r1), x = b[0] - a[0], y = b[1] - a[1]; g.save(); g.translate(a[0] + x * c - y * s - b[0], a[1] + x * s + y * c - b[1]); part('tall.' + names[1], b, r2, tone); g.restore(); part('tall.' + names[0], a, r1, tone); }
function wipeSteep(x, y, r) { for (const s of S.strokes) if (!s.fixed) for (let i = 1; i < s.pts.length; i++) { const a = s.pts[i - 1], b = s.pts[i]; if (b.on && Math.abs(b.y - a.y) > 1.5 * Math.abs(b.x - a.x) && Math.hypot(b.x - x, b.y - y) < r) { b.on = false; if (i % 2) dust(b.x, b.y, 1, s.color, 160); } } }
function beastStep(f, dt) {
  const p = S.p, B = BEASTS[f.kind]; f.t += dt; f.cd -= dt; f.flash -= dt;
  if (f.out) { if (f.fish) { const q = f.fish; q.vy += 500 * dt; q.x += q.vx * dt; q.y += q.vy * dt; } f.vy += 1300 * dt; f.x += f.vx * dt; f.y += f.vy * dt; f.a += (f.kind === 'hydra' ? 0.5 : 4) * dt; return; }
  THINK[f.kind](f, dt); if (mode !== 'play' || f.life <= 0) return;
  const rx = B.rx * (f.kind === 'shark' ? Math.max(0.45, Math.abs(Math.cos(f.a))) : 1), ry = f.kind === 'shark' ? Math.max(34, 110 * Math.abs(Math.sin(f.a))) : B.ry, cy = bodyY(p);
  if ((f.kind === 'surfer' && f.st === 'warn') || f.calm) return; const fy = f.y - (B.up || 0); if (!B.spiky && !(f.kind === 'pencil' && f.st === 'fall') && !p.ground && p.vy > 40 && Math.abs(p.x - f.x) < rx + 14 && p.y > fy - ry - 26 && p.y < fy - ry * 0.25) { p.vy = -(B.boing || 780); p.free = 0.45; p.squash = -0.25; p.air = 0; p.safe = Math.max(p.safe, 0.35); S.pows.push({ x: p.x, y: fy - ry - 40, t: 0, text: 'Bonk!', c: BLUE }); Sound.fx.boing(); knock(f); return; }
  if (p.safe <= 0 && !(f.stun > 0) && ((p.x - f.x) / (rx + 26)) ** 2 + ((cy - fy) / (ry + 28)) ** 2 < 1) hurt(false, Math.sign(p.x - f.x) || -1);
}
function drawBeast(f) {
  const tone = f.flash > 0 && Math.floor(clock * 16) % 2 ? 'red' : 'ink', s = Math.sin, wob = calm ? 0 : 1; g.save(); if (DRAW[f.kind]) { DRAW[f.kind](f, tone); g.restore(); return; }
  if (f.kind === 'shark') {
    if (f.state === 'stalk' && !f.out) { const x = f.x; for (const d of [0, 28]) sharp([[x - 26, H - 78 - d], [x, H - 106 - d], [x + 26, H - 78 - d]], 7, RED, 1 + d); }
    g.translate(f.x, f.y); g.rotate(f.a); const m = SPR['shark.body'], im = sheets[tone]; // the body swims in a wave that grows towards the tail
    if (im) for (let i = 0; i < m[2]; i += 10) { const k = i / m[2]; g.drawImage(im, m[0] + i, m[1], Math.min(11, m[2] - i), m[3], m[4] + i / 2, m[5] + s(f.ph - k * 4.5) * 15 * k * k, Math.min(11, m[2] - i) / 2, m[3] / 2); }
  } else if (f.kind === 'tall') {
    const h = f.hand; if (h && h.t < 0.95) for (const d of [0, 26]) sharp([[h.x - 22, h.y - 128 + d], [h.x, h.y - 106 + d], [h.x + 22, h.y - 128 + d]], 7, RED, d);
    g.translate(f.x, f.y); g.rotate(f.out ? f.a * 0.3 : (f.stag > 0 ? s(clock * 40) * 0.03 : 0)); const w = f.walk || 0;
    for (const i of [0, 1]) { const q = s(f.ph + i * Math.PI); limb(i ? ['thighR', 'shinR'] : ['thighL', 'shinL'], TALL_LEG[i], q * 0.2 * w, q * 0.2 * w + Math.max(0, Math.cos(f.ph + i * Math.PI)) * 0.34 * w * (f.x > S.p.x ? -1 : 1), tone); }
    const bob = s(clock * 1.9) * 2 + Math.abs(s(f.ph)) * -5 * w; g.translate(0, bob); part('tall.body', [0, 0], 0, tone);
    for (const i of [0, 1]) { const o = h && h.arm === i, m = o ? tallArm(i, h.x - f.x, h.y - f.y - h.up - bob, h.k * h.k * (3 - 2 * h.k)) : { r1: s(f.ph + i * Math.PI) * -0.1 * w + s(clock * 1.3 + i * 2) * 0.025, r2: s(f.ph + i * Math.PI - 0.6) * -0.13 * w + s(clock * 1.3 + i * 2 - 0.8) * 0.04 }; if (f.out) { m.r1 = s(clock * 9 + i) * 0.5; m.r2 = s(clock * 9 + i - 1) * 0.8; } limb(i ? ['armR', 'foreR'] : ['armL', 'foreL'], TALL_ARM[i], m.r1, m.r2, tone); }
    part('tall.head', TJ(256, 150), s(clock * 0.9) * 0.1 + (Math.floor(clock * 1.7) % 5 === 0 ? s(clock * 38) * 0.05 * wob : 0) + (h ? (h.arm ? 0.16 : -0.16) * h.k : 0), tone);
  } else if (f.kind === 'mage') {
    g.translate(f.x, f.y + s(clock * 2.1) * 3); g.rotate(f.a); g.scale(-1, 1); part('mage.body', [0, 0], 0, tone); part('mage.head', [35, -90], s(clock * 1.6) * 0.03 - (f.wind || 0) * 0.07, tone);
    const a = mageArm(f), k = 1 + s(clock * 23) * 0.09 + s(clock * 14) * 0.07 + (f.wind || 0) * 0.55 - (f.fire || 0) * 0.65; g.translate(...ELBOW); g.rotate(a); g.translate(-ELBOW[0], -ELBOW[1]); part('mage.arm', [0, 0], 0, tone); g.translate(...FLAME); g.rotate(-a * 0.8); g.scale(0.5 + k * 0.5, k); g.translate(-FLAME[0], -FLAME[1]); flame(1, tone === 'red' ? 'red' : 'fire');
  } else if (f.kind === 'hydra') {
    g.translate(f.x, f.y); g.rotate(f.a); g.scale(-1, 1 + s(clock * 2) * 0.008); part('hydra.body', [0, 0], 0, tone);
    [2, 1, 0].forEach(i => { const w = f.head === i && f.wind ? f.wind : 0, k = f.head === i ? f.fire : 0; part('hydra.h' + (i + 1), NECK[i], f.heads[i] ? 0.75 + s(clock * 2 + i) * 0.04 : s(clock * 2.3 + i * 2) * 0.05 * wob - w * 0.22 + k * 0.2 + (w > 0.5 ? s(clock * 50) * 0.02 * wob : 0), f.heads[i] || w > 0.4 ? 'red' : tone); });
  } else {
    g.translate(f.x, f.y); const run = !f.air && !(f.stun > 0) || f.kind === 'horse', q = f.ph * (f.kind === 'horse' ? 1 : 1.6), sw = run ? s(q) * 0.42 : f.air ? 0.3 : 0; g.rotate(f.a + (run ? s(q * 2) * 0.02 : 0)); g.scale(f.dir > 0 && f.kind !== 'horse' ? -1 : 1, 1);
    if (f.stun > 0) { g.rotate(-0.12); for (let i = 0; i < 3; i++) { const a = clock * 5 + i * 2.1; text('*', -100 + Math.cos(a) * 34, -95 + s(a) * 9, 44, RED, 0, 'center'); } }
    if (f.kind === 'dino') {
      const flap = f.air ? 0.5 + s(clock * 17) * 0.55 : s(q) * 0.13; part('dino.wing', [-29, 17], -flap * 0.6, tone); part('dino.legB', [41, 48], -sw, tone); part('dino.legA', [-8, 46], sw, tone); part('dino.body', [0, 0], 0, tone); part('dino.wing', [-29, 17], flap, tone); part('dino.wattle', [-97, -29], s(q * 2 + 1) * 0.16 + s(clock * 3) * 0.05, tone);
    } else if (f.kind === 'beast') {
      g.save(); g.translate(14, -3); part('beast.legA', [-14, 24], -sw, tone); part('beast.legB', [47, 31], sw, tone); g.restore(); part('beast.legA', [-14, 24], sw, tone); part('beast.legB', [47, 31], -sw, tone); part('beast.body', [0, 0], 0, tone); part('beast.head', [-44, -62], (run ? 0.1 : -0.1) + s(q * 2) * 0.06, tone);
    } else {
      const L = [[-37, 17], [-18, 23], [36, 24], [48, 20]]; for (let i = 3; i >= 0; i--) part('horse.leg' + (i + 1), L[i], (i === 3 ? -(f.kick || 0) * 0.7 : 0) + s(q + [0, 2.2, 3.4, 5.4][i]) * 0.38, tone);
      g.save(); g.translate(54, -8); g.rotate(-0.55 + s(q) * 0.18); g.translate(-6, 0); g.beginPath(); g.rect(5, -8, 60, 100); g.clip(); part('tail1.body', [0, 0], 0, tone); g.restore(); part('horse.body', [0, 0], 0, tone);
    }
  }
  g.restore();
}
const SKIN = { dart: Math.PI, tail1: -1.87, tail2: -1.88, tail3: -2.05 }; // the way each projectile points in the drawing
function drawSkin(f) {
  if (drawCastSkin(f)) return;
  if (f.skin === 'fire') { g.save(); g.translate(f.x, f.y); g.rotate(f.a - Math.PI / 2); g.scale(0.95 + Math.sin(clock * 31) * 0.08, 1.05 + Math.sin(clock * 24) * 0.14); g.translate(-FLAME[0], -FLAME[1] + 24); flame(1, f.mine ? 'teal' : 'fire'); g.restore(); return; }
  g.save(); g.translate(f.x, f.y); g.rotate(f.a - SKIN[f.skin] + (f.skin === 'dart' ? 0 : Math.sin(clock * 20) * 0.05)); part(f.skin + '.body', [0, 0], 0, f.mine ? 'teal' : 'ink'); g.restore(); }
