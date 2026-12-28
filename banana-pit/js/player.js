// You: walking, jumping, wading and swimming, plus two boots whose soles do the squishing.
import * as THREE from 'three/webgpu';
import * as T from 'three/tsl';
import { YARD } from './world.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0), clamp = THREE.MathUtils.clamp, ss = THREE.MathUtils.smoothstep, damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));

export class Player {
  constructor(scene, bootsGLB, world) {
    this.w = world; this.pos = V(-.2, 0, 3.2); this.vel = V(); this.yaw = 0; this.pitch = -.12; this.eyeH = 1.68; this.keys = {}; this.phase = 0; this.sink = 0; this.swim = 0; this.bob = 0; this.events = []; this.surround = -9; this.jumpBuf = 0; this.lean = 0; this.wake = 0; this.still = 1;
    this.feet = [0, 1].map(i => ({ p: V(), q: new THREE.Quaternion(), on: false, from: V(), to: V(), stance: true, lift: 0, y: 0 }));
    // boots and work trousers
    const L = [], R = []; bootsGLB.scene.traverse(o => { if (o.isMesh) (/_l$/.test(o.name) || /_l$/.test(o.parent?.name || '') ? L : R).push(o); });
    const cloth = (col, sheen, k) => { const m = new THREE.MeshPhysicalNodeMaterial({ roughness: .9, sheen: .4, sheenRoughness: .6, sheenColor: new THREE.Color(sheen) }); const q = T.positionWorld.sub(T.vec3(uP)), folds = T.mx_noise_float(q.mul(T.vec3(16, 5, 16))).mul(.55).add(T.mx_noise_float(q.mul(T.vec3(34, 13, 34))).mul(.25)), weave = T.sin(T.uv().x.mul(900)).mul(T.sin(T.uv().y.mul(1400))).mul(.03); m.normalNode = T.bumpMap(folds.add(weave), k); m.colorNode = T.color(col).mul(folds.mul(.35).add(1)).mul(weave.mul(4).add(1)); return m; }; const uP = this.uP = T.uniform(V());
    const fab = cloth(0x3c4456, 0x8b93a5, .012), tee = cloth(0xe9e3d4, 0xffffff, .012);
    this.legs = [L[0], R[0]].map((src, i) => { const g = new THREE.Group(); const b = new THREE.Mesh(src.geometry.rotateY(Math.PI), src.material); b.castShadow = b.receiveShadow = true; b.layers.enable(1); g.add(b); const calf = new THREE.Mesh(new THREE.CapsuleGeometry(.056, .12, 10, 28).scale(.72, 1, 1).translate(0, .330, .066), fab); calf.castShadow = calf.receiveShadow = true; calf.layers.enable(1); g.add(calf); scene.add(g); const t = new THREE.Mesh(new THREE.CylinderGeometry(.088, .057, 1, 32, 12, true), fab); t.castShadow = t.receiveShadow = true; t.layers.enable(1); fab.side = THREE.DoubleSide; scene.add(t); return { g, t }; });
    this.bootMat = this.legs[0].g.children[0].material;
    const hipG = new THREE.CapsuleGeometry(.118, .115, 10, 28).rotateZ(Math.PI / 2).scale(1, 1.05, .92); this.pelvis = new THREE.Mesh(hipG, fab); this.belly = new THREE.Mesh(new THREE.CapsuleGeometry(.128, .22, 10, 28).scale(1.12, 1, .72), tee); for (const m of [this.pelvis, this.belly]) { m.castShadow = m.receiveShadow = true; m.layers.enable(1); scene.add(m); }
    for (let i = 0; i < 2; i++) { const f = this.feet[i]; f.p.set(this.pos.x + (i ? .1 : -.1), 0, this.pos.z); f.from.copy(f.p); f.to.copy(f.p); }
  }
  inPit(x, z, m = 0) { const p = this.w.pit; return Math.abs(x - p.cx) < p.hx - m && Math.abs(z - p.cz) < p.hz - m; }
  look(dx, dy) { this.yaw -= dx; this.pitch = clamp(this.pitch - dy, -1.5, 1.5); }
  update(dt, probe, fresh) {
    const k = this.keys, P = this.w.pit, p = this.pos, v = this.vel; const inside = this.inPit(p.x, p.z);
    if (fresh) this.surround = inside ? probe[4] : 0; const surf = inside ? Math.max(this.surround, -P.d) : 0;
    const depth = inside ? Math.max(0, surf - p.y) : 0; this.depth = depth; const thick = inside ? surf + P.d : 0;
    const fx = (k.right ? 1 : 0) - (k.left ? 1 : 0) + (this.stick?.x || 0), fz = (k.fwd ? 1 : 0) - (k.back ? 1 : 0) + (this.stick?.y || 0);
    const swimT = ss(depth, .38, .6); this.swim = damp(this.swim, swimT, 8, dt); const sy = Math.sin(this.yaw), cy = Math.cos(this.yaw), cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
    const wish = V(); let speed = k.run ? 5.2 : 2.7; if (inside && depth > .08) speed = THREE.MathUtils.lerp(k.run ? 2.7 : 1.7, k.run ? 2.5 : 1.6, swimT);
    const flat = V(-sy * fz + cy * fx, 0, -cy * fz - sy * fx); if (swimT > .5 && fz) { wish.set(-sy * cp * fz + cy * fx, sp * fz * (Math.abs(this.pitch) > .3 ? 1 : 0), -cy * cp * fz - sy * fx); } else wish.copy(flat); if (wish.lengthSq() > 1) wish.normalize(); wish.multiplyScalar(speed);
    const ground = inside ? -P.d : 0; const grounded = p.y <= ground + .002 && v.y <= .01; const held = inside && depth > .02 && Math.abs(v.y) < .35;
    const acc = grounded || held ? 11 : inside && depth > .1 ? 9 : 2.2; v.x = damp(v.x, wish.x, acc, dt); v.z = damp(v.z, wish.z, acc, dt); const moving = Math.hypot(v.x, v.z);
    // vertical: gravity against a pile that yields, then grips
    if (k.jump) this.jumpBuf = .12; else this.jumpBuf -= dt;
    if (inside && depth > .02) {
      const s0 = .03 + .012 * Math.min(1, moving / 1.5) + (k.down ? 9 : 0); if (depth < .3 && v.y < -3.3) this.plunge = true; if (v.y > -.55 || p.y < -P.d + .02) this.plunge = false;
      if (this.plunge) v.y = Math.min(0, v.y + v.y * v.y * (.9 + 1.5 * depth) * dt); // a real jump sinks you to the chest
      else if (swimT > .4 && (wish.y !== 0 || k.jump || k.down)) { const t = k.jump ? 1.75 : k.down ? -1.5 : wish.y; v.y = damp(v.y, t, 8, dt); }
      else { if (v.y < 0) { const f = 9.81 * Math.min(depth / s0, 3) + (5 + 9 * depth) * v.y * v.y * .55; v.y = Math.min(0, v.y + (f - 9.81) * dt); } else if (depth > s0) v.y = damp(v.y, depth > s0 + .012 && depth < .42 && moving > .4 ? .3 : 0, 14, dt); else v.y -= 9.81 * dt; if (depth > s0 && v.y > -.02 && v.y <= 0) v.y = 0;
        if (k.jump) { if (depth < .34 && this.jumpBuf > 0 && v.y <= .05) { v.y = 3.1; this.jumpBuf = 0; this.events.push(['jump', .5]); } else if (depth >= .3) v.y = damp(v.y, 1.6, 9, dt); } }
    } else { v.y -= 9.81 * dt; if (grounded) { v.y = 0; p.y = ground; if (this.jumpBuf > 0) { v.y = 3.55; this.jumpBuf = 0; this.events.push(['jump', 1]); } } }
    const wasIn = inside, vy0 = v.y; p.addScaledVector(v, dt);
    // solids: yard, desk, board, pit walls
    p.x = clamp(p.x, YARD[0] + .3, YARD[1] - .3); p.z = clamp(p.z, YARD[2] + .3, YARD[3] - .3);
    const push = (cx, cz, hx, hz, r = .24) => { const dx = p.x - cx, dz = p.z - cz, ox = hx + r - Math.abs(dx), oz = hz + r - Math.abs(dz); if (p.y < .78 && p.y > -.4 && ox > 0 && oz > 0) { if (ox < oz) { p.x += Math.sign(dx) * ox; v.x = 0; } else { p.z += Math.sign(dz) * oz; v.z = 0; } } }; push(0, 0, 1, .46); push(1.72, .02, .45, .34);
    if (p.y < -.02) { const R = .24; if (this.inPit(p.x, p.z, -.6)) { const lx = P.hx - R, lz = P.hz - R, x = clamp(p.x, P.cx - lx, P.cx + lx), z = clamp(p.z, P.cz - lz, P.cz + lz); const hit = x !== p.x || z !== p.z; const into = hit && (wish.x * (p.x - x) + wish.z * (p.z - z)) > 0; p.x = x; p.z = z; if (into && (k.jump || p.y > -.62)) { v.y = Math.max(v.y, 2.3); this.climb = .25; if (p.y > -.08) { const n = V(wish.x, 0, wish.z).normalize(); p.y = .01; p.addScaledVector(n, R + .3); v.set(n.x * 1.2, 0, n.z * 1.2); this.events.push(['step', .7]); } } } }
    if (this.inPit(p.x, p.z)) p.y = Math.max(p.y, -P.d); else p.y = Math.max(p.y, 0);
    const now = this.inPit(p.x, p.z); if (now && depth < .02 && surf - p.y >= .02 && vy0 < -1.2) this.events.push(['splash', Math.min(1.5, -vy0 / 4)]); if (!now && p.y === 0 && vy0 < -2) this.events.push(['step', 1.3]);
    // eyes: crouch down into a dive when there is no room left below
    const dive = swimT * clamp((k.down ? 1 : 0) + Math.max(0, -sp) * (fz > 0 ? 1 : 0) + (this.eyeUnder ? .55 : 0), 0, 1); const prone = swimT * (moving > .5 && !k.jump ? 1 : 0); const wantH = Math.min(THREE.MathUtils.lerp(1.68, .42, dive), THREE.MathUtils.lerp(1.68, clamp(depth + .54, .42, 1.68), prone)); this.eyeH = damp(this.eyeH, wantH, 4, dt);
    this.eye = V(p.x, p.y + this.eyeH, p.z); this.eyeUnder = now && this.eye.y < surf - .05 && k.jump !== true; this.moving = moving; const act = moving + Math.abs(v.y); this.wake = now && act > .12 ? (swimT > .5 ? .62 : depth > .3 ? .36 : .22) : (depth > .1 && this.still < .5 ? .25 : 0); this.still = act > .12 ? 0 : this.still + dt;
    this.walk(dt, now, swimT, surf);
  }
  walk(dt, inside, swimT, surf) { // two planted feet; the one carrying weight is the one that squashes
    const p = this.pos, v = this.vel, sp = Math.hypot(v.x, v.z), sy = Math.sin(this.yaw), cy = Math.cos(this.yaw), right = V(cy, 0, -sy), fwd = V(-sy, 0, -cy); const air = p.y > (inside ? surf + .06 : .03) ; const stride = .62 + sp * .1; const old = this.phase; const go = sp > .25 && !air && swimT < .6; if (go) this.phase += dt * sp / (stride * 2); else this.phase = Math.round(this.phase * 2) / 2;
    this.bob = damp(this.bob, go ? Math.min(1, sp / 2.5) : 0, 8, dt); const dir = sp > .1 ? V(v.x / sp, 0, v.z / sp) : fwd; const base = p.y; const yq = new THREE.Quaternion().setFromAxisAngle(UP, this.yaw);
    for (let i = 0; i < 2; i++) {
      const f = this.feet[i], ph = (this.phase + i * .5) % 1, home = V(p.x, base, p.z).addScaledVector(right, i ? .105 : -.105); let load = false, tilt = 0;
      if (swimT >= .6) { const t = performance.now() * .006 + i * Math.PI; const back = fwd.clone().multiplyScalar(-.5 * this.dive01()); f.p.lerp(home.add(back).add(V(0, .12 + Math.sin(t) * .1, 0)).addScaledVector(fwd, Math.cos(t) * .16), 1 - Math.exp(-14 * dt)); f.stance = false; f.y = f.p.y; tilt = .5; }
      else if (air) { f.p.lerp(home.add(V(0, -.02 + i * .05, 0)).addScaledVector(fwd, i ? .06 : -.05), 1 - Math.exp(-18 * dt)); f.stance = false; f.y = f.p.y; tilt = .25; }
      else if (go) {
        const st = ph < .56; if (st) { if (!f.stance) { f.stance = true; f.to.copy(home).addScaledVector(dir, stride * .5); f.p.x = f.to.x; f.p.z = f.to.z; this.events.push([inside ? 'squish' : 'step', Math.min(1, .4 + sp * .15)]); } load = true; f.y = damp(f.y, base, 26, dt); const roll = ph / .56; tilt = roll > .62 ? -(roll - .62) * 1.1 : 0; if (roll > .62) f.y = Math.max(f.y, base + (roll - .62) * .10); }
        else { if (f.stance) { f.stance = false; f.from.copy(f.p); } const t = (ph - .56) / .44, e = t * t * (3 - 2 * t); const tgt = home.clone().addScaledVector(dir, stride * .5 * (.2 + .8 * e)); f.p.x = f.from.x + (tgt.x - f.from.x) * e; f.p.z = f.from.z + (tgt.z - f.from.z) * e; f.y = base + Math.sin(t * Math.PI) * (.10 + sp * .012); tilt = -.38 * (1 - t) * (1 - t) + .22 * t * t; }
      } else { const d = Math.hypot(f.p.x - home.x, f.p.z - home.z); if (d > .09 || !f.stance) { f.p.x = damp(f.p.x, home.x, 14, dt); f.p.z = damp(f.p.z, home.z, 14, dt); f.y = damp(f.y, base + Math.min(.05, d * .5), 20, dt); if (d < .03) f.stance = true; } else f.y = damp(f.y, base, 22, dt); load = Math.abs(f.y - base) < .03; }
      f.p.y = f.y; f.q.setFromAxisAngle(V(1, 0, 0), tilt).premultiply(yq); f.on = load && swimT < .6; f.tilt = tilt;
      const L = this.legs[i]; L.g.position.copy(f.p); L.g.quaternion.copy(f.q);
      const top = V(0, .385, .066).applyQuaternion(f.q).add(f.p), hip = V(p.x, p.y + Math.max(.55, this.eyeH - .82), p.z).addScaledVector(right, i ? .10 : -.10).addScaledVector(fwd, -.15 - .12 * Math.max(0, -Math.sin(this.pitch))); const d = hip.clone().sub(top), len = d.length(); L.t.position.copy(top).addScaledVector(d, .5); L.t.quaternion.setFromUnitVectors(UP, d.normalize()); L.t.scale.set(1, len + .06, 1); L.hip = hip; L.top = top;
    }
  }
  body(vis) { this.uP.value.copy(this.pos); const hy = this.pos.y + Math.max(.55, this.eyeH - .82), sy = Math.sin(this.yaw), cy = Math.cos(this.yaw), b = -.17 - .12 * Math.max(0, -Math.sin(this.pitch)); this.pelvis.position.set(this.pos.x - sy * b, hy, this.pos.z - cy * b); this.pelvis.rotation.set(0, this.yaw, 0); const b2 = b - .09; this.belly.position.set(this.pos.x - sy * b2, hy + .24, this.pos.z - cy * b2); this.belly.rotation.set(0, this.yaw, 0); this.belly.visible = this.eyeH > 1.2; for (const l of this.legs) l.g.visible = l.t.visible = vis; this.pelvis.visible = vis; if (!vis) this.belly.visible = false; }
  dive01() { return clamp((1.68 - this.eyeH) / 1.2, 0, 1); }
  caps() { // colliders the bananas feel
    const p = this.pos, v = [this.vel.x, this.vel.y, this.vel.z], e = this.eye, o = []; const A = a => [a.x, a.y, a.z]; const tors = V(p.x, p.y + Math.max(.55, this.eyeH - .82), p.z);
    o.push({ a: A(e), b: [e.x, e.y + .02, e.z], r: .20 + .07 * (this.eyeUnder ? 1 : 0), v }); o.push({ a: [e.x, Math.max(p.y + .25, e.y - .34), e.z], b: A(tors.y < e.y - .3 ? tors : V(p.x, p.y + .3, p.z)), r: .19, v });
    for (let i = 0; i < 2; i++) { const f = this.feet[i], L = this.legs[i]; o.push({ a: A(L.top), b: A(L.hip), r: .075, v }); const h = V(0, .052, .085).applyQuaternion(f.q).add(f.p), t = V(0, .045, -.085).applyQuaternion(f.q).add(f.p); o.push({ a: A(h), b: A(t), r: .046, v: f.on ? [0, 0, 0] : v, foot: true }); }
    if (this.arms) o.push(...this.arms); return o;
  }
  camera(cam) { const b = Math.sin(this.phase * Math.PI * 4) * .018 * this.bob, s = Math.cos(this.phase * Math.PI * 2) * .012 * this.bob; cam.position.copy(this.eye); cam.position.y += b; cam.position.x += Math.cos(this.yaw) * s; cam.position.z -= Math.sin(this.yaw) * s; cam.rotation.set(this.pitch, this.yaw, 0, 'YXZ'); }
}
