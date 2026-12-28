// Renderer: G-buffer, cascaded sun shadows, lighting, volumes, particles, temporal
// anti-aliasing, bloom and tone mapping, on WebGL 2 through three.js.
import * as THREE from '../vendor/three.module.js';
import * as G from './glsl.js';
import * as G2 from './glsl2.js';
import * as C from './city.js';
import * as M from './models.js';
import { CAL, clamp } from './physics.js';

const { NE } = G;
const V2 = THREE.Vector2, V3 = THREE.Vector3, V4 = THREE.Vector4, M4 = THREE.Matrix4;
const flt = (w, h, f = THREE.RGBAFormat) => { const t = new THREE.DataTexture(new Float32Array(w * h * (f === THREE.RGBAFormat ? 4 : 1)), w, h, f, THREE.FloatType); t.needsUpdate = true; return t; };
const lin = t => { t.minFilter = t.magFilter = THREE.LinearFilter; return t; };
export const CAP = { chunks: 26000, deb: 30000, part: 14000, cars: 1500, men: 1500, manHi: 200, mound: 24000 };

function noise3D(n = 64) {
  // R: billowy base, G: finer cells, B: finest, A: smooth
  const d = new Uint8Array(n * n * n * 4), R = C.rng(9), cells = [4, 8, 16].map(c => { const a = new Float32Array(c * c * c * 3); for (let i = 0; i < a.length; i++) a[i] = R(); return [c, a]; });
  const lat = [4, 8].map(c => { const a = new Float32Array(c * c * c); for (let i = 0; i < a.length; i++) a[i] = R(); return [c, a]; });
  const wor = ([c, a], x, y, z) => { x *= c; y *= c; z *= c; const X = x | 0, Y = y | 0, Z = z | 0; let m = 9; for (let k = -1; k < 2; k++) for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) { const q = (((Z + k + c) % c) * c * c + ((Y + j + c) % c) * c + ((X + i + c) % c)) * 3, dx = X + i + a[q] - x, dy = Y + j + a[q + 1] - y, dz = Z + k + a[q + 2] - z, l = dx * dx + dy * dy + dz * dz; if (l < m) m = l; } return 1 - Math.min(Math.sqrt(m), 1); };
  const per = ([c, a], x, y, z) => { x *= c; y *= c; z *= c; const X = x | 0, Y = y | 0, Z = z | 0; let u = x - X, v = y - Y, w = z - Z; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); w = w * w * (3 - 2 * w); const g = (i, j, k) => a[((Z + k) % c) * c * c + ((Y + j) % c) * c + (X + i) % c]; const l = (p, q, t) => p + (q - p) * t; return l(l(l(g(0, 0, 0), g(1, 0, 0), u), l(g(0, 1, 0), g(1, 1, 0), u), v), l(l(g(0, 0, 1), g(1, 0, 1), u), l(g(0, 1, 1), g(1, 1, 1), u), v), w); };
  let o = 0; for (let k = 0; k < n; k++) for (let j = 0; j < n; j++) for (let i = 0; i < n; i++, o += 4) {
    const x = i / n, y = j / n, z = k / n, a = wor(cells[0], x, y, z), b = wor(cells[1], x, y, z), c = wor(cells[2], x, y, z), p = per(lat[0], x, y, z) * .65 + per(lat[1], x, y, z) * .35;
    d[o] = clamp((a * .55 + b * .3 + p * .25) * 1.05, 0, 1) * 255; d[o + 1] = (b * .6 + c * .4) * 255; d[o + 2] = c * 255; d[o + 3] = clamp((p - .5) * 1.7 + .5, 0, 1) * 255;
  }
  const t = new THREE.Data3DTexture(d, n, n, n); t.format = THREE.RGBAFormat; t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.unpackAlignment = 1; t.needsUpdate = true; return t;
}

