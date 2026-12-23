// The character recipe: one plain object that describes everything, and the code that turns it into a rendered person.
import * as THREE from '../lib/three.module.js';
export const clone = o => JSON.parse(JSON.stringify(o));
const lerp = (a, b, t) => a + (b - a) * t, clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));

export const HAIR_COLORS = [
  ['Black', [.0055, .0050, .0052], [.0065, .0058, .0058]], ['Soft black', [.012, .0085, .007], [.016, .011, .009]], ['Espresso', [.020, .011, .0068], [.027, .015, .009]], ['Brown', [.040, .021, .0115], [.055, .030, .016]], ['Chestnut', [.068, .028, .013], [.092, .040, .018]], ['Auburn', [.115, .034, .014], [.155, .048, .019]],
  ['Copper', [.250, .078, .022], [.320, .110, .032]], ['Dark blonde', [.130, .078, .038], [.185, .115, .058]], ['Honey', [.210, .125, .055], [.330, .210, .100]], ['Blonde', [.330, .220, .110], [.470, .335, .185]], ['Platinum', [.520, .430, .310], [.640, .550, .420]], ['Steel', [.150, .148, .146], [.210, .208, .206]], ['Silver', [.420, .410, .395], [.520, .510, .495]],
];
export const LIP_COLORS = [['Rose', [.42, .10, .11]], ['Nude', [.45, .20, .15]], ['Berry', [.20, .018, .045]], ['Red', [.42, .012, .016]], ['Brick', [.26, .040, .024]], ['Coral', [.55, .11, .07]], ['Plum', [.10, .015, .035]], ['Black', [.012, .010, .011]]];
export const SHADOW_COLORS = [['Taupe', [.16, .085, .062]], ['Bronze', [.26, .12, .045]], ['Plum', [.10, .028, .055]], ['Smoke', [.030, .028, .030]], ['Rose', [.42, .13, .13]], ['Moss', [.05, .075, .035]], ['Slate', [.06, .09, .13]], ['Clay', [.33, .10, .05]]];
export const CLOTH_COLORS = [['Chalk', [.62, .60, .56]], ['Bone', [.50, .44, .34]], ['Stone', [.27, .25, .22]], ['Slate', [.12, .13, .14]], ['Charcoal', [.040, .041, .044]], ['Ink', [.012, .012, .014]], ['Navy', [.014, .024, .055]], ['Denim', [.035, .058, .115]], ['Sea', [.045, .11, .14]], ['Forest', [.025, .055, .035]], ['Olive', [.085, .088, .038]], ['Moss', [.10, .14, .075]], ['Camel', [.33, .20, .10]], ['Rust', [.28, .070, .022]], ['Brick', [.24, .035, .025]], ['Wine', [.085, .012, .018]], ['Blush', [.52, .26, .23]], ['Mustard', [.42, .24, .045]], ['Lilac', [.26, .20, .34]], ['Tan', [.19, .095, .045]]];
export const EXPRESSIONS = {
  neutral: ['Neutral', {}], soft: ['Soft smile', { mouthSmile: .42, cheekSquint: .3, eyeSquint: .22, mouthDimple: .15 }], smile: ['Big smile', { mouthSmile: .85, cheekSquint: .65, eyeSquint: .42, mouthUpperUp: .30, jawOpen: .10, mouthLowerDown: .22, cheekRaiser: .5 }], smirk: ['Smirk', { mouthSmile_L: .75, mouthDimple_L: .45, cheekSquint_L: .4, eyeSquint: .22, browOuterUp_L: .35 }],
  confident: ['Confident', { eyeSquint: .34, browDown: .22, mouthPress: .22, mouthSmile: .16, jawForward: .12 }], fierce: ['Fierce', { browDown: .85, eyeSquint: .45, noseSneer: .42, mouthPress: .35, jawForward: .25 }], shout: ['Battle cry', { browDown: .8, noseSneer: .75, jawOpen: .62, mouthUpperUp: .6, mouthLowerDown: .55, mouthStretch: .35, cheekSquint: .5, eyeSquint: .3 }],
  sad: ['Sad', { browInnerUp: .8, mouthFrown: .55, mouthShrugLower: .35, eyeSquint: .15, eyeBlink: .12 }], surprised: ['Surprised', { browInnerUp: .75, browOuterUp: .75, eyeWide: .7, jawOpen: .28, mouthFunnel: .22 }], afraid: ['Afraid', { browInnerUp: .9, browOuterUp: .35, browDown: .25, eyeWide: .75, mouthStretch: .55, jawOpen: .10 }], disgust: ['Disgusted', { noseSneer: .85, browDown: .5, mouthUpperUp: .45, mouthFrown: .35, eyeSquint: .4 }], kiss: ['Kiss', { mouthPucker: .75, mouthFunnel: .12, eyeSquint: .22 }], wink: ['Wink', { eyeBlink_L: .95, cheekSquint_L: .6, mouthSmile: .4, mouthSmile_L: .55, browDown_L: .2 }], weary: ['Weary', { eyeBlink: .32, browInnerUp: .3, mouthFrown: .18, jawOpen: .03 }],
};
export const POSES = { relaxed: 'Relaxed', casual: 'Casual', hero: 'Hero', ready: 'Ready to fight' };
export const LIGHTS = {
  studio: { label: 'Studio', env: 'studio', envGain: .55, lights: [{ dir: [-.62, .62, .72], color: [1, .96, .9], power: 2.6, size: .20 }, { dir: [.85, .15, .55], color: [.85, .92, 1], power: .5, size: .35 }, { dir: [.55, .5, -.85], color: [1, .98, .95], power: 2.6, size: .16 }], bg: { top: [.050, .052, .055], bot: [.020, .021, .022], glow: [.10, .10, .102] } },
  beauty: { label: 'Beauty', env: 'softbox', envGain: .85, lights: [{ dir: [-.28, .62, .9], color: [1, .97, .93], power: 2.1, size: .34 }, { dir: [.6, .05, .8], color: [1, .95, .92], power: .7, size: .4 }, { dir: [.1, .75, -.8], color: [1, .98, .96], power: 1.6, size: .3 }], bg: { top: [.30, .275, .255], bot: [.20, .18, .165], glow: [.24, .21, .19] } },
  noir: { label: 'Hard side', env: 'studio', envGain: .10, lights: [{ dir: [-.95, .42, .28], color: [1, .94, .86], power: 4.0, size: .08 }, { dir: [.9, .2, -.75], color: [.72, .84, 1], power: 1.5, size: .12 }], bg: { top: [.010, .010, .011], bot: [.004, .004, .004], glow: [.022, .021, .020] } },
  window: { label: 'Window', env: 'loft', envGain: .62, envRot: -.9, lights: [{ dir: [-.8, .40, .55], color: [1, .97, .92], power: 2.4, size: .30 }, { dir: [.75, .35, -.7], color: [1, .86, .70], power: 1.0, size: .18 }], bg: { env: 1, blur: .42, gain: .62 } },
  day: { label: 'Open sky', env: 'day', envGain: .62, envRot: .2, lights: [{ dir: [.52, .74, .56], color: [1, .95, .86], power: 4.4, size: .022 }, { dir: [-.7, .3, -.7], color: [.75, .87, 1], power: .7, size: .4 }], bg: { env: 1, blur: .40, gain: .85 }, look: { exposure: .70 } },
  sunset: { label: 'Golden hour', env: 'sunset', envGain: .55, envRot: 2.45, lights: [{ dir: [-.72, .20, -.62], color: [1, .62, .30], power: 6.0, size: .03 }, { dir: [.45, .4, .85], color: [.90, .92, 1], power: 1.15, size: .4 }], bg: { env: 1, blur: .42, gain: .9 }, look: { temp: .03 } },
  city: { label: 'Overcast', env: 'city', envGain: .80, envRot: .5, lights: [{ dir: [-.25, .92, .48], color: [.95, .98, 1], power: 1.5, size: .5 }, { dir: [.5, .4, -.8], color: [.92, .96, 1], power: .7, size: .4 }], bg: { env: 1, blur: .38, gain: .75 } },
  club: { label: 'After dark', env: 'neon', envGain: .13, lights: [{ dir: [-.9, .25, .45], color: [1, .16, .22], power: 3.0, size: .16 }, { dir: [.9, .3, .30], color: [.14, .42, 1], power: 3.2, size: .16 }, { dir: [.05, .85, -.55], color: [1, .72, .55], power: 1.6, size: .14 }], bg: { env: 1, blur: .5, gain: .5 } },
};
export const PAINTS = ['None', 'Eye band', 'Cheek stripes', 'One line', 'Half face'];

