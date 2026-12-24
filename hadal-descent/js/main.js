// HADAL — game wiring, progression, HUD
import * as THREE from 'three';
import { clamp, lerp, damp, smoothstep as ss } from './util.js';
import { U, ZONES, zoneAt, zoneF, heightAt, buildTerrain, buildRocks, buildFlora, buildOutpost, OUTPOSTS, ARENA_T, ARENA_R, vents, crystals } from './world.js';
import { buildSurface, buildGodRays, buildSnow, Particles, buildComposer } from './fx.js';
import { Sub } from './sub.js';
import { Ecosystem, SPECIES, SPECIES_BY_ID } from './creatures.js';
import { spawnEnemies, Leviathan, SeaSnake } from './enemies.js';
import { Weapons } from './weapons.js';
import { Audio } from './audio.js';

// keep HDR values finite so bloom never turns specular hot-spots into black squares
THREE.ShaderChunk.opaque_fragment = 'if (any(isnan(outgoingLight)) || any(isinf(outgoingLight))) outgoingLight = vec3(0.0);\noutgoingLight = clamp(outgoingLight, vec3(0.0), vec3(24.0));\n' + THREE.ShaderChunk.opaque_fragment;

const $ = (id) => document.getElementById(id);
const fmt = (n) => Math.round(n).toLocaleString('en-US');

// ---------------------------------------------------------------- renderer
const canvas = $('gl');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
const PR = Math.min(window.devicePixelRatio || 1, 1.5);
renderer.setPixelRatio(PR);
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x1f86a0, 0.008);
scene.background = new THREE.Color(0x1f86a0);
const camera = new THREE.PerspectiveCamera(68, innerWidth / innerHeight, 0.1, 900);
const hemi = new THREE.HemisphereLight(0xaef0ff, 0x203430, 1.2); scene.add(hemi);
const sun = new THREE.DirectionalLight(0xd8f7ff, 2.4); sun.position.set(40, 200, 30); scene.add(sun); scene.add(sun.target);
const { composer, bloom, uw } = buildComposer(renderer, scene, camera);
uw.uniforms.uRes.value.set(innerWidth, innerHeight);
addEventListener('resize', () => { renderer.setSize(innerWidth, innerHeight); composer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); uw.uniforms.uRes.value.set(innerWidth, innerHeight); });

// ---------------------------------------------------------------- state
const UPG = [
  { key: 'hull', name: 'Pressure Hull', d: ['Rated to 175 m. Hull +40.', 'Rated to 310 m. Hull +50.', 'Rated to 460 m. Hull +70.'], costs: [150, 650, 1700] },
  { key: 'engine', name: 'Thrusters', d: ['Top speed +27%.', 'Top speed +54%.', 'Top speed +85%.'], costs: [120, 380, 900] },
  { key: 'torp', name: 'Torpedoes', d: ['+20 damage, 5 tubes, better homing.', '+45 damage, 6 tubes, faster reload.', '+75 damage, wide blast, rapid reload.'], costs: [140, 450, 1000] },
  { key: 'lights', name: 'Floodlights', d: ['Longer, brighter beams.', 'Stadium-grade beams for the abyss.'], costs: [90, 350] },
  { key: 'claw', name: 'Claw Servos', d: ['Faster grab, +2 m reach.', 'Snap-fast grab, +4.5 m reach.'], costs: [100, 320] },
  { key: 'harpoon', name: 'Harpoon', d: ['Long-range tethered spear. Lands large specimens and hurts hostiles.'], costs: [260] },
  { key: 'net', name: 'Capture Net', d: ['Bursts open and bags every small creature inside 8 m. Great for blinkers.'], costs: [750] },
  { key: 'sonar', name: 'Bio-Sonar', d: ['Sonar shows wildlife; uncatalogued species glow gold.'], costs: [180] },
];
const fresh = () => ({ v: 1, credits: 0, upg: { hull: 0, engine: 0, torp: 0, lights: 0, claw: 0, harpoon: 0, net: 0, sonar: 0 }, codex: {}, outposts: [0], last: 0, kills: 0, catches: 0, earned: 0, time: 0, deaths: 0, bossDown: false, won: false, seen: {} });
let S = fresh();
const SAVE_KEY = 'hadal-save-v1';
function save() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(S)); } catch (e) { } }
function load() { try { const s = JSON.parse(localStorage.getItem(SAVE_KEY)); if (s && s.v === 1) return s; } catch (e) { } return null; }
window.claude?.hot?.snapshot?.(() => S);

function stats() {
  const u = S.upg;
  return {
    hullMax: [100, 140, 190, 260][u.hull], rating: [80, 175, 310, 460][u.hull],
    torp: { dmg: [45, 65, 90, 120][u.torp], mag: [4, 5, 6, 6][u.torp], reload: [1.6, 1.35, 1.05, 0.8][u.torp], homing: [1.6, 2.6, 3.6, 4.6][u.torp], radius: [7, 7.5, 8, 9.5][u.torp], speed: 44 },
    harpoonRange: 58, netCD: 7,
  };
}

// ---------------------------------------------------------------- game object
const audio = new Audio();
const game = {
  audio, alive: true, sub: null, eco: null, enemies: [], ui: null, fx: null,
  stats,
  damage(amount, from, kind) {
    if (!this.alive || mode !== 'play') return;
    hull -= amount; lastHurt = 0; hurtFlash = Math.min(1.2, hurtFlash + amount / 25 + 0.25);
    audio.hurt(); shake(0.6 + amount / 30);
    if (from) { const v = from.clone().sub(sub.pos); const a = Math.atan2(v.x, -v.z) - sub.yaw * -1; showDmgDir(Math.atan2(v.x, -v.z) + sub.yaw); }
    sub.vel.addScaledVector(from ? sub.pos.clone().sub(from).normalize() : new THREE.Vector3(), 6);
    if (!S.seen.hurt) { S.seen.hurt = 1; radio('OPS', kind === 'eel' ? 'Eel strike! They lunge from the cracks — keep your distance or put a torpedo in it.' : kind === 'zap' ? 'Those jellies discharge at close range. Shoot them from a distance.' : 'Hull hit. Torpedoes (left click) will see it off.'); }
    if (hull <= 0) die();
  },
  onKill(e) {
    S.kills++; S.credits += e.reward; S.earned += e.reward;
    toast(`${e.kind === 'eel' ? 'Den eel' : e.kind === 'snake' ? 'Sea snake' : 'Spine jelly'} neutralised`, `+${e.reward}`, '');
    fxApi.burst(e.head || e.pos, new THREE.Color(1.2, 0.3, 0.2), 30, 6); fxApi.ink(e.head || e.pos);
  },
  radio: (...a) => radio(...a),
  spawnWyrms() { for (let i = 0; i < 2; i++) { const a = Math.random() * 6.28; const p = { x: Math.cos(a) * 60, z: -ARENA_T + Math.sin(a) * 60 }; p.y = heightAt(p.x, p.z); const s = new SeaSnake(game, scene, p, 3, Math.random); s.state = 'chase'; s.reward = 60; game.enemies.push(s); } },
  onBossWake(b) {
    if (b.state !== 'dormant') return; b.wake(); audio.setMode('boss'); $('boss').style.display = 'block';
    banner('Something stirs', 'THE LEVIATHAN'); shake(1.5);
    radio('OPS', 'That is no rock formation — it is alive. Torpedoes to the head do the most damage!');
  },
  onBossDown(b) {
    S.bossDown = true; S.credits += b.reward; S.earned += b.reward; audio.setMode('explore'); $('boss').style.display = 'none';
    toast('The Leviathan falls', `+${b.reward}`, 'new'); banner('Threat neutralised', 'The pit is open'); fxApi.explosion(b.head.clone(), 3); audio.roar(b.head, 1.2);
    radio('OPS', 'It is down. Something is rising from the pit… it is the source of the signal. Grab it with the claw!');
    spawnHeart(); save();
  },
  catchCreature: (c, how) => catchCreature(c, how),
};

