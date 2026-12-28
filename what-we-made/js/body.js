// Skins the rig on the GPU. One fragment pass writes position, normal, rest
// coordinates and surface masks for every vertex; the visible mesh, its shadow
// and its fur all read from those textures.
import * as THREE from 'three';
import { PATCHES, NT, MAXSEG, MAXBIN, NBINS } from './rig.js';

const W = 512;

const SDF = /* glsl */`
precision highp float; precision highp int; precision highp sampler2D;
uniform sampler2D tSeg, tBin, tRow, tInfo;
uniform vec3 uHc, uHs; uniform float uClothT, uEr; uniform vec3 uE0, uE1;
#define SEG(i,j) texelFetch(tSeg, ivec2(j,i), 0)
float smin(float a, float b, float k){ float h=max(k-abs(a-b),0.)/k; return min(a,b)-h*h*k*.25; }
float ellip(vec3 v, vec3 r){ vec3 q=v/r; float a=length(q), b=length(q/r); return a*(a-1.)/max(b,1e-5); }
float fold(float D, float d, vec4 K){
  if(K.y>0.) return smin(D,d,K.x);
  if(K.y>-1.5) return -smin(-D,d,K.x);
  float g=1.-smoothstep(0.,K.x,d); return D+g*K.z;
}
float map(vec3 p, int bin){
  float D=1e3, cid=-1., Ws=0., m=0., kk=0.; vec3 V=vec3(0.), R=vec3(0.); vec4 K=vec4(1.);
  vec3 pm=p-2.*min(0.,dot(p-uHc,uHs))*uHs;
  for(int n=0;n<${MAXBIN};n++){
    int i=int(texelFetch(tBin,ivec2(n,bin),0).x); if(i<0) break;
    vec4 a=SEG(i,0), z=SEG(i,1), x=SEG(i,2), r=SEG(i,3), c=SEG(i,4);
    if(z.w!=cid){ if(cid>=0.){ K.x=kk/Ws; D=fold(D,ellip(V/Ws,R/Ws),K); } cid=z.w; Ws=0.; m=0.; kk=0.; V=vec3(0.); R=vec3(0.); K=SEG(i,5); }
    vec3 q=(x.w<0.?pm:p)-a.xyz; vec3 l=vec3(dot(q,x.xyz),dot(q,cross(z.xyz,x.xyz)),dot(q,z.xyz));
    float t=clamp(l.z/a.w,0.,1.), e=l.z-t*a.w, b=abs(x.w), d2=dot(l.xy,l.xy)+e*e, w;
    if(Ws==0.){ m=d2; w=1.; } else if(d2<m){ float s=exp(-b*(m-d2)); Ws*=s; V*=s; R*=s; kk*=s; m=d2; w=1.; } else w=exp(-b*(d2-m));
    Ws+=w; V+=w*vec3(l.xy,e*(e<0.?c.x:c.y)); R+=w*vec3(mix(r.xy,r.zw,t),e<0.?c.z:c.w); vec2 k5=SEG(i,5).xw; kk+=w*mix(k5.x,k5.y,t);
  }
  if(cid>=0.){ K.x=kk/Ws; D=fold(D,ellip(V/Ws,R/Ws),K); }
  return D;
}`;

