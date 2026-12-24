// Terrain, flora, rocks, outposts — the physical ocean
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp, lerp, smoothstep as ss, rng, noise2, fbm, ridged, GLSL_NOISE } from './util.js';

export const U = { time: { value: 0 }, caust: { value: 1 } };

export const ZONES = [
  { name: 'Sunlit Shelf', fog: new THREE.Color(0x1f86a0), fogD: 0.0085, amb: 1.0, sand: [0.8, 0.68, 0.48], rock: [0.40, 0.37, 0.33], tint: [0.55, 0.62, 0.40] },
  { name: 'Kelp Twilight', fog: new THREE.Color(0x0b4358), fogD: 0.0115, amb: 0.55, sand: [0.48, 0.52, 0.42], rock: [0.26, 0.30, 0.28], tint: [0.32, 0.42, 0.28] },
  { name: 'Midnight Trench', fog: new THREE.Color(0x052338), fogD: 0.0135, amb: 0.22, sand: [0.26, 0.28, 0.33], rock: [0.14, 0.15, 0.19], tint: [0.20, 0.22, 0.30] },
  { name: 'Hadal Abyss', fog: new THREE.Color(0x0e0828), fogD: 0.0125, amb: 0.16, sand: [0.24, 0.19, 0.31], rock: [0.11, 0.08, 0.15], tint: [0.30, 0.16, 0.40] },
];
export const zoneAt = (z) => { const t = -z; return t < 500 ? 0 : t < 1000 ? 1 : t < 1500 ? 2 : 3; };
// continuous zone index (0..3) for smooth fog/light blending
export function zoneF(z) {
  const t = -z;
  return ss(440, 560, t) + ss(940, 1060, t) + ss(1440, 1560, t);
}

export function floorBase(t) {
  return -24 - 44 * ss(0, 470, t) - 32 * ss(480, 545, t) - 62 * ss(545, 1000, t) - 40 * ss(1000, 1070, t)
    - 92 * ss(1070, 1500, t) - 38 * ss(1500, 1570, t) - 98 * ss(1570, 1950, t);
}
export function meander(t) {
  return (Math.sin(t * 0.0045 + 1.0) * 55 * ss(150, 500, t) + Math.sin(t * 0.011) * 16 * ss(900, 1100, t)) * (1 - ss(1700, 1830, t));
}
function halfWidth(t) {
  let w = 210; w = lerp(w, 165, ss(450, 600, t)); w = lerp(w, 62, ss(950, 1100, t)); w = lerp(w, 44, ss(1100, 1450, t)); w = lerp(w, 160, ss(1480, 1640, t)); return w;
}
function wallHeight(t) {
  let h = 52; h = lerp(h, 95, ss(450, 600, t)); h = lerp(h, 200, ss(950, 1100, t)); h = lerp(h, 190, ss(1480, 1620, t)); return h;
}
export const ARENA_T = 1890;
export const ARENA_R = 95;
const ARENA_FLOOR = floorBase(ARENA_T) - 4;

// Outposts: t along the trench, height of plateau floor
export const OUTPOSTS = [
  { id: 0, name: 'Surface Dock', t: -22, h: -26, dockY: -7 },
  { id: 1, name: 'Kelp Station', t: 468, h: -66, dockY: -54 },
  { id: 2, name: 'Trench Relay', t: 985, h: -160, dockY: -149 },
  { id: 3, name: 'Abyss Beacon', t: 1488, h: -293, dockY: -282 },
];
for (const o of OUTPOSTS) { o.x = meander(o.t) + (o.id === 0 ? 0 : 18); o.z = -o.t; }

const _s = { h: 0, crack: 0, wall: 0 };
export function sample(x, z, out = _s) {
  const t = -z;
  const cx = x - meander(t);
  let h = floorBase(t);
  const deep = ss(900, 1600, t);
  h += fbm(x * 0.005 + 3.1, z * 0.005, 4) * (12 + 10 * deep);
  h += fbm(x * 0.035, z * 0.035, 3) * (2.0 + 2.6 * deep);
  const sh = 1 - ss(350, 700, t);
  h += Math.sin(x * 0.35 + z * 0.12 + noise2(x * 0.03, z * 0.03) * 4) * 0.35 * sh;
  const mound = Math.max(0, fbm(x * 0.011 + 5, z * 0.011 - 3, 3));
  h += mound * mound * (16 + deep * 60);
  // canyon walls
  const hw = halfWidth(t) * (1 + noise2(t * 0.012, 3.3) * 0.2);
  const ax = Math.abs(cx);
  const w = ss(hw - 20, hw + 50, ax);
  h += w * wallHeight(t) * (0.75 + 0.5 * ridged(x * 0.009, z * 0.009, 2));
  // strata on the walls
  h += w * Math.sin(h * 0.45) * 2.2;
  // crevices
  const cn = Math.abs(noise2(x * 0.008 + 20, z * 0.005 - 4));
  const mask = ss(-0.15, 0.25, noise2(x * 0.004, z * 0.004 + 9));
  const crack = (1 - ss(0.0, 0.085, cn)) * mask * (1 - w);
  h -= crack * (6 + 20 * deep);
  // outpost plateaus
  for (const o of OUTPOSTS) {
    const d = Math.hypot(x - o.x, t - o.t);
    if (d < 45) { const f = 1 - ss(16, 42, d); h = lerp(h, o.h, f); }
  }
  // boss arena bowl
  const dA = Math.hypot(x, t - ARENA_T);
  if (dA < 130) {
    const f = 1 - ss(ARENA_R - 30, ARENA_R + 25, dA);
    const pit = (1 - ss(6, 18, dA)) * -9;
    h = lerp(h, ARENA_FLOOR + fbm(x * 0.05, z * 0.05, 2) * 1.5 + pit + (dA / ARENA_R) ** 3 * 6, f);
  }
  // world ends
  h += ss(-30, -140, t) * 50;
  h += ss(1990, 2090, t) * 320;
  if (h > -6) h = -6 + (h + 6) * 0.12;
  out.h = h; out.crack = crack; out.wall = w;
  return out;
}
export const heightAt = (x, z) => sample(x, z).h;
export function normalAt(x, z, out) {
  const e = 1.5;
  const hl = heightAt(x - e, z), hr = heightAt(x + e, z), hd = heightAt(x, z - e), hu = heightAt(x, z + e);
  return out.set(hl - hr, 2 * e, hd - hu).normalize();
}
export function canyonClampX(x, z) {
  const t = -z; const m = meander(t); const hw = halfWidth(t) + 40;
  return clamp(x, m - hw, m + hw);
}

