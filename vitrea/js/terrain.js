// The ground: a 2 km eroded heightfield drawn as a morphing quadtree, shaded
// from photoscanned layers, with persistent tyre tracks and footprints.
import * as THREE from 'three';
import { U, W, clamp, gunzip } from './core.js';

export const N = 2048, HALF = 1024;
let H; // Float32Array, metres
export const maps = {};

export async function decode(bytes) {
  const [hb, a, b, c] = await Promise.all([bytes.height, bytes.mapa, bytes.mapb, bytes.mapc].map(gunzip));
  const n = N * N; H = new Float32Array(n);
  const row = new Uint16Array(N);
  for (let j = 0; j < N; j++) { // undo the 2-D delta
    let acc = 0;
    for (let i = 0; i < N; i++) { const o = j * N + i; acc = (acc + (hb[o] << 8 | hb[n + o])) & 65535; row[i] = (row[i] + acc) & 65535; H[o] = row[i] / 65535 * 256 - 16; }
    if ((j & 511) === 511) await 0;
  }
  const pack = (src, S) => { const m = S * S, o = new Uint8Array(m * 4); for (let i = 0; i < m; i++) { o[i * 4] = src[i]; o[i * 4 + 1] = src[m + i]; o[i * 4 + 2] = src[2 * m + i]; o[i * 4 + 3] = src[3 * m + i]; } return o; };
  maps.a = pack(a, N); maps.b = pack(b, N / 2); maps.c = pack(c, N / 2);
  const tex = (d, S) => { const t = new THREE.DataTexture(d, S, S, THREE.RGBAFormat); t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t; };
  U.uMapA.value = tex(maps.a, N); U.uMapB.value = tex(maps.b, N / 2); U.uMapC.value = tex(maps.c, N / 2);
  const nd = new Uint16Array(n * 4), hf = THREE.DataUtils.toHalfFloat;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const o = j * N + i, l = H[j * N + Math.max(i - 1, 0)], r = H[j * N + Math.min(i + 1, N - 1)], u = H[Math.max(j - 1, 0) * N + i], d = H[Math.min(j + 1, N - 1) * N + i];
    const nx = (l - r) * .5, nz = (u - d) * .5, L = 1 / Math.sqrt(nx * nx + nz * nz + 1), lap = (l + r + u + d) * .25 - H[o];
    nd[o * 4] = hf(nx * L); nd[o * 4 + 1] = hf(nz * L); nd[o * 4 + 2] = hf(H[o]); nd[o * 4 + 3] = hf(clamp(lap, -4, 4));
  }
  const nt = new THREE.DataTexture(nd, N, N, THREE.RGBAFormat, THREE.HalfFloatType); nt.minFilter = THREE.LinearMipmapLinearFilter; nt.magFilter = THREE.LinearFilter; nt.generateMipmaps = true; nt.anisotropy = 4; nt.needsUpdate = true;
  U.uNrm.value = nt;
  const ht = new THREE.DataTexture(H, N, N, THREE.RedFormat, THREE.FloatType); ht.minFilter = ht.magFilter = THREE.LinearFilter; ht.needsUpdate = true;
  maps.heightTex = ht;
}

