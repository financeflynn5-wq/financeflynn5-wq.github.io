// Marine life: 22 species across 4 zones, procedural models + behaviours
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp, lerp, damp, rng } from './util.js';
import { heightAt, scatterPoint, vents, patchMaterial } from './world.js';

const C = (h) => new THREE.Color(h);
const ZT = [[-20, 490], [500, 990], [1000, 1490], [1500, 2000]];

export const SPECIES = [
  // ---- Zone 1: Sunlit Shelf
  { id: 'sunstripe', name: 'Sunstripe Tang', zone: 0, arch: 'fish', value: 12, count: 72, school: 9, size: 1.3, cA: 0x1f6fd1, cB: 0xffe066, cS: 0xffd23f, stripes: 3, speed: 5, flee: 9, maxH: 14, desc: 'Schools in bright bands over the shelf. Startles easily — drift in slow.' },
  { id: 'coraldart', name: 'Coral Dart', zone: 0, arch: 'fish', value: 18, count: 30, school: 1, size: 1.15, slender: 1, cA: 0xd7263d, cB: 0xffb4a2, cS: 0xffffff, stripes: 0, speed: 8, flee: 11, maxH: 8, desc: 'A darting red hunter that hugs the coral heads.' },
  { id: 'puffer', name: 'Puffer Bloom', zone: 0, arch: 'puffer', value: 15, count: 16, school: 1, size: 1.3, cA: 0xe0b44c, cB: 0xfff3cf, cS: 0x4a3b1c, speed: 2, flee: 5, maxH: 10, desc: 'Slow, round and spiky. An easy first catch.' },
  { id: 'reefcrab', name: 'Reef Crab', zone: 0, arch: 'crab', value: 20, count: 16, size: 1.0, cA: 0xe2531d, cB: 0xffc18a, speed: 2.2, flee: 7, desc: 'Scuttles between the sea grass. Grab it off the sand.' },
  { id: 'bubblepod', name: 'Bubble Kelp Pod', zone: 0, arch: 'pod', value: 14, count: 16, size: 1.0, cA: 0x6fcf5a, cB: 0xb9ff9a, desc: 'Gas-filled kelp pods. Snip them with the claw.' },
  { id: 'moonray', name: 'Moon Ray', zone: 0, arch: 'ray', value: 70, count: 5, size: 3.6, cA: 0x8fa3b8, cB: 0xeaf2fa, cS: 0x3b4d63, tool: 'harpoon', speed: 5, flee: 14, maxH: 18, desc: 'A pale ray, far too big for the claw. Needs the harpoon.' },
  // ---- Zone 2: Kelp Twilight
  { id: 'lantern', name: 'Lantern Perch', zone: 1, arch: 'fish', value: 32, count: 48, school: 8, size: 1.4, cA: 0x2c4f6e, cB: 0xb9d4e8, cS: 0x1a2f42, stripes: 2, glow: 0x4fffe0, speed: 5.5, flee: 10, maxH: 22, desc: 'Carries a row of cold blue lights along its flank.' },
  { id: 'pipefish', name: 'Ribbon Pipefish', zone: 1, arch: 'fish', value: 40, count: 16, school: 1, size: 1.6, slender: 2, cA: 0x8c6d1f, cB: 0xf0d27a, cS: 0x4c3a10, stripes: 6, speed: 3, flee: 7, maxH: 20, desc: 'Hides among kelp blades, swaying like one of them.' },
  { id: 'isopod', name: 'Dusk Isopod', zone: 1, arch: 'isopod', value: 45, count: 14, size: 1.3, cA: 0x8b8fa8, cB: 0xc7c2d8, speed: 1.6, flee: 6, desc: 'An armoured scavenger that rolls along the kelp floor.' },
  { id: 'violetfan', name: 'Violet Fan', zone: 1, arch: 'fan', value: 38, count: 14, size: 1.4, cA: 0x8e44ff, cB: 0xff7ae0, desc: 'A soft coral fan whose tips glow at dusk.' },
  { id: 'glassjelly', name: 'Glass Jelly', zone: 1, arch: 'jelly', value: 55, count: 14, size: 1.4, cA: 0x9fe8ff, cB: 0x4fd1ff, speed: 1.2, flee: 4, maxH: 30, desc: 'Nearly invisible until your lights pass through it.' },
  { id: 'kelpmanta', name: 'Kelp Manta', zone: 1, arch: 'ray', value: 150, count: 5, size: 5.0, cA: 0x2d3b36, cB: 0xdfe8e2, cS: 0x0f1714, tool: 'harpoon', speed: 6, flee: 16, maxH: 30, desc: 'Glides above the forest canopy. Harpoon only.' },
  // ---- Zone 3: Midnight Trench
  { id: 'hatchet', name: 'Hatchet Glimmer', zone: 2, arch: 'fish', value: 85, count: 36, school: 6, size: 1.15, deep: 1, cA: 0x8e9aa8, cB: 0xeef3f8, cS: 0x5a6672, stripes: 0, glow: 0x7fd4ff, speed: 6, flee: 10, maxH: 40, desc: 'Mirrored scales and a belly of lights to hide its shadow.' },
  { id: 'fanglurker', name: 'Fang Lurker', zone: 2, arch: 'angler', value: 230, count: 7, size: 2.4, cA: 0x1b1416, cB: 0x3a2a2e, glow: 0x5effe6, tool: 'harpoon', speed: 2.2, flee: 9, maxH: 16, desc: 'Dangles a glowing lure. Too toothy for the claw.' },
  { id: 'ventshrimp', name: 'Vent Shrimp', zone: 2, arch: 'shrimp', value: 90, count: 16, size: 1.0, cA: 0xff5a3c, cB: 0xffc0a8, glow: 0xff3b1f, speed: 2.5, flee: 6, desc: 'Lives in the warm shimmer around hydrothermal vents.' },
  { id: 'tubeworm', name: 'Ember Tubeworms', zone: 2, arch: 'worms', value: 80, count: 14, size: 1.2, cA: 0xf0eadf, cB: 0xff2a3a, desc: 'Blood-red plumes fed by chemicals from the vents.' },
  { id: 'ghostbell', name: 'Ghost Bell', zone: 2, arch: 'jelly', value: 120, count: 12, size: 2.2, cA: 0xf2b8ff, cB: 0xd06bff, speed: 1.4, flee: 5, maxH: 45, desc: 'A drifting bell trailing violet light.' },
  // ---- Zone 4: Hadal Abyss (alien)
  { id: 'halo', name: 'Halo Drifter', zone: 3, arch: 'halo', value: 270, count: 12, size: 1.6, cA: 0x50fff0, cB: 0xffffff, speed: 2, flee: 7, maxH: 30, blink: 1, desc: 'Not from any known lineage. Blinks away when cornered — try the net.' },
  { id: 'prism', name: 'Prism Mantle', zone: 3, arch: 'prism', value: 440, count: 6, size: 4.2, cA: 0x3a1a66, cB: 0xff5cf0, tool: 'harpoon', speed: 6, flee: 16, maxH: 35, desc: 'A crystalline ray. Its wings refract your floodlights.' },
  { id: 'siphon', name: 'Void Siphon', zone: 3, arch: 'siphon', value: 320, count: 9, size: 1.8, cA: 0x5a2a8a, cB: 0xb06bff, glow: 0x8affd0, speed: 1.6, flee: 6, maxH: 25, desc: 'Tendrils taste the water for heat. It knows you are here.' },
  { id: 'starcrawler', name: 'Star Crawler', zone: 3, arch: 'star', value: 290, count: 12, size: 1.6, cA: 0x2a1f3d, cB: 0xff9b3d, glow: 0xffb347, speed: 1.8, flee: 6, desc: 'Five-armed and crystal-tipped. Walks the abyss floor.' },
  { id: 'abyssbloom', name: 'Abyssal Bloom', zone: 3, arch: 'bloom', value: 250, count: 12, size: 1.6, cA: 0xff3cac, cB: 0x47fff2, desc: 'A flower that never saw the sun. It hums when touched.' },
];
export const SPECIES_BY_ID = Object.fromEntries(SPECIES.map(s => [s.id, s]));

