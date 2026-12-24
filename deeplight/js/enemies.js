// Hostiles: sea snakes, eels, serpents, wyrms — and the Heart of the Deep.
import * as THREE from 'three';
import { clamp, lerp, damp, R, rr, pick, TAU } from './util.js';
import { H, randomSpot, crackAt, collide, BOSS, ZONES } from './world.js';
import { bake } from './bake.js';

export const SERPENT_TYPES = [
  { id: 'reefsnake', name: 'Banded Sea Snake', zone: 1, count: 7, segs: 18, r: 0.3, sp: 0.42, hp: 2, dmg: 6, speed: 6.5, aggro: 24, bounty: 20, a: '#141414', b: '#ece4cf', eye: [2.2, 0.5, 0.2], band: 2 },
  { id: 'ribbon', name: 'Ribbon Eel', zone: 2, count: 10, segs: 22, r: 0.4, sp: 0.52, hp: 4, dmg: 10, speed: 9, aggro: 30, bounty: 45, a: '#1a3cc0', b: '#f5d02a', eye: [2.6, 2.2, 0.3], band: 0, flat: true },
  { id: 'lurker', name: 'Lurker Moray', zone: 3, count: 10, segs: 26, r: 0.7, sp: 0.78, hp: 6, dmg: 14, speed: 10, aggro: 26, bounty: 80, a: '#3a4628', b: '#59683a', eye: [2.8, 1.8, 0.2], band: 3, lurker: true },
  { id: 'ember', name: 'Ember Serpent', zone: 3, count: 6, segs: 30, r: 0.92, sp: 0.95, hp: 10, dmg: 18, speed: 11, aggro: 42, bounty: 140, a: '#17121a', b: [2.6, 0.5, 0.1], eye: [3, 0.6, 0.1], band: 4, glow: true },
  { id: 'wyrm', name: 'Abyssal Wyrm', zone: 4, count: 6, segs: 36, r: 1.25, sp: 1.25, hp: 18, dmg: 24, speed: 12, aggro: 52, bounty: 260, a: '#0e0b16', b: [0.3, 2.4, 3.0], eye: [0.4, 3, 3], band: 5, glow: true, spines: true },
];

const SPH = new THREE.SphereGeometry(1, 14, 10);
const CONE = new THREE.ConeGeometry(1, 1, 6).translate(0, 0.5, 0);
const _m = new THREE.Matrix4(), _v = new THREE.Vector3(), _w = new THREE.Vector3(), _c = new THREE.Color(), _s = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

function headModel(T) {
  const g = new THREE.Group();
  const hm = new THREE.MeshStandardMaterial({ color: T.a, roughness: 0.45, metalness: 0.2 });
  const r = T.r;
  const skull = new THREE.Mesh(SPH, hm); skull.scale.set(r * 1.25, r * 1.0, r * 1.9); skull.position.z = r * 0.6; g.add(skull);
  const jawP = new THREE.Group(); jawP.position.set(0, -r * 0.35, -r * 0.2); g.add(jawP);
  const jaw = new THREE.Mesh(SPH, hm); jaw.scale.set(r * 1.05, r * 0.45, r * 1.7); jaw.position.z = r * 0.95; jawP.add(jaw);
  const tm = new THREE.MeshStandardMaterial({ color: '#f1ece0', roughness: 0.3 });
  for (let i = 0; i < 6; i++) for (const s of [-1, 1]) {
    const t = new THREE.Mesh(CONE, tm); t.scale.set(r * 0.08, r * 0.35, r * 0.08);
    t.position.set(s * r * 0.75 * (1 - i * 0.1), -r * 0.35, r * (1.9 - i * 0.28)); t.rotation.x = Math.PI; g.add(t);
    const t2 = t.clone(); t2.rotation.x = 0; t2.position.set(s * r * 0.7 * (1 - i * 0.1), r * 0.15, r * (1.8 - i * 0.28)); jawP.add(t2);
  }
  const em = new THREE.MeshBasicMaterial({ color: new THREE.Color(...T.eye) });
  for (const s of [-1, 1]) { const e = new THREE.Mesh(SPH, em); e.scale.setScalar(r * 0.22); e.position.set(s * r * 0.9, r * 0.35, r * 1.2); g.add(e); }
  if (T.spines) {
    const sm = new THREE.MeshBasicMaterial({ color: new THREE.Color(...T.b) });
    for (let i = 0; i < 5; i++) { const s = new THREE.Mesh(CONE, sm); s.scale.set(r * 0.12, r * (0.9 - i * 0.12), r * 0.12); s.position.set(0, r * 0.8, r * (0.9 - i * 0.45)); s.rotation.x = -0.6; g.add(s); }
    for (const s of [-1, 1]) { const h = new THREE.Mesh(CONE, hm); h.scale.set(r * 0.15, r * 1.6, r * 0.15); h.position.set(s * r * 0.8, r * 0.6, -r * 0.2); h.rotation.set(-1.2, 0, s * 0.5); g.add(h); }
  }
  g.userData.jaw = jawP; g.userData.skull = hm;
  return g;
}