const w0 = (t) => (1 - t) ** 3 / 6, w1 = (t) => (3 * t ** 3 - 6 * t * t + 4) / 6, w2 = (t) => (-3 * t ** 3 + 3 * t * t + 3 * t + 1) / 6, w3 = (t) => t ** 3 / 6;
/** Ground height in metres: the same bicubic B-spline the vertex shader uses, so wheels touch what you see. */
export function height(x, z) {
  const u = clamp(x + HALF - .5, 1, N - 3), v = clamp(z + HALF - .5, 1, N - 3), i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j;
  const ax = w0(a), bx = w1(a), cx = w2(a), dx = w3(a); let s = 0;
  for (let k = -1; k < 3; k++) { const o = (j + k) * N + i; s += (H[o - 1] * ax + H[o] * bx + H[o + 1] * cx + H[o + 2] * dx) * (k < 0 ? w0(b) : k === 0 ? w1(b) : k === 1 ? w2(b) : w3(b)); }
  return s;
}
export function normal(x, z, out, e = .35) {
  const dx = height(x + e, z) - height(x - e, z), dz = height(x, z + e) - height(x, z - e);
  return out.set(-dx, 2 * e, -dz).normalize();
}
const smp = (m, S, x, z, c) => { const i = clamp((x + HALF) / 2048 * S | 0, 0, S - 1), j = clamp((z + HALF) / 2048 * S | 0, 0, S - 1); return m[(j * S + i) * 4 + c] / 255; };
export const grassAt = (x, z) => smp(maps.c, 1024, x, z, 0);
export const mossAt = (x, z) => smp(maps.c, 1024, x, z, 1);
export const crystalAt = (x, z) => smp(maps.c, 1024, x, z, 2);
export const pathAt = (x, z) => smp(maps.c, 1024, x, z, 3);
export const poolAt = (x, z) => smp(maps.a, 2048, x, z, 1);
export const slopeAt = (x, z) => { const e = 1; return Math.hypot(height(x + e, z) - height(x - e, z), height(x, z + e) - height(x, z - e)) / (2 * e); };

export const HEIGHT_GLSL = /* glsl */`
uniform highp sampler2D uH;
float hAt(vec2 p){ // bicubic B-spline from four bilinear taps
  vec2 u=p+1024.-.5; vec2 i=floor(u),f=u-i; vec2 f2=f*f,f3=f2*f;
  vec2 w0=(1.-3.*f+3.*f2-f3)/6.,w1=(4.-6.*f2+3.*f3)/6.,w3=f3/6.,w2=1.-w0-w1-w3;
  vec2 g0=w0+w1,g1=w2+w3; vec2 a=(i-.5+w1/g0+.0)/2048.,b=(i+1.5+w3/g1)/2048.;
  return mix(mix(texture2D(uH,b).r,texture2D(uH,vec2(a.x,b.y)).r,g0.x),mix(texture2D(uH,vec2(b.x,a.y)).r,texture2D(uH,a).r,g0.x),g0.y);
}
`;