// ---------- model builders ----------
const matCache = new Map();
function stdMat(key, o) { if (!matCache.has(key)) matCache.set(key, patchMaterial(new THREE.MeshStandardMaterial(o), { caustics: true })); return matCache.get(key); }
const eyeM = new THREE.MeshStandardMaterial({ color: 0x050505, roughness: 0.05, metalness: 0.4 });
const eyeG = new THREE.SphereGeometry(1, 10, 8);
const glowM = (hex, k = 2.4) => new THREE.MeshBasicMaterial({ color: new THREE.Color(hex).multiplyScalar(k) });

function colorize(g, fn) {
  const p = g.attributes.position; const c = new Float32Array(p.count * 3); const v = new THREE.Vector3(); const col = new THREE.Color();
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); fn(v, col); c[i * 3] = col.r; c[i * 3 + 1] = col.g; c[i * 3 + 2] = col.b; }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3)); return g;
}
function finShape(pts) { const s = new THREE.Shape(); s.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) s.lineTo(pts[i][0], pts[i][1]); return s; }

const geoCache = new Map();
function buildFishParts(sp) {
  if (geoCache.has(sp.id)) return geoCache.get(sp.id);
  const L = sp.size * (sp.slender ? 1.6 + sp.slender * 0.4 : 1.25), H = sp.size * (sp.slender ? 0.32 : 0.75), W = sp.size * (sp.slender ? 0.26 : 0.32);
  const A = C(sp.cA), B = C(sp.cB), S = C(sp.cS ?? sp.cA);
  const body = new THREE.SphereGeometry(1, 22, 14);
  const p = body.attributes.position; const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const z = v.z; const taper = z < 0 ? 1 - (-z) * 0.62 : 1 - z * 0.12;
    p.setXYZ(i, v.x * W / 2 * taper, v.y * H / 2 * taper + (sp.deep ? -Math.max(0, v.y) * 0.0 : 0), z * L / 2);
  }
  body.computeVertexNormals();
  colorize(body, (q, col) => {
    const ty = clamp(q.y / (H / 2) * 0.5 + 0.5, 0, 1);
    col.copy(B).lerp(A, THREE.MathUtils.smoothstep(ty, 0.38, 0.68));
    if (sp.stripes) { const s = Math.sin((q.z / L + 0.5) * Math.PI * sp.stripes * 2); if (s > 0.55 && ty > 0.25) col.copy(S); }
    if (sp.deep) col.multiplyScalar(0.9 + 0.3 * Math.sin(q.z * 9));
  });
  const tailG = new THREE.ShapeGeometry(finShape([[0, 0], [L * 0.42, H * 0.55], [L * 0.3, 0], [L * 0.42, -H * 0.55]]));
  tailG.rotateY(Math.PI / 2);
  const dorsal = new THREE.ShapeGeometry(finShape([[-L * 0.18, 0], [L * 0.12, H * 0.5], [L * 0.22, 0]])); dorsal.rotateY(Math.PI / 2); dorsal.translate(0, H * 0.4, 0);
  const anal = new THREE.ShapeGeometry(finShape([[-L * 0.05, 0], [L * 0.12, -H * 0.3], [L * 0.2, 0]])); anal.rotateY(Math.PI / 2); anal.translate(0, -H * 0.38, -L * 0.1);
  const fins = mergeGeometries([dorsal, anal]);
  const pect = new THREE.ShapeGeometry(finShape([[0, 0], [L * 0.2, W * 0.9], [L * 0.24, 0]])); pect.rotateX(Math.PI / 2); pect.rotateY(Math.PI);
  const eyes = mergeGeometries([-1, 1].map(s => { const e = new THREE.SphereGeometry(H * 0.11 + 0.03, 10, 8); e.translate(s * W * 0.33, H * 0.1, L * 0.33); return e; }));
  let dots = null, dotM = null;
  if (sp.glow) {
    const parts = [];
    for (let i = 0; i < 6; i++) for (const s of [-1, 1]) { const d = new THREE.SphereGeometry(0.05 * sp.size + 0.02, 6, 5); const z = lerp(L * 0.3, -L * 0.25, i / 5); d.translate(s * W * 0.42 * (1 - Math.abs(z / L)), -H * 0.22, z); parts.push(d); }
    dots = mergeGeometries(parts); dotM = glowM(sp.glow);
  }
  const out = { body, tailG, fins, pect, L, H, W, eyes, dots, dotM };
  geoCache.set(sp.id, out); return out;
}

