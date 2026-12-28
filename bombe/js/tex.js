// Procedural surfaces. Everything that needs exact lettering or an exact hole pattern is drawn here.
import * as THREE from 'three';
import { AZ } from './enigma.js';

let seed = 1234567;
export const rnd = () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return (seed >>> 0) / 4294967296; };
export const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
export let ANISO = 8; export const setAniso = v => (ANISO = v);

function finish(t, srgb, rep = true) {
  if (rep) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = ANISO; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t;
}
export const canvasTex = (c, srgb = true, rep = true) => finish(new THREE.CanvasTexture(c), srgb, rep);

// --- tiling noise fields ----------------------------------------------------
export function noise(n, r, passes = 2) {          // white noise blurred with wraparound, normalised 0..1
  let a = new Float32Array(n * n).map(() => rnd()), b = new Float32Array(n * n);
  const pass = (src, dst, dx, dy) => {
    const w = 2 * r + 1;
    for (let k = 0; k < n; k++) {
      let s = 0; const at = i => { i = (i + n) % n; return dx ? k * n + i : i * n + k; };
      for (let i = -r; i <= r; i++) s += src[at(i)];
      for (let i = 0; i < n; i++) { dst[at(i)] = s / w; s += src[at(i + r + 1)] - src[at(i - r)]; }
    }
  };
  if (r > 0) for (let p = 0; p < passes; p++) { pass(a, b, 1, 0); pass(b, a, 0, 1); }
  let lo = 1e9, hi = -1e9; for (const v of a) { if (v < lo) lo = v; if (v > hi) hi = v; }
  for (let i = 0; i < a.length; i++) a[i] = (a[i] - lo) / (hi - lo);
  return a;
}
const smooth = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };

export function normalTex(h, w, hh, strength, rep = true) {
  const d = new Uint8Array(w * hh * 4);
  for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) {
    const l = h[y * w + (x + w - 1) % w], r = h[y * w + (x + 1) % w];
    const u = h[((y + 1) % hh) * w + x], v = h[((y + hh - 1) % hh) * w + x];
    let nx = (l - r) * strength, ny = (v - u) * strength; const k = 1 / Math.hypot(nx, ny, 1), i = (y * w + x) * 4;
    d[i] = (nx * k * .5 + .5) * 255; d[i + 1] = (ny * k * .5 + .5) * 255; d[i + 2] = (k * .5 + .5) * 255; d[i + 3] = 255;
  }
  return finish(new THREE.DataTexture(d, w, hh, THREE.RGBAFormat), false, rep);
}
function greyTex(f, n, srgb) {
  const d = new Uint8Array(n * n * 4);
  for (let i = 0; i < n * n; i++) { const v = f(i, i % n, (i / n) | 0); const [r, g, b] = Array.isArray(v) ? v : [v, v, v]; d[i * 4] = r * 255; d[i * 4 + 1] = g * 255; d[i * 4 + 2] = b * 255; d[i * 4 + 3] = 255; }
  return finish(new THREE.DataTexture(d, n, n, THREE.RGBAFormat), srgb);
}
function heightOf(c) {                             // canvas luminance, flipped so v runs upward
  const { width: w, height: h } = c, d = c.getContext('2d').getImageData(0, 0, w, h).data, o = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) o[(h - 1 - y) * w + x] = d[(y * w + x) * 4] / 255;
  return o;
}

