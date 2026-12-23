// Eyes (refracting cornea, parallax iris, wet sclera), tear line, teeth, gums and the inside of the mouth.
import * as THREE from '../lib/three.module.js';
import { VERT_COMMON, FRAG_OUT, LIGHTING, NOISE } from './glsl.js';
import { EYE } from './character.js';

const raw = (v, f, u, o = {}) => new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: v, fragmentShader: f, uniforms: u, ...o });

const eyeVert = /* glsl */`
precision highp float; in vec3 position, normal; uniform mat4 mM, viewMatrix, projectionMatrix, mL; out vec3 vL, vNl, vW, vR;
void main(){ vL=position; vNl=normal; vec4 w=mM*vec4(position,1.); vW=w.xyz; vR=(mL*vec4(position,1.)).xyz; gl_Position=projectionMatrix*viewMatrix*w; }`;

const eyeFrag = FRAG_OUT + LIGHTING + NOISE + /* glsl */`
in vec3 vL, vNl, vW, vR; uniform mat4 mM, mI; uniform sampler2D tIris, tSclera; uniform vec3 cIn, cOut, cRing, cSclera; uniform float pupil, ring, veins, irisSat, centralK, wetK, side, slit, glowE, milky; uniform vec3 lids[24];
float seg(vec3 p, vec3 a, vec3 b){ vec3 q=p-a,d=b-a; return length(q-d*clamp(dot(q,d)/dot(d,d),0.,1.)); }
void main(){
  vec3 cl=(mI*vec4(camPos,1.)).xyz; vec3 V=normalize(cl-vL), N=normalize(vNl); mat3 m3=mat3(mM); float h=length(vL.xy);
  float dU=9.,dD=9.; for(int i=0;i<24;i++){ float d=seg(vR,lids[i],lids[(i+1)%24]); if(i>=12) dU=min(dU,d); else dD=min(dD,d); }
  float ao=(1.-.55*exp(-dU*dU/.012)-.45*exp(-dU/.30))*(1.-.50*exp(-dD*dD/.006)-.16*exp(-dD/.20)); ao=max(ao,.02);
  vec3 Vw=normalize(camPos-vW), Nw=normalize(m3*N); float hoc=hairOcc(vW+Nw*.6);
  // ---- iris seen through the cornea
  float rI=.55; vec3 rf=refract(-V,N,1./1.336); float t=(${EYE.irisZ}-vL.z)/min(rf.z,-.05); vec3 hp=vL+rf*max(t,0.); hp.z=${EYE.irisZ}; float rho=length(hp.xy)/rI; vec2 dirI=hp.xy/max(length(hp.xy),1e-4);
  float pr=pupil; if(slit>.5){ float s=abs(hp.x)/rI, q=abs(hp.y)/rI; pr=rho*(s/(max(.02,pupil*.55*sqrt(max(0.,1.-q*q/.62)))))*0.+pupil; float e=s-pupil*.42*(1.-q*q/.75); rho=mix(rho,pupil+e*1.1,smoothstep(.9,.3,rho)); }
  float rr=rho<pr?rho/pr*.3:.3+(rho-pr)/(1.-pr)*.68; vec2 iu=vec2(dirI.x*side,dirI.y)*rr*.5+.5; vec3 it=texture(tIris,iu).rgb; float lum=it.r; vec2 nb=(it.bg-.5)*vec2(side,1.);
  float z1=smoothstep(pr+.02,pr+.02+.42*(1.-pr),rho+(lum-.4)*.22); vec3 ic=mix(mix(cOut,cIn,centralK),cOut,z1); float lc=pow(clamp(lum*1.75,0.,1.6),1.35); ic*=mix(vec3(lc),vec3(1.),.10); ic=mix(vec3(dot(ic,vec3(.3,.6,.1))),ic,irisSat);
  float lr=smoothstep(.78,1.0,rho); ic=mix(ic,cRing*(.35+.65*lum),lr*ring); ic*=1.-.45*smoothstep(pr+.09,pr,rho); float pm=smoothstep(pr-.018,pr+.022,rho); ic=mix(vec3(.0025),ic,pm); ic=mix(ic,vec3(.42,.46,.48),milky*.75);
  vec3 Ni=normalize(vec3(-nb*1.5-dirI*.18,1.));                  // slightly concave, fibre normals
  // ---- sclera
  float th=acos(clamp(vL.z/length(vL),-1.,1.)); vec2 su=vec2(vL.x*side,vL.y)/max(h,1e-4)*th/1.75*.5+.5; vec3 st=texture(tSclera,su).rgb; vec3 sc=mix(vec3(dot(st,vec3(.34))),st,veins); sc=sc/vec3(.80,.72,.66)*cSclera; 
  float corner=smoothstep(.75,1.25,abs(vR.x-(mL0c.x))); sc*=mix(vec3(1.),vec3(1.,.86,.82),corner*.75); sc*=1.-.13*fbm(vL*2.3)+.05;
  float limb=smoothstep(.485,.60,h+.02*(fbm(vL*5.)-.45)); sc=mix(sc,sc*vec3(.62,.62,.66),smoothstep(.70,.545,h)*.55*min(1.,ring+.35));
  vec3 irrS=vec3(0.), dI=vec3(0.), spec=vec3(0.); vec3 Ns=N; { vec3 e=vec3(.02,0.,0.); float n0=vn(vL*9.); Ns=normalize(N+limb*.050*vec3(vn(vL*9.+e*9.)-n0,vn(vL*9.+e.yxz*9.)-n0,0.)/.18*.30+limb*.03*(h33(floor(vL*1.)).xyz*0.)); }
  vec3 Nsw=normalize(m3*Ns), R=reflect(-Vw,Nsw); float nv=max(dot(Nsw,Vw),.02); float F=.021+.979*pow5(1.-nv);
  mat3 inv3=mat3(mI);
  for(int k=0;k<NL;k++){ if(lOn[k]<.5) continue; vec3 L=lDir[k], Ll=normalize(inv3*L); float s=shadowK(k,vW,Nw,.13,1.2,.35); vec3 E=lCol[k]*s; irrS+=E*max(0.,(dot(Nw,L)+.12)/1.12);
    vec3 Lr=-refract(-Ll,vec3(0.,0.,1.),1./1.336); float nl=max(0.,dot(Ni,Lr)); float c=dot(hp.xy/rI,-normalize(Ll.xy+vec2(1e-3))); float ca=mix(.55,2.1,smoothstep(-.7,1.05,c*length(Ll.xy)+.0)); dI+=E*nl*ca*smoothstep(-.05,.25,Ll.z);
    // window / softbox shaped highlight
    vec3 tx=normalize(cross(abs(L.y)>.95?vec3(1.,0.,0.):vec3(0.,1.,0.),L)), ty=cross(L,tx); float rl=dot(R,L); if(rl>.2){ vec2 q=vec2(dot(R,tx),dot(R,ty))/rl; float hs=lPar[k].x*.9, ed=mix(.018,.10,limb); vec2 b=smoothstep(vec2(hs+ed),vec2(hs-ed),abs(q)); float Lr2=1./(4.*hs*hs+.02); spec+=lCol[k]*mix(1.,s,.75)*b.x*b.y*Lr2*F*2.6*smoothstep(.0,.10,min(dU,dD))*wetK; } }
  vec3 amb=irrad(normalize(Nw+vec3(0.,.1,0.)))*ao*mix(1.,hoc,.8); vec3 aoT=mix(vec3(1.),vec3(1.,.82,.76),(1.-ao)*.8); irrS=(irrS*mix(1.,ao,.65)+amb)*aoT; dI=dI*mix(1.,ao,.7)+irrad(normalize(m3*vec3(0.,0.,1.)))*ao*1.05*mix(1.,hoc,.8);
  float so=clamp(ao*1.15,0.,1.)*mix(1.,smoothstep(-.02,.30,dU),smoothstep(.1,.6,R.y)); vec3 er=envL(R,mix(.02,.20,limb)); spec+=er*F*so*mix(1.,hoc,.85)*wetK;
  float men=exp(-pow((dD-.035)/.022,2.)); spec+=men*(irrad(vec3(0.,.6,.8))*.10+lCol[0]*.02)*wetK*smoothstep(.2,.5,ao+.3);   // tear meniscus along the lower lid
  vec3 iris=ic*dI*.98+ic*glowE*3.*pm; 
  oIrr=vec4(irrS*limb,1.); oCol=vec4(iris*(1.-limb)+spec,1.); oAlb=vec4(sqrt(clamp(sc,0.,1.))*limb,limb);
}`;