// ---------------------------------------------------------------- tracks
const TR = 128; // metres covered, toroidal
export class Tracks {
  constructor() {
    this.rt = new THREE.WebGLRenderTarget(2048, 2048, { type: THREE.UnsignedByteType, format: THREE.RGBAFormat, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    this.rt.texture.wrapS = this.rt.texture.wrapT = THREE.RepeatWrapping; this.rt.texture.anisotropy = 4;
    this.cam = new THREE.OrthographicCamera(0, TR, TR, 0, -1, 1);
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    this.max = 256; this.a = new THREE.InstancedBufferAttribute(new Float32Array(this.max * 4), 4); this.b = new THREE.InstancedBufferAttribute(new Float32Array(this.max * 4), 4);
    g.setAttribute('aA', this.a); g.setAttribute('aB', this.b);
    this.mat = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, transparent: true, blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
      vertexShader: `attribute vec4 aA,aB;varying vec2 vP;varying vec4 vB;varying float vS;void main(){vP=position.xy;vB=aB;vec2 p=position.xy*aB.xy;vS=p.y+aB.w;float c=cos(aA.z),s=sin(aA.z);p=vec2(c*p.x+s*p.y,-s*p.x+c*p.y)+aA.xy;gl_Position=projectionMatrix*viewMatrix*vec4(p,0.,1.);}`,
      fragmentShader: `varying vec2 vP;varying vec4 vB;varying float vS;
        void main(){float d=0.,g=0.;
          if(vB.z<1.){ float e=1.-smoothstep(.72,1.,abs(vP.x)); float v=vS*5.+abs(vP.x)*1.7; float tr=smoothstep(.25,.4,abs(fract(v)-.5)*1.4); d=e*(.62+.38*tr)*smoothstep(1.,.55,abs(vP.y)); g=smoothstep(.75,.98,abs(vP.x))*(1.-smoothstep(.98,1.,abs(vP.x))); }
          else { vec2 q=vP; q.x*=1.+.35*smoothstep(-.2,.9,-q.y)-.18*smoothstep(.0,.5,-q.y); float r=length(q*vec2(1.25,1.)); d=smoothstep(1.,.86,r)*(.7+.3*step(.5,fract(vP.y*4.))); }
          gl_FragColor=vec4(d*fract(vB.z*.999),g*.5*fract(vB.z*.999),0.,1.);}` });
    this.mesh = new THREE.Mesh(g, this.mat); this.mesh.frustumCulled = false; this.scene = new THREE.Scene(); this.scene.add(this.mesh);
    this.clr = new THREE.Mesh(new THREE.PlaneGeometry(16, 16), new THREE.MeshBasicMaterial({ color: 0, depthTest: false, side: THREE.DoubleSide })); this.clr.position.set(8, 8, 0); this.cs = new THREE.Scene(); this.cs.add(this.clr);
    this.q = []; this.cell = null; this.fresh = true;
    U.uTrack = { value: this.rt.texture }; U.uTrackC = { value: new THREE.Vector3(0, 0, 0) };
  }
  /** kind 0 tyre, 1 boot. w/l half sizes in metres, k strength 0..1 */
  stamp(x, z, ang, w, l, kind, k, along = 0) {
    const m = (v) => ((v % TR) + TR) % TR, X = m(x), Z = m(z);
    for (const ox of X < 1 ? [0, TR] : X > TR - 1 ? [0, -TR] : [0]) for (const oz of Z < 1 ? [0, TR] : Z > TR - 1 ? [0, -TR] : [0])
      if (this.q.length < this.max) this.q.push([X + ox, Z + oz, ang, 0, w, l, kind + clamp(k, 0, .99), along]);
  }
  update(renderer, px, pz) {
    U.uTrackC.value.set(px, pz, 0);
    const cx = Math.floor(px / 16), cz = Math.floor(pz / 16), prev = renderer.getRenderTarget(), ac = renderer.autoClear;
    const moved = !this.cell || this.cell[0] !== cx || this.cell[1] !== cz;
    if (!moved && !this.q.length) return;
    renderer.setRenderTarget(this.rt); renderer.autoClear = false;
    if (this.fresh) { renderer.setClearColor(0, 1); renderer.clear(); this.fresh = false; }
    else if (moved) for (let i = cx - 4; i < cx + 4; i++) for (let j = cz - 4; j < cz + 4; j++) {
      const [ox, oz] = this.cell; if (i >= ox - 4 && i < ox + 4 && j >= oz - 4 && j < oz + 4) continue;
      const m = (v) => ((v % 8) + 8) % 8; this.clr.position.set(m(i) * 16 + 8, m(j) * 16 + 8, 0); renderer.render(this.cs, this.cam);
    }
    this.cell = [cx, cz];
    if (this.q.length) { this.q.forEach((s, i) => { this.a.setXYZW(i, s[0], s[1], s[2], s[3]); this.b.setXYZW(i, s[4], s[5], s[6], s[7]); }); this.a.needsUpdate = this.b.needsUpdate = true; this.mesh.geometry.instanceCount = this.q.length; this.q.length = 0; renderer.render(this.scene, this.cam); }
    renderer.setRenderTarget(prev); renderer.autoClear = ac;
  }
}