function makeFish(sp) {
  const g = new THREE.Group();
  const P = buildFishParts(sp);
  const bm = stdMat(sp.id + 'b', { vertexColors: true, roughness: sp.deep ? 0.15 : 0.38, metalness: sp.deep ? 0.75 : 0.15 });
  const fm = stdMat(sp.id + 'f', { color: C(sp.cS ?? sp.cA).lerp(C(sp.cB), 0.3), roughness: 0.5, side: THREE.DoubleSide, transparent: true, opacity: 0.85 });
  const body = new THREE.Mesh(P.body, bm); g.add(body);
  const fins = new THREE.Mesh(P.fins, fm); g.add(fins);
  const tail = new THREE.Group(); tail.position.z = -P.L * 0.45; g.add(tail);
  tail.add(new THREE.Mesh(P.tailG, fm));
  const pects = [];
  for (const s of [-1, 1]) { const pg = new THREE.Group(); pg.position.set(s * P.W * 0.4, -P.H * 0.1, P.L * 0.12); const m = new THREE.Mesh(P.pect, fm); m.scale.x = s; pg.add(m); g.add(pg); pects.push(pg); }
  g.add(new THREE.Mesh(P.eyes, eyeM));
  if (sp.glow) g.add(new THREE.Mesh(P.dots, P.dotM));
  g.userData.anim = (t, sp2, k) => {
    const w = Math.sin(t * (6 + k * 8)) * (0.35 + k * 0.4);
    tail.rotation.y = w; body.rotation.y = -w * 0.12; fins.rotation.y = -w * 0.08;
    pects[0].rotation.y = 0.3 + Math.sin(t * 5) * 0.3; pects[1].rotation.y = -0.3 - Math.sin(t * 5) * 0.3;
  };
  return g;
}

function makePuffer(sp) {
  const g = new THREE.Group(); const r = sp.size * 0.55;
  const parts = [];
  const body = new THREE.SphereGeometry(r, 20, 14); body.scale(1, 0.92, 1.1); parts.push(body);
  for (let i = 0; i < 40; i++) {
    const v = new THREE.Vector3().randomDirection(); if (v.z < -0.7) continue;
    const c = new THREE.ConeGeometry(0.05 * sp.size, 0.25 * sp.size, 4); c.translate(0, 0.12 * sp.size, 0);
    c.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), v)); c.translate(v.x * r * 0.95, v.y * r * 0.95, v.z * r * 1.05); parts.push(c);
  }
  parts.forEach(q => q.deleteAttribute('uv'));
  const geo = colorize(mergeGeometries(parts.map(q => q.index ? q.toNonIndexed() : q)), (q, col) => { const ty = q.y / r * 0.5 + 0.5; col.set(sp.cB).lerp(C(sp.cA), THREE.MathUtils.smoothstep(ty, 0.35, 0.7)); if (Math.sin(q.x * 14) * Math.sin(q.z * 14) > 0.6 && ty > 0.45) col.set(sp.cS); });
  geo.computeVertexNormals();
  const bm = stdMat(sp.id, { vertexColors: true, roughness: 0.45 });
  const b = new THREE.Mesh(geo, bm); g.add(b);
  const fm = stdMat(sp.id + 'f', { color: sp.cA, side: THREE.DoubleSide, transparent: true, opacity: 0.8 });
  const tail = new THREE.Group(); tail.position.z = -r; g.add(tail);
  const tg = new THREE.ShapeGeometry(finShape([[0, 0], [0.5 * sp.size, 0.3 * sp.size], [0.5 * sp.size, -0.3 * sp.size]])); tg.rotateY(Math.PI / 2); tail.add(new THREE.Mesh(tg, fm));
  for (const s of [-1, 1]) { const e = new THREE.Mesh(eyeG, eyeM); e.scale.setScalar(0.11 * sp.size); e.position.set(s * r * 0.55, r * 0.35, r * 0.75); g.add(e); }
  g.userData.anim = (t, _, k) => { tail.rotation.y = Math.sin(t * 7) * 0.5; const s = 1 + Math.sin(t * 1.3) * 0.04 + k * 0.25; b.scale.setScalar(s); };
  return g;
}

function makeRay(sp, crystal = false) {
  const g = new THREE.Group(); const S = sp.size;
  const bm = crystal
    ? new THREE.MeshStandardMaterial({ color: sp.cA, emissive: C(sp.cB).multiplyScalar(0.35), roughness: 0.1, metalness: 0.5, flatShading: true, transparent: true, opacity: 0.85, side: THREE.DoubleSide })
    : stdMat(sp.id, { vertexColors: true, roughness: 0.5, side: THREE.DoubleSide });
  const body = crystal ? new THREE.OctahedronGeometry(1, 1) : new THREE.SphereGeometry(1, 20, 10);
  body.scale(S * 0.28, S * 0.09, S * 0.42);
  if (!crystal) colorize(body, (q, col) => { col.set(q.y > 0 ? sp.cA : sp.cB); if (q.y > 0 && Math.sin(q.x * 6) * Math.sin(q.z * 5) > 0.7) col.set(sp.cS); });
  g.add(new THREE.Mesh(body, bm));
  const wings = [];
  for (const s of [-1, 1]) {
    const shape = finShape([[0, S * 0.35], [S * 0.62, -S * 0.02], [0, -S * 0.32]]);
    const wg = crystal ? new THREE.ExtrudeGeometry(shape, { depth: 0.08, bevelEnabled: false }) : new THREE.ShapeGeometry(shape, 6);
    wg.rotateX(-Math.PI / 2);
    if (!crystal) colorize(wg, (q, col) => { col.set(sp.cA).lerp(C(sp.cB), clamp(q.x / (S * 0.8), 0, 0.5)); if (Math.sin(q.x * 5 + q.z * 3) > 0.85) col.set(sp.cS); });
    const piv = new THREE.Group(); piv.position.x = s * S * 0.2; const m = new THREE.Mesh(wg, bm); m.scale.x = s; piv.add(m); g.add(piv); wings.push(piv);
    if (crystal) { const e = new THREE.LineSegments(new THREE.EdgesGeometry(wg), new THREE.LineBasicMaterial({ color: C(sp.cB).multiplyScalar(2.5) })); e.scale.x = s; piv.add(e); }
  }
  const tg = new THREE.CylinderGeometry(0.02 * S, 0.06 * S, S * 0.9, 5); tg.rotateX(Math.PI / 2); tg.translate(0, 0, -S * 0.75);
  g.add(new THREE.Mesh(tg, crystal ? bm : stdMat(sp.id + 't', { color: sp.cA })));
  if (crystal) { const core = new THREE.Mesh(new THREE.SphereGeometry(S * 0.08, 10, 8), glowM(sp.cB, 3)); g.add(core); }
  for (const s of [-1, 1]) { const e = new THREE.Mesh(eyeG, crystal ? glowM(0xffffff) : eyeM); e.scale.setScalar(0.05 * S); e.position.set(s * S * 0.12, S * 0.06, S * 0.3); g.add(e); }
  g.userData.anim = (t, _, k) => { const f = Math.sin(t * (2 + k * 2)) * (0.38 + k * 0.15); wings[0].rotation.z = f; wings[1].rotation.z = -f; };
  return g;
}

