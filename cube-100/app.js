import { corners, edges, squares, shellFaces } from './ncube.js';
import { Scene, ALL_CORNERS_TO, ALL_EDGES_TO } from './scene.js';

const $ = id => document.getElementById(id), TOP = 100;
const calm = matchMedia('(prefers-reduced-motion: reduce)'), small = matchMedia('(max-width:899px),(max-height:560px)'), low = matchMedia('(max-height:560px)');
let still = calm.matches;

/* ---------- words and numbers ---------- */
const NAMES = { 2: 'Square', 3: 'Cube', 4: 'Tesseract', 5: 'Penteract', 6: 'Hexeract', 7: 'Hepteract', 8: 'Octeract', 9: 'Enneract', 10: 'Dekeract' };
// Each line stays up until the next key, so a line that covers a range is written from n.
const SAY = {
  2: 'A square: four corners, four edges, two directions to move in.',
  3: 'Slide the square in a direction at right angles to itself and it sweeps out a cube.',
  4: 'Slide the cube along a fourth direction. When one cube sits inside the other, both are really the same size. The inner one is only farther away in 4D.',
  5: 'Ten tesseracts wall it in, the way six squares wall in a cube.',
  6: 'Six edges now meet at every corner, all at right angles to one another.',
  7: 'Each corner is a list of seven plus or minus choices, one per direction.',
  8: '256 corners, one for every possible byte. An edge joins two bytes that differ in a single bit.',
  9: 'The longest diagonal is now exactly three times the side.',
  10: 'A ball that touches all 20 walls fills only a quarter of one percent of the space inside.',
  11: 'The outline is turning into a gem. Every facet is a square face seen at a slant.',
  12: 'The last cube here with every edge drawn: all 24,576.',
  13: 'The strands are closed walks along real edges, each using every direction exactly twice.',
  15: 'The last cube here with every corner drawn: all 32,768.',
  16: 'From here the dots are a fair random sample of the corners.',
  20: 'Over a million corners, and most of their shadows crowd towards the middle.',
  25: 'Corner to opposite corner is exactly five times the side.',
  26: 'Opposite corners keep drifting apart, yet every edge still has length one.',
  30: n => `Over a billion corners. The bright core is a bell curve, made by adding ${n} plus or minus steps.`,
  33: 'More corners than there are people alive.',
  40: n => `The shell is still exact: ${big(shellFaces(n))} faces, each one a real square of the ${n}-cube.`,
  50: n => `Two random corners differ in about half of the ${n} directions, almost never in just a few.`,
  64: 'One corner for every 64-bit number a computer can hold.',
  65: 'Each new direction still does one thing: it doubles the corners.',
  70: 'Nearly all the corners sit in the glow. Hardly any reach the glass.',
  79: 'The corners now outnumber the atoms in 12 grams of carbon.',
  90: n => `Each corner touches ${n} edges, all at right angles to one another.`,
  100: 'At a billion corners a second, visiting them all would take about 40 trillion years.',
};
const say = n => { let k = n; while (!SAY[k]) k--; return typeof SAY[k] === 'function' ? SAY[k](n) : SAY[k]; };
const big = x => x.toLocaleString('en-US');
// 1.27 × 10^30, rounded from the exact integer. Only digits go in, so innerHTML is safe.
const short = x => { const s = x.toString(); if (s.length < 10) return big(x); const [m, e] = Number(x).toExponential(2).split('e+'); return `${m} × 10<sup>${e}</sup>`; };

function drawn(n, o) {
  const parts = [];
  if (o.corners) parts.push(n <= ALL_CORNERS_TO ? `all ${big(corners(n))} corners` : `${big(1 << ALL_CORNERS_TO)} corners chosen at random`);
  if (o.edges) parts.push(n <= ALL_EDGES_TO ? `all ${big(edges(n))} edges` : n < 15 ? 'a fading sample of edges, and 200 closed walks along real edges' : '200 closed walks along real edges');
  if (o.shell && n > 3) parts.push(n < 7 && !o.symmetric ? 'the square faces as panes' : `the exact outline, ${big(shellFaces(n))} faces`);
  return parts.length ? `On screen: ${parts.join('; ')}.` : 'Every layer is switched off.';
}

