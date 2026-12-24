// The submersible: model, fluid physics, claw, headlights
import * as THREE from 'three';
import { clamp, lerp, damp } from './util.js';
import { heightAt, normalAt, rockColliders, canyonClampX } from './world.js';

const V = () => new THREE.Vector3();

export class Sub {
  constructor(scene) {
    this.scene = scene;
    this.pos = new THREE.Vector3(0, -8, 12);
    this.vel = V();
    this.yaw = 0; this.pitch = 0; this.roll = 0;
    this.tYaw = 0; this.tPitch = 0;
    this.yawRate = 0;
    this.quat = new THREE.Quaternion();
    this.forward = new THREE.Vector3(0, 0, -1);
    this.R = 2.0;
    this.maxSpeed = 13; this.boost = 1; this.boosting = false;
    this.lightLevel = 0; this.lightsOn = true;
    this.claw = { state: 'idle', t: 0, ext: 0, reach: 9, speed: 1, held: null, onPeak: null };
    this.propSpin = 0;
    this.impact = 0;
    this.build();
  }
  build() {
    const g = new THREE.Group();
    const hullM = new THREE.MeshStandardMaterial({ color: 0xf2a516, metalness: 0.45, roughness: 0.32 });
    const darkM = new THREE.MeshStandardMaterial({ color: 0x23272e, metalness: 0.7, roughness: 0.35 });
    const steelM = new THREE.MeshStandardMaterial({ color: 0xb8bec6, metalness: 0.85, roughness: 0.25 });
    const whiteM = new THREE.MeshStandardMaterial({ color: 0xeeeeee, metalness: 0.2, roughness: 0.4 });
    // hull (lathe)
    const prof = [[0, -3.5], [0.35, -3.4], [0.8, -3.05], [1.15, -2.45], [1.35, -1.55], [1.42, -0.5], [1.4, 0.6], [1.32, 1.5], [1.2, 2.15], [1.05, 2.3]].map(([r, y]) => new THREE.Vector2(r, y));
    const hg = new THREE.LatheGeometry(prof, 36); hg.rotateX(-Math.PI / 2);
    const hull = new THREE.Mesh(hg, hullM); g.add(hull);
    // white top cowl
    const cowl = new THREE.Mesh(new THREE.SphereGeometry(1.0, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.35), whiteM); cowl.scale.set(1.1, 0.7, 2.4); cowl.position.set(0, 0.95, 0.6); g.add(cowl);
    // stripes
    for (const z of [-0.9, 1.3]) { const s = new THREE.Mesh(new THREE.CylinderGeometry(1.43, 1.43, 0.22, 36, 1, true), darkM); s.rotation.x = Math.PI / 2; s.position.z = z; g.add(s); }
    // glass dome
    const dome = new THREE.Mesh(new THREE.SphereGeometry(1.1, 32, 20, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x7fd8ff, metalness: 0.9, roughness: 0.04, transparent: true, opacity: 0.38 }));
    dome.rotation.x = -Math.PI / 2; dome.position.z = -2.25; g.add(dome);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(1.1, 0.09, 8, 36), steelM); rim.position.z = -2.25; g.add(rim);
    // cockpit interior glow + pilot seat
    const dash = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.25, 0.3), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.3, 1.6, 1.8) })); dash.position.set(0, -0.35, -2.6); g.add(dash);
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.9, 0.5), darkM); seat.position.set(0, -0.1, -1.9); g.add(seat);
    const pilot = new THREE.Mesh(new THREE.SphereGeometry(0.28, 12, 10), new THREE.MeshStandardMaterial({ color: 0xf0f0f0, roughness: 0.3 })); pilot.position.set(0, 0.45, -2.1); g.add(pilot);
    // fins
    const finG = new THREE.BoxGeometry(0.12, 1.3, 1.3); finG.translate(0, 0.65, 0);
    const finV = new THREE.Mesh(finG, hullM); finV.position.set(0, 0.6, 2.5); finV.rotation.x = 0.5; g.add(finV);
    const finV2 = new THREE.Mesh(finG, hullM); finV2.position.set(0, -0.6, 2.5); finV2.rotation.x = Math.PI - 0.5; g.add(finV2);
    for (const s of [-1, 1]) { const f = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.1, 1.0), hullM); f.position.set(s * 1.1, 0, 2.6); f.rotation.y = s * 0.35; g.add(f); }
    // rear shroud + prop
    const shroud = new THREE.Mesh(new THREE.TorusGeometry(0.85, 0.16, 10, 32), darkM); shroud.position.z = 3.45; g.add(shroud);
    const prop = new THREE.Group(); prop.position.z = 3.45;
    for (let i = 0; i < 4; i++) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.72, 0.05), steelM); b.position.y = 0.36; const p = new THREE.Group(); p.rotation.z = i * Math.PI / 2; b.rotation.y = 0.5; p.add(b); prop.add(p); }
    const hub = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 8), steelM); prop.add(hub);
    g.add(prop); this.prop = prop;
    // side thrusters
    this.sideProps = [];
    for (const s of [-1, 1]) {
      const pod = new THREE.Mesh(new THREE.CapsuleGeometry(0.42, 1.8, 6, 16), hullM); pod.rotation.x = Math.PI / 2; pod.position.set(s * 1.75, -0.35, 0.6); g.add(pod);
      const strut = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.15, 0.8), darkM); strut.position.set(s * 1.3, -0.3, 0.6); g.add(strut);
      const duct = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.08, 8, 24), darkM); duct.position.set(s * 1.75, -0.35, 1.75); g.add(duct);
      const sp = new THREE.Group(); sp.position.set(s * 1.75, -0.35, 1.78);
      for (let i = 0; i < 3; i++) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.36, 0.03), steelM); b.position.y = 0.18; const p = new THREE.Group(); p.rotation.z = i * 2.09; b.rotation.y = 0.5; p.add(b); sp.add(p); }
      g.add(sp); this.sideProps.push(sp);
      const nav = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), new THREE.MeshBasicMaterial({ color: s < 0 ? new THREE.Color(3, 0.1, 0.1) : new THREE.Color(0.1, 3, 0.4) })); nav.position.set(s * 2.2, -0.35, 0.1); g.add(nav);
      // torpedo tube
      const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 1.4, 10), darkM); tube.rotation.x = Math.PI / 2; tube.position.set(s * 1.15, 0.55, -0.6); g.add(tube);
    }
    // top beacon
    this.beacon = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 3, 3) })); this.beacon.position.set(0, 1.62, 0.6); g.add(this.beacon);
    // headlights
    this.lensM = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 1.6, 1.5) });
    this.spots = []; this.beams = [];
    const beamMat = new THREE.ShaderMaterial({
      uniforms: { uI: { value: 0.5 }, uCol: { value: new THREE.Color(0.75, 0.9, 1.0) } },
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      vertexShader: `varying float vL; varying vec3 vN; varying vec3 vV; void main(){ vL = (position.y+0.5); vec4 mv=modelViewMatrix*vec4(position,1.0); vV=normalize(-mv.xyz); vN=normalize(normalMatrix*normal); gl_Position=projectionMatrix*mv; }`,
      fragmentShader: `uniform float uI; uniform vec3 uCol; varying float vL; varying vec3 vN; varying vec3 vV; void main(){ float f=pow(abs(dot(vN,vV)),2.0); float a = pow(vL,1.6)*smoothstep(0.0,0.12,1.0-vL)*f*uI*0.09; gl_FragColor=vec4(uCol*a,1.0); }`,
    });
    this.beamMat = beamMat;
    for (const s of [-1, 1]) {
      const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 0.25, 14), this.lensM); lens.rotation.x = Math.PI / 2; lens.position.set(s * 0.85, -0.75, -2.15); g.add(lens);
      const house = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.3, 14, 1, true), darkM); house.rotation.x = Math.PI / 2; house.position.copy(lens.position).z += 0.05; g.add(house);
      const sp = new THREE.SpotLight(0xdff4ff, 40, 110, 0.46, 0.55, 1.0);
      sp.position.set(s * 0.85, -0.75, -2.4);
      const tgt = new THREE.Object3D(); tgt.position.set(s * 1.5, -3, -30); g.add(tgt); sp.target = tgt;
      g.add(sp); this.spots.push(sp);
      // volumetric beam cone (apex at lens)
      const cg = new THREE.CylinderGeometry(9.5, 0.25, 46, 24, 1, true); // top wide, bottom narrow
      cg.translate(0, 23, 0); // bottom at 0
      // map y: 0 at lens -> 1 at end; we use position.y+0.5 in shader => normalise by scaling
      cg.scale(1, 1 / 46, 1); cg.translate(0, -0.5, 0); cg.scale(1, 46, 1);
      const beam = new THREE.Mesh(cg, beamMat);
      // orient: cylinder +y -> forward -z
      beam.rotation.x = -Math.PI / 2 - 0.06; beam.position.set(s * 0.85, -0.75, -2.4 - 23); beam.renderOrder = 5;
      g.add(beam); this.beams.push(beam);
    }
    // fix beam shader length param: vL computed from y in [-23,23] => remap
    beamMat.vertexShader = beamMat.vertexShader.replace('vL = (position.y+0.5);', 'vL = 1.0 - clamp((position.y+23.0)/46.0,0.0,1.0);');
    // soft fill so the sub always reads against the dark
    const fill = new THREE.PointLight(0xbfe6ff, 5, 14, 1.2); fill.position.set(0, 3.5, 3); g.add(fill);
    // claw arm
    const arm = new THREE.Group(); arm.position.set(0, -1.15, -1.7); g.add(arm);
    const base = new THREE.Mesh(new THREE.SphereGeometry(0.32, 12, 10), darkM); arm.add(base);
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 1, 10), steelM); shaft.rotation.x = Math.PI / 2; arm.add(shaft);
    const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 1.0, 10), hullM); sleeve.rotation.x = Math.PI / 2; sleeve.position.z = -0.5; arm.add(sleeve);
    const head = new THREE.Group(); arm.add(head);
    const wrist = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.22, 0.35, 12), darkM); wrist.rotation.x = Math.PI / 2; head.add(wrist);
    const fingers = [];
    for (let i = 0; i < 3; i++) {
      const piv = new THREE.Group(); piv.rotation.z = i * 2.094; head.add(piv);
      const hinge = new THREE.Group(); hinge.position.set(0, 0.2, -0.12); piv.add(hinge);
      const f1 = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.08, 0.55), steelM); f1.position.z = -0.27; hinge.add(f1);
      const f2 = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.07, 0.35), steelM); f2.position.set(0, -0.08, -0.6); f2.rotation.x = -0.6; hinge.add(f2);
      fingers.push(hinge);
    }
    const tipLight = new THREE.Mesh(new THREE.SphereGeometry(0.07, 6, 5), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.3, 2.5, 2.0) })); tipLight.position.z = -0.25; head.add(tipLight);
    this.arm = arm; this.armShaft = shaft; this.armHead = head; this.fingers = fingers;
    g.traverse(o => { if (o.isMesh) o.frustumCulled = false; });
    this.group = g; this.scene.add(g);
  }
  setUpgrades(u) {
    this.maxSpeed = [13, 16.5, 20, 24][u.engine];
    this.claw.reach = [8.5, 10.5, 13][u.claw];
    this.claw.speed = [1, 1.35, 1.75][u.claw];
    const lv = u.lights;
    for (const sp of this.spots) { sp.distance = [95, 125, 160][lv]; sp.intensity = [40, 60, 85][lv]; sp.angle = [0.46, 0.5, 0.55][lv]; }
    this.lightLevel = lv;
  }
  get clawTip() { return this.armHead.getWorldPosition(new THREE.Vector3()); }
  useClaw(onPeak, target) {
    if (this.claw.state !== 'idle') return false;
    const c = this.claw;
    c.state = 'extend'; c.t = 0; c.onPeak = onPeak; c.target = target || null;
    c.len = c.reach;
    if (target) {
      const base = this.arm.getWorldPosition(new THREE.Vector3());
      c.len = clamp(base.distanceTo(target) - 0.9, 1.2, c.reach);
    }
    return true;
  }
  update(dt, inp, t, game) {
    // --- orientation: mouse drives a target; the sub eases toward it (feels like water)
    this.tYaw -= inp.mdx * 0.0022; this.tPitch -= inp.mdy * 0.0022;
    this.tPitch = clamp(this.tPitch, -1.25, 1.15);
    const prevYaw = this.yaw;
    this.yaw = damp(this.yaw, this.tYaw, 5.5, dt);
    this.pitch = damp(this.pitch, this.tPitch, 5.0, dt);
    this.yawRate = damp(this.yawRate, (this.yaw - prevYaw) / Math.max(dt, 1e-4), 6, dt);
    const strafeV = this.vel.dot(new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw)));
    const tRoll = clamp(-this.yawRate * 0.32 - strafeV * 0.035, -0.7, 0.7) + Math.sin(t * 0.9) * 0.025;
    this.roll = damp(this.roll, tRoll, 4, dt);
    this.quat.setFromEuler(new THREE.Euler(this.pitch, this.yaw, this.roll, 'YXZ'));
    this.forward.set(0, 0, -1).applyQuaternion(this.quat);
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(new THREE.Quaternion().setFromEuler(new THREE.Euler(0, this.yaw, 0)));
    // --- thrust
    const boostOn = inp.boost && this.boost > 0.05 && inp.fwd > 0;
    this.boosting = boostOn;
    this.boost = clamp(this.boost + (boostOn ? -0.28 : 0.16) * dt, 0, 1);
    const ms = this.maxSpeed * (boostOn ? 1.65 : 1);
    const drag = 1.15;
    const acc = ms * drag;
    const th = new THREE.Vector3();
    th.addScaledVector(this.forward, inp.fwd * (inp.fwd < 0 ? 0.55 : 1));
    th.addScaledVector(right, inp.strafe * 0.75);
    th.y += inp.vert * 0.8;
    if (th.lengthSq() > 1) th.normalize();
    this.thrust = th.length();
    this.vel.addScaledVector(th, acc * dt);
    this.vel.multiplyScalar(Math.exp(-drag * dt));
    this.vel.y += Math.sin(t * 0.7) * 0.06 * dt; // gentle buoyancy wobble
    // align drift toward facing a little (keeps turns from feeling like ice)
    const sp = this.vel.length();
    if (sp > 0.5 && inp.fwd > 0) { const want = this.forward.clone().multiplyScalar(sp); this.vel.lerp(want, 1 - Math.exp(-1.2 * dt)); }
    this.pos.addScaledVector(this.vel, dt);
    // --- collisions
    this.impact = 0;
    const h = heightAt(this.pos.x, this.pos.z);
    if (this.pos.y < h + this.R) {
      const n = normalAt(this.pos.x, this.pos.z, new THREE.Vector3());
      const pen = (h + this.R - this.pos.y);
      this.pos.addScaledVector(n, pen * n.y);
      this.pos.y = Math.max(this.pos.y, h + this.R * 0.85);
      const vn = this.vel.dot(n);
      if (vn < 0) { this.impact = -vn; this.vel.addScaledVector(n, -vn * 1.35); }
    }
    for (const c of rockColliders) {
      const dx = this.pos.x - c.p.x, dy = this.pos.y - c.p.y, dz = this.pos.z - c.p.z;
      const rr = c.r + this.R; const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 < rr * rr && d2 > 1e-6) {
        const d = Math.sqrt(d2); const n = new THREE.Vector3(dx / d, dy / d, dz / d);
        this.pos.addScaledVector(n, rr - d);
        const vn = this.vel.dot(n); if (vn < 0) { this.impact = Math.max(this.impact, -vn); this.vel.addScaledVector(n, -vn * 1.35); }
      }
    }
    if (this.pos.y > -1.6) { this.pos.y = -1.6; if (this.vel.y > 0) this.vel.y *= -0.2; }
    const cx = canyonClampX(this.pos.x, this.pos.z); if (cx !== this.pos.x) { this.pos.x = cx; this.vel.x *= -0.3; }
    this.pos.z = clamp(this.pos.z, -2060, 95);
    // --- visuals
    this.group.position.copy(this.pos);
    this.group.quaternion.copy(this.quat);
    this.propSpin += (2 + sp * 2.2 + this.thrust * 18) * dt;
    this.prop.rotation.z = this.propSpin;
    for (const p of this.sideProps) p.rotation.z = -this.propSpin * 1.3;
    this.beacon.visible = (t % 1.6) < 0.12;
    // claw anim
    const c = this.claw;
    if (c.state === 'extend') { c.t += dt * 4.6 * c.speed; c.ext = Math.min(1, c.t); if (c.t >= 1) { c.state = 'hold'; c.t = 0; if (c.onPeak) c.onPeak(this.clawTip, this.arm.getWorldPosition(new THREE.Vector3())); } }
    else if (c.state === 'hold') { c.t += dt; if (c.t > 0.12) { c.state = 'retract'; c.t = 0; } }
    else if (c.state === 'retract') { c.t += dt * 3.0 * c.speed; c.ext = Math.max(0, 1 - c.t); if (c.t >= 1) { c.state = 'idle'; c.ext = 0; if (c.held) { c.held.onStow?.(); c.held = null; } } }
    const L = 0.6 + c.ext * (c.len || c.reach);
    // aim the arm at the locked target (within a cone)
    let aimQ = new THREE.Quaternion();
    if (c.target && c.state !== 'idle') {
      const loc = this.group.worldToLocal(c.target.clone()).sub(this.arm.position);
      loc.normalize();
      if (loc.z < -0.55) aimQ.setFromUnitVectors(new THREE.Vector3(0, 0, -1), loc);
    }
    this.arm.quaternion.slerp(aimQ, 1 - Math.exp(-14 * dt));
    this.armShaft.scale.y = L; this.armShaft.position.z = -L / 2;
    this.armHead.position.z = -L - 0.2;
    const close = c.state === 'extend' ? (c.ext > 0.85 ? 1 : 0) : c.state === 'idle' ? 0.2 : 1;
    for (const f of this.fingers) f.rotation.x = damp(f.rotation.x, lerp(0.75, -0.15, close), 18, dt);
    if (c.held) { c.held.group.position.copy(this.clawTip).addScaledVector(this.forward, -0.6); }
    // lights
    const on = this.lightsOn ? 1 : 0;
    for (const s of this.spots) s.visible = !!on;
    this.lensM.color.setScalar(on ? 1.6 : 0.2);
    for (const b of this.beams) b.visible = !!on;
  }
}
