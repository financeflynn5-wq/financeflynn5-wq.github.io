// The rover: an open-topped four-wheeler with real long-travel suspension.
// Forces come from springs, dampers and tyres; the linkage you see is driven by them.
import * as THREE from 'three';
import { U, W, cast, depthOf, clamp, lerp, damp, smooth, GLASS_R, casters } from './core.js';
import { Kit, decal } from './build.js';
import { skinMat } from './models.js';
import * as T from './terrain.js';

const V3 = THREE.Vector3, WR = .47, TW = .35, TX = 1.0, ZF = 1.32, ZR = -1.24, L0 = .50, ATT = .16; // wheel radius, tread width, half track, axles, droop length, attach height
export const G = 5.4;
const IV = '#ebe4d4', OR = '#de5a1b', DK = '#2b2d31', GR = '#6b6f76', TAN = '#9a6f4a';

export function rigidMat(key = 'rig', extra = {}) {
  return skinMat({ key, side: THREE.DoubleSide, layer: 3, scale: 1.1, bump: .12, lum: 0, noground: false,
    color: `float gr=fbm3(vRest*vec3(2.2,3.,2.2)); float lo=smoothstep(.75,-.35,vRest.y+gr*.35-.15); vec3 pc=vCol.rgb*vCol.rgb; float sc=smoothstep(.62,.80,dl)*step(vMt,.2);
      pc=mix(pc,pc*.72,smoothstep(.45,.75,gr)*.5*step(vMt,.3)); pc=mix(pc,vec3(.34,.23,.16)*(.6+.6*dl),clamp(lo*(.25+.6*smoothstep(.35,.7,gr))*uDirt+smoothstep(.5,.95,vRN.y)*.10*uDirt,0.,.8)); pc=mix(pc,vec3(.23,.22,.21),sc*.22*uDirt); diffuseColor.rgb=pc; float dirtA=clamp(lo*uDirt,0.,1.);`,
    fpars: 'uniform float uDirt;', uniforms: { uDirt: { value: extra.dirt ?? 1 } }, env: 1.15,
    rough: 'mix(mix(mix(.34,.62,smoothstep(.2,.45,vMt)),.92,step(.6,vMt)*step(vMt,.9)),.30,step(.9,vMt))+.35*dirtA+.12*(dl-.5)', metal: 'step(.9,vMt)*(1.-dirtA*.8)', ...extra });
}
function wheelMat() { // spins and squashes in the vertex shader, so the contact patch stays put while the tread turns through it
  const u = { uSpin: { value: 0 }, uSq: { value: 0 }, uDirt: { value: .55 } };
  const def = `{ float c=cos(uSpin),s=sin(uSpin); mat3 R=mat3(1.,0.,0.,0.,c,s,0.,-s,c); transformed=R*position; float r=length(position.yz); float fl=${WR}-uSq; float k=smoothstep(.17,${WR},r); float under=max(0.,-transformed.y-fl*k-(1.-k)*9.); transformed.y+=under*k; transformed.x*=1.+under*1.5*k; transformed.z*=1.+under*.35*k; /* spokes buckle near the ground */ transformed.z+=sin((r-.2)*13.)*k*(1.-k)*uSq*1.8*smoothstep(0.,-.3,transformed.y); }`;
  const nrm = `{ float c=cos(uSpin),s=sin(uSpin); objectNormal=mat3(1.,0.,0.,0.,c,s,0.,-s,c)*objectNormal; }`;
  const m = rigidMat('wheel', { uniforms: u, vert: def, vpars: 'uniform float uSpin,uSq;' });
  const o = m.userData.opt; o.vnorm += nrm; m.userData.u = u; m.userData.depth = depthOf({ key: 'wheeld', uniforms: u, vert: def, vpars: 'uniform float uSpin,uSq;' });
  return m;
}
export function wheelGeo() {
  const k = new Kit(); k.mat('#26272a', .5);
  // tread band
  k.lathe([[WR - .055, -TW / 2], [WR - .022, -TW / 2 - .004], [WR - .006, -TW / 2 + .035], [WR, -TW / 4], [WR, TW / 4], [WR - .006, TW / 2 - .035], [WR - .022, TW / 2 + .004], [WR - .055, TW / 2], [WR - .062, 0], [WR - .055, -TW / 2]], [0, 0, 0], [0, 0, Math.PI / 2], 72);
  const n = 30; for (let i = 0; i < n; i++) for (const s of [-1, 1]) { const a = (i + (s > 0 ? .5 : 0)) / n * Math.PI * 2, m = new THREE.Matrix4().makeRotationX(a); k.x.copy(m); k.box([s * .083, WR + .004, 0], [.155, .030, .040], .008, [0, s * .55, 0], 1); k.box([s * .168, WR - .022, .018], [.022, .055, .034], .007, [0, 0, s * .25], 1); } k.x.identity();
  // spokes: thin curved blades you can see through
  k.mat('#3a3c40', .5); for (let i = 0; i < 26; i++) for (const s of [-1, 1]) { const a0 = i / 26 * Math.PI * 2; k.panel((u, v) => { const r = .175 + (WR - .058 - .175) * u, a = a0 + s * (.20 * Math.sin(u * Math.PI) + .10 * u); return [s * .085 + (v - .5) * .145, Math.cos(a) * r, Math.sin(a) * r]; }, 7, 1, .007); }
  // hub
  k.mat(OR, 0); k.lathe([[.0, -.02], [.05, -.02], [.075, .0], [.12, .035], [.165, .05], [.182, .05], [.185, .0], [.18, -.14]].map(([r, y]) => [r, y]), [.115, 0, 0], [0, 0, -Math.PI / 2], 40); k.mat(GR, 1); k.lathe([[0, .055], [.035, .055], [.045, .04], [.045, -.02]], [.105, 0, 0], [0, 0, -Math.PI / 2], 24); for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; k.cyl([.12, Math.cos(a) * .10, Math.sin(a) * .10], [.158, Math.cos(a) * .10, Math.sin(a) * .10], .014, .012, 6); }
  k.mat(DK, .5); k.lathe([[.16, -.17], [.186, -.17], [.186, .05]], [.1, 0, 0], [0, 0, -Math.PI / 2], 40); return k.geo();
}
function springGeo() { const turns = 7.5, N = 170, pts = []; for (let i = 0; i <= N; i++) { const t = i / N, a = t * turns * Math.PI * 2, e = Math.min(1, Math.min(t, 1 - t) * 12); pts.push(new V3(Math.cos(a) * .068, .02 + t * .96 * 1 + (1 - e) * 0, Math.sin(a) * .068)); } const k = new Kit(); k.mat(OR, 0); k.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 260, .0135, 8)); return k.geo(); }

