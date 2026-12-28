// Page logic: loading, camera, controls, clock and read-outs.
import * as THREE from '../vendor/three.module.js';
import { City, PX, PZ, CITY_R } from './city.js';
import { Renderer } from './render.js';
import { Sim } from './sim.js';
import { Audio } from './audio.js';
import { ARSENAL, Blast, fmtYield, CAL, PSI, C0, clamp, smooth, windBehind, eardrum, lungDeath, paneBreak, reflectedPressure } from './physics.js';

const $ = id => document.getElementById(id), { hypot, sin, cos, min, max, abs, PI, exp, log, pow, round } = Math;
const wait = ms => new Promise(r => setTimeout(r, ms)), nf = n => Math.round(n).toLocaleString('en-US');
const dist = m => m < 1000 ? nf(m) + ' m' : (m / 1000).toFixed(m < 1e4 ? 1 : 0) + ' km';
const store = { get(k, d) { try { return localStorage.getItem('doomtown.' + k) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('doomtown.' + k, v); } catch { /* private mode */ } } };
const fail = m => { $('load').hidden = true; $('fail').hidden = false; $('failT').textContent = m; };
let city, R, S, A, cam;
const st = { w: null, x: 0, z: -28, auto: true, rate: 1, paused: false, rings: true, yaw: 0, pitch: 0, fly: null, keys: new Set(), stick: [0, 0], q: 'auto', time: 'day', pre: null, last: null, drops: 0, exT: 1 };
const RATES = [.01, .02, .05, .1, .25, .5, 1, 2, 4, 8, 16, 30, 60];

async function boot() {
  const bar = (k, t) => { $('loadB').firstChild.style.width = k * 100 + '%'; if (t) $('loadT').textContent = t; }; await wait(30);
  try { city = new City(); bar(.25); await wait(10); R = new Renderer($('gl'), city); } catch (e) { console.error(e); return fail(/float/.test(e.message) ? 'Your graphics chip cannot draw to floating-point textures, which the lighting needs. A recent phone or any computer from the last ten years should work.' : 'The browser could not start 3D graphics. Check that hardware acceleration is switched on in the browser settings, then reload.'); }
  cam = R.cam; A = new Audio(); S = new Sim(city, R, { audio: A, onLog: addLog }); A.sim = S; resize(); setTime('day'); S.sync();
  // Shaders are compiled in the background so the page never freezes on them.
  bar(.4, 'Preparing the light and smoke'); const jobs = [[R.scene, cam, R.gb], [R.fx, cam, null]]; for (const k of ['pAO', 'pL', 'pV', 'pVU', 'pT', 'pD', 'pE', 'pU', 'pF']) { const s = new THREE.Scene(), m = new THREE.Mesh(R.quad.geometry, R[k]); m.frustumCulled = false; s.add(m); jobs.push([s, R.qc, null]); }
  let n = 0; const vis = []; R.scene.traverse(o => { if (o.isMesh && !o.visible) { vis.push(o); o.visible = true; } }); await Promise.race([Promise.all(jobs.map(async ([s, c]) => { try { await R.r.compileAsync(s, c); } catch (e) { console.warn(e); } bar(.4 + .55 * ++n / jobs.length); })), wait(60000)]); for (const o of vis) o.visible = false;
  buildRail(); wire(); pick(ARSENAL.find(w => w.id === store.get('w', 'mk84')) || ARSENAL[3], true); R.gl.canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); fail('The graphics chip stopped responding. Reload the page, and pick Low picture quality in Settings if it happens again.'); });
  bar(1); $('ui').hidden = false; last = performance.now(); requestAnimationFrame(loop); await wait(120); $('load').style.opacity = 0; await wait(650); $('load').hidden = true; window.__ready = true;
}

