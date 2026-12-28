// Signed-distance sculpting kit: primitives, smooth blends and a sparse surface-nets mesher.
// Every body part of the dancer is sculpted with these functions, there are no model files.
import * as THREE from 'three';

export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const lerp = (a, b, t) => a + (b - a) * t;
export const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// polynomial smooth min / max
export function smin(a, b, k) { const h = k - Math.abs(a - b); return h > 0 ? Math.min(a, b) - (h * h) / (4 * k) : Math.min(a, b); }
export function smax(a, b, k) { const h = k - Math.abs(a - b); return h > 0 ? Math.max(a, b) + (h * h) / (4 * k) : Math.max(a, b); }

export function ball(x, y, z, cx, cy, cz, r) { x -= cx; y -= cy; z -= cz; return Math.sqrt(x * x + y * y + z * z) - r; }

export function ell(x, y, z, cx, cy, cz, rx, ry, rz) {
  x = (x - cx) / rx; y = (y - cy) / ry; z = (z - cz) / rz;
  const k0 = Math.sqrt(x * x + y * y + z * z);
  x /= rx; y /= ry; z /= rz;
  const k1 = Math.sqrt(x * x + y * y + z * z);
  return k1 < 1e-9 ? -Math.min(rx, ry, rz) : (k0 * (k0 - 1)) / k1;
}

// ellipsoid pitched about x by angle whose cos/sin are given
export function ellPitch(x, y, z, cx, cy, cz, rx, ry, rz, c, s) {
  y -= cy; z -= cz;
  return ell(x, y * c + z * s, -y * s + z * c, cx, 0, 0, rx, ry, rz);
}

// capsule whose radius runs from r1 at a to r2 at b
export function cone(x, y, z, ax, ay, az, bx, by, bz, r1, r2) {
  const px = x - ax, py = y - ay, pz = z - az, dx = bx - ax, dy = by - ay, dz = bz - az;
  const h = clamp((px * dx + py * dy + pz * dz) / (dx * dx + dy * dy + dz * dz), 0, 1);
  const qx = px - dx * h, qy = py - dy * h, qz = pz - dz * h;
  return Math.sqrt(qx * qx + qy * qy + qz * qz) - (r1 + (r2 - r1) * h);
}

export function box(x, y, z, cx, cy, cz, hx, hy, hz, r) {
  x = Math.abs(x - cx) - hx + r; y = Math.abs(y - cy) - hy + r; z = Math.abs(z - cz) - hz + r;
  const a = Math.max(x, 0), b = Math.max(y, 0), c = Math.max(z, 0);
  return Math.sqrt(a * a + b * b + c * c) + Math.min(Math.max(x, y, z), 0) - r;
}

/**
 * Mesh the zero level of `f` inside `bounds` at cell size `h`.
 * Blocks far from the surface are skipped; vertices are then relaxed onto the exact surface.
 */
