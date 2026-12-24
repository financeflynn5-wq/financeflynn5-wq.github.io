'use strict';
// ---------- sent at 4:51 PM: the memory door, the Scribbler and the Fire Boss (their notes are Flynn's) ----------
const fireRig = (k, w) => ({ k, o: [730, 360], root: { n: 'body', at: [730, 600], s: [`C${w}#fff200#ffa96e 680,30! 690,80 690,130 680,160 650,185 635,215 634,300 636,380! 605,340 588,300 588,250 600,187! 540,212 517,240 525,290 537,340 530,390 502,425 502,460 530,490 580,530 597,560 602,590 625,612 655,623 690,612 725,600 770,600 815,613 850,612 880,590 900,555 902,520 935,480 955,450 957,362! 935,405 910,425! 900,395 905,340 918,290 915,235 895,190 860,122! 857,170 830,200 814,230 815,290 840,367! 790,310 750,265 737,230 737,160 742,100 720,60`], kids: [
  { n: 'heart', at: [710, 520], s: [`C${w}#fff#ffa96e 583,415! 600,412 630,455! 665,455 670,370! 697,360 702,310! 725,365 740,410 750,460 775,470 790,465 805,440 835,430 850,455 850,485 840,515 805,540 775,565 750,560 715,550 690,555 677,570! 665,550 648,552 635,510`, `L${w * 1.7}#ffa96e 700,375 690,430 712,480 660,480 690,515 760,490 720,525 800,480 830,460`, `L${w}#ff8d3f 690,370 678,450 690,510 740,530 800,500 830,470`, `L${w}#ff8d3f 640,535 660,552 745,545 815,505`, `L${w * 0.8}#ff8d3f 622,455 690,465 700,500`] }] } });