export const DEFAULT = {
  v: 1, name: '', mix: { p: [23, 14, 6], w: [.6, .25, .15] }, sem: {}, age: .12, body: { weight: -.45, tone: .35, muscle: .25 }, height: 176, skel: {},
  skin: { tone: .30, warm: .1, redness: 1, detail: 1, pores: 1, wrinkles: 0, freckles: 0, moles: .25, spots: 0, circles: .2, vitiligo: 0, seed: 1, oil: .4 },
  makeup: { lipstick: 0, cLip: [.42, .10, .11], gloss: 0, eyeshadow: 0, cShadow: [.16, .085, .062], liner: 0, blush: 0, cBlush: [.62, .20, .17], paint: 0, paintAmt: .85, cPaint: [.30, .015, .012] },
  eyes: { iris: 1, irisR: -1, c: null, ring: .8, pupil: .32, size: 1, veins: .9, white: 0, slit: 0, glow: 0, milkyL: 0, milkyR: 0 }, teeth: .3,
  brows: { shape: 'natural', thick: .45, density: .55, length: .4, height: 0, arch: 0, angle: 0, gap: 0, span: 0, slit: 0 }, lashes: { length: .4, density: .5, curl: .5, thick: .4 },
  hair: { style: 'side', length: .43, volume: .42, curl: .5, frizz: .3, density: 1, part: .75, hairline: 0, recede: 0, widow: 0, thinning: 0, color: 3, cRoot: null, cTip: null, streak: 0, cStreak: [.55, .42, .28], tipFrom: 0, grey: 0, seed: 7 },
  beard: { style: 'none', length: .36, density: .6, thick: .4, curl: .35, shadow: .35, match: 1, color: 3 },
  wear: { top: 'tee', outer: null, bottom: 'jeans', shoes: 'sneaker' },
  style: { top: { c1: [.62, .60, .56], c2: [.12, .13, .14] }, outer: { c1: [.040, .041, .044], c2: [.012, .012, .014] }, bottom: { c1: [.035, .058, .115], c2: [.27, .25, .22], worn: .6 }, shoes: { c1: [.05, .05, .053], c2: [.42, .03, .03], c3: [.74, .73, .70] } },
  pose: 'relaxed', turn: 0, tilt: 0, nod: 0, expr: 'neutral', exprK: 1, light: 'studio', lightRot: 0,
};
export const fill = (r) => { const d = clone(DEFAULT), m = (a, b) => { for (const k in b) if (b[k] && typeof b[k] === 'object' && !Array.isArray(b[k]) && a[k] && typeof a[k] === 'object' && !Array.isArray(a[k])) m(a[k], b[k]); else if (b[k] !== undefined) a[k] = b[k]; return a; }; return m(d, r || {}); };