/* ---------- timeline: slow through the first dimensions, quicker as they become alike ---------- */
const starts = [0]; // starts[i] = seconds at which dimension i+2 is reached
for (let n = 2; n < TOP; n++) starts.push(starts.at(-1) + 0.55 + 4.9 * Math.exp(-(n - 2) / 5.5));
const LEN = starts.at(-1), holdOf = n => 0.42 * Math.exp(-(n - 2) / 14);
function dimAt(t) {
  if (t >= LEN) return TOP;
  let i = 0, j = starts.length - 1; while (j - i > 1) { const m = i + j >> 1; starts[m] <= t ? i = m : j = m; }
  const f = (t - starts[i]) / (starts[i + 1] - starts[i]), h = holdOf(i + 2);
  return i + 2 + Math.max(0, (f - h) / (1 - h));
}

let scene;
try { scene = new Scene($('view')); } catch (e) { $('fail').hidden = false; $('read').hidden = $('bar').hidden = $('top').hidden = $('hint').hidden = true; throw e; }

const state = { t: 0, playing: !still, speed: 1, target: null };
let shown = 0;

function readout(d) {
  // The words change as soon as the new direction can be seen growing.
  const n = Math.min(TOP, Math.floor(d) + (d - Math.floor(d) > 0.2 ? 1 : 0));
  if (n === shown) return; shown = n;
  $('num').textContent = n; $('name').textContent = NAMES[n] || `${n}-cube`; $('say').textContent = say(n);
  const narrow = small.matches, f = narrow ? short : big;
  [corners(n), edges(n), squares(n)].forEach((x, i) => { const el = $('f' + i); el.innerHTML = f(x); el.className = !narrow && x > 10n ** 20n ? 'long' : ''; });
  const r = Math.sqrt(n); $('f3').textContent = `${Number.isInteger(r) ? 'exactly ' + r : r.toFixed(3)} × the side`;
  $('drawn').textContent = drawn(n, scene.opts);
  $('scrub').setAttribute('aria-valuetext', `${n} dimensions`);
  for (const b of $('ticks').children) b.classList.toggle('on', +b.dataset.n === n);
}
const ticks = [2, 3, 4, 5, 6, 7, 8, 9, 10, 15, 20, 30, 40, 50, 60, 70, 80, 90, 100];
$('ticks').innerHTML = ticks.map(n => `<button tabindex="-1" data-n="${n}" aria-label="Go to ${n} dimensions">${n}</button>`).join('');
function layoutTicks() {
  const w = $('track').clientWidth - 18; let last = -99;
  for (const b of $('ticks').children) {
    const n = +b.dataset.n, x = 9 + starts[n - 2] / LEN * w, keep = n === 100 || (x - last > 27 && w - x > 34);
    b.hidden = !keep; if (keep) last = x; b.style.left = x + 'px';
  }
}

/* ---------- controls ---------- */
const label = () => { $('play').textContent = state.playing ? 'Pause' : state.target == null && state.t >= LEN ? 'Replay' : 'Play'; };
function play(on = !state.playing) { if (on && state.t >= LEN) state.t = 0; state.playing = on; state.target = null; label(); }
function glide(n) { state.playing = false; state.target = Math.min(TOP, Math.max(2, n)); if (still) goto(state.target); label(); }
function step(by) { const n = state.target ?? (by > 0 ? Math.floor(scene.d + 1e-6) : Math.ceil(scene.d - 1e-6)); glide(n + by); }
const timeOf = d => { if (d >= TOP) return LEN; const i = Math.floor(d), f = d - i, h = holdOf(i); return starts[i - 2] + (f > 1e-9 ? h + f * (1 - h) : 0) * (starts[i - 1] - starts[i - 2]); };
function goto(d) { state.playing = false; state.target = null; state.t = timeOf(d); label(); }
$('play').onclick = () => play();
$('prev').onclick = () => step(-1); $('next').onclick = () => step(1);
$('speed').onclick = () => { state.speed = { 1: 2, 2: 4, 4: 0.5, 0.5: 1 }[state.speed]; $('speed').firstChild.data = `${state.speed === 0.5 ? '½' : state.speed}×`;  };
$('scrub').oninput = e => { state.t = e.target.value * LEN; state.playing = false; state.target = null; label(); };
$('ticks').onclick = e => { const n = +e.target.dataset.n; if (!n) return; glide(n); };
for (const k of ['symmetric', 'turnHidden', 'autoRotate', 'shell', 'edges', 'corners']) $(k).onclick = () => toggle(k);
function toggle(k) { const v = scene.opts[k] = !scene.opts[k]; $(k).setAttribute('aria-pressed', v); if (k === 'symmetric' && v) scene.goHome(); shown = 0; }
$('reset').onclick = () => scene.goHome();
$('more').onclick = () => { const o = $('bar').classList.toggle('open'); $('more').setAttribute('aria-expanded', o); };
$('how').onclick = () => $('about').showModal(); $('close').onclick = () => $('about').close();
$('about').onclick = e => { if (e.target === $('about')) $('about').close(); };
function motion() { still = scene.still = calm.matches; if (still) { state.playing = false; label(); for (const k of ['autoRotate', 'turnHidden']) if (scene.opts[k]) toggle(k); } }
motion(); calm.addEventListener('change', motion);
// After a click with the mouse, hand the keyboard back so Space always means play.
for (const b of document.querySelectorAll('#bar button,#top button')) b.addEventListener('pointerup', e => { if (e.pointerType === 'mouse') setTimeout(() => b.blur()); });
document.addEventListener('pointerdown', e => { if (!$('bar').contains(e.target)) { $('bar').classList.remove('open'); $('more').setAttribute('aria-expanded', false); } });

