import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { AZ, L, mod, WHEELS, WHEEL_NAMES, Enigma } from './enigma.js';
import * as B from './bombe.js';
import * as T from './tex.js';
import { materials, M4 } from './kit.js';
import { Machine, jackPos, jackName, drumXY, ZF, ZR, ZC, ZJ, W, XIND, BANKY, PITCH, COLX, letterAngle } from './machine.js';
import { buildRoom, ROOM } from './room.js';
import { Rack, Checker, Typex, DrumStudy } from './stations.js';
import { Cables } from './cables.js';
import { Sound } from './audio.js';
import { $, esc, css, drawGraph, chalk, chip, toast } from './ui.js';

const V3 = THREE.Vector3, clamp = (x, a, b) => Math.min(b, Math.max(a, x)), ease = t => t * t * (3 - 2 * t), DEV = new URLSearchParams(location.search).has('dev');
const paint = () => new Promise(r => setTimeout(r, 0));

// ------------------------------------------------------------------ renderer
const canvas = $('#view'), renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: DEV });
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.shadowMap.autoUpdate = false;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.2; T.setAniso(Math.min(16, renderer.capabilities.getMaxAnisotropy()));
const scene = new THREE.Scene(); scene.background = new THREE.Color(0x070504);
const cam = new THREE.PerspectiveCamera(62, 1, .02, 30); cam.rotation.order = 'YXZ'; scene.add(cam);
let composer, gtao, bloom, grade, ratio = 1, quality = 2;
const dirty = new Set(); let dirtyT = 0; const redraw = (...which) => { for (const i of which.length ? which : [0, 1, 2, 3, 4]) dirty.add(i); };   // only the lamps that need it redraw their shadows
function shadows() { if (!dirty.size || clockT - dirtyT < .045) return; dirtyT = clockT; for (const i of dirty) room.lights[i].shadow.needsUpdate = true; dirty.clear(); renderer.shadowMap.needsUpdate = true; }
function pipeline() {
  const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 }); composer = new EffectComposer(renderer, rt);
  composer.addPass(new RenderPass(scene, cam));
  gtao = new GTAOPass(scene, cam, 4, 4); gtao.blendIntensity = .9; gtao.updateGtaoMaterial({ radius: .11, distanceExponent: 1.4, thickness: .5, scale: 1.25, samples: 12, distanceFallOff: 1, screenSpaceRadius: false }); gtao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 5, rings: 2, samples: 12 });
  gtao._overrideVisibility = function () { const k = this._visibilityCache; scene.traverse(o => { if ((o.isPoints || o.isLine || o.userData.noAO || (o.material && o.material.transparent)) && o.visible) { o.visible = false; k.push(o); } }); };
  // graphics cards may round a cosine past 1, and the root of a negative number is "not a number"
  const G = gtao.gtaoMaterial, was = G.fragmentShader; G.fragmentShader = was.replace('vec2 sinHorizons = sqrt(', 'cosHorizons = clamp(cosHorizons, -1., 1.); vec2 sinHorizons = sqrt(').replace('ao = pow(ao, scale);', 'ao = ao >= 0. && ao <= 1. ? pow(max(ao, .0001), scale) : 1.;');
  composer.addPass(gtao);
  // one bad pixel would be smeared by the glow into a black box over the whole view, so mend any before it gets there
  composer.addPass(new ShaderPass({ uniforms: { tDiffuse: { value: null } }, vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: `uniform sampler2D tDiffuse; varying vec2 u; bool ok(vec3 c){ return c.r >= 0. && c.r < 6e4 && c.g >= 0. && c.g < 6e4 && c.b >= 0. && c.b < 6e4; }
    void main(){ vec3 c = texture2D(tDiffuse, u).rgb; if (!ok(c)) { vec2 p = 1. / vec2(textureSize(tDiffuse, 0)); vec3 s = vec3(0.); float n = 0.; for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) { vec3 q = texture2D(tDiffuse, u + vec2(x, y) * p).rgb; if (ok(q)) { s += q; n += 1.; } } c = n > 0. ? s / n : vec3(0.); } gl_FragColor = vec4(min(c, vec3(40.)), 1.); }` }));
  bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), .26, .55, 1.0); composer.addPass(bloom); composer.addPass(new OutputPass());
  grade = new ShaderPass({ uniforms: { tDiffuse: { value: null }, t: { value: 0 }, v: { value: 1 } }, vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: `uniform sampler2D tDiffuse; uniform float t, v; varying vec2 u; float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)) + t) * 43758.5453); }
    void main(){ vec3 c = texture2D(tDiffuse, u).rgb; vec2 d = u - .5; float l = dot(c, vec3(.3,.59,.11)); c = mix(vec3(l), c, 1.07); c = mix(c, c * c * (3. - 2. * c), .22); c *= 1. - v * smoothstep(.32, .95, length(d * vec2(1.05, 1.))) * .48; c += (h(gl_FragCoord.xy) - .5) * .018; gl_FragColor = vec4(c, 1.); }` });
  composer.addPass(grade);
}
function resize() {
  const w = innerWidth, h = innerHeight; cam.aspect = w / h; cam.updateProjectionMatrix(); renderer.setPixelRatio(ratio); renderer.setSize(w, h, false); composer.setPixelRatio(ratio); composer.setSize(w, h);
  if (room) room.dust.material.uniforms.s.value = h * ratio / 900;
}

// ------------------------------------------------------------------ state
let room, mats, machine, rack, checker, typex, cables, study = null;
const sound = new Sound(), model = new B.Bombe();
const run = { motor: false, rpm: 0, turns: 0, mode: 'idle', pts: 0, clutch: 0, speed: 1, over: 0, hit: null, last: -1 };   // pts counts 1/26 turns of the fast drums
const SPEEDS = [[1, 'Real time'], [4, '4×'], [16, '16×'], [80, '80×']];
const MESSAGES = {
  demo: { title: 'Weather report', plain: 'WETTERVORHERSAGE', cipher: 'SNMKGGSTZZUGARLV', crib: 'WETTERVORHERSAGE', at: 0, mean: '“Weather forecast”: the opening of a routine report, and the crib that gave the day’s key away.', orders: [['II', 'V', 'III'], ['IV', 'I', 'II'], ['I', 'IV', 'V']] },
  nothing: { title: 'Nothing to report', plain: 'KEINEBESONDERENEREIGNISSE', n: 20, mean: '“No special occurrences”: sent by quiet outposts day after day, and just as useful to Bletchley.' },
  okw: { title: 'High Command bulletin', plain: 'OBERKOMMANDODERWEHRMACHTGIBTBEKANNT', n: 18, mean: '“The High Command of the Wehrmacht announces”' },
  attack: { title: 'Orders to a group', plain: 'ANDIEGRUPPEVONRUNDSTEDTXANGRIFFUMNULLUHR', n: 18, mean: '“To Group von Rundstedt. Attack at midnight.”' },
};
let job = null, hand = null, looseJack = null, liveOn = false, xray = false, gateWant = 0, guideOn = true;

function newJob(m, orders) {
  halt(); job = { ...m, orders, menu: m.menu, stops: [], check: null, solved: null, done: false }; job.plan = B.jobPlan(job.menu, orders);
  strip(null); looseJack = null; hand = null; cables && cables.dropLoose(); clearMachine(); renderPaper(); chalk(room.board, job);
}
function demoJob() { const m = MESSAGES.demo, menu = B.demoMenu(); menu.demo = true; newJob({ ...m, menu }, m.orders); }
function clearMachine() {
  model.drums.forEach(d => { d.wheel = null; d.set = 25; d.twist = d.lift = 0; d.fresh = true; }); model.cables.length = 0; model.bridges.clear(); cables.clear(); machine.setBridges(model.bridges);
  machine.switches.forEach((s, i) => setSwitch(i, s.id === 'carry', true)); model.touch(); run.pts = 0; run.mode = 'idle'; run.hit = null; run.last = -1; clearBars(); setMotor(false, true); checker.order = [null, null, null]; checker.set = [25, 25, 25]; checker.ring = [25, 25, 25]; checker.release(); checker.refresh(); typex.tape(''); redraw();
}

// ------------------------------------------------------------------ things you can do to the machine
function fitDrum(i, wheel, lift = .16) { const d = model.drums[i]; d.wheel = wheel; d.fresh = true; d.twist = 0; model.touch(); d.lift = lift; tween(.20, t => { d.lift = lift * (1 - ease(t)); d.fresh = true; if (t === 1) { d.lift = 0; redraw(0, 1); } }); sound.drumOn(); redraw(0, 1); }
function takeDrum(i) { const d = model.drums[i]; hand = d.wheel; d.wheel = null; model.touch(); sound.drumOn(); redraw(0, 1); }
function setDrum(i, v, quick) { const d = model.drums[i], from = d.set + (d.twist || 0); let to = mod(v); d.set = to; model.touch(); let df = from - to; df = mod(df + 13) - 13; tween(quick ? .12 : .09, t => { d.twist = df * (1 - ease(t)); d.fresh = true; if (t === 1) d.twist = 0; }); sound.tick(); }
function setSwitch(i, on, quiet) { const s = machine.switches[i], [a, b] = s.id.split('.'); s.on = on; machine.lever(i, on); if (a.startsWith('chain')) model.chain[+a[5]] = on; else if (a.startsWith('key')) model.keys[+a[3]][+b] = on; else if (a === 'carry') model.carry = on; else if (a === 'gun') model.gun = on; if (!quiet) sound.toggle(); }
const switchIndex = id => machine.switches.findIndex(s => s.id === id);
function plugCable(a, b, quiet) { const c = { a, b }; model.cables.push(c); model.touch(); c.view = cables.add(c); if (!quiet) sound.plug(); redraw(2); paperSoon(); }
function pullCable(view) { cables.remove(view); const i = model.cables.findIndex(c => c.view === view); model.cables.splice(i, 1); model.touch(); sound.plug(); redraw(2); paperSoon(); }
function bridge(s, on = !model.bridges.has(s)) { on ? model.bridges.add(s) : model.bridges.delete(s); machine.setBridges(model.bridges); model.touch(); sound.plug(); redraw(2); paperSoon(); }
function setMotor(on, quiet) { run.motor = on; machine.rockers[0].knob.rotation.x = on ? -.35 : .35; if (!on && run.mode === 'run') run.mode = 'idle'; if (!quiet) sound.rocker(); }
function clearBars() { for (let k = 0; k < 3; k++) for (let i = 0; i < 26; i++) machine.barAt(k, i, 0); machine.bars.instanceMatrix.needsUpdate = true; }
function halt() { run.mode = 'idle'; run.hit = null; }
function press() {                                  // the start switch
  const k = machine.rockers[1].knob; k.rotation.x = -.35; tween(.35, t => { if (t === 1) k.rotation.x = .35; }); sound.rocker();
  if (run.mode === 'run' || run.mode === 'braking') { run.mode = 'idle'; toast('Machine halted by hand'); return false; }
  if (!run.motor) { toast('The motor is off. Switch MOTOR on first.'); return false; }
  if (run.rpm < .75) { toast('Let the motor come up to speed first.'); return false; }
  if (run.mode === 'done') { run.pts = 0; run.last = -1; }
  if (run.hit) { run.hit = null; clearBars(); }
  run.mode = 'run'; return true;
}

