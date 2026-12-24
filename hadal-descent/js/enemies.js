// Hostiles: den eels, sea snakes, spine jellies and the Leviathan
import * as THREE from 'three';
import { clamp, lerp, damp, rng } from './util.js';
import { heightAt, crackPoint, scatterPoint, patchMaterial, ARENA_T, ARENA_R } from './world.js';

const tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3(), tmp3 = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

// A tube body that follows a list of spine points
class SerpentBody {
  constructor(n, radiusFn, colorFn, glowFn, matOpts = {}) {
    this.n = n; this.radial = 10; this.radiusFn = radiusFn;
    const R = this.radial;
    const count = n * R + 1;
    this.posA = new Float32Array(count * 3); this.norA = new Float32Array(count * 3);
    const col = new Float32Array(count * 3), glow = new Float32Array(count);
    const c = new THREE.Color();
    for (let i = 0; i < n; i++) for (let j = 0; j < R; j++) { const s = i / (n - 1), a = j / R * Math.PI * 2; colorFn(s, a, c); const k = i * R + j; col[k * 3] = c.r; col[k * 3 + 1] = c.g; col[k * 3 + 2] = c.b; glow[k] = glowFn ? glowFn(s, a) : 0; }
    colorFn(1, 0, c); col.set([c.r, c.g, c.b], (count - 1) * 3);
    const idx = [];
    for (let i = 0; i < n - 1; i++) for (let j = 0; j < R; j++) { const a = i * R + j, b = i * R + (j + 1) % R, cc = (i + 1) * R + j, d = (i + 1) * R + (j + 1) % R; idx.push(a, b, cc, b, d, cc); }
    const tip = count - 1; for (let j = 0; j < R; j++) idx.push((n - 1) * R + j, (n - 1) * R + (j + 1) % R, tip);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.posA, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('normal', new THREE.BufferAttribute(this.norA, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('glow', new THREE.BufferAttribute(glow, 1));
    g.setIndex(idx);
    this.geo = g;
    this.mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: matOpts.rough ?? 0.4, metalness: matOpts.metal ?? 0.15, emissive: 0x000000 });
    this.glowCol = { value: new THREE.Color(matOpts.glowCol ?? 0x000000) };
    patchMaterial(this.mat, {});
    const base = this.mat.onBeforeCompile;
    this.mat.onBeforeCompile = (sh) => {
      base(sh); sh.uniforms.uGlowCol = this.glowCol;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float glow; varying float vGlow;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = glow;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vGlow; uniform vec3 uGlowCol;').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += uGlowCol*vGlow;');
    };
    this.mat.customProgramCacheKey = () => 'serpent';
    this.mesh = new THREE.Mesh(g, this.mat); this.mesh.frustumCulled = false;
  }
  update(pts) {
    const n = this.n, R = this.radial; const P = this.posA, N = this.norA;
    let nrm = new THREE.Vector3(); const t = new THREE.Vector3(), b = new THREE.Vector3(), off = new THREE.Vector3();
    for (let i = 0; i < n; i++) {
      const a = pts[Math.max(0, i - 1)], c = pts[Math.min(n - 1, i + 1)];
      t.subVectors(a, c); if (t.lengthSq() < 1e-8) t.set(0, 0, 1); t.normalize();
      if (i === 0) { nrm.crossVectors(t, UP); if (nrm.lengthSq() < 1e-4) nrm.set(1, 0, 0); nrm.cross(t).normalize().negate(); }
      else { nrm.addScaledVector(t, -t.dot(nrm)).normalize(); }
      b.crossVectors(t, nrm);
      const r = this.radiusFn(i / (n - 1));
      for (let j = 0; j < R; j++) {
        const ang = j / R * Math.PI * 2; off.copy(nrm).multiplyScalar(Math.cos(ang)).addScaledVector(b, Math.sin(ang));
        const k = (i * R + j) * 3; P[k] = pts[i].x + off.x * r; P[k + 1] = pts[i].y + off.y * r; P[k + 2] = pts[i].z + off.z * r * 1.0;
        N[k] = off.x; N[k + 1] = off.y; N[k + 2] = off.z;
      }
    }
    const last = pts[n - 1], prev = pts[n - 2]; tmp.subVectors(last, prev).normalize().multiplyScalar(this.radiusFn(1) + 0.3).add(last);
    const k = n * R * 3; P[k] = tmp.x; P[k + 1] = tmp.y; P[k + 2] = tmp.z; N[k] = 0; N[k + 1] = 1; N[k + 2] = 0;
    this.geo.attributes.position.needsUpdate = true; this.geo.attributes.normal.needsUpdate = true;
  }
}