// ------------------------------------------------------------------ choosing a bomb
const glyph = kg => round(clamp(9 + (log(kg) + 1.5) * 1.28, 8, 42));
function buildRail() {
  const rail = $('rail'), short = { grenade: 'Hand grenade', shell: 'Artillery shell', mk82: '500 lb bomb', mk84: '2,000 lb bomb', moab: 'MOAB', beirut: 'Beirut 2020', davy: 'Davy Crockett', hiroshima: 'Hiroshima', nagasaki: 'Nagasaki', w87: 'W87 warhead', b83: 'B83 H-bomb', bravo: 'Castle Bravo', tsar: 'Tsar Bomba' };
  for (const w of [...ARSENAL, { id: 'custom', kg: 1e7, name: 'Your own bomb' }]) { const b = document.createElement('button'); b.setAttribute('role', 'option'); b.dataset.id = w.id; const i = document.createElement('i'), s = document.createElement('span'), y = document.createElement('small'); i.style.width = i.style.height = glyph(w.kg) + 'px'; if (w.id === 'custom') { i.style.background = 'none'; i.style.border = '2px dashed currentColor'; i.style.width = i.style.height = '30px'; } s.textContent = short[w.id] || 'Your own'; y.textContent = w.id === 'custom' ? 'Any size' : fmtYield(w.kg); b.append(i, s, y); b.onclick = () => pick(w.id === 'custom' ? customW() : w); rail.append(b); }
}
const cust = { y: 7, h: .4, n: 1 };
function customW() { const kg = pow(10, cust.y), k = kg / 1e6, H = cust.h * cust.h * min(1e4, cust.n ? 2600 * pow(k, 1 / 3) : 12 * pow(kg, 1 / 3)); return { id: 'custom', name: 'Your own bomb', kg, nuclear: !!cust.n, hob: round(H), note: cust.n ? 'Nuclear' : 'Conventional' }; }
function pick(w, first) {
  st.w = w; for (const b of $('rail').children) { const on = b.dataset.id === w.id; b.setAttribute('aria-selected', on); if (on) b.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } $('custom').hidden = w.id !== 'custom'; if (w.id === 'custom') { $('cYo').textContent = fmtYield(w.kg); $('cHo').textContent = w.hob ? dist(w.hob) : 'On the ground'; } else store.set('w', w.id);
  $('wN').textContent = w.name; $('wD').textContent = `${w.note}. ${w.id === 'custom' ? fmtYield(w.kg) + '. ' : ''}${w.hob > 3 && w.id === 'custom' ? 'Bursts at ' + dist(w.hob) + '. ' : ''}`; if (first || w.id !== 'custom') { st.x = w.kg < 1 ? 13 : 4; st.z = w.kg < 1 ? 24 : -24; } fresh(); if (w.id !== 'custom' || first) view('best', first);
}
function fresh() { st.pre = new Blast({ humidity: .7, ...st.w }, st.x, st.z); rings = null; hereT = 0; }

// ------------------------------------------------------------------ where to watch from
const seats = { grenade: [11, 1.7], shell: [38, 1.7], mk82: [48, 1.8], mk84: [82, 2.4], moab: [250, 34], beirut: [980, 470], davy: [600, 385], hiroshima: [3300, 330], nagasaki: [3700, 380], w87: [8800, 650], b83: [13500, 900], bravo: [30000, 2100], tsar: [44000, 3400] };
function view(v, jump) {
  const b = st.pre, w = st.w, { x, z } = st; let p, l, r, h; const psi = q => b.radiusFor(b.peak, q * PSI);
  if (v === 'best') { [r, h] = seats[w.id] || (b.nuclear ? [3300 * pow(b.kt / 15, .42), 330 * pow(b.kt / 15, .4)] : [clamp(11 * pow(w.kg, .33), 10, 2000), clamp(pow(w.kg, .4), 1.7, 160)]); const av = round(x / PX) * PX; p = r < 20 ? [x - 4, h, z + r] : r < 2500 ? [abs(x - av) < 14 ? av : x, h, z + r] : [x - .62 * r, h, z + .78 * r]; l = [x, b.nuclear ? max(w.hob, b.fbMax) * (w.hob > 100 ? 1.25 : 1.7) + (r > 6000 ? r * .1 : 0) : r < 100 ? 1.7 + r * .035 : r * .05, z]; }
  if (v === 'street') { r = clamp(psi(2.5), 14, CITY_R * .82); p = [round(x / PX) * PX, 1.75, z + r]; l = [x, 1.7 + min(r * .12, max(b.w.hob * 1.1, r * .06)), z]; }
  if (v === 'roof') { r = clamp(psi(2), 40, 2600); let c = null, s = 1e9; for (const q of city.b) { if (q.gone || q.h < 45) continue; const e = abs(hypot(q.x - x, q.z - z) - r) - q.h * .8 + (q.z < z ? 200 : 0); if (e < s) { s = e; c = q; } } const d = hypot(c.x - x, c.z - z) || 1; p = [c.x + (x - c.x) / d * c.w * .3, c.h + 2.2, c.z + (z - c.z) / d * c.d * .3]; l = [x, b.nuclear ? max(w.hob, 60) : 0, z]; }
  if (v === 'zero') { p = [abs(x - round(x / PX) * PX) < 14 ? round(x / PX) * PX : x + 4, 1.75, z + 9]; l = [x, w.hob > 20 ? w.hob * .02 + 4 : 1.2, z]; }
  if (v === 'far') { r = b.nuclear ? clamp(psi(.45), 9000, 70000) : clamp(psi(.12), 300, 6000); p = [x - r * .62, b.nuclear ? 420 + r * .05 : 60 + r * .12, z + r * .78]; l = [x, r * (b.nuclear ? .16 : .02), z]; }
  p[1] = max(p[1], city.height(p[0], p[2]) + 1.7); S.populate([[x, z], ...(p[1] < 400 ? [[p[0], p[2]]] : [])]); const dx = l[0] - p[0], dy = l[1] - p[1], dz = l[2] - p[2], yaw = Math.atan2(-dx, -dz), pitch = Math.atan2(dy, hypot(dx, dz)); for (const e of $('views').children) e.setAttribute('aria-pressed', e.dataset.v === v); st.v = v;
  if (jump || matchMedia('(prefers-reduced-motion: reduce)').matches) { cam.position.set(...p); st.yaw = yaw; st.pitch = pitch; st.fly = null; R.reset = true; } else { let d = (yaw - st.yaw) % (2 * PI); if (d > PI) d -= 2 * PI; if (d < -PI) d += 2 * PI; st.fly = { a: cam.position.toArray(), b: p, y0: st.yaw, y1: st.yaw + d, p0: st.pitch, p1: pitch, t: 0, up: clamp(hypot(dx, dz) * .02, 0, 60) }; }
}

