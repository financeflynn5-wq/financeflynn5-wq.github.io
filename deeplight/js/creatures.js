// Marine life: 21 collectible species, their models and behaviours.
import * as THREE from 'three';
import { clamp, lerp, ss, damp, R, rr, pick, TAU, noise2 } from './util.js';
import { H, normalAt, randomSpot, collide, ZONES, BOSS } from './world.js';
import { bake } from './bake.js';

// ---------------------------------------------------------------- building blocks
const SPH = new THREE.SphereGeometry(1, 14, 10);
const SPL = new THREE.SphereGeometry(1, 8, 6);
const HEMI = new THREE.SphereGeometry(1, 20, 10, 0, TAU, 0, Math.PI / 2);
const CYL = new THREE.CylinderGeometry(1, 1, 1, 7).translate(0, 0.5, 0);
const TCYL = new THREE.CylinderGeometry(0.4, 1, 1, 6).translate(0, 0.5, 0);
const CONE = new THREE.ConeGeometry(1, 1, 8).translate(0, 0.5, 0);
const TORUS = new THREE.TorusGeometry(1, 0.1, 6, 24);
const OCTA = new THREE.OctahedronGeometry(1, 0);
const TETRA = new THREE.TetrahedronGeometry(1, 0);
function triGeo(pts, tris) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pts.flat(), 3));
  g.setIndex(tris.flat());
  g.computeVertexNormals();
  return g;
}
const FORK = triGeo([[0, 0, 0], [0, 1, -1], [0, 0.18, -0.62], [0, -0.18, -0.62], [0, -1, -1]], [[0, 1, 2], [0, 2, 3], [0, 3, 4]]);
const DORSAL = triGeo([[0, 0, 0.6], [0, 1, -0.2], [0, 0, -0.7]], [[0, 1, 2]]);
const PEC = triGeo([[0, 0, 0], [1, -0.2, -0.6], [0.2, 0, -0.9]], [[0, 1, 2]]);
function wingGeo() {
  const s = new THREE.Shape();
  s.moveTo(0, 1.6); s.quadraticCurveTo(2.5, 0.8, 4.6, -0.6); s.quadraticCurveTo(2.2, -0.9, 0, -1.6); s.lineTo(0, 1.6);
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.18, bevelEnabled: true, bevelThickness: 0.12, bevelSize: 0.12, bevelSegments: 2, curveSegments: 10 });
  g.rotateX(-Math.PI / 2); g.translate(0, -0.09, 0);
  return g;
}
const WING = wingGeo();

const matCache = new Map();
function M(color, o = {}) {
  const key = color + JSON.stringify(o);
  if (matCache.has(key)) return matCache.get(key);
  const m = new THREE.MeshStandardMaterial({
    color, roughness: o.r ?? 0.45, metalness: o.m ?? 0.05,
    emissive: o.e ?? 0x000000, emissiveIntensity: o.ei ?? 1,
    transparent: o.t != null, opacity: o.t ?? 1, depthWrite: o.t == null,
    side: o.ds ? THREE.DoubleSide : THREE.FrontSide, flatShading: !!o.f,
  });
  matCache.set(key, m);
  return m;
}
const GLOW = (r, g, b) => {
  const key = 'glow' + r + g + b;
  if (!matCache.has(key)) matCache.set(key, new THREE.MeshBasicMaterial({ color: new THREE.Color(r, g, b) }));
  return matCache.get(key);
};
function mesh(geo, mat, sx = 1, sy = 1, sz = 1, x = 0, y = 0, z = 0, parent) {
  const m = new THREE.Mesh(geo, mat);
  m.scale.set(sx, sy, sz); m.position.set(x, y, z);
  if (parent) parent.add(m);
  return m;
}
const UP = new THREE.Vector3(0, 1, 0);
function limb(parent, a, b, r, mat, geo = CYL) {
  const d = new THREE.Vector3().subVectors(b, a);
  const m = new THREE.Mesh(geo, mat);
  m.position.copy(a);
  m.quaternion.setFromUnitVectors(UP, d.clone().normalize());
  m.scale.set(r, d.length(), r);
  parent.add(m);
  return m;
}
function eyes(g, x, y, z, r, white = '#f4f4f0', pupil = '#0a0a0a', glow) {
  for (const s of [-1, 1]) {
    mesh(SPL, glow ? GLOW(...glow) : M(white, { r: 0.2 }), r, r, r, x * s, y, z, g);
    mesh(SPL, M(pupil, { r: 0.1 }), r * 0.55, r * 0.55, r * 0.55, x * s + s * r * 0.6, y, z + r * 0.25, g);
  }
}

// Generic fish: body + forked tail + fins + eyes
function fish(o) {
  const g = new THREE.Group();
  const { len: L, h: Hh, w: Ww } = o;
  const bm = M(o.body, { r: o.rough ?? 0.4, m: o.metal ?? 0.1, e: o.bodyE ?? 0, ei: o.bodyEI ?? 1 });
  mesh(SPH, bm, Ww, Hh, L, 0, 0, 0, g);
  if (o.belly) mesh(SPH, M(o.belly, { r: 0.4, m: o.metal ?? 0.1 }), Ww * 0.93, Hh * 0.72, L * 0.94, 0, -Hh * 0.28, 0, g);
  const fm = M(o.fin, { ds: true, r: 0.5, e: o.finE ?? 0, t: o.finT });
  const tailP = new THREE.Group(); tailP.position.z = -L * 0.82; g.add(tailP);
  mesh(FORK, fm, 1, Hh * (o.tailH ?? 1.25), L * (o.tailL ?? 0.6), 0, 0, 0, tailP);
  if (o.dorsal !== false) mesh(DORSAL, fm, 1, Hh * (o.dorsalH ?? 0.9), L * 0.6, 0, Hh * 0.82, -L * 0.05, g);
  mesh(DORSAL, fm, 1, -Hh * 0.45, L * 0.35, 0, -Hh * 0.8, -L * 0.35, g);
  for (const s of [-1, 1]) { const p = mesh(PEC, fm, s * Ww * 1.3, Hh * 0.6, L * 0.45, s * Ww * 0.8, -Hh * 0.3, L * 0.25, g); p.userData.pec = s; }
  (o.stripes || []).forEach((zz) => {
    const f = Math.sqrt(Math.max(0.05, 1 - (zz * zz) / 1)) * 1.04;
    const r = mesh(TORUS, M(o.stripeC || '#ffffff', { r: 0.4 }), Ww * f, Hh * f, L * 0.9, 0, 0, zz * L, g);
  });
  eyes(g, Ww * 0.62, Hh * 0.28, L * 0.62, Hh * (o.eyeR ?? 0.2), o.eyeW, '#060606', o.eyeGlow);
  return {
    g, tailP, anim(c, t) {
      const f = o.wag ?? 9;
      tailP.rotation.y = Math.sin(t * f + c.phase) * 0.5 * (0.5 + Math.min(1, c.speed / 4));
    },
  };
}