// ---------------------------------------------------------------- mesh
const LEAF = 16, LV = 8, GRID = 64;
export class Terrain {
  constructor(texA, texN) {
    const g = new THREE.InstancedBufferGeometry(), p = [], ix = [];
    for (let j = 0; j <= GRID; j++) for (let i = 0; i <= GRID; i++) p.push(i, 0, j);
    for (let j = 0; j < GRID; j++) for (let i = 0; i < GRID; i++) { const a = j * (GRID + 1) + i, b = a + 1, c = a + GRID + 1, d = c + 1; (i + j) & 1 ? ix.push(a, c, b, b, c, d) : ix.push(a, c, d, a, d, b); }
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(p.length).fill(1), 3)); g.setIndex(ix);
    this.inst = new THREE.InstancedBufferAttribute(new Float32Array(600 * 4), 4); g.setAttribute('aN', this.inst);
    this.ranges = Array.from({ length: LV }, (_, l) => LEAF * 2.1 * 2 ** l);
    this.uRange = { value: this.ranges }; this.uCamH = { value: 0 };
    this.texA = texA; this.texN = texN;
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .95, metalness: 0 });
    W(mat, {
      key: 'terrain', terrain: true, uniforms: { uH: { value: maps.heightTex }, uRange: this.uRange, uCamH: this.uCamH, uGA: { value: texA }, uGN: { value: texN }, uMapC: U.uMapC, uNrm: U.uNrm, uTrack: U.uTrack, uTrackC: U.uTrackC },
      vpars: `${HEIGHT_GLSL} attribute vec4 aN; uniform float uRange[${LV}]; uniform float uCamH;`,
      vert: `{ float c=aN.z/${GRID}.; vec2 g=position.xz; vec2 q=aN.xy+g*c; float d=length(vec3(q-uCam.xz,uCamH));
        float R=uRange[int(aN.w)]; float k=smoothstep(.62,.94,d/R); q-=mod(g,2.)*c*k; transformed=vec3(q.x,hAt(q),q.y);
        float r=length(q); }`,
      fpars: TERRAIN_FRAG,
      color: TERRAIN_MAIN,
      rough: 'roughnessFactor=tRough;',
      normal: 'normal=normalize((viewMatrix*vec4(tN,0.)).xyz);',
      emissive: 'totalEmissiveRadiance+=tGlow;',
    });
    this.mesh = new THREE.Mesh(g, mat); this.mesh.frustumCulled = false; this.mesh.receiveShadow = false;
    this.box = new THREE.Box3(); this.frustum = new THREE.Frustum(); this.pm = new THREE.Matrix4();
    // coarse min/max per 16 m leaf for culling
    const S = 128; this.mm = [];
    let lo = new Float32Array(S * S).fill(1e9), hi = new Float32Array(S * S).fill(-1e9);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const o = (j >> 4) * S + (i >> 4), h = H[j * N + i]; if (h < lo[o]) lo[o] = h; if (h > hi[o]) hi[o] = h; }
    this.mm.push({ lo, hi, S });
    for (let l = 1; l < LV; l++) { const P = this.mm[l - 1], s = P.S >> 1, a = new Float32Array(s * s), b = new Float32Array(s * s); for (let j = 0; j < s; j++) for (let i = 0; i < s; i++) { const q = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([x, y]) => (j * 2 + y) * P.S + i * 2 + x); a[j * s + i] = Math.min(...q.map(k => P.lo[k])); b[j * s + i] = Math.max(...q.map(k => P.hi[k])); } this.mm.push({ lo: a, hi: b, S: s }); }
  }
  setQuality(k) { for (let l = 0; l < LV; l++) this.ranges[l] = LEAF * k * 2 ** l; }
  update(cam) {
    this.frustum.setFromProjectionMatrix(this.pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    const cx = cam.position.x, cz = cam.position.z; this.uCamH.value = Math.max(0, cam.position.y - height(cx, cz)) * .8; const ch = this.uCamH.value; let n = 0;
    const rec = (l, i, j) => {
      const s = LEAF * 2 ** l, x = i * s - HALF, z = j * s - HALF, M = this.mm[l], o = j * M.S + i;
      const nx = clamp(0, x, x + s), nz = clamp(0, z, z + s); if (Math.hypot(nx, nz) > 975) return;
      this.box.min.set(x, M.lo[o] - 1, z); this.box.max.set(x + s, M.hi[o] + 1, z + s);
      if (!this.frustum.intersectsBox(this.box)) return;
      const d = Math.hypot(clamp(cx, x, x + s) - cx, clamp(cz, z, z + s) - cz, ch);
      if (l > 0 && d < this.ranges[l - 1]) { for (let b = 0; b < 2; b++) for (let a = 0; a < 2; a++) rec(l - 1, i * 2 + a, j * 2 + b); return; }
      if (n < 600) this.inst.setXYZW(n++, x, z, s, l);
    };
    rec(LV - 1, 0, 0);
    this.inst.needsUpdate = true; this.mesh.geometry.instanceCount = n; this.count = n;
  }
}