// --- finishes ---------------------------------------------------------------
export function crackle() {                        // wartime black wrinkle paint
  const n = 1024, a = noise(n, 3, 2), b = noise(n, 6, 2), big = noise(n, 90, 2);
  const h = a.map((v, i) => smooth(.36, .66, v * .65 + b[i] * .35));
  return {
    normal: normalTex(h, n, n, 2.6),
    rough: greyTex(i => .46 + (1 - h[i]) * .32 + big[i] * .1, n),
    map: greyTex(i => { const v = .010 + h[i] * .016 + big[i] * .004; return [Math.pow(v, .4545), Math.pow(v * 1.02, .4545), Math.pow(v * 1.0, .4545)]; }, n, true),
  };
}
export function bakelite() {                       // mahogany phenolic laminate
  const n = 512, a = noise(n, 1, 1), b = noise(n, 10, 2), c = noise(n, 50, 2);
  return {
    map: greyTex(i => { const v = .72 + b[i] * .3 + a[i] * .16 + c[i] * .14; return [Math.pow(.046 * v, .4545), Math.pow(.0135 * v, .4545), Math.pow(.0088 * v, .4545)]; }, n, true),
    rough: greyTex(i => .20 + b[i] * .14 + a[i] * .07 + c[i] * .12, n),
    normal: normalTex(b.map((v, i) => v * .7 + a[i] * .12), n, n, .55),
  };
}
export function brushed(tone = 1, dir = 1) {       // machined steel plate, streaks along u
  const n = 512, a = new Float32Array(n * n), stain = noise(n, 40, 2), fine = noise(n, 1, 1);
  for (let y = 0; y < n; y++) { let v = rnd(); for (let x = 0; x < n; x++) { v += (rnd() - .5) * .10; v = v * .985 + .5 * .015; a[dir ? y * n + x : x * n + y] = v; } }
  return {
    map: greyTex(i => { const s = tone * (.78 + a[i] * .07 - stain[i] * .16 + fine[i] * .05); return [s, s * (.985 - stain[i] * .03), s * (.955 - stain[i] * .08)]; }, n, true),
    rough: greyTex(i => .24 + a[i] * .18 + stain[i] * .20, n),
    normal: normalTex(a, n, n, .35),
  };
}
export function strands() {                        // twenty-six red wires laid up into one cable; u round, v along
  const w = 256, h = 256, c = canvas(w, h), g = c.getContext('2d'), H = canvas(w, h), hg = H.getContext('2d');
  g.fillStyle = '#4a0206'; g.fillRect(0, 0, w, h); hg.fillStyle = '#000'; hg.fillRect(0, 0, w, h);
  const N = 6;
  for (let k = -N; k < N * 2; k++) for (let s = 0; s < 14; s++) {
    const t = s / 13 - .5, x = (k + .5 + t * .92) * (w / N), lum = Math.sqrt(1 - 3.4 * t * t);
    const j = (Math.abs(k * 7 + s) % 5) / 5;
    g.strokeStyle = `rgb(${(150 + 70 * lum + 20 * j) | 0},${(10 + 22 * lum) | 0},${(20 + 26 * lum) | 0})`; g.lineWidth = w / N / 11;
    g.beginPath(); g.moveTo(x, 0); g.lineTo(x + w / N * 2, h); g.stroke();
    const e = (Math.max(0, lum) * 175 + (s % 2 ? 60 : 0)) | 0; hg.strokeStyle = `rgb(${e},${e},${e})`; hg.lineWidth = w / N / 11;
    hg.beginPath(); hg.moveTo(x, 0); hg.lineTo(x + w / N * 2, h); hg.stroke();
  }
  return { map: canvasTex(c), normal: normalTex(heightOf(H), w, h, 3.2) };
}