// ---------------------------------------------------------------- species
export const SPECIES = [
  // ---------- Zone 1: Sunlit Reef
  {
    id: 'darter', name: 'Reef Darter', zone: 1, kind: 'fish', size: 1, value: 20, groups: 6, per: 6, speed: 5, agility: 0.35, radius: 0.7, roam: 14,
    desc: 'Bright, curious and quick to bolt. A rite of passage for new pilots.',
    build: () => fish({ len: 0.55, h: 0.34, w: 0.2, body: '#ff7414', fin: '#ff9f4a', stripes: [0.42, -0.02, -0.5], stripeC: '#fffaf0', wag: 14 }),
  },
  {
    id: 'shrimp', name: 'Glass Shrimp', zone: 1, kind: 'fish', size: 1, value: 28, groups: 6, per: 3, speed: 4, agility: 0.6, radius: 0.6, roam: 8,
    desc: 'Almost invisible until your lamp catches its heart beating.',
    build: () => {
      const g = new THREE.Group();
      const gm = M('#c9f4ff', { t: 0.45, e: '#3cc8ff', ei: 0.35, r: 0.1 });
      const segs = [];
      for (let i = 0; i < 6; i++) {
        const a = i * 0.28;
        segs.push(mesh(SPH, gm, 0.17 - i * 0.015, 0.2 - i * 0.018, 0.2, 0, Math.sin(a) * -0.45 + 0.05, 0.45 - Math.cos(a) * 0.55 * i * 0.35 - i * 0.05, g));
      }
      mesh(SPL, GLOW(2.2, 0.6, 0.4), 0.06, 0.06, 0.06, 0, 0.05, 0.25, g);
      mesh(FORK, M('#bdefff', { t: 0.5, ds: true }), 1, 0.25, 0.25, 0, -0.55, -0.55, g).rotation.x = 1.0;
      for (const s of [-1, 1]) {
        limb(g, new THREE.Vector3(s * 0.08, 0.12, 0.55), new THREE.Vector3(s * 0.4, 0.55, 1.9), 0.012, M('#e8fbff', { t: 0.6 }));
        mesh(SPL, M('#111111'), 0.05, 0.05, 0.05, s * 0.12, 0.13, 0.55, g);
      }
      for (let i = 0; i < 4; i++) for (const s of [-1, 1]) limb(g, new THREE.Vector3(s * 0.08, -0.1, 0.35 - i * 0.12), new THREE.Vector3(s * 0.2, -0.35, 0.4 - i * 0.12), 0.012, gm);
      return { g, anim(c, t) { g.rotateZ(Math.sin(t * 6 + c.phase) * 0.06); } };
    },
  },
  {
    id: 'moonjelly', name: 'Moon Jelly', zone: 1, kind: 'jelly', size: 1, value: 30, count: 14, speed: 1.2, agility: 0, radius: 1.0, roam: 10,
    desc: 'Drifts on the current, pulsing like a slow heartbeat.',
    build: () => jelly({ bell: '#f2e4ff', e: '#b48cff', ei: 0.25, ring: [2.2, 0.9, 1.8], tent: '#ffe6ff', scale: 1, tall: 0.55, nt: 18, tlen: 1.3 }),
  },
  {
    id: 'suncoral', name: 'Sun Coral', zone: 1, kind: 'plant', size: 1, value: 24, count: 16, radius: 0.9,
    desc: 'Its polyps open into tiny golden suns when the light is right.',
    build: () => {
      const g = new THREE.Group();
      const stem = M('#d2562a', { r: 0.7 });
      const pg = new THREE.Group(); g.add(pg);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU + R(), r = i === 0 ? 0 : rr(0.2, 0.55), h = rr(0.5, 1.2);
        const x = Math.cos(a) * r, z = Math.sin(a) * r;
        mesh(CYL, stem, 0.13, h, 0.13, x, 0, z, g);
        mesh(SPH, M('#ffc23a', { e: '#ff9a1a', ei: 0.9 }), 0.2, 0.14, 0.2, x, h + 0.05, z, pg);
      }
      return { g, anim(c, t) { const k = 1 + 0.06 * Math.sin(t * 2 + c.phase); pg.scale.set(k, 1, k); } };
    },
  },
  {
    id: 'seastar', name: 'Painted Sea Star', zone: 1, kind: 'crawler', size: 1, value: 28, count: 16, speed: 0.4, agility: 0, radius: 0.8,
    desc: 'Crawls the reef floor on a thousand tiny feet.',
    build: () => {
      const g = new THREE.Group();
      const m = M('#e2482e', { r: 0.8 }), dots = M('#ffd28a', { r: 0.8 });
      mesh(SPH, m, 0.32, 0.14, 0.32, 0, 0.1, 0, g);
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * TAU, ca = Math.cos(a), sa = Math.sin(a);
        const arm = mesh(CONE, m, 0.2, 0.9, 0.1, 0, 0.08, 0, g); arm.rotation.set(Math.PI / 2, a, 0, 'YXZ');
        for (let k = 1; k < 4; k++) mesh(SPL, dots, 0.05, 0.05, 0.05, sa * k * 0.2, 0.16, ca * k * 0.2, g);
      }
      return { g, anim(c, t) { g.scale.y = 1 + Math.sin(t * 1.5 + c.phase) * 0.08; } };
    },
  },
  {
    id: 'puffer', name: 'Pufferling', zone: 1, kind: 'fish', size: 1, value: 50, count: 8, speed: 3, agility: 0.2, radius: 0.8, roam: 10, puffs: true,
    desc: 'Inflates into a spiky ball when cornered. Too big for the claw while puffed.',
    build: () => {
      const f = fish({ len: 0.55, h: 0.48, w: 0.45, body: '#d9b25a', belly: '#f6ecd0', fin: '#e8c36e', dorsal: false, eyeR: 0.28, wag: 7, tailH: 0.9, tailL: 0.5 });
      const sp = new THREE.Group(); f.g.add(sp);
      const sm = M('#8a6a2a', { r: 0.6 });
      for (let i = 0; i < 26; i++) {
        const y = 1 - (i / 25) * 2, r = Math.sqrt(1 - y * y), a = i * 2.39996;
        const d = new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r);
        const s = mesh(CONE, sm, 0.05, 0.22, 0.05, d.x * 0.42, d.y * 0.42, d.z * 0.5, sp);
        s.quaternion.setFromUnitVectors(UP, d);
      }
      for (let i = 0; i < 6; i++) mesh(SPL, M('#6e4f22'), 0.07, 0.07, 0.02, Math.cos(i) * 0.3, 0.3, Math.sin(i * 2) * 0.3, f.g);
      return {
        g: f.g, anim(c, t) {
          f.anim(c, t);
          const k = c.puffK || 0;
          f.g.scale.setScalar(1 + k * 0.75);
          sp.scale.setScalar(0.3 + k * 0.8);
        },
      };
    },
  },
  // ---------- Zone 2: Kelp Twilight
  {
    id: 'lantern', name: 'Lantern Bass', zone: 2, kind: 'fish', size: 1, value: 60, groups: 5, per: 5, speed: 5, agility: 0.45, radius: 0.9, roam: 16,
    desc: 'Rows of living lights run down its flanks — a signal to its school.',
    build: () => {
      const f = fish({ len: 0.85, h: 0.4, w: 0.25, body: '#203a6e', belly: '#3c5d9a', fin: '#2a4a86', eyeGlow: [1.8, 2.2, 0.6], eyeR: 0.22, metal: 0.4 });
      for (const s of [-1, 1]) for (let i = 0; i < 6; i++) mesh(SPL, GLOW(2.6, 2.0, 0.4), 0.05, 0.05, 0.05, s * 0.22, -0.12, 0.45 - i * 0.2, f.g);
      return f;
    },
  },
  {
    id: 'kelpbloom', name: 'Kelp Bloom', zone: 2, kind: 'plant', size: 1, value: 55, count: 16, radius: 1.0,
    desc: 'A night-blooming flower that feeds on drifting light.',
    build: () => {
      const g = new THREE.Group();
      const st = M('#5f6e24', { r: 0.7 });
      mesh(CYL, st, 0.1, 1.6, 0.1, 0, 0, 0, g);
      for (let i = 0; i < 3; i++) { const l = mesh(SPH, st, 0.18, 0.5, 0.05, 0, 0.5 + i * 0.3, 0, g); l.rotation.set(0.6, i * 2, 0.8); }
      const head = new THREE.Group(); head.position.y = 1.65; g.add(head);
      const pet = M('#c8e05a', { ds: true, e: '#7fbf20', ei: 0.4 });
      for (let i = 0; i < 7; i++) { const p = mesh(SPH, pet, 0.18, 0.45, 0.06, 0, 0, 0, head); p.rotation.set(1.0, (i / 7) * TAU, 0, 'YXZ'); p.position.set(Math.sin((i / 7) * TAU) * 0.3, 0.2, Math.cos((i / 7) * TAU) * 0.3); }
      mesh(SPH, GLOW(2.4, 2.6, 0.7), 0.18, 0.18, 0.18, 0, 0.15, 0, head);
      return { g, anim(c, t) { head.rotation.z = Math.sin(t * 0.9 + c.phase) * 0.15; head.scale.setScalar(1 + Math.sin(t * 1.6 + c.phase) * 0.06); } };
    },
  },
  {
    id: 'crab', name: 'Spiny Crab', zone: 2, kind: 'crawler', size: 2, value: 95, count: 12, speed: 1.6, agility: 0, radius: 1.0,
    desc: 'Armoured and stubborn. You will need a stronger claw (Mk II).',
    build: () => {
      const g = new THREE.Group();
      const m = M('#b8361e', { r: 0.55 }), d = M('#7a1f12', { r: 0.6 });
      mesh(SPH, m, 0.55, 0.26, 0.45, 0, 0.42, 0, g);
      for (let i = 0; i < 9; i++) { const s = mesh(CONE, d, 0.05, 0.16, 0.05, Math.cos(i) * 0.35, 0.6, Math.sin(i * 1.7) * 0.28, g); s.rotation.set(Math.sin(i) * 0.4, 0, Math.cos(i) * 0.4); }
      const legs = [];
      for (const s of [-1, 1]) {
        const p = new THREE.Group(); p.position.set(s * 0.45, 0.4, 0); g.add(p); legs.push(p);
        for (let i = 0; i < 3; i++) {
          const z = 0.2 - i * 0.22;
          limb(p, new THREE.Vector3(0, 0, z), new THREE.Vector3(s * 0.45, 0.25, z), 0.05, d);
          limb(p, new THREE.Vector3(s * 0.45, 0.25, z), new THREE.Vector3(s * 0.75, -0.4, z), 0.04, d);
        }
      }
      for (const s of [-1, 1]) {
        limb(g, new THREE.Vector3(s * 0.3, 0.4, 0.35), new THREE.Vector3(s * 0.5, 0.45, 0.75), 0.07, m);
        mesh(SPH, m, 0.16, 0.12, 0.26, s * 0.52, 0.45, 0.95, g);
        limb(g, new THREE.Vector3(s * 0.12, 0.55, 0.35), new THREE.Vector3(s * 0.15, 0.75, 0.45), 0.02, d);
        mesh(SPL, M('#111'), 0.05, 0.05, 0.05, s * 0.15, 0.78, 0.46, g);
      }
      return { g, anim(c, t) { legs.forEach((l, i) => (l.rotation.z = Math.sin(t * 8 * Math.min(1, c.speed) + i * 3) * 0.12)); } };
    },
  },
  {
    id: 'twijelly', name: 'Twilight Jelly', zone: 2, kind: 'jelly', size: 1, value: 80, count: 14, speed: 1.4, agility: 0, radius: 1.1, roam: 12,
    desc: 'Its rim flickers violet when something large passes by.',
    build: () => jelly({ bell: '#6b3fa8', e: '#a14dff', ei: 0.5, ring: [2.2, 0.4, 2.8], tent: '#d0a0ff', scale: 1.1, tall: 0.85, nt: 12, tlen: 3.2, tipGlow: [2.0, 0.6, 2.8] }),
  },
  {
    id: 'silverfin', name: 'Silverfin', zone: 2, kind: 'fish', size: 2, value: 120, groups: 4, per: 3, speed: 9, agility: 0.8, radius: 1.0, roam: 22,
    desc: 'A blur of chrome. Fast, skittish and too strong for a Mk I claw.',
    build: () => fish({ len: 1.3, h: 0.28, w: 0.2, body: '#c7d3dc', belly: '#f2f6f8', fin: '#e8c440', metal: 0.85, rough: 0.2, wag: 12, dorsalH: 0.7 }),
  },
  // ---------- Zone 3: Midnight Caverns
  {
    id: 'angler', name: 'Abyssal Angler', zone: 3, kind: 'fish', size: 2, value: 220, count: 10, speed: 2, agility: 0.1, radius: 1.3, roam: 9,
    desc: 'Dangles a light to draw in the curious. Mostly mouth.',
    build: () => {
      const f = fish({ len: 0.85, h: 0.75, w: 0.65, body: '#2b2a30', belly: '#3a333b', fin: '#3d3640', dorsal: false, eyeR: 0.1, rough: 0.8, wag: 5 });
      const jaw = mesh(SPH, M('#1c1a1f', { r: 0.8 }), 0.62, 0.35, 0.6, 0, -0.38, 0.35, f.g);
      const tm = M('#f4f0e6', { r: 0.3 });
      for (let i = 0; i < 9; i++) { const a = -1.2 + i * 0.3; const t = mesh(CONE, tm, 0.04, 0.22, 0.04, Math.sin(a) * 0.55, -0.15, 0.75 + Math.cos(a) * 0.1, f.g); t.rotation.x = Math.PI; }
      const st = M('#4a4250');
      let p = new THREE.Vector3(0, 0.7, 0.2);
      const pts = [p.clone(), new THREE.Vector3(0, 1.3, 0.6), new THREE.Vector3(0, 1.25, 1.2)];
      for (let i = 0; i < 2; i++) limb(f.g, pts[i], pts[i + 1], 0.03, st);
      const lure = mesh(SPH, GLOW(1.6, 3.2, 3.0), 0.14, 0.14, 0.14, 0, 1.12, 1.25, f.g);
      return { g: f.g, keep: [jaw, lure], anim(c, t) { f.anim(c, t); jaw.rotation.x = Math.sin(t * 0.8 + c.phase) * 0.12; lure.scale.setScalar(0.12 + 0.04 * Math.sin(t * 3)); } };
    },
  },
  {
    id: 'ghostsquid', name: 'Ghost Squid', zone: 3, kind: 'squid', size: 2, value: 260, count: 12, speed: 6, agility: 0.7, radius: 1.2, roam: 14,
    desc: 'Pale as moonlight. Escapes in sudden jets of speed.',
    build: () => {
      const g = new THREE.Group();
      const m = M('#e8f0ff', { t: 0.6, e: '#9fc4ff', ei: 0.35, r: 0.2 });
      const mantle = mesh(SPH, m, 0.45, 0.45, 1.2, 0, 0, 0.4, g);
      for (const s of [-1, 1]) { const fn = mesh(SPH, m, 0.45, 0.04, 0.35, s * 0.4, 0, 1.2, g); fn.rotation.y = s * 0.3; }
      for (let i = 0; i < 10; i++) mesh(SPL, GLOW(0.8, 1.6, 2.6), 0.04, 0.04, 0.04, Math.cos(i * 2.1) * 0.4, Math.sin(i * 2.1) * 0.4, i * 0.15, g);
      eyes(g, 0.38, 0.05, -0.65, 0.12, '#ffffff', '#101830');
      const arms = [new THREE.Group(), new THREE.Group()];
      arms.forEach((p) => { p.position.z = -0.75; g.add(p); });
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * TAU, L = i % 5 === 0 ? 2.6 : 1.4;
        const arm = mesh(TCYL, m, 0.05, L, 0.05, Math.cos(a) * 0.2, Math.sin(a) * 0.2, 0, arms[i % 2]);
        arm.rotation.set(-Math.PI / 2 + Math.sin(a) * 0.15, 0, 0); arm.rotation.y = Math.cos(a) * 0.15;
      }
      return {
        g, keep: [mantle], anim(c, t) {
          const pulse = c.jet > 0 ? 0.35 : 0.12;
          arms.forEach((p, i) => { p.rotation.x = Math.sin(t * 5 + i * 1.6) * pulse; p.rotation.y = Math.cos(t * 4 + i) * pulse; });
          mantle.scale.x = 0.45 - (c.jet > 0 ? 0.08 : 0);
        },
      };
    },
  },
  {
    id: 'anemone', name: 'Glow Anemone', zone: 3, kind: 'plant', size: 1, value: 150, count: 16, radius: 1.0,
    desc: 'Tentacle tips burn like cyan embers in the black.',
    build: () => {
      const g = new THREE.Group();
      const col = M('#5a3c62', { r: 0.6 });
      mesh(CYL, col, 0.4, 0.9, 0.4, 0, 0, 0, g);
      mesh(SPH, M('#7a4d80'), 0.42, 0.12, 0.42, 0, 0.9, 0, g);
      const tents = [new THREE.Group(), new THREE.Group(), new THREE.Group()];
      tents.forEach((p) => { p.position.y = 0.92; g.add(p); });
      const tm = M('#c9a0d6', { r: 0.4 });
      for (let i = 0; i < 22; i++) {
        const a = (i / 22) * TAU, r = i % 2 ? 0.32 : 0.2;
        const d = new THREE.Vector3(Math.cos(a) * 0.55, 0.85, Math.sin(a) * 0.55).normalize();
        const b = new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r);
        limb(tents[i % 3], b, b.clone().addScaledVector(d, 0.9), 0.04, tm, TCYL);
        const tip = b.clone().addScaledVector(d, 0.95);
        mesh(SPL, GLOW(0.3, 2.6, 2.8), 0.07, 0.07, 0.07, tip.x, tip.y, tip.z, tents[i % 3]);
      }
      return { g, anim(c, t) { tents.forEach((p, i) => { p.rotation.y = Math.sin(t * 1.4 + i * 2) * 0.25; p.rotation.x = Math.sin(t * 1.1 + i) * 0.08; }); } };
    },
  },
  {
    id: 'tubeworm', name: 'Vent Tubeworm', zone: 3, kind: 'plant', size: 1, value: 140, count: 14, radius: 1.0, nearVent: true,
    desc: 'Lives on the heat of the earth itself. Blood-red plumes taste the water.',
    build: () => {
      const g = new THREE.Group();
      const pg = new THREE.Group(); g.add(pg);
      for (let i = 0; i < 7; i++) {
        const a = i * 2.4, r = i ? rr(0.15, 0.45) : 0, h = rr(1.2, 2.4);
        const x = Math.cos(a) * r, z = Math.sin(a) * r;
        mesh(CYL, M('#ece6da', { r: 0.6 }), 0.1, h, 0.1, x, 0, z, g);
        mesh(SPH, M('#e0262f', { e: '#ff2030', ei: 0.6 }), 0.16, 0.3, 0.16, x, h + 0.2, z, pg);
      }
      return { g, anim(c, t) { const k = 1 + 0.04 * Math.sin(t * 2 + c.phase); pg.scale.set(1, k, 1); } };
    },
  },
  {
    id: 'isopod', name: 'Giant Isopod', zone: 3, kind: 'crawler', size: 2, value: 200, count: 12, speed: 0.9, agility: 0, radius: 1.1,
    desc: 'An armoured scavenger the size of a dog. Patient. Ancient.',
    build: () => {
      const g = new THREE.Group();
      const m = M('#9a8ea6', { r: 0.5 }), d = M('#6e6478');
      for (let i = 0; i < 8; i++) mesh(SPH, i % 2 ? m : d, 0.6 - Math.abs(i - 3.5) * 0.05, 0.34, 0.22, 0, 0.36, 0.8 - i * 0.22, g);
      const legs = [];
      for (const s of [-1, 1]) { const p = new THREE.Group(); p.position.set(s * 0.45, 0.3, 0); g.add(p); legs.push(p); for (let i = 0; i < 6; i++) limb(p, new THREE.Vector3(0, 0, 0.6 - i * 0.22), new THREE.Vector3(s * 0.3, -0.3, 0.6 - i * 0.22), 0.04, d); }
      for (const s of [-1, 1]) { limb(g, new THREE.Vector3(s * 0.15, 0.4, 0.95), new THREE.Vector3(s * 0.6, 0.6, 1.8), 0.02, d); mesh(SPL, M('#1a1020'), 0.07, 0.07, 0.07, s * 0.25, 0.45, 0.95, g); }
      return { g, anim(c, t) { legs.forEach((l, i) => (l.rotation.z = Math.sin(t * 9 * Math.min(1, c.speed) + i * 3) * 0.15)); } };
    },
  },
  // ---------- Zone 4: Hadal Rift (alien)
  {
    id: 'voidray', name: 'Void Ray', zone: 4, kind: 'ray', size: 3, value: 650, count: 7, speed: 4, agility: 0.25, radius: 3.0, roam: 30,
    desc: 'Glides on wings edged with starlight. Only a harpoon can hold it.',
    build: () => {
      const g = new THREE.Group();
      const m = M('#120d1c', { r: 0.35, m: 0.3 });
      mesh(SPH, m, 1.1, 0.42, 2.0, 0, 0, 0, g);
      const wings = [];
      for (const s of [-1, 1]) {
        const p = new THREE.Group(); p.position.x = s * 0.8; g.add(p);
        const w = mesh(WING, m, s, 1, 1, 0, 0, 0, p);
        for (let k = 0; k < 7; k++) mesh(SPL, GLOW(0.3, 2.4, 3.0), 0.09, 0.09, 0.09, s * (0.6 + k * 0.55), 0.13, 1.2 - k * 0.3 - (k > 3 ? (k - 3) * 0.15 : 0), p);
        mesh(SPL, GLOW(2.6, 0.5, 2.6), 0.14, 0.14, 0.14, s * 1.8, 0.14, -0.2, p);
        wings.push(p);
      }
      for (const s of [-1, 1]) { const h = mesh(CONE, m, 0.12, 0.8, 0.1, s * 0.6, 0, 1.8, g); h.rotation.x = Math.PI / 2; h.rotation.z = s * 0.3; }
      limb(g, new THREE.Vector3(0, 0, -1.8), new THREE.Vector3(0, 0.1, -5), 0.06, m, TCYL);
      eyes(g, 0.75, 0.15, 1.5, 0.1, '#ffffff', '#000', [0.6, 2.8, 3.0]);
      return { g, anim(c, t) { const f = Math.sin(t * 1.6 + c.phase) * 0.45; wings[0].rotation.z = -f; wings[1].rotation.z = f; } };
    },
  },
  {
    id: 'prism', name: 'Prism Drifter', zone: 4, kind: 'drifter', size: 2, value: 450, count: 12, speed: 1.2, agility: 0.3, radius: 1.2, roam: 10,
    desc: 'Not a crystal. Not quite alive. It hums when you get close.',
    build: () => {
      const g = new THREE.Group();
      const core = mesh(OCTA, GLOW(2.6, 0.6, 2.4), 0.5, 0.8, 0.5, 0, 0, 0, g);
      const shell = mesh(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.2, 0.8, 2.0), wireframe: true, transparent: true, opacity: 0.6 }), 1, 1, 1, 0, 0, 0, g);
      const orb = new THREE.Group(); g.add(orb);
      for (let i = 0; i < 5; i++) { const a = (i / 5) * TAU; mesh(TETRA, GLOW(0.6, 2.2, 2.8), 0.16, 0.16, 0.16, Math.cos(a) * 1.5, Math.sin(a * 2) * 0.3, Math.sin(a) * 1.5, orb); }
      return { g, keep: [core, shell], anim(c, t) { core.rotation.y = t * 1.2; shell.rotation.set(t * 0.3, t * 0.5, 0); orb.rotation.y = -t * 0.9; orb.rotation.x = Math.sin(t * 0.4) * 0.4; } };
    },
  },
  {
    id: 'eyebloom', name: 'Eye Bloom', zone: 4, kind: 'plant', size: 2, value: 420, count: 14, radius: 1.3, watcher: true,
    desc: 'It watches. It always watches. Collected specimens keep their eyes open.',
    build: () => {
      const g = new THREE.Group();
      const st = M('#2c1b3a', { r: 0.5 });
      const pts = [new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.2, 1, 0), new THREE.Vector3(-0.1, 2, 0.1), new THREE.Vector3(0, 2.8, 0)];
      for (let i = 0; i < 3; i++) limb(g, pts[i], pts[i + 1], 0.13 - i * 0.025, st);
      for (let i = 0; i < 6; i++) { const p = mesh(SPH, M('#4b1d5e', { ds: true }), 0.3, 0.75, 0.08, 0, 0, 0, g); const a = (i / 6) * TAU; p.position.set(Math.cos(a) * 0.45, 2.8, Math.sin(a) * 0.45); p.rotation.set(Math.sin(a) * 0.9, 0, -Math.cos(a) * 0.9); }
      const eye = new THREE.Group(); eye.position.y = 3.0; g.add(eye);
      mesh(SPH, M('#f3efe9', { r: 0.15 }), 0.5, 0.5, 0.5, 0, 0, 0, eye);
      mesh(new THREE.CylinderGeometry(1, 1, 0.1, 20).rotateX(Math.PI / 2), GLOW(2.8, 1.1, 0.2), 0.26, 0.26, 1, 0, 0, 0.47, eye);
      mesh(new THREE.CylinderGeometry(1, 1, 0.1, 16).rotateX(Math.PI / 2), M('#000000'), 0.12, 0.2, 1, 0, 0, 0.5, eye);
      return { g, eye, anim(c, t, ctx) { if (ctx && ctx.player) { eye.lookAt(ctx.player); } } };
    },
  },
  {
    id: 'hollow', name: 'Hollow Strider', zone: 4, kind: 'crawler', size: 3, value: 550, count: 9, speed: 1.4, agility: 0, radius: 2.0,
    desc: 'Walks on stilts of glass. Its glowing sac holds something like a seed.',
    build: () => {
      const g = new THREE.Group();
      const sac = mesh(SPH, M('#79ff9e', { t: 0.55, e: '#2cff7a', ei: 0.9 }), 0.7, 0.55, 0.8, 0, 2.2, 0, g);
      mesh(SPH, GLOW(1.2, 3.0, 1.4), 0.25, 0.25, 0.25, 0, 2.2, 0, g);
      const lm = M('#cfd8e6', { t: 0.7, r: 0.1, m: 0.4 });
      const legs = [new THREE.Group(), new THREE.Group()];
      legs.forEach((p) => { p.position.y = 2.1; g.add(p); });
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TAU + 0.3, sa = Math.sin(a), ca = Math.cos(a);
        const k1 = new THREE.Vector3(sa * 1.3, 0.9, ca * 1.3), k2 = new THREE.Vector3(sa * 2.1, -2.1, ca * 2.1);
        limb(legs[i % 2], new THREE.Vector3(), k1, 0.06, lm);
        limb(legs[i % 2], k1, k2, 0.045, lm);
      }
      return { g, keep: [sac], anim(c, t) { legs.forEach((l, i) => (l.rotation.x = Math.sin(t * 3 * Math.min(1, c.speed + 0.2) + i * 2) * 0.12)); sac.scale.y = 0.55 + 0.05 * Math.sin(t * 2); } };
    },
  },
  {
    id: 'wisp', name: 'Lumen Wisp', zone: 4, kind: 'wisp', size: 1, value: 320, count: 14, speed: 7, agility: 1.0, radius: 0.7, roam: 14,
    desc: 'A spark that thinks. Tries very hard not to be caught.',
    build: () => {
      const g = new THREE.Group();
      mesh(SPH, GLOW(3.2, 3.0, 2.0), 0.22, 0.22, 0.22, 0, 0, 0, g);
      mesh(SPH, new THREE.MeshBasicMaterial({ color: new THREE.Color(0.5, 1.2, 1.6), transparent: true, opacity: 0.25, depthWrite: false }), 0.55, 0.55, 0.55, 0, 0, 0, g);
      const tails = new THREE.Group(); g.add(tails);
      for (let i = 0; i < 3; i++) { const a = (i / 3) * TAU; limb(tails, new THREE.Vector3(Math.cos(a) * 0.12, Math.sin(a) * 0.12, 0), new THREE.Vector3(Math.cos(a) * 0.4, Math.sin(a) * 0.4, -1.5), 0.06, GLOW(0.6, 1.6, 2.4), CONE); }
      return { g, anim(c, t) { tails.rotation.z = t * 3; tails.rotation.x = Math.sin(t * 6) * 0.2; } };
    },
  },
];
export const SPECIES_BY_ID = Object.fromEntries(SPECIES.map((s) => [s.id, s]));