const SKIN_FS = SDF + /* glsl */`
layout(location=0) out vec4 oPos; layout(location=1) out vec4 oNor; layout(location=2) out vec4 oRest; layout(location=3) out vec4 oMask; layout(location=4) out vec4 oTech;
void attrs(vec3 p, int bin, out vec4 rest, out vec4 mask, out vec4 tech){
  float cid=-1., Ws=0., m=0., T=0., k=0., op=1.; vec3 V=vec3(0.),R=vec3(0.),Q=vec3(0.); vec4 M=vec4(0.);
  vec3 pm=p-2.*min(0.,dot(p-uHc,uHs))*uHs; rest=vec4(0.); mask=vec4(0.); tech=vec4(0.); float dr=0., tq=0., tb=1e3, t2=1e3, rs=0., al=0., reg=0.;
  for(int n=0;n<=${MAXBIN};n++){
    int i=n<${MAXBIN}?int(texelFetch(tBin,ivec2(n,bin),0).x):-1; vec4 z=i<0?vec4(-5.):SEG(i,1);
    if(z.w!=cid){
      if(cid>=0.&&op>0.){ float d=ellip(V/Ws,R/Ws), w=op*exp(-max(d,0.)/(.3*k/Ws+1e-4))+1e-12; T+=w; rest.xyz+=w*Q/Ws; mask+=w*M/Ws; vec3 v=V/Ws; dr+=w*v.y/max(length(v),1e-5); tech.x+=w*tq/Ws; if(reg>.5&&d<tb){ if(abs(reg-rs)>.1) t2=tb; rs=reg; tb=d; tech.yzw=vec3(al/Ws,atan(v.y/max(R.y,1e-5),abs(v.x)/max(R.x,1e-5)),reg); } else if(reg>.5&&d<t2&&abs(reg-rs)>.1) t2=d; }
      if(i<0) break;
      cid=z.w; Ws=0.; m=0.; V=vec3(0.); R=vec3(0.); Q=vec3(0.); M=vec4(0.); k=0.; tq=0.; al=0.; op=SEG(i,5).y; reg=SEG(i,10).z;
    }
    vec4 a=SEG(i,0), x=SEG(i,2), r=SEG(i,3), c=SEG(i,4); vec3 y=cross(z.xyz,x.xyz);
    vec3 q=(x.w<0.?pm:p)-a.xyz; vec3 l=vec3(dot(q,x.xyz),dot(q,y),dot(q,z.xyz));
    float t=clamp(l.z/a.w,0.,1.), e=l.z-t*a.w, b=abs(x.w), d2=dot(l.xy,l.xy)+e*e, w;
    if(Ws==0.){ m=d2; w=1.; } else if(d2<m){ float s=exp(-b*(m-d2)); Ws*=s; V*=s; R*=s; Q*=s; M*=s; k*=s; tq*=s; al*=s; m=d2; w=1.; } else w=exp(-b*(d2-m));
    vec3 A=SEG(i,6).xyz, Z=SEG(i,7).xyz, X=SEG(i,8).xyz;
    Ws+=w; V+=w*vec3(l.xy,e*(e<0.?c.x:c.y)); R+=w*vec3(mix(r.xy,r.zw,t),e<0.?c.z:c.w);
    Q+=w*(A+X*l.x+cross(Z,X)*l.y+Z*l.z); M+=w*SEG(i,9); tq+=w*mix(SEG(i,6).w,SEG(i,7).w,t); vec4 g5=SEG(i,10); al+=w*mix(g5.x,g5.y,t); vec2 k5=SEG(i,5).xw; k+=w*mix(k5.x,k5.y,t);
  }
  rest/=T; mask/=T; tech.x/=T; tech.w+=.46*clamp((t2-tb)*36.,0.,1.)*step(.5,tech.w); rest.w=dr/T;
}
void main(){
  ivec2 px=ivec2(gl_FragCoord.xy); vec4 inf=texelFetch(tInfo,px,0); int row=int(inf.x);
  oPos=vec4(0.,0.,0.,-30.); oNor=vec4(0.,1.,0.,0.); oRest=vec4(0.); oMask=vec4(0.); oTech=vec4(0.);
  if(row<0) return;
  vec4 A=texelFetch(tRow,ivec2(row,0),0), B=texelFetch(tRow,ivec2(row,1),0), C=texelFetch(tRow,ivec2(row,2),0), E=texelFetch(tRow,ivec2(row,3),0);
  if(E.w<.5) { oPos=vec4(A.xyz,-30.); return; }
  int bin=int(B.w); vec3 dir=normalize(cos(inf.y)*B.xyz+sin(inf.y)*C.xyz+E.xyz);
  float s=min(C.w*.6,A.w*.5), f=map(A.xyz+dir*s,bin), lo=0., hi=-1., fl=-1., fh=0.; if(f>0.){ s=0.; f=map(A.xyz,bin); }
  for(int i=0;i<18;i++){
    if(f>0.){ hi=s; fh=f; } else { lo=s; fl=f; }
    if(abs(f)<1.5e-4*C.w) break;
    if(hi<0.){ if(s>=A.w) break; s=min(s+max(-f*.9,.045*C.w),A.w); } else s=mix(lo,hi,clamp(fl/(fl-fh),.12,.88));
    f=map(A.xyz+dir*s,bin);
  }
  vec3 p=A.xyz+dir*s; float h=max(C.w*.012,8e-4);
  const vec2 k=vec2(1.,-1.);
  vec3 n=k.xyy*map(p+k.xyy*h,bin)+k.yyx*map(p+k.yyx*h,bin)+k.yxy*map(p+k.yxy*h,bin)+k.xxx*map(p+k.xxx*h,bin);
  float nl=length(n); n=nl>1e-9?n/nl:dir;
  bool hid=f<-.03*C.w-1e-3; if(uEr>0.&&inf.z>.5){ float de=min(distance(p,uE0),distance(p,uE1))/uEr; if(inf.z<1.5) hid=hid||de<1.25; else hid=hid||de>1.85; }
  float r=C.w, ao=1.;
  if(!hid){ ao=0.; float w=1., t=0.; for(int i=1;i<5;i++){ float d=float(i)*float(i)*.035*r+.004; ao+=w*clamp(map(p+n*d,bin)/d,0.,1.); t+=w; w*=.75; } ao/=t; }
  float th=clamp(-map(p-n*r*.55,bin)/(r*.5),0.,1.);
  oNor=vec4(n,th); attrs(p,bin,oRest,oMask,oTech); oPos=vec4(p+n*smoothstep(.35,.65,oMask.z)*uClothT,hid?-1.:ao);
}`;

