// Torpedoes, harpoon, net
import * as THREE from 'three';
import { heightAt, rockColliders } from './world.js';

const tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3();

export class Weapons {
  constructor(game, scene) {
    this.game = game; this.scene = scene;
    this.torps = [];
    const tg = new THREE.CapsuleGeometry(0.16, 0.9, 4, 8); tg.rotateX(Math.PI / 2);
    this.torpGeo = tg;
    this.torpMat = new THREE.MeshStandardMaterial({ color: 0x9aa3ad, metalness: 0.8, roughness: 0.3 });
    this.glowMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 1.6, 0.6) });
    // harpoon
    const hg = new THREE.Group();
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.2, 6), new THREE.MeshStandardMaterial({ color: 0xc0c6cc, metalness: 0.9, roughness: 0.2 })); shaft.rotation.x = Math.PI / 2; hg.add(shaft);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.5, 6), new THREE.MeshStandardMaterial({ color: 0xf2a516, metalness: 0.6, roughness: 0.3 })); tip.rotation.x = -Math.PI / 2; tip.position.z = -1.3; hg.add(tip);
    hg.visible = false; scene.add(hg);
    const lineGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
    const line = new THREE.Line(lineGeo, new THREE.LineBasicMaterial({ color: 0xd8f6ff, transparent: true, opacity: 0.7 })); line.frustumCulled = false; line.visible = false; scene.add(line);
    this.harpoon = { g: hg, line, state: 'ready', pos: new THREE.Vector3(), vel: new THREE.Vector3(), dist: 0, held: null };
    // net
    const ng = new THREE.Group();
    const netMesh = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.4, 2.0, 1.8), wireframe: true, transparent: true, opacity: 0.8 }));
    ng.add(netMesh); ng.visible = false; scene.add(ng);
    this.net = { g: ng, mesh: netMesh, state: 'ready', pos: new THREE.Vector3(), vel: new THREE.Vector3(), t: 0, R: 8 };
    this.scare = [];
  }
  fireTorpedo(sub, side, stats) {
    const m = new THREE.Group();
    m.add(new THREE.Mesh(this.torpGeo, this.torpMat));
    const g = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 6), this.glowMat); g.position.z = 0.65; m.add(g);
    const start = new THREE.Vector3(side * 1.15, 0.55, -1.4).applyQuaternion(sub.quat).add(sub.pos);
    m.position.copy(start);
    const vel = sub.forward.clone().multiplyScalar(stats.speed).add(sub.vel.clone().multiplyScalar(0.6));
    this.scene.add(m);
    this.torps.push({ m, pos: start, vel, life: 3.2, stats });
    this.game.audio.torpedo();
    for (let i = 0; i < 10; i++) this.game.fx.bubble(start, sub.forward.clone().multiplyScalar(-2).add(tmp.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(3)));
  }
  explode(p, stats) {
    const g = this.game;
    g.fx.explosion(p);
    g.audio.explode(p);
    const d = p.distanceTo(g.sub.pos); g.shake(Math.max(0, 1.4 - d / 40));
    for (const e of g.enemies) {
      if (!e.alive) continue;
      let best = 1e9, head = false;
      for (const c of e.colliders()) { const dd = c.p.distanceTo(p) - c.r; if (dd < best) { best = dd; head = !!c.head; } }
      if (best < stats.radius) { const f = 1 - Math.max(0, best) / stats.radius * 0.6; e.hit(stats.dmg * f, head); g.ui.hitMarker(); }
    }
    this.scare.push({ p: p.clone(), r: 22, t: 1.2 });
  }
  shootHarpoon(sub, range) {
    const h = this.harpoon; if (h.state !== 'ready') return false;
    h.state = 'out'; h.pos.copy(sub.clawTip).addScaledVector(sub.forward, 1); h.vel.copy(sub.forward).multiplyScalar(85); h.dist = 0; h.range = range; h.held = null;
    h.g.visible = true; h.line.visible = true;
    this.game.audio.harpoon();
    return true;
  }
  shootNet(sub) {
    const n = this.net; if (n.state !== 'ready') return false;
    n.state = 'fly'; n.pos.copy(sub.pos).addScaledVector(sub.forward, 3); n.vel.copy(sub.forward).multiplyScalar(42).add(sub.vel); n.t = 0;
    n.g.visible = true; n.mesh.scale.setScalar(0.6); n.mesh.material.opacity = 0.9;
    this.game.audio.net();
    return true;
  }
  update(dt, t) {
    const g = this.game, sub = g.sub;
    // torpedoes
    for (let i = this.torps.length - 1; i >= 0; i--) {
      const T = this.torps[i]; T.life -= dt;
      // homing
      let best = null, bd = 1e9;
      for (const e of g.enemies) { if (!e.alive || (e.kind === 'boss' && e.state === 'dormant')) continue; const c = e.colliders()[0]; tmp.subVectors(c.p, T.pos); const d = tmp.length(); if (d > 70) continue; const dot = tmp.dot(T.vel) / (d * T.vel.length()); if (dot > 0.75 && d < bd) { bd = d; best = c.p; } }
      if (best) { tmp.subVectors(best, T.pos).normalize().multiplyScalar(T.vel.length()); T.vel.lerp(tmp, 1 - Math.exp(-T.stats.homing * dt)); }
      T.vel.multiplyScalar(1 + dt * 0.6); if (T.vel.length() > 70) T.vel.setLength(70);
      T.pos.addScaledVector(T.vel, dt);
      T.m.position.copy(T.pos); tmp.copy(T.pos).add(T.vel); T.m.lookAt(tmp); T.m.rotateY(Math.PI);
      if (Math.random() < 0.9) g.fx.bubble(T.pos, tmp2.copy(T.vel).multiplyScalar(-0.05).add(tmp.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5)), 0.6);
      g.fx.glow(T.pos, new THREE.Color(1.6, 0.8, 0.3), 0.9, 0.15);
      let hit = T.life <= 0 || T.pos.y < heightAt(T.pos.x, T.pos.z) + 0.3;
      if (!hit) for (const e of g.enemies) { if (!e.alive) continue; for (const c of e.colliders()) if (c.p.distanceTo(T.pos) < c.r + 0.5) { hit = true; break; } if (hit) break; }
      if (!hit) for (const c of rockColliders) if (c.p.distanceToSquared(T.pos) < c.r * c.r) { hit = true; break; }
      if (hit) { this.explode(T.pos.clone(), T.stats); this.scene.remove(T.m); this.torps.splice(i, 1); }
    }
    // harpoon
    const h = this.harpoon;
    if (h.state === 'out') {
      const step = h.vel.length() * dt; h.pos.addScaledVector(h.vel, dt); h.dist += step;
      // creatures
      let caught = null;
      for (const c of g.eco.list) { if (!c.alive || c.held || !c.group.visible) continue; if (c.pos.distanceTo(h.pos) < c.radius + 1.0) { caught = c; break; } }
      if (caught) { h.held = caught; caught.held = true; h.state = 'reel'; g.audio.clank(); g.fx.burst(h.pos, new THREE.Color(0.6, 1.4, 1.6), 14, 4); }
      else {
        for (const e of g.enemies) { if (!e.alive) continue; for (const c of e.colliders()) if (c.p.distanceTo(h.pos) < c.r + 0.6) { e.hit(28, c.head); g.ui.hitMarker(); h.state = 'reel'; g.fx.burst(h.pos, new THREE.Color(2, 0.3, 0.2), 16, 5); break; } if (h.state === 'reel') break; }
      }
      if (h.state === 'out' && (h.dist > h.range || h.pos.y < heightAt(h.pos.x, h.pos.z))) { h.state = 'reel'; if (h.pos.y < heightAt(h.pos.x, h.pos.z) + 0.5) g.fx.dust(h.pos); }
    } else if (h.state === 'reel') {
      const tip = sub.clawTip; tmp.subVectors(tip, h.pos); const d = tmp.length();
      h.pos.addScaledVector(tmp.normalize(), Math.min(d, 45 * dt));
      if (h.held) { h.held.pos.copy(h.pos); h.held.group.position.copy(h.pos); h.held.group.userData.anim(t * 3, h.held.sp, 1); }
      if (d < 2) { if (h.held) { g.catchCreature(h.held, 'harpoon'); h.held = null; } h.state = 'cool'; h.cool = 0.5; h.g.visible = false; h.line.visible = false; }
    } else if (h.state === 'cool') { h.cool -= dt; if (h.cool <= 0) h.state = 'ready'; }
    if (h.state === 'out' || h.state === 'reel') {
      h.g.position.copy(h.pos); tmp.copy(h.pos).sub(h.state === 'out' ? h.vel : tmp2.subVectors(sub.pos, h.pos).negate()); h.g.lookAt(tmp);
      const P = h.line.geometry.attributes.position; const tp = sub.clawTip; P.setXYZ(0, tp.x, tp.y, tp.z); P.setXYZ(1, h.pos.x, h.pos.y, h.pos.z); P.needsUpdate = true;
    }
    // net
    const n = this.net;
    if (n.state === 'fly') {
      n.t += dt; n.vel.multiplyScalar(Math.exp(-2.2 * dt)); n.pos.addScaledVector(n.vel, dt); n.g.position.copy(n.pos); n.mesh.rotation.y += dt * 4;
      const nearHit = g.eco.near(n.pos, 2.5).length > 0;
      if (n.t > 0.55 || nearHit || n.pos.y < heightAt(n.pos.x, n.pos.z) + 1) { n.state = 'open'; n.t = 0; g.audio.netOpen(); }
    } else if (n.state === 'open') {
      n.t += dt; const k = Math.min(1, n.t / 0.35); n.mesh.scale.setScalar(0.6 + k * n.R);
      if (k >= 1 && !n.done) {
        n.done = true;
        const got = g.eco.near(n.pos, n.R, c => c.tool === 'claw' || c.sp.blink);
        got.forEach((c, i) => setTimeout(() => g.catchCreature(c, 'net'), i * 120));
        if (!got.length) g.ui.toast('Net came up empty', '', 'dim');
        g.fx.burst(n.pos, new THREE.Color(0.4, 2, 1.8), 40, 9);
      }
      if (n.t > 0.9) { n.mesh.material.opacity = Math.max(0, 0.9 - (n.t - 0.9) * 2); }
      if (n.t > 1.4) { n.state = 'cool'; n.g.visible = false; n.cool = 0; n.done = false; }
    } else if (n.state === 'cool') { n.cool += dt; if (n.cool > g.stats().netCD) n.state = 'ready'; }
    for (let i = this.scare.length - 1; i >= 0; i--) { this.scare[i].t -= dt; if (this.scare[i].t <= 0) this.scare.splice(i, 1); }
  }
}
