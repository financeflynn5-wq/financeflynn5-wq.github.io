// The things that stood round a Bombe: the drum rack, the checking machine and the Typex.
import * as THREE from 'three';
import { AZ, L, WHEELS, WHEEL_NAMES, mod } from './enigma.js';
import * as T from './tex.js';
import { M4, box, rbox, cyl, cylZ, cylX, lathe, tube, extrude, Builder, screwGeo, place } from './kit.js';
import { DrumSet, letterAngle, DRUM_D } from './machine.js';

export class Rack {
  constructor(scene, mats) {
    this.root = new THREE.Group(); this.root.position.set(-3.93, 0, -1.05); this.root.rotation.y = Math.PI / 2; scene.add(this.root);
    const b = new Builder(), lab = this.labels = new T.Labels(1024), W = 1.42; this.rows = [];
    for (const x of [-W / 2, W / 2]) { b.at('greyPaint', rbox(.035, 1.86, .035, .003), x, .93, .17); b.at('greyPaint', rbox(.035, 1.86, .035, .003), x, .93, -.17); b.at('greyPaint', rbox(.03, .03, .34, .003), x, 1.80, 0); b.at('greyPaint', rbox(.03, .03, .34, .003), x, .30, 0); }
    this.drums = new DrumSet(72, this.root, mats); let n = 0; this.spots = [];
    WHEEL_NAMES.forEach((w, r) => {
      const y = 1.70 - r * .180; b.at('greyPaint', rbox(W, .018, .30, .003), 0, y - .078, 0, .16); b.at('greyPaint', rbox(W, .034, .006, .002), 0, y - .084, .152);
      lab.add(`${w}   ${WHEELS[w].name.toUpperCase()}`, { w: 330, h: 46, px: 30 }, M4(-.52, y - .085, .1562), .23, .032);
      for (let i = 0; i < 9; i++) { const m = M4(-.56 + i * .140, y + .002, -.012, -.16, 0, (T.rnd() - .5) * .3); this.drums.set(n, m, letterAngle(T.rnd() * 26), 0); this.drums.colour(n, WHEELS[w].colour); this.spots.push(m); n++; }
      this.rows.push({ wheel: w, y });
    });
    b.build(mats, this.root); this.root.add(lab.mesh(new THREE.MeshStandardMaterial({ roughness: .5, polygonOffset: true, polygonOffsetFactor: -2 })));
  }
}

