// The ocean: terrain, decor, stations, lighting environment and particles.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp, lerp, ss, noise2, fbm2, R, rr, pick, TAU } from './util.js';
import { bake } from './bake.js';

// ---------------------------------------------------------------- layout
export const ZONES = [
  { n: 1, name: 'Sunlit Reef', z0: -120, z1: 128, rated: 90 },
  { n: 2, name: 'Kelp Twilight', z0: 188, z1: 390, rated: 210 },
  { n: 3, name: 'Midnight Caverns', z0: 458, z1: 645, rated: 360 },
  { n: 4, name: 'Hadal Rift', z0: 742, z1: 950, rated: 560 },
];
export const zoneAtDepth = (d) => (d < 90 ? 1 : d < 210 ? 2 : d < 360 ? 3 : 4);
export const zoneAtZ = (z) => (z < 160 ? 1 : z < 420 ? 2 : z < 700 ? 3 : 4);

export const meander = (z) => 38 * Math.sin(z * 0.0065 + 0.5) + 18 * Math.sin(z * 0.017 + 1.3);
export const halfW = (z) =>
  98 + 28 * Math.sin(z * 0.009 + 1) - 30 * ss(420, 470, z) * (1 - ss(610, 670, z)) + 15 * ss(700, 780, z);
export function baseDepth(z) {
  return (
    -34 + 26 * ss(-70, -160, z) -
    88 * ss(118, 178, z) - 42 * ss(178, 390, z) -
    92 * ss(398, 450, z) - 58 * ss(450, 648, z) -
    168 * ss(655, 735, z) - 30 * ss(735, 960, z)
  );
}
export const BOSS = { z: 905 };
BOSS.x = meander(BOSS.z);
BOSS.floor = baseDepth(BOSS.z) - 6;

export function crackAt(x, z) {
  const cn = noise2(x * 0.0085 + 11.3, z * 0.0085 - 7.1);
  return ss(0.87, 0.975, 1 - Math.abs(cn));
}
export function H(x, z) {
  const b = baseDepth(z);
  const m = meander(z);
  const dx = Math.abs(x - m);
  const hw = halfW(z);
  const deep = ss(-60, -300, b);
  let h = b;
  h += fbm2(x * 0.018, z * 0.018, 4) * (5 + 9 * deep);
  h += noise2(x * 0.09 + 3, z * 0.09) * (0.9 + deep);
  const wallT = ss(hw - 30, hw + 40, dx);
  const c = crackAt(x, z);
  h -= c * c * (13 + 24 * deep) * (1 - wallT) * ss(-120, -60, z);
  const top = Math.min(-4, b + 230 + 25 * noise2(z * 0.02, x * 0.02));
  const wallH = top + fbm2(x * 0.03 + 50, z * 0.03, 3) * 14;
  h = lerp(h, Math.max(h, wallH), wallT);
  // shallow lagoon behind the start, end wall at the bottom of the rift
  h = lerp(h, Math.max(h, -5 + fbm2(x * 0.04, z * 0.04, 2) * 3), ss(-115, -170, z));
  h = lerp(h, Math.max(h, b + 170), ss(945, 995, z));
  // the bowl around the source of the song
  const bd = Math.hypot(x - BOSS.x, z - BOSS.z);
  if (bd < 80) h = lerp(h, BOSS.floor + bd * 0.06 + noise2(x * 0.1, z * 0.1) * 1.5, ss(78, 42, bd));
  return Math.min(h, -3);
}
const _n = new THREE.Vector3();
export function normalAt(x, z, out = _n) {
  const e = 0.8;
  const hx = H(x + e, z) - H(x - e, z);
  const hz = H(x, z + e) - H(x, z - e);
  return out.set(-hx, 2 * e, -hz).normalize();
}
export function randomSpot(zi, margin = 35) {
  const Z = ZONES[zi - 1];
  for (let k = 0; k < 40; k++) {
    const z = rr(Z.z0, Z.z1);
    const x = meander(z) + rr(-1, 1) * (halfW(z) - margin);
    if (Math.hypot(x - BOSS.x, z - BOSS.z) < 70) continue;
    return { x, z, floor: H(x, z) };
  }
  const z = (Z.z0 + Z.z1) / 2, x = meander(z);
  return { x, z, floor: H(x, z) };
}

// ---------------------------------------------------------------- shaders
export const U = { time: { value: 0 }, lamp: { value: 0 } };
const CAUSTIC = `
float causticF(vec2 p, float t){
  vec2 i = p; float c = 1.0; float inten = 0.005;
  for (int n = 0; n < 4; n++) {
    float tt = t * (1.0 - (3.5 / float(n+1)));
    i = p + vec2(cos(tt - i.x) + sin(tt + i.y), sin(tt - i.y) + cos(tt + i.x));
    c += 1.0/length(vec2(p.x / (sin(i.x+tt)/inten), p.y / (cos(i.y+tt)/inten)));
  }
  c /= 4.0; c = 1.17 - pow(c, 1.4);
  return pow(abs(c), 8.0);
}`;
export function enhance(mat, o = {}) {
  const key = JSON.stringify(o);
  mat.customProgramCacheKey = () => 'enh' + key;
  mat.onBeforeCompile = (s) => {
    s.uniforms.uTime = U.time;
    let vHead = '#include <common>\nvarying vec3 vCW;\nuniform float uTime;\n';
    if (o.glow) vHead += 'attribute float aGlow;\nvarying float vGlow;\n';
    s.vertexShader = s.vertexShader.replace('#include <common>', vHead);
    if (o.sway) {
      s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
        float ph = instanceMatrix[3].x*0.21 + instanceMatrix[3].z*0.17;
      #else
        float ph = 0.0;
      #endif
      float hh = max(position.y, 0.0);
      transformed.x += sin(uTime*1.05 + ph + hh*0.12) * hh*hh*${o.sway.toFixed(5)};
      transformed.z += cos(uTime*0.83 + ph*1.3 + hh*0.1) * hh*hh*${(o.sway * 0.7).toFixed(5)};`);
    }
    s.vertexShader = s.vertexShader.replace('#include <project_vertex>', `
      vec4 cwp = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
        cwp = instanceMatrix * cwp;
      #endif
      vCW = (modelMatrix * cwp).xyz;
      ${o.glow ? 'vGlow = aGlow;' : ''}
      #include <project_vertex>`);
    let fHead = '#include <common>\nvarying vec3 vCW;\nuniform float uTime;\n' + CAUSTIC;
    if (o.glow) fHead += '\nvarying float vGlow;\n';
    s.fragmentShader = s.fragmentShader.replace('#include <common>', fHead);
    let add = '';
    if (o.caustic !== false) add += `
      { float ck = clamp(1.0 + vCW.y/115.0, 0.0, 1.0); ck *= ck;
        if (ck > 0.001) {
          vec3 upV = normalize((viewMatrix * vec4(0.0,1.0,0.0,0.0)).xyz);
          float up = clamp(dot(normal, upV)*0.8+0.2, 0.0, 1.0);
          float c = causticF(mod(vCW.xz*0.055, 6.28318) - 250.0, uTime*0.45);
          totalEmissiveRadiance += diffuseColor.rgb * c * ck * up * 1.6;
        } }`;
    if (o.glow) add += `
      totalEmissiveRadiance += vec3(0.15,0.85,1.0) * vGlow * (0.55 + 0.45*sin(uTime*1.3 + vCW.x*0.07 + vCW.z*0.05)) * 1.6;`;
    if (o.instEmissive) add += `
      #if defined(USE_COLOR) || defined(USE_INSTANCING_COLOR)
        totalEmissiveRadiance *= vColor.rgb;
      #endif`;
    s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + add);
  };
  return mat;
}