// ------------------------------------------------------------------ dropping it
function drop() { if (S.fall) return; A.start(); A.pause(false); setPause(false); $('log').textContent = ''; $('logS').hidden = true; $('insp').hidden = true; st.last = null; st.track = st.v === 'best' || st.v === 'far'; st.drops++; S.drop({ ...st.w }, st.x, st.z); hereT = 0; }
function rebuild() { S.reset(); A.reset(); S.pk = null; S.populate([[st.x, st.z], ...(cam.position.y < 400 ? [[cam.position.x, cam.position.z]] : [])]); $('log').textContent = ''; $('logS').hidden = true; $('insp').hidden = true; st.last = null; $('count').textContent = ''; hereT = 0; }
function addLog(t, txt) { const li = document.createElement('li'), a = document.createElement('time'), b = document.createElement('span'); a.textContent = t < .0995 ? round(t * 1000) + ' ms' : t < 10 ? t.toFixed(2) + ' s' : t < 120 ? round(t) + ' s' : round(t / 60) + ' min'; b.textContent = txt; li.append(a, b); $('log').prepend(li); $('logS').hidden = false; while ($('log').children.length > 7) $('log').lastChild.remove(); }
// Auto time: slow for what is too quick to see, real time while the shock travels, faster for
// the slow climb of the cloud.
function autoRate() {
  const b = S.last; if (!b || S.fall) return 1; const te = S.t - b.t0, o = b.obs; if (!o) return 1; const ease = (a, c, k) => exp(log(a) + (log(c) - log(a)) * clamp(k, 0, 1));
  if (!b.nuclear) { const T = clamp(o.ta * 1.35 + .012 * b.cr, .035, .8), lo = clamp(T / 2.6, .012, .5); return te < T ? lo : ease(lo, 1, (te - T) / max(T * 3, .5)); }
  const T = min(b.tMax * 2.2, 2.5), lo = clamp(T / 2.4, .02, .5); if (te < T) return lo; const e = o.ta + 9; return te < e ? ease(lo, 1, (te - T) / (T + .6)) : te > 900 ? 1 : ease(1, 12, (te - e) / 45);
}

