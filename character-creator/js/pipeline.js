// Frame pipeline: soft shadow maps, a 3-target main pass, screen-space skin scattering, temporal supersampling and the final grade.
import * as THREE from '../lib/three.module.js';
import { NL, VERT_COMMON, LIGHTING } from './glsl.js';

const V3 = THREE.Vector3, M4 = THREE.Matrix4;
const fsVert = 'precision highp float; in vec3 position; out vec2 uv; void main(){ uv=position.xy*.5+.5; gl_Position=vec4(position.xy,0.,1.); }';
const HEAD = 'precision highp float; precision highp int; precision highp sampler2D; precision highp sampler3D; in vec2 uv; out vec4 o;\n';
const pass = (fs, u, opt = {}) => new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: fsVert, fragmentShader: HEAD + fs, uniforms: u, depthTest: false, depthWrite: false, blending: THREE.NoBlending, ...opt });

// Sum-of-Gaussians skin profile (mm²), after d'Eon & Luebke
const GAUSS = [[.0064, .233, .455, .649], [.0484, .100, .336, .344], [.187, .118, .198, 0], [.567, .113, .007, .007], [1.99, .358, .004, 0], [7.41, .078, 0, 0]];
function sssKernel(n, range) {
  const k = [], h = (n - 1) / 2; for (let i = 0; i < n; i++) { const u = (i - h) / h, r = Math.sign(u) * u * u * range; k.push([r, 0, 0, 0]); }
  for (let i = 0; i < n; i++) { const a = i > 0 ? Math.abs(k[i][0] - k[i - 1][0]) : 0, b = i < n - 1 ? Math.abs(k[i][0] - k[i + 1][0]) : 0, area = (a + b) / 2; for (const [v, ...w] of GAUSS) { const g = Math.exp(-(k[i][0] ** 2) / (2 * v)) / Math.sqrt(2 * Math.PI * v); for (let c = 0; c < 3; c++) k[i][c + 1] += w[c] * g * area; } }
  for (let c = 1; c < 4; c++) { const s = k.reduce((a, x) => a + x[c], 0); for (const x of k) x[c] /= s; }
  return k.map(x => new THREE.Vector4(x[1], x[2], x[3], x[0] / 10));       // offsets in cm
}

export const QUALITY = {
  low: { msaa: 0, shadow: 1024, nblock: 8, ntap: 10, sss: 11, scale: .75 }, medium: { msaa: 2, shadow: 2048, nblock: 10, ntap: 14, sss: 15, scale: 1 }, high: { msaa: 4, shadow: 2048, nblock: 14, ntap: 22, sss: 21, scale: 1 }, ultra: { msaa: 4, shadow: 4096, nblock: 18, ntap: 32, sss: 25, scale: 1.35 },
};