const rgba = (d, w, h) => { const t = new THREE.DataTexture(d, w, h, THREE.RGBAFormat, THREE.FloatType); t.needsUpdate = true; return t; };

export const NOISE = /* glsl */`
float h31(vec3 p){ p=fract(p*.1031); p+=dot(p,p.zyx+31.32); return fract((p.x+p.y)*p.z); }
vec3 h33(vec3 p){ p=fract(p*vec3(.1031,.1030,.0973)); p+=dot(p,p.yxz+33.33); return fract((p.xxy+p.yxx)*p.zyx); }
float vn(vec3 x){ vec3 i=floor(x), f=fract(x); f=f*f*(3.-2.*f);
  return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z); }
float fbm(vec3 p){ float a=.5,s=0.; for(int i=0;i<4;i++){ s+=a*vn(p); p=p*2.03+7.1; a*=.5; } return s; }
vec3 voro(vec3 x){ vec3 n=floor(x), f=fract(x); float a=8., b=8., id=0.; for(int k=-1;k<=1;k++)for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){ vec3 g=vec3(i,j,k), o=h33(n+g)*.8+.1; float d=length(g+o-f); if(d<a){ b=a; a=d; id=o.x; } else if(d<b) b=d; } return vec3(a,b,id); }`;

export const FETCH_VS = /* glsl */`
uniform highp sampler2D tPos, tNor, tRest, tMask, tTech;
ivec2 tx(float i){ int k=int(i+.5); return ivec2(k%${W}, k/${W}); }`;
export const FACE = /* glsl */`
uniform vec4 uHO,uHF,uHU,uHS; // head frame: origin+size, forward+human, up+hair, side+brow
vec3 hq(vec3 w){ w-=uHO.xyz; return vec3(dot(w,uHF.xyz),dot(w,uHU.xyz),abs(dot(w,uHS.xyz)))/max(uHO.w,.001); }
float hairline(vec3 q, float n){ float y=-.52+.30*smoothstep(-.42,-.1,q.x)+.62*smoothstep(.02,.40,q.x)+.29*smoothstep(.40,.95,q.x); return smoothstep(0.,.14,q.y-y+(n-.5)*.12)*smoothstep(1.7,1.3,length(q)); }
float browAt(vec3 q){ float z=(q.z-.30)/.20; float y=.175+.045*(1.-z*z)*step(z,1.2)-.012*z; float th=mix(.040,.014,smoothstep(-.8,1.,z)); return smoothstep(1.05,.75,abs(z))*smoothstep(1.2,.35,abs(q.y-y)/th)*step(.25,q.x); }`;

