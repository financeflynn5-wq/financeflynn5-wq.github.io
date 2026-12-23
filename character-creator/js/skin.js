// Skin: a uv-space compositor that builds albedo / roughness / bump from the scan layers, and the lit skin material.
import * as THREE from '../lib/three.module.js';
import { VERT_COMMON, FRAG_OUT, LIGHTING, TILE, NOISE } from './glsl.js';

const TONES = [[.84,.61,.50],[.74,.475,.370],[.60,.350,.245],[.445,.235,.148],[.255,.122,.072],[.118,.057,.037]];
export function toneColor(t, warm, red) {
  const x = Math.min(.9999, Math.max(0, t)) * (TONES.length - 1), i = Math.floor(x), f = x - i;
  const c = TONES[i].map((a, k) => Math.exp(Math.log(a) * (1 - f) + Math.log(TONES[i + 1][k]) * f));
  const w = warm, r = red;
  return [c[0] * (1 + .02 * w), c[1] * (1 + .035 * w - .10 * r), c[2] * (1 - .16 * w - .06 * r)];
}

const bakeVert = /* glsl */`
precision highp float; in vec3 position; in vec2 uv; in float fade, scalp; uniform vec2 ofs; out vec2 vUv; out vec3 vP; out float vF, vH;
void main(){ vUv=uv; vP=position; vF=fade; vH=scalp; gl_Position=vec4((uv+ofs)*2.-1.,0.,1.); }`;
const quadVert = /* glsl */`
precision highp float; in vec3 position; in vec2 uv; out vec2 vUv; out vec3 vP; out float vF, vH;
void main(){ vUv=uv; vP=vec3(0.,-999.,0.); vF=0.; vH=0.; gl_Position=vec4(uv*2.-1.,0.,1.); }`;