function makeHead(scale, colTop, colJaw, eyeCol, teeth = true) {
  const g = new THREE.Group();
  const top = new THREE.Mesh(new THREE.SphereGeometry(1, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.55), patchMaterial(new THREE.MeshStandardMaterial({ color: colTop, roughness: 0.4 }), {}));
  top.scale.set(0.85, 0.75, 1.5); g.add(top);
  const jaw = new THREE.Group(); g.add(jaw);
  const jm = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 10, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5), patchMaterial(new THREE.MeshStandardMaterial({ color: colJaw, roughness: 0.5 }), {}));
  jm.scale.set(0.8, 0.45, 1.45); jaw.add(jm);
  const mouth = new THREE.Mesh(new THREE.CircleGeometry(1, 16), new THREE.MeshBasicMaterial({ color: 0x2a0508, side: THREE.DoubleSide })); mouth.rotation.x = Math.PI / 2; mouth.scale.set(0.75, 1.4, 1); g.add(mouth);
  if (teeth) {
    const tm = new THREE.MeshStandardMaterial({ color: 0xf4f0e8, roughness: 0.2 });
    for (let i = 0; i < 10; i++) { const a = (i / 9 - 0.5) * 2.2; const t = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.32, 4), tm); t.position.set(Math.sin(a) * 0.7, -0.05, Math.cos(a) * 1.25); t.rotation.x = Math.PI; g.add(t); const tb = t.clone(); tb.rotation.x = 0; tb.position.y = 0.05; jaw.add(tb); }
  }
  const em = new THREE.MeshBasicMaterial({ color: new THREE.Color(eyeCol).multiplyScalar(3) });
  const eyes = [];
  for (const s of [-1, 1]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), em); e.position.set(s * 0.55, 0.35, 0.75); g.add(e); eyes.push(e); }
  g.scale.setScalar(scale);
  g.userData = { jaw, eyeMat: em, eyeCol: new THREE.Color(eyeCol) };
  return g;
}

class Enemy {
  constructor(game) { this.game = game; this.alive = true; this.flash = 0; this.respawn = 0; }
  colliders() { return []; }
}

