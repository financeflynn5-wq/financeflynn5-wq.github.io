// HDR frame graph: MSAA scene -> ambient occlusion -> transparents -> light
// shafts -> bloom -> focus -> film grade.
import * as THREE from 'three';
import { U, GLSL, GLASS_R } from './core.js';

// render targets have no mip chain, and an explicit level lets D3D compile loops without unrolling them
const LOD0 = '#undef texture2D\n#define texture2D(s,u) textureLod(s,u,0.)\n';
const VS = `varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}`;
const tri = new THREE.BufferGeometry(); tri.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)); tri.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
const ocam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
class Pass {
  constructor(fs, uniforms, o = {}) { this.u = uniforms; this.m = new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: LOD0 + fs, uniforms, depthTest: false, depthWrite: false, ...o }); this.mesh = new THREE.Mesh(tri, this.m); this.mesh.frustumCulled = false; this.s = new THREE.Scene(); this.s.add(this.mesh); }
  render(r, t) { r.setRenderTarget(t); r.render(this.s, ocam); }
}
export { Pass };

const RECON = `uniform sampler2D tDepth;uniform mat4 uPI,uVI;uniform vec2 uRes;
// snapped to texel centres: a half-resolution sample lands on a corner and would otherwise flip between rows
vec3 vpos(vec2 uv){uv=(floor(uv*uRes+.02)+.5)/uRes;float d=textureLod(tDepth,uv,0.).r;vec4 p=uPI*vec4(vec3(uv,d)*2.-1.,1.);return p.xyz/p.w;}`;

