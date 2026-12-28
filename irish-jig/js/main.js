// Clock, cameras, player controls and the frame loop.
import * as THREE from 'three';
import { clamp, lerp, sstep } from './sdf.js';
import { buildDance, SECTIONS, DURATION, tOf, eOf } from './choreo.js';
import { buildDancer } from './dancer.js';
import { Stage, environment } from './stage.js';
import { Post } from './post.js';
import { Band } from './music.js';

const $ = (s) => document.querySelector(s), test = new URLSearchParams(location.search).has('test');
const canvas = $('#view');

async function boot() {
  const say = async (m, f) => { $('#msg').textContent = m; $('#fill').style.transform = `scaleX(${f})`; await new Promise((r) => setTimeout(r, 30)); };
  let r;
  try { r = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: test }); }
  catch (e) { $('#msg').textContent = 'This needs WebGL 2, which this browser has turned off.'; return; }
  r.toneMapping = THREE.NoToneMapping; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap; r.setPixelRatio(1); r.setClearColor(0x040a0c, 1);
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(30, 1, 0.08, 70);
  await say('Raising the stones', 0.04);
  scene.environment = environment(r); scene.environmentIntensity = 0.5;
  const stage = new Stage(scene, r), dance = buildDance(), post = new Post(r);
  const small = Math.min(innerWidth, innerHeight) < 560;
  const N = await buildDancer(dance, say, small ? 0.8 : 1); scene.add(N.group);
  const band = new Band(dance);

  // ---------- size ----------
  let scale = Math.min(devicePixelRatio || 1, small ? 1.6 : 1.75), W = 1, H = 1; if (test) scale = 1;
  const cap = scale;
  const size = () => { W = innerWidth; H = innerHeight; const w = Math.max(2, Math.round(W * scale)), h = Math.max(2, Math.round(H * scale)); r.setSize(w, h, false); post.size(w, h); stage.px.value = h; cam.aspect = W / H; };
  addEventListener('resize', size); size();

  // ---------- cameras ----------
  // az: 0 is the front, positive toward stage left. Pairs run from the start to the end of the shot.
  const sh = (az, el, d, y, fov, fol = 0.8) => ({ az, el, d, y, fov, fol });
  const V = {
    open: sh([-0.5, -0.12], [0.02, 0.05], [9.4, 6.0], [1.35, 1.12], [26, 27], 0.5), face: sh([0.42, 0.22], [0.0, 0.02], [2.35, 2.0], [1.56, 1.56], [23, 22], 1),
    feet0: sh([0.55, 0.30], [0.06, 0.08], [2.5, 2.2], [0.22, 0.24], [24, 24], 1), wide: sh([0.10, -0.10], [0.05, 0.08], [6.6, 6.0], [1.12, 1.08], [27, 27], 0.45),
    orbitL: sh([0.95, -0.45], [0.07, 0.05], [5.4, 5.0], [1.02, 1.02], [27, 27], 0.85), orbitR: sh([-0.95, 0.45], [0.05, 0.08], [5.4, 5.0], [1.02, 1.02], [27, 27], 0.85),
    front: sh([-0.12, 0.10], [0.0, 0.02], [5.2, 4.7], [0.98, 0.96], [27, 27], 0.9), low: sh([0.28, 0.05], [-0.07, -0.05], [4.4, 4.0], [0.92, 0.92], [30, 30], 0.9),
    legs: sh([-0.32, 0.12], [0.03, 0.03], [4.0, 3.6], [0.52, 0.50], [27, 27], 1), legsR: sh([0.45, 0.10], [0.05, 0.02], [3.9, 3.5], [0.54, 0.50], [27, 27], 1),
    feet: sh([0.62, 0.15], [0.07, 0.05], [2.5, 2.2], [0.20, 0.20], [26, 26], 1), feetB: sh([-0.7, -0.2], [0.05, 0.09], [2.5, 2.3], [0.20, 0.22], [26, 26], 1),
    crane: sh([0.35, -0.15], [0.62, 0.10], [7.4, 5.4], [0.8, 1.0], [27, 27], 0.7), craneUp: sh([-0.25, 0.2], [0.06, 0.55], [5.0, 7.2], [1.0, 0.85], [27, 27], 0.7),
    side: sh([1.35, 1.05], [0.03, 0.05], [5.0, 4.6], [1.0, 1.0], [27, 27], 0.95), sideR: sh([-1.35, -0.95], [0.04, 0.03], [5.0, 4.6], [1.0, 1.0], [27, 27], 0.95),
    bust: sh([-0.35, 0.12], [0.01, 0.03], [3.1, 2.8], [1.36, 1.38], [24, 24], 1), pull: sh([0.0, 0.0], [0.03, 0.05], [3.9, 6.6], [1.0, 1.12], [27, 27], 0.8), last: sh([0.16, -0.02], [0.02, 0.05], [4.4, 6.4], [1.15, 1.2], [26, 27], 0.9),
  };
  const plan = [[0, 'open'], [24, 'feet0'], [36, 'face']], PL = ['wide', 'crane', 'low', 'legs', 'orbitR', 'front', 'legsR', 'bust', 'feet', 'front', 'legs', 'orbitL', 'low', 'sideR', 'wide', 'front', 'crane', 'orbitR', 'legs', 'front'], P2 = [0, 'front', 0, 'side', 0, 'legsR', 'low', 0, 'legs', 'feetB', 'bust', 'feet', 'side', 0, 'feet', 'low', 0, 'low', 'feetB', 0];
  { let e = 48; for (let i = 0; i < 20; i++) { plan.push([e, PL[i]]); if (P2[i]) plan.push([e + 24, P2[i]]); e += 48; } plan.push([e, 'front'], [e + 5.5, 'last']); }
  plan.forEach((p, i) => { p.t = i ? tOf(p[0]) : 0; p.end = plan[i + 1] ? tOf(plan[i + 1][0]) : DURATION + 6; });
  const centre = (t) => { let x = 0, z = 0, n = 0; for (let i = -5; i <= 5; i++) { const q = dance.rootAt(clamp(t + i * 0.09, 0, DURATION)); x += q.x; z += q.z; n++; } return [x / n, z / n]; };
  let mode = 'director', orbit = { az: 0.35, el: 0.09, d: 5.4, y: 1.0 }, sm = null, rise = 0;
  const aim = new THREE.Vector3();
  function camera(t, dt, life) {
    const [cx, cz] = centre(t); let a, el, d, y, fov, fol, cut = false;
    if (mode === 'director') { const p = plan.findLast((q) => t >= q.t) || plan[0], v = V[p[1]]; let u = clamp((t - p.t) / (p.end - p.t), 0, 1); u = lerp(u, sstep(0, 1, u), 0.6); if (!started) u = 0.86 + 0.10 * Math.sin(life * 0.25); const L = (k) => lerp(v[k][0], v[k][1], u); a = L('az'); el = L('el'); d = L('d'); y = L('y'); fov = L('fov'); fol = v.fol; cut = camera.p !== p; camera.p = p; }
    else if (mode === 'front') { a = 0; el = 0.03; d = 5.1; y = 1.0; fov = 27; fol = 0.9; }
    else if (mode === 'feet') { a = 0.35; el = 0.05; d = 2.7; y = 0.27; fov = 28; fol = 1; }
    else { a = orbit.az; el = orbit.el; d = orbit.d; y = orbit.y; fov = 28; fol = 0.9; }
    if (camera.m !== mode) { cut = true; camera.m = mode; }
    const port = Math.max(1, 1.18 / cam.aspect); d *= 0.9 * lerp(1, port, 0.92); // step back on tall screens
    const wide = cam.aspect > 1.1; if (!started && !wide) y -= 0.55; // leave room for the title
    const side = !started && wide ? -0.24 * d * Math.min(cam.aspect / 1.78, 1.1) : 0, g = { a, el, d, y, fov, x: cx * fol + side * Math.cos(a), z: cz * fol - side * Math.sin(a) }; if (!sm || cut) sm = { ...g }; else { const k = 1 - Math.exp(-dt * (mode === 'free' ? 14 : 7)); for (const q in g) sm[q] += (g[q] - sm[q]) * k; }
    const lift = dance.height(clamp(t, 0, DURATION)) * (sm.d < 4.2 ? 0.62 : 0.3); rise += (Math.max(0, lift) - rise) * (cut ? 1 : 1 - Math.exp(-dt * 16));
    aim.set(sm.x, sm.y + rise, sm.z); cam.position.set(sm.x + Math.sin(sm.a) * Math.cos(sm.el) * sm.d, Math.max(0.10, sm.y + rise * 0.5 + Math.sin(sm.el) * sm.d), sm.z + Math.cos(sm.a) * Math.cos(sm.el) * sm.d); cam.fov = sm.fov; cam.lookAt(aim); cam.updateProjectionMatrix(); cam.updateMatrixWorld();
  }

  // ---------- transport ----------
  let started = false, playing = false, rate = 1, song = 0, prev = 0, life = 0, off = null, tapI = 0;
  const now = () => performance.now() / 1000; let P0 = now(), S0 = 0; // song time S0 happened at wall time P0
  const songAt = (p) => S0 + (p - P0) * rate;
  const anchor = (s) => { S0 = s; P0 = now(); };
  const when = (t) => (t - S0) / rate + P0 + off;
  const sync = () => { if (!band.ctx) return; const o = band.ctx.currentTime - now(); off = off === null || Math.abs(o - off) > 0.08 ? o : off + (o - off) * 0.05; };
  const relabel = () => { $('#play').setAttribute('aria-label', playing ? 'Pause' : 'Play'); $('#play').dataset.on = playing ? 1 : 0; };
  function setPlay(p) { if (p === playing) return; if (p) { if (song >= DURATION - 0.05) seek(0); anchor(song); band.start(); band.rate = rate; if (band.bus) band.session(); off = null; } else { song = clamp(songAt(now()), 0, DURATION); if (band.ctx) band.session(); } playing = p; relabel(); wake(); }
  function seek(s) { song = prev = clamp(s, 0, DURATION); anchor(song); if (band.ctx) band.session(); N.reset(); N.pose(song); N.simulate(0.001); tapI = dance.taps.findIndex((k) => k.t >= song); if (tapI < 0) tapI = dance.taps.length; $('#done').hidden = true; }
  function setRate(v) { const s = playing ? songAt(now()) : song; rate = v; band.rate = v; anchor(s); if (band.ctx && playing) band.session(); document.querySelectorAll('[data-rate]').forEach((b) => b.setAttribute('aria-pressed', +b.dataset.rate === v)); }
  function setMode(m) { if (m === 'free' && sm) { orbit = { az: sm.a, el: sm.el, d: sm.d, y: sm.y }; } mode = m; document.querySelectorAll('[data-cam]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.cam === m)); }

  $('#go').onclick = () => { started = true; $('#intro').classList.add('gone'); $('#bar').hidden = false; seek(0); setPlay(true); };
  $('#again').onclick = () => { seek(0); playing = false; setPlay(true); };
  $('#play').onclick = () => setPlay(!playing);
  document.querySelectorAll('[data-rate]').forEach((b) => (b.onclick = () => setRate(+b.dataset.rate)));
  document.querySelectorAll('[data-cam]').forEach((b) => (b.onclick = () => setMode(b.dataset.cam)));
  const snd = $('#snd'); snd.onclick = () => { const on = snd.getAttribute('aria-pressed') !== 'true'; snd.setAttribute('aria-pressed', on); snd.textContent = on ? 'Sound on' : 'Sound off'; band.setVolume(on ? 1 : 0); };
  $('#full').onclick = () => { const p = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.(); p?.catch?.(() => {}); };
  const track = $('#track'), scrub = (e) => { const b = track.getBoundingClientRect(); seek(clamp((e.clientX - b.left) / b.width, 0, 0.999) * DURATION); };
  track.onpointerdown = (e) => { track.setPointerCapture(e.pointerId); scrub(e); track.onpointermove = scrub; }; track.onpointerup = track.onpointercancel = () => (track.onpointermove = null);
  track.onkeydown = (e) => { if (e.key === 'ArrowRight') seek(song + 5); if (e.key === 'ArrowLeft') seek(song - 5); };
  for (const s of SECTIONS) if (s.tune) { const i = document.createElement('i'); i.style.left = (s.t0 / DURATION) * 100 + '%'; track.append(i); }
  addEventListener('keydown', (e) => { if (!started || e.target.closest?.('#track') || e.metaKey || e.ctrlKey) return; if (e.key === ' ' && e.target.tagName !== 'BUTTON') { e.preventDefault(); setPlay(!playing); } });
  // drag to look round, pinch or wheel to move in
  const pts = new Map(); let pinch = 0;
  canvas.onpointerdown = (e) => { if (!started) return; canvas.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]); };
  canvas.onpointermove = (e) => {
    const p = pts.get(e.pointerId); if (!p) return; const dx = e.clientX - p[0], dy = e.clientY - p[1]; if (mode !== 'free' && Math.hypot(dx, dy) < 4) return; if (mode !== 'free') setMode('free'); p[0] = e.clientX; p[1] = e.clientY;
    if (pts.size === 1) { orbit.az -= dx * 0.006; orbit.el = clamp(orbit.el + dy * 0.004, -0.12, 1.2); } else { const [a, b] = [...pts.values()], q = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch) orbit.d = clamp((orbit.d * pinch) / q, 1.4, 9); pinch = q; }
  };
  canvas.onpointerup = canvas.onpointercancel = (e) => { pts.delete(e.pointerId); pinch = 0; };
  canvas.addEventListener('wheel', (e) => { if (!started) return; e.preventDefault(); if (mode !== 'free') setMode('free'); orbit.d = clamp(orbit.d * Math.exp(e.deltaY * 0.001), 1.4, 9); }, { passive: false });
  let idle; const wake = () => { document.body.classList.remove('quiet'); clearTimeout(idle); idle = setTimeout(() => playing && !$('#bar').matches(':focus-within, :hover') && document.body.classList.add('quiet'), 2800); };
  addEventListener('pointermove', wake); addEventListener('pointerdown', wake); addEventListener('keydown', wake);
  document.addEventListener('visibilitychange', () => { if (document.hidden && playing) setPlay(false); });

  // ---------- frame ----------
  let last = now(), ms = 16, frames = 0, sceneT = 0;
  const label = $('#now'), clock = $('#clock'), fill = $('#pos'), mmss = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
  function draw(t, dt) {
    const [x, z] = centre(t); stage.follow(x * 0.9, z * 0.9); stage.mood(started ? SECTIONS.findIndex((q) => t < q.t1) + (t >= DURATION ? 7 : 0) : 0, test ? 1 : 1 - Math.exp(-dt * 2));
    while (tapI < dance.taps.length && dance.taps[tapI].t <= t) { const k = dance.taps[tapI++]; if (k.x !== undefined && t - k.t < 0.2) { stage.puff(k.x, k.z, k.v, sceneT); if (k.v >= 0.8) stage.beat = Math.min(1, stage.beat + (k.kind === 'stamp' ? 0.9 : 0.35)); } }
    N.upload(); stage.update(sceneT, sceneT); camera(t, dt, life);
    r.shadowMap.autoUpdate = false; r.shadowMap.needsUpdate = true;
    stage.top.visible && stage.mirror(scene, cam, W * scale, H * scale);
    const focus = cam.position.distanceTo(aim), fade = started && mode === 'director' ? 1 - sstep(0, 0.8, t) : 0;
    post.render(scene, cam, focus, sceneT, test ? 0 : fade, mode === 'free' ? 0.6 : 1);
  }
  function advance(to, dtMax = 1 / 45) { // step the springs and cloth evenly up to a song time
    if (to < prev || to - prev > 0.6) { N.reset(); prev = Math.max(0, to - 0.001); }
    const n = Math.max(1, Math.ceil((to - prev) / dtMax)), d = (to - prev) / n; for (let i = 1; i <= n; i++) { N.pose(prev + d * i, life); if (d > 0) N.simulate(d); } prev = to;
  }
  function frame() {
    const n = now(), raw = n - last, dt = Math.min(0.1, raw); last = n; life += dt; sceneT += dt * (playing || !started ? (started ? rate : 1) : 0);
    if (playing) {
      sync(); song = songAt(n); band.pump(song, true, when);
      if (song >= DURATION) { song = DURATION; playing = false; relabel(); $('#done').hidden = false; wake(); }
      const lat = band.ctx ? Math.min(0.12, band.ctx.outputLatency || band.ctx.baseLatency || 0) * rate : 0; advance(clamp(song - lat, 0, DURATION));
    } else { N.pose(prev, started ? prev : life); if (!started) N.simulate(Math.min(dt, 1 / 30)); }
    draw(prev, dt);
    if (++frames % 6 === 0) { fill.style.width = (song / DURATION) * 100 + '%'; clock.textContent = `${mmss(song)} / ${mmss(DURATION)}`; const s = SECTIONS.find((q) => song < q.t1) || SECTIONS.at(-1); if (label.textContent !== s.name) label.textContent = s.name; track.setAttribute('aria-valuenow', Math.round(song)); }
    // keep it smooth: trade resolution for frame rate when the machine asks for it
    if (raw < 0.25) ms += (raw * 1000 - ms) * 0.06; if (frames % 50 === 0 && frames > 60) { if (ms > 21 && scale > 0.6) { scale = Math.max(0.6, scale * 0.86); if (scale < 0.85) post.dofOn = false; size(); } else if (ms < 13 && scale < cap && playing) { scale = Math.min(cap, scale * 1.08); size(); } }
    requestAnimationFrame(frame);
  }
  await say('Lighting the lanterns', 0.94);
  N.pose(0, 0); N.simulate(0.001); for (let i = 0; i < 40; i++) N.simulate(1 / 60);
  if (test) {
    started = true; $('#intro').remove(); $('#bar').remove();
    Object.assign(window, { N, dance, stage, cam, post, THREE, tOf, SECTIONS, DURATION, scene, plan, V, r,
      shot(t, m, o) { started = true; if (m) { mode = m; if (o) orbit = o; } prev = Math.max(0, t - 0.7); N.reset(); N.pose(prev); N.simulate(0.001); advance(t, 1 / 60); tapI = Math.max(0, dance.taps.findIndex((k) => k.t > t - 0.15)); sceneT = t; sm = null; life = t; draw(t, 1 / 60); return 0; },
      film(t, dt) { if (sm === null || Math.abs(t - prev) > 0.5) { prev = Math.max(0, t - 0.7); N.reset(); N.pose(prev); N.simulate(0.001); } advance(t, 1 / 60); sceneT = t; life = t; draw(t, dt); },
      intro(q) { started = false; life = q; draw(0, 0.01); return 0; }, GRAB: () => canvas.toDataURL('image/jpeg', 0.92), READY: 1 });
    return;
  }
  draw(0, 0.016); $('#load').hidden = true; $('#go').hidden = false; $('#go').focus({ preventScroll: true }); document.body.classList.add('ready'); setMode('director'); requestAnimationFrame(frame);
}
boot().catch((e) => { console.error(e); $('#msg').textContent = 'Something went wrong while building the dancer. Reloading usually fixes it.'; });
