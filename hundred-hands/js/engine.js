// Renderer, sky, sun, lighting patches and the post chain. Everything visual that is not an object lives here.
import * as THREE from 'three';
import { SunLight } from '../vendor/SunLight.js';

const C = THREE.ShaderChunk;
// ---------------------------------------------------------------- shared uniforms
export const U = {
  uTime: { value: 0 }, uSkyLUT: { value: null }, uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSunCol: { value: new THREE.Color(1, 1, 1) },
  uFog: { value: 0.0011 }, uVis: { value: null }, uBounce: { value: new THREE.Color(0, 0, 0) }, uNight: { value: 0 }, uWind: { value: new THREE.Vector2(1, .4) },
  uCamPos: { value: new THREE.Vector3() }, uCloud: { value: null }, uCloudB: { value: null }, uCloudMix: { value: 0 }, uLamp: { value: null },
};
export const VIS = { x: 150, z: 180, cz: -8, y: 22, nx: 100, nz: 120, ny: 12 }; // extent of the sky-visibility volume

const COMMON = /* glsl */`
uniform sampler2D uSkyLUT; uniform vec3 uSunDir; uniform vec3 uSunCol; uniform float uFog; uniform float uTime; uniform float uNight;
uniform highp sampler3D uVis; uniform sampler2D uLamp; uniform vec3 uBounce;
vec3 skyLUT(vec3 d){ float el=asin(clamp(d.y,-1.,1.))/1.5707963; float v=.5+.5*sign(el)*sqrt(abs(el)); return texture2D(uSkyLUT,vec2(atan(d.z,d.x)*.15915494+.5,v)).rgb; }
vec3 airFog(vec3 col, vec3 wp, vec3 cam){ vec3 d=wp-cam; float L=length(d); d/=max(L,1e-4);
  float h=exp(-max(min(wp.y,cam.y),0.)*.012); float a=1.-exp(-L*uFog*h); a*=smoothstep(4.,60.,L)*.98;
  vec3 s=skyLUT(normalize(vec3(d.x,max(d.y,.015)+.02,d.z))); float g=pow(max(dot(d,uSunDir),0.),10.);
  return mix(col, s*(1.+g*.6), a); }
vec3 lampAt(vec3 wp, vec3 n){ if(uNight<.01) return vec3(0.); vec2 u=vec2(wp.x/150.+.5,(wp.z+10.)/170.+.5); if(u.x<0.||u.x>1.||u.y<0.||u.y>1.) return vec3(0.); vec3 e=texture2D(uLamp,u).rgb; float dy=(3.6-wp.y); vec3 d=normalize(vec3(e.y,e.x*clamp(dy*.35,-1.,1.),e.z)+1e-5); float k=e.x/(1.+max(0.,abs(dy)-3.6)*max(0.,abs(dy)-3.6)*.05); return vec3(1.,.56,.24)*k*(.28+.72*max(dot(n,d),0.))*uNight*3.4; }
float skyVisAt(vec3 wp, vec3 n){ vec3 p=wp+n*1.1; vec3 q=vec3(p.x/${(VIS.x * 2).toFixed(1)}+.5, p.y/${VIS.y.toFixed(1)}, (p.z-(${VIS.cz.toFixed(1)}))/${(VIS.z * 2).toFixed(1)}+.5);
  if(q.x<0.||q.x>1.||q.z<0.||q.z>1.||q.y>1.) return 1.; return texture(uVis,vec3(q.x,q.z,clamp(q.y,.042,.958))).r; }
`;
export const WORLDPOS = '((vec4(-vViewPosition,1.)-viewMatrix[3])*viewMatrix).xyz';
C.fog_pars_fragment = COMMON;
C.fog_fragment = `
#ifdef STANDARD
  { vec3 wpF=${WORLDPOS}; gl_FragColor.rgb=airFog(gl_FragColor.rgb,wpF,cameraPosition); }
#endif
#ifndef DEPTH_PACKING
  gl_FragColor.rgb=min(gl_FragColor.rgb,vec3(60.));
#endif`;
C.fog_vertex = ''; C.fog_pars_vertex = '';
C.lights_fragment_end = `
#if defined( RE_IndirectDiffuse )
{ vec3 wpV=${WORLDPOS}; vec3 wnV=normalize((vec4(geometryNormal,0.)*viewMatrix).xyz);
  float sv=skyVisAt(wpV,wnV); 
  iblIrradiance=iblIrradiance*(.10+.90*sv)+uBounce*(1.-sv)*(.65-.35*wnV.y)+lampAt(wpV,wnV);
  #if defined( RE_IndirectSpecular )
    radiance*=mix(sv*.85+.05,1.,sv*sv);
  #endif
}
#endif
` + C.lights_fragment_end;