// ------------------------------------------------------------------ the running machine
const cyc = () => Math.floor(run.pts / B.POINTS), phase = () => run.pts - cyc() * B.POINTS;
function sensePoint(p) {
  const c = Math.floor(p / B.POINTS), t = p % B.POINTS; if (t >= B.SENSE) return null; const hits = model.sense(c, t); if (!hits.length) return null;
  const ind = model.indicator(c, t);
  if (model.gun) for (const h of hits) { const o = bankOrder(h.chain); h.letters = h.letters.filter(g => !o || B.checkStop(job.menu, o, ind, g).ok); }
  const keep = hits.filter(h => h.letters.length); return keep.length ? { p, ind, hits: keep } : null;
}
const bankOrder = b => { const o = [0, 1, 2].map(r => model.drums[b * 36 + r].wheel); return o.every(Boolean) ? o : null; };
function stepMachine(dt) {
  run.rpm += ((run.motor ? 1 : 0) - run.rpm) * (1 - Math.exp(-dt * (run.motor ? 1.5 : .9))); if (!run.motor && run.rpm < .004) run.rpm = 0;
  run.turns += dt * run.rpm * 16.5;
  const on = run.mode === 'run'; run.clutch += ((on ? 1 : 0) - run.clutch) * (1 - Math.exp(-dt * (on ? 6 : 14)));
  let d = 0;
  if (on) {
    d = dt * run.rpm * run.clutch * run.speed / B.TICK; const end = B.CYCLES * B.POINTS, to = Math.min(run.pts + d, end), c0 = cyc();
    for (let p = Math.floor(run.pts) + (run.last === Math.floor(run.pts) ? 1 : 0); p < to; p++) { run.last = p; const h = sensePoint(p); if (h) { stopAt(h); return h.p - run.pts; } }
    run.pts = to; const c1 = cyc(); if (c1 !== c0 && model.carry && run.speed <= 16) { const n = Math.min(c1 - c0, 1); if (n) sound.carry((c1 / 26 | 0) !== (c0 / 26 | 0)); }
    if (run.pts >= end) { run.mode = 'done'; sound.stopClunk(); toast(`<b>Run complete</b>All 17,576 positions tried. ${job.stops.length ? '' : 'No stops: check the drums and the plugging.'}`, 6000); }
    if (!model.carry) { run.pts = c0 * B.POINTS + (run.pts % B.POINTS) % 26; }
  } else if (run.mode === 'braking') { run.over += dt / 1.05; if (run.over >= 1) { run.over = 0; run.mode = 'stopped'; settle(); } }
  return d;
}
function stopAt(h) { run.pts = h.p; run.last = h.p; run.mode = 'braking'; run.over = 0; run.hit = h; sound.stopClunk(); }
function settle() {
  const h = run.hit; for (const k of h.hits) if (k.chain < 3) for (const l of k.letters) machine.barAt(k.chain, L(l), 1); machine.bars.instanceMatrix.needsUpdate = true;
  for (const k of h.hits) { const live = k.reg.reduce((a, b) => a + b, 0), s = { ind: h.ind.join(''), chain: k.chain, letters: k.letters, live, order: bankOrder(Math.min(2, k.chain)), status: 'open', p: h.p }; if (!job.stops.some(q => q.p === s.p && q.chain === s.chain)) { job.stops.push(s); job.current = s; } }
  const s = job.current, silly = job.stops.length > 5 && job.stops.slice(-5).every((q, i, a) => !i || q.p - a[i - 1].p < 6);
  toast(`<b>${esc(s.ind)} : ${esc(s.letters.join(''))}</b>Stop on chain ${s.chain + 1}. ${silly ? 'Stopping at nearly every position usually means a cable is missing.' : 'The drums give a wheel position, the dropped bar gives a stecker partner for ' + esc(job.menu.input) + '.'}`, 5200); chalk(room.board, job); renderPaper(); sound.bell();
}

// ------------------------------------------------------------------ job progress
const same = (a, b) => a && b && a.join() === b.join();
function planned(i) { const s = (i / 3) | 0, r = i % 3, j = job.plan[(s / 12) | 0], k = s % 12; return k < job.menu.links.length ? { wheel: j.order[r], set: j.settings[k][r] } : null; }
function wiring() {                                 // judged electrically, so any equivalent plugging counts
  if (model.dirty) model.build(); const N = model.netOf; let right = 0, total = 0, shorts = false;
  for (const j of job.plan) {
    const nets = new Map();
    for (const l of job.menu.letters) { const n = N[`D${j.bank}.${l}`]; if (nets.has(n)) shorts = true; nets.set(n, l); }
    for (const c of j.cables) { total++; if (N[c.a] === N[c.b] && N[c.a] === N[`D${j.bank}.${c.letter}`]) right++; else if (N[c.a] === N[c.b] && c.b[0] === 'C') { } }
    for (const s of j.bridges) { total++; if (N[`E${s}.O`] === N[`E${s + 1}.I`]) right++; }
  }
  return { right, total, ok: right === total && !shorts, shorts };
}
function progress() {
  let need = 0, fit = 0, set = 0; for (let i = 0; i < 108; i++) { const p = planned(i); if (!p) continue; need++; const d = model.drums[i]; if (d.wheel === p.wheel) fit++; if (d.wheel === p.wheel && d.set === p.set) set++; }
  const w = wiring(), sw = [0, 1, 2].filter(k => model.chain[k] && model.keys[k].filter(Boolean).length === 1).length + (model.carry ? 1 : 0), ran = job.stops.length || run.mode === 'run' || run.mode === 'braking', good = job.stops.some(s => s.status === 'good');
  return [
    ['Fit the drums', `${fit}/${need}`, fit === need, `Take a colour from the rack and slide it on a shaft. Shift-click fills a whole row. Banks: ${job.orders.map(o => o.map(w => WHEELS[w].name).join(', ')).join(' / ')}.`, 'rack'],
    ['Set every drum to the menu', `${set}/${need}`, set === need && fit === need, 'Look at a drum and turn it with the wheel until the letter on the menu sheet is under its silver pointer.', 'front'],
    ['Plug up the menu behind', `${w.right}/${w.total}`, w.ok, 'Click one jack, then another, to run a 26-way cable. Click between OUT and IN of neighbours to bridge them.', 'rear'],
    ['Set the switches', `${sw}/4`, sw === 4, `On the right-hand end: chains 1 to 3 on, test letter A on each, carry on. That tests “${job.menu.input} is steckered to A”, and with it the other 25.`, 'controls'],
    ['Motor on, then start', run.motor ? 'motor on' : '', !!ran, 'Two switches at the right-hand end. Let the motor reach speed before you press START.', 'controls'],
    ['Check each stop', `${job.stops.filter(s => s.status !== 'open').length}/${job.stops.length}`, good, job.stops.some(s => s.status === 'open') ? 'Take the stop to the checking machine. A clash of steckers proves it false.' : run.mode === 'run' ? 'Running. It halts itself at a possible setting. Speed it up below if you like.' : 'All stops so far were false. Press START to let it search on.', job.stops.some(s => s.status === 'open') ? 'checker' : 'front'],
    ['Decrypt on the Typex', job.done ? 'broken' : '', !!job.done, 'Set the Typex to the key you found and type in the ciphertext.', 'typex'],
  ];
}
let paperT = 0; const paperSoon = () => { if (!paperT) paperT = setTimeout(() => { paperT = 0; renderPaper(); }, 90); };
let now = 0;
function renderPaper() {
  if (!job) return; const P = progress(); now = P.findIndex(p => !p[2]); if (now < 0) now = P.length;
  $('#jobname').textContent = job.title; $('#steps').innerHTML = P.map((p, i) => `<li class="${p[2] ? 'done' : i === now ? 'now' : ''}"><b>${p[0]}<em>${p[1]}</em></b>${i === now ? `<p>${esc(p[3])}</p>` : ''}</li>`).join('');
  $('#assist').disabled = busy || now >= P.length || (now === 5 && run.mode === 'run'); $('#assist').firstChild.textContent = now === 5 && !job.stops.some(s => s.status === 'open') ? 'Search on ' : 'Do this step for me '; $('#auto').firstChild.textContent = auto ? 'Stop the run-through ' : job.done ? 'Choose another message ' : 'Run the whole job '; $('#assist').hidden = job.done;
  drawGraph($('#graph'), job.menu); $('#orders').innerHTML = job.orders.map((o, i) => `<div>Bank ${i + 1}<b>${o.join(' ')}</b>${o.map(chip).join('')}</div>`).join('');
  $('#links').innerHTML = job.menu.links.map((k, i) => `<span><b>${i + 1}</b>${B.setting(k.pos).map(v => AZ[v]).join('')}<i>${k.from}–${k.to}</i></span>`).join('');
  $('#stops').innerHTML = job.stops.length ? job.stops.map((s, i) => `<button class="${s.status} ${s === job.current ? 'sel' : ''}" data-i="${i}">${esc(s.ind)} : ${esc(s.letters.join(''))}<span>${esc(s.order ? s.order.join(' ') : '')}</span></button>`).join('') + checkText() : '<p>None yet.</p>';
}
function checkText() { const c = job.check; if (!c) return ''; return `<p style="margin-top:7px">${c.rows.map(r => `<span ${r.clash ? 'style="color:#9c1519;font-weight:700"' : ''}>${r.l}/${r.v}${r.clash ? ' not ' + r.clash : ''}</span>`).join('  ')}</p>`; }