// ---------------------------------------------------------------- particles
export class Particles {
  constructor(scene, max = 5000) {
    this.max = max; this.i = 0;
    const g = new THREE.BufferGeometry();
    this.p = new Float32Array(max * 3); this.c = new Float32Array(max * 3);
    this.s = new Float32Array(max); this.a = new Float32Array(max); this.k = new Float32Array(max);
    this.v = new Float32Array(max * 3); this.life = new Float32Array(max); this.ml = new Float32Array(max);
    this.grow = new Float32Array(max); this.buoy = new Float32Array(max); this.drag = new Float32Array(max); this.a0 = new Float32Array(max);
    g.setAttribute('position', new THREE.BufferAttribute(this.p, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(this.c, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('size', new THREE.BufferAttribute(this.s, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('alpha', new THREE.BufferAttribute(this.a, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('kind', new THREE.BufferAttribute(this.k, 1).setUsage(THREE.DynamicDrawUsage));
    this.uniforms = { uScale: { value: 400 }, uFog: { value: 0.01 } };
    const m = new THREE.ShaderMaterial({
      uniforms: this.uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `attribute float size; attribute float alpha; attribute float kind; attribute vec3 color;
        varying vec3 vC; varying float vA; varying float vK; uniform float uScale; uniform float uFog;
        void main(){ vec4 mv = modelViewMatrix*vec4(position,1.0); gl_Position = projectionMatrix*mv;
          gl_PointSize = size*uScale/max(-mv.z,0.1); vC=color; vK=kind;
          float f = exp(-uFog*uFog*mv.z*mv.z); vA = alpha*f; }`,
      fragmentShader: `varying vec3 vC; varying float vA; varying float vK;
        void main(){ vec2 p = gl_PointCoord*2.0-1.0; float d = length(p); if(d>1.0) discard;
          float a;
          if (vK < 0.5) a = (1.0-d)*(1.0-d);
          else a = smoothstep(1.0,0.82,d)*smoothstep(0.5,0.85,d)*0.9 + 0.08 + smoothstep(0.35,0.0,length(p-vec2(-0.35,0.35)))*0.7;
          gl_FragColor = vec4(vC, a*vA); }`,
    });
    this.points = new THREE.Points(g, m);
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
    scene.add(this.points);
  }
  emit(x, y, z, vx, vy, vz, life, size, r, g, b, kind = 0, grow = 0, buoy = 0, drag = 1.5, alpha = 1) {
    const i = this.i; this.i = (this.i + 1) % this.max;
    this.p[i * 3] = x; this.p[i * 3 + 1] = y; this.p[i * 3 + 2] = z;
    this.v[i * 3] = vx; this.v[i * 3 + 1] = vy; this.v[i * 3 + 2] = vz;
    this.c[i * 3] = r; this.c[i * 3 + 1] = g; this.c[i * 3 + 2] = b;
    this.life[i] = life; this.ml[i] = life; this.s[i] = size; this.k[i] = kind;
    this.grow[i] = grow; this.buoy[i] = buoy; this.drag[i] = drag; this.a0[i] = alpha;
  }
  update(dt) {
    const { p, v, life, ml, a, s } = this;
    for (let i = 0; i < this.max; i++) {
      if (life[i] <= 0) { if (a[i] !== 0) { a[i] = 0; s[i] = 0; } continue; }
      life[i] -= dt;
      const f = Math.exp(-this.drag[i] * dt);
      v[i * 3] *= f; v[i * 3 + 1] = v[i * 3 + 1] * f + this.buoy[i] * dt; v[i * 3 + 2] *= f;
      p[i * 3] += v[i * 3] * dt; p[i * 3 + 1] += v[i * 3 + 1] * dt; p[i * 3 + 2] += v[i * 3 + 2] * dt;
      if (p[i * 3 + 1] > -0.5) life[i] = 0;
      s[i] = Math.max(0, s[i] + this.grow[i] * dt);
      const t = life[i] / ml[i];
      a[i] = Math.max(0, Math.min(1, t * 3) * Math.min(1, (1 - t) * 8 + 0.2)) * this.a0[i];
    }
    const at = this.points.geometry.attributes;
    at.position.needsUpdate = at.alpha.needsUpdate = at.size.needsUpdate = at.color.needsUpdate = at.kind.needsUpdate = true;
  }
}

// ---------------------------------------------------------------- colliders
const BUCKET = 30;
const buckets = new Map();
export const colliders = [];
export function addCollider(x, y, z, r) {
  const c = { x, y, z, r };
  colliders.push(c);
  const b0 = Math.floor((z - r) / BUCKET), b1 = Math.floor((z + r) / BUCKET);
  for (let b = b0; b <= b1; b++) {
    if (!buckets.has(b)) buckets.set(b, []);
    buckets.get(b).push(c);
  }
  return c;
}
export function nearColliders(z) {
  return buckets.get(Math.floor(z / BUCKET)) || [];
}
// push a sphere out of terrain and rocks; returns contact normal or null
const _cn = new THREE.Vector3();
export function collide(pos, r, vel, bounce = 0.2) {
  let hit = null;
  const h = H(pos.x, pos.z);
  if (pos.y < h + r) {
    const n = normalAt(pos.x, pos.z);
    const pen = (h + r - pos.y) * n.y;
    pos.addScaledVector(n, pen);
    if (pos.y < h + r * 0.5) pos.y = h + r * 0.5;
    if (vel) { const vn = vel.dot(n); if (vn < 0) vel.addScaledVector(n, -vn * (1 + bounce)); }
    hit = _cn.copy(n);
  }
  for (const c of nearColliders(pos.z)) {
    const dx = pos.x - c.x, dy = pos.y - c.y, dz = pos.z - c.z;
    const d2 = dx * dx + dy * dy + dz * dz, rr2 = (c.r + r) * (c.r + r);
    if (d2 < rr2 && d2 > 1e-6) {
      const d = Math.sqrt(d2), pen = c.r + r - d;
      _cn.set(dx / d, dy / d, dz / d);
      pos.addScaledVector(_cn, pen);
      if (vel) { const vn = vel.dot(_cn); if (vn < 0) vel.addScaledVector(_cn, -vn * (1 + bounce)); }
      hit = _cn;
    }
  }
  if (pos.y > -1.2) { pos.y = -1.2; if (vel && vel.y > 0) vel.y = 0; }
  return hit;
}
export function solidAt(x, y, z, pad = 0) {
  if (y < H(x, z) + pad) return true;
  for (const c of nearColliders(z)) {
    const dx = x - c.x, dy = y - c.y, dz = z - c.z;
    if (dx * dx + dy * dy + dz * dz < (c.r + pad) * (c.r + pad)) return true;
  }
  return false;
}

// ---------------------------------------------------------------- environment by depth
const ENV = [
  [0, [0.07, 0.42, 0.52], 0.0105, 2.6, 1.15],
  [45, [0.035, 0.27, 0.40], 0.0115, 1.6, 0.8],
  [110, [0.012, 0.10, 0.20], 0.0135, 0.55, 0.35],
  [210, [0.008, 0.04, 0.09], 0.0145, 0.12, 0.22],
  [330, [0.006, 0.022, 0.05], 0.0150, 0.03, 0.18],
  [440, [0.018, 0.008, 0.045], 0.0140, 0.0, 0.16],
  [560, [0.024, 0.008, 0.055], 0.0130, 0.0, 0.16],
];
export function envAt(d) {
  let i = 0;
  while (i < ENV.length - 2 && d > ENV[i + 1][0]) i++;
  const A = ENV[i], B = ENV[i + 1];
  const t = clamp((d - A[0]) / (B[0] - A[0]), 0, 1);
  return {
    fog: [lerp(A[1][0], B[1][0], t), lerp(A[1][1], B[1][1], t), lerp(A[1][2], B[1][2], t)],
    density: lerp(A[2], B[2], t), sun: lerp(A[3], B[3], t), hemi: lerp(A[4], B[4], t),
  };
}

// ---------------------------------------------------------------- geometry helpers
function rockGeo(seed, detail = 2) {
  const g = new THREE.IcosahedronGeometry(1, detail);
  const p = g.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const n = 1 + 0.28 * noise2(v.x * 1.7 + seed, v.y * 1.7 + v.z * 1.3) + 0.12 * noise2(v.z * 4 + seed, v.x * 4);
    v.multiplyScalar(n);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}
function branchCoral() {
  const parts = [];
  const up = new THREE.Vector3(0, 1, 0);
  function br(start, dir, len, rad, depth) {
    const g = new THREE.CylinderGeometry(rad * 0.7, rad, len, 6);
    g.translate(0, len / 2, 0);
    const q = new THREE.Quaternion().setFromUnitVectors(up, dir);
    g.applyQuaternion(q); g.translate(start.x, start.y, start.z);
    parts.push(g);
    const end = start.clone().addScaledVector(dir, len);
    if (depth <= 0) {
      const t = new THREE.SphereGeometry(rad * 1.1, 5, 4); t.translate(end.x, end.y, end.z); parts.push(t);
      return;
    }
    const k = depth === 3 ? 3 : 2;
    for (let i = 0; i < k; i++) {
      const a = (i / k) * TAU + R() * 1.2;
      const nd = dir.clone().add(new THREE.Vector3(Math.cos(a) * 0.65, 0.35, Math.sin(a) * 0.65)).normalize();
      br(end, nd, len * rr(0.6, 0.8), rad * 0.72, depth - 1);
    }
  }
  br(new THREE.Vector3(), up.clone(), 1.1, 0.22, 3);
  return mergeGeometries(parts);
}
function brainCoral() {
  const g = new THREE.SphereGeometry(1, 22, 14);
  const p = g.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const r = 1 + 0.07 * Math.sin(v.x * 11 + Math.sin(v.z * 9) * 2.5) * Math.cos(v.z * 10 + v.y * 4);
    v.multiplyScalar(r); v.y = v.y * 0.62 + 0.25;
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}
function tableCoral() {
  const a = new THREE.CylinderGeometry(2.2, 1.5, 0.35, 14); a.translate(0, 1.9, 0);
  const b = new THREE.CylinderGeometry(0.22, 0.38, 1.9, 7); b.translate(0, 0.95, 0);
  return mergeGeometries([a, b]);
}
function tubeSponge() {
  const parts = [];
  for (let i = 0; i < 5; i++) {
    const h = rr(1.2, 3.2), r = rr(0.22, 0.4);
    const g = new THREE.CylinderGeometry(r, r * 0.75, h, 10, 1, true);
    g.translate(Math.cos(i * 1.3) * 0.45 * (i > 0), h / 2, Math.sin(i * 1.3) * 0.45 * (i > 0));
    parts.push(g);
  }
  return mergeGeometries(parts);
}
function seaFan() {
  const parts = [];
  for (let i = 0; i < 13; i++) {
    const a = -1.0 + (i / 12) * 2.0;
    const len = 2.6 - Math.abs(a) * 0.6;
    const g = new THREE.CylinderGeometry(0.03, 0.06, len, 4);
    g.translate(0, len / 2, 0); g.rotateZ(a * 0.8);
    parts.push(g);
  }
  for (let j = 1; j < 5; j++) {
    const t = new THREE.TorusGeometry(j * 0.48, 0.025, 3, 20, Math.PI * 0.75);
    t.rotateZ(Math.PI * 0.125); parts.push(t);
  }
  return mergeGeometries(parts);
}
function grassClump() {
  const parts = [];
  for (let i = 0; i < 7; i++) {
    const g = new THREE.PlaneGeometry(0.22, 2.6, 1, 5);
    const p = g.attributes.position;
    for (let k = 0; k < p.count; k++) { const y = p.getY(k) + 1.3; p.setX(k, p.getX(k) * (1 - y / 2.8)); p.setY(k, y); }
    g.rotateY(rr(0, TAU)); g.translate(rr(-0.4, 0.4), 0, rr(-0.4, 0.4));
    g.scale(1, rr(0.6, 1.3), 1);
    parts.push(g);
  }
  return mergeGeometries(parts);
}
function kelpGeo() {
  const parts = [];
  const s = new THREE.CylinderGeometry(0.1, 0.2, 30, 5, 14); s.translate(0, 15, 0); parts.push(s);
  for (let y = 2.5; y < 30; y += 2.2) {
    const l = new THREE.PlaneGeometry(1.2, 3.4, 1, 3);
    const p = l.attributes.position;
    for (let k = 0; k < p.count; k++) { const yy = p.getY(k); p.setZ(k, Math.sin((yy + 1.7) * 0.9) * 0.25); }
    l.translate(0.7, 1.4, 0); l.rotateZ(-0.5); l.rotateY(y * 2.4); l.translate(0, y, 0);
    parts.push(l);
  }
  const b = new THREE.SphereGeometry(0.45, 8, 6); b.translate(0, 30.2, 0); parts.push(b);
  const g = mergeGeometries(parts.map((x) => x.toNonIndexed ? x.toNonIndexed() : x));
  return g;
}
function mushroom() {
  const c = new THREE.SphereGeometry(0.6, 12, 6, 0, TAU, 0, Math.PI / 2); c.scale(1, 0.55, 1); c.translate(0, 0.9, 0);
  const s = new THREE.CylinderGeometry(0.09, 0.14, 0.95, 6); s.translate(0, 0.47, 0);
  return mergeGeometries([c.toNonIndexed(), s.toNonIndexed()]);
}
function spireGeo() {
  const g = new THREE.ConeGeometry(1, 1, 7, 18);
  g.translate(0, 0.5, 0);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i), x = p.getX(i), z = p.getZ(i), a = y * 5;
    p.setXYZ(i, x * Math.cos(a) - z * Math.sin(a) + Math.sin(y * 6) * 0.08, y, x * Math.sin(a) + z * Math.cos(a));
  }
  g.computeVertexNormals();
  return g;
}

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _p = new THREE.Vector3(), _e = new THREE.Euler();
const UPV = new THREE.Vector3(0, 1, 0);
// Instanced decor is split into z-chunks so frustum and distance culling can skip far reefs.
const CHUNK = 110;
const chunkList = [];
function inst(geo, mat, cap) {
  const g = new THREE.Group();
  g.userData = { geo, mat, cap, chunks: new Map(), n: 0 };
  return g;
}
function addInst(m, x, y, z, sx, sy, sz, rx, ry, rz, color, alignN) {
  const u = m.userData, key = Math.floor(z / CHUNK);
  let im = u.chunks.get(key);
  if (!im) {
    im = new THREE.InstancedMesh(u.geo, u.mat, u.cap);
    im.count = 0; im.userData.zc = (key + 0.5) * CHUNK;
    u.chunks.set(key, im); m.add(im); chunkList.push(im);
  }
  if (im.count >= u.cap) return -1;
  _e.set(rx, ry, rz); _q.setFromEuler(_e);
  if (alignN) { const qn = new THREE.Quaternion().setFromUnitVectors(UPV, alignN); _q.premultiply(qn); }
  _m.compose(_p.set(x, y, z), _q, _s.set(sx, sy, sz));
  const i = im.count++;
  im.setMatrixAt(i, _m);
  if (color) im.setColorAt(i, color);
  u.n++;
  return i;
}
function finish(m) {
  for (const im of m.userData.chunks.values()) {
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
    im.computeBoundingSphere();
  }
  return m;
}
const col = (hex, k = 1) => new THREE.Color(hex).multiplyScalar(k);

// ---------------------------------------------------------------- world build
export function buildWorld(scene) {
  const W = { stations: [], vents: [], update: null, lights: [] };

  // ---- terrain
  const X0 = -300, X1 = 300, Z0 = -175, Z1 = 995;
  const sx = 200, sz = 390;
  const tg = new THREE.PlaneGeometry(X1 - X0, Z1 - Z0, sx, sz);
  tg.rotateX(-Math.PI / 2);
  tg.translate((X0 + X1) / 2, 0, (Z0 + Z1) / 2);
  const pos = tg.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const glow = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) pos.setY(i, H(pos.getX(i), pos.getZ(i)));
  tg.computeVertexNormals();
  const nrm = tg.attributes.normal;
  const c = new THREE.Color(), cr = new THREE.Color(), tmp = new THREE.Color();
  const floorCols = [[-34, '#c8b487'], [-125, '#55603f'], [-260, '#2f343d'], [-480, '#2a1f38']];
  const rockCols = [[-34, '#776b5c'], [-125, '#3c3d36'], [-260, '#23252c'], [-480, '#1b1424']];
  const pickCol = (arr, b, out) => {
    let i = 0; while (i < arr.length - 2 && b < arr[i + 1][0]) i++;
    const t = clamp((b - arr[i][0]) / (arr[i + 1][0] - arr[i][0]), 0, 1);
    return out.set(arr[i][1]).lerp(tmp.set(arr[i + 1][1]), t);
  };
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i), y = pos.getY(i);
    const b = baseDepth(z);
    const slope = 1 - nrm.getY(i);
    pickCol(floorCols, b, c); pickCol(rockCols, b, cr);
    c.lerp(cr, ss(0.18, 0.5, slope));
    const crack = crackAt(x, z);
    const below = clamp((b - y) / 25, 0, 1);
    c.multiplyScalar(0.82 + 0.3 * noise2(x * 0.05, z * 0.05) - below * 0.35);
    if (b > -60) c.lerp(tmp.set('#e8dcb0'), 0.25 * ss(0.3, 0.8, noise2(x * 0.03 + 9, z * 0.03)) * (1 - slope));
    colors[i * 3] = c.r; colors[i * 3 + 1] = c.g; colors[i * 3 + 2] = c.b;
    glow[i] = ss(-420, -470, b) * (crack * 0.9 * below * 1.2 + 0.35 * ss(0.55, 0.9, noise2(x * 0.07, z * 0.07))) ;
  }
  tg.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  tg.setAttribute('aGlow', new THREE.BufferAttribute(glow, 1));
  const terrainMat = enhance(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 }), { glow: true });
  const terrain = new THREE.Mesh(tg, terrainMat);
  terrain.receiveShadow = false;
  scene.add(terrain);
  W.terrain = terrain;