export class Body {
  constructor(renderer, rig, quality) {
    this.r = renderer; this.rig = rig;
    const H = Math.ceil(PATCHES.verts / W);
    this.H = H;
    this.tSeg = rgba(rig.seg, NT, MAXSEG);
    this.tRow = rgba(rig.rows, PATCHES.rows, 4);
    this.tBin = new THREE.DataTexture(rig.bins, MAXBIN, NBINS, THREE.RedFormat, THREE.FloatType);
    const info = new Float32Array(W * H * 4).fill(-1);
    for (const P of PATCHES) for (let r = 0; r < P.rows; r++) for (let c = 0; c < P.cols; c++) {
      const i = (P.vert0 + r * P.cols + c) * 4; info[i] = P.row0 + r; info[i + 2] = P.name === 'head' ? 1 : P.name.startsWith('eye') ? 2 : 0;
      // side axis leads: columns start on the belly so any seam hides there
      info[i + 1] = (c + (r % 2) * 0.5) / P.cols * Math.PI * 2 - Math.PI / 2;
    }
    this.tInfo = rgba(info, W, H);
    this.rt = new THREE.WebGLRenderTarget(W, H, { count: 5, type: THREE.FloatType, format: THREE.RGBAFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false });
    this.pass = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false,
      vertexShader: 'in vec3 position; void main(){ gl_Position=vec4(position.xy,0.,1.); }', fragmentShader: SKIN_FS,
      uniforms: { tSeg: { value: this.tSeg }, tBin: { value: this.tBin }, tRow: { value: this.tRow }, tInfo: { value: this.tInfo }, uClothT: { value: 0.006 }, uEr: { value: 0 }, uE0: { value: new THREE.Vector3() }, uE1: { value: new THREE.Vector3() }, uHc: { value: new THREE.Vector3() }, uHs: { value: new THREE.Vector3(0, 0, 1) } }
    });
    const tri = new THREE.BufferGeometry(); tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    this.fs = new THREE.Mesh(tri, this.pass); this.fs.frustumCulled = false; this.sc = new THREE.Scene(); this.sc.add(this.fs); this.cam = new THREE.Camera();

    // the drawn mesh: indices only, positions come from the texture
    const idx = [], ids = new Float32Array(PATCHES.verts); for (let i = 0; i < ids.length; i++) ids[i] = i;
    for (const P of PATCHES) {
      P.idx0 = idx.length;
      for (let r = 0; r < P.rows - 1; r++) for (let c = 0; c < P.cols; c++) {
        const a = P.vert0 + r * P.cols + c, b = P.vert0 + r * P.cols + (c + 1) % P.cols, d = a + P.cols, e = b + P.cols;
        if (r % 2 === 0) idx.push(a, b, d, b, e, d); else idx.push(a, b, e, a, e, d);
      }
      P.idxN = idx.length - P.idx0;
    }
    const g = this.geo = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(ids, 1)); g.setIndex(idx);
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4);
    const [a, b, c, d, e] = this.rt.textures;
    const col = v => ({ value: new THREE.Color(v) });
    this.u = {
      tPos: { value: a }, tNor: { value: b }, tRest: { value: c }, tMask: { value: d }, tTech: { value: e }, uTec: { value: new THREE.Vector4(1, 0, 0.6, 0) }, uTecA: { value: new THREE.Color(0xe8e6e0) }, uTecB: { value: new THREE.Color(0x24282c) }, uTecG: { value: new THREE.Color(0x50c8ff) }, uTime: { value: 0 },
      uDorsal: col(0x555555), uVentral: col(0xaaaaaa), uAccent: col(0x333333), uBare: col(0x442222), uKera: col(0x222222), uCloth: col(0x445566), uCloth2: col(0x222233), uSss: col(0xff5030), uHair: col(0x20140c),
      uPat: { value: new THREE.Vector4(0, 4, 0, 0) }, // amount, scale, stripes, spots
      uSurf: { value: new THREE.Vector4(0, 40, 0.4, 0) }, // scales, scale freq, pores, wrinkle
      uWet: { value: 0.2 }, uRough: { value: 0.5 }, uFuzz: { value: 0 }, uAlpha: { value: 1 }, uGlow: { value: new THREE.Vector4(0, 0, 0, 0) }, uCell: { value: new THREE.Vector4(0, 8, 0, 0) }, uCaus: { value: 0 }, uCs: { value: 0 }, uWaterY: { value: -100 }, uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uVein: { value: 0 }, uSkinV: { value: 0 }, uHO: { value: new THREE.Vector4(0, -99, 0, 1) }, uHF: { value: new THREE.Vector4(1, 0, 0, 0) }, uHU: { value: new THREE.Vector4(0, 1, 0, 0) }, uHS: { value: new THREE.Vector4(0, 0, 1, 0) }, uEH: { value: new THREE.Vector4(0, 0, 0, 0) }, uLp: { value: new THREE.Vector4(-0.72, 0.24, 0.08, 0) }
    };
    const mk = side => this.material(side);
    this.mat = mk(THREE.FrontSide);
    this.mesh = new THREE.Mesh(g, this.mat); this.mesh.frustumCulled = false; this.mesh.castShadow = this.mesh.receiveShadow = true;
    const dep = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
    dep.onBeforeCompile = s => { this.hook(s, true); };
    this.mesh.customDepthMaterial = dep;
    // far wall of a translucent body, drawn first
    this.back = new THREE.Mesh(g, this.material(THREE.BackSide)); this.back.frustumCulled = false; this.back.renderOrder = 1; this.mesh.renderOrder = 6;
  }
  hook(s, depthOnly) {
    Object.assign(s.uniforms, this.u);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${FETCH_VS}\n${depthOnly ? '' : 'varying vec4 vRest; varying vec4 vMask; varying vec3 vAoTh; varying vec3 vWp; varying vec4 vTec;'}`)
      .replace('void main() {', 'void main() {\n vec4 gP=texelFetch(tPos,tx(position.x),0); vec4 gN=texelFetch(tNor,tx(position.x),0);')
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal=gN.xyz;')
      .replace('#include <begin_vertex>', depthOnly ? 'vec3 transformed=gP.xyz;' : 'vec3 transformed=gP.xyz; vRest=texelFetch(tRest,tx(position.x),0); vMask=texelFetch(tMask,tx(position.x),0); vAoTh=vec3(max(gP.w,0.),gN.w,step(gP.w,-.5)); vWp=gP.xyz; vTec=texelFetch(tTech,tx(position.x),0);');
    if (depthOnly) s.vertexShader = s.vertexShader.replace('#include <skinbase_vertex>', '').replace(/#include <displacementmap_vertex>/, '');
  }
  material(side) {
    const m = new THREE.MeshPhysicalMaterial({ side, roughness: 0.5, metalness: 0, clearcoat: 0.3, clearcoatRoughness: 0.25, transparent: false });
    m.defines = { ...(m.defines || {}) };
    m.onBeforeCompile = s => {
      this.hook(s);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${SKIN_COMMON}`)
        .replace('#include <map_fragment>', SKIN_COLOR)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=sRough;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor=sMetal;')
        .replace('#include <normal_fragment_maps>', SKIN_BUMP)
        .replace('#include <clearcoat_normal_fragment_begin>', 'vec3 clearcoatNormal=normalize(mix(nonPerturbedNormal,normal,.6));')
        .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n material.clearcoat=sCoat; ')
        .replace('#include <aomap_fragment>', SKIN_POST)
        .replace('#include <opaque_fragment>', SKIN_OUT);
    };
    m.customProgramCacheKey = () => 'evo-skin' + side;
    return m;
  }
  update(time) {
    const r = this.rig;
    this.tSeg.needsUpdate = this.tRow.needsUpdate = this.tBin.needsUpdate = true;
    this.pass.uniforms.uHc.value.set(...r.hc); this.pass.uniforms.uHs.value.set(...r.hsd);
    this.u.uTime.value = time; const pu = this.pass.uniforms; pu.uEr.value = r.eyeR; pu.uE0.value.set(...r.eye0); pu.uE1.value.set(...r.eye1);
    const old = this.r.getRenderTarget(), ac = this.r.autoClear; this.r.autoClear = false;
    this.r.setRenderTarget(this.rt); this.r.render(this.sc, this.cam); this.r.setRenderTarget(old); this.r.autoClear = ac;
    // draw only patches in use
    const G = this.geo; G.clearGroups();
  }
}