// ---------------------------------------------------------------- world build
let sub, eco, weapons, surface, rays, snow, pAdd, pBub, pDust, boss, heart = null, outpostGroups = [], fxApi;
const expl = { light: new THREE.PointLight(0xffa050, 0, 60, 1.5), rings: [] };
scene.add(expl.light);
const heartLight = new THREE.PointLight(0xff7ae0, 0, 70, 1.4); heartLight.position.set(0, -600, 0); scene.add(heartLight);
const thumbs = {};

function build() {
  buildTerrain(scene); buildRocks(scene); buildFlora(scene);
  surface = buildSurface(scene); rays = buildGodRays(scene); snow = buildSnow(scene);
  pAdd = new Particles(scene, 3000, true); pBub = new Particles(scene, 1800, false, 1); pDust = new Particles(scene, 900, false);
  pAdd.mat.uniforms.uPR.value = PR; pBub.mat.uniforms.uPR.value = PR; pDust.mat.uniforms.uPR.value = PR; snow.mat.uniforms.uPR.value = PR;
  fxApi = game.fx = makeFx();
  for (const o of OUTPOSTS) { const g = buildOutpost(o); scene.add(g); outpostGroups.push(g); }
  sub = game.sub = new Sub(scene);
  eco = game.eco = new Ecosystem(scene, fxApi);
  eco.onBlink = () => audio.blink();
  game.enemies = spawnEnemies(game, scene);
  boss = new Leviathan(game, scene); game.enemies.push(boss);
  weapons = new Weapons(game, scene);
  game.ui = { hitMarker, toast };
  makeThumbs();
}

function makeFx() {
  const v = new THREE.Vector3(), col = new THREE.Color();
  const ringG = new THREE.SphereGeometry(1, 24, 16);
  return {
    bubble(p, vel, s = 1) { pBub.emit(p, vel, col.setRGB(0.85, 0.97, 1), (0.1 + Math.random() * 0.12) * s, 1.4 + Math.random() * 1.4, { drag: 1.4, buoy: 3 }); },
    glow(p, c, size, life) { pAdd.emit(p, v.set(0, 0, 0), c, size, life, { drag: 0 }); },
    burst(p, c, n = 20, spd = 5) { for (let i = 0; i < n; i++) pAdd.emit(p, v.randomDirection().multiplyScalar(spd * (0.3 + Math.random())), c, 0.25 + Math.random() * 0.35, 0.5 + Math.random() * 0.8, { drag: 2.2 }); },
    sparkle(p, c) { this.burst(p, c, 26, 5); },
    dust(p) { for (let i = 0; i < 14; i++) pDust.emit(p, v.randomDirection().multiplyScalar(2).setY(Math.random() * 2), col.setRGB(0.35, 0.3, 0.25), 0.8 + Math.random(), 2 + Math.random() * 2, { drag: 1.5, grow: 2.5 }); },
    ink(p) { for (let i = 0; i < 26; i++) pDust.emit(p, v.randomDirection().multiplyScalar(3), col.setRGB(0.05, 0.02, 0.03), 1 + Math.random(), 3 + Math.random() * 2, { drag: 1.2, grow: 3 }); },
    explosion(p, k = 1) {
      expl.light.position.copy(p); expl.light.intensity = 4000 * k;
      for (let i = 0; i < 70 * k; i++) pAdd.emit(p, v.randomDirection().multiplyScalar((6 + Math.random() * 14) * k), col.setRGB(3, 1.3 + Math.random(), 0.4), 0.4 + Math.random() * 0.6 * k, 0.4 + Math.random() * 0.7, { drag: 3 });
      for (let i = 0; i < 50 * k; i++) this.bubble(p.clone().add(v.randomDirection().multiplyScalar(Math.random() * 2)), v.randomDirection().multiplyScalar(4 + Math.random() * 6), 1.6);
      for (let i = 0; i < 16; i++) pDust.emit(p, v.randomDirection().multiplyScalar(3), col.setRGB(0.2, 0.18, 0.16), 1.5 + Math.random() * 1.5, 2.5 + Math.random() * 2, { drag: 1.2, grow: 3 });
      const m = new THREE.Mesh(ringG, new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 2, 2.2), transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.BackSide }));
      m.position.copy(p); scene.add(m); expl.rings.push({ m, t: 0, k });
    },
  };
}

// codex thumbnails rendered once from the actual creature models
function makeThumbs() {
  const rt = new THREE.WebGLRenderTarget(128, 128);
  const ts = new THREE.Scene();
  ts.add(new THREE.HemisphereLight(0xcff8ff, 0x203040, 2.2)); const dl = new THREE.DirectionalLight(0xffffff, 2.5); dl.position.set(3, 5, 4); ts.add(dl);
  const cam = new THREE.PerspectiveCamera(35, 1, 0.1, 100);
  const buf = new Uint8Array(128 * 128 * 4); const c2 = document.createElement('canvas'); c2.width = c2.height = 128; const ctx = c2.getContext('2d'); const img = ctx.createImageData(128, 128);
  const box = new THREE.Box3(), ctr = new THREE.Vector3(), sz = new THREE.Vector3();
  const oldFog = scene.fog;
  for (const sp of SPECIES) {
    const c = eco.list.find(x => x.sp.id === sp.id); if (!c) continue;
    const g = c.group, parent = g.parent, pos = g.position.clone(), q = g.quaternion.clone();
    ts.add(g); g.position.set(0, 0, 0); g.quaternion.identity(); g.rotation.y = c.mode === 'swim' && !g.userData.upright ? -0.9 : -0.5; g.updateMatrixWorld(true);
    g.userData.anim(1, sp, 0);
    box.setFromObject(g); box.getCenter(ctr); box.getSize(sz); const r = Math.max(sz.x, sz.y, sz.z);
    const flat = sp.arch === 'ray' || sp.arch === 'prism' || sp.arch === 'star'; if (flat) cam.position.set(ctr.x + r * 0.5, ctr.y + r * 1.25, ctr.z + r * 0.9); else cam.position.set(ctr.x + r * 0.9, ctr.y + r * 0.55, ctr.z + r * 1.35); cam.lookAt(ctr);
    renderer.setClearColor(0x000000, 0); renderer.setRenderTarget(rt); renderer.clear(); renderer.render(ts, cam); renderer.readRenderTargetPixels(rt, 0, 0, 128, 128, buf); renderer.setRenderTarget(null);
    for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) { const s = ((127 - y) * 128 + x) * 4, d = (y * 128 + x) * 4; for (let k = 0; k < 3; k++) img.data[d + k] = Math.min(255, Math.pow(buf[s + k] / 255, 1 / 2.2) * 265); img.data[d + 3] = Math.min(255, buf[s + 3] * 255); }
    ctx.putImageData(img, 0, 0); thumbs[sp.id] = c2.toDataURL('image/png');
    parent.add(g); g.position.copy(pos); g.quaternion.copy(q);
  }
  scene.fog = oldFog; rt.dispose(); renderer.setClearColor(0x000000, 1);
}

// ---------------------------------------------------------------- input
const keys = {}; let mdx = 0, mdy = 0, locked = false, lockFailed = false, mouseX = innerWidth / 2, mouseY = innerHeight / 2, lmb = false;
const settings = { sens: 1, inv: false };
addEventListener('keydown', (e) => {
  if (e.code === 'Tab') { e.preventDefault(); if (mode === 'play') openDock(null, 'cx'); else if (mode === 'dock' && dockView) closeDock(); return; }
  keys[e.code] = true;
  if (mode === 'play') {
    if (e.code === 'Digit1') selectTool(0); if (e.code === 'Digit2') selectTool(1); if (e.code === 'Digit3') selectTool(2);
    if (e.code === 'KeyF') { sub.lightsOn = !sub.lightsOn; audio.click(); }
    if (e.code === 'KeyE' && dockable) dock(dockable);
    if (e.code === 'Escape' && lockFailed) pause();
  }
});
addEventListener('keyup', (e) => { keys[e.code] = false; });
addEventListener('mousemove', (e) => { mouseX = e.clientX; mouseY = e.clientY; if (locked) { mdx += e.movementX; mdy += e.movementY; } });
addEventListener('contextmenu', (e) => e.preventDefault());
addEventListener('wheel', (e) => { if (mode === 'play') selectTool((tool + (e.deltaY > 0 ? 1 : 2)) % 3, true); }, { passive: true });
canvas.addEventListener('mousedown', (e) => {
  if (mode !== 'play') return;
  if (!locked && !lockFailed) { requestLock(); return; }
  if (e.button === 0) { lmb = true; fireTorpedo(); }
  if (e.button === 2) useTool();
});
addEventListener('mouseup', (e) => { if (e.button === 0) lmb = false; });
function requestLock() {
  try { const p = canvas.requestPointerLock({ unadjustedMovement: false }); if (p && p.catch) p.catch(() => { lockFailed = true; }); } catch (e) { lockFailed = true; }
}
document.addEventListener('pointerlockchange', () => { locked = document.pointerLockElement === canvas; if (!locked && mode === 'play') pause(); });
document.addEventListener('pointerlockerror', () => { lockFailed = true; });