const bakeAlb = NOISE + /* glsl */`
in vec2 vUv; in vec3 vP; in float vF, vH; out vec4 o;
uniform sampler2D tSkin, tMid, tM1, tM2, tM3; uniform float isFace, tone;
uniform vec3 cTone, cHair, cLip, cShadow, cBlush, cLiner; 
uniform float redness, freckles, moles, spots, blush, lipstick, lipNat, eyeshadow, liner, circles, stubble, shave, detail, wrinkles, vitiligo, moleSeed;
uniform vec4 paint; uniform vec3 cPaint; uniform float baseR;
vec3 dots(vec3 p, float s, float dens, float rmin, float rmax){ // cellular spots: x = mask, y = random
  vec3 q=p*s, i=floor(q); float m=0., r=0.;
  for(int x=-1;x<=1;x++)for(int y=-1;y<=1;y++)for(int z=-1;z<=1;z++){ vec3 c=i+vec3(x,y,z); vec3 h=h33(c+moleSeed); if(h31(c*1.7+3.1+moleSeed)>dens) continue; vec3 d=q-(c+.15+.7*h); float R=mix(rmin,rmax,h.x*h.x); float k=length(d*vec3(1.,1.+.35*(h.y-.5),1.)); float w=1.-smoothstep(R*.45,R,k+.12*R*sin(9.*h.z+7.*d.x/R)); if(w>m){m=w;r=h.y;} }
  return vec3(m,r,0.); }
void main(){
  vec3 d=(texture(tSkin,vUv).rgb*255.-118.)/255.; vec3 m1=vec3(0.),m2=vec3(0.),m3=vec3(0.); float stub=0.;
  if(isFace>.5){ m1=texture(tM1,vUv).rgb; m2=texture(tM2,vUv).rgb; m3=texture(tM3,vUv).rgb; stub=texture(tMid,vUv).b*1.6; }
  float body=smoothstep(.0,.9,vF);
  d*=mix(1.,.0,body);
  float dark=smoothstep(.25,.95,tone);
  // blood (redder) vs pigment part of the scan's colour variation
  float lum=dot(d,vec3(.3333)); vec3 chroma=d-lum; d=lum*mix(1.,1.15,dark)+chroma*mix(1.05,.55,dark);
  d*=detail;
  vec3 od=-log(cTone)+d;
  vec3 hemo=vec3(.08,.50,.47);
  bool has3=vP.y>-900.;
  if(has3){ float n=fbm(vP*.55)-.47, n2=fbm(vP*1.9+11.)-.47; od+=hemo*(n*.16+n2*.10)*(1.-.5*dark)*(1.-body*.3); od+=vec3(.10,.17,.24)*(fbm(vP*.35+31.)-.47)*mix(.18,.5,dark); }
  od+=hemo*(m3.r*.20*redness+m1.b*.13*redness+.10*(redness-1.))*mix(1.,.45,dark);
  // darker perioral / periorbital pigment on deeper skin, under-eye circles
  od+=vec3(.20,.32,.30)*m2.g*circles; od+=vec3(.10,.16,.18)*(m2.g+m2.r)*dark*.55;
  // lips
  vec3 lipOD=mix(vec3(.26,.78,.70),vec3(.34,.50,.34),dark)*lipNat; vec3 lipSkin=od+lipOD;
  vec3 lipLk=-log(max(cLip,vec3(.004)))+lum*1.1; lipSkin=mix(lipSkin,lipLk,lipstick*.93); od=mix(od,lipSkin,m1.r);
  if(has3){
    float face=isFace>.5?1.:0.; float zone=face*clamp(m1.b*1.1+m3.r*.5+.30*smoothstep(150.,166.,vP.y),0.,1.)*(1.-m1.r)+(1.-face)*.45;
    vec3 f1=dots(vP,4.6,.62*freckles,.10,.34), f2=dots(vP+9.,2.9,.4*freckles,.08,.27); float fr=max(f1.x*(.5+.5*f1.y),f2.x*(.45+.55*f2.y))*zone; od+=vec3(.16,.40,.62)*fr*min(1.,freckles*1.8)*mix(1.,.8,dark);
    vec3 mo=dots(vP+21.,.62,.30*moles,.030,.075); od+=vec3(.75,1.25,1.45)*mo.x*(.55+.45*mo.y)*(1.-m1.r);
    vec3 sp=dots(vP+47.,1.15,.45*spots,.12,.42); od+=vec3(.12,.24,.34)*sp.x*(.4+.6*sp.y)*(.6+.8*vn(vP*7.))*(1.-m1.r);
    float vt=smoothstep(.56,.60,fbm(vP*.42+vec3(moleSeed*3.1))+.18*(vn(vP*2.6)-.5)+.10*(vitiligo-1.)*1.6)*step(.01,vitiligo); od=mix(od,-log(vec3(.80,.55,.45))+d,vt*.94);
  }
  // creases hold a little more colour than the skin around them
  if(isFace>.5&&wrinkles>.01) od+=vec3(.55,1.05,1.05)*clamp(.485-texture(tMid,vUv).g,0.,.25)*min(wrinkles,2.4)*(1.-m1.r)*(1.-.4*dark);
  // shaved beard: follicles from the scan plus the cool tint of hair under the skin
  float bl=m1.g*shave; od+=vec3(.34,.27,.20)*bl*.62*(1.-.4*dark); float s=stub*stubble; od+=(-log(cHair*.8+.012)-od)*clamp(1.-exp(-s*1.25),0.,1.)*.9;
  if(vH>.001){ float fol=vn(vP*17.)*.6+vn(vP*31.)*.4; od+=(-log(cHair*1.6+.02)-od)*clamp(vH*(.55+.9*fol),0.,.92); }
  vec3 c=exp(-od);
  c=mix(c,mix(c,cBlush,.55)*mix(vec3(1.),cBlush*1.2,.35),m1.b*blush);
  c=mix(c,mix(c*c*1.4,cShadow,.75),m2.r*eyeshadow); c=mix(c,cLiner,m2.b*liner);
  float pw=0.; if(has3&&paint.x>.5){ float w=0.; vec3 q=vP; float e=.12*(vn(q*4.)-.5)+.05*(vn(q*13.)-.5); 
    if(paint.x<1.5){ w=smoothstep(.98,.86,abs(q.y-161.8+e*2.4))*isFace; }                                            // eye band
    else if(paint.x<2.5){ float x=abs(q.x); w=(1.-smoothstep(.20,.27,abs(q.y-159.7-.10*(x-4.)+e*1.4)))*step(2.4,x)*step(x,6.0)*isFace; w=max(w,(1.-smoothstep(.20,.27,abs(q.y-158.75-.10*(x-4.)+e*1.4)))*step(2.7,x)*step(x,5.6)*isFace); } // cheek stripes
    else if(paint.x<3.5){ w=(1.-smoothstep(.30,.38,abs(q.x-2.75+e)))*step(150.,q.y)*step(q.y,165.6)*isFace; }          // vertical line through one eye
    else { w=step(0.,q.x+e*2.+.25*sin(q.y*1.1))*isFace; }                                                            // half face
    w*=(.93+.07*smoothstep(.2,.5,fbm(q*3.)))*paint.y; c=mix(c,cPaint,w); pw=w; }
  float rough=baseR-.075*m3.g*(1.)+.02*m1.g; rough=mix(rough,.36,m1.r*.8); rough=mix(rough,.66,pw); 
  o=vec4(sqrt(clamp(c,0.,1.)),rough);
}`;

