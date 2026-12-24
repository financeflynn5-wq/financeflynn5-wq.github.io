// One tick of the world, in order: hands, body, laser, animals, camp, sky, dust, sound, paper.
import * as THREE from 'three';
import { U, clamp, lerp, damp, smooth, SUN_DIR, casters } from './core.js';
import * as T from './terrain.js';
import { CAMP, PAD } from './camp.js';
import { KINDS, ORDER } from './items.js';
import { placeAt, THOUGHTS } from './moments.js';
const V3 = THREE.Vector3, { sin, cos, PI, hypot, atan2, max, min, abs, random } = Math;
const SAND = [.80, .53, .37], RED = [.70, .36, .24], PALE = [.86, .78, .74], MOSS = [.46, .44, .26], WATER = [.80, .92, .95], TEAL = [.12, 1.5, 1.2], GOLD = [2.2, 1.2, .45];

export class Game {
  constructor(A) {
    Object.assign(this, A); this.A = A; this.on = false; this.menu = false; this.cat = false; this.photo = null; this.T = 0; this.logged = 0; this.count = 0; this.first = {}; this.hintT = 0; this.set = 'drive'; this.acc = [0, 0, 0, 0]; this.sun = 1; this.f = 0; this.muz = new V3(); this.chest = new V3(); this.scr = 0; this.heldT = 0; this.beamWas = false; this.still = 0; this.titleT = 0; this.wall = 0; this.tremble = 0;
    for (const w of this.rover.wheels) { w.lx = 0; w.lz = 0; w.along = 0; }
    const ev = this.A.events; ev.onReveal = () => { if (this.photo) this.togglePhoto(); this.showCat(false); }; ev.onAfter = () => this.after();
  }
  say(k, t, d) { if (this.first[k]) return false; this.first[k] = 1; this.ui.say(t, d); return true; }
  clock() { const m = 9 * 60 + 12 + this.T / 60; return `${String((m / 60 | 0) % 24).padStart(2, '0')}:${String(m % 60 | 0).padStart(2, '0')}`; }