const tearVert = VERT_COMMON + /* glsl */`
in vec3 position, normal; in vec2 uv; uniform mat4 viewMatrix, projectionMatrix, headM; out vec3 vW, vN; out vec2 vUv;
void main(){ vec4 w=headM*vec4(position+normal*.004,1.); vW=w.xyz; vN=mat3(headM)*normal; vUv=uv; gl_Position=projectionMatrix*viewMatrix*w; }`;
const tearFrag = FRAG_OUT + LIGHTING + /* glsl */`
in vec3 vW, vN; in vec2 vUv; uniform float wetK;
void main(){ vec3 V=normalize(camPos-vW), N=normalize(vN); if(dot(N,V)<0.) N=-N; vec3 R=reflect(-V,N); float nv=max(dot(N,V),.02), F=.021+.979*pow5(1.-nv); vec3 s=envL(R,.12)*F*.8; for(int k=0;k<NL;k++){ if(lOn[k]<.5) continue; vec3 H=normalize(lDir[k]+V); s+=lCol[k]*shadowK(k,vW,N,.15,1.2,.3)*D_GGX(.05,max(0.,dot(N,H)))*V_GGX(.05,nv,max(.02,dot(N,lDir[k])))*F*max(0.,dot(N,lDir[k])); }
  oIrr=vec4(0.); oCol=vec4(min(s,vec3(6.))*wetK*hairOcc(vW),0.); oAlb=vec4(0.); }`;

