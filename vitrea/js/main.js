// Boot, graphics settings and the frame loop. The world itself is in the other files.
import * as THREE from 'three';
import { U, SUN_DIR, MOON_DIR, fetchBytes, clamp, casters, sharedDepth } from './core.js';
import * as T from './terrain.js';
import { Backdrop } from './sky.js';
import { Shadows } from './shadows.js';
import { Post } from './post.js';
import { FX } from './fx.js';
import * as M from './models.js';
import { World } from './world.js';
import { Scatter, plantWorld, Grass } from './flora.js';
import { Rover } from './rover.js';
import { Critters } from './critters.js';
import { Astronaut } from './astronaut.js';
import { Camp } from './camp.js';
import { Landmarks } from './landmarks.js';
import { Items, ORDER } from './items.js';
import { Particles } from './particles.js';
import { Input, Player } from './player.js';
import { UI } from './ui.js';
import { Sound } from './audio.js';
import { Twist } from './twist.js';
import { Game, portraits } from './game.js';

const test = location.search.includes('test'), $ = (i) => document.getElementById(i);
const canvas = $('c'), ui = new UI();
const store = { get(k, d) { try { const v = JSON.parse(localStorage.getItem('vitrea.' + k)); return v ?? d; } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem('vitrea.' + k, JSON.stringify(v)); } catch (e) { /* private window or sandbox: nothing is kept */ } } };

// grass figures are blades per ring; `scale` is the share of the screen's own pixels we draw
const QUAL = {
  low: { msaa: 0, ao: 0, vol: 0, volSteps: 12, shadow: 2048, terr: 1.4, g: [26000, 40000, 40000], scale: .60 },
  medium: { msaa: 2, ao: 1, vol: 0, volSteps: 12, shadow: 3072, terr: 1.7, g: [45000, 60000, 60000], scale: .75 },
  high: { msaa: 4, ao: 1, vol: 1, volSteps: 16, shadow: 4096, terr: 2.0, g: [70000, 85000, 90000], scale: .90 },
  ultra: { msaa: 4, ao: 1, vol: 1, volSteps: 26, shadow: 4096, terr: 2.4, g: [90000, 110000, 120000], scale: 1.0 },
};
const NAMES = Object.keys(QUAL);
let choice = test ? 'high' : store.get('q', 'auto'); if (choice !== 'auto' && !QUAL[choice]) choice = 'auto';
let level = choice === 'auto' ? store.get('auto', 'high') : choice; if (!QUAL[level]) level = 'high';
let q = QUAL[level], dyn = 1; { const [d, area] = [].concat(store.get('dyn', 1)); if (choice === 'auto' && !test && area) dyn = clamp(d, .5, innerWidth * innerHeight > area * 1.15 ? 1 : 1.5); } // last visit's sharpness, unless the window has grown

const fonts = Promise.race([Promise.all(['700 40px Caveat', '400 40px Caveat', '700 40px "Saira Condensed"', '500 40px "Saira Condensed"', 'italic 400 40px "EB Garamond"', '400 40px "EB Garamond"'].map((f) => document.fonts.load(f))).catch(() => 0), new Promise((r) => setTimeout(r, 4000))]);
const breathe = () => new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = r; requestAnimationFrame(() => c.port2.postMessage(0)); setTimeout(r, 60); });