  start() {
    if (this.on) return; this.on = true; const { player, camera, ui, input } = this; player.first = false; player.tr = 1; player.trT = 2.8; player.from = camera.position.clone(); player.fromQ = camera.quaternion.clone(); player.fov = camera.fov; player.ct.copy(this.rover.pos).y += 1.12; player.idle = 9; player.yaw = atan2(this.rover.fwd.x, this.rover.fwd.z); player.pitch = .14; ui.start(); input.on = true; this.hintT = 26; this.post.dof.on = 0;
    ui.say('Nice morning. It’s always a nice morning here.', 4.5); ui.say('Anything loose, I can lift. Anything I bring back to the pad gets logged.', 6);
  }
  after() {
    this.ui.say('It left the light on for us.', 5); if (this.items.log.pip) this.ui.say('I should let that pip out.', 5); this.ui.say('Press T and it will turn the lamp off again.', 6); this.hintT = 14; this.hset = 'after';
  }
  showMenu(on) { if (this.menu === on || !this.on) return; this.menu = on; this.ui.show('menu', on); if (on) { this.input.unlock(); this.showCat(false); } else { this.input.lock(); this.A.canvas.focus({ preventScroll: true }); } }
  showCat(on) { if (this.cat === on || !this.on) return; this.cat = on; if (on) { this.ui.catalogue(this.items.log); this.input.unlock(); } this.ui.show('cat', on); if (!on && !this.menu) { this.input.lock(); this.A.canvas.focus({ preventScroll: true }); } }
  /** loss of the mouse means the person wants out */
  lockLost() { if (this.on && !this.cat && !this.menu && this.twist.state !== 'reveal' && !this.input.touch) this.showMenu(true); }
  togglePhoto() {
    const { camera, ui } = this; if (this.photo) { this.photo = null; document.body.classList.remove('photo'); this.post.dof.on = 0; ui.sub(null); this.player.tr = .4; this.player.from = camera.position.clone(); this.player.fromQ = camera.quaternion.clone(); return; }
    const d = camera.getWorldDirection(new V3()); this.photo = { p: camera.position.clone(), yaw: atan2(d.x, d.z), pitch: Math.asin(-d.y), fov: camera.fov, v: new V3(), t: 0, foc: 8 }; document.body.classList.add('photo'); ui.sub(PHOTO);
  }
  stepPhoto(dt) {
    const h = this.photo, I = this.input, c = this.camera, [x, y] = I.axis(), k = I.k; h.t += dt; if (h.t > 5) { this.ui.sub(null); if (I.hit.KeyC || I.hit.Space || I.hit.Tab) { h.t = 0; this.ui.sub(PHOTO); } } const s = .0021 * I.sens * h.fov / 58; h.yaw -= I.mx * s; h.pitch = clamp(h.pitch + I.my * s, -1.5, 1.5); h.fov = clamp(h.fov * (1 + I.wheel * .07), 9, 95); const f = _a.set(sin(h.yaw) * cos(h.pitch), -sin(h.pitch), cos(h.yaw) * cos(h.pitch)), r = _b.set(-cos(h.yaw), 0, sin(h.yaw)); const sp = k.ShiftLeft ? 16 : 4.5; _c.set(0, ((k.KeyE ? 1 : 0) - (k.KeyQ ? 1 : 0)) * sp, 0).addScaledVector(f, y * sp).addScaledVector(r, x * sp); h.v.lerp(_c, 1 - Math.exp(-6 * dt)); h.p.addScaledVector(h.v, dt); const far = _c.copy(h.p).sub(this.player.pos); if (far.length() > 90) h.p.copy(this.player.pos).add(far.setLength(90)); const R = hypot(h.p.x, h.p.z); if (R > 954) { h.p.x *= 954 / R; h.p.z *= 954 / R; } h.p.y = max(h.p.y, max(T.height(h.p.x, h.p.z), 0) + .18);
    c.position.copy(h.p); c.up.set(0, 1, 0); c.lookAt(_c.copy(h.p).add(f)); c.fov = h.fov; c.updateProjectionMatrix(); c.updateMatrixWorld(); h.foc = damp(h.foc, this.focusAt(h.p, f), 7, dt); this.post.dof.focus = h.foc; this.post.dof.on = damp(this.post.dof.on, .85, 4, dt);
  }
  /** how far away is whatever the lens is pointed at? */
  focusAt(o, d) {
    let b = this.world.ray(o, _d.copy(o).addScaledVector(d, 160), .8) * 160; const test = (p, up, r) => { _e.copy(p).sub(o); _e.y += up; const l = _e.dot(d); if (l < .3 || l > b) return; if (_e.lengthSq() - l * l < r * r) b = l; }; test(this.rover.pos, .4, 1.3); test(this.astro.pos, 1, .7); const C = this.critters; for (const s of C.str) test(s.w.pos, 3.4, 2.2); for (const q of C.til) test(q.pos, .8, .7); for (const q of C.pip) test(q.pos, .2, .35); test(C.sl.w.pos, .8, 1); for (const s of C.sky) test(s.m.position, 0, 8); return max(b, .4);
  }

  /** the view behind the title: a slow walk round the rover, valley beyond */
  title(dt) {
    this.titleT += dt; const c = this.camera, r = this.rover.pos, t = this.titleT; const a = -.66 + .16 * sin(t * .045), n = clamp((1.7 - c.aspect) / .9, 0, 1), d = 6.6 + .5 * sin(t * .06) + n * 1.4; c.position.set(r.x + sin(a) * d, 0, r.z + cos(a) * d); c.position.y = max(T.height(c.position.x, c.position.z) + .55, r.y + .10 + .10 * sin(t * .05)); c.up.set(0, 1, 0); _a.set(r.x + .9 + 1.0 * sin(t * .04), r.y + 1.35, r.z - 12); if (n) _a.sub(c.position).normalize().lerp(_b.set(r.x, r.y + 1.5, r.z).sub(c.position).normalize(), n * .55).add(c.position); c.lookAt(_a); c.fov = 47; c.updateProjectionMatrix(); c.updateMatrixWorld(); this.post.dof.on = .16; this.post.dof.focus = c.position.distanceTo(r);
  }

