// The city: a street grid with a downtown core that thins out into mid-rise blocks and
// then suburbs, 9 km in every direction, with a river on the east side. 1 unit = 1 metre.
import { clamp, smooth } from './physics.js';

export const PX = 108, PZ = 82, AVE = 24, ST = 18, CITY_R = 9000;
export const HM = 2048, HMS = 4096;                       // height map texels, metres covered
export const FACADE = { glass: 0, concrete: 1, brick: 2, deco: 3, house: 4, roofbox: 5, rubble: 6, bridge: 7 };

export function rng(seed) { let s = seed >>> 0 || 1; return () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const h2 = (x, y) => { let n = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) | 0; n = Math.imul(n ^ n >>> 13, 1274126177); return ((n ^ n >>> 16) >>> 0) / 4294967296; };
export const riverX = z => 1220 + 190 * Math.sin(z / 1500) + 60 * Math.sin(z / 430);
export const RIVER_W = 170;                                // half width
export const inRiver = (x, z, pad = 0) => Math.abs(x - riverX(z)) < RIVER_W + pad;
// land use: 0 built, 1 park, 2 plaza, 3 open ground
export function blockUse(i, j) {
  const x = (i + .5) * PX, z = (j + .5) * PZ, r = Math.hypot(x, z);
  if (i >= -5 && i <= -4 && j >= 1 && j <= 4) return 1;    // the downtown park
  if (i === 0 && j === 0) return 2;                        // the central square
  const h = h2(i * 7 + 3, j * 5 + 1);
  if (r < 4200) return h < .045 ? 1 : h < .06 ? 2 : 0;
  const n = .5 + .5 * Math.sin(x / 1900 + 1.3) * Math.cos(z / 1650 - .4);
  return h < .08 + smooth(4000, CITY_R, r) * (.55 + .5 * n) ? 3 : 0;
}

