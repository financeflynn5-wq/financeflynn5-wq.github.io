// Competition curls: a combed-back cap, about 170 corkscrew ringlets on spring guides, and a crystal tiara.
import * as THREE from 'three';
import { headSDF } from './head.js';
import { smin, smax, ell, clamp, lerp, sstep, mesh, rng } from './sdf.js';
import { patch, NOISE, HAIR_DIRECT } from './materials.js';
import { J, weigh, skinned } from './rig.js';
import { triquetra } from './knot.js';

const CM = J.cm, NODES = 8;
const toBind = (v) => v.multiplyScalar(CM).add(new THREE.Vector3(...J.eye));
const HAIR_COL = 'vec3(.235,.040,.009)';

const hairline = (ax, y, z) => (y - 6.0 + 0.035 * ax * ax) - 1.22 * (z - 7.0) - 1.1 * sstep(3.2, 5.2, ax);
function capSDF(x, y, z) {
  const ax = Math.abs(x);
  let d = smin(ell(ax, y, z, 0, 3.0, -0.9, 7.15, 8.5, 8.9), ell(ax, y, z, 0, 3.0, 2.9, 6.3, 5.7, 6.1), 2.0);
  d = smin(d, ell(ax, y, z, 0, -1.5, -1.8, 6.3, 7.0, 7.2), 2.5);
  const h = hairline(ax, y, z);
  // hair gains volume away from the hairline
  d -= 0.10 + 0.62 * sstep(0.0, 3.4, h) + 0.55 * Math.exp(-(Math.pow(ax / 5, 2) + Math.pow((y - 10) / 4, 2) + Math.pow((z + 1.5) / 4.5, 2)));
  
  d = smax(d, -h * 0.62, 0.22);
  return smax(d, -8.5 - y, 0.4);
}

const HAIR_FRAG = 'float hairShift;float hairGlint;vec3 hairT;';