export class Serpent {
  constructor(scene, T) {
    this.T = T; this.scene = scene;
    this.mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4, metalness: 0.25, emissive: T.glow ? 0xffffff : 0x000000 });
    if (T.glow) {
      this.mat.onBeforeCompile = (s) => {
        s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          #if defined(USE_COLOR) || defined(USE_INSTANCING_COLOR)
            totalEmissiveRadiance *= max(vColor.rgb - vec3(0.25), vec3(0.0));
          #endif`);
      };
      this.mat.customProgramCacheKey = () => 'serpglow';
    }
    this.body = new THREE.InstancedMesh(SPH, this.mat, T.segs);
    this.body.frustumCulled = false;
    this.cols = [];
    for (let i = 0; i < T.segs; i++) {
      let c;
      const isB = T.band ? Math.floor(i / T.band) % 2 === 1 : false;
      if (T.id === 'ribbon') c = new THREE.Color(i < 3 ? T.b : T.a);
      else if (isB) c = Array.isArray(T.b) ? new THREE.Color(...T.b) : new THREE.Color(T.b);
      else c = new THREE.Color(T.a);
      if (T.id === 'lurker') c.multiplyScalar(0.8 + 0.4 * Math.sin(i * 2.7) * Math.sin(i * 1.3));
      this.cols.push(c);
      this.body.setColorAt(i, c);
    }
    this.head = bake(headModel(T));
    scene.add(this.body, this.head);
    this.segs = []; for (let i = 0; i < T.segs; i++) this.segs.push(new THREE.Vector3());
    this.vel = new THREE.Vector3(); this.dir = new THREE.Vector3(0, 0, 1);
    this.home = new THREE.Vector3(); this.den = new THREE.Vector3();
    this.place();
    this.name = T.name; this.radius = T.r * 2.2; this.hostile = true;
  }
  place() {
    const T = this.T;
    let s = randomSpot(T.zone, 30);
    if (T.lurker) { for (let k = 0; k < 80; k++) { const q = randomSpot(T.zone, 30); if (crackAt(q.x, q.z) > 0.9) { s = q; break; } } }
    this.home.set(s.x, s.floor + (T.lurker ? 1.2 : rr(5, 15)), s.z);
    this.den.copy(this.home);
    this.pos = this.segs[0];
    for (let i = 0; i < T.segs; i++) this.segs[i].set(s.x, this.home.y - (T.lurker ? i * T.sp * 0.6 : 0), s.z - i * T.sp * (T.lurker ? 0.2 : 1));
    this.hp = T.hp; this.alive = true; this.state = T.lurker ? 'hidden' : 'idle'; this.timer = 0; this.cool = 0;
    this.flash = 0; this.deadT = 0; this.phase = R() * 100; this.wander = new THREE.Vector3().copy(this.home);
    this.body.visible = this.head.visible = true;
  }
  hit(dmg, from) {
    if (!this.alive) return false;
    this.hp -= dmg; this.flash = 0.15;
    if (this.state === 'idle' || this.state === 'hidden') this.state = 'chase';
    if (from) { _v.subVectors(this.pos, from).normalize(); this.vel.addScaledVector(_v, 8); }
    if (this.hp <= 0) { this.alive = false; this.deadT = 0; this.respawn = rr(55, 80); return true; }
    return false;
  }
  hitTest(p, r) {
    if (!this.alive) return false;
    const T = this.T;
    for (let i = 0; i < T.segs; i += 2) {
      const rr2 = (T.r * 1.3 + r) ** 2;
      if (this.segs[i].distanceToSquared(p) < rr2) return true;
    }
    return false;
  }
  update(dt, t, P, game) {
    const T = this.T, head = this.segs[0];
    const pp = P.pos;
    const dist = head.distanceTo(pp);
    if (!this.alive) {
      this.deadT += dt;
      if (this.deadT < 4) {
        for (const s of this.segs) s.y -= dt * 1.5;
        this.head.rotation.z += dt * 2;
      } else if (this.deadT < 4.2) { this.body.visible = this.head.visible = false; }
      this.respawn -= dt;
      if (this.respawn <= 0 && dist > 90) this.place();
      if (this.deadT >= 4.2) return;
    } else {
      const farAway = dist > 150;
      this.body.visible = this.head.visible = !farAway;
      if (farAway && this.state !== 'chase') return;
      this.cool -= dt; this.timer -= dt;
      const playerOk = !P.dead && !P.docked;
      let want = _v, spd = T.speed;
      switch (this.state) {
        case 'hidden':
          want.copy(this.den).sub(head); spd = 3;
          if (dist < T.aggro && playerOk) { this.state = 'chase'; game.onAggro(this); }
          break;
        case 'idle':
          if (this.timer <= 0) { this.wander.copy(this.home).add(_w.set(rr(-25, 25), rr(-4, 6), rr(-25, 25))); this.timer = rr(3, 7); }
          want.copy(this.wander).sub(head); spd = T.speed * 0.45;
          if (dist < T.aggro && playerOk) { this.state = 'chase'; game.onAggro(this); }
          break;
        case 'chase':
          want.copy(pp).sub(head);
          if (!playerOk || dist > T.aggro * 2.6) { this.state = T.lurker ? 'return' : 'idle'; break; }
          if (dist < 9 + T.r * 3 && this.cool <= 0) { this.state = 'windup'; this.timer = 0.55; game.sfx('hiss', head); }
          break;
        case 'windup':
          want.copy(head).sub(pp); spd = T.speed * 0.35;
          if (this.timer <= 0) { this.state = 'lunge'; this.timer = 0.7; this.lungeDir = _w.copy(pp).addScaledVector(P.vel, 0.3).sub(head).normalize().clone(); }
          break;
        case 'lunge':
          want.copy(this.lungeDir); spd = T.speed * 2.8;
          if (dist < T.r * 2.2 + 1.6 && playerOk) {
            game.hurtPlayer(T.dmg, head, T.name);
            this.state = 'retreat'; this.timer = 2.2; this.cool = 2.5;
          }
          if (this.timer <= 0) { this.state = 'retreat'; this.timer = 1.0; this.cool = 1.6; }
          break;
        case 'retreat':
          want.copy(head).sub(pp); want.y += 2; spd = T.speed * 0.8;
          if (this.timer <= 0) this.state = 'chase';
          break;
        case 'return':
          want.copy(this.den).sub(head); spd = T.speed * 0.6;
          if (dist < T.aggro && playerOk) this.state = 'chase';
          if (want.length() < 2) this.state = 'hidden';
          break;
      }
      const wl = want.length();
      if (wl > 0.001) want.multiplyScalar(1 / wl);
      // sinuous swim
      _w.crossVectors(want, UP);
      if (_w.lengthSq() < 0.01) _w.set(1, 0, 0);
      _w.normalize();
      const wig = this.state === 'lunge' ? 0.15 : 0.6;
      want.addScaledVector(_w, Math.sin(t * (this.state === 'chase' ? 7 : 4) + this.phase) * wig).normalize();
      const turn = this.state === 'lunge' ? 6 : 3;
      this.dir.lerp(want, 1 - Math.exp(-turn * dt)).normalize();
      const target = _s.copy(this.dir).multiplyScalar(spd * (this.state === 'hidden' && wl < 1 ? 0 : 1));
      this.vel.x = damp(this.vel.x, target.x, 3, dt); this.vel.y = damp(this.vel.y, target.y, 3, dt); this.vel.z = damp(this.vel.z, target.z, 3, dt);
      head.addScaledVector(this.vel, dt);
      if (this.state !== 'hidden') collide(head, T.r, this.vel, 0.1);
      if (head.y > -2.5) head.y = -2.5;
    }
    // follow-the-leader body
    for (let i = 1; i < T.segs; i++) {
      const a = this.segs[i - 1], b = this.segs[i];
      _v.subVectors(b, a);
      const l = _v.length();
      if (l > T.sp) b.copy(a).addScaledVector(_v, T.sp / l);
      if (this.state !== 'hidden') { const fl = H(b.x, b.z) + T.r * 0.6; if (b.y < fl) b.y = fl; }
    }
    // render
    if (this.flash > 0) this.flash -= dt;
    const fl = this.flash > 0;
    for (let i = 0; i < T.segs; i++) {
      const a = this.segs[Math.max(0, i - 1)], b = this.segs[i], c = this.segs[Math.min(T.segs - 1, i + 1)];
      _v.subVectors(a, c);
      if (_v.lengthSq() < 1e-6) _v.set(0, 0, 1);
      _m.lookAt(_w.set(0, 0, 0), _v, UP);
      const k = i / (T.segs - 1);
      const taper = T.r * (i < 2 ? 0.85 : 1 - Math.pow(k, 1.6) * 0.82);
      _m.scale(_s.set(taper * (T.flat ? 0.65 : 1), taper * (T.flat ? 1.25 : 1), T.sp * 0.9));
      _m.setPosition(b);
      this.body.setMatrixAt(i, _m);
      if (fl) this.body.setColorAt(i, _c.setRGB(3, 0.3, 0.2)); else if (this.flash > -0.05) this.body.setColorAt(i, this.cols[i]);
    }
    this.body.instanceMatrix.needsUpdate = true;
    if (this.body.instanceColor) this.body.instanceColor.needsUpdate = true;
    this.head.position.copy(this.segs[0]);
    _v.copy(this.segs[0]).add(_w.subVectors(this.segs[0], this.segs[1]).normalize());
    this.head.lookAt(_v);
    const jaw = this.head.userData.jaw;
    const open = this.state === 'windup' ? 0.75 : this.state === 'lunge' ? 0.55 : this.state === 'chase' ? 0.2 : 0.06;
    jaw.rotation.x = damp(jaw.rotation.x, open + Math.sin(t * 3) * 0.03, 10, dt);
  }
}

