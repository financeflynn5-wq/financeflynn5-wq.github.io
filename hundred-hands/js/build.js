// Geometry builder + the one "world" material that textures every static thing in town from a texture array.
import * as THREE from 'three';
import { patch, WORLDPOS } from './engine.js';
import { image } from './load.js';

export const L = { plaster: 0, chipped: 1, brick: 2, block: 3, cobble: 4, plaza: 5, paving: 6, roof: 7, roof2: 8, plank: 9, dark: 10, grass: 11, sand: 12, rock: 13, bark: 14, linen: 15 };
const SCALE = [3, 2.4, 1.7, 2.6, 2.1, 2.8, 2.2, 2.0, 2.2, 1.5, 1.8, 3.2, 3, 7, 1.4, .8];
export const rng = s => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const _c = new THREE.Color(), _v = new THREE.Vector3(), _n = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3();
const lin = new Map(); export const col = h => { if (Array.isArray(h)) return h; let c = lin.get(h); if (!c) { _c.set(h); lin.set(h, c = [_c.r, _c.g, _c.b]); } return c; };

export class Builder {
  constructor() { this.p = []; this.n = []; this.uv = []; this.c = []; this.l = []; this.i = []; this.m = new THREE.Matrix4(); this.st = []; }
  push(m) { this.st.push(this.m.clone()); this.m.multiply(m); return this; }
  pop() { this.m.copy(this.st.pop()); return this; }
  at(x, y, z, ry = 0, s = 1) { return this.push(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)), new THREE.Vector3(s, s, s))); }
  rot(x, y, z) { return this.push(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(x, y, z))); }
  v(p, n, u, v, o) { _v.set(p[0], p[1], p[2]).applyMatrix4(this.m); this.p.push(_v.x, _v.y, _v.z); _n.set(n[0], n[1], n[2]).transformDirection(this.m); this.n.push(_n.x, _n.y, _n.z); this.uv.push(u, v); const c = col(o.c ?? '#fff'), k = o.k ?? 1; this.c.push(c[0] * k, c[1] * k, c[2] * k, o.w ?? 0); this.l.push(o.l ?? 0, o.metal ?? 0); return this.p.length / 3 - 1; }
  quad(a, b, c, d, o = {}) { // counter-clockwise; uv in metres along ab / ad
    _a.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]); _b.set(d[0] - a[0], d[1] - a[1], d[2] - a[2]); const w = _a.length(), h = _b.length(); _a.cross(_b).normalize(); if (!_a.lengthSq()) { _a.set(c[0] - b[0], c[1] - b[1], c[2] - b[2]).cross(_b).normalize(); } const n = o.n ?? [_a.x, _a.y, _a.z], u = o.u ?? 0, v = o.v ?? 0;
    const i = this.v(a, n, u, v, o); if (o.rot) { this.v(b, n, u, v + w, o); this.v(c, n, u + h, v + w, o); this.v(d, n, u + h, v, o); } else { this.v(b, n, u + w, v, o); this.v(c, n, u + w, v + h, o); this.v(d, n, u, v + h, o); } this.i.push(i, i + 1, i + 2, i, i + 2, i + 3); return this; }
  tri(a, b, c, o = {}) { _a.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]); _b.set(c[0] - a[0], c[1] - a[1], c[2] - a[2]); _a.cross(_b).normalize(); const n = [_a.x, _a.y, _a.z], P = Math.abs(n[0]) > .7 ? p => [p[2], p[1]] : Math.abs(n[1]) > .7 ? p => [p[0], p[2]] : p => [p[0], p[1]]; const i = this.v(a, n, ...P(a), o); this.v(b, n, ...P(b), o); this.v(c, n, ...P(c), o); this.i.push(i, i + 1, i + 2); return this; }
  box(x0, y0, z0, x1, y1, z1, o = {}) { const s = o.skip ?? ''; const f = { u: x0, v: y0, ...o };
    if (!s.includes('f')) this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], f); if (!s.includes('b')) this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], f);
    f.u = z0; if (!s.includes('r')) this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], f); if (!s.includes('l')) this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], f);
    f.u = x0; f.v = z0; if (!s.includes('t')) this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], f); if (!s.includes('d')) this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], f); return this; }
  lathe(prof, seg = 24, o = {}, arc = Math.PI * 2, a0 = 0) { let v = 0; for (let j = 0; j < prof.length - 1; j++) { const [r0, y0] = prof[j], [r1, y1] = prof[j + 1], len = Math.hypot(r1 - r0, y1 - y0); if (len < 1e-5) continue; const ny = -(r1 - r0) / len, nr = (y1 - y0) / len; const R = Math.max(r0, r1);
      for (let i = 0; i <= seg; i++) { const a = a0 + arc * i / seg, c = Math.cos(a), s = Math.sin(a), n = [c * nr, ny, s * nr]; const k = this.v([r0 * c, y0, r0 * s], n, arc * R * i / seg, v, o); this.v([r1 * c, y1, r1 * s], n, arc * R * i / seg, v + len, o); if (i < seg) this.i.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); } v += len; } return this; }
  tube(pts, r, seg = 6, o = {}) { const P = pts.map(p => new THREE.Vector3(...p)), rr = i => Array.isArray(r) ? r[i] : r; let N = new THREE.Vector3(0, 1, 0), first = this.p.length / 3, u = 0; const T = new THREE.Vector3(), Bn = new THREE.Vector3();
    P.forEach((p, i) => { T.copy(P[Math.min(i + 1, P.length - 1)]).sub(P[Math.max(i - 1, 0)]).normalize(); if (i === 0 && Math.abs(T.y) > .9) N.set(1, 0, 0); Bn.crossVectors(T, N).normalize(); N.crossVectors(Bn, T).normalize(); if (i) u += p.distanceTo(P[i - 1]);
      for (let j = 0; j <= seg; j++) { const a = j / seg * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), n = [N.x * c + Bn.x * s, N.y * c + Bn.y * s, N.z * c + Bn.z * s], R = rr(i); this.v([p.x + n[0] * R, p.y + n[1] * R, p.z + n[2] * R], n, j / seg * 6.283 * R, u, o); } });
    for (let i = 0; i < P.length - 1; i++) for (let j = 0; j < seg; j++) { const a = first + i * (seg + 1) + j, b = a + seg + 1; this.i.push(a, a + 1, b, a + 1, b + 1, b); } return this; }
  geometry() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2)); g.setAttribute('aTint', new THREE.Float32BufferAttribute(this.c, 4)); g.setAttribute('aL', new THREE.Float32BufferAttribute(this.l, 2)); g.setIndex(this.i); g.computeBoundingSphere(); return g; }
}

