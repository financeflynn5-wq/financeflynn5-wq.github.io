'use strict';
// ---------- the final boss ----------
// Traced from Flynn's whiteboard drawing, in pixels of the photo; "!" marks a sharp tip. Standing still he is exactly the drawing.
// Everything about him is in S.big, with kind 'final'. All he throws can be bounced back; walls also stop his claw.
const FB_HP = 110, FB_S = 1.62, FB_O = [145, 352], FB_W = 4.4;
const pts = s => s.trim().split(/\s+/).flatMap(w => { const q = w.replace('!', '').split(',').map(Number); return w.endsWith('!') ? [q, q] : [q]; });
const FB = {
  crown: pts('123,88 117,86 113,82 111,75 111,67! 118,74 128,82! 127,74 127,63! 132,71 140,79! 145,70 147,61! 149,69 146,81! 153,75 158,62! 159,70 156,80! 163,73 169,64! 167,74 161,82!'),
  face: pts('161,82 161,100 160,110 162,115! 158,119! 150,126 146,129 142,128 137,124 130,119! 129,110 126,98 123,88'),
  eyes: [pts('128,92! 139,91! 142,95! 134,96 128,96!'), pts('146,95! 149,90! 159,88! 157,91 149,94')],
  grille: ['136,111 137,115', '138,108 140,116', '143,108 145,114', '148,108 149,112', '153,109 154,111'].map(pts),
  neck: [pts('130,119 129,126 127,132'), pts('158,119 161,125 163,131')],
  torso: pts('127,130 122,128 115,129 110,132 107,136 104,150 111,163 113,177 118,186 122,202 122,215 124,224! 145,226 165,227 175,227! 179,205 184,190 187,169 186,150 184,136 177,132 170,130 163,131'),
  shoulders: [pts('127,130 122,128 115,129 110,132'), pts('163,131 170,130 177,132 184,135')], sides: [pts('111,163 113,177 118,186 122,202 122,215 124,224'), pts('187,169 186,178 183,192 179,206 176,218 175,227')],
  hips: pts('124,215 175,215 175,227 184,254 149,258 114,254 124,224'), belt: pts('124,224 145,226 165,227 175,227'),
  arms: [
    { s: [103, 146], e: [93, 174], w: [110, 199], up: pts('110,132 106,137! 100,139 95,142 91,149 88,157 87,165 85,174'), fo: pts('85,174 91,182 102,193 102,204'), iu: pts('113,150 114,157 111,164 105,168 101,176'), fi: pts('101,176 106,182 109,190 117,190'), blade: pts('86,174 81,172 78,166 77,161 78,156! 81,162 87,170') },
    { s: [190, 146], e: [199, 174], w: [187, 200], up: pts('184,135 190,137 197,143 201,151 203,160 203,170 206,173'), fo: pts('206,173 200,180 198,189 193,197'), iu: pts('174,150 178,157 184,163 187,169 186,178'), fi: pts('186,178 183,184 182,192 180,201'), blade: pts('204,166 210,161 215,152 219,147! 217,158 212,167 206,173') }],
  handL: pts('109,190 118,190 125,192 130,200 137,205! 131,206 137,211! 125,211 126,215! 118,213 107,209 102,204 102,193'), linesL: ['117,185 121,186 126,187', '118,194 125,198 131,203', '114,198 122,202 134,206', '110,203 122,208 135,211', '112,202 124,205 131,207'].map(pts),
  handR: pts('180,200 172,206 171,214 174,224! 178,215 181,211 182,219 179,230! 185,221 187,213 189,221 188,230! 192,220 194,212 197,220 199,230! 202,221 202,212 200,204 193,197'),
  legs: [
    { hip: [135, 230], knee: [124, 288], out: pts('124,224 119,237 113,251 111,260 111,275 112,284 110,290 114,303 114,328! 106,332 99,335 94,342 99,346 107,350! 116,343 125,334 131,319 136,306 137,297 136,291 139,284 139,278 145,269 147,258 149,247'), blade: pts('111,280 105,268 102,255! 99,264 100,275 105,284 110,290') },
    { hip: [164, 230], knee: [178, 288], out: pts('175,227 180,238 185,255 187,270 187,283 190,300 190,312 188,322! 197,333 204,339 207,348 197,353! 190,343 179,332 177,327 170,311 166,298 167,291 169,282 165,274 159,269 153,262 149,255 149,247'), blade: pts('187,283 195,274 202,267! 201,278 197,285 191,289') }],
};
const fbW = (b, q) => [b.x + (q[0] - FB_O[0]) * FB_S, b.y + (q[1] - FB_O[1]) * FB_S], fbP = (b, x, y) => [(x - b.x) / FB_S + FB_O[0], (y - b.y) / FB_S + FB_O[1]];
const inFinal = (b, x, y, pad) => { const dx = x - b.x, h = b.y - y; return (dx / (88 + pad)) ** 2 + ((h - 285) / (92 + pad)) ** 2 < 1 || (dx / (32 + pad)) ** 2 + ((h - 418) / (48 + pad)) ** 2 < 1 || (Math.abs(dx) < 62 + pad && h > -20 && h < 205); };
function finalStart() {
  S.foes = []; S.warns = []; S.arena = S.cam; const a = S.cam;
  S.big = { kind: 'final', x: a + W - 215, y: TRAY, hp: FB_HP, state: 'enter', t: 0, flash: 0, step: 0, walk: 0, n: 0, phase: 0, drawn: 0, arms: [0, 0], crown: 1, blades: [1, 1], claw: null, glow: 0, seen: {}, duck: 0 };
  S.strokes.push(ledge(a + 20, Math.max(a + W * 0.55, S.p.x + 160), clamp(S.p.ground ? S.p.y + 12 : 470, 380, 520), 14)); S.ink = INK_MAX; S.lives = Math.max(S.lives, 2); S.banner = 0; S.dropT = 3; S.noteT = 0; Sound.fx.warn();
}
const FB_PLAN = [['claw', 'blades', 'claw', 'spikes'], ['call', 'spikes', 'claw', 'blades'], ['call', 'claw', 'spikes', 'blades']], FB_TIP = { claw: 'His claw! Draw a wall in its way.', blades: 'Blades! Bounce them back at him.', spikes: 'Crown spikes! Draw a roof over your head.', call: 'He calls for help!' };
function finalNext(b) { b.state = b.jump ? 'cross' : 'walk'; b.jump = false; b.t = 0; b.claw = null; b.from = b.x; }
function finalStep(dt) {
  const b = S.big, p = S.p, cy = bodyY(p), a = S.arena, fast = 1 + b.phase * 0.15; b.t += dt; b.flash -= dt; S.noteT -= dt; const ox = b.x, want = [0, 0]; let glow = 0, duck = 0;
  if (b.state === 'out') { finalErase(b, dt); return; }
  if (b.state === 'enter') { // he draws himself onto the board
    b.drawn = clamp(b.t / 2.6, 0, 1); if (b.drawn < 1 && Math.random() < dt * 40) dust(b.x + rnd(-90, 90), b.y - rnd(20, 460), 1, INK, 90);
    if (b.t > 2.7 && !b.roar) { b.roar = true; S.banner = 2; S.shake = 0.4; Sound.fx.growl(); } glow = b.roar ? 1 : 0; if (b.t > 4.2) finalNext(b);
  } else if (b.state === 'walk') {
    const side = b.x > a + W / 2 ? 1 : -1, x = (side > 0 ? a + W - 215 : a + 215) - side * 45 * Math.sin(S.t * 0.8); b.x += clamp(x - b.x, -120 * dt, 120 * dt);
    if (b.t > 0.95 / fast) { const plan = FB_PLAN[b.phase]; b.state = plan[b.n++ % plan.length]; b.t = 0; b.shots = 0; b.arm = p.x < b.x ? 0 : 1; if (b.state === 'call' && S.foes.some(f => f.beast && !f.out)) b.state = 'claw'; if (!b.seen[b.state]) { b.seen[b.state] = true; S.note = FB_TIP[b.state]; S.noteT = 4.5; } if (b.state === 'claw') Sound.fx.stretch(); if (b.state === 'spikes') Sound.fx.charge(); }
  } else if (b.state === 'claw') { glow = 1; finalClaw(b, dt, fast, want); }
  else if (b.state === 'blades') {
    glow = 1; const gap = 0.62 / fast, max = 3 + (b.phase > 0 ? 1 : 0); want[0] = want[1] = 1; if (b.t > 0.7 + b.shots * gap && b.shots < max) { const i = b.shots % 2, q = fbW(b, [i ? 218 : 72, 128]); b.blades[i] = 0; b.arms[i] = 0.3; b.shots++; shoot('blade', q[0], q[1], 335 * fast, 0.4); }
    if (b.t > 1 + max * gap) finalNext(b);
  } else if (b.state === 'spikes') { // the crown goes up and comes down again
    const warm = 0.75 / fast, n = 5 + b.phase; duck = b.t < warm ? 1 : 0; glow = 1; if (b.t > warm && !b.marks) { b.crown = 0; Sound.fx.whoosh(); S.shake = 0.15; for (let i = 0; i < 5; i++) dust(b.x - 50 + i * 25, b.y - 460, 3, INK, 260); b.marks = Array.from({ length: n }, (_, i) => ({ x: clamp(p.x + p.vx * 0.3 + (i - (n - 1) / 2) * 118, a + 40, a + W - 40), t: 1.45 + 0.13 * ((i * 3) % n) })); }
    if (b.marks) { for (const m of b.marks) if (!m.gone && (m.t -= dt) <= 0) { m.gone = true; S.foes.push({ kind: 'missile', skin: 'spike', x: m.x, y: -40, a: Math.PI / 2, v: 560, turn: 0, r: 14, life: 4, mine: false, puff: 0.2 }); } if (b.marks.every(m => m.gone)) { b.marks = null; finalNext(b); } }
  } else if (b.state === 'call') {
    want[0] = want[1] = 1; glow = 1; if (b.t > 0.8 && !b.shots) { b.shots = 1; const k = b.phase > 1 ? ['horse', 'dino', 'shark'][(b.calls = (b.calls || 0) + 1) % 3] : 'shark'; S.seen[k] = true; spawnBeast(k); S.pows.push({ x: b.x, y: b.y - 470, t: 0, text: 'Get him!', c: RED }); } if (b.t > 1.6) finalNext(b);
  } else if (b.state === 'cross') { // jumps right over the board to the other side
    const c = 0.8, T = 1.25; if (b.t < c) { duck = 1; if (!b.to) b.to = b.x > a + W / 2 ? a + 215 : a + W - 215; } else if (b.t < c + T) { const k = (b.t - c) / T; if (!b.up) { b.up = 1; Sound.fx.jump(); } b.x = lerp(b.from, b.to, k); b.y = TRAY - 4 * 760 * k * (1 - k); }
    else { if (b.up) { b.up = 0; b.y = TRAY; S.shake = 0.5; Sound.fx.boom(); dust(b.x, TRAY - 8, 20, '#9aa4a8', 340); for (let i = 0; i < 3; i++) wipe(a + rnd(60, W - 60), p.y, 28); } duck = 0.8; if (b.t > c + T + 0.7) { b.to = 0; finalNext(b); } }
  }
  if (S.big !== b || b.state === 'out' || mode !== 'play') return;
  for (const i of [0, 1]) { b.arms[i] = lerp(b.arms[i], want[i], 1 - Math.exp(-dt * 10)); if (b.state !== 'blades') b.blades[i] = Math.min(1, b.blades[i] + dt * 1.2); } if (b.state !== 'spikes') b.crown = Math.min(1, b.crown + dt * 1.1);
  b.glow = lerp(b.glow, glow, 1 - Math.exp(-dt * 8)); b.duck = lerp(b.duck, duck, 1 - Math.exp(-dt * 12)); b.step += Math.abs(b.x - ox) / 24; b.walk = lerp(b.walk, b.y >= TRAY ? clamp(Math.abs(b.x - ox) / dt / 90, 0, 1) : 0, 1 - Math.exp(-dt * 10));
  if (b.state === 'enter') return;
  for (const f of S.foes) if (f.mine && !f.out && !f.dead && f.kind !== 'crab' && inFinal(b, f.x, f.y, f.r)) { if (f.skin === 'pop') { popEnd(f); hitBig(popHurt(f)); } else { boom(f, true); hitBig(9); } if (S.big.state === 'out') return; }
  if (p.safe <= 0 && inFinal(b, p.x, cy, 22)) hurt(false, Math.sign(p.x - b.x) || -1);
}
function finalClaw(b, dt, fast, want) {
  const p = S.p, cy = bodyY(p), warm = 1.2 / fast, i = b.arm; want[i] = 0.55; if (!b.claw) b.claw = { ext: 0, stop: 0, t: 0, x0: 0, y0: 0, a: 0, L: 0 }; const c = b.claw; c.t += dt; const h = fbW(b, [i ? 226 : 64, 172]); c.x0 = h[0]; c.y0 = h[1];
  if (c.t < warm - 0.3) { const w = Math.atan2(cy - c.y0, p.x - c.x0); c.a = c.set ? c.a + Math.atan2(Math.sin(w - c.a), Math.cos(w - c.a)) * (1 - Math.exp(-dt * 10)) : w; c.set = true; c.L = Math.hypot(p.x - c.x0, cy - c.y0) + 190; }
  const ux = Math.cos(c.a), uy = Math.sin(c.a); c.x = c.x0 + ux * c.ext; c.y = c.y0 + uy * c.ext; if (c.t < warm) return;
  if (!c.back) {
    if (!c.go) { c.go = true; Sound.fx.whoosh(); } const n = Math.min(c.L, c.ext + 2300 * fast * dt), x1 = c.x0 + ux * (n + 34), y1 = c.y0 + uy * (n + 34); let wall = null;
    segs((q, r) => { const l = Math.hypot(r.x - q.x, r.y - q.y) || 1; if (q.t > 0 && S.t - q.t < 3.5 && Math.abs((r.x - q.x) * uy - (r.y - q.y) * ux) / l > 0.6 && cross(c.x0 + ux * Math.max(0, c.ext - 20), c.y0 + uy * Math.max(0, c.ext - 20), x1, y1, q, r) !== null) { wall = q; return true; } });
    if (wall) { c.back = 0.55; c.hurt = true; S.diverted++; S.pows.push({ x: wall.x, y: wall.y - 60, t: 0, text: 'Jammed!', c: TEAL }, { x: wall.x, y: wall.y, t: 0, r: 40, c: TEAL }); wipe(wall.x, wall.y, 40); Sound.fx.tock(); hitBig(9); return; }
    c.ext = n; wipe(c.x, c.y, 26); if (n >= c.L) c.back = 0.12;
  } else if ((c.back -= dt) < 0) { c.back = 1e-6; c.ext -= 1500 * dt; if (c.ext <= 0) { if (b.phase > 1 && !c.hurt && !b.twice) { b.twice = true; b.claw = null; b.arm = p.x < b.x ? 0 : 1; } else { b.twice = false; finalNext(b); } return; } }
  const t = clamp((p.x - c.x0) * ux + (cy - c.y0) * uy, 0, c.ext + 30), d = Math.hypot(c.x0 + ux * t - p.x, (c.y0 + uy * t - cy) * (1 + 0.6 * p.flat)); if (c.ext > 20 && !c.hurt && p.safe <= 0 && d < (t > c.ext - 40 ? 60 : 38)) hurt(false, Math.sign(ux) || -1);
}
function hitFinal(n) {
  const b = S.big; if (b.state === 'out') return; if (b.state === 'enter') return; b.hp -= n; if (n > 2) { b.flash = 0.6; S.shake = 0.35; Sound.fx.growl(); dust(b.x, b.y - 300, 16, INK, 320); } else { b.flash = Math.max(b.flash, 0.12); Sound.fx.tock(); }
  if (b.hp <= 0) { Object.assign(b, { hp: 0, state: 'out', t: 0, claw: null, marks: null, y0: b.y, cr: fbW(b, [140, 78]) }); S.foes = []; S.warns = []; S.note = ''; S.lives = 3; S.ink = INK_MAX; S.shake = 0.7; S.p.safe = 1e9; S.diverted += 20; S.strokes.push(ledge(S.arena - 40, S.arena + W + 240, clamp(S.p.y + 60, 330, 540), 30)); Sound.fx.win(); return; }
  const ph = b.hp <= FB_HP / 3 ? 2 : b.hp <= FB_HP / 1.5 ? 1 : 0; if (ph > b.phase) { b.phase = ph; b.n = 0; b.jump = true; S.lives = Math.min(3, S.lives + 1); S.pows.push({ x: b.x, y: b.y - 480, t: 0, text: ph > 1 ? 'He is furious!' : 'Now he is mad!', c: RED }, { x: S.p.x, y: bodyY(S.p) - 90, t: 0, text: '+1 life', c: TEAL }); }
}
// Beaten: an eraser rubs him out and the guy gets his crown.
function finalErase(b, dt) {
  b.crown = 0; b.glow = 0; b.y = lerp(b.y, TRAY, 1 - Math.exp(-dt * 6)); b.er = clamp((b.t - 0.9) / 3, 0, 1); if (b.er > 0 && b.er < 1) { if (Math.random() < dt * 60) dust(b.x + rnd(-110, 110), b.y - 470 * (1 - b.er), 1, '#6d777b', 120); if ((b.sq = (b.sq || 0) - dt) < 0) { b.sq = 0.28; Sound.fx.whoosh(); } }
  const k = clamp((b.t - 0.5) / 1.6, 0, 1); if (k >= 1 && !b.given) { b.given = true; crowned = true; try { localStorage.setItem('mp-crown', 1); } catch {} S.pows.push({ x: S.p.x, y: bodyY(S.p) - 90, t: 0, text: 'Mine now!', c: BLUE }); Sound.fx.drop(6); }
  if (b.t > 5) { S.big = null; S.p.safe = 2; S.beastT = 9; S.nextFinal = S.maxX + 20000; S.nextBig = Math.max(S.nextBig, S.maxX + 7000); S.nextBoss = S.maxX + 3000; S.nextDrops = Math.max(S.nextDrops, S.p.x + 500); S.threat = 4; winGame(); }
}
let crowned = false; try { crowned = !!localStorage.getItem('mp-crown'); } catch {}
function crownShape(k) { const c = FB.crown.slice(4).map(q => [(q[0] - 140) * k, (q[1] - 82) * k]); path(c, false, 0.3, 200); g.fillStyle = '#ffd84d'; g.fill(); g.strokeStyle = INK; g.lineWidth = 3; g.stroke(); ink([c[0].map((v, i) => i ? 0 : v * 0.8), [0, 3], [c.at(-1)[0], 0]], 3, INK, false, 201, 0.3); }
// ---------- drawing him ----------
const turn = (q, c, a) => { const x = q[0] - c[0], y = q[1] - c[1], s = Math.sin(a), k = Math.cos(a); return [c[0] + x * k - y * s, c[1] + x * s + y * k]; }, mix = (p, q, k) => [lerp(p[0], q[0], k), lerp(p[1], q[1], k)], ease = k => { k = clamp(k, 0, 1); return k * k * (3 - 2 * k); };
function bone(a, b, a2, b2) { // moves points that sit along a-b so that they sit along a2-b2; longer bones stretch
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]), u = [(b[0] - a[0]) / l, (b[1] - a[1]) / l], l2 = Math.hypot(b2[0] - a2[0], b2[1] - a2[1]) || 1, v = [(b2[0] - a2[0]) / l2, (b2[1] - a2[1]) / l2];
  return q => { const x = q[0] - a[0], y = q[1] - a[1], t = (x * u[0] + y * u[1]) * l2 / l, n = -x * u[1] + y * u[0]; return [a2[0] + v[0] * t - v[1] * n, a2[1] + v[1] * t + v[0] * n]; };
}
function drawFinal(b) {
  const c = b.flash > 0 && Math.floor(clock * 16) % 2 ? RED : INK, out = b.state === 'out', S0 = q => [(q[0] - FB_O[0]) * FB_S, (q[1] - FB_O[1]) * FB_S], br = Math.sin(clock * 2.2), show = b.drawn, air = b.y < TRAY - 6; g.save();
  if (b.marks) for (const m of b.marks) if (!m.gone) for (const d of [0, 26]) sharp([[m.x - 20, 104 + d], [m.x, 124 + d], [m.x + 20, 104 + d]], 6, RED, d);
  if (b.claw && !b.claw.go && b.claw.set) { const q = b.claw; g.save(); g.translate(q.x0, q.y0); g.rotate(q.a); g.setLineDash([22, 16]); g.lineDashOffset = -clock * 160; ink([[30, 0], [q.L, 0]], 4, RED, false, 1, 0); g.setLineDash([]); sharp([[q.L - 22, -18], [q.L, 0], [q.L - 22, 18]], 6, RED, 2); g.restore(); }
  if (out && b.er > 0) { g.beginPath(); g.rect(b.x - 400, b.y - 480 * (1 - b.er), 800, 700); g.clip(); }
  g.translate(b.x, b.y); let k = 0; // while he appears, every stroke waits for its turn
  const line = (P, w = FB_W, m = q => q, seed = ++k) => { const Q = P.map(m).map(S0); k = seed; if (show < 1) { const n = Math.floor(clamp(show * 26 - seed * 0.75, 0, 1) * Q.length); if (n > 2) ink(Q.slice(0, n), w, c, false, seed, 0.4); } else ink(Q, w, c, false, seed, 0.4); };
  const fill = (P, m = q => q) => { path(P.map(m).map(S0), true); g.fillStyle = '#fff'; g.fill(); }, shut = P => [...P, P[0]];
  const dk = b.duck * 26, sink = q => [q[0], q[1] + dk * ease((292 - q[1]) / 60) + (q[1] < 226 ? br * 0.7 * (226 - q[1]) / 90 : 0)], hipDrop = q => [q[0], q[1] + dk * ease((292 - q[1]) / 60)];
  FB.legs.forEach((L, i) => { const s = i ? -1 : 1, w = Math.sin(b.step + i * Math.PI), a1 = air ? s * 0.45 : b.walk * w * 0.22 + s * b.duck * 0.3, a2 = air ? -s * 0.9 : b.walk * Math.max(0, w) * -s * 0.35 - s * b.duck * 0.3;
    const m = q => { const kn = mix(q, turn(q, L.knee, a2), ease((q[1] - 276) / 26)); return hipDrop(mix(kn, turn(kn, L.hip, a1), ease((q[1] - 222) / 30))); }; fill(L.blade, m); line(shut(L.blade), 3.8, m); fill(L.out, m); line(L.out, FB_W, m); });
  fill(FB.hips, hipDrop); fill(FB.torso, sink); FB.shoulders.forEach(q => line(q, 5, sink)); FB.sides.forEach(q => line(q, FB_W, sink)); line(FB.belt, 5, sink);
  FB.arms.forEach((A, i) => {
    const s = i ? 1 : -1, u = b.arms[i], cl = b.claw && b.arm === i ? b.claw : null, sh = sink(A.s); let e = sink(A.e), w = sink(A.w);
    if (out) { e = [A.e[0] + s * 8, A.e[1] - 20]; w = [A.w[0] + s * 60, 140 + Math.sin(clock * 24 + i) * 8]; } else if (cl) { const W2 = fbP(b, cl.x, cl.y), q = ease(u / 0.5); w = mix(w, W2, q); e = mix(e, [lerp(sh[0], W2[0], 0.42), lerp(sh[1], W2[1], 0.42) + 16], q); } else { e = mix(e, [145 + s * 78, 128], u); w = mix(w, [145 + s * 88, 84 + br * 2], u); }
    const U = bone(A.s, A.e, sh, e), F = bone(A.e, A.w, e, w), free = out || u > 0.3, outer = [...A.up.map(U), ...A.fo.slice(1).map(F)], inner = [...A.iu.map(U), ...A.fi.slice(1).map(F)];
    const B = b.blades[i]; if (B > 0.05 && !(out && b.er > 0.6)) { const bl = A.blade.map(q => U(mix(A.blade[0], q, B))); fill(bl); line(shut(bl), 3.8); }
    fill([...outer, ...[...inner].reverse()]); line(outer, 5.2); line(inner);
    if (!free) { const m = q => { const r = sink(A.w); return [q[0] + w[0] - r[0], q[1] + w[1] - r[1] + (r[1] - A.w[1])]; }; fill(i ? FB.handR : FB.handL, m); if (i) { line(shut(FB.handR), 3.8, m); line(pts('172,184 178,181 185,178'), 5, sink); } else { line(shut(FB.handL), 3.8, m); FB.linesL.forEach(q => line(q, 3.6, m)); } }
    else { const z = cl ? 1.5 : 1.15, an = Math.atan2(w[1] - e[1], w[0] - e[0]) - Math.PI / 2 + (cl && cl.hurt ? Math.sin(clock * 45) * 0.25 : 0), m = q => { const r = turn([(q[0] - 187) * (i ? 1 : -1) * z, (q[1] - 200) * z], [0, 0], an); return [w[0] + r[0], w[1] + r[1]]; }; fill(FB.handR, m); line(shut(FB.handR), 4.2, m); } });
  // head
  const hd = q => { const r = turn(q, [145, 128], (b.claw ? (b.arm ? 1 : -1) * 0.07 : 0) + Math.sin(clock * 1.7) * 0.015 + (out ? Math.sin(clock * 30) * 0.06 : 0)); return sink(r); }, cr = q => hd(q[1] < 81 ? [q[0], lerp(81, q[1], b.crown)] : q);
  fill([...FB.neck[0], ...[...FB.neck[1]].reverse()], sink); FB.neck.forEach(q => line(q, FB_W, sink)); fill([...FB.crown, ...FB.face], cr); line(FB.crown, FB_W, cr); line(FB.face, FB_W, hd);
  FB.eyes.forEach((e, i) => { if (b.glow > 0.05 && !out) { path(e.map(hd).map(S0), true); g.globalAlpha = b.glow; g.fillStyle = RED; g.fill(); g.globalAlpha = 1; } line(shut(e), 3.6, hd); if (out) { const x = i ? 152 : 135; line([[x - 5, 87], [x + 5, 99]], 4, hd); line([[x + 5, 87], [x - 5, 99]], 4, hd); } });
  FB.grille.forEach((e, i) => { const j = b.glow > 0.4 ? Math.sin(clock * 34 + i) * 0.8 : 0, [p, q] = e.map(r => S0(hd([r[0], r[1] + j]))); if (show > 0.85) ink([p, q], 5, c, false, 60 + i, 0.3); });
  g.restore();
  if (out) {
    if (b.er > 0 && b.er < 1) { g.save(); g.translate(b.x + Math.sin(b.t * 11) * 95, b.y - 480 * (1 - b.er)); g.rotate(Math.cos(b.t * 11) * 0.12); g.lineWidth = 4; g.strokeStyle = INK; g.fillStyle = '#3f6fc4'; g.beginPath(); g.roundRect(-62, -34, 124, 34, 9); g.fill(); g.stroke(); g.fillStyle = '#e9edee'; g.beginPath(); g.roundRect(-58, 0, 116, 20, 4); g.fill(); g.stroke(); g.restore(); }
    if (!b.given) { const q = ease((b.t - 0.5) / 1.6), x = lerp(b.cr[0], S.p.x, q), y = lerp(b.cr[1], bodyY(S.p) - 34, q) - Math.sin(q * Math.PI) * 150; g.save(); g.translate(x, y); g.rotate(q * Math.PI * 4); crownShape(lerp(FB_S, 0.78, q)); g.restore(); }
  }
}
function drawSpike(f) { // a crown spike, or a blade from his elbow
  const c = f.mine ? TEAL : INK; g.save(); g.translate(f.x, f.y); if (f.skin === 'spike') { g.rotate(f.a); path([[30, 0], [30, 0], [4, 8], [-16, 12], [-16, 12], [-10, 0], [-16, -12], [-16, -12], [4, -8]], true, 0.4, 5); } else { g.rotate(clock * 13); path(FB.arms[1].blade.map(q => [(q[0] - 211) * 2.3, (q[1] - 161) * 2.3]), true, 0.4, 6); }
  g.fillStyle = '#fff'; g.fill(); g.strokeStyle = c; g.lineWidth = 4; g.stroke(); g.restore();
}