/** Give a material the shared uniforms plus optional shader edits. */
export function patch(mat, { uniforms = {}, vertPars = '', fragPars = '', vert = {}, frag = {}, key = '' } = {}) {
  mat.onBeforeCompile = s => {
    Object.assign(s.uniforms, U, uniforms);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + vertPars);
    s.fragmentShader = s.fragmentShader.replace('#include <fog_pars_fragment>', '#include <fog_pars_fragment>\n' + fragPars);
    for (const k in vert) { if (!s.vertexShader.includes(k)) console.warn('no vert hook', k); s.vertexShader = s.vertexShader.replace(k, vert[k]); }
    for (const k in frag) { if (!s.fragmentShader.includes(k)) console.warn('no frag hook', k); s.fragmentShader = s.fragmentShader.replace(k, frag[k]); }
  };
  mat.customProgramCacheKey = () => key + vertPars.length + '_' + fragPars.length + Object.keys(vert).join() + Object.keys(frag).join();
  return mat;
}
export const std = (o = {}, p) => patch(new THREE.MeshStandardMaterial(o), p);

// ---------------------------------------------------------------- helpers
const FSV = 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }';
const tri = new THREE.BufferGeometry();
tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
tri.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 2, 0, 0, 2]), 2));
const fsCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), fsMesh = new THREE.Mesh(tri), fsScene = new THREE.Scene(); fsMesh.frustumCulled = false; fsScene.add(fsMesh);
const pass = (frag, uniforms = {}, o = {}) => new THREE.ShaderMaterial({ vertexShader: FSV, fragmentShader: frag, uniforms, depthTest: false, depthWrite: false, toneMapped: false, ...o });
const rt = (w, h, o = {}) => new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: false, ...o });

function noise3D(N = 48) { // tileable: R perlin-worley base, G fine worley
  const d = new Uint8Array(N * N * N * 2), R = (s => () => (s = Math.imul(s ^ s >>> 15, 1 | s), s ^= s + Math.imul(s ^ s >>> 7, 61 | s), ((s ^ s >>> 14) >>> 0) / 4294967296))(7);
  const worley = c => { const p = Array.from({ length: c * c * c * 3 }, R); return (x, y, z) => { x *= c; y *= c; z *= c; const X = x | 0, Y = y | 0, Z = z | 0; let m = 9; for (let k = -1; k < 2; k++) for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) { const o = (((X + i + c) % c) + ((Y + j + c) % c) * c + ((Z + k + c) % c) * c * c) * 3, a = X + i + p[o] - x, b = Y + j + p[o + 1] - y, e = Z + k + p[o + 2] - z, q = a * a + b * b + e * e; if (q < m) m = q; } return 1 - Math.min(1, Math.sqrt(m)); }; };
  const val = c => { const p = Array.from({ length: c * c * c }, R), s = t => t * t * t * (t * (t * 6 - 15) + 10); return (x, y, z) => { x *= c; y *= c; z *= c; const X = x | 0, Y = y | 0, Z = z | 0, u = s(x - X), v = s(y - Y), w = s(z - Z), g = (i, j, k) => p[((X + i) % c) + ((Y + j) % c) * c + ((Z + k) % c) * c * c], l = (a, b, t) => a + (b - a) * t; return l(l(l(g(0, 0, 0), g(1, 0, 0), u), l(g(0, 1, 0), g(1, 1, 0), u), v), l(l(g(0, 0, 1), g(1, 0, 1), u), l(g(0, 1, 1), g(1, 1, 1), u), v), w); }; };
  const w1 = worley(4), w2 = worley(8), w3 = worley(14), v1 = val(4), v2 = val(8), v3 = val(16);
  for (let k = 0, o = 0; k < N; k++) for (let j = 0; j < N; j++) for (let i = 0; i < N; i++, o += 2) { const x = i / N, y = j / N, z = k / N, p = v1(x, y, z) * .55 + v2(x, y, z) * .3 + v3(x, y, z) * .15, w = w1(x, y, z) * .6 + w2(x, y, z) * .4; d[o] = Math.min(255, Math.max(0, (p * .55 + w * .62) * 255)); d[o + 1] = (w2(x, y, z) * .5 + w3(x, y, z) * .5) * 255; }
  const t = new THREE.Data3DTexture(d, N, N, N); t.format = THREE.RGFormat; t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.needsUpdate = true; return t;
}

