// Hair as geometry: ribbons rooted on the living surface. The same strands are
// a cynodont's first down, a lemur's coat and a head of human hair; only their
// length, density and lie change.
import * as THREE from 'three';
import { PATCHES } from './rig.js';
import { FETCH_VS, NOISE, FACE } from './body.js';

export class Fur {
  constructor(body, count, hairOnly = false) {
    this.hair = hairOnly;
    this.max = count;
    const SEG = 4, base = new THREE.BufferGeometry(), v = [], ix = [];
    for (let i = 0; i <= SEG; i++) v.push(-1, i / SEG, 0, 1, i / SEG, 0);
    for (let i = 0; i < SEG; i++) { const a = i * 2; ix.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(v), 3)); g.setIndex(ix);
    // strands per patch, roughly by area; shuffled so a prefix is an even subset
    const share = hairOnly ? { head: 1 } : { trunk: 0.44, head: 0.22, ear0: 0.012, ear1: 0.012, arm0: 0.07, arm1: 0.07, leg0: 0.075, leg1: 0.075, palm0: 0.006, palm1: 0.006, foot0: 0.007, foot1: 0.007 };
    const root = new Float32Array(count * 4), rnd = new Float32Array(count * 4); let n = 0;
    const list = [];
    for (const P of PATCHES) { const c = Math.floor((share[P.name] || 0) * count); for (let i = 0; i < c && n < count; i++, n++) list.push(P); }
    let s = 12345; const R = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
    for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; }
    list.forEach((P, i) => {
      const r = Math.min(R() * (P.rows - 1), P.rows - 1.001), c = R() * P.cols, r0 = Math.floor(r), c0 = Math.floor(c) % P.cols, c1 = (c0 + 1) % P.cols;
      root.set([P.vert0 + r0 * P.cols + c0, P.vert0 + r0 * P.cols + c1, P.vert0 + (r0 + 1) * P.cols + c0, P.name === 'head' ? 1 : 0], i * 4);
      rnd.set([r - r0, c - Math.floor(c), R(), R()], i * 4);
    });
    g.setAttribute('aRoot', new THREE.InstancedBufferAttribute(root, 4)); g.setAttribute('aRnd', new THREE.InstancedBufferAttribute(rnd, 4));
    g.instanceCount = list.length; this.n = list.length; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4);
    this.geo = g;
    this.u = { ...body.u, uLen: { value: 0.03 }, uHairLen: { value: 0.05 }, uWid: { value: 0.0012 }, uLift: { value: 0.35 }, uCurl: { value: 0 }, uFlow: { value: 1 }, uDen: { value: 1 }, uOnly: { value: hairOnly ? 1 : 0 }, uWind: { value: 0 }, uHc2: { value: new THREE.Vector3() } };
    const m = this.mat = new THREE.MeshStandardMaterial({ roughness: 0.62, side: THREE.DoubleSide });
    m.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, this.u);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\n${FETCH_VS}\n${FACE}\n${FUR_VS}`)
        .replace('void main() {', 'void main() {\n strand();').replace('#include <beginnormal_vertex>', 'vec3 objectNormal=sN;').replace('#include <begin_vertex>', 'vec3 transformed=sP;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\n${NOISE}\nvarying vec4 vF; varying vec3 vTan; varying vec4 vR2; varying vec2 vDS; uniform vec3 uDorsal,uVentral,uAccent,uHair; uniform vec4 uPat;`)
        .replace('#include <map_fragment>', FUR_COLOR).replace('#include <opaque_fragment>', FUR_OUT);
    };
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.receiveShadow = true; this.mesh.renderOrder = 7;
  }
  update(g, density) {
    const on = this.hair ? g.hairL * g.scalp > 0.004 : g.fur > 0.01 || g.beard > 0.05;
    this.mesh.visible = on && density > 0.01;
    this.u.uLen.value = g.furL * Math.min(1, g.fur * 1.4); this.u.uHairLen.value = g.hairL * g.scalp;
    this.geo.instanceCount = Math.floor(this.n * density);
    this.u.uDen.value = this.hair ? 1 : Math.min(1, g.fur * 2.2); this.u.uWid.value = 0.82 * g.furW / Math.sqrt(density); this.u.uLift.value = g.furUp; this.u.uCurl.value = g.curl;
  }
}
const FUR_VS = /* glsl */`
attribute vec4 aRoot; attribute vec4 aRnd; uniform float uDen,uOnly,uLen,uHairLen,uWid,uLift,uCurl,uTime,uWind; uniform vec3 uHc2;
varying vec4 vF; varying vec3 vTan; varying vec4 vR2; varying vec2 vDS; vec3 sP, sN;
void strand(){
  vec4 a=texelFetch(tPos,tx(aRoot.x),0), b=texelFetch(tPos,tx(aRoot.y),0), c=texelFetch(tPos,tx(aRoot.z),0);
  vec4 m=texelFetch(tMask,tx(aRoot.x),0), n4=texelFetch(tNor,tx(aRoot.x),0), re=texelFetch(tRest,tx(aRoot.x),0);
  vec3 n=normalize(mix(mix(n4.xyz,texelFetch(tNor,tx(aRoot.y),0).xyz,aRnd.y),texelFetch(tNor,tx(aRoot.z),0).xyz,aRnd.x));
  vec3 root=a.xyz+(b.xyz-a.xyz)*aRnd.y+(c.xyz-a.xyz)*aRnd.x;
  float scalp=clamp(m.x-1.,0.,1.), bare=clamp(m.y*1.3+m.w*2.+m.z*3.+smoothstep(.25,.7,texelFetch(tTech,tx(aRoot.x),0).x)*2.*step(uOnly,.5),0.,1.);
  if(uHF.w>.01){ vec3 q=hq(root); float hl=hairline(q,vnv(q*7.)); scalp=mix(scalp,hl*step(.12,m.x),uHF.w)*mix(1.,uHU.w,uHF.w); }
  float body=clamp(m.x,0.,1.)*(1.-bare)*(1.-min(scalp*3.,1.)*smoothstep(.003,.012,uHairLen));
  float L=body*uLen*(.55+.6*aRnd.z), H=uHairLen*smoothstep(.01,.4,scalp)*(.75+.35*aRnd.z)*(1.-bare); L=uOnly>.5?H:L;
  if(a.w<-.5||c.w<-.5||L<(uOnly>.5?.0006:.0022)||(uOnly>.5&&scalp<.01)||aRnd.w>(uOnly>.5?1.:clamp(m.x,0.,1.)*1.2)*uDen){ sP=vec3(0.,-50.,0.); sN=vec3(0.,1.,0.); vF=vec4(0.); vTan=vec3(1.,0.,0.); vR2=vec4(0.); vDS=vec2(0.); return; }
  // lie: along the limb toward the hand, along the trunk toward the tail
  vec3 fl=c.xyz-a.xyz; fl-=n*dot(fl,n); fl=length(fl)>1e-7?normalize(fl):vec3(1.,0.,0.);
  if(aRoot.w>.5) fl=-fl; if(aRoot.x<${PATCHES[0].cols * PATCHES[0].rows}.) fl=-fl;
  bool isHair=uOnly>.5;
  vec3 sd=normalize(cross(n,fl)); float j=(aRnd.w-.5);
  vec3 cl=vec3(vnv(re.xyz*38.),vnv(re.xyz*38.+9.),vnv(re.xyz*38.+21.))-.5;
  float lift=isHair?mix(.10,.5,clamp(uCurl-.3,0.,1.)):uLift; vec3 d0=normalize(n*lift+fl*(1.-lift)+sd*j*.5+cl*(isHair?.9*uCurl+.12:.55)+n*aRnd.z*(isHair?.06:.18));
  vec3 grav=vec3(0.,-1.,0.); grav-=n*min(dot(grav,n),0.)*.9;
  float s=position.y, bend=isHair?1.25:.5*L/.05; 
  vec3 wv=vec3(sin(uTime*1.7+root.x*9.),0.,cos(uTime*1.3+root.z*9.))*.12*s*s;
  vec3 T=normalize(d0+(grav*.55*bend+(fl-n*.35)*.45+wv)*s);
  vec3 P=root-n*.0008+n*L*(isHair?.10*sin(s*2.6)+.06*aRnd.z*s:.14*s)+(d0*s+(grav*.55*bend+(fl-n*.35)*.45)*s*s*.5+wv*s*.4)*L;
  if(isHair) P-=n*L*L*s*s*5.6;
  if(isHair&&uCurl>.01){ float ph=s*9.*uCurl+aRnd.z*6.28; P+=(sd*cos(ph)+cross(T,sd)*sin(ph))*.0045*uCurl*smoothstep(0.,.3,s); }
  vec3 V=normalize(cameraPosition-P), S=normalize(cross(T,V)); float w=uWid*(isHair?.62:1.)*(1.-s*s*.85)*(.7+.6*aRnd.z);
  sP=P+S*position.x*w; sN=normalize(n*.8+V*.12+cross(S,T)*.15+S*position.x*.35);
  vF=vec4(s,aRnd.z,isHair?1.:0.,clamp(a.w,0.,1.)); vTan=T; vR2=re; vDS=vec2(re.w,scalp);
}`.replace('attribute vec4 aRoot;', `
float hs1(vec3 p){ p=fract(p*.1031); p+=dot(p,p.zyx+31.32); return fract((p.x+p.y)*p.z); }
float vnv(vec3 x){ vec3 i=floor(x), f=fract(x); f=f*f*(3.-2.*f); return mix(mix(mix(hs1(i),hs1(i+vec3(1,0,0)),f.x),mix(hs1(i+vec3(0,1,0)),hs1(i+vec3(1,1,0)),f.x),f.y),mix(mix(hs1(i+vec3(0,0,1)),hs1(i+vec3(1,0,1)),f.x),mix(hs1(i+vec3(0,1,1)),hs1(i+vec3(1,1,1)),f.x),f.y),f.z); }
attribute vec4 aRoot;`);
const FUR_COLOR = /* glsl */`
{ vec3 rp=vR2.xyz; float n1=fbm(rp*3.1+3.); float d=smoothstep(-.75,.55,vDS.x+(n1-.5)*.7); vec3 c=mix(uVentral,uDorsal,d);
  float band=sin(rp.x*uPat.y+n1*5.+rp.y*1.5); float st=smoothstep(.1,.7,band)*uPat.z; vec3 v=voro(rp*uPat.y*1.3); float sp=(1.-smoothstep(.22,.42,v.x))*uPat.w;
  c=mix(c,uAccent,clamp((st+sp)*uPat.x*smoothstep(.1,.7,d),0.,1.)); c=mix(c,uHair,vF.z);
  c*=mix(.42,1.28,vF.x)*(.72+.56*vF.y)*(.8+.4*n1); diffuseColor.rgb=c; }`;