const debug = /^#stats\b/.test(location.hash) ? await import('./debug.js') : null;
const laps = []; let lapT = 0; const lap = (n) => { const t = performance.now(); laps.push(`${n} ${((t - lapT) / 1000).toFixed(1)}`); lapT = t; };
async function boot() {
  const probe = document.createElement('canvas').getContext('webgl2'); if (!probe) throw new Error('nogl'); probe.getExtension('WEBGL_lose_context')?.loseContext();
  const files = { height: ['height.png', 0], mapa: ['mapa.png', 0], mapb: ['mapb.png', 0], mapc: ['mapc.png', 0], ga: ['ground_a.jpg', 0], gn: ['ground_n.jpg', 0], det: ['detail.jpg', 0], mod: ['models.png', 0] };
  const bytes = {}; let got = 0; await Promise.all(Object.entries(files).map(async ([k, f]) => { bytes[k] = await fetchBytes('assets/' + f[0], (n) => { got += n; ui.progress(Math.min(.70, got / 2.0e7 * .70), 'Finding the planet…'); }); }));
  lap('fetch'); ui.progress(.72, 'Lowering the rover…'); await breathe();
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: test, stencil: false });
  renderer.toneMapping = THREE.NoToneMapping; renderer.outputColorSpace = THREE.LinearSRGBColorSpace; renderer.shadowMap.enabled = false; renderer.info.autoReset = false; if (!test) renderer.debug.checkShaderErrors = false; const gl = renderer.getContext(); if (debug) debug.hookContext(gl);
  await T.decode(bytes);
  const arr = async (u8, layers) => { const im = await createImageBitmap(new Blob([u8], { type: 'image/jpeg' }), { colorSpaceConversion: 'none' }); const cv = new OffscreenCanvas(1024, 1024 * layers), cx = cv.getContext('2d', { willReadFrequently: true }); cx.drawImage(im, 0, 0); const d = cx.getImageData(0, 0, 1024, 1024 * layers).data; const t = new THREE.DataArrayTexture(new Uint8Array(d.buffer), 1024, 1024, layers); t.format = THREE.RGBAFormat; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t; };
  const [ga, gn, det] = await Promise.all([arr(bytes.ga, 6), arr(bytes.gn, 6), arr(bytes.det, 4)]); U.uDet = { value: det }; ui.progress(.76); await breathe();
  await M.loadModels(bytes.mod); M.makeSkins(); const rock = M.rockMat(ga, gn), cliff = M.rockMat(ga, gn, { key: 'big', scale: .10, layer: 3, moss: .8 });
  await fonts; lap('decode'); ui.progress(.78, 'Planting the meadow…'); await breathe();

  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(58, 1, .12, 3200);
  const sun = new THREE.DirectionalLight(0xffffff, 1); scene.add(sun, sun.target);
  const tracks = new T.Tracks(), terrain = new T.Terrain(ga, gn); terrain.setQuality(q.terr); scene.add(terrain.mesh);
  const back = new Backdrop(renderer), shadows = new Shadows(q.shadow), fx = new FX(), post = new Post(renderer, q); fx.u.tCube.value = back.cube.texture;
  const world = new World(), scatter = new Scatter(scene); plantWorld(scatter, world, rock, cliff, q); const grass = new Grass(scene, QUAL.ultra); ui.progress(.82, 'Waking the animals…'); await breathe();
  const camp = new Camp(scene, world, world.plantMats), marks = new Landmarks(scene, world); await breathe();
  const critters = new Critters(scene, world, world.plantMats); const rover = new Rover(scene), astro = new Astronaut(scene); rover.place(-22, 326, Math.PI * .92); ui.progress(.86); await breathe();
  const items = new Items(scene, world, scatter, critters, rover, camp), particles = new Particles(fx), snd = new Sound(), input = new Input(canvas);
  const env = { day: 1, glow: 0, ember: 0 };
  const A = { camp, marks, critters, scatter, grass, rover, astro, world, items, particles, snd, ui, input, THREE, U, T, M, rock, cliff, renderer, scene, camera, terrain, tracks, back, shadows, fx, post, env, canvas, sun, focus: null, events: {}, store };
  if (items.beam.g && !items.beam.g.parent) fx.fx.add(items.beam.g);
  A.player = new Player(A, input); A.twist = new Twist(A, ui, snd); const game = A.game = new Game(A); window.VT = A;

  const V = new THREE.Vector3(), F = new THREE.Vector3(), at = new THREE.Vector3(80, 9, -200);
  A.applyLight = () => {
    const d = env.day, on = d > .02, dir = on ? SUN_DIR : MOON_DIR; U.uDay.value = d; U.uGlow.value = env.glow; back.u.uGlint.value = env.ember;
    if (!U.uLightDir.value.equals(dir)) { U.uLightDir.value.copy(dir); shadows.setDir(dir); }
    if (on) U.uLightCol.value.setRGB(6.4 * d, 4.75 * d, 3.15 * d); else U.uLightCol.value.setRGB(.17, .27, .50);
    sun.color.copy(U.uLightCol.value); sun.position.copy(dir).multiplyScalar(100); back.env(scene);
  };
  A.resize = () => { const [w, h] = A.fixed || [innerWidth, innerHeight], k = test ? 1 : Math.min(devicePixelRatio || 1, 2) * q.scale * dyn, cap = Math.min(1, Math.sqrt(8.4e6 / (w * h * k * k))); const W = Math.max(320, Math.round(w * k * cap)), H = Math.max(180, Math.round(h * k * cap)); if (W !== A.W || H !== A.H) { A.W = W; A.H = H; renderer.setPixelRatio(1); renderer.setSize(W, H, false); post.size(W, H); } camera.aspect = w / h; camera.updateProjectionMatrix(); };
  A.look = (x, y, z, tx, ty, tz, fov = 58) => { camera.position.set(x, y, z); camera.up.set(0, 1, 0); camera.lookAt(tx, ty, tz); camera.fov = fov; camera.updateProjectionMatrix(); };
  A.gcam = (x, up, z, tx, tup, tz, fov) => A.look(x, T.height(x, z) + up, z, tx, T.height(tx, tz) + tup, tz, fov);
  A.render = () => {
    A.applyLight(); camera.updateMatrixWorld(); U.uCam.value.copy(camera.position); terrain.update(camera); scatter.update(camera); grass.update(camera);
    if (back.cubeDirty) { U.uCam.value.copy(at); back.captureCube(at); U.uCam.value.copy(camera.position); } back.update(camera);
    const f = A.focus || camera.position; tracks.update(renderer, f.x, f.z); shadows.update(renderer, scene, camera, A.focus);
    V.copy(SUN_DIR).multiplyScalar(4300).sub(camera.position).normalize(); const vis = camera.getWorldDirection(F).dot(V); V.multiplyScalar(100).add(camera.position).project(camera); post.g.uSunUv.value.set(V.x * .5 + .5, V.y * .5 + .5, vis > .2 && env.day > .02 && Math.abs(V.x) < 1.1 && Math.abs(V.y) < 1.1 ? env.day * (A.sunSeen ?? 1) : 0);
    renderer.info.reset(); post.render({ backScene: back.scene, backCam: back.cam, scene, camera, fxScene: fx });
  };
  A.setLevel = (n) => { if (!QUAL[n]) return; level = n; q = QUAL[n]; terrain.setQuality(q.terr); shadows.resize(q.shadow); post.setOpt(q); grass.density(q.g); A.resize(); };
  A.level = () => ({ choice, level, dyn, W: A.W, H: A.H });
  addEventListener('resize', A.resize); A.resize(); grass.density(q.g);

  // ---- anything collected on an earlier visit is still on the shelf
  const kept = test ? [] : store.get('log', []); if (Array.isArray(kept)) kept.forEach((k) => items.restore(k)); game.logged = ORDER.filter((k) => items.log[k]).length; A.save = () => { if (!test) store.set('log', ORDER.filter((k) => items.log[k])); };

  // ---- build every shader behind the curtain, so nothing hitches later
  lap('build'); ui.progress(.80, 'Turning on the sun…'); await breathe(); if (!test) await compileAll(A);
  ui.progress(.94); await breathe(); game.tick(1 / 60); if (!location.search.includes('bare')) A.render();
  lap('compile'); if (!location.search.includes('bare')) { const P = portraits(A); for (const k of ORDER) { try { ui.img[k] = P.item(k); } catch (e) { console.warn('portrait', k, e.message); } if (!test) await breathe(); }
    try { // yours, for the record
      const g = rover.g.visible, tv = astro.tool.visible; rover.g.visible = false; terrain.mesh.visible = false; grass.rings.forEach((r) => { r.me.visible = false; }); const hd = astro.b.head.getWorldPosition(new THREE.Vector3()); hd.y += .10; const fw = new THREE.Vector3(.42, .10, .9).applyQuaternion(rover.q).normalize(); ui.img.self = P.shoot(fw, 1.75, hd); rover.g.visible = g; terrain.mesh.visible = true; astro.tool.visible = tv; grass.rings.forEach((r) => { r.me.visible = true; });
    } catch (e) { console.warn('portrait self', e.message); } P.done(); } lap('portraits');
  ui.progress(.95); await breathe();
  if (!test) { const K = A.twist.keeper; K.show(true); K.p.set(5200, -4300, -1200); K.arm = 1; K.update(.016, A.player.pos); K.u.uLens.value = 1; A.twist.lift.set(1, K.lp, A.player.pos, 2); const cams = [[-22, 326, 5200, -900], [-22, 326, -300, 900], [300, 60, 318, 120], [-262, -560, -262, -640], [-26, 340, -34, 352]]; for (const [x, z, a, b] of cams) { A.gcam(x, 3, z, a, 2, b, 70); A.render(); await breathe(); ui.progress(.95 + .01 * cams.indexOf(cams.find((c) => c[0] === x))); } K.show(false); A.twist.lift.set(0); U.uOrb.value.w = 0; back.cubeDirty = true; }

  // ---- settings
  snd.setVol(store.get('vol', .8)); input.sens = store.get('sens', 1); $('mv').value = snd.vol; $('ms').value = input.sens;
  const mark = () => document.querySelectorAll('#mq button').forEach((b) => b.classList.toggle('sel', b.dataset.q === choice)); mark();
  $('mq').onclick = (e) => { const n = e.target.dataset.q; if (!n) return; choice = n; dyn = 1; store.set('q', n); A.setLevel(n === 'auto' ? 'high' : n); mark(); };
  $('mv').oninput = (e) => { snd.setVol(+e.target.value); store.set('vol', +e.target.value); }; $('ms').oninput = (e) => { input.sens = +e.target.value; store.set('sens', +e.target.value); };
  $('mr').onclick = () => game.showMenu(false); $('cx').onclick = () => game.showCat(false);
  $('mh').onclick = () => { game.showMenu(false); $('fade').style.opacity = 1; setTimeout(() => { if (items.held) items.release(); if (A.player.mode === 'foot') { A.player.mode = 'drive'; astro.lv = null; } rover.place(-22, 332, Math.PI * .92); rover.step(1 / 120, world); A.player.first = true; A.player.yaw = Math.PI * .92; A.player.hop = 0; A.player.tr = 0; A.player.wantOut = 0; A.player.grab = 0; A.player.zoom = 1; $('fade').style.opacity = 0; }, 520); };
  input.onLock = (on, was) => { if (!on && was) game.lockLost(); };
  document.addEventListener('visibilitychange', () => { if (document.hidden) game.lockLost(); });
  const begin = () => { if (game.on) return; snd.start(); game.start(); if (!test && matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches) touch(A); input.lock(); canvas.focus({ preventScroll: true }); };
  $('go').onclick = begin; A.begin = begin;

  // ---- the loop, and a governor. It never trusts a stopwatch on the card (idle cards slow themselves down to save power):
  // while frames arrive on the beat it tries something better, and takes it back if the beat slips.
  let last = 0, sum = 0, n = 0, good = 0, wait = 90, beat = 16.7, ceil = 1.5, maxL = NAMES.length - 1, was = null;
  const govern = (ms) => {
    if (choice !== 'auto' || ms > 140 || game.menu || game.cat || document.hidden) return; if (wait-- > 0) return; sum += ms; if (++n < 50) return;
    const a = sum / n, i = NAMES.indexOf(level), set = (l, d) => { if (l !== i) A.setLevel(NAMES[l]); dyn = d; A.resize(); good = 0; wait = 40; store.set('auto', NAMES[l]); store.set('dyn', [d, innerWidth * innerHeight]); }; sum = n = 0; A.ms = a; beat = Math.min(beat, Math.max(6.9, a));
    if (a > 19.6) {
      if (was) { const [l, d] = was; if (l !== i) maxL = l; else ceil = d; was = null; return set(l, d); }
      const d = clamp(dyn * Math.sqrt(16.2 / a), .5, dyn * .93); ceil = Math.min(ceil, d * 1.02); return d < .62 && i > 0 ? set(i - 1, clamp(d * 1.5, .7, 1)) : set(i, Math.max(.5, d));
    }
    was = null; if (a > Math.max(beat * 1.06, 11.2)) { good = 0; return; } if (++good < 4) return;
    if (dyn < Math.min(1, ceil) - .02) set(i, Math.min(1, ceil, dyn * 1.08)); else if (dyn >= .98 && i < maxL) { was = [i, dyn]; set(i + 1, 1); } else if (i === NAMES.length - 1 && dyn < ceil - .02 && A.W * A.H < 7.5e6) { was = [i, dyn]; set(i, Math.min(ceil, dyn * 1.12)); } else if (good > 60 && ceil < 1) ceil = Math.min(1, ceil * 1.1);
  };
  A.aimAt = (p) => { const P = A.player, d = p.clone().sub(camera.position).normalize(); P.yaw = Math.atan2(d.x, d.z); P.pitch = Math.asin(-d.y); };
  A.step = (k = 1, dt = 1 / 60) => { for (let i = 0; i < k; i++) { game.tick(dt); if (tracks.q.length > 120) tracks.update(renderer, A.player.pos.x, A.player.pos.z); } };
  let stats = null;
  let skip = 0; const frame = A.frame = (t) => { const ms = Math.min(400, t - last); last = t; if (game.menu || game.cat) { if (skip++ % 4) return; } const c0 = performance.now(); game.tick(Math.min(ms / 1000, 1 / 20)); A.render(); if (stats) stats.frame(ms, performance.now() - c0); govern(ms); };
  ui.progress(1); lap('warm'); A.bootMs = performance.now(); A.laps = laps.join(' '); A.ready = true;
  if (!test) { game.tick(1 / 60); A.render(); await breathe(); const loop = (t) => { requestAnimationFrame(loop); if (!A.free) frame(t); }; requestAnimationFrame((t) => { last = t; loop(t); }); ui.ready(); if (debug) stats = new debug.Stats(A); }
}

