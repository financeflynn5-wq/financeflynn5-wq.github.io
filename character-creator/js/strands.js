// Strand rendering: every hair is a camera-facing ribbon read from a float texture.
// Scalp hair lives in head space and follows a coarse displacement grid; brows, lashes and beards are pinned to skin triangles.
import * as THREE from '../lib/three.module.js';
import { FRAG_OUT, LIGHTING } from './glsl.js';
import { shadowFrag } from './pipeline.js';

const HAIR_VERT = /* glsl */`
precision highp float; precision highp int; precision highp sampler2D; precision highp sampler3D;
in vec2 seg; uniform highp sampler2D pts; uniform ivec2 dimT; uniform int nP, stride; uniform mat4 headM; uniform float width, tipW, wScale;
#ifdef ANCHORED
uniform highp sampler2D rootT, skinP, skinN; uniform ivec2 dimR, dimS;
#else
uniform sampler3D dispT; uniform vec3 dMin, dInv;
#endif
invariant gl_Position;
#ifdef SHADOW
uniform mat4 sMat; uniform vec3 sDir; uniform float sTexel; out float vD;
#else
uniform mat4 viewMatrix, projectionMatrix; uniform vec3 camPos; uniform float px; out vec3 vW, vT, vO; out vec4 vS; out float vAlpha;
#endif
float h11(float p){ p=fract(p*.1031); p*=p+33.33; p*=p+p; return fract(p); }
int sid; 
#ifdef ANCHORED
mat3 fr; vec3 org; vec4 ra, rb;
vec4 rd(int i){ return texelFetch(rootT,ivec2(i%dimR.x,i/dimR.x),0); } vec3 sp(float i){ int k=int(i+.5); return texelFetch(skinP,ivec2(k%dimS.x,k/dimS.x),0).xyz; } vec3 sn(float i){ int k=int(i+.5); return texelFetch(skinN,ivec2(k%dimS.x,k/dimS.x),0).xyz; }
void setup(){ ra=rd(sid*2); rb=rd(sid*2+1); vec3 a=sp(ra.x),b=sp(ra.y),c=sp(ra.z); vec3 w=vec3(1.-rb.x-rb.y,rb.x,rb.y); org=a*w.x+b*w.y+c*w.z; vec3 n=normalize(sn(ra.x)*w.x+sn(ra.y)*w.y+sn(ra.z)*w.z); vec3 t=normalize((b-a)-n*dot(b-a,n)); fr=mat3(t,cross(n,t),n); }
vec3 P(int i){ int k=sid*nP+i; return org+fr*texelFetch(pts,ivec2(k%dimT.x,k/dimT.x),0).xyz; }
#else
void setup(){} vec3 P(int i){ int k=sid*nP+i; return texelFetch(pts,ivec2(k%dimT.x,k/dimT.x),0).xyz; }
#endif
void main(){ sid=gl_InstanceID*stride; setup(); int i=int(seg.x+.5); vec3 p=P(i),a=i>0?P(i-1):p,b=i<nP-1?P(i+1):p; vec3 tn=b-a; float tl=length(tn); tn=tl>1e-6?tn/tl:vec3(0.,1.,0.);
#ifndef ANCHORED
 p+=texture(dispT,(p-dMin)*dInv).xyz;
#endif
 vec3 w=(headM*vec4(p,1.)).xyz, T=normalize(mat3(headM)*tn); float s=seg.x/float(nP-1), r=h11(float(sid)+.37); 
#ifdef ANCHORED
 float wd=width*rb.w;
#else
 float wd=width*(.75+.5*r);
#endif
 wd*=mix(1.,tipW,smoothstep(.45,1.,s))*wScale;
#ifdef SHADOW
 vec3 o=normalize(cross(T,sDir)+vec3(1e-6)); w+=o*seg.y*max(wd,sTexel)*.5; gl_Position=sMat*vec4(w,1.); vD=gl_Position.z*.5+.5;
#else
 vec3 V=camPos-w; float d=length(V); V/=d; vec3 o=normalize(cross(T,V)+vec3(1e-6)); vec4 vp=viewMatrix*vec4(w,1.); float pw=-vp.z*px; float ww=max(wd,pw*1.05); vAlpha=clamp(wd/ww,0.,1.)*(tl<1e-5?0.:1.); w+=o*seg.y*ww*.5; vW=w; vT=T; vO=o*seg.y; vS=vec4(s,r,h11(float(sid)*1.7+5.1),h11(float(sid)*.61+9.3)); gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);
#ifndef ANCHORED
 { float over=1.45*smoothstep(153.5,149.5,p.y); if(over>0.){ vec4 v=viewMatrix*vec4(w,1.); v.z+=over; vec4 q=projectionMatrix*v; gl_Position.z=q.z/q.w*gl_Position.w; } }   // hair that reaches the shoulders lies on top of the clothes
#endif
#endif
}`;