function bodyGeo() {
  const k = new Kit(), t = .024;
  // belly pan, tub floor
  k.mat('#8d9096', 1); k.box([0, -.13, .06], [.80, .030, 2.35], .012); k.box([0, -.07, 1.42], [.62, .020, .50], .008, [-.45, 0, 0]);
  k.mat(DK, .5); k.box([0, -.10, .1], [.74, .05, 2.0], .02);
  // space frame
  k.mat('#3a3d43', 0); k.mirror((s) => { k.rail([[s * .43, -.09, 1.50], [s * .47, -.09, .95], [s * .55, -.09, .55], [s * .55, -.09, -.75], [s * .42, -.07, -1.55]], t); k.rail([[s * .34, .23, 1.62], [s * .42, .30, 1.05], [s * .53, .34, .62], [s * .58, .22, .18], [s * .58, .22, -.42], [s * .46, .34, -.62], [s * .46, .30, -1.66]], t); for (const [a, b] of [[[s * .43, -.09, 1.50], [s * .34, .23, 1.62]], [[s * .47, -.09, .95], [s * .42, .30, 1.05]], [[s * .55, -.09, .55], [s * .53, .34, .62]], [[s * .47, -.09, .95], [s * .53, .34, .62]], [[s * .55, -.09, -.75], [s * .46, .34, -.62]], [[s * .55, -.09, -.75], [s * .46, .32, -1.2]], [[s * .42, -.07, -1.55], [s * .46, .30, -1.66]]]) k.cyl(a, b, t * .8);
    // shock towers
    k.cyl([s * .42, .30, 1.05], [s * .33, .58, 1.28], t * .85); k.cyl([s * .34, .23, 1.60], [s * .33, .58, 1.30], t * .85); k.cyl([s * .46, .33, -.92], [s * .33, .58, -1.20], t * .85); k.cyl([s * .46, .30, -1.60], [s * .33, .58, -1.24], t * .85); k.sph([s * .33, .58, 1.29], .036); k.sph([s * .33, .58, -1.22], .036); });
  k.cyl([-.33, .58, 1.29], [.33, .58, 1.29], t * .85); k.cyl([-.33, .58, -1.22], [.33, .58, -1.22], t * .85); for (const [y, z, w] of [[-.09, 1.5, .43], [.23, 1.62, .34], [-.07, -1.55, .42], [.30, -1.66, .46], [.34, -.62, .46], [.34, .62, .53]]) k.cyl([-w, y, z], [w, y, z], t);
  // roll hoop behind the seat: the top stays open
  k.mat(DK, 0); k.rail([[-.52, .30, -.64], [-.50, .92, -.67], [-.34, 1.18, -.69], [.34, 1.18, -.69], [.50, .92, -.67], [.52, .30, -.64]], .029, 12, .12); k.mirror((s) => { k.cyl([s * .47, .90, -.67], [s * .45, .34, -1.28], .020); }); k.cyl([-.48, .66, -.655], [.48, .66, -.655], .018);
  // nose
  k.mat(IV, 0); const hood = (u, v) => { const x = (u - .5) * 2, z = .60 + v * 1.10; const w = lerp(.50, .30, v * v); const y = .40 + .13 * Math.sin((1 - v) * 1.5) - .20 * v * v; return [x * w, y - (Math.abs(x) ** 3.2) * (.17 + .05 * v), z]; }; k.panel(hood, 22, 16, .014);
  k.mat(OR, 0); k.panel((u, v) => { const p = hood(.40 + u * .20, v); return [p[0], p[1] + .0035, p[2]]; }, 4, 16, .003);
  k.mat(IV, 0); k.panel((u, v) => { const a = (u - .5) * 2; return [a * .30, .215 - (Math.abs(a) ** 3.2) * .20 + v * -.17 * (1 - .4 * Math.abs(a) ** 3), 1.700 + .05 * Math.sin(v * 3.14)]; }, 18, 6, .014);
  // side pods
  k.mirror((s) => { k.mat(IV, 0); k.box([s * .665, .075, -.08], [.18, .27, 1.02], .07, [0, 0, s * -.06], 4); k.mat(OR, 0); k.box([s * .758, .10, -.08], [.010, .045, .92], .004, [0, 0, s * -.06]); k.mat(DK, .5); for (let i = 0; i < 6; i++) k.box([s * .752, .015, .20 + i * .045], [.012, .10, .018], .004, [0, 0, s * -.06]); k.mat(GR, 1); k.cyl([s * .665, .215, .30], [s * .665, .235, .30], .035, .030, 20); k.mat(DK, .5); k.box([s * .67, .213, -.25], [.13, .012, .40], .005); });
  // tub sides and dash
  k.mat('#d9d0bd', 0); k.mirror((s) => k.panel((u, v) => [s * (.50 + .055 * Math.sin(v * 2.2)), -.08 + v * .36, .58 - u * 1.12], 10, 6, .010 * s));
  k.mat(DK, .5); k.box([0, .43, .56], [.90, .15, .13], .05, [-.35, 0, 0], 4); k.box([0, .50, .60], [.62, .05, .14], .022, [-.2, 0, 0], 3); k.mat('#17181b', .5); k.box([.0, .47, .495], [.30, .105, .012], .008, [-.35, 0, 0]);
  k.mat(GR, 1); for (let i = 0; i < 4; i++) k.cyl([.215 + i * .045, .455, .507], [.215 + i * .045, .462, .488], .011, .011, 12); for (let i = 0; i < 3; i++) { k.cyl([-.22 - i * .055, .452, .507], [-.22 - i * .055, .452 + .008, .480], .006, .004, 8); }
  // seat
  k.mat(TAN, .75); k.box([0, .055, -.14], [.46, .13, .56], .055, [-.08, 0, 0], 4); k.box([0, .36, -.55], [.42, .54, .09], .055, [-.16, 0, 0], 4); k.mirror((s) => { k.box([s * .235, .30, -.47], [.07, .42, .20], .033, [-.16, 0, s * .06], 3); k.box([s * .205, .10, -.12], [.07, .12, .42], .033, [-.08, 0, 0], 3); }); k.box([0, .665, -.60], [.24, .11, .08], .042, [-.16, 0, 0], 3); k.mat('#7a5537', .75); for (let i = 0; i < 4; i++) k.box([0, .18 + i * .115, -.480 - i * .019], [.27, .012, .02], .006, [-.16, 0, 0], 1); k.mat(DK, .5); k.mirror((s) => k.box([s * .10, .40, -.500], [.035, .34, .008], .003, [-.16, 0, 0], 1)); k.box([0, .16, .02], [.06, .05, .03], .008, [-.16, 0, 0]);
  // steering column, pedals
  k.mat(DK, .5); k.cyl([0, .30, .60], [0, .43, .30], .022, .018, 12); k.mat(GR, 1); k.mirror((s) => k.box([s * .11, -.0, .72], [.07, .10, .012], .005, [.5, 0, 0]));
  // cargo deck
  k.mat('#50535a', 0); k.box([0, .325, -1.22], [.92, .024, .84], .010); k.mat(GR, 1); for (let i = 0; i < 9; i++) k.box([-.40 + i * .10, .341, -1.22], [.022, .010, .80], .004, null, 1); k.mat('#3a3d43', 0); k.rail([[-.47, .33, -.80], [-.47, .50, -.80], [-.47, .50, -1.63], [.47, .50, -1.63], [.47, .50, -.80], [.47, .33, -.80]], .017, 10, .07); for (const z of [-1.02, -1.32]) k.mirror((s) => k.cyl([s * .47, .33, z], [s * .47, .50, z], .012)); for (const x of [-.24, 0, .24]) k.cyl([x, .33, -1.63], [x, .50, -1.63], .012); k.mat(OR, 0); k.mirror((s) => { k.box([s * .47, .50, -.86], [.044, .044, .10], .012); k.box([s * .47, .50, -1.48], [.044, .044, .10], .012); });
  // rear: power core, radiator, tow hook
  k.mat(DK, .5); k.box([0, .10, -1.42], [.62, .30, .34], .05, null, 3); k.mat(GR, 1); for (let i = 0; i < 9; i++) k.box([0, .0 + i * .026, -1.60], [.52, .008, .03], .003, null, 1); k.mat(IV, 0); k.mirror((s) => k.cyl([s * .20, .09, -1.30], [s * .20, .09, -1.62], .062, .062, 20)); k.mat(GR, 1); k.tor([0, -.06, -1.74], .045, .012, [0, 0, 0]); k.cyl([0, -.06, -1.55], [0, -.06, -1.71], .018);
  // front bumper + winch
  k.mat(DK, 0); k.rail([[-.40, -.02, 1.60], [-.44, .02, 1.82], [.44, .02, 1.82], [.40, -.02, 1.60]], .030, 12, .10); k.rail([[-.26, .03, 1.82], [-.24, .20, 1.84], [.24, .20, 1.84], [.26, .03, 1.82]], .020, 10, .07); k.mat(GR, 1); k.cyl([-.13, .00, 1.70], [.13, .00, 1.70], .040, .040, 18);
  // headlight buckets
  k.mirror((s) => { k.mat(DK, 0); k.lathe([[.0, -.09], [.05, -.085], [.095, -.03], [.105, .03], [.098, .036], [.090, .03]], [s * .235, .30, 1.70], [Math.PI / 2, 0, 0], 32); k.mat(GR, 1); k.lathe([[.0, -.045], [.05, -.03], [.088, .024]], [s * .235, .30, 1.70], [Math.PI / 2, 0, 0], 32); k.mat(DK, 0); k.cyl([s * .235, .20, 1.66], [s * .235, .26, 1.68], .018); k.box([s * .30, 1.23, -.665], [.13, .085, .075], .022); k.box([s * .12, 1.23, -.665], [.13, .085, .075], .022); });
  // antennas
  k.mat(DK, .5); k.cyl([-.40, .36, -1.60], [-.40, .46, -1.60], .018, .012); k.mat(IV, 0); k.lathe([[0, 0], [.05, .008], [.10, .035], [.125, .062], [.118, .062], [.09, .036], [0, .014]], [.40, .66, -1.52], [.7, .4, 0], 28); k.mat(GR, 1); k.cyl([.40, .50, -1.56], [.40, .66, -1.53], .012); k.cyl([.40, .66, -1.52], [.445, .735, -1.41], .005, .005, 6);
  // cables
  k.mat('#161719', .5); k.tube([[.30, -.05, -1.1], [.42, .02, -1.0], [.50, .05, -.7], [.57, .20, -.45]], .010, 6); k.tube([[-.30, -.05, -1.1], [-.42, .02, -1.0], [-.50, .05, -.7], [-.57, .20, -.45]], .010, 6); k.tube([[.12, .33, .68], [.18, .25, 1.0], [.20, .28, 1.4], [.235, .30, 1.62]], .008, 6); k.tube([[-.12, .33, .68], [-.18, .25, 1.0], [-.20, .28, 1.4], [-.235, .30, 1.62]], .008, 6);
  return k.geo();
}
const armGeo = (w) => { const k = new Kit(); k.mat('#c9ccd2', 1); const L = .46; k.cyl([0, 0, w], [L, 0, .02], .020, .017, 10); k.cyl([0, 0, -w], [L, 0, -.02], .020, .017, 10); k.cyl([L * .45, 0, w * .56], [L * .45, 0, -w * .56], .013, .013, 8); k.mat(DK, .5); k.cyl([0, 0, w - .04], [0, 0, w + .04], .032, .032, 14); k.cyl([0, 0, -w - .04], [0, 0, -w + .04], .032, .032, 14); k.sph([L, 0, 0], .034, 14, 10); return k.geo(); };
// cycle guards ride on the hub, so they rise and fall with the wheel
const guardGeo = (a0, a1) => { const k = new Kit(); k.mat(IV, 0); k.panel((u, v) => { const a = lerp(a0, a1, u), lip = Math.abs(v - .5) * 2, r = .555 - lip ** 4 * .030 + .012 * Math.sin(u * 3.14); return [(v - .5) * .37, Math.sin(a) * r, Math.cos(a) * r]; }, 22, 8, .010); k.mat(OR, 0); k.panel((u, v) => { const a = lerp(a0 + .03, a1 - .03, u); const r = .558 + .012 * Math.sin(u * 3.14); return [(v - .5) * .05, Math.sin(a) * r, Math.cos(a) * r]; }, 18, 1, .003); k.mat(DK, 0); for (const a of [a0 + .45, a1 - .45]) k.rail([[-.13, 0, Math.cos(a) * .05], [-.215, Math.sin(a) * .30, Math.cos(a) * .30], [-.165, Math.sin(a) * .515, Math.cos(a) * .515], [-.05, Math.sin(a) * .535, Math.cos(a) * .535]], .009, 8, .03); return k.geo(); };
const uprightGeo = () => { const k = new Kit(); k.mat('#8d9096', 1); k.box([-.075, 0, 0], [.07, .34, .10], .02); k.cyl([-.10, 0, 0], [.05, 0, 0], .062, .062, 20); k.mat('#b9bcc2', 1); k.cyl([-.022, 0, 0], [-.010, 0, 0], .150, .150, 40); k.mat(OR, 0); k.box([-.016, .115, .055], [.06, .085, .10], .015, [.45, 0, 0]); return k.geo(); };