  tick(real) {
    const { A, player, input: I, items, rover, astro, critters, ui, twist, camera, camp, env, particles, snd } = this; this.f++; I.poll(real); const paused = this.menu || this.cat || !!this.photo; const dt = this.on && paused ? 0 : real; const reveal = twist.state === 'reveal' && twist.t > 4.9; const play = this.on && !paused && !reveal;
    if (this.on) this.keys(play, reveal);
    if (this.photo) this.stepPhoto(real);
    if (dt > 0) {
      U.uTime.value += dt; if (this.on) this.T += dt; const foot = player.mode === 'foot';
      // the lifter points where you look
      astro.firing = !!items.held && foot; astro.look.y = player.yaw; astro.look.p = player.pitch; if (foot) { const want = play && (I.btn & 1 || I.gpBeam || (I.touch && I.touch.beam)); astro.aim = want || items.held ? 1 : 0; if (items.held) astro.aimP.copy(items.held.p); else astro.aimP.copy(player.o).addScaledVector(player.d, 30); } else if (this.on || !player.first) astro.aim = 0;
      player.update(dt, play); if (!this.on) this.title(dt);
      this.chest.copy(foot ? astro.pos : rover.pos).y += foot ? 1.35 : .8; astro.muzzle.getWorldPosition(this.muz);
      this.lifter(dt, play && foot);
      items.update(dt, { from: this.chest, o: player.o, d: player.d, muzzle: this.muz, cam: camera.position });
      critters.update(dt, { player: player.pos, speed: player.speed, drive: !foot, cam: camera.position });
      twist.update(dt, { play: this.on, logged: this.count, busy: !!items.held || !!items.scanning || !!this.photo });
      camp.update(dt, env.day); this.ground(dt); this.hearing(); if (this.on) this.thoughts(dt);
    }
    particles.update(dt); const u = A.fx.u.uCrack.value; if (u.w >= 0) { u.w += dt; if (u.w > 3.5) u.w = -1; }
    // is anything between us and the lamp? decides the flare
    if (this.f % 5 === 0) { _a.copy(SUN_DIR).multiplyScalar(260).add(camera.position); this.sunT = this.world.ray(camera.position, _a, 6) > .98 ? 1 : 0; } A.sunSeen = damp(A.sunSeen ?? 1, this.sunT ?? 1, 9, real);
    A.focus = (this.focusV ||= new V3()).copy(player.pos); A.focus.y += .6;
    this.paper(real, play); this.sound(real, paused); I.end();
  }