const FUR_OUT = /* glsl */`
{ vec3 T=normalize((viewMatrix*vec4(vTan,0.)).xyz), V=normalize(vViewPosition); float ao=mix(.25,1.,vF.w)*mix(.45,1.,vF.x);
  outgoingLight=reflectedLight.directDiffuse*mix(.75,1.,ao)+reflectedLight.indirectDiffuse*ao+(reflectedLight.directSpecular+reflectedLight.indirectSpecular*ao)*.25;
  #if NUM_DIR_LIGHTS > 0
  vec3 L=directionalLights[0].direction, Hh=normalize(L+V); float th=dot(T,Hh), sp=pow(sqrt(max(1.-th*th,0.)),mix(38.,90.,vF.z)); float lit=clamp(dot(normalize(vNormal),L)*.7+.3,0.,1.);
  vec3 lum=reflectedLight.directDiffuse/max(diffuseColor.rgb,vec3(.02)); 
  outgoingLight+=lum*sp*lit*mix(diffuseColor.rgb*1.1+.05,vec3(.16),.4)*.55;
  float rim=pow(1.-abs(dot(normalize(vNormal),V)),3.)*pow(clamp(dot(-V,L)*.5+.5,0.,1.),2.); outgoingLight+=directionalLights[0].color*diffuseColor.rgb*rim*.9*vF.x;
  #endif
  gl_FragColor=vec4(outgoingLight,1.); if(!(dot(gl_FragColor.rgb,vec3(1.))<90.)) gl_FragColor.rgb=vec3(.02); }`;