// ------------------------------------------------------------------ checking a stop by hand
function beginCheck(s) { job.current = s; job.check = { s, st: { [job.menu.input]: s.letters[0] }, rows: [{ l: job.menu.input, v: s.letters[0] }], used: new Set() }; checker.order = [...s.order]; checker.ring = [...s.ind].map(L); checker.release(); checker.refresh(); renderPaper(); }
function pressKey(i) {
  if (!checker.order.every(Boolean)) { toast('Fit the wheels first: click a stop on the menu sheet, or press F.'); return; }
  const lamp = B.checkLamp(checker.order, checker.ring.map(r => AZ[r]), checker.set, i); checker.press(i, lamp); sound.key(); const c = job.check;
  if (c && same(checker.order, c.s.order) && checker.ring.map(r => AZ[r]).join('') === c.s.ind) job.menu.links.forEach((k, n) => { if (c.used.has(n) || !same(B.setting(k.pos), checker.set)) return; for (const [f, t] of [[k.from, k.to], [k.to, k.from]]) if (!c.used.has(n) && c.st[f] === AZ[i]) { c.used.add(n); note(c, t, AZ[lamp]); } });
  return lamp;
}
function note(c, l, v) {
  let clash = null; if (c.st[l] && c.st[l] !== v) clash = c.st[l]; else for (const [a, b] of Object.entries(c.st)) { if ((a === v && b !== l) || (b === l && a !== v) || (b === v && a !== l)) clash = `${a}/${b}`; }
  if (!c.st[l]) { c.st[l] = v; } c.rows.push({ l, v, clash }); if (clash) c.clash = c.clash || `${l}/${v} against ${clash.length > 1 ? clash : l + '/' + clash}`;
  if (c.clash || c.used.size === job.menu.links.length) verdict(c); renderPaper();
}
function verdict(c) {
  if (c.over) return; c.over = true; const s = c.s;
  if (c.clash) { s.status = 'false'; toast(`<b>False stop</b>${esc(c.clash)}. One letter cannot be steckered two ways.`, 4600); }
  else { s.status = 'good'; const pair = {}; for (const [a, b] of Object.entries(c.st)) { pair[a] = b; pair[b] = a; } const f = B.finishKey(job, s.order, s.ind, pair); if (f.bad) { s.status = 'false'; toast('<b>False stop</b>The rest of the crib contradicts it.', 4600); } else { job.solved = { ...f, s, key: B.keyFrom(s.order, s.ind, f.slip) }; toast('<b>It holds</b>Every link agrees. Take the key to the Typex.', 4600); sound.bell(); } }
  chalk(room.board, job); renderPaper();
}

// ------------------------------------------------------------------ tweens and walking
const tweens = []; let clockT = 0; function tween(d, f) { tweens.push({ t: 0, d, f }); }
let token = 0, busy = false, auto = false; class Cancel extends Error { }
const wait = s => new Promise((res, rej) => { const k = token; tweens.push({ t: 0, d: s, f: t => { if (k !== token) rej(new Cancel()); else if (t === 1) res(); }, k }); });
const me = { x: -.15, z: 2.55, y: 1.62, yaw: 0, pitch: -.13, vx: 0, vz: 0, bob: 0, path: null, zoom: 0, sit: 0 };
const PLACES = {
  front: { n: 'Drums', p: [-.05, 1.55, 2.12], l: [-.05, 1.13, .36] }, controls: { n: 'Switches', p: [1.92, 1.50, .03], l: [1.08, 1.27, .0] }, rear: { n: 'Plugboard', p: [-.12, 1.40, -2.02], l: [-.12, 1.08, -.36] },
  works: { n: 'Works', p: [.62, 1.45, -1.75], l: [.10, 1.02, 0] }, rack: { n: 'Drum rack', p: [-2.35, 1.42, -.95], l: [-3.95, 1.05, -1.05] }, checker: { n: 'Checking machine', p: [2.93, 1.36, .18], l: [3.50, .90, .18] }, typex: { n: 'Typex', p: [2.84, 1.44, 2.34], l: [3.50, .90, 2.34] },
  dial: { p: [1.55, 1.36, -.15], l: [1.08, 1.335, -.15] }, inds: { p: [.62, 1.20, 1.02], l: [.62, 1.14, .30] },
};
const NODES = { A: [-.05, 2.12], Bq: [1.75, 1.60], C: [1.95, .03], D: [1.75, -1.55], E: [-.12, -2.02], G: [-2.1, 1.2] }, EDGE = { A: ['Bq', 'G'], Bq: ['A', 'C'], C: ['Bq', 'D'], D: ['C', 'E'], E: ['D'], G: ['A'] };
const near = (x, z) => Object.keys(NODES).filter(k => clear(x, z, ...NODES[k])).sort((a, b) => Math.hypot(NODES[a][0] - x, NODES[a][1] - z) - Math.hypot(NODES[b][0] - x, NODES[b][1] - z))[0] || 'A';
const boxes = () => [[-W / 2 - .26, W / 2 + .26, ZR - .34 - .0, ZF + .30], [3.0, 4, -.75, 3.35], [-4.2, -3.55, -1.9, -.2], ...(machine && machine.gateOpen > .2 ? [[-1.35, -.55, -2.25, -.5], [.95, 1.35, -.8, -.4]] : [])];
function clear(x0, z0, x1, z1) { for (const [a, b, c, d] of boxes()) for (let t = .02; t < .99; t += .03) { const x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t; if (x > a && x < b && z > c && z < d) return false; } return true; }
function route(tx, tz) { if (clear(me.x, me.z, tx, tz)) return [[tx, tz]]; const s = near(me.x, me.z), e = near(tx, tz), q = [[s]], seen = new Set([s]); while (q.length) { const p = q.shift(), n = p[p.length - 1]; if (n === e) return [...p.map(k => NODES[k]), [tx, tz]]; for (const m of EDGE[n]) if (!seen.has(m)) { seen.add(m); q.push([...p, m]); } } return [[tx, tz]]; }
function go(name, quick) {
  const P = PLACES[name], pts = [[me.x, me.z], ...route(P.p[0], P.p[2])], cum = [0]; for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const id = me.goId = (me.goId || 0) + 1, len = cum[cum.length - 1], yaw = Math.atan2(-(P.l[0] - P.p[0]), -(P.l[2] - P.p[2])), pitch = Math.atan2(P.l[1] - P.p[1], Math.hypot(P.l[0] - P.p[0], P.l[2] - P.p[2])), y0 = me.y, w0 = me.yaw, p0 = me.pitch, dy = mod(yaw - w0 + Math.PI, Math.PI * 2) - Math.PI, k = token;
  const d = quick ? .01 : clamp(len / 2.6 + .35, .5, 3.4); me.path = name; let foot = 0;
  return new Promise((res, rej) => tween(d, t => { if (k !== token || id !== me.goId) { if (id === me.goId) me.path = null; rej(new Cancel()); return; } const e = ease(t), s = e * len; let i = 1; while (i < cum.length - 1 && cum[i] < s) i++; const u = cum[i] > cum[i - 1] ? (s - cum[i - 1]) / (cum[i] - cum[i - 1]) : 1; me.x = pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * clamp(u, 0, 1); me.z = pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * clamp(u, 0, 1); me.yaw = w0 + dy * e; me.pitch = p0 + (pitch - p0) * e; me.y = y0 + (P.p[1] - y0) * e; if (s - foot > .7) { foot = s; sound.step(); } if (t === 1) { me.path = null; me.sit = 1; res(); } }));
}
const visit = name => { cancel(); go(name).catch(() => { }); };
function cancel() { token++; busy = false; auto = false; renderPaper(); }

// ------------------------------------------------------------------ a Wren who will do any step for you
async function doStep(i) {
  if (i === 0) { await go('front'); for (let k = 0; k < 108; k++) { const p = planned(k); if (!p || model.drums[k].wheel === p.wheel) continue; fitDrum(k, p.wheel, .30); await wait(.045); if (k % 9 === 0) paperSoon(); } await wait(.4); }
  if (i === 1) { await go('front'); for (let k = 0; k < 108; k++) { const p = planned(k); if (!p || model.drums[k].set === p.set) continue; setDrum(k, p.set, true); await wait(.040); if (k % 9 === 0) paperSoon(); } await wait(.3); }
  if (i === 2) {
    gateWant = 0; await go('rear'); const want = new Set(job.plan.flatMap(j => j.cables.map(c => [c.a, c.b].sort().join()))), wb = new Set(job.plan.flatMap(j => j.bridges));
    for (const c of [...cables.list]) if (!want.has([c.a, c.b].sort().join())) { pullCable(c); await wait(.05); } for (const s of [...model.bridges]) if (!wb.has(s)) bridge(s, false);
    for (const j of job.plan) { for (const s of j.bridges) if (!model.bridges.has(s)) { bridge(s, true); await wait(.05); } for (const c of j.cables) { if (model.cables.some(q => (q.a === c.a && q.b === c.b) || (q.a === c.b && q.b === c.a))) continue; plugCable(c.a, c.b); await wait(.13); } }
    await wait(.7);
  }
  if (i === 3) { await go('controls'); for (let k = 0; k < 4; k++) for (let l = 0; l < 26; l++) { const n = switchIndex(`key${k}.${l}`), on = k < 3 && l === 0; if (machine.switches[n].on !== on) { setSwitch(n, on); await wait(.14); } } for (let k = 0; k < 4; k++) { const n = switchIndex(`chain${k}`); if (machine.switches[n].on !== (k < 3)) { setSwitch(n, k < 3); await wait(.2); } } const c = switchIndex('carry'); if (!machine.switches[c].on) setSwitch(c, true); await wait(.4); }
  if (i === 4) { await go('controls'); if (!run.motor) { setMotor(true); while (run.rpm < .94) await wait(.1); } if (run.mode !== 'run') press(); await wait(.7); await go('front'); }
  if (i === 5) { const s = job.stops.find(s => s.status === 'open'); if (s) { await checkStop(s); } else if (run.mode !== 'run') { await go('controls'); if (!run.motor) { setMotor(true); while (run.rpm < .94) await wait(.1); } press(); await wait(.5); await go('front'); } }
  if (i === 6) await decrypt();
}
async function checkStop(s) {
  await go('checker'); beginCheck(s); sound.drumOn(); await wait(.8); const c = job.check; let grew = true;
  while (grew && !c.over) { grew = false; for (let n = 0; n < job.menu.links.length && !c.over; n++) { const k = job.menu.links[n]; if (c.used.has(n)) continue; const from = c.st[k.from] ? k.from : c.st[k.to] ? k.to : null; if (!from) continue; grew = true; const S = B.setting(k.pos); for (let r = 0; r < 3; r++) if (checker.set[r] !== S[r]) { const a = checker.set[r], b = mod(S[r] - a + 13) - 13; for (let q = 1; q <= 5; q++) { checker.set[r] = q === 5 ? S[r] : mod(a + b * q / 5); checker.refresh(); await wait(.02); } sound.tick(); } await wait(.12); pressKey(L(c.st[from])); await wait(.42); } }
  await wait(1.1); checker.release();
}
async function decrypt() {
  if (!job.solved) return; $('#typex').close?.(); await go('typex'); const f = job.solved, e = new Enigma({ ...f.key, plugs: f.plugs }), src = job.cipher.slice(job.at); let out = ''; await wait(.3);
  for (const ch of src) { typex.key(ch, true); sound.print(); out += AZ[e.key(L(ch))]; typex.tape(out.replace(/(.{5})/g, '$1 ')); strip(out, null); await wait(.09); typex.key(ch, false); await wait(.05); }
  await wait(.4); finished(out);
}
function finished(out) { const ok = job.plain ? out === job.plain : true; job.done = ok; strip(out, ok ? (job.mean || 'Message broken.') + ' ' + keyText() : 'Not quite: some letters are still wrong.'); if (ok) sound.bell(); renderPaper(); }
const keyText = () => { const k = job.solved; return k ? `Wheels ${k.s.order.join(' ')}, rings ${k.key.rings}, start ${k.key.start}, steckers ${k.plugs.join(' ')}.` : ''; };
function strip(t, mean) { const s = $('#strip'); s.hidden = t === null; if (t === null) return; s.querySelector('.tape').textContent = t; s.querySelector('.mean').textContent = mean || ''; s.querySelector('button').hidden = !mean; }
async function assist() { if (busy || !job) return; const i = now; if (i > 6) return; token++; busy = true; renderPaper(); try { await doStep(i); } catch (e) { if (!(e instanceof Cancel)) throw e; } finally { busy = false; renderPaper(); } }
async function runAll() {
  if (job.done) { openDesk(); return; }
  if (auto) { cancel(); return; } token++; auto = busy = true; renderPaper();
  try {
    while (!job.done) {
      renderPaper(); const i = now; if (i > 6) break;
      if (i === 5 && (run.mode === 'run' || run.mode === 'braking')) { await wait(.25); if (run.mode === 'stopped') { await go('inds'); await wait(1.3); await go('dial'); await wait(1.6); } continue; }
      if (i === 5 && run.mode === 'done' && !job.stops.some(s => s.status === 'open')) break;
      await doStep(i);
    }
  } catch (e) { if (!(e instanceof Cancel)) throw e; } finally { if (auto) { auto = busy = false; } renderPaper(); }
}