// ---------------------------------------------------------------- HUD helpers
function toast(text, val, cls) {
  const d = document.createElement('div'); d.className = 'toast panel ' + (cls || '');
  d.innerHTML = (cls === 'new' ? '<span class="tag">NEW</span>' : '') + '<span class="t"></span>' + (val ? '<span class="v"></span>' : '');
  d.querySelector('.t').textContent = text; if (val) d.querySelector('.v').textContent = val;
  $('toasts').prepend(d); setTimeout(() => { d.style.transition = 'opacity .5s'; d.style.opacity = 0; setTimeout(() => d.remove(), 500); }, 3600);
  while ($('toasts').children.length > 5) $('toasts').lastChild.remove();
}
let radioT = 0; const radioQ = [];
function radio(who, msg) { radioQ.push({ who, msg }); }
function updateRadio(dt) {
  radioT -= dt;
  if (radioT <= 0) {
    if (radioQ.length) { const m = radioQ.shift(); $('rwho').textContent = m.who; $('rmsg').textContent = ''; $('radio').style.display = 'block'; radioT = 3 + m.msg.length * 0.045; let i = 0; const full = m.msg; const iv = setInterval(() => { i += 2; $('rmsg').textContent = full.slice(0, i); if (i >= full.length) clearInterval(iv); }, 22); audio.click(); }
    else $('radio').style.display = 'none';
  }
}
let bannerT = 0; function banner(a, b) { $('ba').textContent = a; $('bb').textContent = b; $('banner').classList.add('on'); bannerT = 4; }
function hitMarker() { const h = $('hitm'); h.classList.add('on'); setTimeout(() => h.classList.remove('on'), 60); }
let dmgDirT = 0; function showDmgDir(a) { $('dmgi').style.transform = `rotate(${a}rad)`; $('dmgi').style.opacity = 1; dmgDirT = 0.8; }
let shakeAmt = 0; function shake(k) { shakeAmt = Math.min(2, shakeAmt + k); }
game.shake = shake;

// gauge ticks
(() => { const t = $('gticks'); [[0, 'Surface'], [80, 'Shelf floor'], [175, 'Twilight'], [310, 'Trench'], [460, 'Abyss']].forEach(([d, n]) => { const e = document.createElement('div'); e.className = 'tick'; e.style.top = (d / 460 * 100) + '%'; e.textContent = d + ' m'; e.title = n; t.appendChild(e); }); })();

let tool = 0;
function toolUnlocked(i) { return i === 0 || (i === 1 && S.upg.harpoon) || (i === 2 && S.upg.net); }
function selectTool(i, skip) {
  if (!toolUnlocked(i)) { if (skip) { for (let k = 1; k <= 3; k++) { const j = (i + k) % 3; if (toolUnlocked(j)) { i = j; break; } } } else { toast(i === 1 ? 'Harpoon not installed — buy it at an outpost' : 'Capture Net not installed — buy it at an outpost', '', 'dim'); audio.deny(); return; } }
  tool = i; audio.click();
  document.querySelectorAll('.tool').forEach((el) => el.classList.toggle('sel', +el.dataset.t === tool));
}
function refreshTools() { document.querySelectorAll('.tool').forEach((el) => el.classList.toggle('lock', !toolUnlocked(+el.dataset.t))); }

// ---------------------------------------------------------------- actions
let ammo = 4, fireCD = 0, side = 1;
function fireTorpedo() {
  if (fireCD > 0) return;
  if (ammo < 1) { audio.deny(); return; }
  ammo -= 1; fireCD = 0.28; side = -side;
  weapons.fireTorpedo(sub, side, stats().torp); shake(0.15);
}
function useTool() {
  if (tool === 0) {
    const tg = heart && heart.ready && heart.g.position.distanceTo(sub.pos) < sub.claw.reach + 6 ? { pos: heart.g.position } : eco.findTarget(sub, sub.claw.reach + 3);
    if (sub.useClaw(clawPeak, tg ? tg.pos.clone() : null)) audio.clank();
  } else if (tool === 1) { if (!weapons.shootHarpoon(sub, stats().harpoonRange)) audio.deny(); }
  else if (tool === 2) { if (!weapons.shootNet(sub)) audio.deny(); }
}
const _seg = new THREE.Line3(), _cp = new THREE.Vector3();
function clawPeak(tip, base) {
  if (heart && heart.ready && heart.g.position.distanceTo(tip) < 5.5) { winGame(); return; }
  let best = null, bd = 1e9;
  _seg.set(base, tip);
  for (const c of eco.list) {
    if (!c.alive || c.held || !c.group.visible) continue;
    _seg.closestPointToPoint(c.pos, true, _cp);
    const d = c.pos.distanceTo(_cp) - c.radius, dt = c.pos.distanceTo(tip);
    if (d < 1.6 && dt < bd) { bd = dt; best = c; }
  }
  if (!best) { audio.clawMiss(); fxApi.bubble(tip, new THREE.Vector3(0, 1, 0), 1.5); return; }
  if (best.tool === 'harpoon') { toast(`${S.codex[best.sp.id] ? best.sp.name : 'This specimen'} is too large for the claw`, 'Harpoon', 'dim'); best.scared = 3; audio.deny(); if (!S.seen.harpoonHint) { S.seen.harpoonHint = 1; radio('OPS', 'That one is too big to grab. The harpoon can land it — any outpost can fit one.'); } return; }
  best.held = true; audio.clank();
  sub.claw.held = { group: best.group, onStow: () => catchCreature(best, 'claw') };
  fxApi.burst(tip, new THREE.Color(0.4, 1.8, 1.8), 12, 3);
}
function catchCreature(c, how) {
  if (!c.alive) return;
  c.alive = false; c.held = false; scene.remove(c.group); c.respawn = 80 + Math.random() * 40;
  const isNew = !S.codex[c.sp.id];
  S.codex[c.sp.id] = (S.codex[c.sp.id] || 0) + 1; S.catches++;
  const val = c.sp.value * (isNew ? 2 : 1);
  S.credits += val; S.earned += val;
  toast(c.sp.name, `+${val}`, isNew ? 'new' : '');
  audio.catch(isNew);
  fxApi.burst(sub.clawTip, new THREE.Color(0.6, 2.2, 2.0), 22, 4);
  if (S.catches === 1) radio('OPS', 'Nice grab! Every specimen is credits for upgrades. New species pay double the first time.');
  if (Object.keys(S.codex).length === SPECIES.length && !S.seen.allspecies) { S.seen.allspecies = 1; banner('Codex complete', 'Every species catalogued'); }
}
function spawnHeart() {
  const g = new THREE.Group();
  const core = new THREE.Mesh(new THREE.IcosahedronGeometry(1.4, 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 1.6, 3.0) })); g.add(core);
  const shell = new THREE.Mesh(new THREE.IcosahedronGeometry(2.1, 1), new THREE.MeshStandardMaterial({ color: 0x220a30, emissive: new THREE.Color(0.6, 0.2, 0.8), metalness: 0.6, roughness: 0.1, transparent: true, opacity: 0.45, flatShading: true })); g.add(shell);
  const rings = []; for (let i = 0; i < 3; i++) { const r = new THREE.Mesh(new THREE.TorusGeometry(3 + i * 0.8, 0.07, 6, 64), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.3, 2.4, 2.2) })); g.add(r); rings.push(r); }
  heartLight.intensity = 900; g.add(heartLight);
  const fy = heightAt(0, -ARENA_T);
  g.position.set(0, fy - 6, -ARENA_T); scene.add(g);
  heart = { g, core, shell, rings, ready: false, target: fy + 10 };
}