const bakeBump = NOISE + /* glsl */`
in vec2 vUv; in vec3 vP; in float vF; out vec4 o;
uniform sampler2D tFine, tMid, tM1; uniform float isFace, pores, wrinkles, lumps, scar, res; uniform vec4 scarP;
float H(vec2 u){
  float f,m,w=0.;
  if(isFace>.5){ f=texture(tFine,u).r-.5; vec3 q=texture(tMid,u).rgb; m=q.r-.5; w=(mix(q.g,textureLod(tMid,u,1.6).g,.7)-.502)*3.; } else { vec3 q=texture(tMid,u).rgb; f=q.r-.5; m=q.g-.5; }
  float lip=isFace>.5?texture(tM1,u).r:0.;
  float nk=vP.y>1.?smoothstep(153.4,150.6,vP.y-.35*max(0.,9.-vP.z)):0.;
  return f*.0135*mix(pores,1.15,lip)*(1.-.45*nk)+m*.030*mix(lumps,.75,lip)*(1.-.72*nk)+w*.031*wrinkles*(1.-.4*nk); }
void main(){
  float e=1./res; float hx=(H(vUv+vec2(e,0.))-H(vUv-vec2(e,0.)))/(2.*e), hy=(H(vUv+vec2(0.,e))-H(vUv-vec2(0.,e)))/(2.*e);
  float h=H(vUv), cav=0.; for(int i=0;i<6;i++){ float a=float(i)*1.0472; cav+=H(vUv+vec2(cos(a),sin(a))*e*5.); } cav=h-cav/6.;
  float lip=isFace>.5?texture(tM1,vUv).r:0.; float k=1.-smoothstep(.1,.9,vF);
  o=vec4(vec2(hx,hy)*k/36.+.5, clamp(.5+cav*110.,0.,1.), lip);
}`;