export class Model {
  constructor(E, faces) { this.E = E; this.faces = faces; this.r = clone(DEFAULT); this.T = {}; this.idv = new Float32Array(100); this.baseEx = new Float32Array(E.ch.state.ex.length); }
  // which facial shape results from the recipe (age and weight have an influence on the face)
  sem() {
    const r = this.r, s = { ...r.sem }, a = Math.max(0, r.age - .12) / .88, w = r.body.weight || 0, add = (k, v) => { s[k] = clamp((s[k] || 0) + v, -1.5, 1.5); };
    add('jowl', a * a * 1.35); add('nasoFold', a * 1.25); add('eyeBag', a * 1.0); add('lowerLid', a * .4); add('lidFold', a * .6); add('browHeight', -a * .25); add('temple', -a * .45); add('mouthCorner', -a * .35); add('philtrum', a * .25); add('lipUpper', -a * .55); add('lipLower', -a * .35); add('noseLength', a * .2); add('noseTipUp', -a * .25); add('earLobe', a * .5); add('cheekFull', -a * .45 + (w + .45) * .28);
    add('doubleChin', a * .45 + Math.max(0, w + .1) * .55); add('jawDef', -Math.max(0, w) * .5 + (r.body.tone || 0) * .1 - a * .4); add('neckWidth', (r.body.muscle || 0) * .28 + Math.max(0, w) * .3);
    return s;
  }
  identity() { const { p, w } = this.r.mix, v = this.idv; v.fill(0); let sw = 0; p.forEach((f, i) => { const F = this.faces[f]; sw += w[i]; for (let k = 0; k < 100; k++) v[k] += F[k] * w[i]; }); const n = Math.sqrt(w.reduce((a, b) => a + b * b, 0)) / (sw || 1), g = Math.min(1.45, .92 / (n || 1)); for (let k = 0; k < 100; k++) v[k] *= g / (sw || 1); return v; }
  hairCols(c = this.r.hair) { const h = HAIR_COLORS[c.color] || HAIR_COLORS[3]; return { root: c.cRoot || h[1], tip: c.cTip || h[2] }; }
  face() { const s = this.E.ch.state; s.id.set(this.identity()); s.sem = this.sem(); }
  body() {
    const r = this.r, s = this.E.ch.state; s.body = { ...r.body }; const h = (r.height - 174) / 100, k = r.skel; s.skel = { scale_uplegs: .55 * h + (k.legs || 0) * .30, scale_lowlegs: .55 * h + (k.legs || 0) * .30, scale_uparms: .25 * h + (k.arms || 0) * .28, scale_lowarms: .25 * h + (k.arms || 0) * .28, scale_shoulder_width: (k.shoulders || 0) * .24, scale_hip_width: (k.hipBones || 0) * .16, scale_spine_length: (k.torso || 0) * .5, scale_neck_length: (k.neck || 0) * .35, scale_l_hands: (k.hands || 0) * .22, scale_r_hands: (k.hands || 0) * .22 };
    s.headScale = 1.13 * (1 + .10 * (k.head || 0)) * (1 - .35 * h); s.hand[0] = (k.fingers || 0) * 1.2;
  }
  // overall scale that gives the wanted height
  fitHeight() { const ch = this.E.ch, s = ch.state; let m = -1e9; const P = ch.Ps; for (let i = 0; i < P.length; i += 3) if (P[i + 1] > m) m = P[i + 1]; const v = new THREE.Vector3(0, m, 1).applyMatrix4(ch.headM); const now = (v.y - (s.lift || 0) * (s.scale || 1)) / (s.scale || 1); s.scale = this.r.height / now; ch.updateBones(); this.E.eyes.sync(); this.E.U.headInv.value.copy(ch.headM).invert(); }
  skin() {
    const r = this.r, k = r.skin, m = r.makeup, a = Math.max(0, r.age - .12) / .88, e = this.E, hc = this.hairCols(), bald = r.hair.style === 'bald', bc = r.beard.match ? hc : this.hairCols({ color: r.beard.color, cRoot: r.beard.cRoot, cTip: r.beard.cRoot });
    const has = r.beard.style !== 'none'; e.skin({ tone: k.tone, warm: k.warm, red: 0, redness: k.redness, detail: k.detail * (1 + .25 * a), pores: k.pores * (1 + .35 * a), wrinkles: clamp(k.wrinkles + a * 2.1, 0, 2.7), lumps: .30 + 1.05 * a, freckles: k.freckles, moles: k.moles, spots: clamp(k.spots + Math.max(0, a - .45) * .9), circles: k.circles + a * .25, vitiligo: k.vitiligo, moleSeed: k.seed, oil: k.oil, lipGloss: m.gloss, cHair: bc.root, shave: (has ? .55 : r.beard.shadow) * clamp(1.15 - (bc.root[0] * .3 + bc.root[1] * .6 + bc.root[2] * .1) * 3.2 - r.hair.grey * .6), stubble: 0,
      lipstick: m.lipstick, cLip: m.cLip, eyeshadow: m.eyeshadow, cShadow: m.cShadow, liner: m.liner, blush: m.blush, cBlush: m.cBlush, paint: [m.paint, m.paintAmt, 0, 0], cPaint: m.cPaint }); void bald;
    e.baker.bake('alb');
  }
  bump() { this.E.baker.bake('bump'); }
  eyeLook() {
    const r = this.r.eyes, e = this.E.eyes, I = this.E.IRIS, L = r.c ? [0, r.c.map(v => Math.min(1, v * 1.35)), r.c] : I[r.iris], R = r.irisR < 0 ? L : I[r.irisR], s = e.shared; e.setIris(0, L[1], L[2]); e.setIris(1, R[1], R[2]); s.ring.value = r.ring; s.veins.value = r.veins + Math.max(0, this.r.age - .5) * .5; const w = r.white; s.cSclera.value.set(.70 - .06 * Math.max(0, -w) + .05 * Math.max(0, w), .635 - .07 * Math.max(0, -w) + .085 * Math.max(0, w), .60 - .16 * Math.max(0, -w) + .11 * Math.max(0, w)); s.slit.value = r.slit; s.glowE.value = r.glow; e.mats[0].uniforms.milky.value = r.milkyL; e.mats[1].uniforms.milky.value = r.milkyR; this.E.ch.state.eyeR = r.size; this.pupil(); const t = this.r.teeth; e.mu.cTeeth.value.set(lerp(.68, .52, t), lerp(.65, .42, t), lerp(.595, .25, t));
  }
  pupil(k = 1) { this.E.eyes.shared.pupil.value = clamp(this.r.eyes.pupil * k, .12, .62); }
  hairColor() {
    const h = this.r.hair, c = this.hairCols(), g = h.grey, b = this.r.beard, bc = b.match ? c : this.hairCols({ color: b.color, cRoot: b.cRoot, cTip: b.cRoot }), S = this.E.hair.sets, set = (s, root, tip, o = {}) => { const u = s.u; u.cRoot.value.fromArray(root); u.cTip.value.fromArray(tip); u.grey.value = g; u.tipFrom.value = o.from ?? u.tipFrom.value; if (o.st) u.cStreak.value.fromArray(o.st); u.streak.value = o.streak ?? 0; };
    set(S.scalp, c.root, c.tip, { from: h.cTip ? h.tipFrom : 0, st: h.cStreak, streak: h.streak }); const br = c.root.map(v => Math.min(v * .85, .22)), dark = c.root[0] > .12 ? c.root.map(v => v * .62) : br; set(S.brow, dark, dark.map(v => v * 1.1)); S.brow.u.grey.value = g * .7; set(S.beard, bc.root.map(v => v * .92), bc.root.map(v => v * 1.15)); const la = c.root[0] > .2 ? [.020, .011, .007] : c.root.map(v => Math.min(.02, v * .4)); set(S.lash, la, la); S.lash.u.grey.value = 0;
    this.E.eyes.shared; }
  hair() { const h = this.r.hair; this.E.hair.build(h); }
  brows() { const b = this.r.brows; this.E.hair.brows({ ...b, on: b.shape !== 'none' }); }
  lashes() { this.E.hair.lashes({ ...this.r.lashes, length: this.r.lashes.length }); }
  beard() { const b = this.r.beard; this.E.hair.beard({ ...b, style: b.style === 'none' ? null : b.style }); }
  // clothing with sensible fallbacks, nobody is ever undressed
  wearing() {
    const r = this.r, w = { ...r.wear }, fem = (r.body.bodyFem || 0) > .25 || (r.body.bust || 0) > .25; if (w.top === 'dress') { w.bottom = null; w.outer = null; } else if (!w.bottom) w.bottom = 'briefs'; if (!w.top && fem) w.top = 'crop'; if (w.outer && !this.E.UNDER_OUTER.includes(w.top)) w.outer = w.top ? null : w.outer; return w;
  }
  async wear() { const e = this.E.wear, r = this.r; for (const s of ['top', 'outer', 'bottom', 'shoes']) e.styles[s] = { ...r.style[s] }; const ok = await e.wear(this.wearing()); if (ok) this.fitHeight(); return ok; }
  async style(slot) { await this.E.wear.style(slot, { ...this.r.style[slot] }); }
  expression(ex = this.baseEx) {
    const r = this.r, I = this.E.ch.exIdx, E = (EXPRESSIONS[r.expr] || EXPRESSIONS.neutral)[1], k = r.exprK; ex.fill(0); const put = (n, v) => { for (const q of I[n] !== undefined ? [n] : [n + '_L', n + '_R']) if (I[q] !== undefined) ex[I[q]] = Math.max(ex[I[q]], v); }; put('eyeBlink', .12); for (const n in E) { const v = E[n] * k; if (/_[LR]$/.test(n) && E[n.slice(0, -2)] !== undefined) ex[I[n]] = v; else put(n, v); } return ex;
  }
  pose() { const r = this.r, s = this.E.ch.state; s.pose = { [r.pose]: 1 }; const bulky = this.E.wear.on.outer || ['hoodie', 'sweater'].includes(this.E.wear.on.top && this.E.wear.on.top.name); s.extra = { neck_twist: r.turn * .28, head_twist: r.turn * .32, neck_lean: r.tilt * .13, head_lean: r.tilt * .16, neck_bend: r.nod * .13, head_bend: r.nod * .18 }; if (bulky && r.pose === 'relaxed') { s.extra.l_uparm_ry = .10; s.extra.r_uparm_ry = .10; } }
  async light() { const L = clone(LIGHTS[this.r.light] || LIGHTS.studio), a = this.r.lightRot * Math.PI, c = Math.cos(a), s = Math.sin(a); L.envRot = (L.envRot || 0) - a * 1; L.lights.forEach(l => { const [x, y, z] = l.dir; l.dir = [c * x + s * z, y, -s * x + c * z]; }); await this.E.lighting(L); }