const PRE_FRAG = `precision highp float; precision highp int; in vec4 vS; in float vAlpha; uniform float frame, alphaK; layout(location=0) out vec4 o0; layout(location=1) out vec4 o1; layout(location=2) out vec4 o2;
float ign(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }
void main(){ float n0=fract(ign(gl_FragCoord.xy+5.588238*mod(frame,64.))+vS.y*7.31+vS.w*3.77); if(clamp(vAlpha*alphaK,0.,1.)<n0) discard; o0=o1=o2=vec4(0.); }`;

const HAIR_FRAG = '#define HAIRPASS\n' + FRAG_OUT + LIGHTING + /* glsl */`
in vec3 vW, vT, vO; in vec4 vS; in float vAlpha;
uniform vec3 cRoot, cTip, cStreak; uniform float tipFrom, streak, grey, vary, roughH, specH, scatterH, density, hK, alphaK, dyeBlend; uniform vec3 headC; uniform sampler3D hv;
float hg(float B,float t){ return exp(-.5*t*t/(B*B))/(2.5066283*B); } float hF(float c){ return .0465+.9535*pow5(1.-c); }
vec3 hairS(vec3 c, float rough, vec3 L, vec3 V, vec3 T, float back, float area, float sp){
  float vl=dot(V,L), sL=clamp(dot(T,L),-1.,1.), sV=clamp(dot(T,V),-1.,1.); float cd=cos(.5*abs(asin(sV)-asin(sL))); vec3 Lp=L-sL*T,Vp=V-sV*T; float cp=dot(Lp,Vp)/sqrt(dot(Lp,Lp)*dot(Vp,Vp)+1e-4); float ch=sqrt(clamp(.5+.5*cp,0.,1.)); float np=1.19/cd+.36*cd;
  float sh_=.035, r2=rough*rough; vec3 al=vec3(-2.*sh_,sh_,4.*sh_), B=vec3(area+r2,area+r2*.5,area+r2*2.); vec3 S=vec3(0.);
  { float sa=sin(al.x),ca=cos(al.x),s=2.*sa*(ca*ch*sqrt(max(0.,1.-sV*sV))+sa*sV); S+=sp*2.*hg(B.x*1.41421*max(ch,.05),sL+sV-s)*.25*ch*hF(sqrt(clamp(.5+.5*vl,0.,1.)))*mix(1.,back,clamp(-vl,0.,1.)); }
  { float M=hg(B.y,sL+sV-al.y),a=1./np,h=ch*(1.+a*(.6-.8*cp)); float f=hF(cd*sqrt(clamp(1.-h*h,0.,1.))); vec3 Tp=pow(c,vec3(.5*sqrt(max(0.,1.-h*h*a*a))/cd)); S+=M*exp(-3.65*cp-3.98)*(1.-f)*(1.-f)*Tp*back; }
  { float M=hg(B.z,sL+sV-al.z),f=hF(cd*.5); vec3 Tp=pow(c,vec3(.8/cd)); S+=M*exp(17.*cp-16.78)*(1.-f)*(1.-f)*f*Tp*sp; }
  return S; }
void main(){
  // stochastic coverage: every strand gets its own noise, the temporal filter averages it out
  // (decided in the depth pre-pass; this pass only shades the strand that won the pixel)
  float cov=1.;
  float s=vS.x; vec3 T=normalize(vT), V=normalize(camPos-vW); 
  vec3 c=mix(cRoot,cTip,smoothstep(tipFrom-.18,tipFrom+.22,s+(vS.z-.5)*.22)); float st=step(vS.w,streak); c=mix(c,cStreak,st*smoothstep(.05,.3,s)); c*=exp((vS.y-.5)*vary*1.5); c=mix(c,vec3(.62,.61,.59)*(.8+.4*vS.y),step(vS.z,grey)); c=clamp(c,vec3(.0015),vec3(.92));
  vec3 hp=(headInv*vec4(vW,1.)).xyz; vec3 q=(hp-hvMin)*hvInv; vec2 oc=hvOn>.5?texture(hv,clamp(q,0.,1.)).rg:vec2(1.); float occ=oc.g;
  vec3 outw=normalize(mat3(inverse(headInv))*(hp-headC)); vec3 fN=normalize(V-T*dot(V,T)); vec3 N=normalize(mix(fN,outw-T*dot(outw,T)*.7,.55));
  vec3 col=vec3(0.); float lum=max(dot(c,vec3(.3,.59,.11)),.002); vec3 sc=pow(c,vec3(.64))*1.2;
  for(int k=0;k<NL;k++){ if(lOn[k]<.5) continue; vec3 L=lDir[k]; float sh_=shadowK(k,vW,L,.22,hK,.06); if(sh_<.002) continue; vec3 E=lCol[k]*sh_*PI;
    col+=E*hairS(c,roughH,L,V,T,sh_,lPar[k].x*.35,specH); float nl=clamp((dot(N,L)+.6)/2.56,0.,1.); col+=E/PI*sc*nl*scatterH*pow(clamp(c/lum,0.,4.),vec3(1.-sh_)); }
  vec3 oC=pow(vec3(occ),mix(vec3(1.),1./(sc*1.2+.6),.6)); col+=irrad(N)*oC*sc*scatterH*.95; vec3 R=reflect(-V,N); vec3 Rt=normalize(R-T*dot(R,T)*.6); col+=envL(Rt,.42)*occ*PI*hairS(c,roughH,Rt,V,T,.35,.22,specH)*.30;
  col*=mix(.55,1.,smoothstep(0.,.10,s)); 
  oIrr=vec4(0.,0.,0.,cov); oCol=vec4(min(col,vec3(20.)),1.); oAlb=vec4(0.);
}`;

