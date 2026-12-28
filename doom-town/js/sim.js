// The simulation: works out what an explosion does to every building, pane, car and
// mannequin, schedules it for the moment the heat, shock or fragments get there, and
// steps whatever is moving.
import * as THREE from '../vendor/three.module.js';
import { Blast, STRUCT, responseTable, cloudSetup, paneLoad, paneBreak, eardrum, lungDeath, throwDeath, reflectedPressure, dynPressure, shockMach, windBehind, clamp, smooth, CAL, PSI, C0, P0 } from './physics.js';
import { rng, PX, PZ, AVE, ST, HM, HMS, inRiver, blockUse } from './city.js';
import { CAP } from './render.js';
import { CARS } from './models.js';
import { NE } from './glsl.js';
import { CloudSim } from './cloudsim.js';
import { gait, limbs, Ragdoll, Box, qaxis, qmul, qspin, qrot } from './bodies.js';

const { hypot, sin, cos, exp, log, sqrt, min, max, abs, floor, PI, round } = Math;
const rnd = Math.random, rr = (a, b) => a + (b - a) * rnd();
const G = 9.81, PILE = 1024, PCELL = 4;
// blackbody colour and brightness, as in the shaders
const bb = T => [.61, .55, .465].map(l => 2.9e5 * (exp(14388 / (l * 5800)) - 1) / max(exp(min(14388 / (l * max(T, 300)), 60)) - 1, 1e-3));

export class Sim {
  constructor(city, R, { audio, onLog, seed = 4 } = {}) {
    this.city = city; this.R = R; this.audio = audio; this.onLog = onLog || (() => {}); this.seed = seed; this.t = 0;
    this.startWorker(); this.cid = 0;
    this.pile = new Float32Array(PILE * PILE); this.hm0 = city.hm.slice(); this.humid = true;
    this.places = [[0, 0]]; this.initTraffic(); this.initPeople(); this.clearState();
  }
  // Crowds and traffic gather where they are needed: round the target and round the viewer.
  populate(list) { this.aim = list[0];
    if (this.last && this.t - this.last.t0 < 1e8 || this.fall) return; const P = []; for (const [x, z] of list) { let i = round(x / PX), j = round(z / PZ); if (hypot(i * PX, j * PZ) > 8600) continue; if (!P.some(p => abs(p[0] - i) < 7 && abs(p[1] - j) < 9)) P.push([i, j]); } if (!P.length) P.push([0, 0]); const k = P.join('|') + (this.aim ? '@' + round(this.aim[0] / 3) + ',' + round(this.aim[1] / 3) : ''); if (k === this.pk) return; this.pk = k; this.places = P; this.initTraffic(); this.initPeople(); this.stat.peopleTotal = this.people.length; this.stat.carsTotal = this.cars.length;
  }
  // The cloud solver runs in a worker. If the browser refuses one, it runs here instead.
  startWorker() {
    const S = [null, null], here = { postMessage: m => { if (m.cmd === 'drop') { S[m.slot] = null; return; } setTimeout(() => { if (m.cmd === 'new') S[m.slot] = new CloudSim({ ...m.setup, nr: 128, nz: 208 }); const c = S[m.slot]; if (!c) return; if (m.cmd === 'step') c.advance(m.dt, 1); const n = 128 * 208 * 4, A = new Float32Array(n), B = new Float32Array(n); c.pack(A, B); this.cloudIn({ slot: m.slot, id: m.id, A, B, st: c.stats() }); }, 0); } };
    try { this.worker = new Worker(new URL('./cloudworker.js', import.meta.url), { type: 'module' }); this.worker.onmessage = e => this.cloudIn(e.data); this.worker.onerror = e => { e.preventDefault?.(); if (this.worker === here) return; this.worker = here; for (let i = 0; i < 2; i++) { const c = this.cl[i]; if (c && !c.ready) here.postMessage({ cmd: 'new', slot: i, id: c.id, setup: { ...c.cs, seed: c.id * 1.7 } }); } }; } catch { this.worker = here; }
  }
  clearState() {
    this.ev = new Array(NE).fill(null); this.nEv = 0; this.q = []; this.cl = [null, null]; this.last = null; this.light = null; this.fires = []; this.groups = []; this.nChunk = 0; this.free = []; this.partI = 0; this.debI = 0; this.nMound = 0; this.fall = null; this.shake = 0; this.dirtyHM = false; this.hmT = 0;
    this.stat = { panes: 0, collapsed: 0, damaged: 0, cars: 0, dead: 0, hurt: 0, burned: 0, thrown: 0, vapor: 0, fires: 0, peopleTotal: this.people.length, carsTotal: this.cars.length, houses: 0, towers: 0 };
    const n = CAP.chunks; this.c = { st: new Uint8Array(n), p: new Float32Array(n * 3), v: new Float32Array(n * 3), w: new Float32Array(n * 3), q: new Float32Array(n * 4), h: new Float32Array(n * 3), rest: new Float32Array(n * 3), slow: new Float32Array(n), b: new Int32Array(n), hits: new Uint8Array(n) };
    for (const b of this.city.b) { b.gone = 0; b.done = 0; b.pane = 0; b.dmg = 0; b.chunk = null; b.tc = 1e9; } this.pile.fill(0); this.pileN = 0;
  }
  reset() {
    const { R, city } = this; this.clearState(); this.t = 0; for (let i = 0; i < NE; i++) R.clearEvent(i); city.hm.set(this.hm0); R.hmTex.needsUpdate = true; R.resetBuildings();
    for (const k of ['pt', 'db']) for (const a of Object.values(R[k])) if (a.array) { a.array.fill(0); a.needsUpdate = true; } R.ch.m.geometry.instanceCount = 0; R.mo.m.geometry.instanceCount = 0;
    this.worker.postMessage({ cmd: 'drop', slot: 0 }); this.worker.postMessage({ cmd: 'drop', slot: 1 }); R.u.uFl.value.w = 0; R.u.uNP.value = 0; R.u.uWp.value.z = 0; for (let i = 0; i < 2; i++) R.u.vQ.value[i].z = 0; R.u.uCS.value.w = 0; R.reset = true;
    this.initTraffic(); this.initPeople(); this.stat.peopleTotal = this.people.length; this.stat.carsTotal = this.cars.length;
  }

  // ---------------------------------------------------------------- who is in the street
  initTraffic() {
    const R = rng(this.seed + 11), L = this.cars = []; const paint = [[.55, .55, .56], [.02, .02, .022], [.5, .5, .48], [.08, .09, .11], [.3, .02, .02], [.03, .07, .2], [.62, .6, .55], [.05, .1, .07], [.25, .24, .23]];
    // Everyone rides a green wave: crossing streams are given different time slots, so no
    // one ever has to stop until something goes wrong.
    const TT = 11, add = o => { const ty = o.ty ?? (R() < .56 ? 0 : R() < .93 ? 1 : 2), taxi = ty === 0 && R() < .3; L.push({ ty, col: ty === 2 ? [.62, .6, .55] : taxi ? [.62, .36, .02] : paint[R() * paint.length | 0], seed: R(), id: L.length, dent: 0, glass: 0, char: 0, crush: 0, alarm: 0, st: 0, log: [], brake: 1, ...o, ty }); };
    for (let k = -9; k <= 9; k++) for (const s of [-1, 1]) for (let n = 0; n < 15; n++) { if (R() < .45) continue; const z = k * PZ + s * 2.6, c = floor(R() * 20) - 10, x0 = -(c + R() * .3 * .98) * PX; if (R() < .9) add({ ax: 0, dir: s, u0: x0 * s, lat: z, v: PX / TT }); }
    for (let i = -7; i <= 7; i++) for (const s of [-1, 1]) for (const ln of [2.2, 6]) for (let n = 0; n < 13; n++) { if (R() < .45) continue; const c = floor(R() * 26) - 13, z0 = -(c + .5 + R() * .3) * PZ; add({ ax: 1, dir: s, u0: z0 * s, lat: i * PX - s * ln, v: PZ / TT }); }
    for (let i = -7; i <= 7; i++) for (let j = -9; j < 9; j++) for (const s of [-1, 1]) for (let k = 0; k < 8; k++) if (R() < .42) add({ ty: R() < .6 ? 0 : 1, ax: 1, dir: s, park: 1, lat: i * PX - s * (AVE / 2 - 1.15), u0: (j * PZ + 16 + k * 6.6) * s, v: 0 });
    // no two cars in one place
    for (const c of L) { const p = this.places[c.id % this.places.length]; c.ox = p[0] * PX; c.oz = p[1] * PZ; }
    const seen = new Map(); this.cars = L.filter(c => { const len = c.ty === 2 ? 3 : 1; for (let d = 0; d < len; d++) { const k = `${c.ox},${c.oz}|${c.ax}|${c.lat.toFixed(1)}|${round(c.u0 / 8.5) + d}`; if (seen.has(k)) return false; } for (let d = 0; d < len; d++) seen.set(`${c.ox},${c.oz}|${c.ax}|${c.lat.toFixed(1)}|${round(c.u0 / 8.5) + d}`, 1); return true; }).slice(0, CAP.cars);
    for (const c of this.cars) { this.carPose(c, 0); if (inRiver(c.x, c.z, 20)) c.off = 1; } this.cars = this.cars.filter(c => !c.off);
  }
  carPose(c, dt) { if (c.st) return; c.u0 += c.v * dt; const span = c.ax ? 13 * PZ : 10 * PX; if (c.u0 > span) c.u0 -= 2 * span; const u = c.u0 * c.dir; if (c.ax) { c.x = c.lat + c.ox; c.z = u + c.oz; c.hd = c.dir > 0 ? -PI / 2 : PI / 2; } else { c.x = u + c.ox; c.z = c.lat + c.oz; c.hd = c.dir > 0 ? 0 : PI; } c.y = 0; }
  initPeople() {
    const R = rng(this.seed + 5), L = this.people = []; let guard = 0;
    while (L.length < 1300 && guard++ < 9000) {
      const pl = this.places[L.length % this.places.length]; const near = R() < .5, i = pl[0] + (near ? floor((R() - .5) * 4.4) : floor((R() - .5) * 13)), j = pl[1] + (near ? floor((R() - .5) * 5.2) : floor((R() - .5) * 17)); if (inRiver((i + .5) * PX, (j + .5) * PZ, 60)) continue; const hx = PX / 2 - AVE / 2 - .9 - R() * 1.7, hz = PZ / 2 - ST / 2 - .9 - R() * 1.7;
      const plaza = blockUse(i, j) === 2 && R() < .6; L.push({ i, j, hx: plaza ? hx * R() * .8 + 3 : hx, hz: plaza ? hz * R() * .8 + 3 : hz, s: R(), v: (R() < .5 ? -1 : 1) * (1.1 + R() * .5), seed: R(), still: R() < .22, ph: R() * 6, st: 0, char: 0, cd: [1, 0], wound: 0, dust: 0, fire: 0, run: 0, alive: 1, log: [], id: L.length, sc: 1 });
    }
    // a few stand close to where you are aiming, so even a grenade has an audience
    if (this.aim) { const [ax, az] = this.aim; let n = 0, g = 0; while (n < 16 && g++ < 400) { const a = R() * 6.283, r = 2.5 + 27 * R(), x = ax + cos(a) * r, z = az + sin(a) * r; if (this.city.height(x, z) > .5) continue; const p = L[n++]; p.fx = x; p.fz = z; p.still = true; p.v = abs(p.v); } }
    for (const p of L) this.walk(p, 0);
  }
  walk(p, dt) { // round the block on the pavement
    if (p.fx !== undefined) { if (p.run && this.last) { const dx = p.fx - this.last.x, dz = p.fz - this.last.z, l = hypot(dx, dz) || 1, s = p.v * 3 * dt, x = p.fx + dx / l * s, z = p.fz + dz / l * s; if (this.city.height(x, z) < .5) { p.fx = x; p.fz = z; } p.ph += s * 2; p.hd = Math.atan2(dz, dx); } else if (p.hd === undefined) p.hd = p.seed * 40; p.x = p.fx; p.z = p.fz; p.y = 0; return; }
    const per = 4 * (p.hx + p.hz); const sp = p.still && !p.run ? 0 : p.v * (1 + p.run * 2.4); p.s = (p.s + sp * dt / per + 1) % 1; p.ph += abs(sp) * dt * 3.6 / (1 + p.run * .9); let d = p.s * per; const cx = (p.i + .5) * PX, cz = (p.j + .5) * PZ; let x, z, h;
    if (d < 2 * p.hx) { x = -p.hx + d; z = -p.hz; h = 0; } else if ((d -= 2 * p.hx) < 2 * p.hz) { x = p.hx; z = -p.hz + d; h = PI / 2; } else if ((d -= 2 * p.hz) < 2 * p.hx) { x = p.hx - d; z = p.hz; h = PI; } else { d -= 2 * p.hx; x = -p.hx; z = p.hz - d; h = -PI / 2; }
    p.x = cx + x; p.z = cz + z; const want = p.still && !p.run ? p.seed * 40 : h + (p.v < 0 ? PI : 0); if (p.hd === undefined) p.hd = want; let e = (want - p.hd) % (2 * PI); if (e > PI) e -= 2 * PI; if (e < -PI) e += 2 * PI; p.hd += e * min(1, dt * 6 || 1); p.y = 0;
  }