export class Checker {
  constructor(scene, mats) {
    this.mats = mats; this.root = new THREE.Group(); this.root.position.set(3.50, .784, .18); this.root.rotation.y = -Math.PI / 2; scene.add(this.root);
    const b = new Builder(), lab = new T.Labels(1024), W = .66;
    const s = new THREE.Shape(); s.moveTo(-.21, 0); s.lineTo(-.21, .055); s.lineTo(-.155, .085); s.lineTo(-.085, .115); s.lineTo(.13, .235); s.lineTo(.21, .235); s.lineTo(.21, 0); s.closePath();
    b.at('satin', extrude(s, W, .002), -W / 2, 0, 0, 0, Math.PI / 2, 0);     // side profile; +z is toward the operator
    const tilt = Math.atan2(.12, .215); this.tilt = tilt; const face = (x, u, out = 0) => M4(x, .175, -.0225, -(Math.PI / 2 - tilt), 0, 0).multiply(M4(0, u, out + .002));
    this.face = face; this.drums = new DrumSet(4, this.root, mats); this.dx = [-.234, -.078, .078, .234]; this.order = [null, null, null]; this.set = [25, 25, 25]; this.ring = [25, 25, 25];
    this.dummy = new DrumSet(1, this.root, mats, 'dummy'); this.dummy.colour(0, 0x8a6a2a); this.dummy.set(0, face(this.dx[0], .006, -.044), 0, 0);
    for (const x of this.dx) b.add('chrome', rbox(.010, .020, .004, .001), face(x + .058, .060, .012).multiply(M4(0, 0, 0, 0, 0, -.78)));
    for (const [x, u] of [[-.31, .112], [-.10, .112], [.10, .112], [.31, .112], [-.31, -.108], [.31, -.108]]) b.add('alu', screwGeo(.004, .002), face(x, u));
    const low = (x, y0) => M4(x, .100, .120, -(Math.PI / 2 - Math.atan2(.030, .070)), 0, 0).multiply(M4(0, y0, .0022)), keyRow = (x, y0 = 0) => M4(x, .070, .1825, -(Math.PI / 2 - Math.atan2(.030, .055)), 0, 0).multiply(M4(0, y0, .0022));
    b.add('black', rbox(.61, .022, .002, .0008), low(0, 0)); this.lamps = []; this.keys = []; this.keyMat = new THREE.MeshStandardMaterial({ color: 0x08080a, roughness: .8 }); this.kx = i => (i - 12.5) * .0232;
    for (let i = 0; i < 26; i++) {
      b.add('alu', new THREE.TorusGeometry(.0076, .0012, 8, 20), low(this.kx(i), 0));
      const m = new THREE.Mesh(new THREE.CircleGeometry(.0072, 20), new THREE.MeshStandardMaterial({ color: 0x2a2117, roughness: .25, emissive: 0xffc56a, emissiveIntensity: 0 })); m.applyMatrix4(low(this.kx(i), 0).multiply(M4(0, 0, .0012))); this.root.add(m); this.lamps.push(m);
      const c = T.canvas(64, 64), g = c.getContext('2d'); g.fillStyle = '#fff'; g.font = '700 44px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(AZ[i], 32, 35); const lt = new THREE.Mesh(new THREE.PlaneGeometry(.0125, .0125), new THREE.MeshBasicMaterial({ map: T.canvasTex(c, true, false), transparent: true, color: 0x9a8a6c, polygonOffset: true, polygonOffsetFactor: -4 })); lt.applyMatrix4(low(this.kx(i), 0).multiply(M4(0, 0, .0018))); this.root.add(lt); m.userData.letter = lt;
      const k = new THREE.Group(); k.applyMatrix4(keyRow(this.kx(i))); this.root.add(k); const cap = new THREE.Mesh(rbox(.0205, .026, .011, .0025), this.keyMat); cap.position.z = .004; cap.castShadow = true; k.add(cap); this.keys.push(k); k.userData.z = cap;
      const kl = new THREE.Mesh(new THREE.PlaneGeometry(.018, .018), new THREE.MeshBasicMaterial({ map: lt.material.map, transparent: true, color: 0xe8dfc8 })); kl.position.z = .0056; cap.add(kl);
    }
    this.plates = this.dx.slice(1).map((x, r) => { const c = T.canvas(220, 56), t = T.canvasTex(c, true, false), m = new THREE.Mesh(new THREE.PlaneGeometry(.082, .021), new THREE.MeshStandardMaterial({ map: t, roughness: .5 })); m.applyMatrix4(face(x, .094, .002)); this.root.add(m); return { c, t }; });
    lab.add('CHECKING MACHINE', { w: 420, h: 46, px: 30 }, face(-.234, .094, .001), .13, .0142); b.build(mats, this.root); this.root.add(lab.mesh(new THREE.MeshStandardMaterial({ roughness: .5, polygonOffset: true, polygonOffsetFactor: -2 })));
    this.glow = new THREE.PointLight(0xffc56a, 0, .5, 2); this.root.add(this.glow); this.lit = -1; this.refresh();
  }
  refresh() {
    for (let r = 0; r < 3; r++) {
      const w = this.order[r]; if (!w) this.drums.hide(r + 1); else { this.drums.colour(r + 1, WHEELS[w].colour); this.drums.set(r + 1, this.face(this.dx[r + 1], .006, -.044), letterAngle(this.set[r]), 0); }
      const { c, t } = this.plates[r], g = c.getContext('2d'); g.fillStyle = '#0c0c0d'; g.fillRect(0, 0, 220, 56); g.fillStyle = '#efe7d2'; g.font = '600 32px Arial'; g.textAlign = 'center'; g.fillText(`RING  ${AZ[this.ring[r]]}`, 110, 40); t.needsUpdate = true;
    }
  }
  press(i, lamp) { this.release(); this.down = i; this.keys[i].userData.z.position.z = -.001; this.lit = lamp; if (lamp >= 0) { const m = this.lamps[lamp]; m.material.emissiveIntensity = 5; m.userData.letter.material.color.set(0x201000); this.glow.position.setFromMatrixPosition(m.matrix).add(new THREE.Vector3(0, .05, .03)); this.glow.intensity = .06; } }
  release() { if (this.down !== undefined) this.keys[this.down].userData.z.position.z = .004; if (this.lit >= 0) { const m = this.lamps[this.lit]; m.material.emissiveIntensity = 0; m.userData.letter.material.color.set(0x9a8a6c); } this.lit = -1; this.down = undefined; this.glow.intensity = 0; }
}