function makeJelly(sp) {
  const g = new THREE.Group(); const r = sp.size * 0.6;
  const bm = new THREE.MeshStandardMaterial({ color: sp.cA, emissive: C(sp.cB).multiplyScalar(0.5), transparent: true, opacity: 0.42, roughness: 0.1, side: THREE.DoubleSide, depthWrite: false });
  const bell = new THREE.Mesh(new THREE.SphereGeometry(r, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.55), bm); g.add(bell);
  const core = new THREE.Mesh(new THREE.SphereGeometry(r * 0.35, 10, 8), glowM(sp.cB, 2)); core.position.y = r * 0.25; g.add(core);
  const tm = new THREE.MeshBasicMaterial({ color: C(sp.cB).multiplyScalar(1.4), transparent: true, opacity: 0.6, depthWrite: false });
  const tents = [];
  for (let i = 0; i < 10; i++) {
    const a = i / 10 * Math.PI * 2; const L = r * (2.5 + Math.random() * 2);
    const tg = new THREE.CylinderGeometry(0.02, 0.035, L, 3); tg.translate(0, -L / 2, 0);
    const piv = new THREE.Group(); piv.position.set(Math.cos(a) * r * 0.8, r * 0.05, Math.sin(a) * r * 0.8); piv.add(new THREE.Mesh(tg, tm)); g.add(piv); tents.push(piv);
  }
  for (let i = 0; i < 4; i++) { const og = new THREE.CylinderGeometry(0.06 * sp.size, 0.12 * sp.size, r * 2, 5, 6); og.translate(0, -r, 0); const m = new THREE.Mesh(og, bm); m.rotation.y = i; m.position.x = (i - 1.5) * 0.08; tents.push(m); g.add(m); }
  g.userData.anim = (t, _, k) => {
    const pl = Math.sin(t * 2.2); bell.scale.set(1 + pl * 0.1, 1 - pl * 0.12, 1 + pl * 0.1);
    tents.forEach((p, i) => { p.rotation.x = Math.sin(t * 1.5 + i) * 0.25; p.rotation.z = Math.cos(t * 1.3 + i * 0.7) * 0.25; });
  };
  g.userData.upright = true;
  return g;
}

function makeAngler(sp) {
  const g = new THREE.Group(); const S = sp.size;
  const bm = stdMat(sp.id, { color: sp.cA, roughness: 0.6, metalness: 0.1 });
  const head = new THREE.SphereGeometry(S * 0.5, 20, 14); head.scale(1, 0.85, 1.1);
  g.add(new THREE.Mesh(head, bm));
  const jaw = new THREE.Group(); jaw.position.set(0, -S * 0.12, S * 0.2); g.add(jaw);
  const jg = new THREE.SphereGeometry(S * 0.42, 16, 10, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5); jg.scale(1, 0.6, 1.15);
  jaw.add(new THREE.Mesh(jg, stdMat(sp.id + 'j', { color: sp.cB, roughness: 0.6 })));
  const tm = new THREE.MeshStandardMaterial({ color: 0xf2efe6, roughness: 0.2 });
  for (let i = 0; i < 9; i++) { const a = (i / 8 - 0.5) * 2.4; const tt = new THREE.Mesh(new THREE.ConeGeometry(0.04 * S, 0.22 * S, 4), tm); tt.position.set(Math.sin(a) * S * 0.38, 0.06 * S, Math.cos(a) * S * 0.45); tt.rotation.x = Math.PI; g.add(tt); const tb = tt.clone(); tb.rotation.x = 0; tb.position.y = -0.02; jaw.add(tb); }
  const tail = new THREE.Group(); tail.position.z = -S * 0.5; g.add(tail);
  const tg = new THREE.ShapeGeometry(finShape([[0, 0], [S * 0.5, S * 0.35], [S * 0.5, -S * 0.35]])); tg.rotateY(Math.PI / 2);
  tail.add(new THREE.Mesh(tg, stdMat(sp.id + 'f', { color: sp.cB, side: THREE.DoubleSide })));
  const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(0, S * 0.4, S * 0.1), new THREE.Vector3(0, S * 0.95, S * 0.35), new THREE.Vector3(0, S * 0.85, S * 0.85)]);
  g.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 10, 0.025 * S, 4), bm));
  const lure = new THREE.Mesh(new THREE.SphereGeometry(0.11 * S, 10, 8), glowM(sp.glow, 4)); lure.position.set(0, S * 0.85, S * 0.88); g.add(lure);
  for (const s of [-1, 1]) { const e = new THREE.Mesh(eyeG, glowM(0x9fffe0, 1.5)); e.scale.setScalar(0.05 * S); e.position.set(s * S * 0.28, S * 0.22, S * 0.36); g.add(e); }
  g.userData.anim = (t, _, k) => { tail.rotation.y = Math.sin(t * 3) * 0.4; jaw.rotation.x = 0.15 + Math.sin(t * 0.8) * 0.12; lure.scale.setScalar(1 + Math.sin(t * 4) * 0.2); };
  return g;
}

