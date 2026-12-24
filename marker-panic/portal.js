'use strict';
// ---------- more markers: circles you can jump through ----------
// Only in levels with portals: true. Marker 2 (purple) and marker 3 (orange) draw circles. Who goes into one comes out of the other, just as fast.
// The guy, his shots, missiles, balls, crabs and tokens can all use them. A new circle takes the place of the old one of the same colour.
const PENS = [['1', () => TEAL], ['2', () => '#b06fb6'], ['3', () => '#ff9446']], penColor = i => PENS[i][1](), PEN_BOX = i => [22 + i * 62, 76, 54, 46];
const hasPens = () => !!(S.level && S.level.L.portals);
function pickPen(i) { if (!hasPens() || S.pen === i) return; S.pen = i; S.cur = null; Sound.fx.tock(); }
function inPortal(q, x, y, k) { return ((x - q.x) / (q.rx * k)) ** 2 + ((y - q.y) / (q.ry * k)) ** 2 < 1; }
function portalPen() { // looks at the circle that is being drawn; called at every step
  const c = S.cur; if (c && c.portal) { S.loop = c; const P = c.pts, n = P.length, e = P[n - 1]; if (n < 22) return; for (let i = 0; i < n * 0.35; i++) if (Math.hypot(P[i].x - e.x, P[i].y - e.y) < 26 && n - i > 20) { closeLoop(c, i); mouse.lift = true; mouse.down = false; S.cur = null; return; } return; }
  if (S.loop) { const l = S.loop, P = l.pts, a = P[0], e = P.at(-1); let w = 0; for (const q of P) w = Math.max(w, Math.hypot(q.x - a.x, q.y - a.y)); S.loop = null; if (P.length > 12 && Math.hypot(e.x - a.x, e.y - a.y) < w * 0.7) closeLoop(l, 0); else { l.fade = 0.6; S.ghost = l; if (P.length > 4) say(e.x, e.y - 40, 'Close the circle!'); } }
}
function closeLoop(c, i) {
  S.loop = null; const P = c.pts.slice(i), X = P.map(q => q.x), Y = P.map(q => q.y), x0 = Math.min(...X), x1 = Math.max(...X), y0 = Math.min(...Y), y1 = Math.max(...Y), x = (x0 + x1) / 2, y = (y0 + y1) / 2, bad = t => { c.fade = 0.6; S.ghost = c; say(x, y - 50, t); Sound.fx.dry(); };
  if (Math.min(x1 - x0, y1 - y0) < 54) return bad('Bigger!'); if ((S.level.L.blocks || []).some(b => x > b[0] - 6 && x < b[1] + 6 && y > b[2] && y < b[3])) return bad('Not in the wall!'); if (greasy(x, y)) return bad('Too greasy!');
  S.portals[c.portal] = { x, y, rx: (x1 - x0) / 2, ry: (y1 - y0) / 2, pts: P.map(q => [q.x - x, q.y - y]), t: 0, puff: 0 }; Sound.fx.win(); dust(x, y, 16, c.color, 260); S.shut = S.portals.some(q => q && inPortal(q, S.p.x, bodyY(S.p), 1.12)) ? { t: 0, ok: 0, land: true } : null;
  S.pen = c.portal === 1 && !S.portals[2] ? 2 : 0; if (S.portals[1] && S.portals[2] && !S.told) { S.told = true; say(x, y - 90, 'Jump in!', 'teal'); }
}
// Moves q (anything with x, y) through when it is inside one of the two. Gives the way he went, or null.
function hop(q, x, y, k = 0.8) {
  const A = S.portals[1], B = S.portals[2]; if (!A || !B) return null; const a = inPortal(A, x, y, k), b = !a && inPortal(B, x, y, k);
  if (q.port) { if (!inPortal(A, x, y, 1.12) && !inPortal(B, x, y, 1.12)) q.port = false; return null; } if (!a && !b) return null; const [u, v] = a ? [A, B] : [B, A]; q.port = true; u.puff = v.puff = 1; return [v.x - u.x + (u.x - x) * 0.5, v.y - u.y + (u.y - y) * 0.5, v];
}
// After a trip both circles stay shut for the guy until he has landed and walked clear of them, so he is never sent straight back.
function portalShut(p, dt) {
  const l = S.shut; if (!l) return false; const q0 = [S.portals[1], S.portals[2]].filter(Boolean), y = bodyY(p); l.t += dt; if (p.ground) l.land = true;
  if (q0.some(q => inPortal(q, p.x, y, 1.12))) { l.ok = 0; return true; } if (!l.land) return true;
  l.ok += dt * (q0.some(q => Math.hypot((p.x - q.x) / (q.rx + 20), (y - q.y) / (q.ry + 20)) < 1) ? 0.25 : 1); if (l.ok < 0.2) return true; S.shut = null; return false;
}
function portalStep(dt) {
  if (!hasPens()) return; const p = S.p; portalPen(); if (S.ghost && (S.ghost.fade -= dt) <= 0) S.ghost = null; for (const q of S.portals) if (q) { q.t += dt; q.puff = Math.max(0, q.puff - dt * 2.4); }
  p.port = false; const h = portalShut(p, dt) ? null : hop(p, p.x, bodyY(p), 0.78); if (h) { S.shut = { t: 0, ok: 0, land: false }; p.x += h[0]; p.y += h[1]; p.ground = false; p.slope = 0; p.grab = null; p.coyote = 0; p.free = 0.4; p.squash = -0.3; p.safe = Math.max(p.safe, 0.35); if (p.vy > -120 && p.vy < 200) p.vy = -120; p.tip = [p.x + 60, bodyY(p)]; Sound.fx.whoosh(); dust(p.x, bodyY(p), 14, h[2] === S.portals[1] ? penColor(1) : penColor(2), 300); say(p.x, bodyY(p) - 80, 'Whoosh!', 'blue'); }
  for (const f of S.foes) if (!f.beast && !f.out && !f.dead && f.kind !== 'grump' && f.skin !== 'pop') { const j = hop(f, f.x, f.y, 0.95); if (j) { f.x += j[0]; f.y += j[1]; Sound.fx.whoosh(); if (f.kind === 'missile' && !f.mine) { f.mine = true; f.life = Math.min(f.life, 3.5); S.diverted++; say(f.x, f.y - 60, 'Wrong way!', 'teal'); } } }
  for (const k of S.toks) { const j = hop(k, k.x, k.y); if (j) { k.x += j[0]; k.y += j[1]; } }
}
function popHop(q) { if (!hasPens()) return; const j = hop(q, q.x, q.y, 0.95); if (j) { q.x += j[0]; q.y += j[1]; q.n = Math.max(1, q.n || 0); } } // his shots; also used by the dotted line that shows where a shot goes
// ---------- drawing ----------
// Flynn's concept picture of the two portals: open rims and a pale zigzag inside, in units of half the width and height.
const look = (cx, cy, rx, ry, pale, rim, fill) => { const n = q => q.split(' ').map(a => a.split(',').map(Number)).map(([x, y]) => [(x - cx) / rx, (y - cy) / ry]); return { pale, rim: rim.map(n), fill: n(fill) }; };
const LOOK = [null, look(126, 278, 80, 207, '#dad4ef', ['210,143 195,108 165,82 125,72 92,82 70,125 60,180 58,290 66,380 82,440', '62,402 47,300 46,235 58,165 80,100', '202,200 198,300 186,400 165,450 140,478 105,484 97,468'], '92,115 150,98 88,145 140,130 85,175 130,165 118,220 185,220 97,250 95,275 160,268 118,320 145,320 107,380 148,382 110,435 165,412 115,460'),
  look(618, 304, 68, 205, '#f4edca', ['662,128 658,108 630,100 595,112 572,145 560,200 558,300 552,370 552,435 572,465', '685,158 682,280 672,400 655,460 635,490 612,508 590,492'], '630,132 585,170 645,155 584,212 648,190 586,240 642,237 586,297 652,278 605,330 668,318 598,360 656,345 594,402 642,392 597,450 662,432 638,488')];