export class Typex {
  constructor(scene, mats) {
    this.root = new THREE.Group(); this.root.position.set(3.50, .784, 2.32); this.root.rotation.y = -Math.PI / 2; scene.add(this.root);
    const b = new Builder(), lab = new T.Labels(1024), P = 'greyPaint';
    b.at(P, rbox(.56, .10, .52, .014, 4), 0, .055, 0); b.at(P, rbox(.54, .15, .27, .016, 4), 0, .165, -.115); b.at(P, rbox(.20, .070, .16, .012, 4), -.15, .265, -.12); b.at(P, rbox(.24, .060, .20, .012, 4), .13, .262, -.12);
    for (const x of [-.24, .24]) for (const z of [-.2, .2]) b.at('rubber', cyl(.018, .02, .012, 16), x, .004, z);
    for (const [x, z] of [[-.255, .235], [.255, .235], [-.255, .03], [.255, .03]]) b.at('alu', screwGeo(.005, .002).rotateX(-Math.PI / 2), x, .106, z);
    // printing heads and their tape spools
    for (const x of [-.15, .13]) { b.at('alu', cylX(.028, .05, 28), x, .318, -.10); b.at('oily', cylX(.031, .010, 28), x + .03, .318, -.10); b.at('chrome', rbox(.09, .006, .03, .002), x, .302, -.045); b.at('paper', cylX(.042, .016, 40), x - .055, .345, -.155); b.at('black', cylX(.046, .003, 40), x - .065, .345, -.155); b.at('black', cylX(.046, .003, 40), x - .045, .345, -.155); }
    // five drums under a hinged cover
    for (let i = 0; i < 5; i++) { b.at(i < 2 ? 'alu' : 'brass', cylX(.040, .018, 44), .055 + i * .036, .285, -.13); b.at('black', cylX(.036, .034, 44), .055 + i * .036, .285, -.13); }
    // plugboard on the front
    b.at('black', rbox(.46, .034, .006, .002), 0, .055, .262); for (let i = 0; i < 26; i++) { b.at('brass', cylZ(.0036, .0036, .008, 10), (i % 13 - 6) * .033, i < 13 ? .063 : .047, .264); }
    this.keys = [];  const rows = ['QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM'];
    rows.forEach((r, j) => [...r].forEach((ch, i) => { const g = new THREE.Group(), x = (i - (r.length - 1) / 2) * .044, z = .060 + j * .050, y = .118 - j * .006 + .012; g.position.set(x, y, z); this.root.add(g); const cap = new THREE.Mesh(lathe([[.0, .010], [.0125, .010], [.0145, .0085], [.0145, .004], [.012, 0]], 28).rotateX(-Math.PI / 2), mats.black); cap.castShadow = true; g.add(cap); b.at('chrome', cyl(.003, .003, .03, 8), x, y - .012, z); b.at('chrome', new THREE.TorusGeometry(.0145, .0012, 8, 28).rotateX(Math.PI / 2), x, y + .0065 - .0, z);
      lab.add(ch, { w: 60, h: 60, px: 42, bg: '#0c0c0d' }, M4(x, y + .0112, z, -Math.PI / 2, 0, 0), .0170, .0170); this.keys.push({ ch, g, y }); }));
    b.at('black', rbox(.22, .012, .022, .005), 0, .108, .210); b.at('chrome', cylX(.007, .05, 12), .30, .14, .02); b.at('black', new THREE.SphereGeometry(.014, 18, 12), .33, .14, .02);
    lab.add('TYPE X   MARK II', { w: 330, h: 50, px: 32 }, M4(.0, .165, .0215), .10, .015);
    b.build(mats, this.root); this.root.add(lab.mesh(new THREE.MeshStandardMaterial({ roughness: .5, polygonOffset: true, polygonOffsetFactor: -2 })));
    // paper tape: a strip that feeds out over the front and lies on the table
    const c = this.tc = T.canvas(2048, 48), t = this.tt = T.canvasTex(c, true, false); t.anisotropy = T.ANISO;
    const pts = [[-.110, .306, -.045], [-.06, .310, -.040], [.0, .303, -.010], [.06, .235, .035], [.13, .150, .055], [.215, .128, .10], [.285, .075, .19], [.31, .012, .285], [.26, .0035, .345], [.12, .0035, .36], [-.05, .0035, .352], [-.22, .0035, .342]].map(p => new THREE.Vector3(...p));
    const cu = new THREE.CatmullRomCurve3(pts), n = 220, Pn = [], U = [], I = []; for (let i = 0; i <= n; i++) { const p = cu.getPointAt(i / n), d = cu.getTangentAt(i / n), up = new THREE.Vector3(0, 1, 0), s = new THREE.Vector3().crossVectors(d, up).normalize().multiplyScalar(.0062); Pn.push(p.x - s.x, p.y - s.y, p.z - s.z, p.x + s.x, p.y + s.y, p.z + s.z); U.push(1 - i / n, 1, 1 - i / n, 0); if (i < n) I.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(Pn, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals(); const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: t, color: 0xc4bca8, roughness: .9, side: THREE.DoubleSide })); m.castShadow = m.receiveShadow = true; this.root.add(m); this.tape('');
  }
  tape(s) { const g = this.tc.getContext('2d'); g.fillStyle = '#efe6cd'; g.fillRect(0, 0, 2048, 48); g.fillStyle = '#1b1a22'; g.font = '700 38px "Courier Prime","Courier New",monospace'; g.textAlign = 'right'; g.textBaseline = 'middle'; g.fillText(s.slice(-72), 2030, 26); this.tt.needsUpdate = true; }
  key(ch, down) { const k = this.keys.find(k => k.ch === ch); if (k) k.g.position.y = k.y - (down ? .008 : 0); }
}