// ------------------------------------------------------------------ read-outs
let hereT = 0; const row = (L, k, v) => { let d = L._m?.get(k); if (!L._m) L._m = new Map(); if (!d) { const a = document.createElement('dt'); d = document.createElement('dd'); a.textContent = k; L.append(a, d); L._m.set(k, d); } if (d.textContent !== v) d.textContent = v; };
function readouts(now) {
  if (now < hereT) return; hereT = now + 220; const live = S.last && S.t - S.last.t0 < 900 ? S.last : null, b = live || st.pre, c = cam.position, o = S.listener(b), psi = o.p / PSI, L = $('hereL'); const hy = c.y, los = city.clear(b.x, max(b.y, b.fbMax * .4), b.z, c.x, c.y, c.z), heat = o.heat * (los ? 1 : .03);
  row(L, 'Distance', dist(o.s)); row(L, 'Peak pressure', (psi < .1 ? psi.toFixed(2) : psi < 10 ? psi.toFixed(1) : nf(psi)) + ' psi'); row(L, 'Blast wind', nf(o.wind * 2.237) + ' mph'); row(L, 'Shock arrives after', o.ta < 1 ? nf(o.ta * 1000) + ' ms' : o.ta.toFixed(1) + ' s'); row(L, 'Heat', heat < .05 ? 'None' : (heat < 10 ? heat.toFixed(1) : nf(heat)) + ' cal/cm²'); row(L, 'Radiation', b.nuclear ? o.dose < 1 ? 'Under 1 rad' : o.dose > 1e5 ? 'Over 100,000 rad' : nf(o.dose) + ' rad' : 'None');
  const th = b.burn3 / CAL, F = b.fragments(), hits = F && los ? F.n * .5 / (4 * PI * o.s * o.s) * exp(-o.s / (F.r * 2.2)) : 0; const fl = b.nuclear && o.s < b.fbMax, lung = lungDeath(reflectedPressure(o.p) * .6, b.impulse(o.r) * 1.6);
  $('verdict').textContent = (live ? '' : 'If you drop it now: ') + (fl ? 'you are inside the fireball. Nothing is left.' : lung > .5 ? 'the shock alone kills you.' : hits > 1.5 ? 'steel fragments almost certainly kill you.' : heat > th * 2 ? 'burned to death before the shock gets here.' : o.dose > 1000 && b.nuclear ? 'you survive the blast but the radiation kills you.' : heat > th ? 'third-degree burns on every bit of bare skin.' : psi > 5 ? 'thrown off your feet, buildings coming down around you.' : hits > .2 ? 'a real chance of being hit by a fragment.' : eardrum(o.p) > .5 ? 'burst eardrums.' : heat > th * .62 ? 'second-degree burns.' : psi > 1 ? 'knocked about and showered with glass.' : heat > th * .33 ? 'like a bad sunburn, all at once.' : psi > .25 ? 'windows break around you.' : psi > .02 ? 'you hear it and feel a push, unhurt.' : 'you see it, and later hear a distant thud.').replace(/^./, m => live ? m.toUpperCase() : m);
  const s = S.stat, D = $('dmgL'); row(D, 'Buildings down', nf(s.collapsed) + (s.partial ? ` and ${s.partial} in part` : '')); row(D, 'Window panes broken', s.panes > 1e6 ? (s.panes / 1e6).toFixed(1) + ' million' : nf(s.panes > 2000 ? round(s.panes / 100) * 100 : s.panes)); row(D, 'Cars wrecked', `${nf(s.cars)} of ${nf(s.carsTotal)}`); row(D, 'Mannequins dead', `${nf(s.dead)} of ${nf(s.peopleTotal)}`); row(D, 'Mannequins hurt', nf(s.hurt)); row(D, 'Burned', nf(s.burned)); row(D, 'Vaporised', nf(s.vapor)); row(D, 'Fires', nf(s.fires));
}
function countdown() { const b = S.last, e = $('count'); let t = ''; if (S.fall) t = S.fall.lob ? 'Grenade out' : 'Bomb falling'; else if (b?.obs) { const te = S.t - b.t0, d = b.obs.ta - te; if (d > .06) t = `Shock wave reaches you in ${d < 1 ? round(d * 1000) + ' ms' : d.toFixed(1) + ' s'}`; else if (te < b.obs.ta + max(1.2, b.obs.ta * .1)) t = 'Shock wave'; else if (b.obs.second && te < b.obs.ta + b.obs.second + .8 && te > b.obs.ta + b.obs.second && b.obs.second > .25) t = 'Second boom'; } if (e.textContent !== t) e.textContent = t; }