export class Pipeline {
  constructor(canvas, q = 'high') {
    const r = this.r = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: false });
    r.outputColorSpace = THREE.LinearSRGBColorSpace; r.toneMapping = THREE.NoToneMapping; r.autoClear = false; r.info.autoReset = false; r.shadowMap.enabled = false;
    this.gl = r.getContext(); this.floatBlend = !!this.gl.getExtension('EXT_float_blend'); this.gl.getExtension('EXT_color_buffer_float'); this.gl.getExtension('OES_texture_float_linear');
    this.cam = new THREE.PerspectiveCamera(24, 1, 5, 2000); this.scene = new THREE.Scene(); this.items = []; this.frame = 0; this.still = 0;
    const Ux = this.U = { camPos: { value: new V3() }, frame: { value: 0 }, lDir: { value: [] }, lCol: { value: [] }, lPar: { value: [] }, lMat: { value: [] }, lOn: { value: [1, 1, 1] }, lMap0: { value: null }, lMap1: { value: null }, lMap2: { value: null }, lUp: { value: [] }, sh: { value: [] }, envMap: { value: null }, envGain: { value: 1 }, envRot: { value: 0 }, exposureK: { value: 1 }, hairVol: { value: null }, hvMin: { value: new V3() }, hvInv: { value: new V3(1, 1, 1) }, hvOn: { value: 0 }, headInv: { value: new M4() }, boneTex: { value: null }, px: { value: 1 }, resY: { value: 1000 }, time: { value: 0 }, sMat: { value: new M4() }, sDir: { value: new V3(0, 0, 1) }, sTexel: { value: .03 } };
    for (let i = 0; i < NL; i++) { Ux.lDir.value.push(new V3(0, 0, 1)); Ux.lCol.value.push(new V3()); Ux.lPar.value.push(new THREE.Vector4(.1, 100, .05, .1)); Ux.lMat.value.push(new M4()); }
    for (let i = 0; i < 9; i++) Ux.sh.value.push(new V3());
    this.lights = []; this.focus = { c: new V3(0, 158, 2), r: 26, z: 70 };
    this.quadScene = new THREE.Scene(); const tg = new THREE.BufferGeometry(); tg.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)); this.quad = new THREE.Mesh(tg); this.quad.frustumCulled = false; this.quadScene.add(this.quad); this.qcam = new THREE.Camera();
    this.w = this.h = 0; this.mats(); this.setQuality(q); this.prevVP = new M4(); this.look = { exposure: .82, contrast: 1.32, sat: 1.27, temp: 0, vignette: .22, grain: .012, bloom: .05, sharpen: .25 };
    this.bg = { mode: 0, top: new V3(.05, .05, .055), bot: new V3(.02, .02, .022), glow: new V3(.12, .115, .11), blur: .42, gain: 1, floor: 0 };
  }

  mats() {
    const t = () => ({ value: null }), U = this.U;
    this.sssM = pass(`
uniform sampler2D tIrr,tAlb,tDep; uniform vec2 dir; uniform float pxPerCm1, near, far, wid, jit; uniform vec4 K[NK];
float lin(float d){ return near*far/(far-d*(far-near)); }
void main(){ vec4 c=texture(tIrr,uv); float m=texture(tAlb,uv).a; if(m<.02){ o=vec4(0.); return; }
#ifdef FIRST
 c.rgb/=m;
#endif
 float z=lin(texture(tDep,uv).r); vec2 st=dir*(pxPerCm1/z)*wid; if(abs(st.x)+abs(st.y)<.0012){ o=vec4(c.rgb,1.); return; }
 vec3 s=vec3(0.),w=vec3(0.); 
 for(int i=0;i<NK;i++){ vec2 q=uv+st*K[i].w; vec4 a=texture(tIrr,q); float mm=texture(tAlb,q).a; float dz=lin(texture(tDep,q).r)-z; float b=mm*exp(-dz*dz*9.); 
#ifdef FIRST
  a.rgb/=max(mm,.02); mm*=step(.02,mm);
#endif
  if(abs(K[i].w)<1e-6) b=max(b,.05); vec3 k=K[i].rgb*b; s+=a.rgb*k; w+=k; }
 s/=max(w,vec3(1e-4)); s.r=min(s.r,max(c.r,max(s.g,s.b)*2.2+.004)); o=vec4(s,1.); }`   // light that spreads into shadow stays skin coloured, never neon red
, { tIrr: t(), tAlb: t(), tDep: t(), dir: { value: new THREE.Vector2() }, pxPerCm1: { value: 1 }, near: { value: 5 }, far: { value: 2000 }, wid: { value: 1.25 }, jit: { value: 0 }, K: { value: [] } }, { defines: { NK: 21 } });
    this.compM = pass(LIGHTING + `
uniform sampler2D tIrr,tCol,tAlb,tDep; uniform mat4 invVP; uniform vec3 bgTop,bgBot,bgGlow; uniform float bgMode,bgBlur,bgGain,aspect,fig; uniform vec2 glowP; uniform vec4 feet[4];
// how much of the sky a rounded foot hides from a point on the ground
float footOcc(vec3 p, vec4 a, vec4 b){ vec3 ab=b.xyz-a.xyz; float t=clamp(dot(p-a.xyz,ab)/max(dot(ab,ab),1e-4),0.,1.); vec3 q=a.xyz+ab*t-p; float r=mix(a.w,b.w,t),d2=dot(q,q); return clamp(q.y*r*r/(d2*sqrt(d2)),0.,1.); }
vec3 skyAt(vec3 d){ vec3 e=envDir(d); return textureLod(envMap,vec2(atan(e.x,e.z)/6.2831853+.5,acos(clamp(e.y,-1.,1.))/3.14159265),bgBlur*5.).rgb*envGain*bgGain; }
void main(){ vec4 c=texture(tCol,uv), a=texture(tAlb,uv); vec3 b=texture(tIrr,uv).rgb; vec3 col=c.rgb; if(a.a>.02) col+=b*a.rgb*a.rgb/a.a;
 float cov=clamp(c.a,0.,1.); if(cov<.999){ vec3 bg; vec4 p=invVP*vec4(uv*2.-1.,1.,1.); vec3 d=normalize(p.xyz/p.w-camPos);
   vec3 P=vec3(0.); float gr=0.,R=1e5; if(d.y<-1e-4){ P=camPos-d*camPos.y/d.y; R=length(P.xz); gr=1.-smoothstep(170.,620.,R); }
   if(bgMode>.5){ vec3 e=d; if(gr>0.) e=normalize(mix(d,normalize(P-vec3(0.,150.,0.)),gr)); bg=skyAt(e); }
   else { float g=smoothstep(0.,1.,uv.y); bg=mix(bgBot,bgTop,g); vec2 q=(uv-glowP)*vec2(aspect,1.); bg+=bgGlow*exp(-dot(q,q)*3.2); if(gr>0.) bg=mix(bg,bgBot*1.35+bgGlow*exp(-R*R/26000.)*.95,gr*fig); }
   if(gr>0.&&fig>0.){ vec3 n=vec3(0.,1.,0.); float occ=(1.-footOcc(P,feet[0],feet[1])*.92)*(1.-footOcc(P,feet[2],feet[3])*.92)*(1.-.30*exp(-R*R/1500.)); vec3 am=irrad(n)*.97+.004, un=am, li=am*occ;
     for(int k=0;k<NL;k++){ float nl=lDir[k].y; if(nl<=.02||lOn[k]<.5) continue; vec3 e=lCol[k]*nl; float v=shadowK(k,P,n,.25,1.6,.2); un+=e; li+=e*v*mix(1.,occ,.6); } bg*=mix(vec3(1.),li/un,gr*fig*.94); }
   col+=bg*(1.-cov); }
 o=vec4(max(col,vec3(0.)),cov); }`, { ...U, tIrr: t(), tCol: t(), tAlb: t(), tDep: t(), invVP: { value: new M4() }, bgTop: { value: new V3() }, bgBot: { value: new V3() }, bgGlow: { value: new V3() }, bgMode: { value: 0 }, bgBlur: { value: .4 }, bgGain: { value: 1 }, aspect: { value: 1 }, fig: { value: 1 }, glowP: { value: new THREE.Vector2(.5, .55) }, feet: { value: [0, 1, 2, 3].map(() => new THREE.Vector4(0, 4, 0, 4)) } }, { defines: { NBLOCK: 8, NTAP: 12, SMR: '2048.0' } });
    this.taaM = pass(`
uniform sampler2D tCur,tHist,tDep; uniform mat4 invVP,prevVP; uniform vec2 res; uniform vec3 camPos; uniform float blend, clampK, exposure;
vec3 tm(vec3 c){ c*=exposure; return c/(1.+max(c.r,max(c.g,c.b))); } vec3 itm(vec3 c){ return c/max(1e-4,1.-max(c.r,max(c.g,c.b)))/exposure; }
vec3 yc(vec3 c){ return vec3(dot(c,vec3(.25,.5,.25)),dot(c,vec3(.5,0.,-.5)),dot(c,vec3(-.25,.5,-.25))); } vec3 iyc(vec3 c){ float t=c.x-c.z; return vec3(t+c.y,c.x+c.z,t-c.y); }
vec3 hist(vec2 u){ vec2 p=u*res,c=floor(p-.5)+.5,f=p-c; vec2 w0=f*(-.5+f*(1.-.5*f)),w1=1.+f*f*(-2.5+1.5*f),w2=f*(.5+f*(2.-1.5*f)),w3=f*f*(-.5+.5*f); vec2 w12=w1+w2,o12=w2/w12; vec2 a=(c-1.)/res,b=(c+o12)/res,d=(c+2.)/res;
 vec3 s=texture(tHist,vec2(b.x,a.y)).rgb*w12.x*w0.y+texture(tHist,vec2(a.x,b.y)).rgb*w0.x*w12.y+texture(tHist,b).rgb*w12.x*w12.y+texture(tHist,vec2(d.x,b.y)).rgb*w3.x*w12.y+texture(tHist,vec2(b.x,d.y)).rgb*w12.x*w3.y; float w=w12.x*w0.y+w0.x*w12.y+w12.x*w12.y+w3.x*w12.y+w12.x*w3.y; return max(s/w,vec3(0.)); }
void main(){ vec3 c=tm(texture(tCur,uv).rgb); if(blend>=1.){ o=vec4(itm(c),1.); return; }
 if(clampK<=0.){ vec3 h=tm(texture(tHist,uv).rgb); o=vec4(itm(mix(h,c,blend)),1.); return; }
 float dmin=1.; vec3 m1=vec3(0.),m2=vec3(0.); for(int x=-1;x<=1;x++)for(int y=-1;y<=1;y++){ vec2 q=uv+vec2(x,y)/res; dmin=min(dmin,textureLod(tDep,q,0.).r); vec3 k=yc(tm(texture(tCur,q).rgb)); m1+=k; m2+=k*k; }
 vec4 p=invVP*vec4(uv*2.-1.,dmin*2.-1.,1.); p/=p.w; if(dmin>=1.){ vec3 d=p.xyz-camPos; if(d.y<-1e-4*length(d)) p.xyz=camPos+d*min(1.,camPos.y/-d.y); } vec4 q=prevVP*p; vec2 pu=q.xy/q.w*.5+.5; if(any(lessThan(pu,vec2(0.)))||any(greaterThan(pu,vec2(1.)))){ o=vec4(itm(c),1.); return; }
 m1/=9.; vec3 sg=sqrt(max(m2/9.-m1*m1,0.)); vec3 h=yc(tm(hist(pu))); vec3 e=sg*clampK+.0008+.012*abs(m1.x); vec3 d=h-m1; vec3 a=abs(d/e); float k=max(a.x,max(a.y,a.z)); if(k>1.) h=m1+d/k; o=vec4(itm(clamp(mix(iyc(h),c,blend),0.,.997)),1.); }`, { tCur: t(), tHist: t(), tDep: t(), camPos: U.camPos, invVP: { value: new M4() }, prevVP: { value: new M4() }, res: { value: new THREE.Vector2() }, blend: { value: 1 }, clampK: { value: 1.2 }, exposure: { value: 1 } });
    this.downM = pass('uniform sampler2D t; uniform vec2 px; void main(){ vec3 c=texture(t,uv).rgb*4.; c+=texture(t,uv+px*vec2(1.,1.)).rgb+texture(t,uv+px*vec2(-1.,1.)).rgb+texture(t,uv+px*vec2(1.,-1.)).rgb+texture(t,uv-px).rgb; o=vec4(min(c/8.,vec3(24.)),1.); }', { t: t(), px: { value: new THREE.Vector2() } });
    this.upM = pass('uniform sampler2D t; uniform vec2 px; uniform float k; void main(){ vec3 c=vec3(0.); for(int x=-1;x<=1;x++)for(int y=-1;y<=1;y++) c+=texture(t,uv+px*vec2(x,y)).rgb*(x==0?2.:1.)*(y==0?2.:1.); o=vec4(c/16.*k,1.); }', { t: t(), px: { value: new THREE.Vector2() }, k: { value: 1 } }, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation, transparent: true });
    this.outM = pass(`
uniform sampler2D t,tB; uniform vec2 px; uniform float exposure,contrast,sat,temp,vignette,grain,bloom,sharpen,seed,aspect,fade;
// AgX-style curve (Troy Sobotka's transform, polynomial fit by Benjamin Wrensch)
vec3 agx(vec3 v){ const mat3 A=mat3(.842479062253094,.0423282422610123,.0423756549057051,.0784335999999992,.878468636469772,.0784336,.0792237451477643,.0791661274605434,.879142973793104);
 v=A*v; v=clamp(log2(max(v,vec3(1e-10))),-12.47393,4.026069); v=(v+12.47393)/16.5; vec3 x2=v*v,x4=x2*x2; return 15.5*x4*x2-40.14*x4*v+31.96*x4-6.868*x2*v+.4298*x2+.1191*v-.00232; }
vec3 agxOut(vec3 v){ const mat3 B=mat3(1.19687900512017,-.0528968517574562,-.0529716355144438,-.0980208811401368,1.15190312990417,-.0980434501171241,-.0990297440797205,-.0989611768448433,1.15107367264116); return B*v; }
float h(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
void main(){ vec3 c=texture(t,uv).rgb; vec3 n=texture(t,uv+vec2(px.x,0.)).rgb+texture(t,uv-vec2(px.x,0.)).rgb+texture(t,uv+vec2(0.,px.y)).rgb+texture(t,uv-vec2(0.,px.y)).rgb; vec3 s=c+(c-n*.25)*sharpen; vec3 mn=min(c,n*.25)*.6,mx=max(c,n*.25)*1.6; c=clamp(s,mn,mx);
 c=mix(c,texture(tB,uv).rgb,bloom); vec2 q=(uv-.5)*vec2(min(aspect,1.4),1.); c*=mix(1.,smoothstep(1.05,.25,length(q)),vignette); c*=exposure*vec3(1.+.06*temp,1.,1.-.08*temp);
 vec3 a=agx(c); float l=dot(a,vec3(.2126,.7152,.0722)); a=pow(max(a,vec3(0.)),vec3(contrast)); a=mix(vec3(l),a,sat); a=agxOut(a);
 a+=(h(gl_FragCoord.xy+seed)-.5)*grain*(1.-.5*l)+(h(gl_FragCoord.yx+seed*1.7+9.)-.5)/255.; o=vec4(clamp(a,0.,1.)*fade,1.); }`, { t: t(), tB: t(), px: { value: new THREE.Vector2() }, exposure: { value: 1 }, contrast: { value: 1.1 }, sat: { value: 1.1 }, temp: { value: 0 }, vignette: { value: .2 }, grain: { value: .01 }, bloom: { value: .04 }, sharpen: { value: .3 }, seed: { value: 0 }, aspect: { value: 1 }, fade: { value: 1 } });
  }

  setQuality(q) {
    this.q = typeof q === 'string' ? { ...QUALITY[q] } : q; this.w = 0; const s = this.q.shadow;
    this.sm && this.sm.forEach(t => t.dispose()); this.sm = [0, 1, 2].map(() => new THREE.WebGLRenderTarget(s, s, { type: THREE.FloatType, format: THREE.RGFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: true, generateMipmaps: false }));
    this.sm.forEach((t, i) => this.U['lMap' + i].value = t.texture); this.sssM.uniforms.K.value = sssKernel(this.q.sss, 6.5); delete this.sssM.defines.FIRST; this.sssM.defines.NK = this.q.sss; this.sssM.needsUpdate = true; this.sssM2 && this.sssM2.dispose();
    this.sssM2 = this.sssM.clone(); this.sssM2.uniforms = this.sssM.uniforms; this.sssM2.defines = { ...this.sssM.defines }; this.sssM.defines.FIRST = 1; this.compM.defines.SMR = s.toFixed(1); this.compM.needsUpdate = true; for (const it of this.items) this.defs(it.mesh.material);
    this.shadowDirty = true;
  }
  defs(m) { for (const x of Array.isArray(m) ? m : [m]) { x.defines = x.defines || {}; x.defines.NBLOCK = this.q.nblock; x.defines.NTAP = this.q.ntap; x.defines.SMR = this.q.shadow.toFixed(1); x.needsUpdate = true; } }
  // mesh with a lit material; shadow: a material used in the light passes, hair: goes to the hair channel
  add(mesh, { shadow = null, hair = false, order = 0 } = {}) { mesh.frustumCulled = false; mesh.renderOrder = order; mesh.matrixAutoUpdate = false; this.defs(mesh.material); this.items.push({ mesh, lit: mesh.material, shadow, hair }); this.scene.add(mesh); return mesh; }
  remove(mesh) { this.items = this.items.filter(i => i.mesh !== mesh); this.scene.remove(mesh); }

  resize(w, h) {
    w = Math.max(16, Math.round(w)); h = Math.max(16, Math.round(h)); if (w === this.w && h === this.h) return; this.w = w; this.h = h; this.r.setPixelRatio(1); this.r.setSize(w, h, false);
    for (const k of ['main', 'sA', 'sB', 'comp', 'hA', 'hB']) this[k] && this[k].dispose(); this.bl && this.bl.forEach(t => t.dispose());
    const O = { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, generateMipmaps: false };
    this.main = new THREE.WebGLRenderTarget(w, h, { ...O, count: 3, samples: this.q.msaa, depthBuffer: true, minFilter: THREE.LinearFilter }); this.main.textures[2].type = THREE.UnsignedByteType; this.main.depthTexture = new THREE.DepthTexture(w, h, THREE.UnsignedIntType); this.main.depthTexture.minFilter = this.main.depthTexture.magFilter = THREE.NearestFilter;
    for (const k of ['sA', 'sB', 'comp', 'hA', 'hB']) this[k] = new THREE.WebGLRenderTarget(w, h, O); this.bl = []; for (let i = 1; i < 7; i++) this.bl.push(new THREE.WebGLRenderTarget(Math.max(2, w >> i), Math.max(2, h >> i), O));
    this.still = 0; this.reset = true;
  }
  draw(m, rt) { this.quad.material = m; this.r.setRenderTarget(rt); this.r.render(this.quadScene, this.qcam); }

  setLights(L) { this.lights = L; L.forEach((l, i) => { this.U.lCol.value[i].fromArray(l.color).multiplyScalar(l.power); this.U.lOn.value[i] = l.power > 0 ? 1 : 0; }); for (let i = L.length; i < NL; i++) this.U.lOn.value[i] = 0; this.shadowDirty = true; }
  fitLights() {
    const f = this.focus, eye = new V3(), up = new V3(), V = new M4(), P = new M4(); this.lights.forEach((l, i) => { const d = this.U.lDir.value[i].fromArray(l.dir).normalize(); up.set(0, 1, 0); if (Math.abs(d.y) > .95) up.set(0, 0, 1); eye.copy(f.c).addScaledVector(d, f.z); V.lookAt(eye, f.c, up); V.setPosition(eye); V.invert(); P.makeOrthographic(-f.r, f.r, f.r, -f.r, 0, f.z * 2); this.U.lMat.value[i].multiplyMatrices(P, V); this.U.lPar.value[i].set(l.size, f.z * 2, 2 * f.r / this.q.shadow, l.size); });
  }
  shadows(which) {
    const r = this.r, gl = this.gl, cb = r.state.buffers.color; this.fitLights(); r.setClearColor(0xffffff, 1);
    for (let k = 0; k < this.lights.length; k++) {
      if (this.U.lOn.value[k] < .5 || (which !== undefined && which !== k)) continue; r.setRenderTarget(this.sm[k]); r.clear(true, true, false); this.U.sMat.value.copy(this.U.lMat.value[k]); this.U.sDir.value.copy(this.U.lDir.value[k]); this.U.sTexel.value = this.U.lPar.value[k].z * 1.5;
      for (const hair of [false, true]) {
        let any = false; for (const it of this.items) { const on = !!it.shadow && it.hair === hair && it.on !== false; it.vis = it.mesh.visible; it.mesh.visible = on && it.vis; if (on && it.vis) { it.mesh.material = it.shadow; any = true; } }
        if (any) { if (hair) r.clearDepth(); gl.colorMask(!hair, hair, false, false); cb.setLocked(true); r.render(this.scene, this.qcam); cb.setLocked(false); gl.colorMask(true, true, true, true); }
        for (const it of this.items) { it.mesh.visible = it.vis; it.mesh.material = it.lit; }
      }
    }
  }

  // moved: something other than the camera changed
  render({ moved = true, to = null, shadow = true, lens = 0, focusDist = 60 } = {}) {
    const r = this.r, U = this.U, c = this.cam, w = this.w, h = this.h; c.aspect = w / h; c.clearViewOffset(); c.updateProjectionMatrix(); c.updateMatrixWorld(); const VP = new M4().multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse), camMoved = !this.lastVP || VP.elements.some((e, i) => Math.abs(e - this.lastVP.elements[i]) > 1e-6);
    if (moved || camMoved || this.reset) this.still = 0; else this.still++;
    if (shadow && (moved || this.shadowDirty)) { this.shadows(); this.shadowDirty = false; }
    const f = this.frame++, hal = (i, b) => { let x = 0, q = 1; while (i > 0) { q /= b; x += q * (i % b); i = Math.floor(i / b); } return x; }, ji = 1 + f % 64, jx = hal(ji, 2) - .5, jy = hal(ji, 3) - .5; const wm = c.matrixWorld.clone();
    c.setViewOffset(w, h, jx, jy, w, h); if (lens > 0) { const a = hal(ji, 5) * 6.2831853, q = Math.sqrt(hal(ji, 7)) * lens, dx = Math.cos(a) * q, dy = Math.sin(a) * q; c.updateProjectionMatrix(); c.projectionMatrix.elements[8] -= dx / focusDist * c.projectionMatrix.elements[0]; c.projectionMatrix.elements[9] -= dy / focusDist * c.projectionMatrix.elements[5]; c.matrixWorld.multiply(new M4().makeTranslation(dx, dy, 0)); c.matrixWorldInverse.copy(c.matrixWorld).invert(); c.projectionMatrixInverse.copy(c.projectionMatrix).invert(); c.matrixWorldAutoUpdate = false; } else { c.updateProjectionMatrix(); c.matrixWorldAutoUpdate = true; }
    U.camPos.value.setFromMatrixPosition(c.matrixWorld); U.frame.value = f % 64; U.px.value = 2 * Math.tan(c.fov * Math.PI / 360) / h; U.resY.value = h;
    r.setRenderTarget(this.main); r.setClearColor(0x000000, 0); r.clear(true, true, false); r.render(this.scene, c); this.info = { calls: r.info.render.calls, tris: r.info.render.triangles }; r.info.reset();
    const jVPi = new M4().multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse).invert(), T = this.main.textures, D = this.main.depthTexture; c.matrixWorld.copy(wm); c.matrixWorldInverse.copy(wm).invert(); c.matrixWorldAutoUpdate = true;
    const s = this.sssM.uniforms, ppc = 1 / (2 * Math.tan(c.fov * Math.PI / 360)); s.near.value = c.near; s.far.value = c.far; s.tAlb.value = T[2]; s.tDep.value = D; s.pxPerCm1.value = 1; const ang = (f % 8) / 8 * Math.PI / 2, ca = Math.cos(ang), sa = Math.sin(ang), A = w / h;
    s.tIrr.value = T[0]; s.dir.value.set(ca * ppc / A, sa * ppc); this.draw(this.sssM, this.sA); s.tIrr.value = this.sA.texture; s.dir.value.set(-sa * ppc / A, ca * ppc); this.draw(this.sssM2, this.sB);
    const m = this.compM.uniforms, b = this.bg; m.tIrr.value = this.sB.texture; m.tCol.value = T[1]; m.tAlb.value = T[2]; m.tDep.value = D; m.invVP.value.copy(jVPi); m.bgMode.value = b.mode; m.bgBlur.value = b.blur; m.bgGain.value = b.gain; m.bgTop.value.copy(b.top); m.bgBot.value.copy(b.bot); m.bgGlow.value.copy(b.glow); m.aspect.value = A; m.fig.value = b.fig ?? 1; this.feet && this.feet(m.feet.value); this.draw(this.compM, this.comp);
    const a = this.taaM.uniforms, K = this.look; a.tCur.value = this.comp.texture; a.tHist.value = this.hA.texture; a.tDep.value = D; a.invVP.value.copy(jVPi); a.prevVP.value.copy(this.lastVP || VP); a.res.value.set(w, h); a.exposure.value = K.exposure; const n = this.still; a.blend.value = this.reset ? 1 : n > 0 ? Math.max(1 / (n + 1), 1 / 256) : .1; a.clampK.value = n > 0 ? 0 : 1.15; if (n === 1) a.blend.value = .5; this.draw(this.taaM, this.hB); [this.hA, this.hB] = [this.hB, this.hA]; this.reset = false; this.lastVP = VP;
    let src = this.hA; for (const t of this.bl) { this.downM.uniforms.t.value = src.texture; this.downM.uniforms.px.value.set(1 / src.width, 1 / src.height); this.draw(this.downM, t); src = t; } for (let i = this.bl.length - 1; i > 0; i--) { this.upM.uniforms.t.value = this.bl[i].texture; this.upM.uniforms.px.value.set(1 / this.bl[i].width, 1 / this.bl[i].height); this.upM.uniforms.k.value = 1; this.draw(this.upM, this.bl[i - 1]); }
    const o = this.outM.uniforms; o.t.value = this.hA.texture; o.tB.value = this.bl[0].texture; o.px.value.set(1 / w, 1 / h); o.aspect.value = A; o.seed.value = f % 97; for (const k of ['exposure', 'contrast', 'sat', 'temp', 'vignette', 'grain', 'sharpen']) o[k].value = K[k]; o.bloom.value = K.bloom / 6; this.draw(this.outM, to);
  }
}

// Depth-only materials for the light passes
export const shadowFrag = 'precision highp float; in float vD; out vec4 o; void main(){ o=vec4(vD,vD,0.,1.); }';
export const skinnedShadow = (U) => new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, side: THREE.DoubleSide, uniforms: U, vertexShader: VERT_COMMON + 'in vec3 position; in vec4 ji,jw; uniform mat4 sMat; out float vD; void main(){ vec4 w=skinM(ji,jw)*vec4(position,1.); gl_Position=sMat*vec4(w.xyz,1.); vD=gl_Position.z*.5+.5; }', fragmentShader: shadowFrag });
export const rigidShadow = (U) => new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, side: THREE.DoubleSide, uniforms: U, vertexShader: 'precision highp float; in vec3 position; uniform mat4 mM,sMat; out float vD; void main(){ vec4 w=mM*vec4(position,1.); gl_Position=sMat*vec4(w.xyz,1.); vD=gl_Position.z*.5+.5; }', fragmentShader: shadowFrag });