export const newTex = (data, w, h) => { const t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat, THREE.FloatType); t.minFilter = t.magFilter = THREE.NearestFilter; t.generateMipmaps = false; t.needsUpdate = true; return t; };
const TW = 1024;

export class StrandSet {
  // anchored: {rootT, skinP, skinN uniforms}
  constructor(U, ctx, { anchored = false } = {}) {
    this.U = U; this.anchored = anchored; this.max = 0;
    const own = this.u = { pts: { value: null }, dimT: { value: new Int32Array([TW, 1]) }, nP: { value: 8 }, stride: { value: 1 }, headM: ctx.headM, width: { value: .011 }, tipW: { value: .25 }, wScale: { value: 1 }, headC: { value: new THREE.Vector3(0, 163, 5) },
      cRoot: { value: new THREE.Vector3(.05, .03, .02) }, cTip: { value: new THREE.Vector3(.06, .035, .02) }, cStreak: { value: new THREE.Vector3(.4, .3, .2) }, tipFrom: { value: 1.6 }, streak: { value: 0 }, grey: { value: 0 }, vary: { value: .35 }, roughH: { value: .34 }, specH: { value: .62 }, scatterH: { value: .55 }, density: { value: 1 }, hK: { value: 1.5 }, alphaK: { value: 1 }, hv: U.hairVol, sDir: ctx.sDir, sTexel: ctx.sTexel };
    if (anchored) Object.assign(own, { rootT: { value: null }, dimR: { value: new Int32Array([TW, 1]) }, skinP: ctx.skinP, skinN: ctx.skinN, dimS: ctx.dimS }); else Object.assign(own, { dispT: ctx.dispT, dMin: ctx.dMin, dInv: ctx.dInv });
    const def = anchored ? { ANCHORED: 1 } : {}; const g = this.geo = new THREE.InstancedBufferGeometry(); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4);
    this.mat = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: HAIR_VERT, fragmentShader: HAIR_FRAG, uniforms: { ...U, ...own }, side: THREE.DoubleSide, defines: { ...def }, depthFunc: THREE.EqualDepth, depthWrite: false });
    this.sGeoStride = { value: 3 }; this.sh = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: HAIR_VERT, fragmentShader: shadowFrag, uniforms: { ...own, sMat: U.sMat, stride: this.sGeoStride, wScale: { value: 2.2 } }, side: THREE.DoubleSide, defines: { ...def, SHADOW: 1 } });
    this.mesh = new THREE.Mesh(g, this.mat); this.preMat = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: HAIR_VERT, fragmentShader: PRE_FRAG, uniforms: this.mat.uniforms, side: THREE.DoubleSide, defines: { ...def }, colorWrite: false }); this.pre = new THREE.Mesh(g, this.preMat); this.nP = 0; this.lod = 1;
    // the shadow pass draws fewer, fatter strands
    this.pre.onBeforeRender = this.mesh.onBeforeRender = (r, s, c, geo, m) => { geo.instanceCount = m === this.sh ? Math.ceil(this.count * this.lod / this.sGeoStride.value) : Math.ceil(this.count * this.lod); };
  }
  show(v) { this.mesh.visible = this.pre.visible = v; }
  // pts: Float32Array(count*nP*3), roots: Float32Array(count*8) for anchored sets
  set(pts, count, nP, roots) {
    this.count = count; this.u.nP.value = nP; const n = count * nP, h = Math.max(1, Math.ceil(n / TW)), d = new Float32Array(TW * h * 4); for (let i = 0; i < n; i++) { d[i * 4] = pts[i * 3]; d[i * 4 + 1] = pts[i * 3 + 1]; d[i * 4 + 2] = pts[i * 3 + 2]; }
    this.u.pts.value && this.u.pts.value.dispose(); this.u.pts.value = newTex(d, TW, h); this.u.dimT.value[1] = h;
    if (roots) { const hr = Math.max(1, Math.ceil(count * 2 / TW)), r = new Float32Array(TW * hr * 4); r.set(roots.subarray(0, count * 8)); this.u.rootT.value && this.u.rootT.value.dispose(); this.u.rootT.value = newTex(r, TW, hr); this.u.dimR.value[1] = hr; }
    if (nP !== this.nP) { this.nP = nP; const s = new Float32Array(nP * 4), I = []; for (let i = 0; i < nP; i++) { s.set([i, -1, i, 1], i * 4); if (i) I.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2, i * 2 - 1, i * 2 + 1); } this.geo.setAttribute('seg', new THREE.BufferAttribute(s, 2)); this.geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(nP * 6), 3)); this.geo.setIndex(I); }
    this.geo.instanceCount = count; this.show(count > 0);
  }
}