// Damage rings, projected on to the ground
let rings = null; const ov = $('ov'), g2 = ov.getContext('2d'), V = new THREE.Vector3();
function ringSet(b) {
  const L = [], add = (r, n, c) => { if (r > .4) L.push({ r, n, c }); }, y = '#f3c433', r = '#ff5a3c', w = '#eef0dc'; const psi = p => b.radiusFor(b.peak, p * PSI);
  if (b.nuclear) { if (b.y < b.fbMax) add(Math.sqrt(b.fbMax ** 2 - b.y ** 2), 'Fireball', r); add(psi(3.7), 'Houses fall', y); add(b.radiusFor(b.heat, b.burn3), 'Third-degree burns', r); add(psi(.6), 'Most windows break', w); add(b.radiusFor(b.dose, 500), 'Deadly radiation', '#a9e06a'); } else { const F = b.fragments(); if (F) { let a = .5; while (F.n * .5 / (4 * PI * a * a) * exp(-a / (F.r * 2.2)) > 1 && a < 900) a *= 1.03; add(a, 'Hit by a fragment', r); } add(b.radiusFor(q => eardrum(b.peak(q)), .5), 'Eardrums burst', y); add(b.radiusFor(q => paneBreak(b.peak(q), b.duration(q), .035), .5), 'Half the windows break', w); if (b.w.kg > 20) add(psi(6.9 * (b.w.kg > 1e5 ? .56 : 1)), 'Houses fall', y); }
  return L.sort((a, b) => a.r - b.r);
}
const proj = (x, y, z) => { V.set(x, y, z).applyMatrix4(cam.matrixWorldInverse); if (V.z > -cam.near * 1.5) return null; V.applyMatrix4(cam.projectionMatrix); return [(V.x * .5 + .5) * ov._w, (.5 - V.y * .5) * ov._h]; };
function overlay() {
  g2.setTransform(ov._d, 0, 0, ov._d, 0, 0); g2.clearRect(0, 0, ov._w, ov._h); const te = S.last ? S.t - S.last.t0 : 1e9; if (document.body.classList.contains('clean') || S.fall) return; const busy = te < 60 && st.last !== 'moved'; const { x, z } = st, y = .15;
  if (!busy && st.rings) { rings = rings || ringSet(st.pre); const used = []; for (const q of rings) { g2.beginPath(); let pen = false; let lab = null; for (let i = 0; i <= 120; i++) { const a = i / 120 * 2 * PI, X = x + cos(a) * q.r, Z = z + sin(a) * q.r, p = proj(X, y, Z), hid = p && q.r < 1600 && cam.position.y < 500 && !city.clear(cam.position.x, cam.position.y, cam.position.z, X, 1.2, Z); if (!p || hid) { pen = false; continue; } if (pen) g2.lineTo(...p); else g2.moveTo(...p); pen = true; if (p[0] > 125 && p[0] < ov._w - 390 && p[1] > 110 && p[1] < ov._h - 220 && (!lab || p[1] > lab[1])) lab = p; } g2.strokeStyle = 'rgba(15,18,8,.5)'; g2.lineWidth = 4; g2.stroke(); g2.strokeStyle = q.c; g2.lineWidth = 1.8; g2.stroke(); if (lab && !used.some(u => abs(u[1] - lab[1]) < 22 && abs(u[0] - lab[0]) < 230)) { used.push(lab); g2.font = "600 15px 'Barlow Condensed',sans-serif"; const t = `${q.n}, ${dist(q.r)}`, W = g2.measureText(t).width; g2.fillStyle = 'rgba(27,32,20,.86)'; g2.fillRect(lab[0] - W / 2 - 7, lab[1] - 11, W + 14, 22); g2.fillStyle = q.c; g2.fillText(t, lab[0] - W / 2, lab[1] + 5); } } }
  if (!busy) { const p = proj(x, .1, z), q = proj(x, max(st.w.hob, 1), z); if (p) { g2.strokeStyle = '#ff4a30'; g2.lineWidth = 2.4; if (st.w.hob > 20 && q) { g2.setLineDash([5, 5]); g2.beginPath(); g2.moveTo(...p); g2.lineTo(...q); g2.stroke(); g2.setLineDash([]); g2.beginPath(); g2.arc(q[0], q[1], 7, 0, 7); g2.fillStyle = '#ff4a30'; g2.fill(); } g2.beginPath(); g2.arc(p[0], p[1], 11, 0, 7); g2.moveTo(p[0] - 18, p[1]); g2.lineTo(p[0] - 6, p[1]); g2.moveTo(p[0] + 6, p[1]); g2.lineTo(p[0] + 18, p[1]); g2.moveTo(p[0], p[1] - 18); g2.lineTo(p[0], p[1] - 6); g2.moveTo(p[0], p[1] + 6); g2.lineTo(p[0], p[1] + 18); g2.stroke(); } }
  if (st.insp) { const a = st.insp, p = proj(a.x, (a.y || 0) + (a.ty === undefined ? .9 : .8), a.z); if (p) { g2.strokeStyle = '#f3c433'; g2.lineWidth = 2; g2.strokeRect(p[0] - 15, p[1] - 22, 30, 44); } }
}