const ATM = /* glsl */`
const float RE=6360e3, RA=6440e3; const vec3 bR=vec3(5.8e-6,13.5e-6,33.1e-6); const float bM=5.5e-6; const vec3 bO=vec3(.65e-6,1.881e-6,.085e-6);
vec2 rs(vec3 o, vec3 d, float r){ float b=dot(o,d), c=dot(o,o)-r*r, h=b*b-c; if(h<0.) return vec2(1e9,-1e9); h=sqrt(h); return vec2(-b-h,-b+h); }
vec3 dens(float h){ return vec3(exp(-h/8000.),exp(-h/1200.),max(0.,1.-abs(h-25000.)/15000.)); }
vec3 ext(vec3 o){ return exp(-(bR*o.x+vec3(bM*1.1)*o.y+bO*o.z)); }
vec3 sunT(vec3 p, vec3 s){ vec2 g=rs(p,s,RE-3000.); float sh=g.x>0.&&g.x<1e8?0.:1.; float L=rs(p,s,RA).y/8.; vec3 o=vec3(0); for(int i=0;i<8;i++) o+=dens(length(p+s*L*(float(i)+.5))-RE)*L; return ext(o)*sh; }
`;
const skyLUTFrag = ATM + /* glsl */`
varying vec2 vUv; uniform vec3 uS; uniform vec3 uM; uniform float uNight;
void main(){ float az=(vUv.x-.5)*6.2831853, l=vUv.y*2.-1., el=sign(l)*l*l*1.5707963; vec3 d=vec3(cos(el)*cos(az),sin(el),cos(el)*sin(az));
  vec3 o=vec3(0.,RE+300.,0.); vec3 dd=d; dd.y=max(dd.y,-.002); dd=normalize(dd); vec2 g=rs(o,dd,RE); float L=rs(o,dd,RA).y; if(g.x>0.&&g.x<1e8) L=min(L,g.x);
  float mu=dot(dd,uS), pR=.0596831*(1.+mu*mu), gg=.76, pM=.1193662*((1.-gg*gg)*(1.+mu*mu))/((2.+gg*gg)*pow(1.+gg*gg-2.*gg*mu,1.5));
  vec3 od=vec3(0), sc=vec3(0); float pt=0.;
  for(int i=0;i<28;i++){ float t=L*pow((float(i)+1.)/28.,2.), dt=t-pt; vec3 p=o+dd*(pt+dt*.5); pt=t; vec3 q=dens(length(p)-RE)*dt; vec3 od1=od+q*.5; od+=q; vec3 T=ext(od1), st=sunT(p,uS); vec3 ms=mix(st,vec3(st.r*.3+st.g*.4+st.b*.3),.4);
    sc+=T*(st*(bR*q.x*pR+bM*q.y*pM)+ms*(bR*q.x*.030+bM*q.y*.05)); }
  vec3 c=sc*22.;
  float h=clamp(d.y,0.,1.); c+=uNight*mix(vec3(.036,.056,.105),vec3(.009,.017,.044),sqrt(h))*1.1;
  if(d.y<0.) c=mix(c,c*vec3(.55,.52,.48),smoothstep(0.,-.12,d.y));
  gl_FragColor=vec4(c,1.); }`;
const cloudFrag = /* glsl */`
precision highp sampler3D; varying vec2 vUv; uniform sampler3D uN; uniform vec3 uS; uniform float uT;
float cov(vec2 p){ return texture(uN,vec3(p*.000045,.13)).r*.65+texture(uN,vec3(p*.00013,.63)).r*.35; }
float D(vec3 p,bool hi){ float h=(p.y-1100.)/1500.; if(h<0.||h>1.) return 0.; float c=smoothstep(.50,.74,cov(p.xz+vec2(uT*9.,0.)));
  float prof=smoothstep(0.,.12,h)*smoothstep(1.,.25,h); vec3 q=p+vec3(uT*9.,0.,0.); float b=texture(uN,q*.00034).r; float d=b*prof-(1.-c*.92)*.82; if(d<=0.) return 0.; if(hi){ d-=texture(uN,q*.0016).g*.16*(1.-d); } return clamp(d*3.2,0.,1.); }
void main(){ float az=(vUv.x-.5)*6.2831853, el=vUv.y*vUv.y*1.5707963; vec3 d=vec3(cos(el)*cos(az),sin(el),cos(el)*sin(az));
  float R=6360e3; vec3 o=vec3(0.,0.,0.); float b=d.y*R; float t0=sqrt(b*b+2.*R*1100.)-b, t1=sqrt(b*b+2.*R*2600.)-b; t1=min(t1,t0+9000.); 
  float T=1., lit=0., amb=0.; const int N=44; float dt=(t1-t0)/float(N); float j=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
  if(t0<60000.) for(int i=0;i<N;i++){ float t=t0+dt*(float(i)+j); vec3 p=d*t; p.y+=dot(p.xz,p.xz)/(2.*R); float k=D(p,true); if(k<.004) continue;
    float od=0.; for(int s=1;s<6;s++) od+=D(p+uS*(float(s)*float(s)*22.),s<3)*float(2*s-1)*22.; float h=(p.y-1100.)/1500.;
    float L=exp(-od*.020)*.75+exp(-od*.0042)*.25; L*=1.-exp(-k*9.)*.0-.35*exp(-k*14.); float a=1.-exp(-k*dt*.018); lit+=T*a*L; amb+=T*a*(.35+.65*h); T*=1.-a; if(T<.01) break; }
  float A=(1.-T)*smoothstep(60000.,16000.,t0); gl_FragColor=vec4(lit,amb,0.,1.)*vec4(1.); gl_FragColor.a=A; gl_FragColor.rg*=smoothstep(60000.,16000.,t0); }`;