function makeCrab(sp) {
  const g = new THREE.Group(); const S = sp.size;
  const bm = stdMat(sp.id, { color: sp.cA, roughness: 0.4 });
  const lm = stdMat(sp.id + 'l', { color: C(sp.cA).lerp(C(sp.cB), 0.4), roughness: 0.5 });
  const body = new THREE.SphereGeometry(S * 0.5, 16, 10); body.scale(1.15, 0.45, 0.85);
  const b = new THREE.Mesh(body, bm); b.position.y = S * 0.32; g.add(b);
  const legs = [];
  for (const s of [-1, 1]) for (let i = 0; i < 3; i++) {
    const piv = new THREE.Group(); piv.position.set(s * S * 0.5, S * 0.3, (i - 1) * S * 0.28); g.add(piv);
    const l1 = new THREE.Mesh(new THREE.BoxGeometry(S * 0.45, S * 0.07, S * 0.07), lm); l1.position.x = s * S * 0.22; l1.rotation.z = s * 0.5; piv.add(l1);
    const l2 = new THREE.Mesh(new THREE.BoxGeometry(S * 0.07, S * 0.4, S * 0.06), lm); l2.position.set(s * S * 0.43, -S * 0.12, 0); piv.add(l2);
    legs.push(piv);
  }
  const claws = [];
  for (const s of [-1, 1]) {
    const piv = new THREE.Group(); piv.position.set(s * S * 0.35, S * 0.35, S * 0.4); g.add(piv);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(S * 0.1, S * 0.1, S * 0.35), lm); arm.position.z = S * 0.15; piv.add(arm);
    const pin = new THREE.Mesh(new THREE.SphereGeometry(S * 0.17, 10, 8), bm); pin.scale.set(0.8, 0.6, 1.4); pin.position.z = S * 0.42; piv.add(pin);
    claws.push(piv);
  }
  for (const s of [-1, 1]) { const st = new THREE.Mesh(new THREE.CylinderGeometry(0.02 * S, 0.02 * S, 0.2 * S), lm); st.position.set(s * 0.12 * S, 0.58 * S, 0.3 * S); g.add(st); const e = new THREE.Mesh(eyeG, eyeM); e.scale.setScalar(0.05 * S); e.position.set(s * 0.12 * S, 0.7 * S, 0.3 * S); g.add(e); }
  g.userData.anim = (t, _, k) => { legs.forEach((l, i) => { l.rotation.y = Math.sin(t * (6 + k * 10) + i * 1.7) * 0.35; l.rotation.z = Math.cos(t * (6 + k * 10) + i * 1.7) * 0.15; }); claws.forEach((c, i) => c.rotation.x = Math.sin(t * 2 + i) * 0.2 - 0.1); };
  g.userData.crawler = true;
  return g;
}

function makeIsopod(sp) {
  const g = new THREE.Group(); const S = sp.size;
  const bm = stdMat(sp.id, { color: sp.cA, roughness: 0.35, metalness: 0.25 });
  const segs = [];
  for (let i = 0; i < 7; i++) {
    const w = S * (0.42 - Math.abs(i - 2.5) * 0.05);
    const sg = new THREE.SphereGeometry(1, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.5); sg.scale(w, S * 0.22, S * 0.16);
    const m = new THREE.Mesh(sg, bm); m.position.set(0, S * 0.08, S * (0.45 - i * 0.15)); g.add(m); segs.push(m);
  }
  const legs = []; const lm = stdMat(sp.id + 'l', { color: sp.cB });
  for (const s of [-1, 1]) for (let i = 0; i < 6; i++) { const l = new THREE.Mesh(new THREE.BoxGeometry(S * 0.22, S * 0.03, S * 0.03), lm); l.position.set(s * S * 0.35, S * 0.04, S * (0.35 - i * 0.13)); g.add(l); legs.push(l); }
  for (const s of [-1, 1]) { const a = new THREE.Mesh(new THREE.CylinderGeometry(0.01 * S, 0.01 * S, S * 0.6, 3), lm); a.position.set(s * S * 0.12, S * 0.12, S * 0.75); a.rotation.x = 1.2; a.rotation.z = s * 0.4; g.add(a); }
  g.userData.anim = (t, _, k) => legs.forEach((l, i) => { l.rotation.y = Math.sin(t * 8 + i) * 0.4; });
  g.userData.crawler = true;
  return g;
}

function makeShrimp(sp) {
  const g = new THREE.Group(); const S = sp.size;
  const bm = new THREE.MeshStandardMaterial({ color: sp.cA, roughness: 0.25, transparent: true, opacity: 0.85, emissive: C(sp.glow).multiplyScalar(0.35) });
  const segs = [];
  for (let i = 0; i < 7; i++) {
    const a = i / 6 * 1.6; const r = S * (0.18 - i * 0.017);
    const m = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 8), bm); m.scale.set(1, 1, 1.4);
    m.position.set(0, S * 0.3 + Math.sin(a) * S * 0.25, S * 0.4 - (1 - Math.cos(a)) * 0 - i * S * 0.14); g.add(m); segs.push(m);
  }
  const tm = new THREE.LineBasicMaterial({ color: C(sp.glow).multiplyScalar(2) });
  for (const s of [-1, 1]) { const geo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, S * 0.35, S * 0.5), new THREE.Vector3(s * S * 0.4, S * 0.6, S * 1.4)]); g.add(new THREE.Line(geo, tm)); }
  const fan = new THREE.Mesh(new THREE.ConeGeometry(S * 0.15, S * 0.25, 5), bm); fan.rotation.x = -Math.PI / 2; fan.position.set(0, S * 0.45, -S * 0.6); g.add(fan);
  const legs = [];
  for (let i = 0; i < 5; i++) { const l = new THREE.Mesh(new THREE.BoxGeometry(S * 0.3, S * 0.02, S * 0.02), bm); l.position.set(0, S * 0.15, S * (0.3 - i * 0.1)); g.add(l); legs.push(l); }
  g.userData.anim = (t, _, k) => { legs.forEach((l, i) => l.rotation.x = Math.sin(t * 10 + i) * 0.3); fan.rotation.z = Math.sin(t * 3) * 0.2; };
  g.userData.crawler = true;
  return g;
}