  keys(play, reveal) {
    const { input: I, player, rover, astro, items, ui, twist, snd } = this;
    if (I.pressed('Escape')) { if (this.cat) this.showCat(false); else if (this.photo) this.togglePhoto(); else if (this.menu) this.showMenu(false); else if (I.free || !I.locked) this.showMenu(true); }
    if (I.pressed('KeyF')) { const d = document; try { const p = d.fullscreenElement ? d.exitFullscreen() : d.documentElement.requestFullscreen(); p && p.catch(() => {}); } catch (e) { /* the frame may not allow it */ } }
    if (I.pressed('Tab') && !reveal && !this.menu) this.showCat(!this.cat);
    if (I.pressed('KeyP') && !reveal && !this.menu && !this.cat) this.togglePhoto();
    if (reveal) { if (I.pressed('Space')) twist.skip(); return; } if (!play) return;
    const slow = rover.v.length() < 2.6; if (I.pressed('KeyE')) this.use(); else if (player.wantOut && (slow && (rover.hits > 2 || player.outT > .8) || player.outT > 3)) this.use(true);
    if (I.pressed('KeyC')) { const n = player.next(); ui.mode(n); }
    if (I.pressed('KeyL')) { rover.lights ^= 1; snd.play('tink', rover.pos); ui.mode(rover.lights ? 'Headlights on' : 'Headlights off'); }
    if (I.pressed('KeyH')) { this.bare = !this.bare; ui.hud(!this.bare); }
    if (I.pressed('KeyR') && player.mode === 'drive') rover.right_();
    if (I.pressed('KeyT') && twist.state === 'after') { twist.wantDay = twist.wantDay ? 0 : 1; this.say('t', 'All I had to do was ask.', 4); }
  }
  /** get in, get out, or let something go. A moving rover brakes first and lets you out when it is slow, or after three seconds regardless. */
  use(now) {
    const { player, rover, astro, items, camp, twist, snd } = this; if (player.hop) return; if (player.mode === 'drive') { if (!now && rover.v.length() > 2.6) { if (!player.wantOut) player.outT = 0; player.wantOut = 1; return; } player.exit(); player.trT = .75; this.still = 0; if (!this.first.foot) { this.first.foot = 1; this.hset = 'foot'; this.hintT = 28; } return; }
    if (this.nearShelf()) { const h = items.freePip(); if (h) { snd.play('pip', h.p); this.ui.say('Go on, then. Off you go.', 4); this.burst(h.p, GOLD, 18); return; } }
    if (astro.pos.distanceTo(rover.pos) < REACH) { if (items.held) items.release(); player.enter(); player.trT = .75; }
  }
  nearShelf() { return this.twist.state === 'after' && this.items.log.pip && this.astro.pos.distanceTo(this.camp.shelfP) < 4 && this.items.list.some((q) => q.pip && q.st === 'jar'); }

  lifter(dt, can) {
    const { items, player, input: I, snd, ui } = this; items.from = this.chest; const beam = can && player.beam && player.hop === 0; if (items.held) { items.hold = clamp(items.hold - I.wheel * .6, 1.7, 15); this.heldT += dt; items.target = null; if (I.btn & 2 && can) { items.release(_a.copy(player.d).multiplyScalar(11)); this.thrown = 1; snd.play('jump', this.muz); } else if (!beam) items.release(); }
    else { if (!can) items.target = null; else if (this.f % 3 === 0 || I.clicked) items.aim(player.o, player.d, this.chest, 26); if (beam && items.target && !this.thrown) { const h = items.grab(items.target); if (h) { h.place ||= placeAt(h.p.x, h.p.z); this.heldT = 0; } } if (!beam) this.thrown = 0; }
  }
  burst(p, c, n, sp = 1.6) { this.particles.burst(2, n, p, sp, .035, .9, c, 1.2, 0, .8); }