// The made body: skin turns to plate tile by tile, then shows panel seams,
// ribbed joints and light running in the gaps. Coordinates are limb-local.
const MACHINE = /* glsl */`
float ln(float d, float w, float f){ return 1.-smoothstep(w,w+f*1.4+1e-5,abs(d)); }
void machine(vec3 rp, vec3 fq, float px, float n1, float n2, float n3, inout vec3 c){
  float T=vTec.x, u=vTec.y, a=vTec.z, reg=floor(vTec.w+.02), mg=vTec.w-reg; float jump=max(1.-smoothstep(.13,.16,mg),step(.47,mg)); bool hd=reg>4.5&&reg<5.5;
  vec3 v=voro(rp*34.); float far=smoothstep(.25,.7,px*34.); float id=mix(v.z,.5,far);
  float grow=T*1.35-id*.55-(1.-far)*v.x*.3-(n1-.5)*.2-.08; if(hd){ grow=(mix(-1.35,1.45,T)-fq.x-.30*smoothstep(.3,-.6,fq.y)-.18*smoothstep(.2,.8,fq.y))*.9-id*.03; T=max(T,step(.98,T)*1.1); } float on=smoothstep(-.01,.035,grow); on=mix(on,smoothstep(.0,.2,grow),far*.5); if(T>1.02) on=1.;
  float lip=smoothstep(-.03,.0,grow)*(1.-smoothstep(.02,.16,grow))*(1.-smoothstep(.96,1.05,T));
  if(on<.002&&lip<.01) return;
  // seams: rings along the limb, long cuts around it, both staggered
  float fu=fwidth(u), fa=fwidth(a); fu=min(fu,.05); fa=min(fa,.3); float N=reg<1.5?8.:reg<2.5?6.:reg<3.5?6.:reg<4.5?3.:reg>5.5?2.:5.; N=floor(N*uTec.x+.5);
  float su=u*N, ru=floor(su), h=fract(sin(ru*12.7+reg*3.1)*437.5), sk=reg<1.5?.55*(h-.3)*(1.-abs(a)*.64):abs(a)*(.10+.12*h); su=u*N+sk; ru=floor(su); h=fract(sin(ru*12.7+reg*3.1)*437.5);
  float eu=min(fract(su),1.-fract(su))/N; float a1=mix(-.55,.35,h), a2=a1+mix(.55,1.05,fract(h*7.3)); float ea=min(abs(a-a1),abs(a-a2)); float sec=step(a1,a)+step(a2,a);
  float wU=reg<1.5?.0013:reg<4.5&&reg>3.5?.016:.0036; float seam=max(ln(eu,wU,fu),ln(ea,reg<1.5?.009:.022,fa));
  float pid=fract(sin(ru*7.1+sec*17.3+reg*5.7)*913.7);
  if(reg>4.5&&reg<5.5){ // head shells follow the skull, not a tube
    float q1=length(fq.xy-vec2(-.05,.15))-.72, q2=fq.z-.40-.10*fq.x, q3=fq.y+.30+.35*max(fq.x,0.), q4=length(vec2(fq.x+.12,fq.y+.12))-.30; float s1=fwidth(q1), s2=fwidth(q2), s3=fwidth(q3), s4=fwidth(q4);
    float side=smoothstep(.45,.55,fq.z); seam=max(max(ln(q2,.008,s2)*step(0.,fq.y),ln(q3,.008,s3)*step(fq.x,.35)),max(ln(q4,.010,s4)*side,ln(q1,.007,s1)*side*step(0.,q4)));
    pid=fract(sin(step(0.,q2)*7.+step(0.,q3)*13.+step(0.,q4)*3.)*913.7)*.6; eu=.2; ea=.2; }
  seam=max(seam,jump*.9);
  // elbows, knees, wrists, waist: dark ribbed sleeves
  float j=0.; if(reg>1.5&&reg<3.5) j=max(1.-smoothstep(.055,.062,abs(u-.5)),smoothstep(.945,.95,u)); if(reg<1.5) j=max(1.-smoothstep(.024,.027,abs(u-.49)),smoothstep(.86,.865,u)*(1.-smoothstep(.985,.99,u))); if(reg>3.5&&reg<4.5) j=1.-smoothstep(.05,.07,min(abs(u-.35),abs(u-.68)));
  float rf=reg<1.5?620.:reg<3.5?430.:180.; float ribs=.5+.5*sin(u*rf); ribs=mix(ribs,.5,smoothstep(.3,1.2,fu*rf*.4));
  float dark=max(j,step(reg<1.5?.93:.78,pid)*(1.-uTec.w));
  vec3 plate=mix(uTecA*(.90+.16*pid),uTecB,dark); plate*=.93+.10*n2+.05*n3;
  // small hatches and vents so the eye finds scale
  float hat=step(.45,pid)*step(pid,.66)*(1.-j)*step(reg,4.4); float hx=abs(fract(su)-.5), hy=abs(a-(a1+a2)*.5); float vent=hat*step(hx,.20)*step(hy,.16); float sl=.5+.5*sin(su*62.); sl=mix(sl,.5,smoothstep(.2,.6,fwidth(su)*20.)); plate=mix(plate,uTecB*(.4+.9*sl),vent*.85);
  vec3 k=mix(plate,uTecB*(.35+.9*ribs),j); k=mix(k,vec3(.012,.013,.015),seam);
  // light in the gaps
  float fl=.55+.45*sin(u*24.-uTime*2.6+reg*1.7+ru*.6); float lit=smoothstep(.40,.42,h)*step(eu,.02)+step(.5,fract(h*3.7))*step(ea,.05); if(reg>4.5&&reg<5.5) lit=1.; vec3 glow=uTecG*seam*uTec.y*fl*lit*(1.-jump);
  float wire=ln(abs(a)-.12-.05*sin(u*N*3.14),.006,fa)*(1.-j)*step(reg,3.5)*step(.5,fract(h*5.3)); glow+=uTecG*wire*uTec.y*.55*fl;
  glow+=uTecG*lip*(.9+.6*sin(uTime*3.+id*30.));
  c=mix(c,k,on); sTech=on; sGlow=mix(sGlow,vec3(0.),on)+glow; sMetal=on*mix(uTec.z*mix(.35,1.,dark),.0,j); sRough=mix(sRough,mix(mix(.34,.42,pid)+.12*(n2-.5),.62,j),on); sCoat=mix(sCoat,mix(.55,0.,max(j,seam)),on); sCloth*=1.-on;
  float bev=smoothstep(0.,.012,min(eu*(reg<1.5?3.:1.),ea*.09)); sBump=mix(sBump,bev*.0035+j*ribs*.0022-seam*.004-vent*(1.-sl)*.002+pid*.0006,on);
  sFrame=max(seam,max(j,1.-smoothstep(.004,.006,eu)))*.95;
}`;

