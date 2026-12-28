// The courtyard: stone deck, tiled pit that grows with the order, desk, chalkboard, sky and sun.
import * as THREE from 'three/webgpu';
import * as T from 'three/tsl';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { tex, loadBin } from './bananas.js';
const { Fn, uniform, positionWorld, normalWorld, texture, vec2, vec3, vec4, float, mix, smoothstep, clamp, abs, max, min, normalize, cameraViewMatrix, positionWorldDirection, atan, asin, exp, step, fract } = T;

export const YARD = [-22, 22, -42, 9];
export const PIT_Z = -1.9;                     // near edge of the pit; it grows away from the desk
export const SUN = new THREE.Vector3(-.57, .74, .43).normalize();

// decode textures to plain pixels up front: uploads are then identical on every driver
export function toData(t) { const im = t.image, c = new OffscreenCanvas(im.width, im.height), x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(im, 0, 0); const o = new THREE.DataTexture(new Uint8Array(x.getImageData(0, 0, im.width, im.height).data.buffer), im.width, im.height); o.colorSpace = t.colorSpace; o.wrapS = t.wrapS; o.wrapT = t.wrapT; o.channel = t.channel; o.minFilter = THREE.LinearMipmapLinearFilter; o.magFilter = THREE.LinearFilter; o.generateMipmaps = true; o.anisotropy = 8; o.needsUpdate = true; return o; }
export async function loadGLB(url) {
  const b = await loadBin(url); const g = await new Promise((ok, no) => new GLTFLoader().parse(b, '', ok, no)); const done = new Map();
  g.scene.traverse(o => { if (o.isMesh) for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap']) { const t = o.material[k]; if (t && !t.isDataTexture) { if (!done.has(t)) done.set(t, toData(t)); o.material[k] = done.get(t); } } }); return g;
}

export async function buildWorld(renderer, scene, { A = 'assets/', aniso = 8 } = {}) {
  const pit = { cx: 0, cz: PIT_Z - 2.2, hx: 2.2, hz: 2.2, d: 1.7 }, uPit = uniform(new THREE.Vector4()), uD = uniform(1.7);
  const [deckC, deckN, wallC, wallN, poolC, poolN, sky, desk, board] = await Promise.all([tex(A + 'deck_col.jpg', true, aniso), tex(A + 'deck_nr.jpg', false, aniso), tex(A + 'wall_col.jpg', true, aniso), tex(A + 'wall_nr.jpg', false, aniso), tex(A + 'pool_col.jpg', true, aniso), tex(A + 'pool_nr.jpg', false, aniso), tex(A + 'sky.jpg', false, 1), loadGLB(A + 'desk.b64.json'), loadGLB(A + 'board.b64.json')]);
  // sky
  sky.wrapT = THREE.ClampToEdgeWrapping; sky.minFilter = THREE.LinearFilter; sky.generateMipmaps = false;
  const sunAz = Math.atan2(SUN.z, SUN.x), off = -sunAz + (214.19 / 360 - .5) * 2 * Math.PI;
  scene.backgroundNode = Fn(() => { const d = normalize(positionWorldDirection); const u = fract(atan(d.z, d.x).add(off).div(Math.PI * 2).add(.5)); const v = float(.5).sub(asin(clamp(d.y, -1, 1)).div(Math.PI)).mul(2048 / 1280); const c = texture(sky, vec2(u, min(v, .999))).level(0).rgb; return c.pow(2.6).mul(8).mul(1.05); })();
  const eb = await loadBin(A + 'env.b64.json'); const env = new THREE.DataTexture(new Uint16Array(eb), 256, 128, THREE.RGBAFormat, THREE.HalfFloatType); env.mapping = THREE.EquirectangularReflectionMapping; env.minFilter = env.magFilter = THREE.LinearFilter; env.flipY = true; env.needsUpdate = true; scene.environment = env; scene.environmentIntensity = 1.0;
  const sun = new THREE.DirectionalLight(new THREE.Color(1, .925, .82), 4.9); sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096); sun.shadow.bias = -.00015; sun.shadow.normalBias = .013; sun.shadow.radius = 2.2; sun.shadow.camera.layers.set(1); scene.add(sun, sun.target);

  // surfaces share one shader: world-space textures, tangent-space normals built from the face direction
  const surf = (col, nr, uvN, tN, bN, o = {}) => {
    const m = new THREE.MeshPhysicalNodeMaterial(); const c = texture(col, uvN).rgb, n = texture(nr, uvN); const k = o.k ?? 1; const t = n.xy.mul(2).sub(1).mul(k); const nz = max(.1, float(1).sub(t.dot(t))).sqrt();
    let N = normalize(normalWorld.mul(nz).add(tN.mul(t.x)).add(bN.mul(t.y))); m.normalNode = normalize(cameraViewMatrix.mul(vec4(N, 0)).xyz);
    m.colorNode = o.color ? o.color(c, n) : c; m.roughnessNode = o.rough ? o.rough(n.z) : n.z; m.metalnessNode = float(0); if (o.ao) m.aoNode = o.ao; if (o.emi) m.emissiveNode = o.emi(m.colorNode); return m;
  };
  const p = positionWorld, X = vec3(1, 0, 0), Y = vec3(0, 1, 0), Z = vec3(0, 0, 1);
  const deckCol = c => mix(vec3(c.dot(vec3(.333))), c, .62).mul(vec3(1.22, 1.20, 1.18));
  const deckM = surf(deckC, deckN, p.xz.mul(vec2(1, 1)).div(3.0), X, Z.negate(), { color: deckCol, rough: r => r.mul(.75).add(.05), k: .9 });
  const mesh = (g, m, cast = true) => { const o = new THREE.Mesh(g, m); o.receiveShadow = true; o.castShadow = cast; if (cast) o.layers.enable(1); scene.add(o); return o; };
  const plane = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2); const deck = [0, 1, 2, 3].map(() => mesh(plane, deckM, false));
  // pit shell
  const deep = clamp(p.y.negate().div(uD), 0, 1); const openAO = float(1).sub(deep.mul(.45));
  const poolO = { rough: r => r, ao: openAO, k: 1, emi: c => c.mul(vec3(.05, .055, .05)).mul(openAO) };
  const pf = mesh(plane, surf(poolC, poolN, p.xz.div(.8), X, Z.negate(), poolO), false), wx = surf(poolC, poolN, vec2(p.z, p.y).div(.8), Z, Y, { ...poolO }), wz = surf(poolC, poolN, vec2(p.x, p.y).div(.8), X, Y, { ...poolO });
  const vp = new THREE.PlaneGeometry(1, 1); const walls = [mesh(vp, wx), mesh(vp, wx), mesh(vp, wz), mesh(vp, wz)]; walls[0].rotation.y = Math.PI / 2; walls[1].rotation.y = -Math.PI / 2; walls[3].rotation.y = Math.PI;
  // coping stones: a softly rounded lip around the edge
  const lip = (() => { const s = new THREE.Shape(); s.moveTo(-.34, -.06); s.lineTo(-.34, .012); s.quadraticCurveTo(-.34, .022, -.33, .022); s.lineTo(-.022, .022); s.quadraticCurveTo(.012, .022, .012, -.012); s.lineTo(.012, -.05); s.quadraticCurveTo(.012, -.06, .002, -.06); s.closePath(); return new THREE.ExtrudeGeometry(s, { depth: 1, bevelEnabled: false, curveSegments: 6 }).translate(0, 0, -.5); })();
  const lipM = surf(wallC, wallN, p.xz.div(1.3), X, Z.negate(), { color: c => c.mul(vec3(1.24, 1.19, 1.10)), rough: r => r.mul(.4).add(.3), k: .35 }); const lips = [0, 1, 2, 3].map(() => mesh(lip, lipM)); lips[0].rotation.y = 0; lips[1].rotation.y = Math.PI; lips[2].rotation.y = -Math.PI / 2; lips[3].rotation.y = Math.PI / 2;
  // ladder
  const chrome = new THREE.MeshPhysicalNodeMaterial({ color: 0xd8dcdf, metalness: 1, roughness: .16 }); const ladder = new THREE.Group(); scene.add(ladder);
  for (const s of [-.26, .26]) { const c = new THREE.CatmullRomCurve3([[s, 0, .42], [s, .55, .42], [s, .80, .30], [s, .84, .12], [s, .72, -.06], [s, .3, -.09], [s, -1.3, -.09]].map(v => new THREE.Vector3(...v))); const m = new THREE.Mesh(new THREE.TubeGeometry(c, 48, .021, 14), chrome); m.castShadow = m.receiveShadow = true; m.layers.enable(1); ladder.add(m); const f = new THREE.Mesh(new THREE.CylinderGeometry(.045, .05, .014, 24), chrome); f.position.set(s, .007, .42); ladder.add(f); }
  for (let i = 0; i < 4; i++) { const m = new THREE.Mesh(new THREE.BoxGeometry(.52, .022, .075), chrome); m.position.set(0, -.28 - i * .29, -.09); m.castShadow = true; m.layers.enable(1); ladder.add(m); }
  // courtyard walls, in the spirit of Luis Barragan
  const paint = (r, g, b) => (c, n) => c.mul(1.66).pow(1.25).mul(vec3(r, g, b)); const wallMat = (axis, col) => surf(wallC, wallN, axis === 'x' ? vec2(p.z, p.y).div(3.2) : vec2(p.x, p.y).div(3.2), axis === 'x' ? Z : X, Y, { color: paint(...col), rough: r => clamp(r.add(.15), .7, 1), k: .8, ao: smoothstep(-.35, .9, p.y).mul(.35).add(.65) });
  const pinkX = wallMat('x', [.80, .20, .26]), pinkZ = wallMat('z', [.80, .20, .26]), cap = new THREE.MeshPhysicalNodeMaterial({ color: 0xc87a80, roughness: .9 });
  const box = (w, h, d, x, y, z, mx, mz) => { const o = mesh(new THREE.BoxGeometry(w, h, d), [mx, mx, cap, cap, mz, mz]); o.position.set(x, y, z); return o; };
  const [x0, x1, z0, z1] = YARD, WH = 4.6; box(.5, WH, z1 - z0 + 1, x0 - .25, WH / 2, (z0 + z1) / 2, pinkX, pinkZ); box(.5, WH, z1 - z0 + 1, x1 + .25, WH / 2, (z0 + z1) / 2, pinkX, pinkZ); box(x1 - x0 + 1, WH, .5, 0, WH / 2, z0 - .25, pinkX, pinkZ); box(x1 - x0 + 1, WH, .5, 0, WH / 2, z1 + .25, pinkX, pinkZ);
  const ochX = wallMat('x', [.96, .93, .86]), ochZ = wallMat('z', [.96, .93, .86]); box(9, 7.4, .6, 15.5, 3.7, z0 + 3.5, ochX, ochZ); box(.6, 6.2, 12, x0 + 2.4, 3.1, z0 + 9, wallMat('x', [.13, .25, .62]), wallMat('z', [.13, .25, .62]));

  // desk
  const D = desk.scene; D.traverse(o => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; o.layers.enable(1); o.material.map.anisotropy = aniso; } }); scene.add(D);
  // the big red button
  const btn = new THREE.Group(); btn.position.set(.62, .7875, .12); scene.add(btn);
  const steel = new THREE.MeshPhysicalNodeMaterial({ color: 0x9a9ea1, metalness: 1, roughness: .34 }), black = new THREE.MeshPhysicalNodeMaterial({ color: 0x141414, roughness: .55 }), yel = new THREE.MeshPhysicalNodeMaterial({ color: 0xe0a80c, roughness: .42, clearcoat: .5 }), red = new THREE.MeshPhysicalNodeMaterial({ color: 0xc00a08, roughness: .22, clearcoat: 1, clearcoatRoughness: .08 });
  const lathe = (pts, m) => { const o = new THREE.Mesh(new THREE.LatheGeometry(pts.map(a => new THREE.Vector2(...a)), 64), m); o.castShadow = o.receiveShadow = true; o.layers.enable(1); return o; };
  const bx = new THREE.Mesh(new (await import('three/addons/geometries/RoundedBoxGeometry.js')).RoundedBoxGeometry(.19, .055, .19, 4, .012), yel); bx.position.y = .0275; bx.castShadow = bx.receiveShadow = true; bx.layers.enable(1); btn.add(bx, lathe([[.0, .055], [.074, .055], [.076, .058], [.076, .066], [.071, .070], [.064, .070], [.062, .066], [0, .066]], steel));
  const cap2 = lathe([[.058, .060], [.060, .064], [.060, .082], [.056, .092], [.045, .099], [.028, .103], [0, .1045]], red); btn.add(cap2);
  // oak stand the sample banana rests on
  const wood = new THREE.MeshPhysicalNodeMaterial({ color: 0x6b4425, roughness: .5, clearcoat: .25 }); const stand = lathe([[0, 0], [.10, 0], [.104, .004], [.104, .014], [.099, .019], [.03, .021], [.026, .03], [.024, .06], [.034, .069], [.040, .074], [.036, .078], [0, .074]], wood); stand.position.set(.05, .7875, .06); scene.add(stand);
  // chalkboard
  const Bd = board.scene; Bd.position.set(1.72, 0, .02); Bd.rotation.y = -.30; Bd.traverse(o => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; o.layers.enable(1); } }); scene.add(Bd);
  const cv = new OffscreenCanvas(1024, 1508); cv.getContext('2d', { willReadFrequently: true }); const ct = new THREE.DataTexture(new Uint8Array(1024 * 1508 * 4), 1024, 1508); ct.flipY = true; ct.generateMipmaps = true; ct.minFilter = THREE.LinearMipmapLinearFilter; ct.magFilter = THREE.LinearFilter; ct.needsUpdate = true; ct.colorSpace = THREE.SRGBColorSpace; ct.anisotropy = aniso;
  const chalkM = new THREE.MeshStandardNodeMaterial({ map: ct, transparent: true, roughness: 1, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }); const face = new THREE.Mesh(new THREE.PlaneGeometry(.769, 1.1347), chalkM); face.position.set(.0135, .881, .1805); face.rotation.x = -.2095; face.receiveShadow = true; Bd.add(face); face.translateZ(.0022);

  function setPit() {
    const { cx, cz, hx, hz, d } = pit; uPit.value.set(cx, hx, cz, hz); uD.value = d; const X0 = x0 - .3, X1 = x1 + .3, Z0 = z0 - .3, Z1 = z1 + .3, a = cx - hx, b = cx + hx, c = cz - hz, e = cz + hz;
    const put = (m, xa, xb, za, zb) => { m.scale.set(xb - xa, 1, zb - za); m.position.set((xa + xb) / 2, 0, (za + zb) / 2); }; put(deck[0], X0, X1, e, Z1); put(deck[1], X0, X1, Z0, c); put(deck[2], X0, a, c, e); put(deck[3], b, X1, c, e);
    pf.scale.set(2 * hx, 1, 2 * hz); pf.position.set(cx, -d, cz); walls[0].position.set(a, -d / 2, cz); walls[0].scale.set(2 * hz, d, 1); walls[1].position.set(b, -d / 2, cz); walls[1].scale.set(2 * hz, d, 1); walls[2].position.set(cx, -d / 2, c); walls[2].scale.set(2 * hx, d, 1); walls[3].position.set(cx, -d / 2, e); walls[3].scale.set(2 * hx, d, 1);
    lips[0].position.set(a, 0, cz); lips[0].scale.z = 2 * hz + .68; lips[1].position.set(b, 0, cz); lips[1].scale.z = 2 * hz + .68; lips[2].position.set(cx, 0, c); lips[2].scale.z = 2 * hx + .024; lips[3].position.set(cx, 0, e); lips[3].scale.z = 2 * hx + .024; ladder.position.set(b - .75, 0, e);
  }
  setPit();
  return { pit, setPit, sun, uPit, uD, cv, ct, btn: cap2, stand, D, Bd, face, desk: [[0, .39, 0], [1.0, .397, .455]], sky };
}