export class Post {
  constructor(renderer, opt) {
    this.r = renderer; this.opt = opt; const H = THREE.HalfFloatType;
    const rt = (o = {}) => new THREE.WebGLRenderTarget(4, 4, { type: H, format: THREE.RGBAFormat, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, ...o });
    const depth = new THREE.DepthTexture(4, 4, THREE.FloatType);
    this.scene = rt({ depthBuffer: true, samples: opt.msaa, depthTexture: depth });
    this.a = rt(); this.b = rt(); this.ao = rt({ format: THREE.RedFormat }); this.ao2 = rt({ format: THREE.RedFormat }); this.vol = rt(); this.vol2 = rt(); this.ldr = rt({ type: THREE.UnsignedByteType });
    this.mips = Array.from({ length: 7 }, () => rt({ format: THREE.RGBAFormat }));
    this.depth = depth; const D = { tDepth: { value: depth }, uPI: { value: new THREE.Matrix4() }, uVI: { value: new THREE.Matrix4() }, uRes: { value: new THREE.Vector2() } }; this.D = D;
    this.uProj = { value: new THREE.Matrix4() };
    this.pAO = new Pass(`${RECON} varying vec2 vUv;uniform mat4 uP;uniform float uTime;
      void main(){ float d0=texture2D(tDepth,vUv).r; if(d0>=.99999){gl_FragColor=vec4(1.);return;} vec3 p=vpos(vUv); float zz=-p.z; if(zz>140.){gl_FragColor=vec4(1.);return;}
        vec2 e=1./uRes; vec3 px=vpos(vUv+vec2(e.x,0.)),mx=vpos(vUv-vec2(e.x,0.)),py=vpos(vUv+vec2(0.,e.y)),my=vpos(vUv-vec2(0.,e.y));
        vec3 dx=abs(px.z-p.z)<abs(p.z-mx.z)?px-p:p-mx, dy=abs(py.z-p.z)<abs(p.z-my.z)?py-p:p-my; vec3 n=normalize(cross(dx,dy));
        float R=mix(.55,2.6,smoothstep(4.,60.,zz)); float rs=R*uP[1][1]*.5/zz; rs=min(rs,.22); float rot=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))*6.2831; float occ=0.;
        for(int i=0;i<12;i++){ float r=(float(i)+.6)/12.; float a=float(i)*2.39996+rot; vec2 o=vec2(cos(a)*uRes.y/uRes.x,sin(a))*rs*r; vec3 q=vpos(vUv+o)-p; float l=length(q); occ+=max(0.,dot(q,n)/l-.09)*smoothstep(R*1.6,R*.35,l); }
        float ao=1.-occ/12.*2.5; gl_FragColor=vec4(mix(clamp(ao,0.,1.),1.,smoothstep(90.,140.,zz)));}`, { ...D, uP: this.uProj, uTime: U.uTime });
    this.pAOb = new Pass(`${RECON} varying vec2 vUv;uniform sampler2D tA;uniform vec2 uDir; void main(){ float z=vpos(vUv).z,s=0.,w=0.; for(int i=-3;i<=3;i++){ vec2 u=vUv+uDir*float(i); float k=exp(-float(i*i)*.12)*exp(-abs(vpos(u).z-z)/(.03*abs(z)+.05)); s+=texture2D(tA,u).r*k;w+=k;} gl_FragColor=vec4(s/w);}`, { ...D, tA: { value: null }, uDir: { value: new THREE.Vector2() } });
    this.pComp = new Pass(`varying vec2 vUv;uniform sampler2D tC,tA;void main(){vec4 c=texture2D(tC,vUv); if(!(c.r+c.g+c.b<1e6&&c.r+c.g+c.b>=-1.)) c=vec4(.12,.09,.07,1.); float a=texture2D(tA,vUv).r;float l=dot(c.rgb,vec3(.3,.6,.1));vec3 t=mix(vec3(a*a,a,a*.96+.04)*a,vec3(1.),smoothstep(.6,3.,l)*.6);gl_FragColor=vec4(min(c.rgb*mix(vec3(a),t,.35),vec3(60.)),1.);}`, { tC: { value: this.scene.texture }, tA: { value: this.ao.texture } });
    this.pVol = new Pass(`${GLSL}${RECON} varying vec2 vUv; uniform highp sampler2DShadow uShadow;uniform mat4 uShadowM[4];uniform sampler2D uMapA;uniform highp sampler2D uNrm;uniform vec3 uCamP;uniform int uSteps;
      float sh(vec3 w){ vec4 q=uShadowM[1]*vec4(w,1.); vec2 a=abs(q.xy-.5); float s; if(max(a.x,a.y)<.49) s=textureLod(uShadow,vec3(vec2(.5,0.)+q.xy*.5,q.z),0.); else { q=uShadowM[2]*vec4(w,1.); a=abs(q.xy-.5); if(max(a.x,a.y)<.49) s=textureLod(uShadow,vec3(vec2(0.,.5)+q.xy*.5,q.z),0.); else { q=uShadowM[3]*vec4(w,1.); s=textureLod(uShadow,vec3(vec2(.5)+q.xy*.5,q.z),0.); } }
        vec2 u=(w.xz+1024.)/2048.; vec4 A=texture2D(uMapA,u); float top=mix(A.a,A.b,step(.5,uDay))*204.; return s*smoothstep(-2.,6.,w.y-texture2D(uNrm,u).b-top); }
      void main(){ vec3 v=vpos(vUv); float L=length(v); vec3 d=normalize((uVI*vec4(v,0.)).xyz); L=min(L,260.); float j=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))); float S=float(uSteps); float acc=0.,T=1.;
        float c=dot(d,uLightDir); float ph=.18+1.9*pow(max(c,0.),7.)+.5*pow(max(c,0.),2.); float prev=0.;
        for(int i=0;i<uSteps;i++){ float t=pow((float(i)+j)/S,1.7)*L; float dt=t-prev; prev=t; vec3 w=uCamP+d*t; float y=max(w.y-gH(w.xz),0.); float den=.0038*exp(-y*.055)+.0010; den*=.65+.7*vn(w.xz*.045+uTime*.12); acc+=sh(w)*den*dt; }
        vec3 lc=uLightCol*mix(vec3(.55,.75,1.),vec3(1.,.80,.76),uDay); gl_FragColor=vec4(lc*acc*ph*uHaze*.115,1.); }`.replace('void main(){ vec3 v=vpos', 'float gH(vec2 p){return texture2D(uNrm,(p+1024.)/2048.).b;}\nvoid main(){ vec3 v=vpos'), { ...U, ...D, uCamP: U.uCam, uSteps: { value: opt.volSteps } });
    this.pVolb = new Pass(`${RECON} varying vec2 vUv;uniform sampler2D tA;uniform vec2 uDir; void main(){ float z=vpos(vUv).z;vec3 s=vec3(0.);float w=0.; for(int i=-4;i<=4;i++){ vec2 u=vUv+uDir*float(i); float k=exp(-float(i*i)*.09)*exp(-abs(vpos(u).z-z)/(.08*abs(z)+.2)); s+=texture2D(tA,u).rgb*k;w+=k;} gl_FragColor=vec4(s/w,1.);}`, { ...D, tA: { value: null }, uDir: { value: new THREE.Vector2() } });
    this.pAdd = new Pass(`varying vec2 vUv;uniform sampler2D tA;void main(){gl_FragColor=vec4(texture2D(tA,vUv).rgb,1.);}`, { tA: { value: this.vol.texture } }, { blending: THREE.AdditiveBlending, transparent: true });
    this.pDown = new Pass(`varying vec2 vUv;uniform sampler2D tA;uniform vec2 uT;uniform float uF; void main(){ vec3 s=vec3(0.); vec3 c=texture2D(tA,vUv).rgb; s+=c*.125; for(int i=0;i<4;i++){vec2 o=vec2(float(i&1)*2.-1.,float(i>>1)*2.-1.); s+=texture2D(tA,vUv+o*uT).rgb*.125; s+=texture2D(tA,vUv+o*uT*2.).rgb*.03125; } s+=(texture2D(tA,vUv+vec2(2.,0.)*uT).rgb+texture2D(tA,vUv-vec2(2.,0.)*uT).rgb+texture2D(tA,vUv+vec2(0.,2.)*uT).rgb+texture2D(tA,vUv-vec2(0.,2.)*uT).rgb)*.0625; if(uF>.5){ s=min(s,vec3(40.)); float l=max(s.r,max(s.g,s.b)); s*=smoothstep(.7,1.9,l)*.9+.02; } gl_FragColor=vec4(s,1.);}`, { tA: { value: null }, uT: { value: new THREE.Vector2() }, uF: { value: 0 } });
    this.pUp = new Pass(`varying vec2 vUv;uniform sampler2D tA;uniform vec2 uT;uniform float uK; void main(){ vec3 s=texture2D(tA,vUv).rgb*4.; s+=(texture2D(tA,vUv+vec2(uT.x,0.)).rgb+texture2D(tA,vUv-vec2(uT.x,0.)).rgb+texture2D(tA,vUv+vec2(0.,uT.y)).rgb+texture2D(tA,vUv-vec2(0.,uT.y)).rgb)*2.; s+=texture2D(tA,vUv+uT).rgb+texture2D(tA,vUv-uT).rgb+texture2D(tA,vUv+vec2(uT.x,-uT.y)).rgb+texture2D(tA,vUv+vec2(-uT.x,uT.y)).rgb; gl_FragColor=vec4(s/16.*uK,1.);}`, { tA: { value: null }, uT: { value: new THREE.Vector2() }, uK: { value: 1 } }, { blending: THREE.AdditiveBlending, transparent: true });
    this.pDof = new Pass(`${RECON} varying vec2 vUv;uniform sampler2D tA;uniform float uFocus,uAp; float coc(float z){return clamp(abs(z-uFocus)/z*uAp,0.,1.);} void main(){ float z=-vpos(vUv).z; float c0=coc(z); vec3 s=texture2D(tA,vUv).rgb; float w=1.; float R=.020; float j=fract(52.98*fract(dot(gl_FragCoord.xy,vec2(.0671,.00584))))*6.28; for(int i=0;i<40;i++){ float r=sqrt((float(i)+.5)/40.),a=float(i)*2.39996+j; vec2 o=vec2(cos(a)*uRes.y/uRes.x,sin(a))*r*R; float zz=-vpos(vUv+o).z,c=coc(zz); float k=zz<z-.3?c:min(c,c0); k=smoothstep(r-.12,r+.12,k)*(.0+k); vec3 t=texture2D(tA,vUv+o).rgb; k*=1.+min(dot(t,vec3(.33)),6.)*.5; s+=t*k;w+=k; } gl_FragColor=vec4(s/w,1.);}`, { ...D, tA: { value: null }, uFocus: { value: 10 }, uAp: { value: 0 } });
    this.g = { uExp: { value: 1 }, uFade: { value: 0 }, uBars: { value: 0 }, uSunUv: { value: new THREE.Vector3() }, uSpeed: { value: 0 }, uWhite: { value: 0 }, uBloom: { value: 1 }, uSat: { value: 1 } };
    this.pGrade = new Pass(`${GLSL} varying vec2 vUv;uniform sampler2D tA,tB,tDepth;uniform vec2 uRes;uniform float uExp,uFade,uBars,uSpeed,uWhite,uBloom,uSat;uniform vec3 uSunUv;
      vec3 agx(vec3 v){ // AgX base transform with a contrasty look on top
        v=mat3(.842479062253094,.0423282422610123,.0423756549057051,.0784335999999992,.878468636469772,.0784336,.0792237451477643,.0791661274605434,.879142973793104)*v;
        v=clamp(log2(max(v,1e-10)),-12.47393,4.026069);v=(v+12.47393)/16.5;vec3 x=v,x2=x*x,x4=x2*x2;
        v=15.5*x4*x2-40.14*x4*x+31.96*x4-6.868*x2*x+.4298*x2+.1191*x-.00232;
        float l=dot(v,vec3(.2126,.7152,.0722)); v=pow(max(v,0.),vec3(1.34,1.35,1.37))*1.13; l=dot(v,vec3(.2126,.7152,.0722)); v=l+(v-l)*1.36*uSat;
        v=mat3(1.19687900512017,-.0528968517574562,-.0529716355144438,-.0980208811401368,1.15190312990417,-.0980434501171241,-.0990297440797205,-.0989611768448433,1.15107367264116)*v; return pow(clamp(v,0.,1.),vec3(1.)); }
      void main(){ vec2 c=vUv-.5; float r2=dot(c,c); vec2 ca=c*r2*(.0035+uSpeed*.004); vec3 h; h.r=texture2D(tA,vUv+ca).r; h.g=texture2D(tA,vUv).g; h.b=texture2D(tA,vUv-ca).b;
        // sharpen a touch before the curve
        vec2 e=1./uRes; vec3 nb=(texture2D(tA,vUv+vec2(e.x,0.)).rgb+texture2D(tA,vUv-vec2(e.x,0.)).rgb+texture2D(tA,vUv+vec2(0.,e.y)).rgb+texture2D(tA,vUv-vec2(0.,e.y)).rgb)*.25; vec3 dd=h-nb; h+=clamp(dd,-.12*(h+.05),.12*(h+.05))*.9;
        vec3 bl=texture2D(tB,vUv).rgb; h=mix(h,bl,.055*uBloom)+bl*.028*uBloom;
        if(uSunUv.z>0.){ vec2 s=uSunUv.xy; vec2 ax=vec2(uRes.x/uRes.y,1.); vec3 fl=vec3(0.); vec2 g=.5-s; for(int i=0;i<5;i++){ float k=.35+float(i)*.42; vec2 p=(vUv-(s+g*k))*ax; float rad=.018+.03*h11(float(i)+3.); float d=length(p); fl+=hue(.05+float(i)*.17)*smoothstep(rad,rad*.82,d)*(.25+.75*smoothstep(rad*.5,rad,d))*.045; } float st=exp(-abs((vUv.y-s.y))*90.)*exp(-abs(vUv.x-s.x)*2.6); fl+=vec3(.4,.65,1.)*st*.11; h+=fl*uSunUv.z*uLightCol*.22; }
        h*=uExp; h*=1.-r2*.62; vec3 o=agx(h);
        o=mix(o,o*o*(3.-2.*o),.18); float l=dot(o,vec3(.3,.6,.1)); o+=mix(vec3(-.010,.004,.014),vec3(.014,.004,-.012),smoothstep(.1,.75,l));
        float gr=h21(gl_FragCoord.xy+fract(uTime*7.13)*431.)-.5; o+=gr*.026*(1.-l*.6);
        o=mix(o,vec3(1.),uWhite); o*=1.-uFade; float bar=uBars*.115; o*=step(bar,vUv.y)*step(vUv.y,1.-bar);
        gl_FragColor=vec4(o,1.);}`, { ...U, ...this.g, tA: { value: null }, tB: { value: this.mips[0].texture }, tDepth: { value: depth }, uRes: D.uRes });
    this.pFX = new Pass(`varying vec2 vUv;uniform sampler2D tA;uniform vec2 uRes;float L(vec3 c){return dot(c,vec3(.299,.587,.114));}
      void main(){ vec2 e=1./uRes; vec3 m=texture2D(tA,vUv).rgb; float a=L(texture2D(tA,vUv+vec2(-1,-1)*e).rgb),b=L(texture2D(tA,vUv+vec2(1,-1)*e).rgb),c=L(texture2D(tA,vUv+vec2(-1,1)*e).rgb),d=L(texture2D(tA,vUv+vec2(1,1)*e).rgb),l=L(m); float mn=min(l,min(min(a,b),min(c,d))),mx=max(l,max(max(a,b),max(c,d)));
        if(mx-mn<max(.05,mx*.13)){gl_FragColor=vec4(m,1.);return;} vec2 dr=vec2(-((a+b)-(c+d)),(a+c)-(b+d)); float rd=max((a+b+c+d)*.03125,.0078); float im=1./(min(abs(dr.x),abs(dr.y))+rd); dr=clamp(dr*im,-8.,8.)*e;
        vec3 A=.5*(texture2D(tA,vUv+dr*(1./3.-.5)).rgb+texture2D(tA,vUv+dr*(2./3.-.5)).rgb),B=A*.5+.25*(texture2D(tA,vUv+dr*-.5).rgb+texture2D(tA,vUv+dr*.5).rgb); float lb=L(B); gl_FragColor=vec4(lb<mn||lb>mx?A:B,1.);}`, { tA: { value: this.ldr.texture }, uRes: D.uRes });
    this.dof = { on: 0, focus: 10 };
  }
  /** every full-screen pass in one scene, for compiling ahead */
  all() { const s = new THREE.Scene(); for (const p of Object.values(this)) if (p instanceof Pass) s.add(new THREE.Mesh(tri, p.m)); return s; }
  /** switch effects without rebuilding the graph */
  setOpt(o) { this.opt = o; if (this.scene.samples !== o.msaa) { this.scene.samples = o.msaa; this.scene.dispose(); } this.pVol.u.uSteps.value = o.volSteps; if (!o.ao) this.aoClean = false; }
  size(w, h) {
    this.w = w; this.h = h; this.scene.setSize(w, h); this.a.setSize(w, h); this.b.setSize(w, h); this.ldr.setSize(w, h); const w2 = w >> 1, h2 = h >> 1;
    this.ao.setSize(w2, h2); this.ao2.setSize(w2, h2); this.vol.setSize(w2, h2); this.vol2.setSize(w2, h2); let x = w2, y = h2; for (const m of this.mips) { m.setSize(Math.max(2, x), Math.max(2, y)); x >>= 1; y >>= 1; } this.D.uRes.value.set(w, h);
  }
  render({ backScene, backCam, scene, camera, fxScene }) {
    const r = this.r, D = this.D; r.autoClear = false;
    r.setRenderTarget(this.scene); r.setClearColor(0, 1); r.clear(true, true, false);
    r.render(backScene, backCam); r.clear(false, true, false); r.render(scene, camera);
    D.uPI.value.copy(camera.projectionMatrixInverse); D.uVI.value.copy(camera.matrixWorld); this.uProj.value.copy(camera.projectionMatrix);
    const w2 = this.ao.width, h2 = this.ao.height;
    if (this.opt.ao) { this.pAO.render(r, this.ao); this.pAOb.u.tA.value = this.ao.texture; this.pAOb.u.uDir.value.set(1 / w2, 0); this.pAOb.render(r, this.ao2); this.pAOb.u.tA.value = this.ao2.texture; this.pAOb.u.uDir.value.set(0, 1 / h2); this.pAOb.render(r, this.ao); }
    else { r.setRenderTarget(this.ao); r.setClearColor(0xffffff, 1); r.clear(); r.setClearColor(0, 1); }
    this.pComp.render(r, this.a);
    // water needs a copy of what is behind it
    if (!fxScene.hideWater) { this.pComp.render(r, this.b); fxScene.setSource(this.b.texture, this.depth, camera, D.uRes.value); fxScene.only('water'); r.setRenderTarget(this.a); r.render(fxScene.scene, camera); }
    if (this.opt.vol) { this.pVol.render(r, this.vol); this.pVolb.u.tA.value = this.vol.texture; this.pVolb.u.uDir.value.set(1 / w2, 0); this.pVolb.render(r, this.vol2); this.pVolb.u.tA.value = this.vol2.texture; this.pVolb.u.uDir.value.set(0, 1 / h2); this.pVolb.render(r, this.vol); this.pAdd.render(r, this.a); }
    fxScene.setSource(this.b.texture, this.depth, camera, D.uRes.value); fxScene.only('fx'); r.setRenderTarget(this.a); r.render(fxScene.scene, camera);
    let src = this.a;
    if (this.dof.on > .01) { this.pDof.u.tA.value = this.a.texture; this.pDof.u.uFocus.value = this.dof.focus; this.pDof.u.uAp.value = this.dof.on; this.pDof.render(r, this.b); src = this.b; }
    let prev = src; this.mips.forEach((m, i) => { this.pDown.u.tA.value = prev.texture; this.pDown.u.uT.value.set(1 / prev.width, 1 / prev.height); this.pDown.u.uF.value = i ? 0 : 1; this.pDown.render(r, m); prev = m; });
    for (let i = this.mips.length - 1; i > 0; i--) { this.pUp.u.tA.value = this.mips[i].texture; this.pUp.u.uT.value.set(1 / this.mips[i].width, 1 / this.mips[i].height); this.pUp.u.uK.value = i > 4 ? .75 : .92; this.pUp.render(r, this.mips[i - 1]); }
    this.pGrade.u.tA.value = src.texture; this.pGrade.render(r, this.ldr); this.pFX.render(r, null);
  }
}
