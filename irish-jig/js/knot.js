// Celtic interlace. Any closed curve with a height function z(t) weaves over and under itself
// when its pieces are painted from low to high. The same curves drive the 3D ring on stage.
import * as THREE from 'three';

export const triquetra = (t) => [(Math.sin(t) + 2 * Math.sin(2 * t)) / 3, (Math.cos(t) - 2 * Math.cos(2 * t)) / 3, -Math.sin(3 * t)];
export const rosette = (p, q, a) => (t) => { const th = t * q, r = 1 + a * Math.cos(p * t); return [r * Math.sin(th) / (1 + a), r * Math.cos(th) / (1 + a), Math.sin(p * t)]; };

// r = thread mask, g = thread height, b = crystals
export function strokeKnot(g, curves, w, { gap = 0.55, steps = 420, tone = 255 } = {}) {
  const seg = [];
  for (const { f, t0 = 0, t1 = Math.PI * 2, n = steps } of curves) for (let i = 0; i < n; i++) {
    const a = t0 + ((t1 - t0) * (i - 0.35)) / n, b = t0 + ((t1 - t0) * (i + 1.35)) / n, p = f(a), m = f((a + b) / 2), q = f(b);
    seg.push([m[2], p, m, q]);
  }
  seg.sort((a, b) => a[0] - b[0]);
  g.lineCap = 'butt';
  const B = 14, per = Math.ceil(seg.length / B);
  for (let k = 0; k < B; k++) {
    const part = seg.slice(k * per, (k + 1) * per);
    const path = () => { g.beginPath(); for (const s of part) { g.moveTo(s[1][0], s[1][1]); g.quadraticCurveTo(s[2][0], s[2][1], s[3][0], s[3][1]); } g.stroke(); };
    g.strokeStyle = 'rgb(0,0,0)'; g.lineWidth = w * (1 + gap); path();
    for (const [f, h] of [[1, 0.25], [0.82, 0.5], [0.6, 0.75], [0.34, 1]]) { g.strokeStyle = `rgb(${tone},${Math.round(255 * h)},0)`; g.lineWidth = w * f; path(); }
  }
}

export const place = (f, x, y, s, rot = 0, sy = s) => { const c = Math.cos(rot), n = Math.sin(rot); return (t) => { const p = f(t); return [x + (p[0] * c - p[1] * n) * s, y - (p[0] * n + p[1] * c) * sy, p[2]]; }; };

// a horizontal plait of `k` strands filling x0..x1 around y
export function braid(g, x0, x1, y, amp, waves, w, k = 3, vertical = false) {
  const c = [];
  for (let i = 0; i < k; i++) { const ph = (i * Math.PI * 2) / k; c.push({ t0: 0, t1: 1, n: waves * 46, f: (t) => { const a = t * waves * Math.PI * 2 + ph, u = x0 + (x1 - x0) * t, v = y + Math.sin(a) * amp; return vertical ? [v, u, Math.cos(a * (k === 3 ? 2 : 1) + (k === 3 ? ph : 0))] : [u, v, Math.cos(a * (k === 3 ? 2 : 1) + (k === 3 ? ph : 0))]; } }); }
  strokeKnot(g, c, w);
}
export function cord(g, pts, w) { for (const [f, h] of [[1, 0.35], [0.7, 0.7], [0.35, 1]]) { g.strokeStyle = `rgb(255,${255 * h | 0},0)`; g.lineWidth = w * f; g.lineJoin = 'round'; g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); g.stroke(); } }
export function gem(g, x, y, r) { g.fillStyle = 'rgb(0,0,0)'; g.beginPath(); g.arc(x, y, r * 1.35, 0, 7); g.fill(); const G = g.createRadialGradient(x, y, 0, x, y, r); G.addColorStop(0, 'rgb(0,255,255)'); G.addColorStop(0.75, 'rgb(0,200,255)'); G.addColorStop(1, 'rgb(0,60,255)'); g.fillStyle = G; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }

export function canvasTex(w, h, draw, repeat) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, w, h); draw(g, w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.NoColorSpace; t.anisotropy = 8; if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