export class SkinBaker {
  constructor(renderer, T, head, k = 1) {
    this.r = renderer; this.T = T; const cap = renderer.capabilities.maxTextureSize >= 4096;
    const rt = (s, o) => { const t = new THREE.WebGLRenderTarget(s, s, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, ...o }); t.texture.anisotropy = 8; return t; };
    this.face = { alb: rt(2048 * k), bump: rt((cap ? 4096 : 2048) * k) }; this.head = { alb: rt(1024 * k), bump: rt(2048 * k) };
    const g = new THREE.BufferGeometry(); const n = head.uv.length / 2, uv = new Float32Array(n * 2), P = new Float32Array(n * 3), fd = new Float32Array(n);
    for (let i = 0; i < n; i++) { uv[i * 2] = head.uv[i * 2] / 65535; uv[i * 2 + 1] = 1 - head.uv[i * 2 + 1] / 65535; for (let k = 0; k < 3; k++) P[i * 3 + k] = head.neutralR[i * 3 + k]; fd[i] = head.fade[head.rv[i]] / 255; }
    g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('fade', new THREE.BufferAttribute(fd, 1)); g.setAttribute('scalp', new THREE.BufferAttribute(new Float32Array(n), 1)); g.setIndex(new THREE.BufferAttribute(head.idx, 1));
    this.geo = g; this.groups = head.meta.groups; const q = new THREE.PlaneGeometry(2, 2); this.quad = q;
    this.u = { tSkin: { value: null }, tMid: { value: null }, tFine: { value: T.face_fine }, tM1: { value: T.mask1 }, tM2: { value: T.mask2 }, tM3: { value: T.mask3 }, isFace: { value: 1 }, ofs: { value: new THREE.Vector2() }, tone: { value: .2 }, res: { value: 4096 },
      cTone: { value: new THREE.Vector3() }, cHair: { value: new THREE.Vector3(.02, .015, .01) }, cLip: { value: new THREE.Vector3(.4, .05, .06) }, cShadow: { value: new THREE.Vector3(.1, .05, .05) }, cBlush: { value: new THREE.Vector3(.7, .2, .2) }, cLiner: { value: new THREE.Vector3(.01, .008, .008) }, cPaint: { value: new THREE.Vector3(.1, .1, .1) }, paint: { value: new THREE.Vector4() },
      redness: { value: 1 }, freckles: { value: 0 }, moles: { value: .2 }, spots: { value: 0 }, blush: { value: 0 }, lipstick: { value: 0 }, lipNat: { value: 1 }, eyeshadow: { value: 0 }, liner: { value: 0 }, circles: { value: .2 }, stubble: { value: 0 }, shave: { value: 0 }, detail: { value: 1 }, vitiligo: { value: 0 }, moleSeed: { value: 1 }, baseR: { value: .46 },
      pores: { value: 1 }, wrinkles: { value: 0 }, lumps: { value: 1 }, scar: { value: 0 }, scarP: { value: new THREE.Vector4() } };
    const mk = (v, f) => new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: v, fragmentShader: 'precision highp float; precision highp int; precision highp sampler2D;\n' + f, uniforms: this.u, depthTest: false, depthWrite: false, side: THREE.DoubleSide });
    this.mats = { alb: [mk(quadVert, bakeAlb), mk(bakeVert, bakeAlb)], bump: [mk(quadVert, bakeBump), mk(bakeVert, bakeBump)] };
    this.mesh = new THREE.Mesh(q); this.mesh.frustumCulled = false; this.scene = new THREE.Scene(); this.scene.add(this.mesh); this.cam = new THREE.Camera();
  }
  set(p) { for (const k in p) if (this.u[k]) { const v = p[k]; if (Array.isArray(v)) this.u[k].value.fromArray(v); else this.u[k].value = v; } }
  bake(what = 'both') {
    const r = this.r, old = r.getRenderTarget(), ac = r.autoClear; r.autoClear = false;
    for (const [name, isFace] of [['face', 1], ['head', 0]]) for (const w of ['alb', 'bump']) {
      if (what !== 'both' && what !== w) continue; const rt = this[name][w]; this.u.isFace.value = isFace; this.u.res.value = rt.width;
      this.u.tSkin.value = isFace ? this.T.face_skin : this.T.head_skin; this.u.tMid.value = isFace ? this.T.face_mid : this.T.head_h;
      rt.texture.generateMipmaps = false; r.setRenderTarget(rt); this.mesh.geometry = this.quad; this.mesh.material = this.mats[w][0]; r.render(this.scene, this.cam);
      const g = this.groups; this.geo.setDrawRange(isFace ? 0 : g[0], isFace ? g[0] : g[1]); this.mesh.geometry = this.geo; this.mesh.material = this.mats[w][1]; for (const [a, b] of w === 'alb' ? [[1, 0], [-1, 0], [0, 1], [0, -1]] : []) { this.u.ofs.value.set(a * 1.6 / rt.width, b * 1.6 / rt.width); r.render(this.scene, this.cam); } this.u.ofs.value.set(0, 0); rt.texture.generateMipmaps = true; r.render(this.scene, this.cam);
    }
    r.setRenderTarget(old); r.autoClear = ac;
  }
}