export function buildHair(rig) {
  const out = {};
  // ---- cap ----
  const cg = mesh(capSDF, [-8.8, -9.2, -11.5, 8.8, 13.6, 10], 0.26, { aoRadius: 1.5, eps: 0.05 });
  cg.scale(CM, CM, CM); cg.translate(...J.eye);
  { const n = cg.attributes.normal; for (let i = 0; i < n.count; i++) { const v = new THREE.Vector3().fromBufferAttribute(n, i).normalize(); n.setXYZ(i, v.x, v.y, v.z); } }
  weigh(cg, () => [['head', 1]]);
  const cm = patch(new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.62, specularIntensity: 0.2, envMapIntensity: 0.7 }), {
    vPars: 'attribute float aoBake;varying float vAO;varying vec3 vB;varying vec3 vT;',
    vBegin: `vAO=aoBake;vB=(position-vec3(${J.eye.join(',')}))/${CM};
      #ifdef USE_SKINNING
      vT=normalMatrix*mat3(boneMatX)*vec3(0.,.35,-1.);
      #endif`,
    fPars: 'varying float vAO;varying vec3 vB;varying vec3 vT;' + NOISE + HAIR_FRAG,
    fColor: `
      float an=atan(vB.x,vB.y+3.);float fa=fwidth(an);float st=.5+(n3(vec3(an*60.,vB.z*.3,1.))-.5)*.7*smoothstep(1.6,.5,fa*60.)+(n3(vec3(an*150.,vB.z*.5,4.))-.5)*.9*smoothstep(1.6,.5,fa*150.);
      float lk=n3(vec3(an*22.,vB.z*.25,9.));
      diffuseColor.rgb=${HAIR_COL}*.72*mix(.55,1.5,st)*mix(.88,1.12,lk)*mix(.35,1.,vAO);
      hairShift=(st-.5)*.22;hairGlint=.6+.8*lk;hairT=normalize(vT);`,
    fNormal: 'normal=bumpN(normal,-vViewPosition,st+lk*.5,.0004);hairT=normalize(hairT-normal*dot(hairT,normal));',
    direct: HAIR_DIRECT,
  });
  cm.onBeforeCompile = ((f) => (s) => { f(s); s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>'.concat('')).replaceAll('boneMatX', 'skinMatrix'); })(cm.onBeforeCompile);
  out.cap = skinned(cg, cm, rig);

  // ---- ringlets ----
  const R = rng(2024), list = [], v = new THREE.Vector3(), n = new THREE.Vector3();
  const surf = (dir) => { let t = 14; for (let i = 0; i < 40; i++) { const d = capSDF(dir.x * t, dir.y * t + 2, dir.z * t - 1); if (Math.abs(d) < 0.01) break; t -= d * 0.7; } return new THREE.Vector3(dir.x * t, dir.y * t + 2, dir.z * t - 1); };
  const G = 450, ga = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < G; i++) {
    const y = 1 - (2 * (i + 0.5)) / G, r = Math.sqrt(1 - y * y), a = i * ga; v.set(Math.cos(a) * r, y, Math.sin(a) * r);
    // behind the tiara line, down to the nape, and clear of the face
    if (v.y < -0.62) continue;
    const front = v.z - (0.06 - 0.10 * v.y); if (front > 0) continue;
    if (v.y < 0.1 && v.z > -0.04) continue;
    list.push(surf(v));
  }
  const N = list.length, rest = new Float32Array(N * NODES * 3), root = new THREE.Vector3(), info = [];
  list.forEach((p, k) => {
    const e = 0.2; n.set(capSDF(p.x + e, p.y, p.z) - capSDF(p.x - e, p.y, p.z), capSDF(p.x, p.y + e, p.z) - capSDF(p.x, p.y - e, p.z), capSDF(p.x, p.y, p.z + e) - capSDF(p.x, p.y, p.z - e)).normalize();
    n.z -= 0.25; n.normalize();
    // higher roots make longer curls so the whole mass ends in a soft arc below the shoulders
    const top = clamp((p.y + 6) / 17, 0, 1), L = lerp(14, 28, Math.pow(top, 0.9)) * (0.88 + R() * 0.22), side = clamp(Math.abs(p.x) / 7, 0, 1);
    const lay = R(), q = p.clone().addScaledVector(n, -0.3), d = n.clone().multiplyScalar(0.62).add(new THREE.Vector3((R() - 0.5) * 0.7, -0.55, (R() - 0.5) * 0.3)).normalize(), s = L / (NODES - 1);
    for (let j = 0; j < NODES; j++) {
      rest.set([q.x * CM, q.y * CM, q.z * CM], (k * NODES + j) * 3);
      q.addScaledVector(d, s);
      const drop = 0.75 + 0.5 * (j / NODES);
      d.y -= drop; d.x = d.x * 0.62 + (R() - 0.5) * 0.10; d.z = d.z * 0.62 + (R() - 0.5) * 0.10; d.normalize();
      // keep the mass outside the neck and off the face
      const out2 = Math.hypot(q.x, q.z + 2.6), min = lerp(6.6, 7.2 + 3.2 * lay, clamp(-(q.y + 2) / 9, 0, 1)); if (q.y < 4 && out2 < min) { const f = min / (out2 || 1); q.x *= f; q.z = (q.z + 2.6) * f - 2.6; }
      if (q.y < 5 && q.z > 1.5 - side) q.z = lerp(q.z, 1.5 - side, 0.8);
    }
    info.push({ R: 0.82 + R() * 0.40, turns: L / (3.0 + R() * 1.1), phase: R() * 6.28, dir: R() < 0.5 ? 1 : -1, tone: R(), L });
  });
  const SEG = 96, RING = 12, RV = RING + 1, vc = N * (SEG + 1) * RV, A = new Float32Array(vc * 4), B = new Float32Array(vc * 4), idx = new Uint32Array(N * SEG * RING * 6);
  let a = 0, w = 0;
  for (let k = 0; k < N; k++) for (let s = 0; s <= SEG; s++) for (let q = 0; q < RV; q++) {
    const c = info[k]; A.set([s / SEG, (q / RING) * Math.PI * 2, k, c.tone], a * 4); B.set([c.R * CM, c.turns * c.dir, c.phase, c.L * CM], a * 4);
    if (s < SEG && q < RING) { const x0 = k * (SEG + 1) * RV + s * RV + q, x1 = x0 + 1, y0 = x0 + RV, y1 = x1 + RV; idx.set([x0, y0, x1, x1, y0, y1], w); w += 6; }
    a++;
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(vc * 3), 3)); g.setAttribute('cA', new THREE.BufferAttribute(A, 4)); g.setAttribute('cB', new THREE.BufferAttribute(B, 4)); g.setIndex(new THREE.BufferAttribute(idx, 1));
  const data = new Float32Array(NODES * N * 4), tex = new THREE.DataTexture(data, NODES, N, THREE.RGBAFormat, THREE.FloatType);
  const uni = { guide: { value: tex }, headC: { value: new THREE.Vector3() } };
  const COIL = '.60';
  const VP = `attribute vec4 cA,cB;uniform sampler2D guide;uniform vec3 headC;varying vec4 vC;varying vec3 vHT,vEr,vE3;varying vec2 vCo;
    vec3 gd(int i,int k){return texelFetch(guide,ivec2(clamp(i,0,${NODES - 1}),k),0).xyz;}
    void curl(out vec3 P,out vec3 Nn,out vec3 Tn){
      float t=cA.x,f=t*${NODES - 1}.;int k=int(cA.z+.5),i=int(min(floor(f),${NODES - 2}.));float u=f-float(i);
      vec3 a=gd(i-1,k),b=gd(i,k),c=gd(i+1,k),d=gd(i+2,k);if(i==0)a=b*2.-c;if(i==${NODES - 2})d=c*2.-b;
      vec3 C=.5*((2.*b)+(c-a)*u+(2.*a-5.*b+4.*c-d)*u*u+(3.*b-a-3.*c+d)*u*u*u);
      vec3 T=normalize(.5*((c-a)+2.*(2.*a-5.*b+4.*c-d)*u+3.*(3.*b-a-3.*c+d)*u*u)+1e-5);
      vec3 o=C-headC;o.y*=.2;vec3 X=normalize(cross(T,normalize(o+vec3(.0013,0.,.0007))+vec3(0.,.001,0.)));vec3 Y=cross(X,T);
      float sg=sign(cB.y),th=cB.z+cB.y*6.28318*t,open=smoothstep(0.,.14,t),R=cB.x*(.35+.65*open)*mix(1.,.80,smoothstep(.5,1.,t))*(1.-.55*smoothstep(.93,1.,t));
      vec3 er=cos(cA.y)*Y+sin(cA.y)*X,ep=(-sin(cA.y)*Y+cos(cA.y)*X)*sg;
      // one coil of hair stacked on the next: phase runs round the barrel as well as down it
      float ph=(cA.y-th)/6.28318,q=fract(ph)*2.-1.,pt=cB.w/abs(cB.y),rim=6.28318*R;
      Tn=normalize(ep*rim+T*pt);vec3 e3=cross(er,Tn);e3*=-sg*sign(dot(e3,T));
      float hw=.5*pt*rim/length(vec2(rim,pt));
      P=C+er*R*(${COIL}+(1.-${COIL})*sqrt(1.-.96*q*q));Nn=er;vEr=normalMatrix*er;vE3=normalMatrix*e3;vCo=vec2(ph,(1.-${COIL})*R/hw);}`;
  const rm = patch(new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.6, specularIntensity: 0.2, envMapIntensity: 0.7 }), {
    uniforms: uni, vPars: VP,
    vNormal: 'vec3 cp,cn,ct;curl(cp,cn,ct);objectNormal=cn;vC=vec4(cA.x,cA.y,cA.w,cA.z);vHT=normalMatrix*ct;', vBegin: 'transformed=cp;',
    fPars: 'varying vec4 vC;varying vec3 vHT,vEr,vE3;varying vec2 vCo;float cq;' + NOISE + HAIR_FRAG,
    fColor: `
      cq=fract(vCo.x)*2.-1.;float al=vC.y*1.2+vC.x*16.;
      float st=n3(vec3(cq*6.+vC.w*3.1,floor(vCo.x)*7.7,al*.5))*.35+n3(vec3(cq*21.+vC.w,floor(vCo.x)*3.3,al*.7))*.65;
      vec3 hc=mix(${HAIR_COL}*1.25,vec3(.42,.078,.015),vC.z*vC.z*.8+.2*vC.x);
      float dp=mix(.32,1.,smoothstep(0.,.42,vC.x))*mix(.52,1.,1.-pow(abs(cq),3.));
      diffuseColor.rgb=hc*mix(.62,1.32,st)*dp;
      hairShift=(st-.5)*.24;hairGlint=(.55+.9*vC.z)*dp;hairT=normalize(vHT);`,
    fNormal: 'normal=normalize(normalize(vEr)+normalize(vE3)*clamp(.96*cq/sqrt(1.-.96*cq*cq)*vCo.y,-2.2,2.2));normal=bumpN(normal,-vViewPosition,st,.0005);hairT=normalize(hairT-normal*dot(hairT,normal));', fEnd: 'outgoingLight*=mix(.6,1.,dp);', direct: HAIR_DIRECT,
  });
  const mesh2 = new THREE.Mesh(g, rm); mesh2.frustumCulled = false; mesh2.castShadow = mesh2.receiveShadow = true;
  const dm = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  dm.onBeforeCompile = (s) => { Object.assign(s.uniforms, uni); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + VP).replace('#include <begin_vertex>', '#include <begin_vertex>\nvec3 cp,cn,ct;curl(cp,cn,ct);transformed=cp;'); };
  mesh2.customDepthMaterial = dm;
  out.curls = mesh2;

  // ---- spring guides ----
  const P = new Float32Array(N * NODES * 3), V = new Float32Array(N * NODES * 3), tgt = new THREE.Vector3(), M = new THREE.Matrix4();
  let init = false;
  const eyeOff = new THREE.Vector3(...J.eye).sub(new THREE.Vector3(...J.head));
  // colliders: [centre x y z radius] spheres in world space, filled in by the dancer each frame
  out.step = (dt, headPos, headQuat, spheres, wind) => {
    M.compose(headPos, headQuat, new THREE.Vector3(1, 1, 1));
    const e = M.elements;
    uni.headC.value.copy(eyeOff).applyQuaternion(headQuat).add(headPos);
    if (init && (Math.abs(P[0] - headPos.x) > 1.5 || Math.abs(P[2] - headPos.z) > 1.5)) init = false;
    for (let k = 0; k < N; k++) for (let j = 0; j < NODES; j++) {
      const i = (k * NODES + j) * 3, x = rest[i] + eyeOff.x, y = rest[i + 1] + eyeOff.y, z = rest[i + 2] + eyeOff.z;
      const tx = e[0] * x + e[4] * y + e[8] * z + e[12], ty = e[1] * x + e[5] * y + e[9] * z + e[13], tz = e[2] * x + e[6] * y + e[10] * z + e[14];
      if (!init || j === 0) { P[i] = tx; P[i + 1] = ty; P[i + 2] = tz; V[i] = V[i + 1] = V[i + 2] = 0; continue; }
      const t = j / (NODES - 1), stiff = lerp(1600, 340, Math.pow(t, 0.6)) * (0.8 + 0.4 * info[k].tone), damp = 2 * 0.24 * Math.sqrt(stiff);
      // springier along the drop than sideways
      V[i] += ((tx - P[i]) * stiff - (V[i] - wind.x) * damp) * dt; V[i + 1] += ((ty - P[i + 1]) * stiff * 1.15 - V[i + 1] * damp) * dt; V[i + 2] += ((tz - P[i + 2]) * stiff - (V[i + 2] - wind.z) * damp) * dt;
      P[i] += V[i] * dt; P[i + 1] += V[i + 1] * dt; P[i + 2] += V[i + 2] * dt;
      { const lim = 0.02 + 0.10 * t, ex = P[i] - tx, ey = P[i + 1] - ty, ez = P[i + 2] - tz, l = Math.sqrt(ex * ex + ey * ey + ez * ez); if (l > lim) { const f = lim / l; P[i] = tx + ex * f; P[i + 1] = ty + ey * f; P[i + 2] = tz + ez * f; } }
      const rr = info[k].R * CM * 0.9;
      for (const s of spheres) { const dx = P[i] - s[0], dy = P[i + 1] - s[1], dz = P[i + 2] - s[2], q = dx * dx + dy * dy + dz * dz, m = s[3] + rr; if (q < m * m && q > 1e-8) { const l = Math.sqrt(q), f = m / l; P[i] = s[0] + dx * f; P[i + 1] = s[1] + dy * f; P[i + 2] = s[2] + dz * f; const vn = (V[i] * dx + V[i + 1] * dy + V[i + 2] * dz) / l; if (vn < 0) { V[i] -= (dx / l) * vn; V[i + 1] -= (dy / l) * vn; V[i + 2] -= (dz / l) * vn; } } }
    }
    init = true;
  };
  out.upload = () => { for (let i = 0, k = 0; i < P.length; i += 3, k += 4) { data[k] = P[i]; data[k + 1] = P[i + 1]; data[k + 2] = P[i + 2]; } tex.needsUpdate = true; };
  out.count = N;

  // ---- tiara (head space, centimetres) ----
  const T = new THREE.Group(), metal = new THREE.MeshStandardMaterial({ color: 0xffd27a, metalness: 1, roughness: 0.2, envMapIntensity: 1.5 });
  const beta = 0.50, base = [], up = [];
  const arc = (t) => { const an = t * 1.18, d = new THREE.Vector3(Math.sin(an), Math.cos(an) * Math.cos(beta), Math.cos(an) * Math.sin(beta)); const s = surf(d); return s.addScaledVector(d, 0.12); };
  for (let i = 0; i <= 60; i++) base.push(arc(i / 30 - 1));
  const tube = (pts, r, closed = false) => { const m = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, closed), Math.max(24, pts.length * 3), r, 7, closed), metal); m.castShadow = true; T.add(m); };
  tube(base, 0.2);
  const rise = new THREE.Vector3(0, 0.93, 0.37), peak = (t) => 3.5 * Math.pow(Math.cos(t * 1.5), 1.3) + 0.35, on = (t, h) => arc(t).addScaledVector(rise, h);
  tube([...Array(41)].map((_, i) => { const t = (i / 20 - 1) * 0.93; return on(t, peak(t) * (0.80 + 0.20 * Math.cos(t * 28))); }), 0.085);
  const gems = [];
  for (let i = -5; i <= 5; i++) {
    const t = i * 0.165, h = peak(t), wv = 0.068;
    tube([...Array(17)].map((_, k) => { const s = k / 16, a2 = Math.sin(s * Math.PI) * wv * (0.55 + 0.45 * s); return on(t - a2, h * 0.86 * s); }), 0.065);
    tube([...Array(17)].map((_, k) => { const s = k / 16, a2 = Math.sin(s * Math.PI) * wv * (0.55 + 0.45 * s); return on(t + a2, h * 0.86 * s); }), 0.065);
    gems.push([on(t, h * 0.50), 0.13 + h * 0.075], [on(t, h * 1.02 + 0.15), 0.12 + h * 0.055]);
  }
  for (let i = 0; i <= 44; i++) { const t = i / 22 - 1; gems.push([on(t, 0.0).add(new THREE.Vector3(0, 0.05, 0.22)), 0.15]); }
  const gg = new THREE.IcosahedronGeometry(1, 1);
  const im = new THREE.InstancedMesh(gg, new THREE.MeshPhysicalMaterial({ color: 0xf4fbff, metalness: 0.9, roughness: 0.03, flatShading: true, envMapIntensity: 2.6, iridescence: 0.6, iridescenceIOR: 1.9 }), gems.length);
  const o = new THREE.Object3D(); gems.forEach(([p, s], i) => { o.position.copy(p); o.scale.set(s, s, s * 0.8); o.rotation.set(i, i * 2.1, 0); o.updateMatrix(); im.setMatrixAt(i, o.matrix); }); T.add(im);
  out.tiara = T;
  return out;
}
