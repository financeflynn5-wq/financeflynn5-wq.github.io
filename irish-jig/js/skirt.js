// The skirt: a cloth of 80 x 13 particles hung from the waist, solved in small steps and
// always pushed to the outside of the legs so a flying knee can never pass through it.
import * as THREE from 'three';
import { clamp, lerp, sstep } from './sdf.js';
import { patch, NOISE } from './materials.js';
import { skirtTexture, EMB_PARS, EMB_APPLY, GEM_SPARK } from './body.js';

const NU = 80, NV = 13, UP = 2, LEN = 0.385, TOP = 1.035;
const waist = (a) => [Math.sin(a) * 0.137, Math.cos(a) * 0.106 - 0.004]; // sits just outside the bodice

export function buildSkirt() {
  const n = NU * NV, P = new Float32Array(n * 3), Q = new Float32Array(n * 3), rest = new Float32Array(n * 3), W = new Float32Array(n);
  const id = (i, j) => ((i + NU) % NU) + j * NU, seg = LEN / (NV - 1);
  for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) {
    const a = (i / NU) * Math.PI * 2, v = j / (NV - 1), [wx, wz] = waist(a), l = Math.hypot(wx, wz);
    // soft box pleats: eight panels swelling toward the hem
    const flare = 0.215 * Math.pow(v, 0.82) + 0.022 * v * v * Math.cos(a * 8), y = TOP - Math.sqrt(Math.max(0, LEN * LEN * v * v - 0.05 * v * v)) - 0.012 * v;
    const k = (l + flare) / l; rest.set([wx * k, y, wz * k], id(i, j) * 3); W[id(i, j)] = j === 0 ? 0 : 1;
  }
  const C = [], add = (a, b, s) => C.push([a, b, Math.hypot(rest[a * 3] - rest[b * 3], rest[a * 3 + 1] - rest[b * 3 + 1], rest[a * 3 + 2] - rest[b * 3 + 2]), s]);
  for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) {
    if (j) add(id(i, j), id(i + 1, j), 0.9);
    if (j < NV - 1) add(id(i, j), id(i, j + 1), 1);
    if (j < NV - 1) { add(id(i, j), id(i + 1, j + 1), 0.35); add(id(i + 1, j), id(i, j + 1), 0.35); }
    if (j < NV - 2) add(id(i, j), id(i, j + 2), 0.22);
    if (j > 1) add(id(i, j), id(i + 2, j), 0.12);
  }
  const cA = new Uint16Array(C.map((c) => c[0])), cB = new Uint16Array(C.map((c) => c[1])), cL = new Float32Array(C.map((c) => c[2])), cS = new Float32Array(C.map((c) => c[3])), nc = C.length;

  // render mesh, twice as fine each way
  const GU = NU * UP, GV = (NV - 1) * UP + 1, vn = (GU + 1) * GV, pos = new Float32Array(vn * 3), nor = new Float32Array(vn * 3), uv = new Float32Array(vn * 2), idx = [];
  for (let j = 0; j < GV; j++) for (let i = 0; i <= GU; i++) { const k = i + j * (GU + 1); uv[k * 2] = (i / GU) * 8 + 0.5; uv[k * 2 + 1] = 1 - j / (GV - 1); if (j < GV - 1 && i < GU) { const a = k, b = k + 1, c = k + GU + 1, d = c + 1; idx.push(a, c, b, b, c, d); } }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); geo.setIndex(idx);
  const mat = patch(new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.8, side: THREE.DoubleSide, sheen: 1, sheenRoughness: 0.42, sheenColor: new THREE.Color(0.02, 0.30, 0.15), envMapIntensity: 0.8 }), {
    uniforms: { emb: { value: skirtTexture() } },
    vPars: 'varying vec2 vU;varying vec3 vB;', vBegin: 'vU=uv;vB=vec3(uv.x*.27,uv.y*.385,.2);',
    fPars: 'varying vec2 vU;varying vec3 vB;uniform sampler2D emb;' + NOISE + EMB_PARS,
    fColor: `
      float inside=gl_FrontFacing?0.:1.;
      K=texture2D(emb,vU).rgb*(1.-inside);
      float pn=abs(fract(vU.x)-.5);float mid=smoothstep(.415,.405,pn);
      vec3 vel=mix(vec3(.004,.090,.046),vec3(.006,.013,.011),mid*step(vU.y,.99)*step(.165,vU.y));
      vel*=(.8+.4*n3(vB*900.))*(.82+.36*fbm3(vB*38.));
      // the lining: champagne satin that flashes when the skirt flies
      vec3 lin=vec3(.72,.47,.20)*(.9+.2*fbm3(vec3(vU.x*30.,vU.y*4.,0.)));
      diffuseColor.rgb=mix(vel,lin,inside)*mix(1.,mix(.35,.9,smoothstep(1.,.2,vU.y)),inside);`,
    fRough: 'roughnessFactor=mix(roughnessFactor,.38,inside);',
    fNormal: EMB_APPLY('vB', '.0011'), fEnd: GEM_SPARK('vB'),
  });
  const mesh = new THREE.Mesh(geo, mat); mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false;

  const M = new THREE.Matrix4(), M0 = new THREE.Matrix4(), one = new THREE.Vector3(1, 1, 1), pp = new THREE.Vector3(), pq = new THREE.Quaternion(), v0 = new THREE.Vector3(), q0 = new THREE.Quaternion();
  let init = false;
  const hips = new THREE.Vector3(0, 0.98, 0);
  const setTargets = (m, f) => { const e = m.elements; for (let i = 0; i < n; i++) { if (f === 0 && W[i]) continue; const x = rest[i * 3], y = rest[i * 3 + 1] - hips.y, z = rest[i * 3 + 2]; T[i * 3] = e[0] * x + e[4] * y + e[8] * z + e[12]; T[i * 3 + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; T[i * 3 + 2] = e[2] * x + e[6] * y + e[10] * z + e[14]; } };
  const T = new Float32Array(n * 3);

  // caps: legs [ax ay az bx by bz ra rb] pushed outward; arms the same but pushed inward
  let lastLegs = null, lastArms = null;
  function step(dt, pelvisPos, pelvisQuat, legs, arms) {
    if (init && v0.distanceToSquared(pelvisPos) > 0.4) init = false;
    if (!init) { M.compose(pelvisPos, pelvisQuat, one); setTargets(M, 1); P.set(T); Q.set(T); v0.copy(pelvisPos); q0.copy(pelvisQuat); lastLegs = legs; lastArms = arms; init = true; }
    const sub = Math.max(1, Math.min(8, Math.round(dt / 0.0021))), h = dt / sub;
    for (let s = 1; s <= sub; s++) {
      const f = s / sub; pp.lerpVectors(v0, pelvisPos, f); pq.slerpQuaternions(q0, pelvisQuat, f); M.compose(pp, pq, one); setTargets(M, 1);
      const drag = Math.exp(-h * 3.2), g = 9.8 * h * h, sh = 1 - Math.exp(-h * 9);
      for (let i = 0; i < n; i++) {
        const k = i * 3;
        if (!W[i]) { P[k] = Q[k] = T[k]; P[k + 1] = Q[k + 1] = T[k + 1]; P[k + 2] = Q[k + 2] = T[k + 2]; continue; }
        for (let c = 0; c < 3; c++) { const x = P[k + c]; let d = clamp((x - Q[k + c]) * drag, -0.02, 0.02); Q[k + c] = x; P[k + c] = x + d - (c === 1 ? g : 0); }
        // stiff net petticoat: a gentle pull back to the resting bell
        const w = sh * lerp(1.3, 0.20, Math.floor(i / NU) / (NV - 1));
        P[k] += (T[k] - P[k]) * w; P[k + 1] += (T[k + 1] - P[k + 1]) * w * 0.8; P[k + 2] += (T[k + 2] - P[k + 2]) * w;
      }
      for (let it = 0; it < 2; it++) {
        for (let c = 0; c < nc; c++) {
          const a = cA[c] * 3, b = cB[c] * 3, wa = W[cA[c]], wb = W[cB[c]], ws = wa + wb; if (!ws) continue;
          const dx = P[b] - P[a], dy = P[b + 1] - P[a + 1], dz = P[b + 2] - P[a + 2], l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6, m = (cS[c] * (l - cL[c])) / l / ws;
          P[a] += dx * m * wa; P[a + 1] += dy * m * wa; P[a + 2] += dz * m * wa; P[b] -= dx * m * wb; P[b + 1] -= dy * m * wb; P[b + 2] -= dz * m * wb;
        }
        collide(legs, lastLegs, f, 1); collide(arms, lastArms, f, -1);
      }
    }
    v0.copy(pelvisPos); q0.copy(pelvisQuat); lastLegs = legs; lastArms = arms;
  }
  const cap = new Float32Array(8);
  function collide(list, prev, f, side) {
    for (let q = 0; q < list.length; q++) {
      const A = list[q], B = prev[q]; for (let i = 0; i < 8; i++) cap[i] = B[i] + (A[i] - B[i]) * f;
      const [ax, ay, az, bx, by, bz, ra, rb] = cap, dx = bx - ax, dy = by - ay, dz = bz - az, L2 = dx * dx + dy * dy + dz * dz;
      for (let i = NU; i < n; i++) {
        const k = i * 3, x = P[k], y = P[k + 1], z = P[k + 2];
        const tr = ((x - ax) * dx + (y - ay) * dy + (z - az) * dz) / L2, t = clamp(tr, 0, 1), r = (ra + (rb - ra) * t) * (side > 0 && !(q & 1) ? 0.68 + 0.32 * sstep(0.05, 0.4, t) : 1);
        let nx = x - ax - dx * t, ny = y - ay - dy * t, nz = z - az - dz * t; const d2 = nx * nx + ny * ny + nz * nz;
        if (d2 > 0.09) continue;
        const thigh = side > 0 && !(q & 1), d = Math.sqrt(d2);
        if (!thigh && d > r) continue;
        // outward direction of this column of cloth
        let ox = T[k] - pp.x, oz = T[k + 2] - pp.z; const ol = Math.hypot(ox, oz) || 1; ox = (ox / ol) * side; oz = (oz / ol) * side; let oy = side > 0 ? 0.35 : 0;
        if (thigh) {
          // one-sided: cloth belongs on the outside of the thigh however fast the knee comes up
          if (tr > 0.04 && tr < 1.06) {
            oy = 0.55; const L = Math.sqrt(L2), ux = dx / L, uy = dy / L, uz = dz / L, al = ox * ux + oy * uy + oz * uz; let gx = ox - ux * al, gy = oy - uy * al, gz = oz - uz * al; const gl = Math.hypot(gx, gy, gz);
            if (gl > 0.25) {
              gx /= gl; gy /= gl; gz /= gl; const hgt = nx * gx + ny * gy + nz * gz, lat2 = d2 - hgt * hgt;
              if (hgt < r && lat2 < r * r) { const m = Math.min(0.09, Math.sqrt(r * r - lat2) - hgt); if (m > 0) { P[k] += gx * m; P[k + 1] += gy * m; P[k + 2] += gz * m; Q[k] += gx * m * 0.8; Q[k + 1] += gy * m * 0.8; Q[k + 2] += gz * m * 0.8; } }
              continue;
            }
          }
          if (d > r) continue;
        }
        const il = d > 1e-5 ? 1 / d : 0; nx *= il; ny *= il; nz *= il;
        const out = nx * ox + ny * oy + nz * oz;
        if (out < 0.25) { nx = nx * 0.35 + ox; ny = ny * 0.35 + oy; nz = nz * 0.35 + oz; const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l; const px = ax + dx * t, py = ay + dy * t, pz = az + dz * t; const rx = x - px, ry = y - py, rz = z - pz, b = rx * nx + ry * ny + rz * nz, c = rx * rx + ry * ry + rz * rz - r * r, m = Math.min(0.05, -b + Math.sqrt(Math.max(0, b * b - c))); P[k] += nx * m; P[k + 1] += ny * m; P[k + 2] += nz * m; }
        else { const m = r - d; P[k] += nx * m; P[k + 1] += ny * m; P[k + 2] += nz * m; }
        // friction against skin
        Q[k] += (P[k] - Q[k]) * 0.18; Q[k + 1] += (P[k + 1] - Q[k + 1]) * 0.18; Q[k + 2] += (P[k + 2] - Q[k + 2]) * 0.18;
      }
    }
  }
  const cr = (a, b, c, d) => (9 * (b + c) - a - d) / 16;
  function upload() {
    const w = GU + 1;
    for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) for (let c = 0; c < 3; c++) {
      const r = j * UP * w, a = P[id(i, j) * 3 + c]; pos[(r + i * 2) * 3 + c] = a;
      pos[(r + i * 2 + 1) * 3 + c] = cr(P[id(i - 1, j) * 3 + c], a, P[id(i + 1, j) * 3 + c], P[id(i + 2, j) * 3 + c]);
    }
    for (let j = 0; j < NV - 1; j++) for (let i = 0; i < GU; i++) for (let c = 0; c < 3; c++) {
      const g = (r) => pos[(r * UP * w + i) * 3 + c], b = g(j), d = g(j + 1), a = j ? g(j - 1) : 2 * b - d, e = j < NV - 2 ? g(j + 2) : 2 * d - b;
      pos[((j * 2 + 1) * w + i) * 3 + c] = cr(a, b, d, e);
    }
    for (let j = 0; j < GV; j++) for (let c = 0; c < 3; c++) pos[(j * w + GU) * 3 + c] = pos[j * w * 3 + c];
    for (let j = 0; j < GV; j++) for (let i = 0; i <= GU; i++) {
      const k = (i + j * w) * 3, l = (((i - 1 + GU) % GU) + j * w) * 3, r = (((i + 1) % GU) + j * w) * 3, u = (i + Math.max(0, j - 1) * w) * 3, d = (i + Math.min(GV - 1, j + 1) * w) * 3;
      const ax = pos[r] - pos[l], ay = pos[r + 1] - pos[l + 1], az = pos[r + 2] - pos[l + 2], bx = pos[d] - pos[u], by = pos[d + 1] - pos[u + 1], bz = pos[d + 2] - pos[u + 2];
      const nx = by * az - bz * ay, ny = bz * ax - bx * az, nz = bx * ay - by * ax, m = Math.hypot(nx, ny, nz) || 1; nor[k] = nx / m; nor[k + 1] = ny / m; nor[k + 2] = nz / m;
    }
    geo.attributes.position.needsUpdate = geo.attributes.normal.needsUpdate = true;
  }
  return { mesh, step, upload, reset: () => { init = false; } };
}
