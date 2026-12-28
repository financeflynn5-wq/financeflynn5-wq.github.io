import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { MAX, frame, weights, perspective, shellCentres, smooth } from './ncube.js';
import * as G from './shaders.js';

// Limits up to which literally everything is drawn.
export const ALL_CORNERS_TO = 15, ALL_EDGES_TO = 12;
const POINTS = 1 << ALL_CORNERS_TO, LOOPS = 200;
const COARSE = matchMedia('(pointer: coarse)').matches;
const FOV = 30, DIST = 4.8;
const lerp = (a, b, t) => a + (b - a) * t;

// Small seeded generator, so every visit shows the same sample of corners.
function rng(seed) { return () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

/* ---------- static buffers: which corner, which axes. Positions are never stored. ---------- */

function strip(xs) { // a 4-vertex triangle strip as two triangles
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(xs), 3));
  g.setIndex([0, 1, 2, 2, 1, 3]);
  return g;
}
const RIBBON = [0, -1, 0, 1, -1, 0, 0, 1, 0, 1, 1, 0], SQUARE = [-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0];

// The first 2^n points are all corners of the n-cube for n <= 15. Beyond that each
// point also carries random signs on the higher axes: a fair random sample.
function cornerBits() {
  const r = rng(7), b = new Uint32Array(POINTS * 4);
  for (let i = 0; i < POINTS; i++) {
    b[i * 4] = (i | (Math.floor(r() * 0x20000) * POINTS)) >>> 0;
    for (let c = 1; c < 4; c++) b[i * 4 + c] = Math.floor(r() * 4294967296) >>> 0;
  }
  return b;
}
// Edges in the order the dimensions create them, so a prefix is exactly the n-cube.
function edgeData() {
  const r = rng(11), total = ALL_EDGES_TO << (ALL_EDGES_TO - 1);
  const b = new Uint32Array(total * 4), a = new Float32Array(total);
  let c = 0;
  for (let m = 0; m < ALL_EDGES_TO; m++) {
    const old = c;
    for (let i = 0; i < old; i++, c++) { b[c * 4] = b[i * 4] | 1 << m; a[c] = a[i]; }
    for (let v = 0; v < 1 << m; v++, c++) { b[c * 4] = v; a[c] = m; }
  }
  for (let i = 0; i < total; i++) {
    b[i * 4] = (b[i * 4] | Math.floor(r() * 0x100000) * 4096) >>> 0;
    for (let k = 1; k < 4; k++) b[i * 4 + k] = Math.floor(r() * 4294967296) >>> 0;
  }
  return { b, a };
}
function paneData(top = 6) {
  const b = [], p = [];
  for (let m = 1; m < top; m++) {
    const old = p.length / 2;
    for (let i = 0; i < old; i++) { b.push(b[i * 4] | 1 << m, 0, 0, 0); p.push(p[i * 2], p[i * 2 + 1]); }
    for (let i = 0; i < m; i++) for (let v = 0; v < 1 << m; v++) if (!(v >> i & 1)) { b.push(v, 0, 0, 0); p.push(i, m); }
  }
  return { b: new Uint32Array(b), p: new Float32Array(p) };
}
function faceData() {
  const f = new Float32Array(MAX * (MAX - 1) * 3); let c = 0;
  for (let j = 1; j < MAX; j++) for (let i = 0; i < j; i++) for (const s of [1, -1]) { f[c++] = i; f[c++] = j; f[c++] = s; }
  return f;
}

/* Strands. Each is a Petrie polygon: start at a corner and step along axis 1, 2, … n,
   then through all of them again. That is a closed walk of 2n real edges. */