// ------------------------------------------------------------------ what the crosshair can reach
const targets = []; const tgt = (o) => { targets.push(o); return o; }, bx = (x, y, z, w, h, d) => new THREE.Box3(new V3(x - w / 2, y - h / 2, z - d / 2), new V3(x + w / 2, y + h / 2, z + d / 2));
function buildTargets() {
  const M = machine.root, G = machine.gateIn, X = W / 2, wall = (p, ...b) => tgt({ parent: p, box: bx(...b), wall: true });
  for (let i = 0; i < 108; i++) { const [x, y] = drumXY(i); tgt({ type: 'drum', i, parent: M, box: bx(x, y, ZC + .042, .120, .120, .092) }); }
  for (let r = 0; r < 3; r++) tgt({ type: 'info', parent: M, box: bx(XIND, BANKY[1] + (1 - r) * PITCH, ZC + .042, .12, .12, .092), name: ['Fast', 'Middle', 'Slow'][r] + ' indicator drum', note: 'Lettered backwards, so at a stop it reads the ring position directly' });
  wall(M, -W / 2 + .044, 1.06, .31, .088, 1.84, .10); wall(M, .951, 1.06, .31, .258, 1.84, .10); wall(M, 0, 1.90, .31, W, .16, .10); wall(M, 0, .31, .31, W, .32, .10);
  tgt({ type: 'info', parent: M, box: bx(-.085, 1.14, ZC - .006, 1.83, 1.36, .008), wall: true, name: 'Commutator panels', note: 'Each cream disc carries 104 studs for the brushes on the back of a drum' });
  wall(M, X - .003, 1.06, 0, .006, 1.84, .72); wall(M, -X + .003, 1.06, 0, .006, 1.84, .72); wall(M, 0, 1.978, 0, W, .01, .72);
  machine.switches.forEach((s, i) => tgt({ type: 'switch', i, parent: M, box: bx(X + .012, s.y, s.z, .026, .021, .040) }));
  machine.rockers.forEach((r, i) => tgt({ type: i ? 'start' : 'motor', parent: M, box: bx(X + .012, r.y, r.z, .03, .098, .060) }));
  tgt({ type: 'info', parent: M, box: bx(X + .025, 1.325, -.15, .055, .066, .196), name: 'Indicator unit', note: 'One white bar per letter, three groups for chains 1 to 3. At a stop, the bar for the stecker letter drops' });
  tgt({ type: 'info', parent: M, box: bx(-X - .001, .525, 0, .03, .34, .34), name: 'Reflector boards', note: 'Stand in for the Enigma’s fixed reflector, here wired as reflector B' });
  // gate, from outside and inside
  machine.jackIds.forEach(id => { const p = jackPos(id); tgt({ type: 'jack', id, parent: G, box: bx(p.x, p.y, ZJ - .004, .118, .054, .034) }); });
  for (let s = 0; s < 35; s++) if (s % 12 !== 11) { const a = jackPos(`E${s}.O`); tgt({ type: 'bridge', i: s, parent: G, box: bx(a.x + .03, a.y - .0296, ZJ - .016, .052, .022, .036) }); }
  tgt({ type: 'gate', parent: G, box: bx(-.13, 1.0, -.325, 1.72, 1.66, .02), wall: true }); const sh = [1.655, 1.450, 1.245, 1.040, .835, .630, .425];
  sh.forEach((y, r) => tgt({ type: 'info', parent: G, box: bx(-.40, y - .02, -.195, 1.1, .17, .08), name: ['Sense relays, chain 1', 'Sense relays, chain 2', 'Sense relays, chain 3', 'Sense relays, auxiliary chain', 'Stop and cancel relays', 'Multi relays', 'Multi relays'][r], note: r < 4 ? 'Twenty-six, one per wire of the test register. All pulled in means a contradiction; any that stay out stop the machine' : r === 4 ? 'Halt the drive at a stop and clear the register on restart' : 'Heavy relays that pass the result to the indicator unit' }));
  tgt({ type: 'info', parent: G, box: bx(.45, 1.02, -.195, .5, 1.6, .09), name: 'Running circuit', note: 'Relays, resistors and condensers that start, brake and restart the machine' });
  tgt({ type: 'door', parent: machine.door, box: bx(-.17, 1.02, 0, .34, 1.74, .03), wall: true });
  // the works, seen with the gate open
  const mech = (name, note, ...b) => tgt({ type: 'info', parent: M, box: bx(...b), name, note });
  for (let k = 0; k < 3; k++) { mech('Worm drive', 'A line shaft turns twelve worm wheels, each pinned to the shaft of a fast drum', -.05, BANKY[k] + PITCH + .015, .09, 1.8, .11, .06); mech('Oil manifold', 'Brass six-way fittings feed oil to the worms and bearings', -.19, BANKY[k] + .232, .088, 1.7, .05, .04); mech('Carry bars', 'Pull across once a cycle to click the middle drums on by one letter, and the slow drums once in twenty-six', -.19, BANKY[k] - .065, .12, 1.7, .24, .05); }
  mech('Main shaft', 'One vertical shaft drives all three banks through bevel gears, so every drum stays in step', .905, 1.10, .094, .07, 1.4, .07); mech('Motor', '¾ horsepower, 220 volts D.C.', .30, .33, .015, .32, .24, .19); mech('Belt and clutch', 'The belt runs all the time. A pawl and ratchet clutch lets the drums start and stop', .70, .38, .07, .16, .22, .20);
  mech('Set-up scanner', 'Four brushes sweep this disc once a cycle to arm the sense relays', 1.0, 1.545, .12, .13, .13, .04); mech('Cancel scanner', 'Clears each relay just before it is needed again', 1.0, 1.075, .12, .13, .13, .04); mech('Cam contacts', 'Eleven cams on one shaft time every circuit in the cycle', 1.0, .58, .02, .1, .09, .22); mech('Circuit breakers', 'Make and break the sensing current, so the drum brushes never have to', 1.0, .715, .03, .1, .08, .16); mech('Index dial', 'Thirty-nine points to a cycle: twenty-six for sensing, thirteen for the carry', .815, .62, -.02, .125, .125, .03);
  rack.rows.forEach((r, i) => tgt({ type: 'rack', i, wheel: r.wheel, parent: rack.root, box: bx(0, r.y, .02, 1.36, .15, .20) }));
  for (let r = 0; r < 3; r++) { const m = checker.face(checker.dx[r + 1], .006, .02), p = new V3().setFromMatrixPosition(m), q = new V3().setFromMatrixPosition(checker.face(checker.dx[r + 1], .096, .002)); tgt({ type: 'cring', i: r, parent: checker.root, box: bx(q.x, q.y + .01, q.z, .10, .045, .05) }); tgt({ type: 'cdrum', i: r, parent: checker.root, box: bx(p.x, p.y + .01, p.z + .012, .115, .08, .085) }); }
  checker.keys.forEach((k, i) => tgt({ type: 'ckey', i, parent: checker.root, box: bx(k.position.x, k.position.y + .006, k.position.z, .022, .03, .030) })); wall(checker.root, 0, .025, 0, .66, .05, .42); wall(checker.root, 0, .055, -.06, .66, .11, .28);
  tgt({ type: 'typex', parent: typex.root, box: bx(0, .15, .02, .60, .34, .56) }); const pb = bx(3.42, .80, 3.02, .30, .06, .36); tgt({ type: 'paper', parent: scene, box: pb });
  tgt({ type: 'board', parent: scene, box: bx(ROOM.x0 + .06, 1.62, 1.35, .06, 1.2, 1.8) });
}
const ray = new THREE.Ray(), lr = new THREE.Ray(), inv = new Map(), hitP = new V3(); let aimed = null, mouse = new THREE.Vector2(0, 0), locked = false, lockOK = true;
function pick() {
  const o = new V3().setFromMatrixPosition(cam.matrixWorld), d = new V3(locked ? 0 : mouse.x, locked ? 0 : mouse.y, .5).unproject(cam).sub(o).normalize(); ray.set(o, d); inv.clear(); let best = null, bd = 2.7;
  for (const t of targets) { if (t.wall && xray && t.parent === machine.root) continue; let m = inv.get(t.parent); if (!m) { m = t.parent.matrixWorld.clone().invert(); inv.set(t.parent, m); } lr.copy(ray).applyMatrix4(m); const h = lr.intersectBox(t.box, hitP); if (h) { const k = h.distanceTo(lr.origin); if (k < bd) { bd = k; best = t; } } }
  return best && (best.type) ? best : null;
}
const dl = i => { const d = model.drums[i], a = B.Bombe.advance(cyc(), Math.min(25, Math.floor(phase()))); return AZ[mod(d.set + a[i % 3])]; };
const cap = s => s[0].toUpperCase() + s.slice(1);
function describe(t) {
  switch (t.type) {
    case 'drum': { const d = model.drums[t.i], p = job && planned(t.i), s = ((t.i / 3) | 0) + 1, n = ['fast', 'middle', 'slow'][t.i % 3]; if (!d.wheel) return [`Scrambler ${s}, ${n} shaft: empty`, hand ? `Click to fit the ${WHEELS[hand].name} drum. Shift-click fills the row` : p ? `Needs ${WHEELS[p.wheel].name} (wheel ${p.wheel})` : 'Not used on this menu']; return [`Scrambler ${s}, ${n} drum: ${dl(t.i)}`, `${cap(WHEELS[d.wheel].name)}, wheel ${d.wheel}. ${p ? `Menu letter ${AZ[p.set]}. ` : ''}Wheel turns it, click takes it off, E takes it apart`]; }
    case 'jack': { const [a, b] = jackName(t.id), c = cables.at(t.id); return [a, looseJack ? 'Click to plug the other end here' : c ? 'Click to pull this cable out' : b + '. Click to plug a cable in']; }
    case 'bridge': return [`Bridge: OUT ${t.i + 1} to IN ${t.i + 2}`, model.bridges.has(t.i) ? 'Click to lift the bridge off' : 'Click to join these neighbours without a cable'];
    case 'switch': { const s = machine.switches[t.i], [a, b] = s.id.split('.'), v = s.on ? 'ON' : 'OFF'; if (a.startsWith('key')) return [`Test letter ${AZ[b]}, ${a[3] === '3' ? 'aux. chain' : 'chain ' + (+a[3] + 1)}: ${v}`, `Puts the test voltage on wire ${AZ[b]} at the input letter`]; if (a.startsWith('chain')) return [`${a[5] === '3' ? 'Aux. chain' : 'Chain ' + (+a[5] + 1)}: ${v}`, 'Lets this chain of sense relays stop the machine']; return a === 'carry' ? [`Carry: ${v}`, 'On: the fast drums click the middle row round after every turn'] : a === 'gun' ? [`Machine gun: ${v}`, 'Tests each stop for clashing steckers and runs straight on past the bad ones'] : [`Double input: ${v}`, 'For running two menus against each other. Not needed on this job']; }
    case 'motor': return [`Motor: ${run.motor ? 'ON' : 'OFF'}`, 'Click to switch']; case 'start': return [run.mode === 'run' ? 'Running: click to halt' : 'Start', run.hit ? 'Clears the stop and searches on' : 'Engages the clutch'];
    case 'gate': case 'door': return [gateWant ? 'Gate: open' : t.type === 'door' ? 'Drive bay door' : 'Jack field', gateWant ? 'Click to swing it shut' : 'Click to swing the gate open and see the works'];
    case 'rack': return [`${cap(WHEELS[t.wheel].name)} drums, wheel ${t.wheel}`, 'Click to take one. E takes one apart'];
    case 'cdrum': return [`Checking drum ${['left', 'middle', 'right'][t.i]}: ${AZ[checker.set[t.i]]}`, 'Wheel turns it, click changes the wheel']; case 'cring': return [`Ring ${AZ[checker.ring[t.i]]}`, 'Wheel sets the ring letter read at the stop']; case 'ckey': return [`Key ${AZ[t.i]}`, 'Hold down and read the lamp'];
    case 'typex': return ['Typex, wired to work as an Enigma', 'Click to set the key and type the message']; case 'paper': return ['Intercepts', 'Click to pick a message or write your own']; case 'board': return ['Today’s menu', 'The crib over the ciphertext, and the links it makes'];
    default: return [t.name, t.note];
  }
}
function act(t, shift) {
  if (!t) return; const free = run.mode !== 'run' && run.mode !== 'braking', lockedOut = () => toast('Halt the machine first.');
  switch (t.type) {
    case 'drum': if (!free) return lockedOut(); { const d = model.drums[t.i]; if (hand) { if (shift) { const b = (t.i / 36 | 0) * 36, r = t.i % 3; (async () => { const w = hand; for (let k = 0; k < 12; k++) { fitDrum(b + k * 3 + r, w); await wait(.05); } paperSoon(); })().catch(() => { }); } else fitDrum(t.i, hand); } else if (d.wheel) takeDrum(t.i); else toast('Take a drum from the rack first.'); paperSoon(); } break;
    case 'rack': hand = hand === t.wheel ? null : t.wheel; sound.drumOn(); break;
    case 'jack': if (!free) return lockedOut(); { const c = cables.at(t.id); if (looseJack) { if (looseJack === t.id) { looseJack = null; cables.dropLoose(); sound.plug(); } else if (c) toast('That jack is taken. Use a common to join more cables.'); else { const a = looseJack; looseJack = null; cables.dropLoose(); plugCable(a, t.id); } } else if (c) pullCable(c); else { looseJack = t.id; sound.plug(); } } break;
    case 'bridge': if (!free) return lockedOut(); bridge(t.i); break;
    case 'switch': setSwitch(t.i, !machine.switches[t.i].on); paperSoon(); break;
    case 'motor': setMotor(!run.motor); paperSoon(); break; case 'start': press(); paperSoon(); break;
    case 'gate': case 'door': toggleGate(); break;
    case 'cdrum': { const w = WHEEL_NAMES, c = checker.order; let k = w.indexOf(c[t.i]); do k = (k + 1) % w.length; while (c.includes(w[k])); c[t.i] = w[k]; checker.refresh(); sound.drumOn(); } break;
    case 'ckey': pressKey(t.i); break; case 'typex': openTypex(); break; case 'paper': openDesk(); break; case 'board': menuOn(true); break;
  }
}
function spinTarget(t, d) {
  if (!t) return false; if (t.type === 'drum' && model.drums[t.i].wheel) { if (run.mode === 'run') return true; setDrum(t.i, model.drums[t.i].set + d); paperSoon(); return true; }
  if (t.type === 'cdrum') { checker.set[t.i] = mod(checker.set[t.i] + d); checker.refresh(); sound.tick(); return true; } if (t.type === 'cring') { checker.ring[t.i] = mod(checker.ring[t.i] + d); checker.refresh(); sound.tick(); return true; } return false;
}
function toggleGate() { gateWant = gateWant ? 0 : 1; if (gateWant && me.x > -1.5 && me.x < .7 && me.z < -.4) { token++; busy = auto = false; go('works').catch(() => { }); } sound.thud(70, .25, .4); button('gate', gateWant); }

