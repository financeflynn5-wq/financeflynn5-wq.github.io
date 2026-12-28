// Loads packed geometry (base64 in JSON) and images shipped beside the page.
import * as THREE from 'three';
const u8 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
export const progress = { done: 0, total: 1, cb: () => {} };
const tick = () => { progress.done++; progress.cb(progress.done / progress.total); };
export async function json(url) { const r = await fetch(url); if (!r.ok) throw new Error(url + ' ' + r.status); const j = await r.json(); tick(); return j; }
// Pictures travel in a few packs, so the page makes 6 requests instead of 226.
const PACKS = 6, packs = Array.from({ length: PACKS }, (_, i) => fetch(`data/images-${i}.json`).then(r => { if (!r.ok) throw new Error('images ' + r.status); return r.json(); }).then(j => { progress.done += 24; tick(); return j; }));
packs.forEach(p => p.catch(() => {}));
const all = Promise.all(packs).then(l => Object.assign({}, ...l)); all.catch(() => {});
export async function image(url) {
  const name = url.split('/').pop(), P = await all; if (!P[name]) throw new Error('image ' + url);
  const u = URL.createObjectURL(new Blob([u8(P[name])], { type: 'image/webp' }));
  return new Promise((ok, no) => { const i = new Image(); i.onload = () => { URL.revokeObjectURL(u); tick(); ok(i); }; i.onerror = () => no(new Error('image ' + url)); i.src = u; });
}
export async function texture(url, { srgb = false, repeat = true, aniso = 8 } = {}) {
  const t = new THREE.Texture(await image(url));
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = aniso; t.needsUpdate = true; return t;
}
export function geometry(o) {
  const g = new THREE.BufferGeometry(), q = new Uint16Array(u8(o.p).buffer), p = new Float32Array(o.n * 3);
  for (let i = 0; i < p.length; i++) p[i] = q[i] * o.s + o.o[i % 3];
  g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(u8(o.nr).buffer), 3, true));
  if (o.c) g.setAttribute('color', new THREE.BufferAttribute(u8(o.c), 4, true));
  if (o.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(u8(o.uv).buffer), 2));
  if (typeof o.f === 'string') g.setAttribute('aFinger', new THREE.BufferAttribute(u8(o.f), 4, false));
  if (o.sk) { g.setAttribute('skinIndex', new THREE.BufferAttribute(u8(o.sk), 4, false)); g.setAttribute('skinWeight', new THREE.BufferAttribute(u8(o.sw), 4, true)); }
  const ib = u8(o.i).buffer; g.setIndex(new THREE.BufferAttribute(o.i32 ? new Uint32Array(ib) : new Uint16Array(ib), 1));
  return g;
}