function drawPortals() {
  if (!hasPens()) return; const both = S.portals[1] && S.portals[2];
  [1, 2].forEach(i => { const q = S.portals[i], L = LOOK[i]; if (!q) return; const u = Math.min(1, q.t * 5), k = u * (1 + 0.14 * q.puff * Math.sin(clock * 30)), X = q.rx * k, Y = q.ry * k, w = clamp(Math.min(q.rx, q.ry) / 8, 4, 8); g.save(); g.translate(q.x, q.y); g.beginPath(); g.ellipse(0, 0, X * 0.92, Y * 0.95, 0, 0, 7); g.fillStyle = 'rgba(255,255,255,.9)'; g.fill();
    g.globalAlpha = both && !S.shut ? 1 : 0.4; const f = both ? clock * 7 * (i === 1 ? 1 : -1) : 0; ink(L.fill.map((a, n) => [a[0] * X * (0.94 + 0.1 * Math.sin(f + n)) , a[1] * Y + (both ? Math.sin(f + n * 0.9) * 3 : 0)]), w * 1.25, L.pale, false, i, 0.6); g.globalAlpha = 1; g.globalAlpha = S.shut && both ? 0.5 : 1; L.rim.forEach((r, n) => ink(r.map(a => [a[0] * X, a[1] * Y]), w, penColor(i), false, 7 * i + n, 0.6)); g.globalAlpha = 1; g.restore(); });
  for (const c of [S.cur, S.ghost]) if (c && c.portal && c.pts.length > 1) { g.globalAlpha = c.fade ? clamp(c.fade * 1.6, 0, 1) : 1; ink(c.pts.map(q => [q.x, q.y]), 6, c.color, false, 3, 0.2); if (!c.fade && c.pts.length > 8) { const a = c.pts[0]; g.setLineDash([5, 7]); g.beginPath(); g.arc(a.x, a.y, 18, 0, 7); g.strokeStyle = c.color; g.lineWidth = 2.4; g.stroke(); g.setLineDash([]); } g.globalAlpha = 1; }
}
function penHud() { // the three markers under the lives; click one or press 1, 2, 3
  if (!hasPens()) return; for (let i = 0; i < 3; i++) { const [x, y, w, h] = PEN_BOX(i), on = S.pen === i, c = penColor(i); g.save(); g.beginPath(); g.roundRect(x, y, w, h, 9); g.fillStyle = on ? '#fff' : 'rgba(253,254,254,.8)'; g.fill(); g.lineWidth = on ? 4.5 : 2; g.strokeStyle = on ? c : '#9aa4a8'; g.stroke(); g.save(); g.translate(x + 35, y + 25); g.rotate(-0.7); g.lineWidth = 2.4; g.strokeStyle = INK; g.fillStyle = c; g.beginPath(); g.moveTo(-20, -2); g.lineTo(-13, -4); g.lineTo(-13, 4); g.lineTo(-20, 2); g.closePath(); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.roundRect(-13, -5.5, 30, 11, 2); g.fill(); g.stroke(); g.fillStyle = c; g.fillRect(11, -5.5, 6, 11); g.restore(); text(PENS[i][0], x + 8, y + 22, 24, on ? c : INK); g.restore(); }
}
function penClick(e) { if (!hasPens() || mode !== 'play') return false; const x = e.clientX / scale, y = e.clientY / scale - offY; for (let i = 0; i < 3; i++) { const b = PEN_BOX(i); if (x > b[0] - 4 && x < b[0] + b[2] + 4 && y > b[1] - 4 && y < b[1] + b[3] + 6) { pickPen(i); mouse.lift = true; return true; } } return false; }
addEventListener('keydown', e => { if (mode !== 'play' || e.repeat || !hasPens()) return; const i = ['Digit1', 'Digit2', 'Digit3'].indexOf(e.code); if (i >= 0) pickPen(i); if (e.code === 'KeyQ') pickPen((S.pen + 1) % 3); });
addEventListener('wheel', e => { if (mode === 'play' && hasPens() && !(S.t < S.wheelT)) { S.wheelT = S.t + 0.18; pickPen((S.pen + (e.deltaY > 0 ? 1 : 2)) % 3); } }, { passive: true });
// Locked-in bells: only a shot through the two circles gets to them. [x, y, half width, half height]
const cell = (x0, y0, x1, y1) => [[x0, y0, x1, y0], [x0, y1, x1, y1], [x0, y0, x0, y1], [x1, y0, x1, y1]];
const PORTAL_ROOMS = [
  { tip: ['Orange circle in the cell, purple one here.', 'Then shoot into the purple one!'], bells: [[330, 330]], walls: cell(120, 230, 390, 430) },
  { tip: ['Two cells, two bells.', 'A new circle takes the place of the old one.'], bells: [[330, 170], [330, 530]], walls: [...cell(120, 80, 390, 260), ...cell(120, 440, 390, 620)] },
];