const TERRAIN_FRAG = /* glsl */`
uniform highp sampler2DArray uGA,uGN; uniform sampler2D uMapC,uTrack; uniform vec3 uTrackC;
float gTerrSun,gTerrAO,tRough; vec3 tN,tGlow;
void lay(float l,vec2 uv,vec2 dx,vec2 dy,out vec3 a,out vec3 n){ // breaks up tiling by blending two shifted copies
  float k=vn(uv*.31+l*7.)*6.; float i=floor(k),f=k-i; vec2 oa=sin(vec2(3.,7.)*(i+l)),ob=sin(vec2(3.,7.)*(i+1.+l));
  vec3 a0=textureGrad(uGA,vec3(uv+oa,l),dx,dy).rgb,a1=textureGrad(uGA,vec3(uv+ob,l),dx,dy).rgb;
  vec3 n0=textureGrad(uGN,vec3(uv+oa,l),dx,dy).rgb,n1=textureGrad(uGN,vec3(uv+ob,l),dx,dy).rgb;
  float m=smoothstep(.2,.8,f-.35*(n0.z-n1.z)); a=mix(a0,a1,m); a*=a; n=mix(n0,n1,m); n.xy=n.xy*2.-1.;
}
void one(float l,vec2 uv,vec2 dx,vec2 dy,out vec3 a,out vec3 n){a=textureGrad(uGA,vec3(uv,l),dx,dy).rgb;a*=a;n=textureGrad(uGN,vec3(uv,l),dx,dy).rgb;n.xy=n.xy*2.-1.;}
vec3 bands(vec3 p){ // sediment colours, the same everywhere at the same height
  float h=p.y+5.*vn(p.xz*.018)+1.3*vn(p.xz*.09);
  float a=vn(vec2(h*.16,3.7)),b=vn(vec2(h*.62,9.1)),c=vn(vec2(h*2.7,1.3));
  vec3 q=mix(vec3(.80,.60,.44),vec3(.93,.84,.73),smoothstep(.25,.7,a));
  q=mix(q,vec3(.60,.33,.27),smoothstep(.58,.76,b)*.85); q=mix(q,vec3(.36,.36,.46),smoothstep(.66,.84,1.-b)*.75);
  return q*mix(.72,1.08,smoothstep(.2,.55,c));
}
float caustic(vec2 p){float t=uTime*.7;vec2 q=p;float c=1.;for(int n=0;n<3;n++){float k=t*(1.-2.6/float(n+1));q=p+vec2(cos(k-q.x)+sin(k+q.y),sin(k-q.y)+cos(k+q.x));c+=1./length(vec2(p.x/(sin(q.x+k)/.006),p.y/(cos(q.y+k)/.006)));}c/=3.;return pow(abs(1.18-pow(c,1.4)),7.);}
`;