export class Renderer {
  constructor(canvas, city) {
    this.city = city;
    const r = this.r = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance', stencil: false, depth: false });
    r.autoClear = false; r.info.autoReset = false; r.outputColorSpace = THREE.LinearSRGBColorSpace; r.toneMapping = THREE.NoToneMapping; r.setPixelRatio(1);
    const gl = this.gl = r.getContext();
    if (!gl.getExtension('EXT_color_buffer_float')) throw new Error('no-float-targets');
    gl.getExtension('OES_texture_float_linear');
    const di = gl.getExtension('WEBGL_debug_renderer_info'); this.gpu = di ? gl.getParameter(di.UNMASKED_RENDERER_WEBGL) : '';
    this.cam = new THREE.PerspectiveCamera(55, 1, .1, 90000); this.scale = 1; this.volScale = .5; this.steps = 56; this.hi = true; this.frameNo = 0;
    const u = this.u = {}; const U = (k, v) => u[k] = { value: v };
    U('uT', 0); U('uNight', 0); U('uFr', 0); U('uCam', new V3()); U('cameraPosition', new V3());
    U('evA', Array.from({ length: NE }, () => new V4(0, -1e5, 0, 1e9))); U('evB', Array.from({ length: NE }, () => new V4())); U('evC', Array.from({ length: NE }, () => new V4()));
    this.evTex = lin(flt(256, NE)); U('evL', this.evTex);
    this.hmTex = lin(new THREE.DataTexture(city.hm, C.HM, C.HM, THREE.RedFormat, THREE.FloatType)); this.hmTex.needsUpdate = true; U('uHM', this.hmTex);
    this.hoTex = lin(new THREE.DataArrayTexture(new Float32Array(1024 * 1024 * NE), 1024, 1024, NE)); this.hoTex.format = THREE.RedFormat; this.hoTex.type = THREE.FloatType; this.hoTex.needsUpdate = true; U('uHO', this.hoTex);
    U('uSunD', new V3(0, 1, 0)); U('uSunC', new V3()); U('uSunI', 20); U('uTurb', 1); U('uHaze', 1 / 26000);
    U('uFl', new V4()); U('uFlC', new V3()); U('uFlR', 1); U('uSmoke', 0); U('uCS', new V4()); U('uHi', 1); U('uExpo', 1);
    U('uPL', Array.from({ length: 12 }, () => new V4())); U('uPC', Array.from({ length: 12 }, () => new V3())); U('uNP', 0);
    U('uIVP', new M4()); U('uVP', new M4()); U('uPVP', new M4()); U('uIP', new M4()); U('uV', new M4()); U('uWind', new V2(2.2, .8));
    this.noise = noise3D(); U('uN', this.noise);
    // clouds
    this.CN = [128, 208]; const ct = () => lin(flt(...this.CN)); this.clouds = [0, 1].map(() => ({ A0: ct(), A1: ct(), B1: ct() }));
    ['v', 'w'].forEach((k, i) => { U(k + 'A0', this.clouds[i].A0); U(k + 'A1', this.clouds[i].A1); U(k + 'B1', this.clouds[i].B1); });
    for (const k of ['vP', 'vQ', 'vR', 'vS', 'vU']) U(k, [new V4(0, 0, 1, 1), new V4(0, 0, 1, 1)]);
    U('uSteps', 56); U('vW', new V4()); U('uLitC', new V2()); U('uDs', new V4(1, 1, 1, 1)); U('uLit', new Array(NE).fill(1)); U('uWl', new V4()); U('uWp', new V3());
    // building state
    const rows = Math.ceil(city.nb / 512); this.dA = flt(512, rows); this.dB = flt(512, rows); this.dC = flt(512, rows); U('dA', this.dA); U('dB', this.dB); U('dC', this.dC);
    const bk = new Uint8Array(256 * 256 * 4); for (let j = -128; j < 128; j++) for (let i = -128; i < 128; i++) { const x = (i + .5) * C.PX, z = (j + .5) * C.PZ, o = ((j + 128) * 256 + i + 128) * 4; bk[o] = Math.hypot(x, z) > C.CITY_R ? 4 : C.blockUse(i, j); }
    const bt = new THREE.DataTexture(bk, 256, 256, THREE.RGBAFormat); bt.needsUpdate = true; U('uBlk', bt);
    this.resetBuildings();
    this.scene = new THREE.Scene(); this.scene.matrixWorldAutoUpdate = false; this.fx = new THREE.Scene(); this.fx.matrixWorldAutoUpdate = false;
    this.buildStatic(); this.buildDynamic(); this.buildPasses(); this.buildShadows();
  }
  mat(vs, fs, o = {}) { const m = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: vs, fragmentShader: fs, uniforms: { ...this.u, ...o.u }, side: o.side ?? THREE.FrontSide, depthTest: o.depthTest ?? true, depthWrite: o.depthWrite ?? true }); m.uniforms = Object.assign({}, this.u, o.u); if (o.blend) { m.transparent = true; m.blending = THREE.CustomBlending; m.blendSrc = THREE.OneFactor; m.blendDst = THREE.OneMinusSrcAlphaFactor; } return m; }
  add(geo, mat, dep, cull) { const m = new THREE.Mesh(geo, mat); m.frustumCulled = !!cull; m.matrixAutoUpdate = false; m.userData = { mat, dep }; this.scene.add(m); return m; }
  resetBuildings() {
    const { dA, dB, dC } = this, A = dA.image.data, B = dB.image.data, D = dC.image.data;
    for (const b of this.city.b) { const o = b.id * 4; A[o] = 1e9; A[o + 1] = 1e9; A[o + 2] = 1; A[o + 3] = 0; B[o] = b.h + (b.roof || 0); B[o + 1] = 0; B[o + 2] = 3; B[o + 3] = Math.max(b.seed, .001); D[o] = D[o + 1] = D[o + 2] = D[o + 3] = 0; }
    dA.needsUpdate = dB.needsUpdate = dC.needsUpdate = true;
  }
  buildStatic() {
    const { city } = this, box = new THREE.BoxGeometry(1, 1, 1), roof = M.roofGeo();
    this.mB = this.mat(G.buildVS(), G.buildFS); this.mBd = this.mat(G.buildVS(), G.depthFS); this.mR = this.mat(G.roofVS, G.roofFS, { side: THREE.DoubleSide }); this.mRd = this.mat(G.roofVS, G.depthFS, { side: THREE.DoubleSide });
    // sorted into tiles so three.js can skip the ones out of view
    const T = 1200, tiles = new Map(), key = b => Math.floor(b.x / T) * 1000 + Math.floor(b.z / T);
    for (const b of city.b) { const k = key(b); let t = tiles.get(k); if (!t) tiles.set(k, t = { p: [], r: [], h: 0, x: (Math.floor(b.x / T) + .5) * T, z: (Math.floor(b.z / T) + .5) * T }); for (let i = b.p0; i < b.p0 + b.np; i++) t.p.push(city.p[i]); if (b.roof) t.r.push(b); t.h = Math.max(t.h, b.h + 70); }
    const mk = (src, n, fill) => { const g = new THREE.InstancedBufferGeometry(); g.index = src.index; g.setAttribute('position', src.attributes.position); g.setAttribute('normal', src.attributes.normal); const a = new Float32Array(n * 4), c = new Float32Array(n * 4); fill(a, c); g.setAttribute('iA', new THREE.InstancedBufferAttribute(a, 4)); g.setAttribute('iB', new THREE.InstancedBufferAttribute(c, 4)); g.instanceCount = n; return g; };
    for (const t of tiles.values()) {
      const S = new THREE.Sphere(new V3(t.x, t.h / 2, t.z), Math.hypot(T * .75, T * .75, t.h / 2));
      const g = mk(box, t.p.length, (a, c) => t.p.forEach((p, i) => { a.set([p.x, p.y, p.z, p.b], i * 4); c.set([p.sx, p.sy, p.sz, p.style], i * 4); })); g.boundingSphere = S; this.add(g, this.mB, this.mBd, true);
      if (t.r.length) { const g = mk(roof, t.r.length, (a, c) => t.r.forEach((b, i) => { a.set([b.x, b.h, b.z, b.id], i * 4); c.set([b.w, b.roof, b.d, 4], i * 4); })); g.boundingSphere = S; this.add(g, this.mR, this.mRd, true); }
    }
    // ground: one quad per ring keeps the interpolated world position exact near the camera
    const gp = []; const gi = []; const E = [-60000, -9000, -2500, -600, 0, 600, 2500, 9000, 60000]; for (const z of E) for (const x of E) gp.push(x, 0, z); const n = E.length; for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) { const a = j * n + i; gi.push(a, a + n, a + 1, a + 1, a + n, a + n + 1); }
    const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.Float32BufferAttribute(gp, 3)); gg.setIndex(gi);
    const gf = G.GROUND_FS(C); this.add(gg, this.mat(G.GROUND_VS, gf, { u: { uCrater: { value: 0 } } }), null);
    const cp = [], ci = [], nr = 40, na = 72; for (let i = 0; i <= nr; i++) for (let j = 0; j <= na; j++) cp.push(2 * i / nr, j / na * 6.2831853, 0); for (let i = 0; i < nr; i++) for (let j = 0; j < na; j++) { const a = i * (na + 1) + j; ci.push(a, a + 1, a + na + 1, a + 1, a + na + 2, a + na + 1); }
    const cg = new THREE.BufferGeometry(); cg.setAttribute('position', new THREE.Float32BufferAttribute(cp, 3)); cg.setIndex(ci);
    this.craters = Array.from({ length: NE }, () => { const uu = { uCrater: { value: 1 }, uCr: { value: new V4() }, uCd: { value: new V2() } }; const m = this.add(cg, this.mat(G.CRATER_VS, gf, { u: uu, side: THREE.DoubleSide }), null); m.visible = false; return { m, uu }; });
    this.add(M.hillGeo(), this.mat(G.HILL_VS, G.HILL_FS, { side: THREE.DoubleSide }), null);
    // trees and lamps
    const inst = (g, arr) => { const a = new Float32Array(arr.length * 4); arr.forEach((v, i) => a.set(v, i * 4)); g.setAttribute('iP', new THREE.InstancedBufferAttribute(a, 4)); g.instanceCount = arr.length; return g; };
    const near = city.trees.filter(t => Math.hypot(t[0], t[1]) < 1000), far = city.trees.filter(t => Math.hypot(t[0], t[1]) >= 1000), P = t => [t[0], 0, t[1], t[2] + t[3] * .0001];
    const tm = this.mat(G2.TREE_VS, G2.TREE_FS(false), { side: THREE.DoubleSide }), td = this.mat(G2.TREE_VS, G2.TREE_FS(true), { side: THREE.DoubleSide });
    this.add(inst(M.treeGeo(true), near.map(P)), tm, td); this.add(inst(M.treeGeo(false), far.map(P)), tm, null);
    this.add(inst(M.lampGeo(), city.lamps.map(l => [l[0], 0, l[1], l[2]])), this.mat(G2.LAMP_VS, G2.LAMP_FS, { side: THREE.DoubleSide }), this.mat(G2.LAMP_VS, G.plainDepthFS, { side: THREE.DoubleSide }));
    // bridges
    const br = []; for (let j = -30; j <= 30; j += 5) { const z = j * C.PZ, x = C.riverX(z); if (Math.abs(z) > 2600) continue; for (const s of [-1, 1]) for (let k = -3; k <= 3; k++) br.push([x + k * 55, z + s * (C.ST / 2 + .8), 55, 1.3, .5]); }
    const bg = mk(box, br.length, (a, c) => br.forEach((q, i) => { a.set([q[0], 0, q[1], 0], i * 4); c.set([q[2], q[3], q[4], 5], i * 4); }));
    const bv = G.HEAD + 'in vec3 position,normal; in vec4 iA,iB; uniform mat4 viewMatrix,projectionMatrix; out vec3 vN,vW; out float vH; void main(){ vN=normal; vH=0.; vW=iA.xyz+vec3(position.x*iB.x,(position.y+.5)*iB.y,position.z*iB.z); gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.); }';
    this.add(bg, this.mat(bv, G2.LAMP_FS.replace('vec3(.12,.13,.13)', 'vec3(.38,.37,.35)')), null);
  }
  dyn(geo, names, cap) { const o = {}; for (const [k, n] of Object.entries(names)) { const a = new THREE.InstancedBufferAttribute(new Float32Array(cap * n), n); a.setUsage(THREE.DynamicDrawUsage); geo.setAttribute(k, a); o[k] = a; } geo.instanceCount = 0; return o; }
  buildDynamic() {
    const D = { side: THREE.DoubleSide };
    { const s = new THREE.BoxGeometry(1, 1, 1), g = new THREE.InstancedBufferGeometry(); g.index = s.index; g.setAttribute('position', s.attributes.position); g.setAttribute('normal', s.attributes.normal); this.ch = this.dyn(g, { cP: 4, cQ: 4, cR: 4, cS: 4, cG: 4 }, CAP.chunks); this.ch.m = this.add(g, this.mat(G.CHUNK_VS, G.CHUNK_FS, D), this.mat(G.CHUNK_VS, G.plainDepthFS, D)); }
    { const s = new THREE.BoxGeometry(1, 1, 1), g = new THREE.InstancedBufferGeometry(); g.index = s.index; const P = s.attributes.position.clone(), R = C.rng(3), J = {}; for (let i = 0; i < P.count; i++) { const k = [P.getX(i), P.getY(i), P.getZ(i)].join(); J[k] = J[k] || [R() * .3, R() * .3, R() * .3]; P.setXYZ(i, P.getX(i) * (1 - J[k][0]), P.getY(i) * (1 - J[k][1] * .5), P.getZ(i) * (1 - J[k][2])); } g.setAttribute('position', P); g.setAttribute('normal', s.attributes.normal); this.db = this.dyn(g, { iA: 4, iB: 4, iC: 4 }, CAP.deb); this.db.m = this.add(g, this.mat(G2.DEB_VS, G2.DEB_FS, D), null); }
    const cm = this.mat(G2.CAR_VS, G2.CAR_FS, D), cd = this.mat(G2.CAR_VS, G.plainDepthFS, D);
    this.cars = M.CARS.map(c => [1, 0].map(h => { const g = M.carGeo(c, h), o = this.dyn(g, { iP: 4, iQ: 4, iC: 4, iD: 4 }, CAP.cars); o.m = this.add(g, cm, cd); return o; }));
    this.bones = flt(22, CAP.manHi); this.u.uBones = { value: this.bones };
    const mm = this.mat(G2.MAN_VS, G2.MAN_FS, D), md = this.mat(G2.MAN_VS, G.plainDepthFS, D);
    this.men = [M.manGeo(false, 10), M.manGeo(true, 5)].map((g, i) => { const o = this.dyn(g, { iP: 4, iQ: 4, iC: 4, iD: 4 }, i ? CAP.men : CAP.manHi); o.m = this.add(g, mm, md); return o; });
    { const g = M.moundGeo(); this.mo = this.dyn(g, { iA: 4, iB: 4 }, CAP.mound); this.mo.m = this.add(g, this.mat(G2.RUB_VS, G2.RUB_FS, D), null); }
    { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-.5, -.5, 0, .5, -.5, 0, .5, .5, 0, -.5, .5, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); this.pt = this.dyn(g, { pA: 4, pB: 4, pC: 4, pD: 4 }, CAP.part); g.instanceCount = CAP.part;
      this.pu = { tD: { value: null }, uRes: { value: new V2() }, uNear: { value: .1 }, uFar: { value: 1e5 } }; const m = new THREE.Mesh(g, this.mat(G2.PART_VS, G2.PART_FS, { blend: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, u: this.pu })); m.frustumCulled = false; m.matrixAutoUpdate = false; this.pt.m = m; this.fx.add(m); }
    this.db.m.geometry.instanceCount = CAP.deb;
    { // the bomb on its way down, 1 m long before scaling, nose at +y
      const g = new THREE.LatheGeometry([[0, .5], [.1, .47], [.19, .36], [.23, .15], [.23, -.1], [.17, -.32], [.09, -.42], [0, -.43]].map(p => new V2(...p)).reverse(), 20), p = Array.from(g.attributes.position.array), n = Array.from(g.attributes.normal.array), ix = Array.from(g.index.array); for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2 + .78, c = Math.cos(a), s = Math.sin(a), o = p.length / 3; for (const [r, y] of [[.05, -.28], [.25, -.4], [.25, -.52], [.05, -.52]]) { p.push(c * r, y, s * r); n.push(-s, 0, c); } ix.push(o, o + 1, o + 2, o, o + 2, o + 3); }
      const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); q.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); q.setIndex(ix); const uu = this.bu = { uBp: { value: new V3() }, uBs: { value: new V3(1, 1, 1) }, uBq: { value: new V4(0, 0, 0, 1) } };
      const vs = G.HEAD + 'in vec3 position,normal; uniform vec3 uBp,uBs; uniform vec4 uBq; uniform mat4 viewMatrix,projectionMatrix; out vec3 vN,vW; out float vH; vec3 qr(vec3 v){ return v+2.*cross(uBq.xyz,cross(uBq.xyz,v)+uBq.w*v); } void main(){ vH=0.; vN=normalize(qr(normal/uBs)); vW=uBp+qr(position*uBs); gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.); }';
      this.bomb = this.add(q, this.mat(vs, G2.LAMP_FS.replace('vec3(.12,.13,.13)', 'vec3(.1,.115,.07)'), { ...D, u: uu }), null); this.bomb.visible = false; }
  }
  buildPasses() {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    this.quad = new THREE.Mesh(g); this.quad.frustumCulled = false; this.qs = new THREE.Scene(); this.qs.add(this.quad); this.qc = new THREE.Camera();
    const P = (fs, u) => { const m = this.mat(G.FS_VS, fs, { u, depthTest: false, depthWrite: false }); return m; }, T = () => ({ value: null }), W = () => ({ value: new V2() });
    this.pSky = P(G.SKY_FS, {}); this.pAO = P(G.AO_FS, { tD: T(), t1: T(), uPx: W(), uPS: { value: 1 } });
    this.pL = P(G.LIGHT_FS, { t0: T(), t1: T(), t2: T(), tD: T(), tAO: T(), uS0: T(), uS1: T(), uS2: T(), uSM: { value: [new M4(), new M4(), new M4()] }, uSR: { value: new V4() } });
    this.pV = P(G2.VOL_FS, { tD: T() }); this.pVU = P(G2.VOLUP_FS, { tV: T(), tC: T(), tD: T(), tE: T(), uPx: W() });
    this.pT = P(G2.TAA_FS, { tC: T(), tH: T(), tD: T(), tE: T(), uPx: W(), uJ: W(), uReset: { value: 1 } }); this.pD = P(G2.DOWN_FS, { tC: T(), uPx: W(), uK: { value: 26 }, tE: T() }); this.pE = P(G2.EXP_FS, { tC: T(), tP: T(), uDt: { value: .016 }, uBias: { value: 1 }, uReset: { value: 1 } }); this.pU = P(G2.UP_FS, { tC: T(), tB: T(), uPx: W() });
    this.pF = P(G2.FINAL_FS, { tC: T(), tB: T(), tD: T(), uEx: { value: 1 }, tE: T(), uGl: { value: 1 }, uAsp: { value: 1 }, uAb: { value: 0 }, uSh: { value: [0, 1, 2].map(() => new V4()) }, uSg: { value: [0, 1, 2].map(() => new V2()) } });
    const hf = (w, h) => new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false }); this.hf = hf; const xt = () => new THREE.WebGLRenderTarget(1, 1, { type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false }); this.e0 = xt(); this.e1 = xt(); this.exReset = true;
    this.skyT = hf(256, 128); this.skyT.texture.wrapS = THREE.RepeatWrapping; this.u.uSky = { value: this.skyT.texture }; for (const m of this.allMats()) m.uniforms.uSky = this.u.uSky;
  }
  allMats() { const s = new Set(); this.scene.traverse(o => { if (o.material) { s.add(o.userData.mat); if (o.userData.dep) s.add(o.userData.dep); } }); s.add(this.pt.m.material); for (const k of ['pSky', 'pAO', 'pL', 'pV', 'pVU', 'pT', 'pD', 'pE', 'pU', 'pF']) s.add(this[k]); return s; }
  buildShadows() {
    this.sm = [0, 1, 2].map(() => { const t = new THREE.WebGLRenderTarget(2048, 2048, { depthBuffer: true }); const d = t.depthTexture = new THREE.DepthTexture(2048, 2048, THREE.UnsignedIntType); d.compareFunction = THREE.LessEqualCompare; d.minFilter = d.magFilter = THREE.LinearFilter; return { t, cam: new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1) }; });
  }
  setSize(w, h) {
    this.W = w; this.H = h; const W = this.w = Math.max(64, Math.round(w * this.scale)), H = this.h = Math.max(64, Math.round(h * this.scale));
    for (const k of ['gb', 'ao', 'la', 'lb', 'vol', 'h0', 'h1']) this[k]?.dispose(); this.bl?.forEach(b => { b.d.dispose(); b.u.dispose(); });
    this.gb = new THREE.WebGLRenderTarget(W, H, { count: 3, type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); this.gb.depthTexture = new THREE.DepthTexture(W, H, THREE.FloatType);
    const hf = this.hf; this.ao = hf(W >> 1, H >> 1); this.la = hf(W, H); this.lb = hf(W, H); this.h0 = hf(W, H); this.h1 = hf(W, H); this.vol = hf(Math.round(W * this.volScale), Math.round(H * this.volScale));
    this.bl = []; let a = W >> 1, b = H >> 1; for (let i = 0; i < 7 && Math.min(a, b) > 4; i++) { this.bl.push({ d: hf(a, b), u: hf(a, b), w: a, h: b }); a >>= 1; b >>= 1; }
    this.r.setSize(w, h, false); this.cam.aspect = w / h; this.reset = true;
  }
  pass(mat, target) { this.quad.material = mat; this.r.setRenderTarget(target); this.r.render(this.qs, this.qc); }

  // Sun position in degrees and hour label come from the UI. Night uses the moon.
  setSun(elev, azim, night) {
    const e = elev * Math.PI / 180, a = azim * Math.PI / 180, D = this.u.uSunD.value.set(Math.cos(e) * Math.cos(a), Math.sin(e), Math.cos(e) * Math.sin(a)); this.night = night;
    const am = 1 / (Math.max(Math.sin(e), 0) + .50572 * Math.pow(Math.max(elev, -5.9) + 6.07995, -1.6364)); const I = night ? .055 : 20; const c = [.052, .115, .245].map((k, i) => Math.exp(-k * Math.min(am, 38) * .92 - .055 * Math.min(am, 20))); this.u.uSunC.value.set(c[0] * I, c[1] * I, c[2] * I * 1.02); if (night) this.u.uSunC.value.set(.03, .037, .052);
    this.u.uSunI.value = night ? .035 : 20; this.u.uNight.value = night ? 1 : 1 - clamp((elev - 2) / 9, 0, 1); this.u.uHaze.value = night ? 1 / 30000 : 1 / 26000; this.pass(this.pSky, this.skyT);
    // average brightness of the scene, for the exposure
    const s = Math.max(Math.sin(e), .05); this.sceneL = night ? .013 : ((c[0] + c[1] + c[2]) / 3 * 20 * s + 5.5 * Math.pow(s, .45)) * .22 / Math.PI; this.reset = true;
  }
  setEvent(i, b, t0) {
    const D = this.evTex.image.data, a = Math.log(b.rMin), l = Math.log(b.rMax) - a;
    for (let k = 0; k < 256; k++) { const r = Math.exp(a + l * k / 255), o = (i * 256 + k) * 4; D[o] = b.peak(r) / 1e3; D[o + 1] = b.arrival(r); D[o + 2] = b.duration(r); D[o + 3] = b.heat(r) / CAL; }
    this.evTex.needsUpdate = true; this.u.evA.value[i].set(b.x, b.y, b.z, t0); this.u.evB.value[i].set(a, 1 / l, b.nuclear ? 1 : 0, 1); this.u.evC.value[i].set(b.fbMax, 0, b.craterR, b.craterD);
    const c = this.craters[i]; c.m.visible = b.craterR > .05; c.uu.uCr.value.set(b.x, b.z, b.craterR, b.craterD); c.uu.uCd.value.set(t0, 1);
    const H = this.city.hm, O = this.hoTex.image.data, q = i * 1048576; for (let z = 0; z < 1024; z++) for (let x = 0; x < 1024; x++) { const o = z * 2 * C.HM + x * 2; O[q + z * 1024 + x] = Math.max(H[o], H[o + 1], H[o + C.HM], H[o + C.HM + 1]); } this.hoTex.needsUpdate = true;
  }
  clearEvent(i) { this.u.evB.value[i].set(0, 0, 0, 0); this.u.evA.value[i].w = 1e9; this.craters[i].m.visible = false; }

  shadows() {
    const { u, cam, r } = this, D = u.uSunD.value, h = Math.max(cam.position.y, 2), f = new V3(); cam.getWorldDirection(f);
    const R = [clamp(h * .7, 42, 420), clamp(h * 3, 260, 1500), 3300]; const up = Math.abs(D.y) > .98 ? new V3(1, 0, 0) : new V3(0, 1, 0);
    const swap = []; this.scene.traverse(o => { if (!o.material) return; swap.push(o); o.userData.vis = o.visible; if (o.userData.dep) o.material = o.userData.dep; else o.visible = false; });
    for (let i = 0; i < 3; i++) {
      const s = this.sm[i]; if (s.drawn && !this.reset && (i === 2 && this.frameNo % 6 || i === 1 && this.frameNo % 2)) continue; s.drawn = true;
      const c = s.cam, q = R[i], ctr = new V3().copy(cam.position).addScaledVector(f, q * .72); ctr.y = Math.min(ctr.y, i ? 60 : Math.max(8, cam.position.y * .3)); if (i === 2) ctr.set(clamp(cam.position.x, -800, 800), 0, clamp(cam.position.z, -800, 800));
      c.left = c.bottom = -q; c.right = c.top = q; c.near = 1; c.far = q * 2 + 2400; c.up.copy(up); c.position.copy(ctr).addScaledVector(D, q + 1200); c.lookAt(ctr); c.updateMatrixWorld();
      const tx = 2 * q / 2048, X = new V3().setFromMatrixColumn(c.matrixWorld, 0), Y = new V3().setFromMatrixColumn(c.matrixWorld, 1), dx = c.position.dot(X), dy = c.position.dot(Y); c.position.addScaledVector(X, Math.round(dx / tx) * tx - dx).addScaledVector(Y, Math.round(dy / tx) * tx - dy); c.updateMatrixWorld(); c.updateProjectionMatrix();
      r.setRenderTarget(s.t); r.clear(true, true, false); r.render(this.scene, c); this.pL.uniforms.uSM.value[i].multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse); this.pL.uniforms.uSR.value.setComponent(i, tx); this.pL.uniforms['uS' + i].value = s.t.depthTexture;
    }
    for (const o of swap) { o.material = o.userData.mat; o.visible = o.userData.vis; }
  }

  frame(dt, shock, ex = 1) {
    const { r, u, cam, w, h } = this; this.frameNo++; u.uFr.value = this.frameNo % 1024; const J = [[.5, .333], [.25, .667], [.75, .111], [.125, .444], [.625, .778], [.375, .222], [.875, .556], [.0625, .889]][this.frameNo & 7];
    cam.near = clamp(cam.position.y * .012, .08, 6); cam.updateMatrixWorld(); cam.updateProjectionMatrix(); const P0 = cam.projectionMatrix.clone();
    u.uCam.value.copy(cam.position); u.cameraPosition.value.copy(cam.position); u.uV.value.copy(cam.matrixWorldInverse); const VP = new M4().multiplyMatrices(P0, cam.matrixWorldInverse);
    this.shadows();
    cam.projectionMatrix.elements[8] += (J[0] - .5) * 2 / w; cam.projectionMatrix.elements[9] += (J[1] - .5) * 2 / h; cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
    r.setRenderTarget(this.gb); r.setClearColor(0, 0); r.clear(true, true, false); r.render(this.scene, cam);
    u.uIP.value.copy(cam.projectionMatrixInverse); u.uIVP.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).invert(); u.uVP.value.copy(VP);
    const D = this.gb.depthTexture, T = this.gb.textures; let m = this.pAO.uniforms; m.tD.value = D; m.t1.value = T[1]; m.uPx.value.set(1 / w, 1 / h); m.uPS.value = .5 / Math.tan(cam.fov * Math.PI / 360) / cam.aspect; this.pass(this.pAO, this.ao);
    m = this.pL.uniforms; m.t0.value = T[0]; m.t1.value = T[1]; m.t2.value = T[2]; m.tD.value = D; m.tAO.value = this.ao.texture; u.uHi.value = this.hi ? 1 : 0; this.pass(this.pL, this.la);
    u.uSteps.value = this.steps; this.pV.uniforms.tD.value = D; this.pass(this.pV, this.vol);
    m = this.pVU.uniforms; m.tE.value = this.e0.texture; m.tV.value = this.vol.texture; m.tC.value = this.la.texture; m.tD.value = D; m.uPx.value.set(1 / this.vol.width, 1 / this.vol.height); this.pass(this.pVU, this.lb);
    this.pu.tD.value = D; this.pu.uRes.value.set(w, h); this.pu.uNear.value = cam.near; this.pu.uFar.value = cam.far; r.setRenderTarget(this.lb); r.render(this.fx, cam);
    m = this.pT.uniforms; m.tE.value = this.e0.texture; m.tC.value = this.lb.texture; m.tH.value = this.h0.texture; m.tD.value = D; m.uPx.value.set(1 / w, 1 / h); m.uReset.value = this.reset ? 1 : 0; this.pass(this.pT, this.h1); this.reset = false; u.uPVP.value.copy(VP); [this.h0, this.h1] = [this.h1, this.h0];
    let src = this.h0.texture, sw = w, sh = h; const n = this.bl.length; for (let i = 0; i < n; i++) { m = this.pD.uniforms; m.tC.value = src; m.uPx.value.set(1 / sw, 1 / sh); m.tE.value = this.e0.texture; this.pass(this.pD, this.bl[i].d); src = this.bl[i].d.texture; sw = this.bl[i].w; sh = this.bl[i].h; }
    m = this.pE.uniforms; m.tC.value = this.bl[Math.min(n - 1, 5)].d.texture; m.tP.value = this.e0.texture; m.uDt.value = dt; m.uBias.value = this.night ? .62 : 1; m.uReset.value = this.exReset ? 1 : 0; this.exReset = false; this.pass(this.pE, this.e1); [this.e0, this.e1] = [this.e1, this.e0];
    for (let i = n - 2; i >= 0; i--) { m = this.pU.uniforms; m.tC.value = i === n - 2 ? this.bl[n - 1].d.texture : this.bl[i + 1].u.texture; m.tB.value = this.bl[i].d.texture; m.uPx.value.set(1 / this.bl[i + 1].w, 1 / this.bl[i + 1].h); this.pass(this.pU, this.bl[i].u); }
    m = this.pF.uniforms; m.tC.value = this.h0.texture; m.tB.value = this.bl[0].u.texture; m.tD.value = D; m.tE.value = this.e0.texture; m.uEx.value = ex; m.uAsp.value = cam.aspect; for (let i = 0; i < 3; i++) { const s = shock?.[i]; m.uSh.value[i].set(s?.x ?? 0, s?.y ?? 0, s?.z ?? 0, s?.R ?? 0); m.uSg.value[i].set(s?.k ?? 0, s?.d ?? 0); } this.pass(this.pF, null);
    cam.projectionMatrix.copy(P0); cam.projectionMatrixInverse.copy(P0).invert();
  }
}