  hearing() { // everything that happened this tick, turned into sound and dust
    const { rover, astro, items, critters, snd, player, ui, particles, fx } = this; const wet = (x, z) => T.height(x, z) < -.02;
    for (const [n, k, x, y, z] of rover.events) { if (n === 'glass') { this.tap(x, y, z, k); player.shake = min(1.2, player.shake + .3 + k * .6); continue; } snd.play(n, rover.pos, k); if (n === 'land') { player.shake = min(1, player.shake + k * .55); for (const w of rover.wheels) if (w.hit && !wet(w.px, w.pz)) this.dust(w.px, w.pz, 5, 1.6 + k * 2, .5 + k * .6, .34); } else if (n === 'crunch') player.shake = min(1, player.shake + k * .45); } rover.events.length = 0;
    for (const [n, k, x, y, z] of astro.events) { if (n === 'glass') { this.tap(x, y, z, k); continue; } if (n === 'seat') { snd.play('thud', astro.pos, .5); rover.v.y -= .5; rover.w.x += .12; continue; } const p = astro.pos; if (n === 'step') { if (wet(p.x, p.z)) { fx.ripple(p.x, p.z, .5); snd.play('splash', p, .35); particles.burst(1, 3, _a.set(p.x, .02, p.z), .8, .018, .5, WATER, .6, 0, 1.4); } else { snd.play('step', p, k); if (player.mode === 'foot') { const s = x === undefined ? 0 : x ? 1 : -1; const c = Math.cos(astro.yaw), sn = Math.sin(astro.yaw); if (x === undefined) { for (const q of [-1, 1]) this.tracks.stamp(p.x + c * q * .13, p.z - sn * q * .13, astro.yaw, .062, .16, 1, .8); this.dust(p.x, p.z, 4, .8, .22, .22); } else { this.tracks.stamp(p.x - c * s * .11 + sn * .14, p.z + sn * s * .11 + c * .14, astro.yaw, .06, .155, 1, .5 + k * .35); if (k > .6) this.dust(p.x, p.z, 1, .5, .16, .16); } } } } else snd.play(n, p, k); } astro.events.length = 0;
    for (const [n, p, k, h] of items.events) this.itemEvent(n, p, k, h); items.events.length = 0;
    for (const [n, p, k] of critters.sounds) snd.play(n, p, k);
  }
  tap(x, y, z, k) { const { snd, fx, twist } = this; const p = _a.set(x, y, z); snd.play('glass', p.clone(), k); fx.u.uCrack.value.set(x, y, z, 0); twist.touched(p); }
  itemEvent(n, p, k, h) {
    const { snd, ui, items, particles, fx } = this;
    if (n === 'grab') { snd.play('grab', p); this.burst(p, TEAL, 16); if (this.say('g1', 'Got it. Float it over the back of the rover and let go.', 5)) { this.hset = 'foot'; this.hintT = 14; } }
    else if (n === 'stow') { snd.play('stow', p); this.burst(p, TEAL, 10); if (KINDS[k]) this.say('s1', 'Loaded. Park by the pad at camp and it logs itself.', 6); }
    else if (n === 'theft') { let b = null, bd = 45; for (const q of this.critters.til) { const d = q.pos.distanceTo(p); if (d < bd) { bd = d; b = q; } } if (b) { snd.play('tiller', b.pos, 1); this.say('th', 'They’re watching me do this.', 4); } }
    else if (n === 'pip') { snd.play('pip', p); this.say('p1', 'You’re coming with me. For science.', 4); }
    else if (n === 'splash') { snd.play('splash', p, .7); fx.ripple(p.x, p.z, 1.2); particles.burst(1, 14, _a.set(p.x, .03, p.z), 1.9, .026, .8, WATER, .7, 0, 1.7); }
    else if (n === 'thump') { snd.play('thump', p, k); this.dust(p.x, p.z, 3, .7, .2 + k * .2, .2); }
    else if (n === 'logged') { this.count++; this.logged = ORDER.filter((q) => items.log[q]).length; snd.play('logged'); this.burst(p, GOLD, 34, 2.2); ui.specimen(k, this.logged, h.place || placeAt(p.x, p.z), this.clock()); this.A.save && this.A.save(); if (this.logged === ORDER.length) this.say('all', 'Every last one. Look at them, all in a row under glass.', 7); }
    else if (n === 'dup') { snd.play('dup'); if (k === 'stone') this.say('st', 'That one’s just a rock. Good rock, though.', 4); else this.say('d1', 'Already have one of those. Put it back.', 4); }
    else snd.play(n, p, k ?? 1);
  }
  dustCol(x, z) { return x < -290 && z < -190 && z > -560 ? RED : z < -520 && x > 40 ? PALE : T.mossAt(x, z) > .4 ? MOSS : SAND; }
  dust(x, z, n, sp, size, al, vx = 0, vz = 0) { const y = T.height(x, z), c = this.dustCol(x, z); al *= 1 - .75 * T.grassAt(x, z); for (let i = 0; i < n; i++) { const a = random() * 6.28, r = sp * random(); this.particles.emit(0, x + cos(a) * .15, y + .06, z + sin(a) * .15, vx + cos(a) * r, .25 + random() * .5 * sp * .5, vz + sin(a) * r, size * (.5 + random() * .7), 1.0 + random() * 1.3, c, al * (.7 + .5 * random()), size * 3.2); } }

