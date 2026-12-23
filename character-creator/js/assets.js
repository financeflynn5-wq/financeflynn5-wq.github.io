// Loading: gzip'd binary packs, textures and environment maps.
import * as THREE from '../lib/three.module.js';

export const progress = { total: 1, done: 0, cb: null };
function tick(n) { progress.done += n; progress.cb && progress.cb(Math.min(1, progress.done / progress.total)); }

async function fetchBytes(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  const rd = r.body.getReader(), parts = []; let n = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); n += value.length; tick(value.length); }
  const out = new Uint8Array(n); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}
const inflate = async (u8, kind) => new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(new DecompressionStream(kind))).arrayBuffer());
// Data packs travel as greyscale PNGs (every host serves those); they are read by hand so no colour management touches a byte.
async function unpng(u8) {
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength), w = dv.getUint32(16), h = dv.getUint32(20), idat = [];
  for (let p = 8; p < u8.length;) { const n = dv.getUint32(p); if (dv.getUint32(p + 4) === 0x49444154) idat.push(u8.subarray(p + 8, p + 8 + n)); p += n + 12; }
  const z = await inflate(idat.length > 1 ? await new Blob(idat).arrayBuffer() : idat[0], 'deflate'), o = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) o.set(z.subarray(y * (w + 1) + 1, (y + 1) * (w + 1)), y * w);
  return o.slice(4, 4 + new DataView(o.buffer).getUint32(0, true));
}
async function gunzip(u8) { return u8[0] === 0x89 && u8[1] === 0x50 ? unpng(u8) : u8[0] === 0x1f && u8[1] === 0x8b ? inflate(u8, 'gzip') : u8; }
export const loadBytes = async (url) => gunzip(await fetchBytes(url));

const TA = { u8: Uint8Array, i8: Int8Array, u16: Uint16Array, i16: Int16Array, u32: Uint32Array, f32: Float32Array };
// q16 arrays: zig-zag deltas along the vertex axis, stored as low/high byte planes
export async function loadPack(url) {
  const u = await loadBytes(url), dv = new DataView(u.buffer, u.byteOffset), hl = dv.getUint32(0, true);
  const h = JSON.parse(new TextDecoder().decode(u.subarray(4, 4 + hl))), base = u.byteOffset + 4 + hl, out = { meta: h.meta };
  for (const [name, m] of Object.entries(h.arrays)) {
    const n = m.shape.reduce((a, b) => a * b, 1);
    if (m.t !== 'q16') { out[name] = new TA[m.t](u.buffer.slice(base + m.off, base + m.off + n * TA[m.t].BYTES_PER_ELEMENT)); continue; }
    const c = m.shape[m.shape.length - 1], v = m.shape[m.shape.length - 2], k = n / (c * v), lo = u.subarray(4 + hl + m.off), step = m.step, a = new Float32Array(n);
    let p = 0;
    for (let i = 0; i < k; i++) for (let d = 0; d < c; d++) {
      let acc = 0, w = i * v * c + d;
      for (let j = 0; j < v; j++, p++, w += c) { const z = lo[p] | (lo[p + n] << 8); acc = ((acc + ((z >>> 1) ^ -(z & 1))) << 16) >> 16; a[w] = acc * step; }
    }
    out[name] = a;
  }
  return out;
}
export async function loadTex(url, o = {}) {
  const b = await createImageBitmap(new Blob([await fetchBytes(url)]), { imageOrientation: 'none', premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  const t = new THREE.Texture(b); t.flipY = false; t.colorSpace = THREE.NoColorSpace;
  t.wrapS = t.wrapT = o.repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  t.generateMipmaps = o.mips !== false; t.minFilter = t.generateMipmaps ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter; t.magFilter = THREE.LinearFilter;
  t.anisotropy = o.aniso || 4; t.needsUpdate = true; return t;
}
export async function loadEnv(url) {
  const u = await loadBytes(url), all = new Uint32Array(u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength)), mips = []; let o = 0;
  for (let i = 0; i < 6; i++) { const w = 512 >> i, h = 256 >> i; mips.push({ data: all.subarray(o, o + w * h), width: w, height: h }); o += w * h; }
  const t = new THREE.DataTexture(mips[0].data, 512, 256, THREE.RGBFormat, THREE.UnsignedInt5999Type);
  t.mipmaps = mips; t.wrapS = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = false; t.needsUpdate = true;
  return t;
}

// small pictures for the choice buttons, kept together in one file so they all appear at once
const THUMB = {}; export async function loadThumbs(url) { try { Object.assign(THUMB, await fetch(url).then(r => r.json())); } catch (e) { console.warn('no button pictures', e); } }
export const thumb = n => THUMB[n] ? 'data:image/jpeg;base64,' + THUMB[n] : '';