function makePod(sp) {
  const g = new THREE.Group(); const S = sp.size;
  const sm = stdMat(sp.id + 's', { color: 0x4f7a2a, roughness: 0.7 });
  const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.06 * S, 0.1 * S, 2.2 * S, 6), sm); stalk.position.y = 1.1 * S; g.add(stalk);
  const pm = new THREE.MeshStandardMaterial({ color: sp.cA, emissive: C(sp.cB).multiplyScalar(0.25), transparent: true, opacity: 0.75, roughness: 0.15 });
  const pods = [];
  for (let i = 0; i < 6; i++) { const p = new THREE.Mesh(new THREE.SphereGeometry(0.28 * S * (0.8 + Math.random() * 0.4), 12, 10), pm); p.position.set(Math.cos(i * 1.7) * 0.3 * S, 1.6 * S + i * 0.22 * S, Math.sin(i * 1.7) * 0.3 * S); g.add(p); pods.push(p); }
  for (let i = 0; i < 4; i++) { const lg = new THREE.PlaneGeometry(0.4 * S, 1.6 * S); lg.translate(0, 0.8 * S, 0); const l = new THREE.Mesh(lg, stdMat(sp.id + 'l', { color: 0x6b9a35, side: THREE.DoubleSide })); l.rotation.y = i * 1.5; l.rotation.z = 0.3; g.add(l); }
  g.userData.anim = (t) => { g.rotation.z = Math.sin(t * 0.8) * 0.06; pods.forEach((p, i) => p.scale.setScalar(1 + Math.sin(t * 2 + i) * 0.05)); };
  g.userData.static = true; return g;
}
function makeFan(sp) {
  const g = new THREE.Group(); const S = sp.size;
  const geo = new THREE.CircleGeometry(1.2 * S, 30, 0, Math.PI); geo.translate(0, 0.25 * S, 0);
  colorize(geo, (q, col) => { col.set(sp.cA).lerp(C(sp.cB), clamp(q.length() / (1.2 * S), 0, 1) ** 2); });
  const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.6, emissive: C(sp.cB).multiplyScalar(0.25) })); g.add(m);
  const tips = new THREE.Mesh(new THREE.TorusGeometry(1.2 * S, 0.04 * S, 4, 30, Math.PI), glowM(sp.cB, 1.8)); tips.position.y = 0.25 * S; g.add(tips);
  g.userData.anim = (t) => { g.rotation.x = Math.sin(t * 0.9) * 0.12; };
  g.userData.static = true; return g;
}
function makeWorms(sp) {
  const g = new THREE.Group(); const S = sp.size;
  const tm = stdMat(sp.id, { color: sp.cA, roughness: 0.5 }); const pm = glowM(sp.cB, 1.6);
  const plumes = [];
  for (let i = 0; i < 8; i++) {
    const h = (1 + Math.random() * 1.6) * S, a = i * 0.8, d = Math.random() * 0.5 * S;
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.09 * S, 0.1 * S, h, 7), tm); tube.position.set(Math.cos(a) * d, h / 2, Math.sin(a) * d); g.add(tube);
    const pl = new THREE.Mesh(new THREE.ConeGeometry(0.22 * S, 0.45 * S, 8, 1, true), pm); pl.position.set(Math.cos(a) * d, h + 0.18 * S, Math.sin(a) * d); pl.rotation.x = Math.PI; g.add(pl); plumes.push(pl);
  }
  g.userData.anim = (t) => plumes.forEach((p, i) => { const s = 1 + Math.sin(t * 2 + i) * 0.15; p.scale.set(s, 1, s); });
  g.userData.static = true; return g;
}
function makeBloom(sp) {
  const g = new THREE.Group(); const S = sp.size;
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.05 * S, 0.1 * S, 1.5 * S, 6), stdMat(sp.id + 's', { color: 0x2a1b3a })); stem.position.y = 0.75 * S; g.add(stem);
  const pm = new THREE.MeshStandardMaterial({ color: 0x1a0820, emissive: C(sp.cA).multiplyScalar(1.1), roughness: 0.3, side: THREE.DoubleSide, transparent: true, opacity: 0.9 });
  const petals = [];
  for (let i = 0; i < 7; i++) {
    const pg = new THREE.SphereGeometry(1, 10, 6, 0, Math.PI, 0, Math.PI); pg.scale(0.22 * S, 0.7 * S, 0.08 * S); pg.translate(0, 0.6 * S, 0);
    const piv = new THREE.Group(); piv.position.y = 1.5 * S; piv.rotation.y = i / 7 * Math.PI * 2; const m = new THREE.Mesh(pg, pm); m.rotation.x = 0.55; piv.add(m); g.add(piv); petals.push(m);
  }
  const core = new THREE.Mesh(new THREE.SphereGeometry(0.22 * S, 12, 10), glowM(sp.cB, 3)); core.position.y = 1.6 * S; g.add(core);
  g.userData.anim = (t) => { petals.forEach((p, i) => p.rotation.x = 0.5 + Math.sin(t * 1.2 + i * 0.3) * 0.18); core.scale.setScalar(1 + Math.sin(t * 3) * 0.15); };
  g.userData.static = true; return g;
}
function makeHalo(sp) {
  const g = new THREE.Group(); const S = sp.size;
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.7 * S, 0.06 * S, 8, 48), glowM(sp.cA, 2.2)); g.add(ring);
  const ring2 = new THREE.Mesh(new THREE.TorusGeometry(0.5 * S, 0.025 * S, 6, 40), glowM(sp.cA, 1.4)); g.add(ring2);
  const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.22 * S, 1), glowM(sp.cB, 3.5)); g.add(core);
  const shell = new THREE.Mesh(new THREE.SphereGeometry(0.4 * S, 16, 12), new THREE.MeshStandardMaterial({ color: 0x0a2a30, emissive: C(sp.cA).multiplyScalar(0.3), transparent: true, opacity: 0.3, depthWrite: false })); g.add(shell);
  const orb = []; for (let i = 0; i < 3; i++) { const o = new THREE.Mesh(new THREE.SphereGeometry(0.07 * S, 8, 6), glowM(sp.cA, 3)); g.add(o); orb.push(o); }
  g.userData.anim = (t) => { ring.rotation.x = t * 0.9; ring.rotation.y = t * 0.6; ring2.rotation.y = -t * 1.3; ring2.rotation.z = t * 0.4; core.rotation.y = t * 2; orb.forEach((o, i) => { const a = t * 1.5 + i * 2.09; o.position.set(Math.cos(a) * 0.95 * S, Math.sin(a * 1.3) * 0.3 * S, Math.sin(a) * 0.95 * S); }); };
  g.userData.upright = true; return g;
}
function makeSiphon(sp) {
  const g = new THREE.Group(); const S = sp.size;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.55 * S, 20, 14), new THREE.MeshStandardMaterial({ color: sp.cA, emissive: C(sp.cB).multiplyScalar(0.3), transparent: true, opacity: 0.7, roughness: 0.15 }));
  head.scale.set(1, 1.2, 1); g.add(head);
  const core = new THREE.Mesh(new THREE.SphereGeometry(0.2 * S, 10, 8), glowM(sp.glow, 2.5)); g.add(core);
  const tm = stdMat(sp.id + 't', { color: sp.cB, roughness: 0.4, emissive: C(sp.cB).multiplyScalar(0.3) });
  const arms = [];
  for (let i = 0; i < 6; i++) {
    const a = i / 6 * Math.PI * 2; let parent = new THREE.Group(); parent.position.set(Math.cos(a) * 0.35 * S, -0.45 * S, Math.sin(a) * 0.35 * S); g.add(parent);
    const chain = [parent];
    for (let k = 0; k < 6; k++) { const seg = new THREE.Mesh(new THREE.CylinderGeometry(0.05 * S * (1 - k * 0.12), 0.07 * S * (1 - k * 0.12), 0.35 * S, 5), tm); seg.position.y = -0.17 * S; const nx = new THREE.Group(); nx.position.y = -0.35 * S; parent.add(seg); parent.add(nx); parent = nx; chain.push(nx); }
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.05 * S, 6, 5), glowM(sp.glow, 3)); parent.add(tip);
    arms.push(chain);
  }
  g.userData.anim = (t, _, k) => { arms.forEach((ch, i) => ch.forEach((j, q) => { j.rotation.x = Math.sin(t * 1.6 + i + q * 0.7) * 0.25; j.rotation.z = Math.cos(t * 1.4 + i * 2 + q * 0.6) * 0.25; })); core.scale.setScalar(1 + Math.sin(t * 2.5) * 0.2); };
  g.userData.upright = true; return g;
}
function makeStar(sp) {
  const g = new THREE.Group(); const S = sp.size;
  const bm = stdMat(sp.id, { color: sp.cA, roughness: 0.3, metalness: 0.3 });
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.35 * S, 0.4 * S, 0.18 * S, 10), bm); disc.position.y = 0.3 * S; g.add(disc);
  const arms = [];
  for (let i = 0; i < 5; i++) {
    const piv = new THREE.Group(); piv.position.y = 0.3 * S; piv.rotation.y = i / 5 * Math.PI * 2; g.add(piv);
    const cg = new THREE.ConeGeometry(0.13 * S, 1.1 * S, 6); cg.rotateZ(-Math.PI / 2); cg.translate(0.75 * S, 0, 0);
    const arm = new THREE.Mesh(cg, bm); piv.add(arm);
    const tip = new THREE.Mesh(new THREE.OctahedronGeometry(0.12 * S), glowM(sp.glow, 2.8)); tip.position.x = 1.3 * S; piv.add(tip);
    arms.push(piv);
  }
  const eye = new THREE.Mesh(new THREE.SphereGeometry(0.12 * S, 10, 8), glowM(sp.cB, 2)); eye.position.y = 0.42 * S; g.add(eye);
  g.userData.anim = (t, _, k) => arms.forEach((a, i) => { a.rotation.z = Math.sin(t * (3 + k * 6) + i * 1.3) * 0.25 - 0.1; });
  g.userData.crawler = true; return g;
}

