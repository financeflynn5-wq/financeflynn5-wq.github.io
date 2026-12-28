// The renderer: puts the creature, its insides and its world on screen for any
// moment on the timeline. Knows nothing about the interface.
import * as THREE from 'three';
import { Rig } from './rig.js';
import { Body } from './body.js';
import { Eyes } from './eyes.js';
import { Fur } from './fur.js';
import { Fins } from './fins.js';
import { World } from './world.js';
import { Cell } from './cell.js';
import { Gear } from './gear.js';
import { Post } from './post.js';
import { sample, world } from './timeline.js';

const { clamp, smoothstep, degToRad, lerp } = THREE.MathUtils;
// from full detail down to what an old laptop can hold
export const TIERS = [
  { px: 2, fur: 1, flora: 1, motes: 1, dof: true }, { px: 1.5, fur: 0.9, flora: 1, motes: 1, dof: true }, { px: 1.2, fur: 0.75, flora: 0.8, motes: 0.8, dof: true },
  { px: 1, fur: 0.55, flora: 0.6, motes: 0.6, dof: true }, { px: 0.8, fur: 0.4, flora: 0.4, motes: 0.5, dof: false }, { px: 0.6, fur: 0.28, flora: 0.25, motes: 0.3, dof: false },
];

export class Stage {
  constructor(canvas, opt = {}) {
    const small = opt.small, r = this.r = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: !!opt.keep });
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap; r.toneMapping = THREE.NoToneMapping; r.info.autoReset = false;
    this.scene = new THREE.Scene(); this.cam = new THREE.PerspectiveCamera(30, 1, 0.08, 160);
    this.rig = new Rig(); this.body = new Body(r, this.rig); this.fur = new Fur(this.body, small ? 60000 : 120000); this.hair = new Fur(this.body, small ? 50000 : 110000, true); this.fins = new Fins(this.body); this.eyes = new Eyes();
    this.world = new World(this.scene, r, { shadow: small ? 1024 : 2048, ground: small ? 150 : 230, motes: small ? 700 : 1500, flora: small ? 0.55 : 1 }); this.cell = new Cell(this.scene); this.gear = new Gear(this.scene);
    this.scene.add(this.body.back, this.body.mesh, this.fur.mesh, this.hair.mesh, this.fins.mesh, this.eyes.group);
    this.post = new Post(r, { msaa: 4, dof: true });
    this.clk = { t: 20, gait: 0.12, swim: 0 }; this.scroll = 0; this.tgt = new THREE.Vector3(0, 1, 0); this.rad = 1; this.first = true;
    this.user = { yaw: 0, pitch: 0, zoom: 1 }; this.eased = { yaw: 0, pitch: 0, zoom: 1 }; this.tier = opt.tier ?? 1; this.fl0 = {}; for (const k in this.world.fl) this.fl0[k] = this.world.fl[k].me.geometry.instanceCount; this.mo0 = this.world.pts.geometry.attributes.aR.count;
    this.setTier(this.tier);
  }
  setTier(i) { this.tier = clamp(i, 0, TIERS.length - 1); const q = this.q = TIERS[this.tier]; for (const k in this.fl0) this.world.fl[k].me.geometry.instanceCount = Math.ceil(this.fl0[k] * q.flora); this.world.pts.geometry.setDrawRange(0, Math.ceil(this.mo0 * q.motes)); this.post.q.dof = q.dof; if (this.w) this.size(this.w, this.h, this.dpr); }
  size(w, h, dpr) { this.w = w; this.h = h; this.dpr = dpr; const p = Math.min(this.q.px, Math.max(dpr, 1)); this.r.setPixelRatio(p); this.r.setSize(w, h, false); this.post.size(w * p, h * p); this.cam.aspect = w / h; }
  // t: seconds on the timeline. dt: real seconds since the last frame.
  frame(t, dt) {
    const S = sample(t), g = S.g; if (this.mod) Object.assign(g, this.mod); const c = S.c, W = world(t), k = this.clk; this.now = S; this.W = W;
    k.t += dt; k.gait += dt * g.gaitF; k.swim += dt * g.swimF;
    const walk = clamp(g.walk, 0, 1), v = walk * g.stride * g.gaitF / Math.max(g.duty, 0.3) + (1 - walk) * lerp(0.42, 0.05, W.micro) * (0.6 + g.swimF); this.scroll += v * dt;
    this.rig.solve(g, k, true); this.rig.solve(g, k, false); const K = this.rig.k, b = this.body, u = b.u;
    b.update(k.t);
    // colours and surface
    for (const [n, key] of [['uDorsal', 'dorsal'], ['uVentral', 'ventral'], ['uAccent', 'accent'], ['uBare', 'bare'], ['uKera', 'kera'], ['uHair', 'hair'], ['uSss', 'sss'], ['uCloth', 'cloth'], ['uCloth2', 'cloth2']]) u[n].value.copy(c[key]);
    u.uPat.value.set(g.pA, g.pF, g.pSt, g.pSp); u.uSurf.value.set(g.sA, g.sF, g.pore, g.wr); u.uWet.value = g.wet; u.uRough.value = g.rough; u.uFuzz.value = g.fur; u.uSkinV.value = g.skinV; u.uVein.value = g.vein; u.uCell.value.set(g.cellA, g.cellF, 0, 0); u.uAlpha.value = g.alpha; u.uGlow.value.set(c.glow.r, c.glow.g, c.glow.b, g.glow);
    if (K.head.on) { const h = K.head, H = clamp(g.naked, 0, 1); u.uHO.value.set(...h.c, h.hs); u.uHF.value.set(...h.F, H); u.uHU.value.set(...h.U, clamp(g.scalp, 0, 1)); u.uHS.value.set(...h.S, clamp(g.ebw, 0, 1)); u.uEH.value.set(g.eX, g.eY, Math.abs(g.eZ), g.eR); u.uLp.value.set(g.mtY, g.mcZ, g.lpR * 1.55, 0); } else u.uHF.value.w = 0;
    const clear = g.alpha < 0.985; for (const m of [b.mesh.material, b.back.material]) if (m.transparent !== clear) { m.transparent = clear; m.needsUpdate = true; } b.back.visible = clear; b.back.material.depthWrite = !clear; b.mesh.castShadow = g.alpha > 0.6;
    this.fins.u.uFin.value.copy(c.fin); this.fins.u.uFin2.value.copy(c.fin2); this.fins.u.uFinV.value.set(g.finA0, g.finR, g.finVein, 0); this.fins.u.uFGlow.value.copy(c.glow).multiplyScalar(g.finGlow);
    this.eyes.u.uIris.value.copy(c.iris); this.eyes.u.uSclera.value.copy(c.sclera); this.eyes.u.uI.value.set(g.iris, g.pupil, g.slit, 0); this.eyes.u.uEGlow.value = g.eGlow; this.eyes.update(K.eyes); this.cell.late = true; this.cell.update(g, K, k.t);
    u.uTec.value.set(g.tPS, g.tGl, g.tMe, g.tDk); u.uTecA.value.copy(c.tecA); u.uTecB.value.copy(c.tecB); u.uTecG.value.copy(c.tecG);
    this.camera(g, K, W, dt); this.gear.update(g, c, K, k.t);
    this.fur.update(g, this.q.fur); this.hair.update(g, Math.max(0.5, this.q.fur)); this.fins.update(g, this.rig, this.cam.position.toArray(), k.t);
    const uw = this.world.update(W, k.t, this.scroll, this.cam, this.tgt, dt); u.uCaus.value = W.caus; u.uCs.value = this.scroll; u.uWaterY.value = W.water; u.uSunDir.value.copy(this.world.U.uSun.value);
    this.scene.environmentIntensity = W.amb * (0.62 + 1.1 * W.star); this.world.env(t, k.t); this.uw = uw;
  }
  camera(g, K, W, dt) {
    // frame the body from its skeleton
    let x0 = 9, x1 = -9, y0 = 9, y1 = -9; const see = (p, r) => { x0 = Math.min(x0, p[0] - r); x1 = Math.max(x1, p[0] + r); y0 = Math.min(y0, p[1] - r); y1 = Math.max(y1, p[1] + r); };
    K.nodes.forEach(n => see(n.p, Math.max(0.05, n.r[0], n.r[1]))); see(K.head.c, g.hs * 0.9); const leg = clamp(g.lW, 0, 1) * g.walk; y0 = lerp(y0, Math.min(y0, 0), leg); for (const q of K.cells || []) see(q.p, q.r);
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, L = Math.hypot(x1 - x0, 0.2), H = y1 - y0, U = this.user, e = this.eased, first = this.first; this.first = false;
    const f = first ? 1 : 1 - Math.exp(-dt * 5), q = first ? 1 : 1 - Math.exp(-dt * 9); const near = smoothstep(1 - this.eased.zoom, 0.1, 0.6), hc = g.hs > 0.02 ? K.head.c : [cx, cy, 0]; this.tgt.lerp(new THREE.Vector3(lerp(cx, hc[0], near), lerp(cy, hc[1], near), hc[2] * near), f); this.len = lerp(this.len || L, L, f);
    e.yaw += (U.yaw - e.yaw) * q; e.pitch += (U.pitch - e.pitch) * q; e.zoom += (U.zoom - e.zoom) * q;
    const asp = this.w / this.h, lo = this.begun && asp < 0.8 ? 1 : 0; this.low = first ? lo : (this.low ?? 0) + (lo - (this.low ?? 0)) * (1 - Math.exp(-dt * 1.6)); // on a phone the words sit above the body
    const cam = this.cam, tan = Math.tan(degToRad(15)), fit = Math.max(W.cam[0] * (1 - 0.14 * W.micro) * (1 + 0.55 * this.low * W.space), (this.len * 0.6 + 0.08) / (tan * Math.min(asp, 1.7) * (asp < 1 ? 0.78 : 0.9)), H * 0.74 * (1 + 0.62 * this.low) / tan); const d = this.dist = fit * e.zoom;
    const sway = 1 - clamp(Math.abs(U.yaw) + Math.abs(U.pitch), 0, 0.3) / 0.3, az = degToRad(W.cam[2]) + e.yaw + sway * 0.13 * Math.sin(this.clk.t * 0.11), el = clamp(degToRad(W.cam[1]) + e.pitch + sway * 0.03 * Math.sin(this.clk.t * 0.17), -1.3, 1.5);
    cam.position.set(this.tgt.x + d * Math.cos(el) * Math.sin(az), this.tgt.y + d * Math.sin(el), this.tgt.z + d * Math.cos(el) * Math.cos(az)); const floor = W.space > 0.5 ? -99 : W.gy + 0.16 + 0.25 * W.rough * smoothstep(Math.abs(cam.position.z), 1, 4); cam.position.y = Math.max(cam.position.y, floor);
    // stay clear of the waterline
    const s = cam.position.y - W.water; if (Math.abs(s) < 0.14) cam.position.y = W.water + (s < 0 ? -0.14 : 0.14);
    cam.lookAt(this.tgt); if (asp > 1.15) cam.setViewOffset(this.w, this.h, -this.w * 0.07 * (this.shift ?? 1), this.h * 0.035 * (this.shift ?? 1), this.w, this.h); else cam.setViewOffset(this.w, this.h, 0, this.h * (0.09 - 0.15 * this.low) * (this.shift ?? 1), this.w, this.h); cam.updateMatrixWorld();
  }
  render() {
    const W = this.W, sun = this.world.U.uSun.value, p = new THREE.Vector3().copy(this.cam.position).addScaledVector(sun, 50).project(this.cam), fwd = this.cam.getWorldDirection(new THREE.Vector3()).dot(sun);
    const s = new THREE.Vector3(p.x * 0.5 + 0.5, p.y * 0.5 + 0.5, 0); this.r.info.reset();
    this.post.render(this.scene, this.cam, { focus: this.dist, range: Math.max(this.dist * 0.2, this.len * 0.62), aperture: lerp(0.75, 1.5, W.micro) * (1 - 0.94 * W.space), time: this.clk.t % 10, exposure: 1.22 + 0.3 * W.star, sunC: W.sunC, sunS: s, ray: Math.max(0, fwd) * (1 - this.uw) * (0.25 + W.rays * 0.5) * 0.8, sat: 1.12 });
  }
}