  ground(dt) { // tyres, boots, grass and water all answer to weight
    const { rover, tracks, fx, player, items, particles, twist } = this; const sp = rover.v.length(), P = U.uPush.value; const vx = rover.v.x, vz = rover.v.z; this.wet = 0;
    rover.wheels.forEach((w, i) => {
      P[i].set(w.px ?? 0, w.pz ?? -999, .62, w.hit ? .9 : 0); if (!w.hit) { w.lx = w.px; w.lz = w.pz; return; } const dx = w.px - w.lx, dz = w.pz - w.lz, d = hypot(dx, dz), h = T.height(w.px, w.pz); if (d > 2.4) { w.lx = w.px; w.lz = w.pz; return; }
      if (d > .14) { if (h > -.03) tracks.stamp(w.px - dx * .5, w.pz - dz * .5, atan2(dx, dz), .135, d * .62 + .02, 0, clamp(.50 + w.load / 24000 + w.slip * .25, 0, .97), w.along); w.along = (w.along + d) % 1000; w.lx = w.px; w.lz = w.pz; }
      if (h < -.02) { this.wet = 1; this.acc[i] += dt * (sp * 2.6 + w.slip * 10); if (sp > 1 && random() < dt * 2.4) fx.ripple(w.px, w.pz, min(1.3, .35 + sp * .07)); while (this.acc[i] > 1) { this.acc[i]--; const s = (random() - .5) * 2; particles.emit(1, w.px + s * .15, .03, w.pz, vx * .35 + s * sp * .13 + (random() - .5), 1 + random() * (1 + sp * .16), vz * .35 - s * sp * .13 * (vx * vz > 0 ? 1 : -1) + (random() - .5), .012 + random() * .026, .6 + random() * .5, WATER, .55); } }
      else { this.acc[i] += dt * (i > 1 ? 1 : .45) * (max(0, sp - 1.2) * 1.5 + w.slip * 26); let n = 0; while (this.acc[i] > 1 && n++ < 4) { this.acc[i]--; const s = .32 + sp * .018 + w.slip * .25; this.dust(w.px, w.pz, 1, .7 + sp * .03, s, .15 + min(.18, sp * .010) + w.slip * .10, vx * .22, vz * .22); } if (this.acc[i] > 4) this.acc[i] = 0; } });
    if (this.wet && sp > 2) this.fx.wetT = 1; P[4].set(rover.pos.x, rover.pos.z, 1.35, .55); if (player.mode === 'foot') P[4].z = 1.1; const q = player.mode === 'foot' ? this.astro.pos : null, h = items.held; if (q) P[5].set(q.x, q.z, .62, .85); else if (h) P[5].set(h.p.x, h.p.z, 1, .5); else P[5].w = 0; if (q && h && h.p.y - T.height(h.p.x, h.p.z) < 1.1) P[4].set(h.p.x, h.p.z, h.r * 3 + .5, .7);
    if (twist.dust) { const k = twist.dust; twist.dust = 0; for (let i = 0; i < 10; i++) { const a = random() * 6.28, r = 3 + random() * 22; const x = player.pos.x + cos(a) * r, z = player.pos.z + sin(a) * r; if (T.height(x, z) > 0) this.dust(x, z, 1, .5, .7 + k * .6, .16 * k); } }
    this.scr -= dt; if (this.scr < 0) { this.scr = .1; rover.drawScreen({}); } if (rover.lights) { rover.lamp; }
  }

  thoughts(dt) {
    const { player, critters, twist, ui } = this, p = player.pos; this.still = player.speed < 1.2 ? this.still + dt : 0; if (twist.state === 'reveal') return; this.chk = (this.chk || 0) - dt; if (this.chk > 0) return; this.chk = .4; if (this.T < 14 || ui.sayT > 0 || ui.q.length) return;
    THOUGHTS.forEach(([x, z, r, t, d], i) => { if (!this.first['l' + i] && hypot(p.x - x, p.z - z) < r) this.say('l' + i, t, d); });
    if (hypot(p.x, p.z) > 905) this.say('wall', 'There’s something in the air up ahead. I can see it when I move.', 5);
    for (const s of critters.str) if (s.w.pos.distanceTo(p) < 34) { this.say('str', 'Look at the size of them. They’re wearing gardens.', 5); break; }
    for (const s of critters.til) if (s.pos.distanceTo(p) < 13) { this.say('til', 'They all have the same hat. I wonder who they copied it from.', 6); break; }
    for (const s of critters.pip) if (!s.held && !s.cargo && s.pos.distanceTo(p) < 7) { this.say('pip', player.mode === 'foot' ? 'Hello. You’re mostly ears.' : 'Small ones. All ears. They want to come closer.', 4); break; }
    for (const s of critters.sky) if (s.m.position.distanceTo(p) < 110) { this.say('aur', 'It’s flying on nothing. Just the warm air.', 5); break; }
    if (this.first.g1 && this.items.cargo.length && hypot(p.x - PAD.x, p.z - PAD.z) < 40) this.say('home', 'Pull up beside the pad.', 4);
  }