buildRigs({
  post: { k: .62, o: [553, 494], root: { n: 'body', at: [553, 494], s: ['C5 510,355! 500,420 503,450 505,490! 598,492! 605,440 602,400 602,340!', 'C5 508,360 508,330 515,308 545,300 590,306 605,318 605,350 590,375 560,390 535,385 515,365', 'C4.4 524,345 530,328 550,320 572,322 578,335 570,360 560,372 540,370 527,360'] } },
  scrib: { k: .52, o: [500, 470], root: { n: 'body', at: [500, 470], s: ['C3.4 400,438! 595,370! 592,518! 450,567!'], kids: [
    { n: 'eyeL', at: [472, 496], s: ['F2 445,486! 470,491 500,497! 490,505 478,507 462,500'] }, { n: 'eyeR', at: [540, 472], s: ['F2 516,491! 540,465 560,449! 556,470 545,485 532,492'] },
    { n: 'topL', at: [470, 420], s: ['L3 424,484 390,470 355,435 340,400 350,360 385,320 430,290 490,268 545,262 585,270 598,290 590,315 560,350 507,396', 'L3 352,436 352,405 375,375 420,350 470,335 510,330 526,338 520,355 495,382 460,412 420,447 380,490 330,545 300,580 293,600 302,614 340,618 400,606 470,585 550,552 630,505 690,462 735,420 742,400 720,390 680,392 630,404 580,427'] },
    { n: 'orb', at: [510, 520], s: ['L3 432,501 380,530 330,570 303,602 303,620 320,634 360,634 420,620 480,595 560,552 640,512 700,480 722,455 718,440 690,430 650,426 584,440'] },
    { n: 's1', at: [287, 493], s: ['C3 268,462! 325,476! 310,525! 285,512 250,512!'] }, { n: 's2', at: [683, 326], s: ['C3 690,292! 726,300! 700,330 678,362! 640,345!'] }, { n: 's3', at: [664, 575], s: ['C3 675,540! 702,550! 652,602! 625,610!'] }] } },
  scrap: { k: .52, o: [287, 493], root: { n: 'body', at: [287, 493], s: ['C3 268,462! 325,476! 310,525! 285,512 250,512!'] } },
  blaze: fireRig(.4, 5), spark: fireRig(.125, 2.4),
});
// ---------- the memory door: four posts flash a pattern, he taps it back, the door goes up. No gaps in the floor here. ----------
const LIGHTS = [['#ff0000', 330], ['#1a1aff', 415], ['#00e07a', 523], ['#cdf000', 659]], MEMO = [[3, 4], [4, 5], [3, 4, 5], [5, 6]];
function memoStart(i) {
  const a = S.cam, gx = a + Math.min(W * 0.8, 960), gap = Math.min(135, W * 0.125); S.foes = []; S.warns = []; S.note = ''; S.p.x = Math.min(S.p.x, gx - gap * 4 - 30); for (const s of S.strokes) if (!s.fixed) for (const q of s.pts) q.on = false;
  const y = clamp(S.p.ground ? S.p.y + 3 : 500, 440, 520), floor = ledge(a - 300, gx + 90, y, 1e9); S.room = { memo: true, R: { tip: ['', ''] }, gx, top: -20, y, t: 0, open: 0, floor, bells: [], posts: LIGHTS.map((_, k) => ({ x: gx - 70 - gap * (3 - k), on: 0, sq: 0 })), solids: [solid(gx, -20, gx, y)], lens: MEMO[i % MEMO.length], round: 0, seq: [], st: 'look', at: -1, wait: 1.6 }; S.p.y = Math.min(S.p.y, y); memoSeq();
  S.strokes.push(floor, ...S.room.solids); S.ink = INK_MAX; Sound.fx.warn();
}
function memoSeq() { const R = S.room; while (R.seq.length < R.lens[R.round]) { const k = Math.random() * 4 | 0, n = R.seq.length; if (n > 1 && R.seq[n - 1] === k && R.seq[n - 2] === k) continue; R.seq.push(k); } }
function memoLight(k, T = 0.5) { const q = S.room.posts[k]; q.on = T; q.sq = 1; Sound.note(LIGHTS[k][1]); }
const memoAt = (x, y, r) => { const R = S.room; return R.posts.findIndex(q => Math.hypot(q.x - 4 - x, R.y - 93 - y) < r); };
function memoPress(k) {
  const R = S.room; if (R.st !== 'play') { if (R.st === 'look' && !(R.nag > R.t)) { R.nag = R.t + 1.2; say(R.posts[k].x, R.y - 160, 'Watch first!'); } return; } memoLight(k, 0.35);
  if (R.seq[R.at] === k) { R.at++; if (R.at < R.seq.length) return; if (++R.round < R.lens.length) { memoSeq(); R.st = 'yes'; R.wait = 1; say(R.gx - 260, R.y - 210, 'Right! One more.', 'teal'); Sound.fx.star(); } else { R.st = 'done'; R.open = 0.01; R.t = 0; S.diverted++; S.lives = Math.min(3, S.lives + 1); S.ink = INK_MAX; say(R.gx - 200, R.y - 230, 'The door is open!', 'teal'); Sound.fx.win(); } return; }
  R.st = 'no'; R.wait = 1.3; say(R.posts[k].x, R.y - 170, 'Nope! Watch again.'); Sound.fx.dry(); S.shake = 0.15; S.foes.push(newBall({ x: S.p.x + 190, y: -40, vx: -90, vy: 60, life: 6 }));
}
function memoClick() { // the mouse on a button taps it and does not draw
  const R = S.room; if (!R || !R.memo || R.open) return false; const k = memoAt(mouse.x / scale + S.cam, mouse.y / scale - offY, 48); if (k < 0 || S.cur) return false; mouse.down = false; mouse.lift = true; memoPress(k); return true;
}
function memoStep(dt) {
  const R = S.room; for (const q of R.posts) { q.on = Math.max(0, q.on - dt); q.sq = Math.max(0, q.sq - dt * 5); } if (R.open || R.st === 'play') return; if ((R.wait -= dt) > 0) return;
  if (R.st !== 'look') { R.st = 'look'; R.at = -1; } if (++R.at < R.seq.length) { memoLight(R.seq[R.at], 0.42); R.wait = 0.66; } else { R.st = 'play'; R.at = 0; }
}
function drawMemo() {
  const R = S.room, up = R.open * (R.y + 40), X = R.gx; if (R.open < 1) { g.save(); g.translate(0, -up); path([[X, -20], [X - 3, 150], [X + 1, 300], [X - 6, R.y], [X - 6, R.y], [X + 46, R.y + 2], [X + 46, R.y + 2], [X + 55, 330], [X + 58, 160], [X + 52, -20]], true, 0.3, 90); g.fillStyle = '#fff'; g.fill(); g.strokeStyle = INK; g.lineWidth = 4.5; g.stroke(); g.beginPath(); g.arc(X + 14, R.y - 95, 6, 0, 7); g.stroke(); g.restore(); }
  ink([[S.cam - 60, R.y + 128], [S.cam + W * 0.3, R.y + 134], [X - 260, R.y + 132], [X - 70, R.y + 104], [X + 34, R.y + 70], [X + 46, R.y + 4]], 4, INK, false, 91, 0.3); // the thick floor from the drawing
  R.posts.forEach((q, k) => { const c = LIGHTS[k][0], x = q.x - 3, y = R.y - 93; g.save(); if (q.on > 0) { const r = g.createRadialGradient(x, y, 8, x, y, 92); r.addColorStop(0, c); r.addColorStop(1, 'rgba(255,255,255,0)'); g.globalAlpha = 0.55; g.fillStyle = r; g.fillRect(x - 95, y - 95, 190, 190); g.globalAlpha = 1; } g.translate(q.x, R.y); g.scale(1 + q.sq * 0.07, 1 - q.sq * 0.06); rig('post'); g.translate(-3, -93); g.beginPath(); g.ellipse(0, 0, 13, 12, 0, 0, 7); g.clip(); if (q.on > 0) { g.fillStyle = c; g.fillRect(-20, -20, 40, 40); } else sharp([[-14, -1], [-3, -11], [-10, 7], [5, -11], [-3, 11], [12, -7], [6, 12], [14, 3]], 5, c, k); g.restore(); });
}
function memoHud() {
  const R = S.room; if (R.open) return; const x = (R.posts[1].x + R.posts[2].x) / 2 - S.cam, y = R.y - 235, play = R.st === 'play'; text(play ? 'Your turn! Click the buttons.' : R.st === 'look' ? 'Watch and remember!' : '', x, y, 40, play ? TEAL : BLUE, 0, 'center');
  for (let i = 0; i < R.seq.length; i++) { g.beginPath(); g.arc(x + (i - (R.seq.length - 1) / 2) * 28, y + 26, 8, 0, 7); g.fillStyle = play && i < R.at ? TEAL : '#fff'; g.fill(); g.strokeStyle = INK; g.lineWidth = 3; g.stroke(); } text('Shots work too.', x, y + 66, 24, INK, 0, 'center');
}
// ---------- what the new ones do ----------
// wet: only water hurts him.
Object.assign(BEASTS, {
  scrib: { rx: 62, ry: 62, r: 74, tip: 'The Scribbler! He takes over your lines. Get out of his boxes!', life: 1e9, hp: 54, aim: true, prize: true },
  blaze: { rx: 72, ry: 88, r: 96, tip: 'Fire Boss! Bullets do nothing. Get the water guy!', life: 1e9, hp: 46, prize: true, wet: true },
  spark: { rx: 20, ry: 26, r: 28, foot: 33, tip: 'His little friends burn your lines. Splash them!', life: 16, wet: true, spiky: true },
});
function cast4Spawn(f) { if (f.kind === 'scrib') { f.y = 200; f.sx = W + 200; f.rest = 1.6; f.mess = []; f.box = []; f.snatch = []; } if (f.kind === 'blaze') { f.y = 260; f.sx = W + 220; f.rest = 3; S.water = { x: S.p.x + 190, y: -60, on: false }; } }
const tough = f => (f.kind === 'scrib' || f.kind === 'stone') && f.hp > 0 && !!S.by && S.by.skin === 'pop'; // plain shots hurt the Scribbler and the stone man but do not stop them; their own things sent back do
function cast4Knock(f) { if (f.kind === 'scrib') { if (!tough(f)) { f.box = f.box.slice(0, 1); f.snatch = []; } if (f.hp > 0 && f.hp < 27 && !f.mad) { f.mad = true; f.rest = 0.6; say(f.x, f.y - 110, 'SCRIBBLE!'); Sound.fx.growl(); S.shake = 0.4; } if (f.mess.length) f.mess.splice(0, f.hp > 0 ? 1 : 99); if (f.hp <= 0) wipe(f.x, f.y, 120); } if (f.kind === 'blaze' && f.hp <= 0) { say(f.x, f.y - 10, 'Tssss!', 'blue'); for (const q of S.foes) if (q.kind === 'spark') q.life = 0; S.burn = []; } }
function dry(f) { if (!(f.nope > S.t)) { f.nope = S.t + 1.4; say(f.x, f.y - BEASTS[f.kind].ry - 30, f.kind === 'air' ? S.water && S.water.on ? 'Water or fire!' : S.water && S.water.hot ? 'Get the fire!' : 'Get the water guy!' : S.water && S.water.on ? 'Only water!' : 'Get the water guy!', 'blue'); } Sound.fx.tock(); }
function snatchLine(f) { // takes a piece out of one of the guy's own lines
  const p = S.p; let best = null, bd = 1e9; for (const s of S.strokes) if (!s.fixed && !s.hide && s !== S.cur && s.color === TEAL) for (let i = 7; i < s.pts.length - 7; i += 4) { const q = s.pts[i]; if (!q.on || q.x < S.cam || q.x > S.cam + W) continue; const d = Math.hypot(q.x - p.x, q.y - p.y); if (d < 130) continue; if (d < bd) { bd = d; best = [s, i]; } } if (!best) return null;
  const [s, i] = best, P = s.pts.slice(Math.max(0, i - 7), i + 8).filter(q => q.on); if (P.length < 6) return null; const x = P.reduce((a, q) => a + q.x, 0) / P.length, y = P.reduce((a, q) => a + q.y, 0) / P.length; for (const q of P) q.on = false; return { t: 0, x, y, pts: P.map(q => [q.x - x, q.y - y]) };
}
const scribblePts = (n, r, s) => Array.from({ length: n }, (_, i) => { const a = i * 0.72 + s, k = r * (0.45 + 0.5 * Math.abs(Math.sin(i * 0.37 + s))); return [Math.cos(a) * k * 1.15 + Math.sin(i * 0.21) * r * 0.2, Math.sin(a) * k * 0.8 - Math.cos(a) * k * 0.3]; });
Object.assign(THINK, {
  scrib(f, dt) {
    const p = S.p, out = f.n >= 12 && !S.level; f.stag = Math.max(0, (f.stag || 0) - dt); f.sx = near(f.sx, out ? W + 420 : W - 220 + Math.sin(f.t * 0.7) * 90, 1.7, dt); f.x = S.cam + f.sx; f.y = near(f.y, 215 + Math.sin(f.t * 1.1) * 70, 2, dt); if (out && f.sx > W + 330) f.life = 0;
    // second half of the fight: mad. Everything comes in twos and the pauses get short
    const mad = f.mad, h = hard(); for (const N of f.snatch) { N.t += dt; N.y -= 60 * dt; if (N.t > (mad ? 0.7 : 0.8) + N.wait) { N.gone = true; const a = Math.atan2(bodyY(p) - N.y, p.x + p.vx * 0.4 - N.x); S.foes.push({ kind: 'missile', skin: 'scrawl', x: N.x, y: N.y, a, v: lerp(540, 640, h), turn: 0.7, r: 24, life: 4, mine: false, puff: 9, pts: N.pts, spin: 0 }); Sound.fx.whoosh(); } } f.snatch = f.snatch.filter(N => !N.gone);
    for (const B of f.box) { B.t += dt; if (B.t < 0) continue; if (B.t > 1.05 && !B.hit) { B.hit = true; wipe(B.x, B.y, 98); S.shake = 0.3; Sound.fx.boom(); if (p.safe <= 0 && Math.abs(p.x - B.x) < 92 && Math.abs(bodyY(p) - B.y) < 92) { hurt(false, Math.sign(p.x - B.x) || -1); if (mode !== 'play') return; } } else if (!B.hit && Math.floor(B.t * 16) !== Math.floor((B.t - dt) * 16)) Sound.fx.snip(); } f.box = f.box.filter(B => B.t < 1.55);
    if (f.stag > 0 || out) return; f.rest -= dt; f.wind = clamp(1 - f.rest / 0.4, 0, 1); if (f.rest > 0) return; f.wind = 0; const k = f.n++ % 4, pause = q => f.rest = q * lerp(1, 0.8, h) * (mad ? 0.72 : 1);
    if (f.mess.length < 9) f.mess.push({ x: rnd(0.12, 0.72) * W, y: rnd(120, 520), r: rnd(55, 95), s: rnd(0, 6), t: 0 });
    if (k === 0 || k === 2) { for (let i = 0; i < (mad ? 2 : 1); i++) { const N = snatchLine(f) || { t: 0, x: f.x - 130, y: f.y + 40 + i * 90, pts: [[-26, -20], [0, 0], [26, 20], [0, 0], [26, -24], [-26, 24]] }; N.wait = i * 0.35; f.snatch.push(N); } say(f.snatch[0].x, f.snatch[0].y - 50, 'Mine now!'); Sound.fx.charge(); pause(1.35); }
    else if (k === 1) { const y = Math.min(bodyY(p), H - 150); f.box.push({ t: 0, x: p.x + p.vx * 0.4, y }); if (mad) f.box.push({ t: -0.45, x: p.x + p.vx * 0.4 + (p.vx < -40 ? -210 : 210), y }); pause(1.6); }
    else { const a0 = Math.atan2(bodyY(p) - f.y, p.x - f.x); for (const d of mad ? [-0.44, -0.22, 0, 0.22, 0.44] : [-0.24, 0, 0.24]) S.foes.push({ kind: 'missile', skin: 'scrap', x: f.x + Math.cos(a0 + d) * 60, y: f.y + Math.sin(a0 + d) * 60, a: a0 + d, v: 500, turn: 0, r: 15, life: 4, mine: false, puff: 9 }); Sound.fx.whoosh(); pause(1.4); }
  },
  blaze(f, dt) {
    const p = S.p, out = f.n >= 14 && !S.level, R = f.ram; f.stag = Math.max(0, (f.stag || 0) - dt); if (!S.lava) S.lava = { k: 0, on: true, calm: true, spouts: [], balls: [], lp: 0 }; f.fire = true;
    if (S.level && f.t > 7 && !f.lit) { f.lit = true; say(p.x + 60, p.y - 170, 'The floor burns!'); for (const s of S.strokes) if (s.fixed && !s.block && !s.hide) { s.fixed = false; const e = s.pts.at(-1); if (e.on) burnFrom(s, s.pts.length - 1, 999, 0.075); } }
    if (R) { R.t += dt; if (R.t > 0.8) { f.x += R.vx * dt; f.y += R.vy * dt; f.sx = f.x - S.cam; if (R.t > 1.75) f.ram = null; } else { f.x = S.cam + f.sx; f.wind = R.t / 0.8; } }
    else { f.wind = 0; f.sx = near(f.sx, out ? W + 460 : W - 210 + Math.sin(f.t * 0.8) * 70, 1.8, dt); f.x = S.cam + f.sx; f.y = near(f.y, clamp(bodyY(p) - 90, 190, 380) + Math.sin(f.t * 1.4) * 50, 1.6, dt); if (out && f.sx > W + 340) f.life = 0; }
    if ((f.tick = (f.tick || 0) - dt) < 0) { f.tick = 0.1; for (const s of S.strokes) if (!s.fixed && !s.hide && s !== S.cur && !(s.lit > S.t)) { const i = s.pts.findIndex(q => q.on && Math.hypot((q.x - f.x) / 80, (q.y - f.y) / 96) < 1); if (i >= 0) { s.lit = S.t + 1.2; burnFrom(s, i, 45, 0.06); } } }
    if (f.stag > 0 || out || R) return; f.rest -= dt; if (f.rest > 0) return; const k = f.n++ % 4; f.rest = lerp(2.3, 1.7, hard());
    if (k === 0 || k === 2) { for (let i = 0; i < (k ? 3 : 2); i++) { const a = Math.atan2(bodyY(p) - f.y, p.x + p.vx * 0.3 - f.x) + (i - 0.5) * 0.3; S.foes.push({ kind: 'missile', skin: 'fire', x: f.x + Math.cos(a) * 70, y: f.y + Math.sin(a) * 70, a, v: lerp(360, 440, hard()), turn: 0.3, r: 17, life: 5, mine: false, puff: 9 }); } Sound.fx.whoosh(); }
    else if (k === 1) { say(f.x, f.y - 130, 'Go, little ones!'); for (let i = 0; i < 2; i++) if (S.foes.filter(q => q.kind === 'spark').length < 4) { const s = spawnBeast('spark'); s.x = f.x - 60 - i * 70; s.y = f.y - 40; s.vx = -rnd(180, 330); s.vy = -260; s.toss = true; s.air = true; } f.rest += 0.6; }
    else { const dx = p.x - f.x, dy = bodyY(p) - f.y, l = Math.hypot(dx, dy) || 1; f.ram = { t: 0, vx: dx / l * 720, vy: dy / l * 720 }; Sound.fx.charge(); }
  },
  spark(f, dt) {
    const p = S.p; f.ph += dt * 9; if (f.air) { f.vy += 1100 * dt; f.x += f.vx * dt; f.y += f.vy * dt; if (landing(f, dt)) { f.toss = false; f.vx = 0; } if (f.y > H + 40 || (S.lava && f.y > LAVA + 10)) f.life = 0; return; } if (!floorAt(f.x, f.y + 33, 14, 14)) { f.air = true; f.vy = -120; f.vx = f.dir * 110; return; }
    f.dir = Math.sign(p.x - f.x) || 1; if (Math.abs(p.x - f.x) > 20) runOnLines(f, lerp(85, 120, hard()), dt); if ((f.rest = (f.rest ?? 1.4) - dt) < 0) { f.rest = 1.9; for (const s of S.strokes) if (!s.fixed && !s.hide) { const i = s.pts.findIndex(q => q.on && Math.hypot(q.x - f.x + f.dir * 30, q.y - f.y - 33) < 16); if (i >= 0) { burnFrom(s, i, 5, 0.12); break; } } }
  },
});
function burnFrom(s, i, n, v) { for (const d of [-1, 1]) S.burn.push({ s, i, d, t: 0, n, v }); Sound.fx.charge(); }
const boss4 = () => S.foes.find(f => (f.kind === 'blaze' || f.kind === 'air') && !f.out);
function cast4Step(dt) { // the water, the hot floor and what puts it out
  const p = S.p, w = S.water, f = boss4(); if (!f) { if (S.lava && S.lava.calm && S.lava.on && (w || S.foes.some(q => q.fire))) S.lava.on = false; if (w && !(S.level && S.level.L.water)) S.water = null; if (!w) { if (S.level && S.level.L.water && !w) S.water = { x: S.level.L.water, y: 405, on: false, still: true }; return; } }
  if (w && !w.on) { if (!w.still) { if (w.x < S.cam + 60 || w.x > S.cam + W - 60) w.x = clamp(w.x, S.cam + 90, S.cam + W - 90); w.y = near(w.y, clamp(p.y - 92, 180, 440), 1.6, dt); } if (Math.hypot(w.x - p.x, w.y - bodyY(p)) < 74) { w.on = true; say(w.x, w.y - 60, w.hot ? 'Burn, burn!' : f && f.kind === 'air' ? 'I hate wind!' : 'I hate fire!', 'blue'); Sound.fx.win(); dust(w.x, w.y, 20, '#3aa0e8', 320); } }
  for (const m of S.foes) if (m.wet) { S.burn = S.burn.filter(b => !(b.x && Math.hypot(b.x - m.x, b.y - m.y) < 46 && (steam(b.x, b.y), true))); for (const q of S.foes) if (q.skin === 'fire' && !q.mine && Math.hypot(q.x - m.x, q.y - m.y) < 34) { q.dead = m.dead = true; steam(q.x, q.y); S.diverted++; } }
  if (f && p.safe <= 0) for (const b of S.burn) if (b.x && Math.hypot(b.x - p.x, b.y - 12 - p.y) < 26) { hurt(false, b.d); break; }
}
function steam(x, y) { for (let i = 0; i < 5; i++) S.bits.push({ x: x + rnd(-10, 10), y, vx: rnd(-30, 30), vy: -rnd(50, 120), t: 0.7, m: 0.7, c: '#b9c4c8', r: rnd(4, 8), ring: true }); Sound.fx.land(); }
// ---------- drawing ----------
Object.assign(DRAW, {
  scrib(f, tone) {
    if (!f.out) { for (const m of f.mess) { m.t += 1 / 60; const n = Math.min(64, 4 + m.t * 60 | 0), P = scribblePts(n, m.r, m.s); g.save(); g.translate(S.cam + m.x, m.y); g.globalAlpha = 0.62; ink(P, 3.4, INK, false, m.s * 9, 0.5); g.restore(); }
      for (const B of f.box) if (B.t > 0) { const q = 78, t = B.t, k = clamp(t / 0.35, 0, 1), C = [[-q, -q + 8], [q - 6, -q], [q, q - 6], [-q + 8, q], [-q, -q + 8]], P = [[C[0][0], C[0][1]]]; for (let i = 0; i < 4; i++) { const e = clamp(k * 4 - i, 0, 1); if (e > 0) P.push([lerp(C[i][0], C[i + 1][0], e), lerp(C[i][1], C[i + 1][1], e)]); } g.save(); g.translate(B.x, B.y); if (t < 1.1) { sharp(P, 5, RED, 1); if (t > 0.3) ink(scribblePts(Math.max(2, (t - 0.3) * 90 | 0), 70, 1), 4, RED, false, 5, 0.6); } else { g.globalAlpha = clamp((1.55 - t) * 3, 0, 1); for (const o of [0, 7]) { sharp([[-q, -q * 0.8 + o], [q, q * 0.8 + o]], 8, RED, o); sharp([[-q, q * 0.9 + o], [q * 1.1, -q + o]], 8, RED, o + 2); } } g.restore(); }
      for (const N of f.snatch) { g.save(); g.translate(N.x, N.y); g.globalAlpha = 0.5; sharp([[0, 0], [f.x - N.x, f.y - N.y]], 1.8, RED, 4); g.globalAlpha = 1; g.rotate(Math.sin(clock * 40) * 0.12); ink(N.pts, 6, RED, false, 3, 1.4); g.restore(); } }
    const u = Math.sin, w = (f.wind || 0) + (f.mad && !f.out ? 0.5 + 0.5 * Math.sin(clock * 22) : 0), o = k => [u(clock * 1.4 + k) * 0.6, 1, 1, u(clock * 1.9 + k * 2) * 16, Math.cos(clock * 1.6 + k) * 16]; g.translate(f.x, f.y); g.rotate(f.a + shake3(f) + u(clock * 1.2) * 0.05); if (S.p.x > f.x) g.scale(-1, 1); rig('scrib', { body: [0, 1 + w * 0.1, 1 + w * 0.1], topL: [u(clock * 2.2) * 0.06, 1 + u(clock * 3) * 0.05, 1 + u(clock * 2.6) * 0.05], orb: [u(clock * 2.7 + 1) * 0.07, 1 + u(clock * 3.4) * 0.05, 1 - u(clock * 3.4) * 0.05], eyeL: [0, 1, 1 + w * 0.5], eyeR: [0, 1, 1 + w * 0.3], s1: o(0), s2: o(2), s3: o(4) }, tone);
  },
  blaze(f, tone) { const u = Math.sin, w = f.wind || 0; g.translate(f.x, f.y); if (!f.out) { if (Math.random() < 0.5) S.bits.push({ x: f.x + rnd(-60, 60), y: f.y + rnd(-60, 40), vx: rnd(-20, 20), vy: -rnd(60, 160), t: 0.7, m: 0.7, c: Math.random() < 0.5 ? '#ffa96e' : '#ffd84d', r: rnd(2, 5) }); } g.rotate(f.a + shake3(f)); const s = f.out ? clamp(f.life / 3, 0.1, 1) : 1; g.translate(0, 96); g.scale(s * (1 + w * 0.12), s * (1 + u(clock * 7) * 0.035 + w * 0.08)); g.transform(1, 0, u(clock * 3.3) * 0.07 - (f.ram && f.ram.t > 0.8 ? Math.sign(f.ram.vx) * -0.25 : 0), 1, 0, 0); g.translate(0, -96); rig('blaze', { heart: [u(clock * 4) * 0.05, 1 + u(clock * 6) * 0.04, 1 - u(clock * 6) * 0.05] }, tone); },
  spark(f, tone) { const q = Math.abs(Math.sin(f.ph)); g.translate(f.x, f.y - q * 5); g.rotate(f.a + (f.air ? clamp(f.vx / 900, -0.4, 0.4) : 0)); g.translate(0, 30); g.scale(1 + (1 - q) * 0.1, 0.9 + q * 0.16); g.transform(1, 0, Math.sin(f.ph * 0.7) * 0.12, 1, 0, 0); g.translate(0, -30); rig('spark', {}, tone); },
});
function drawCast4Skin(f) {
  if (f.skin === 'scrawl') { f.spin += 0.12; g.save(); g.translate(f.x, f.y); g.rotate(f.spin); ink(f.pts, 6, f.mine ? TEAL : RED, false, 3, 1.2); g.restore(); return true; }
  if (f.skin === 'scrap') { g.save(); g.translate(f.x, f.y); g.rotate(clock * 7); rig('scrap', {}, f.mine ? 'teal' : 'ink'); g.restore(); return true; } return false;
}