// ---------------------------------------------------------------- docking & menus
let mode = 'title', dockable = null, dockAt = null, dockView = false;
function dockPoint(o) { return new THREE.Vector3(o.x, o.dockY, o.z); }
function dock(o) {
  mode = 'dock'; dockAt = o; dockView = false; S.last = o.id;
  hull = stats().hullMax; audio.dock(); save();
  document.exitPointerLock?.();
  openDock(o, 'up');
}
function openDock(o, tab) {
  if (!o) { mode = 'dock'; dockView = true; document.exitPointerLock?.(); }
  $('dname').textContent = o ? o.name : 'Field codex';
  $('dock').querySelector('.s').textContent = o ? 'Hull repaired · Progress saved' : `${Object.keys(S.codex).length} of ${SPECIES.length} species catalogued`;
  document.querySelectorAll('.tabs button').forEach((b) => { b.style.display = (!o && b.dataset.tab !== 'cx') ? 'none' : ''; });
  $('bundock').textContent = o ? 'Undock' : 'Close';
  renderDock(tab); $('dock').classList.add('on'); $('hud').classList.remove('on');
}
function closeDock() { $('dock').classList.remove('on'); resume(); }
function renderDock(tab) {
  document.querySelectorAll('.tabs button').forEach((b) => b.classList.toggle('act', b.dataset.tab === tab));
  ['up', 'cx', 'tr'].forEach((k) => $('tab-' + k).style.display = k === tab ? '' : 'none');
  $('cr2').textContent = fmt(S.credits) + ' cr';
  if (tab === 'up') {
    $('tab-up').innerHTML = UPG.map((u) => {
      const lv = S.upg[u.key], max = u.costs.length, done = lv >= max;
      const next = done ? 'Fully upgraded' : u.d[lv];
      const cost = done ? 0 : u.costs[lv];
      return `<div class="up ${done ? 'max' : ''}"><h3>${u.name}<small>${max > 1 ? `Level ${lv}/${max}` : done ? 'Installed' : 'Not installed'}</small></h3><div class="lv">${u.costs.map((_, i) => `<i class="${i < lv ? 'on' : ''}"></i>`).join('')}</div><p>${next}</p><button data-buy="${u.key}" ${done || S.credits < cost ? 'disabled' : ''}>${done ? 'Maxed' : `Buy · ${fmt(cost)} cr`}</button></div>`;
    }).join('');
  } else if (tab === 'cx') {
    let html = ''; [0, 1, 2, 3].forEach((z) => {
      html += `<div class="zh">${ZONES[z].name}</div><div class="codex">` + SPECIES.filter((s) => s.zone === z).map((s) => {
        const n = S.codex[s.id] || 0;
        return `<div class="cx ${n ? '' : 'unk'}"><img alt="" src="${thumbs[s.id] || ''}"><div><h4>${n ? s.name : 'Unknown specimen'}</h4><p>${n ? s.desc : (s.tool === 'harpoon' ? 'Large. Needs the harpoon.' : 'Not yet catalogued.')}</p><div class="val">${s.value} cr${n ? ` · caught ${n}` : ''}</div></div></div>`;
      }).join('') + '</div>';
    });
    $('tab-cx').innerHTML = html;
  } else {
    $('tab-tr').innerHTML = OUTPOSTS.map((o) => {
      const has = S.outposts.includes(o.id), here = dockAt && dockAt.id === o.id;
      const tooDeep = -o.dockY > stats().rating;
      return `<button class="${here ? '' : 'ghost'}" data-tr="${o.id}" ${!has || here ? 'disabled' : ''}><span>${has ? o.name : 'Undiscovered outpost'}</span><span>${has ? Math.round(-o.dockY) + ' m' + (tooDeep ? ' · hull too weak' : '') : '—'}</span></button>`;
    }).join('');
  }
}
document.querySelector('.tabs').addEventListener('click', (e) => { const t = e.target.closest('button'); if (t) { audio.click(); renderDock(t.dataset.tab); } });
$('tab-up').addEventListener('click', (e) => {
  const b = e.target.closest('[data-buy]'); if (!b) return;
  const u = UPG.find((x) => x.key === b.dataset.buy); const lv = S.upg[u.key]; const cost = u.costs[lv];
  if (S.credits < cost) return;
  S.credits -= cost; S.upg[u.key]++; audio.upgrade(); applyUpgrades(); if (u.key === 'hull') hull = stats().hullMax;
  toast(`${u.name} ${u.costs.length > 1 ? 'level ' + S.upg[u.key] : 'installed'}`, `−${fmt(cost)}`, 'new');
  if (u.key === 'harpoon') selectTool(1); if (u.key === 'net') selectTool(2);
  save(); renderDock('up');
});
$('tab-tr').addEventListener('click', (e) => {
  const b = e.target.closest('[data-tr]'); if (!b || b.disabled) return;
  const o = OUTPOSTS[+b.dataset.tr];
  uw.uniforms.uFade.value = 1; fadeT = 1.2;
  sub.pos.copy(dockPoint(o)); sub.pos.z += 12; sub.vel.set(0, 0, 0); sub.tYaw = sub.yaw = 0; sub.tPitch = sub.pitch = 0; dockAt = o; S.last = o.id;
  camPos.copy(sub.pos).add(new THREE.Vector3(0, 4, 12));
  $('dname').textContent = o.name; audio.dock(); save(); renderDock('tr');
});
$('bundock').addEventListener('click', () => { audio.click(); closeDock(); });
function applyUpgrades() {
  sub.setUpgrades(S.upg); refreshTools();
  const st = stats(); ammo = Math.min(ammo, st.torp.mag);
  $('pips').innerHTML = Array.from({ length: st.torp.mag }, () => '<i></i>').join('');
}
function pause() { if (mode !== 'play') return; mode = 'pause'; $('pause').classList.add('on'); $('hud').classList.remove('on'); $('pstat').textContent = `${fmtTime(S.time)} · ${fmt(S.earned)} cr earned · ${Object.keys(S.codex).length}/${SPECIES.length} species`; }
function resume() {
  ['pause', 'dock', 'dead'].forEach((id) => $(id).classList.remove('on'));
  if (dockAt && mode === 'dock' && !dockView) { sub.vel.set(0, 0, 0); }
  mode = 'play'; dockView = false; $('hud').classList.add('on'); keys['KeyE'] = false;
  if (!lockFailed) requestLock();
  undockGrace = 2;
}
$('bresume').addEventListener('click', () => { audio.click(); resume(); });
$('bcodex').addEventListener('click', () => { $('pause').classList.remove('on'); mode = 'play'; openDock(null, 'cx'); });
$('vm').addEventListener('input', (e) => { if (audio.mus) audio.mus.gain.value = 0.32 * +e.target.value; });
$('vs').addEventListener('input', (e) => { audio.sfxVol = +e.target.value; if (audio.sfx) audio.sfx.gain.value = +e.target.value; });
$('vsens').addEventListener('input', (e) => { settings.sens = +e.target.value; });
$('vinv').addEventListener('change', (e) => { settings.inv = e.target.checked; });
function newGame() { try { localStorage.removeItem(SAVE_KEY); } catch (e) { } location.reload(); }
$('bnew').addEventListener('click', newGame); $('bwnew').addEventListener('click', newGame);
$('bwcont').addEventListener('click', () => { $('win').classList.remove('on'); resume(); });
const fmtTime = (s) => `${Math.floor(s / 60)}m ${String(Math.floor(s % 60)).padStart(2, '0')}s`;