// ---------- Den eel: anchored in a crevice, lunges out ----------
export class DenEel extends Enemy {
  constructor(game, scene, p, zone, r) {
    super(game);
    const Z = [
      { len: 16, rad: 0.55, hp: 55, dmg: 9, reward: 15, aggro: 20, c1: 0x3f5a2a, c2: 0xc2b25a, eye: 0xffe14d, glow: 0 },
      { len: 21, rad: 0.7, hp: 110, dmg: 15, reward: 40, aggro: 24, c1: 0x2a3d34, c2: 0x8fae7a, eye: 0xb6ff4d, glow: 0 },
      { len: 26, rad: 0.85, hp: 190, dmg: 22, reward: 90, aggro: 28, c1: 0x16181f, c2: 0x5d6478, eye: 0xff3b3b, glow: 0x2244ff },
      { len: 32, rad: 1.0, hp: 300, dmg: 30, reward: 180, aggro: 30, c1: 0x120a1c, c2: 0x4a2a66, eye: 0xff2bd6, glow: 0x00ffd5 },
    ][zone];
    Object.assign(this, Z); this.maxHp = this.hp; this.zone = zone; this.kind = 'eel';
    this.n = 22; this.seg = this.len / this.n;
    this.den = new THREE.Vector3(p.x, p.y, p.z);
    this.anchor = this.den.clone().add(new THREE.Vector3(0, -this.len * 0.45, 0));
    this.pts = Array.from({ length: this.n }, (_, i) => this.anchor.clone().lerp(this.den, 1 - i / this.n));
    this.head = this.den.clone().add(new THREE.Vector3(0, 2, 0));
    this.state = 'lurk'; this.st = r() * 3; this.cool = 0; this.phase = r() * 10;
    const rf = (s) => this.rad * (s < 0.08 ? 0.75 + s * 3 : 1 - Math.max(0, s - 0.3) * 1.1);
    this.body = new SerpentBody(this.n, rf, (s, a, c) => { c.set(this.c1).lerp(new THREE.Color(this.c2), (Math.sin(s * 40 + Math.cos(a * 3) * 2) * 0.5 + 0.5) * 0.5 + (Math.cos(a) < -0.5 ? 0.4 : 0)); }, this.glow ? (s, a) => (Math.sin(s * 60) > 0.85 && Math.abs(Math.cos(a)) < 0.3 ? 1 : 0) : null, { glowCol: this.glow });
    scene.add(this.body.mesh);
    this.headG = makeHead(this.rad * 1.35, this.c1, this.c2, this.eye); scene.add(this.headG);
    // den rocks
    const dm = patchMaterial(new THREE.MeshStandardMaterial({ color: 0x2a2622, roughness: 1 }), { grain: 1 });
    this.denG = new THREE.Group();
    for (let i = 0; i < 6; i++) { const a = i / 6 * 6.28; const rk = new THREE.Mesh(new THREE.DodecahedronGeometry(1.2 + r() * 1.2, 0), dm); rk.position.set(Math.cos(a) * 2.6, r() * 0.6, Math.sin(a) * 2.6); rk.rotation.set(r() * 3, r() * 3, r() * 3); this.denG.add(rk); }
    const hole = new THREE.Mesh(new THREE.CircleGeometry(2.2, 16), new THREE.MeshBasicMaterial({ color: 0x020202 })); hole.rotation.x = -Math.PI / 2; hole.position.y = 0.15; this.denG.add(hole);
    this.denG.position.copy(this.den); scene.add(this.denG);
    this.scene = scene;
  }
  colliders() { const out = [{ p: this.head, r: this.rad * 1.8, head: true }]; for (let i = 2; i < this.n * 0.6; i += 3) if (this.pts[i].y > this.den.y - 0.5) out.push({ p: this.pts[i], r: this.rad * 1.3 }); return out; }
  hit(dmg) { if (!this.alive) return; this.hp -= dmg; this.flash = 0.25; this.state = 'recoil'; this.st = 0; if (this.hp <= 0) this.die(); else this.game.audio.hiss(this.head, 0.6); }
  die() { this.alive = false; this.deadT = 0; this.game.onKill(this); this.respawn = 150; }
  update(dt, t, sub) {
    if (!this.alive) {
      this.deadT += dt;
      if (this.deadT < 4) { for (const p of this.pts) p.y -= dt * 2.5; this.head.y -= dt * 2.5; this.body.mesh.material.opacity = 1; this.headG.position.copy(this.head); this.body.update(this.pts); }
      else { this.body.mesh.visible = false; this.headG.visible = false; }
      this.respawn -= dt;
      if (this.respawn <= 0) { this.alive = true; this.hp = this.maxHp; this.state = 'lurk'; this.body.mesh.visible = true; this.headG.visible = true; this.pts.forEach((p, i) => p.copy(this.anchor).lerp(this.den, 1 - i / this.n)); this.head.copy(this.den).y += 2; }
      return;
    }
    const near = this.den.distanceToSquared(sub.pos) < 160 * 160;
    this.body.mesh.visible = near; this.headG.visible = near;
    if (!near) return;
    const dSub = this.head.distanceTo(sub.pos), dDen = this.den.distanceTo(sub.pos);
    this.st += dt; this.cool -= dt;
    const tgt = tmp;
    const sway = tmp3.set(Math.sin(t * 1.3 + this.phase), 0, Math.cos(t * 1.1 + this.phase));
    let speed = 6;
    switch (this.state) {
      case 'lurk':
        tgt.copy(this.den).addScaledVector(UP, 2.2 + Math.sin(t * 0.7 + this.phase) * 0.6).addScaledVector(sway, 0.8);
        if (dDen < this.aggro && this.cool <= 0 && this.game.alive) { this.state = 'watch'; this.st = 0; this.game.audio.hiss(this.head, 0.4); }
        break;
      case 'watch':
        tmp2.subVectors(sub.pos, this.den).normalize();
        tgt.copy(this.den).addScaledVector(UP, 4).addScaledVector(tmp2, 3.5).addScaledVector(sway, 0.4);
        speed = 8;
        if (this.st > 0.9) { this.state = 'strike'; this.st = 0; this.game.audio.lunge(this.head); }
        if (dDen > this.aggro * 1.4) { this.state = 'lurk'; }
        break;
      case 'strike':
        tgt.copy(sub.pos).addScaledVector(sub.vel, 0.25); speed = 34 + this.zone * 4;
        if (dSub < this.rad * 2 + 2.4) { this.game.damage(this.dmg, this.head, 'eel'); this.headG.userData.jaw.rotation.x = 0; this.state = 'recoil'; this.st = 0; this.cool = 1.6; }
        if (this.st > 0.9) { this.state = 'recoil'; this.st = 0; this.cool = 1.2; }
        break;
      case 'recoil':
        tgt.copy(this.den).addScaledVector(UP, 3); speed = 12;
        if (this.st > 1.3) { this.state = 'lurk'; this.st = 0; }
        break;
    }
    // move head toward target with speed cap
    tmp2.subVectors(tgt, this.head); const dl = tmp2.length(); const step = Math.min(dl, speed * dt);
    if (dl > 1e-4) this.head.addScaledVector(tmp2, step / dl);
    // FABRIK with anchored tail
    const P = this.pts, n = this.n, s = this.seg;
    for (let it = 0; it < 2; it++) {
      P[0].copy(this.head);
      for (let i = 1; i < n; i++) { tmp2.subVectors(P[i], P[i - 1]); const l = tmp2.length() || 1; P[i].copy(P[i - 1]).addScaledVector(tmp2, s / l); }
      P[n - 1].copy(this.anchor);
      for (let i = n - 2; i >= 0; i--) { tmp2.subVectors(P[i], P[i + 1]); const l = tmp2.length() || 1; P[i].copy(P[i + 1]).addScaledVector(tmp2, s / l); }
    }
    // keep the visible body inside the crevice/above ground
    for (let i = 0; i < n * 0.55; i++) { const h = heightAt(P[i].x, P[i].z); if (P[i].y < h + this.rad * 0.6 && P[i].distanceTo(this.den) > 2.5) P[i].y = h + this.rad * 0.6; }
    this.head.copy(P[0]);
    this.body.update(P);
    this.headG.position.copy(P[0]);
    tmp2.subVectors(P[0], P[1]).add(P[0]); this.headG.lookAt(tmp2);
    const jaw = this.headG.userData.jaw;
    jaw.rotation.x = damp(jaw.rotation.x, this.state === 'strike' ? 0.75 : this.state === 'watch' ? 0.35 : 0.08 + Math.sin(t * 2) * 0.05, 12, dt);
    this.flash = Math.max(0, this.flash - dt);
    this.body.mat.emissive.setRGB(this.flash * 3, this.flash * 0.6, this.flash * 0.4);
    const ec = this.headG.userData.eyeCol; this.headG.userData.eyeMat.color.copy(ec).multiplyScalar(this.state === 'lurk' ? 1.5 + Math.sin(t * 3 + this.phase) * 0.5 : 4);
  }
}