const skyFrag = COMMON + /* glsl */`
varying vec3 vD; uniform sampler2D uCloud, uCloudB; uniform float uCloudMix; uniform float uEnv; uniform vec3 uMoonDir; uniform float uDisc; uniform vec3 uGroundCol;
float h31(vec3 p){ p=fract(p*vec3(.1031,.1030,.0973)); p+=dot(p,p.yxz+33.33); return fract((p.x+p.y)*p.z); }
void main(){ vec3 d=normalize(vD); vec3 c=skyLUT(d);
  if(uEnv>.5&&d.y<0.){ gl_FragColor=vec4(mix(c,uGroundCol,smoothstep(0.,-.05,d.y)),1.); return; }
  float nt=uNight*smoothstep(-.02,.15,d.y);
  if(nt>.01&&uEnv<.5){ vec3 q=d*170.; vec3 id=floor(q); float r=h31(id); if(r>.986){ vec3 f=fract(q)-.5; float s=exp(-dot(f,f)*26.)*(.5+.5*sin(uTime*(1.+r*400.-394.)+r*6e3)); c+=nt*s*vec3(.8,.9,1.)*(r-.986)*110.; }
    vec2 e=d.xz/(d.y+.35); c+=nt*vec3(.018,.020,.035)*smoothstep(.35,.0,abs(e.x*.7+e.y*.6+.1*sin(e.x*5.))); }
  float sd=dot(d,uSunDir); vec3 disc=uSunCol*(smoothstep(.99955,.99985,sd)*55.)*uDisc; 
  float md=dot(d,uMoonDir); vec3 mu=normalize(cross(uMoonDir,vec3(0.,1.,.01))), mv=cross(mu,uMoonDir); vec2 mp=vec2(dot(d,mu),dot(d,mv))/.030; float mr=length(mp);
  float moon=smoothstep(1.,.96,mr)*step(0.,md); vec3 mc=vec3(.95,.93,.86)*(.75+.25*sqrt(max(0.,1.-mr*mr)))*(1.-.28*smoothstep(.45,.15,length(mp-vec2(.2,.3)))-.22*smoothstep(.35,.1,length(mp-vec2(-.35,-.1)))-.15*smoothstep(.25,.1,length(mp-vec2(.25,-.5))));
  c=mix(c,mc*mix(.9,2.2,uNight),moon*mix(.55,1.,uNight)); c+=uNight*vec3(.25,.3,.42)*pow(max(md,0.),160.)*.35; c+=disc;
  if(d.y>0.){ float v=sqrt(asin(d.y)/1.5707963); vec2 u=vec2(atan(d.z,d.x)*.15915494+.5,v); vec4 k=mix(texture2D(uCloud,u),texture2D(uCloudB,u),uCloudMix);
    float hg=.32+.9*pow(max(sd,0.),6.)+3.*pow(max(sd,0.),60.); vec3 amb=skyLUT(vec3(0.,1.,0.))*.9+skyLUT(normalize(vec3(d.x,.12,d.z)))*.45; vec3 cc=uSunCol*k.r*hg*1.15+amb*k.g+uNight*vec3(.012,.016,.028)*k.g;
    float hz=smoothstep(0.,.16,d.y); c=c*(1.-k.a*hz)+cc*hz; }
  gl_FragColor=vec4(min(c,vec3(uEnv>.5?14.:60.)),1.); }`;