// --- polar drawings: u is the angle (counter-clockwise), v is the radius -----
const bakeRGB = (g, w, h, base, amp) => {
  const d = g.getImageData(0, 0, w, h), a = noise(512, 2, 1), b = noise(512, 24, 2);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4, k = (y % 512) * 512 + ((x >> 1) % 512), v = 1 + (a[k] - .5) * amp + (b[k] - .5) * amp * 1.4; d.data[i] = base[0] * v; d.data[i + 1] = base[1] * v; d.data[i + 2] = base[2] * v; d.data[i + 3] = 255; }
  g.putImageData(d, 0, 0);
};
function polarHoles(ctxs, W, H, R, r, count, rad, radV, styles, square = 0, phase = 0) {
  const perU = W / (2 * Math.PI * r), perV = H / R;
  for (let i = 0; i < count; i++) for (let wrap = -1; wrap <= 1; wrap++) {
    const x = (i + phase) / count * W + wrap * W, y = H - r * perV; if (x < -300 || x > W + 300) continue;
    ctxs.forEach((g, k) => {
      for (const [grow, col] of styles[k]) {
        g.fillStyle = col; const rx = (rad + grow) * perU, ry = (radV + grow) * perV;
        g.beginPath(); if (square) g.roundRect(x - rx, y - ry, rx * 2, ry * 2, [Math.min(rx, ry) * square]); else g.ellipse(x, y, rx, ry, 0, 0, 7); g.fill();
      }
    });
  }
}
const FONT = '600 100px "Gill Sans","Gill Sans MT","Lato","Trebuchet MS","Helvetica Neue",Arial,sans-serif';
export function polarLetters(g, W, H, R, r, size, order, fill) {
  const perU = W / (2 * Math.PI * r), perV = H / R;
  g.save(); g.fillStyle = fill; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = FONT;
  for (let i = 0; i < 26; i++) for (const wrap of [0, W]) {
    g.setTransform(-size * perU / 100 * 1.38, 0, 0, size * perV / 100 * 1.38, i / 26 * W + (i === 0 ? wrap : 0), H - r * perV);
    g.fillText(order[i], 0, 5);
  }
  g.restore();
}
export const FACE_R = .0562;
export function drumFace(kind = 'enigma') {
  const W = 4096, H = 512, R = FACE_R, c = canvas(W, H), g = c.getContext('2d', { willReadFrequently: true });
  const m = canvas(W, H), mg = m.getContext('2d'), hc = canvas(W, H), hg = hc.getContext('2d', { willReadFrequently: true });
  const gold = kind === 'gold', blank = kind === 'dummy';
  bakeRGB(g, W, H, gold || blank ? [17, 16, 16] : [63, 27, 22], .34);
  const Y = r => H - r / R * H;
  // roughness in green, metalness in blue
  mg.fillStyle = 'rgb(0,62,0)'; mg.fillRect(0, 0, W, H); hg.fillStyle = '#808080'; hg.fillRect(0, 0, W, H);
  if (!blank) {
    const ring = g.createLinearGradient(0, 0, 0, Y(.048)); const col = gold ? ['#1c1a18', '#26231f'] : ['#6e5b57', '#7c6864'];
    ring.addColorStop(0, col[0]); ring.addColorStop(.5, col[1]); ring.addColorStop(1, col[0]);
    g.fillStyle = ring; g.fillRect(0, 0, W, Y(.048)); mg.fillStyle = gold ? 'rgb(0,90,0)' : 'rgb(0,104,70)'; mg.fillRect(0, 0, W, Y(.048));
    for (let i = 0; i < 1500; i++) { g.fillStyle = `rgba(${rnd() < .5 ? '255,240,230' : '40,20,16'},${rnd() * .10})`; g.fillRect(rnd() * W, rnd() * Y(.048), 8 + rnd() * 50, 1 + rnd() * 2); }
    hg.fillStyle = '#a0a0a0'; hg.fillRect(0, 0, W, Y(.0482)); g.fillStyle = 'rgba(0,0,0,.55)'; g.fillRect(0, Y(.0482), W, 5);
    const order = gold ? [...AZ].reverse() : [...AZ];
    polarLetters(g, W, H, R, .0521, .0050, order, gold ? '#f1d58a' : '#fbf6ee');
  }
  if (!blank) polarHoles([g, mg, hg], W, H, R, .0284, 12, .0044, .0044, [[[.0004, '#8a5a4a'], [0, '#120706'], [-.0008, '#070303']], [[0, 'rgb(0,220,0)']], [[.0004, '#686868'], [0, '#202020']]], 0, .5);
  polarHoles([g, mg, hg], W, H, R, .0412, 3, .0021, .0021, [[[.0003, '#1a0b09'], [0, '#c9c6c0'], [-.0016, '#5a5650']], [[0, 'rgb(0,70,255)']], [[0, '#c0c0c0'], [-.0016, '#404040']]], 0, .5);
  return { map: canvasTex(c), rm: canvasTex(m, false), normal: normalTex(heightOf(hc), W, H, 3) };
}
export const COMM_R = .0578;
export function commutator() {                     // cream moulding with four rings of twenty-six contacts
  const W = 4096, H = 512, R = COMM_R, c = canvas(W, H), g = c.getContext('2d', { willReadFrequently: true });
  const m = canvas(W, H), mg = m.getContext('2d'), hc = canvas(W, H), hg = hc.getContext('2d', { willReadFrequently: true });
  bakeRGB(g, W, H, [232, 208, 138], .07); mg.fillStyle = 'rgb(0,58,0)'; mg.fillRect(0, 0, W, H); hg.fillStyle = '#b0b0b0'; hg.fillRect(0, 0, W, H);
  const Y = r => H - r / R * H;
  for (const r of [.0555, .0487, .0413, .0338, .0262]) { hg.fillStyle = '#8c8c8c'; hg.fillRect(0, Y(r), W, 3); g.fillStyle = 'rgba(90,60,10,.35)'; g.fillRect(0, Y(r), W, 3); }
  const slot = (r, a, b, sq, ph = 0) => polarHoles([g, mg, hg], W, H, R, r, 26, a, b,
    [[[.0003, '#8d6f2c'], [0, '#241606'], [-.0006, '#6d5224'], [-.0013, '#8f7136']], [[0, 'rgb(0,92,170)']], [[0, '#202020'], [-.0007, '#4c4c4c']]], sq, ph);
  slot(.0520, .0036, .0021, .7); slot(.0450, .0029, .0020, .8, .5); slot(.0376, .0021, .0019, 0, 0); slot(.0302, .0017, .0017, 0, .5);
  slot(.0232, .0015, .0015, 0, 0);
  return { map: canvasTex(c), rm: canvasTex(m, false), normal: normalTex(heightOf(hc), W, H, 4) };
}