/** Hand every shader to the driver at once and wait without blocking: it can use all its threads, and the page stays alive. */
async function compileAll(A) {
  const { renderer: r, scene, camera, back, fx, post, tracks, shadows } = A; scene.environment = back.envStub();
  r.compile(back.scene, back.cam); r.compile(back.envS, back.cam); r.compile(scene, camera); await breathe(); r.compile(fx.scene, camera); r.compile(post.all(), camera); r.compile(tracks.scene, tracks.cam); await breathe();
  const own = casters.map((m) => m.material); casters.forEach((m) => { m.material = m.userData.depthMat || sharedDepth; }); r.compile(scene, shadows.cams[0]); casters.forEach((m, i) => { m.material = own[i]; }); scene.environment = null;
  const P = r.info.programs.slice(), w = debug && debug.watchPrograms(P), t0 = performance.now(); let n = 0;
  while ((n = P.reduce((k, p) => k + (p.isReady() ? 1 : 0), 0)) < P.length && performance.now() - t0 < 60000) { w && w.tick(); ui.progress(.80 + .14 * n / P.length); await new Promise((f) => setTimeout(f, 40)); } if (w) { w.tick(); w.end(); }
}

/** thumbs: left half steers, right half looks */
function touch(A) {
  const I = A.input, st = $('stick'), kn = st.firstElementChild, c = A.canvas; $('touch').classList.add('on'); I.touch = { x: 0, y: 0, beam: 0 }; I.free = false; const ids = {};
  c.addEventListener('pointerdown', (e) => { try { c.setPointerCapture(e.pointerId); } catch (x) { /* already gone */ } ids[e.pointerId] = { l: e.clientX < innerWidth * .42, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY }; });
  c.addEventListener('pointermove', (e) => { const p = ids[e.pointerId]; if (!p) return; if (p.l) { const x = clamp((e.clientX - p.x0) / 55, -1, 1), y = clamp((e.clientY - p.y0) / 55, -1, 1); I.touch.x = x; I.touch.y = -y; kn.style.transform = `translate(${x * 34}px,${y * 34}px)`; } else { I.mx += (e.clientX - p.x) * 2.2; I.my += (e.clientY - p.y) * 2.2; } p.x = e.clientX; p.y = e.clientY; });
  const up = (e) => { const p = ids[e.pointerId]; delete ids[e.pointerId]; if (p && p.l) { I.touch.x = I.touch.y = 0; kn.style.transform = ''; } }; c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up);
  $('tE').onpointerdown = () => { I.hit.KeyE = 1; setTimeout(() => { $('tE').textContent = A.player.mode === 'drive' ? 'Get out' : 'Drive'; }, 60); }; $('tC').onpointerdown = () => { I.hit.KeyC = 1; }; $('tB').onpointerdown = () => { I.touch.beam = I.touch.beam ? 0 : 1; $('tB').textContent = I.touch.beam ? 'Let go' : 'Lift'; }; $('tE').textContent = 'Get out';
}

boot().catch((e) => { window.VTERR = e.stack || String(e); console.error(e); ui.fail(e.message === 'nogl' ? 'Vitrea needs WebGL 2, and this browser has it turned off. Try Chrome, Edge or Firefox with hardware acceleration on.' : 'Something went wrong on the way down. Reload the page to try the landing again.'); });