// ------------------------------------------------------------------ clicking on things
function click(px, py) {
  let best = 26, hit = null; const c = cam.position; for (const p of S.people) { if (p.st === 9) continue; const d = hypot(p.x - c.x, p.z - c.z, c.y); if (d > 320) continue; const q = proj(p.x, p.rag ? p.rag.p[1] : .9, p.z); if (!q) continue; const e = hypot(q[0] - px, q[1] - py) - min(300 / d, 22); if (e < min(best, 10)) { best = e; hit = p; } } if (!hit) for (const a of S.cars) { const d = hypot(a.x - c.x, a.z - c.z, c.y); if (d > 260) continue; const q = proj(a.x, a.y + .7, a.z); if (!q) continue; const e = hypot(q[0] - px, q[1] - py) - min(700 / d, 60); if (e < min(best, 0)) { best = e; hit = a; } }
  if (hit && city.clear(c.x, c.y, c.z, hit.x, 1.4, hit.z)) return inspect(hit);
  const v = new THREE.Vector3(px / ov._w * 2 - 1, 1 - py / ov._h * 2, .5).unproject(cam).sub(c).normalize(); let t = 0, x = c.x, z = c.z; for (let i = 0; i < 4000; i++) { const y = c.y + v.y * t, X = c.x + v.x * t, Z = c.z + v.z * t; if (y <= .05 || y < 420 && abs(X) < 2048 && abs(Z) < 2048 && city.height(X, Z) > y) break; x = X; z = Z; t += max(.35, (y > 420 ? (y - 400) / max(-v.y, .02) * .5 : min(t * .012, 4))); if (t > 90000 || v.y >= 0 && y > 500) return; }
  if (hypot(x, z) > 40000) return; st.x = x; st.z = z; st.last = 'moved'; if (!S.last) S.populate([[x, z], ...(cam.position.y < 400 ? [[cam.position.x, cam.position.z]] : [])]); $('insp').hidden = true; st.insp = null; if (st.w.id === 'custom') st.w = customW(); fresh();
}
function inspect(a) { st.insp = a; $('insp').hidden = false; showInsp(); }
function showInsp() {
  const a = st.insp; if (!a || $('insp').hidden) { st.insp = null; return; } const b = S.last, man = a.ty === undefined, L = $('inspL'); $('inspT').textContent = man ? !S.last ? 'Mannequin' : a.st === 9 ? 'Mannequin, gone' : !a.alive ? 'Mannequin, killed' : a.hurt ? 'Mannequin, injured' : 'Mannequin, unhurt' : ['Saloon car', 'SUV', 'City bus'][a.ty] + (a.wreck ? ', wrecked' : a.glass ? ', damaged' : ', intact');
  $('inspD').textContent = b ? `${dist(hypot(a.x - b.x, a.z - b.z))} from the burst. Felt ${(b.peak(hypot(a.x - b.x, a.z - b.z)) / PSI).toFixed(1)} psi.` : `${dist(hypot(a.x - st.x, a.z - st.z))} from where you are aiming.`; const s = a.log.join('|'); if (L._s !== s) { L._s = s; L.textContent = ''; for (const t of a.log) { const li = document.createElement('li'); li.textContent = t[0].toUpperCase() + t.slice(1); L.append(li); } }
}