const TERRAIN_MAIN = /* glsl */`
{
  vec2 P=vWPos.xz; float R=length(P); if(R>961.5) discard;
  vec4 nh=texture2D(uNrm,(P+1024.)/2048.); vec3 Ng=normalize(vec3(nh.x,sqrt(max(0.02,1.-dot(nh.xy,nh.xy))),nh.y)); gWN=Ng;
  vec4 A=texture2D(uMapA,mapUV(vWPos)),B=texture2D(uMapB,mapUV(vWPos)),C=texture2D(uMapC,mapUV(vWPos));
  gTerrSun=mix(B.b,A.r,uDay); gTerrAO=B.r;
  float dist=length(uCam-vWPos), slope=1.-Ng.y, n1=fbm2(P*.055), n2=vn(P*.45), n3=vn(P*1.7);
  float flat_=smoothstep(.75,.12,vWPos.y)*smoothstep(-215.,-330.,P.y+(n1-.5)*60.);
  float terr=1.-smoothstep(84.,112.,length((P-vec2(430.,60.))*vec2(1.,.85))+n1*16.-8.);
  float gard=1.-smoothstep(40.,60.,length(P-vec2(318.,95.)));
  // weights
  float wR=smoothstep(.055,.16,slope+(n1-.5)*.07+(n3-.5)*.02+clamp(-nh.w,0.,.3)*.12);
  float wC=smoothstep(.20,.36,slope+(n1-.5)*.10); wR*=1.-terr*.85; wC*=1.-terr;
  float wM=C.g*smoothstep(.30,.62,n1+C.g*.35)*(1.-wR*.85);
  float wS=sat(max(C.r*.9,B.g*.75)+(n1-.5)*.9+C.b*.5)*(1.-wR);
  float wL=max(flat_*smoothstep(-2.,-.2,vWPos.y),terr);
  vec3 dPx=dFdx(vWPos),dPy=dFdy(vWPos);
  vec3 col=vec3(0.),nn=vec3(0.),a,n; float hgt=0.,ww=0.; float rgh=.93;
  float far=smoothstep(35.,220.,dist);
  // --- ground laid flat on xz, blended by each layer's own relief
  { float s=.42; vec2 uv=P*s,dx=dPx.xz*s,dy=dPy.xz*s;
    lay(0.,uv,dx,dy,a,n); float w=1.; float hh=n.z; col=a*mix(vec3(1.05,.97,.92),vec3(.90,.84,.90),n1); nn=vec3(n.xy,1.); hgt=hh;
    if(wS>.02){ lay(1.,uv*1.15,dx*1.15,dy*1.15,a,n); float k=smoothstep(0.,.22,wS*1.35+n.z*.35-hgt*.25-.42); a*=mix(vec3(1.),vec3(1.0,.72,.66),C.r); col=mix(col,a,k); nn=mix(nn,vec3(n.xy,1.),k); hgt=mix(hgt,n.z,k);}
    if(wM>.02){ lay(2.,uv*.9,dx*.9,dy*.9,a,n); float k=smoothstep(0.,.25,wM*1.4+n.z*.4-hgt*.3-.35); vec3 t=mix(vec3(.80,1.05,1.02),vec3(1.9,1.0,.80),smoothstep(.45,.75,vn(P*.12+40.))); a*=t; col=mix(col,a,k); nn=mix(nn,vec3(n.xy*1.3,1.),k); hgt=mix(hgt,n.z,k);}
    if(wL>.02){ lay(5.,uv*mix(.8,1.4,terr),dx*mix(.8,1.4,terr),dy*mix(.8,1.4,terr),a,n); float k=smoothstep(0.,.2,wL*1.3+n.z*.2-.35); a*=mix(vec3(1.02,.96,.94),vec3(1.05,.93,.80),terr*n2); col=mix(col,a,k); nn=mix(nn,vec3(n.xy*.8,1.),k); hgt=mix(hgt,n.z,k); rgh=mix(rgh,.72,k);}
    // trail: packed, paler
    col=mix(col,col*vec3(1.18,1.10,1.02)+.02,C.a*.6);
    // big slow variation keeps the distance from going flat
    col*=mix(1.,.70+.6*fbm2(P*.013+3.),.6);
  }
  tN=normalize(vec3(Ng.x+nn.x*.9*(1.-far*.6),Ng.y,Ng.z-nn.y*.9*(1.-far*.6)));
  // --- rock, projected from the sides so cliffs don't smear
  if(wR>.02){
    float s=mix(.17,.085,wC); vec3 bw=pow(abs(Ng),vec3(3.)); bw.y*=1.-wC*.8; bw/=bw.x+bw.y+bw.z; float L=wC>.5?3.:4.;
    vec3 cr=vec3(0.),nr=vec3(0.); float hr=0.;
    vec3 a0,n0;
    if(bw.x>.05){one(L,vec2(vWPos.z,vWPos.y)*s,vec2(dPx.z,dPx.y)*s,vec2(dPy.z,dPy.y)*s,a0,n0);cr+=a0*bw.x;hr+=n0.z*bw.x;nr+=vec3(0.,n0.y,n0.x)*bw.x;}
    if(bw.z>.05){one(L,vec2(vWPos.x,vWPos.y)*s,vec2(dPx.x,dPx.y)*s,vec2(dPy.x,dPy.y)*s,a0,n0);cr+=a0*bw.z;hr+=n0.z*bw.z;nr+=vec3(n0.x,n0.y,0.)*bw.z;}
    if(bw.y>.05){one(4.,vWPos.xz*s,dPx.xz*s,dPy.xz*s,a0,n0);cr+=a0*bw.y;hr+=n0.z*bw.y;nr+=vec3(n0.x,0.,-n0.y)*bw.y;}
    // a second, finer read up close
    if(dist<60.){ float s2=s*5.3; vec3 a1,n1b; vec2 q=abs(Ng.x)>abs(Ng.z)?vWPos.zy:vWPos.xy; vec2 qx=abs(Ng.x)>abs(Ng.z)?dPx.zy:dPx.xy,qy=abs(Ng.x)>abs(Ng.z)?dPy.zy:dPy.xy;
      if(Ng.y>.75){q=vWPos.xz;qx=dPx.xz;qy=dPy.xz;} one(4.,q*s2,qx*s2,qy*s2,a1,n1b); float k=smoothstep(60.,14.,dist); cr*=mix(1.,dot(a1,vec3(.33))/.24,k*.55); nr+=k*.6*(abs(Ng.x)>abs(Ng.z)?vec3(0.,n1b.y,n1b.x):vec3(n1b.x,n1b.y,0.)); }
    vec3 bc=bands(vWPos+vec3(0.,(hr-.5)*1.6,0.)); float lum=dot(cr,vec3(.3,.5,.2));
    cr=bc*mix(.35,1.5,sat(lum*1.75))*mix(vec3(1.),cr/max(lum,.02),.35);
    // ledges hold dust and moss
    float ledge=smoothstep(.55,.85,Ng.y+(hr-.5)*.4+nr.y*.25); vec3 dust=mix(col,vec3(.13,.21,.18)*(.6+n3),C.g*.8); cr=mix(cr,dust,ledge*.55*(1.-wC*.3));
    float k=smoothstep(.0,.35,wR*1.5+hr*.5-hgt*.4-.35);
    col=mix(col,cr,k); tN=normalize(mix(tN,normalize(Ng+nr*mix(1.35,.8,far)),k)); rgh=mix(rgh,.86,k);
    gTerrAO*=mix(1.,.55+.6*hr,k);
  }
  gTerrAO*=mix(1.,.62+.5*hgt,.7*(1.-far));
  // --- tyre tracks and boot prints
  float glowT=0.;
  { float dt=distance(P,uTrackC.xy); if(dt<56.){ vec2 u=P/128.; float e=1./2048.; float fd=smoothstep(56.,44.,dt)*(1.-wR); vec4 t=texture2D(uTrack,u);
      float tx=texture2D(uTrack,u+vec2(e,0.)).r-texture2D(uTrack,u-vec2(e,0.)).r, tz=texture2D(uTrack,u+vec2(0.,e)).r-texture2D(uTrack,u-vec2(0.,e)).r;
      tN=normalize(tN+vec3(tx,0.,tz)*.95*fd); col*=1.-.42*t.r*fd; col*=1.+.25*t.g*fd; glowT=t.r*fd; rgh=mix(rgh,.8,t.r*fd);} }
  // --- wet margins, shallows, travertine pools
  float wet=smoothstep(.62,.02,vWPos.y+(n1-.5)*.5)*(1.-wR*.5); col*=mix(1.,.50,wet); rgh=mix(rgh,.22,wet*.85);
  if(vWPos.y<0.&&uDay>.02&&dist<140.){ col+=col*vec3(.7,1.1,1.)*caustic(P*.9)*.55*uDay*gTerrSun*smoothstep(0.,-.5,vWPos.y); }
  float pool=smoothstep(.35,.75,A.g);
  if(pool>0.){ float dp=smoothstep(.45,1.,A.g)*(.45+.55*vn(P*.21)); vec3 wc=mix(vec3(.30,.92,.84),vec3(.008,.36,.44),dp); col=mix(col,wc,pool); rgh=mix(rgh,.05,pool);
    vec2 q=P*1.6; float t=uTime*.8; vec2 rp=vec2(vn(q+t)-vn(q+vec2(.6,0.)+t),vn(q-t)-vn(q+vec2(0.,.6)-t))*.05; tN=normalize(mix(tN,vec3(rp.x,1.,rp.y),pool)); gTerrAO=mix(gTerrAO,1.,pool); }
  else if(terr>.3){ // travertine: cream flowstone, stained where warm water runs over the lips
    float ru=smoothstep(.03,.14,slope); float ac=P.y+1.5*vn(P*.14); float st=vn(vec2(ac*1.3,vWPos.y*.35+P.x*.06))*.62+vn(vec2(ac*4.3,vWPos.y*.8+P.x*.2))*.38; float hi=vn(vec2(P.x*.5+ac*.3,vWPos.y*3.));
    vec3 tv=mix(vec3(.90,.80,.66),vec3(.74,.36,.14),smoothstep(.44,.78,st)); tv=mix(tv,vec3(.22,.42,.34),smoothstep(.58,.85,vn(P*.10+31.))*.65); tv=mix(tv,vec3(.95,.92,.88),smoothstep(.42,.2,st)*.75);
    float mi=vn3(vWPos*vec3(7.,16.,7.)),m2=vn3(vWPos*vec3(2.1,6.,2.1)); col=mix(col,tv*(.70+.35*st)*(.80+.2*hi+.2*mix(.5,mi,1.-far)+.16*m2),terr*ru*.95); tN=normalize(tN+vec3(mi-.5,m2-.5,.5-mi)*.45*ru*terr*(1.-far)); float e2=.35; float sx=vn(vec2((ac+e2)*4.3,vWPos.y*.8+P.x*.2))-vn(vec2((ac-e2)*4.3,vWPos.y*.8+P.x*.2)); tN=normalize(mix(tN,Ng,terr*ru*.7)+vec3(0.,(hi-.5)*.35,-sx*.55)*ru*(1.-far*.8)); rgh=mix(rgh,.30+.3*st,terr*max(ru,smoothstep(.4,.8,n2)*.6)); }
  // --- after dark: threads of living light in the moss, and in every track you leave
  tGlow=vec3(0.);
  if(uGlow>.001){ float v=1.-abs(vn(P*.55+vn(P*.21)*3.)*2.-1.); v=pow(v,14.); float v2=pow(1.-abs(vn(P*1.7+9.)*2.-1.),10.);
    float ring=uWave.w*exp(-pow((length(P-uWave.xy)-uWave.z)*.09,2.));
    float pulse=.55+.45*sin(uTime*.9-length(P)*.06+n1*8.);
    float live=sat(C.g*1.0+C.r*.35+.08)*(1.-wR*.8)*smoothstep(-.1,.4,vWPos.y);
    tGlow+=vec3(.05,.85,.70)*(v*.55+v2*.16)*live*pulse*uGlow*1.05*(1.-far*.45);
    float wv=pow(vn(P*.07-uTime*vec2(.35,.2)),2.); tGlow+=mix(vec3(.05,.75,.72),vec3(1.,.42,.16),smoothstep(.55,.8,vn(P*.021+5.))*.8)*C.r*uGlow*(.03+.55*wv)*smoothstep(30.,240.,length(vWPos-uCam))*.62;
    tGlow+=vec3(.08,.9,.75)*ring*(.26+v*1.6)*(live+.12);
    tGlow+=vec3(.10,1.,.82)*glowT*.55*uGlow; 
    if(pool>0.) tGlow+=vec3(.03,.55,.60)*pool*uGlow*(.16+.22*pow(vn(P*.8+uTime*.15),3.)); }
  tRough=rgh; diffuseColor.rgb=clamp(col,0.,1.2);
}
`;