addEventListener('keydown', e => {
  if (e.metaKey || e.ctrlKey || e.altKey || $('about').open) return;
  const onButton = e.target.tagName === 'BUTTON', turn = { ArrowLeft: [-40, 0], ArrowRight: [40, 0], ArrowUp: [0, -40], ArrowDown: [0, 40] }[e.key];
  if (e.shiftKey && turn) { e.preventDefault(); scene.home = 0; scene.idle = 0; return scene.rotate(...turn); }
  if (e.repeat && !turn) return e.key === ' ' && !onButton ? e.preventDefault() : undefined;
  const act = { ' ': () => play(), ArrowRight: () => step(1), ArrowLeft: () => step(-1), ArrowUp: () => step(1), ArrowDown: () => step(-1), s: () => toggle('symmetric'), r: () => scene.goHome(), h: () => { document.body.classList.toggle('bare'); fit(); },
    f: () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.())?.catch?.(() => {}) }[e.key.length === 1 ? e.key.toLowerCase() : e.key];
  if (!act || (onButton && e.key === ' ')) return; e.preventDefault(); act();
});

/* Drag to turn, two fingers or wheel to zoom, release to let it coast. */
const cv = $('view'), touch = new Map(); let gap = 0, lastMove = 0;
cv.addEventListener('pointerdown', e => {
  if (e.pointerType === 'mouse' && e.button) return;
  if (e.isPrimary) touch.clear();
  touch.set(e.pointerId, [e.clientX, e.clientY]); gap = 0; lastMove = e.timeStamp;
  scene.dragging = true; scene.idle = 0; scene.vel.set(0, 0); cv.classList.add('held'); $('hint').classList.add('gone');
  try { cv.setPointerCapture(e.pointerId); } catch { /* the window listeners below cover it */ }
});
addEventListener('pointermove', e => {
  const p = touch.get(e.pointerId); if (!p) return;
  if (e.pointerType === 'mouse' && !e.buttons) return up(e);
  const dx = e.clientX - p[0], dy = e.clientY - p[1]; p[0] = e.clientX; p[1] = e.clientY;
  if (touch.size === 1) { scene.rotate(dx, dy); const now = e.timeStamp, dt = Math.max(4, now - lastMove) / 1000; lastMove = now; scene.vel.lerp({ x: dx / dt, y: dy / dt }, 0.35); }
  else { const [a, b] = [...touch.values()], g = Math.hypot(a[0] - b[0], a[1] - b[1]); if (gap) scene.zoomBy(g / gap); gap = g; scene.vel.set(0, 0); }
});
function letGo() { gap = 0; scene.dragging = false; cv.classList.remove('held'); scene.vel.clampLength(0, 2400); if (still) scene.vel.set(0, 0); }
function up(e) { if (!touch.delete(e.pointerId)) return; gap = 0; if (e.timeStamp - lastMove > 80) scene.vel.set(0, 0); if (!touch.size) letGo(); }
for (const k of ['pointerup', 'pointercancel']) addEventListener(k, up); cv.addEventListener('lostpointercapture', up);
addEventListener('blur', () => { touch.clear(); scene.vel.set(0, 0); letGo(); });
cv.addEventListener('wheel', e => { e.preventDefault(); scene.zoomBy(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : e.deltaMode ? 0.03 : 0.0012))); }, { passive: false });
cv.addEventListener('dblclick', () => scene.goHome());
cv.addEventListener('webglcontextlost', () => { $('lost').hidden = false; }); cv.addEventListener('webglcontextrestored', () => { $('lost').hidden = true; drawnAs = ''; });