// ------------------------------------------------------------------ taking a drum apart
const studyG = new THREE.Group(), studyRot = { x: .35, y: -.6 }; cam.add(studyG);
function openStudy(w) { if (study) return closeStudy(); study = new DrumStudy(mats, w); studyG.add(study.root); studyG.position.set(0, .015, -.30); $('#study').hidden = false; document.body.classList.add('studying'); $('#explode').value = 0; studyRot.x = .35; studyRot.y = -.6; $('#study h2').textContent = `Drum for wheel ${w}`; $('#study p').textContent = 'Drag to turn it. Slide to take it apart.'; document.exitPointerLock?.(); hand = null; }
function closeStudy() { if (!study) return; studyG.remove(study.root); study.root.traverse(o => { if (o.isMesh && !o.isInstancedMesh && !Object.values(mats).includes(o.material)) o.geometry.dispose(); }); study = null; document.body.classList.remove('studying'); $('#study').hidden = true; }
$('#explode').oninput = e => { const v = +e.target.value; study?.explode(v); if (!study) return; const n = v < .05 ? null : study.parts[Math.min(4, Math.floor((v - .05) / .191))]; $('#study h2').textContent = n ? n.userData.name : `Drum for wheel ${study.wheel}`; $('#study p').textContent = n ? n.userData.note : 'Drag to turn it. Slide to take it apart.'; };
$('#study button').onclick = closeStudy;