class Strands {
  constructor() {
    const r = rng(23);
    this.sign = new Int8Array(LOOPS * MAX); const seen = new Set();
    for (let f = 0; f < LOOPS; f++) {
      // Long runs of equal signs give sweeping curves; many switches give tight ones.
      let s = 1; const every = 1.5 + 30 * Math.pow(r(), 1.6);
      for (let k = 0; k < MAX; k++) { this.sign[f * MAX + k] = s; if (r() < 1 / Math.min(every, 1.5 + k * 0.6)) s = -s; }
      // All 200 must differ within 13 axes, about where the strands become visible.
      const key = this.sign.subarray(f * MAX, f * MAX + 13).join(); if (seen.has(key)) { f--; continue; } seen.add(key);
    }
    this.pos = new Float32Array((LOOPS * (2 * MAX + 1) + 1) * 4);
    this.seq = new Float32Array(LOOPS * (2 * MAX + 1));
    this.count = 0; this.n = 0;
  }
  update(g, n) {
    const p = this.pos, S = this.sign; let c = 0;
    if (n !== this.n) { let q = 0; for (let f = 0; f < LOOPS; f++) for (let i = 0; i <= 2 * n; i++) this.seq[q++] = f + Math.min(i / (2 * n), 0.9999); this.n = n; this.newSeq = true; }
    for (let f = 0; f < LOOPS; f++) {
      let x = 0, y = 0, z = 0; const o = f * MAX;
      for (let k = 0; k < n; k++) { const s = S[o + k]; x += s * g[k * 4]; y += s * g[k * 4 + 1]; z += s * g[k * 4 + 2]; }
      for (let h = -2; h <= 2; h += 4) for (let k = 0; k < n; k++) {
        p[c++] = x; p[c++] = y; p[c++] = z; p[c++] = k;
        const s = h * S[o + k]; x += s * g[k * 4]; y += s * g[k * 4 + 1]; z += s * g[k * 4 + 2];
      }
      p[c++] = x; p[c++] = y; p[c++] = z; p[c++] = -1;
    }
    this.count = c / 4;
  }
}

/* ---------- renderer ---------- */

