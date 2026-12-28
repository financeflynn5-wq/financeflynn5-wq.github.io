// Pure mathematics of the n-cube. No drawing here, so it can be tested on its own.
//
// The n-cube is the set of points (±1, ±1, … ±1) and everything between them.
// To see it, we apply one 4×n matrix G: each of its n columns says where one
// edge direction of the cube lands. The first three entries of a column are
// screen space (x, y, z); the fourth (w) is depth along one hidden direction,
// which is only used for the 4D perspective view around the tesseract.
//
// Rows of G are orthonormal for d >= 4, so the picture is a true orthogonal
// projection of the real n-cube, not an artist's impression of one.

export const MAX = 100;

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const smooth = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };
export const sweep = x => { x = clamp(x); return x * x * x * (x * (6 * x - 15) + 10); };

/** S^(-1/2) for a symmetric positive definite 4×4 matrix, by Jacobi rotations. */
export function invSqrt4(S) {
  const a = Float64Array.from(S), v = new Float64Array(16);
  for (let i = 0; i < 4; i++) v[i * 5] = 1;
  for (let it = 0; it < 30; it++) {
    let off = 0;
    for (let p = 0; p < 3; p++) for (let q = p + 1; q < 4; q++) {
      const apq = a[p * 4 + q]; off += apq * apq;
      if (Math.abs(apq) < 1e-300) continue;
      const th = (a[q * 5] - a[p * 5]) / (2 * apq);
      const t = (th >= 0 ? 1 : -1) / (Math.abs(th) + Math.sqrt(th * th + 1));
      const c = 1 / Math.sqrt(t * t + 1), s = t * c;
      for (let k = 0; k < 4; k++) { const x = a[k * 4 + p], y = a[k * 4 + q]; a[k * 4 + p] = c * x - s * y; a[k * 4 + q] = s * x + c * y; }
      for (let k = 0; k < 4; k++) { const x = a[p * 4 + k], y = a[q * 4 + k]; a[p * 4 + k] = c * x - s * y; a[q * 4 + k] = s * x + c * y; }
      for (let k = 0; k < 4; k++) { const x = v[k * 4 + p], y = v[k * 4 + q]; v[k * 4 + p] = c * x - s * y; v[k * 4 + q] = s * x + c * y; }
    }
    if (off < 1e-26) break;
  }
  const r = new Float64Array(16);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++)
    for (let k = 0; k < 4; k++) r[i * 4 + j] += v[i * 4 + k] * v[j * 4 + k] / Math.sqrt(Math.max(a[k * 5], 1e-12));
  return r;
}

/** How much of each axis has been swept out at continuous dimension d. */
export function weights(d, out = new Float64Array(MAX)) {
  const n = Math.floor(d + 1e-9);
  for (let k = 0; k < MAX; k++) out[k] = k < n ? 1 : k === n ? sweep(d - n) : 0;
  return out;
}

const w = new Float64Array(MAX), M = new Float64Array(4 * MAX);

/**
 * Column images of the d-cube's edge directions, written to out as xyzw per axis.
 *   phi   angle of a rotation in the x–w plane (the tesseract turning inside out)
 *   psi   angle of a rotation in the z–w plane of the symmetric frame
 *   alpha tilts the view towards further hidden planes, 0 = the symmetric view
 *   flat  1 = use the symmetric frame at every dimension, 0 = familiar views up to 4D
 */
