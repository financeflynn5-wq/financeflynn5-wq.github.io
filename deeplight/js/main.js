// Deeplight — game loop, submarine, tools, progression and HUD.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { clamp, lerp, ss, damp, R, rr, pick, TAU } from './util.js';
import { buildWorld, H, collide, solidAt, U, Particles, ZONES, zoneAtDepth, meander, BOSS } from './world.js';
import { Creatures, SPECIES, SPECIES_BY_ID } from './creatures.js';
import { Serpent, SERPENT_TYPES, Boss } from './enemies.js';
import { Audio } from './audio.js';
import { bake } from './bake.js';

const $ = (id) => document.getElementById(id);
const tick = () => new Promise((r) => setTimeout(r, 0));
const bootMsg = (p, m) => { $('bootfill').style.width = p + '%'; if (m) $('bootmsg').textContent = m; };

// ------------------------------------------------------------------ upgrades + state
const UPG = {
  hull: { name: 'Pressure Hull', key: true, costs: [0, 250, 900, 2200], desc: (l) => `Rated to ${RATED[l]} m · ${HULLHP[l]} integrity` },
  engine: { name: 'Thrusters', costs: [0, 150, 450, 1000], desc: (l) => `Top speed ${Math.round(ENGINE[l] * 100)}%` },
  lamp: { name: 'Floodlamp', costs: [0, 120, 380, 850], desc: (l) => `Beam range ${LAMP[l][1]} m` },
  missile: { name: 'Torpedoes', costs: [0, 180, 600, 1300], desc: (l) => `${MIS[l].max} tubes · ${MIS[l].dmg}× damage · ${['light', 'better', 'strong', 'deadly'][l]} homing` },
  claw: { name: 'Grab Claw', costs: [0, 200, 650], desc: (l) => `${CLAW[l].range} m reach · grips ${CLAW[l].power === 1 ? 'small' : 'medium'} creatures` },
  harpoon: { name: 'Harpoon', costs: [0, 700, 1500], desc: (l) => (l ? `${HARP[l].range} m · grips anything · ${HARP[l].dmg} dmg to hostiles` : 'Not installed. Grips large creatures and hurts hostiles.') },
  net: { name: 'Capture Net', costs: [0, 450, 1100], desc: (l) => (l ? `Bursts into a ${NET[l].r} m net · catches every small and medium creature inside` : 'Not installed. Catches fast swimmers that dodge the claw.') },
  cargo: { name: 'Cargo Hold', costs: [0, 120, 380, 850, 1600], desc: (l) => `${CARGO[l]} specimen slots` },
  sonar: { name: 'Sonar', costs: [0, 220, 750], desc: (l) => ['Stations & nearby threats only', 'Shows creatures out to 110 m', 'Long range 170 m · names on lock'][l] },
};
const RATED = [90, 210, 360, 560], HULLHP = [100, 140, 190, 260];
const ENGINE = [1, 1.22, 1.45, 1.7];
const LAMP = [[260, 55], [380, 72], [520, 92], [700, 115]];
const MIS = [{ max: 5, dmg: 1, hom: 1.0, re: 4 }, { max: 7, dmg: 1.6, hom: 1.8, re: 3.4 }, { max: 9, dmg: 2.3, hom: 2.8, re: 2.9 }, { max: 12, dmg: 3.2, hom: 3.8, re: 2.4 }];
const CLAW = [{ range: 24, speed: 44, power: 1 }, { range: 32, speed: 54, power: 2 }, { range: 40, speed: 64, power: 2 }];
const HARP = [null, { range: 55, speed: 88, dmg: 3 }, { range: 72, speed: 105, dmg: 5 }];
const NET = [null, { range: 26, r: 7, cd: 5 }, { range: 32, r: 10, cd: 3.2 }];
const CARGO = [6, 9, 12, 16, 22];
const ORDER = ['hull', 'cargo', 'claw', 'harpoon', 'net', 'missile', 'engine', 'lamp', 'sonar'];

const fresh = () => ({
  credits: 0, earned: 0, up: { hull: 0, engine: 0, lamp: 0, missile: 0, claw: 0, harpoon: 0, net: 0, cargo: 0, sonar: 0 },
  codex: {}, cargo: [], found: [true, false, false, false], seenZone: [false, false, false, false], radio: {},
  stats: { caught: 0, docks: 0, kills: 0, time: 0, maxDepth: 0, deaths: 0 }, last: 0, won: false, tool: 'claw', pos: null, yaw: 0,
});
let S = fresh();

// ------------------------------------------------------------------ renderer + post
const canvas = $('gl');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
let PR = Math.min(window.devicePixelRatio || 1, 1.5);
renderer.setPixelRatio(PR);
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x0a4050, 0.011);
const camera = new THREE.PerspectiveCamera(66, innerWidth / innerHeight, 0.1, 1300);
camera.position.set(0, -10, -60);

