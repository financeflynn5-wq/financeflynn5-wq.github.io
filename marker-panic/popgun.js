'use strict';
// ---------- his little gun ----------
// Traced from Flynn's whiteboard drawing. F shoots at the mouse. The balls bounce off every line and off the frame,
// hurt whatever they hit, and hurt twice as much after a bounce. Each one costs a little ink.
const PG = { grip: [51, 70], out: pts('43,83! 43,70 43,55 46,50 52,49 60,48 68,49 74,47 79,43! 78,52 80,59! 74,57 66,57 58,59 55,60! 57,70 59,81! 50,82'), lip: pts('79,43 78,52 80,59'),
  lines: ['45,63 50,65 56,65', '45,67 50,69 56,69', '46,71 51,73 57,73', '45,75 50,79 57,79'].map(pts) };
const POP_V = 700, POP_INK = 18, popHurt = f => f.n ? 2 : 1;
const popHand = () => [S.p.x - 38, bodyY(S.p) - 74], popAim = () => { const [x, y] = popHand(); return Math.atan2(S.p.tip[1] - y, S.p.tip[0] - x); }, muzzle = a => { const [x, y] = popHand(), s = Math.cos(a) < 0 ? -1 : 1; return [x + Math.cos(a) * 31 + Math.sin(a) * 18 * s, y + Math.sin(a) * 31 - Math.cos(a) * 18 * s]; };
function gunStep(dt) { S.popCd = Math.max(0, S.popCd - dt); S.kick = Math.max(0, S.kick - dt * 6); if (keys.shoot && S.popCd <= 0 && !S.p.grab) popShot(); }
function popShot() {
  if (S.axe && S.axe.on && !S.room && !(S.water && S.water.on)) return strum();
  const wet = !!(S.water && S.water.on), cost = wet ? 7 : POP_INK; S.popCd = wet ? 0.17 : 0.28; if (S.ink < cost) { S.dry = 1; Sound.fx.dry(); return; } S.ink -= cost; S.kick = 1; const [hx, hy] = popHand(), a0 = popAim(); let a = a0, best = 0.16;
  const see = (x, y) => { let d = Math.atan2(y - hy, x - hx) - a0; d = Math.atan2(Math.sin(d), Math.cos(d)); if (Math.abs(d) < best) { best = Math.abs(d); a = a0 + d; } }; // helps a little with aiming
  if (!S.room) for (const f of S.foes) if (!f.mine && !f.out && f.x > S.cam - 40 && f.x < S.cam + W + 40) see(f.x, f.y + (f.oy || 0));
  const [x, y] = muzzle(a); S.foes.push({ kind: 'missile', skin: 'pop', x, y, a, r: 12, life: 3.4, n: 0, mine: true, sq: 0, wet, hot: wet && S.water.hot }); Sound.fx.pop();
}
// One step of a flying ball: where it goes and what it bounces off.
function popMove(q, d) {
  const x1 = q.x + Math.cos(q.a) * d, y1 = q.y + Math.sin(q.a) * d; let t = 2, hit = null; segs((a, b) => { const k = cross(q.x, q.y, x1, y1, a, b); if (k !== null && k < t) { t = k; hit = [a, b]; } });
  if (hit) { const [a, b] = hit, l = Math.hypot(b.x - a.x, b.y - a.y) || 1, tx = (b.x - a.x) / l, ty = (b.y - a.y) / l, dot = Math.cos(q.a) * tx + Math.sin(q.a) * ty, k = Math.max(0, t - 1.5 / d); q.x += (x1 - q.x) * k; q.y += (y1 - q.y) * k; q.a = Math.atan2(2 * dot * ty - Math.sin(q.a), 2 * dot * tx - Math.cos(q.a)); return true; }
  q.x = x1; q.y = y1; popHop(q); if (y1 < 12 && Math.sin(q.a) < 0 || y1 > H - 14 && Math.sin(q.a) > 0) { q.a = -q.a; return true; } return false;
}
function popStep(f, dt) {
  f.sq = Math.max(0, f.sq - dt * 6); if (popMove(f, POP_V * dt)) { f.n++; f.sq = 1; Sound.fx.tock(); S.pows.push({ x: f.x, y: f.y, t: 0, r: 14, c: TEAL }); if (f.n > 7) f.life = 0; }
  if (S.room && S.room.memo && !S.room.open) { const k = memoAt(f.x, f.y, 34); if (k >= 0) { memoPress(k); popEnd(f); return; } }
  if (S.room) for (const b of S.room.bells) if (!b.rung && Math.hypot(b.x - f.x, b.y - f.y) < 40) { ring(b); popEnd(f); return; }
}
function popEnd(f) { f.dead = true; S.pows.push({ x: f.x, y: f.y, t: 0, r: 24, c: INK }); }
function gunShape(k = 1) { g.save(); g.scale(k, k); g.translate(-PG.grip[0], -PG.grip[1]); path(PG.out, true, 0.25, 220); g.fillStyle = '#fff'; g.fill(); g.strokeStyle = INK; g.lineWidth = 3; g.stroke(); ink(PG.lip, 3, INK, false, 221, 0.2); PG.lines.forEach((l, i) => ink(l, 2, INK, false, 222 + i, 0.2)); g.restore(); }
function drawPop(f) { if (f.wet) return drawWet(f); g.save(); g.translate(f.x, f.y); g.rotate(f.a); g.scale(1.08 - f.sq * 0.35, 0.95 + f.sq * 0.3); path([[11, -3], [8, 7], [-1, 10], [-10, 5], [-10, -5], [-2, -10], [7, -10]], true, 0.3, 231); g.fillStyle = f.n ? TEAL : INK; g.fill(); g.strokeStyle = INK; g.lineWidth = 2.5; g.stroke(); g.restore(); }
function drawHeldGun(sx, sy) { if (S.axe && S.axe.on && !S.room && !(S.water && S.water.on)) return drawHeldAxe(sx, sy); // the free arm holds it over his head, so it can point anywhere
  const [hx, hy] = popHand(), a = popAim(), left = Math.cos(a) < 0, back = S.kick * 9, x = hx - Math.cos(a) * back, y = hy - Math.sin(a) * back + Math.sin(clock * 2.6);
  ink(bez([sx, sy], [sx - 26, sy - 4], [x - 16, y + 34], [x, y + 9]), 3.4, INK, false, 240, 0.3); g.save(); g.translate(x, y); g.rotate(a); g.scale(1, left ? -1 : 1); gunShape(1.05);
  for (let i = 0; i < 3; i++) ink([[-10, -5 + i * 6.5], [-3, -7 + i * 6.5], [6, -6 + i * 6.5], [9, -3 + i * 6.5]], 3.2, INK, false, 241 + i, 0.2); g.restore();
}
// ---------- bell rooms ----------
// A gate blocks the way. Shots have to bounce to the bells behind it; when all have rung, the gate drops.
// Every list is measured from the gate: bells [x, y], solid lines [x0, y0, x1, y1].
const ROOMS = [
  { tip: ['Ring the bell! Bounce a shot over the gate.', 'The top of the board works, or draw your own line.'], bells: [[215, 500]], walls: [] },
  { tip: ['This bell is only open on the far side.', 'Draw a wall past it and bounce your shot back in.'], bells: [[185, 330]], walls: [[120, 262, 235, 262], [120, 262, 120, 398], [120, 398, 235, 398]] },
  { tip: ['Three bells! Ring them all.', 'Draw lines anywhere your arm can reach.'], bells: [[130, 420], [270, 130], [255, 575]], walls: [[180, 505, 330, 505]] },
];
const solid = (x0, y0, x1, y1) => { const n = Math.max(2, Math.round(Math.hypot(x1 - x0, y1 - y0) / 12)); return { pts: Array.from({ length: n + 1 }, (_, i) => ({ x: lerp(x0, x1, i / n), y: lerp(y0, y1, i / n), t: -9, on: true })), color: INK, life: 1e9, seed: Math.random() * 99 }; };
function roomStart(i) {
  const R = i > 9 ? PORTAL_ROOMS[i - 10] : ROOMS[i % ROOMS.length], a = S.cam, gx = a + Math.min(W * 0.52, 640), top = 215; S.foes = []; S.warns = []; S.note = ''; if (S.p.x > gx - 90) S.p.x = gx - 90; for (const s of S.strokes) if (!s.fixed) for (const q of s.pts) if (q.x > gx - 6) q.on = false;
  const floor = ledge(a - 200, gx, clamp(S.p.ground ? S.p.y + 3 : 520, 440, 560), 1e9); S.room = { R, gx, top, t: 0, open: 0, floor, bells: R.bells.map(b => ({ x: gx + b[0], y: b[1], rung: 0, sw: 0 })), solids: [solid(gx, top, gx, H - 6), ...R.walls.map(w => solid(gx + w[0], w[1], gx + w[2], w[3]))] };
  S.strokes.push(floor, ...S.room.solids); S.ink = INK_MAX; Sound.fx.warn();
}
function ring(b) { b.rung = 1; b.sw = 1; Sound.fx.bell(); dust(b.x, b.y, 14, '#e0a800', 260); S.pows.push({ x: b.x, y: b.y - 60, t: 0, text: 'Ding!', c: BLUE }); S.diverted++; const R = S.room; if (R.bells.every(q => q.rung)) { R.open = 0.01; R.t = 0; Sound.fx.stretch(); S.lives = Math.min(3, S.lives + 1); S.ink = INK_MAX; S.pows.push({ x: R.gx, y: 180, t: 0, text: 'Gate open!', c: TEAL }); } }
function roomStep(dt) {
  const R = S.room; R.t += dt; for (const b of R.bells) b.sw *= Math.exp(-dt * 1.6); for (const s of S.strokes) if (s.color === TEAL && s.life < 25) s.life = 25;
  if (R.memo) memoStep(dt); if (!R.open) { S.p.x = Math.min(S.p.x, R.gx - 44); return; }
  if (R.open < 1) { R.open = Math.min(1, R.open + dt * 1.4); if (R.open >= 1) { for (const s of R.solids) for (const q of s.pts) q.on = false; S.shake = 0.2; Sound.fx.boom(); R.floor.life = S.t + 12; for (const q of R.floor.pts) q.t = 0; S.strokes.push(ledge(R.gx - 60, R.gx + 460, R.floor.pts.at(-1).y, 12)); } return; }
  if (S.p.x > R.gx + 60) { S.room = null; S.threat = 3; S.beastT = Math.max(S.beastT, 5); }
}
function drawRoom() {
  if (S.room.memo) return drawMemo(); const R = S.room, d = R.open * 520, y0 = R.top + d; if (R.open < 1) { g.save(); g.fillStyle = '#fff'; g.strokeStyle = INK; g.lineWidth = 4.5; g.beginPath(); g.rect(R.gx, y0, 26, H - y0); g.fill(); g.stroke(); for (let y = y0 + 22; y < H - 8; y += 26) ink([[R.gx + 2, y], [R.gx + 24, y - 12]], 3, INK, false, y, 0.3); g.restore(); }
  for (const b of R.bells) { g.save(); g.translate(b.x, b.y - 34); g.rotate(Math.sin(clock * 17) * 0.55 * b.sw); g.translate(0, 34); ink([[0, -36], [0, -28]], 4, INK, false, 1, 0.2); g.beginPath(); g.arc(Math.sin(clock * 17 + 1) * 8 * b.sw, 25, 6, 0, 7); g.fillStyle = INK; g.fill();
    path([[0, -29], [12, -25], [18, -12], [20, 6], [30, 19], [30, 19], [0, 22], [-30, 19], [-30, 19], [-20, 6], [-18, -12], [-12, -25]], true, 0.4, 250); g.fillStyle = b.rung ? '#bfeeea' : '#ffd84d'; g.fill(); g.strokeStyle = INK; g.lineWidth = 4; g.stroke(); ink([[-9, -12], [-11, 4]], 2.6, INK, false, 251, 0.2); g.restore(); }
  if (R.open || S.p.grab) return; // where the shot will go
  const a = popAim(), m = muzzle(a), q = { x: m[0], y: m[1], a }; let n = 0; g.fillStyle = 'rgba(43,95,190,.55)'; for (let i = 0; i < 74 && n < 3; i++) { if (popMove(q, 16)) n++; if (R.bells.some(b => !b.rung && Math.hypot(b.x - q.x, b.y - q.y) < 38)) break; if ((i + Math.floor(clock * 10)) % 2) { g.beginPath(); g.arc(q.x, q.y, 3, 0, 7); g.fill(); } }
}
function roomHud() { const R = S.room; if (!R || R.open) return; if (R.memo) return memoHud(); const x = (R.gx - S.cam) / 2, k = Math.min(1, x / 320); text(R.R.tip[0], x, 612, 34 * k, BLUE, 0, 'center'); text(R.R.tip[1], x, 648, 27 * k, INK, 0, 'center'); text('F shoots.', x, 680, 27 * k, INK, 0, 'center'); }
