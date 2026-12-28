import { Stage, TIERS } from './stage.js';
import { STAGES, CHANGES, NOW, END, yearAt, sizeAt } from './timeline.js';

const $ = id => document.getElementById(id), root = document.documentElement, clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const coarse = matchMedia('(pointer:coarse)').matches, still = matchMedia('(prefers-reduced-motion: reduce)').matches;
let stage;
try { stage = new Stage($('view'), { small: coarse || Math.min(innerWidth, innerHeight) < 520, tier: coarse ? 3 : 1 }); }
catch (e) { console.error(e); $('intro').hidden = true; $('fail').hidden = false; throw e; }

const st = { t: 0, play: false, rate: 1, begun: false, sound: null, hush: true, drag: null };
const line = $('line'), track = $('track');

// --- words ------------------------------------------------------------------
const sig = (x, n = 2) => { const p = Math.pow(10, Math.floor(Math.log10(x)) - n + 1); return Math.round(x / p) * p; };
function when(y) {
  const a = Math.abs(y); if (a < 3) return ['Today', ''];
  const v = sig(a, a > 1e9 ? 2 : a > 1e8 ? 3 : 2), txt = v >= 1e9 ? `${+(v / 1e9).toFixed(1)} billion` : v >= 1e6 ? `${+(v / 1e6).toFixed(1)} million` : Math.round(v).toLocaleString('en-US');
  return [txt, y < 0 ? 'years ago' : 'years from now'];
}
function long(m) { const f = (v, u) => `${v < 10 ? +v.toFixed(1) : Math.round(v)} ${u}`; return m < 1e-3 ? f(m * 1e6, 'µm') : m < 0.01 ? f(m * 1e3, 'mm') : m < 1 ? f(m * 100, 'cm') : m < 1e3 ? f(m, 'm') : m < 1e5 ? f(m / 1e3, 'km') : `${sig(m / 1e3).toLocaleString('en-US')} km`; }

// --- the line -----------------------------------------------------------------
const pct = t => t / END * 100;
STAGES.forEach((s, i) => { const b = document.createElement('i'); b.style.left = pct(s.t) + '%'; if (s.t > NOW) b.className = 'f'; if (s.t === NOW) b.className = 'now'; $('ticks').append(b); });
let shown = -1, shownC = -1, thumb = $('thumb');
function words() {
  const S = stage.now, i = S.i, k = S.u < 0.5 ? i : i + 1, s = STAGES[k], y = when(yearAt(st.t));
  $('num').textContent = y[0]; $('unit').textContent = y[1]; $('size').textContent = long(sizeAt(st.t));
  if (k !== shown) { shown = k; for (const [id, v] of [['title', s.title], ['name', s.name], ['text', s.text]]) $(id).textContent = v; const c = $('card'); c.classList.remove('in'); void c.offsetWidth; c.classList.add('in'); $('guess').hidden = s.t <= NOW; line.setAttribute('aria-valuetext', `${y.join(' ')}: ${s.title}`); }
  if (i !== shownC) { shownC = i; $('change').textContent = CHANGES[i] || ''; } $('prog').style.transform = `scaleX(${S.u})`;
  $('changing').classList.toggle('off', st.t >= END - 0.05);
  line.style.setProperty('--p', pct(st.t) + '%'); line.setAttribute('aria-valuenow', st.t.toFixed(1)); root.classList.toggle('future', st.t > NOW + 0.5);
}
const at = e => { const r = track.getBoundingClientRect(); return clamp((e.clientX - r.left) / r.width, 0, 1) * END; };
function seek(t) { st.t = clamp(t, 0, END); begin(false); }
const near = t => STAGES.reduce((b, s, i) => Math.abs(s.t - t) < Math.abs(STAGES[b].t - t) ? i : b, 0);
function tip(e) { const t = at(e), i = near(t), s = STAGES[i], r = track.getBoundingClientRect(), T = $('tip'); T.hidden = false; root.classList.add('tipping'); const w = T.offsetWidth; T.style.left = clamp(e.clientX - r.left - w / 2, -8, r.width - w + 8) + 'px'; $('tipt').textContent = s.title; const y = when(s.year); $('tipy').textContent = y.join(' '); thumb.style.backgroundPosition = `${(i % 5) / 4 * 100}% ${Math.floor(i / 5) / 3 * 100}%`; }
const tipOff = () => { $('tip').hidden = true; root.classList.remove('tipping'); };
let resume = false;
line.addEventListener('pointerdown', e => { line.setPointerCapture(e.pointerId); line.classList.add('ptr'); resume = st.play; st.play = false; st.scrub = true; seek(at(e)); tip(e); line.focus({ preventScroll: true }); });
line.addEventListener('pointermove', e => { if (st.scrub) seek(at(e)); if (st.scrub || e.pointerType === 'mouse') tip(e); });
const up = () => { if (!st.scrub) return; st.scrub = false; if (resume && st.t < END) play(true); if (coarse) tipOff(); };
line.addEventListener('pointerup', up); line.addEventListener('pointercancel', up); line.addEventListener('pointerleave', () => { if (!st.scrub) tipOff(); });