export class City {
  constructor() {
    const R = rng(20250716), B = this.b = [], Pt = this.p = [];
    const add = (x, z, w, d, h, type, style) => { const id = B.length; B.push({ id, x, z, w, d, h, type, style, seed: R(), p0: Pt.length, np: 0, area: w * d }); return B[id]; };
    const part = (b, x, y, z, sx, sy, sz, style = b.style) => { Pt.push({ b: b.id, x, y, z, sx, sy, sz, style }); b.np++; };
    this.trees = []; this.lamps = []; this.blocks = [];
    const N = Math.ceil(CITY_R / PZ);
    for (let j = -N; j < N; j++) for (let i = -Math.ceil(CITY_R / PX); i < CITY_R / PX; i++) {
      const cx = (i + .5) * PX, cz = (j + .5) * PZ, r = Math.hypot(cx, cz);
      if (r > CITY_R) continue;
      const W = PX - AVE - 7, D = PZ - ST - 7;             // buildable part inside the pavements
      if (Math.abs(cx - riverX(cz)) < RIVER_W + PX * .62) continue;
      const use = blockUse(i, j);
      if (use === 1 || use === 2) {
        if (r < 2600) { const n = use === 1 ? 26 : 8; for (let k = 0; k < n; k++) this.trees.push([cx + (R() - .5) * W * .95, cz + (R() - .5) * D * .95, .8 + R() * .7, R()]); }
        continue;
      }
      if (use === 3) continue;
      if (r < 2300) for (const [sx, n] of [[-1, 4], [1, 4]]) for (let k = 0; k < n; k++) {
        if (R() < .72) this.trees.push([cx + (k - 1.5) * 19 + 4, cz + sx * (D / 2 + 1.6), .55 + R() * .35, R()]);
      }
      const core = Math.exp(-((cx + 60) ** 2 + (cz + 40) ** 2) / (2 * 520 ** 2)), rim = Math.exp(-((cx + 1500) ** 2 + (cz - 700) ** 2) / (2 * 260 ** 2)) * .55;
      const dn = Math.max(core, rim);
      if (dn > .16 && R() < .35 + dn) {
        // one or two towers to a block
        const n = R() < .45 ? 1 : 2;
        for (let k = 0; k < n; k++) {
          const w = n === 1 ? 46 + R() * 22 : 32 + R() * 5, d = 34 + R() * 16;
          const x = n === 1 ? cx + (R() - .5) * 8 : cx + (k - .5) * (W / 2 + 1), z = cz + (R() - .5) * 6;
          const h = 42 + Math.pow(R(), .8) * 250 * dn + 60 * dn + (h2(i, j * 3 + k) > .93 ? 90 * dn : 0);
          this.tower(add(x, z, w, d, h, 'tower', [0, 0, 0, 1, 3, 3][R() * 6 | 0]), part, R);
        }
        continue;
      }
      if (r < 2900) {
        // continuous street walls: two rows of three to five lots
        for (const s of [-1, 1]) {
          const n = 3 + (R() * 3 | 0); let x0 = -W / 2;
          for (let k = 0; k < n; k++) {
            const w = W / n, dd = D / 2 - 3 - R() * 4, mid = R() < .2 + .55 * smooth(2600, 700, r);
            const fl = mid ? 5 + (R() * 9 | 0) : 2 + (R() * 4 | 0), h = fl * 3.4 + 1.2;
            const b = add(cx + x0 + w / 2, cz + s * (D / 2 - dd / 2), w - .3, dd, h, mid ? 'concrete' : 'brick', mid ? (R() < .3 ? 0 : 1) : 2);
            part(b, b.x, 0, b.z, b.w, h, dd);
            if (R() < .7) part(b, b.x + (R() - .5) * w * .4, h, b.z + (R() - .5) * dd * .4, 2.5 + R() * 3, 2 + R() * 1.6, 2.5 + R() * 2, 5);
            x0 += w;
          }
        }
        continue;
      }
      // suburbs
      const n = r < 5000 ? 3 : 2;
      for (const s of [-1, 1]) for (let k = 0; k < n; k++) {
        if (R() < .16) continue;
        const w = 10 + R() * 5, d = 8 + R() * 3, h = R() < .55 ? 5.6 : 3.2;
        const b = add(cx + (k - (n - 1) / 2) * W / n + (R() - .5) * 5, cz + s * (D / 4 + 4 + R() * 5), w, d, h, 'house', 4);
        part(b, b.x, 0, b.z, w, h, d); b.roof = 1.8 + R() * 1.6;
        if (r < 4600 && R() < .5) this.trees.push([b.x + w * .5 + 4 + R() * 3, b.z + (R() - .5) * 14, .7 + R() * .6, R()]);
      }
    }
    // street lamps on the downtown avenues
    for (let i = -14; i <= 9; i++) for (let j = -16; j <= 16; j++) for (const s of [-1, 1]) {
      const x = i * PX + s * (AVE / 2 + .9), z = j * PZ + 24; if (!inRiver(x, z, 20)) { this.lamps.push([x, z, s]); this.lamps.push([x, z + 34, s]); }
    }
    this.nb = B.length;
    this.index();
    this.hm = new Float32Array(HM * HM);
    for (const p of Pt) this.stamp(p.x, p.z, p.sx, p.sz, p.y + p.sy);
  }
  tower(b, part, R) {
    const { x, z, w, d, h } = b, s = b.style;
    b.area = w * d;
    if (h < 75 || R() < .3) { part(b, x, 0, z, w, h, d); }
    else if (R() < .5) {                                     // podium and shaft
      const ph = 12 + R() * 14; part(b, x, 0, z, w, ph, d); part(b, x, ph, z, w * .78, h - ph, d * .8);
    } else {                                                 // setbacks, as New York zoning made them
      const a = h * (.42 + R() * .16), c = h * (.74 + R() * .08);
      part(b, x, 0, z, w, a, d); part(b, x, a, z, w * .8, c - a, d * .82); part(b, x, c, z, w * .56, h - c, d * .6);
    }
    const top = this.p[this.p.length - 1];
    part(b, x, h, z, top.sx * .55, 3 + R() * 5, top.sz * .5, 5);
    if (h > 170 && R() < .6) part(b, x + 2, h + 4, z, 1.1, 22 + R() * 40, 1.1, 5);
  }
  // uniform grid for neighbour queries
  index() {
    this.cell = 64; const g = this.grid = new Map();
    for (const b of this.b) for (let i = Math.floor((b.x - b.w / 2) / 64); i <= Math.floor((b.x + b.w / 2) / 64); i++) for (let j = Math.floor((b.z - b.d / 2) / 64); j <= Math.floor((b.z + b.d / 2) / 64); j++) {
      const k = i * 4096 + j; let a = g.get(k); if (!a) g.set(k, a = []); a.push(b);
    }
  }
  at(x, z) { return this.grid.get(Math.floor(x / 64) * 4096 + Math.floor(z / 64)); }
  stamp(x, z, sx, sz, h, set) {
    const k = HM / HMS, i0 = Math.max(0, Math.ceil((x - sx / 2 + HMS / 2) * k - .5)), i1 = Math.min(HM - 1, Math.floor((x + sx / 2 + HMS / 2) * k - .5));
    const j0 = Math.max(0, Math.ceil((z - sz / 2 + HMS / 2) * k - .5)), j1 = Math.min(HM - 1, Math.floor((z + sz / 2 + HMS / 2) * k - .5));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const q = j * HM + i; if (set || this.hm[q] < h) this.hm[q] = h; }
  }
  height(x, z) {
    const k = HM / HMS, i = (x + HMS / 2) * k | 0, j = (z + HMS / 2) * k | 0;
    return i < 0 || j < 0 || i >= HM || j >= HM ? 0 : this.hm[j * HM + i];
  }
  // does the straight line a -> b clear the buildings? (heat and fragments travel in lines)
  clear(ax, ay, az, bx, by, bz) {
    const L = Math.hypot(bx - ax, bz - az), n = Math.min(90, Math.ceil(L / 3));
    for (let i = 1; i < n; i++) {
      const t = i / n, y = ay + (by - ay) * t; if (y > 420) continue;
      if (this.height(ax + (bx - ax) * t, az + (bz - az) * t) > y + .2) return false;
    }
    return true;
  }
}