// --- an atlas for engraved plates, so hundreds of labels cost one draw -------
export class Labels {
  constructor(size = 2048) { this.c = canvas(size, size); this.g = this.c.getContext('2d'); this.g.fillStyle = '#000'; this.x = this.y = 2; this.row = 0; this.cache = new Map(); this.items = []; this.size = size; }
  cell(text, o) {
    const key = JSON.stringify([text, o]); if (this.cache.has(key)) return this.cache.get(key);
    const { w, h, bg = '#0b0b0c', fg = '#efe9dc', px = 34, font = '600', align = 'center', round = 0, family = '"Gill Sans","Gill Sans MT","Lato","Trebuchet MS",Arial,sans-serif', draw } = o;
    if (this.x + w + 4 > this.size) { this.x = 2; this.y += this.row + 4; this.row = 0; }
    if (this.y + h > this.size) console.warn('label atlas full', text);
    const g = this.g, x = this.x, y = this.y; this.x += w + 4; this.row = Math.max(this.row, h);
    g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip();
    if (bg) { g.fillStyle = bg; g.fillRect(x, y, w, h); }
    g.translate(x, y);
    if (draw) draw(g, w, h); else {
      g.fillStyle = fg; g.font = `${font} ${px}px ${family}`; g.textAlign = align; g.textBaseline = 'middle';
      const lines = String(text).split('\n'); lines.forEach((t, i) => g.fillText(t, align === 'center' ? w / 2 : 8, h / 2 + (i - (lines.length - 1) / 2) * px * 1.22 + px * .05));
    }
    g.restore(); const s = this.size, r = { u0: x / s, u1: (x + w) / s, v0: 1 - (y + h) / s, v1: 1 - y / s }; this.cache.set(key, r); return r;
  }
  add(text, o, m4, w, h) { this.items.push([this.cell(text, o), m4, w, h]); }
  mesh(mat) {
    const P = [], U = [], N = [], I = [], v = new THREE.Vector3(), n = new THREE.Matrix3();
    this.items.forEach(([c, m, w, h], k) => {
      n.getNormalMatrix(m);
      for (const [a, b] of [[-.5, -.5], [.5, -.5], [.5, .5], [-.5, .5]]) { v.set(a * w, b * h, 0).applyMatrix4(m); P.push(v.x, v.y, v.z); v.set(0, 0, 1).applyMatrix3(n).normalize(); N.push(v.x, v.y, v.z); U.push(a < 0 ? c.u0 : c.u1, b < 0 ? c.v0 : c.v1); }
      I.push(k * 4, k * 4 + 1, k * 4 + 2, k * 4, k * 4 + 2, k * 4 + 3);
    });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I);
    mat.map = canvasTex(this.c, true, false); const mesh = new THREE.Mesh(g, mat); mesh.receiveShadow = true; return mesh;
  }
}