const rt = new THREE.WebGLRenderTarget(innerWidth * PR, innerHeight * PR, { type: THREE.HalfFloatType, samples: 4 });
const composer = new EffectComposer(renderer, rt);
composer.addPass(new RenderPass(scene, camera));
// guard against Inf/NaN from tight specular highlights before bloom spreads them
composer.addPass(new ShaderPass({
  uniforms: { tDiffuse: { value: null } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
  fragmentShader: 'uniform sampler2D tDiffuse; varying vec2 vUv; void main(){ vec4 c = texture2D(tDiffuse, vUv); bvec3 bad = bvec3(isnan(c.r)||isinf(c.r), isnan(c.g)||isinf(c.g), isnan(c.b)||isinf(c.b)); c.rgb = any(bad) ? vec3(0.0) : clamp(c.rgb, 0.0, 30.0); gl_FragColor = vec4(c.rgb, 1.0); }',
}));
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.55, 0.5, 0.88);
composer.addPass(bloom);
composer.addPass(new OutputPass());
const finalPass = new ShaderPass({
  uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uHurt: { value: 0 }, uWarn: { value: 0 }, uRes: { value: new THREE.Vector2(innerWidth, innerHeight) }, uDeep: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float uTime; uniform float uHurt; uniform float uWarn; uniform vec2 uRes; uniform float uDeep; varying vec2 vUv;
    void main(){
      vec2 uv = vUv;
      uv += vec2(sin(uv.y*17.0+uTime*1.3), cos(uv.x*15.0+uTime*1.1))*0.0011;
      vec2 dc = uv-0.5; float r2 = dot(dc,dc);
      float ca = 0.004 + r2*0.02 + uHurt*0.02;
      vec3 col = vec3(texture2D(tDiffuse, uv + dc*ca).r, texture2D(tDiffuse, uv).g, texture2D(tDiffuse, uv - dc*ca).b);
      float vig = smoothstep(0.9, 0.22, length(dc*vec2(1.0,0.9)));
      col *= mix(0.42, 1.0, vig);
      float pulse = 0.5+0.5*sin(uTime*7.0);
      col = mix(col, vec3(0.55,0.02,0.02), (1.0-vig)*clamp(uHurt*0.9 + uWarn*0.45*pulse, 0.0, 1.0));
      col = mix(col, col*vec3(0.92,1.0,1.06), uDeep);
      float n = fract(sin(dot(uv*uRes + fract(uTime)*91.7, vec2(12.9898,78.233)))*43758.5453);
      col += (n-0.5)*0.028;
      gl_FragColor = vec4(col,1.0);
    }`,
});
composer.addPass(finalPass);

function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setPixelRatio(PR);
  renderer.setSize(w, h);
  composer.setPixelRatio(PR);
  composer.setSize(w, h);
  camera.aspect = w / h; camera.updateProjectionMatrix();
  finalPass.uniforms.uRes.value.set(w, h);
  if (W) W.setScale(h * PR);
  if (FX) FX.uniforms.uScale.value = h * PR * 0.77;
}
addEventListener('resize', resize);

// ------------------------------------------------------------------ the submarine
function buildSub() {
  const g = new THREE.Group();
  const yellow = new THREE.MeshStandardMaterial({ color: '#f0b12c', roughness: 0.36, metalness: 0.35 });
  const dark = new THREE.MeshStandardMaterial({ color: '#1c2328', roughness: 0.45, metalness: 0.7 });
  const steel = new THREE.MeshStandardMaterial({ color: '#a9b4ba', roughness: 0.28, metalness: 0.9 });
  const glass = new THREE.MeshStandardMaterial({ color: '#0b3a46', roughness: 0.16, metalness: 0.95, emissive: '#0b5f6e', emissiveIntensity: 0.6 });
  const cyanG = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.4, 2.4, 2.6) });
  const add = (geo, mat, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1, parent = g) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.scale.set(sx, sy, sz); parent.add(m); return m; };
  add(new THREE.CapsuleGeometry(0.95, 2.4, 10, 24).rotateX(Math.PI / 2), yellow);
  add(new THREE.SphereGeometry(0.88, 28, 18), glass, 0, 0.18, 1.45, 1, 0.92, 1.08);
  add(new THREE.SphereGeometry(0.2, 10, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.2, 2.2, 2.4) }), 0, 0.05, 1.6);
  for (const z of [0.55, -0.85]) add(new THREE.TorusGeometry(0.965, 0.07, 8, 36), dark, 0, 0, z);
  add(new THREE.BoxGeometry(0.1, 0.75, 1.2), yellow, 0, 1.0, -1.25);
  add(new THREE.BoxGeometry(1.8, 0.08, 0.6), yellow, 0, 0, -1.8);
  add(new THREE.TorusGeometry(0.62, 0.12, 10, 28), dark, 0, 0, -2.45);
  const prop = new THREE.Group(); prop.position.z = -2.45; g.add(prop);
  for (let i = 0; i < 4; i++) { const b = add(new THREE.BoxGeometry(0.1, 0.52, 0.06), steel, 0, 0.26, 0, 1, 1, 1, prop); const p = new THREE.Group(); p.rotation.z = (i / 4) * TAU; p.add(b); b.rotation.y = 0.5; prop.add(p); }
  add(new THREE.SphereGeometry(0.13, 10, 8), steel, 0, 0, -2.45);
  const glows = [];
  for (const s of [-1, 1]) {
    add(new THREE.CapsuleGeometry(0.28, 1.3, 6, 14).rotateX(Math.PI / 2), yellow, s * 1.15, -0.3, -0.35);
    add(new THREE.BoxGeometry(0.4, 0.1, 0.5), dark, s * 0.8, -0.25, -0.35);
    glows.push(add(new THREE.TorusGeometry(0.2, 0.06, 6, 20), cyanG, s * 1.15, -0.3, -1.3));
    add(new THREE.CylinderGeometry(0.17, 0.2, 0.35, 12).rotateX(Math.PI / 2), dark, s * 0.72, -0.42, 1.55);
    add(new THREE.CircleGeometry(0.15, 16), new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 2.9, 2.5) }), s * 0.72, -0.42, 1.73);
    add(new THREE.CylinderGeometry(0.09, 0.09, 1.1, 8).rotateX(Math.PI / 2), dark, s * 0.5, 0.78, 0.05);
    add(new THREE.SphereGeometry(0.09, 8, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 0.4, 0.2) }), s * 0.5, 0.78, 0.6);
  }
  // claw arm + head
  add(new THREE.BoxGeometry(0.16, 0.16, 1.1), dark, 0, -0.85, 1.0).rotation.x = 0.15;
  const claw = buildClaw();
  claw.position.set(0, -0.95, 1.75); g.add(claw);
  // lamps
  const spot = new THREE.SpotLight(0xe8fbff, LAMP[0][0], LAMP[0][1], 0.55, 0.6, 1.6);
  spot.position.set(0, -0.35, 2.75);
  spot.target.position.set(0, -2.6, 30);
  g.add(spot, spot.target);
  const fill = new THREE.PointLight(0xbfefff, 6, 14, 1.5);
  fill.position.set(0, 2.5, 0.5); g.add(fill);
  // fake volumetric beams
  const beamMat = new THREE.ShaderMaterial({
    uniforms: { uK: { value: 0 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
    vertexShader: 'varying vec2 vU; varying vec3 vN; varying vec3 vV; void main(){ vU = uv; vec4 mv = modelViewMatrix*vec4(position,1.0); vN = normalize(normalMatrix*normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }',
    fragmentShader: 'uniform float uK; varying vec2 vU; varying vec3 vN; varying vec3 vV; void main(){ float f = pow(abs(dot(vN,vV)), 1.5); float a = pow(vU.y, 2.2) * f * uK; gl_FragColor = vec4(vec3(0.75,0.95,1.0), a*0.11); }',
  });
  const beams = [];
  for (const s of [-1, 1]) {
    const cone = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 9, 34, 24, 1, true).translate(0, -17, 0).rotateX(-Math.PI / 2), beamMat);
    cone.position.set(s * 0.72, -0.42, 1.75); cone.rotation.x = -0.05; cone.rotation.y = s * -0.04; g.add(cone); beams.push(cone);
  }
  bake(g, glows);
  return { g, prop, glows, claw, spot, fill, beamMat, beams };
}
function buildClaw() {
  const c = new THREE.Group();
  const steel = new THREE.MeshStandardMaterial({ color: '#b6c0c6', roughness: 0.25, metalness: 0.9 });
  const dark = new THREE.MeshStandardMaterial({ color: '#2a3238', roughness: 0.4, metalness: 0.7 });
  c.add(new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 10), dark));
  c.userData.prongs = [];
  for (let i = 0; i < 3; i++) {
    const p = new THREE.Group(); p.rotation.z = (i / 3) * TAU; c.add(p);
    const hinge = new THREE.Group(); hinge.position.y = 0.12; p.add(hinge);
    const a = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, 0.42), steel); a.position.set(0, 0.1, 0.18); a.rotation.x = -0.5; hinge.add(a);
    const b = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.32, 6).rotateX(Math.PI / 2), steel); b.position.set(0, 0.12, 0.5); b.rotation.x = 0.6; hinge.add(b);
    c.userData.prongs.push(hinge);
  }
  return c;
}
function setClawOpen(c, k) { c.userData.prongs.forEach((h) => (h.rotation.x = -0.15 - k * 0.55)); }

// ------------------------------------------------------------------ globals
let W, FX, creatures, serpents = [], boss, SUB;
const P = {
  pos: new THREE.Vector3(), vel: new THREE.Vector3(), yaw: 0, pitch: 0, roll: 0, yawT: 0, pitchT: 0,
  hp: 100, dead: false, docked: false, missiles: 5, misT: 0, crush: 0, inv: 0, boost: 0,
};
const fwd = new THREE.Vector3(), right = new THREE.Vector3(), UPV = new THREE.Vector3(0, 1, 0);
let endShown = false, mode = 'boot', paused = false, time = 0, shake = 0, hurtK = 0, camDist = 9;
const camPos = new THREE.Vector3(), camLook = new THREE.Vector3();
const thumbs = {};

// ------------------------------------------------------------------ input
const keys = {};
let locked = false, fallback = false, mouseX = innerWidth / 2, mouseY = innerHeight / 2;
addEventListener('keydown', (e) => {
  keys[e.code] = true;
  if (mode !== 'play') return;
  if (['Space', 'Tab'].includes(e.code)) e.preventDefault();
  if (e.code === 'KeyM') { const m = Audio.toggleMute(); $('bMute').textContent = 'Sound: ' + (m ? 'off' : 'on'); toast(m ? 'Sound off' : 'Sound on'); }
  if (paused) return;
  if (e.code === 'KeyE') { if (P.docked) undock(); else if (nearStation) dock(nearStation); }
  if (P.docked || P.dead) return;
  if (e.code === 'Digit1') setTool('claw');
  if (e.code === 'Digit2') setTool('harpoon');
  if (e.code === 'Digit3') setTool('net');
  if (e.code === 'KeyQ') cycleTool();
  if (e.code === 'KeyF') fireCapture();
  if (e.code === 'Escape' && fallback) pause(true);
});
addEventListener('keyup', (e) => (keys[e.code] = false));
addEventListener('contextmenu', (e) => e.preventDefault());
addEventListener('mousemove', (e) => {
  mouseX = e.clientX; mouseY = e.clientY;
  if (mode === 'play' && locked && !paused && !P.docked && !P.dead) {
    P.yawT -= e.movementX * 0.0021;
    P.pitchT = clamp(P.pitchT - e.movementY * 0.0021, -1.25, 1.25);
  }
});
canvas.addEventListener('mousedown', (e) => {
  Audio.init();
  if (mode !== 'play' || paused || P.docked || P.dead) return;
  if (!locked && !fallback) { requestLock(); return; }
  if (e.button === 0) fireMissile();
  if (e.button === 2) fireCapture();
});
addEventListener('wheel', (e) => { camDist = clamp(camDist + Math.sign(e.deltaY) * 0.8, 5.5, 15); }, { passive: true });
function requestLock() {
  try {
    const p = canvas.requestPointerLock();
    if (p && p.catch) p.catch(() => enableFallback());
  } catch (e) { enableFallback(); }
}
function enableFallback() {
  if (fallback) return;
  fallback = true;
  toast('Steer by moving the cursor away from the centre of the screen', 'big', 5);
}
document.addEventListener('pointerlockchange', () => {
  locked = document.pointerLockElement === canvas;
  if (!locked && mode === 'play' && !P.docked && !P.dead && !fallback && !endShown) pause(true);
});
document.addEventListener('pointerlockerror', enableFallback);
function pause(on) {
  paused = on;
  $('pause').classList.toggle('hidden', !on);
}
$('bResume').onclick = () => { pause(false); Audio.init(); if (!fallback) requestLock(); };
$('pause').addEventListener('click', (e) => { if (e.target.id === 'pause') { pause(false); if (!fallback) requestLock(); } });
$('bMute').onclick = (e) => { e.stopPropagation(); const m = Audio.toggleMute(); $('bMute').textContent = 'Sound: ' + (m ? 'off' : 'on'); };

// ------------------------------------------------------------------ HUD helpers
function toast(msg, cls = '', sec = 3) {
  const d = document.createElement('div');
  d.className = 'toast pan ' + cls; d.textContent = msg;
  const box = $('toasts'); box.appendChild(d);
  while (box.children.length > 4) box.firstChild.remove();
  setTimeout(() => d.remove(), sec * 1000);
}
let radioQ = [], radioT = 0, radioShown = '';
function radio(id, text) {
  if (id && S.radio[id]) return;
  if (id) S.radio[id] = true;
  radioQ.push(text);
}
function updateRadio(dt) {
  radioT -= dt;
  if (radioT <= 0) {
    if (radioQ.length) { radioShown = radioQ.shift(); radioT = 4 + radioShown.length * 0.045; $('radio').classList.remove('hidden'); $('radioTxt').textContent = ''; radioType = 0; Audio.sfx('switch'); }
    else $('radio').classList.add('hidden');
  }
  if (radioType < radioShown.length) { radioType = Math.min(radioShown.length, radioType + dt * 60); $('radioTxt').textContent = radioShown.slice(0, Math.floor(radioType)); }
}
let radioType = 0;
let bannerT = 0;
function banner(title, sub) {
  $('banner').querySelector('h2').textContent = title;
  $('banner').querySelector('p').textContent = sub;
  $('banner').classList.add('show'); bannerT = 4.5;
}
function sfxAt(name, pos, base = 1) {
  const d = pos ? pos.distanceTo(P.pos) : 0;
  const v = base * clamp(1.15 - d / 70, 0, 1);
  if (v > 0.03) Audio.sfx(name, v);
}

// ------------------------------------------------------------------ objectives
const OBJ = [
  { t: () => 'Catch a creature — aim and right-click to fire the claw', done: () => S.stats.caught >= 1 },
  { t: () => 'Fill your hold, then dock at Tidewell Station (E)', target: () => W.stations[0].dock, done: () => S.stats.docks >= 1 },
  { t: () => 'Buy Pressure Hull Mk II (250 cr) to dive past 90 m', target: nearestFound, done: () => S.up.hull >= 1, money: 250 },
  { t: () => 'Dive off the reef cliff into the Kelp Twilight', target: () => new THREE.Vector3(meander(215), -118, 215), done: () => S.stats.maxDepth >= 100 },
  { t: () => 'Find Kelp Relay somewhere in the kelp forest', target: () => W.stations[1].dock, done: () => S.found[1] },
  { t: () => 'Buy Pressure Hull Mk III (900 cr) — rated to 360 m', target: nearestFound, done: () => S.up.hull >= 2, money: 900 },
  { t: () => 'Descend into the Midnight Caverns and find Cavern Relay', target: () => W.stations[2].dock, done: () => S.found[2] },
  { t: () => 'Buy Pressure Hull Mk IV (2,200 cr) — rated to 560 m', target: nearestFound, done: () => S.up.hull >= 3, money: 2200 },
  { t: () => 'Drop into the Hadal Rift and find Rift Relay', target: () => W.stations[3].dock, done: () => S.found[3] },
  { t: () => 'Follow the song to its source', target: () => boss.center, done: () => boss.phase !== 'dormant' },
  { t: () => `Destroy the crystal wards with torpedoes (${boss.wards.filter((w) => !w.alive).length}/4)`, target: () => { const w = boss.wards.find((w) => w.alive); return w ? w.pos : boss.center; }, done: () => boss.exposed },
  { t: () => "Rip the Heart's core free with your claw", target: () => boss.coreWorld, done: () => S.won },
  { t: () => `Complete the specimen codex (${Object.keys(S.codex).length}/21)`, done: () => false },
];
function nearestFound() {
  let best = null, bd = 1e9;
  W.stations.forEach((s, i) => { if (S.found[i]) { const d = s.dock.distanceTo(P.pos); if (d < bd) { bd = d; best = s.dock; } } });
  return best;
}
let objI = 0;
function updateObjective() {
  while (objI < OBJ.length - 1 && OBJ[objI].done()) {
    objI++;
    if (mode === 'play' && objI > 0) Audio.tone(988, 0.05, 0.4, 'triangle');
  }
  const o = OBJ[objI];
  let txt = o.t();
  if (o.money && S.credits < o.money) txt += ` · you have ${S.credits} cr`;
  $('objTxt').textContent = txt;
  return o.target ? o.target() : null;
}

// ------------------------------------------------------------------ cargo + docking
const cap = () => CARGO[S.up.cargo];
function addCargo(c) {
  const sp = c.sp;
  S.cargo.push(sp.id);
  S.stats.caught++;
  const isNew = !S.codex[sp.id];
  S.codex[sp.id] = (S.codex[sp.id] || 0) + 1;
  if (isNew) { toast(`New species — ${sp.name} · ${sp.value} cr`, 'big', 3.5); Audio.sfx('newspecies'); }
  else { toast(`+ ${sp.name} · ${sp.value} cr`, 'gold', 2.2); Audio.sfx('collect'); }
  if (S.stats.caught === 1) radio('c1', 'Nice grab! Keep filling the hold, then bring it home to Tidewell and press E at the glowing docking collar.');
  if (S.cargo.length >= cap()) { toast('Hold full — dock at a station to sell', 'red', 3); radio('full', "Hold's full. Any station you've found will buy your specimens."); }
}
let nearStation = null, dockedAt = null, lastSale = '';
function dock(st) {
  const i = W.stations.indexOf(st);
  if (!S.found[i]) { S.found[i] = true; }
  P.docked = true; dockedAt = st; S.last = i;
  let total = 0; const counts = {};
  S.cargo.forEach((id) => { total += SPECIES_BY_ID[id].value; counts[id] = (counts[id] || 0) + 1; });
  lastSale = S.cargo.length ? `Sold ${S.cargo.length} specimen${S.cargo.length > 1 ? 's' : ''} for <b>${total} cr</b> — ` + Object.entries(counts).map(([id, n]) => `${n}× ${SPECIES_BY_ID[id].name}`).join(', ') : 'Hold empty — nothing to sell this time. Every station buys specimens at full value.';
  S.credits += total; S.earned += total; S.cargo = [];
  S.stats.docks++;
  P.hp = HULLHP[S.up.hull]; P.missiles = MIS[S.up.missile].max; P.vel.set(0, 0, 0);
  P.pos.copy(st.dock); P.yaw = P.yawT = Math.PI; P.pitch = P.pitchT = 0;
  Audio.sfx('dock');
  if (document.pointerLockElement) document.exitPointerLock();
  $('dock').classList.remove('hidden');
  $('dockName').textContent = st.name;
  showTab('up');
  renderDock();
  if (S.stats.docks === 1) radio('d1', 'Welcome back. Specimens sell automatically when you dock. Hull Mk II is on the board — that gets you below the reef cliff.');
  save();
}
function undock() {
  if (!dockedAt) return;
  P.docked = false;
  $('dock').classList.add('hidden');
  P.pos.copy(dockedAt.dock).add(new THREE.Vector3(0, 0, 13));
  P.yaw = P.yawT = 0;
  camPos.copy(P.pos).add(new THREE.Vector3(0, 3, -9)); camLook.copy(P.pos).add(new THREE.Vector3(0, 0, 8));
  dockedAt = null;
  Audio.init();
  if (!fallback) requestLock();
  save();
}
$('bUndock').onclick = undock;
$('tUp').onclick = () => showTab('up');
$('tCx').onclick = () => showTab('cx');
function showTab(t) {
  $('tUp').classList.toggle('on', t === 'up'); $('tCx').classList.toggle('on', t === 'cx');
  $('upg').classList.toggle('hidden', t !== 'up'); $('codex').classList.toggle('hidden', t !== 'cx');
}
const TIPS = [
  'Tip: hold Shift to boost. Thrusters upgrades make every trip shorter.',
  'Tip: Pufferlings puff up when the claw gets close — strike fast, or wait for them to deflate.',
  'Tip: the Capture Net catches fast swimmers that dodge the claw — Lumen Wisps hate it.',
  'Tip: torpedoes home in on the hostile inside your lock bracket.',
  'Tip: going below your hull rating crushes the sub fast. Watch the red line on the depth gauge.',
  'Tip: Lurker Morays wait inside cracks in the seabed. Cross crevices with your torpedoes ready.',
  'Tip: every station you discover can buy, repair and upgrade.',
];
function renderDock() {
  $('dockCr').textContent = S.credits.toLocaleString() + ' cr';
  $('sale').innerHTML = lastSale;
  $('dockTip').textContent = pick(TIPS);
  const wantHull = objI < 8 && OBJ[objI].money;
  $('upg').innerHTML = ORDER.map((k) => {
    const u = UPG[k], l = S.up[k], max = u.costs.length - 1, nxt = l < max ? u.costs[l + 1] : null;
    const owned = !(k === 'harpoon' || k === 'net') || l > 0;
    const lvlTxt = owned ? (max ? `Mk ${l + (k === 'harpoon' || k === 'net' ? 0 : 1)}` : '') : 'Not installed';
    return `<div class="up ${k === 'hull' && wantHull ? 'key' : ''}"><h3>${u.name}<span>${lvlTxt}</span></h3>
      <div class="pips">${u.costs.map((_, i) => `<i class="${i <= l ? 'f' : ''}"></i>`).join('')}</div>
      <p>${u.desc(l)}</p>
      ${nxt != null ? `<div class="nx">Next: ${u.desc(l + 1)}</div><button data-k="${k}" ${S.credits < nxt ? 'disabled' : ''}>${owned || l > 0 ? 'Upgrade' : 'Install'} · ${nxt.toLocaleString()} cr</button>` : '<div class="nx" style="color:var(--cy)">Fully upgraded</div>'}
    </div>`;
  }).join('');
  $('codex').innerHTML = SPECIES.map((sp) => {
    const n = S.codex[sp.id];
    return `<div class="cx ${n ? '' : 'no'}"><img alt="" src="${thumbs[sp.id] || ''}"><b>${n ? sp.name : '???'}</b><span>${ZONES[sp.zone - 1].name} · ${sp.value} cr${n ? ' · caught ' + n : ''}</span>${n ? `<p>${sp.desc}</p>` : `<p>${['Small', 'Medium', 'Large'][sp.size - 1]} · ${sp.kind === 'plant' ? 'rooted' : sp.kind === 'crawler' ? 'crawls the floor' : 'swimmer'}</p>`}</div>`;
  }).join('');
  $('tCx').textContent = `Specimen codex · ${Object.keys(S.codex).length}/21`;
}
$('upg').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-k]');
  if (!b) return;
  const k = b.dataset.k, u = UPG[k], l = S.up[k], cost = u.costs[l + 1];
  if (cost == null || S.credits < cost) { Audio.sfx('deny'); return; }
  S.credits -= cost; S.up[k]++;
  Audio.sfx('buy');
  applyUpgrades();
  P.hp = HULLHP[S.up.hull]; P.missiles = MIS[S.up.missile].max;
  if (k === 'hull') {
    const msgs = [null, "Rated to 210 m. Head off the reef cliff — Kelp Relay is somewhere down in the twilight.", "Rated to 360. Below 210 there's no sunlight at all. Trust your lamp, and watch the cracks.", "Mk IV. Rated to 560 — that's the bottom of the Rift. Whatever is singing down there, go and meet it."];
    radio('h' + S.up.hull, msgs[S.up.hull]);
  }
  if (k === 'harpoon' && S.up.harpoon === 1) { setTool('harpoon'); toast('Harpoon installed — press 2', 'big'); }
  if (k === 'net' && S.up.net === 1) toast('Capture Net installed — press 3', 'big');
  renderDock(); updateTools(); save();
});
function applyUpgrades() {
  if (!SUB) return;
  SUB.spot.intensity = LAMP[S.up.lamp][0];
  SUB.spot.distance = LAMP[S.up.lamp][1];
}

// ------------------------------------------------------------------ tools
function toolOk(t) { return t === 'claw' || S.up[t] > 0; }
function setTool(t) {
  if (!toolOk(t)) { toast(`${UPG[t].name} not installed — buy it at a station`, 'red', 2); Audio.sfx('deny'); return; }
  S.tool = t; Audio.sfx('switch'); updateTools();
}
function cycleTool() {
  const order = ['claw', 'harpoon', 'net'].filter(toolOk);
  setTool(order[(order.indexOf(S.tool) + 1) % order.length]);
}
function updateTools() {
  document.querySelectorAll('.tool[data-t]').forEach((el) => {
    const t = el.dataset.t, ok = toolOk(t);
    el.classList.toggle('on', S.tool === t); el.classList.toggle('locked', !ok);
    el.querySelector('span').textContent = !ok ? 'Locked' : t === 'claw' ? `Mk ${S.up.claw + 1}` : `Mk ${S.up[t]}`;
  });
}
const capt = { state: 'ready', pos: new THREE.Vector3(), dir: new THREE.Vector3(), dist: 0, held: [], core: false, type: 'claw', cd: 0, target: null, net: 0 };
let capMeshes, cable, cablePts;
function buildCaptureMeshes() {
  const claw = buildClaw();
  const harp = new THREE.Group();
  const steel = new THREE.MeshStandardMaterial({ color: '#c9d2d6', roughness: 0.2, metalness: 0.95 });
  const s1 = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.8, 8).rotateX(Math.PI / 2), steel); harp.add(s1);
  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.5, 8).rotateX(Math.PI / 2), steel); tip.position.z = 1.1; harp.add(tip);
  for (const s of [-1, 1]) { const b = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.35, 5).rotateX(-Math.PI / 2), steel); b.position.set(s * 0.12, 0, 0.75); b.rotation.y = s * 0.5; harp.add(b); }
  const net = new THREE.Group();
  const netMesh = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(1, 2)), new THREE.LineBasicMaterial({ color: new THREE.Color(1.6, 2.2, 2.0), transparent: true, opacity: 0.85 }));
  net.add(netMesh);
  const pod = new THREE.Mesh(new THREE.SphereGeometry(0.3, 10, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 2.5, 2) })); net.add(pod);
  net.userData.mesh = netMesh; net.userData.pod = pod;
  [claw, harp, net].forEach((m) => { m.visible = false; scene.add(m); });
  capMeshes = { claw, harpoon: harp, net };
  cablePts = new Float32Array(16 * 3);
  const cg = new THREE.BufferGeometry(); cg.setAttribute('position', new THREE.BufferAttribute(cablePts, 3));
  cable = new THREE.Line(cg, new THREE.LineBasicMaterial({ color: '#d8f2f6', transparent: true, opacity: 0.8 }));
  cable.frustumCulled = false; cable.visible = false; scene.add(cable);
}
function toolStats(t) {
  if (t === 'claw') { const c = CLAW[S.up.claw]; return { range: c.range, speed: c.speed, power: c.power, hitR: 1.0 }; }
  if (t === 'harpoon') { const h = HARP[S.up.harpoon]; return { range: h.range, speed: h.speed, power: 3, hitR: 0.7, dmg: h.dmg }; }
  const n = NET[S.up.net]; return { range: n.range, speed: 40, power: 2, hitR: 1.2, r: n.r, cd: n.cd };
}
function noseWorld(out) { return out.copy(P.pos).addScaledVector(fwd, 2.2).addScaledVector(UPV, -0.9); }
function fireCapture() {
  if (capt.state !== 'ready' || capt.cd > 0) return;
  if (!toolOk(S.tool)) S.tool = 'claw';
  if (S.cargo.length >= cap() && !(boss.exposed && !S.won)) { toast('Hold full — dock at a station to sell', 'red', 2); Audio.sfx('deny'); return; }
  const st = toolStats(S.tool);
  capt.type = S.tool; capt.state = 'out'; capt.dist = 0; capt.held = []; capt.core = false; capt.stats = st;
  noseWorld(capt.pos); capt.dir.copy(fwd);
  capt.target = lockTarget && !lockTarget.hostile ? lockTarget : null;
  const m = capMeshes[capt.type]; m.visible = true; m.position.copy(capt.pos);
  if (capt.type === 'net') { m.userData.mesh.scale.setScalar(0.3); m.userData.mesh.visible = false; }
  if (capt.type === 'claw') { SUB.claw.visible = false; setClawOpen(m, 1); }
  cable.visible = capt.type !== 'net';
  Audio.sfx(capt.type === 'claw' ? 'claw' : capt.type === 'harpoon' ? 'harpoon' : 'net');
}
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3();
function captureHits(st) {
  for (const c of creatures.list) {
    if (!c.alive || c.grabbed || !c.g.visible) continue;
    const rr2 = c.sp.radius + st.hitR;
    if (c.aim.distanceToSquared(capt.pos) > rr2 * rr2) continue;
    if (capt.type === 'net') { capt.state = 'deploy'; capt.net = 0; return; }
    const size = creatures.sizeOf(c);
    if (size <= st.power) {
      c.grabbed = true; capt.held.push(c); capt.state = 'back'; Audio.sfx('grab');
      burst(capt.pos, 10, [1.5, 2, 2], 1);
    } else {
      capt.state = 'back'; Audio.sfx('clank');
      toast(size === 3 ? `${c.sp.name} is too big — needs the Harpoon` : c.sp.puffs ? 'It puffed up! Wait for it to deflate' : `${c.sp.name} is too strong — needs Claw Mk II or the Harpoon`, 'red', 2.5);
    }
    return;
  }
  if (boss.exposed && !S.won && capt.pos.distanceTo(boss.coreWorld) < 3.2) { capt.core = true; capt.state = 'back'; Audio.sfx('grab'); boss.core.visible = false; return; }
  if (capt.type !== 'net') {
    for (const w of boss.wards) if (w.alive && w.pos.distanceTo(capt.pos) < 4) {
      if (capt.type === 'harpoon') boss.hitWard(w, st.dmg, game);
      Audio.sfx('clank'); capt.state = 'back'; return;
    }
    for (const s of serpents) if (s.alive && s.hitTest(capt.pos, 0.4)) {
      if (capt.type === 'harpoon') { if (s.hit(st.dmg, capt.pos)) onKill(s); burst(capt.pos, 14, [2.5, 0.4, 0.3], 1.2); }
      else s.hit(0.5, capt.pos);
      Audio.sfx('clank'); capt.state = 'back'; return;
    }
  }
  if (solidAt(capt.pos.x, capt.pos.y, capt.pos.z)) {
    if (capt.type === 'net') { capt.state = 'deploy'; capt.net = 0; } else { capt.state = 'back'; sfxAt('clank', capt.pos, 0.6); bubbles(capt.pos, 8); }
  }
}
function updateCapture(dt) {
  capt.cd -= dt;
  if (capt.state === 'ready') return;
  const m = capMeshes[capt.type], st = capt.stats;
  const nose = noseWorld(_a);
  if (capt.state === 'out') {
    if (capt.target && capt.target.alive && !capt.target.grabbed) {
      _b.subVectors(capt.target.aim || capt.target.pos, capt.pos).normalize();
      capt.dir.lerp(_b, 1 - Math.exp(-(capt.type === 'harpoon' ? 2.5 : 3.5) * dt)).normalize();
    }
    const step = st.speed * dt;
    const nSub = Math.max(1, Math.ceil(step / 0.7));
    for (let k = 0; k < nSub && capt.state === 'out'; k++) {
      capt.pos.addScaledVector(capt.dir, step / nSub); capt.dist += step / nSub;
      captureHits(st);
    }
    creatures.threat(capt.pos, 7);
    if (capt.state === 'out' && capt.dist >= st.range) capt.state = capt.type === 'net' ? 'deploy' : 'back';
    if (capt.state === 'deploy') { m.userData.mesh.visible = true; Audio.sfx('net'); }
  } else if (capt.state === 'deploy') {
    capt.net += dt / 0.35;
    const r = st.r * Math.min(1, capt.net);
    m.userData.mesh.scale.setScalar(r);
    m.userData.mesh.rotation.y += dt * 2;
    if (capt.net >= 1) {
      const free = cap() - S.cargo.length;
      for (const c of creatures.list) {
        if (capt.held.length >= free) break;
        if (!c.alive || c.grabbed || !c.g.visible) continue;
        if (c.aim.distanceTo(capt.pos) < r + c.sp.radius && creatures.sizeOf(c) <= 2) { c.grabbed = true; capt.held.push(c); }
      }
      if (capt.held.length) Audio.sfx('grab'); else toast('Net came up empty', '', 1.5);
      capt.state = 'back';
    }
  } else if (capt.state === 'back') {
    _b.subVectors(nose, capt.pos);
    const d = _b.length();
    const spd = (capt.type === 'net' ? 30 : st.speed * 1.1) + 10;
    if (d < spd * dt + 0.6) {
      capt.held.forEach((c) => { addCargo(c); creatures.kill(c); });
      if (capt.core) winGame();
      capt.held = []; capt.state = 'ready'; capt.cd = capt.type === 'net' ? st.cd : 0.35;
      m.visible = false; cable.visible = false;
      if (capt.type === 'claw') SUB.claw.visible = true;
      if (capt.type === 'net') { m.userData.mesh.scale.setScalar(0.3); }
      return;
    }
    capt.pos.addScaledVector(_b, (spd * dt) / d);
    if (capt.type === 'net') { const s = Math.max(0.6, m.userData.mesh.scale.x - dt * 12); m.userData.mesh.scale.setScalar(s); }
    capt.held.forEach((c, i) => { c.pos.copy(capt.pos).add(_c.set(Math.sin(i * 2.4) * 0.6, -0.4 - (i % 3) * 0.3, Math.cos(i * 2.4) * 0.6)); c.g.position.copy(c.pos); });
    if (capt.core) boss.core.visible = false;
  }
  // visuals
  m.position.copy(capt.pos);
  if (capt.type !== 'net') { _b.copy(capt.pos).add(capt.state === 'back' ? _c.subVectors(capt.pos, nose) : capt.dir); m.lookAt(_b); }
  if (capt.type === 'claw') setClawOpen(m, capt.state === 'out' ? 1 : capt.held.length ? 0.05 : 0.4);
  if (capt.core) { if (!coreMesh.visible) coreMesh.visible = true; coreMesh.position.copy(capt.pos).addScaledVector(UPV, -0.6); coreMesh.rotation.y += dt * 4; }
  if (cable.visible) {
    const L = nose.distanceTo(capt.pos);
    for (let i = 0; i < 16; i++) {
      const k = i / 15;
      _c.lerpVectors(nose, capt.pos, k);
      _c.y -= Math.sin(k * Math.PI) * L * 0.04;
      cablePts[i * 3] = _c.x; cablePts[i * 3 + 1] = _c.y; cablePts[i * 3 + 2] = _c.z;
    }
    cable.geometry.attributes.position.needsUpdate = true;
  }
}
let coreMesh;

// ------------------------------------------------------------------ torpedoes + explosions
const missiles = [];
let misGeo, misMat;
function fireMissile() {
  if (P.missiles < 1) { Audio.sfx('deny'); toast('Torpedo tubes reloading…', 'red', 1.2); return; }
  P.missiles -= 1;
  let m = missiles.find((x) => !x.alive);
  if (!m) {
    const g = new THREE.Group();
    g.add(new THREE.Mesh(misGeo, misMat));
    const glow = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 1.6, 0.5) })); glow.position.z = -0.5; g.add(glow);
    scene.add(g);
    m = { g, pos: new THREE.Vector3(), dir: new THREE.Vector3(), speed: 0 };
    missiles.push(m);
  }
  m.alive = true; m.g.visible = true; m.life = 3.2; m.side = (m.side || 1) * -1;
  m.pos.copy(P.pos).addScaledVector(right, 0.5 * m.side).addScaledVector(UPV, 0.75).addScaledVector(fwd, 0.6);
  m.dir.copy(fwd); m.speed = 18 + P.vel.dot(fwd);
  m.target = lockTarget && lockTarget.hostile ? lockTarget : null;
  Audio.sfx('missile', 0.8);
  bubbles(m.pos, 10);
}
function hostiles() { return [...serpents.filter((s) => s.alive), ...boss.targets()]; }
function updateMissiles(dt) {
  const hom = MIS[S.up.missile].hom;
  for (const m of missiles) {
    if (!m.alive) continue;
    m.life -= dt;
    m.speed = Math.min(62, m.speed + 60 * dt);
    let tg = m.target;
    if (tg && (tg.alive === false)) tg = m.target = null;
    if (!tg && m.life < 3.0) {
      let best = 0.9;
      for (const h of hostiles()) { _b.subVectors(h.pos, m.pos); const d = _b.length(); if (d > 60) continue; const dt2 = _b.normalize().dot(m.dir); if (dt2 > best) { best = dt2; tg = m.target = h; } }
    }
    if (tg) { _b.subVectors(tg.pos, m.pos).normalize(); m.dir.lerp(_b, 1 - Math.exp(-hom * dt)).normalize(); }
    m.pos.addScaledVector(m.dir, m.speed * dt);
    m.g.position.copy(m.pos); m.g.lookAt(_c.copy(m.pos).add(m.dir));
    FX.emit(m.pos.x - m.dir.x, m.pos.y - m.dir.y, m.pos.z - m.dir.z, rr(-0.5, 0.5), rr(-0.5, 0.5), rr(-0.5, 0.5), 0.9, 0.7, 0.8, 0.95, 1.0, 1, 0.8, 1.5, 2);
    FX.emit(m.pos.x - m.dir.x * 0.6, m.pos.y - m.dir.y * 0.6, m.pos.z - m.dir.z * 0.6, 0, 0, 0, 0.15, 1.6, 2.4, 1.2, 0.4, 0);
    let boom = m.life <= 0 || solidAt(m.pos.x, m.pos.y, m.pos.z);
    if (!boom) for (const s of serpents) if (s.alive && s.hitTest(m.pos, 0.8)) { boom = true; break; }
    if (!boom) for (const w of boss.wards) if (w.alive && w.pos.distanceTo(m.pos) < 4.5) { boom = true; break; }
    if (!boom) for (const w of boss.wisps) if (w.alive && w.pos.distanceTo(m.pos) < 1.8) { boom = true; break; }
    if (!boom && boss.wards.some((w) => w.alive) && m.pos.distanceTo(boss.center) < 13.2) { boom = true; boss.shieldHit(); }
    if (!boom) for (const c of creatures.list) if (c.alive && !c.grabbed && c.g.visible && c.pos.distanceToSquared(m.pos) < c.sp.radius * c.sp.radius) { boom = true; break; }
    if (boom) { m.alive = false; m.g.visible = false; explode(m.pos, MIS[S.up.missile].dmg, true); }
  }
  const re = MIS[S.up.missile];
  if (P.missiles < re.max) { P.misT += dt; if (P.misT > re.re) { P.misT = 0; P.missiles++; } } else P.misT = 0;
}
const flashes = [];
function explode(pos, dmg, big) {
  const n = big ? 50 : 20;
  for (let i = 0; i < n; i++) {
    const v = _a.set(rr(-1, 1), rr(-1, 1), rr(-1, 1)).normalize().multiplyScalar(rr(4, big ? 16 : 8));
    FX.emit(pos.x, pos.y, pos.z, v.x, v.y, v.z, rr(0.3, 0.8), rr(1.5, 3.5), 3, rr(1.2, 2), 0.5, 0, 2, 0, 3);
  }
  bubbles(pos, big ? 60 : 20, big ? 10 : 5);
  const f = flashes.find((x) => x.t <= 0) || flashes[0];
  f.t = 0.35; f.l.position.copy(pos); f.max = big ? 900 : 300;
  sfxAt(big ? 'boom' : 'smallboom', pos);
  const dP = pos.distanceTo(P.pos);
  shake = Math.max(shake, clamp(1.2 - dP / 40, 0, 1) * (big ? 1 : 0.4));
  if (!dmg) return;
  for (const s of serpents) if (s.alive && s.hitTest(pos, 3.5)) { if (s.hit(dmg, pos)) onKill(s); }
  for (const w of boss.wards) if (w.alive && w.pos.distanceTo(pos) < 6.5) boss.hitWard(w, dmg, game);
  for (const w of boss.wisps) if (w.alive && w.pos.distanceTo(pos) < 5) boss.killWisp(w, game);
  let lost = 0;
  for (const c of creatures.list) if (c.alive && !c.grabbed && c.g.visible && c.pos.distanceTo(pos) < 3 + c.sp.radius) { creatures.kill(c); lost++; }
  if (lost) toast(`${lost} specimen${lost > 1 ? 's' : ''} lost in the blast`, 'red', 1.8);
  if (dP < 4.5) hurt(4, pos, 'your own torpedo', 6);
}
function onKill(s) {
  S.stats.kills++;
  const b = s.T.bounty;
  S.credits += b; S.earned += b;
  toast(`${s.name} destroyed · +${b} cr bounty`, 'gold', 2.5);
  bubbles(s.segs[0], 40, 6);
}
function bubbles(p, n, spread = 2) {
  for (let i = 0; i < n; i++) FX.emit(p.x + rr(-1, 1), p.y + rr(-1, 1), p.z + rr(-1, 1), rr(-spread, spread), rr(0, spread), rr(-spread, spread), rr(1.5, 3.5), rr(0.4, 1.2), 0.75, 0.95, 1, 1, 0, 3, 1.2, 0.9);
}
function burst(p, n, col, sp) {
  for (let i = 0; i < n; i++) FX.emit(p.x, p.y, p.z, rr(-3, 3) * sp, rr(-3, 3) * sp, rr(-3, 3) * sp, rr(0.3, 0.6), rr(1, 2), col[0], col[1], col[2], 0, 0, 0, 3);
}

// ------------------------------------------------------------------ damage, death, win
function hurt(dmg, from, src, knock = 10) {
  if (P.dead || P.docked || P.inv > 0) return;
  P.hp -= dmg; P.inv = 0.4;
  if (from) { _a.subVectors(P.pos, from).normalize(); P.vel.addScaledVector(_a, knock); }
  shake = Math.max(shake, 0.8); hurtK = 1;
  Audio.sfx('hurt');
  if (P.hp <= 0) die(src);
}
function die(src) {
  P.dead = true; P.hp = 0; S.stats.deaths++;
  SUB.g.visible = false;
  explode(P.pos, 0, true); bubbles(P.pos, 120, 8);
  if (capt.state !== 'ready') { capt.held.forEach((c) => (c.grabbed = false)); capt.held = []; capt.state = 'ready'; Object.values(capMeshes).forEach((m) => (m.visible = false)); cable.visible = false; SUB.claw.visible = true; }
  setTimeout(() => {
    if (document.pointerLockElement) document.exitPointerLock();
    const st = W.stations[S.last];
    $('deadMsg').textContent = `Lost to ${src}. Your cargo is gone, but ${st.name} has a replacement sub ready.`;
    $('dead').classList.remove('hidden');
  }, 2200);
  radio(null, "We lost your signal… launching a replacement. The cargo's gone, but you're not.");
}
$('bRespawn').onclick = () => {
  $('dead').classList.add('hidden');
  const st = W.stations[S.last];
  S.cargo = [];
  P.dead = false; P.hp = HULLHP[S.up.hull]; P.missiles = MIS[S.up.missile].max; P.crush = 0;
  P.pos.copy(st.dock).add(new THREE.Vector3(0, 0, 13)); P.vel.set(0, 0, 0); P.yaw = P.yawT = 0; P.pitch = P.pitchT = 0;
  camPos.copy(P.pos).add(new THREE.Vector3(0, 3, -9));
  SUB.g.visible = true;
  Audio.init();
  if (!fallback) requestLock();
  save();
};
function winGame() {
  S.won = true;
  boss.done = true;
  coreMesh.visible = false;
  Audio.sfx('win');
  banner('THE SONG ENDS', 'HEART OF THE DEEP RECOVERED');
  boss.wisps.forEach((w) => w.alive && boss.killWisp(w, game));
  for (let i = 0; i < 200; i++) FX.emit(boss.center.x, boss.center.y, boss.center.z, rr(-20, 20), rr(-20, 20), rr(-20, 20), rr(1, 3), rr(2, 5), 3, 2.6, 1.8, 0, 1, 0, 0.8);
  S.credits += 5000; S.earned += 5000;
  save();
  setTimeout(() => {
    endShown = true; paused = true;
    if (document.pointerLockElement) document.exitPointerLock();
    const m = Math.floor(S.stats.time / 60), s = Math.floor(S.stats.time % 60);
    $('endStats').innerHTML = [['Dive time', `${m}:${String(s).padStart(2, '0')}`], ['Species', `${Object.keys(S.codex).length}/21`], ['Earned', `${S.earned.toLocaleString()} cr`], ['Hostiles', S.stats.kills]]
      .map(([a, b]) => `<div><b>${b}</b>${a}</div>`).join('');
    $('endScreen').classList.remove('hidden');
  }, 4200);
}
$('bFree').onclick = () => { $('endScreen').classList.add('hidden'); paused = false; endShown = false; if (!fallback) requestLock(); toast('+5,000 cr research grant — finish the codex!', 'gold', 4); };
$('bNew').onclick = () => { try { localStorage.removeItem(SAVE_KEY); } catch (e) {} location.reload(); };

const game = {
  onAggro(s) {
    sfxAt('hiss', s.segs[0], 0.7);
    if (s.T.zone === 1) radio('snake', "Banded sea snake, closing in! Left-click fires torpedoes — they'll home on anything in your lock bracket.");
    if (s.T.id === 'ribbon') radio('eel', "Ribbon eel! They lunge when they're close — back off and torpedo them.");
    if (s.T.lurker) radio('lurk', 'Moray! They hide in the cracks and wait. Nasty bite.');
    if (s.T.id === 'wyrm') radio('wyrm', "That's… not in any of our books. Big signature. Keep your distance and keep firing.");
  },
  sfx(n, p) { sfxAt(n, p); },
  hurtPlayer: (d, from, src, k) => hurt(d, from, src, k),
  explode: (p, power, big) => explode(p, 0, big),
  toast,
  onBossWake() { radio('boss', "IT'S ALIVE. Those crystal pylons are feeding it a shield — knock them out with torpedoes!"); banner('HEART OF THE DEEP', 'THE SOURCE OF THE SONG'); if (Audio.ready) Audio.song(2); },
  onBossExposed() { radio('exposed', "Shield's down! The core is right there in its eye — grab it with your claw!"); toast('The Heart is exposed — fire your claw at the core!', 'big', 4); },
};

// ------------------------------------------------------------------ save / load
const SAVE_KEY = 'deeplight-save-v1';
function saveData() { return { ...S, mode, pos: P.docked && dockedAt ? dockedAt.dock.toArray() : P.pos.toArray(), yaw: P.yaw, hp: P.hp, missiles: P.missiles, obj: objI }; }
function save() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(saveData())); } catch (e) {} }
function loadData() { try { const s = localStorage.getItem(SAVE_KEY); return s ? JSON.parse(s) : null; } catch (e) { return null; } }
function applySave(d) {
  if (!d || !d.up) return false;
  S = Object.assign(fresh(), d);
  S.up = Object.assign(fresh().up, d.up);
  S.stats = Object.assign(fresh().stats, d.stats);
  if (d.pos) P.pos.fromArray(d.pos);
  P.yaw = P.yawT = d.yaw || 0;
  P.hp = d.hp > 0 ? Math.min(d.hp, HULLHP[S.up.hull]) : HULLHP[S.up.hull];
  P.missiles = d.missiles ?? MIS[S.up.missile].max;
  objI = 0;
  return true;
}

// ------------------------------------------------------------------ codex thumbnails
async function makeThumbs() {
  let r;
  try { r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }); } catch (e) { return; }
  r.setSize(150, 150); r.setPixelRatio(1);
  r.toneMapping = THREE.ACESFilmicToneMapping;
  const sc = new THREE.Scene();
  sc.add(new THREE.HemisphereLight(0xd8fbff, 0x1a3040, 2.4));
  const dl = new THREE.DirectionalLight(0xffffff, 2.8); dl.position.set(3, 4, 5); sc.add(dl);
  const cam = new THREE.PerspectiveCamera(32, 1, 0.05, 200);
  const box = new THREE.Box3(), ctr = new THREE.Vector3(), size = new THREE.Vector3();
  for (const sp of SPECIES) {
    const b = sp.build();
    b.anim({ phase: 0, speed: 1, puffK: 0, jet: 0 }, 0.3, null);
    sc.add(b.g);
    b.g.rotation.y = sp.kind === 'plant' || sp.kind === 'crawler' ? 0.6 : -1.1;
    b.g.updateMatrixWorld(true);
    box.setFromObject(b.g); box.getCenter(ctr); box.getSize(size);
    const m = Math.max(size.x, size.y, size.z);
    cam.position.copy(ctr).add(new THREE.Vector3(0.5, 0.45, 1).normalize().multiplyScalar(m * 1.9 + 0.3));
    cam.lookAt(ctr);
    r.render(sc, cam);
    thumbs[sp.id] = r.domElement.toDataURL('image/png');
    sc.remove(b.g);
    await tick();
  }
  r.dispose(); r.forceContextLoss && r.forceContextLoss();
}

// ------------------------------------------------------------------ boot
async function init() {
  bootMsg(10, 'Sculpting the canyon…'); await tick();
  W = buildWorld(scene);
  bootMsg(45, 'Seeding the reef…'); await tick();
  FX = new Particles(scene, 5000);
  creatures = new Creatures(scene, W.vents);
  bootMsg(65, 'Waking the eels…'); await tick();
  for (const T of SERPENT_TYPES) for (let i = 0; i < T.count; i++) serpents.push(new Serpent(scene, T));
  boss = new Boss(scene, FX);
  SUB = buildSub(); scene.add(SUB.g);
  misGeo = new THREE.CylinderGeometry(0.12, 0.12, 0.9, 8).rotateX(Math.PI / 2);
  misMat = new THREE.MeshStandardMaterial({ color: '#d84a2a', roughness: 0.3, metalness: 0.6 });
  buildCaptureMeshes();
  coreMesh = new THREE.Mesh(new THREE.OctahedronGeometry(1.1, 0), new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 2.8, 1.6) }));
  coreMesh.visible = false; scene.add(coreMesh);
  for (let i = 0; i < 3; i++) { const l = new THREE.PointLight(0xffb070, 0, 40, 1.6); scene.add(l); flashes.push({ l, t: 0, max: 0 }); }
  bootMsg(80, 'Calibrating sonar…'); await tick();
  await makeThumbs();
  bootMsg(92, 'Compiling shaders…'); await tick();
  const st = W.stations[0];
  P.pos.copy(st.dock).add(new THREE.Vector3(0, 0, 6));
  P.hp = HULLHP[0];
  resize();
  renderer.compile(scene, camera);
  bootMsg(100, 'Ready.');
  const hot = window.claude && window.claude.hot;
  if (hot && hot.snapshot) hot.snapshot(() => saveData());
  const startWith = (hd) => {
    const saved = hd && hd.up ? hd : loadData();
    if (saved && saved.up) $('bCont').classList.remove('hidden');
    $('boot').style.opacity = 0;
    setTimeout(() => $('boot').remove(), 1000);
    $('title').classList.remove('hidden');
    mode = 'title';
    $('bPlay').onclick = () => { if (saved && saved.up && !confirmNew) { confirmNew = true; $('bPlay').textContent = 'Click again to start over'; return; } try { localStorage.removeItem(SAVE_KEY); } catch (e) {} start(null); };
    $('bCont').onclick = () => start(saved);
    if (hd && hd.up && hd.mode === 'play') start(hd);
  };
  let confirmNew = false;
  if (hot && hot.ready) hot.ready((d) => startWith(d && d.up ? d : null)); else startWith(null);
  requestAnimationFrame(frame);
  if (location.search.includes('debug')) window.__dl = { snap: () => { camPos.copy(P.pos).add(new THREE.Vector3(0, 3, -9).applyAxisAngle(UPV, P.yaw)); camLook.copy(P.pos); }, composer, bloom, finalPass, FX, SUB, meander, H, BOSS, P, get S() { return S; }, W, boss, creatures, serpents, camera, start, dock, setTool, fireCapture, fireMissile, renderDock, scene, renderer };
}
function start(saved) {
  Audio.init();
  if (saved) applySave(saved);
  else {
    S = fresh();
    const st = W.stations[0];
    P.pos.copy(st.dock).add(new THREE.Vector3(0, 0, 13)); P.yaw = P.yawT = 0; P.hp = HULLHP[0]; P.missiles = MIS[0].max;
  }
  P.vel.set(0, 0, 0); P.pitch = P.pitchT = 0;
  applyUpgrades(); updateTools();
  for (let i = 0; i < OBJ.length && OBJ[objI].done(); i++) objI++;
  $('title').classList.add('hidden');
  $('hud').classList.remove('hidden');
  if (!$('gauge').querySelector('.zl')) [[0, 'Reef'], [90, 'Kelp'], [210, 'Caverns'], [360, 'Rift']].forEach(([d, n]) => { const el = document.createElement('div'); el.className = 'zl'; el.textContent = n; el.style.top = (d / 560) * 100 + '%'; $('gauge').appendChild(el); });
  mode = 'play';
  camPos.copy(P.pos).add(new THREE.Vector3(0, 3, -9).applyAxisAngle(UPV, P.yaw)); camLook.copy(P.pos).addScaledVector(new THREE.Vector3(Math.sin(P.yaw), 0, Math.cos(P.yaw)), 8);
  requestLock();
  if (!saved) {
    radio('s1', 'Morning, pilot. Something at the bottom of the Hadal Rift has been singing on our hydrophones for nine days.');
    radio('s2', "Nobody's been below 90 meters in this canyon. Catch specimens, sell them here, and we'll build you a hull that can go deeper.");
    radio('s3', 'Aim with the mouse, right-click to fire the claw. Reef Darters are an easy first catch.');
  } else radio(null, 'Welcome back, pilot. Picking up where you left off.');
}

// ------------------------------------------------------------------ per-frame
let lockTarget = null, hudT = 0, sonarT = 0, pingT = 2, creakT = 0, alarmT = 0, fpsAcc = 0, fpsN = 0, qualityChecked = false;
const sonarCtx = $('sonar').getContext('2d');
const _v = new THREE.Vector3(), _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler();

function stepPlayer(dt) {
  if (P.docked || P.dead) return;
  // steering fallback (no pointer lock)
  if (fallback && !paused) {
    const nx = (mouseX / innerWidth - 0.5) * 2, ny = (mouseY / innerHeight - 0.5) * 2;
    const dz = (v) => (Math.abs(v) < 0.12 ? 0 : (v - Math.sign(v) * 0.12) / 0.88);
    P.yawT -= dz(nx) * 1.9 * dt;
    P.pitchT = clamp(P.pitchT - dz(ny) * 1.4 * dt, -1.25, 1.25);
  }
  if (keys.ArrowLeft) P.yawT += 1.6 * dt;
  if (keys.ArrowRight) P.yawT -= 1.6 * dt;
  if (keys.ArrowUp) P.pitchT = clamp(P.pitchT + 1.2 * dt, -1.25, 1.25);
  if (keys.ArrowDown) P.pitchT = clamp(P.pitchT - 1.2 * dt, -1.25, 1.25);
  const pyaw = P.yaw;
  P.yaw = damp(P.yaw, P.yawT, 7, dt);
  P.pitch = damp(P.pitch, P.pitchT, 7, dt);
  const yawRate = (P.yaw - pyaw) / Math.max(dt, 1e-4);
  fwd.set(Math.sin(P.yaw) * Math.cos(P.pitch), Math.sin(P.pitch), Math.cos(P.yaw) * Math.cos(P.pitch));
  right.set(-Math.cos(P.yaw), 0, Math.sin(P.yaw));
  const inF = (keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0);
  const inR = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0);
  const inU = (keys.Space ? 1 : 0) - (keys.KeyC || keys.ControlLeft ? 1 : 0);
  const boosting = (keys.ShiftLeft || keys.ShiftRight) && inF > 0;
  if (boosting && P.boost <= 0) { Audio.sfx('boost', 0.5); }
  P.boost = boosting ? 1 : 0;
  const thrust = 24 * ENGINE[S.up.engine] * (boosting ? 1.7 : 1);
  _v.set(0, 0, 0).addScaledVector(fwd, inF).addScaledVector(right, inR * 0.75).addScaledVector(UPV, inU * 0.8);
  P.vel.addScaledVector(_v, thrust * dt);
  P.vel.multiplyScalar(Math.exp(-1.5 * dt));
  P.vel.y += Math.sin(time * 0.9) * 0.08 * dt;
  P.pos.addScaledVector(P.vel, dt);
  const speedBefore = P.vel.length();
  const hit = collide(P.pos, 1.35, P.vel, 0.35);
  if (hit && speedBefore > 10) { hurt((speedBefore - 10) * 1.8, null, 'a collision', 0); sfxAt('clank', P.pos, 0.8); bubbles(P.pos, 12, 3); }
  P.pos.x = clamp(P.pos.x, -295, 295); P.pos.z = clamp(P.pos.z, -170, 985);
  P.roll = damp(P.roll, clamp(-yawRate * 0.28 - inR * 0.22, -0.7, 0.7), 4, dt);
  SUB.g.position.copy(P.pos);
  SUB.g.rotation.set(-P.pitch, P.yaw, P.roll, 'YXZ');
  const throttle = Math.min(1, Math.abs(inF) + Math.abs(inR) * 0.5 + Math.abs(inU) * 0.5);
  SUB.prop.rotation.z += dt * (4 + throttle * 30 * (boosting ? 1.6 : 1));
  SUB.glows.forEach((g) => g.scale.setScalar(0.8 + throttle * 0.6));
  if (throttle > 0 && R() < throttle * (boosting ? 1 : 0.55)) {
    _p.set(0, 0, -2.7).applyQuaternion(SUB.g.quaternion).add(P.pos);
    FX.emit(_p.x + rr(-0.3, 0.3), _p.y + rr(-0.3, 0.3), _p.z + rr(-0.3, 0.3), -fwd.x * 4 + rr(-1, 1), -fwd.y * 4 + rr(-1, 1), -fwd.z * 4 + rr(-1, 1), rr(1.5, 3), rr(0.3, 0.8), 0.8, 0.95, 1, 1, 0.1, 2.5, 1.5, 0.8);
  }
  // pressure
  const depth = -P.pos.y, rated = RATED[S.up.hull];
  if (depth > rated) {
    P.crush += dt;
    if (P.crush > 0.6) { P.hp -= (4 + (depth - rated) * 0.45) * dt; hurtK = Math.max(hurtK, 0.35); if (P.hp <= 0) die('crushing pressure'); }
    creakT -= dt; if (creakT <= 0) { Audio.sfx('creak'); creakT = rr(1.2, 2.5); shake = Math.max(shake, 0.25); }
    alarmT -= dt; if (alarmT <= 0) { Audio.sfx('alarm', 0.6); alarmT = 1.2; }
    radio('crush', `Hull's groaning! You're below rated depth — get above ${rated} meters NOW.`);
  } else P.crush = 0;
  if (depth > S.stats.maxDepth) S.stats.maxDepth = depth;
  // zones
  const zi = zoneAtDepth(depth) - 1;
  if (!S.seenZone[zi] && depth > [0, 95, 215, 365][zi]) {
    S.seenZone[zi] = true;
    banner(ZONES[zi].name.toUpperCase(), ['0 – 90 M', '90 – 210 M', '210 – 360 M', '360 – 560 M'][zi]);
    if (zi === 1) radio('z2', "That's the Kelp Twilight. Sunlight's fading fast. Bigger fish, better prices — and the eels start here.");
    if (zi === 2) radio('z3', 'Midnight Caverns. No sun from here on. Those glowing things in the dark are worth a fortune.');
    if (zi === 3) radio('z4', "You're in the Rift. Readings are… strange. That isn't geology. And the song is louder.");
  }
  if (zi === 0 && !S.seenZone[0]) S.seenZone[0] = true;
  // stations
  nearStation = null;
  W.stations.forEach((st, i) => {
    const d = st.pos.distanceTo(P.pos);
    if (!S.found[i] && d < 48) { S.found[i] = true; toast(`Discovered ${st.name}`, 'big', 3.5); radio('f' + i, i === 3 ? 'Rift Relay is online. Whatever is singing is close. Top up your torpedo upgrades here before you go on.' : `${st.name} is online. Dock there any time to sell and upgrade.`); Audio.sfx('dock'); save(); }
    if (st.dock.distanceTo(P.pos) < 10) nearStation = st;
  });
  // lamp
  const dark = ss(30, 160, depth);
  SUB.beamMat.uniforms.uK.value = dark;
  SUB.spot.intensity = LAMP[S.up.lamp][0] * (0.3 + 0.7 * dark);
  U.lamp.value = dark;
  if (P.inv > 0) P.inv -= dt;
  P.throttle = throttle;
}

function updateCamera(dt) {
  if (P.docked && dockedAt) {
    const a = time * 0.12;
    _v.copy(dockedAt.pos).add(_p.set(Math.sin(a) * 26, 4 + Math.sin(time * 0.2) * 2, Math.cos(a) * 26 + 6));
    camPos.lerp(_v, 1 - Math.exp(-1.5 * dt));
    camLook.lerp(_p.copy(dockedAt.dock).add(_c.set(0, 0, -3)), 1 - Math.exp(-2 * dt));
    SUB.g.position.copy(dockedAt.dock); SUB.g.rotation.set(0, Math.PI, 0);
  } else {
    _e.set(-P.pitch * 0.75, P.yaw, 0, 'YXZ'); _q.setFromEuler(_e);
    _v.set(0, 2.3 + camDist * 0.08, -camDist).applyQuaternion(_q).add(P.pos);
    if (P.dead) _v.copy(P.pos).add(_p.set(Math.sin(time * 0.3) * 14, 6, Math.cos(time * 0.3) * 14));
    camPos.lerp(_v, 1 - Math.exp(-7 * dt));
    const ch = H(camPos.x, camPos.z) + 1.2;
    if (camPos.y < ch) camPos.y = ch;
    collide(camPos, 0.6, null);
    _p.copy(P.pos).addScaledVector(fwd, 8).addScaledVector(UPV, 0.6);
    camLook.lerp(_p, 1 - Math.exp(-12 * dt));
  }
  camera.position.copy(camPos);
  if (shake > 0) { camera.position.x += rr(-1, 1) * shake * 0.35; camera.position.y += rr(-1, 1) * shake * 0.35; shake = Math.max(0, shake - dt * 1.8); }
  camera.lookAt(camLook);
}

function project(p, out) {
  _v.copy(p).project(camera);
  out.x = (_v.x * 0.5 + 0.5) * innerWidth; out.y = (-_v.y * 0.5 + 0.5) * innerHeight; out.z = _v.z;
  return out;
}
const scr = { x: 0, y: 0, z: 0 };
function findLock() {
  if (P.docked || P.dead) return null;
  let best = null, bs = 0;
  const st = toolStats(toolOk(S.tool) ? S.tool : 'claw');
  for (const h of hostiles()) {
    _v.subVectors(h.pos, P.pos); const d = _v.length(); if (d > 75) continue;
    const dot = _v.normalize().dot(fwd); if (dot < 0.955) continue;
    const s = dot * 2 - d / 150 + 0.02; if (s > bs) { bs = s; best = h; }
  }
  if (boss.exposed && !S.won) { _v.subVectors(boss.coreWorld, P.pos); const d = _v.length(); if (d < st.range * 1.2 && _v.normalize().dot(fwd) > 0.96) return { pos: boss.coreWorld, alive: true, name: "Heart's core", core: true }; }
  for (const c of creatures.list) {
    if (!c.alive || c.grabbed || !c.g.visible) continue;
    _v.subVectors(c.aim, P.pos); const d = _v.length(); if (d > st.range * 1.15) continue;
    const dot = _v.normalize().dot(fwd); if (dot < 0.975) continue;
    const s = dot * 2 - d / 150; if (s > bs) { bs = s; best = c; }
  }
  return best;
}
function updateHUD(dt, objTarget) {
  hudT -= dt;
  const depth = Math.max(0, -P.pos.y), rated = RATED[S.up.hull];
  if (hudT <= 0) {
    hudT = 0.08;
    $('depthVal').innerHTML = `${Math.round(depth)}<small> m</small>`;
    $('zoneName').textContent = ZONES[zoneAtDepth(depth) - 1].name.toUpperCase();
    const over = depth > rated;
    $('rated').textContent = over ? `HULL PRESSURE CRITICAL — rated ${rated} m` : `Hull rated to ${rated} m`;
    $('rated').classList.toggle('warn', over);
    const mx = HULLHP[S.up.hull];
    $('hpTxt').textContent = Math.max(0, Math.round(P.hp)) + ' / ' + mx;
    $('hpBar').firstElementChild.style.width = clamp(P.hp / mx, 0, 1) * 100 + '%';
    $('hpBar').classList.toggle('low', P.hp / mx < 0.35);
    $('credits').innerHTML = `${S.credits.toLocaleString()} <small>cr</small>`;
    $('cargoTxt').textContent = `${S.cargo.length} / ${cap()}`;
    $('codexTxt').textContent = `${Object.keys(S.codex).length} / 21`;
    const mm = MIS[S.up.missile].max;
    $('torps').innerHTML = Array.from({ length: mm }, (_, i) => `<i class="${i < P.missiles ? '' : 'e'}"></i>`).join('');
    const gh = $('gauge').clientHeight;
    $('gMe').style.top = clamp(depth / 560, 0, 1) * gh - 2 + 'px';
    $('gLim').style.top = clamp(rated / 560, 0, 1) * gh + 'px';
    if (nearStation && !P.docked && !P.dead) { $('prompt').classList.remove('hidden'); $('prompt').innerHTML = `<kbd>E</kbd>Dock at ${nearStation.name}`; }
    else $('prompt').classList.add('hidden');
  }
  // crosshair
  project(_a.copy(P.pos).addScaledVector(fwd, 30), scr);
  const cr = $('cross'); cr.style.left = scr.x + 'px'; cr.style.top = scr.y + 'px';
  cr.style.display = P.docked || P.dead ? 'none' : '';
  // lock bracket
  lockTarget = findLock();
  const lk = $('lock');
  if (lockTarget && project(lockTarget.aim || lockTarget.pos, scr).z < 1) {
    lk.classList.remove('hidden');
    lk.style.left = scr.x + 'px'; lk.style.top = scr.y + 'px';
    const d = (lockTarget.aim || lockTarget.pos).distanceTo(P.pos);
    const sz = clamp(1600 / d, 34, 110); lk.style.width = lk.style.height = sz + 'px'; lk.style.margin = `${-sz / 2}px 0 0 ${-sz / 2}px`;
    let label, bad = false;
    if (lockTarget.hostile) { label = `${lockTarget.name} · ${Math.round(d)} m · torpedo (left click)`; bad = true; }
    else if (lockTarget.core) label = "Heart's core · fire your capture tool!";
    else {
      const sp = lockTarget.sp, size = creatures.sizeOf(lockTarget), pw = toolStats(toolOk(S.tool) ? S.tool : 'claw').power;
      const known = S.codex[sp.id] || S.up.sonar >= 2;
      label = `${known ? sp.name : 'Unknown species'} · ${sp.value} cr`;
      if (size > pw) { bad = true; label += size === 3 ? ' · needs Harpoon' : lockTarget.puffK > 0.5 ? ' · puffed up!' : ' · needs Claw Mk II'; }
      else if (!S.codex[sp.id]) label += ' · NEW';
    }
    lk.classList.toggle('bad', bad);
    lk.firstElementChild.textContent = label;
  } else lk.classList.add('hidden');
  // waypoint
  const wp = $('wp');
  if (objTarget && !P.docked) {
    project(objTarget, scr);
    let x = scr.x, y = scr.y;
    if (scr.z > 1) { x = innerWidth - x; y = innerHeight - 40; }
    x = clamp(x, 40, innerWidth - 40); y = clamp(y, 90, innerHeight - 100);
    wp.classList.remove('hidden'); wp.style.left = x + 'px'; wp.style.top = y + 'px';
    wp.firstElementChild.textContent = Math.round(objTarget.distanceTo(P.pos)) + ' m';
  } else wp.classList.add('hidden');
  // banner + hurt
  if (bannerT > 0) { bannerT -= dt; if (bannerT <= 0) $('banner').classList.remove('show'); }
  hurtK = Math.max(0, hurtK - dt * 1.6);
  finalPass.uniforms.uHurt.value = hurtK;
  finalPass.uniforms.uWarn.value = depth > rated ? 1 : P.hp / HULLHP[S.up.hull] < 0.25 ? 0.5 : 0;
  // sonar
  sonarT -= dt;
  if (sonarT <= 0) { sonarT = 0.05; drawSonar(objTarget); }
  pingT -= dt;
  if (pingT <= 0) { pingT = 6; if (!P.docked) Audio.sfx('ping', 0.35); }
}
function drawSonar(objTarget) {
  const c = sonarCtx, Wd = 340, cx = 170, cy = 170, Rr = 160;
  const range = [70, 110, 170][S.up.sonar];
  c.clearRect(0, 0, Wd, Wd);
  const g = c.createRadialGradient(cx, cy, 10, cx, cy, Rr);
  g.addColorStop(0, 'rgba(20,90,100,0.55)'); g.addColorStop(1, 'rgba(4,30,40,0.7)');
  c.fillStyle = g; c.beginPath(); c.arc(cx, cy, Rr, 0, TAU); c.fill();
  c.strokeStyle = 'rgba(120,240,255,0.18)'; c.lineWidth = 2;
  for (const k of [0.33, 0.66, 1]) { c.beginPath(); c.arc(cx, cy, Rr * k, 0, TAU); c.stroke(); }
  c.beginPath(); c.moveTo(cx, cy - Rr); c.lineTo(cx, cy + Rr); c.moveTo(cx - Rr, cy); c.lineTo(cx + Rr, cy); c.stroke();
  const sw = (time * 1.6) % TAU;
  c.save(); c.translate(cx, cy); c.rotate(sw);
  const sg = c.createLinearGradient(0, 0, Rr, 0); sg.addColorStop(0, 'rgba(94,242,230,0.35)'); sg.addColorStop(1, 'rgba(94,242,230,0)');
  c.fillStyle = sg; c.beginPath(); c.moveTo(0, 0); c.arc(0, 0, Rr, -0.5, 0); c.closePath(); c.fill(); c.restore();
  const sy = Math.sin(P.yaw), cyw = Math.cos(P.yaw);
  const toS = (x, z) => { const dx = x - P.pos.x, dz = z - P.pos.z; const r = dx * -cyw + dz * sy, f = dx * sy + dz * cyw; return [cx - (r / range) * Rr, cy - (f / range) * Rr, Math.hypot(r, f) / range]; };
  const dot = (x, z, col, r, clampEdge) => {
    let [px, py, d] = toS(x, z);
    if (d > 1) { if (!clampEdge) return; px = cx + (px - cx) / d * 0.97; py = cy + (py - cy) / d * 0.97; }
    c.fillStyle = col; c.beginPath(); c.arc(px, py, r, 0, TAU); c.fill();
  };
  if (S.up.sonar >= 1) for (const cr of creatures.list) if (cr.alive && !cr.grabbed) dot(cr.pos.x, cr.pos.z, S.codex[cr.sp.id] ? 'rgba(120,255,170,0.75)' : 'rgba(255,230,120,0.95)', S.codex[cr.sp.id] ? 3 : 4);
  const hr = S.up.sonar >= 1 ? range : 45;
  for (const s of serpents) if (s.alive && s.segs[0].distanceTo(P.pos) < hr) dot(s.segs[0].x, s.segs[0].z, '#ff5a4e', s.state === 'chase' || s.state === 'lunge' ? 6 : 4.5);
  if (boss.phase !== 'dormant' || P.pos.distanceTo(boss.center) < 200) dot(boss.center.x, boss.center.z, '#ff5ad8', 8, true);
  W.stations.forEach((st, i) => { if (S.found[i]) { const [px, py, d] = toS(st.pos.x, st.pos.z); let x = px, y = py; if (d > 1) { x = cx + (px - cx) / d * 0.95; y = cy + (py - cy) / d * 0.95; } c.fillStyle = '#5ef2e6'; c.fillRect(x - 6, y - 6, 12, 12); } });
  if (objTarget) { let [px, py, d] = toS(objTarget.x, objTarget.z); if (d > 1) { px = cx + (px - cx) / d * 0.95; py = cy + (py - cy) / d * 0.95; } c.save(); c.translate(px, py); c.rotate(Math.PI / 4); c.strokeStyle = '#ffd166'; c.lineWidth = 3; c.strokeRect(-7, -7, 14, 14); c.restore(); }
  c.fillStyle = '#fff'; c.beginPath(); c.moveTo(cx, cy - 10); c.lineTo(cx - 7, cy + 8); c.lineTo(cx + 7, cy + 8); c.closePath(); c.fill();
}

let lastT = performance.now(), saveT = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - lastT) / 1000); lastT = now;
  const run = mode === 'play' && !paused;
  if (mode === 'title' || run) time += dt;
  U.time.value = time;
  if (mode === 'title') {
    const st = W.stations[0];
    const a = 0.9 + Math.sin(time * 0.05) * 0.5;
    SUB.g.position.set(st.dock.x + 3, st.dock.y + 1 + Math.sin(time * 0.8) * 0.25, st.dock.z + 12);
    SUB.g.rotation.set(0.05, 2.6 + Math.sin(time * 0.1) * 0.25, Math.sin(time * 0.7) * 0.05);
    camera.position.set(SUB.g.position.x + Math.sin(a) * 11, SUB.g.position.y + 1.5, SUB.g.position.z + Math.cos(a) * 11);
    camera.lookAt(SUB.g.position.x - 3, SUB.g.position.y + 0.5, SUB.g.position.z - 2);
    SUB.prop.rotation.z += dt * 3;
    P.pos.copy(SUB.g.position);
    creatures.update(dt, time, P.pos, { player: camera.position });
    for (const s of serpents) s.update(dt, time, { pos: _a.set(0, 9999, 0), vel: _b.set(0, 0, 0), dead: true, docked: true }, game);
    W.update(dt, camera, time);
    FX.update(dt);
  } else if (run) {
    S.stats.time += dt;
    stepPlayer(dt);
    Audio.update(dt, Math.max(0, -camera.position.y), P.docked || P.dead ? 0 : P.throttle || 0, P.docked ? 0 : P.vel.length(), 0);
    FX.uniforms.uFog.value = scene.fog.density;
    updateCamera(dt);
    creatures.update(dt, time, P.pos, { player: P.pos });
    if (!P.docked && !P.dead) creatures.threat(P.pos, P.vel.length() > 12 ? 6 : 0);
    for (const s of serpents) s.update(dt, time, P, game);
    boss.update(dt, time, P, game);
    updateCapture(dt);
    updateMissiles(dt);
    W.update(dt, camera, time);
    FX.update(dt);
    for (const f of flashes) { if (f.t > 0) { f.t -= dt; f.l.intensity = Math.max(0, f.t / 0.35) * f.max; } else f.l.intensity = 0; }
    finalPass.uniforms.uDeep.value = ss(250, 480, -camera.position.y);
    const objTarget = updateObjective();
    updateHUD(dt, objTarget);
    updateRadio(dt);
    saveT += dt; if (saveT > 8) { saveT = 0; save(); }
    if (P.docked && $('dock').classList.contains('hidden') === false && Math.floor(time * 2) % 4 === 0) $('dockCr').textContent = S.credits.toLocaleString() + ' cr';
    // adaptive quality
    if (!qualityChecked && S.stats.time > 2) { fpsAcc += dt; fpsN++; if (fpsN > 150) { qualityChecked = true; if (fpsAcc / fpsN > 1 / 38 && PR > 0.8) { PR = Math.max(0.75, PR * 0.7); resize(); } } }
  }
  finalPass.uniforms.uTime.value = time;
  composer.render();
}

init().catch((e) => { console.error(e); $('bootmsg').textContent = 'Something went wrong while loading: ' + e.message; });
