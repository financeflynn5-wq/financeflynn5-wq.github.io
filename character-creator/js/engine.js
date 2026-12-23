// Puts the pieces together: loads the data, builds the materials and keeps the rendered character in step with its settings.
import * as THREE from '../lib/three.module.js';
import { progress, loadPack, loadTex, loadEnv, loadBytes } from './assets.js';
import { Character } from './character.js';
import { Pipeline, skinnedShadow, rigidShadow } from './pipeline.js';
import { SkinBaker, skinVert, skinFrag, toneColor } from './skin.js';
import { makeEyes, IRIS } from './eyes.js';
import { HairSystem, STYLES, BEARDS } from './hair.js';
import { Wardrobe, WEAR, FABRICS, PATTERNS, UNDER_OUTER } from './clothes.js';

const V3 = THREE.Vector3;
export async function createEngine(canvas, { quality = 'high', onProgress = null, base = '', bake = 1 } = {}) {
  progress.cb = onProgress; progress.total = 21.5e6; progress.done = 0;
  const tex = (n, o) => loadTex(`${base}tex/${n}`, o), T = {};
  const jobs = { face_skin: 'face_skin.jpg', head_skin: 'head_skin.jpg', face_fine: 'face_fine.jpg', face_mid: 'face_mid.jpg', head_h: 'head_h.jpg', mask1: 'mask1.png', mask2: 'mask2.png', mask3: 'mask3.png', iris: 'iris.jpg', sclera: 'sclera.jpg' };
  const [H, B, HP, envMeta] = await Promise.all([loadPack(`${base}data/head.png`), loadPack(`${base}data/body.png`), loadPack(`${base}data/hair.png`), fetch(`${base}data/env.json`).then(r => r.json()), ...Object.entries(jobs).map(async ([k, f]) => { T[k] = await tex(f, { aniso: 8 }); }), tex('skin_tile.jpg', { repeat: true, aniso: 8 }).then(t => { T.tile = t; })]);
  const pipe = new Pipeline(canvas, quality), U = pipe.U, ch = new Character(H, B); U.boneTex.value = ch.boneTex; U.skinTile = { value: T.tile };
  const baker = new SkinBaker(pipe.r, T, H, bake), mk = (v, f, u, o = {}) => new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: v, fragmentShader: f, uniforms: u, ...o });
  const S = { bumpK: { value: 1 }, tileK: { value: 1 }, specK: { value: 1.25 }, oil: { value: .4 }, wet: { value: 0 }, fuzz: { value: 1 }, tone: { value: .2 }, sss: { value: 1 }, lipGloss: { value: 0 }, roughAdd: { value: 0 }, neckU: { value: 0 }, cTone: { value: new V3(.6, .4, .3) } };
  const skinM = (rt, isBody) => mk(skinVert, skinFrag, { ...U, ...S, tAlb: { value: rt ? rt.alb.texture : null }, tBump: { value: rt ? rt.bump.texture : null }, isBody: { value: isBody }, under: { value: isBody ? .7 : 0 } }, { side: THREE.FrontSide });
  const eyes = makeEyes(U, T, ch), faceM = skinM(baker.face, 0), headM = skinM(baker.head, 0), bodyM = skinM(null, 1), skS = skinnedShadow(U);
  const head = pipe.add(new THREE.Mesh(ch.headGeo, [faceM, headM, eyes.socket, eyes.lidSocket]), { shadow: [skS, skS, skS, skS] }), body = pipe.add(new THREE.Mesh(ch.bodyGeo, bodyM), { shadow: skS });
  eyes.eyes.forEach((m, k) => pipe.add(m, { shadow: rigidShadow({ mM: { value: ch.eyes[k].M }, sMat: U.sMat }) })); pipe.add(eyes.teeth); pipe.add(eyes.tear, { order: 5 });
  const envs = {}; const E = {
    pipe, ch, U, T, S, baker, eyes, head, body, IRIS, envMeta,
    async env(name) { envs[name] = envs[name] || loadEnv(`${base}data/env_${name}.png`); const t = await envs[name]; U.envMap.value = t; envMeta[name].sh.forEach((c, i) => U.sh.value[i].fromArray(c)); this.envName = name; },
    async lighting(L) { await this.env(L.env); U.envGain.value = L.envGain; U.envRot.value = L.envRot || 0; pipe.setLights(L.lights); Object.assign(pipe.look, { exposure: .82, contrast: 1.32, sat: 1.27, temp: 0, ...L.look }); const b = L.bg || {}; pipe.bg.mode = b.env ? 1 : 0; pipe.bg.blur = b.blur ?? .4; pipe.bg.gain = b.gain ?? 1; pipe.bg.top.fromArray(b.top || [.05, .05, .055]); pipe.bg.bot.fromArray(b.bot || [.02, .02, .02]); pipe.bg.glow.fromArray(b.glow || [.1, .1, .1]); pipe.still = 0; },
    skin(p) { const c = toneColor(p.tone, p.warm || 0, p.red || 0); S.cTone.value.fromArray(c); S.tone.value = p.tone; eyes.mu.cSkin.value.fromArray(c); baker.set({ ...p, cTone: c }); if (p.oil !== undefined) S.oil.value = p.oil; if (p.lipGloss !== undefined) S.lipGloss.value = p.lipGloss; },
    hairColor(c) { for (const k in this.hair.sets) { const u = this.hair.sets[k].u; for (const q in c) if (u[q]) { const v = c[q]; if (Array.isArray(v)) u[q].value.fromArray(v); else u[q].value = v; } } },
    update(f) { ch.update(f); if (this.wear && (f.body || (f.id && this.wear.neckGap()))) this.wear.fit(); eyes.sync(); this.hair.follow(f.id); U.headInv.value.copy(ch.headM).invert(); },
  };
  E.hair = new HairSystem(E, HP); E.STYLES = STYLES; E.BEARDS = BEARDS; E.wear = new Wardrobe(E, base);
  const jv = new V3(); pipe.feet = v => ['l_foot', 'l_ball', 'r_foot', 'r_ball'].forEach((n, i) => { ch.joint(n, jv); v[i].set(jv.x, Math.max(2.6, jv.y - (i % 2 ? 0 : 2.2)), jv.z + (i % 2 ? 2.5 : -2), i % 2 ? 4.6 : 4.4); });
   Object.assign(E, { WEAR, FABRICS, PATTERNS, UNDER_OUTER }); return E;
}