// ------------------------------------------------------------------ controls
function setPause(p) { st.paused = p; $('tP').textContent = p ? 'Play' : 'Pause'; $('tP').setAttribute('aria-pressed', p); A?.pause(p); }
function setTime(t) { st.time = t; if (t === 'day') R.setSun(31, 212, false); else if (t === 'dusk') R.setSun(5.5, 196, false); else R.setSun(38, 230, true); S.lit?.clear(); R.exReset = true; }
function stepRate(d) { const r = st.auto ? curRate : st.rate; let i = 0; for (let k = 0; k < RATES.length; k++) if (abs(log(RATES[k] / r)) < abs(log(RATES[i] / r))) i = k; st.rate = RATES[clamp(i + d, 0, RATES.length - 1)]; st.auto = false; $('tA').setAttribute('aria-pressed', false); if (st.paused) setPause(false); }
const seg = (id, f) => { for (const b of $(id).children) b.onclick = () => { for (const c of $(id).children) c.setAttribute('aria-pressed', c === b); f(b.dataset); }; };
function wire() {
  addEventListener('resize', resize); const c = $('gl'); const P = new Map(); let moved = 0, pinch = 0;
  c.addEventListener('pointerdown', e => { c.setPointerCapture?.(e.pointerId); P.set(e.pointerId, [e.clientX, e.clientY]); if (P.size === 1) moved = 0; else moved = 99; pinch = 0; A.start(); });
  c.addEventListener('pointermove', e => { const o = P.get(e.pointerId); if (!o) return; const dx = e.clientX - o[0], dy = e.clientY - o[1]; o[0] = e.clientX; o[1] = e.clientY; moved += abs(dx) + abs(dy); if (P.size === 1 && moved > 5) { st.fly = null; st.track = false; const k = cam.fov * PI / 180 / ov._h; st.yaw += dx * k; st.pitch = clamp(st.pitch + dy * k, -1.55, 1.55); } else if (P.size === 2) { const [a, b] = [...P.values()], d = hypot(a[0] - b[0], a[1] - b[1]); if (pinch) dolly((d - pinch) * .012); pinch = d; } });
  const up = e => { if (P.delete(e.pointerId) && P.size === 0 && moved <= 5 && e.type === 'pointerup') click(e.clientX, e.clientY); }; c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up);
  c.addEventListener('wheel', e => { e.preventDefault(); dolly(-clamp(e.deltaY, -120, 120) / 240); }, { passive: false }); c.addEventListener('contextmenu', e => e.preventDefault());
  addEventListener('keydown', e => { if (e.metaKey || e.ctrlKey || e.altKey || e.target.matches?.('input')) return; const k = e.key.toLowerCase(); if (k === ' ' || k === 'enter') { if (e.target.tagName === 'BUTTON' && e.target.id !== 'bDrop' && k === 'enter') return; e.preventDefault(); if (!e.repeat) drop(); return; } if (e.repeat && 'prh'.includes(k)) return; if (k === 'p') setPause(!st.paused); else if (k === 'r') rebuild(); else if (k === 'h') document.body.classList.toggle('clean'); else if (k === 'escape') for (const i of ['settings', 'help']) close(i); else { st.keys.add(k); if ('wasdqe'.includes(k) || k.startsWith('arrow')) { st.fly = null; if (k.startsWith('arrow')) e.preventDefault(); } } });
  addEventListener('keyup', e => st.keys.delete(e.key.toLowerCase())); addEventListener('blur', () => st.keys.clear()); document.addEventListener('visibilitychange', () => { A.pause(document.hidden || st.paused); });
  const K = $('stick'), kn = K.firstElementChild; let sid = null; const mv = e => { const r = K.getBoundingClientRect(); let x = (e.clientX - r.left - 52) / 40, y = (e.clientY - r.top - 52) / 40; const l = hypot(x, y); if (l > 1) { x /= l; y /= l; } st.stick = [x, y]; kn.style.transform = `translate(${x * 32}px,${y * 32}px)`; st.fly = null; }; K.addEventListener('pointerdown', e => { sid = e.pointerId; K.setPointerCapture(sid); mv(e); }); K.addEventListener('pointermove', e => { if (e.pointerId === sid) mv(e); }); for (const t of ['pointerup', 'pointercancel']) K.addEventListener(t, () => { sid = null; st.stick = [0, 0]; kn.style.transform = ''; });
  for (const b of $('views').children) b.onclick = () => view(b.dataset.v); $('bDrop').onclick = drop; $('bReset').onclick = rebuild; $('tP').onclick = () => setPause(!st.paused); $('tS').onclick = () => stepRate(-1); $('tF').onclick = () => stepRate(1); $('tA').onclick = () => { st.auto = true; $('tA').setAttribute('aria-pressed', true); };
  const pop = (btn, id) => { $(btn).onclick = () => { const o = $(id).hidden; close('settings'); close('help'); if (o) { $(id).hidden = false; $(btn).setAttribute('aria-expanded', true); } }; }; const btn = { settings: 'bSet', help: 'bHelp' }; const close = i => { $(i).hidden = true; $(btn[i]).setAttribute('aria-expanded', false); }; pop('bSet', 'settings'); pop('bHelp', 'help');
  const rep = o => { $('report').hidden = !o; $('bReport').setAttribute('aria-expanded', o); }; $('bReport').onclick = () => rep($('report').hidden); if (innerWidth < 860) rep(false); $('inspX').onclick = () => { $('insp').hidden = true; st.insp = null; };
  seg('sTime', d => setTime(d.t)); seg('sAir', d => { S.humid = d.a === '1'; }); seg('sQ', d => { st.q = d.q; quality(true); }); $('sRings').onchange = e => { st.rings = e.target.checked; }; $('sVol').oninput = e => A.on ? A.setVolume(+e.target.value) : (A.vol = +e.target.value);
  $('cY').oninput = e => { cust.y = +e.target.value; pick(customW()); }; $('cH').oninput = e => { cust.h = +e.target.value; pick(customW()); }; $('cH').value = cust.h; seg('cT', d => { cust.n = +d.n; pick(customW()); seat(); });
  // the best seat moves once the slider is let go, not while it is dragged
  const seat = () => { if (document.querySelector('#views [aria-pressed=true]')?.dataset.v === 'best') view('best'); }; $('cY').onchange = $('cH').onchange = seat; $('rail').addEventListener('click', e => { if (e.target.closest('[data-id=custom]')) seat(); });
}
const speed = () => clamp(cam.position.y * .9, 5, 9000);
function moveCam(dx, dy, dz) { const p = cam.position, ok = (x, y, z) => city.height(x, z) < y - .4; let x = p.x + dx, y = p.y + dy, z = p.z + dz; const e = 60000; x = clamp(x, -e, e); z = clamp(z, -e, e); y = clamp(y, 1.6, 30000); if (ok(x, y, z)) p.set(x, y, z); else if (ok(x, p.y, p.z)) p.x = x; else if (ok(p.x, p.y, z)) p.z = z; else if (!ok(p.x, p.y, p.z)) p.y += 1; }
function dolly(k) { st.fly = null; st.track = false; const s = speed() * k * 1.4, c = cos(st.pitch); moveCam(-sin(st.yaw) * c * s, sin(st.pitch) * s, -cos(st.yaw) * c * s); }
function camera(dt) {
  const f = st.fly; if (f) { f.t = min(1, f.t + dt / 1.5); const k = f.t * f.t * (3 - 2 * f.t); cam.position.set(...f.a.map((a, i) => i === 1 ? exp(log(max(a, 1)) * (1 - k) + log(max(f.b[1], 1)) * k) + sin(k * PI) * f.up : a + (f.b[i] - a) * k)); cam.position.y = max(cam.position.y, city.height(cam.position.x, cam.position.z) + 1.6 * (f.t < 1 ? 1 : 0)); st.yaw = f.y0 + (f.y1 - f.y0) * k; st.pitch = f.p0 + (f.p1 - f.p0) * k; if (f.t >= 1) st.fly = null; }
  const K = st.keys, h = n => K.has(n) ? 1 : 0; let fx = h('d') + h('arrowright') - h('a') - h('arrowleft') + st.stick[0], fz = h('w') + h('arrowup') - h('s') - h('arrowdown') - st.stick[1], fy = h('e') - h('q'); if (fx || fy || fz) { st.track = false; const s = speed() * dt * (K.has('shift') ? 4 : 1), sy = sin(st.yaw), cy = cos(st.yaw); moveCam((cy * fx - sy * fz) * s, fy * s, (-sy * fx - cy * fz) * s); if (st.v) { st.v = null; for (const e of $('views').children) e.setAttribute('aria-pressed', false); } }
  // Keep a growing mushroom cloud in the frame until you take the camera yourself
  const b = S.last, cl = S.cl.find(c => c && c.b === b && c.st); let fov = 55; if (b && b.nuclear && cl && st.track && !st.fly && S.t - b.t0 > 1) { const r = hypot(cam.position.x - b.x, cam.position.z - b.z), lo = Math.atan2(-cam.position.y * .9, r), hi = Math.atan2(cl.st.top * 1.12 - cam.position.y, r), k = 1 - exp(-dt * .8); if (r > b.fbMax * 2.5) { fov = clamp((hi - lo) * 180 / PI * 1.28, 55, 84); st.pitch += (clamp((hi + lo) / 2 - (hi - lo) * .1, -.3, 1.2) - st.pitch) * k; } } cam.fov += (fov - cam.fov) * (1 - exp(-dt * 1.2));
  cam.rotation.set(st.pitch, st.yaw, 0, 'YXZ');
}
// ------------------------------------------------------------------ picture size follows the machine
let base = 1; const qual = { low: [.55, .34, 30, false], mid: [.78, .42, 44, true], high: [1, .5, 60, true] };
function resize() { const w = innerWidth, h = innerHeight, d = min(devicePixelRatio || 1, 2); ov._w = w; ov._h = h; ov._d = d; ov.width = w * d; ov.height = h * d; base = min(d, 1.5, Math.sqrt(2.6e6 / (w * h))); quality(true); }
let ms = 16, qI = 1, qT = 0; function quality(force) { const q = qual[st.q] || [[.5, .3, 26, false], [.66, .36, 36, true], [.82, .42, 46, true], [1, .5, 56, true]][qI]; if (!force) return; R.scale = q[0]; R.volScale = q[1]; R.steps = q[2]; R.hi = q[3]; R.setSize(round(innerWidth * base), round(innerHeight * base)); }
function tune(dt, now) { if (st.q !== 'auto' || now < qT || document.hidden) return; ms += (min(dt * 1000, 120) - ms) * .06; if (ms > 27 && qI > 0) { qI--; quality(true); qT = now + 2600; ms = 18; } else if (ms < 13.5 && qI < 3 && now > qT + 3500 && !(S.last && S.t - S.last.t0 < 30)) { qI++; quality(true); qT = now + 5000; ms = 17; } }