const SKIN_COMMON = NOISE + FACE + /* glsl */`
varying vec4 vRest; varying vec4 vMask; varying vec3 vAoTh; varying vec3 vWp; varying vec4 vTec; uniform vec4 uTec; uniform vec3 uTecA,uTecB,uTecG; float sTech, sMetal, sFrame;
uniform vec3 uDorsal,uVentral,uAccent,uBare,uKera,uCloth,uCloth2,uSss,uHair,uSunDir; uniform vec4 uPat,uSurf,uGlow,uCell; uniform float uCs; uniform vec4 uEH,uLp; uniform float uWet,uRough,uFuzz,uAlpha,uTime,uCaus,uWaterY,uVein,uSkinV;
float sRough, sCoat, sBump, sAo, sH; vec3 sGlow; float sCloth;
float caus(vec2 p){ float t=uTime*.6, c=0.; mat2 r=mat2(.8,.6,-.6,.8); vec2 q=p*2.2; for(int i=0;i<3;i++){ q=r*q*1.25+vec2(t*.4,-t*.3); c+=abs(sin(q.x+sin(q.y*1.3+t))*sin(q.y+sin(q.x*1.1-t))); } return pow(1.-c/3.,5.)*3.2; }
vec3 bump(vec3 vp, vec3 n, float h){ vec3 sx=dFdx(vp), sy=dFdy(vp), r1=cross(sy,n), r2=cross(n,sx); float d=dot(sx,r1); vec2 g=vec2(dFdx(h),dFdy(h)); vec3 G=sign(d)*(g.x*r1+g.y*r2); return normalize(abs(d)*n-G); }
${MACHINE}`;