// ---------------------------------------------------------------- death / win
let autoT = 0, hull = 100, lastHurt = 99, hurtFlash = 0, fadeT = 0, dyingT = 0, undockGrace = 0, creakT = 0, alarmT = 0;
function die() {
  game.alive = false; mode = 'dying'; dyingT = 0; S.deaths++;
  audio.implode(); fxApi.explosion(sub.pos.clone(), 1.5); shake(2);
  for (let i = 0; i < 120; i++) fxApi.bubble(sub.pos.clone().add(new THREE.Vector3().randomDirection().multiplyScalar(2)), new THREE.Vector3().randomDirection().multiplyScalar(6), 2);
}
$('brespawn').addEventListener('click', () => {
  const o = OUTPOSTS[S.last] || OUTPOSTS[0];
  sub.pos.copy(dockPoint(o)); sub.pos.z += 10; sub.vel.set(0, 0, 0); sub.tYaw = sub.yaw = 0; sub.tPitch = sub.pitch = 0;
  hull = stats().hullMax; game.alive = true; sub.group.visible = true; camPos.copy(sub.pos).add(new THREE.Vector3(0, 4, 12));
  if (!S.bossDown && boss.state !== 'dormant') resetBoss();
  audio.click(); resume();
});
function resetBoss() {
  game.enemies.splice(game.enemies.indexOf(boss), 1); scene.remove(boss.body.mesh); scene.remove(boss.headG); boss.orbs.forEach((o) => scene.remove(o.m));
  boss = new Leviathan(game, scene); game.enemies.push(boss); $('boss').style.display = 'none'; audio.setMode('explore');
}
function winGame() {
  if (S.won) return;
  S.won = true; save(); audio.victory(); uw.uniforms.uFlash.value = 2.5;
  heartLight.intensity = 0; scene.add(heartLight); scene.remove(heart.g); heart = null;
  mode = 'win'; document.exitPointerLock?.(); $('hud').classList.remove('on'); $('radio').style.display = 'none';
  $('wstats').innerHTML = [[fmtTime(S.time), 'Dive time'], [`${Object.keys(S.codex).length}/${SPECIES.length}`, 'Species catalogued'], [fmt(S.catches), 'Specimens collected'], [fmt(S.kills), 'Hostiles repelled'], [fmt(S.earned), 'Credits earned']].map(([a, b]) => `<div><b>${a}</b><span>${b}</span></div>`).join('');
  setTimeout(() => $('win').classList.add('on'), 1200);
}

// ---------------------------------------------------------------- objective
function objective() {
  const st = stats(), have = (id) => S.outposts.includes(id);
  if (S.won) return { t: 'Expedition complete. Keep exploring and fill the codex.' };
  if (!S.catches) return { t: 'Catch a specimen — line up a fish and press right click to use the claw' };
  if (S.upg.hull < 1) return S.credits < 150 ? { t: `Collect specimens to fund a stronger hull · ${fmt(S.credits)} / 150 cr` } : { t: 'Return to the Surface Dock and buy Pressure Hull Mk II', p: dockPoint(OUTPOSTS[0]) };
  if (!have(1)) return { t: 'Head down-trench to Kelp Station at the lip of the drop-off', p: dockPoint(OUTPOSTS[1]) };
  if (S.upg.hull < 2) return S.credits < 650 ? { t: `Explore the Kelp Twilight below 80 m · ${fmt(S.credits)} / 650 cr for Hull Mk III` } : { t: 'Dock at an outpost and buy Pressure Hull Mk III', p: dockPoint(OUTPOSTS[S.last]) };
  if (!have(2)) return { t: 'Dive into the Midnight Trench and find the Trench Relay', p: dockPoint(OUTPOSTS[2]) };
  if (S.upg.hull < 3) return S.credits < 1700 ? { t: `Hunt the Midnight Trench · ${fmt(S.credits)} / 1,700 cr for Hull Mk IV` } : { t: 'Dock at an outpost and buy Pressure Hull Mk IV', p: dockPoint(OUTPOSTS[S.last]) };
  if (!have(3)) return { t: 'Descend into the Hadal Abyss and reach the Abyss Beacon', p: dockPoint(OUTPOSTS[3]) };
  if (!S.bossDown) return { t: S.upg.torp < 2 ? 'Follow the signal to the bottom. Upgraded torpedoes are strongly advised.' : 'Follow the signal to the bottom of the abyss', p: new THREE.Vector3(0, heightAt(0, -ARENA_T) + 20, -ARENA_T) };
  return { t: 'Claim the Heart of the Deep with your claw', p: heart ? heart.g.position : null };
}

// ---------------------------------------------------------------- sonar
const sc = $('sonarc').getContext('2d');
function drawSonar(t) {
  const W = 380, R = 182, cx = 190, cy = 190, range = 120, k = R / range;
  sc.clearRect(0, 0, W, W);
  const g = sc.createRadialGradient(cx, cy, 0, cx, cy, R); g.addColorStop(0, 'rgba(10,60,72,.55)'); g.addColorStop(1, 'rgba(2,18,26,.6)'); sc.fillStyle = g; sc.beginPath(); sc.arc(cx, cy, R, 0, 7); sc.fill();
  sc.strokeStyle = 'rgba(127,246,255,.18)'; sc.lineWidth = 1.5; for (const r of [0.33, 0.66, 1]) { sc.beginPath(); sc.arc(cx, cy, R * r - 1, 0, 7); sc.stroke(); }
  sc.beginPath(); sc.moveTo(cx - R, cy); sc.lineTo(cx + R, cy); sc.moveTo(cx, cy - R); sc.lineTo(cx, cy + R); sc.stroke();
  // sweep
  const a = (t * 1.6) % (Math.PI * 2);
  const sw = sc.createConicGradient ? sc.createConicGradient(a - 0.7, cx, cy) : null;
  if (sw) { sw.addColorStop(0, 'rgba(127,246,255,0)'); sw.addColorStop(0.11, 'rgba(127,246,255,.22)'); sw.addColorStop(0.112, 'rgba(127,246,255,0)'); sc.fillStyle = sw; sc.beginPath(); sc.arc(cx, cy, R, 0, 7); sc.fill(); }
  const cos = Math.cos(sub.yaw), sin = Math.sin(sub.yaw);
  const plot = (p, col, r, shape) => {
    const dx = p.x - sub.pos.x, dz = p.z - sub.pos.z;
    let x = dx * cos - dz * sin, y = dx * sin + dz * cos;
    const d = Math.hypot(x, y); if (d > range) { if (shape !== 'edge') return; x *= range / d; y *= range / d; }
    sc.fillStyle = col; sc.beginPath();
    if (shape === 'sq' || shape === 'edge') sc.rect(cx + x * k - r, cy + y * k - r, r * 2, r * 2); else sc.arc(cx + x * k, cy + y * k, r, 0, 7);
    sc.fill();
  };
  // terrain walls hint: sample ring of heights
  sc.fillStyle = 'rgba(127,246,255,.08)';
  for (let i = -6; i <= 6; i++) for (let j = -6; j <= 6; j++) {
    const lx = i * 18, ly = j * 18; if (Math.hypot(lx, ly) > range) continue;
    const wx = sub.pos.x + lx * cos + ly * sin, wz = sub.pos.z - lx * sin + ly * cos;
    const h = heightAt(wx, wz); if (h > sub.pos.y - 2) sc.fillRect(cx + lx * k - 5, cy + ly * k - 5, 10, 10);
  }
  if (S.upg.sonar) for (const c of eco.list) { if (!c.alive || c.pos.distanceToSquared(sub.pos) > range * range) continue; plot(c.pos, S.codex[c.sp.id] ? 'rgba(127,246,255,.75)' : 'rgba(255,190,80,.95)', S.codex[c.sp.id] ? 3 : 4.5); }
  for (const e of game.enemies) { if (!e.alive) continue; const p = e.head || e.pos; if (e.kind === 'eel' && e.state === 'lurk' && p.distanceTo(sub.pos) > 45) continue; if (e.kind === 'boss' && e.state === 'dormant') continue; plot(p, 'rgba(255,70,70,.95)', e.kind === 'boss' ? 9 : 4.5); }
  for (const o of OUTPOSTS) if (S.outposts.includes(o.id)) plot(dockPoint(o), 'rgba(127,246,255,1)', 6, 'edge');
  const ob = objective(); if (ob.p) plot(ob.p, 'rgba(255,181,71,1)', 6, 'edge');
  sc.fillStyle = '#e8fbff'; sc.beginPath(); sc.moveTo(cx, cy - 9); sc.lineTo(cx + 6, cy + 6); sc.lineTo(cx - 6, cy + 6); sc.fill();
}