export class Engine {
  constructor(canvas, q) {
    this.q = q;
    const r = this.r = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
    r.toneMapping = THREE.NoToneMapping; r.outputColorSpace = THREE.LinearSRGBColorSpace; r.info.autoReset = false;
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap;
    this.scene = new THREE.Scene(); this.cam = new THREE.PerspectiveCamera(55, 1, .15, 4000);
    this.sun = new SunLight(0xffffff, 1); this.sun.castShadow = true; this.sun.shadow.camera.far = q.shadowFar; this.sun.shadow.mapSize.set(q.shadow, q.shadow); this.sun.shadow.normalBias = .035; this.sun.shadow.bias = -.0002; this.sun.shadow.radius = 2.2; this.scene.add(this.sun);
    // sky
    U.uSkyLUT.value = (this.lut = rt(192, 128, { wrapS: THREE.RepeatWrapping })).texture; this.lutMat = pass(skyLUTFrag, { uS: { value: new THREE.Vector3() }, uM: { value: new THREE.Vector3() }, uNight: U.uNight });
    this.cl = [0, 1].map(() => rt(q.cloud, q.cloud / 3, { wrapS: THREE.RepeatWrapping })); this.cloudMat = pass(cloudFrag, { uN: { value: noise3D() }, uS: { value: new THREE.Vector3() }, uT: { value: 0 } });
    U.uCloud.value = this.cl[0].texture; U.uCloudB.value = this.cl[1].texture; this.cloudCur = 0; this.cloudTile = -1; this.cloudMix = 0;
    this.moonDir = { value: new THREE.Vector3() }; this.disc = { value: 1 };
    const sm = env => new THREE.ShaderMaterial({ side: env ? THREE.BackSide : THREE.DoubleSide, depthWrite: false, depthTest: !env, vertexShader: env ? 'varying vec3 vD; void main(){ vD=position; gl_Position=projectionMatrix*mat4(mat3(modelViewMatrix))*vec4(position,1.); }' : 'varying vec3 vD; void main(){ vD=transpose(mat3(viewMatrix))*vec3(position.x/projectionMatrix[0][0],position.y/projectionMatrix[1][1],-1.); gl_Position=vec4(position.xy,1.,1.); }', fragmentShader: skyFrag, uniforms: { ...U, uEnv: { value: env }, uMoonDir: this.moonDir, uDisc: env ? { value: 0 } : this.disc, uGroundCol: { value: new THREE.Color() } } });
    this.sky = new THREE.Mesh(tri, sm(0)); this.sky.frustumCulled = false; this.sky.renderOrder = 1000; this.scene.add(this.sky);
    this.envScene = new THREE.Scene(); this.envSky = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), sm(1)); this.envSky.frustumCulled = false; this.envScene.add(this.envSky);
    this.pmrem = new THREE.PMREMGenerator(r); this.envAge = 9; this.exposure = 1; this.skyDirty = true;
    this.initPost(); this.setSun(q.sun ?? 2.32); this.updateSky(0, true);
  }
  /** theta: 0 sunrise in the east, pi/2 noon over the sea, pi sunset; beyond pi is night. */
  setSun(theta) {
    this.theta = theta; const T = .92, s = U.uSunDir.value, dir = th => new THREE.Vector3(Math.cos(th), Math.sin(th) * Math.sin(T), Math.sin(th) * Math.cos(T) + .16).normalize();
    this.sunTrue = dir(theta); this.moonDir.value.copy(dir(theta + Math.PI)).setY(Math.max(.0, -this.sunTrue.y) + .02).normalize();
    const y = this.sunTrue.y, night = THREE.MathUtils.smoothstep(-y, .02, .22); U.uNight.value = night;
    const t = transmit(Math.max(y, -.03)), k = THREE.MathUtils.smoothstep(y, -.035, .03);
    this.dayCol = new THREE.Color(t[0], t[1], t[2]).multiplyScalar(k);
    if (y > -.035) { s.copy(this.sunTrue); this.sun.color.copy(this.dayCol); this.sun.intensity = 7.2; }
    else { s.copy(this.moonDir.value); this.sun.color.setRGB(.55, .70, 1); this.sun.intensity = 1.0 * THREE.MathUtils.smoothstep(-y, .04, .14); }
    this.disc.value = y > -.05 ? 1 : 0; U.uSunCol.value.copy(this.sun.color).multiplyScalar(this.sun.intensity);
    this.sun.position.copy(s).multiplyScalar(100); this.sun.position.y = Math.max(this.sun.position.y, 6); this.sun.updateMatrixWorld();
    const g = Math.max(s.y, .02) * .30 + .10; U.uBounce.value.copy(U.uSunCol.value).multiply(new THREE.Color(1, .80, .60)).multiplyScalar(g * .22);
    this.envSky.material.uniforms.uGroundCol.value.copy(U.uSunCol.value).multiply(new THREE.Color(.40, .33, .26)).multiplyScalar(Math.max(s.y, .03) * .42).add(new THREE.Color(.006, .008, .014));
    this.exposure = THREE.MathUtils.lerp(.86 + .62 * THREE.MathUtils.smoothstep(.45 - y, 0, .5), 3.9, night); this.skyDirty = true;
  }
  blit(mat, target) { fsMesh.material = mat; this.r.setRenderTarget(target); this.r.render(fsScene, fsCam); }
  updateSky(dt, all) {
    const r = this.r, a = r.autoClear; r.autoClear = false; const sh = r.shadowMap.autoUpdate; 
    if (this.skyDirty) { this.lutMat.uniforms.uS.value.copy(this.sunTrue); this.blit(this.lutMat, this.lut); }
    // clouds: march one strip per frame into the back panorama, then cross-fade
    const N = all ? 1 : this.q.cloudTiles, back = this.cl[1 - this.cloudCur];
    if (this.cloudTile < 0 && (this.cloudMix <= 0)) { this.cloudTile = 0; this.cloudMat.uniforms.uS.value.copy(U.uSunDir.value); this.cloudMat.uniforms.uT.value = U.uTime.value * 1.0; }
    if (this.cloudTile >= 0) { const w = back.width / N; back.scissorTest = true; back.scissor.set(this.cloudTile * w, 0, w, back.height); this.blit(this.cloudMat, back); back.scissorTest = false; if (++this.cloudTile >= N) { this.cloudTile = -1; this.cloudMix = 1e-4; } }
    else if (this.cloudMix > 0) { this.cloudMix += dt / 2.5; if (this.cloudMix >= 1) { this.cloudCur = 1 - this.cloudCur; this.cloudMix = 0; } }
    if (all) { this.cloudCur = 1 - this.cloudCur; this.cloudMix = 0; this.cloudTile = -1; }
    U.uCloudMix.value = this.cloudCur ? 1 - this.cloudMix : this.cloudMix;
    this.envAge += dt;
    if (all || (this.skyDirty && this.envAge > .22) || this.envAge > 12) { r.autoClear = true; const o = this.env; this.env = this.pmrem.fromScene(this.envScene, 0, .1, 10); this.scene.environment = this.env.texture; o?.dispose(); this.envAge = 0; }
    this.skyDirty = false; r.setRenderTarget(null); r.autoClear = a;
  }
  // -------------------------------------------------------------- post
  initPost() {
    const depth = /* glsl */`uniform sampler2D tDepth; uniform vec2 uNF; float lin(float z){ return uNF.x*uNF.y/(uNF.y-z*(uNF.y-uNF.x)); }`;
    const v2 = () => ({ value: new THREE.Vector2() }), T = () => ({ value: null });
    this.nf = { value: new THREE.Vector2(.15, 4000) }; this.pinv = { value: new THREE.Vector2() }; this.fr = { value: 0 };
    this.aoMat = pass(/* glsl */`varying vec2 vUv; ${depth} uniform vec2 uP; uniform vec2 uPx; uniform float uF;
      vec3 vp(vec2 u){ float z=lin(texture2D(tDepth,u).r); return vec3((u*2.-1.)*uP*z,-z); }
      void main(){ float d0=texture2D(tDepth,vUv).r; if(d0>=.999999){ gl_FragColor=vec4(1.,1e4,0.,1.); return; } vec3 p=vp(vUv); vec2 ex=vec2(uPx.x,0.), ey=vec2(0.,uPx.y);
        vec3 a=vp(vUv+ex)-p,b=p-vp(vUv-ex),c=vp(vUv+ey)-p,e=p-vp(vUv-ey); vec3 dx=abs(a.z)<abs(b.z)?a:b, dy=abs(c.z)<abs(e.z)?c:e; vec3 n=normalize(cross(dx,dy)); p+=n*.004*-p.z*.12;
        float ig=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))); float ph=ig*3.14159, occ=0.; 
        for(int k=0;k<2;k++){ float R=k==0?.45:1.7; float rs=clamp(R/(-p.z*uP.y)*.5,3.*uPx.y,.22);
          for(int s=0;s<6;s++){ float t=(float(s)+fract(ig*7.13+float(s)*.618))/6.; float an=ph+float(s)*2.399963+float(k)*1.3; vec2 o=vec2(cos(an),sin(an))*rs*(.12+.88*t); o.x*=uP.y/uP.x; vec3 v=vp(vUv+o)-p; float l=length(v); float w=smoothstep(R*1.6,R*.4,l); occ+=max(0.,dot(v/max(l,1e-4),n)-.10)*w*(k==0?1.15:1.); } }
        float ao=clamp(1.-occ/12.*2.1,0.,1.); ao=mix(ao,1.,smoothstep(90.,220.,-p.z)); gl_FragColor=vec4(ao,-p.z,0.,1.); }`, { tDepth: T(), uNF: this.nf, uP: this.pinv, uPx: v2(), uF: this.fr });
    this.aoBlur = pass(/* glsl */`varying vec2 vUv; uniform sampler2D t; uniform vec2 uD; void main(){ vec2 c=texture2D(t,vUv).rg; float s=c.r*.25,w=.25; for(int i=1;i<4;i++){ float g=.22-.045*float(i); for(int k=-1;k<2;k+=2){ vec2 q=texture2D(t,vUv+uD*float(i*k)*1.35).rg; float e=g*exp(-abs(q.g-c.g)*(14./(1.+c.g*.35))); s+=q.r*e; w+=e; } } gl_FragColor=vec4(s/w,c.g,0.,1.); }`, { t: T(), uD: v2() });
    this.down = pass(/* glsl */`varying vec2 vUv; uniform sampler2D t; uniform vec2 uPx; uniform float uFirst; vec3 s(vec2 o){ vec3 c=texture2D(t,vUv+o*uPx).rgb; if(uFirst>.5){ c=min(c,vec3(40.)); c/=1.+max(c.r,max(c.g,c.b))*.03; } return c; }
      void main(){ vec3 c=s(vec2(0))*.125; c+=(s(vec2(-1,-1))+s(vec2(1,-1))+s(vec2(-1,1))+s(vec2(1,1)))*.125; c+=(s(vec2(-2,0))+s(vec2(2,0))+s(vec2(0,-2))+s(vec2(0,2)))*.0625; c+=(s(vec2(-2,-2))+s(vec2(2,-2))+s(vec2(-2,2))+s(vec2(2,2)))*.03125; gl_FragColor=vec4(c,1.); }`, { t: T(), uPx: v2(), uFirst: { value: 0 } });
    this.up = pass(/* glsl */`varying vec2 vUv; uniform sampler2D t; uniform vec2 uPx; uniform float uW; vec3 s(vec2 o){ return texture2D(t,vUv+o*uPx).rgb; } void main(){ vec3 c=s(vec2(0))*4.; c+=(s(vec2(-1,0))+s(vec2(1,0))+s(vec2(0,-1))+s(vec2(0,1)))*2.; c+=s(vec2(-1,-1))+s(vec2(1,-1))+s(vec2(-1,1))+s(vec2(1,1)); gl_FragColor=vec4(c/16.*uW,1.); }`, { t: T(), uPx: v2(), uW: { value: 1 } }, { blending: THREE.AdditiveBlending });
    this.rayMat = pass(/* glsl */`varying vec2 vUv; ${depth} uniform sampler2D t; uniform vec2 uSun; uniform float uAsp; void main(){ vec2 d=(uSun-vUv); float ig=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))); vec2 st=d/22.*min(1.,.9/max(length(d*vec2(uAsp,1.)),1e-3)); vec2 u=vUv+st*ig; float a=0.,w=1.; for(int i=0;i<22;i++){ vec2 q=clamp(u,0.,1.); float s=step(.99999,texture2D(tDepth,q).r); vec2 e=(q-uSun)*vec2(uAsp,1.); a+=s*w*exp(-dot(e,e)*14.); w*=.955; u+=st; } gl_FragColor=vec4(vec3(a/14.),1.); }`, { t: T(), tDepth: T(), uNF: this.nf, uSun: v2(), uAsp: { value: 1 } });
    this.finalMat = pass(/* glsl */`varying vec2 vUv; uniform sampler2D tC,tA,tB,tR; uniform float uBk,uExp,uRay,uF,uVig,uNight2,uFlash,uSpeed; uniform vec3 uRayCol; uniform vec2 uPx;
      vec3 aces(vec3 c){ const mat3 a=mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777), b=mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602); c=a*c; c=(c*(c+.0245786)-.000090537)/(c*(.983729*c+.4329510)+.238081); return clamp(b*c,0.,1.); }
      float h(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
      void main(){ vec2 c=vUv-.5; float r2=dot(c,c); vec2 ca=c*r2*(.0035+uSpeed*.02); vec3 col=vec3(texture2D(tC,vUv+ca).r,texture2D(tC,vUv).g,texture2D(tC,vUv-ca).b);
        float ao=texture2D(tA,vUv).r; vec3 al=col/(col+.6); col*=mix(vec3(ao),vec3(1.),al*.35*(1.-ao)); 
        col=mix(col,texture2D(tB,vUv).rgb*uBk,.06+.03*uNight2); col+=uRayCol*texture2D(tR,vUv).r*uRay; col*=uExp; col*=1.-uVig*smoothstep(.08,.75,r2);
        col=aces(col*1.12); col=pow(col,vec3(1./2.2)); float l=dot(col,vec3(.25,.6,.15)); col=mix(vec3(l),col,1.10); col=mix(col,col*col*(3.-2.*col),.22); col+=vec3(.012,.004,-.012)*(l-.4); col+=uFlash; 
        col+=(h(vUv*vec2(1920.,1080.)+uF*.37)-.5)*.013; gl_FragColor=vec4(col,1.); }`, { tC: T(), tA: T(), tB: T(), tR: T(), uBk: { value: .241 }, uExp: { value: 1 }, uRay: { value: 0 }, uF: this.fr, uVig: { value: .42 }, uNight2: U.uNight, uFlash: { value: 0 }, uSpeed: { value: 0 }, uRayCol: { value: new THREE.Color() }, uPx: v2() });
    this.white = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); this.white.needsUpdate = true;
  }
  resize(w, h, ratio) {
    this.cssW = w; this.cssH = h; this.r.setPixelRatio(1); const W = Math.max(2, Math.round(w * ratio)), H = Math.max(2, Math.round(h * ratio)); if (W === this.W && H === this.H) return; this.W = W; this.H = H;
    this.r.setSize(W, H, false); for (const t of [this.main, this.ao1, this.ao2, this.ray, ...(this.mips || [])]) t?.dispose();
    this.main = rt(W, H, { depthBuffer: true, samples: this.q.msaa, depthTexture: new THREE.DepthTexture(W, H, THREE.UnsignedIntType) });
    const aw = Math.ceil(W * this.q.ao), ah = Math.ceil(H * this.q.ao); if (this.q.ao) { this.ao1 = rt(aw, ah); this.ao2 = rt(aw, ah); }
    this.ray = rt(Math.ceil(W / 4), Math.ceil(H / 4)); this.mips = []; let a = W, b = H; for (let i = 0; i < 6; i++) { a = Math.max(2, a >> 1); b = Math.max(2, b >> 1); this.mips.push(rt(a, b)); }
    this.cam.aspect = w / h; this.cam.updateProjectionMatrix();
  }
  render(dt) {
    const { r, cam } = this; r.info.reset(); this.fr.value = (this.fr.value + 1) % 512; U.uCamPos.value.copy(cam.position); this.updateSky(dt); this.sky.position.copy(cam.position);
    cam.updateMatrixWorld(); this.beforeMain?.();
    r.setRenderTarget(this.main); r.clear(); r.render(this.scene, cam);
    const dT = this.main.depthTexture, col = this.main.texture; this.nf.value.set(cam.near, cam.far); const th = Math.tan(cam.fov * Math.PI / 360); this.pinv.value.set(th * cam.aspect, th);
    let ao = this.white;
    if (this.q.ao) { const px = new THREE.Vector2(1 / this.ao1.width, 1 / this.ao1.height); this.aoMat.uniforms.tDepth.value = dT; this.aoMat.uniforms.uPx.value.copy(px); this.blit(this.aoMat, this.ao1); const b = this.aoBlur.uniforms; b.t.value = this.ao1.texture; b.uD.value.set(px.x, 0); this.blit(this.aoBlur, this.ao2); b.t.value = this.ao2.texture; b.uD.value.set(0, px.y); this.blit(this.aoBlur, this.ao1); ao = this.ao1.texture; }
    let src = col, sw = this.W, sh = this.H; const d = this.down.uniforms; this.mips.forEach((m, i) => { d.t.value = src; d.uPx.value.set(1 / sw, 1 / sh); d.uFirst.value = i ? 0 : 1; this.blit(this.down, m); src = m.texture; sw = m.width; sh = m.height; });
    const ac = r.autoClear; r.autoClear = false; const u = this.up.uniforms; for (let i = this.mips.length - 1; i > 0; i--) { const m = this.mips[i]; u.t.value = m.texture; u.uPx.value.set(1 / m.width, 1 / m.height); u.uW.value = .85; this.blit(this.up, this.mips[i - 1]); } r.autoClear = ac;
    const f = this.finalMat.uniforms, sp = this._sp ||= new THREE.Vector3(); sp.copy(U.uSunDir.value).multiplyScalar(1000).add(cam.position).project(cam); const fd = cam.getWorldDirection(this._fd ||= new THREE.Vector3()).dot(U.uSunDir.value);
    const edge = Math.max(Math.abs(sp.x), Math.abs(sp.y)); const ray = fd > 0 ? THREE.MathUtils.smoothstep(1.7 - edge, 0, .8) : 0; f.uRay.value = ray * .10; if (ray > 0) { const y = this.rayMat.uniforms; y.tDepth.value = dT; y.uSun.value.set(sp.x * .5 + .5, sp.y * .5 + .5); y.uAsp.value = cam.aspect; this.blit(this.rayMat, this.ray); }
    f.tC.value = col; f.tA.value = ao; f.tB.value = this.mips[0].texture; f.tR.value = this.ray.texture; f.uExp.value = this.exposure; f.uRayCol.value.copy(U.uSunCol.value); this.blit(this.finalMat, null);
  }
}
function transmit(y) { // sunlight colour reaching the ground, same model as the sky shader
  const RE = 6360e3, RA = 6440e3, p = [0, RE + 50], x = Math.sqrt(1 - y * y), b = p[1] * y, L = -b + Math.sqrt(b * b - p[1] * p[1] + RA * RA), n = 40, o = [0, 0, 0];
  for (let i = 0; i < n; i++) { const t = L * (i + .5) / n, h = Math.max(0, Math.hypot(x * t, p[1] + y * t) - RE), d = L / n; o[0] += Math.exp(-h / 8000) * d; o[1] += Math.exp(-h / 1200) * d; o[2] += Math.max(0, 1 - Math.abs(h - 25000) / 15000) * d; }
  return [[5.8, .65], [13.5, 1.881], [33.1, .085]].map(([r, z]) => Math.exp(-(r * o[0] * 1e-6 + 6.05e-6 * o[1] + z * 1e-6 * o[2])));
}