export function mesh(f, bounds, h, opt = {}) {
  const [x0, y0, z0, x1, y1, z1] = bounds;
  const B = 6;
  const nx = Math.ceil((x1 - x0) / h / B) * B + 1, ny = Math.ceil((y1 - y0) / h / B) * B + 1, nz = Math.ceil((z1 - z0) / h / B) * B + 1;
  const g = new Float32Array(nx * ny * nz).fill(1e3);
  const id = (i, j, k) => i + nx * (j + ny * k);
  const half = (B * h) / 2, reach = half * 1.7321 * (opt.slack || 1.35) + h;
  const live = [];
  for (let k = 0; k < nz - 1; k += B) for (let j = 0; j < ny - 1; j += B) for (let i = 0; i < nx - 1; i += B) {
    const d = f(x0 + i * h + half, y0 + j * h + half, z0 + k * h + half);
    if (Math.abs(d) < reach) live.push(i, j, k);
    else if (d < 0) for (let c = 0; c <= B; c++) for (let b = 0; b <= B; b++) for (let a = 0; a <= B; a++) g[id(i + a, j + b, k + c)] = -1e3;
  }
  for (let n = 0; n < live.length; n += 3) {
    const i = live[n], j = live[n + 1], k = live[n + 2];
    for (let c = 0; c <= B; c++) for (let b = 0; b <= B; b++) for (let a = 0; a <= B; a++) {
      const q = id(i + a, j + b, k + c);
      if (Math.abs(g[q]) >= 1e3) g[q] = f(x0 + (i + a) * h, y0 + (j + b) * h, z0 + (k + c) * h);
    }
  }
  const vid = new Map(), pos = [], idx = [];
  const E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  const v = new Float64Array(8);
  for (let n = 0; n < live.length; n += 3) {
    for (let c = 0; c < B; c++) for (let b = 0; b < B; b++) for (let a = 0; a < B; a++) {
      const i = live[n] + a, j = live[n + 1] + b, k = live[n + 2] + c;
      let m = 0;
      for (let q = 0; q < 8; q++) { v[q] = g[id(i + (q & 1), j + ((q >> 1) & 1), k + (q >> 2))]; if (v[q] < 0) m |= 1 << q; }
      if (m === 0 || m === 255) continue;
      let sx = 0, sy = 0, sz = 0, cnt = 0;
      for (const [p, q] of E) {
        if ((v[p] < 0) === (v[q] < 0)) continue;
        const t = v[p] / (v[p] - v[q]);
        sx += (p & 1) + ((q & 1) - (p & 1)) * t;
        sy += ((p >> 1) & 1) + (((q >> 1) & 1) - ((p >> 1) & 1)) * t;
        sz += (p >> 2) + ((q >> 2) - (p >> 2)) * t;
        cnt++;
      }
      vid.set(id(i, j, k), pos.length / 3);
      pos.push(x0 + (i + sx / cnt) * h, y0 + (j + sy / cnt) * h, z0 + (k + sz / cnt) * h);
    }
  }
  const quad = (a, b, c, d, flip) => {
    if (a === undefined || b === undefined || c === undefined || d === undefined) return;
    if (flip) idx.push(a, c, b, b, c, d); else idx.push(a, b, c, b, d, c);
  };
  for (const [key] of vid) {
    const i = key % nx, j = Math.floor(key / nx) % ny, k = Math.floor(key / (nx * ny));
    const s0 = g[key] < 0;
    if (j > 0 && k > 0 && s0 !== g[id(i + 1, j, k)] < 0) quad(vid.get(id(i, j - 1, k - 1)), vid.get(id(i, j, k - 1)), vid.get(id(i, j - 1, k)), vid.get(key), !s0);
    if (i > 0 && k > 0 && s0 !== g[id(i, j + 1, k)] < 0) quad(vid.get(id(i - 1, j, k - 1)), vid.get(id(i, j, k - 1)), vid.get(id(i - 1, j, k)), vid.get(key), s0);
    if (i > 0 && j > 0 && s0 !== g[id(i, j, k + 1)] < 0) quad(vid.get(id(i - 1, j - 1, k)), vid.get(id(i, j - 1, k)), vid.get(id(i - 1, j, k)), vid.get(key), !s0);
  }
  const P = new Float32Array(pos), N = new Float32Array(pos.length), e = opt.eps || h * 0.5;
  const nrm = [0, 0, 0];
  const grad = (x, y, z, q) => {
    // tetrahedral gradient: four samples instead of six
    const a = f(x + q, y - q, z - q), b = f(x - q, y - q, z + q), c = f(x - q, y + q, z - q), d = f(x + q, y + q, z + q);
    const gx = a - b - c + d, gy = -a - b + c + d, gz = -a + b - c + d, l = Math.hypot(gx, gy, gz) || 1;
    nrm[0] = gx / l; nrm[1] = gy / l; nrm[2] = gz / l; return l / (4 * q);
  };
  for (let i = 0; i < P.length; i += 3) {
    let x = P[i], y = P[i + 1], z = P[i + 2];
    for (let r = 0; r < 2; r++) {
      const gl = grad(x, y, z, e), d = clamp(f(x, y, z) / Math.max(gl, 0.5), -h, h);
      x -= nrm[0] * d; y -= nrm[1] * d; z -= nrm[2] * d;
    }
    grad(x, y, z, e);
    P[i] = x; P[i + 1] = y; P[i + 2] = z; N[i] = nrm[0]; N[i + 1] = nrm[1]; N[i + 2] = nrm[2];
  }
  // baked ambient occlusion: march the field along the normal
  const A = new Float32Array(P.length / 3), ao = opt.ao || f, R = opt.aoRadius || h * 14;
  for (let i = 0; i < A.length; i++) {
    let o = 0, w = 1;
    for (let s = 1; s <= 4; s++) {
      const t = (R * s) / 4;
      o += w * Math.max(0, t - ao(P[i * 3] + N[i * 3] * t, P[i * 3 + 1] + N[i * 3 + 1] * t, P[i * 3 + 2] + N[i * 3 + 2] * t)) / t;
      w *= 0.75;
    }
    A[i] = clamp(1 - o * 0.42, 0.12, 1);
  }
  const G = new THREE.BufferGeometry();
  G.setAttribute('position', new THREE.BufferAttribute(P, 3));
  G.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  G.setAttribute('aoBake', new THREE.BufferAttribute(A, 1));
  G.setIndex(idx.length && P.length / 3 > 65535 ? new THREE.BufferAttribute(new Uint32Array(idx), 1) : new THREE.BufferAttribute(new Uint16Array(idx), 1));
  return G;
}

// deterministic random numbers so every load builds the same dancer
export function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