// ---------- Free-swimming sea snake ----------
export class SeaSnake extends Enemy {
  constructor(game, scene, p, zone, r, boss = false) {
    super(game);
    const Z = [
      { len: 11, rad: 0.32, hp: 40, dmg: 7, reward: 12, aggro: 26, speed: 9.5, c1: 0x101010, c2: 0xf2d43c, eye: 0xff4d2e, glow: 0 },
      { len: 14, rad: 0.4, hp: 80, dmg: 12, reward: 30, aggro: 30, speed: 11, c1: 0x10161a, c2: 0x5ad1c7, eye: 0xff4d2e, glow: 0 },
      { len: 17, rad: 0.5, hp: 140, dmg: 18, reward: 70, aggro: 34, speed: 12.5, c1: 0x0b0b10, c2: 0xd0202a, eye: 0xffe04d, glow: 0 },
      { len: 22, rad: 0.62, hp: 220, dmg: 24, reward: 150, aggro: 38, speed: 14, c1: 0x0a0612, c2: 0x7a2cff, eye: 0x4dfff0, glow: 0xb04dff },
    ][zone];
    Object.assign(this, Z); this.maxHp = this.hp; this.zone = zone; this.kind = 'snake';
    this.n = 24; this.seg = this.len / this.n;
    this.home = new THREE.Vector3(p.x, p.y + 6, p.z);
    this.head = this.home.clone(); this.vel = new THREE.Vector3(r() - 0.5, 0, r() - 0.5).normalize().multiplyScalar(4);
    this.pts = Array.from({ length: this.n }, (_, i) => this.head.clone().add(new THREE.Vector3(0, 0, i * this.seg)));
    this.state = 'patrol'; this.st = 0; this.phase = r() * 10; this.wp = this.home.clone(); this.r = r;
    const rf = (s) => this.rad * (s < 0.06 ? 0.9 : s > 0.8 ? lerp(1, 0.35, (s - 0.8) / 0.2) : 1) * (1 + Math.sin(s * 3.14) * 0.2);
    this.body = new SerpentBody(this.n, rf, (s, a, c) => { c.set(Math.sin(s * this.len * 1.6) > 0.1 ? this.c1 : this.c2); if (Math.cos(a) < -0.6) c.lerp(new THREE.Color(this.c2), 0.4); }, this.glow ? (s) => (Math.sin(s * this.len * 1.6) > 0.1 ? 0 : 0.7) : null, { glowCol: this.glow, rough: 0.25, metal: 0.3 });
    scene.add(this.body.mesh);
    this.headG = makeHead(this.rad * 1.4, this.c1, this.c2, this.eye, false); scene.add(this.headG);
  }
  colliders() { const out = [{ p: this.head, r: this.rad * 2.2, head: true }]; for (let i = 3; i < this.n; i += 4) out.push({ p: this.pts[i], r: this.rad * 1.6 }); return out; }
  hit(dmg) { if (!this.alive) return; this.hp -= dmg; this.flash = 0.25; this.state = 'chase'; if (this.hp <= 0) this.die(); }
  die() { this.alive = false; this.deadT = 0; this.game.onKill(this); this.respawn = 140; }
  update(dt, t, sub) {
    if (!this.alive) {
      this.deadT += dt;
      if (this.deadT < 4) { for (const p of this.pts) p.y -= dt * 2; this.body.update(this.pts); this.headG.position.copy(this.pts[0]); }
      else { this.body.mesh.visible = false; this.headG.visible = false; }
      this.respawn -= dt;
      if (this.respawn <= 0) { this.alive = true; this.hp = this.maxHp; this.state = 'patrol'; this.head.copy(this.home); this.pts.forEach((p, i) => p.copy(this.home).z += i * this.seg); this.body.mesh.visible = this.headG.visible = true; }
      return;
    }
    const near = this.head.distanceToSquared(sub.pos) < 170 * 170;
    this.body.mesh.visible = near; this.headG.visible = near;
    if (!near && this.state === 'patrol') return;
    const dSub = this.head.distanceTo(sub.pos);
    this.st += dt;
    let desired = tmp, sp = this.speed * 0.45;
    if (this.state === 'patrol') {
      if (this.head.distanceTo(this.wp) < 4 || this.st > 12) { this.st = 0; this.wp.set(this.home.x + (this.r() - 0.5) * 60, 0, this.home.z + (this.r() - 0.5) * 60); this.wp.y = heightAt(this.wp.x, this.wp.z) + 3 + this.r() * 12; }
      desired.subVectors(this.wp, this.head).normalize();
      if (dSub < this.aggro && this.game.alive) { this.state = 'chase'; this.st = 0; this.game.audio.hiss(this.head, 0.5); }
    } else if (this.state === 'chase') {
      sp = this.speed;
      desired.subVectors(sub.pos, this.head).normalize();
      if (dSub < this.rad * 2 + 2.6) { this.game.damage(this.dmg, this.head, 'snake'); this.state = 'retreat'; this.st = 0; }
      if (dSub > this.aggro * 2.2 || this.st > 20) { this.state = 'patrol'; this.st = 0; }
    } else {
      sp = this.speed * 0.8; desired.subVectors(this.head, sub.pos).normalize(); desired.y += 0.3;
      if (this.st > 1.6) { this.state = 'chase'; this.st = 0; }
    }
    // lateral undulation
    tmp2.crossVectors(desired, UP).normalize(); desired.addScaledVector(tmp2, Math.sin(t * 5 + this.phase) * 0.55).normalize();
    this.vel.lerp(desired.multiplyScalar(sp), 1 - Math.exp(-3 * dt));
    this.head.addScaledVector(this.vel, dt);
    const h = heightAt(this.head.x, this.head.z); if (this.head.y < h + 1.2) this.head.y = h + 1.2; if (this.head.y > -2) this.head.y = -2;
    const P = this.pts; P[0].copy(this.head);
    for (let i = 1; i < this.n; i++) { tmp2.subVectors(P[i], P[i - 1]); const l = tmp2.length() || 1; P[i].copy(P[i - 1]).addScaledVector(tmp2, this.seg / l); }
    this.body.update(P);
    this.headG.position.copy(P[0]); tmp2.subVectors(P[0], P[1]).add(P[0]); this.headG.lookAt(tmp2);
    this.headG.userData.jaw.rotation.x = damp(this.headG.userData.jaw.rotation.x, this.state === 'chase' && dSub < 8 ? 0.7 : 0.1, 10, dt);
    this.flash = Math.max(0, this.flash - dt); this.body.mat.emissive.setRGB(this.flash * 3, this.flash * 0.6, this.flash * 0.4);
  }
}

