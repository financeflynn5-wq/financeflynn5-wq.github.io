// Loads the sculpted meshes and gives them skin: photoscanned micro-detail
// projected in rest pose, painted colour, baked occlusion, and night glow.
import * as THREE from 'three';
import { U, W, depthOf, gunzip } from './core.js';

const LIB = {};
export async function loadModels(bytes) {
  const u8 = await gunzip(bytes), dv = new DataView(u8.buffer, u8.byteOffset), jl = dv.getUint32(0, true), base = dv.getUint32(4, true);
  const head = JSON.parse(new TextDecoder().decode(u8.subarray(8, 8 + jl))); const buf = u8.byteOffset % 4 ? u8.slice().buffer : u8.buffer, B0 = (u8.byteOffset % 4 ? 0 : u8.byteOffset) + base;
  for (const [name, m] of Object.entries(head)) LIB[name] = { bones: m.bones, geo: m.lods.map((g) => {
    const P = new Uint16Array(buf, B0 + g.p, g.n * 4), pos = new Float32Array(g.n * 3), N = new Int8Array(buf, B0 + g.nr, g.n * 4), nor = new Float32Array(g.n * 3), mt = new Float32Array(g.n);
    for (let v = 0; v < g.n; v++) { for (let i = 0; i < 3; i++) { pos[v * 3 + i] = g.lo[i] + P[v * 4 + i] / 65535 * g.sc; nor[v * 3 + i] = N[v * 4 + i] / 127; } mt[v] = N[v * 4 + 3] / 127; }
    const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.BufferAttribute(pos, 3)); G.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); G.setAttribute('aCol', new THREE.BufferAttribute(new Uint8Array(buf, B0 + g.c, g.n * 4), 4, true)); G.setAttribute('aMt', new THREE.BufferAttribute(mt, 1));
    if (g.bi != null) { G.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint8Array(buf, B0 + g.bi, g.n * 4), 4)); G.setAttribute('skinWeight', new THREE.BufferAttribute(new Uint8Array(buf, B0 + g.bw, g.n * 4), 4, true)); }
    G.setIndex(new THREE.BufferAttribute(g.i32 ? new Uint32Array(buf, B0 + g.i, g.ni) : new Uint16Array(buf, B0 + g.i, g.ni), 1)); G.computeBoundingSphere(); return G;
  }) };
}
export const geo = (n, lod = 0) => LIB[n].geo[Math.min(lod, LIB[n].geo.length - 1)];