export async function worldTextures(size) { // two texture arrays: colour, and packed normal.xy + roughness
  const N = 16, D = new Uint8Array(size * size * 4 * N), R = new Uint8Array(size * size * 4 * N); const cv = document.createElement('canvas'); cv.width = cv.height = size; const cx = cv.getContext('2d', { willReadFrequently: true });
  await Promise.all(Array.from({ length: N }, (_, i) => Promise.all(['d', 'n'].map(k => image(`img/w${String(i).padStart(2, '0')}${k}.webp`))).then(im => im.forEach((m, k) => { cx.drawImage(m, 0, 0, size, size); (k ? R : D).set(cx.getImageData(0, 0, size, size).data, i * size * size * 4); }))));
  return [D, R].map((d, k) => { const t = new THREE.DataArrayTexture(d, size, size, N); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 8; if (!k) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t; });
}
export const NOISE = /* glsl */`
float h21(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ return vn(p)*.5+vn(p*2.03+7.1)*.25+vn(p*4.1+3.7)*.125+vn(p*8.3)*.0625; }`;
export function worldMaterial([diff, nrm], fade) { // fade: thins out right in front of the camera
  const scale = `const float SC[16]=float[16](${SCALE.map(s => (1 / s).toFixed(4)).join(',')});`;
  return patch(new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 }), {
    key: fade ? 'worldf' : 'world', uniforms: { uDA: { value: diff }, uNA: { value: nrm } },
    vertPars: 'attribute vec4 aTint; attribute vec2 aL; varying vec4 vTint; varying vec2 vMUv; flat varying float vLay; varying float vMetal; varying vec3 vWN;',
    vert: { '#include <begin_vertex>': '#include <begin_vertex>\n vTint=aTint; vMUv=uv; vLay=aL.x; vMetal=aL.y; vWN=normalize(mat3(modelMatrix)*normal);' },
    fragPars: 'uniform highp sampler2DArray uDA; uniform highp sampler2DArray uNA; varying vec4 vTint; varying vec2 vMUv; flat varying float vLay; varying float vMetal; varying vec3 vWN;' + scale + NOISE + 'vec3 gN; float gR; float gP;',
    frag: {
      '#include <map_fragment>': /* glsl */`
        ${fade ? 'float nd=length(vViewPosition); if(nd<9.&&fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))>smoothstep(4.,9.,nd)) discard;' : ''} int ly=int(vLay+.5); vec3 wp=${WORLDPOS}; vec2 uvm=vMUv*SC[ly]; vec4 dC=texture(uDA,vec3(uvm,vLay)); vec3 nr=texture(uNA,vec3(uvm,vLay)).rgb; vec3 tint=vTint.rgb; gP=0.;
        float up=step(.6,vWN.y);
        if(ly==0){ // plaster: big soft tone shifts, damp rise, streaks, chips that show the coat below
          vec2 wq=vec2(wp.x+wp.z,wp.y); float n1=fbm(wq*.33), n2=fbm(wq*1.7+9.); vec3 t2=tint*mix(.80,1.16,n1); 
          float streak=fbm(vec2(wq.x*3.1,wq.y*.22)); t2*=mix(1.,.86,smoothstep(.45,.75,streak)*.7);
          float damp=smoothstep(1.7,0.,wp.y+n2*1.4)*vTint.a; t2=mix(t2,t2*vec3(.60,.58,.52),damp*.8);
          float chip=smoothstep(.68,.715,fbm(wq*.7+23.)+n2*.14+damp*.10); float edge=smoothstep(.65,.69,fbm(wq*.7+23.)+n2*.14+damp*.10)-chip;
          vec2 uv2=wq/1.7; vec4 d2=texture(uDA,vec3(uv2,2.)); vec3 r2=texture(uNA,vec3(uv2,2.)).rgb; chip*=step(.01,vTint.a);
          dC.rgb=mix(dC.rgb*t2*1.18*(1.+edge*.18),d2.rgb*vec3(.80,.72,.64),chip); nr=mix(nr,r2,chip); tint=vec3(1.); }
        else if(ly==4||ly==5||ly==6){ float n1=fbm(wp.xz*.16), n2=fbm(wp.xz*1.1+5.); tint*=mix(.78,1.18,n1)*mix(.9,1.08,n2); if(up>.5){ vec4 d2=texture(uDA,vec3(uvm.yx*.37+.3,vLay)); dC.rgb*=mix(vec3(1.),d2.rgb/max(dot(d2.rgb,vec3(.333)),.02)*.9,.35);
            float pud=smoothstep(.66,.78,fbm(wp.xz*.23+41.)+.12*vn(wp.xz*2.)-.02); pud*=vTint.a; gP=pud; dC.rgb*=mix(1.,.52,pud); nr.b=mix(nr.b,.10,pud); nr.rg=mix(nr.rg,vec2(.5),pud*.88); } }
        else if(ly==7||ly==8){ float n1=fbm(wp.xz*.5+wp.y*.3); tint*=mix(.72,1.22,n1); float moss=smoothstep(.55,.75,fbm(wp.xz*.8+31.+wp.y))*vTint.a; dC.rgb=mix(dC.rgb,dC.rgb*vec3(.62,.70,.36),moss); }
        else if(ly==2||ly==3){ float n1=fbm(vec2(wp.x+wp.z,wp.y)*.4); tint*=mix(.80,1.14,n1); tint*=mix(1.,.66,smoothstep(1.4,0.,wp.y)*vTint.a); }
        dC.rgb*=tint; gN=nr; gR=nr.b; diffuseColor.rgb*=dC.rgb;`,
      '#include <roughnessmap_fragment>': 'float roughnessFactor=mix(clamp(gR,.08,1.),.42,vMetal);',
      '#include <metalnessmap_fragment>': 'float metalnessFactor=vMetal*.85;',
      '#include <normal_fragment_maps>': /* glsl */`{ vec3 q0=dFdx(-vViewPosition), q1=dFdy(-vViewPosition); vec2 s0=dFdx(vMUv), s1=dFdy(vMUv); vec3 N=normal; vec3 q1p=cross(q1,N), q0p=cross(N,q0); vec3 T=q1p*s0.x+q0p*s1.x, B=q1p*s0.y+q0p*s1.y; float dt=max(dot(T,T),dot(B,B)); float sc=dt==0.?0.:inversesqrt(dt); vec2 mn=(gN.xy*2.-1.)*(vMetal>.5?.2:1.15); normal=normalize(T*sc*mn.x+B*sc*mn.y+N); }`,
    },
  });
}