function jelly(o) {
  const g = new THREE.Group();
  const bm = M(o.bell, { t: 0.55, e: o.e, ei: o.ei, r: 0.15, ds: true });
  const bell = mesh(HEMI, bm, o.scale, o.tall * o.scale, o.scale, 0, 0, 0, g);
  mesh(TORUS, GLOW(...o.ring), o.scale * 0.95, o.scale * 0.95, o.scale, 0, 0.02, 0, g).rotation.x = Math.PI / 2;
  for (let i = 0; i < 4; i++) { const r = mesh(TORUS, GLOW(o.ring[0] * 0.7, o.ring[1] * 0.7, o.ring[2] * 0.7), 0.18 * o.scale, 0.18 * o.scale, 0.6, Math.cos(i * 1.57) * 0.3 * o.scale, 0.2 * o.scale, Math.sin(i * 1.57) * 0.3 * o.scale, g); r.rotation.x = Math.PI / 2; }
  const tents = [new THREE.Group(), new THREE.Group(), new THREE.Group()];
  tents.forEach((p) => g.add(p));
  const tm = M(o.tent, { t: 0.5 });
  for (let i = 0; i < o.nt; i++) {
    const a = (i / o.nt) * TAU, x = Math.cos(a) * 0.9 * o.scale, z = Math.sin(a) * 0.9 * o.scale;
    const tt = mesh(TCYL, tm, 0.025, o.tlen, 0.025, x, 0, z, tents[i % 3]); tt.rotation.x = Math.PI;
    if (o.tipGlow) mesh(SPL, GLOW(...o.tipGlow), 0.05, 0.05, 0.05, x, -o.tlen, z, tents[i % 3]);
  }
  for (let i = 0; i < 4; i++) { const p = mesh(SPH, M(o.tent, { t: 0.4, ds: true }), 0.12, o.tlen * 0.35, 0.05, Math.cos(i * 1.57) * 0.15, -o.tlen * 0.3, Math.sin(i * 1.57) * 0.15, g); p.rotation.y = i * 1.57; }
  return {
    g, keep: [bell], anim(c, t) {
      const p = Math.sin(t * 1.8 + c.phase);
      bell.scale.set(o.scale * (1 + p * 0.08), o.tall * o.scale * (1 - p * 0.12), o.scale * (1 + p * 0.08));
      tents.forEach((q, i) => { q.rotation.x = Math.sin(t * 1.4 + i) * 0.2 + p * 0.1; q.rotation.z = Math.cos(t * 1.2 + i) * 0.15; });
    },
  };
}