  // rebuild what the given groups touch
  async apply(groups) {
    const g = new Set(groups === 'all' ? ['light', 'face', 'body', 'eyes', 'pose', 'expr', 'skin', 'bump', 'hair', 'brows', 'lashes', 'beard', 'color', 'wear'] : groups), e = this.E, all = groups === 'all'; this.busy = (this.busy || 0) + 1;
    if (g.has('light')) await this.light(); if (g.has('face')) this.face(); if (g.has('body')) { this.body(); if (!g.has('face')) e.ch.state.sem = this.sem(); } if (g.has('eyes')) this.eyeLook(); if (g.has('pose')) this.pose(); if (g.has('expr')) e.ch.state.ex.set(this.expression());
    const id = g.has('face') || g.has('body'); const mv = id || ['pose', 'expr', 'eyes'].some(k => g.has(k)); if (mv) e.update({ id, body: g.has('body') || g.has('pose'), head: true, bones: true });
    if (g.has('hair')) this.hair(); if (g.has('brows')) this.brows(); if (g.has('lashes')) this.lashes(); if (g.has('beard')) this.beard(); if (g.has('color') || g.has('hair') || g.has('beard') || g.has('brows') || g.has('lashes')) this.hairColor(); if (g.has('bump') || all) this.bump(); if (g.has('skin') || g.has('hair') || g.has('color') || g.has('beard')) this.skin();
    if (id || g.has('pose')) this.fitHeight(); if (g.has('wear')) { await this.wear(); this.pose(); e.update({ body: true, bones: true, head: true }); this.fitHeight(); }
    e.pipe.shadowDirty = true; e.pipe.still = 0; this.busy--; this.dirty = true;
  }