// ---------- Spine jelly: drifts, zaps ----------
export class SpineJelly extends Enemy {
  constructor(game, scene, p, r) {
    super(game);
    this.kind = 'jelly'; this.hp = this.maxHp = 70; this.dmg = 9; this.reward = 110; this.zone = 3;
    this.home = new THREE.Vector3(p.x, p.y + 8 + r() * 10, p.z); this.pos = this.home.clone(); this.vel = new THREE.Vector3(); this.zapCD = 0; this.phase = r() * 6;
    const g = new THREE.Group();
    const bell = new THREE.Mesh(new THREE.SphereGeometry(1.6, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.55), new THREE.MeshStandardMaterial({ color: 0x400010, emissive: new THREE.Color(0.8, 0.05, 0.2), transparent: true, opacity: 0.6, side: THREE.DoubleSide, depthWrite: false }));
    g.add(bell); this.bell = bell;
    const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.55, 1), new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 0.4, 0.6) })); core.position.y = 0.4; g.add(core); this.core = core;
    const sm = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.5, 0.2, 0.5) });
    for (let i = 0; i < 14; i++) { const v = new THREE.Vector3().randomDirection(); if (v.y < -0.1) v.y = -v.y * 0.3; const c = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.9, 4), sm); c.position.copy(v).multiplyScalar(1.5); c.quaternion.setFromUnitVectors(UP, v); g.add(c); }
    this.tents = [];
    const tm = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 0.2, 0.4), transparent: true, opacity: 0.7 });
    for (let i = 0; i < 8; i++) { const a = i / 8 * 6.28; const tg = new THREE.CylinderGeometry(0.03, 0.05, 5, 3); tg.translate(0, -2.5, 0); const m = new THREE.Mesh(tg, tm); m.position.set(Math.cos(a) * 1.1, 0, Math.sin(a) * 1.1); g.add(m); this.tents.push(m); }
    this.group = g; scene.add(g);
    // lightning
    this.boltGeo = new THREE.BufferGeometry().setFromPoints(Array.from({ length: 10 }, () => new THREE.Vector3()));
    this.bolt = new THREE.Line(this.boltGeo, new THREE.LineBasicMaterial({ color: new THREE.Color(3, 1.5, 3) })); this.bolt.visible = false; this.bolt.frustumCulled = false; scene.add(this.bolt);
    this.boltT = 0;
  }
  colliders() { return [{ p: this.pos, r: 2.4, head: true }]; }
  hit(dmg) { if (!this.alive) return; this.hp -= dmg; this.flash = 0.3; if (this.hp <= 0) this.die(); }
  die() { this.alive = false; this.group.visible = false; this.bolt.visible = false; this.game.onKill(this); this.respawn = 120; }
  update(dt, t, sub) {
    if (!this.alive) { this.respawn -= dt; if (this.respawn <= 0) { this.alive = true; this.hp = this.maxHp; this.pos.copy(this.home); this.group.visible = true; } return; }
    const d = this.pos.distanceTo(sub.pos);
    this.group.visible = d < 170; if (d > 170) return;
    tmp.set(0, 0, 0);
    if (d < 32 && this.game.alive) tmp.subVectors(sub.pos, this.pos).normalize().multiplyScalar(3.2);
    else tmp.subVectors(this.home, this.pos).multiplyScalar(0.2);
    tmp.y += Math.sin(t * 1.8 + this.phase) * 1.2;
    this.vel.lerp(tmp, 1 - Math.exp(-1.5 * dt)); this.pos.addScaledVector(this.vel, dt);
    const h = heightAt(this.pos.x, this.pos.z); this.pos.y = clamp(this.pos.y, h + 3, -3);
    this.group.position.copy(this.pos);
    const pl = Math.sin(t * 2.4 + this.phase); this.bell.scale.set(1 + pl * 0.12, 1 - pl * 0.15, 1 + pl * 0.12);
    this.tents.forEach((m, i) => { m.rotation.x = Math.sin(t * 1.7 + i) * 0.3; m.rotation.z = Math.cos(t * 1.4 + i) * 0.3; });
    this.zapCD -= dt; this.boltT -= dt;
    if (d < 9 && this.zapCD <= 0 && this.game.alive) {
      this.zapCD = 1.3; this.boltT = 0.18; this.game.damage(this.dmg, this.pos, 'zap'); this.game.audio.zap(this.pos);
    }
    if (this.boltT > 0) {
      this.bolt.visible = true; const P = this.boltGeo.attributes.position;
      for (let i = 0; i < 10; i++) { const k = i / 9; tmp.lerpVectors(this.pos, sub.pos, k); if (i > 0 && i < 9) tmp.add(tmp2.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(1.6)); P.setXYZ(i, tmp.x, tmp.y, tmp.z); }
      P.needsUpdate = true;
    } else this.bolt.visible = false;
    this.flash = Math.max(0, (this.flash || 0) - dt); this.core.scale.setScalar(1 + this.flash * 2 + (this.zapCD > 1.1 ? 0.6 : 0));
  }
}