const SKIN_COLOR = /* glsl */`
if(vAoTh.z>.02) discard;
sAo=clamp(vAoTh.x,0.,1.);
{
  vec3 rp=vRest.xyz; float dors=vRest.w, px=length(fwidth(rp));
  float n1=fbm(rp*3.1+3.), n2=vn(rp*11.), n3=vn(rp*47.);
  float d=smoothstep(-.75,.55,dors+(n1-.5)*.7);
  vec3 c=mix(uVentral,uDorsal,d);
  // markings
  float band=sin(rp.x*uPat.y+n1*5.+rp.y*1.5); float st=smoothstep(.1,.7,band)*uPat.z;
  vec3 v=voro(rp*uPat.y*1.3); float sp=(1.-smoothstep(.22,.42,v.x+(n2-.5)*.25))*uPat.w;
  c=mix(c,uAccent,clamp((st+sp)*uPat.x*smoothstep(.1,.7,d),0.,1.));
  c*=1.+(n1-.5)*.35+(n2-.5)*.16;
  // blood and melanin mottling for bare skin
  c=mix(c,c*vec3(1.12,.86,.82),uSkinV*smoothstep(.45,.75,vn(rp*5.+9.))*.7);
  float fur=clamp(vMask.x,0.,1.), scalp=clamp(vMask.x-1.,0.,1.);
  // the face, painted in the head's own frame
  vec3 fq=hq(vWp); float onh=uHF.w*smoothstep(1.75,1.35,length(fq))*(1.-smoothstep(.2,.5,vMask.z)); float lash=0.,lips=0.;
  if(onh>.01){ float hn=fbm(fq*vec3(4.,5.,5.)+2.); scalp=mix(scalp,hairline(fq,hn)*step(.12,vMask.x),onh)*uHU.w;
    float bs=.45+.75*vn(vec3(fq.z*60.+fq.y*50.,fq.y*26.-fq.z*30.,1.)); float bw=browAt(fq)*bs*uHS.w*onh;
    float ly=fq.y-uLp.x, lz=fq.z/uLp.y; float up2=uLp.z*(1.-.16*smoothstep(.28,.0,abs(lz)))*sqrt(max(1.-lz*lz,0.)), lo=uLp.z*1.25*sqrt(max(1.-lz*lz,0.)); lips=(ly>0.?smoothstep(up2+.014,up2-.014,ly):smoothstep(lo+.018,lo-.014,-ly))*smoothstep(1.02,.9,lz)*step(.45,fq.x)*onh; float seam=smoothstep(.016,.003,abs(ly+.006*cos(lz*4.)))*smoothstep(1.05,.85,lz)*step(.45,fq.x)*onh;
    c=mix(c,uBare,lips*.62); c*=1.-seam*.72;
    float flush=smoothstep(.34,.0,length((fq-vec3(.62,-.36,.4))*vec3(1.,1.2,1.)))+smoothstep(.2,.02,length(fq-vec3(1.05,-.42,0.)))*.8; c*=mix(vec3(1.),vec3(1.1,.88,.84),flush*.55*onh);
    float ed=length(fq-uEH.xyz)/max(uEH.w,.01); lash=(1.-smoothstep(1.01,1.10,ed))*onh*smoothstep(.02,.4,(fq.y-uEH.y)/max(uEH.w,.01)); c*=mix(vec3(1.),vec3(.86,.74,.72),(1.-smoothstep(1.15,1.75,ed))*onh*.7);
    c=mix(c,uHair*.6,clamp(bw,0.,.9)); c=mix(c,vec3(.025,.014,.01),lash*.85); }
  // undercoat
  vec3 fcol=c*(.62+.5*n3*(1.-smoothstep(.01,.05,px)));
  c=mix(c,fcol,uFuzz*fur);
  c=mix(c,uHair*.55,smoothstep(mix(.05,.3,onh),mix(.6,1.,onh),scalp));
  float bare=clamp(vMask.y,0.,1.)*(1.-scalp)*(1.-onh*step(.3,fq.x)*.9), ker=clamp(vMask.w,0.,1.);
  c=mix(c,uBare*(.8+.4*n2),bare*.85); c=mix(c,uKera*(.75+.5*n2),smoothstep(.35,.65,ker)*smoothstep(-.2,.15,dors));
  sH=0.; sBump=0.;
  float fade=1.-smoothstep(.25,.9,px*uSurf.y);
  if(uSurf.x>.01&&fade>0.){ vec3 s=voro(rp*vec3(.8,1.,1.)*uSurf.y); float e=smoothstep(.0,.42,s.y-s.x); sBump+=(e*.6+(.5-s.x)*.5)*uSurf.x*fade/uSurf.y*.3; c*=mix(1.,mix(.72,1.03+.22*(s.z-.5),e),uSurf.x*fade); }
  float pf=1.-smoothstep(.2,.8,px*90.); sBump+=(vn(rp*90.)+.5*vn(rp*190.))*.0011*uSurf.z*pf*(1.-ker);
  float wr=vn(rp*vec3(38.,14.,38.)+n1*3.); sBump+=smoothstep(.35,.6,wr)*.0028*uSurf.w*(1.-smoothstep(.2,.8,px*38.));
  // epithelial cells
  if(uCell.x>.01){ vec3 s=voro(rp*uCell.y); float e=smoothstep(0.,.25,s.y-s.x); c*=mix(1.,.55+.6*e,uCell.x); c=mix(c,uAccent,uCell.x*(1.-smoothstep(.08,.2,s.x))*.8); sBump+=(.6-s.x)*uCell.x/uCell.y*.5; }
  if(uVein>.01){ float vv=abs(vn(rp*7.+n1*2.)-.5)*2., v2=abs(vn(rp*17.+3.)-.5)*2.; float q=(1.-smoothstep(0.,.1,vv))+.6*(1.-smoothstep(0.,.14,v2)); c=mix(c,uAccent,clamp(q*uVein,0.,.85)); sGlow=uGlow.rgb*uGlow.w*q; } else sGlow=vec3(0.);
  sGlow+=uGlow.rgb*uGlow.w*.25*smoothstep(.35,.0,v.x);
  // garment
  sCloth=smoothstep(.44,.56,vMask.z+(n3-.5)*.02);
  if(sCloth>0.){ float wv=sin(rp.y*900.)*sin((rp.x+rp.z)*900.)*(1.-smoothstep(.03,.10,px*300.)); float fd=fbm(rp*vec3(9.,3.,9.)+n1*2.); vec3 k=mix(uCloth2,uCloth,smoothstep(-.004,.004,rp.y-.955+(fd-.5)*.012)); k*=.82+.36*fd+.08*wv; c=mix(c,k,sCloth); sBump=mix(sBump,fd*.03+wv*.0006+.006*smoothstep(-.004,.006,rp.y-.955+(fd-.5)*.012),sCloth); }
  sRough=mix(uRough,.95,uFuzz*fur*.9); sRough=mix(sRough,.42,bare*.6); sRough=mix(sRough,.33,lips*.8); sRough=mix(sRough,.32,ker); sRough=mix(sRough,.92,sCloth); sRough=clamp(sRough+(n2-.5)*.15,.08,1.);
  sCoat=uWet*(1.-uFuzz*fur*.92)*(1.-sCloth);
  sTech=0.; sMetal=0.; sFrame=0.;
  if(vTec.x>.004) machine(rp,fq,px,n1,n2,n3,c);
  diffuseColor.rgb=c;
}`;
const SKIN_BUMP = /* glsl */`normal=bump(-vViewPosition,normal,sBump);`;
const SKIN_POST = /* glsl */`
{
  float ao=mix(mix(.75,.28,smoothstep(.3,1.,uAlpha)),1.,smoothstep(0.,.95,sAo)); vec3 aoc=pow(vec3(ao),mix(vec3(1.),vec3(.72,1.05,1.15),.6*(1.-uFuzz)));
  reflectedLight.indirectDiffuse*=aoc; reflectedLight.indirectSpecular*=ao*ao; reflectedLight.directDiffuse*=mix(vec3(1.),aoc,.55); clearcoatSpecularIndirect*=ao;
  #if NUM_DIR_LIGHTS > 0
  vec3 L=directionalLights[0].direction; float ndl=dot(normal,L), thin=1.-vAoTh.y;
  float wrap=clamp((ndl+.45)/1.45,0.,1.)-clamp(ndl,0.,1.); float skin=(1.-uFuzz*clamp(vMask.x,0.,1.)*.8)*(1.-sCloth)*(1.-sTech);
  reflectedLight.directDiffuse+=directionalLights[0].color*diffuseColor.rgb*uSss*wrap*.16*skin*ao;
  float tr=pow(clamp(dot(geometryViewDir,-normalize(L+normal*.35)),0.,1.),3.)*thin; reflectedLight.directDiffuse+=directionalLights[0].color*uSss*mix(diffuseColor.rgb,vec3(1.),.3)*tr*.55*skin;
  if(uCaus>.001){ float cw=caus(vWp.xz+vWp.y*.35+vec2(uCs+13.7,-8.3))*clamp(dot(normalize(vNormal),L)*.8+.35,0.,1.); reflectedLight.directDiffuse+=directionalLights[0].color*diffuseColor.rgb*cw*uCaus*.4*ao; }
  #endif
}`;
const SKIN_OUT = /* glsl */`
{
  float fr=pow(1.-clamp(dot(normalize(vViewPosition),normal),0.,1.),2.2);

  float clr=1.-smoothstep(.25,.95,uAlpha); outgoingLight+=sGlow+clr*uSss*(fr*(.55+.5*vn(vRest.xyz*7.+uTime*.12))+.05+.07*fbm(vRest.xyz*3.5+uTime*.03));
  float al2=uAlpha; float a=mix(uAlpha*(.55+.45*sAo)+fr*(1.-uAlpha)*.95,1.,smoothstep(.75,1.,uAlpha));
  a=max(a,sFrame*sTech); gl_FragColor=vec4(outgoingLight,clamp(a,0.,1.)); if(!(dot(gl_FragColor.rgb,vec3(1.))<90.)) gl_FragColor.rgb=vec3(.02);
}`;