export const TRI = /* glsl */`
uniform highp sampler2DArray uDet;
// returns world-ish normal offset (in the space of n) and brightness from a projected detail layer
vec3 triN(vec3 p,vec3 n,float s,float l,out float lum){ vec3 w=pow(abs(n),vec3(4.));w/=w.x+w.y+w.z; vec3 a=texture(uDet,vec3(p.zy*s,l)).rgb,b=texture(uDet,vec3(p.xz*s,l)).rgb,c=texture(uDet,vec3(p.xy*s,l)).rgb; lum=a.z*w.x+b.z*w.y+c.z*w.z; vec2 A=a.xy*2.-1.,B=b.xy*2.-1.,C=c.xy*2.-1.; return vec3(0.,A.y,A.x)*w.x+vec3(B.x,0.,B.y)*w.y+vec3(C.x,C.y,0.)*w.z; }
`;
/** skin: {key, layer, scale, bump, rough, glow (GLSL vec3 for mt==1), fuzz} */
export function skinMat(o) {
  const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, envMapIntensity: o.env ?? 1, side: o.side ?? THREE.FrontSide });
  const opt = { key: 'sk' + o.key, uniforms: { uDet: U.uDet, ...(o.uniforms || {}) },
    vpars: `attribute vec4 aCol;attribute float aMt;varying vec4 vCol;varying float vMt;varying vec3 vRest,vRN;${o.vpars || ''}`, vnorm: 'vCol=aCol;vMt=aMt;vRest=position;vRN=normal;', vert: o.vert || '', vworld: o.vworld || '',
    fpars: `varying vec4 vCol;varying float vMt;varying vec3 vRest,vRN;float dl;vec3 dn;${TRI}${o.fpars || ''}`,
    color: `dn=triN(vRest,normalize(vRN),${o.scale.toFixed(3)},${o.layer.toFixed(1)},dl); diffuseColor.rgb=vCol.rgb*vCol.rgb*mix(1.,dl*2.,${(o.lum ?? .5).toFixed(2)}); ${o.color || ''}`,
    normal: `{ vec3 q=normalize(vRN); vec3 off=dn-q*dot(dn,q); /* carry the rest-pose bump over to the posed normal */ vec3 up=abs(q.y)<.95?vec3(0.,1.,0.):vec3(1.,0.,0.); vec3 t=normalize(cross(up,q)),b=cross(q,t); vec3 gx=dFdx(vRest),gy=dFdy(vRest); vec3 vx=dFdx(vViewPosition),vy=dFdy(vViewPosition); float a1=dot(off,gx),a2=dot(off,gy); vec3 r1=cross(vy,normal),r2=cross(normal,vx); float dt=dot(vx,r1); vec3 g=sign(dt)*(a1*r1+a2*r2); normal=normalize(normal+g/(abs(dt)+1e-9)*${(o.bump ?? .6).toFixed(2)}*-1.*step(1e-12,abs(dt))); }`,
    rough: `roughnessFactor=${o.rough || '.72'};`, metal: o.metal ? `metalnessFactor=${o.metal};` : '',
    emissive: o.glow ? `totalEmissiveRadiance+=${o.glow};` : '', trans: o.trans, noground: o.noground,
    end: o.end || '' };
  W(m, opt); const lf = m.onBeforeCompile; m.onBeforeCompile = (s) => { lf(s); s.fragmentShader = s.fragmentShader.replace('reflectedLight.indirectDiffuse*=ao*ao;', 'reflectedLight.indirectDiffuse*=ao*ao*vCol.a; reflectedLight.indirectSpecular*=smoothstep(0.,.8,vCol.a); reflectedLight.directDiffuse*=mix(.55,1.,smoothstep(.05,.5,vCol.a));'); };
  m.userData.opt = opt; return m;
}
/** A posable copy: {mesh, bones:{name:Bone}, rest:{name:Vector3 world rest position}} */
export function rig(name, mat, lod = 0) {
  const L = LIB[name], bones = L.bones.map((b) => { const x = new THREE.Bone(); x.name = b.name; return x; }), map = {}, rest = {};
  L.bones.forEach((b, i) => { const p = b.parent < 0 ? [0, 0, 0] : L.bones[b.parent].pos; bones[i].position.set(b.pos[0] - p[0], b.pos[1] - p[1], b.pos[2] - p[2]); if (b.parent >= 0) bones[b.parent].add(bones[i]); map[b.name] = bones[i]; rest[b.name] = new THREE.Vector3(...b.pos); });
  const root = new THREE.Group(); root.add(bones[0]); const sk = new THREE.Skeleton(bones, L.bones.map((b) => new THREE.Matrix4().makeTranslation(-b.pos[0], -b.pos[1], -b.pos[2])));
  const lods = L.geo.map((g) => { const m = new THREE.SkinnedMesh(g, mat); m.bind(sk, new THREE.Matrix4()); m.frustumCulled = false; m.visible = false; root.add(m); return m; }); lods[lod].visible = true;
  return { root, bones: map, rest, lods, sk, lod, setLod(i) { i = Math.min(i, lods.length - 1); if (i !== this.lod) { lods[this.lod].visible = false; lods[i].visible = true; this.lod = i; } } };
}
export const MAT = {};
export function makeSkins() {
  MAT.strider = skinMat({ key: 'str', layer: 2, scale: 1.5, bump: 1.1, lum: .45, rough: 'mix(.62,.86,smoothstep(.4,.6,vMt))-.18*dl', glow: `vec3(1.,.62,.25)*smoothstep(.8,1.,vMt)*(.35+2.6*uGlow*(.75+.25*sin(uTime*1.3+vWPos.x)))+vec3(.15,.85,1.)*smoothstep(.02,.2,vMt)*step(vMt,.35)*uGlow*(1.1+.9*sin(vRest.z*3.-uTime*2.))` });
  MAT.tiller = skinMat({ key: 'til', layer: 1, scale: 6, bump: .5, lum: .5, rough: '.82', color: `if(vRest.y>.972&&vMt<.2){ vec2 hp=vRest.xz-vec2(0.,.025); float hr=length(hp),ha=atan(hp.x,hp.y); float n=floor(hr*46.); float sp=fract(hr*46.); float br=fract(ha*(10.+n*2.2)/6.2831+n*.5); float wv=(.55+.45*sin(br*6.2831))*smoothstep(0.,.25,sp)*smoothstep(1.,.75,sp); diffuseColor.rgb*=mix(1.,.45+.95*wv,.85)*mix(.85,1.1,h11(n)); }`, glow: `vec3(1.,.50,.14)*smoothstep(.8,1.,vMt)*(.5+3.2*uGlow)` });
  MAT.slink = skinMat({ key: 'sli', layer: 2, scale: 3.2, bump: .9, lum: .5, rough: 'mix(.34,.12,smoothstep(.3,.5,vMt))', glow: `vec3(.1,.7,1.)*(smoothstep(.05,.3,vMt)*(.10+1.8*uGlow))`, trans: 'vec3(.1,.6,.8)*smoothstep(.38,.42,vMt)' });
  MAT.pip = skinMat({ key: 'pip', layer: 1, scale: 9, bump: .4, lum: .3, rough: '.9', trans: 'vec3(.9,.35,.2)*smoothstep(.34,.40,vRest.y)*.7' });
  MAT.astro = skinMat({ key: 'ast', layer: 1, scale: 7.5, bump: .55, lum: .35, rough: 'mix(.86,mix(.42,.30,smoothstep(.7,1.,vMt)),smoothstep(.3,.5,vMt))', metal: 'smoothstep(.7,1.,vMt)*.9', color: 'if(vMt>.3) diffuseColor.rgb=mix(diffuseColor.rgb,vCol.rgb*vCol.rgb,.8);' });
}
export const ROCK = { // shared by boulders, arches and hoodoos; matches the cliffs
  fpars: `uniform highp sampler2DArray uGA,uGN; float rR; vec3 rN;
  vec3 bands(vec3 p){ float h=p.y+5.*vn(p.xz*.018)+1.3*vn(p.xz*.09); float a=vn(vec2(h*.16,3.7)),b=vn(vec2(h*.62,9.1)),c=vn(vec2(h*2.7,1.3)); vec3 q=mix(vec3(.80,.60,.44),vec3(.93,.84,.73),smoothstep(.25,.7,a)); q=mix(q,vec3(.60,.33,.27),smoothstep(.58,.76,b)*.85); q=mix(q,vec3(.36,.36,.46),smoothstep(.66,.84,1.-b)*.75); return q*mix(.72,1.08,smoothstep(.2,.55,c)); }
  void rock(vec3 p,vec3 n,float s,float L,out vec3 c,out vec3 dn,out float h){ vec3 w=pow(abs(n),vec3(4.));w/=w.x+w.y+w.z; vec3 a=texture(uGA,vec3(p.zy*s,L)).rgb,b=texture(uGA,vec3(p.xz*s,4.)).rgb,d=texture(uGA,vec3(p.xy*s,L)).rgb; vec3 A=texture(uGN,vec3(p.zy*s,L)).rgb,B=texture(uGN,vec3(p.xz*s,4.)).rgb,D=texture(uGN,vec3(p.xy*s,L)).rgb; c=a*a*w.x+b*b*w.y+d*d*w.z; h=A.z*w.x+B.z*w.y+D.z*w.z; A.xy=A.xy*2.-1.;B.xy=B.xy*2.-1.;D.xy=D.xy*2.-1.; dn=vec3(0.,A.y,A.x)*w.x+vec3(B.x,0.,-B.y)*w.y+vec3(D.x,D.y,0.)*w.z; }`,
};
export function rockMat(ga, gn, o = {}) {
  const m = new THREE.MeshStandardMaterial({ roughness: .9 }); const opt = { key: 'rock' + (o.key || ''), uniforms: { uGA: { value: ga }, uGN: { value: gn }, uMapC: U.uMapC }, vpars: 'attribute vec4 aCol;varying float vAO;', vnorm: 'vAO=aCol.a;', fpars: `varying float vAO;uniform sampler2D uMapC;${ROCK.fpars}`,
    color: `{ vec3 c,d,c2,d2;float h,h2; float s=${(o.scale ?? .33).toFixed(3)}; rock(vWPos,gWN,s,${o.layer ?? 4}.,c,d,h); rock(vWPos,gWN,s*4.7,4.,c2,d2,h2); float l=dot(c,vec3(.3,.5,.2))*mix(1.,dot(c2,vec3(.33))/.24,.5); vec3 b=bands(vWPos+vec3(0.,h*1.2,0.)); vec3 q=b*mix(.30,1.45,sat(l*1.8)); rN=normalize(gWN+d*1.15+d2*.5);
      float top=smoothstep(.45,.85,rN.y+(h-.5)*.5); vec4 C=texture2D(uMapC,mapUV(vWPos)); vec3 moss=mix(vec3(.050,.105,.095),vec3(.34,.15,.09),smoothstep(.45,.7,vn(vWPos.xz*.6)))*(.5+h2); q=mix(q,moss,top*sat(C.g*1.1+.18)*${(o.moss ?? 1).toFixed(2)}); float gd=vWPos.y-gHeight(vWPos.xz); q=mix(q,vec3(.42,.27,.18)*(.6+.5*h),smoothstep(.5,-.05,gd+(h-.5)*.3)*.7); rR=.88-.2*h2*(1.-top); diffuseColor.rgb=q; }`,
    normal: 'normal=normalize((viewMatrix*vec4(rN,0.)).xyz);', rough: 'roughnessFactor=rR;', emissive: `if(uGlow>.001){ float v=pow(1.-abs(vn(vWPos.xz*1.3+vWPos.y*1.1)*2.-1.),12.); totalEmissiveRadiance+=vec3(.05,.8,.7)*v*uGlow*.35*smoothstep(.2,.8,gWN.y+.4); }` };
  W(m, opt); const lf = m.onBeforeCompile; m.onBeforeCompile = (s) => { lf(s); s.fragmentShader = s.fragmentShader.replace('reflectedLight.indirectDiffuse*=ao*ao;', 'reflectedLight.indirectDiffuse*=ao*ao*vAO*vAO; reflectedLight.indirectSpecular*=vAO; reflectedLight.directDiffuse*=mix(.6,1.,smoothstep(.1,.6,vAO));'); }; m.userData.opt = opt; return m;
}
export { depthOf };