export class Scene {
  constructor(canvas) {
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', alpha: false });
    r.autoClear = false; r.toneMapping = THREE.NoToneMapping; r.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.camera = new THREE.PerspectiveCamera(FOV, 1, 0.02, 200); this.zoom = 1;
    this.d = 2; this.time = 0; this.phi = 0; this.psi = 2.5; this.tilt = 0; this.spin = 0; this.flat = 0; this.free = 0;
    this.opts = { symmetric: false, turnHidden: true, autoRotate: true, shell: true, edges: true, corners: true };
    this.show = { shell: 1, edges: 1, corners: 1 };
    this.user = new THREE.Quaternion(); this.vel = new THREE.Vector2(); this.dragging = false; this.idle = 1;
    this.columns = new Float32Array(4 * MAX); this.w = new Float64Array(MAX);
    this.box = { x: 0, y: 0, w: 1, h: 1 }; this.quality = 1;

    const u = this.u = {
      uG: { value: this.columns }, uN: { value: 2 }, uScale: { value: 1 }, uBeta: { value: 0 }, uEff: { value: 2 },
      uHotAxis: { value: -1 }, uHot: { value: 0 }, uRes: { value: new THREE.Vector2(1, 1) }, uCenter: { value: new THREE.Vector2(.5, .5) },
      uTime: { value: 0 }, uBehind: { value: null }, uNewHalf: { value: 1 }, uComp: { value: 0 }, uHaze: { value: 0 }, uHard: { value: 0 }, uBall: { value: 0 },
    };
    const mat = (vertexShader, fragmentShader, extra = {}, o = {}) => new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, vertexShader, fragmentShader, uniforms: { ...u, ...extra }, transparent: true, depthWrite: false, depthTest: true, side: THREE.DoubleSide,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation, ...o,
    });
    const v = x => ({ value: x });
    const inner = this.inner = new THREE.Scene(), outer = this.outer = new THREE.Scene();
    this.group = new THREE.Group(); this.group2 = new THREE.Group(); inner.add(this.group); outer.add(this.group2);
    const add = (geo, m, order, parent = this.group) => { const o = new THREE.Mesh(geo, m); o.frustumCulled = false; o.renderOrder = order; parent.add(o); return o; };

    const quad = new THREE.PlaneGeometry(2, 2);
    this.back = new THREE.Mesh(quad, mat(G.quadVert, G.backFrag, {}, { depthTest: false, blending: THREE.NoBlending })); this.back.frustumCulled = false; this.back.renderOrder = -10; inner.add(this.back);
    this.copy = new THREE.Mesh(quad, mat(G.quadVert, G.copyFrag, {}, { depthTest: false, blending: THREE.NoBlending })); this.copy.frustumCulled = false; this.copy.renderOrder = -10; outer.add(this.copy);

    const faces = faceData();
    // One centre serves both faces of a pair, so it advances every second instance.
    this.centres = new THREE.InstancedBufferAttribute(new Float32Array(MAX * (MAX - 1) / 2 * 3), 3, false, 2); this.centres.setUsage(THREE.DynamicDrawUsage);
    const shellGeo = strip(SQUARE); shellGeo.setAttribute('aFace', new THREE.InstancedBufferAttribute(faces, 3)); shellGeo.setAttribute('aCentre', this.centres);
    const glass = side => ({ uSide: v(side), uAmount: v(1), uLine: v(1), uBend: v(0), uFacet: v(1), uBase: v(.1), uPipe: v(.2), uRefl: v(1), uRound: v(.3) });
    this.far = add(shellGeo, mat(G.shellVert, G.shellFrag, glass(-1), { defines: { FAR: 1 } }), 1);
    this.near = add(shellGeo, mat(G.shellVert, G.shellFrag, glass(1), { depthTest: false }), 1, this.group2);

    const pd = paneData(), pg = strip(SQUARE);
    pg.setAttribute('aBits', new THREE.InstancedBufferAttribute(pd.b, 4)); pg.setAttribute('aPair', new THREE.InstancedBufferAttribute(pd.p, 2));
    this.panes = add(pg, mat(G.paneVert, G.paneFrag, { uAmount: v(1) }), 5);

    const ed = edgeData(), eg = strip(RIBBON);
    eg.setAttribute('aBits', new THREE.InstancedBufferAttribute(ed.b, 4)); eg.setAttribute('aAxis', new THREE.InstancedBufferAttribute(ed.a, 1));
    this.edges = add(eg, mat(G.edgeVert, G.ribbonFrag, { uRadius: v(.01), uMinPx: v(.6), uGlow: v(1), uSolid: v(1) }), 2);

    this.str = new Strands(); const sg = strip(RIBBON);
    this.strBuf = new THREE.InstancedInterleavedBuffer(this.str.pos, 4); this.strBuf.setUsage(THREE.DynamicDrawUsage);
    sg.setAttribute('aFrom', new THREE.InterleavedBufferAttribute(this.strBuf, 4, 0)); sg.setAttribute('aTo', new THREE.InterleavedBufferAttribute(this.strBuf, 4, 4));
    this.seqAttr = new THREE.InstancedBufferAttribute(this.str.seq, 1); sg.setAttribute('aSeq', this.seqAttr);
    this.strands = add(sg, mat(G.strandVert, G.ribbonFrag, { uRadius: v(.0035), uMinPx: v(.6), uGlow: v(1), uSolid: v(0) }), 3);

    const cg = new THREE.BufferGeometry();
    cg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(POINTS * 3), 3));
    cg.setAttribute('aBits', new THREE.BufferAttribute(cornerBits(), 4));
    this.points = new THREE.Points(cg, mat(G.pointVert, G.pointFrag, { uPx: v(1), uRadius: v(.03), uGlow: v(1), uSolid: v(1) }));
    this.points.frustumCulled = false; this.points.renderOrder = 4; this.group.add(this.points);

    const opt = { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
    this.rt = new THREE.WebGLRenderTarget(4, 4, { ...opt, samples: 4, depthBuffer: true, resolveDepthBuffer: false });
    u.uBehind.value = this.rt.texture;
    const self = this;
    class CubePass extends Pass {
      constructor() { super(); this.needsSwap = true; }
      render(rr, write) {
        rr.setRenderTarget(self.rt); rr.clear(); rr.render(self.inner, self.camera);
        rr.setRenderTarget(write); rr.clear(); rr.render(self.outer, self.camera);
      }
    }
    class FinalPass extends Pass {
      constructor() { super(); this.m = mat(G.quadVert, G.finalFrag, { tDiffuse: v(null), uExposure: v(1.18) }, { blending: THREE.NoBlending, depthTest: false }); this.q = new FullScreenQuad(this.m); }
      render(rr, write, read) { this.m.uniforms.tDiffuse.value = read.texture; rr.setRenderTarget(this.renderToScreen ? null : write); this.q.render(rr); }
    }
    this.composer = new EffectComposer(r, new THREE.WebGLRenderTarget(4, 4, { ...opt, samples: COARSE ? 0 : 4, depthBuffer: false }));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.27, 0.5, 0.55);
    this.final = new FinalPass();
    this.composer.addPass(new CubePass()); this.composer.addPass(this.bloom); this.composer.addPass(this.final);
  }

  /** box: the part of the canvas left free by the interface, in CSS pixels. */
  resize(w, h, box) {
    this.cssW = w; this.cssH = h; this.box = box;
    const own = window.devicePixelRatio || 1;
    // Fine meshes need pixels: oversample low-density screens, and cap the total for memory.
    const dpr = Math.min(own < 1.4 && !COARSE ? 1.4 : Math.min(own, 2), Math.sqrt((COARSE ? 1.5e6 : 3e6) / (w * h))) * this.quality;
    this.dpr = dpr;
    this.renderer.setPixelRatio(dpr); this.renderer.setSize(w, h, false);
    this.composer.setPixelRatio(dpr); this.composer.setSize(w, h);
    const W = Math.max(2, Math.floor(w * dpr)), H = Math.max(2, Math.floor(h * dpr));
    this.rt.setSize(W, H); this.u.uRes.value.set(W, H);
    const cx = box.x + box.w / 2, cy = box.y + box.h / 2;
    this.u.uCenter.value.set(cx / w, 1 - cy / h);
    this.camera.aspect = w / h; this.camera.setViewOffset(w, h, w / 2 - cx, h / 2 - cy, w, h);
    this.fit = h / Math.min(box.w, box.h); // the cube fills the free box, not the window
  }

  rotate(dx, dy) { // drag in CSS pixels; the shape turns with the finger, with no poles to get stuck on
    const s = 2.6 / Math.min(this.box.w, this.box.h);
    const len = Math.hypot(dx, dy); if (!len) return;
    this._q ??= new THREE.Quaternion(); this._a ??= new THREE.Vector3();
    this._q.setFromAxisAngle(this._a.set(dy / len, dx / len, 0), len * s); this.user.premultiply(this._q).normalize();
  }
  zoomBy(f) { this.home = 0; this.zoom = Math.min(6, Math.max(0.45, this.zoom * f)); }
  goHome() { this.home = 1; this.vel.set(0, 0); }

  update(dt) {
    const o = this.opts, d = this.d, u = this.u; dt = Math.min(dt, 0.1);
    if (!this.still) this.time += dt; const ease = k => 1 - Math.exp(-dt * k);
    this.flat = lerp(this.flat, o.symmetric ? 1 : 0, ease(2.6)); if (Math.abs(this.flat - (o.symmetric ? 1 : 0)) < 1e-4) this.flat = o.symmetric ? 1 : 0;
    for (const k in this.show) this.show[k] = lerp(this.show[k], o[k] ? 1 : 0, ease(7));

    // Turning through hidden directions. Each angle settles where it would not make sense.
    const turn = o.turnHidden ? 1 : 0, settle = (a, to, k) => { const g = Math.round((a - to) / (2 * Math.PI)) * 2 * Math.PI + to; return lerp(a, g, ease(k)); };
    const four = smooth(3.7, 4, d) * (1 - smooth(4.3, 5, d)) * (1 - this.flat);
    this.phi += dt * 0.55 * four * turn; if (four < 0.5) this.phi = settle(this.phi, 0, 4 * (1 - 2 * four));
    const many = smooth(5.6, 6.4, d);
    this.psi += dt * 0.16 * many * turn * (1 - this.flat); if (many < 0.5) this.psi = settle(this.psi, 2.5, 2.5);
    if (turn) this.tiltClock = (this.tiltClock || 0) + dt * many;
    this.tilt = 0.28 * (1 - Math.cos((this.tiltClock || 0) * 0.17)) * (1 - this.flat);

    const n = frame(d, { phi: this.phi, psi: this.psi, alpha: this.tilt, flat: this.flat }, this.columns);
    weights(d, this.w);
    const grow = this.w[n - 1], whole = n === Math.floor(d + 1e-9);
    const beta = perspective(d) * smooth(3, 3.2, d) * (1 - this.flat);
    // The n-cube's reach grows like the square root of n. Scale it to fit, always.
    const reach = Math.sqrt(d) * lerp(1, 0.96, smooth(4, 8, d)) * (1 + 0.42 * smooth(3, 4, d) * (1 - smooth(4.3, 6, d)) * (1 - this.flat));
    u.uN.value = n; u.uScale.value = 1 / reach; u.uBeta.value = beta; u.uTime.value = this.time;
    let eff = 0; for (let k = 0; k < n; k++) eff += this.w[k]; u.uEff.value = eff;
    u.uHotAxis.value = n - 1; u.uHot.value = whole || n < 3 ? 0 : Math.sin(Math.PI * Math.min(1, Math.pow(d - Math.floor(d), .8))) * lerp(1, .5, smooth(12, 40, d));

    // Pose: face-on for the square, three-quarter from the cube up, face-on again for the symmetric view.
    const free = smooth(2.02, 2.95, d) * (1 - this.flat);
    if (!this.dragging) {
      this.rotate(this.vel.x * dt, this.vel.y * dt); this.vel.multiplyScalar(Math.exp(-dt * 2.6));
      this.idle = Math.min(1, this.idle + dt * 0.5);
      if (o.autoRotate) this.spin += dt * 0.17 * this.idle * free;
    }
    // Full turns only cancel out once the pose is fully in play; before that, unwind.
    if (free > 0.9999) this.spin -= 2 * Math.PI * Math.round(this.spin / (2 * Math.PI));
    if (free < 0.9999 || (this.home && !o.autoRotate)) this.spin = lerp(this.spin, 0, ease(3));
    if (this.dragging) this.home = 0;
    if (this.home) { // ease back to the starting view instead of jumping
      this.user.slerp(this._i ??= new THREE.Quaternion(), ease(5)); this.zoom = lerp(this.zoom, 1, ease(5));
      if ((this.home -= dt * .5) <= 0) { this.user.identity(); this.zoom = 1; this.home = 0; }
    }
    const pose = this._p ??= new THREE.Quaternion(), e = this._e ??= new THREE.Euler();
    pose.setFromEuler(e.set(0.42 * free, (-0.62 + this.spin) * free, 0, 'XYZ'));
    this.group.quaternion.copy(this.user).multiply(pose); this.group2.quaternion.copy(this.group.quaternion);

    // The symmetric view flattens the lens, so the rosette reads as a flat figure.
    const fov = lerp(FOV, 5, this.flat), tan = Math.tan(FOV * Math.PI / 360) * DIST / this.zoom * this.fit * 0.86;
    this.camera.fov = fov; this.camera.position.z = Math.max(0.35, tan / Math.tan(fov * Math.PI / 360)); this.camera.near = Math.max(0.02, this.camera.position.z - 3); this.camera.far = this.camera.position.z + 5;
    this.camera.updateProjectionMatrix();

    this.style(d, n, grow, whole);
  }

  /** Line weights, brightness and which layers are on. None of this moves a vertex. */
  style(d, n, grow, whole) {
    const px = this.u.uRes.value.y / (2 * Math.tan(this.camera.fov * Math.PI / 360) * this.camera.position.z); // px per unit
    const S = this.show, solid = 1 - smooth(5, 7.5, d), half = whole ? 1 : lerp(lerp(.5, 1, grow), 1, solid);
    this.u.uNewHalf.value = half; this.u.uComp.value = 1 - solid; this.u.uHaze.value = 0.85 * (1 - solid) * (1 - this.flat);

    const shell = (d <= 4 ? 1 - smooth(3, 3.6, d) : smooth(5.8, 7, d));
    const shellAmt = lerp(shell, 1, this.flat) * S.shell;
    const nf = Math.max(1, n * (n - 1)), fine = smooth(12, 60, d);
    if (shellAmt > .003) { shellCentres(this.columns, n, this.centres.array); this.centres.clearUpdateRanges(); this.centres.addUpdateRange(0, nf * 1.5); this.centres.needsUpdate = true; }
    const rose = this.flat, keep = lerp(1, lerp(.15, .8, smooth(14, 30, d)), rose);
    for (const m of [this.far, this.near]) {
      m.geometry.instanceCount = nf; const U = m.material.uniforms;
      U.uAmount.value = shellAmt; U.uRefl.value = 1 - rose; U.uRound.value = lerp(.35, .62, smooth(3, 10, d)) * smooth(2.3, 3, d);
      U.uLine.value = Math.max(0.6, this.dpr * lerp(0.8, 0.55, fine));
      U.uFacet.value = (d < 4 ? 0 : m === this.near ? lerp(.42, .55, fine) : lerp(.13, .05, fine)) * keep;
      U.uBase.value = lerp(.09, .035, smooth(4, 8, d)); U.uPipe.value = lerp(.16, 0, smooth(5, 12, d));
    }
    this.near.material.uniforms.uBend.value = 0.016 * (1 - rose) * smooth(8, 15, d) * this.zoom / this.fit;
    this.far.visible = shellAmt > .003; this.near.visible = shellAmt > .003 && d > 2.0005;

    const pane = (1 - this.flat) * smooth(3, 3.5, d) * (1 - smooth(5.4, 6.9, d)) * S.shell;
    this.panes.visible = pane > .003; this.panes.material.uniforms.uAmount.value = pane * Math.min(1, 24 / (n * (n - 1) * 2 ** (n - 3))) * 1.1;
    const pn = Math.min(n, 6); this.panes.geometry.instanceCount = pn * (pn - 1) / 2 * 2 ** (pn - 2);

    // Edges: the average brightness of the drawing stays level while their number explodes.
    // Up to 5D rods and balls are solid objects; past that they become light.
    const hard = d <= 5 && S.edges > .98 && S.corners > .98;
    this.u.uHard.value = hard ? 1 : 0;
    for (const m of [this.edges.material, this.points.material]) { m.alphaToCoverage = hard; m.blending = hard ? THREE.NoBlending : THREE.CustomBlending; }
    const E = this.edges, eu = E.material.uniforms, en = Math.min(n, ALL_EDGES_TO), count = en * 2 ** (en - 1);
    const er = 0.0165 * Math.pow(d / 3, -1.25); eu.uRadius.value = er; eu.uSolid.value = solid; eu.uMinPx.value = 0.6 * Math.max(1, this.dpr * .8);
    // Overlap where it is densest: corners' shadows have spread 1 around the centre.
    const cover = count * 2 * Math.max(er * px, eu.uMinPx.value) * 2 * Math.sqrt(3 / n) * px * d / (2 * Math.PI * px * px * Math.sqrt(d));
    eu.uGlow.value = lerp(Math.min(1, 1.5 / Math.pow(cover + .001, .72)) * 1.0, 0.92, solid) * (1 - smooth(12, 14.5, d)) * lerp(1, .5, smooth(7.5, 11, d)) * S.edges;
    E.geometry.instanceCount = count; E.visible = eu.uGlow.value > .015;
    E.material.depthWrite = this.points.material.depthWrite = hard;

    const st = smooth(9, 13.5, d) * S.edges; this.strands.visible = st > .004;
    if (this.strands.visible) {
      this.str.update(this.columns, n); this.strands.geometry.instanceCount = this.str.count - 1;
      this.strBuf.clearUpdateRanges(); this.strBuf.addUpdateRange(0, this.str.count * 4); this.strBuf.needsUpdate = true; if (this.str.newSeq) { this.seqAttr.needsUpdate = true; this.str.newSeq = false; }
      const su = this.strands.material.uniforms; su.uGlow.value = st * lerp(0.24, 0.17, smooth(14, 100, d)); su.uRadius.value = 0.0032; su.uMinPx.value = 0.62 * Math.max(1, this.dpr * .8);
    }

    const P = this.points.material.uniforms, pc = Math.min(POINTS, 2 ** n);
    this.points.geometry.setDrawRange(0, pc);
    P.uRadius.value = lerp(0.036 * Math.pow(Math.max(d, 3) / 3, -1.3), 0.0052, smooth(9, 16, d)); P.uPx.value = 0.9 * Math.max(1, this.dpr * .8); P.uSolid.value = solid; this.u.uBall.value = P.uRadius.value * .86 * solid * S.corners;
    // Spread of the sampled corners, as a share of the reach, sets how tightly they pack.
    P.uGlow.value = lerp(lerp(1.6, 1.0, smooth(8, 14, d)) * lerp(1, 2.3, smooth(15, 45, d)) * lerp(1, .27, smooth(14, 80, d)), 1.05, solid) * S.corners;
    this.points.visible = S.corners > .01;
  }

  /** Changes only when the picture would, so a still page can stop drawing. */
  signature() { const q = this.group.quaternion; return [this.d, this.phi, this.psi, this.tilt, this.flat, q.x, q.y, q.z, q.w, this.zoom, this.show.shell, this.show.edges, this.show.corners, this.dpr, this.cssW, this.cssH, this.camera.view.offsetX, this.camera.view.offsetY].map(x => +x.toFixed(5)).join(); }

  render() { this.composer.render(); }
}
