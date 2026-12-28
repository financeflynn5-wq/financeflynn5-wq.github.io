// Hut 11A: a plain painted-brick room, blackout up, lamps on. Only here to hold the machine.
import * as THREE from 'three';
import * as T from './tex.js';
import { M4, box, rbox, cyl, cylZ, cylX, lathe, tube, extrude, Builder, metricUV, screwGeo } from './kit.js';

export const ROOM = { x0: -4.2, x1: 4.0, z0: -3.1, z1: 3.9, h: 2.85 };
const V2 = (x, y = x) => new THREE.Vector2(x, y);

export function buildRoom(scene, mats, loader) {
  const R = ROOM, g = new THREE.Group(); scene.add(g);
  const tex = (f, srgb, k) => { const t = loader.load('tex/' + f + '.jpg'); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = T.ANISO; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.repeat.set(k, k); return t; };
  const S = THREE.MeshStandardMaterial, brick = { c: tex('brick_c', true, .62), n: tex('brick_n', false, .62), r: tex('brick_r', false, .62) };
  const wall = (color, rough, ns) => new S({ color, map: brick.c, normalMap: brick.n, normalScale: V2(ns), roughnessMap: brick.r, roughness: rough });
  mats.wallTop = wall(0xb9a983, .95, .75); mats.wallLow = wall(0x1f3a2b, .62, .75); mats.wallBand = new S({ color: 0x0c0d0b, roughness: .4 });
  const lino = { c: tex('lino_c', true, .8), n: tex('lino_n', false, .8), r: tex('lino_r', false, .8) };
  mats.floor = new THREE.MeshPhysicalMaterial({ color: 0x453a30, map: lino.c, normalMap: lino.n, normalScale: V2(.35), roughnessMap: lino.r, roughness: .62, clearcoat: .22, clearcoatRoughness: .42 });
  mats.wood = new S({ map: tex('wood_c', true, 1.1), normalMap: tex('wood_n', false, 1.1), roughnessMap: tex('wood_r', false, 1.1), roughness: .85, normalScale: V2(.6) });
  mats.ceil = new S({ color: 0x9c927c, roughness: .95 }); mats.cloth = new S({ color: 0x0b0b0e, roughness: 1 }); mats.enamel = new THREE.MeshPhysicalMaterial({ color: 0x0f3324, roughness: .22, clearcoat: 1, side: THREE.DoubleSide });
  mats.enamelIn = new S({ color: 0xf6efdd, roughness: .5, emissive: 0xffd9a0, emissiveIntensity: 1.1, side: THREE.BackSide }); mats.bulb = new THREE.MeshBasicMaterial({ color: new THREE.Color(9, 6.6, 3.9) });
  mats.greyPaint = new S({ color: 0x3c443d, roughness: .5, metalness: .25 }); mats.firered = new S({ color: 0x7c0d0b, roughness: .42 });

  // scuffs and seams in the linoleum
  { const c = T.canvas(1024, 1024), q = c.getContext('2d'); q.fillStyle = '#fff'; q.fillRect(0, 0, 1024, 1024);
    for (let i = 0; i < 260; i++) { const x = T.rnd() * 1024, y = T.rnd() * 1024, a = T.rnd() * 7, l = 10 + T.rnd() * 60; q.strokeStyle = `rgba(20,14,10,${T.rnd() * .12})`; q.lineWidth = 1 + T.rnd() * 2; q.beginPath(); q.moveTo(x, y); q.quadraticCurveTo(x + Math.cos(a) * l * .5 + 4, y + Math.sin(a) * l * .5, x + Math.cos(a) * l, y + Math.sin(a) * l); q.stroke(); }
    for (let i = 0; i < 40; i++) { const x = 512 + (T.rnd() - .5) * 700, y = 512 + (T.rnd() - .5) * 700, r = 40 + T.rnd() * 160, k = q.createRadialGradient(x, y, 0, x, y, r); k.addColorStop(0, `rgba(60,40,25,${T.rnd() * .13})`); k.addColorStop(1, 'rgba(0,0,0,0)'); q.fillStyle = k; q.fillRect(0, 0, 1024, 1024); }
    q.strokeStyle = 'rgba(0,0,0,.55)'; q.lineWidth = 1.6; for (const x of [230, 478, 730, 978]) { q.beginPath(); q.moveTo(x, 0); q.lineTo(x, 1024); q.stroke(); }
    const ao = q.createRadialGradient(525, 455, 90, 525, 455, 230); ao.addColorStop(0, 'rgba(0,0,0,.35)'); ao.addColorStop(1, 'rgba(0,0,0,0)'); q.fillStyle = ao; q.fillRect(0, 0, 1024, 1024);
    const t = T.canvasTex(c, false, false); t.channel = 1; mats.floor.aoMap = t; mats.floor.aoMapIntensity = 1;
    mats.floor.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb *= texture2D(aoMap, vAoMapUv).r;'); };
  }
  const fw = R.x1 - R.x0, fd = R.z1 - R.z0, fg = new THREE.PlaneGeometry(fw, fd).rotateX(-Math.PI / 2); fg.setAttribute('uv1', fg.attributes.uv.clone()); { const p = fg.attributes.position, u = fg.attributes.uv; for (let i = 0; i < 4; i++) u.setXY(i, p.getX(i), p.getZ(i)); }
  const floor = new THREE.Mesh(fg, mats.floor); floor.position.set((R.x0 + R.x1) / 2, 0, (R.z0 + R.z1) / 2); floor.receiveShadow = true; g.add(floor);

  const b = new Builder(), side = (w, h, y, mat, m) => b.add(mat, metricUV(new THREE.PlaneGeometry(w, h)), m.clone().multiply(M4(0, y, 0)));
  const cx = (R.x0 + R.x1) / 2, cz = (R.z0 + R.z1) / 2, split = 1.32;
  for (const [w, m] of [[fw, M4(cx, 0, R.z0)], [fw, M4(cx, 0, R.z1, 0, Math.PI, 0)], [fd, M4(R.x0, 0, cz, 0, Math.PI / 2, 0)], [fd, M4(R.x1, 0, cz, 0, -Math.PI / 2, 0)]]) {
    side(w, split, split / 2, 'wallLow', m); side(w, R.h - split, (R.h + split) / 2, 'wallTop', m);
    b.add('wallBand', box(w, .022, .006), m.clone().multiply(M4(0, split, .003))); b.add('wallBand', rbox(w, .14, .022, .004), m.clone().multiply(M4(0, .07, .011)));
  }
  b.add('ceil', metricUV(new THREE.PlaneGeometry(fw, fd)), M4(cx, R.h, cz, Math.PI / 2, 0, 0));
  for (const z of [-2.0, -.1, 1.8, 3.4]) b.at('ceil', rbox(fw, .16, .11, .006), cx, R.h - .08, z);
  // conduit and pipes
  for (const [y, r] of [[2.62, .021], [2.55, .012], [2.50, .012]]) { b.at('greyPaint', cylX(r, fw, 14), cx, y, R.z0 + .05); b.at('greyPaint', cylZ(r, r, fd, 14), R.x0 + .05, y - .02, cz); }
  for (let x = R.x0 + .5; x < R.x1; x += 1.1) b.at('iron', rbox(.03, .17, .035, .004), x, 2.56, R.z0 + .035);
  b.at('greyPaint', cyl(.021, .021, R.h, 14), R.x0 + .06, R.h / 2, R.z0 + .10);
  // steel mains box on the rear wall, conduit up to the lamps
  b.at('greyPaint', rbox(.36, .50, .14, .012), 2.95, 1.55, R.z0 + .08); b.at('black', rbox(.05, .11, .05, .006), 3.10, 1.62, R.z0 + .17); b.at('greyPaint', cyl(.012, .012, 1.0, 10), 2.95, 2.3, R.z0 + .05);
  // blackout windows on the front wall
  for (const x of [-2.0, 1.2]) {
    b.at('wood', rbox(1.36, .06, .10, .006), x, 1.42, R.z1 - .05); b.at('wood', rbox(1.36, .07, .06, .006), x, 2.42, R.z1 - .03);
    const c = new THREE.PlaneGeometry(1.36, .98, 90, 6), p = c.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getX(i) * 34 + Math.sin(p.getX(i) * 9)) * .016 + .012); c.computeVertexNormals(); b.add('cloth', c, M4(x, 1.94, R.z1 - .06, 0, Math.PI, 0));
  }
  // door on the left wall
  b.at('wood', rbox(.05, 2.06, .92, .006), R.x0 + .035, 1.03, 3.05); for (const z of [2.56, 3.54]) b.at('ceil', rbox(.07, 2.14, .08, .006), R.x0 + .035, 1.07, z); b.at('ceil', rbox(.07, .09, 1.06, .006), R.x0 + .035, 2.12, 3.05); b.at('brass', new THREE.SphereGeometry(.028, 20, 14), R.x0 + .10, 1.0, 2.70); for (const y of [.55, 1.5]) b.at('wood', rbox(.016, .62, .60, .008), R.x0 + .062, y, 3.05);
  // cast iron radiator under a window
  for (let i = 0; i < 13; i++) b.at('ivory', rbox(.046, .62, .14, .022, 3), 1.2 + (i - 6) * .058, .43, R.z1 - .12);
  b.at('greyPaint', cyl(.014, .014, .3, 10), .80, .15, R.z1 - .12);
  // sand bucket
  b.at('firered', lathe([[.0, .0], [.105, 0], [.145, .25], [.150, .252], [.140, .25], [.10, .02]], 32).rotateX(-Math.PI / 2), 3.62, 0, -2.72); b.at('steel', tube([[3.475, .25, -2.72], [3.50, .36, -2.72], [3.62, .41, -2.72], [3.74, .36, -2.72], [3.765, .25, -2.72]], .004, 24, 6));

  // work table along the right wall, with chairs
  const tab = (x, z, w, d) => { b.at('wood', rbox(w, .035, d, .005), x, .765, z); b.at('wood', rbox(w - .10, .09, .022, .003), x, .70, z - d / 2 + .06); b.at('wood', rbox(w - .10, .09, .022, .003), x, .70, z + d / 2 - .06); for (const s of [-1, 1]) { b.at('wood', rbox(.022, .09, d - .1, .003), x + s * (w / 2 - .06), .70, z); for (const q of [-1, 1]) b.at('wood', rbox(.06, .75, .06, .004), x + s * (w / 2 - .06), .375, z + q * (d / 2 - .06)); } };
  tab(3.52, .30, .78, 2.0); tab(3.52, 2.45, .78, 1.7);
  const chair = (x, z, ry) => { const m = M4(x, 0, z, 0, ry, 0), a = (geo, ...p) => b.add('wood', geo, m.clone().multiply(M4(...p))); a(rbox(.42, .028, .40, .012, 3), 0, .455, 0); for (const s of [-1, 1]) { a(rbox(.034, .45, .034, .004), s * .17, .225, -.16); a(rbox(.034, .92, .034, .004), s * .17, .46, .175); a(rbox(.018, .03, .30, .003), s * .17, .2, 0); } for (const y of [.62, .74, .87]) a(rbox(.32, .055, .014, .004), 0, y, .178); };
  chair(2.86, .46, 1.45); chair(2.80, 2.30, 1.75);
  // tea, papers, telephone
  b.at('ivory', lathe([[0, 0], [.036, 0], [.040, .008], [.042, .088], [.039, .088], [.037, .012], [0, .010]], 32).rotateX(-Math.PI / 2), 3.36, .783, 1.12); b.at('ivory', new THREE.TorusGeometry(.024, .0055, 10, 20, Math.PI * 1.1).rotateZ(-Math.PI / 2 - .1), 3.36 + .041, .828, 1.12); b.at('iron', cyl(.0375, .0375, .001, 28), 3.36, .858, 1.12);
  for (let i = 0; i < 5; i++) b.at('paper', box(.21, .0012, .297), 3.42 + i * .004, .784 + i * .0013, 3.02 + i * .003, 0, .1 + i * .05, 0);
  b.at('black', extrude((() => { const s = new THREE.Shape(); s.moveTo(-.09, 0); s.lineTo(.09, 0); s.quadraticCurveTo(.075, .05, .045, .085); s.lineTo(-.045, .085); s.quadraticCurveTo(-.075, .05, -.09, 0); return s; })(), .13, .008), 3.74, .788, 3.02, 0, -Math.PI / 2 - .3, 0); b.at('black', tube([[3.66, .895, 2.94], [3.67, .915, 2.99], [3.69, .915, 3.07], [3.70, .895, 3.12]], .015, 20, 10));
  // duckboard strip so the operators are off the cold floor
  b.build(mats, g);

  // enamel pendant lamps
  const lamps = [[-.95, 2.30, 1.42], [1.0, 2.30, 1.42], [-.35, 2.30, -1.32], [3.1, 2.12, 1.35], [-2.55, 2.22, 1.0]], lb = new Builder();
  for (const [x, y, z] of lamps) {
    lb.at('enamel', lathe([[.034, .150], [.050, .135], [.075, .112], [.130, .080], [.185, .030], [.200, .004], [.203, 0]], 56).rotateX(-Math.PI / 2), x, y, z); lb.at('enamelIn', lathe([[.030, .140], [.072, .108], [.126, .077], [.180, .028], [.198, .002]], 56).rotateX(-Math.PI / 2), x, y, z);
    lb.at('brass', cyl(.022, .026, .06, 20), x, y + .17, z); lb.at('black', cyl(.004, .004, 2.85 - y - .2, 8), x, (R.h + y + .2) / 2, z); lb.at('black', cyl(.045, .05, .03, 24), x, R.h - .015, z);
    lb.at('bulb', new THREE.SphereGeometry(.032, 20, 14), x, y + .055, z);
  }
  const lm = lb.build(mats, g); for (const k of ['enamelIn', 'bulb', 'enamel']) lm[k].castShadow = false;

  const warm = 0xffe4c4, lights = [];
  const spot = (x, y, z, tx, ty, tz, i, ang, shadow, size = 2048) => { const l = new THREE.SpotLight(warm, i, 0, ang, .75, 1.9); l.position.set(x, y, z); l.target.position.set(tx, ty, tz); g.add(l, l.target); if (shadow) { l.castShadow = true; l.shadow.mapSize.set(size, size); l.shadow.bias = -.00025; l.shadow.normalBias = .004; l.shadow.radius = 3.5; l.shadow.camera.near = .12; l.shadow.camera.far = 6; } lights.push(l); return l; };
  spot(-.95, 2.28, 1.42, -.80, .40, .75, 19, 1.16, true); spot(1.0, 2.28, 1.42, .85, .40, .75, 19, 1.16, true); spot(-.35, 2.28, -1.32, -.30, .40, -.85, 14, 1.14, true); spot(3.1, 2.10, 1.35, 3.3, .7, 1.3, 17, 1.12, true, 1024); spot(-2.55, 2.20, 1.0, -3.2, .8, .2, 24, 1.12, true, 1024);
  // light bounced back off floor and cream walls
  g.add(new THREE.HemisphereLight(0xfff3e0, 0x7a6450, 2.0));
  const bounce = (x, y, z, i, d) => { const p = new THREE.PointLight(0xffe4c4, i, d, 2); p.position.set(x, y, z); g.add(p); }; bounce(3.1, 2.55, -.9, 8, 5); bounce(-.4, .8, -2.6, 1.6, 4);
  // faint cones in the dusty air
  const cone = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { k: { value: .05 } }, vertexShader: 'varying float h; varying vec3 n, v; void main(){ h = uv.y; vec4 p = modelViewMatrix * vec4(position, 1.); v = normalize(-p.xyz); n = normalize(normalMatrix * normal); gl_Position = projectionMatrix * p; }', fragmentShader: 'uniform float k; varying float h; varying vec3 n, v; void main(){ float e = pow(clamp(abs(dot(n, v)), .0001, 1.), 2.2); gl_FragColor = vec4(vec3(1., .78, .5) * k * e * pow(clamp(h, .0001, 1.), 1.7), 1.); }' });
  for (const [x, y, z] of lamps) { const m = new THREE.Mesh(new THREE.CylinderGeometry(.19, 1.25, 1.75, 48, 1, true), cone); m.position.set(x, y - .87, z); m.renderOrder = 5; g.add(m); }
  const N = 420, dp = new Float32Array(N * 3); for (let i = 0; i < N; i++) { dp[i * 3] = -3 + T.rnd() * 6.6; dp[i * 3 + 1] = .3 + T.rnd() * 2; dp[i * 3 + 2] = -2.8 + T.rnd() * 6; }
  const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.BufferAttribute(dp, 3));
  const dust = new THREE.Points(dg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { t: { value: 0 }, s: { value: 1 } }, vertexShader: 'uniform float t, s; varying float a; void main(){ vec3 p = position; p.x += sin(t*.11 + p.y*7.)*.12; p.y += sin(t*.07 + p.x*5.)*.10; p.z += cos(t*.09 + p.y*6.)*.12; vec4 q = modelViewMatrix * vec4(p,1.); a = .35 + .35*sin(t*.8 + position.x*40.); gl_PointSize = s * 2.6 / max(.3,-q.z); gl_Position = projectionMatrix * q; }', fragmentShader: 'varying float a; void main(){ float d = length(gl_PointCoord - .5); gl_FragColor = vec4(vec3(1.,.82,.58) * a * .30 * (1. - smoothstep(0.,.5,d)), 1.); }' })); dust.frustumCulled = false; g.add(dust);

  // blackboard, notices and a clock that keeps real time
  const bc = T.canvas(1536, 1024), bt = T.canvasTex(bc, true, false); const board = new THREE.Mesh(new THREE.PlaneGeometry(1.80, 1.20), new S({ map: bt, roughness: .88 })); board.position.set(R.x0 + .055, 1.62, 1.35); board.rotation.y = Math.PI / 2; board.receiveShadow = true; g.add(board);
  const fr = new Builder(); fr.at('wood', rbox(.05, 1.30, .06, .004), R.x0 + .035, 1.62, 1.35 - .93); fr.at('wood', rbox(.05, 1.30, .06, .004), R.x0 + .035, 1.62, 1.35 + .93); fr.at('wood', rbox(.05, .06, 1.92, .004), R.x0 + .035, 2.25, 1.35); fr.at('wood', rbox(.09, .04, 1.92, .004), R.x0 + .055, .995, 1.35); fr.at('ivory', cylZ(.006, .006, .07, 10), R.x0 + .085, 1.022, 1.0); fr.at('ivory', cylZ(.006, .006, .05, 10), R.x0 + .08, 1.022, 1.12, 0, .5, 0); fr.build(mats, g);
  const notice = (w, h, x, y, z, ry, draw) => { const c = T.canvas(Math.round(w * 1400), Math.round(h * 1400)), q = c.getContext('2d'); q.fillStyle = '#e3d6b4'; q.fillRect(0, 0, c.width, c.height); draw(q, c.width, c.height); const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new S({ map: T.canvasTex(c, true, false), roughness: .92 })); m.position.set(x, y, z); m.rotation.y = ry; m.receiveShadow = true; g.add(m); return m; };
  const F = '"Cabin","Gill Sans",Arial,sans-serif';
  notice(.42, .60, -2.95, 1.75, R.z0 + .012, 0, (q, w, h) => { q.fillStyle = '#7f1512'; q.fillRect(0, 0, w, h * .30); q.fillStyle = '#efe5c8'; q.textAlign = 'center'; q.font = `700 88px ${F}`; q.fillText('DO NOT', w / 2, h * .13); q.fillText('TALK', w / 2, h * .245); q.fillStyle = '#1d1a16'; q.font = `600 40px ${F}`; ['AT MEALS', 'IN THE TRANSPORT', 'IN THE BILLET', 'BY YOUR OWN FIRESIDE'].forEach((t, i) => q.fillText(t, w / 2, h * (.42 + i * .10))); q.font = `400 30px ${F}`; q.fillText('about anything you see in this hut', w / 2, h * .90); });
  notice(.52, .36, 2.05, 1.72, R.z0 + .012, 0, (q, w, h) => { q.strokeStyle = '#1d1a16'; q.lineWidth = 6; q.strokeRect(16, 16, w - 32, h - 32); q.fillStyle = '#1d1a16'; q.textAlign = 'center'; q.font = `700 54px ${F}`; q.fillText('DRUM COLOURS', w / 2, 84); q.textAlign = 'left'; q.font = `600 34px ${F}`;
    [['I', 'RED', '#a01010'], ['II', 'MAROON', '#4b0f16'], ['III', 'GREEN', '#0d3d22'], ['IV', 'YELLOW', '#e0b400'], ['V', 'BROWN', '#8a3a14'], ['VI', 'COBALT', '#0f3fa0'], ['VII', 'JET BLACK', '#0c0c0d'], ['VIII', 'SILVER', '#aab0b4']].forEach(([a, n, c], i) => { const x = i < 4 ? 60 : w / 2 + 14, y = 150 + (i % 4) * 78; q.fillStyle = c; q.beginPath(); q.arc(x + 22, y, 24, 0, 7); q.fill(); q.fillStyle = '#1d1a16'; q.fillText(`${a}  ${n}`, x + 62, y + 12); }); });
  const ck = notice(.34, .34, 0.05, 2.28, R.z1 - .05, Math.PI, () => {}); ck.visible = false;
  const cc = T.canvas(512, 512), ct = T.canvasTex(cc, true, false), face = new THREE.Mesh(new THREE.CircleGeometry(.155, 48), new S({ map: ct, roughness: .4 })); face.position.set(-.42, 2.18, R.z1 - .055); face.rotation.y = Math.PI; g.add(face); const rim = new Builder(); rim.at('wood', new THREE.TorusGeometry(.165, .020, 14, 56), -.42, 2.18, R.z1 - .05); rim.build(mats, g);
  let lastMin = -1;
  const clock = () => { const d = new Date(), k = d.getMinutes(); if (k === lastMin) return; lastMin = k; const q = cc.getContext('2d'); q.setTransform(1, 0, 0, 1, 0, 0); q.fillStyle = '#ece3cb'; q.fillRect(0, 0, 512, 512); q.translate(256, 256); q.fillStyle = q.strokeStyle = '#15130f'; q.textAlign = 'center'; q.textBaseline = 'middle'; q.font = `600 50px ${F}`; for (let i = 1; i <= 12; i++) { const a = i / 6 * Math.PI - Math.PI / 2; q.fillText(['', 'I', 'II', 'III', 'IIII', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'][i], Math.cos(a) * 196, Math.sin(a) * 196); } for (let i = 0; i < 60; i++) { const a = i / 30 * Math.PI; q.lineWidth = i % 5 ? 2 : 6; q.beginPath(); q.moveTo(Math.cos(a) * 244, Math.sin(a) * 244); q.lineTo(Math.cos(a) * 234, Math.sin(a) * 234); q.stroke(); } const h = (a, l, w) => { q.lineWidth = w; q.lineCap = 'round'; q.beginPath(); q.moveTo(-Math.cos(a) * 26, -Math.sin(a) * 26); q.lineTo(Math.cos(a) * l, Math.sin(a) * l); q.stroke(); }; h((d.getHours() % 12 + k / 60) / 6 * Math.PI - Math.PI / 2, 118, 14); h(k / 30 * Math.PI - Math.PI / 2, 178, 8); q.beginPath(); q.arc(0, 0, 13, 0, 7); q.fill(); ct.needsUpdate = true; };
  return { group: g, lights, dust, board: { c: bc, t: bt }, clock, cone };
}
