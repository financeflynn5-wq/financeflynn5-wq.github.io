// Small math + noise helpers shared by every module.
export const TAU = Math.PI * 2;
export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const lerp = (a, b, t) => a + (b - a) * t;
export const ss = (e0, e1, x) => {
  let t = (x - e0) / (e1 - e0);
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return t * t * (3 - 2 * t);
};
export const damp = (a, b, l, dt) => lerp(a, b, 1 - Math.exp(-l * dt));

export function rng(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const R = rng(20261219);
export const rr = (a, b) => a + (b - a) * R();
export const pick = (arr) => arr[Math.floor(R() * arr.length)];

// Classic 2D gradient noise
const perm = new Uint8Array(512);
{
  const r = rng(42);
  const p = [...Array(256).keys()];
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [p[i], p[j]] = [p[j], p[i]];
  }
  for (let i = 0; i < 512; i++) perm[i] = p[i & 255];
}
const G = [[1, 1], [-1, 1], [1, -1], [-1, -1], [1, 0], [-1, 0], [0, 1], [0, -1]];
const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
export function noise2(x, y) {
  const X = Math.floor(x), Y = Math.floor(y);
  x -= X; y -= Y;
  const xi = X & 255, yi = Y & 255;
  const g = (i, j, dx, dy) => { const h = G[perm[i + perm[j]] & 7]; return h[0] * dx + h[1] * dy; };
  const n00 = g(xi, yi, x, y), n10 = g(xi + 1, yi, x - 1, y);
  const n01 = g(xi, yi + 1, x, y - 1), n11 = g(xi + 1, yi + 1, x - 1, y - 1);
  const u = fade(x), v = fade(y);
  return n00 + u * (n10 - n00) + v * (n01 - n00) + u * v * (n00 - n10 - n01 + n11);
}
export function fbm2(x, y, oct = 4) {
  let s = 0, a = 0.5, f = 1;
  for (let i = 0; i < oct; i++) { s += a * noise2(x * f, y * f); f *= 2.03; a *= 0.5; }
  return s;
}
