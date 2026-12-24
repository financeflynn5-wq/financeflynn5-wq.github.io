// Solid things: vertical cylinders in a hash grid.
import * as THREE from 'three';
import * as T from './terrain.js';
const n = new THREE.Vector3();
export class World {
  constructor() { this.g = new Map(); this.list = []; this.add = this.add.bind(this); }
  add(x, z, r, h = 5, rock = 0, o) { const y = T.height(x, z), c = { x, z, r, top: y + h, y, rock, o }; this.list.push(c); const a = Math.floor((x - r) / 16), b = Math.floor((x + r) / 16), d = Math.floor((z - r) / 16), e = Math.floor((z + r) / 16); for (let i = a; i <= b; i++) for (let j = d; j <= e; j++) { const k = i * 4096 + j; let l = this.g.get(k); if (!l) this.g.set(k, l = []); l.push(c); } return c; }
  collide(p, r, cb) {
    const R = r + .01, a = Math.floor((p.x - R) / 16), b = Math.floor((p.x + R) / 16), d = Math.floor((p.z - R) / 16), e = Math.floor((p.z + R) / 16); let seen;
    for (let i = a; i <= b; i++) for (let j = d; j <= e; j++) { const l = this.g.get(i * 4096 + j); if (l) for (const c of l) { if (seen && seen.has(c)) continue; if (p.y - r * .5 > c.top) continue; let x = p.x - c.x, z = p.z - c.z; const q = Math.hypot(x, z), cr = c.rock ? c.r * Math.sqrt(Math.max(.15, 1 - ((p.y - c.y) / (c.top - c.y)) ** 2 * .8)) : c.r; if (q < cr + r) { (seen ||= new Set()).add(c); if (q < 1e-3) { x = 1; z = 0; } n.set(x / (q || 1), 0, z / (q || 1)); cb(n, cr + r - q, c); } } }
  }
  /** does a sight line from a to b pass through something solid? returns fraction reached */
  ray(a, b, step = .5) { const L = a.distanceTo(b), N = Math.ceil(L / step), p = new THREE.Vector3(); for (let i = 1; i <= N; i++) { p.lerpVectors(a, b, i / N); if (p.y < T.height(p.x, p.z) + .25) return (i - 1) / N; const l = this.g.get(Math.floor(p.x / 16) * 4096 + Math.floor(p.z / 16)); if (l) for (const c of l) if (c.r > .9 && p.y < c.top && Math.hypot(p.x - c.x, p.z - c.z) < c.r + .15) return Math.max(0, i - 1.5) / N; } return 1; }
}