  paper(dt, play) {
    const { ui, player, items, camera, rover, astro, twist, input: I } = this; ui.update(dt); if (!this.on) return; const foot = player.mode === 'foot', W = innerWidth, H = innerHeight; ui.heldT = this.heldT; const show = play && !this.bare;
    ui.target(show && foot ? items.held || items.target : null, camera, !!items.held, W, H); document.getElementById('ret').style.opacity = show && foot && !items.held ? .9 : 0;
    if (this.f % 2 === 0) { const yaw = atan2(player.d.x, player.d.z); ui.compass(yaw, player.pos, [{ x: PAD.x, z: PAD.z, n: 'Camp', c: '#ffb27a' }].concat(foot && astro.pos.distanceTo(rover.pos) > 25 ? [{ x: rover.pos.x, z: rover.pos.z, n: 'Rover', c: '#7ff5dd' }] : [])); }
    const pr = []; if (show && player.hop === 0) { const D = astro.pos.distanceTo(rover.pos); if (foot) { if (this.nearShelf()) pr.push(['E', 'Let the pip go']); else if (items.held && items.ghost) pr.push(['Let go', 'Load it']); else if (!items.held && D < REACH) pr.push(['E', 'Drive']); else if (items.target && !this.first.g1) pr.push(['Hold click', 'Lift it']); } else if (player.wantOut) pr.push(['E', 'Stopping to let you out']); else if (this.still > .7) { const pad = rover.pos.distanceTo(PAD) < 13; if (pad && (items.cargo.length || items.scanning)) pr.push(['Pad', 'Logging what you brought']); else pr.push(['E', 'Get out']); } }
    this.loose = show && !I.locked && !I.free && !I.touch ? (this.loose || 0) + dt : 0; if (this.loose > .9) pr.unshift(['Click', 'Look around']); if (I.touch) ui.prompts([]); else ui.prompts(pr); if (this.hintT > 0 && !(this.menu || this.cat)) this.hintT -= dt; const set = this.hset === 'after' ? 'after' : foot ? 'foot' : 'drive'; ui.hint(this.hintT > 0 && show ? HINTS[set] : []);
    const c = `${this.logged} of ${ORDER.length}`; if (c !== this.cn) { this.cn = c; document.getElementById('cn').textContent = c; }
  }
  sound(dt, paused) {
    const { snd, player, rover, items, twist, critters, camera } = this, d = player.d; const drive = player.mode === 'drive', R = hypot(player.pos.x, player.pos.z); this.wall = smooth(880, 955, R); let sl = 0; for (const w of rover.wheels) sl = max(sl, w.slip); snd.update(dt, { pos: camera.position, yaw: atan2(d.x, d.z), drive: this.on && drive && !paused, speed: paused ? 0 : player.speed, thr: rover.thr, slip: sl, hits: rover.hits, boost: rover.input.boost, beam: !!items.held && !paused || twist.beamOn, wet: this.wet && drive, wall: this.wall, buzz: paused ? 0 : twist.buzz, night: twist.night, hush: critters.hush, muffle: paused, quiet: twist.state === 'reveal' });
  }
}
const REACH = 4.2; // how near the rover you have to be to climb in
const PHOTO = 'Time holds still. WASD to fly, Q and E for height, scroll to zoom, P to go back.';
const HINTS = {
  drive: [['W A S D', 'Drive'], ['Mouse', 'Look around'], ['Scroll', 'Zoom'], ['Space', 'Handbrake'], ['Shift', 'Boost'], ['C', 'Change camera'], ['E', 'Get out and walk']],
  foot: [['Hold click', 'Lift with the laser'], ['Scroll', 'Push it out, pull it in'], ['Right click', 'Throw'], ['Shift', 'Run'], ['Space', 'Jump'], ['E', 'Drive, when you’re beside the rover']],
  after: [['T', 'Lamp off, lamp on'], ['Tab', 'Specimens'], ['P', 'Photo mode']],
};
const _a = new V3(), _b = new V3(), _c = new V3(), _d = new V3(), _e = new V3();