  // ---- random people that hang together ----
  shuffle(what = 'all') {
    const r = this.r, R = Math.random, pick = a => a[Math.floor(R() * a.length)], n = (s) => (R() + R() + R() - 1.5) * s, all = what === 'all';
    const G = { east: [3, 11, 15, 16, 19, 26, 33], black: [6, 17, 18, 24], euro: [1, 2, 5, 7, 13, 23, 28, 35], mixed: [9, 12, 14, 25, 31] }, fem = [3, 8, 9, 12, 16, 19, 21, 33];
    if (all) { r.fem = R() < .5; }
    const fe = r.fem ?? (r.body.bodyFem || 0) > 0;
    if (all || what === 'face') { const g = pick(['east', 'black', 'euro', 'mixed', 'any']), all36 = [...Array(36).keys()], pool = g === 'any' ? all36 : [...G[g], ...G.mixed.slice(0, 1)]; r.mix = { p: [pick(pool), pick(pool), pick(all36)], w: [.45 + R() * .4, .2 + R() * .3, R() * .2] }; r.grp = g; r.sem = { masc: (fe ? .55 : -.5) * 0 }; r.sem = {}; for (const k of ['faceWidth', 'eyeSize', 'eyeTilt', 'noseWidth', 'noseBridge', 'cheekbone', 'jawWidth', 'chinHeight', 'lipUpper', 'lipLower', 'mouthWidth', 'browHeight', 'noseTipUp']) r.sem[k] = +n(.45).toFixed(2); r.sem.masc = +((fe ? 1 : -1) * MASC * (.45 + R() * .5)).toFixed(2); r.age = R() < .75 ? .05 + R() * .35 : .4 + R() * .55; void fem; }
    const g = r.grp || 'any';
    if (all || what === 'skin') { r.skin = { ...clone(DEFAULT.skin), tone: +clamp({ east: .22, black: .82, euro: .10, mixed: .48, any: .4 }[g] + n(g === 'any' ? .5 : .2)).toFixed(2), warm: +n(.6).toFixed(2), freckles: R() < .22 && (r.skin.tone < .4 || R() < .3) ? +(.3 + R() * .6).toFixed(2) : 0, moles: +(R() * .5).toFixed(2), seed: Math.floor(R() * 40), redness: +(.7 + R() * .8).toFixed(2) }; }
    if (all || what === 'eyes') { const t = r.skin.tone; r.eyes = { ...clone(DEFAULT.eyes), iris: t > .5 || g === 'east' ? pick([0, 0, 1, 1, 2, 3]) : pick([1, 2, 3, 4, 5, 7, 8, 9]), irisR: R() < .04 ? pick([5, 7, 2]) : -1 }; }
    if (all || what === 'hair') { const t = r.skin.tone, old = r.age > .62, coil = g === 'black' || t > .7; const S = fe ? (coil ? ['afro', 'coils', 'braids', 'locs', 'bun', 'curly', 'buzz'] : ['bob', 'straight', 'wavy', 'curly', 'ponytail', 'bun', 'pixie', 'medium']) : (coil ? ['afro', 'coils', 'locs', 'buzz', 'bald', 'curlytop', 'braids'] : ['crew', 'crop', 'side', 'slick', 'quiff', 'medium', 'curlytop', 'buzz', 'bald']); r.hair = { ...clone(DEFAULT.hair), style: pick(S), color: t > .55 ? pick([0, 0, 1, 1, 2]) : g === 'east' ? pick([0, 0, 1, 2]) : pick([1, 2, 3, 3, 4, 5, 6, 7, 8, 9]), length: +(.3 + R() * .4).toFixed(2), volume: +(.3 + R() * .35).toFixed(2), part: +(n(.9)).toFixed(2), grey: r.age > .45 ? +clamp((r.age - .45) * 1.8).toFixed(2) : 0, recede: !fe && old ? +(R() * .7).toFixed(2) : 0, seed: Math.floor(R() * 99) }; r.brows = { ...clone(DEFAULT.brows), thick: +(fe ? .25 + R() * .3 : .45 + R() * .4).toFixed(2), arch: +(fe ? .15 + R() * .4 : n(.3)).toFixed(2) }; r.lashes = { ...clone(DEFAULT.lashes), length: fe ? .55 : .35 }; r.beard = { ...clone(DEFAULT.beard), style: fe || R() < .45 ? 'none' : pick(['stubble', 'stubble', 'heavy', 'short', 'short', 'full', 'goatee', 'moustache']), color: r.hair.color, shadow: fe ? 0 : .35 }; }
    if (all || what === 'makeup') { r.makeup = { ...clone(DEFAULT.makeup) }; if (fe && R() < .7) Object.assign(r.makeup, { lipstick: +(R() * .7).toFixed(2), cLip: pick(LIP_COLORS.slice(0, 5))[1], eyeshadow: +(R() * .5).toFixed(2), cShadow: pick(SHADOW_COLORS)[1], liner: +(R() * .8).toFixed(2), blush: +(R() * .4).toFixed(2) }); }
    if (all || what === 'body') { r.body = { bodyFem: +((fe ? 1 : -.15) + n(.4)).toFixed(2), weight: +clamp(-.5 + n(1.1), -1.2, 1.3).toFixed(2), tone: +clamp(.3 + n(.7), -.5, 1.2).toFixed(2), muscle: +clamp((fe ? .15 : .4) + n(.9), 0, 1.6).toFixed(2) }; r.height = Math.round((fe ? 167 : 179) + n(12)); r.skel = {}; }
    if (all || what === 'outfit') { const c = () => clone(pick(CLOTH_COLORS)[1]), top = fe ? pick(['tee', 'long', 'tank', 'turtle', 'sweater', 'hoodie', 'crop', 'dress']) : pick(['tee', 'tee', 'long', 'tank', 'turtle', 'sweater', 'hoodie']); r.wear = { top, outer: ['tee', 'long', 'turtle', 'tank'].includes(top) && R() < .45 ? pick(['jacket', 'coat']) : null, bottom: fe ? pick(['jeans', 'leggings', 'skirt', 'joggers', 'shorts']) : pick(['jeans', 'jeans', 'joggers', 'shorts']), shoes: pick(['sneaker', 'sneaker', 'derby', 'boots']) }; r.style = { top: { c1: c(), c2: c(), pattern: top !== 'hoodie' && R() < .22 ? pick([1, 2, 3]) : 0, patS: 5 }, outer: { c1: c(), c2: [.012, .012, .014] }, bottom: { c1: r.wear.bottom === 'jeans' ? pick([[.035, .058, .115], [.018, .02, .028], [.06, .09, .16]]) : c(), c2: c(), worn: +R().toFixed(2) }, shoes: { c1: r.wear.shoes === 'sneaker' ? c() : pick([[.035, .02, .013], [.012, .011, .011], [.12, .065, .035]]), c2: c(), c3: r.wear.shoes === 'sneaker' ? [.74, .73, .70] : [.03, .022, .018] } }; }
    if (all) { r.expr = 'neutral'; }
  }
}
export const MASC = -1;   // sign of the 'masc' slider that reads feminine is +1 when this is 1