/* ---------- layout and loop ---------- */
function fit() {
  const w = innerWidth, h = innerHeight; if (!w || !h) return;
  const bare = document.body.classList.contains('bare');
  let box = { x: 0, y: 0, w, h };
  if (!bare) {
    const bar = $('bar').offsetHeight - 16, r = $('read').getBoundingClientRect(); document.body.style.setProperty('--barh', bar + 'px');
    if (w >= 900 || low.matches) { const y = low.matches ? 34 : 0; box = { x: r.right - 10, y, w: Math.max(120, w - r.right + 10), h: h - bar - y }; }
    else { const top = Math.max(r.height, 158) + 14; box = { x: 0, y: top, w, h: Math.max(120, h - top - bar) }; }
  }
  scene.resize(w, h, box); layoutTicks();
}
addEventListener('resize', () => { shown = 0; readout(scene.d); fit(); });
document.fonts?.ready.then(fit);

function tick(dt) {
  if (state.playing) { state.t += dt * state.speed; if (state.t >= LEN) { state.t = LEN; state.playing = false; label(); } scene.d = dimAt(state.t); }
  else if (state.target != null) {
    const go = state.target - scene.d, v = dt * state.speed * Math.max(0.55, Math.abs(go) * 1.6);
    scene.d = Math.abs(go) <= v ? state.target : scene.d + Math.sign(go) * v; state.t = timeOf(scene.d);
    if (scene.d === state.target) { state.target = null; label(); }
  } else scene.d = dimAt(state.t);
  readout(scene.d);
  const s = $('scrub'); if (document.activeElement !== s || state.playing || state.target != null) s.value = state.t / LEN;
  s.style.setProperty('--at', `calc(9px + (100% - 18px) * ${state.t / LEN})`);
  document.body.classList.toggle('close', scene.zoom > 1.25);
  scene.update(dt);
}

/* If the graphics chip can't keep up, lower the resolution a notch rather than drop frames.
   A display that simply refreshes at 30 Hz gains nothing from that, so undo it and stop. */
const pace = { times: [], bad: 0, good: 0, before: 0, fixed: false, raised: false };
function watchPace(ms) {
  if (ms > 100 || document.hidden || pace.fixed) return;
  pace.times.push(ms); if (pace.times.length < 50) return;
  const mid = pace.times.sort((a, b) => a - b)[25]; pace.times.length = 0;
  if (pace.before) {
    if (mid > pace.before * 0.9) { scene.quality = Math.min(1, scene.quality / 0.8); pace.fixed = true; pace.before = 0; return fit(); }
    pace.before = 0;
  }
  if (mid > 22) { pace.good = 0; if (++pace.bad >= 2 && scene.quality > 0.5) { pace.before = mid; pace.bad = 0; scene.quality = Math.max(0.5, scene.quality * 0.8); fit(); } }
  else { pace.bad = 0; if (mid < 12 && scene.quality < 1 && !pace.raised && ++pace.good > 14) { pace.raised = true; scene.quality = Math.min(1, scene.quality / 0.8); fit(); } }
}
document.addEventListener('visibilitychange', () => { pace.times.length = pace.bad = 0; last = 0; });

let last = 0, drawnAs = '', skipped = true;
function loop(now) {
  const dt = last ? (now - last) / 1000 : 0; last = now;
  if (dt && now > 2500 && !skipped) watchPace(dt * 1000);
  tick(Math.min(dt, 0.1));
  // Nothing moving, nothing to redraw.
  const sig = scene.signature(); skipped = sig === drawnAs && (still || !scene.strands.visible);
  if (!skipped) { scene.render(); drawnAs = sig; }
  if (!window.hypercube.paused) requestAnimationFrame(loop);
}
window.hypercube = { scene, state, tick, starts, goto, paused: false };
$('load').hidden = true; label(); readout(2); fit(); requestAnimationFrame(loop);