// ---------------------------------------------------------------- simulation
const _v = new THREE.Vector3(), _d = new THREE.Vector3(), _t = new THREE.Vector3();
export class Creatures {
  constructor(scene, vents) {
    this.scene = scene; this.list = []; this.vents = vents;
    for (const sp of SPECIES) {
      if (sp.groups) for (let g = 0; g < sp.groups; g++) {
        const s = randomSpot(sp.zone, 25);
        const home = new THREE.Vector3(s.x, s.floor + rr(4, 14), s.z);
        const gp = R() * 100;
        for (let i = 0; i < sp.per; i++) this.spawn(sp, home, gp + i * 0.35, true);
      }
      else for (let i = 0; i < sp.count; i++) this.spawn(sp);
    }
  }
  placeFor(sp, c) {
    let s;
    if (sp.nearVent && this.vents.length) {
      const v = pick(this.vents.filter((v) => v.z > ZONES[2].z0 - 20 && v.z < ZONES[2].z1 + 20)) || pick(this.vents);
      const a = rr(0, TAU), d = rr(5, 12);
      s = { x: v.x + Math.cos(a) * d, z: v.z + Math.sin(a) * d }; s.floor = H(s.x, s.z);
    } else s = randomSpot(sp.zone, 22);
    const fl = s.floor;
    if (sp.kind === 'plant' || sp.kind === 'crawler') c.pos.set(s.x, fl, s.z);
    else if (sp.kind === 'jelly') c.pos.set(s.x, fl + rr(6, 22), s.z);
    else if (sp.kind === 'ray' || sp.kind === 'drifter') c.pos.set(s.x, fl + rr(10, 30), s.z);
    else c.pos.set(s.x, fl + rr(3, 12), s.z);
    c.pos.y = Math.min(c.pos.y, -4);
    if (!c.sharedHome) c.home.copy(c.pos);
  }
  spawn(sp, home, phase, shared) {
    const b = sp.build();
    bake(b.g, b.keep);
    const c = {
      sp, g: b.g, anim: b.anim, pos: new THREE.Vector3(), vel: new THREE.Vector3(), home: home || new THREE.Vector3(),
      sharedHome: !!shared, phase: phase ?? R() * 100, alive: true, respawn: 0, flee: 0, fleeDir: new THREE.Vector3(),
      speed: 0, jet: 0, puffK: 0, puff: 0, grabbed: false, offset: new THREE.Vector3(rr(-2, 2), rr(-1, 1), rr(-2, 2)), heading: rr(0, TAU),
    };
    if (shared) c.pos.copy(home).add(c.offset); else this.placeFor(sp, c);
    c.ground = sp.kind === 'plant' || sp.kind === 'crawler';
    c.aim = c.ground ? new THREE.Vector3().copy(c.pos) : c.pos;
    if (c.ground) c.aim.y += sp.radius * 0.6;
    if (sp.kind === 'plant') { const n = normalAt(c.pos.x, c.pos.z); c.g.quaternion.setFromUnitVectors(UP, n); c.g.rotateY(rr(0, TAU)); c.g.position.copy(c.pos).addScaledVector(n, -0.1); }
    c.g.position.copy(c.pos);
    this.scene.add(c.g);
    this.list.push(c);
    return c;
  }
  sizeOf(c) { return c.sp.puffs && c.puffK > 0.5 ? 2 : c.sp.size; }
  threat(p, r) {
    for (const c of this.list) {
      if (!c.alive || c.grabbed || !c.sp.agility && !c.sp.puffs) continue;
      const d = c.pos.distanceTo(p);
      if (c.sp.puffs && d < 4.5) c.puff = 4;
      if (c.sp.agility && d < r * (0.6 + c.sp.agility) && c.flee <= 0 && R() < c.sp.agility * 0.08 + 0.02) {
        c.flee = 0.9 + c.sp.agility * 0.6;
        c.fleeDir.subVectors(c.pos, p).normalize();
        c.fleeDir.y = Math.abs(c.fleeDir.y) * 0.3 + 0.1;
        c.fleeDir.x += rr(-0.5, 0.5); c.fleeDir.normalize();
      }
    }
  }
  kill(c, respawn = rr(60, 100)) {
    c.alive = false; c.grabbed = false; c.g.visible = false; c.respawn = respawn;
  }
  update(dt, t, player, ctx) {
    const px = player.x, pz = player.z;
    for (const c of this.list) {
      const sp = c.sp;
      if (!c.alive) {
        c.respawn -= dt;
        if (c.respawn <= 0) {
          this.placeFor(sp, c);
          if (c.pos.distanceTo(player) < 60) { c.respawn = 10; continue; }
          if (c.sharedHome) c.pos.copy(c.home).add(c.offset);
          c.alive = true; c.g.visible = true; c.puffK = 0; c.puff = 0;
          if (sp.kind === 'plant') c.g.position.copy(c.pos);
          if (c.ground) c.aim.copy(c.pos).y += sp.radius * 0.6;
        }
        continue;
      }
      const dx = c.pos.x - px, dz = c.pos.z - pz;
      const far = dx * dx + dz * dz > 125 * 125;
      c.g.visible = !far;
      if (far || c.grabbed) { if (c.grabbed) c.anim(c, t, ctx); continue; }
      if (c.puff > 0) c.puff -= dt;
      c.puffK = damp(c.puffK, c.puff > 0 ? 1 : 0, 5, dt);
      if (c.flee > 0) c.flee -= dt;
      if (sp.kind === 'plant') { c.anim(c, t, ctx); continue; }
      const tt = t * 0.6 + c.phase;
      if (sp.kind === 'crawler') {
        c.heading += Math.sin(tt * 0.3) * dt * 0.6;
        const spd = sp.speed * (0.5 + 0.5 * Math.max(0, Math.sin(tt * 0.5)));
        c.speed = spd;
        c.pos.x += Math.sin(c.heading) * spd * dt; c.pos.z += Math.cos(c.heading) * spd * dt;
        if (c.pos.distanceTo(c.home) > 14) c.heading = Math.atan2(c.home.x - c.pos.x, c.home.z - c.pos.z);
        const n = normalAt(c.pos.x, c.pos.z);
        c.pos.y = H(c.pos.x, c.pos.z);
        c.g.position.copy(c.pos);
        c.g.quaternion.setFromUnitVectors(UP, n);
        c.g.rotateY(c.heading);
        c.aim.copy(c.pos); c.aim.y += sp.radius * 0.6;
        c.anim(c, t, ctx);
        continue;
      }
      // swimmers
      const Rr = sp.roam || 10;
      if (c.sharedHome) {
        c.home.x += Math.sin(t * 0.05 + c.phase * 0.01) * dt * 0.8;
        c.home.z += Math.cos(t * 0.04 + c.phase * 0.01) * dt * 0.8;
      }
      _t.set(Math.sin(tt * 0.31) * Rr, Math.sin(tt * 0.53) * Rr * 0.25, Math.cos(tt * 0.27) * Rr).add(c.home);
      if (c.sharedHome) _t.add(c.offset);
      let spd = sp.speed;
      if (sp.kind === 'jelly') { spd *= 0.6 + 0.6 * Math.max(0, Math.sin(t * 1.8 + c.phase)); }
      if (sp.kind === 'squid') { c.jet -= dt; if (c.jet < -2.5 && R() < dt) c.jet = 0.6; if (c.jet > 0) spd *= 3; }
      if (sp.kind === 'wisp') { _t.x += Math.sin(t * 2.3 + c.phase) * 6; _t.y += Math.sin(t * 3.1 + c.phase) * 3; spd *= 1.3; }
      if (c.puffK > 0.5) spd *= 0.3;
      _d.subVectors(_t, c.pos);
      const dl = _d.length();
      if (dl > 0.01) _d.multiplyScalar(spd / Math.max(dl, 2) * Math.min(dl, 2));
      if (c.flee > 0) { _d.copy(c.fleeDir).multiplyScalar(sp.speed * 3.2); if (sp.kind === 'squid') c.jet = 0.3; }
      // look ahead for terrain
      const ah = H(c.pos.x + c.vel.x, c.pos.z + c.vel.z);
      if (c.pos.y < ah + 2 + sp.radius) _d.y += 4;
      c.vel.x = damp(c.vel.x, _d.x, 2.2, dt); c.vel.y = damp(c.vel.y, _d.y, 2.2, dt); c.vel.z = damp(c.vel.z, _d.z, 2.2, dt);
      c.pos.addScaledVector(c.vel, dt);
      collide(c.pos, sp.radius * 0.7, c.vel, 0);
      if (c.pos.y > -3) c.pos.y = -3;
      if (sp.zone === 4 && Math.hypot(c.pos.x - BOSS.x, c.pos.z - BOSS.z) < 50) { _v.set(c.pos.x - BOSS.x, 0, c.pos.z - BOSS.z).normalize(); c.pos.addScaledVector(_v, dt * 4); }
      c.speed = c.vel.length();
      c.g.position.copy(c.pos);
      if (sp.kind === 'jelly' || sp.kind === 'drifter') {
        c.g.rotation.set(Math.sin(t * 0.4 + c.phase) * 0.15, 0, Math.cos(t * 0.3 + c.phase) * 0.15);
      } else if (c.speed > 0.15) {
        _v.copy(c.pos).add(c.vel);
        c.g.lookAt(_v);
        if (sp.kind === 'ray') c.g.rotateZ(Math.sin(t * 0.5 + c.phase) * 0.25);
      }
      c.anim(c, t, ctx);
    }
  }
}