// ---------------------------------------------------------------- camera
const camPos = new THREE.Vector3(0, -4, 30), camLook = new THREE.Vector3(), clock = new THREE.Clock();
let t = 0, lastZone = -1, zoneBannerCD = 0, sonarFrame = 0;
const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), fogCol = new THREE.Color();

function updateCamera(dt, title) {
  if (title) {
    const a = t * 0.07; const p = sub.pos;
    camPos.set(p.x + Math.sin(a) * 15, p.y + 2.5 + Math.sin(t * 0.3) * 1.5, p.z + Math.cos(a) * 15);
    camera.position.copy(camPos); camera.lookAt(p.x, p.y + 0.5, p.z); return;
  }
  const back = new THREE.Vector3(0, 3.7, 11.5).applyEuler(new THREE.Euler(sub.pitch * 0.55, sub.yaw, 0, 'YXZ'));
  const want = v1.copy(sub.pos).add(back);
  camPos.lerp(want, 1 - Math.exp(-7 * dt));
  const ch = heightAt(camPos.x, camPos.z) + 1.4; if (camPos.y < ch) camPos.y = ch;
  if (camPos.y > -0.6) camPos.y = -0.6;
  camera.position.copy(camPos);
  if (shakeAmt > 0) { camera.position.add(v2.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(shakeAmt * 0.6)); shakeAmt = Math.max(0, shakeAmt - dt * 2.2); }
  camLook.copy(sub.pos).addScaledVector(sub.forward, 16).add(v2.set(0, 2.9, 0));
  camera.lookAt(camLook);
  camera.rotateZ(sub.roll * 0.25);
  const spd = sub.vel.length();
  camera.fov = damp(camera.fov, 66 + spd * 0.55 + (sub.boosting ? 6 : 0), 3, dt); camera.updateProjectionMatrix();
}

// ---------------------------------------------------------------- environment by depth
function updateEnvironment(dt) {
  const y = camera.position.y, z = camera.position.z;
  const zf = zoneF(z); const zi = Math.min(2, Math.floor(zf)); const zt = zf - zi;
  const A = ZONES[zi], B = ZONES[zi + 1];
  const light = Math.exp(y / 55);
  fogCol.copy(A.fog).lerp(B.fog, zt).multiplyScalar(0.55 + 0.45 * Math.min(1, light * 1.4));
  if (heart) fogCol.lerp(new THREE.Color(0x200a30), 0.3);
  scene.fog.color.copy(fogCol); scene.background.copy(fogCol);
  scene.fog.density = lerp(A.fogD, B.fogD, zt) * (sub.lightsOn ? 1 : 1.1);
  hemi.intensity = 0.32 + 0.8 * light + lerp(A.amb, B.amb, zt) * 0.15;
  hemi.color.copy(fogCol).lerp(new THREE.Color(0xffffff), 0.45);
  hemi.groundColor.copy(fogCol).multiplyScalar(0.4);
  sun.intensity = 1.9 * light; sun.position.set(camera.position.x + 40, 200, camera.position.z + 30); sun.target.position.set(camera.position.x, y - 50, camera.position.z);
  U.caust.value = 1;
  surface.mat.uniforms.uFade.value = clamp(Math.exp(y / 40), 0, 1); surface.mat.uniforms.uCam.value.copy(camera.position);
  surface.mesh.position.x = camera.position.x; surface.mesh.position.z = camera.position.z;
  rays.update(camera, t, clamp(Math.exp((y + 5) / 35), 0, 1));
  snow.mat.uniforms.uCam.value.copy(camera.position); snow.mat.uniforms.uSub.value.copy(sub.pos); snow.mat.uniforms.uDir.value.copy(sub.forward);
  snow.mat.uniforms.uLight.value = sub.lightsOn ? (0.1 + 0.9 * (1 - light)) * (1 + sub.lightLevel * 0.3) : 0; snow.mat.uniforms.uAmb.value = 0.4 + light * 1.2;
  snow.mat.uniforms.uTint.value.copy(fogCol).lerp(new THREE.Color(0.9, 0.97, 1), 0.7);
  sub.beamMat.uniforms.uI.value = (0.08 + (1 - light) * 0.7) * (1 + sub.lightLevel * 0.25);
  sub.beamMat.uniforms.uCol.value.copy(fogCol).lerp(new THREE.Color(0.85, 0.95, 1), 0.65);
  uw.uniforms.uTint.value.setRGB(1, 1, 1).lerp(new THREE.Color(0.85, 1.0, 1.05), 1 - light);
  bloom.strength = 0.55 + (1 - light) * 0.35;
  renderer.toneMappingExposure = 1.0 + (1 - light) * 0.35;
}

// ---------------------------------------------------------------- HUD
const tgtEl = $('tgt'), wayEl = $('way');
function project(p) { v2.copy(p).project(camera); return { x: (v2.x * 0.5 + 0.5) * innerWidth, y: (-v2.y * 0.5 + 0.5) * innerHeight, behind: v2.z > 1 }; }
const retEl = $('ret');
function updateHUD(dt) {
  const st = stats();
  { const q = project(v1.copy(sub.pos).addScaledVector(sub.forward, 24)); if (!q.behind) { retEl.style.left = q.x + 'px'; retEl.style.top = q.y + 'px'; } }
  const depth = Math.max(0, -sub.pos.y);
  $('depth').textContent = Math.round(depth);
  const z = zoneAt(sub.pos.z); $('zname').textContent = ZONES[z].name;
  const over = depth > st.rating - 10;
  $('rating').textContent = depth > st.rating ? `Crush depth exceeded by ${Math.round(depth - st.rating)} m` : `Hull rated to ${st.rating} m`;
  $('rating').classList.toggle('warn', over);
  $('gme').style.top = Math.min(100, depth / 460 * 100) + '%'; $('grate').style.top = Math.min(100, st.rating / 460 * 100) + '%';
  $('crv').textContent = fmt(S.credits); $('spc').textContent = `Species ${Object.keys(S.codex).length} / ${SPECIES.length}`;
  const hp = clamp(hull / st.hullMax, 0, 1);
  $('hullb').style.width = hp * 100 + '%'; $('hullv').textContent = Math.max(0, Math.ceil(hull)); $('hm').classList.toggle('low', hp < 0.3);
  $('boostb').style.width = sub.boost * 100 + '%'; $('spdv').textContent = Math.round(sub.vel.length() * 1.94) + ' kn';
  const pips = $('pips').children; for (let i = 0; i < pips.length; i++) pips[i].classList.toggle('e', i >= Math.floor(ammo));
  // tool cooldown bars
  const cds = document.querySelectorAll('.tool .cd');
  cds[0].style.width = (sub.claw.state === 'idle' ? 0 : 100) + '%';
  const h = weapons.harpoon; cds[1].style.width = (h.state === 'ready' ? 0 : 100) + '%';
  const n = weapons.net; cds[2].style.width = (n.state === 'ready' ? 0 : n.state === 'cool' ? (1 - n.cool / st.netCD) * 100 : 100) + '%';
  // objective
  const ob = objective(); if ($('objt').textContent !== ob.t) $('objt').textContent = ob.t;
  if (ob.p) {
    const q = project(ob.p); const d = sub.pos.distanceTo(ob.p);
    let x = q.x, y = q.y; if (q.behind) { x = innerWidth - x; y = innerHeight - 40; }
    x = clamp(x, 40, innerWidth - 40); y = clamp(y, 90, innerHeight - 140);
    wayEl.style.display = d < 14 ? 'none' : 'block'; wayEl.style.left = x + 'px'; wayEl.style.top = y + 'px'; $('wayt').textContent = Math.round(d) + ' m';
  } else wayEl.style.display = 'none';
  // target bracket
  const range = tool === 1 ? st.harpoonRange : tool === 2 ? 30 : 40;
  const tg = eco.findTarget(sub, range);
  if (tg) {
    const q = project(tg.pos);
    if (!q.behind) {
      const d = tg.pos.distanceTo(camera.position); const s = clamp(tg.radius * 2.4 * innerHeight / (d * 1.1), 36, 220);
      const box = tgtEl.firstElementChild, lab = tgtEl.lastElementChild;
      tgtEl.style.display = 'block'; box.style.left = q.x - s / 2 + 'px'; box.style.top = q.y - s / 2 + 'px'; box.style.width = box.style.height = s + 'px';
      lab.style.left = q.x + 'px'; lab.style.top = q.y + s / 2 + 6 + 'px';
      const known = S.codex[tg.sp.id];
      const inReach = tool === 0 ? tg.pos.distanceTo(sub.pos) < sub.claw.reach + 4 + tg.radius : true;
      const need = tg.tool === 'harpoon' && tool !== 1;
      tgtEl.className = (inReach ? '' : 'far ') + (need ? 'need' : '');
      lab.innerHTML = ''; lab.append(known ? tg.sp.name : 'Unknown specimen');
      const em = document.createElement('em'); em.textContent = need ? 'needs harpoon' : `${tg.sp.value * (known ? 1 : 2)} cr`; lab.append(em);
      $('clawring').setAttribute('opacity', inReach && !need && tool === 0 ? '1' : '.5');
    } else tgtEl.style.display = 'none';
  } else { tgtEl.style.display = 'none'; $('clawring').setAttribute('opacity', '.5'); }
  // dock prompt
  dockable = null;
  for (const o of OUTPOSTS) {
    const dp = dockPoint(o); const d = dp.distanceTo(sub.pos);
    if (d < 45 && !S.outposts.includes(o.id)) { S.outposts.push(o.id); toast(`Outpost discovered: ${o.name}`, '', 'new'); radio('OPS', `${o.name} is online. Dock there any time to repair, save and upgrade.`); save(); }
    if (d < 10 && undockGrace <= 0) dockable = o;
  }
  $('prompt').style.display = dockable ? 'block' : 'none'; if (dockable) $('promptt').textContent = 'Dock at ' + dockable.name;
  // pressure warning
  $('warn').style.display = over ? 'block' : 'none';
  if (over) $('warn').innerHTML = depth > st.rating ? 'HULL PRESSURE CRITICAL<small>Ascend now or upgrade the pressure hull</small>' : 'APPROACHING CRUSH DEPTH<small>Hull rated to ' + st.rating + ' m</small>';
  if (boss && boss.active && boss.alive) $('bossb').style.width = clamp(boss.hp / boss.maxHp, 0, 1) * 100 + '%';
  if (dmgDirT > 0) { dmgDirT -= dt; $('dmgi').style.opacity = Math.max(0, dmgDirT / 0.8); }
  if (bannerT > 0) { bannerT -= dt; if (bannerT <= 0) $('banner').classList.remove('on'); }
  if (++sonarFrame % 2 === 0) drawSonar(t);
}