// One drum, taken to pieces in the hand
export class DrumStudy {
  constructor(mats, wheel) {
    const W = WHEELS[wheel], g = (this.root = new THREE.Group()); this.wheel = wheel; const parts = (this.parts = []);
    const part = (name, note, z) => { const p = new THREE.Group(); p.userData = { name, note, z }; g.add(p); parts.push(p); return p; };
    const one = new DrumSet(1, new THREE.Group(), mats); const G = DrumSet.geo, mesh = (geo, mat, to) => { const m = new THREE.Mesh(geo, mat); m.castShadow = true; to.add(m); return m; };
    const latch = part('Spring latch and hub', 'Squeeze the ears and the drum slides off its shaft', .115); mesh(G.latch, mats.chrome, latch); mesh(G.hub, mats.alu, latch);
    const face = part('Letter plate', 'Twenty-six letters, anticlockwise from A, read against the pointer at the upper right', .075); { const f = G.face.clone(); f.setAttribute('aBlur', new THREE.BufferAttribute(new Float32Array(f.attributes.position.count), 1)); const m = one.face.material.clone(); m.onBeforeCompile = one.face.material.onBeforeCompile; m.side = THREE.DoubleSide; mesh(f, m, face); }
    const shell = part(`Shell, painted ${W.name}`, `The colour tells the operator this is wheel ${wheel}`, .035); mesh(G.body, new THREE.MeshPhysicalMaterial({ color: W.colour, roughness: .3, clearcoat: 1, clearcoatRoughness: .08, side: THREE.DoubleSide }), shell);
    const core = part(`Wiring of wheel ${wheel}`, 'Two copies of the German wheel’s wiring: one for current going in, one for current coming back', -.012);
    const r4 = [.0520, .0450, .0376, .0302], bw = new Builder(), P = (r, i, z) => { const a = i / 26 * Math.PI * 2; return [Math.cos(a) * r, Math.sin(a) * r, z]; };
    for (let i = 0; i < 26; i++) { const j = W.fwd[i]; for (const [ra, rb, k, h] of [[r4[0], r4[2], 'red', .040], [r4[1], r4[3], 'orange', .052]]) { const a = P(ra, i, .012), c = P(rb, j, .012), mz = h - .010 + (i % 5) * .003; bw.at(k, tube([a, [a[0], a[1], .020], [a[0] * .92, a[1] * .92, mz], [(a[0] + c[0]) * .47, (a[1] + c[1]) * .47, mz + .004], [c[0] * 1.02, c[1] * 1.02, mz - .004], [c[0], c[1], .018], c], .00075, 26, 5)); } }
    bw.build(mats, core);
    const plate = part('Brush plate', '104 wire brushes in four rings of twenty-six sweep the commutator studs', -.075), bp = new Builder();
    bp.at('black', lathe([[.012, .006], [.0585, .006], [.0585, .012], [.012, .012]], 64)); bp.at('alu', lathe([[.0085, .002], [.018, .002], [.018, .014], [.0085, .014]], 40)); bp.at('cream', lathe([[.0590, .001], [.0604, .001], [.0604, .013], [.0590, .013]], 64));
    r4.forEach(r => { for (let i = 0; i < 26; i++) { const a = i / 26 * Math.PI * 2; bp.at('black', rbox(.0055, .0042, .006, .0006), Math.cos(a) * r, Math.sin(a) * r, .0045, 0, 0, a); bp.at('copper', cylZ(.0012, .0012, .003, 8), Math.cos(a) * r, Math.sin(a) * r, .001); for (let k = -1; k <= 1; k++) { const t = a - .05, u = a - .05 - .0098 / r * 1.1; bp.at('tin', tube([[Math.cos(t) * (r + k * .0006), Math.sin(t) * (r + k * .0006), .0025], [Math.cos((t + u) / 2) * (r + k * .0007), Math.sin((t + u) / 2) * (r + k * .0007), -.0002], [Math.cos(u) * (r + k * .0009), Math.sin(u) * (r + k * .0009), -.0040]], .00026, 5, 4)); } } });
    bp.build(mats, plate); g.traverse(o => { if (o.isMesh) o.frustumCulled = false; }); this.explode(0);
  }
  explode(v) { for (const p of this.parts) p.position.z = p.userData.z * v - DRUM_D / 2; }
}