let last = 0, curRate = 1; const off = new THREE.Vector3();
function loop(now) {
  requestAnimationFrame(loop); const raw = (now - last) / 1000; last = now; if (window.__stop) return; frame(clamp(raw, 0, .1), now); tune(raw, now);
}
function frame(dt, now) {
  const want = st.paused ? 0 : st.auto ? autoRate() : st.rate; curRate = want; camera(dt); if (want > 0) S.step(dt * want); A.update(want || 1); const t = st.paused ? 'Paused' : rt(want); if ($('tO').textContent !== t) $('tO').textContent = t;
  // the ground shakes and the shock shoves the camera
  const k = S.shake, w = S.windAt(cam.position.x, cam.position.z), T = now * .001; off.set(sin(T * 71) * k * .16 + clamp(w[0] / 400, -.4, .4), sin(T * 93 + 1) * k * .13, cos(T * 83) * k * .16 + clamp(w[1] / 400, -.4, .4)); cam.position.add(off); cam.rotation.z = sin(T * 57) * k * .012; cam.rotation.x += sin(T * 67) * k * .01; cam.updateMatrixWorld();
  S.sync(); R.frame(dt, S.shocks()); overlay(); cam.position.sub(off); readouts(now); countdown(); showInsp();
}
const rt = r => r >= 1 ? (r < 10 && r % 1 ? r.toFixed(1) : round(r)) + '×' : r > 0 ? '1/' + round(1 / r) : 'Paused';
window.doom = { get S() { return S; }, get R() { return R; }, get A() { return A; }, st, frame, drop, view, pick, ARSENAL, click, rebuild, setTime };
boot();