export const skinVert = VERT_COMMON + /* glsl */`
in vec3 position, normal; in vec2 uv; in vec4 ji, jw; in vec4 aux;   // aux: ao, thickness, fade, redness
uniform mat4 viewMatrix, projectionMatrix; uniform float under, neckU;   // neckU: a roll neck always wins over the throat it wraps
out vec3 vW, vN, vR, vRN; out vec2 vUv; out vec4 vA;
void main(){ mat4 m=skinM(ji,jw); vec4 w=m*vec4(position,1.); vW=w.xyz; vN=mat3(m)*normal; vR=position; vRN=normal; vUv=uv; vA=aux; vec4 v=viewMatrix*w; gl_Position=projectionMatrix*v; v.z-=under+neckU*smoothstep(151.6,149.6,position.y); vec4 q=projectionMatrix*v; gl_Position.z=q.z/q.w*gl_Position.w; }`;

export const skinFrag = FRAG_OUT + LIGHTING + TILE + NOISE + /* glsl */`
in vec3 vW, vN, vR, vRN; in vec2 vUv; in vec4 vA;
uniform sampler2D tAlb, tBump; uniform float isBody, bumpK, tileK, specK, oil, wet, fuzz, tone, sss, lipGloss, roughAdd; uniform vec3 cTone;
void main(){
  vec3 V=normalize(camPos-vW), Ng=normalize(vN); if(!gl_FrontFacing) Ng=-Ng;
  float ao=clamp(vA.x,0.,1.), fade=clamp(vA.z,0.,1.); /* clamped: on real hardware values run past their ends at outlines */ vec3 alb; float rough, cav=.5, lip=0.; vec3 N=Ng;
  vec3 tl=tile3(vR,vRN,.155), tl2=tile3(vR+3.7,vRN,.061);
  vec3 bodyAlb=cTone; float dark=smoothstep(.25,.95,tone);
  { vec3 od=vec3(.10,.62,.46)*((fbm(vR*.22)-.47)*.22+(fbm(vR*.9+11.)-.47)*.12+vA.w*isBody*.22)*(1.-.5*dark)+vec3(.10,.17,.24)*((fbm(vR*.16+31.)-.47)*mix(.2,.5,dark)+vA.w*isBody*dark*.5); od+=tl.g*.13+tl2.g*.10+vec3(-.01,.05,.04)*tl2.b; bodyAlb*=exp(-od); }
  float bodyR=.50+.04*tl2.r;
  if(isBody<.5){ vec4 a=texture(tAlb,vUv), b=texture(tBump,vUv); alb=a.rgb*a.rgb; rough=a.a; cav=b.z; lip=b.a; vec2 g=(b.xy-.50196)*36.*bumpK; N=bumpUV(vW,Ng,vUv,vec2(g.x,g.y));
    float f=smoothstep(.12,.85,fade); alb=mix(alb,bodyAlb,f); rough=mix(rough,bodyR,f); if(fade>.02) N=normalize(mix(N,bumpTri(vR,vRN,N,vW,.155,.011*tileK),f)); }
  else { alb=bodyAlb; rough=bodyR; N=bumpTri(vR,vRN,Ng,vW,.155,.011*tileK); }
  float hoc=hairOcc(vW+Ng*.25); 
  float cv=clamp((cav-.5)*2.,-1.,1.); rough=clamp(rough+roughAdd-oil*.13+max(-cv,0.)*.16-wet*.22,.12,.9); rough=mix(rough,.16,lip*lipGloss); float sc=specK*(1.-max(-cv,0.)*.75)*(1.-.35*max(0.,.6-ao));
  // screen-space variance → keep highlights stable at a distance
  { vec3 dx=dFdx(N),dy=dFdy(N); float k=min(.18,.25*(dot(dx,dx)+dot(dy,dy))); float a=rough*rough; rough=sqrt(sqrt(clamp(a*a+k,0.,1.))); }
  float so_=1.; float nv=max(dot(N,V),.001); vec3 irr=vec3(0.), spec=vec3(0.), trans=vec3(0.); float thick=max(vA.y,0.)*6., tm=isBody>.5?0.:clamp(vA.w,0.,1.), seam=isBody>.5?0.:clamp(-vA.w,0.,1.);
  float rim=mix(1.,smoothstep(.02,.42,dot(Ng,V)),lip);   // lips roll into the mouth: no sky to mirror there
  float a1=max(rough*rough*.62,.006), a2=min(rough*rough*1.75,1.);
  vec3 fwd=normalize(vec3(headInv[0].z,headInv[1].z,headInv[2].z));   // which way the face looks: no light reaches the lips from behind
  for(int k=0;k<NL;k++){ if(lOn[k]<.5) continue; vec3 L=lDir[k]; float nlg=dot(Ng,L), nl=dot(N,L); 
    float s=nlg>-.15?shadowK(k,vW,Ng,.10,1.5,.30):0.; if(lip>.01) s*=mix(1.,smoothstep(-.25,.4,dot(L,fwd)),lip); vec3 H=normalize(L+V); float nh=max(dot(N,H),0.),lh=max(dot(L,H),0.); float nlc=max(nl,0.);
    vec3 E=lCol[k]*s; float term=smoothstep(-.10,.12,nlg); vec3 nls=max(vec3(0.),mix(vec3(nl),vec3(nlg),mix(vec3(.95,.86,.78),vec3(.62,.46,.36),smoothstep(.06,.55,nlg)))); irr+=E*nls*mix(1.,term,.8)*(1.-.028);
    if(nlc>0.){ float F=.028+.972*pow5(1.-lh); float g=clamp(a1+lPar[k].x*.5,0.,1.); float norm=(a1*a1)/(g*g); float sp=.8*D_GGX(g,nh)*V_GGX(a1,nv,nlc)*mix(1.,norm,.0)+.45*D_GGX(a2,nh)*V_GGX(a2,nv,nlc); spec+=E*nlc*sp*F*sc*term; 
      float fz=pow5(1.-nv)*pow(1.-abs(dot(N,L))*.6,2.); spec+=E*fz*fuzz*.16*(alb*.5+.25)*term; }
    // light coming through thin parts (ears, nostrils)
    float back=max(0.,dot(-Ng,L)*.65+.35)*max(0.,.35+.65*dot(-V,L)+.25); vec3 T=exp(-thick*vec3(1.25,5.2,8.4)); float sb=tm>.01&&thick<2.2?shadowK(k,vW-Ng*(.05),-Ng,.35,1.,.4):0.; trans+=lCol[k]*T*back*sb*.42*(1.-lip); }
  float A=ao*mix(1.,hoc,.92); vec3 aoC=pow(vec3(A),vec3(.90,1.02,1.06)); aoC=mix(aoC,aoColor(A,alb),.4);
  irr+=irrad(normalize(mix(N,Ng,.35)))*aoC*.97; float lm=rim*(1.-.93*seam); irr*=mix(.18,1.,rim)*(1.-.88*seam); spec*=lm; so_=lm;
  vec3 R=reflect(-V,N); vec2 ab=dfg(rough,nv); float so=specOcc(A,nv,rough)*mix(1.,hoc*min(hairOcc(vW+R*2.6),hairOcc(vW+R*6.)),.93)*smoothstep(-.35,.25,dot(R,Ng)+.3)*so_; spec+=(envL(R,max(rough*.95,.36))*.55+envL(R,min(1.,rough*1.5))*.45)*(.028*ab.x+ab.y*.55)*sc*so*1.0;
  spec+=so_*irrad(Ng)*pow(1.-nv,4.)*fuzz*.10*A*(alb*.5+.2);
  irr+=tm*trans/max(alb,vec3(.03))*vec3(.9,.42,.3)*mix(1.,.55,dark);
  if(!(irr.x+irr.y+irr.z<1e4)) irr=vec3(.2); if(!(spec.x+spec.y+spec.z<1e4)) spec=vec3(0.); oIrr=vec4(min(irr,vec3(40.)),1.); oCol=vec4(min(spec,vec3(30.)),1.); oAlb=vec4(sqrt(clamp(alb,0.,1.)),sss);
}`;