export function frame(d, { phi = 0, psi = 0, alpha = 0, flat = 0 } = {}, out = new Float32Array(4 * MAX)) {
  weights(d, w);
  const n = Math.min(MAX, Math.ceil(d - 1e-9));
  let eff = 0; for (let k = 0; k < n; k++) eff += w[k];
  // m blends from "one axis per screen direction" to the Coxeter frame, whose
  // columns sit at equal angles pi/n. Seen face-on it is the regular 2n-gon rosette.
  const m = Math.max(flat, smooth(4, 5.6, d));
  // Between 4 and 6 dimensions some angles would whip the frame round; stay near a calm one.
  const turns = psi - 2.5 - 2 * Math.PI * Math.round((psi - 2.5) / (2 * Math.PI));
  psi = (2.5 + turns * smooth(4.8, 5.8, d)) * smooth(3, 4, d);
  const al = alpha * smooth(6, 11, d), be = alpha * 0.8 * smooth(8, 14, d);
  const ca = Math.cos(al), sa = Math.sin(al), cb = Math.cos(be), sb = Math.sin(be);
  const g = Math.sqrt(2 / eff), cp = Math.cos(phi), sp = Math.sin(phi);
  for (let k = 0; k < n; k++) {
    const t = Math.PI * k / eff;
    let x = g * (ca * Math.cos(t) + sa * Math.cos(5 * t));
    let y = g * (ca * Math.sin(t) + sa * Math.sin(5 * t));
    let z = g * (cb * Math.cos(3 * t + psi) + sb * Math.cos(7 * t - psi));
    let u = g * (cb * Math.sin(3 * t + psi) + sb * Math.sin(7 * t - psi));
    // Signs and order of axes are free choices on a cube; these line the two frames up.
    const ax = [x, y, z * smooth(2, 3, d), u * smooth(3, 4, d)], e = [0, 0, 0, 0];
    if (k < 4) e[k] = 1;
    for (let r = 0; r < 4; r++) ax[r] = (m * ax[r] + (1 - m) * e[r]) * w[k];
    M[k * 4] = cp * ax[0] - sp * ax[3]; M[k * 4 + 1] = ax[1]; M[k * 4 + 2] = ax[2]; M[k * 4 + 3] = sp * ax[0] + cp * ax[3];
  }
  out.fill(0);
  // Below four dimensions the picture is the cube itself (nothing is hidden).
  if (d <= 4 && !flat) { for (let k = 0; k < n * 4; k++) out[k] = M[k]; return n; }
  const S = new Float64Array(16);
  for (let k = 0; k < n; k++) for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) S[i * 4 + j] += M[k * 4 + i] * M[k * 4 + j];
  // With fewer than four axes some rows are empty; keep them empty.
  const T = S.slice(); if (d < 4) for (let i = 0; i < 4; i++) T[i * 5] += 1e-9 + (1 - w[i] * w[i]);
  const R = invSqrt4(T);
  for (let k = 0; k < n; k++) for (let i = 0; i < 4; i++) {
    let s = 0; for (let j = 0; j < 4; j++) s += R[i * 4 + j] * M[k * 4 + j];
    out[k * 4 + i] = s;
  }
  return n;
}

/** 4D perspective strength: full at the tesseract, gone by 6D, where the view is orthogonal. */
export const perspective = d => (1 / 3) * (1 - smooth(4.2, 6, d));

/**
 * Where each pair of faces of the shadow's outline sits. The projection of an n-cube
 * is a zonohedron: axes i and j span two parallel faces, found by pushing every other
 * axis as far as it goes along the face normal. Writes xyz per pair, pairs ordered by j.
 */
export const NUDGE = new Float32Array(3 * MAX); // settles ties when three directions share a plane
for (let k = 0; k < MAX; k++) [0.7549, 0.5698, 0.4301].forEach((r, a) => { NUDGE[k * 3 + a] = (((k + 1) * r) % 1 - 0.5) * 2e-4; });
const nx = new Float64Array(3 * MAX);
export function shellCentres(G, n, out) {
  for (let k = 0; k < n; k++) for (let a = 0; a < 3; a++) nx[k * 3 + a] = G[k * 4 + a] + NUDGE[k * 3 + a];
  let c = 0;
  for (let j = 1; j < n; j++) {
    const bx = nx[j * 3], by = nx[j * 3 + 1], bz = nx[j * 3 + 2];
    for (let i = 0; i < j; i++) {
      const ax = nx[i * 3], ay = nx[i * 3 + 1], az = nx[i * 3 + 2];
      const ux = ay * bz - az * by, uy = az * bx - ax * bz, uz = ax * by - ay * bx;
      let x = 0, y = 0, z = 0;
      for (let k = 0; k < n; k++) {
        if (k === i || k === j) continue;
        const o = k * 4;
        if (ux * nx[k * 3] + uy * nx[k * 3 + 1] + uz * nx[k * 3 + 2] >= 0) { x += G[o]; y += G[o + 1]; z += G[o + 2]; }
        else { x -= G[o]; y -= G[o + 1]; z -= G[o + 2]; }
      }
      out[c++] = x; out[c++] = y; out[c++] = z;
    }
  }
  return c / 3;
}

/** Farthest the shadow reaches in direction (x,y,z): the support function of the zonohedron. */
export function reach(G, n, x, y, z) {
  let s = 0; for (let k = 0; k < n; k++) s += Math.abs(G[k * 4] * x + G[k * 4 + 1] * y + G[k * 4 + 2] * z);
  return s;
}

/* ---- exact counts, as BigInt ---- */
export const corners = n => 1n << BigInt(n);
export const edges = n => BigInt(n) * (1n << BigInt(n - 1));
export const squares = n => BigInt(n * (n - 1) / 2) * (1n << BigInt(n - 2));
export const walls = n => 2 * n;
export const shellFaces = n => n === 2 ? 1 : n * (n - 1);