// ---------- The Leviathan ----------
export class Leviathan extends Enemy {
  constructor(game, scene) {
    super(game);
    this.kind = 'boss'; this.hp = this.maxHp = 1500; this.reward = 2000; this.zone = 3;
    this.n = 60; this.seg = 2.3; this.rad = 3.6;
    const fy = heightAt(0, -ARENA_T);
    this.center = new THREE.Vector3(0, fy + 22, -ARENA_T);
    this.pit = new THREE.Vector3(0, fy - 8, -ARENA_T);
    this.head = this.pit.clone(); this.vel = new THREE.Vector3();
    this.pts = Array.from({ length: this.n }, (_, i) => { const a = i * 0.32; return new THREE.Vector3(Math.cos(a) * 9, fy - 12 - i * 0.2, -ARENA_T + Math.sin(a) * 9); });
    this.state = 'dormant'; this.st = 0; this.phaseN = 1; this.orbs = []; this.summoned = false; this.circleA = 0;
    const rf = (s) => this.rad * (s < 0.05 ? 0.85 : s < 0.2 ? 1.1 : lerp(1.1, 0.25, (s - 0.2) / 0.8)) * (1 + 0.08 * Math.sin(s * 90));
    this.body = new SerpentBody(this.n, rf, (s, a, c) => { c.setRGB(0.05, 0.04, 0.09).lerp(new THREE.Color(0.25, 0.12, 0.4), Math.cos(a) < -0.5 ? 0.8 : 0.1 + 0.1 * Math.sin(s * 30)); }, (s, a) => (Math.abs(Math.cos(a) - 0.2) < 0.18 && Math.sin(s * 70) > 0.3 ? 1 : 0) + (Math.abs(a - Math.PI * 1.5) < 0.35 && Math.sin(s * 40) > 0.6 ? 0.8 : 0), { glowCol: 0x00ffd0, rough: 0.3, metal: 0.4 });
    scene.add(this.body.mesh);
    this.headG = makeHead(this.rad * 1.6, 0x0d0a14, 0x2a1840, 0xff2bd6); scene.add(this.headG);
    // crest spines
    const cm = new THREE.MeshStandardMaterial({ color: 0x1a1024, emissive: new THREE.Color(0.0, 0.6, 0.5), roughness: 0.3 });
    for (let i = 0; i < 5; i++) { const c = new THREE.Mesh(new THREE.ConeGeometry(0.18, 1.6 - i * 0.15, 5), cm); c.position.set(0, 0.85, 0.3 - i * 0.4); c.rotation.x = -0.7; this.headG.add(c); }
    this.orbGeo = new THREE.SphereGeometry(0.8, 12, 10); this.orbMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 0.5, 2.6) });
    this.scene = scene; this.active = false;
    this.body.update(this.pts); this.headG.position.copy(this.pts[0]);
  }
  colliders() { const out = [{ p: this.head, r: this.rad * 2.0, head: true }]; for (let i = 3; i < this.n; i += 3) out.push({ p: this.pts[i], r: this.rad * 1.15 }); return out; }
  hit(dmg, head) {
    if (!this.alive || this.state === 'dormant') return;
    this.hp -= dmg * (head ? 1.4 : 0.75); this.flash = 0.2;
    if (this.hp < this.maxHp * 0.6 && this.phaseN === 1) { this.phaseN = 2; this.game.radio('OPS', 'It is getting angrier. Keep moving — it is spitting something!'); this.game.audio.roar(this.head); }
    if (this.hp < this.maxHp * 0.3 && this.phaseN === 2) { this.phaseN = 3; this.game.radio('OPS', 'More signals inbound — it called for help!'); this.game.spawnWyrms(); this.game.audio.roar(this.head); }
    if (this.hp <= 0) this.die();
  }
  die() { this.alive = false; this.deadT = 0; for (const o of this.orbs) this.scene.remove(o.m); this.orbs = []; this.game.onBossDown(this); }
  wake() { if (this.state !== 'dormant') return; this.state = 'rise'; this.st = 0; this.active = true; this.game.audio.roar(this.head); }
  update(dt, t, sub) {
    if (!this.alive) {
      this.deadT += dt;
      if (this.deadT < 7) { for (let i = 0; i < this.n; i++) { const p = this.pts[i]; p.y = Math.max(p.y - dt * 3, heightAt(p.x, p.z) + 1); } this.body.update(this.pts); this.headG.position.copy(this.pts[0]); this.body.glowCol.value.multiplyScalar(0.985); }
      return;
    }
    this.st += dt;
    const dSub = this.head.distanceTo(sub.pos);
    let target = tmp, speed = 10;
    if (this.state === 'dormant') {
      target.copy(this.pit).add(tmp3.set(Math.sin(t * 0.5) * 3, 6 + Math.sin(t * 0.8) * 1, Math.cos(t * 0.5) * 3)); speed = 4;
      if (sub.pos.distanceTo(this.center) < ARENA_R * 0.85 && this.game.alive) this.game.onBossWake(this);
    } else if (this.state === 'rise') {
      target.copy(this.center).add(tmp3.set(0, 25, 0)); speed = 16;
      if (this.st > 3.5) { this.state = 'circle'; this.st = 0; }
    } else if (this.state === 'circle') {
      this.circleA += dt * (0.55 + this.phaseN * 0.12);
      target.set(sub.pos.x + Math.cos(this.circleA) * 42, sub.pos.y + Math.sin(this.circleA * 2) * 8 + 4, sub.pos.z + Math.sin(this.circleA) * 42);
      speed = 18 + this.phaseN * 3;
      const next = this.phaseN === 1 ? 5.5 : 4.2;
      if (this.st > next) { this.st = 0; this.state = (this.phaseN >= 2 && Math.random() < 0.45) ? 'spit' : 'telegraph'; this.game.audio.roar(this.head, 0.6); }
    } else if (this.state === 'telegraph') {
      target.copy(this.head).addScaledVector(tmp2.subVectors(this.head, sub.pos).normalize(), 2); speed = 6;
      this.lock = this.lock || new THREE.Vector3(); this.lock.copy(sub.pos);
      if (this.st > 1.1) { this.state = 'charge'; this.st = 0; this.chargeDir = new THREE.Vector3().subVectors(sub.pos, this.head).normalize(); }
    } else if (this.state === 'charge') {
      target.copy(this.head).addScaledVector(this.chargeDir, 30); speed = 48 + this.phaseN * 4;
      if (dSub < this.rad * 2 + 3 && !this.bit) { this.bit = true; this.game.damage(38 + this.phaseN * 6, this.head, 'boss'); }
      if (this.st > 1.3) { this.state = 'circle'; this.st = 0; this.bit = false; }
    } else if (this.state === 'spit') {
      target.copy(this.head); speed = 3;
      if (this.st > 0.6 && !this.spat) {
        this.spat = true; this.game.audio.spit(this.head);
        for (let i = 0; i < 3 + this.phaseN; i++) { const m = new THREE.Mesh(this.orbGeo, this.orbMat); m.position.copy(this.head); this.scene.add(m); const v = new THREE.Vector3().subVectors(sub.pos, this.head).normalize().multiplyScalar(14).add(new THREE.Vector3((Math.random() - 0.5) * 10, (Math.random() - 0.5) * 6, (Math.random() - 0.5) * 10)); this.orbs.push({ m, v, life: 7 }); }
      }
      if (this.st > 1.4) { this.state = 'circle'; this.st = 0; this.spat = false; }
    }
    // steer head
    tmp2.subVectors(target, this.head); const dl = tmp2.length();
    const want = tmp2.multiplyScalar(dl > 0.01 ? Math.min(speed, dl * 2) / dl : 0);
    const steer = this.state === 'charge' ? 6 : 2.2;
    this.vel.lerp(want, 1 - Math.exp(-steer * dt));
    if (this.state !== 'dormant') { tmp3.crossVectors(this.vel, UP).normalize(); this.head.addScaledVector(tmp3, Math.sin(t * 3) * 3 * dt); }
    this.head.addScaledVector(this.vel, dt);
    const h = heightAt(this.head.x, this.head.z); if (this.state !== 'dormant' && this.head.y < h + this.rad + 1) this.head.y = h + this.rad + 1; if (this.head.y > -4) this.head.y = -4;
    const P = this.pts; P[0].copy(this.head);
    for (let i = 1; i < this.n; i++) { tmp2.subVectors(P[i], P[i - 1]); const l = tmp2.length() || 1; P[i].copy(P[i - 1]).addScaledVector(tmp2, this.seg / l); if (this.state !== 'dormant') { const hh = heightAt(P[i].x, P[i].z) + 1.5; if (P[i].y < hh) P[i].y = hh; } }
    this.body.update(P);
    this.headG.position.copy(P[0]); tmp2.subVectors(P[0], P[1]).add(P[0]); this.headG.lookAt(tmp2);
    const jaw = this.headG.userData.jaw;
    jaw.rotation.x = damp(jaw.rotation.x, (this.state === 'telegraph' || this.state === 'spit' || this.state === 'charge') ? 0.8 : 0.12 + Math.sin(t) * 0.06, 8, dt);
    this.flash = Math.max(0, (this.flash || 0) - dt);
    this.body.mat.emissive.setRGB(this.flash * 2.5, this.flash * 0.6, this.flash * 1.5);
    this.headG.userData.eyeMat.color.setRGB(3, 0.3, 2.4).multiplyScalar(this.state === 'telegraph' ? 2.5 + Math.sin(t * 30) : 1);
    // orbs
    for (let i = this.orbs.length - 1; i >= 0; i--) {
      const o = this.orbs[i]; o.life -= dt;
      tmp2.subVectors(sub.pos, o.m.position).normalize().multiplyScalar(15); o.v.lerp(tmp2, 1 - Math.exp(-0.9 * dt));
      o.m.position.addScaledVector(o.v, dt); o.m.scale.setScalar(1 + Math.sin(t * 12 + i) * 0.15);
      if (o.m.position.distanceTo(sub.pos) < 2.8) { this.game.damage(13, o.m.position, 'orb'); o.life = 0; this.game.fx.burst(o.m.position, new THREE.Color(3, 0.4, 2.4), 30, 8); }
      if (o.life <= 0) { this.scene.remove(o.m); this.orbs.splice(i, 1); }
    }
  }
}

export function spawnEnemies(game, scene) {
  const r = rng(555); const list = [];
  const ZT = [[80, 480], [520, 980], [1020, 1480], [1520, 1820]];
  const cfg = [{ eels: 4, snakes: 4, jelly: 0 }, { eels: 7, snakes: 6, jelly: 0 }, { eels: 8, snakes: 7, jelly: 0 }, { eels: 6, snakes: 5, jelly: 7 }];
  cfg.forEach((c, z) => {
    const [t0, t1] = ZT[z];
    for (let i = 0; i < c.eels; i++) list.push(new DenEel(game, scene, crackPoint(r, t0, t1), z, r));
    for (let i = 0; i < c.snakes; i++) list.push(new SeaSnake(game, scene, scatterPoint(r, t0, t1, 0.7), z, r));
    for (let i = 0; i < c.jelly; i++) list.push(new SpineJelly(game, scene, scatterPoint(r, t0, t1 + 120, 0.8), r));
  });
  return list;
}