  // ---------------------------------------------------------------- scheduling
  at(t, f) { const q = this.q; let i = q.length; q.push([t, f]); while (i > 0) { const p = (i - 1) >> 1; if (q[p][0] <= t) break; q[i] = q[p]; i = p; } q[i] = [t, f]; }
  pop() { const q = this.q, top = q[0], l = q.pop(); if (q.length) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= q.length) break; if (c + 1 < q.length && q[c + 1][0] < q[c][0]) c++; if (q[c][0] >= l[0]) break; q[i] = q[c]; i = c; } q[i] = l; } return top; }

  // Let it fall (or, for a grenade, throw it) and set it off when it gets there.
  drop(w, x, z) {
    const cam = this.R.cam.position, d = hypot(cam.x - x, cam.z - z); if (w.hob < 3 && w.nuclear || w.id === 'beirut') return this.detonate(w, x, z); const lob = w.kg < 1, T = lob ? 1.7 : 2.6, y1 = max(w.hob, .1); let a; if (lob && d < 45) a = [cam.x, cam.y - .3, cam.z]; else if (lob) a = [x + 14, 1.8, z + 9]; else a = [x + 70, y1 + 430, z + 40];
    const vy = lob ? (y1 - a[1]) / T + G * T / 2 : (y1 - a[1]) / T; this.fall = { a, x, y1, z, T, vy, lob, t0: this.t, w, L: w.len || clamp(Math.cbrt(w.nuclear ? 90 : w.kg) * .42, .09, 8) }; if (!lob) this.audio?.whistle(T); this.at(this.t + T, () => { this.fall = null; this.detonate(w, x, z); }); }
  moveBomb() { const f = this.fall, B = this.R.bomb; if (!f) { B.visible = false; return; } const t = this.t - f.t0, k = t / f.T, vx = (f.x - f.a[0]) / f.T, vz = (f.z - f.a[2]) / f.T, vy = f.vy - (f.lob ? G * t : 0); B.visible = true; const u = this.R.bu; u.uBp.value.set(f.a[0] + vx * t, f.a[1] + f.vy * t - (f.lob ? G * t * t / 2 : 0), f.a[2] + vz * t); u.uBs.value.set(f.lob ? .15 : f.L * .62, f.lob ? .09 : f.L, f.lob ? .15 : f.L * .62); const l = hypot(vx, vy, vz) || 1, q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(vx / l, vy / l, vz / l)); if (f.lob) q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), k * 14)); u.uBq.value.copy(q); }

  // ---------------------------------------------------------------- the explosion
  detonate(w, x, z) {
    const { R, city } = this, b = new Blast({ humidity: this.humid ? .8 : .3, ...w }, x, z), t0 = b.t0 = this.t, cam = R.cam.position; b.id = ++this.cid; b.name = w.name;
    const slot = this.nEv++ % NE; const old = this.ev[slot]; if (old) this.bake(old); this.ev[slot] = b; b.slot = slot; R.setEvent(slot, b, t0); this.last = b;
    b.roof = city.height(x, z); b.camR = hypot(cam.x - x, cam.z - z); b.camS = hypot(cam.x - x, cam.y - b.y, cam.z - z);
    // the cloud
    const cs = cloudSetup(b), s = this.cl[0] && (!this.cl[1] || this.cl[0].b.t0 < this.cl[1].b.t0 ? 0 : 1) || (this.cl[0] ? 1 : 0); const setup = { ...cs, seed: b.id * 1.7 };
    this.cl[s] = { b, id: b.id, cs, t: 0, t1: 0, ready: false, busy: true, h0: 1, h1: 1, st: null, start: b.nuclear ? b.tMax * 2.6 : b.fbForm }; this.worker.postMessage({ cmd: 'new', slot: s, id: b.id, setup }); R.u.vQ.value[s].z = 0; R.reset = false;
    this.light = b; { let h = 0; if (!b.nuclear) while (h < 260 && !this.sunlit(x, h, z)) h += 6; b.lit = h; R.u.uLitC.value.setComponent(s, h); R.u.uLit.value[slot] = h > 3 ? 0 : 1; } this.buildings(b); this.panes(b); this.peopleHit(b); this.carsHit(b); this.ground(b); this.observer(b); this.audio?.blast(b, this.listener(b)); return b;
  }
  // An old explosion makes way for a new one: what it did is folded into each building.
  bake(b) {
    const D = this.R.dC.image.data; for (const c of this.city.b) { const r = hypot(c.x - b.x, c.z - b.z), o = c.id * 4; if (r > b.rMax) continue; D[o] = max(D[o], paneLoad(b.peak(r), b.duration(r), .035) * 1.2 / 1e3); D[o + 1] = max(D[o + 1], smooth(8, 45, b.heat(r) / CAL) * (b.nuclear ? .6 : 0)); }
    this.R.dC.needsUpdate = true;
  }
  buildings(b) {
    const { city, R } = this, T = responseTable(b), A = R.dA.image.data, B = R.dB.image.data, t0 = this.t, cam = R.cam.position, W3 = b.cr, cand = []; let nCol = 0, nDam = 0;
    const fbr = b.y < b.fbMax ? sqrt(b.fbMax ** 2 - b.y ** 2) : 0;
    for (const c of city.b) {
      if (c.gone) continue; const dx = c.x - b.x, dz = c.z - b.z, ex = max(abs(dx) - c.w / 2, 0), ez = max(abs(dz) - c.d / 2, 0), near = hypot(ex, ez), r = max(hypot(dx, dz), .1); if (near > b.rMax * .9) continue;
      const p = b.peak(max(near, .3)); if (p < 700) continue; const ta = b.arrival(near), s = STRUCT[c.type], tab = T[c.type], o = c.id * 4;
      // how much of the front the blast really loads: close to a small charge only part of it
      const cover = clamp(near * 1.6 / min(c.h, max(c.w, c.d)), 0, 1), full = b.nuclear || near > c.h * .8 ? 1 : .06 + .94 * cover * cover; let mu = tab.mu(max(near, 1)) * full * (.82 + .36 * c.seed);
      if (c.type === 'tower') mu *= .8 + 40 / c.h; const lim = s.mu, ratio = mu / lim; c.dmg += ratio * ratio + ratio * .15;
      const H = c.h, per = c.type === 'tower' ? 1.1 + H * .022 : s.T * 1.6; A[o] = t0 + ta; A[o + 2] = dx / r; A[o + 3] = dz / r; B[o + 1] = min(tab.x(max(near, 1)) * full, H * .035); B[o + 2] = per;
      const breach = (b.nuclear ? .6 : .72) * W3 * ({ house: 2.4, brick: 1.5, concrete: 1.05, tower: .95 }[c.type]); const slant = hypot(near, max(b.y - H, 0)); const inFb = b.nuclear && near < fbr; let hit = 0; if (slant < breach) hit = 2; if (c.dmg > 1 || inFb) hit = 1;
      if (ratio > .3) nDam++; if (!hit) continue;
      const delay = inFb ? 0 : ratio > 4 ? .05 + c.seed * .25 : ratio > 1.6 ? .25 + c.seed * 1.4 : 1 + c.seed * 7, tc = t0 + ta + (hit === 1 ? delay * (H > 40 ? 1 : .35) : 0); const swept = (b.nuclear || c.h < W3) && p > ({ house: 48e3, brick: 110e3, concrete: 240e3, tower: 480e3 }[c.type]);
      const dc = hypot(c.x - cam.x, c.z - cam.z); cand.push({ c, hit, tc, ta: t0 + ta, near, slant, breach, p, swept, dx: dx / r, dz: dz / r, pri: Math.cbrt(c.w * c.d * H) / (60 + dc) * (hit === 2 ? 3 : 1) }); if (hit === 1) nCol++;
    }
    cand.sort((a, c) => c.pri - a.pri); let budget = CAP.chunks - this.nChunk;
    for (const k of cand) {
      const c = k.c, o = c.id * 4; const dc = hypot(c.x - cam.x, c.z - cam.z); let n = 0; if (dc < 2600 && budget > 60 && !c.chunk) { n = this.chunkify(c, k, budget); budget -= n; }
      if (k.hit === 1) c.gone = 1;
      if (n) { this.at(k.ta - .001, () => { A[o + 1] = -1; R.dA.needsUpdate = true; for (let i = c.chunk.a; i < c.chunk.b; i++) if (!this.c.st[i]) this.c.st[i] = 1; this.chunkDirty = true; }); this.at(k.ta, () => this.breach(k, b)); if (k.hit === 1) this.at(k.tc, () => this.collapse(k, b)); }
      else if (c.chunk) { if (k.hit === 1) this.at(k.tc, () => this.collapse(k, b)); else this.at(k.ta, () => this.breach(k, b)); }
      else if (k.hit === 1) { A[o + 1] = k.tc; if (k.swept) B[o + 3] = -abs(B[o + 3]); this.at(k.tc, () => this.farCollapse(k, b)); } }
    R.dA.needsUpdate = R.dB.needsUpdate = true; b.nCol = nCol; b.nDam = nDam;
  }
  // Cut a building into irregular pieces that fit together exactly until they move.
  chunkify(c, k, budget) {
    const C = this.c, big = c.type === 'tower', cs = big ? (c.h > 150 ? 10 : 8.4) : c.type === 'house' ? 3.4 : 5.4, fh = c.style === 0 ? 3.9 : 3.4; let n = 0; const P = this.city.p, parts = []; for (let i = c.p0; i < c.p0 + c.np; i++) { const p = P[i], nx = max(1, round(p.sx / cs)), nz = max(1, round(p.sz / cs)), ny = max(1, round(p.sy / (big ? fh * 2 : c.type === 'house' ? 1.9 : fh))); parts.push([p, nx, ny, nz]); n += nx * ny * nz; } if (c.roof) n += 4; if (n > budget) return 0;
    const a = this.nChunk, X = this.R.ch; let i = a; const put = (x, y, z, hx, hy, hz, style, p) => { const j = i * 3, q = i * 4; C.p[j] = x; C.p[j + 1] = y; C.p[j + 2] = z; C.h[j] = hx; C.h[j + 1] = hy; C.h[j + 2] = hz; C.rest.set([x, y, z], j); C.q.set([0, 0, 0, 1], q); C.v.fill(0, j, j + 3); C.w.fill(0, j, j + 3); C.b[i] = c.id; C.st[i] = 0; C.slow[i] = 0; C.hits[i] = 0; X.cR.array.set([x - p.x, y, z - p.z, c.seed], q); X.cS.array.set([0, hy * 2, hz * 2, style], q); X.cG.array.set([p.sx, p.sy, p.sz, p.y], q); X.cP.array.set([x, y, z, 0], q); X.cQ.array.set([0, 0, 0, 1], q); i++; };
    for (const [p, nx, ny, nz] of parts) for (let y = 0; y < ny; y++) for (let z = 0; z < nz; z++) for (let x = 0; x < nx; x++) put(p.x + p.sx * ((x + .5) / nx - .5), p.y + p.sy * (y + .5) / ny, p.z + p.sz * ((z + .5) / nz - .5), p.sx / nx / 2, p.sy / ny / 2, p.sz / nz / 2, p.style, p);
    if (c.roof) for (const [u, v] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) put(c.x + u * c.w / 4, c.h + c.roof * .45, c.z + v * c.d / 4, c.w / 4, .14, c.d / 4 + .3, 5, { x: c.x, z: c.z, y: c.h, sx: c.w * 1.2, sy: c.roof, sz: c.d * 1.2 });
    this.nChunk = i; c.chunk = { a, b: i }; this.chunkDirty = true; X.cR.needsUpdate = X.cG.needsUpdate = true; this.R.ch.m.geometry.instanceCount = i; return n;
  }
  toFree(i, vx, vy, vz) { const C = this.c; if (C.st[i] === 3 || C.st[i] === 4) return; C.st[i] = 3; const j = i * 3; C.v[j] = vx; C.v[j + 1] = vy; C.v[j + 2] = vz; C.w[j] = rr(-1.6, 1.6); C.w[j + 1] = rr(-1, 1); C.w[j + 2] = rr(-1.6, 1.6); this.free.push(i); }
  // pieces within reach of the charge itself are punched out
  breach(k, b) {
    const c = k.c, C = this.c, q = c.chunk; if (!q) return; const W3 = b.cr, reach = k.breach; let lost = 0, low = 1e9; const lv = new Map();
    for (let i = q.a; i < q.b; i++) { if (C.st[i] > 2) { const L = floor((C.rest[i * 3 + 1] - C.h[i * 3 + 1] + .5) / 7) * 7; let e = lv.get(L); if (!e) lv.set(L, e = [0, 0]); e[0]++; e[1]++; continue; } const j = i * 3, dx = C.p[j] - b.x, dy = C.p[j + 1] - max(b.y, .4), dz = C.p[j + 2] - b.z, d = max(hypot(dx, dy, dz) - C.h[j] * .7, .2); const L = floor((C.rest[j + 1] - C.h[j + 1] + .5) / 7) * 7; let e = lv.get(L); if (!e) lv.set(L, e = [0, 0]); e[0]++;
      if (d < reach * (.72 + .5 * rnd())) { const I = 6200 * W3 / pow15(max(d / W3, .25)), v = clamp(I / (C.h[j] * 2 * 330), 2, 95), s = hypot(dx, dy, dz) || 1, h = max(d / reach, .1); this.toFree(i, dx / s * v * rr(.6, 1.2), abs(dy / s) * v * .7 + rr(0, 5) * (1 - h), dz / s * v * rr(.6, 1.2)); e[1]++; lost++; low = min(low, L); } }
    if (lost) { this.puff(c.x - k.dx * c.w * .4, min(6, c.h / 2), c.z - k.dz * c.d * .4, min(16, 4 + lost), 3 + W3 * .25, 0, 9); this.stat.damaged++; this.dirtyHM = true;
      if (k.hit !== 1 && !c.gone) this.undermined(k, b, lv); } }
  // What the missing columns bring down. Brick and lightly tied concrete lose the bays above
  // the hole; a steel frame carries the load around it unless about half a storey is gone.
  undermined(k, b, lv) {
    const c = k.c, C = this.c, q = c.chunk; let weak = null; for (const [L, [n, g]] of [...lv].sort((a, b) => a[0] - b[0])) if (g / n > { house: .3, brick: .42, concrete: .5, tower: .5 }[c.type]) { weak = L; break; }
    if (weak !== null) { c.gone = 1; k.level = weak; this.at(this.t + rr(.6, 3.5), () => this.collapse(k, b)); return; }
    if (c.type === 'tower' || c.type === 'house') return; const cell = i => round(C.rest[i * 3] / 2) + ',' + round(C.rest[i * 3 + 2] / 2), lost = new Map(); for (let i = q.a; i < q.b; i++) if (C.st[i] === 3) { const key = cell(i), y = C.rest[i * 3 + 1]; if (y < 12) lost.set(key, max(lost.get(key) ?? 0, y)); }
    const ids = []; let y0 = 1e9; for (let i = q.a; i < q.b; i++) if (C.st[i] < 2 && lost.has(cell(i)) && C.rest[i * 3 + 1] > lost.get(cell(i))) { ids.push(i); y0 = min(y0, C.rest[i * 3 + 1] - C.h[i * 3 + 1]); } if (!ids.length) return;
    this.at(this.t + rr(.35, 1.4), () => { const I = ids.filter(i => C.st[i] < 2); for (const i of I) C.st[i] = 2; this.groups.push({ c, ids: I, y0, below: [], v: 0, drop: 0, tilt: 0, om: 0, dx: -k.dx, dz: -k.dz, k, dust: 0, topple: .25, lost: 0, part: 1 }); this.stat.partial = (this.stat.partial || 0) + 1; this.audio?.collapse?.(c, this.R.cam.position); this.crush({ ...c, x: b.x + k.dx * k.near, z: b.z + k.dz * k.near, w: 10, d: 10 }, k); }); }
  collapse(k, b) {
    const c = k.c, C = this.c, q = c.chunk; if (c.done) return; c.done = 1; this.count(c); if (!q) return; this.city.stamp(c.x, c.z, c.w, c.d, min(c.h * .06, 9), true); this.dirtyHM = true; this.crush(c, k);
    const ids = []; for (let i = q.a; i < q.b; i++) if (C.st[i] < 3) ids.push(i); if (!ids.length) return; const near = k.near, u = b.wind(max(near, 1), b.arrival(max(near, 1)) + .02);
    if (k.swept || c.h < 12) { for (const i of ids) { const j = i * 3, f = rr(.35, .8), m = C.h[j] * 2 * 260, v = clamp(b.dyn(max(near, 1)) * b.duration(max(near, 1)) * .33 * 1.3 / m, k.swept ? 9 : 1, 150) * f; this.toFree(i, k.dx * v + rr(-2, 2), rr(0, 2) + v * .12 * rnd(), k.dz * v + rr(-2, 2)); } this.puff(c.x, 2, c.z, c.h < 12 ? 5 : 12, c.h < 12 ? 6 : 14, 0, 10, k.dx * u * .1, k.dz * u * .1); return; }
    const lv = [...new Set(ids.map(i => round(C.rest[i * 3 + 1] - C.h[i * 3 + 1])))].sort((a, b) => a - b); const start = k.level ?? lv[min(lv.length - 1, floor(rr(0, lv.length * .3)))]; const g = { c, ids, y0: start, below: lv.filter(l => l < start - .5), v: 0, drop: 0, tilt: 0, om: 0, dx: k.dx, dz: k.dz, k, dust: 0, topple: b.nuclear ? 1 : .35, lost: 0 }; for (const i of ids) C.st[i] = 2; this.groups.push(g); this.audio?.collapse?.(c, this.R.cam.position);
    this.puff(c.x, start + 3, c.z, 10, 12, 0, 8);
  }
  count(c) { this.stat.collapsed++; if (c.type === 'house') this.stat.houses++; else if (c.type === 'tower') this.stat.towers++; }
  farCollapse(k, b) {
    const c = k.c; if (c.done) return; c.done = 1; this.count(c); const h = clamp(c.h * .085, .9, 13); this.mound(c.x + k.dx * (k.swept ? c.h * .25 : 1), c.z + k.dz * (k.swept ? c.h * .25 : 1), c.w * 1.12, c.d * 1.12, k.swept ? h * .5 : h, c.type === 'brick' ? 1 : 0, c.h > 40 ? 4 : .6);
    if (abs(c.x) < HMS / 2 && abs(c.z) < HMS / 2) { this.city.stamp(c.x, c.z, c.w, c.d, h, true); this.dirtyHM = true; } this.crush(c, k); const d = hypot(c.x - this.R.cam.position.x, c.z - this.R.cam.position.z); if (d < 2500 && rnd() < 260 / (d + 60) + (c.h > 40 ? .6 : 0)) this.puff(c.x, 3, c.z, c.h > 40 ? 9 : 2, c.h > 40 ? 22 : 9, 0, 14);
  }
  mound(x, z, sx, sz, h, tint, dl = 0) { const X = this.R.mo, i = this.nMound; if (i >= CAP.mound) return; this.nMound++; X.iA.array.set([x, z, this.t + dl, rnd()], i * 4); X.iB.array.set([sx, sz, h, tint], i * 4); X.iA.needsUpdate = X.iB.needsUpdate = true; this.R.mo.m.geometry.instanceCount = this.nMound; }
  // what a falling building does to whoever stands under it
  crush(c, k) { const R = 3 + min(c.h * .38, 42), t = c.h > 30 ? sqrt(c.h / 5) : .7; this.at(this.t + t, () => { for (const p of this.people) { if (p.st === 9) continue; const d = max(abs(p.x - c.x) - c.w / 2, abs(p.z - c.z) - c.d / 2); if (d < R * (.35 + .65 * rnd())) { this.harm(p, 'buried under the ' + STRUCT[c.type].name, 1); p.dust = 1; if (!p.rag && p.st < 2) this.throwMan(p, k.dx * 3, 1, k.dz * 3); } } for (const a of this.cars) { const d = max(abs(a.x - c.x) - c.w / 2, abs(a.z - c.z) - c.d / 2); if (d < R * .8 * rnd()) { a.dent = 1; a.crush = 1; a.glass = 1; a.alarm = 0; if (!a.wreck) { a.wreck = 1; this.stat.cars++; } a.log.push('crushed by falling debris'); } } }); }

  // ---------------------------------------------------------------- glass
  panes(b) {
    const { city } = this, cam = this.R.cam.position; const bin = new Map(), list = []; const W = { tower: [1.55, 3.9], concrete: [3, 3.4], brick: [2.5, 3.4], house: [5, 5] };
    for (const c of city.b) { if (c.gone && c.done) continue; const r = max(hypot(c.x - b.x, c.z - b.z) - c.w * .5, .5); if (r > b.rMax) continue; const p = b.peak(r); if (p < 450) continue; const [w, f] = W[c.type], n = c.style === 0 ? 2 * (c.w + c.d) * c.h / 6 : 2 * (c.w + c.d) * c.h / (w * f); const broke = n * paneBreak(p, b.duration(r), .035) * (c.pane ? 1 - c.pane : 1), kb = round(log(r) * 16); bin.set(kb, (bin.get(kb) || 0) + broke); c.pane = max(c.pane || 0, paneBreak(p, b.duration(r), .035)); const d = hypot(c.x - cam.x, c.z - cam.z), e = min(d, r < 160 ? r * 1.4 : 1e9); if (e < 330) list.push([e, c]); }
    // counted ring by ring, each when the shock gets there
    b.panes = 0; for (const [k, n] of bin) { b.panes += n; if (n > 0) this.at(this.t + b.arrival(Math.exp(k / 16)), () => { this.stat.panes += n; }); } b.panes = round(b.panes);
    list.sort((a, c) => a[0] - c[0]); let left = 11000;
    for (const [, c] of list) { if (left < 40) break; for (let i = c.p0; i < c.p0 + c.np && left > 0; i++) { const p = city.p[i]; if (p.style === 5) continue; for (const [nx, nz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const L = nx ? p.sz : p.sx, H = min(p.sy, 60), n = min(left, ceil(L * H / 11 * (p.y < 30 ? 1 : .3))); for (let s = 0; s < n; s++) { const a = (rnd() - .5) * L, y = p.y + rnd() * H, x = p.x + (nx ? nx * (p.sx / 2 + .12) : a), z = p.z + (nz ? nz * (p.sz / 2 + .12) : a), r = hypot(x - b.x, z - b.z); const g = ((b.x - x) * nx + (b.z - z) * nz) / (hypot(r, b.y - y) || 1), pk = b.peak(r) * (1.32 + .58 * g), td = b.duration(r); if (rnd() > paneBreak(pk, td, .05)) continue; const v = clamp(pk / 1e3 * .45 * min(1, td / .01), .5, 34); const front = g > .15 && rnd() < .72; const o = front ? -v : v * .55 + rnd() * 1.4; if (front && rnd() < .55) continue; const wn = b.wind(r, b.arrival(r) + td * .3) * .12, ux = (x - b.x) / (r || 1), uz = (z - b.z) / (r || 1); this.deb(x + nx * (front ? -.4 : .1), y, z + nz * (front ? -.4 : .1), nx * o + ux * wn + rr(-1, 1), rr(-1, 2), nz * o + uz * wn + rr(-1, 1), rr(.08, .34) * (rnd() < .12 ? 2 : 1), rnd() < .04 && y > 8 ? 3 : 0, this.t + b.arrival(r) + rnd() * .03, 0); left--; } } } }
  }
  deb(x, y, z, vx, vy, vz, size, type, birth, ground = 0) {
    const X = this.R.db, i = this.debI = (this.debI + 1) % CAP.deb, tau = type < .5 ? .9 : type < 2.5 ? 2.6 : .35; let a = 0, h = 60; const f = t => { const e = tau * (1 - exp(-t / tau)); return y + vy * e - G * tau * (t - e) - ground; }; for (let k = 0; k < 24; k++) { const m = (a + h) / 2; if (f(m) > 0) a = m; else h = m; }
    X.iA.array.set([x, y, z, birth], i * 4); X.iB.array.set([vx, vy, vz, rnd()], i * 4); X.iC.array.set([size, type, a, ground], i * 4); this.debDirty = true;
  }
  part(x, y, z, vx, vy, vz, s0, s1, type, life, { tau = 1.2, rise = 0, alpha = .8, wind = 1, birth = this.t } = {}) { const X = this.R.pt, i = this.partI = (this.partI + 1) % CAP.part, o = i * 4; X.pA.array.set([x, y, z, birth], o); X.pB.array.set([vx, vy, vz, life], o); X.pC.array.set([s0, s1, type === 0 || type === 1 ? type + (this.sunlit(x, y + s1 * .3, z) ? 0 : .4) : type, rnd()], o); X.pD.array.set([tau, rise, alpha, wind], o); this.partDirty = true; }
  // Is this spot in sunshine? Remembered per 6 m cell, since dust comes in thousands of puffs.
  sunlit(x, y, z) { const m = this.lit || (this.lit = new Map()), k = (round(x / 6) * 4096 + round(z / 6)) * 64 + min(round(y / 12), 60); let v = m.get(k); if (v === undefined) { const D = this.R.u.uSunD.value, h = hypot(D.x, D.z), s = min(360 / max(D.y, .05), 900); v = this.city.clear(x, y + 1, z, x + D.x * s, y + 1 + D.y * s, z + D.z * s); if (m.size > 9000) m.clear(); m.set(k, v); } return v; }
  puff(x, y, z, n, size, type, life, wx = 0, wz = 0) { for (let i = 0; i < n; i++) { const a = rnd() * 6.283, s = size * rr(.25, .75); this.part(x + cos(a) * size * .3, y + rnd() * size * .3, z + sin(a) * size * .3, cos(a) * s * 1.7 + wx, rr(.1, .9) * s, sin(a) * s * 1.7 + wz, size * .45, size * rr(1.3, 2.4), type, life * rr(.7, 1.3), { tau: 1.1, rise: .3, alpha: .7 }); } }

  // ---------------------------------------------------------------- mannequins
  harm(p, why, dead) { if (p.log.length < 7 && p.log[p.log.length - 1] !== why) p.log.push(why); if (dead) { if (p.alive) { p.alive = 0; this.stat.dead++; if (p.hurt) this.stat.hurt--; } } else if (p.alive && !p.hurt) { p.hurt = 1; this.stat.hurt++; } }
  peopleHit(b) {
    const { city } = this, t0 = this.t, F = b.fragments(), yf = max(b.y, b.nuclear ? b.fbMax * .3 : .4);
    for (const p of this.people) {
      if (p.st === 9) continue; const dx = p.x - b.x, dz = p.z - b.z, r = max(hypot(dx, dz), .25), s = hypot(r, b.y), pk = b.peak(r); if (pk < 250 && b.heat(r) < CAL) continue; const los = city.clear(b.x, yf, b.z, p.x, 1.2, p.z);
      const q = b.heat(r) / CAL * (los ? 1 : b.nuclear ? .03 : 0), fb = b.fireballRadius(b.nuclear ? b.tMax * 5 : b.fbForm * 2); p.d = { r, los, p: pk, cal: q };
      if (hypot(r, b.y) < fb * .82 && (b.nuclear || b.w.kg > 50)) { this.at(t0 + (b.nuclear ? b.tMax * .3 : .002), () => { this.harm(p, 'inside the fireball: nothing left', 1); p.st = 9; this.stat.vapor++; }); continue; }
      // heat: arrives with the light, and builds through the pulse
      if (q > .33 * b.burn3 / CAL) { const l = 1 / r; p.cd = [-dx * l, -dz * l]; const th = b.burn3 / CAL; for (const f of [.35, .7, 1]) this.at(t0 + b.tMax * (b.nuclear ? [1.1, 2.2, 6][[.35, .7, 1].indexOf(f)] : f), () => { if (p.st !== 9) p.char = max(p.char, q * f * 7 / th); }); this.at(t0 + b.tMax * 3, () => { if (p.st === 9) return; this.stat.burned++; if (q > th) this.harm(p, `third-degree burns, ${q < 100 ? q.toFixed(0) : round(q)} cal/cm²`, q > th * 1.6); else if (q > th * .62) this.harm(p, `second-degree burns, ${q.toFixed(1)} cal/cm²`, 0); else this.harm(p, `first-degree burns, ${q.toFixed(1)} cal/cm²`, 0); if (q > th * 1.8) p.fire = 1; }); }
      if (b.nuclear) { const D = b.dose(r) * (los ? 1 : .35); if (D > 450) this.at(t0 + 1, () => { p.rad = 1; this.harm(p, `${D > 5000 ? 'over 5,000' : round(D / 50) * 50} rad of radiation, fatal within ${D > 5000 ? 'days' : 'weeks'}`, D > 1000); }); }
      if (F && los && s < 260) { // steel fragments fly in straight lines and outrun the shock after a few metres
        const mean = F.n * .5 / (4 * PI * s * s) * exp(-s / (F.r * 2.2)); let n = 0, L = exp(-mean), k = rnd(); while (k > L && n < 40) { n++; k *= 1; L += exp(-mean) * mean ** n / fact(n); } if (n) this.at(t0 + s / (F.v * .7), () => { p.wound = min(1, p.wound + n * .22); this.harm(p, `${n} fragment ${n > 1 ? 'hits' : 'hit'}`, rnd() < 1 - .68 ** n); if (p.st < 2) this.throwMan(p, dx / r * min(n, 5) * .35, .2, dz / r * min(n, 5) * .35); }); }
      const ta = b.arrival(r), td = b.duration(r); this.at(t0 + ta, () => {
        if (p.st === 9) return; const I = b.impulse(r), pr = p.alive ? pk : pk; if (rnd() < eardrum(pk)) this.harm(p, 'eardrums burst at ' + (pk / PSI).toFixed(1) + ' psi', 0); if (rnd() < lungDeath(reflectedPressure(pk) * .6, I * 1.6)) this.harm(p, 'lungs crushed by the shock', 1); p.dust = max(p.dust, smooth(2e4, 9e4, pk));
        const open = los ? 1 : .55, v = b.dyn(r) * td * .3 * .68 / 75 * open; p.blast = b; // speed the wind can give a body before it dies away
        if (v > 2.2) { this.throwMan(p, dx / r * min(v * .1, 6), min(v * .06, 4), dz / r * min(v * .1, 6)); p.thrown = 1; this.stat.thrown++; } else if (p.st < 2 && p.alive) { p.run = 1; p.duck = pk > 3000 ? 2.5 : 0; p.still = false; }
        if (pk > 6000 && p.st < 3 && nearWall(city, p) && rnd() < .5) { p.wound = min(1, p.wound + .5); this.harm(p, 'cut by flying glass', rnd() < .08 + smooth(2e4, 7e4, pk) * .5); } });
    }
  }
  throwMan(p, vx, vy, vz) {
    if (p.st >= 2 && p.rag && !p.rag.done) { for (let i = 0; i < 45; i += 3) { p.rag.v[i] += vx; p.rag.v[i + 1] += vy; p.rag.v[i + 2] += vz; } return; } const cam = this.R.cam.position, P = this.jp || (this.jp = new Float32Array(45)); if (p.rag) { p.rag.done = false; p.rag.quiet = 0; for (let i = 0; i < 45; i += 3) { p.rag.v[i] = vx; p.rag.v[i + 1] = vy; p.rag.v[i + 2] = vz; } this.act.add(p); return; }
    gait(P, p.x, p.y, p.z, p.hd, p.ph, p.still ? 0 : 1, p.run, 0); p.rag = new Ragdoll(P, vx, vy, vz, .5); p.st = 2; this.act.add(p); p.vmax = 0;
  }
  get act() { return this._act || (this._act = new Set()); }
  carsHit(b) {
    const { city } = this, t0 = this.t, yf = max(b.y, b.fbMax * .3), F = b.fragments();
    for (const a of this.cars) {
      const dx = a.x - b.x, dz = a.z - b.z, r = max(hypot(dx, dz), .4), pk = b.peak(r); if (!a.st && r < 4000) this.at(t0 + rr(.5, 1.6) + (pk < 300 ? 3 : 0), () => { a.brake = 0; }); if (pk < 250 && b.heat(r) < CAL) continue; const ta = b.arrival(r), los = city.clear(b.x, yf, b.z, a.x, 1, a.z), q = b.heat(r) / CAL * (los ? 1 : .03);
      if (q > 9) this.at(t0 + b.tMax * 2.5, () => { a.char = max(a.char, smooth(8, 42, q)); a.log.push(`paint scorched, ${round(q)} cal/cm²`); if (q > 24) { this.fire(a.x, .9, a.z, 1.5, 60 + rnd() * 80); this.wreck(a); } }); if (F && los && r < 90) this.at(t0 + r / F.v, () => { if (rnd() < F.n * 4 / (4 * PI * r * r)) { a.glass = 1; a.dent = max(a.dent, .18); a.log.push('riddled with fragments'); } });
      this.at(t0 + ta, () => { const c = CARS[a.ty], td = b.duration(r); if (rnd() < paneBreak(pk * .75, td, .02)) { a.glass = 1; a.log.push('windows blown out'); } a.dent = max(a.dent, smooth(14e3, 230e3, pk * min(1, td / .012))); if (pk > 700 && pk < 3.5e4 && a.ty < 2 && a.park && rnd() < .55 && a.dent < .4) a.alarm = this.t + rr(14, 40); if (a.dent > .3) this.wreck(a);
        const I = b.dyn(r) * td * .3 * c.L * c.H * 1.05 + reflectedPressure(pk) * c.L * c.H * min(td * .45, c.H / 420); const v = I / c.m; if (v > 1 || hypot(r, b.y) < b.fbMax) { a.blast = b; a.los = los; this.push(a, dx / r, dz / r, reflectedPressure(pk) * c.L * c.H * min(td * .45, c.H / 420) / c.m, r); a.vf = v; if (v > 3) a.log.push(`hit by ${round(windBehind(pk))} m/s wind`); } }); }
  }
  wreck(a) { if (!a.wreck) { a.wreck = 1; this.stat.cars++; } a.alarm = 0; }
  push(a, ux, uz, v, r) {
    const c = CARS[a.ty]; if (!a.box) { const q = qaxis(0, 1, 0, a.hd); a.box = new Box(a.x, c.H / 2, a.z, q, c.m, c.L / 2, c.H / 2, c.W / 2, .5); if (!a.park && a.brake) { a.box.vx = cos(a.hd) * a.v; a.box.vz = -sin(a.hd) * a.v; } } const B = a.box; B.done = false; B.quiet = 0; const lift = .2 + .3 * smooth(14, 2, r / a.blast.cr * 3); v = min(v, a.blast.nuclear ? 160 : 45); B.vx += ux * v; B.vz += uz * v; B.vy += v * lift * .6; const s = v / c.H * .55; B.w[0] += uz * s + rr(-.2, .2) * v * .3; B.w[2] += -ux * s; B.w[1] += rr(-.25, .25) * min(v, 8); a.st = 1; (this.actC || (this.actC = new Set())).add(a);
  }

  // ---------------------------------------------------------------- ground, fragments, fire
  ground(b) {
    const t = this.t, c = b.cr, R = b.craterR;
    if (R > .05) { const n = min(1500, 160 + 26 * c | 0); for (let i = 0; i < n; i++) { const a = rnd() * 6.283, e = rr(.75, 1.45), v = clamp(3.2 * sqrt(G * max(R, 1)) * rr(.4, 1.5), 4, 190); const d = R * sqrt(rnd()) * .8; this.deb(b.x + cos(a) * d, .2, b.z + sin(a) * d, cos(a) * cos(e) * v, sin(e) * v, sin(a) * cos(e) * v, rr(.04, .16) * clamp(R * .55, .5, 14) * (rnd() < .1 ? 2 : 1), 1, t + .002); }
      const m = b.nuclear || c > 2.5 ? 0 : min(46, 12 + c * 1.6); for (let i = 0; i < m; i++) { const a = rnd() * 6.283, v = c * rr(2, 9); this.part(b.x + cos(a) * R * .6, .3, b.z + sin(a) * R * .6, cos(a) * v * .35, v * rr(.5, 1.7), sin(a) * v * .35, c * .4, c * rr(1, 2), 0, rr(4, 9) * (1 + c * .05), { tau: .16 + c * .02, rise: -.4, alpha: .85 }); } }
    if (!b.nuclear) { // base surge of street dust and the burning gas itself
      const m = min(54, 14 + c * 1.6); for (let i = 0; i < m; i++) { const a = i / m * 6.283 + rnd() * .2, v = c * rr(9, 22); const q = c > 2.5 ? b.fbMax * 1.15 : c * .5; this.part(b.x + cos(a) * q, .3 + rnd() * c * .1, b.z + sin(a) * q, cos(a) * v, rnd() * c * .7, sin(a) * v, c * .3, c * rr(1, 1.9), 0, rr(5, 12) * (1 + c * .03), { tau: .16 + .003 * c, rise: .15, alpha: .62 }); }
      if (b.y < c) for (let i = 0; i < min(90, 24 + c * 2); i++) { const a = rnd() * 6.283, e = rr(.1, 1.5), v = rr(24, 70) * (1 + c * .05); this.part(b.x, .4 + b.y, b.z, cos(a) * cos(e) * v, sin(e) * v, sin(a) * cos(e) * v, .012 + .004 * c, .012 + .004 * c, 3, rr(.4, 1.5) * (1 + c * .04), { tau: .55 }); } }
    const F = b.fragments(); if (F) { const { city } = this; for (let i = 0; i < 260; i++) { const a = rnd() * 6.283, e = asin(rr(-.02, .55)), ux = cos(a) * cos(e), uy = sin(e), uz = sin(a) * cos(e); if (i < 110) this.part(b.x, .5, b.z, ux * F.v * .35, uy * F.v * .35, uz * F.v * .35, .02 + F.m * 2, .02, 3, rr(.08, .22), { tau: .12 }); for (let s = 1; s < F.r * 3; s += 1.2) { const y = .4 + uy * s, h = city.height(b.x + ux * s, b.z + uz * s); if (h > y) { const T = t + s / (F.v * .7), X = b.x + ux * (s - .7), Z = b.z + uz * (s - .7); this.part(X, y, Z, -ux * 2, .6, -uz * 2, .1 + F.m * 6, .5 + F.m * 60, 0, rr(.8, 2), { tau: .3, alpha: .7, birth: T }); if (i & 1) this.deb(X, y, Z, -ux * rr(1, 5), rr(0, 3), -uz * rr(1, 5), rr(.02, .06), 1, T); break; } } } }
    // fires lit by the heat pulse, or left by the charge
    if (b.nuclear) { const cam = this.R.cam.position, rf = b.radiusFor(q => b.heat(q), 11 * CAL), L = this.city.b.filter(c => { const r = hypot(c.x - b.x, c.z - b.z); return r < rf && r > b.fbMax * .5 && hypot(c.x - cam.x, c.z - cam.z) < 2600; }); let n = 0; b.fireR = rf; for (let i = 0; i < L.length * 3 && n < 58; i++) { const c = L[rnd() * L.length | 0], d = hypot(c.x - cam.x, c.z - cam.z); if (rnd() > 420 / (d + 200)) continue; const l = hypot(b.x - c.x, b.z - c.z) || 1; if (!this.city.clear(b.x, max(b.y, 40), b.z, c.x + (b.x - c.x) / l * c.w * .8, min(c.h * .7, 60), c.z + (b.z - c.z) / l * c.d * .8)) continue; n++; const T = b.tMax * 2 + rnd() * 4; this.at(t + T, () => { const y = c.done ? 1.5 : min(c.h * rr(.2, .9), 90), k = c.done ? .1 : .5; this.fire(c.x + (b.x - c.x) / l * c.w * k, y, c.z + (b.z - c.z) / l * c.d * k, clamp(sqrt(c.w * c.d) * .22, 1.6, 7), 150 + rnd() * 200, c); }); } this.stat.fires += round(PI * rf * rf / 1e6 * 30); }
    else if (b.w.kg > 5) { const n = min(9, 2 + c / 6 | 0); for (let i = 0; i < n; i++) { const a = rnd() * 6.283, d = b.fbMax * rr(.4, 1.4); this.at(t + .4, () => this.fire(b.x + cos(a) * d, .3, b.z + sin(a) * d, rr(.6, 1.6) * (1 + c * .02), rr(18, 60))); this.stat.fires++; } }
  }
  fire(x, y, z, s, life, c) { if (this.fires.length > 70) return; this.fires.push({ x, y, z, s, t1: this.t + life, t0: this.t, a: 0, c, k: rnd() }); }

  // ---------------------------------------------------------------- what the viewer goes through
  listener(b) { const c = this.R.cam.position; const r = hypot(c.x - b.x, c.z - b.z), s = hypot(r, c.y - b.y), q = c.y > 60 && b.nuclear ? min(r, s) : r; const rr_ = max(b.nuclear ? r : s, .3); return { r: rr_, s, p: b.peak(rr_), td: b.duration(rr_), ta: b.arrival(rr_), wind: windBehind(b.peak(rr_)), heat: b.heat(r) / CAL, dose: b.dose(r) }; }
  observer(b) {
    const o = this.listener(b), t = this.t, L = (dt, txt, k) => this.at(t + dt, () => this.onLog(dt, txt, k)), psi = o.p / PSI, km = v => v < 950 ? round(v) + ' m' : (v / 1000).toFixed(v < 9500 ? 1 : 0) + ' km', los = this.city.clear(b.x, max(b.y, b.fbMax * .4), b.z, this.R.cam.position.x, this.R.cam.position.y, this.R.cam.position.z); b.obs = o; o.los = los;
    if (b.nuclear) { L(0, `Flash. ${b.kt >= 1 ? 'Two pulses of light: the shock front hides the fireball for a moment, then it shines through again.' : 'A double pulse of light, too quick to see apart.'}`, 'flash'); L(b.tMax, `Heat at its peak. ${los ? o.heat >= .5 ? `${o.heat < 10 ? o.heat.toFixed(1) : round(o.heat)} cal/cm² where you stand${o.heat > b.burn3 / CAL ? ': third-degree burns' : o.heat > b.burn3 / CAL * .62 ? ': second-degree burns' : o.heat > b.burn3 / CAL * .33 ? ': like a bad sunburn' : ''}.` : 'You barely feel it from here.' : 'Buildings shade you from it.'}`, 'heat'); L(b.tMax * 5.5, `Fireball fully grown, ${km(b.fbMax * 2)} across.`, 'fire'); }
    else L(0, b.w.kg < 1 ? 'Detonation. The burnt gas glows for a few thousandths of a second.' : `Detonation. Fireball ${km(b.fbMax * 2)} across.`, 'flash');
    if (b.contact && b.w.kg > 50) { const tg = o.s / 2600; if (o.ta - tg > .12) L(tg, 'The ground jolts first: the shock runs faster through rock than through air.', 'ground'); }
    L(o.ta, psi > .02 ? `Shock wave reaches you, ${psi < 10 ? psi.toFixed(psi < .1 ? 2 : 1) : round(psi)} psi${o.p > 900 ? `, travelling at Mach ${shockMach(o.p).toFixed(2)} with ${round(o.wind * 2.237)} mph of wind behind it` : ', by now just a boom'}.` : 'The sound reaches you, a distant thud.', 'shock');
    if (b.nuclear && b.y > 0) { const r2 = hypot(o.r, this.R.cam.position.y + b.y), xm = DNAmach(b) ; const reg = o.r < xm || this.R.cam.position.y > 150; if (reg) { const d = max((r2 - o.s) / C0, .03); o.second = d; L(o.ta + d, 'Second boom: the same shock, bounced off the ground.', 'shock'); } else L(o.ta + .02, 'One merged boom here: the direct and ground-reflected shocks have joined into a single front, the Mach stem.', 'note'); }
    else { o.second = o.td * 2.2 + .012 * b.cr * .5 + o.s * .00028; if (o.p > 150) L(o.ta + o.second, 'Second, weaker shock: gas rushing back into the burst collapses and rebounds.', 'shock'); }
    if (o.p > 2500) L(o.ta + o.td * 1.6, 'The wind turns round and pulls back toward the burst.', 'wind');
    if (b.nCol) L(b.arrival(b.radiusFor(b.peak, 3.5 * PSI)) + 1, `${b.nCol.toLocaleString('en-US')} buildings are coming down.`, 'fall'); if (b.kt >= 1) { const c = cloudSetup(b); L(70, `The cloud is still climbing and pulling dust up its stem.`, 'cloud'); L(480, `The cloud levels off near ${round(c.top / 1000)} km.`, 'cloud'); }
    if (this.humid && b.kt >= 5) L(b.arrival(b.fbMax * 3.2), 'A white shell of cloud forms where the air behind the shock is stretched and chilled, then fades.', 'cloud');
    this.at(t + o.ta, () => { this.shake = max(this.shake, clamp(o.p / 9000, 0, 1.6) * min(1, .35 + o.td)); this.shakeT = o.td; }); if (b.contact) this.at(t + o.s / 2600, () => { this.shake = max(this.shake, clamp(pow15(b.cr * 6 / o.s) * .5, 0, .5)); });
  }

  // ---------------------------------------------------------------- clouds from the worker
  cloudIn(m) {
    const c = this.cl[m.slot]; if (!c || c.id !== m.id) return; const T = this.R.clouds[m.slot], U = this.R.u, k = m.slot ? 'w' : 'v'; c.busy = false; const first = !c.st; c.s0 = c.st || m.st; c.st = m.st; c.h0 = first ? m.st.h : c.h1; c.h1 = m.st.h; c.t = first ? 0 : c.t1; c.t1 = m.st.time; c.w0 = this.t;
    const tmp = T.A0; T.A0 = T.A1; T.A1 = tmp; T.A1.image.data = m.A; T.A1.needsUpdate = true; if (first) { T.A0.image.data = m.A; T.A0.needsUpdate = true; } T.B1.image.data = m.B; T.B1.needsUpdate = true; U[k + 'A0'].value = T.A0; U[k + 'A1'].value = T.A1; c.ready = true;
  }
  stepClouds() {
    const U = this.R.u; for (let i = 0; i < 2; i++) {
      const c = this.cl[i], Q = U.vQ.value[i]; if (!c || !c.ready) { Q.z = 0; continue; } const b = c.b, te = this.t - b.t0, ts = te - c.start; const age = b.nuclear ? 1500 : 40 + 14 * sqrt(b.cr) * 3; if (te > age) { Q.z = 0; this.cl[i] = null; this.worker.postMessage({ cmd: 'drop', slot: i }); continue; }
      const lead = clamp(max(this.rate || .016, .012) * 2.2, .004 * sqrt(b.fbMax), 2.5); if (!c.busy && ts + lead * .5 > c.t1 && ts > 0) { c.busy = true; this.worker.postMessage({ cmd: 'step', slot: i, id: c.id, dt: max(ts + lead - c.t1, 1e-4), max: 4 }); }
      const k = c.t1 > c.t ? clamp((ts - c.t) / (c.t1 - c.t), 0, 1) : 1, R0 = c.cs.R0, vis = max(b.fireballRadius(te) / b.fbMax, .02), E = max(1, 1 / vis), st = c.st; const SC = max(R0, st.edgeR * .55); U.vP.value[i].set(b.x + U.uWind.value.x * max(ts, 0) * .6, b.z + U.uWind.value.y * max(ts, 0) * .6, c.h0, c.h1); Q.set(R0, k, 1, E);
      const cool = b.nuclear ? 1 : 1; U.vR.value[i].set(c.cs.zc, b.temperature(te) * cool, max(st.sMax, .02), b.nuclear ? 1 : 0); U.vS.value[i].set(max(st.edgeZ, c.cs.zc + R0 * 1.4) * 1.1, max(st.edgeR, R0 * 1.4, c.cs.dustR * 1.02) * 1.25, st.L1, st.L2); U.vW.value.setComponent(i, st.blend); U.uDs.value.setComponent(i, exp(-max(te - 25, 0) / (b.nuclear ? 42 : 20))); U.uDs.value.setComponent(i + 2, b.nuclear ? min(R0 * .7, 420) : R0 * .5); U.vW.value.setComponent(i + 2, (b.nuclear ? .1 : .5) + (b.nuclear ? .9 : .5) * smooth(.15, 1, max(ts, 0) / (2 * sqrt(R0 / G)))); U.vU.value[i].set(b.y, SC, (b.id * .37) % 1, b.nuclear ? 1 : .55); c.fade = 1;
      if (b === this.light) this.hot = max(st.hotZ || c.cs.zc, 0);
    }
    const c = this.cl.find(c => c && c.ready && c.b.kt > .5); if (c && this.t - c.b.t0 > 25) U.uCS.value.set(c.b.x, c.b.z, c.st.top * .8, c.st.radius); else U.uCS.value.w = 0;
  }
  lights() {
    const U = this.R.u, b = this.light, F = U.uFl.value, C = U.uFlC.value; F.w = 0; if (b) { const te = this.t - b.t0; const P = b.power(te); if (te >= 0 && P > b.eTh / b.tMax * 1e-4 && te < (b.nuclear ? 90 : b.tGlow * 9)) { const T = max(b.temperature(te), 1000), c = bb(T), l = c[0] * .3 + c[1] * .55 + c[2] * .15, E = P / (4 * PI) / 1000 * 20 * smooth(900, 2100, b.temperature(te)); const E1 = b.nuclear ? max(1 / max(b.fireballRadius(te) / b.fbMax, .02), 1) : 1; const y = b.y + ((this.hot || b.y) - b.y) / E1; F.set(b.x, max(y, b.fireballRadius(te) * .55), b.z, 1); C.set(c[0] / l * E, c[1] / l * E, c[2] / l * E); U.uFlR.value = max(b.fireballRadius(te), .2); } }
    for (const b of this.ev) if (b) U.evC.value[b.slot].y = b.heatSoFar(1e3, this.t - b.t0) / max(b.heat(1e3), 1e-30);
    // the nearest fires light their surroundings
    const cam = this.R.cam.position, L = this.fires.map(f => [hypot(f.x - cam.x, f.y - cam.y, f.z - cam.z), f]).sort((a, b) => a[0] - b[0]).slice(0, 12); L.forEach(([, f], i) => { U.uPL.value[i].set(f.x, f.y + f.s, f.z, f.s * 1.2); const k = f.s * f.s * 26 * (.75 + .25 * sin(this.t * 13 + f.k * 9) * sin(this.t * 7.3 + f.k * 30)) * min(1, (this.t - f.t0) * .6, (f.t1 - this.t) * .2); U.uPC.value[i].set(k, k * .4, k * .1); }); U.uNP.value = L.length;
    // the condensation shell
    const W = U.uWp.value; W.z = 0; const n = this.last; if (n && n.nuclear && this.humid && n.kt >= 5) { const te = this.t - n.t0, R = n.frontAir(te) * .9, p = n.peak(max(sqrt(max(R * R - n.y * n.y, 1)), 1)); const a = smooth(n.fbMax * 2.1, n.fbMax * 3.4, R) * smooth(n.fbMax * 9.5, n.fbMax * 5.2, R); if (a > 0 && te > 0) { U.uWl.value.set(n.x, n.y, n.z, 0); W.set(R, R * .13, a * .4); } }
  }
  shocks() { const out = []; for (const b of this.ev) { if (!b) continue; const te = this.t - b.t0; if (te <= 0 || te > 60) continue; const R = b.frontAir(te), p = b.peak(max(R * .9, b.rMin)); const k = clamp(pow15(p / 4e4), 0, 1) * smooth(300, 2500, p); if (k <= .004) continue; out.push({ x: b.x, y: b.y, z: b.z, R, k: min(k, .9), d: .02, t: te }); if (b.y > 20 && R > b.y) out.push({ x: b.x, y: -b.y, z: b.z, R, k: min(k * .7, .7), d: .018, t: te }); } return out.sort((a, b) => a.t - b.t).slice(0, 3); }

  // ---------------------------------------------------------------- stepping
  step(dt) {
    if (dt <= 0) return; this.rate = dt; let left = dt; const sub = 1 / 90; const fr = this.free.length; const nsub = min(ceil(left / sub), fr > 6000 ? 2 : fr > 2000 ? 4 : 14), h = left / nsub; this.fixed = min(h, .034);
    for (let s = 0; s < nsub; s++) { this.t += h; while (this.q.length && this.q[0][0] <= this.t) { const [, f] = this.pop(); f(); } this.tick = (this.tick || 0) + 1; if (this.nChunk < 5000) this.moveChunks(this.fixed); this.moveBodies(this.fixed); } if (this.nChunk >= 5000) this.moveChunks(min(dt, .034));
    for (const c of this.cars) if (!c.st) { if (!c.brake && c.v > 0) c.v = max(0, c.v - 7 * dt); if (!c.park && c.v > 0) this.carPose(c, dt); } for (const p of this.people) if (p.st < 2) { if (p.duck > 0) p.duck -= dt; else this.walk(p, min(dt, .5)); }
    this.runFires(dt); this.stepClouds(); if (this.dirtyHM && this.t > this.hmT) { this.dirtyHM = false; this.hmT = this.t + .6; this.R.hmTex.needsUpdate = true; this.lit?.clear(); } this.shake *= exp(-dt * 1.9);
  }
  windAt(x, z) { let wx = 0, wz = 0, rho = 1.225; for (const b of this.ev) { if (!b) continue; const te = this.t - b.t0; if (te > 90) continue; const dx = x - b.x, dz = z - b.z, r = max(hypot(dx, dz), .5), w = b.wind(r, te); if (w) { wx += dx / r * w; wz += dz / r * w; rho = max(rho, 1.225 * (1 + min(b.peak(r) / P0 * .7, 4))); } } return this._w = [wx, wz, rho], this._w; }
  gnd = (x, z) => { const i = (x / PCELL + PILE / 2) | 0, j = (z / PCELL + PILE / 2) | 0; let g = i < 0 || j < 0 || i >= PILE || j >= PILE ? 0 : this.pile[j * PILE + i]; for (const b of this.ev) if (b && b.craterR > .3) { const r = hypot(x - b.x, z - b.z) / b.craterR; if (r < 1 && this.t > b.t0) g -= (1 - r * r) * b.craterD; } return g; };
  wall = (x, y, z) => { const h = this.city.height(x, z); return h > y + .6 && h > 3.5; };
  moveBodies(h0) {
    for (const p of this.act) { const g = p.rag; if (g.done) { this.act.delete(p); continue; } let h = h0; if (!(p.dc < 220)) { if ((p.id + this.tick) % 3) continue; h = min(h0 * 3, .034); } const [wx, wz] = this.windAt(g.p[0], g.p[2]); const los = p.d && !p.d.los ? .5 : 1; const hit = g.step(h, wx * los, wz * los, this.gnd, this.wall); const v = hypot(g.v[0], g.v[1], g.v[2]); if (v > (p.vmax || 0)) p.vmax = v; if ((hit > 4 || g.p[1] < .4 && p.vmax > 7 && !p.landed) && p.alive) { const s = max(hit, p.vmax * .75); p.landed = 1; if (rnd() < throwDeath(s)) this.harm(p, `thrown ${p.vmax.toFixed(0)} m/s into ${hit > 4 ? 'a wall' : 'the ground'}`, 1); else this.harm(p, `knocked flying at ${p.vmax.toFixed(0)} m/s`, 0); } p.x = g.p[0]; p.y = 0; p.z = g.p[2]; }
    const h = h0; if (this.actC) for (const a of this.actC) { const B = a.box, c = CARS[a.ty]; if (B.done) { this.actC.delete(a); continue; } const [wx, wz, rho] = this.windAt(B.x, B.z), l = a.los === false ? .55 : 1; B.step(h, wx * l, wz * l, c.L * c.H * .95, rho, this.gnd, this.wall); if (B.hit > 3.5) { a.dent = min(1, a.dent + B.hit * .02); a.glass = 1; if (B.hit > 6) { this.wreck(a); if (rnd() < .3) for (let k = 0; k < 5; k++) this.deb(B.x, B.y, B.z, rr(-5, 5), rr(1, 6), rr(-5, 5), rr(.05, .3), rnd() < .5 ? 2 : 0, this.t); } } a.x = B.x; a.z = B.z; a.y = B.y - c.H / 2; }
  }
  moveChunks(h) {
    const C = this.c, cam = this.R.cam.position;
    for (let gi = this.groups.length - 1; gi >= 0; gi--) { // an upper block coming down on what is under it, floor by floor
      const g = this.groups[gi]; g.v += h * G * (g.drop < 4 ? .55 : .68); g.v = min(g.v, 58); g.drop += g.v * h; g.om += h * .055 * g.topple * (1 + g.tilt * 3); g.tilt = min(g.tilt + g.om * h, .42); const H = g.y0, px = g.c.x, pz = g.c.z, ct = cos(g.tilt), stt = sin(g.tilt), fall = H - g.drop; g.dust -= h; let alive = 0;
      const q = qaxis(g.dz, 0, -g.dx, g.tilt); while (g.below.length && g.below[g.below.length - 1] > fall - 2) { const L = g.below.pop(); for (const i of g.ids) if (C.st[i] === 2 && abs(C.rest[i * 3 + 1] - C.h[i * 3 + 1] - L) < 1.2) { const a = rnd() * 6.283, s = rr(2, 9); this.toFree(i, cos(a) * s + g.dx * 2, -g.v * .4, sin(a) * s + g.dz * 2); } if (g.dust <= 0) { g.dust = .22; const n = 4; for (let k = 0; k < n; k++) { const a = rnd() * 6.283; this.part(px + cos(a) * g.c.w * .5, max(L, 2), pz + sin(a) * g.c.d * .5, cos(a) * 17, rr(-3, 4), sin(a) * 17, 7, rr(20, 34), 0, rr(9, 19), { tau: .9, rise: .2, alpha: .75 }); } } }
      for (const i of g.ids) { if (C.st[i] !== 2) continue; const j = i * 3; const ry = C.rest[j + 1]; if (ry - C.h[j + 1] < H - .6) continue; const rx = C.rest[j] - px, rz = C.rest[j + 2] - pz, up = ry - H, al = rx * g.dx + rz * g.dz, off = al * ct + up * stt - al, y = H + up * ct - al * stt - g.drop; C.p[j] = C.rest[j] + g.dx * (off + g.drop * .02); C.p[j + 1] = y; C.p[j + 2] = C.rest[j + 2] + g.dz * (off + g.drop * .02); C.q.set(q, i * 4); this.mark(i); if (y - C.h[j + 1] * .4 < max(this.gnd(C.p[j], C.p[j + 2]), 0)) { const a = rnd() * 6.283, s = rr(1, 7) + g.v * .16; this.toFree(i, cos(a) * s + g.dx * g.v * .3, -g.v * .25, sin(a) * s + g.dz * g.v * .3); g.lost++; } else alive++; }
      if (g.lost > 6 && !g.boomed) { g.boomed = 1; const c = g.c, S = clamp(sqrt(c.w * c.d) * .55, 6, 26), n = 26; for (let k = 0; k < n; k++) { const a = k / n * 6.283, v = rr(12, 27); this.part(px + cos(a) * c.w * .5, 2, pz + sin(a) * c.d * .5, cos(a) * v, rr(1, 8), sin(a) * v, S * .5, S * rr(1.6, 3), 0, rr(16, 34), { tau: 1.7, rise: .35, alpha: .78 }); } const d = hypot(px - cam.x, pz - cam.z); this.at(this.t + d / 3000, () => { this.shake = max(this.shake, clamp(c.h * 1.2 / (d + 40), 0, .6)); }); }
      if (!alive) this.groups.splice(gi, 1);
    }
    const W = this.ev.length && this.last ? this.t - this.last.t0 < 60 : false; let w = 0; const F = this.free;
    for (let k = 0; k < F.length; k++) {
      const i = F[k], j = i * 3, P = C.p, V = C.v, hy = min(C.h[j], C.h[j + 1], C.h[j + 2]); let vx = V[j], vy = V[j + 1], vz = V[j + 2]; const mA = C.h[j] * 2 * 270; // kg per m2 of face: walls, floors and air
      let wx = 0, wz = 0; if (W) { const b = this.last, dx = P[j] - b.x, dz = P[j + 2] - b.z, r = max(hypot(dx, dz), 1), u = b.wind(r, this.t - b.t0); wx = dx / r * u; wz = dz / r * u; } const rx = wx - vx, rz = wz - vz, s = hypot(rx, vy, rz), dr = min(.5 * 1.3 * 1.1 * s / mA * h, .5); vx += rx * dr; vz += rz * dr; vy += -vy * dr - G * h; let x = P[j] + vx * h, y = P[j + 1] + vy * h, z = P[j + 2] + vz * h; const g = this.gnd(x, z), q = C.q, w3 = C.w, o = i * 4;
      const wl = this.city.height(x, z); if (wl > y + 1.5 && wl > 9 && y > 0 && this.city.height(P[j], P[j + 2]) <= P[j + 1] + 1.5) { vx *= -.15; vz *= -.15; x = P[j]; z = P[j + 2]; }
      if (y < g + hy) { y = g + hy; if (vy < -7 && !C.hits[i]) { C.hits[i] = 1; const D = hypot(x - cam.x, z - cam.z); if (D < 900 && rnd() < .3) { const S = C.h[j] * 2; this.part(x, g + .5, z, rr(-3, 3), rr(1, 4), rr(-3, 3), S * .7, S * rr(1.8, 3.2), 0, rr(4, 11), { tau: .8, rise: .25, alpha: .55 }); if (D < 400) for (let n = 0; n < 3; n++) this.deb(x, g + .6, z, vx * .5 + rr(-6, 6), rr(2, 8), vz * .5 + rr(-6, 6), rr(.15, .7), 1, this.t, max(g, 0)); } } if (vy < 0) vy = -vy * .12; const f = exp(-h * 3.4); vx *= f; vz *= f; for (let a = 0; a < 3; a++) w3[j + a] *= exp(-h * 5); }
      const Q = [q[o], q[o + 1], q[o + 2], q[o + 3]]; qspin(Q, [w3[j], w3[j + 1], w3[j + 2]], h); q.set(Q, o); P[j] = x; P[j + 1] = y; P[j + 2] = z; V[j] = vx; V[j + 1] = vy; V[j + 2] = vz; this.mark(i);
      if (y <= g + hy + .02 && vx * vx + vz * vz < .5 && vy < 1) { C.slow[i] += h; if (C.slow[i] > .35) { C.st[i] = 4; const a = (x / PCELL + PILE / 2) | 0, b = (z / PCELL + PILE / 2) | 0; if (a >= 0 && b >= 0 && a < PILE && b < PILE) { const vol = 8 * C.h[j] * C.h[j + 1] * C.h[j + 2] * .16 / (PCELL * PCELL); const u = b * PILE + a; this.pile[u] = min(this.pile[u] + vol, 14); } continue; } } else C.slow[i] = 0; F[w++] = i;
    }
    F.length = w;
  }
  mark(i) { this.lo = min(this.lo ?? 1e9, i); this.hiC = max(this.hiC ?? -1, i); }
  runFires(dt) {
    const cam = this.R.cam.position; for (let i = this.fires.length - 1; i >= 0; i--) { const f = this.fires[i]; if (this.t > f.t1) { this.fires.splice(i, 1); continue; } if (f.c && f.c.done && !f.low) { f.low = 1; f.y = 2; } f.a += dt; const s = f.s, gap = .11 * (1 + hypot(f.x - cam.x, f.z - cam.z) / 700); let n = 0; while (f.a > gap && n++ < 3) { f.a -= gap; if (n === 3) f.a = 0; this.part(f.x + rr(-.5, .5) * s, f.y, f.z + rr(-.5, .5) * s, rr(-.4, .4), rr(.8, 1.8), rr(-.4, .4), s * .9, s * .5, 2, rr(.7, 1.4), { tau: .5, rise: 2.3 * sqrt(s), wind: .3 }); if (rnd() < .42) this.part(f.x + rr(-.3, .3) * s, f.y + s * 1.6, f.z + rr(-.3, .3) * s, rr(-.4, .4), 1.6, rr(-.4, .4), s * .9, s * rr(4, 7), 1, rr(9, 18), { tau: 1, rise: 2.4 * sqrt(s), alpha: .62, wind: 1.3 }); if (rnd() < .08) this.part(f.x, f.y + s, f.z, rr(-2, 2), rr(2, 6), rr(-2, 2), .03, .03, 3, rr(1, 2.4), { tau: .6 }); } }
  }

  // ---------------------------------------------------------------- hand the state to the GPU
  sync() {
    const { R } = this, cam = R.cam.position, C = this.c, X = R.ch; this.lights(); this.moveBomb(); R.u.uT.value = this.t;
    if (this.chunkDirty) { const S = X.cS.array; for (let i = 0; i < this.nChunk; i++) S[i * 4] = C.st[i] ? C.h[i * 3] * 2 : 0; X.cS.needsUpdate = X.cR.needsUpdate = X.cG.needsUpdate = true; this.chunkDirty = false; this.lo = 0; this.hiC = this.nChunk - 1; }
    if (this.hiC >= 0) { const P = X.cP.array, Q = X.cQ.array; for (let i = this.lo; i <= this.hiC; i++) { P[i * 4] = C.p[i * 3]; P[i * 4 + 1] = C.p[i * 3 + 1]; P[i * 4 + 2] = C.p[i * 3 + 2]; } Q.set(C.q.subarray(this.lo * 4, (this.hiC + 1) * 4), this.lo * 4); for (const a of [X.cP, X.cQ]) { a.clearUpdateRanges(); a.addUpdateRange(this.lo * 4, (this.hiC - this.lo + 1) * 4); a.needsUpdate = true; } this.lo = 1e9; this.hiC = -1; }
    if (this.partDirty) { for (const k of ['pA', 'pB', 'pC', 'pD']) R.pt[k].needsUpdate = true; this.partDirty = false; } if (this.debDirty) { for (const k of ['iA', 'iB', 'iC']) R.db[k].needsUpdate = true; this.debDirty = false; }
    // cars: detailed close by, simple beyond
    const n = [[0, 0], [0, 0], [0, 0]]; for (const a of this.cars) { const d = hypot(a.x - cam.x, a.z - cam.z, cam.y), h = d < 130 ? 0 : 1; if (d > 5200) continue; const g = R.cars[a.ty][h], i = n[a.ty][h]++ * 4, c = CARS[a.ty]; let q, y = 0; if (a.box) { q = a.box.q; const o = qrot(q, 0, -c.H / 2, 0); g.iP.array.set([a.box.x + o[0], a.box.y + o[1], a.box.z + o[2], a.seed], i); } else { q = qaxis(0, 1, 0, a.hd); g.iP.array.set([a.x, 0, a.z, a.seed], i); } g.iQ.array.set(q, i); g.iC.array.set([a.col[0], a.col[1], a.col[2], a.char], i); g.iD.array.set([a.dent, a.glass, a.alarm > this.t ? 1 : 0, a.crush], i); }
    R.cars.forEach((L, t) => L.forEach((g, h) => { g.m.geometry.instanceCount = n[t][h]; g.m.visible = n[t][h] > 0; for (const k of ['iP', 'iQ', 'iC', 'iD']) g[k].needsUpdate = true; }));
    // mannequins: jointed close by
    const near = []; for (const p of this.people) { if (p.st === 9) continue; p.dc = hypot(p.x - cam.x, p.z - cam.z, cam.y); if (p.dc < 150 || p.rag && !p.rag.done && p.dc < 500) near.push(p); } near.sort((a, b) => a.dc - b.dc); near.length = min(near.length, CAP.manHi); const set = new Set(near), B = R.bones.image.data, J = this.jp || (this.jp = new Float32Array(45)); const [H, L] = R.men; let i = 0;
    for (const p of near) { let P = J; if (p.rag) P = p.rag.p; else gait(J, p.x, p.y, p.z, p.hd, p.ph, p.still && !p.run ? 0 : 1, p.run, clamp(p.duck || 0, 0, 1)); limbs(P, B, i * 88); const o = i * 4; H.iP.array.set([p.x, p.y, p.z, p.seed], o); H.iC.array.set([p.cd[0], p.cd[1], p.char, 0], o); H.iD.array.set([i, p.wound, p.dust, p.fire && this.t % 9999 < 9e9 ? (p.fire = max(0, p.fire - .0007)) : 0], o); i++; } R.bones.needsUpdate = i > 0; H.m.geometry.instanceCount = i; i = 0;
    for (const p of this.people) { if (p.st === 9 || set.has(p) || p.dc > 2600) continue; const o = i * 4; let q; if (p.rag) { const g = p.rag.p; const dx = g[3] - g[0], dy = g[4] - g[1], dz = g[5] - g[2], l = hypot(dx, dy, dz) || 1, a = Math.acos(clamp(dy / l, -1, 1)), m = hypot(dx, dz) || 1; q = qaxis(dz / m, 0, -dx / m, a); L.iP.array.set([g[0] - dx / l * .93, g[1] - dy / l * .93, g[2] - dz / l * .93, p.seed], o); } else { q = qaxis(0, 1, 0, -p.hd); L.iP.array.set([p.x, p.y, p.z, p.seed], o); } L.iQ.array.set(q, o); L.iC.array.set([p.cd[0], p.cd[1], p.char, 0], o); L.iD.array.set([-1, p.wound, p.dust, 0], o); i++; } L.m.geometry.instanceCount = i;
    for (const g of [H, L]) for (const k of ['iP', 'iQ', 'iC', 'iD']) g[k].needsUpdate = true;
  }
}
function pow15(x) { return x * sqrt(x); }
const fact = n => { let f = 1; for (let i = 2; i <= n; i++) f *= i; return f; }, ceil = Math.ceil, asin = Math.asin;
const nearWall = (city, p) => { for (const [x, z] of [[4, 0], [-4, 0], [0, 4], [0, -4]]) if (city.height(p.x + x, p.z + z) > 3) return true; return false; };
export const DNAmach = b => { const sh = b.y / b.c; return (sh ** 2.5 / 5822 + 2.09 * Math.pow(sh, .75)) * b.c; };