// ---------- material patching (caustics, grain, sway) ----------
export function patchMaterial(mat, o = {}) {
  const caust = o.caustics !== false, glowDeep = o.glowDeep || 0, emitCol = o.emitCol || 0, speckle = o.speckle || 0, nearFade = o.nearFade || 0, grain = o.grain || 0, sway = o.sway || 0, swayH = o.swayH || 1, swaySpeed = o.swaySpeed || 1;
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = U.time; sh.uniforms.uCaust = U.caust;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
        uniform float uTime; varying vec3 vWPos; varying vec3 vWN;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        ${sway ? `
        #ifdef USE_INSTANCING
          vec3 ipos = instanceMatrix[3].xyz;
        #else
          vec3 ipos = (modelMatrix*vec4(0.,0.,0.,1.)).xyz;
        #endif
        float swh = max(position.y,0.0)/${swayH.toFixed(2)};
        float sph = uTime*${swaySpeed.toFixed(2)} + ipos.x*0.13 + ipos.z*0.09;
        transformed.x += sin(sph + swh*2.2)*${sway.toFixed(3)}*swh*swh;
        transformed.z += cos(sph*0.8 + swh*1.7)*${(sway * 0.6).toFixed(3)}*swh*swh;` : ''}`)
      .replace('#include <defaultnormal_vertex>', `#include <defaultnormal_vertex>
        mat3 nm3 = mat3(modelMatrix);
        #ifdef USE_INSTANCING
          nm3 = nm3*mat3(instanceMatrix);
        #endif
        vWN = normalize(nm3*objectNormal);`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 wpp = vec4(transformed,1.0);
        #ifdef USE_INSTANCING
          wpp = instanceMatrix*wpp;
        #endif
        vWPos = (modelMatrix*wpp).xyz;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float uTime; uniform float uCaust; varying vec3 vWPos; varying vec3 vWN;
        ${GLSL_NOISE}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        ${glowDeep ? `totalEmissiveRadiance += vColor.rgb * smoothstep(-70.0,-170.0,vWPos.y) * ${glowDeep.toFixed(2)};` : ''}
        ${emitCol ? `totalEmissiveRadiance = vColor.rgb * ${emitCol.toFixed(2)};` : ''}
        ${speckle ? `{ float dz = smoothstep(-130.0,-230.0,vWPos.y);
          float sp1 = smoothstep(0.94,0.99, vnoise(vWPos.xz*2.6 + vWPos.y*0.7)) * smoothstep(0.35,0.7, vnoise(vWPos.xz*0.05));
          float sp2 = smoothstep(0.95,0.995, vnoise(vWPos.zy*2.3 + vWPos.x*0.5)) * smoothstep(0.4,0.8, vnoise(vWPos.zx*0.04+7.0));
          vec3 bc = mix(vec3(0.1,0.9,1.0), vec3(0.8,0.3,1.0), smoothstep(-280.0,-380.0,vWPos.y));
          totalEmissiveRadiance += bc * (sp1+sp2) * dz * (0.8+0.4*sin(uTime*1.5+vWPos.x)) * ${speckle.toFixed(2)}; }` : ''}`)
      .replace('#include <opaque_fragment>', `
        ${nearFade ? `{ float cd = distance(vWPos, cameraPosition); float th = fract(dot(gl_FragCoord.xy, vec2(0.0671, 0.00584)) * 52.98);
          if (cd < ${nearFade.toFixed(1)} && th > smoothstep(${(nearFade * 0.45).toFixed(1)}, ${nearFade.toFixed(1)}, cd)) discard; }` : ''}
        ${grain ? `
        vec3 an = abs(vWN);
        float g1 = vnoise(vWPos.xz*1.3)*an.y + vnoise(vWPos.xy*1.3)*an.z + vnoise(vWPos.zy*1.3)*an.x;
        float g2 = vnoise(vWPos.xz*5.0)*an.y + vnoise(vWPos.xy*5.0)*an.z + vnoise(vWPos.zy*5.0)*an.x;
        float g3 = vnoise(vWPos.xz*0.18)*an.y + vnoise(vWPos.xy*0.18)*an.z + vnoise(vWPos.zy*0.18)*an.x;
        outgoingLight *= mix(1.0, 0.62+0.55*(g1*0.45+g2*0.3+g3*0.25), ${grain.toFixed(2)});` : ''}
        ${caust ? `
        float cz = exp(vWPos.y/42.0)*uCaust;
        if(cz>0.01){
          float up = clamp(vWN.y*0.8+0.2,0.0,1.0);
          float cc = causticF(mod(vWPos.xz*0.075,6.2831)-250.0, uTime*0.45);
          outgoingLight += diffuseColor.rgb*cc*cz*up*vec3(0.75,0.97,1.0)*2.4;
        }` : ''}
        #include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => `p${caust}${glowDeep}${emitCol}${speckle}${nearFade}${grain}${sway}${swayH}${swaySpeed}`;
  return mat;
}

// ---------- Terrain ----------
export function buildTerrain(scene) {
  const group = new THREE.Group();
  const mat = patchMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.93, metalness: 0.0 }), { grain: 1, speckle: 1.6 });
  const X0 = -300, X1 = 300, Z0 = 140, Z1 = -2110;
  const chunks = 10, step = 3.75;
  const nx = Math.round((X1 - X0) / step) + 1;
  const chunkLen = (Z0 - Z1) / chunks;
  const nzc = Math.round(chunkLen / step) + 1;
  const n = new THREE.Vector3();
  const S = { h: 0, crack: 0, wall: 0 };
  for (let c = 0; c < chunks; c++) {
    const zStart = Z0 - c * chunkLen;
    const pos = new Float32Array(nx * nzc * 3), nor = new Float32Array(nx * nzc * 3), col = new Float32Array(nx * nzc * 3);
    let k = 0;
    for (let j = 0; j < nzc; j++) {
      const z = zStart - j * (chunkLen / (nzc - 1));
      for (let i = 0; i < nx; i++) {
        const x = X0 + i * step;
        sample(x, z, S);
        const h = S.h;
        normalAt(x, z, n);
        pos[k] = x; pos[k + 1] = h; pos[k + 2] = z;
        nor[k] = n.x; nor[k + 1] = n.y; nor[k + 2] = n.z;
        // color
        const zf = zoneF(z); const zi = Math.min(2, Math.floor(zf)); const zt = zf - zi;
        const A = ZONES[zi], B = ZONES[zi + 1];
        const sand = [0, 1, 2].map(q => lerp(A.sand[q], B.sand[q], zt));
        const rock = [0, 1, 2].map(q => lerp(A.rock[q], B.rock[q], zt));
        const tint = [0, 1, 2].map(q => lerp(A.tint[q], B.tint[q], zt));
        const slope = 1 - n.y;
        let rk = clamp(ss(0.18, 0.45, slope) + S.wall * 0.6, 0, 1);
        const mott = fbm(x * 0.05, z * 0.05, 2) * 0.5 + 0.5;
        const patch = ss(0.1, 0.5, noise2(x * 0.02 + 40, z * 0.02));
        for (let q = 0; q < 3; q++) {
          let v = lerp(sand[q], rock[q], rk);
          v = lerp(v, tint[q] * 0.8, patch * (1 - rk) * 0.35);
          v *= 0.8 + 0.35 * mott;
          v *= 1 - S.crack * 0.75;
          col[k + q] = v;
        }
        k += 3;
      }
    }
    const idx = [];
    for (let j = 0; j < nzc - 1; j++) for (let i = 0; i < nx - 1; i++) {
      const a = j * nx + i, b = a + 1, cc = a + nx, d = cc + 1;
      idx.push(a, b, cc, b, d, cc);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, mat);
    m.receiveShadow = false;
    group.add(m);
  }
  scene.add(group);
  return group;
}

// ---------- scatter helper ----------
export function scatterPoint(r, t0, t1, edge = 0.85, avoidOutposts = true) {
  for (let tries = 0; tries < 40; tries++) {
    const t = lerp(t0, t1, r());
    const hw = halfWidth(t) * edge;
    const x = meander(t) + (r() * 2 - 1) * hw;
    const z = -t;
    if (avoidOutposts) {
      let bad = false;
      for (const o of OUTPOSTS) if (Math.hypot(x - o.x, z - o.z) < 30) bad = true;
      if (Math.hypot(x, t - ARENA_T) < ARENA_R + 10) bad = true;
      if (bad) continue;
    }
    const s = sample(x, z, { h: 0, crack: 0, wall: 0 });
    return { x, z, y: s.h, crack: s.crack, wall: s.wall, t };
  }
  const t = lerp(t0, t1, 0.5); return { x: meander(t), z: -t, y: heightAt(meander(t), -t), crack: 0, wall: 0, t };
}
export function crackPoint(r, t0, t1) {
  let best = null;
  for (let i = 0; i < 80; i++) {
    const p = scatterPoint(r, t0, t1, 0.8);
    if (!best || p.crack > best.crack) best = p;
    if (p.crack > 0.6) return p;
  }
  return best;
}

// ---------- rocks ----------
function rockGeo(seed, detail = 3) {
  const g0 = new THREE.IcosahedronGeometry(1, detail); g0.deleteAttribute('normal'); g0.deleteAttribute('uv');
  const g = mergeVertices(g0);
  const p = g.attributes.position; const v = new THREE.Vector3();
  const o = seed * 13.7;
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const d = 1 + fbm(v.x * 1.3 + o, v.y * 1.3 + v.z * 0.7 - o, 4) * 0.55 + Math.max(0, ridged(v.x * 2 + o, v.z * 2 + v.y, 2) - 0.5) * 0.3;
    v.multiplyScalar(d); v.y *= 0.72;
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  // moss / silt on the upper faces
  const n = g.attributes.normal, c = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) { const up = ss(0.35, 0.85, n.getY(i)); c[i * 3] = lerp(1, 0.75, up); c[i * 3 + 1] = lerp(1, 0.95, up); c[i * 3 + 2] = lerp(1, 0.62, up); }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return g;
}
export const rockColliders = [];

export function buildRocks(scene) {
  const r = rng(77);
  const mat = patchMaterial(new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.92, flatShading: false }), { grain: 1, speckle: 1.6 });
  const geos = [rockGeo(1, 2), rockGeo(2, 2), rockGeo(3, 1)];
  const per = 260;
  const dummy = new THREE.Object3D();
  const col = new THREE.Color();
  geos.forEach((g, gi) => {
    const im = new THREE.InstancedMesh(g, mat, per);
    for (let i = 0; i < per; i++) {
      const p = scatterPoint(r, -40, 2020, 1.05);
      const zone = Math.min(3, Math.floor(zoneF(p.z) + 0.5));
      const big = r() < 0.12;
      const s = big ? 5 + r() * 9 : 0.8 + r() * 3.2;
      dummy.position.set(p.x, p.y + s * 0.15, p.z);
      dummy.rotation.set(r() * 0.4, r() * 6.28, r() * 0.4);
      dummy.scale.set(s * (0.8 + r() * 0.5), s * (0.6 + r() * 0.6), s * (0.8 + r() * 0.5));
      dummy.updateMatrix(); im.setMatrixAt(i, dummy.matrix);
      const Z = ZONES[zone];
      col.setRGB(Z.rock[0] * 1.05, Z.rock[1] * 1.05, Z.rock[2] * 1.1).multiplyScalar(0.75 + r() * 0.4);
      im.setColorAt(i, col);
      if (s > 4) rockColliders.push({ p: new THREE.Vector3(p.x, p.y + s * 0.25, p.z), r: s * 0.78 });
    }
    im.instanceMatrix.needsUpdate = true;
    scene.add(im);
  });
  // arches — pairs of tall rocks with a lintel, form "gates" in the trench
  const archMat = mat;
  const ag = rockGeo(9, 2);
  const arches = new THREE.InstancedMesh(ag, archMat, 90);
  let ai = 0;
  for (let k = 0; k < 30; k++) {
    const p = scatterPoint(r, 120, 1950, 0.7);
    const span = 10 + r() * 10, hgt = 12 + r() * 14, ang = r() * 3.14;
    const dx = Math.cos(ang) * span / 2, dz = Math.sin(ang) * span / 2;
    const zone = Math.min(3, Math.floor(zoneF(p.z) + 0.5));
    const Z = ZONES[zone];
    col.setRGB(Z.rock[0] * 1.0, Z.rock[1] * 1.0, Z.rock[2] * 1.05);
    for (const sgn of [-1, 1]) {
      const x = p.x + dx * sgn, z = p.z + dz * sgn, y = heightAt(x, z);
      dummy.position.set(x, y + hgt * 0.4, z); dummy.rotation.set(0, r() * 6, 0); dummy.scale.set(3.2, hgt * 0.75, 3.2);
      dummy.updateMatrix(); arches.setMatrixAt(ai, dummy.matrix); arches.setColorAt(ai++, col);
      for (let q = 0; q < 4; q++) rockColliders.push({ p: new THREE.Vector3(x, y + q * hgt * 0.28, z), r: 3.0 });
    }
    const top = Math.max(heightAt(p.x + dx, p.z + dz), heightAt(p.x - dx, p.z - dz)) + hgt;
    dummy.position.set(p.x, top, p.z); dummy.rotation.set(0, -ang, 0); dummy.scale.set(span * 0.62, 2.8, 3.4);
    dummy.updateMatrix(); arches.setMatrixAt(ai, dummy.matrix); arches.setColorAt(ai++, col);
    rockColliders.push({ p: new THREE.Vector3(p.x, top, p.z), r: 3.0 });
    rockColliders.push({ p: new THREE.Vector3(p.x + dx * 0.6, top, p.z + dz * 0.6), r: 3.0 });
    rockColliders.push({ p: new THREE.Vector3(p.x - dx * 0.6, top, p.z - dz * 0.6), r: 3.0 });
  }
  arches.count = ai;
  scene.add(arches);
}

// ---------- flora ----------
function kelpGeo() {
  // a long twisting ribbon with leaf blades
  const H = 30, segs = 24, parts = [];
  const g = new THREE.PlaneGeometry(1.1, H, 1, segs); g.translate(0, H / 2, 0);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i); const x = p.getX(i);
    const tw = y * 0.12; const w = x * (0.6 + 0.6 * Math.sin(y * 0.4) ** 2) * (1 - y / H * 0.5);
    p.setXYZ(i, Math.cos(tw) * w, y, Math.sin(tw) * w);
  }
  g.computeVertexNormals(); parts.push(g);
  // bladders
  for (let k = 0; k < 6; k++) {
    const s = new THREE.SphereGeometry(0.28, 6, 5); const y = 6 + k * 4; s.translate(Math.cos(y * 0.12) * 0.7, y, Math.sin(y * 0.12) * 0.7); parts.push(s);
  }
  const m = mergeGeometries(parts.map(x => { x.deleteAttribute('uv'); return x; }));
  // vertex colors gradient
  const c = new Float32Array(m.attributes.position.count * 3);
  for (let i = 0; i < m.attributes.position.count; i++) {
    const y = m.attributes.position.getY(i) / H;
    c[i * 3] = lerp(0.25, 0.65, y); c[i * 3 + 1] = lerp(0.32, 0.62, y); c[i * 3 + 2] = lerp(0.08, 0.14, y);
  }
  m.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return m;
}
function branchCoral(r) {
  const parts = [];
  function br(base, dir, len, rad, depth) {
    const g = new THREE.CylinderGeometry(rad * 0.7, rad, len, 5, 1, true);
    g.translate(0, len / 2, 0);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    g.applyQuaternion(q); g.translate(base.x, base.y, base.z); parts.push(g);
    const tip = base.clone().addScaledVector(dir, len);
    if (depth <= 0) { const s = new THREE.SphereGeometry(rad * 1.1, 5, 4); s.translate(tip.x, tip.y, tip.z); parts.push(s); return; }
    const nb = 2 + (r() < 0.4 ? 1 : 0);
    for (let i = 0; i < nb; i++) {
      const d = dir.clone().add(new THREE.Vector3(r() - 0.5, r() * 0.3, r() - 0.5).multiplyScalar(1.3)).normalize();
      br(tip, d, len * 0.75, rad * 0.72, depth - 1);
    }
  }
  br(new THREE.Vector3(), new THREE.Vector3(0, 1, 0), 1.4, 0.24, 2);
  return mergeGeometries(parts.map(x => { x.deleteAttribute('uv'); return x; }));
}
function brainCoral() {
  const g = new THREE.SphereGeometry(1, 20, 10, 0, Math.PI * 2, 0, Math.PI * 0.55);
  const p = g.attributes.position; const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const grooves = Math.sin(v.x * 9 + Math.sin(v.z * 7) * 2) * 0.05;
    v.multiplyScalar(1 + grooves); v.y *= 0.7; p.setXYZ(i, v.x, v.y - 0.08, v.z);
  }
  g.computeVertexNormals(); g.deleteAttribute('uv');
  return g;
}
function fanCoral() {
  const g = new THREE.CircleGeometry(1.4, 24, 0, Math.PI); const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i); p.setZ(i, Math.sin(x * 2.2) * 0.12 + noise2(x * 2, y * 2) * 0.08); }
  g.computeVertexNormals(); g.deleteAttribute('uv');
  const stem = new THREE.CylinderGeometry(0.05, 0.08, 0.6, 5); stem.translate(0, -0.25, 0); stem.deleteAttribute('uv');
  const m = mergeGeometries([g, stem]); m.translate(0, 0.5, 0); return m;
}
function tubeCluster(r, n = 7) {
  const parts = [];
  for (let i = 0; i < n; i++) {
    const h = 0.6 + r() * 1.4, a = r() * 6.28, d = r() * 0.45;
    const g = new THREE.CylinderGeometry(0.13, 0.11, h, 7, 1, true); g.translate(Math.cos(a) * d, h / 2, Math.sin(a) * d);
    g.rotateZ((r() - 0.5) * 0.3); g.deleteAttribute('uv'); parts.push(g);
  }
  return mergeGeometries(parts);
}
function anemoneGeo(r) {
  const parts = [];
  const base = new THREE.CylinderGeometry(0.45, 0.55, 0.5, 10); base.translate(0, 0.25, 0); base.deleteAttribute('uv'); parts.push(base);
  for (let i = 0; i < 26; i++) {
    const a = i / 26 * 6.28 + r() * 0.2, rr = 0.25 + r() * 0.2;
    const g = new THREE.ConeGeometry(0.05, 1.0 + r() * 0.5, 4); g.translate(0, 0.5, 0);
    g.rotateX(0.5 + r() * 0.4); g.rotateY(-a + Math.PI / 2); g.translate(Math.cos(a) * rr, 0.45, Math.sin(a) * rr);
    g.deleteAttribute('uv'); parts.push(g);
  }
  return mergeGeometries(parts);
}
function crystalGeo(r) {
  const parts = [];
  for (let i = 0; i < 5; i++) {
    const h = 1.5 + r() * 3.5;
    const g = new THREE.OctahedronGeometry(1, 0); g.scale(0.35, h, 0.35);
    g.rotateZ((r() - 0.5) * 0.8); g.rotateX((r() - 0.5) * 0.8); g.translate((r() - 0.5) * 0.8, h * 0.6, (r() - 0.5) * 0.8);
    g.deleteAttribute('uv'); parts.push(g.toNonIndexed());
  }
  const m = mergeGeometries(parts); m.computeVertexNormals(); return m;
}
function mushroomGeo() {
  const stalk = new THREE.CylinderGeometry(0.12, 0.2, 2.2, 8); stalk.translate(0, 1.1, 0);
  const cap = new THREE.SphereGeometry(0.9, 16, 8, 0, Math.PI * 2, 0, Math.PI * 0.45); cap.scale(1, 0.6, 1); cap.translate(0, 2.0, 0);
  stalk.deleteAttribute('uv'); cap.deleteAttribute('uv');
  return [stalk, cap];
}
function ventGeo() {
  const g = new THREE.CylinderGeometry(0.8, 2.6, 7, 12, 6); g.translate(0, 3.5, 0);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i); const n = 1 + fbm(x + y, z + y * 0.5, 3) * 0.4; p.setXYZ(i, x * n, y, z * n); }
  g.computeVertexNormals(); g.deleteAttribute('uv'); return g;
}

export const vents = []; // positions of hydrothermal vents (for particles + shrimp)
export const crystals = [];

export function buildFlora(scene) {
  const r = rng(4242);
  const dummy = new THREE.Object3D();
  const col = new THREE.Color();
  const place = (im, i, p, s, yr = r() * 6.28, tilt = 0.15) => {
    dummy.position.set(p.x, p.y - 0.15, p.z); dummy.rotation.set((r() - 0.5) * tilt, yr, (r() - 0.5) * tilt);
    dummy.scale.setScalar(s); dummy.updateMatrix(); im.setMatrixAt(i, dummy.matrix);
  };
  // Kelp — light in shelf, dense forest in twilight
  {
    const g = kelpGeo();
    const mat = patchMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.7, emissive: 0x1a2a08, emissiveIntensity: 0.5 }), { sway: 3.2, swayH: 30, swaySpeed: 0.7, nearFade: 7 });
    const N = 1500; const im = new THREE.InstancedMesh(g, mat, N);
    for (let i = 0; i < N; i++) {
      const dense = i > 300;
      let p = dense ? scatterPoint(r, 520, 950, 0.95) : scatterPoint(r, 60, 500, 0.95);
      // clumps
      if (r() < 0.6) { const q = p; p = { x: q.x + (r() - 0.5) * 6, z: q.z + (r() - 0.5) * 6 }; p.y = heightAt(p.x, p.z); }
      const s = dense ? 0.9 + r() * 1.5 : 0.4 + r() * 0.7;
      place(im, i, p, s); dummy.scale.set(s * 0.65, s, s * 0.65); dummy.updateMatrix(); im.setMatrixAt(i, dummy.matrix);
      col.setHSL(0.18 + r() * 0.08, 0.5, 0.45 + r() * 0.2); im.setColorAt(i, col);
    }
    scene.add(im);
  }
  // Coral garden (shelf) + some in twilight
  {
    const geos = [branchCoral(rng(5)), branchCoral(rng(9)), brainCoral(), fanCoral(), tubeCluster(rng(3))];
    const palettes = [[0xff6a5a, 0xff9e6b, 0xf56fb1], [0xffc857, 0xff7f50, 0xe95a8a], [0xc6a26b, 0x9fbf5a, 0xd88c5a], [0xb04ad6, 0xe85ab0, 0xff8c42], [0xffb347, 0xe6505e, 0x7ac7c4]];
    geos.forEach((g, gi) => {
      const mat = patchMaterial(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.65, side: gi === 3 ? THREE.DoubleSide : THREE.FrontSide }), { grain: 0.5, sway: gi === 3 ? 0.15 : 0, swayH: 1.6, nearFade: 4 });
      const N = 260; const im = new THREE.InstancedMesh(g, mat, N);
      for (let i = 0; i < N; i++) {
        const tw = r() < 0.8;
        const p = tw ? scatterPoint(r, -10, 480, 0.85) : scatterPoint(r, 500, 900, 0.85);
        const s = (gi === 2 ? 0.8 + r() * 1.4 : 0.9 + r() * 1.8) * (tw ? 1 : 1.3);
        place(im, i, p, s);
        col.setHex(palettes[gi][Math.floor(r() * 3)]); col.offsetHSL((r() - 0.5) * 0.05, 0, (r() - 0.5) * 0.1);
        if (!tw) col.multiplyScalar(0.6);
        im.setColorAt(i, col);
      }
      scene.add(im);
    });
  }
  // Sea grass tufts (shelf)
  {
    const parts = [];
    for (let i = 0; i < 9; i++) { const g = new THREE.PlaneGeometry(0.16, 1.4, 1, 4); g.translate(0, 0.7, 0); { const q = g.attributes.position; for (let k = 0; k < q.count; k++) q.setX(k, q.getX(k) * (1 - q.getY(k) / 1.5)); } g.rotateY(i / 9 * 3.14); g.translate((Math.random() - 0.5) * 0.6, 0, (Math.random() - 0.5) * 0.6); g.deleteAttribute('uv'); parts.push(g); }
    const g = mergeGeometries(parts);
    const mat = patchMaterial(new THREE.MeshStandardMaterial({ color: 0x7fae4a, side: THREE.DoubleSide, roughness: 0.8 }), { sway: 0.25, swayH: 1.4, swaySpeed: 1.4, nearFade: 3 });
    const N = 2200; const im = new THREE.InstancedMesh(g, mat, N);
    for (let i = 0; i < N; i++) { const p = scatterPoint(r, -20, 560, 0.9); place(im, i, p, 0.8 + r() * 1.6); col.setHSL(0.2 + r() * 0.08, 0.5, 0.42 + r() * 0.16); im.setColorAt(i, col); }
    scene.add(im);
  }
  // Anemones (twilight, trench) — glow in deeper water
  {
    const g = anemoneGeo(rng(11));
    const mat = patchMaterial(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5 }), { sway: 0.35, swayH: 1.4, swaySpeed: 1.1, glowDeep: 1 });
    const N = 420; const im = new THREE.InstancedMesh(g, mat, N);
    const pal = [0xff4fa3, 0x41e0d0, 0xffa33d, 0x9a6bff, 0xff5a5a];
    for (let i = 0; i < N; i++) {
      const p = scatterPoint(r, 300, 1500, 0.85); place(im, i, p, 0.7 + r() * 1.2);
      col.setHex(pal[Math.floor(r() * pal.length)]); im.setColorAt(i, col);
    }
    scene.add(im);
  }
  // Hydrothermal vents (trench + abyss)
  {
    const g = ventGeo();
    const mat = patchMaterial(new THREE.MeshStandardMaterial({ color: 0x2a2522, roughness: 1, emissive: 0xff4a10, emissiveIntensity: 0 }), { grain: 1, caustics: false });
    const N = 26; const im = new THREE.InstancedMesh(g, mat, N);
    for (let i = 0; i < N; i++) {
      const p = scatterPoint(r, 1030, 1960, 0.75); const s = 0.8 + r() * 1.0; place(im, i, p, s, r() * 6, 0.1);
      vents.push(new THREE.Vector3(p.x, p.y + 7 * s, p.z));
      // glowing mouth
    }
    scene.add(im);
    const glow = new THREE.InstancedMesh(new THREE.SphereGeometry(0.7, 10, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(3.0, 0.9, 0.2) }), N);
    vents.forEach((v, i) => { dummy.position.copy(v); dummy.rotation.set(0, 0, 0); dummy.scale.set(1, 0.4, 1); dummy.updateMatrix(); glow.setMatrixAt(i, dummy.matrix); });
    scene.add(glow);
    // tube worms around vents
    const tw = tubeCluster(rng(8), 12);
    const twm = patchMaterial(new THREE.MeshStandardMaterial({ color: 0xe8e2d6, roughness: 0.6 }), { sway: 0.1, swayH: 2 });
    const plume = new THREE.SphereGeometry(0.2, 6, 4);
    const imw = new THREE.InstancedMesh(tw, twm, N * 4);
    let k = 0;
    vents.forEach((v) => { for (let q = 0; q < 4; q++) { const a = r() * 6.28, d = 3 + r() * 3; const x = v.x + Math.cos(a) * d, z = v.z + Math.sin(a) * d; place(imw, k++, { x, y: heightAt(x, z), z }, 0.9 + r() * 0.8); } });
    scene.add(imw);
  }
  // Alien crystals + glow mushrooms (abyss) + some in trench
  {
    const g = crystalGeo(rng(21));
    const mat = patchMaterial(new THREE.MeshStandardMaterial({ color: 0x221133, roughness: 0.15, metalness: 0.3, flatShading: true }), { caustics: false, emitCol: 0.55 });
    const N = 240; const im = new THREE.InstancedMesh(g, mat, N);
    const pal = [new THREE.Color(0.9, 0.2, 2.2), new THREE.Color(0.1, 1.6, 2.2), new THREE.Color(2.0, 0.3, 1.2), new THREE.Color(0.3, 2.0, 1.2)];
    for (let i = 0; i < N; i++) {
      const p = i < 40 ? scatterPoint(r, 1150, 1500, 0.9) : scatterPoint(r, 1500, 2000, 1.0, false);
      if (Math.hypot(p.x, -p.z - ARENA_T) < 16) { p.x += 25; p.y = heightAt(p.x, p.z); }
      place(im, i, p, 0.5 + r() * r() * 2.0, r() * 6, 0.4);
      const c = pal[Math.floor(r() * 4)]; im.setColorAt(i, c.clone().multiplyScalar(0.25 + r() * 0.35));
      crystals.push(new THREE.Vector3(p.x, p.y + 2, p.z));
    }
    scene.add(im);
    const [stalk, cap] = mushroomGeo();
    const sm = patchMaterial(new THREE.MeshStandardMaterial({ color: 0x8877aa, roughness: 0.6 }), { sway: 0.15, swayH: 2.2 });
    const cm = patchMaterial(new THREE.MeshStandardMaterial({ color: 0x110818, roughness: 0.4 }), { caustics: false, emitCol: 1 });
    const M = 260; const ims = new THREE.InstancedMesh(stalk, sm, M), imc = new THREE.InstancedMesh(cap, cm, M);
    const pc = [new THREE.Color(0.2, 1.4, 1.1), new THREE.Color(1.3, 0.3, 1.6), new THREE.Color(0.4, 0.8, 2.0)];
    for (let i = 0; i < M; i++) {
      const p = i < 60 ? scatterPoint(r, 1000, 1500, 0.9) : scatterPoint(r, 1500, 2000, 1.0, false);
      if (r() < 0.6) { p.x += (r() - 0.5) * 4; p.z += (r() - 0.5) * 4; p.y = heightAt(p.x, p.z); }
      const s = 0.5 + r() * 1.6; place(ims, i, p, s, 0, 0.3); imc.setMatrixAt(i, dummy.matrix);
      imc.setColorAt(i, pc[Math.floor(r() * 3)].clone().multiplyScalar(0.35 + r() * 0.4));
    }
    scene.add(ims); scene.add(imc);
  }
}

// ---------- outposts ----------
export function buildOutpost(o) {
  const g = new THREE.Group();
  const metal = new THREE.MeshStandardMaterial({ color: 0xc9ccd1, metalness: 0.6, roughness: 0.35 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x2b3038, metalness: 0.5, roughness: 0.5 });
  const accent = new THREE.MeshStandardMaterial({ color: 0xf2a516, metalness: 0.3, roughness: 0.4 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x0a2a33, emissive: new THREE.Color(0.4, 1.4, 1.6), emissiveIntensity: 1, roughness: 0.1 });
  const lamp = (c) => new THREE.MeshBasicMaterial({ color: c });
  const beacons = [];
  if (o.id === 0) {
    // floating surface platform with hanging dock ring
    const deck = new THREE.Mesh(new THREE.CylinderGeometry(14, 14, 1.2, 32), metal); deck.position.y = 0.8; g.add(deck);
    for (let i = 0; i < 6; i++) {
      const a = i / 6 * 6.28; const pont = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.2, 5, 16), accent);
      pont.position.set(Math.cos(a) * 11, -1.5, Math.sin(a) * 11); g.add(pont);
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 14, 8), dark); leg.position.set(Math.cos(a) * 7, -6, Math.sin(a) * 7); g.add(leg);
    }
    const crane = new THREE.Mesh(new THREE.BoxGeometry(1, 10, 1), accent); crane.position.set(-8, 6, 0); g.add(crane);
    const hut = new THREE.Mesh(new THREE.BoxGeometry(8, 4, 6), metal); hut.position.set(4, 3.4, -3); g.add(hut);
    const win = new THREE.Mesh(new THREE.BoxGeometry(8.1, 1, 4), glass); win.position.set(4, 3.8, -3); g.add(win);
    const cage = new THREE.Mesh(new THREE.TorusGeometry(7, 0.35, 8, 40), dark); cage.rotation.x = Math.PI / 2; cage.position.y = o.dockY - 0; g.add(cage);
  } else {
    const base = new THREE.Mesh(new THREE.CylinderGeometry(9, 10, 2, 24), dark); base.position.y = 1; g.add(base);
    for (let i = 0; i < 4; i++) {
      const a = i / 4 * 6.28 + 0.4;
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.8, 8, 8), metal); leg.position.set(Math.cos(a) * 8, 4, Math.sin(a) * 8); leg.rotation.z = Math.cos(a) * 0.25; leg.rotation.x = -Math.sin(a) * 0.25; g.add(leg);
    }
    const hab = new THREE.Mesh(new THREE.CylinderGeometry(7, 7, 5, 24), metal); hab.position.y = 5.5; g.add(hab);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(7.05, 7.05, 1.0, 24, 1, true), glass); band.position.y = 6; g.add(band);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(7, 24, 12, 0, 6.28, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x0b2b38, metalness: 0.1, roughness: 0.05, transparent: true, opacity: 0.55, emissive: 0x0f4a5a, emissiveIntensity: 0.6 }));
    dome.position.y = 8; g.add(dome);
    const stripe = new THREE.Mesh(new THREE.CylinderGeometry(7.1, 7.1, 0.6, 24, 1, true), accent); stripe.position.y = 3.4; g.add(stripe);
    // antenna
    const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.2, 12, 6), metal); ant.position.set(3, 18, 0); g.add(ant);
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.5, 8, 6), lamp(new THREE.Color(3, 0.5, 0.3))); tip.position.set(3, 24.2, 0); g.add(tip); beacons.push(tip);
    // module pods
    for (let i = 0; i < 2; i++) {
      const pod = new THREE.Mesh(new THREE.CapsuleGeometry(2.2, 6, 6, 16), metal); pod.rotation.z = Math.PI / 2; pod.position.set(i ? -11 : 11, 3, 0); g.add(pod);
      const pw = new THREE.Mesh(new THREE.CapsuleGeometry(2.25, 1, 4, 16), glass); pw.rotation.z = Math.PI / 2; pw.position.set(i ? -11 : 11, 3.3, 0); g.add(pw);
    }
    // dock ring floats above the station
    const ring = new THREE.Mesh(new THREE.TorusGeometry(6, 0.35, 8, 40), dark); ring.rotation.x = Math.PI / 2; ring.position.y = o.dockY - o.h; g.add(ring);
    const tether = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, o.dockY - o.h - 10, 5), dark); tether.position.y = 10 + (o.dockY - o.h - 10) / 2; g.add(tether);
  }
  // glowing dock ring indicator (shown at dock point)
  const halo = new THREE.Mesh(new THREE.TorusGeometry(6, 0.12, 6, 60), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.4, 2.2, 2.0), transparent: true, opacity: 0.9 }));
  halo.rotation.x = Math.PI / 2; halo.position.y = (o.id === 0 ? o.dockY : o.dockY - o.h); g.add(halo);
  // ring lights
  for (let i = 0; i < 8; i++) {
    const a = i / 8 * 6.28; const b = new THREE.Mesh(new THREE.SphereGeometry(0.28, 6, 5), lamp(new THREE.Color(0.6, 2.4, 2.2)));
    b.position.set(Math.cos(a) * 6, halo.position.y, Math.sin(a) * 6); g.add(b);
  }
  g.position.set(o.x, o.id === 0 ? 0 : o.h, o.z);
  // floodlight onto the station
  const pl = new THREE.PointLight(0x9fe8ff, o.id === 0 ? 0 : 300, 60, 1.6); pl.position.set(0, 14, 0); g.add(pl);
  g.userData = { halo, beacons };
  return g;
}