const BUILDERS = { fish: makeFish, puffer: makePuffer, ray: (s) => makeRay(s), prism: (s) => makeRay(s, true), jelly: makeJelly, angler: makeAngler, crab: makeCrab, isopod: makeIsopod, shrimp: makeShrimp, pod: makePod, fan: makeFan, worms: makeWorms, bloom: makeBloom, halo: makeHalo, siphon: makeSiphon, star: makeStar };

// ---------- creatures ----------
const tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3();

class Creature {
  constructor(sp, group, r) {
    this.sp = sp; this.group = group; this.r = r;
    this.pos = new THREE.Vector3(); this.vel = new THREE.Vector3(); this.home = new THREE.Vector3(); this.target = new THREE.Vector3();
    this.alive = true; this.respawn = 0; this.phase = r() * 100; this.k = 0; this.blinkCD = 0; this.scared = 0;
    this.radius = sp.size * 0.6 + 0.4;
    this.mode = group.userData.static ? 'static' : group.userData.crawler ? 'crawl' : 'swim';
    this.tool = sp.tool || 'claw';
    this.school = null; this.offset = new THREE.Vector3();
  }
  place(p) {
    this.home.set(p.x, p.y, p.z); this.pos.copy(this.home);
    if (this.mode === 'swim') this.pos.y = Math.min(-3, p.y + 2 + this.r() * (this.sp.maxH || 10));
    this.home.y = this.pos.y; this.newTarget(); this.group.position.copy(this.pos);
  }
  newTarget() {
    const R = this.mode === 'crawl' ? 10 : 22;
    this.target.set(this.home.x + (this.r() - 0.5) * R * 2, this.home.y + (this.r() - 0.5) * 8, this.home.z + (this.r() - 0.5) * R * 2);
    const h = heightAt(this.target.x, this.target.z);
    if (this.mode === 'swim') this.target.y = clamp(this.target.y, h + 2, Math.min(-3, h + (this.sp.maxH || 10) + 3));
  }
}