/** a small studio in the sky: one specimen, one lamp, no planet */
export function portraits(A, size = 160) {
  const { renderer, scene, items, camera } = A, S = size * 2; const rt = new THREE.WebGLRenderTarget(S, S, { type: THREE.HalfFloatType, samples: 4 }); const cam = new THREE.PerspectiveCamera(22, 1, .05, 3.2); const at = new V3(0, 700, 0); const cv = document.createElement('canvas'); cv.width = cv.height = size; const cx = cv.getContext('2d'), px = new Uint16Array(S * S * 4), f16 = THREE.DataUtils.fromHalfFloat;
  const shoot = (dir, dist, tgt) => {
    const keep = [], uc = U.uCam.value.clone(), old = renderer.getRenderTarget(); cam.position.copy(tgt).addScaledVector(dir, dist); cam.lookAt(tgt); cam.updateMatrixWorld(); U.uCam.value.copy(cam.position); renderer.setRenderTarget(rt); renderer.setClearColor(0, 0); renderer.clear(); renderer.autoClear = false; renderer.render(scene, cam); renderer.setClearColor(0, 1); renderer.readRenderTargetPixels(rt, 0, 0, S, S, px); renderer.setRenderTarget(old); U.uCam.value.copy(uc);
    const im = cx.createImageData(size, size), o = im.data, tm = (v) => { v *= .95; v = (v * (2.51 * v + .03)) / (v * (2.43 * v + .59) + .14); return 255 * Math.pow(clamp(v, 0, 1), 1 / 2.2); };
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { let r = 0, g = 0, b = 0, a = 0; for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) { const q = ((S - 1 - (y * 2 + j)) * S + x * 2 + i) * 4; const al = min(1, f16(px[q + 3])); r += min(8, f16(px[q])); g += min(8, f16(px[q + 1])); b += min(8, f16(px[q + 2])); a += al; } const k = (y * size + x) * 4; const aa = a || 1; o[k] = tm(r / aa); o[k + 1] = tm(g / aa); o[k + 2] = tm(b / aa); o[k + 3] = a / 4 * 255; }
    cx.putImageData(im, 0, 0); return cv.toDataURL('image/png');
  };
  return { shoot, item(k) { if (k === 'pip') { const q = A.critters.pip[0], r = q.r, keep = r.root.position.clone(), kq = r.root.quaternion.clone(), v = r.root.visible; r.setLod(0); r.root.visible = true; r.root.position.copy(at); r.root.quaternion.identity(); r.root.updateMatrixWorld(true); const u = shoot(_a.set(.45, .22, .9).normalize().clone(), 1.75, at.clone().setY(at.y + .20)); r.root.position.copy(keep); r.root.quaternion.copy(kq); r.root.visible = v; return u; } const m = items.mesh(k), s = items.shapes[k]; m.position.copy(at); m.rotation.set(.25, .7, -.12); m.updateMatrixWorld(true); const d = _a.set(-.55, .42, .72).normalize().clone(); if (!s.g.boundingSphere) s.g.computeBoundingSphere(); const bs = s.g.boundingSphere; const r = shoot(d, bs.radius * 5.6, bs.center.clone().applyMatrix4(m.matrixWorld)); scene.remove(m); casters.splice(casters.indexOf(m), 1); return r; }, done() { rt.dispose(); } };
}