// ------------------------------------------------------------------ dialogs
const letters = s => s.toUpperCase().replace(/Ä/g, 'AE').replace(/Ö/g, 'OE').replace(/Ü/g, 'UE').replace(/ß/gi, 'SS').replace(/[.,;!?]+\s*/g, 'X').replace(/[^A-Z]/g, '').replace(/X+$/, '');
const show = d => { document.exitPointerLock?.(); if (!d.open) d.showModal(); };
function openDesk() {
  const d = $('#desk'); d.innerHTML = `<div class="in"><button class="x" aria-label="Close">×</button><h2 id="deskh">Choose a message</h2><p>Each is enciphered on an Enigma with a fresh secret key. You get the ciphertext and a guess at how the message begins, which is all Bletchley had.</p>
  <div class="jobs"><button data-m="demo"><b>Weather report</b><span>The Bletchley rebuild’s demonstration message, with its historic menu. Stops at about 35 and 62 seconds</span></button><button data-m="nothing"><b>Nothing to report</b><span>25 letters, new key every time</span></button><button data-m="okw"><b>High Command bulletin</b><span>35 letters, new key every time</span></button><button data-m="attack"><b>Orders to a group</b><span>40 letters, new key every time</span></button></div>
  <h3>Write your own</h3><label for="own">Message, 20 to 60 letters</label><textarea id="own" maxlength="90" placeholder="Meet me at the old bridge at midnight and bring the maps"></textarea><p class="err" id="ownerr" role="alert"></p><button class="main" id="ownok">Encipher it and hand me the ciphertext</button>
  <h3>Enter a real intercept</h3><p class="note">Slide the crib until no letter sits over itself: an Enigma never enciphers a letter as itself.</p><div class="row"><div><label for="ct">Ciphertext</label><input id="ct" autocomplete="off" spellcheck="false"></div><div><label for="cr">Crib</label><input id="cr" autocomplete="off" spellcheck="false"></div></div><label for="sl">Position</label><input type="range" id="sl" min="0" max="0" value="0"><div class="slide" id="sv"></div><div class="row"><div><label for="w0">Wheel order, bank 1</label><input id="w0" value="I II III"></div><div><label for="w1">Bank 2</label><input id="w1" value="II V III"></div><div><label for="w2">Bank 3</label><input id="w2" value="IV I V"></div></div><p class="err" id="cterr" role="alert"></p><button class="main" id="ctok">Make a menu from it</button></div>`;
  const q = s => d.querySelector(s); q('.x').onclick = () => d.close();
  d.querySelectorAll('[data-m]').forEach(b => (b.onclick = () => { cancel(); const m = MESSAGES[b.dataset.m]; if (b.dataset.m === 'demo') demoJob(); else fresh(m, m.n); d.close(); toast('Machine cleared for a new job'); }));
  q('#ownok').onclick = () => { const t = letters(q('#own').value); if (t.length < 20 || t.length > 60) { q('#ownerr').textContent = `That comes to ${t.length} letters. It needs 20 to 60.`; return; } cancel(); if (!fresh({ title: 'Your message', mean: 'Your message, broken without the key.' , plain: t }, Math.min(20, Math.max(16, Math.round(t.length * .5))))) { q('#ownerr').textContent = 'The opening letters repeat too much to make a usable menu. Try a different start.'; return; } d.close(); };
  const slide = () => { const c = letters(q('#ct').value), r = letters(q('#cr').value), s = q('#sl'); s.max = Math.max(0, c.length - r.length); const at = Math.min(+s.value, +s.max), x = new Set(B.crashes(c, r, at)); q('#sv').innerHTML = c ? `${esc(c)}\n${' '.repeat(at)}${[...r].map((l, i) => x.has(i) ? `<i>${l}</i>` : l).join('')}` : ' '; return { c, r, at, x }; };
  for (const i of ['#ct', '#cr', '#sl']) q(i).oninput = slide; slide();
  q('#ctok').onclick = () => { const { c, r, at, x } = slide(), er = q('#cterr'), os = [0, 1, 2].map(i => q('#w' + i).value.toUpperCase().trim().split(/[\s,]+/)); if (r.length < 10 || c.length < r.length) { er.textContent = 'The crib needs at least ten letters and must fit inside the ciphertext.'; return; } if (x.size) { er.textContent = 'A letter sits over itself here, so this position is impossible. Slide it along.'; return; } if (!os.every(o => o.length === 3 && o.every(w => WHEELS[w]) && new Set(o).size === 3)) { er.textContent = 'Give each bank three different wheels, such as II V III.'; return; }
    const menu = B.makeMenu(c, r, at); try { B.plugging(menu, 0); } catch { er.textContent = 'This crib needs more commons than a bank has. Try a shorter crib.'; return; } cancel(); newJob({ title: 'Your intercept', cipher: c, crib: r, at, menu, mean: 'Decrypted with the recovered key.' }, os); d.close(); };
  show(d);
}
function fresh(m, n) { let s = null, best = 0; const t = performance.now(); for (let i = 0; i < 40 && (performance.now() - t < 500 || !s && performance.now() - t < 4000); i++) { const q = B.secretMessage(m.plain, Math.min(m.plain.length, 24, n + (i & 3))); if (!q) continue; const v = q.menu.letters.length + q.menu.loops * 2.4; if (v > best) { best = v; s = q; } } if (!s) return false; /* the strongest menu of several intercepts */ newJob({ title: m.title, mean: m.mean, plain: m.plain, cipher: s.cipher, crib: s.crib, at: 0, menu: s.menu }, B.candidateOrders(s.secret.order)); return true; }
function openTypex() {
  const d = $('#typex'), f = job.solved, k = f ? { order: f.s.order.join(' '), rings: f.key.rings, start: f.key.start, plugs: f.plugs.join(' ') } : { order: 'I II III', rings: 'AAA', start: 'AAA', plugs: '' };
  d.innerHTML = `<div class="in"><button class="x" aria-label="Close">×</button><h2 id="typexh">Typex</h2><p>${f ? 'Set from the stop you proved.' : 'No proved stop yet. You can still try a key by hand.'}</p><label for="to">Wheel order</label><input id="to" value="${k.order}"><div class="row"><div><label for="tr">Rings</label><input id="tr" maxlength="3" value="${k.rings}"></div><div><label for="ts">Start</label><input id="ts" maxlength="3" value="${k.start}"></div></div><label for="tp">Steckers</label><input id="tp" value="${k.plugs}"><label for="tm">Ciphertext</label><textarea id="tm">${esc(job.cipher.slice(job.at))}</textarea><div class="row"><button id="tdn">Right ring back</button><button id="tup">Right ring on</button></div><p class="note">If the text turns to nonsense partway, the middle wheel turned over in the wrong place. Move the right-hand ring.</p><div class="slide" id="tout"></div><p class="err" id="terr" role="alert"></p><button class="main" id="tok">Type the message</button></div>`;
  const q = s => d.querySelector(s); q('.x').onclick = () => d.close();
  const calc = () => { try { const order = q('#to').value.toUpperCase().trim().split(/[\s,]+/), rings = letters(q('#tr').value + ' ').padEnd(3, 'A').slice(0, 3), start = letters(q('#ts').value + ' ').padEnd(3, 'A').slice(0, 3), plugs = q('#tp').value.toUpperCase().split(/[\s,/]+/).filter(Boolean); if (order.length !== 3 || !order.every(w => WHEELS[w])) throw 0; if (!plugs.every(p => /^[A-Z]{2}$/.test(p)) || new Set(plugs.join('')).size !== plugs.length * 2) throw 1; const t = new Enigma({ order, rings: raw(q('#tr').value), start: raw(q('#ts').value), plugs }).text(raw(q('#tm').value, 0)); q('#tout').textContent = t || ' '; q('#terr').textContent = ''; return t; } catch (e) { q('#terr').textContent = e === 1 ? 'Steckers go in pairs, and no letter can appear twice.' : 'Give three wheels, such as II V III.'; return null; } };
  const raw = (v, n = 3) => { const s = v.toUpperCase().replace(/[^A-Z]/g, ''); return n ? s.padEnd(n, 'A').slice(0, n) : s; }, slip = n => { for (const i of ['#tr', '#ts']) { const v = [...raw(q(i).value)]; v[2] = AZ[mod(L(v[2]) + n)]; q(i).value = v.join(''); } calc(); sound.tick(); };
  for (const i of ['#to', '#tr', '#ts', '#tp', '#tm']) q(i).oninput = calc; q('#tup').onclick = () => slip(1); q('#tdn').onclick = () => slip(-1); calc();
  q('#tok').onclick = async () => { const t = calc(); if (!t) return; const src = raw(q('#tm').value, 0); d.close(); token++; busy = true; try { await go('typex'); let o = ''; for (let i = 0; i < src.length; i++) { typex.key(src[i], true); sound.print(); o += t[i]; typex.tape(o.replace(/(.{5})/g, '$1 ')); strip(o, null); await wait(.09); typex.key(src[i], false); await wait(.05); } finished(o); } catch (e) { if (!(e instanceof Cancel)) throw e; } finally { busy = false; renderPaper(); } };
  show(d);
}
function openHelp() {
  const d = $('#help'); d.innerHTML = `<div class="in"><button class="x" aria-label="Close">×</button><h2 id="helph">How it works</h2><p>An Enigma’s plugboard swapped letters in pairs, called steckers. Guess one swap, feed current in at that letter, and the Bombe spreads every consequence of the guess through twelve scramblers and Gordon Welchman’s diagonal board. If the guess leads to a contradiction, the current floods all 26 wires and the drums turn on. If it does not, relays stay open and the machine stops: a possible key.</p>
  <h3>Controls</h3><table><tr><td>W A S D</td><td>Walk. Hold Shift to hurry</td></tr><tr><td>Mouse, click</td><td>Look, use. Esc frees the pointer, then you can point and drag instead</td></tr><tr><td>Mouse wheel</td><td>Turn the drum or ring you are looking at</td></tr><tr><td>Right button, or Z</td><td>Lean in for a close look</td></tr><tr><td>F / P</td><td>Have the current step, or the whole job, done for you</td></tr><tr><td>E</td><td>Take a drum apart</td></tr><tr><td>G / X / L</td><td>Swing the gate, see through the cabinet, show live current</td></tr><tr><td>1 to 7</td><td>Walk to each part of the room</td></tr><tr><td>T / U</td><td>Change running speed, hide the panels</td></tr></table>
  <label for="vol">Sound</label><input id="vol" type="range" min="0" max="1" step=".01" value="${sound.vol}"><label for="ql">Picture</label><select id="ql"><option value="2">Full: contact shadows and glow</option><option value="1">Lighter</option><option value="0">Fastest</option></select>
  <h3>What is authentic</h3><p>This is the 39-point type of three-wheel Bombe that was rebuilt at Bletchley Park. The fast drums turn at 97.5 rpm; each cycle tests 26 positions, then carries, 65 times a minute, so all 17,576 positions take 10.4 minutes at real time. Drum colours, jack layout, switches, worm drives, oilers, relay racks and the indicator follow photographs of the rebuild and the 1944 US 6812 Division report. Some small internal parts and exact dimensions are my best reading of photographs, not of the original drawings.</p><p>Sources: <a href="https://codesandciphers.org.uk/documents/bmbrpt/bmbpg074.htm">6812 Bombe Report</a>, <a href="https://www.tnmoc.org/bh-11-bombe-speed">National Museum of Computing</a>, <a href="https://museum.cs.auckland.ac.nz/rutherfordjournal/article030108.html">Rutherford Journal</a>, <a href="https://www.lysator.liu.se/~koma/turingbombe">Turing Bombe tutorial</a>. Brick, floor and wood textures: Poly Haven, CC0.</p></div>`;
  d.querySelector('.x').onclick = () => d.close(); d.querySelector('#vol').oninput = e => (sound.volume = +e.target.value); const s = d.querySelector('#ql'); s.value = quality; s.onchange = () => { setQuality(+s.value); pinned = true; }; show(d);
}
function setQuality(q) { quality = q; gtao.enabled = q > 1; bloom.enabled = q > 0; ratio = Math.min(devicePixelRatio || 1, [1, 1.25, 1.75][q]); resize(); }