const mouthVert = VERT_COMMON + /* glsl */`
in vec3 position, normal; in vec2 uv; in float part; uniform mat4 viewMatrix, projectionMatrix, headM; out vec3 vW, vN, vR; out float vT;
void main(){ vec4 w=headM*vec4(position,1.); vW=w.xyz; vR=position; vN=mat3(headM)*normal; vT=part; gl_Position=projectionMatrix*viewMatrix*w; }`;
const mouthFrag = FRAG_OUT + LIGHTING + NOISE + /* glsl */`
in vec3 vW, vN, vR; in float vT; uniform float isSocket, white, toothGap, fang; uniform vec3 lipC, cTeeth, cSkin; uniform vec4 lipO;   // lipO: half width, opening, front z
void main(){ vec3 V=normalize(camPos-vW), N=normalize(vN); if(!gl_FrontFacing) N=-N; bool tooth=vT>.5&&isSocket<.5; 
  float dz=max(0.,lipO.z-vR.z); vec2 e=vec2((vR.x-lipC.x)/max(lipO.x,.5),0.); float open=clamp(lipO.y/1.1,0.,1.); float ao=exp(-dz*mix(1.5,.55,open))*(1.-.55*smoothstep(.45,1.05,abs(e.x)))*mix(.35,1.,open);
  float yy=abs(vR.y-lipC.y); ao*=mix(1.,.62,smoothstep(.0,.6,yy/max(lipO.y,.2)-.2));
  vec3 alb=tooth?cTeeth*(.93+.10*fbm(vR*3.))*mix(vec3(1.),vec3(.93,.84,.70),smoothstep(.25,1.05,abs(vR.y-156.05))):vec3(.50,.17,.15)*(.85+.3*fbm(vR*4.)); if(isSocket>.5) alb=vec3(.36,.095,.085); float rough=tooth?.22:.27, wetL=1.;
  if(isSocket>1.5){ alb=mix(cSkin*vec3(1.,.84,.79),vec3(.50,.23,.20),.26); ao=.8; rough=.34; wetL=.6; } else if(isSocket>.5) wetL=.22*smoothstep(.05,.9,dz);
  { vec3 a=vR*14.; float n0=vn(a); vec3 g=vec3(vn(a+vec3(.2,0.,0.))-n0,vn(a+vec3(0.,.2,0.))-n0,vn(a+vec3(0.,0.,.2))-n0)*5.; N=normalize(N-g*(tooth?.018:.05)); }
  float nv=max(dot(N,V),.02),a=rough*rough; vec3 irr=irrad(N)*ao, s=vec3(0.); for(int k=0;k<NL;k++){ if(lOn[k]<.5) continue; vec3 L=lDir[k]; float sh_=shadowK(k,vW,N,.12,1.2,.3); float nl=max(0.,dot(N,L)); vec3 E=lCol[k]*sh_*mix(ao,1.,.16); irr+=E*mix(nl,(dot(N,L)*.5+.5),.35); vec3 H=normalize(L+V); s+=E*nl*D_GGX(a,max(0.,dot(N,H)))*V_GGX(a,nv,nl)*(.04+.96*pow5(1.-max(0.,dot(L,H)))); }
  vec2 ab=dfg(rough,nv); s+=envL(reflect(-V,N),rough)*(.04*ab.x+ab.y)*ao*ao*.6; oIrr=vec4(irr,1.); oCol=vec4(s*wetL,1.); oAlb=vec4(sqrt(alb),1.); }`;

