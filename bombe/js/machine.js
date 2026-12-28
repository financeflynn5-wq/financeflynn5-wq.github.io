// The Bombe itself, laid out from photographs of the Bletchley rebuild and the 1944 US 6812 report.
// Metres. Origin on the floor under the middle of the cabinet, front face towards +z.
import * as THREE from 'three';
import { AZ, L, WHEELS } from './enigma.js';
import * as T from './tex.js';
import { M4, box, rbox, cyl, cylZ, cylX, lathe, tube, extrude, gearShape, ratchetShape, screwGeo, merge, clean, Builder, place, metricUV } from './kit.js';

export const W = 2.16, H0 = .15, H1 = 1.98, ZF = .36, ZR = -.36;
export const PITCH = .130, X0 = -.905, XIND = .672;
export const BANKY = [1.605, 1.1435, .682];
export const drumXY = i => { const s = (i / 3) | 0, r = i % 3; return [X0 + (s % 12) * PITCH, BANKY[(s / 12) | 0] + (1 - r) * PITCH]; };
export const ZC = ZF - .088;                        // face of the commutator plates
export const DRUM_D = .072;
const TAU = Math.PI * 2;

// ---------------------------------------------------------------- drums
export class DrumSet {
  constructor(n, parent, mats, faceKind = 'enigma') {
    this.n = n; this.meshes = [];
    const cache = (DrumSet.cache ||= {}); const face = (cache[faceKind] ||= T.drumFace(faceKind));
    const g = (DrumSet.geo ||= DrumSet.geometry());
    const mk = (geo, mat, colour) => { const m = new THREE.InstancedMesh(geo, mat, n); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; if (colour) m.setColorAt(0, new THREE.Color(1, 1, 1)); parent.add(m); this.meshes.push(m); return m; };
    const paint = (cache.paint ||= new THREE.MeshPhysicalMaterial({ roughness: .34, clearcoat: 1, clearcoatRoughness: .08 }));
    this.body = mk(g.body, paint, true);
    mk(g.cream, mats.cream);
    this.faceGeo = g.face.clone(); this.blur = new THREE.InstancedBufferAttribute(new Float32Array(n), 1); this.faceGeo.setAttribute('aBlur', this.blur);
    this.face = mk(this.faceGeo, (cache[faceKind + 'M'] ||= DrumSet.faceMaterial(face)));
    mk(g.hub, mats.alu); this.latch = mk(g.latch, mats.chrome); mk(g.back, mats.black);
    this.m = new THREE.Matrix4(); this.r = new THREE.Matrix4(); this.zero = new THREE.Matrix4().makeScale(0, 0, 0); this.col = new THREE.Color();
    for (let i = 0; i < n; i++) this.hide(i);
  }
  static geometry() {
    const D = DRUM_D;
    const body = lathe([[.0600, .006], [.0600, .062], [.0598, .0655], [.0590, .0685], [.0576, .0703], [.0564, .0706], [.0562, .0690]], 72);
    const cream = lathe([[.040, .0008], [.0596, .0008], [.0604, .0016], [.0604, .0062], [.0596, .0066]], 64);
    const face = new THREE.BufferGeometry(); {
      const N = 104, P = [], Q = [], U = [], I = [], r = [.012, .03, .048, T.FACE_R];
      for (let j = 0; j < r.length; j++) for (let i = 0; i <= N; i++) { const a = i / N * TAU; P.push(Math.cos(a) * r[j], Math.sin(a) * r[j], .0692); Q.push(0, 0, 1); U.push(i / N, r[j] / T.FACE_R); }
      for (let j = 0; j < r.length - 1; j++) for (let i = 0; i < N; i++) { const a = j * (N + 1) + i, b = a + N + 1; I.push(a, b, a + 1, a + 1, b, b + 1); }
      face.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); face.setAttribute('normal', new THREE.Float32BufferAttribute(Q, 3)); face.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); face.setIndex(I);
    }
    const hub = new Builder();
    hub.at('a', lathe([[.0196, .069], [.0196, .0735], [.0188, .0745], [.006, .0745]], 40));
    hub.at('a', lathe([[.0112, .0745], [.0112, .077], [.0098, .0815], [.0074, .0845], [.0074, .0858], [.0060, .0862]], 28));
    hub.at('a', lathe([[.0060, .080], [.0060, .0905], [.0052, .0915], [.0018, .0915], [0, .0903]], 20));
    for (const [r, a] of [[.0145, .9], [.0145, 2.24], [.0145, -.9 + 0], [.0145, -2.24]]) hub.at('a', cylZ(.0023, .0025, .0012, 12), Math.cos(a) * r, Math.sin(a) * r, .0750);
    for (let i = 0; i < 3; i++) { const a = TAU * (i / 3); hub.at('a', cylZ(.0030, .0030, .009, 12), Math.cos(a) * .0412, Math.sin(a) * .0412, .0735); hub.at('a', cylZ(.0021, .0021, .003, 10), Math.cos(a) * .0412, Math.sin(a) * .0412, .0792); }
    const latch = new Builder(), prong = new THREE.Shape();      // the sprung "rabbit ear" release
    prong.moveTo(.004, -.0030); prong.lineTo(.014, -.0024); prong.quadraticCurveTo(.022, -.0042, .0300, -.0044); prong.quadraticCurveTo(.0335, -.0020, .0318, .0010); prong.quadraticCurveTo(.022, .0020, .013, .0030); prong.lineTo(.004, .0030); prong.closePath();
    for (const s of [-1, 1]) {
      latch.at('l', extrude(prong, .0014, .0003, 6), .0045, s * .0052, .0770, 0, 0, s * .16, 1, s, 1);
      latch.at('l', cylZ(.0026, .0028, .0026, 12), .0125, s * .0068, .0792);
      latch.at('l', cylZ(.0024, .0026, .0050, 12), -.0135, s * .0085, .0770);
    }
    const coil = []; for (let i = 0; i <= 88; i++) { const t = i / 88, a = t * TAU * 11; coil.push(new THREE.Vector3(-.0135 + Math.cos(a) * .0016, (t - .5) * .0150, .0782 + Math.sin(a) * .0016)); }
    latch.at('l', tube(coil, .00042, 150, 4));
    const back = lathe([[.0596, .0015], [.010, .0015], [.010, .004]], 48);
    return { body, cream, face, hub: hub.geos().a, latch: latch.geos().l, back };
  }
  static faceMaterial(t) {
    const m = new THREE.MeshPhysicalMaterial({ map: t.map, roughnessMap: t.rm, metalnessMap: t.rm, normalMap: t.normal, roughness: 1, metalness: 1, clearcoat: .22, clearcoatRoughness: .2 });
    m.normalScale.set(.6, .6);
    const C = THREE.ShaderChunk;
    m.onBeforeCompile = s => {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aBlur; varying float vSpin;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSpin = aBlur;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        varying float vSpin;
        vec4 spin(sampler2D t, vec2 uv) {
          vec2 dx = dFdx(uv), dy = dFdy(uv);
          if (vSpin < .001) return textureGrad(t, uv, dx, dy);
          vec4 a = vec4(0.); float w = min(vSpin, 1.); vec2 gx = vec2(max(length(vec2(dx.x, dy.x)), w / 10.), 0.), gy = vec2(0., max(abs(dx.y), abs(dy.y)));
          for (int i = 0; i < 12; i++) a += textureGrad(t, uv + vec2(w * ((float(i) + .5) / 12. - .5), 0.), gx, gy);
          return a / 12.;
        }`)
        .replace('#include <map_fragment>', 'diffuseColor *= spin(map, vMapUv);')
        .replace('#include <roughnessmap_fragment>', 'vec4 rmS = spin(roughnessMap, vRoughnessMapUv); float roughnessFactor = roughness * rmS.g;')
        .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = metalness * rmS.b;')
        .replace('#include <normal_fragment_maps>', C.normal_fragment_maps.replace('mapN.xy *= normalScale;', 'mapN.xy *= normalScale * (1. - smoothstep(.0, .02, vSpin));'));
    };
    return m;
  }
  hide(i) { for (const m of this.meshes) { m.setMatrixAt(i, this.zero); m.instanceMatrix.needsUpdate = true; } }
  colour(i, hex) { this.col.set(hex); this.body.setColorAt(i, this.col); this.body.instanceColor.needsUpdate = true; }
  set(i, base, angle, blur = 0) {
    this.r.makeRotationZ(angle); this.m.multiplyMatrices(base, this.r);
    for (const m of this.meshes) { m.setMatrixAt(i, m === this.body ? base : this.m); m.instanceMatrix.needsUpdate = true; }
    if (this.blur.array[i] !== blur) { this.blur.array[i] = blur; this.blur.needsUpdate = true; }
  }
}
// angle that brings letter index p (may be fractional) under the pointer at 45 degrees
export const letterAngle = p => Math.PI / 4 - TAU * p / 26;
export const indicatorAngle = steps => Math.PI / 4 - TAU * steps / 26;      // ring is engraved in reverse, Z at angle 0

// ---------------------------------------------------------------- jack field geometry
export const COLX = c => .622 - c * .1868;
export const JY = r => 1.772 - r * .0592;
export const ZJ = -.352;
export function jackPos(id) {
  const [a, b] = id.split('.'), n = +a.slice(1); let c, r;
  if (a[0] === 'D') { c = n * 3; r = 25 - L(b); }
  else if (a[0] === 'C') { c = n * 3 + 1; r = +b; }
  else if (a[0] === 'E') { c = ((n / 12) | 0) * 3 + 2; r = (n % 12) * 2 + (b === 'O' ? 1 : 0); }
  else { c = Math.min(n, 2) * 3 + 1; r = n === 3 ? 26 : 25; }
  return new THREE.Vector3(COLX(c), JY(r), ZJ);
}
export const jackName = id => {
  const [a, b] = id.split('.'), n = +a.slice(1);
  if (a[0] === 'D') return [`Diagonal board ${n + 1}, letter ${b}`, 'Welchman’s diagonal board: wire X of jack Y is permanently joined to wire Y of jack X'];
  if (a[0] === 'C') return [`Common ${((+b / 5) | 0) + 1}, bank ${n + 1}`, 'Five jacks wired in parallel, for letters where several cables meet'];
  if (a[0] === 'E') return [`Scrambler ${n + 1} ${b === 'I' ? 'IN' : 'OUT'}`, 'Twenty-six wires into the back of one column of three drums'];
  return [n === 3 ? 'Auxiliary chain input' : `Chain ${n + 1} input`, 'Feeds the test voltage in and returns the test register to the sense relays'];
};

export class Machine {
  constructor(mats, scene) {
    this.mats = mats; this.root = new THREE.Group(); scene.add(this.root);
    this.labels = new T.Labels(2048);
    this.shell = new THREE.Group(); this.root.add(this.shell);
    this.gate = new THREE.Group(); this.gate.position.set(-.992, 0, -.29); this.root.add(this.gate);
    this.gateIn = new THREE.Group(); this.gateIn.position.set(.992, 0, .29); this.gate.add(this.gateIn);
    this.door = new THREE.Group(); this.door.position.set(1.075, 0, -.35); this.root.add(this.door);
    const part = f => { const n = this.root.children.length; f(); return this.root.children.slice(n); };
    this.cabinet(); this.frontParts = part(() => this.front()); this.end(); this.reflectors(); this.worksParts = part(() => this.innards()); this.gatework(); this.worksParts.push(...part(() => this.drive()));
    const lm = this.labels.mesh(new THREE.MeshStandardMaterial({ roughness: .5, polygonOffset: true, polygonOffsetFactor: -2 })); this.root.add(lm);
    const gl = this.gateLabels.mesh(new THREE.MeshStandardMaterial({ roughness: .48, metalness: .2, polygonOffset: true, polygonOffsetFactor: -2 })); this.gateIn.add(gl);
    this.drums = new DrumSet(108, this.root, mats); this.ind = new DrumSet(3, this.root, mats, 'gold');
    this.base = Array.from({ length: 108 }, (_, i) => { const [x, y] = drumXY(i); return M4(x, y, ZC + .001); });
    this.indBase = [0, 1, 2].map(r => M4(XIND, BANKY[1] + (1 - r) * PITCH, ZC + .001));
    this.frontParts.push(...this.drums.meshes, ...this.ind.meshes); for (let r = 0; r < 3; r++) this.ind.colour(r, 0xb48a3a);
    this.gateOpen = 0; this.phase = 0;
  }

  // black crackle cabinet, built from separate screwed panels like the original
  cabinet() {
    const b = new Builder(), screws = [], t = .004, D = ZF - ZR;
    const panelF = (x0, x1, y0, y1, z = ZF) => { b.at('crackle', rbox(x1 - x0 - .0012, y1 - y0 - .0012, t, .0014), (x0 + x1) / 2, (y0 + y1) / 2, z - t / 2); };
    const sc = (x, y, z, ry = 0) => screws.push(M4(x, y, z, 0, ry, T.rnd() * 6));
    const OX0 = -.992, OX1 = .822, OY0 = .466, OY1 = 1.822, l = -W / 2, r = W / 2;
    panelF(l, OX0, H0, 1.03); panelF(l, OX0, 1.03, H1); panelF(OX1, r, H0, 1.03); panelF(OX1, r, 1.03, H1);
    panelF(OX0, OX1, OY1, H1); panelF(OX0, OX1, H0, OY0);
    // returns around the opening
    b.at('crackle', box(.003, OY1 - OY0, .10), OX0 - .0015, (OY0 + OY1) / 2, ZF - .052); b.at('crackle', box(.003, OY1 - OY0, .10), OX1 + .0015, (OY0 + OY1) / 2, ZF - .052);
    b.at('crackle', box(OX1 - OX0, .003, .10), (OX0 + OX1) / 2, OY1 + .0015, ZF - .052); b.at('crackle', box(OX1 - OX0, .003, .10), (OX0 + OX1) / 2, OY0 - .0015, ZF - .052);
    for (let y = .2; y < H1; y += .245) { sc(l + .018, y, ZF); sc(OX0 - .012, y, ZF); sc(OX1 + .014, y, ZF); sc(r - .018, y, ZF); }
    for (let x = OX0 + .05; x < OX1; x += .22) { sc(x, H1 - .018, ZF); sc(x, OY1 + .014, ZF); sc(x, OY0 - .014, ZF); sc(x, H0 + .02, ZF); }
    // top, floor, ends, rear posts
    b.at('crackle', rbox(W, t, D, .0014), 0, H1 - t / 2 + .0005, 0); b.at('crackle', box(W - .01, t, D - .01), 0, H0 + .002, 0);
    b.at('crackle', rbox(t, H1 - 1.03 - .001, D - .002, .0014), l + t / 2, (H1 + 1.03) / 2, 0);
    b.at('crackle', rbox(t, .33, D - .002, .0014), l + t / 2, .865, 0); b.at('crackle', rbox(t, .20, D - .002, .0014), l + t / 2, .25, 0);
    for (const z of [-.27, .27]) b.at('crackle', rbox(t, .35, .178, .0014), l + t / 2, .525, z);
    b.at('crackle', rbox(t, H1 - H0 - .002, D - .002, .0014), r - t / 2, (H0 + H1) / 2, 0);
    for (let y = .2; y < H1; y += .295) for (const z of [-.33, .33]) { sc(l, y, z, -Math.PI / 2); sc(r, y, z, Math.PI / 2); }
    for (const z of [-.12, .12]) for (const y of [1.045, 1.015, H1 - .02]) { sc(l, y, z, -Math.PI / 2); }
    b.at('crackle', rbox(.075, H1 - H0, t, .001), l + .0375, (H0 + H1) / 2, ZR + .002);
    b.at('crackle', rbox(W - .16, .10, t, .001), .0, H1 - .05, ZR + .002);
    for (let y = .25; y < 1.9; y += .3) sc(l + .02, y, ZR, Math.PI);
    // welded inner frame
    for (const x of [l + .03, r - .03]) for (const z of [ZR + .06, ZF - .03]) b.at('frame', rbox(.038, H1 - H0 - .02, .038, .002), x, (H0 + H1) / 2, z);
    for (const y of [H0 + .03, H1 - .03]) for (const z of [ZR + .06, ZF - .03]) b.at('frame', rbox(W - .1, .038, .038, .002), 0, y, z);
    b.at('frame', rbox(W - .1, .075, .05, .002), 0, H0 + .06, -.14); b.at('frame', rbox(W - .1, .075, .05, .002), 0, H0 + .06, .16);
    // the drive bay door, a separate leaf
    const d = new Builder(); d.at('crackle', rbox(.338, H1 - H0 - .105, t, .0016), -.170, (H0 + H1 - .10) / 2, .0); d.at('frame', rbox(.32, .03, .012, .002), -.17, 1.02, .008); d.at('chrome', cylZ(.011, .009, .014, 20), -.315, 1.05, -.009, 0, Math.PI); d.build(this.mats, this.door);
    // castors
    for (const x of [-.94, .94]) for (const z of [-.22, .22]) {
      b.at('iron', rbox(.09, .008, .09, .002), x, H0 - .004, z);
      for (const s of [-1, 1]) b.at('steel', rbox(.005, .085, .05, .002), x + s * .022, H0 - .045, z);
      b.at('rubber', lathe([[.03, -.016], [.054, -.016], [.058, -.010], [.058, .010], [.054, .016], [.03, .016]], 32), x, .058, z, 0, Math.PI / 2, 0); b.at('alu', cylX(.031, .036, 24), x, .058, z); b.at('chrome', cylX(.008, .056, 12), x, .058, z);
    }
    this.shellMeshes = b.build(this.mats, this.shell); this.screwList = screws;
    this.labels.add('', { w: 420, h: 190, bg: '#15130f', draw: (g, w, h) => { g.strokeStyle = '#cfc6ad'; g.lineWidth = 4; g.strokeRect(10, 10, w - 20, h - 20); g.fillStyle = '#e6dcc0'; g.textAlign = 'center'; g.font = '600 26px Arial'; g.fillText('THE BRITISH TABULATING', w / 2, 52); g.fillText('MACHINE CO. LTD.', w / 2, 84); g.font = '500 21px Arial'; g.fillText('LETCHWORTH  ENGLAND', w / 2, 118); g.fillText('220 V  D.C.      10 A', w / 2, 154); } }, M4(.02, .30, ZF + .0008), .062, .028);
  }

  // recessed mahogany panels, commutators, pointers, shelves
  front() {
    const b = new Builder(), z = ZC - .004, sc = this.screwList;
    for (let k = 0; k < 3; k++) for (let j = 0; j < 4; j++) {
      const w = PITCH * 3 - .0010, x = X0 + PITCH * (1 + 3 * j); b.at('bakelite', rbox(w, PITCH * 3 + .02, .006, .0008), x, BANKY[k], z - .003);
    }
    for (let k = 0; k < 3; k++) { b.at('bakelite', rbox(.231, PITCH * 3 + .02, .006, .0008), .7065, BANKY[k], z - .003); for (const y of [-.19, .19]) { sc.push(M4(.80, BANKY[k] + y, z)); sc.push(M4(.655, BANKY[k] + y * 1.0, z)); } }
    for (const y of [(BANKY[0] + BANKY[1]) / 2, (BANKY[1] + BANKY[2]) / 2]) {       // sloping fascia between the banks
      const s = new THREE.Shape(); s.moveTo(0, .034); s.lineTo(.060, .034); s.lineTo(.082, .022); s.lineTo(.082, -.030); s.lineTo(.076, -.034); s.lineTo(0, -.034); s.closePath();
      b.at('bakelite', extrude(s, 1.812, .0008), .8205, y, z, 0, -Math.PI / 2, 0);
      for (let x = -.95; x < .82; x += .295) sc.push(M4(x, y - .004, z + .0832, 0, 0, x));
    }
    b.at('bakelite', rbox(1.812, .036, .012, .001), -.085, BANKY[0] + .208, z + .002); b.at('bakelite', rbox(1.812, .030, .012, .001), -.085, BANKY[2] - .205, z + .002);
    // lamp hood by the indicator drums
    b.at('satin', rbox(.085, .036, .060, .010, 4), .772, BANKY[1] - .178, z + .045);
    b.build(this.mats, this.root);
    const c = T.commutator(), cm = new THREE.MeshPhysicalMaterial({ map: c.map, roughnessMap: c.rm, metalnessMap: c.rm, normalMap: c.normal, metalness: 1, clearcoat: .35, clearcoatRoughness: .25 });
    const disc = new THREE.BufferGeometry(); {
      const N = 78, P = [], Q = [], U = [], I = [], prof = [[.008, .004, 0, 1], [.03, .004, 0, 1], [T.COMM_R - .0012, .004, 0, 1], [T.COMM_R, .0030, .8, .6], [T.COMM_R, -.002, 1, 0]];
      prof.forEach(([r, zz, nr, nz]) => { for (let i = 0; i <= N; i++) { const a = i / N * TAU; P.push(Math.cos(a) * r, Math.sin(a) * r, zz); Q.push(Math.cos(a) * nr, Math.sin(a) * nr, nz); U.push(i / N, Math.min(.999, r / T.COMM_R)); } });
      for (let j = 0; j < prof.length - 1; j++) for (let i = 0; i < N; i++) { const a = j * (N + 1) + i, q = a + N + 1; I.push(a, q, a + 1, a + 1, q, q + 1); }
      disc.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); disc.setAttribute('normal', new THREE.Float32BufferAttribute(Q, 3)); disc.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); disc.setIndex(I);
    }
    const spots = Array.from({ length: 108 }, (_, i) => { const [x, y] = drumXY(i); return M4(x, y, ZC - .004); });
    const cmesh = new THREE.InstancedMesh(disc, cm, 111); cmesh.receiveShadow = true; this.root.add(cmesh);
    const all = [...spots, ...[0, 1, 2].map(r => M4(XIND, BANKY[1] + (1 - r) * PITCH, ZC - .004))]; place([cmesh], all);
    const sp = new Builder();                       // shaft with its two sets of keys and the latch groove
    sp.at('shaft', lathe([[.0125, .004], [.0125, .008], [.0076, .0085], [.0076, .044], [.0064, .0445], [.0064, .0475], [.0076, .048], [.0076, .055], [.0066, .0565], [0, .0565]], 24));
    sp.at('chrome', cylZ(.0016, .0016, .005, 8), .0078, 0, .024, 0, Math.PI / 2, 0); sp.at('chrome', cylZ(.0016, .0016, .005, 8), .0078, 0, .034, 0, Math.PI / 2, 0); sp.at('chrome', cylZ(.0016, .0016, .005, 8), 0, .0078, .018, -Math.PI / 2, 0, 0);
    for (let i = 0; i < 4; i++) { const a = TAU * (i / 4 + .125); sp.at('chrome', cylZ(.0030, .0034, .0024, 12), Math.cos(a) * .0165, Math.sin(a) * .0165, .0052); }
    this.spindles = sp.instanced(this.mats, this.root, 111); place(this.spindles, all);
    const tab = new Builder(), foot = extrude((() => { const s = new THREE.Shape(); s.moveTo(-.007, -.005); s.lineTo(.006, -.005); s.lineTo(.006, .005); s.lineTo(-.007, .005); s.closePath(); return s; })(), .0009, 0);
    tab.at('chrome', foot, .004, 0, 0); tab.at('chrome', box(.0010, .0100, .046), -.0034, 0, .023); tab.at('chrome', cylZ(.0026, .0028, .0018, 12), .0050, 0, .0014);
    const tabs = tab.instanced(this.mats, this.root, 111, { cast: true }), q = .0718;
    place(tabs, all.map(m => m.clone().multiply(M4(q * .7071, q * .7071, .000, 0, 0, Math.PI / 4))));
    this.spot = all;
  }

  // right-hand end: test-letter switches, motor and start switches, indicator unit
  end() {
    const b = new Builder(), lab = this.labels, X = W / 2, E = (z, y, out = 0) => M4(X + out, y, z, 0, Math.PI / 2, 0);
   
    this.endAt = E;
    const zs = k => .176 - k * .0465, ys = i => 1.548 - (25 - i) * .0232;            // i: letter index, Z at the top
    b.at('satin', rbox(.003, .790, .218, .001), X + .0015, 1.268, .108);
    lab.add('sw', { w: 860, h: 78, bg: '#0a0a0b', draw: (g, w, h) => { g.fillStyle = '#efe7d2'; g.textAlign = 'center'; ['CHAIN 1', 'CHAIN 2', 'CHAIN 3', 'AUX. CHAIN'].forEach((t, k) => { const x = 104 + k * 191; g.font = '600 25px "Helvetica Neue",Arial'; g.fillText(t, x + 18, 32); g.font = '600 21px "Helvetica Neue",Arial'; g.fillText('OFF', x - 24, 62); g.fillText('ON', x + 58, 62); }); } }, E(.108, 1.640, .0036), .212, .0192);
    for (let i = 0; i < 26; i++) lab.add(AZ[i], { w: 40, h: 52, px: 32, bg: '#0a0a0b', fg: '#efe7d2' }, E(.2040, ys(i), .0036), .0172, .0233);
    lab.add('low', { w: 560, h: 78, bg: '#0a0a0b', draw: (g, w, h) => { g.fillStyle = '#efe7d2'; g.textAlign = 'center'; ['CARRY', 'MACHINE GUN', 'DOUBLE INPUT'].forEach((t, k) => { const x = 92 + k * 188; g.font = '600 21px "Helvetica Neue",Arial'; g.fillText(t, x, 30); g.font = '600 20px "Helvetica Neue",Arial'; g.fillText('OFF', x - 44, 62); g.fillText('ON', x + 44, 62); }); } }, E(.083, .938, .0036), .150, .0192);
    const sw = this.switches = [];
    for (let k = 0; k < 4; k++) { sw.push({ id: `chain${k}`, z: zs(k), y: 1.606, side: true }); for (let i = 0; i < 26; i++) sw.push({ id: `key${k}.${i}`, z: zs(k), y: ys(i) }); }
    ['carry', 'gun', 'double'].forEach((id, k) => sw.push({ id, z: .131 - k * .0465, y: .905, side: true }));
    const nut = new Builder(); nut.at('chrome', cyl(.0072, .0072, .0030, 6).rotateX(Math.PI / 2), 0, 0, .0015); nut.at('chrome', lathe([[.0055, .003], [.0055, .0062], [.0044, .0070], [.0030, .0070]], 16));
    place(nut.instanced(this.mats, this.root, sw.length, { cast: false }), sw.map(s => E(s.z, s.y, .003)));
    const lev = new Builder(); lev.at('chrome', lathe([[.0012, 0], [.0016, .004], [.0024, .012], [.0029, .0155], [.0024, .0180], [0, .0188]], 12));
    this.levers = lev.instanced(this.mats, this.root, sw.length);
    this.levers.forEach(m => (m.count = sw.length)); sw.forEach((s, i) => this.lever(i, false));
    // two bevelled plates with rocker toggles
    this.rockers = [['motor', -.107], ['start', -.170]].map(([id, z]) => {
      const p = new THREE.Shape(); p.moveTo(-.028, -.045); p.lineTo(.028, -.045); p.lineTo(.028, .045); p.lineTo(-.028, .045); p.closePath();
      b.add('crackle', extrude(p, .001, .003), E(z, 1.480)); for (const y of [-.026, .026]) this.screwList.push(E(z, 1.480 + y, .004));
      b.add('black', rbox(.0105, .024, .004, .001), E(z, 1.480, .0045));
      const g = new THREE.Group(); g.position.set(X + .005, 1.480, z); g.rotation.y = Math.PI / 2; this.root.add(g);
      const k = new THREE.Group(); g.add(k); const mm = new THREE.Mesh(rbox(.0085, .013, .016, .0012), this.mats.black); mm.position.z = .006; mm.castShadow = true; k.add(mm);
      lab.add(id === 'motor' ? 'MOTOR' : 'START', { w: 130, h: 36, px: 25, bg: '#0a0a0b' }, E(z, 1.518, .0043), .030, .0082);
      return { id, z, y: 1.480, knob: k };
    });
    // indicator unit: three groups of twenty-six drop bars behind glass, with a bail lever
    const Y = 1.330, z0 = -.150;
    b.add('crackle', rbox(.196, .066, .003, .001), E(z0, Y, .0015)); b.add('crackle', rbox(.176, .038, .040, .003), E(z0, Y - .010, .022)); b.add('crackle', rbox(.176, .008, .046, .002), E(z0, Y + .026, .025));
    b.add('black', box(.166, .026, .002), E(z0, Y + .010, .030));
    for (const [a, c] of [[-.09, .028], [0, .029], [.09, .028], [-.09, -.028], [.09, -.028]]) this.screwList.push(E(z0 - a, Y + c, .003));
    const bars = new THREE.InstancedMesh(box(.0009, .0085, .0012), new THREE.MeshStandardMaterial({ color: 0xf2f0ea, roughness: .5, emissive: 0x2a2822 }), 78); this.root.add(bars); this.bars = bars;
    this.barAt = (k, i, drop) => bars.setMatrixAt(k * 26 + i, E(z0 + .0765 - k * .0520 - i * .00188, Y + .0145 - drop * .0050, .0325));
    for (let k = 0; k < 3; k++) for (let i = 0; i < 26; i++) this.barAt(k, i, 0);
    lab.add('ind', { w: 1500, h: 74, bg: '#0a0a0b', draw: (g, w, h) => { g.fillStyle = '#efe7d2'; g.textAlign = 'center'; g.font = '700 25px Arial'; for (let k = 0; k < 3; k++) for (let i = 0; i < 26; i++) { const x = (.0065 + k * .0520 + i * .00188) / .166 * w; g.fillText(AZ[i], x, i % 2 ? 32 : 62); } } }, E(z0, Y + .0032, .0315), .166, .0082);
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(.166, .026), this.mats.glass); glass.applyMatrix4(E(z0, Y + .010, .0362)); this.root.add(glass);
    this.bail = new THREE.Group(); this.bail.position.set(X + .012, Y + .002, z0 + .096); this.root.add(this.bail);
    const bl = new THREE.Mesh(merge([rbox(.004, .050, .010, .001), cylZ(.0045, .0045, .016, 14).rotateY(Math.PI / 2).translate(.006, .028, 0)]), this.mats.brass); bl.castShadow = true; this.bail.add(bl);
    // mains inlet
    b.add('black', cylZ(.040, .043, .010, 36), E(.150, .345, .005)); b.add('brass', cylZ(.0055, .0055, .012, 12), E(.150, .362, .008)); for (const s of [-1, 1]) b.add('red', cylZ(.008, .008, .012, 14), E(.150 + s * .016, .335, .008));
    b.at('rubber', tube([[X + .012, .325, .150], [X + .045, .26, .16], [X + .05, .10, .19], [X + .10, .016, .24], [X + .5, .012, .5], [X + 1.4, .012, .7], [X + 2.6, .012, 1.4]], .0085, 80, 8));
    b.build(this.mats, this.root);
    const s = new THREE.InstancedMesh(merge([screwGeo()]), this.mats.alu, this.screwList.length); this.screwMesh = s; this.root.add(s); place([s], this.screwList);
    const slot = new THREE.InstancedMesh(box(.0062, .0007, .0004).translate(0, 0, .00185), new THREE.MeshBasicMaterial({ color: 0x0a0908 }), this.screwList.length); this.root.add(slot); place([slot], this.screwList);
  }
  lever(i, on) {
    const s = this.switches[i], a = on ? 1 : -1, m = this.endAt(s.z, s.y, .009).multiply(s.side ? M4(0, 0, 0, 0, a * .42, 0) : M4(0, 0, 0, -a * .42, 0, 0));
    this.levers.forEach(k => { k.setMatrixAt(i, m); k.instanceMatrix.needsUpdate = true; });
  }

  // left-hand end: reflector boards behind a square opening
  reflectors() {
    const b = new Builder(), x = -W / 2;
    for (const z of [-.085, .085]) {
      b.at('frame', rbox(.02, .33, .155, .002), x + .035, .525, z); b.at('redboard', box(.004, .30, .135), x + .0235, .525, z);
      for (let i = 0; i < 13; i++) for (let j = 0; j < 6; j++) b.at('brass', cylX(.0032, .006, 8), x + .020, .400 + i * .0205, z - .054 + j * .0216);
      for (let i = 0; i < 16; i++) { const y0 = .400 + (T.rnd() * 13 | 0) * .0205, y1 = .400 + (T.rnd() * 13 | 0) * .0205, a = z - .054 + (T.rnd() * 6 | 0) * .0216, c = z - .054 + (T.rnd() * 6 | 0) * .0216; b.at('red', tube([[x + .018, y0, a], [x + .001, y0 - .012, a * .7 + c * .3], [x - .001, (y0 + y1) / 2 - .025, (a + c) / 2], [x + .002, y1 - .01, c * .7 + a * .3], [x + .018, y1, c]], .0016, 14, 5)); }
    }
    b.build(this.mats, this.root);
    this.labels.add('REFLECTORS', { w: 260, h: 44, px: 28 }, M4(x - .0008, .728, 0, 0, -Math.PI / 2, 0), .085, .0144);
  }

  // seen from behind with the gate open: worm drives, ratchets, carry bars, oilers
  innards() {
    const st = new Builder(), mats = this.mats, z = .118;
    const plate = new THREE.Shape(); plate.moveTo(-.031, -.196); plate.lineTo(.031, -.196); plate.lineTo(.031, .196); plate.lineTo(-.031, .196); plate.closePath();
    const hole = (x, y, r) => { const p = new THREE.Path(); p.absarc(x, y, r, 0, TAU, true); plate.holes.push(p); };
    const slot = (x, y, w, h) => { const p = new THREE.Path(); p.absarc(x + w, y, h, -Math.PI / 2, Math.PI / 2, false); p.absarc(x - w, y, h, Math.PI / 2, Math.PI * 1.5, false); plate.holes.push(p); };
    for (const y of [.012, -.118]) { slot(0, y, .006, .0095); hole(-.013, y - .052, .0062); hole(.013, y - .052, .0062); }
    hole(-.02, .158, .003); hole(.02, .110, .0025); hole(-.022, -.02, .0025);
    const pg = extrude(plate, .006, .0004, 8);
    const col = new Builder(); col.at('steelV', pg, 0, -.004, 0);
    col.at('steelV', rbox(.040, .392, .005, .001), .064, -.004, .050); col.at('redboard', box(.060, .392, .004), .032, -.004, .070);
    for (const y of [.012, -.118]) {                 // per row: bearing, latch lever, adjusting screw, spring pawl
      col.at('shaft', cylZ(.0078, .0078, .012, 16), 0, y - .034, -.004); col.at('tin', box(.0018, .026, .001), 0, y - .018, -.0006);
      for (const s of [-1, 1]) col.at('brassDull', screwGeo(.0030, .0016).rotateY(Math.PI), s * .009, y + .020, 0);
      col.at('chrome', rbox(.010, .034, .004, .001), .060, y - .030, .036, 0, 0, .5); col.at('chrome', cylZ(.005, .005, .012, 12), .064, y - .024, .034); col.at('brass', cylX(.0016, .030, 8), .058, y - .060, .040);
      col.at('tin', rbox(.050, .011, .008, .001), .054, y + .058, .010); col.at('oily', cylZ(.0017, .0017, .012, 8), .074, y + .058, .004);
    }
    for (const [x, y] of [[-.026, .19], [.026, .19], [-.026, -.19], [.026, -.19], [.024, -.06], [.024, .055]]) col.at('alu', screwGeo(.0030, .0016).rotateY(Math.PI), x, y - .004, 0);
    // six-way brass oiler above each worm
    const hub = [0, .232, -.030];
    col.at('brass', cylZ(.0115, .0115, .016, 18), ...hub); col.at('ivory', cylZ(.0085, .0092, .004, 20).rotateY(Math.PI), hub[0], hub[1], hub[2] - .010); col.at('oily', box(.010, .0016, .001), hub[0], hub[1], hub[2] - .0126, 0, 0, .4);
    const leg = (a, len, end) => {
      const dx = Math.cos(a), dy = Math.sin(a), p = d => [hub[0] + dx * d, hub[1] + dy * d, hub[2]];
      col.at('brass', cyl(.0042, .0042, .024, 10), ...p(.015), 0, 0, a - Math.PI / 2); col.at('brass', cyl(.0066, .0066, .017, 6), ...p(.030), 0, 0, a - Math.PI / 2); col.at('brass', cyl(.0052, .0052, .010, 6), ...p(.043), 0, 0, a - Math.PI / 2);
      if (end) col.at('brassDull', tube([p(.046), [p(.060)[0], p(.060)[1] - .002, hub[2]], ...end], .0021, 18, 6));
    };
    leg(-Math.PI / 2, 1, [[.0, .172, -.031], [0, .168, -.031]]); leg(-2.55, 1, [[-.056, .185, -.030], [-.040, .168, -.015], [-.030, .166, 0]]); leg(-.59, 1, [[.056, .185, -.030], [.044, .168, -.015], [.034, .166, 0]]);
    leg(Math.PI * .97, 1, [[-.066, .246, -.030]]); leg(.09, 1, [[.066, .246, -.030]]);
    const spots = [], S = (x, k) => M4(x, BANKY[k], z);
    for (let k = 0; k < 3; k++) for (let i = 0; i < 12; i++) spots.push(S(X0 + i * PITCH, k));
    place(col.instanced(mats, this.root, 36), spots);
    for (let k = 0; k < 3; k++) {
      const y = BANKY[k];
      st.at('frame', rbox(1.80, .030, .045, .002), -.09, y + .222, z + .040); st.at('redboard', box(1.66, .392, .004), -.19, y, .232);
      for (let i = 0; i < 6; i++) { st.at('oily', rbox(.020, .036, .030, .003), X0 + PITCH * (.5 + 2 * i), y + PITCH + .043, z - .032); st.at('steelV', rbox(.014, .075, .020, .002), X0 + PITCH * (.5 + 2 * i), y + PITCH + .062, z + .004); }
      for (let j = 0; j < 12; j++) st.at('brassDull', cylX(.0017, .060, 6), X0 + PITCH * (j + .5), y + .246, z - .030);
    }
    st.build(mats, this.root);
    // worm wheels: pinned to the top drum shafts, so they turn exactly with the fast drums
    const w = new Builder(); w.at('brass', extrude(gearShape(52, .0310, .0026), .010, .0003), 0, 0, -.005); w.at('steel', cylZ(.0215, .0215, .013, 28)); w.at('shaft', cylZ(.0085, .0085, .024, 18), 0, 0, -.004);
    for (let i = 0; i < 4; i++) { const a = TAU * (i / 4 + .125); w.at('alu', screwGeo(.0034, .0024).rotateY(Math.PI), Math.cos(a) * .0152, Math.sin(a) * .0152, -.0065); }
    this.wheels = w.instanced(mats, this.root, 36); this.wheelAt = spots.map(m => m.clone().multiply(M4(0, PITCH, -.024)));
    const pawl = new THREE.Shape(); pawl.moveTo(-.006, .036); pawl.lineTo(.020, .010); pawl.lineTo(.050, -.032); pawl.lineTo(.046, -.040); pawl.lineTo(.016, -.022); pawl.lineTo(-.03, .02); pawl.closePath();
    const pw = new Builder(); pw.at('steelV', extrude(pawl, .003, .0003)); place(pw.instanced(mats, this.root, 36), spots.map(m => m.clone().multiply(M4(0, PITCH, -.010))));
    // the worms and their three line shafts
    const worm = new THREE.BufferGeometry(); {
      const A = 24, B = 34, P = [], I = [], U = []; for (let j = 0; j <= B; j++) for (let i = 0; i <= A; i++) { const a = i / A * TAU, x = (j / B - .5) * .040, r = .0098 + .0021 * Math.sin(4 * a + x * 900) * Math.min(1, (1 - Math.abs(j / B * 2 - 1)) * 8); P.push(x, Math.cos(a) * r, Math.sin(a) * r); U.push(i / A, j / B); }
      for (let j = 0; j < B; j++) for (let i = 0; i < A; i++) { const a = j * (A + 1) + i, c = a + A + 1; I.push(a, a + 1, c, a + 1, c + 1, c); }
      worm.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); worm.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); worm.setIndex(I); worm.computeVertexNormals();
    }
    this.lines = BANKY.map(y => {
      const b = new Builder(); b.at('shaft', cylX(.0078, 1.85, 18), -.025, 0, 0);
      for (let i = 0; i < 12; i++) b.at('oily', worm, X0 + i * PITCH, 0, 0);
      for (const x of [-.32, .20]) { b.at('oily', cylX(.0145, .020, 20), x, 0, 0); b.at('shaft', cylX(.0165, .004, 20), x + .012, 0, 0); b.at('shaft', cylX(.0165, .004, 20), x - .012, 0, 0); b.at('chrome', cylX(.0022, .003, 8), x + .02, .0145, 0, 0, 0, Math.PI / 2); }
      b.at('brass', lathe([[.0085, -.012], [.021, -.012], [.026, 0], [.012, .010]], 28), .905, 0, 0, 0, -Math.PI / 2, 0);
      const g = new THREE.Group(); g.position.set(0, y + PITCH + .0405, z - .024); b.build(mats, g); this.root.add(g); return g;
    });
    // six carry bars, two to a bank, and the ratchets they pull
    this.bars6 = []; for (let k = 0; k < 3; k++) for (const r of [1, 2]) {
      const b = new Builder(); b.at('steel', rbox(1.66, .021, .009, .001), 0, 0, 0); for (let i = 0; i < 12; i++) { b.at('alu', screwGeo(.0032, .0014).rotateY(Math.PI), X0 + .193 + i * PITCH - .035, .005, -.0046); b.at('alu', screwGeo(.0032, .0014).rotateY(Math.PI), X0 + .193 + i * PITCH - .035, -.005, -.0046); b.at('chrome', rbox(.026, .006, .004, .001), X0 + .193 + i * PITCH + .008, -.013, -.004, 0, 0, -.35); }
      const g = new THREE.Group(); g.position.set(-.193, BANKY[k] + (1 - r) * PITCH + .002, z + .022); b.build(mats, g); this.root.add(g); this.bars6.push({ g, row: r, x: -.193 });
    }
    const rt = new Builder(); rt.at('steel', extrude(ratchetShape(26, .024, .0035), .005, .0002)); rt.at('shaft', cylZ(.0072, .0072, .030, 14), 0, 0, -.008); rt.at('oily', box(.009, .0016, .001), 0, 0, -.0235);
    this.ratchets = rt.instanced(mats, this.root, 72); this.ratchetAt = [];
    for (let k = 0; k < 3; k++) for (let i = 0; i < 12; i++) for (const r of [1, 2]) this.ratchetAt.push({ m: M4(X0 + i * PITCH, BANKY[k] + (1 - r) * PITCH + .008, z + .032), row: r });
  }

  // the swinging gate: nine columns of 26-way jacks outside, relay racks inside
  gatework() {
    const G = this.gateIn, mats = this.mats, b = new Builder(), lab = this.gateLabels = new T.Labels(2048);
    const x0 = -.980, x1 = .722, yb = .180, yt = 1.815;
    for (const x of [x0 + .012, x1 - .012]) { b.at('frame', rbox(.026, yt - yb, .150, .002), x, (yb + yt) / 2, -.292); }
    for (const y of [yb + .013, yt - .013]) b.at('frame', rbox(x1 - x0, .026, .150, .002), (x0 + x1) / 2, y, -.292);
    for (let c = 0; c < 9; c++) {
      const x = COLX(c); for (const s of [-1, 1]) b.at('frame', rbox(.004, yt - yb - .05, .052, .001), x + s * .0645, (yb + yt) / 2, -.336);
      b.at('redboard', box(.124, yt - yb - .05, .004), x, (yb + yt) / 2, -.330);
      if (c % 3 === 2) b.at('ivory', box(.012, yt - yb - .06, .010), x - .074, (yb + yt) / 2, -.330);
      b.at('loom', tube([[x + .03, yt - .05, -.300], [x + .034, 1.3, -.296], [x + .028, .8, -.300], [x + .03, yb + .05, -.300]], .0125, 60, 8));
      b.at('loom', tube([[x - .03, yt - .05, -.300], [x - .026, 1.2, -.304], [x - .032, .7, -.298], [x - .03, yb + .05, -.300]], .0095, 60, 8));
      for (let y = .28; y < 1.75; y += .118) { b.at('lacing', new THREE.TorusGeometry(.0128, .0012, 5, 14).rotateX(Math.PI / 2), x + .031, y, -.298); b.at('lacing', new THREE.TorusGeometry(.0100, .0012, 5, 14).rotateX(Math.PI / 2), x - .029, y + .03, -.301); }
    }
    // one jack, instanced 231 times
    const j = new Builder();
    j.at('bakelite', box(.112, .054, .003), 0, 0, .0205);
    for (let i = 0; i < 13; i++) {
      const x = (i - 6) * .0080; j.at('tin', box(.0024, .0125, .0016), x, .0180, .0150, .35); j.at('tin', box(.0034, .0032, .0040), x, .0235, .0125);
      j.at('tin', box(.0042, .0052, .0120), x, -.0135, .0060); j.at('tin', box(.0052, .0030, .0030), x, -.0185, -.0002);
    }
    j.at('alu', rbox(.112, .0105, .0026, .0008), 0, .0030, .0058); for (const x of [-.050, -.018, .018, .050]) j.at('chrome', screwGeo(.0030, .0016).rotateY(Math.PI), x, .0030, .0044);
    j.at('black', box(.108, .005, .006), 0, -.0078, .013);
    this.jackIds = []; for (let s = 0; s < 36; s++) this.jackIds.push(`E${s}.I`, `E${s}.O`); for (let n = 0; n < 3; n++) { for (const l of AZ) this.jackIds.push(`D${n}.${l}`); for (let i = 0; i < 25; i++) this.jackIds.push(`C${n}.${i}`); } for (let k = 0; k < 4; k++) this.jackIds.push(`X${k}`);
    place(j.instanced(mats, G, this.jackIds.length, { cast: false }), this.jackIds.map(id => M4(...jackPos(id).toArray())));
    const Rm = (x, y, z) => M4(x, y, z, 0, Math.PI, 0), alu = '#b9b9b4', ink = '#0c0c0c';
    for (const id of this.jackIds) {
      const p = jackPos(id), [a, q] = id.split('.'), n = +a.slice(1);
      if (a[0] === 'D') lab.add(q, { w: 56, h: 34, px: 30, bg: alu, fg: ink, font: '700' }, Rm(p.x, p.y + .0030, p.z + .0041), .0150, .0091);
      else if (a[0] === 'C') lab.add(`CO${((q / 5) | 0) + 1}`, { w: 76, h: 34, px: 27, bg: alu, fg: ink, font: '700' }, Rm(p.x, p.y + .0030, p.z + .0041), .0204, .0091);
      else if (a[0] === 'X') lab.add(n === 3 ? 'AUX' : `CH${n + 1}`, { w: 96, h: 40, px: 32, bg: '#a01418', fg: '#fff3dc', font: '700' }, Rm(p.x, p.y + .0030, p.z + .0040), .0290, .0121);
    }
    for (let s = 0; s < 36; s++) { const p = jackPos(`E${s}.I`); b.at('black', rbox(.034, .058, .010, .001), p.x, p.y - .0266, ZJ + .0015); lab.add(`IN\n${s + 1}\nOUT`, { w: 110, h: 200, px: 46, bg: '#0d0d0f' }, Rm(p.x, p.y - .0266, ZJ - .0038), .0320, .0560); }
    // cross-and-connect bridge, shown when OUT of one scrambler is joined to IN of the next
    const br = new Builder(); br.at('satin', rbox(.114, .026, .024, .0025), 0, 0, -.006); for (const x of [-.045, .045]) br.at('chrome', screwGeo(.0042, .002).rotateY(Math.PI), x, 0, -.018); br.at('alu', rbox(.008, .040, .016, .001), .062, 0, -.004); br.at('alu', rbox(.010, .012, .020, .001), .066, -.012, -.010);
    this.bridgeMesh = br.instanced(mats, G, 36); this.bridgeMesh.forEach(m => { m.count = 0; });
    // inner side: relay shelves
    const xl = -.945, xr = .150; const shelves = [1.655, 1.450, 1.245, 1.040, .835, .630, .425];
    const rel = new Builder();
    rel.at('black', rbox(.026, .010, .040, .001), 0, .005, 0); for (const s of [-1, 1]) { rel.at('tin', lathe([[.0060, .010], [.0072, .012], [.0058, .015], [.0072, .018], [.0058, .021], [.0072, .024], [.0058, .027], [.0072, .030], [.0058, .033], [.0072, .036], [.0058, .040], [.0074, .044], [.004, .046]], 12).rotateX(-Math.PI / 2), s * .0070, 0, s * .009); rel.at('chrome', cyl(.0016, .0016, .014, 8), s * .0070, .050, s * .009); }
    rel.at('brassDull', box(.020, .0012, .024), 0, .0465, 0);
    const rspots = []; this.relayAt = []; const pr = (xr - xl - .04) / 25;
    for (let r = 0; r < 5; r++) for (let i = 0; i < 26; i++) { const m = M4(xl + .02 + i * pr, shelves[r] + .008, -.196); rspots.push(m); this.relayAt.push(m); }
    place(rel.instanced(mats, G, rspots.length), rspots);
    const arm = new Builder(); arm.at('copper', rbox(.0050, .0020, .030, .0006), 0, 0, .002); arm.at('chrome', box(.0060, .0050, .0020), 0, -.002, .0165);
    this.armatures = arm.instanced(mats, G, 130); this.armatures.forEach(m => (m.count = 130)); for (let i = 0; i < 130; i++) this.armature(i, 0);
    shelves.forEach((y, r) => {
      b.at('frame', rbox(xr - xl, .014, .080, .002), (xl + xr) / 2, y, -.196); b.at('redboard', rbox(xr - xl, .120, .004, .0008), (xl + xr) / 2, y - .078, -.182);
      for (const x of [xl + .03, 0 - .4, xr - .03]) b.at('alu', screwGeo(.0038, .0020), x, y - .030, -.180);
      for (let q = 0; q < 2; q++) for (let i = 0; i < 13; i++) { const x = xl + .045 + i * (xr - xl - .09) / 12; b.at('coil', cylX(.0072, .058, 12), x, y - .075 - q * .032, -.170); for (const s of [-1, 1]) b.at('tin', cylX(.0078, .007, 12), x + s * .029, y - .075 - q * .032, -.170); }
      for (let i = 0; i < 22; i++) { const x = xl + .03 + T.rnd() * (xr - xl - .06), e = x + (T.rnd() - .5) * .07; b.at('red', tube([[x, y + .012, -.170], [x + .004, y + .004, -.150], [(x + e) / 2, y - .030, -.142 - T.rnd() * .01], [e, y - .062, -.160]], .0014, 10, 4)); }
      if (r >= 5) for (let i = 0; i < 9; i++) { const x = xl + .06 + i * .12; for (let k = 0; k < 6; k++) b.at(k % 2 ? 'ivory' : 'tin', rbox(.070, .0055, .052, .001), x, y + .014 + k * .0085, -.196); b.at('copper', cylX(.012, .050, 14), x, y + .072, -.196); }
      lab.add(['SENSE  CHAIN 1', 'SENSE  CHAIN 2', 'SENSE  CHAIN 3', 'SENSE  AUX. CHAIN', 'STOP AND CANCEL', 'MULTI RELAYS', 'MULTI RELAYS'][r], { w: 330, h: 40, px: 26 }, M4(xl + .09, y, -.1555), .105, .0127);
    });
    // narrow section: condensers, resistors, running-circuit relays
    for (let r = 0; r < 9; r++) {
      const y = 1.70 - r * .165, a = .215, c = .690; b.at('frame', rbox(c - a, .008, .070, .001), (a + c) / 2, y - .048, -.196); b.at('bakelite', rbox(c - a, .10, .004, .0008), (a + c) / 2, y, -.226);
      if (r % 3 === 0) for (let i = 0; i < 8; i++) { const x = a + .035 + i * .058; b.at('copper', cylX(.0125, .040, 14), x, y - .022, -.190); for (let k = 0; k < 4; k++) b.at('ivory', rbox(.042, .003, .030, .0005), x, y - .004 + k * .0055, -.190); b.at('tin', rbox(.004, .036, .030, .0005), x + .022, y - .020, -.190); }
      else if (r % 3 === 1) for (let i = 0; i < 10; i++) { const x = a + .03 + i * .046; b.at('coil', cyl(.0095, .0095, .070, 14), x, y, -.195); for (const s of [-1, 1]) b.at('tin', cyl(.0102, .0102, .007, 14), x, y + s * .037, -.195); }
      else if (r === 5) ['yellow', 'orange', 'orange', 'blue', 'yellow'].forEach((k, i) => b.at(k, rbox(.044, .040, .032, .003), a + .06 + i * .062, y - .02, -.190));
      else for (let i = 0; i < 6; i++) { const x = a + .05 + i * .074; b.at('iron', rbox(.052, .044, .040, .002), x, y - .020, -.192); b.at('chrome', cylZ(.006, .006, .006, 12), x, y - .018, -.170); }
      for (let i = 0; i < 9; i++) { const x = a + .02 + T.rnd() * .44, e = x + (T.rnd() - .5) * .09; b.at('red', tube([[x, y + .03, -.180], [x, y + .055, -.155], [(x + e) / 2, y + .085, -.150], [e, y + .115, -.180]], .0014, 10, 4)); }
    }
    for (const x of [.180, .160]) { b.at('loom', tube([[x, 1.78, -.200], [x + .004, 1.2, -.185], [x - .004, .7, -.188], [x, .24, -.20], [x - .1, .20, -.20]], .011, 60, 8)); for (let y = .3; y < 1.75; y += .09) b.at('lacing', new THREE.TorusGeometry(.0114, .0012, 5, 14).rotateX(Math.PI / 2), x, y, -.189); }
    b.at('frame', rbox(.03, 1.60, .012, .002), .177, 1.0, -.222);
    b.at('frame', rbox(1.72, .034, .014, .002), -.13, 1.0, -.235, 0, 0, .60);
    b.build(mats, G);
    // fixed looms crossing from the machine to the gate hinge
    const f = new Builder(); for (let i = 0; i < 9; i++) { const y = 1.895 + (i % 3) * .018, zz = -.02 - ((i / 3) | 0) * .022; f.at('loom', tube([[.74, y - .03, zz + .06], [.60, y, zz], [.1, y + .004, zz], [-.5, y - .003, zz], [-.90, y - .01, zz - .02], [-.955, y - .07, zz - .05], [-.958 + (i % 3) * .012, 1.70 - i * .165, -.10], [-.985, 1.62 - i * .165, -.20]], .0085, 90, 7)); }
    for (let x = -.8; x < .6; x += .11) f.at('lacing', new THREE.TorusGeometry(.034, .0016, 5, 20).rotateY(Math.PI / 2), x, 1.914, -.042);
    f.build(mats, this.root);
  }
  armature(i, on) { const m = this.relayAt[i].clone().multiply(M4(0, .056 - on * .0016, 0, on * .11, 0, 0)); this.armatures.forEach(k => { k.setMatrixAt(i, m); k.instanceMatrix.needsUpdate = true; }); }
  setBridges(set) {
    let n = 0; for (const s of set) { const y = (jackPos(`E${s}.O`).y + jackPos(`E${s + 1}.I`).y) / 2, m = M4(jackPos(`E${s}.O`).x, y, ZJ - .006); this.bridgeMesh.forEach(k => k.setMatrixAt(n, m)); n++; }
    this.bridgeMesh.forEach(k => { k.count = n; k.instanceMatrix.needsUpdate = true; k.computeBoundingSphere(); });
  }

  // motor, belt, clutch, main shaft, cams, scanning commutators and the index dial
  drive() {
    const mats = this.mats, b = new Builder(), spin = (this.spin = {}), grp = (x, y, z) => { const g = new THREE.Group(); g.position.set(x, y, z); this.root.add(g); return g; };
    b.at('steelV', rbox(.250, 1.52, .006, .001), .930, 1.075, .150); for (let y = .4; y < 1.8; y += .2) for (const x of [.82, 1.04]) b.at('alu', screwGeo(.0036, .002).rotateY(Math.PI), x, y, .147);
    for (const y of [.38, .85, 1.32, 1.80]) { b.at('iron', rbox(.052, .040, .060, .005), .905, y, .118); b.at('brass', cyl(.017, .017, .044, 20), .905, y, .094); }
    // main vertical shaft with a bevel pair for each bank
    const v = new Builder(); v.at('shaft', cyl(.0115, .0115, 1.56, 20), 0, 1.06, 0);
    for (const y of BANKY) { v.at('brass', lathe([[.012, -.004], [.030, -.004], [.034, .004], [.020, .016], [.012, .016]], 34).rotateX(-Math.PI / 2), 0, y + PITCH + .0405 + .022, 0, Math.PI, 0, 0); for (let i = 0; i < 24; i++) { const a = i / 24 * TAU; v.at('brass', box(.004, .006, .010), Math.cos(a) * .0305, y + PITCH + .0405 + .0160, Math.sin(a) * .0305, 0, -a + Math.PI / 2, 0); } v.at('iron', cyl(.018, .018, .014, 18), 0, y + .06, 0); }
    spin.main = grp(.905, 0, .094); v.build(mats, spin.main);
    // motor: 0.75 h.p. shunt wound
    const mx = .30, my = .315, mz = .015; b.at('iron', lathe([[.020, -.150], [.052, -.146], [.078, -.128], [.088, -.108], [.088, -.090], [.094, -.088], [.094, .088], [.088, .090], [.088, .108], [.078, .128], [.052, .146], [.020, .150]], 48), mx, my, mz, 0, Math.PI / 2, 0);
    for (let i = 0; i < 10; i++) { const a = i / 10 * TAU; for (const s of [-1, 1]) b.at('rubber', rbox(.010, .012, .022, .002), mx + s * .118, my + Math.cos(a) * .080, mz + Math.sin(a) * .080, a, 0, 0); }
    b.at('iron', rbox(.20, .030, .16, .005), mx, .212, mz); b.at('iron', rbox(.075, .05, .06, .006), mx, my + .105, mz); b.at('brass', rbox(.060, .030, .001, .0004), mx, my + .02, mz - .0945); for (const x of [-.08, .08]) for (const z of [-.065, .065]) b.at('chrome', cyl(.007, .007, .012, 6), mx + x, .232, mz + z);
    b.at('loom', tube([[mx + .02, my + .13, mz], [mx + .06, my + .18, mz + .03], [.62, .50, .10], [.78, .52, .13], [.80, .9, .14]], .006, 50, 6));
    const mr = new Builder(); mr.at('shaft', cylX(.010, .30, 16), .10, 0, 0); mr.at('iron', lathe([[.010, -.012], [.030, -.012], [.024, -.003], [.024, .003], [.030, .012], [.010, .012]], 32), .235, 0, 0, 0, Math.PI / 2, 0); mr.at('chrome', box(.006, .008, .004), .150, .010, 0); spin.motor = grp(mx + .12, my, mz); mr.build(mats, spin.motor);
    const P1 = { y: my, z: mz, r: .0275 }, P2 = { y: .395, z: .092 - .0, r: .0725 }, bx = mx + .355;
    const cl = new Builder(); cl.at('shaft', cylX(.010, .27, 16), .11, 0, 0); cl.at('iron', lathe([[.010, -.012], [.030, -.010], [.062, -.008], [.078, -.012], [.071, -.003], [.071, .003], [.078, .012], [.062, .008], [.030, .010], [.010, .012]], 48), 0, 0, 0, 0, Math.PI / 2, 0); for (let i = 0; i < 5; i++) { const a = i / 5 * TAU; cl.at('rubber', cylX(.012, .0215, 14), 0, Math.cos(a) * .045, Math.sin(a) * .045); }
    spin.pulley = grp(bx, P2.y, P2.z); cl.build(mats, spin.pulley);
    const ck = new Builder(); ck.at('red', cylX(.054, .012, 40), .030, 0, 0); ck.at('steel', cylX(.056, .020, 40), .050, 0, 0); ck.at('steel', extrude(ratchetShape(26, .050, .006), .010, .0003), .068, 0, 0, 0, Math.PI / 2, 0); ck.at('shaft', cylX(.012, .11, 18), .12, 0, 0); ck.at('brass', lathe([[.010, -.014], [.026, -.014], [.032, 0], [.014, .012]], 30), .205, 0, 0, 0, Math.PI / 2, 0); spin.clutch = grp(bx, P2.y, P2.z); ck.build(mats, spin.clutch);
    // open V-belt round both pulleys
    const path = []; { const d = Math.hypot(P2.y - P1.y, P2.z - P1.z), a0 = Math.atan2(P2.z - P1.z, P2.y - P1.y), q = Math.acos((P1.r - P2.r) / d); for (let i = 0; i <= 20; i++) { const a = a0 + q + (TAU - 2 * q) * i / 20; path.push(new THREE.Vector3(bx, P1.y + Math.cos(a) * P1.r, P1.z + Math.sin(a) * P1.r)); } for (let i = 0; i <= 26; i++) { const a = a0 - q + 2 * q * i / 26; path.push(new THREE.Vector3(bx, P2.y + Math.cos(a) * P2.r, P2.z + Math.sin(a) * P2.r)); } }
    this.belt = new THREE.CatmullRomCurve3(path, true, 'catmullrom', .1); b.add('rubber', new THREE.TubeGeometry(this.belt, 120, .0062, 7, true)); this.beltMark = new THREE.Mesh(rbox(.012, .0135, .011, .001), mats.lacing); this.root.add(this.beltMark); this.beltLen = this.belt.getLength();
    // eleven fibre cams on one shaft: one turn to a machine cycle
    const cam = new Builder(); cam.at('shaft', cylZ(.007, .007, .22, 14)); for (let i = 0; i < 11; i++) { const s = new THREE.Shape(), ph = i * .9; for (let k = 0; k <= 60; k++) { const a = k / 60 * TAU, r = .022 * Math.exp(.045 * a) ; const x = Math.cos(a + ph) * r, y = Math.sin(a + ph) * r; k ? s.lineTo(x, y) : s.moveTo(x, y); } cam.at(i % 2 ? 'cream' : 'copper', extrude(s, .008, .0002, 4), 0, 0, -.095 + i * .0165); }
    spin.cams = grp(1.012, .565, .018); cam.build(mats, spin.cams); for (let i = 0; i < 11; i++) for (const s of [0, 1]) b.at(s ? 'brassDull' : 'tin', rbox(.050, .0016, .007, .0004), 1.000 + s * .002, .603 + s * .007, -.073 + i * .0165); b.at('bakelite', rbox(.014, .030, .20, .001), .972, .606, .018);
    // six circuit breakers
    const cb = new Builder(); cb.at('shaft', cylZ(.006, .006, .15, 14)); for (let i = 0; i < 6; i++) cb.at('cream', extrude(gearShape(26, .026, .0030), .010, .0003), 0, 0, -.07 + i * .0225); spin.breakers = grp(1.015, .705, .030); cb.build(mats, spin.breakers); for (let i = 0; i < 6; i++) { b.at('tin', rbox(.046, .003, .008, .0006), .998, .738, -.035 + i * .0225, 0, 0, .1); b.at('chrome', cylZ(.004, .004, .010, 10), 1.014, .7345, -.035 + i * .0225); }
    // set-up and cancel scanners: a fixed disc of contacts swept by a four-brush arm
    const c = T.commutator(), sm = new THREE.MeshStandardMaterial({ map: c.map, roughnessMap: c.rm, metalnessMap: c.rm, normalMap: c.normal, metalness: 1 });
    const dg = new THREE.BufferGeometry(); { const N = 52, P = [], Q = [], U = [], I = []; for (const r of [.004, T.COMM_R]) for (let i = 0; i <= N; i++) { const a = i / N * TAU; P.push(Math.cos(a) * r, Math.sin(a) * r, 0); Q.push(0, 0, 1); U.push(i / N, Math.min(.999, r / T.COMM_R)); } for (let i = 0; i < N; i++) I.push(i, i + N + 1, i + 1, i + 1, i + N + 1, i + N + 2); dg.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); dg.setAttribute('normal', new THREE.Float32BufferAttribute(Q, 3)); dg.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); dg.setIndex(I); }
    spin.arms = [['SET-UP', 1.545], ['CANCEL', 1.075]].map(([t, y]) => {
      const m = new THREE.Mesh(dg, sm); m.position.set(1.000, y, .130); m.rotation.y = Math.PI; m.receiveShadow = true; this.root.add(m); b.at('bakelite', rbox(.130, .130, .010, .002), 1.000, y, .137);
      const a = new Builder(); a.at('brass', rbox(.0095, .064, .005, .001), 0, .024, -.010); a.at('chrome', cylZ(.009, .009, .022, 18), 0, 0, -.006); [.0520, .0450, .0376, .0302].forEach(r => { a.at('tin', cylZ(.0018, .0018, .010, 8), 0, r, -.004); }); const g = grp(1.000, y, .130); a.build(mats, g);
      this.labels.add(t, { w: 170, h: 42, px: 27 }, M4(1.000, y - .078, .1315 + .010, 0, Math.PI, 0), .048, .0119); return g;
    });
    // index dial: 39 points to a revolution
    b.at('brass', cylZ(.062, .062, .010, 48).rotateY(Math.PI), .815, .620, -.020); b.at('frame', rbox(.024, .34, .012, .002), .815, .50, -.008);
    this.labels.add('dial', { w: 512, h: 512, bg: '#e9dfc4', draw: (g, w) => { g.translate(w / 2, w / 2); g.fillStyle = g.strokeStyle = '#141210'; g.textAlign = 'center'; g.textBaseline = 'middle'; for (let i = 1; i <= 39; i++) { const a = i / 39 * TAU - Math.PI / 2, big = i % 3 === 0; g.lineWidth = big ? 5 : 3; g.beginPath(); g.moveTo(Math.cos(a) * 246, Math.sin(a) * 246); g.lineTo(Math.cos(a) * (big ? 216 : 228), Math.sin(a) * (big ? 216 : 228)); g.stroke(); if (big) { g.font = '700 26px Arial'; g.fillText(i, Math.cos(a) * 192, Math.sin(a) * 192); } } g.strokeStyle = '#a3141a'; g.lineWidth = 13; g.beginPath(); g.arc(0, 0, 152, 26.5 / 39 * TAU - Math.PI / 2, TAU - Math.PI / 2); g.stroke(); g.fillStyle = '#a3141a'; g.font = '700 26px Arial'; g.fillText('CARRY', -62, -62); g.fillStyle = '#141210'; g.fillText('SENSE', 60, 40); g.font = '700 30px Arial'; g.fillText('INDEX', 0, 108); } }, M4(.815, .620, -.0256, 0, Math.PI, 0), .108, .108);
    const pt = new Builder(); pt.at('red', rbox(.004, .048, .0016, .0004), 0, .020, -.003); pt.at('chrome', cylZ(.007, .007, .008, 16), 0, 0, -.004); spin.index = grp(.815, .620, -.0262); pt.build(mats, spin.index);
    b.build(mats, this.root);
  }

  // st: {top, mid, slow} steps taken (fractional), carry 0..1 stroke, cycle phase 0..1, spin rates for blur
  pose(st, model, dtTurns) {
    const topBlur = Math.min(1, Math.abs(dtTurns) * .55), adv = [st.top, st.mid, st.slow];
    for (let i = 0; i < 108; i++) {
      const d = model.drums[i]; if (!d.wheel) { if (d.shown) { this.drums.hide(i); d.shown = false; } continue; }
      const r = i % 3; if (d.shown && !d.fresh && adv[r] === d.last) { if (this.drums.blur.array[i] && r) { this.drums.blur.array[i] = 0; this.drums.blur.needsUpdate = true; } if (r || !topBlur) { if (!r && this.drums.blur.array[i]) { this.drums.blur.array[i] = 0; this.drums.blur.needsUpdate = true; } continue; } }
      if (!d.shown || d.fresh) this.drums.colour(i, WHEELS[d.wheel].colour);
      const base = d.lift ? this.base[i].clone().multiply(M4(0, 0, d.lift)) : this.base[i];
      this.drums.set(i, base, letterAngle(d.set + (d.twist || 0) + adv[r]), r ? 0 : topBlur); d.shown = true; d.fresh = false; d.last = adv[r];
    }
    for (let r = 0; r < 3; r++) this.ind.set(r, this.indBase[r], indicatorAngle(adv[r]), r ? 0 : topBlur);
    this.latchFade(topBlur);
    const t = st.top / 26 * TAU, m = new THREE.Matrix4(), rot = new THREE.Matrix4();
    if (t !== this._t) { this._t = t; rot.makeRotationZ(-t); this.wheelAt.forEach((k, i) => { m.multiplyMatrices(k, rot); this.wheels.forEach(w => w.setMatrixAt(i, m)); }); this.wheels.forEach(w => (w.instanceMatrix.needsUpdate = true)); this.lines.forEach(g => (g.rotation.x = t * 13)); this.spin.main.rotation.y = t * 13; this.spin.clutch.rotation.x = t * 13; }
    const key = st.mid + ',' + st.slow; if (key !== this._k) { this._k = key; const a = [0, 1, 2].map(r => new THREE.Matrix4().makeRotationZ(-adv[r] / 26 * TAU)); this.ratchetAt.forEach((k, i) => { m.multiplyMatrices(k.m, a[k.row]); this.ratchets.forEach(w => w.setMatrixAt(i, m)); }); this.ratchets.forEach(w => (w.instanceMatrix.needsUpdate = true)); }
    this.bars6.forEach(k => { k.g.position.x = k.x + (k.row === 1 ? st.stroke : st.strokeSlow) * .013; });
    const c = st.cyc * TAU; this.spin.cams.rotation.z = c; this.spin.breakers.rotation.z = c * 1.5; this.spin.arms[0].rotation.z = -c; this.spin.arms[1].rotation.z = -c - .24; this.spin.index.rotation.z = c;
  }
  latchFade(b) { /* latches stay solid: at true speed they read correctly to the eye */ }
  motor(turns) { this.spin.motor.rotation.x = turns * TAU; this.spin.pulley.rotation.x = turns * TAU * .38; const u = ((turns * TAU * .0275 / this.beltLen) % 1 + 1) % 1, p = this.belt.getPointAt(u), q = this.belt.getTangentAt(u); this.beltMark.position.copy(p); this.beltMark.rotation.x = Math.atan2(q.z, q.y); }
  cull(front, back) { this.gateIn.visible = back; for (const o of this.worksParts) o.visible = back; for (const o of this.frontParts) o.visible = front; }   // skip whatever the closed cabinet hides
  setGate(v) { this.gateOpen = v; const e = v * v * (3 - 2 * v); this.gate.rotation.y = -e * 1.75; this.door.rotation.y = e * 1.9; }
}