  // ---- shared materials
  const coralMat = enhance(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.75 }));
  const coralMatDS = enhance(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.75, side: THREE.DoubleSide }));
  const rockMat = enhance(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, flatShading: true }));
  const grassMat = enhance(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, side: THREE.DoubleSide }), { sway: 0.05 });
  const kelpMat = enhance(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7, side: THREE.DoubleSide }), { sway: 0.0032 });
  const glowMat = enhance(new THREE.MeshStandardMaterial({ color: 0x111111, emissive: 0xffffff, roughness: 0.3, flatShading: true }), { instEmissive: true, caustic: false });

  // ---- rocks + formations (instanced, with colliders)
  const rockGeos = [rockGeo(1.3, 2), rockGeo(7.9, 1), rockGeo(15.2, 1)];
  const rocks = rockGeos.map((g) => inst(g, rockMat, 900));
  rocks.forEach((r) => scene.add(r));
  const rockTint = (z) => {
    const b = baseDepth(z);
    return pickCol(rockCols, b, new THREE.Color()).multiplyScalar(rr(0.8, 1.25));
  };
  function addRock(x, y, z, sx_, sy_, sz_, ry, tilt = 0.3, collide = true) {
    const m = pick(rocks);
    addInst(m, x, y, z, sx_, sy_, sz_, rr(-tilt, tilt), ry, rr(-tilt, tilt), rockTint(z));
    if (!collide) return;
    // approximate with spheres along the long horizontal axis
    const minR = Math.min(sx_, sy_, sz_) * 0.82;
    const longA = Math.max(sx_, sz_);
    const n = Math.max(1, Math.round(longA / Math.max(minR, 1)));
    const ax = sx_ >= sz_ ? [Math.cos(ry), -Math.sin(ry)] : [Math.sin(ry), Math.cos(ry)];
    for (let k = 0; k < n; k++) {
      const t = n === 1 ? 0 : (k / (n - 1)) * 2 - 1;
      addCollider(x + ax[0] * t * (longA - minR), y, z + ax[1] * t * (longA - minR), minR);
    }
  }
  // scattered boulders
  for (let i = 0; i < 1100; i++) {
    const zi = 1 + Math.floor(R() * 4);
    const s = randomSpot(zi, 10);
    const sc = Math.pow(R(), 2.2) * 6.5 + 0.7;
    const y = s.floor - sc * 0.3;
    addRock(s.x, y, s.z, sc * rr(0.8, 1.3), sc * rr(0.6, 1.0), sc * rr(0.8, 1.3), rr(0, TAU), 0.5, sc > 2.4);
  }
  // arches over cracks -> tunnels and crevices
  let arches = 0;
  for (let k = 0; k < 6000 && arches < 75; k++) {
    const zi = k % 7 === 0 ? 2 : k % 3 === 0 ? 4 : 3;
    const s = randomSpot(zi, 40);
    if (zi === 1) continue;
    if (crackAt(s.x, s.z) < 0.93) continue;
    const e = 1;
    const gx = noise2((s.x + e) * 0.0085 + 11.3, s.z * 0.0085 - 7.1) - noise2((s.x - e) * 0.0085 + 11.3, s.z * 0.0085 - 7.1);
    const gz = noise2(s.x * 0.0085 + 11.3, (s.z + e) * 0.0085 - 7.1) - noise2(s.x * 0.0085 + 11.3, (s.z - e) * 0.0085 - 7.1);
    const ry = Math.atan2(gx, gz); // slab spans across the crack
    const rimY = Math.max(H(s.x + Math.sin(ry) * 14, s.z + Math.cos(ry) * 14), H(s.x - Math.sin(ry) * 14, s.z - Math.cos(ry) * 14));
    const len = rr(14, 22);
    addRock(s.x, rimY + rr(0.5, 2.5), s.z, rr(5, 8), rr(2.5, 4), len, ry, 0.08, true);
    arches++;
  }
  // tall pillars + free-standing arches in the caverns and rift
  for (let i = 0; i < 70; i++) {
    const zi = i < 40 ? 3 : 4;
    const s = randomSpot(zi, 30);
    const top = s.floor + rr(25, 70);
    const r = rr(3.5, 7);
    for (let y = s.floor; y < top; y += r * 1.3) {
      addRock(s.x + rr(-1, 1), y, s.z + rr(-1, 1), r * rr(0.9, 1.3), r * 1.1, r * rr(0.9, 1.3), rr(0, TAU), 0.2, true);
    }
    if (R() < 0.5) {
      const ry = rr(0, TAU), L = rr(18, 30);
      const ox = Math.sin(ry) * L, oz = Math.cos(ry) * L;
      const f2 = H(s.x + ox * 2, s.z + oz * 2);
      for (let y = f2; y < top; y += r * 1.3) addRock(s.x + ox * 2, y, s.z + oz * 2, r, r * 1.1, r, rr(0, TAU), 0.2, true);
      addRock(s.x + ox, top + r * 0.3, s.z + oz, r * 1.2, r * 0.9, L * 1.15, ry, 0.05, true);
    }
  }
  // floating islands in the rift
  W.islands = [];
  for (let i = 0; i < 9; i++) {
    const s = randomSpot(4, 45);
    const y = s.floor + rr(40, 75);
    const r = rr(8, 15);
    addRock(s.x, y, s.z, r * 1.4, r * 0.8, r * 1.2, rr(0, TAU), 0.15, true);
    W.islands.push({ x: s.x, y, z: s.z, r });
  }
  rocks.forEach(finish);

  // ---- coral reef (zone 1, some in 2)
  const coralCols = ['#ff6f61', '#ff9a52', '#f7c548', '#e26bd1', '#9a7bff', '#4fd6c2', '#ff4f7e', '#f4ead6', '#7ce06b'].map((h) => new THREE.Color(h));
  const coralSets = [
    [brainCoral(), coralMat, 500, 1.2, 2.8],
    [branchCoral(), coralMat, 700, 1.4, 3.2],
    [tableCoral(), coralMat, 260, 0.8, 1.6],
    [tubeSponge(), coralMatDS, 450, 0.8, 1.7],
    [seaFan(), coralMatDS, 380, 0.9, 1.8],
  ].map(([g, m, cap, a, b]) => { const im = inst(g, m, cap); scene.add(im); return { im, a, b }; });
  let placed = 0;
  for (let k = 0; k < 40000 && placed < 2200; k++) {
    const zi = k % 6 === 0 ? 2 : 1;
    const s = randomSpot(zi, 18);
    const patch = noise2(s.x * 0.025 + 4, s.z * 0.025 + 1);
    if (patch < (zi === 1 ? -0.05 : 0.25)) continue;
    const n = normalAt(s.x, s.z).clone();
    if (n.y < 0.7) continue;
    const set = pick(coralSets);
    const sc = rr(set.a, set.b) * (zi === 2 ? 0.8 : 1);
    const cc = pick(coralCols).clone().multiplyScalar(zi === 2 ? 0.6 : rr(0.85, 1.1));
    addInst(set.im, s.x, s.floor - 0.15, s.z, sc, sc * rr(0.8, 1.25), sc, 0, rr(0, TAU), 0, cc, n);
    placed++;
  }
  coralSets.forEach((s) => finish(s.im));

  // ---- seagrass
  const grass = inst(grassClump(), grassMat, 2600);
  scene.add(grass);
  for (let k = 0; k < 12000 && grass.userData.n < 2600; k++) {
    const s = randomSpot(1, 12);
    if (noise2(s.x * 0.03 - 7, s.z * 0.03 + 2) < 0.05) continue;
    const n = normalAt(s.x, s.z).clone();
    if (n.y < 0.85) continue;
    const g = new THREE.Color().setHSL(rr(0.2, 0.3), 0.55, rr(0.28, 0.42));
    addInst(grass, s.x, s.floor - 0.1, s.z, rr(0.8, 1.4), rr(0.8, 1.5), rr(0.8, 1.4), 0, rr(0, TAU), 0, g);
  }
  finish(grass);

  // ---- kelp forest (zone 2 + reef edge)
  const kelp = inst(kelpGeo(), kelpMat, 650);
  scene.add(kelp);
  for (let k = 0; k < 9000 && kelp.userData.n < 650; k++) {
    const s = k % 8 === 0 ? randomSpot(1, 20) : randomSpot(2, 20);
    if (s.z < 70 && k % 8 === 0) continue;
    if (noise2(s.x * 0.02 + 30, s.z * 0.02) < -0.1) continue;
    const kc = new THREE.Color().setHSL(rr(0.1, 0.16), rr(0.45, 0.7), rr(0.22, 0.34));
    const sc = rr(0.55, 1.35);
    addInst(kelp, s.x, s.floor - 0.3, s.z, sc, sc, sc, 0, rr(0, TAU), 0, kc);
  }
  finish(kelp);

  // ---- caverns: stalagmites, glow fungi, vents, tubeworms, whale fall
  const spikes = inst(new THREE.ConeGeometry(1, 1, 6).translate(0, 0.5, 0), rockMat, 420);
  scene.add(spikes);
  for (let i = 0; i < 420; i++) {
    const s = randomSpot(i < 300 ? 3 : 4, 12);
    const h = rr(3, 16), r = h * rr(0.12, 0.22);
    addInst(spikes, s.x, s.floor - 0.5, s.z, r, h, r, rr(-0.15, 0.15), 0, rr(-0.15, 0.15), rockTint(s.z));
  }
  finish(spikes);
  const fungi = inst(mushroom(), glowMat, 900);
  scene.add(fungi);
  const fungiCols = [[0.2, 2.2, 1.6], [0.3, 1.3, 2.6], [1.6, 0.4, 2.4], [2.0, 1.6, 0.3]];
  for (let k = 0; k < 6000 && fungi.userData.n < 900; k++) {
    const zi = k % 4 === 0 ? 2 : 3;
    const s = randomSpot(zi, 15);
    if (noise2(s.x * 0.05 + 3, s.z * 0.05 - 9) < 0.15) continue;
    const fc = pick(zi === 2 ? fungiCols.slice(0, 2) : fungiCols);
    const sc = rr(0.6, 2.2);
    for (let j = 0; j < 4 && fungi.userData.n < 900; j++) {
      const x = s.x + rr(-3, 3), z = s.z + rr(-3, 3);
      addInst(fungi, x, H(x, z) - 0.1, z, sc * rr(0.6, 1.2), sc * rr(0.6, 1.3), sc * rr(0.6, 1.2), rr(-0.3, 0.3), rr(0, TAU), rr(-0.3, 0.3), new THREE.Color(...fc).multiplyScalar(rr(0.6, 1.1)));
    }
  }
  finish(fungi);

  // hydrothermal vents
  const ventProfile = [];
  for (let i = 0; i <= 10; i++) ventProfile.push(new THREE.Vector2(1.6 - i * 0.1 + Math.sin(i * 2.3) * 0.18, i * 0.9));
  const ventGeo = new THREE.LatheGeometry(ventProfile, 10);
  const vents = inst(ventGeo, rockMat, 24);
  const ventGlow = inst(new THREE.SphereGeometry(0.75, 10, 8), glowMat, 24);
  scene.add(vents, ventGlow);
  const tubes = inst(new THREE.CylinderGeometry(0.12, 0.16, 1, 6).translate(0, 0.5, 0), coralMat, 1200);
  const plumes = inst(new THREE.SphereGeometry(0.22, 6, 5), glowMat, 1200);
  scene.add(tubes, plumes);
  for (let i = 0; i < 18; i++) {
    const s = randomSpot(i < 13 ? 3 : 4, 30);
    const sc = rr(1.2, 2.4);
    addInst(vents, s.x, s.floor - 0.6, s.z, sc, sc, sc, 0, rr(0, TAU), 0, new THREE.Color('#3a2e2a'));
    const top = s.floor - 0.6 + 9 * sc;
    addInst(ventGlow, s.x, top, s.z, sc, sc * 0.5, sc, 0, 0, 0, new THREE.Color(2.6, 0.9, 0.2));
    addCollider(s.x, s.floor + 3 * sc, s.z, 1.5 * sc);
    W.vents.push(new THREE.Vector3(s.x, top + 0.6, s.z));
    for (let j = 0; j < 60; j++) {
      const a = rr(0, TAU), d = rr(2.5, 9);
      const x = s.x + Math.cos(a) * d, z = s.z + Math.sin(a) * d, f = H(x, z);
      const h = rr(0.8, 3.5);
      addInst(tubes, x, f - 0.2, z, 1, h, 1, rr(-0.2, 0.2), 0, rr(-0.2, 0.2), new THREE.Color('#e9e4da'));
      addInst(plumes, x, f + h - 0.1, z, 1.4, 1, 1.4, 0, 0, 0, new THREE.Color(2.2, 0.15, 0.2));
    }
  }
  [vents, ventGlow, tubes, plumes].forEach(finish);

  // whale fall skeleton landmark
  {
    const parts = [];
    const z0 = 548, x0 = meander(z0) + 34;
    const fy = H(x0, z0);
    const spine = [];
    for (let i = 0; i < 26; i++) {
      const t = i / 25;
      const p = new THREE.Vector3(x0 + Math.sin(t * 2.2) * 6, fy + 3.2 + Math.sin(t * Math.PI) * 2.5, z0 - 26 + t * 58);
      spine.push(p);
      const v = new THREE.SphereGeometry(1.1 - t * 0.6, 8, 6); v.scale(1.2, 1, 0.8); v.translate(p.x, p.y, p.z); parts.push(v);
      if (i > 3 && i < 17) {
        const rib = new THREE.TorusGeometry(6.5 - Math.abs(i - 9) * 0.35, 0.32, 6, 16, Math.PI * 0.82);
        rib.rotateZ(Math.PI * 0.09); rib.rotateY(Math.PI / 2 + 0.1); rib.rotateX(0.1);
        rib.translate(p.x, p.y - 0.3, p.z);
        parts.push(rib);
      }
    }
    const skull = new THREE.SphereGeometry(4.5, 14, 10); skull.scale(1.1, 0.7, 1.6); skull.translate(x0 - 1, fy + 3.5, z0 - 32); parts.push(skull);
    const jaw = new THREE.TorusGeometry(9, 0.5, 6, 14, Math.PI * 0.4); jaw.rotateX(Math.PI / 2); jaw.rotateZ(-0.3); jaw.translate(x0 - 6, fy + 1.2, z0 - 30); parts.push(jaw);
    const bone = new THREE.Mesh(mergeGeometries(parts.map((p) => p.toNonIndexed())), enhance(new THREE.MeshStandardMaterial({ color: '#cfc6b0', roughness: 0.9 })));
    scene.add(bone);
    addCollider(x0 - 1, fy + 3.5, z0 - 32, 5);
    spine.forEach((p, i) => i % 3 === 0 && addCollider(p.x, p.y, p.z, 1.4));
    W.whale = new THREE.Vector3(x0, fy + 6, z0);
  }

  // shipwreck landmark (zone 2)
  {
    const z0 = 300, x0 = meander(z0) - 30, fy = H(x0, z0);
    const parts = [];
    const hull = new THREE.SphereGeometry(1, 20, 12, 0, TAU, Math.PI / 2, Math.PI / 2); hull.scale(6, 6, 24); parts.push(hull);
    const deck = new THREE.BoxGeometry(11.6, 0.5, 44); deck.translate(0, -0.2, 0); parts.push(deck);
    const cabin = new THREE.BoxGeometry(6, 4, 8); cabin.translate(0, 2, -10); parts.push(cabin);
    const cabin2 = new THREE.BoxGeometry(4, 2.5, 4); cabin2.translate(0, 5.2, -11); parts.push(cabin2);
    const mast = new THREE.CylinderGeometry(0.35, 0.45, 18, 6); mast.translate(0, 9, 6); mast.rotateZ(0.12); parts.push(mast);
    const yard = new THREE.CylinderGeometry(0.2, 0.2, 10, 5); yard.rotateZ(Math.PI / 2); yard.translate(1, 14, 6); parts.push(yard);
    const funnel = new THREE.CylinderGeometry(1.1, 1.3, 5, 10); funnel.translate(0, 6, -4); parts.push(funnel);
    const g = mergeGeometries(parts.map((p) => p.toNonIndexed()));
    const wreck = new THREE.Mesh(g, enhance(new THREE.MeshStandardMaterial({ color: '#6e4a33', roughness: 0.85, metalness: 0.35 })));
    wreck.position.set(x0, fy + 2.2, z0);
    wreck.rotation.set(0.05, 0.6, 0.35);
    scene.add(wreck);
    wreck.updateMatrixWorld();
    for (let t = -20; t <= 20; t += 5) {
      const p = new THREE.Vector3(0, -1.5, t).applyMatrix4(wreck.matrixWorld);
      addCollider(p.x, p.y, p.z, 5.2);
    }
    W.wreck = new THREE.Vector3(x0, fy + 6, z0);
  }

  // ---- the rift: crystals and spires
  const crystal = inst(new THREE.OctahedronGeometry(1, 0), glowMat, 1500);
  scene.add(crystal);
  const crysCols = [[2.4, 0.4, 2.2], [0.3, 1.9, 2.6], [1.2, 0.5, 2.8], [0.4, 2.6, 1.6]];
  const crysCluster = (x, y, z, n, size, down = false, cc = null) => {
    const base = cc || pick(crysCols);
    for (let j = 0; j < n; j++) {
      const h = size * rr(0.6, 1.4), r = h * rr(0.14, 0.24);
      const k = new THREE.Color(...base).multiplyScalar(rr(0.5, 1.1));
      addInst(crystal, x + rr(-1, 1) * size * 0.5, y, z + rr(-1, 1) * size * 0.5, r, h, r,
        rr(-0.6, 0.6) + (down ? Math.PI : 0), rr(0, TAU), rr(-0.6, 0.6), k);
    }
  };
  for (let k = 0; k < 4000 && crystal.userData.n < 1250; k++) {
    const s = randomSpot(k % 9 === 0 ? 3 : 4, 15);
    if (s.z < 700) continue;
    if (noise2(s.x * 0.04 + 5, s.z * 0.04 + 5) < 0.0) continue;
    crysCluster(s.x, s.floor, s.z, Math.floor(rr(3, 8)), rr(1.2, 4.5));
  }
  W.islands.forEach((is) => { crysCluster(is.x, is.y - is.r * 0.5, is.z, 10, is.r * 0.45, true); crysCluster(is.x, is.y + is.r * 0.5, is.z, 6, is.r * 0.3); });
  const spires = inst(spireGeo(), rockMat, 90);
  scene.add(spires);
  for (let i = 0; i < 90; i++) {
    const s = randomSpot(4, 25);
    const h = rr(18, 60), r = rr(2, 5);
    addInst(spires, s.x, s.floor - 1, s.z, r, h, r, rr(-0.1, 0.1), rr(0, TAU), rr(-0.1, 0.1), new THREE.Color('#2b2036'));
    addCollider(s.x, s.floor + h * 0.15, s.z, r * 0.8);
    addCollider(s.x, s.floor + h * 0.4, s.z, r * 0.5);
    crysCluster(s.x, s.floor + h * 0.98, s.z, 3, 2.2);
  }
  finish(spires);
  finish(crystal);

  // ---- stations
  const hullMat = enhance(new THREE.MeshStandardMaterial({ color: '#d9dde0', roughness: 0.4, metalness: 0.6 }));
  const darkMat = enhance(new THREE.MeshStandardMaterial({ color: '#2c3238', roughness: 0.5, metalness: 0.7 }));
  const winMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 1.9, 1.2) });
  const ringMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.3, 2.4, 2.2) });
  const beaconMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 1.4, 0.2) });
  function station(name, z, xOff, big) {
    const x = meander(z) + xOff;
    const fl = H(x, z);
    const y = big ? Math.min(-14, fl + 22) : fl + 14;
    const g = new THREE.Group();
    g.position.set(x, y, z);
    const r = big ? 7 : 4;
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(r, r, big ? 9 : 5, 24), hullMat); g.add(hub);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(r, 24, 12, 0, TAU, 0, Math.PI / 2), hullMat); dome.position.y = big ? 4.5 : 2.5; g.add(dome);
    const bot = dome.clone(); bot.rotation.x = Math.PI; bot.position.y = -dome.position.y; g.add(bot);
    const band = new THREE.Mesh(new THREE.TorusGeometry(r + 0.05, 0.35, 8, 40), darkMat); band.rotation.x = Math.PI / 2; g.add(band);
    for (let i = 0; i < (big ? 16 : 8); i++) {
      const a = (i / (big ? 16 : 8)) * TAU;
      const w = new THREE.Mesh(new THREE.BoxGeometry(big ? 1.4 : 0.9, big ? 1 : 0.7, 0.3), winMat);
      w.position.set(Math.sin(a) * (r + 0.05), big ? 2 : 1, Math.cos(a) * (r + 0.05)); w.rotation.y = a; g.add(w);
    }
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r + (big ? 5 : 3), big ? 0.6 : 0.4, 8, 48), darkMat);
    ring.rotation.x = Math.PI / 2; ring.position.y = -1; g.add(ring);
    const lights = [];
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU;
      const l = new THREE.Mesh(new THREE.SphereGeometry(0.28, 6, 5), i % 3 === 0 ? beaconMat : ringMat);
      l.position.set(Math.sin(a) * (r + (big ? 5 : 3)), -0.4, Math.cos(a) * (r + (big ? 5 : 3))); g.add(l); lights.push(l);
    }
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * TAU + 0.5;
      const lx = Math.sin(a) * (r + 2), lz = Math.cos(a) * (r + 2);
      const fy2 = H(x + lx, z + lz);
      const len = y - fy2;
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.6, len, 8), darkMat);
      leg.position.set(lx, -len / 2, lz); g.add(leg);
    }
    // docking collar facing +z
    const collar = new THREE.Mesh(new THREE.TorusGeometry(3.2, 0.35, 10, 32), ringMat);
    collar.position.set(0, -1, r + (big ? 9 : 6.5)); g.add(collar);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.6, big ? 9 : 6.5), darkMat); arm.position.set(0, -1, r + (big ? 4.5 : 3.25)); g.add(arm);
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(big ? 0.9 : 0.7, 10, 8), beaconMat); beacon.position.y = big ? 11.5 : 5.2; g.add(beacon);
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, big ? 7 : 3, 6), darkMat); mast.position.y = big ? 8 : 3.8; g.add(mast);
    bake(g, [beacon, collar]);
    scene.add(g);
    addCollider(x, y, z, r + 1.2);
    const dock = new THREE.Vector3(x, y - 1, z + r + (big ? 9 : 6.5));
    const st = { name, group: g, dock, found: big, zone: zoneAtZ(z), lights, beacon, collar, pos: g.position };
    W.stations.push(st);
    return st;
  }
  station('Tidewell Station', -38, 0, true);
  station('Kelp Relay', 242, 20, false);
  station('Cavern Relay', 518, -25, false);
  station('Rift Relay', 790, 18, false);

  // ---- background dome, surface, light shafts, marine snow
  const domeU = { uTop: { value: new THREE.Color() }, uHor: { value: new THREE.Color() }, uSurf: { value: 1 } };
  const dome = new THREE.Mesh(new THREE.SphereGeometry(900, 32, 16), new THREE.ShaderMaterial({
    uniforms: domeU, side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader: `uniform vec3 uTop; uniform vec3 uHor; uniform float uSurf; varying vec3 vD;
      void main(){ float t = smoothstep(-0.05, 1.0, vD.y); vec3 c = mix(uHor*0.85, uHor, smoothstep(-0.6,0.0,vD.y));
        c = mix(c, uTop, pow(t, 1.6)*uSurf); gl_FragColor = vec4(c,1.0); }`,
  }));
  dome.renderOrder = -10;
  scene.add(dome);

  const surfU = { uTime: U.time, uK: { value: 1 }, uCam: { value: new THREE.Vector3() } };
  const surf = new THREE.Mesh(new THREE.PlaneGeometry(1400, 1400, 1, 1), new THREE.ShaderMaterial({
    uniforms: surfU, side: THREE.DoubleSide, transparent: true, depthWrite: false, fog: false,
    vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix*vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }',
    fragmentShader: `uniform float uTime; uniform float uK; uniform vec3 uCam; varying vec3 vW;
      void main(){ vec2 p = vW.xz*0.06; float t = uTime*0.6;
        float w = sin(p.x*1.7+t)*sin(p.y*1.3-t*0.8) + 0.5*sin(p.x*3.1-p.y*2.3+t*1.7) + 0.35*sin(p.y*4.7+p.x*0.9-t*2.1);
        float d = length(vW.xz-uCam.xz); float fade = exp(-d*0.006);
        float sun = exp(-d*0.012);
        vec3 c = mix(vec3(0.10,0.55,0.62), vec3(0.75,1.0,0.95), smoothstep(0.6,1.6,w)) ;
        c += vec3(1.0,0.95,0.8)*sun*0.8;
        gl_FragColor = vec4(c*uK, (0.35+0.55*fade)*uK); }`,
  }));
  surf.rotation.x = -Math.PI / 2;
  surf.position.y = 0;
  scene.add(surf);

  const shaftU = { uTime: U.time, uK: { value: 1 } };
  const shaftMat = new THREE.ShaderMaterial({
    uniforms: shaftU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
    vertexShader: 'varying vec2 vU; varying float vS; attribute float seed; void main(){ vU = uv; vS = seed; gl_Position = projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.0); }',
    fragmentShader: `uniform float uTime; uniform float uK; varying vec2 vU; varying float vS;
      void main(){ float edge = sin(vU.x*3.14159); edge = pow(edge, 2.0);
        float v = pow(vU.y, 1.6);
        float fl = 0.6 + 0.4*sin(uTime*0.7 + vS*20.0) * sin(uTime*0.43 + vS*7.0);
        float a = edge*v*fl*uK*0.10;
        gl_FragColor = vec4(vec3(0.75,0.95,1.0), a); }`,
  });
  const SH = 46;
  const shaftGeo = new THREE.PlaneGeometry(1, 1).translate(0, -0.5, 0);
  shaftGeo.setAttribute('seed', new THREE.InstancedBufferAttribute(new Float32Array(SH).map(() => R()), 1));
  const shafts = new THREE.InstancedMesh(shaftGeo, shaftMat, SH);
  shafts.frustumCulled = false;
  const shaftData = [];
  for (let i = 0; i < SH; i++) shaftData.push({ x: rr(-120, 120), z: rr(-120, 120), w: rr(4, 16), h: rr(60, 120) });
  scene.add(shafts);

  const SN = 3500;
  const sp = new Float32Array(SN * 3), ssz = new Float32Array(SN);
  for (let i = 0; i < SN; i++) { sp[i * 3] = rr(0, 90); sp[i * 3 + 1] = rr(0, 90); sp[i * 3 + 2] = rr(0, 90); ssz[i] = rr(0.6, 2.2); }
  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
  sg.setAttribute('sz', new THREE.BufferAttribute(ssz, 1));
  const snowU = { uCam: { value: new THREE.Vector3() }, uTime: U.time, uScale: { value: 400 }, uBright: { value: 1 }, uTint: { value: new THREE.Color(1, 1, 1) } };
  const snow = new THREE.Points(sg, new THREE.ShaderMaterial({
    uniforms: snowU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `uniform vec3 uCam; uniform float uTime; uniform float uScale; attribute float sz; varying float vA;
      void main(){ vec3 p = position + vec3(sin(uTime*0.2+position.y)*1.5, -uTime*0.6, cos(uTime*0.17+position.x)*1.5);
        p = mod(p - uCam + 45.0, 90.0) - 45.0 + uCam;
        vec4 mv = viewMatrix*vec4(p,1.0); gl_Position = projectionMatrix*mv;
        gl_PointSize = sz*uScale*0.035/max(-mv.z,0.5);
        vA = smoothstep(45.0, 8.0, -mv.z) * smoothstep(0.5, 3.0, -mv.z); }`,
    fragmentShader: `varying float vA; uniform float uBright; uniform vec3 uTint;
      void main(){ vec2 p = gl_PointCoord*2.0-1.0; float d = dot(p,p); if (d>1.0) discard; gl_FragColor = vec4(uTint, (1.0-d)*vA*0.55*uBright); }`,
  }));
  snow.frustumCulled = false;
  scene.add(snow);

  // ---- lights
  const hemi = new THREE.HemisphereLight(0x9fe8ff, 0x2a3a48, 1);
  const sun = new THREE.DirectionalLight(0xd8f4ff, 2);
  sun.position.set(30, 100, 20);
  scene.add(hemi, sun, sun.target);
  const deepAmb = new THREE.AmbientLight(0x2a1f55, 0);
  scene.add(deepAmb);

  const fogC = new THREE.Color();
  W.env = { hemi, sun, deepAmb };
  W.update = (dt, cam, t) => {
    const d = -cam.position.y;
    const e = envAt(d);
    fogC.setRGB(e.fog[0], e.fog[1], e.fog[2]);
    scene.fog.color.copy(fogC);
    scene.fog.density = e.density;
    domeU.uHor.value.copy(fogC);
    domeU.uTop.value.setRGB(0.45, 0.85, 0.9);
    domeU.uSurf.value = clamp(1 - d / 140, 0, 1);
    hemi.intensity = e.hemi;
    sun.intensity = e.sun;
    deepAmb.intensity = 0.55 * ss(330, 470, d);
    hemi.color.setRGB(lerp(0.62, 0.35, ss(150, 400, d)), lerp(0.9, 0.45, ss(150, 400, d)), 1);
    sun.position.set(cam.position.x + 30, cam.position.y + 100, cam.position.z + 20);
    sun.target.position.copy(cam.position);
    dome.position.copy(cam.position);
    surf.position.x = cam.position.x; surf.position.z = cam.position.z;
    surfU.uCam.value.copy(cam.position);
    surfU.uK.value = clamp(1 - d / 160, 0, 1);
    surf.visible = d < 170;
    shaftU.uK.value = clamp(1 - d / 110, 0, 1);
    shafts.visible = d < 120;
    if (shafts.visible) {
      for (let i = 0; i < SH; i++) {
        const s = shaftData[i];
        let dx = s.x - cam.position.x, dz = s.z - cam.position.z;
        if (dx * dx + dz * dz > 130 * 130) { s.x = cam.position.x + rr(-110, 110); s.z = cam.position.z + rr(-110, 110); dx = s.x - cam.position.x; dz = s.z - cam.position.z; }
        const yaw = Math.atan2(dx, dz);
        _e.set(0.0, yaw, 0.18); _q.setFromEuler(_e);
        _m.compose(_p.set(s.x, -0.5, s.z), _q, _s.set(s.w, s.h, 1));
        shafts.setMatrixAt(i, _m);
      }
      shafts.instanceMatrix.needsUpdate = true;
    }
    for (const im of chunkList) im.visible = Math.abs(im.userData.zc - cam.position.z) < 240;
    snowU.uCam.value.copy(cam.position);
    snowU.uBright.value = 0.7 + 0.5 * U.lamp.value;
    snowU.uTint.value.setRGB(lerp(1, 0.8, ss(300, 480, d)), lerp(1, 0.85, ss(300, 480, d)), 1);
    // station lights
    W.stations.forEach((s, i) => {
      s.beacon.scale.setScalar(0.6 + 0.7 * Math.max(0, Math.sin(t * 2.2 + i)));
      s.collar.rotation.z = t * 0.5;
    });
  };
  W.setScale = (px) => { snowU.uScale.value = px; };
  return W;
}