export const IRIS = [
  ['Deep brown', [.050,.022,.010], [.030,.013,.007]], ['Warm brown', [.150,.068,.024], [.070,.030,.013]], ['Amber', [.235,.110,.028], [.125,.056,.015]], ['Hazel', [.260,.135,.040], [.105,.105,.045]],
  ['Olive green', [.230,.170,.060], [.105,.135,.060]], ['Green', [.190,.180,.070], [.090,.175,.100]], ['Sea green', [.170,.200,.130], [.085,.190,.170]], ['Blue', [.180,.190,.175], [.095,.150,.205]], ['Ice blue', [.250,.285,.295], [.185,.265,.325]], ['Grey', [.200,.200,.190], [.170,.195,.215]], ['Violet', [.180,.140,.210], [.150,.100,.260]], ['Black', [.014,.009,.007], [.011,.008,.007]],
];

export function makeEyes(U, T, ch) {
  const lidsU = [0, 1].map(() => ({ value: Array.from({ length: 24 }, () => new THREE.Vector3()) }));
  const shared = { ...U, tIris: { value: T.iris }, tSclera: { value: T.sclera }, cSclera: { value: new THREE.Vector3(.70, .635, .60) }, pupil: { value: .32 }, ring: { value: .8 }, veins: { value: 1 }, irisSat: { value: .9 }, centralK: { value: .85 }, wetK: { value: 1 }, slit: { value: 0 }, glowE: { value: 0 }, headM: { value: ch.headM } };
  const mats = [0, 1].map(k => raw(eyeVert, eyeFrag.replace('uniform vec3 lids[24];', 'uniform vec3 lids[24]; uniform vec3 mL0c;'), { ...shared, mM: { value: ch.eyes[k].M }, mL: { value: new THREE.Matrix4() }, mI: { value: new THREE.Matrix4() }, mL0c: { value: ch.eyes[k].pos }, lids: lidsU[k], side: { value: k ? -1 : 1 }, cIn: { value: new THREE.Vector3() }, cOut: { value: new THREE.Vector3() }, cRing: { value: new THREE.Vector3(.012, .010, .010) }, milky: { value: 0 } }));
  const eyes = mats.map(m => new THREE.Mesh(ch.eyeGeo, m));
  const tear = new THREE.Mesh(ch.lacGeo, raw(tearVert, tearFrag, shared, { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, side: THREE.DoubleSide }));
  const mu = { ...U, headM: { value: ch.headM }, isSocket: { value: 0 }, cSkin: { value: new THREE.Vector3(.6, .4, .3) }, cTeeth: { value: new THREE.Vector3(.80, .72, .58) }, lipC: { value: new THREE.Vector3() }, lipO: { value: new THREE.Vector4(2, 0, 12, 0) } };
  const teeth = new THREE.Mesh(ch.teethGeo, raw(mouthVert, mouthFrag, mu, { side: THREE.DoubleSide }));
  const socket = raw(mouthVert.replace('in float part;', '').replace('vT=part', 'vT=0.'), mouthFrag, { ...mu, isSocket: { value: 1 } }, { side: THREE.DoubleSide });
  const lidSocket = raw(mouthVert.replace('in float part;', '').replace('vT=part', 'vT=0.'), mouthFrag, { ...mu, isSocket: { value: 2 } }, { side: THREE.DoubleSide });
  const sync = () => {
    ch.eyes.forEach((e, k) => { const u = mats[k].uniforms; u.mL.value.copy(e.L); u.mI.value.copy(e.M).invert(); e.loop.forEach((p, i) => u.lids.value[i].copy(p)); });
    const P = ch.Ps, L = ch.lipLoop; let x0 = 1e9, x1 = -1e9, y0 = 0, y1 = 0, n0 = 0, n1 = 0, zf = 0, cx = 0, cy = 0; for (const i of L) { cx += P[i * 3]; cy += P[i * 3 + 1]; } cx /= L.length; cy /= L.length;
    for (const i of L) { const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2]; x0 = Math.min(x0, x); x1 = Math.max(x1, x); if (Math.abs(x - cx) < .8) { if (y > cy) { y1 += y; n1++; } else { y0 += y; n0++; } zf = Math.max(zf, z); } }
    mu.lipC.value.set(cx, cy, 0); mu.lipO.value.set((x1 - x0) / 2, Math.max(0, y1 / Math.max(1, n1) - y0 / Math.max(1, n0)), zf, 0);
  };
  const setIris = (k, i, o) => { for (const m of k === 2 ? mats : [mats[k]]) { m.uniforms.cIn.value.fromArray(i); m.uniforms.cOut.value.fromArray(o); } };
  return { eyes, mats, shared, tear, teeth, socket, lidSocket, mu, sync, setIris };
}