// ---------------------------------------------------------------- main loop
let paused = false;
function frame() {
  if (paused) return;
  requestAnimationFrame(frame);
  const dt = Math.min(clock.getDelta(), 1 / 20);
  step(dt);
  composer.render();
}
function step(dt) {
  t += dt; U.time.value = t; uw.uniforms.uTime.value = t;
  const playing = mode === 'play';
  // input
  let inp = { fwd: 0, strafe: 0, vert: 0, boost: false, mdx: 0, mdy: 0 };
  if (playing && game.alive) {
    inp.fwd = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0);
    inp.strafe = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0);
    inp.vert = (keys.Space ? 1 : 0) - (keys.KeyC || keys.ControlLeft ? 1 : 0);
    inp.boost = !!(keys.ShiftLeft || keys.ShiftRight);
    if (locked) { inp.mdx = mdx * settings.sens; inp.mdy = mdy * settings.sens * (settings.inv ? -1 : 1); }
    else if (lockFailed) { const ox = (mouseX - innerWidth / 2) / (innerWidth / 2), oy = (mouseY - innerHeight / 2) / (innerHeight / 2); const dz = (v) => Math.sign(v) * Math.max(0, Math.abs(v) - 0.12); inp.mdx = dz(ox) * 900 * dt * settings.sens; inp.mdy = dz(oy) * 700 * dt * settings.sens * (settings.inv ? -1 : 1); }
  }
  mdx = 0; mdy = 0;
  if (mode === 'dock' && dockAt && !dockView) { sub.pos.lerp(dockPoint(dockAt), 1 - Math.exp(-2 * dt)); sub.vel.multiplyScalar(0.9); }
  if (mode !== 'dying' && mode !== 'dead') sub.update(dt, inp, t, game);
  if (sub.impact > 4 && playing) { audio.bump(sub.impact); if (sub.impact > 9) game.damage((sub.impact - 9) * 1.6, null, 'bump'); fxApi.dust(sub.pos.clone().addScaledVector(sub.forward, 2)); }
  // propeller bubbles
  const sp = sub.vel.length();
  if (Math.random() < 0.25 + sub.thrust * 0.8) fxApi.bubble(v1.set(0, 0, 3.6).applyQuaternion(sub.quat).add(sub.pos), v2.copy(sub.forward).multiplyScalar(-2 - sp * 0.3).add(new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5)), 0.8);
  if (sub.boosting) for (let i = 0; i < 2; i++) fxApi.bubble(v1.set((Math.random() < 0.5 ? -1 : 1) * 1.75, -0.35, 1.9).applyQuaternion(sub.quat).add(sub.pos), v2.copy(sub.forward).multiplyScalar(-4), 0.7);
  // weapons / tools
  if (playing) {
    const st = stats();
    ammo = Math.min(st.torp.mag, ammo + dt / st.torp.reload); fireCD -= dt;
    if (lmb && fireCD <= 0 && ammo >= 1 && S.upg.torp >= 2) fireTorpedo();
  }
  weapons.update(dt, t);
  const scare = [...weapons.scare];
  eco.update(dt, t, sub, camera, scare);
  for (const e of game.enemies) e.update(dt, t, sub);
  // heart of the deep
  if (heart) {
    heart.g.position.y = damp(heart.g.position.y, heart.target + Math.sin(t) * 0.6, 0.6, dt); heart.ready = heart.g.position.y > heart.target - 3;
    heart.core.rotation.y = t; heart.shell.rotation.y = -t * 0.5; heart.shell.rotation.x = t * 0.3;
    heart.rings.forEach((r, i) => { r.rotation.x = t * (0.5 + i * 0.2); r.rotation.y = t * (0.3 - i * 0.15); });
    if (Math.random() < 0.4) fxApi.glow(heart.g.position.clone().add(new THREE.Vector3().randomDirection().multiplyScalar(4)), new THREE.Color(1.2, 0.4, 1.4), 0.4, 1.2);
  }
  // vents shimmer
  if (Math.random() < 0.6) { const v = vents[Math.floor(Math.random() * vents.length)]; if (v && v.distanceToSquared(sub.pos) < 120 * 120) { fxApi.bubble(v.clone().add(new THREE.Vector3((Math.random() - 0.5) * 1.2, 0, (Math.random() - 0.5) * 1.2)), new THREE.Vector3(0, 2 + Math.random() * 2, 0), 1.2); pDust.emit(v, new THREE.Vector3((Math.random() - 0.5), 3 + Math.random() * 2, (Math.random() - 0.5)), new THREE.Color(0.08, 0.07, 0.07), 1.2, 5, { drag: 0.3, grow: 4, buoy: 0.3 }); } }
  pAdd.update(dt); pBub.update(dt); pDust.update(dt);
  // explosion light + rings
  expl.light.intensity *= Math.exp(-6 * dt);
  for (let i = expl.rings.length - 1; i >= 0; i--) { const r = expl.rings[i]; r.t += dt; r.m.scale.setScalar(1 + r.t * 30 * r.k); r.m.material.opacity = Math.max(0, 0.5 - r.t * 1.2); if (r.t > 0.45) { scene.remove(r.m); expl.rings.splice(i, 1); } }
  // outposts
  outpostGroups.forEach((g, i) => { g.userData.halo.rotation.z = t * 0.5; g.userData.halo.material.opacity = 0.5 + Math.sin(t * 2 + i) * 0.3; g.userData.beacons.forEach((b) => b.visible = (t + i) % 2 < 0.2); });
  // hull & pressure
  if (playing && game.alive) {
    S.time += dt; lastHurt += dt; undockGrace -= dt;
    autoT += dt; if (autoT > 45) { autoT = 0; save(); }
    const st = stats(); const depth = -sub.pos.y;
    if (depth > st.rating) {
      const over = depth - st.rating; hull -= (4 + over * 0.9) * dt; lastHurt = 0;
      creakT -= dt; if (creakT <= 0) { audio.creak(); creakT = 1 + Math.random() * 1.2; shake(0.3); }
      alarmT -= dt; if (alarmT <= 0) { audio.alarm(); alarmT = 1.2; }
      if (!S.seen.pressure) { S.seen.pressure = 1; radio('OPS', 'You are below your hull rating — the pressure is crushing you. Go back up and buy a stronger hull at an outpost.'); }
      if (hull <= 0) die();
    } else if (depth > st.rating - 10) { creakT -= dt; if (creakT <= 0) { audio.creak(); creakT = 2.5 + Math.random() * 2; } }
    if (lastHurt > 5 && hull < st.hullMax) hull = Math.min(st.hullMax, hull + dt * 1.5);
    // zone entry
    const z = zoneAt(sub.pos.z);
    if (z !== lastZone) {
      zoneBannerCD -= 0;
      if (lastZone !== -1) banner(['Zone 1', 'Zone 2', 'Zone 3', 'Zone 4'][z], ZONES[z].name);
      if (!S.seen['z' + z]) {
        S.seen['z' + z] = 1;
        const lines = [
          'Welcome to the Sunlit Shelf. Grab what you can with the claw and get a feel for the sub. Watch the cracks in the sand.',
          'The Kelp Twilight. Light is fading — the creatures here glow. Eels nest in the crevices, so watch your flanks.',
          'Midnight Trench. No sunlight reaches this far. Follow your floodlights and listen for the vents.',
          'Hadal Abyss. Nothing we have catalogued lives this deep… and the signal is coming from somewhere below you.',
        ];
        if (lastZone !== -1 || z === 0) radio('OPS', lines[z]);
      }
      lastZone = z;
    }
  }
  if (mode === 'dying') { dyingT += dt; sub.group.visible = dyingT < 0.15; uw.uniforms.uFade.value = clamp(dyingT / 2, 0, 1); if (dyingT > 2.3) { mode = 'dead'; S.credits = Math.floor(S.credits * 0.85); $('deadt').textContent = `The pressure won. The recovery drone towed you back to ${OUTPOSTS[S.last].name}. Salvage fees: 15% of your credits.`; $('dead').classList.add('on'); $('hud').classList.remove('on'); document.exitPointerLock?.(); } }
  else { if (fadeT > 0) { fadeT -= dt; uw.uniforms.uFade.value = clamp(fadeT, 0, 1); } else if (mode !== 'dead') uw.uniforms.uFade.value = damp(uw.uniforms.uFade.value, 0, 3, dt); }
  hurtFlash = Math.max(0, hurtFlash - dt * 1.6);
  uw.uniforms.uDamage.value = hurtFlash;
  const st2 = stats(); uw.uniforms.uWarn.value = (-sub.pos.y > st2.rating && playing) ? 1 : clamp(1 - hull / st2.hullMax - 0.6, 0, 0.4);
  uw.uniforms.uFlash.value = Math.max(0, uw.uniforms.uFlash.value - dt * 1.5);
  updateCamera(dt, mode === 'title');
  updateEnvironment(dt);
  if (mode === 'play') { updateHUD(dt); updateRadio(dt); }
  audio.update(dt, { pos: sub.pos, speed: sp, thrust: playing ? sub.thrust : 0, boost: sub.boosting, depth: sub.pos.y, zone: zoneAt(sub.pos.z) });
}