export class Ecosystem {
  constructor(scene, fx) {
    this.scene = scene; this.fx = fx; this.list = []; this.schools = [];
    const r = rng(9001);
    for (const sp of SPECIES) {
      const [t0, t1] = ZT[sp.zone];
      let school = null; let left = 0;
      for (let i = 0; i < sp.count; i++) {
        const g = BUILDERS[sp.arch](sp);
        g.traverse(o => { if (o.isMesh) o.frustumCulled = true; });
        const c = new Creature(sp, g, r);
        let p;
        if (sp.id === 'ventshrimp' || sp.id === 'tubeworm') {
          const v = vents[Math.floor(r() * Math.min(vents.length, 14))] || vents[0];
          const a = r() * 6.28, d = 4 + r() * 6; p = { x: v.x + Math.cos(a) * d, z: v.z + Math.sin(a) * d }; p.y = heightAt(p.x, p.z);
        } else p = scatterPoint(r, t0, t1, 0.85);
        if (sp.school > 1) {
          if (left <= 0) { school = { center: new THREE.Vector3(), target: new THREE.Vector3(), home: new THREE.Vector3(), vel: new THREE.Vector3(), sp, r }; this.schools.push(school); left = sp.school; c.place(p); school.center.copy(c.pos); school.home.copy(c.pos); school.target.copy(c.pos); }
          else { c.place({ x: school.home.x, y: school.home.y - 2, z: school.home.z }); }
          c.school = school; c.offset.set((r() - 0.5) * 6, (r() - 0.5) * 3, (r() - 0.5) * 6); left--;
          c.pos.copy(school.center).add(c.offset);
        } else c.place(p);
        if (c.mode === 'static' || c.mode === 'crawl') { c.pos.y = heightAt(c.pos.x, c.pos.z); c.group.rotation.y = r() * 6.28; }
        c.group.position.copy(c.pos);
        scene.add(g); this.list.push(c);
      }
    }
  }
  respawnCreature(c) {
    const [t0, t1] = ZT[c.sp.zone];
    let p = scatterPoint(c.r, t0, t1, 0.85);
    if (c.sp.id === 'ventshrimp' || c.sp.id === 'tubeworm') { const v = vents[Math.floor(c.r() * Math.min(vents.length, 14))]; p = { x: v.x + 5, z: v.z + 3 }; p.y = heightAt(p.x, p.z); }
    if (c.school) { c.pos.copy(c.school.center).add(c.offset); }
    else c.place(p);
    if (c.mode !== 'swim') c.pos.y = heightAt(c.pos.x, c.pos.z);
    c.alive = true; c.group.visible = true; c.group.scale.setScalar(1);
    this.scene.add(c.group);
  }
  update(dt, t, sub, cam, scareSources) {
    // schools wander as one
    for (const s of this.schools) {
      if (s.center.distanceToSquared(cam.position) > 190 * 190) continue;
      if (s.center.distanceTo(s.target) < 4) { s.target.set(s.home.x + (s.r() - 0.5) * 50, s.home.y + (s.r() - 0.5) * 8, s.home.z + (s.r() - 0.5) * 50); const h = heightAt(s.target.x, s.target.z); s.target.y = clamp(s.target.y, h + 3, Math.min(-3, h + (s.sp.maxH || 12))); }
      tmp.subVectors(s.target, s.center).normalize().multiplyScalar(s.sp.speed * 0.55);
      s.vel.lerp(tmp, 1 - Math.exp(-1.0 * dt)); s.center.addScaledVector(s.vel, dt);
    }
    const subSpeed = sub.vel.length();
    for (const c of this.list) {
      if (!c.alive) { if (c.respawn > 0) { c.respawn -= dt; if (c.respawn <= 0) this.respawnCreature(c); } continue; }
      if (c.held) continue;
      const d2cam = c.pos.distanceToSquared(cam.position);
      const vr = c.sp.size > 2 ? 175 : 130;
      const vis = d2cam < vr * vr;
      c.group.visible = vis;
      if (!vis) continue;
      const sp = c.sp;
      const dSub = c.pos.distanceTo(sub.pos);
      // threat assessment
      let threat = 0;
      if (dSub < (sp.flee || 6)) threat = clamp((subSpeed - 2.5) / 6, 0, 1) + (sub.claw.state !== 'idle' ? 0.6 : 0) + (dSub < (sp.flee || 6) * 0.45 ? 0.5 : 0);
      for (const s of scareSources) if (c.pos.distanceTo(s.p) < s.r) threat = 2;
      c.scared = Math.max(c.scared - dt, threat > 0.4 ? 2.5 : 0);
      c.k = damp(c.k, c.scared > 0 ? 1 : 0, 4, dt);
      if (c.mode === 'static') { c.group.userData.anim(t + c.phase, sp, 0); continue; }
      if (sp.blink && c.scared > 0 && dSub < 7 && c.blinkCD <= 0) {
        // halo drifters blink away
        this.fx?.sparkle(c.pos, new THREE.Color(0.3, 2, 2));
        tmp.subVectors(c.pos, sub.pos).setY(0).normalize().multiplyScalar(14 + c.r() * 8);
        c.pos.add(tmp); const h = heightAt(c.pos.x, c.pos.z); c.pos.y = clamp(c.pos.y + (c.r() - 0.3) * 6, h + 3, -4);
        c.blinkCD = 3.5; this.fx?.sparkle(c.pos, new THREE.Color(0.3, 2, 2)); this.onBlink?.(c);
      }
      c.blinkCD -= dt;
      // desired velocity
      let speed = sp.speed || 2;
      if (c.scared > 0) {
        tmp.subVectors(c.pos, sub.pos); if (c.mode === 'crawl') tmp.y = 0; tmp.normalize();
        tmp2.copy(tmp).multiplyScalar(speed * 2.1);
      } else {
        const tgt = c.school ? tmp.copy(c.school.center).add(c.offset) : c.target;
        if (!c.school && c.pos.distanceTo(c.target) < 2.5) c.newTarget();
        tmp2.subVectors(tgt, c.pos); const dl = tmp2.length(); if (dl > 0.01) tmp2.multiplyScalar(Math.min(1, dl / 4) * speed / dl * (c.school ? 1.6 : 0.6));
      }
      if (c.mode === 'crawl') tmp2.y = 0;
      c.vel.lerp(tmp2, 1 - Math.exp(-(c.scared > 0 ? 4 : 1.6) * dt));
      c.pos.addScaledVector(c.vel, dt);
      const h = heightAt(c.pos.x, c.pos.z);
      if (c.mode === 'crawl') c.pos.y = h;
      else { c.pos.y = clamp(c.pos.y, h + 1.2, -2.5); }
      if (c.pos.distanceTo(c.home) > 70 && !c.school) { c.home.copy(c.pos); }
      c.group.position.copy(c.pos);
      // facing
      const sp2 = c.vel.length();
      if (sp2 > 0.15) {
        if (c.group.userData.upright) { c.group.rotation.y = damp(c.group.rotation.y, Math.atan2(c.vel.x, c.vel.z), 2, dt); }
        else if (c.mode === 'crawl') { const a = Math.atan2(c.vel.x, c.vel.z); let d = a - c.group.rotation.y; d = Math.atan2(Math.sin(d), Math.cos(d)); c.group.rotation.y += d * (1 - Math.exp(-5 * dt)); }
        else { tmp.copy(c.pos).add(c.vel); const q0 = c.group.quaternion.clone(); c.group.lookAt(tmp); c.group.quaternion.slerpQuaternions(q0, c.group.quaternion, 1 - Math.exp(-6 * dt)); }
      }
      if (c.group.userData.upright) { c.pos.y += Math.sin(t * 0.8 + c.phase) * 0.15 * dt * 10 * 0.1; }
      c.group.userData.anim(t + c.phase, sp, c.k);
    }
  }
  // best target in front of the sub for the reticle
  findTarget(sub, range) {
    let best = null, bestS = 0;
    for (const c of this.list) {
      if (!c.alive || c.held || !c.group.visible) continue;
      tmp.subVectors(c.pos, sub.pos); const d = tmp.length(); if (d > range || d < 0.5) continue;
      const dot = tmp.dot(sub.forward) / d; if (dot < 0.9) continue;
      const s = dot * 2 - d / range;
      if (s > bestS) { bestS = s; best = c; }
    }
    return best;
  }
  near(p, r, filter) { return this.list.filter(c => c.alive && !c.held && c.pos.distanceTo(p) < r + c.radius && (!filter || filter(c))); }
}