// --- controls ------------------------------------------------------------------
function begin(p = true) { if (!st.begun) { st.begun = stage.begun = true; root.classList.add('begun'); setTimeout(() => { $('intro').hidden = true; }, 900); } if (p) play(true); }
function play(p) { if (p && st.t >= END - 0.05) st.t = 0; st.play = p; $('play').setAttribute('aria-label', p ? 'Pause' : 'Play'); root.classList.toggle('playing', p); }
function hop(d) { const e = 0.35; const n = d > 0 ? STAGES.find(s => s.t > st.t + e) : [...STAGES].reverse().find(s => s.t < st.t - e - (st.play ? 1.2 : 0)); seek(n ? n.t : d > 0 ? END : 0); }
$('start').onclick = () => begin(); $('play').onclick = () => { begin(false); play(!st.play); }; $('prev').onclick = () => hop(-1); $('next').onclick = () => hop(1);
$('rate').onclick = () => { st.rate = { 1: 2, 2: 0.5, 0.5: 1 }[st.rate]; $('rate').textContent = st.rate + '×'; $('rate').setAttribute('aria-label', `Speed ${st.rate} times`); };
$('home').onclick = () => { const U = stage.user, two = Math.PI * 2; stage.eased.yaw = ((stage.eased.yaw + Math.PI) % two + two) % two - Math.PI; Object.assign(U, { yaw: 0, pitch: 0, zoom: 1 }); turned(); };
$('sound').onclick = async () => { if (!st.sound) { const { Sound } = await import('./sound.js'); st.sound = new Sound(); } st.hush = !st.hush; st.sound.set(!st.hush); $('sound').setAttribute('aria-pressed', !st.hush); };
$('hide').onclick = () => bare(true);
function bare(b) { root.classList.toggle('bare', b ?? !root.classList.contains('bare')); }
$('full').onclick = () => { document.fullscreenElement ? document.exitFullscreen() : root.requestFullscreen?.().catch(() => { }); }; if (!document.fullscreenEnabled) $('full').hidden = true;
addEventListener('keydown', e => {
  line.classList.remove('ptr');
  if (e.metaKey || e.ctrlKey || e.altKey) return; const btn = e.target.closest?.('button');
  if (e.key === ' ') { if (btn) return; e.preventDefault(); begin(false); play(!st.play); } else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); const d = e.key === 'ArrowRight' ? 1 : -1; e.shiftKey ? hop(d) : seek(st.t + d); } else if (e.key === 'Home') seek(0); else if (e.key === 'End') seek(END); else if (e.key === 'h' || e.key === 'H') bare(); else if (e.key === 'Escape') bare(false);
});

// --- turning the model ----------------------------------------------------------
const view = $('view'), ptr = new Map(); let pinch = 0, moved = 0;
const turned = () => root.classList.toggle('turned', Math.abs(stage.user.yaw) + Math.abs(stage.user.pitch) > 0.02 || stage.user.zoom !== 1);
view.addEventListener('pointerdown', e => { view.setPointerCapture(e.pointerId); ptr.set(e.pointerId, [e.clientX, e.clientY]); moved = 0; root.classList.add('grab'); });
view.addEventListener('pointermove', e => { const p = ptr.get(e.pointerId); if (!p) return; const dx = e.clientX - p[0], dy = e.clientY - p[1]; p[0] = e.clientX; p[1] = e.clientY; moved += Math.abs(dx) + Math.abs(dy); const U = stage.user;
  if (ptr.size === 1) { U.yaw -= dx * 0.0062; U.pitch = clamp(U.pitch + dy * 0.005, -1.4, 1.45); } else { const [a, b] = [...ptr.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch) U.zoom = clamp(U.zoom * pinch / d, 0.28, 2.6); pinch = d; } turned(); });
const lift = e => { ptr.delete(e.pointerId); pinch = 0; if (!ptr.size) root.classList.remove('grab'); if (moved < 4 && root.classList.contains('bare')) bare(false); }; view.addEventListener('pointerup', lift); view.addEventListener('pointercancel', lift);
view.addEventListener('wheel', e => { e.preventDefault(); stage.user.zoom = clamp(stage.user.zoom * Math.exp(e.deltaY * 0.0011), 0.28, 2.6); turned(); }, { passive: false });
view.addEventListener('webglcontextlost', e => { e.preventDefault(); st.lost = true; $('fail').hidden = false; $('failt').textContent = 'The 3D view stopped. Reload the page to start it again.'; });

// --- the loop -------------------------------------------------------------------
const fit = () => stage.size(innerWidth, innerHeight, devicePixelRatio || 1); addEventListener('resize', fit); fit();
let last = performance.now(), acc = 0, n = 0, calm = 0, warm = 0, best = 0;
function tune(ms) { // keep it smooth: trade detail for frame rate, and take it back when there is room
  if (warm++ < 25 || ms > 400) return; acc += ms; if (++n < 45) return; const m = acc / n; acc = n = 0;
  if (m > 24 && stage.tier < TIERS.length - 1) { best = stage.tier + 1; stage.setTier(stage.tier + (m > 48 ? 2 : 1)); calm = 0; warm = 10; } else if (m < 13 && stage.tier > best) { if (++calm > 4) { calm = 0; stage.setTier(stage.tier - 1); warm = 10; } }
}
function tick(now) {
  if (st.lost || st.hold) return; requestAnimationFrame(tick); const ms = now - last; last = now; const dt = Math.min(ms / 1000, 0.1);
  if (st.play && !st.scrub) { st.t += dt * st.rate; if (st.t >= END) { st.t = END; play(false); } }
  stage.frame(st.t, still && !st.play ? dt * 0.35 : dt); stage.render(); words(); tune(ms); if (st.sound && !st.hush) st.sound.tick(st.t, stage.uw);
}
window.__evo = { st, stage, seek, step(t, dt = 0.016) { st.hold = true; st.t = t; stage.first = true; stage.frame(t, dt); stage.render(); words(); } };
// visit each kind of scene once behind the title, so nothing stalls during play
const tour = [0, 20, 41, 63, 90, 104, 119, 135, 152, 171, 191, 213, 240, 0];
(function warmUp() {
  const t = tour.shift(); stage.first = true; stage.frame(t, 0.016); stage.render();
  if (tour.length) return setTimeout(warmUp, 0);
  root.classList.add('ready'); last = performance.now(); requestAnimationFrame(tick);
})();