// ------------------------------------------------------------------ input
const keys = {}, button = (n, on) => document.querySelector(`#dash [data-do=${n}]`)?.classList.toggle('on', !!on);
function menuOn(v = $('#menu').hidden) { $('#menu').hidden = !v; button('menu', v); if (v) sound.paper(); }
function setX(v = !xray) { xray = v; const m = mats.crackle; m.transparent = v; m.opacity = v ? .07 : 1; m.depthWrite = !v; m.needsUpdate = true; for (const k of [machine.shellMeshes.crackle]) k.castShadow = !v; const p = mats.bakelite; p.transparent = v; p.opacity = v ? .14 : 1; p.depthWrite = !v; p.needsUpdate = true; mats.redboard.transparent = v; mats.redboard.opacity = v ? .18 : 1; mats.redboard.needsUpdate = true; button('xray', v); redraw(); }
function setLive(v = !liveOn) { liveOn = v; button('live', v); if (!v) { cables.list.forEach(c => (c.mat.emissiveIntensity = 0)); document.querySelectorAll('[data-live]').forEach(e => e.setAttribute('stroke-dasharray', '0 200')); } else { menuOn(true); toast('Orange shows how many of each cable’s 26 wires are live'); } }
function setSpeed(i) { run.speed = SPEEDS[i][0]; document.querySelectorAll('#speeds button').forEach((b, k) => b.classList.toggle('on', k === i)); }
const DO = { menu: () => menuOn(), gate: toggleGate, xray: () => setX(), live: () => setLive(), new: openDesk, help: openHelp, more: (v = $('#tray').hidden) => { $('#tray').hidden = !v; button('more', v); }, bare: () => { const b = document.body.classList.toggle('bare'); if (b) toast('Panels hidden. Press U to bring them back.'); } };
document.querySelectorAll('#dash [data-do]').forEach(b => (b.onclick = () => DO[b.dataset.do]())); $('#menufold').onclick = () => menuOn(false); $('#cardfold').onclick = e => { e.target.textContent = $('#card').classList.toggle('folded') ? '+' : '–'; }; $('#assist').onclick = assist; $('#auto').onclick = runAll; $('#strip button').onclick = () => { strip(null); };
$('#stops').onclick = e => { const b = e.target.closest('button'); if (!b) return; const s = job.stops[+b.dataset.i]; if (!s.order) return; cancel(); beginCheck(s); go('checker').catch(() => { }); };
$('#speeds').innerHTML = SPEEDS.map(([, n], i) => `<button data-i="${i}">${n}</button>`).join(''); $('#speeds').onclick = e => { const b = e.target.closest('button'); if (b) setSpeed(+b.dataset.i); }; setSpeed(0);
const PL = ['front', 'rack', 'rear', 'works', 'controls', 'checker', 'typex']; $('#places').innerHTML = PL.map((p, i) => `<button data-p="${p}">${PLACES[p].n} <kbd>${i + 1}</kbd></button>`).join(''); $('#places').onclick = e => { const b = e.target.closest('button'); if (b) { DO.more(false); station(b.dataset.p); } };
function station(p) { if (p === 'works' && !gateWant) toggleGate(); if (p === 'rear' && gateWant) toggleGate(); visit(p); }
const typing = () => /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName) && document.activeElement.id !== 'explode', open = () => document.querySelector('dialog[open]');
addEventListener('keydown', e => {
  if (!playing || typing() || open() || e.ctrlKey || e.metaKey || e.altKey) return; keys[e.code] = true; if (e.repeat) return;
  const k = { KeyF: assist, KeyP: runAll, KeyM: DO.menu, KeyG: toggleGate, KeyX: DO.xray, KeyL: DO.live, KeyN: openDesk, KeyH: openHelp, KeyU: () => DO.bare(), KeyT: () => setSpeed((SPEEDS.findIndex(s => s[0] === run.speed) + 1) % 4), KeyE: () => { if (study) closeStudy(); else { const w = hand || (aimed?.type === 'drum' && model.drums[aimed.i].wheel) || (aimed?.type === 'rack' && aimed.wheel); if (w) openStudy(w); else toast('Look at a drum first.'); } } }[e.code];
  if (k) { e.preventDefault(); k(); } else if (/^Digit[1-7]$/.test(e.code)) station(PL[+e.code[5] - 1]); if (/^Arrow|Space/.test(e.code)) e.preventDefault();
});
addEventListener('keyup', e => (keys[e.code] = false)); addEventListener('blur', () => { for (const k in keys) keys[k] = false; });
let drag = null; const look = (dx, dy) => { const s = .0021 * (1 - me.zoom * .62); if (study) { studyRot.y += dx * .008; studyRot.x = clamp(studyRot.x + dy * .008, -1.5, 1.5); return; } if (me.path && auto) return; me.yaw -= dx * s; me.pitch = clamp(me.pitch - dy * s, -1.5, 1.5); };
function lock() { if (!lockOK || study) return; try { const p = canvas.requestPointerLock?.(); p?.catch?.(() => { lockOK = false; }); if (!canvas.requestPointerLock) lockOK = false; } catch { lockOK = false; } }
document.addEventListener('pointerlockchange', () => { locked = document.pointerLockElement === canvas; $('#cross').hidden = !locked; if (locked) { lockOK = true; if (!me.told) { me.told = true; toast('Look with the mouse, walk with W A S D. Esc frees the mouse for the buttons.', 5000); } } }); document.addEventListener('pointerlockerror', () => (lockOK = false));
canvas.addEventListener('pointerdown', e => { if (!playing) return; if (!$('#tray').hidden) DO.more(false); document.activeElement?.blur?.(); if (e.button === 2) { me.lean = true; return; } if (locked) { if (e.button === 0) act(aimed, e.shiftKey); return; } mouse.set(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2); drag = { x: e.clientX, y: e.clientY, m: 0, id: e.pointerId, touch: e.pointerType === 'touch', walk: e.pointerType === 'touch' && e.clientX < innerWidth * .35 && e.clientY > innerHeight * .45 }; canvas.setPointerCapture?.(e.pointerId); });
canvas.addEventListener('pointermove', e => { if (locked) { look(e.movementX, e.movementY); return; } if (!drag || drag.walk) { if (drag?.walk) { me.tx = clamp((e.clientX - drag.x) / 50, -1, 1); me.tz = clamp((e.clientY - drag.y) / 50, -1, 1); } else mouse.set(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2); return; } const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.m += Math.abs(dx) + Math.abs(dy); drag.x = e.clientX; drag.y = e.clientY; if (drag.m > 5) look(-dx * 1.5 * (study ? -1 : 1), -dy * 1.5 * (study ? -1 : 1)); });
addEventListener('pointerup', e => { if (e.button === 2) me.lean = false; if (aimed?.type === 'ckey' || checker?.down !== undefined) setTimeout(() => { if (!busy) checker?.release(); }, 380); if (!drag || e.target !== canvas) { drag = null; return; } const d = drag; drag = null; me.tx = me.tz = 0; if (locked || study || d.m > 5) return; aimed = pick(); if (aimed && (!lockOK || aimed.type !== 'info')) act(aimed, e.shiftKey); else if (!d.touch) lock(); });
canvas.addEventListener('contextmenu', e => e.preventDefault()); canvas.addEventListener('wheel', e => { if (!playing) return; e.preventDefault(); if (study) { const i = $('#explode'); i.value = clamp(+i.value + Math.sign(e.deltaY) * .06, 0, 1); i.oninput({ target: i }); return; } if (Math.abs(e.deltaY) < 2) return; const t = performance.now(); if (t - (me.wt || 0) < 45) return; me.wt = t; spinTarget(aimed, e.deltaY > 0 ? 1 : -1); }, { passive: false });
addEventListener('resize', () => composer && resize());