export class Rover {
  constructor(scene) {
    this.g = new THREE.Group(); scene.add(this.g); this.scene = scene;
    this.pos = new V3(); this.q = new THREE.Quaternion(); this.v = new V3(); this.w = new V3(); this.up = new V3(0, 1, 0); this.fwd = new V3(0, 0, 1); this.right = new V3(-1, 0, 0);
    this.m = 640; this.I = new V3(330, 420, 170); this.steer = 0; this.thr = 0; this.on = false; this.lights = 0; this.input = { t: 0, s: 0, hb: 0, boost: 0 }; this.air = 0; this.events = []; this.load = [];
    const mat = rigidMat('rover'); const body = new THREE.Mesh(bodyGeo(), mat); cast(body); this.g.add(body); this.body = body; this.mat = mat;
    this.wheels = []; const wg = wheelGeo(), aF = armGeo(.17), up = uprightGeo(), sp = springGeo(), gF = guardGeo(.55, 2.35), gR = guardGeo(.75, 2.65); const tubeM = rigidMat('susp', { dirt: .6 });
    const damperG = (() => { const k = new Kit(); k.mat(DK, .5); k.cyl([0, 0, 0], [0, -.26, 0], .034, .034, 18); k.mat(GR, 1); k.cyl([0, .0, 0], [0, -.02, 0], .050, .050, 18); return k.geo(); })(), rodG = (() => { const k = new Kit(); k.mat('#dfe3ea', 1); k.cyl([0, 0, 0], [0, .40, 0], .014, .014, 12); k.mat(GR, 1); k.cyl([0, .03, 0], [0, .05, 0], .064, .064, 18); return k.geo(); })(), shaftG = (() => { const k = new Kit(); k.mat('#7d8087', 1); k.cyl([0, 0, 0], [0, 1, 0], .017, .017, 10); return k.geo(); })(), bootG = (() => { const k = new Kit(); k.mat('#1b1c1f', .5); k.lathe([[.05, 0], [.052, .02], [.040, .03], [.047, .045], [.034, .055], [.040, .07], [.026, .085], [.018, .1]], [0, 0, 0], null, 18); return k.geo(); })();
    for (let i = 0; i < 4; i++) { const s = i % 2 ? -1 : 1, z = i < 2 ? ZF : ZR; const wm = wheelMat(); const w = { s, z, i, x: s * TX, comp: .16, last: .16, spin: 0, sv: 0, hit: false, n: new V3(0, 1, 0), slip: 0, u: wm.userData.u, load: 0, sq: 0 };
      w.hub = new THREE.Group(); this.g.add(w.hub); w.wheel = new THREE.Mesh(wg, wm); w.wheel.scale.x = s; cast(w.wheel, wm.userData.depth); w.wheel.frustumCulled = false; w.steer = new THREE.Group(); w.hub.add(w.steer); w.steer.add(w.wheel); const upM = new THREE.Mesh(up, tubeM); upM.scale.x = s; upM.position.x = -s * .13; w.steer.add(upM); cast(upM, null, { nearOnly: true });
      const gd = new THREE.Mesh(i < 2 ? gF : gR, tubeM); gd.scale.x = s; (i < 2 ? w.steer : w.hub).add(gd); cast(gd); const mk = (g) => { const m = new THREE.Mesh(g, tubeM); this.g.add(m); cast(m, null, { nearOnly: true }); return m; }; w.up = mk(aF); w.lo = mk(aF); w.spring = mk(sp); w.damper = mk(damperG); w.rod = mk(rodG); w.shaft = mk(shaftG); w.boot = mk(bootG); w.boot2 = mk(bootG); this.wheels.push(w); }
    // things that glow
    const em = (c, k) => { const m = new THREE.MeshStandardMaterial({ color: 0x080808, emissive: c, emissiveIntensity: k, roughness: .15 }); return W(m, { key: 'em' }); };
    this.lens = em(0xfff0d0, .15); this.tail = em(0xff2a10, .5); this.spot = em(0xfff4e0, .05); for (const s of [-1, 1]) { const l = new THREE.Mesh(new THREE.SphereGeometry(.093, 28, 14, 0, Math.PI * 2, 0, 1.0), this.lens); l.rotation.x = Math.PI / 2; l.scale.y = .7; l.position.set(s * .235, .30, 1.672); this.g.add(l); const t = new THREE.Mesh(new THREE.BoxGeometry(.18, .028, .012), this.tail); t.position.set(s * .32, .27, -1.69); this.g.add(t); for (const x of [.30, .12]) { const p = new THREE.Mesh(new THREE.CircleGeometry(.030, 20), this.spot); p.position.set(s * x, 1.23, -.626); this.g.add(p); } }
    // steering wheel
    { const k = new Kit(); k.mat(DK, .5); k.tor([0, 0, 0], .165, .016, [0, 0, 0], 12, 48); k.mat(OR, 0); k.tor([0, 0, 0], .1655, .0168, [0, 0, 1.35], 12, 10, .44); k.mat(GR, 1); for (const a of [.3, 2.84, -1.57]) k.cyl([0, 0, 0], [Math.cos(a) * .155, Math.sin(a) * .155, 0], .013, .010, 8); k.mat(DK, .5); k.cyl([0, 0, -.018], [0, 0, .018], .045, .045, 24); this.sw = new THREE.Group(); const m = new THREE.Mesh(k.geo(), mat); cast(m, null, { nearOnly: true }); this.swSpin = new THREE.Group(); this.swSpin.add(m); this.sw.add(this.swSpin); this.sw.position.set(0, .445, .27); this.sw.rotation.x = Math.PI - 1.08 + Math.PI; this.g.add(this.sw); }
    // decals
    const D = (w, h, px, dr, p, r, o) => { const m = decal(w, h, px, dr, o); W(m.material, { key: 'decal' + (o?.glow ? 'g' : '') }); m.position.set(...p); m.rotation.set(...r); this.g.add(m); return m; };
    for (const s of [-1, 1]) { D(.34, .17, 512, (x, w, h) => { x.fillStyle = '#1d2024'; x.font = `800 ${h * .86}px "Saira Condensed","Arial Narrow",sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('07', w / 2, h * .55); }, [s * .761, .135, -.38], [0, s * Math.PI / 2, 0]); D(.36, .035, 512, (x, w, h) => { x.fillStyle = '#1d2024'; x.font = `600 ${h * .8}px "Saira Condensed","Arial Narrow",sans-serif`; x.textBaseline = 'middle'; x.fillText('VITREA SURVEY  ·  UNIT 07', 4, h * .55); }, [s * .759, .165, .06], [0, s * Math.PI / 2, 0]); }
    this.screen = D(.28, .09, 512, (x) => { x.fillStyle = '#021412'; x.fillRect(0, 0, 999, 999); }, [0, .4735, .4865], [Math.PI + .35, 0, Math.PI], { glow: 1.6 }); this.screen.rotation.set(.35, Math.PI, 0);
    // whip antenna with a pennant: a damped pendulum, purely for the joy of it
    this.whip = new THREE.Group(); this.whip.position.set(-.40, .46, -1.60); this.g.add(this.whip); this.wu = { uBend: { value: new THREE.Vector2() } }; const wk = new Kit(); wk.mat('#d8d8d8', 0); wk.cyl([0, 0, 0], [0, 1.9, 0], .006, .0025, 6); const wp = new THREE.CylinderGeometry(.0025, .007, 1.9, 6, 16); wp.translate(0, .95, 0); const wm = W(new THREE.MeshStandardMaterial({ color: 0xcfcfcf, roughness: .4 }), { key: 'whip', uniforms: this.wu, vpars: 'uniform vec2 uBend;', vert: '{float k=transformed.y/1.9;transformed.xz+=uBend*k*k;transformed.y-=dot(uBend,uBend)*k*k*.3;}' }); this.whip.add(new THREE.Mesh(wp, wm)); const fl = new THREE.PlaneGeometry(.34, .17, 14, 4); fl.translate(.17, 1.78, 0); { const p = fl.attributes.position; for (let i = 0; i < p.count; i++) { const u = p.getX(i) / .34; p.setY(i, 1.78 + (p.getY(i) - 1.78) * (1 - u * .85)); } } const fm = W(new THREE.MeshStandardMaterial({ color: 0xde5a1b, side: THREE.DoubleSide, roughness: .8 }), { key: 'pen', uniforms: this.wu, vpars: 'uniform vec2 uBend;', vert: '{float k=transformed.y/1.9;float u=transformed.x;vec2 d=normalize(uBend+vec2(.05,.02));transformed.x=0.;transformed.xz+=d*u;transformed.z+=sin(u*26.-uTime*13.)*u*.16;transformed.y-=u*.10;transformed.xz+=uBend*k*k;}', trans: 'vec3(.8,.25,.05)*.6' }); this.whip.add(new THREE.Mesh(fl, fm)); this.wb = new V3(); this.wbv = new V3();
    this.lamp = new V3(); this.roughT = 0; this.t = 0;
  }
  place(x, z, yaw) { this.pos.set(x, T.height(x, z) + .62, z); this.q.setFromAxisAngle(new V3(0, 1, 0), yaw); this.v.set(0, 0, 0); this.w.set(0, 0, 0); this.sync(1); }
  /** rough ground noise the wheels feel: small stones you see but the 1 m heightfield doesn't hold */
  ground(x, z) { let h = T.height(x, z); const r = .032 * (1 - T.pathAt(x, z) * .65) * (h < .15 ? .15 : 1); return h + r * (Math.sin(x * 5.1 + Math.sin(z * 3.3) * 1.7) * Math.sin(z * 4.7 + x * 1.9) + .5 * Math.sin(x * 11.3 + z * 7.9)); }
  force(F, at, dt) { this.v.addScaledVector(F, dt / this.m); const r = _a.copy(at).sub(this.pos), t = _b.crossVectors(r, F); this.torque(t, dt); }
  torque(t, dt) { const l = _c.copy(t).applyQuaternion(_q.copy(this.q).invert()); l.set(l.x / this.I.x, l.y / this.I.y, l.z / this.I.z).applyQuaternion(this.q); this.w.addScaledVector(l, dt); }
  step(dt, world) {
    this.t += dt; const I = this.input, up = this.up.set(0, 1, 0).applyQuaternion(this.q), fw = this.fwd.set(0, 0, 1).applyQuaternion(this.q), lf = this.right.set(1, 0, 0).applyQuaternion(this.q);
    const sp = this.v.dot(fw), as = Math.abs(sp); this.speed = sp; this.steer = damp(this.steer, I.s * lerp(.60, .17, smooth(3, 26, as)), 7, dt); this.thr = damp(this.thr, I.t, 6, dt);
    this.v.y -= G * dt; let hits = 0; const wet = this.pos.y < -.1 && T.height(this.pos.x, this.pos.z) < -.9;
    const comp = this.wheels.map((w) => { // how far the ground pushes this wheel up its travel
      const a = w.a = (w.a || new V3()).set(w.x, ATT, w.z).applyQuaternion(this.q).add(this.pos), str = w.i < 2 ? this.steer : 0; const hd = w.h = (w.h || new V3()).copy(fw).applyAxisAngle(up, str); let c = -1, bx = 0, bz = 0; const cx = a.x - up.x * L0, cy = a.y - up.y * L0, cz = a.z - up.z * L0;
      for (let k = -2; k <= 2; k++) { const an = k * .38, s = Math.sin(an) * WR, co = Math.cos(an) * WR, x = cx + hd.x * s - up.x * co, y = cy + hd.y * s - up.y * co, z = cz + hd.z * s - up.z * co; const g = this.ground(x, z) - y; if (g / Math.max(.35, up.y) > c) { c = g / Math.max(.35, up.y); bx = x; bz = z; } }
      w.px = bx; w.pz = bz; return c; });
    this.wheels.forEach((w, i) => {
      const prev = w.comp; let c = comp[i]; w.hit = c > 0; const tgt = clamp(c, 0, .62); w.comp = w.hit ? tgt : Math.max(0, w.comp - dt * 3.2); const cv = clamp((w.comp - prev) / dt, -9, 9); w.cv = cv;
      if (!w.hit) { w.sv = damp(w.sv, this.on ? this.thr * 60 : 0, 1.5, dt); w.spin += w.sv * dt; w.load = 0; w.sq = damp(w.sq, 0, 20, dt); w.slip = 0; return; } hits++;
      T.normal(w.px, w.pz, w.n); const n = w.n; let F = 5600 * w.comp + 14500 * Math.max(0, w.comp - .30) ** 1.5 * 6 + cv * (cv > 0 ? 640 : 860); if (w.comp > .50) F += (w.comp - .50) * 90000; F += (w.comp - this.wheels[i ^ 1].comp) * 1900; F = clamp(F, 0, 24000); w.load = F; w.sq = damp(w.sq, clamp(F / 24000, .0, .10) + clamp(cv * .006, 0, .05), 30, dt);
      if (cv > 3.4 && F > 5200) this.events.push(['thud', Math.min(1, cv / 9)]);
      const P = _p.set(w.px, T.height(w.px, w.pz), w.pz); _f.copy(n).multiplyScalar(F); this.force(_f, w.a, dt);
      // tyre
      const f = _t.copy(w.h).addScaledVector(n, -w.h.dot(n)).normalize(), s = _s.crossVectors(n, f); const r = _r.copy(P).sub(this.pos), vel = _v.copy(this.w).cross(r).add(this.v); const vl = vel.dot(f), vs = vel.dot(s); const hb = I.hb && i > 1; const ice = P.y < .12 && P.y > -.3 ? .72 : 1, mu = 1.25 * ice * (hb ? .5 : 1);
      const al = Math.atan2(vs, Math.abs(vl) + .6); let Fy = -mu * F * Math.sin(1.45 * Math.atan(7.5 * al)); const top = I.boost ? 33 : 24; let Fx = 0; if (this.on) { const fade = clamp(1 - Math.max(0, vl * Math.sign(this.thr || 1)) / top, 0, 1); Fx = this.thr * (I.boost ? 1750 : 1250) * (vl * this.thr < -1 ? 1.5 : fade ** .55); } if (hb) Fx -= clamp(vl * 900, -1500, 1500); if (I.stop) Fx -= clamp(vl * 900, -2600, 2600); if (!this.on || Math.abs(I.t) < .05) Fx -= clamp(vl * 260, this.on ? -230 : -1100, this.on ? 230 : 1100); Fx -= vl * 9;
      const lim = mu * F, tot = Math.hypot(Fx, Fy); if (tot > lim) { Fx *= lim / tot; Fy *= lim / tot; } if (as < 1.2) { const h = this.m / 4 / dt * .10; Fy = clamp(-vs * h, -lim, lim); if (!this.on || Math.abs(I.t) < .05) Fx = clamp(-vl * h, -lim, lim); }
      w.slip = clamp(Math.abs(vs) * .22 + (hb ? .5 : 0) + Math.max(0, Math.abs(this.thr) - Math.abs(vl) / 9) * (this.on ? .75 : 0), 0, 1.5); w.sv = damp(w.sv, hb ? 0 : vl / WR + this.thr * w.slip * 14, 14, dt); w.spin += w.sv * dt;
      _f.copy(f).multiplyScalar(Fx).addScaledVector(s, Fy); _p.addScaledVector(up, .34); this.force(_f, _p, dt); });
    this.hits = hits; if (hits < 2) this.air += dt; else { if (this.air > .45) this.events.push(['land', Math.min(1, this.air)]); this.air = 0; }
    // body scrapes
    for (const [x, y, z] of HULL) { const p = _p.set(x, y, z).applyQuaternion(this.q).add(this.pos), h = T.height(p.x, p.z); if (p.y < h) { T.normal(p.x, p.z, _n); const r = _r.copy(p).sub(this.pos), vel = _v.copy(this.w).cross(r).add(this.v), d = h - p.y, vn = vel.dot(_n); _f.copy(_n).multiplyScalar(clamp(d * 42000 - vn * 1500, 0, 26000)); vel.addScaledVector(_n, -vn); _f.addScaledVector(vel, -Math.min(900, this.m * 2)); this.force(_f, p, dt); if (vn < -2.5) this.events.push(['crunch', Math.min(1, -vn / 8)]); } }
    if (wet) { const d = clamp(-this.pos.y - .1, 0, 1); this.v.y += (G * 1.0 * d * 2.4 - this.v.y * 1.8) * dt; this.v.x *= 1 - dt * .55; this.v.z *= 1 - dt * .55; this.w.multiplyScalar(1 - dt * 2.2); if (this.on) { this.v.addScaledVector(_t.copy(fw).setY(0), this.thr * 4.6 * dt); this.w.y += this.steer * clamp(sp, -3, 3) * .9 * dt * 2; } _t.crossVectors(up, _n.set(0, 1, 0)); this.w.addScaledVector(_t, 5 * dt); } this.wet = wet;
    // obstacles, as three spheres along the body
    for (const z of [1.25, 0, -1.2]) { const p = _p.set(0, .25, z).applyQuaternion(this.q).add(this.pos); world.collide(p, .82, (n, d, obj) => { const r = _r.copy(p).sub(this.pos), vel = _v.copy(this.w).cross(r).add(this.v), vn = vel.dot(n); this.pos.addScaledVector(n, d * .5); if (vn < 0) { _f.copy(n).multiplyScalar(-vn * 1.25 * this.m / 2.2 / dt); this.force(_f, p, dt); if (vn < -2) this.events.push(['crunch', Math.min(1, -vn / 9)]); } });
      const R = Math.hypot(p.x, p.z), y = p.y; const lim = Math.sqrt(GLASS_R * GLASS_R - y * y) - .95; if (R > lim) { const n = _n.set(-p.x / R, 0, -p.z / R), vn = this.v.dot(n); this.pos.addScaledVector(n, R - lim); if (vn < 0) { this.v.addScaledVector(n, -vn * 1.35); if (vn < -.6) this.events.push(['glass', Math.min(1, -vn / 10), p.x / R * GLASS_R, y + .4, p.z / R * GLASS_R]); } } }
    // a little help staying on its wheels
    _t.crossVectors(up, hits ? _n.set(0, 1, 0) : _n.set(0, 1, 0)); this.w.addScaledVector(_t, (hits < 2 ? 2.6 : 1.1) * dt); this.w.multiplyScalar(1 - dt * (hits < 2 ? .9 : 1.5)); if (hits < 2 && this.on) { this.w.addScaledVector(lf, this.thr * .5 * dt); this.w.addScaledVector(up, this.steer * 1.3 * dt); }
    this.v.multiplyScalar(1 - dt * (.012 + .0009 * this.v.length())); const wl = this.w.length(); if (wl > 7) this.w.multiplyScalar(7 / wl);
    this.pos.addScaledVector(this.v, dt); const an = this.w.length() * dt; if (an > 1e-7) this.q.premultiply(_q.setFromAxisAngle(_t.copy(this.w).normalize(), an)).normalize();
    this.flip = up.y < .25 && this.v.length() < 1.5 ? (this.flip || 0) + dt : 0; if (this.flip > 1.6) this.right_();
  }
  right_() { const y = Math.atan2(this.fwd.x, this.fwd.z); this.q.setFromAxisAngle(new V3(0, 1, 0), y); this.pos.y = T.height(this.pos.x, this.pos.z) + 1.3; this.v.set(0, 0, 0); this.w.set(0, 0, 0); this.flip = 0; }
  sync(dt) { // drive the visible linkage from the simulation
    this.g.position.copy(this.pos); this.g.quaternion.copy(this.q); this.swSpin.rotation.z = -this.steer * 3.2;
    for (const w of this.wheels) { const y = ATT - L0 + w.comp - w.sq * .0, s = w.s, str = w.i < 2 ? this.steer : 0; w.hub.position.set(w.x, y, w.z); const tilt = (w.comp - .16) * .16; w.hub.rotation.z = s * tilt; w.steer.rotation.y = str; w.u.uSpin.value = w.spin % (Math.PI * 2); w.u.uSq.value = w.sq;
      const jx = s * (TX - .20), z = w.z; const arm = (m, iy, oy) => { const ix = s * .345; const dx = Math.abs(jx - ix), dy = oy - iy, L = Math.hypot(dx, dy); m.position.set(ix, iy, z); m.rotation.set(0, s < 0 ? Math.PI : 0, 0); m.rotateZ(Math.atan2(dy, dx)); m.scale.set(L / .46, 1, 1); }; arm(w.up, .20, y + .135); arm(w.lo, -.055, y - .125);
      // coil-over, from the lower arm to the tower
      const A = _a.set(s * .33, .575, z < 0 ? -1.22 : 1.29), f = .60, B = _b.set(lerp(s * .345, jx, f), lerp(-.055, y - .125, f) + .02, z); const d = _c.copy(A).sub(B), L = d.length(); d.normalize(); _q.setFromUnitVectors(_t.set(0, 1, 0), d); w.spring.position.copy(B).addScaledVector(d, .045); w.spring.quaternion.copy(_q); w.spring.scale.set(1, Math.max(.05, L - .075), 1); w.rod.position.copy(B); w.rod.quaternion.copy(_q); w.damper.position.copy(A); w.damper.quaternion.copy(_q);
      const S = _a.set(s * .17, .03, z), E = _b.set(jx, y, z); d.copy(E).sub(S); const l = d.length(); d.normalize(); _q.setFromUnitVectors(_t.set(0, 1, 0), d); w.shaft.position.copy(S); w.shaft.quaternion.copy(_q); w.shaft.scale.set(1, l, 1); w.boot.position.copy(S); w.boot.quaternion.copy(_q); w.boot2.position.copy(E); w.boot2.quaternion.setFromUnitVectors(_t.set(0, 1, 0), d.negate()); }
    // whip
    const acc = _a.copy(this.v).sub(this.lv || this.v).divideScalar(Math.max(dt, 1e-3)); (this.lv ||= new V3()).copy(this.v); acc.clampLength(0, 30); _q.copy(this.q).invert(); acc.applyQuaternion(_q); const wind = _b.copy(this.v).applyQuaternion(_q).multiplyScalar(-.018); const st = Math.min(dt, .033); this.wbv.addScaledVector(_c.copy(this.wb).multiplyScalar(-95).addScaledVector(acc, -.75).addScaledVector(wind, 95), st).multiplyScalar(1 - 2.6 * st); this.wb.addScaledVector(this.wbv, st).clampLength(0, .9); this.wu.uBend.value.set(this.wb.x, this.wb.z);
    this.lens.emissiveIntensity = damp(this.lens.emissiveIntensity, this.lights ? 26 : .15, 8, dt); this.spot.emissiveIntensity = damp(this.spot.emissiveIntensity, this.lights ? 18 : .05, 8, dt); this.tail.emissiveIntensity = damp(this.tail.emissiveIntensity, this.on && this.input.t * Math.sign(this.speed || 1) < -.05 ? 14 : this.lights ? 3.5 : .4, 12, dt);
    this.lamp.set(0, .5, 1.9).applyQuaternion(this.q).add(this.pos); U.uLamp.value.set(this.lamp.x, this.lamp.y, this.lamp.z, damp(U.uLamp.value.w, this.lights ? 16 : 0, 8, dt)); U.uLampDir.value.set(0, -.10, 1).normalize().applyQuaternion(this.q);
  }
  drawScreen(info) { const c = this.screen.userData.canvas, x = c.getContext('2d'), w = c.width, h = c.height; x.fillStyle = '#04100f'; x.fillRect(0, 0, w, h); x.fillStyle = '#7ff5dd'; x.font = `700 ${h * .62}px "Saira Condensed","Arial Narrow",sans-serif`; x.textBaseline = 'middle'; x.textAlign = 'right'; x.fillText(String(Math.round(Math.abs(this.speed || 0) * 3.6)), w * .36, h * .54); x.font = `500 ${h * .2}px "Saira Condensed","Arial Narrow",sans-serif`; x.textAlign = 'left'; x.fillText('KM/H', w * .38, h * .70); x.strokeStyle = '#2b7a6e'; x.lineWidth = 3; this.wheels.forEach((q, i) => { const X = w * (.62 + (i % 2) * .09 + (i > 1 ? .20 : 0)), H = h * .66; x.strokeRect(X, h * .17, w * .045, H); x.fillStyle = q.load > 6000 ? '#ff9a4a' : '#7ff5dd'; const f = clamp(q.comp / .5, 0, 1) * H; x.fillRect(X, h * .17 + H - f, w * .045, f); }); this.screen.userData.tex.needsUpdate = true; }
}
const HULL = [[.42, -.14, 1.55], [-.42, -.14, 1.55], [.44, .02, 1.84], [-.44, .02, 1.84], [.55, -.13, 0], [-.55, -.13, 0], [.42, -.10, -1.6], [-.42, -.10, -1.6], [.75, .15, -.5], [-.75, .15, -.5], [.4, 1.24, -.58], [-.4, 1.24, -.58], [.5, .5, -1.65], [-.5, .5, -1.65], [.3, .45, .9], [-.3, .45, .9]];
const _a = new V3(), _b = new V3(), _c = new V3(), _f = new V3(), _p = new V3(), _n = new V3(), _r = new V3(), _s = new V3(), _t = new V3(), _v = new V3(), _q = new THREE.Quaternion();