// ---------------------------------------------------------------- boot
function startGame(cont) {
  audio.start();
  if (cont) { const s = load(); if (s) S = Object.assign(fresh(), s); }
  applyUpgrades();
  const o = OUTPOSTS[S.last] || OUTPOSTS[0];
  sub.pos.copy(dockPoint(o)); sub.pos.z += 12; sub.vel.set(0, 0, 0); sub.yaw = sub.tYaw = 0; sub.pitch = sub.tPitch = -0.1;
  hull = stats().hullMax; ammo = stats().torp.mag;
  camPos.copy(sub.pos).add(new THREE.Vector3(0, 6, 16));
  $('title').classList.remove('on');
  fadeT = 1.4;
  if (!cont) { radio('OPS', 'Minnow, this is Ops. Systems green. Something on the seabed is broadcasting a signal we have never heard before.'); radio('OPS', 'Your sub pays for itself in specimens. Aim with the mouse, W to thrust, right click to grab with the claw.'); }
  else radio('OPS', `Welcome back, Minnow. Resuming from ${o.name}.`);
  if (S.bossDown && !S.won) spawnHeart();
  lastZone = -1;
  resume();
  undockGrace = 3;
}
$('bstart').addEventListener('click', () => { if (load()) { try { localStorage.removeItem(SAVE_KEY); } catch (e) { } S = fresh(); } startGame(false); });
$('bcont').addEventListener('click', () => startGame(true));

function boot() {
  try {
    build();
    applyUpgrades();
    sub.pos.set(-14, heightAt(-14, -95) + 7, -95); sub.yaw = sub.tYaw = 0.6;
    renderer.compile(scene, camera);
    const s = load(); if (s) { $('bcont').style.display = ''; }
    $('loading').textContent = s ? `Saved expedition found · ${Object.keys(s.codex || {}).length} species catalogued` : 'Ready when you are.';
    $('bstart').disabled = false; $('bstart').focus();
    frame();
  } catch (e) { console.error(e); $('loading').textContent = 'Could not start: ' + e.message; }
}
if (matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches) $('note').textContent = 'Hadal is played with a keyboard and mouse — open it on a computer for the full dive.';
setTimeout(boot, 30);

// debug hooks for automated testing
window.__HADAL = {
  get S() { return S; }, game, step: (dt, n = 1) => { for (let i = 0; i < n; i++) step(dt); composer.render(); },
  pause: () => { paused = true; }, start: () => startGame(false), tp: (x, y, z, yaw = 0, pitch = 0) => { sub.pos.set(x, y, z); sub.yaw = sub.tYaw = yaw; sub.pitch = sub.tPitch = pitch; sub.vel.set(0, 0, 0); camPos.copy(sub.pos).add(new THREE.Vector3(Math.sin(yaw) * 10, 3, Math.cos(yaw) * 10)); },
  probe: (sx, sy) => { const rc = new THREE.Raycaster(); rc.setFromCamera(new THREE.Vector2(sx, sy), camera); return rc.intersectObjects(scene.children, true).slice(0, 4).map(h => [h.object.type, h.object.geometry?.type, h.object.material?.type, h.object.material?.color?.getHexString?.(), Math.round(h.distance * 10) / 10, h.object.parent?.type, h.instanceId]); },
  passes: (b, u) => { bloom.enabled = b; uw.enabled = u; },
  drawInfo: () => { renderer.info.autoReset = false; renderer.info.reset(); renderer.render(scene, camera); const r = { calls: renderer.info.render.calls, tris: renderer.info.render.triangles }; renderer.info.autoReset = true; return r; },
  info: () => ({ calls: renderer.info.render.calls, tris: renderer.info.render.triangles, geos: renderer.info.memory.geometries, progs: renderer.info.programs.length }),
  camPos: () => camera.position.toArray().map(v => Math.round(v)),
  give: (c) => { S.credits += c; }, setUpg: (k, v) => { S.upg[k] = v; applyUpgrades(); }, setMode: (m) => { mode = m; }, keys, sub: () => sub, boss: () => boss, heightAt, OUTPOSTS, useTool, fire: fireTorpedo, renderer,
};