// ------------------------------------------------------------------ frame
const heldG = new THREE.Group(); cam.add(heldG); heldG.position.set(.20, -.135, -.36); heldG.rotation.set(-.35, -.55, .25); let heldSet, heldNow = null;
const bank = i => (i < 0 ? 0 : i), liveBuf = []; let relayKey = '';
function electrics() {                              // relays and glowing cables show the point being sensed now
  const c = cyc(), t = Math.floor(phase()), sensing = t < 26 && (run.mode === 'run' || run.hit), seeRel = machine.gateOpen > .1 || xray; if (!seeRel && !liveOn) return; if (c >= B.CYCLES) return;
  const st = new Uint8Array(130); let key = ''; const nets = {};
  for (let k = 0; k < 4; k++) { if (!model.armed(k) || !(sensing || liveOn)) continue; const r = model.trace(k, c, Math.min(25, t)); if (sensing) for (let i = 0; i < 26; i++) st[k * 26 + i] = r[i]; if (liveOn && k < 3) for (let j = 0; j < model.nNets; j++) { let n = 0; for (let i = 0; i < 26; i++) n += model.live[j * 26 + i]; if (n) nets[j] = n; } }
  if (run.hit && run.mode !== 'run') for (let i = 0; i < 26; i++) st[104 + i] = 1; if (seeRel) for (let i = 0; i < 130; i++) if (st[i] !== liveBuf[i]) { liveBuf[i] = st[i]; machine.armature(i, st[i]); }
  if (liveOn && model.netOf) { for (const v of cables.list) { const n = nets[model.netOf[v.a]] || 0; v.mat.emissiveIntensity += ((n / 26) * .6 - v.mat.emissiveIntensity) * .5; } if (!$('#menu').hidden) document.querySelectorAll('[data-live]').forEach(e => { const n = nets[model.netOf[`D0.${e.dataset.live}`]] || 0, q = 2 * Math.PI * 17.5; e.setAttribute('stroke-dasharray', `${n / 26 * q} ${q}`); }); }
}
let last = 0, playing = false, idleT = 0, slow = 0, pinned = false, frames = 0;
function update(dt) {
  clockT += dt; for (const w of [...tweens]) { w.t = Math.min(1, w.t + dt / w.d); w.f(w.t); if (w.t >= 1) tweens.splice(tweens.indexOf(w), 1); }
  // walking
  if (playing && !me.path && !open() && !study) {
    let fx = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0) + (me.tx || 0), fz = (keys.KeyS || keys.ArrowDown ? 1 : 0) - (keys.KeyW || keys.ArrowUp ? 1 : 0) + (me.tz || 0); const m = Math.hypot(fx, fz); if (m > 1) { fx /= m; fz /= m; } if (m > .1) { if (auto || busy) cancel(); me.sit = 0; }
    const sp = keys.ShiftLeft || keys.ShiftRight ? 2.9 : 1.6, s = Math.sin(me.yaw), c = Math.cos(me.yaw), tx = (fx * c + fz * s) * sp, tz = (-fx * s + fz * c) * sp, k = 1 - Math.exp(-dt * 11); me.vx += (tx - me.vx) * k; me.vz += (tz - me.vz) * k; let nx = clamp(me.x + me.vx * dt, ROOM.x0 + .35, ROOM.x1 - .35), nz = clamp(me.z + me.vz * dt, ROOM.z0 + .30, ROOM.z1 - .35);
    for (const [a, b, c2, d] of boxes()) { const R = -.02; if (nx > a - R && nx < b + R && nz > c2 - R && nz < d + R) { const px = Math.min(nx - a, b - nx), pz = Math.min(nz - c2, d - nz); if (px < pz) nx = nx - a < b - nx ? a - R : b + R; else nz = nz - c2 < d - nz ? c2 - R : d + R; } }
    const v = Math.hypot(nx - me.x, nz - me.z); me.x = nx; me.z = nz; const pb = me.bob; me.bob += v * 4.6; if (Math.floor(pb / Math.PI) !== Math.floor(me.bob / Math.PI) && v > .002) sound.step(); if (!me.sit) me.y += (1.62 - me.y) * (1 - Math.exp(-dt * 6));
  }
  me.zoom += ((me.lean || keys.KeyZ ? 1 : 0) - me.zoom) * (1 - Math.exp(-dt * 10)); const fov = (cam.aspect < 1 ? 74 : 60) - me.zoom * 38; if (Math.abs(cam.fov - fov) > .01) { cam.fov = fov; cam.updateProjectionMatrix(); }
  if (playing) { cam.position.set(me.x, me.y + Math.sin(me.bob * 2) * .009 * (me.path ? 0 : 1), me.z); cam.rotation.set(me.pitch, me.yaw, 0); } else { idleT += dt; const a = Math.sin(idleT * .07) * .16; cam.position.set(1.55 + a * 1.4, 1.52, 2.35 - a * .5); cam.lookAt(-.42, 1.13, .1); }
  cam.updateMatrixWorld();
  // machine
  const adv = stepMachine(dt), c = Math.min(cyc(), B.CYCLES - 1), ph = phase(), q = clamp((ph - 28) / 7, 0, 1), roll = ease(q), mid = c + (model.carry ? roll : 0), slowE = c % 26 === 25 ? roll : 0; let top = run.pts, bl = adv / 26;
  if (run.mode === 'braking') { const e = 1 - (1 - run.over) ** 2.2; top += 26 * e; bl = (1 - run.over) * .03 * Math.min(3, run.speed); }
  machine.pose({ top, mid, slow: Math.floor(c / 26) + slowE, stroke: Math.sin(q * Math.PI), strokeSlow: c % 26 === 25 ? Math.sin(q * Math.PI) : 0, cyc: ph / 39 }, model, bl); machine.motor(run.turns);
  if (Math.abs(machine.gateOpen - gateWant) > .001) { machine.setGate(clamp(machine.gateOpen + Math.sign(gateWant - machine.gateOpen) * dt / 1.5, 0, 1)); redraw(2, 0); }
  electrics();
  // hand, aim, beacon
  if (hand !== heldNow) { heldNow = hand; if (hand) { heldSet.colour(0, WHEELS[hand].colour); heldSet.set(0, M4(0, 0, -.036), letterAngle(25), 0); } else heldSet.hide(0); } heldG.position.y = -.135 + Math.sin(me.bob * 2) * .004; if (study) { studyG.rotation.set(studyRot.x, studyRot.y, 0); }
  if (looseJack) { const h = new V3(.05, -.10, -.34).applyMatrix4(cam.matrixWorld); machine.gateIn.worldToLocal(h); cables.loose(looseJack, h); }
  if (playing) {
    aimed = study || open() || (!$('#strip').hidden && busy) || (me.path && busy) ? null : pick(); const A = $('#aim'), show = !!aimed; A.hidden = !show; $('#cross').classList.toggle('hit', show && aimed.type !== 'info'); if (show) { const [a, b] = describe(aimed), h = `<b>${esc(a)}</b><span>${esc(b || '')}</span>`; if (A.innerHTML !== h && A._h !== h) { A.innerHTML = h; A._h = h; } } canvas.style.cursor = show && aimed.type !== 'info' ? 'pointer' : 'default'; beacon(); readout();
    const dx = me.x, dz = me.z, dist = Math.hypot(Math.max(0, Math.abs(dx) - 1), dz), pan = clamp((-dx * Math.cos(me.yaw) + dz * Math.sin(me.yaw)) / 3, -.7, .7); sound.update({ motor: run.rpm, clutch: run.clutch, speed: run.speed, sensing: ph < 26, near: 1 / (1 + dist * .32), pan });
  }
  room.dust.material.uniforms.t.value = clockT; grade.uniforms.t.value = clockT % 7; room.clock(); shadows(); const all = xray || machine.gateOpen > 0 || renderer.shadowMap.needsUpdate; machine.cull(all || cam.position.z > ZR, all || cam.position.z < ZF);
}
const SPOT = { rack: [-3.9, 1.95, -1.05], front: [-.1, 2.06, .36], rear: [-.1, 1.95, -.40], controls: [1.08, 1.80, 0], checker: [3.5, 1.16, .18], typex: [3.5, 1.30, 2.32] };
function beacon() {
  const b = $('#beacon'), P = job && !busy && now < 7 && progressCache(); if (!P || study || open()) { b.hidden = true; return; } const key = now === 0 && hand ? 'front' : P[now][4], v = new V3(...SPOT[key]).project(cam), d = Math.hypot(me.x - SPOT[key][0], me.z - SPOT[key][2]);
  if (d < 1.9 && v.z < 1 && Math.abs(v.x) < 1) { b.hidden = true; return; } b.hidden = false; let x = v.x, y = v.y; if (v.z > 1) { x = x > 0 ? -.9 : .9; y = 0; } x = clamp(x, -.93, .93); y = clamp(y, -.5, .80); b.style.transform = `translate(-50%,-100%) translate(${(x + 1) / 2 * innerWidth}px,${(1 - y) / 2 * innerHeight}px)`; b.lastElementChild.textContent = now === 0 && hand ? 'Fit it here' : P[now][0];
}
let pc = null, pcT = -1; const progressCache = () => { if (clockT - pcT > .4) { pc = progress(); pcT = clockT; if (pc.findIndex(p => !p[2]) !== now && !(now === 7 && pc.every(p => p[2]))) renderPaper(); } return pc; };
let rd = ''; function readout() {
  const c = Math.min(cyc(), B.CYCLES - 1), t = Math.min(25, Math.floor(phase())), ind = model.indicator(c, t).join(''), n = c * 26 + t, S = { idle: run.motor ? 'Motor running, clutch out' : 'At rest', run: `Position ${(n + 1).toLocaleString('en-GB')} of 17,576`, braking: 'Stopping', stopped: 'Stopped: possible key', done: 'Run complete' }[run.mode], h = `<b>${ind}${run.hit && run.mode === 'stopped' ? ' : ' + run.hit.hits[0].letters.join('') : ''}</b><span>${S}</span>`; if (h !== rd) { rd = h; $('#state').innerHTML = h; }
}
function adapt(ms) { if (pinned || DEV) return; frames++; slow += (ms - slow) * .04; if (frames < 90) return; if (slow > 27 && (ratio > .85 || quality)) { frames = 30; if (ratio > 1.05) { ratio = Math.max(1, ratio * .85); resize(); } else if (quality) { const r = ratio; setQuality(quality - 1); ratio = Math.min(r, ratio); resize(); } else { ratio = Math.max(.8, ratio * .9); resize(); } } }
// if a graphics card still paints large areas pure black, drop the effects one by one until the picture comes back
const eye = document.createElement('canvas'); eye.width = 48; eye.height = 30; const eyeC = eye.getContext('2d', { willReadFrequently: true }); let looks = 0, lookAt = 0;
function blackness() { eyeC.drawImage(canvas, 0, 0, 48, 30); const d = eyeC.getImageData(0, 0, 48, 30).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] < 4 && d[i + 1] < 4 && d[i + 2] < 4) n++; return n / 1440; }
function watchdog(t) { if (looks > 40 || t < lookAt || !quality) return; lookAt = t + 1500; looks++; if (blackness() > .3) { setQuality(quality - 1); pinned = true; lookAt = t + 300; } }
function frame(t) { requestAnimationFrame(frame); const ms = t - last; last = t; if (document.hidden) return; update(Math.min(.05, ms / 1000)); composer.render(); watchdog(t); adapt(Math.min(ms, 200)); }

// ------------------------------------------------------------------ start
async function boot() {
  const say = s => { $('#load').textContent = s; return paint(); }; const mgr = new THREE.LoadingManager(), loader = new THREE.TextureLoader(mgr), ready = new Promise(r => { mgr.onLoad = r; mgr.onError = r; });
  await say('Mixing paint and bakelite…'); mats = materials(loader); await Promise.race([document.fonts.load('700 40px "Cabin"').catch(() => { }), new Promise(r => setTimeout(r, 2500))]); await say('Building the hut…'); room = buildRoom(scene, mats, loader); pipeline(); scene.traverse(o => { if (o.material === room.cone) o.userData.noAO = true; });
  await say('Cutting 108 drums, 36 worm wheels and 231 jacks…'); machine = new Machine(mats, scene); await say('Fitting out the benches…'); rack = new Rack(scene, mats); checker = new Checker(scene, mats); typex = new Typex(scene, mats); cables = new Cables(machine.gateIn, mats);
  { const { DrumSet } = await import('./machine.js'); heldSet = new DrumSet(1, heldG, mats); }
  room.lights.forEach(l => (l.shadow.autoUpdate = false)); buildTargets(); demoJob(); setQuality(2); await Promise.race([ready, new Promise(r => setTimeout(r, 9000))]);
  await say('Letting in the light…'); redraw(); clockT = 1; shadows(); const pm = new THREE.PMREMGenerator(renderer), tm = renderer.toneMapping; room.dust.visible = false; const env = pm.fromScene(scene, .012, .05, 20, { size: 256, position: new V3(.5, 1.45, 1.75) }); scene.environment = env.texture; scene.environmentIntensity = .95; room.dust.visible = true; renderer.toneMapping = tm; redraw();
  // dress the machine for the opening view, then hand it over empty
  job.plan.forEach((j, b) => { if (b === 2) return; j.settings.forEach((s, i) => { for (let r = 0; r < 3; r++) Object.assign(model.drums[(b * 12 + i) * 3 + r], { wheel: j.order[r], set: s[r], fresh: true }); }); }); const last3 = job.plan[2]; last3.settings.forEach((s, i) => { if (i < 7) for (let r = 0; r < 3; r++) Object.assign(model.drums[(24 + i) * 3 + r], { wheel: last3.order[r], set: s[r], fresh: true }); }); model.touch(); run.demo = true;
  update(.016); await say('Ready'); $('#enter').disabled = $('#watch').disabled = false; if (!DEV) requestAnimationFrame(t => { last = t; frame(t); });
}
function begin(all) { sound.start(); $('#start').hidden = true; playing = true; for (const i of ['#card', '#dash']) $(i).hidden = false; if (run.demo) { run.demo = false; clearMachine(); } menuOn(innerWidth > 1500); renderPaper(); if (all) runAll(); else { lock(); go('front').catch(() => { }); } }
$('#enter').onclick = () => begin(false); $('#watch').onclick = () => begin(true);
boot().catch(e => { console.error(e); $('#load').textContent = 'This browser could not start the 3D view: ' + e.message; });
if (DEV) window.dev = { update, render: () => composer.render(), me, run, get job() { return job; }, model, get machine() { return machine; }, begin, assist, runAll, doStep, go, PLACES, setX, setLive, toggleGate, openStudy, renderer, setQuality, get cables() { return cables; }, checker: () => checker, setSpeed, blackness, pick, act, get aimed() { return aimed; }, targets, describe, scene, cam, get now() { return now; }, press, openDesk, openTypex, fresh, MESSAGES };