// ---------------------------------------------------------------- the Heart of the Deep
export class Boss {
  constructor(scene, particles) {
    this.scene = scene; this.fx = particles;
    const c = (this.center = new THREE.Vector3(BOSS.x, BOSS.floor + 26, BOSS.z));
    this.g = new THREE.Group(); this.g.position.copy(c); scene.add(this.g);
    // flesh orb
    this.fleshU = { uTime: { value: 0 }, uPulse: { value: 0 } };
    const flesh = new THREE.MeshStandardMaterial({ color: '#3a0f2c', roughness: 0.35, metalness: 0.1, emissive: '#ff2a6a', emissiveIntensity: 0.3 });
    flesh.onBeforeCompile = (s) => {
      s.uniforms.uTime = this.fleshU.uTime; s.uniforms.uPulse = this.fleshU.uPulse;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime; uniform float uPulse; varying vec3 vP;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvP = position; transformed += normal * (sin(position.x*1.3+uTime*1.7)*sin(position.y*1.1-uTime*1.3)*0.25 + uPulse*0.5);');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uTime; varying vec3 vP;')
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          float vein = pow(abs(sin(vP.x*2.1+sin(vP.y*3.0)*1.5)*sin(vP.z*1.9+sin(vP.x*2.5))), 12.0);
          totalEmissiveRadiance = vec3(2.4,0.25,0.8) * vein * (0.6+0.4*sin(uTime*2.0)) + vec3(0.3,0.02,0.12);`);
    };
    flesh.customProgramCacheKey = () => 'flesh';
    this.flesh = new THREE.Mesh(new THREE.SphereGeometry(7, 48, 32), flesh);
    this.g.add(this.flesh);
    // the eye
    this.eye = new THREE.Group(); this.g.add(this.eye);
    const sclera = new THREE.Mesh(new THREE.SphereGeometry(4.6, 32, 20), new THREE.MeshStandardMaterial({ color: '#e9dfd6', roughness: 0.2 }));
    sclera.position.z = 3.6; this.eye.add(sclera);
    this.irisU = { uTime: { value: 0 }, uDil: { value: 0.25 } };
    const iris = new THREE.Mesh(new THREE.CircleGeometry(2.6, 48), new THREE.ShaderMaterial({
      uniforms: this.irisU, transparent: true,
      vertexShader: 'varying vec2 vU; void main(){ vU = uv*2.0-1.0; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader: `uniform float uTime; uniform float uDil; varying vec2 vU;
        void main(){ float r = length(vU); float a = atan(vU.y, vU.x);
          float streak = 0.5+0.5*sin(a*40.0 + sin(r*12.0-uTime*2.0)*2.0);
          vec3 c = mix(vec3(3.0,0.9,0.15), vec3(2.6,0.15,0.9), r) * (0.6+0.6*streak);
          float pupil = smoothstep(uDil, uDil-0.05, length(vec2(vU.x*2.6, vU.y)));
          c = mix(c, vec3(0.0), pupil);
          c *= smoothstep(1.0, 0.92, r);
          gl_FragColor = vec4(c, smoothstep(1.0,0.95,r)); }`,
    }));
    iris.position.z = 3.6 + 4.62; this.eye.add(iris);
    this.core = new THREE.Mesh(new THREE.OctahedronGeometry(1.3, 0), new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 2.8, 1.6) }));
    this.core.position.z = 3.6 + 4.5; this.core.visible = false; this.eye.add(this.core);
    // eyelids
    const lidM = new THREE.MeshStandardMaterial({ color: '#2a0a20', roughness: 0.5, side: THREE.DoubleSide });
    this.lids = [];
    for (const s of [1, -1]) {
      const p = new THREE.Group(); p.position.z = 3.6; this.eye.add(p);
      const l = new THREE.Mesh(new THREE.SphereGeometry(4.9, 32, 12, 0, Math.PI, s > 0 ? 0 : Math.PI / 2, Math.PI / 2), lidM);
      p.add(l); p.userData.s = s; this.lids.push(p);
    }
    // tendrils
    this.TN = 8; this.TS = 16;
    this.tendrils = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 10, 8), new THREE.MeshStandardMaterial({ color: '#4a1236', roughness: 0.4, emissive: '#ff2a8a', emissiveIntensity: 0.15 }), this.TN * this.TS);
    this.tendrils.frustumCulled = false;
    scene.add(this.tendrils);
    // shield
    this.shieldU = { uTime: { value: 0 }, uK: { value: 1 }, uHit: { value: 0 } };
    this.shield = new THREE.Mesh(new THREE.IcosahedronGeometry(13, 5), new THREE.ShaderMaterial({
      uniforms: this.shieldU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      vertexShader: 'varying vec3 vN; varying vec3 vV; varying vec3 vP; void main(){ vP = position; vec4 mv = modelViewMatrix*vec4(position,1.0); vN = normalize(normalMatrix*normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }',
      fragmentShader: `uniform float uTime; uniform float uK; uniform float uHit; varying vec3 vN; varying vec3 vV; varying vec3 vP;
        void main(){ float f = pow(1.0-abs(dot(vN,vV)), 2.5);
          float hex = pow(abs(sin(vP.x*1.4+uTime)*sin(vP.y*1.4)*sin(vP.z*1.4-uTime*0.7)), 0.3);
          float bands = 0.5+0.5*sin(vP.y*0.8 - uTime*2.0);
          vec3 c = vec3(1.4,0.35,2.4)*(f*1.2 + hex*0.12*bands) + vec3(2.5,1.0,3.0)*uHit*f;
          gl_FragColor = vec4(c*uK, 1.0); }`,
    }));
    this.g.add(this.shield);
    // wards
    const wardMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 0.5, 2.6) });
    const baseMat = new THREE.MeshStandardMaterial({ color: '#241a30', roughness: 0.9, flatShading: true });
    this.wards = [];
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU + 0.4;
      const x = c.x + Math.cos(a) * 34, z = c.z + Math.sin(a) * 34;
      const y = H(x, z);
      const g = new THREE.Group(); g.position.set(x, y, z); scene.add(g);
      const base = new THREE.Mesh(new THREE.DodecahedronGeometry(4, 0), baseMat); base.scale.set(1, 0.6, 1); g.add(base);
      const crys = new THREE.Mesh(new THREE.OctahedronGeometry(1, 0), wardMat.clone()); crys.scale.set(1.8, 7, 1.8); crys.position.y = 9; g.add(crys);
      const top = new THREE.Vector3(x, y + 9, z);
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 1, 8, 1, true).translate(0, 0.5, 0).rotateX(Math.PI / 2),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(2.0, 0.4, 2.4), transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false }));
      beam.position.copy(top); beam.lookAt(c); beam.scale.z = top.distanceTo(c) - 12;
      scene.add(beam);
      this.wards.push({ g, crys, beam, pos: top, hp: 9, max: 9, alive: true, radius: 3.2, name: 'Crystal Ward', hostile: true, flash: 0, isWard: true });
    }
    this.wisps = [];
    this.wispMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.8, 0.5, 2.2) });
    this.ring = new THREE.Mesh(new THREE.TorusGeometry(1, 0.4, 8, 48), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 0.4, 2.6), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.ring.position.copy(c); scene.add(this.ring);
    this.phase = 'dormant'; this.spawnT = 3; this.waveT = 4; this.ringT = 0; this.lidOpen = 0.12; this.exposed = false; this.done = false;
    this.hitPos = new THREE.Vector3();
  }
  get coreWorld() { return this.core.getWorldPosition(this.hitPos); }
  targets() { return [...this.wards.filter((w) => w.alive), ...this.wisps.filter((w) => w.alive)]; }
  hitWard(w, dmg, game) {
    if (!w.alive) return;
    w.hp -= dmg; w.flash = 0.2;
    if (w.hp <= 0) {
      w.alive = false; w.g.visible = false; w.beam.visible = false;
      game.explode(w.pos, 3, true);
      const left = this.wards.filter((x) => x.alive).length;
      game.toast(left ? `Ward shattered — ${left} remaining` : 'The shield is failing…', left ? '' : 'big');
      game.sfx('shatter', w.pos);
    }
  }
  shieldHit(p) { this.shieldU.uHit.value = 1; }
  update(dt, t, P, game) {
    const c = this.center, d = P.pos.distanceTo(c);
    this.fleshU.uTime.value = t; this.irisU.uTime.value = t; this.shieldU.uTime.value = t;
    this.shieldU.uHit.value = Math.max(0, this.shieldU.uHit.value - dt * 3);
    const near = d < 200;
    this.g.visible = this.tendrils.visible = near;
    if (!near) return;
    if (this.phase === 'dormant' && d < 95 && !P.dead) { this.phase = 'awake'; game.onBossWake(); }
    const alive = this.wards.filter((w) => w.alive).length;
    if (this.phase === 'awake' && alive === 0) { this.phase = 'exposed'; this.exposed = true; this.core.visible = true; game.onBossExposed(); }
    // eye tracks player
    _v.copy(P.pos);
    this.eye.lookAt(_v);
    const wantOpen = this.phase === 'dormant' ? 0.08 : this.phase === 'awake' ? 0.35 : this.done ? 0 : 1;
    this.lidOpen = damp(this.lidOpen, wantOpen, 2, dt);
    this.lids.forEach((p) => (p.rotation.x = -p.userData.s * this.lidOpen * 1.25));
    this.irisU.uDil.value = this.phase === 'exposed' ? 0.12 + 0.05 * Math.sin(t * 4) : 0.3;
    this.core.rotation.y = t * 2; this.core.scale.setScalar(1 + Math.sin(t * 5) * 0.15);
    this.fleshU.uPulse.value = Math.max(0, Math.sin(t * 1.7)) ** 6 * (this.phase === 'dormant' ? 0.3 : 1);
    this.shield.visible = alive > 0;
    this.shieldU.uK.value = alive / 4;
    this.flesh.rotation.y = t * 0.05;
    // tendrils
    let k = 0;
    for (let i = 0; i < this.TN; i++) {
      const a0 = (i / this.TN) * TAU;
      for (let j = 0; j < this.TS; j++) {
        const s = j / this.TS;
        const a = a0 + Math.sin(t * 0.7 + i + s * 3) * 0.4 + s * 0.8;
        const r = 6 + s * 16;
        const y = Math.sin(t * 0.9 + i * 1.7 + s * 4) * 6 * s - s * s * 18;
        _v.set(c.x + Math.cos(a) * r, c.y + y, c.z + Math.sin(a) * r);
        _m.makeScale(1.3 * (1 - s * 0.8), 1.3 * (1 - s * 0.8), 1.3 * (1 - s * 0.8)); _m.setPosition(_v);
        this.tendrils.setMatrixAt(k++, _m);
      }
    }
    this.tendrils.instanceMatrix.needsUpdate = true;
    // wards
    for (const w of this.wards) {
      if (!w.alive) continue;
      w.crys.rotation.y = t * 0.6;
      w.flash -= dt;
      w.crys.material.color.setRGB(w.flash > 0 ? 3 : 2.6, w.flash > 0 ? 2 : 0.5, 2.6);
      w.beam.material.opacity = 0.45 + 0.3 * Math.sin(t * 6 + w.pos.x);
    }
    if (this.phase === 'dormant' || this.done) return;
    // attacks
    this.spawnT -= dt;
    const live = this.wisps.filter((w) => w.alive).length;
    if (this.spawnT <= 0 && live < 6) {
      this.spawnT = this.phase === 'exposed' ? 4 : 5.5;
      for (let n = 0; n < 2; n++) this.spawnWisp();
      game.sfx('wisp', c);
    }
    this.waveT -= dt;
    if (this.waveT <= 0 && d < 26) { this.waveT = 4.5; this.ringT = 0.001; game.sfx('pulse', c); }
    if (this.ringT > 0) {
      this.ringT += dt;
      const rr2 = 7 + this.ringT * 28;
      this.ring.scale.setScalar(rr2); this.ring.lookAt(P.pos);
      this.ring.material.opacity = Math.max(0, 1 - this.ringT / 0.9);
      if (!this.ringHit && Math.abs(d - rr2) < 3) { this.ringHit = true; game.hurtPlayer(14, c, 'shockwave', 18); }
      if (this.ringT > 0.9) { this.ringT = 0; this.ringHit = false; this.ring.material.opacity = 0; }
    }
    for (const w of this.wisps) {
      if (!w.alive) continue;
      w.life -= dt;
      _v.subVectors(P.pos, w.pos); const dl = _v.length(); _v.multiplyScalar(1 / Math.max(dl, 0.01));
      _v.x += Math.sin(t * 3 + w.ph) * 0.5; _v.y += Math.cos(t * 2.3 + w.ph) * 0.4;
      w.vel.lerp(_v.multiplyScalar(8.5), 1 - Math.exp(-1.5 * dt));
      w.pos.addScaledVector(w.vel, dt);
      w.mesh.position.copy(w.pos); w.mesh.scale.setScalar(0.7 + 0.2 * Math.sin(t * 10 + w.ph));
      if (R() < 0.5) this.fx.emit(w.pos.x, w.pos.y, w.pos.z, 0, 0, 0, 0.5, 1.4, 1.6, 0.3, 1.4, 0, -1);
      if (dl < 2.4 && !P.dead) { game.hurtPlayer(10, w.pos, 'void wisp', 8); this.killWisp(w, game); }
      else if (w.life <= 0) this.killWisp(w, game);
    }
  }
  spawnWisp() {
    let w = this.wisps.find((x) => !x.alive);
    if (!w) {
      w = { mesh: new THREE.Mesh(new THREE.SphereGeometry(1, 12, 10), this.wispMat), pos: new THREE.Vector3(), vel: new THREE.Vector3(), radius: 1.2, name: 'Void Wisp', hostile: true, isWisp: true };
      this.scene.add(w.mesh); this.wisps.push(w);
    }
    const a = rr(0, TAU);
    w.pos.copy(this.center).add(_v.set(Math.cos(a) * 9, rr(-3, 5), Math.sin(a) * 9));
    w.vel.set(Math.cos(a) * 6, 4, Math.sin(a) * 6);
    w.alive = true; w.hp = 1; w.life = 14; w.ph = R() * 10; w.mesh.visible = true;
  }
  killWisp(w, game) { w.alive = false; w.mesh.visible = false; game.explode(w.pos, 1.2, false); }
}
