// GLSL for the four layers. Every vertex position on screen comes from the same
// sum, corner = Σ ± G[k], over the axes k of the cube. Nothing is hand-placed.
import { MAX } from './ncube.js';

const PALETTE = /* glsl */`
// Cyclic ramp: axis 1 and axis n sit next to each other in the symmetric frame.
const vec3 RAMP[7] = vec3[7](vec3(1.00,0.30,0.05), vec3(1.00,0.07,0.10), vec3(0.80,0.05,0.46),
  vec3(0.17,0.20,1.00), vec3(0.02,0.46,0.92), vec3(0.20,0.70,0.36), vec3(1.00,0.30,0.05));
vec3 axisColor(float t){
  t = fract(t) * 6.0;
  int i = min(int(t),5); float f = smoothstep(0.0,1.0,t-float(i));
  return mix(RAMP[i], RAMP[i+1], f);
}`;

const CORE = /* glsl */`
precision highp float; precision highp int;
uniform vec4 uG[${MAX}];
uniform int uN;            // axes in play
uniform float uScale;      // fits the shadow to the view
uniform float uBeta;       // 4D perspective strength
uniform float uEff;        // continuous dimension
uniform float uHotAxis, uHot;
float sgn(uvec4 b, int k){ uint word = k<32 ? b.x : k<64 ? b.y : k<96 ? b.z : b.w; return ((word >> uint(k&31)) & 1u) == 1u ? 1.0 : -1.0; }
vec3 project4(vec4 p){ return p.xyz * uScale / max(0.12, 1.0 - uBeta * p.w); }
// Farther parts of the drawing are dimmer, so the tangle has a front and a back.
uniform float uHaze;
float haze(float viewZ){ float z = clamp((viewZ - modelViewMatrix[3].z)*0.5+0.5, 0.0, 1.0); return mix(1.0, 0.22+0.95*z*z, uHaze); }
${PALETTE}
vec3 colorOf(float k){
  vec3 c = axisColor(k / max(uEff, 2.0));
  return mix(c, vec3(1.0,0.90,0.76), (abs(k-uHotAxis)<0.5 ? 0.72*uHot : 0.0));
}
`;

// A line segment drawn as a camera-facing ribbon, shaded as a round rod.
const RIBBON = /* glsl */`
uniform vec2 uRes; uniform float uRadius, uMinPx, uBall;
out vec3 vCol; out float vAcross, vHalf, vFade, vT;
void ribbon(vec3 A, vec3 B){
  vec4 a = modelViewMatrix * vec4(A,1.0), b = modelViewMatrix * vec4(B,1.0);
  vec3 ab = b.xyz-a.xyz; float L = length(ab); // rods stop at the skin of the corner balls
  vec3 cut = L>1e-5 ? ab/L*min(uBall, L*0.42) : vec3(0.0); a.xyz += cut; b.xyz -= cut;
  const float nz = -0.06;
  if (a.z > nz && b.z > nz) { gl_Position = vec4(2.0,2.0,2.0,1.0); return; }
  if (a.z > nz) a = mix(a, b, (a.z-nz)/(a.z-b.z));
  if (b.z > nz) b = mix(b, a, (b.z-nz)/(b.z-a.z));
  vec4 ca = projectionMatrix * a, cb = projectionMatrix * b;
  vec2 sa = ca.xy/ca.w*uRes*0.5, sb = cb.xy/cb.w*uRes*0.5;
  vec2 dir = sb - sa; float len = length(dir); dir = len > 1e-4 ? dir/len : vec2(1.0,0.0);
  vec4 c = position.x < 0.5 ? ca : cb;
  float px = uRadius * projectionMatrix[1][1] * uRes.y * 0.5 / c.w;
  float hp = max(px, uMinPx);
  vFade = min(1.0, px / uMinPx) * haze(position.x < 0.5 ? a.z : b.z);
  vHalf = hp; vAcross = position.y * (hp + 1.0); vT = position.x;
  vec2 off = vec2(-dir.y, dir.x) * vAcross;
  c.xy += off / (uRes*0.5) * c.w;
  gl_Position = c;
}`;

export const edgeVert = /* glsl */`${CORE}${RIBBON}
in uvec4 aBits; in float aAxis;
uniform float uNewHalf;
void main(){
  int ax = int(aAxis + 0.5);
  vec4 s = vec4(0.0);
  for (int k=0;k<uN;k++) if (k!=ax) s += sgn(aBits,k)*uG[k];
  ribbon(project4(s-uG[ax]), project4(s+uG[ax]));
  vCol = colorOf(aAxis);
  // Depth in the hidden direction dims an edge, as distance does in 3D.
  vFade *= clamp(1.0 + 0.9*uBeta*s.w, 0.35, 1.3);
  // Growing a dimension doubles every older edge; the two copies start at half brightness.
  if (abs(aAxis-uHotAxis) > 0.5) vFade *= uNewHalf;
}`;

export const ribbonFrag = /* glsl */`
precision highp float;
uniform float uGlow, uSolid, uHard;
in vec3 vCol; in float vAcross, vHalf, vFade, vT;
out vec4 o;
void main(){
  float cov = clamp(vHalf + 0.5 - abs(vAcross), 0.0, 1.0);
  if (cov < 0.02) discard;
  float y = clamp(vAcross/vHalf, -1.0, 1.0), z = sqrt(1.0-y*y);
  float spec = pow(max(0.0, dot(vec3(0.0,y,z), normalize(vec3(0.0,0.55,0.8)))), 24.0);
  float round_ = mix(1.0, 0.25+0.9*z, uSolid);
  vec3 c = vCol*round_ + vec3(1.0,0.95,0.88)*spec*0.55*uSolid;
  // uHard: opaque rods whose soft rim is resolved by multisampling, so depth stays clean.
  o = uHard>0.5 ? vec4(c*uGlow*vFade, cov) : vec4(c*uGlow*vFade*cov, cov*uSolid);
}`;

export const strandVert = /* glsl */`${CORE}${RIBBON}
in vec4 aFrom; in vec4 aTo; in float aSeq;
uniform float uTime;
void main(){
  if (aFrom.w < -0.5) { gl_Position = vec4(2.0,2.0,2.0,1.0); return; }
  ribbon(aFrom.xyz*uScale, aTo.xyz*uScale);
  vCol = colorOf(aFrom.w);
  float loop = floor(aSeq), u = fract(aSeq);
  float p = fract(u*2.0 - uTime*(0.05+0.03*fract(loop*0.618)) + loop*0.381);
  vFade *= 0.42 + 3.2*exp(-p*13.0);
}`;

export const pointVert = /* glsl */`${CORE}
in uvec4 aBits;
uniform float uPx, uRadius, uNewHalf; uniform vec2 uRes;
out float vFade, vPx; out vec3 vCol;
void main(){
  vec4 s = vec4(0.0);
  for (int k=0;k<uN;k++) s += sgn(aBits,k)*uG[k];
  vec4 mv = modelViewMatrix*vec4(project4(s),1.0);
  gl_Position = projectionMatrix*mv;
  float px = uRadius*projectionMatrix[1][1]*uRes.y*0.5/gl_Position.w;
  vPx = max(px, uPx);
  vFade = min(1.0, px*px/(uPx*uPx)) * clamp(1.0+0.9*uBeta*s.w,0.35,1.3) * haze(mv.z);
  // A corner of the previous cube splits in two; each half starts at half brightness.
  if (uN<=15) vFade *= uNewHalf;
  // Near corners are warm, far ones blue: a second depth cue once there are thousands.
  float depth = smoothstep(-0.55,0.55,mv.z-modelViewMatrix[3].z);
  vCol = mix(vec3(1.0,0.90,0.80), mix(vec3(0.16,0.34,1.0), vec3(1.0,0.66,0.36), depth), uHaze*0.8);
  vPx = min(vPx, 60.0); gl_PointSize = 2.0*vPx+2.0;
}`;

export const pointFrag = /* glsl */`
precision highp float;
uniform float uGlow, uSolid, uHard;
in float vFade, vPx; in vec3 vCol; out vec4 o;
void main(){
  vec2 p = (gl_PointCoord*2.0-1.0)*(vPx+1.0)/vPx;
  float r = length(p);
  float cov = clamp((1.0-r)*vPx+0.5,0.0,1.0);
  if (cov<0.02) discard;
  vec3 n = vec3(p.x,-p.y,sqrt(max(0.0,1.0-r*r)));
  float key = max(0.0,dot(n,normalize(vec3(-0.45,0.7,0.6))));
  float spec = pow(max(0.0,dot(n,normalize(vec3(-0.3,0.45,0.9)))),60.0);
  vec3 ball = vCol*(0.22+0.95*key) + spec*1.6;
  vec3 dotc = vCol*exp(-r*r*2.2);
  vec3 c = mix(dotc,ball,uSolid)*uGlow*vFade;
  o = uHard>0.5 ? vec4(c, cov) : vec4(c*cov, cov*uSolid);
}`;

// Where thousands of additive lines overlap, brightness is compressed on a log
// curve so the dense middle keeps its texture instead of clipping to white.
const COMPRESS = /* glsl */`
uniform float uComp;
vec3 squash(vec3 c){
  float m = max(c.r,max(c.g,c.b)); if (m<1e-5) return c;
  const float a=0.16, b=0.19;
  float t = m<a ? m : a+b*log(1.0+(m-a)/b);
  float l = dot(c,vec3(0.3,0.5,0.2));
  vec3 k = max(vec3(0.0), mix(vec3(l),c,1.45)); k *= t/max(max(k.r,max(k.g,k.b)),1e-5);
  return mix(c,k,uComp);
}`;

// Studio the glass reflects: a dark sea-green room, one large warm softbox,
// one cool strip, one low coral fill.
export const STUDIO = /* glsl */`
float box(vec2 p, vec2 h, float s){ vec2 q=max(abs(p)-h,0.0); return 1.0-smoothstep(0.0,s,length(q)); }
float fresnel(float nv){ float k=clamp(1.0-nv,0.0,1.0), k2=k*k; return 0.045+0.955*k2*k2*k; }
// Real glass is never perfectly flat: lean each face's normal a little towards the
// round shape it belongs to, so reflections glide across faces instead of blinking.
vec3 soften(vec3 N, vec3 view, float zc, float amount){
  vec3 r = view-vec3(0.0,0.0,zc); float l = length(r); // no lean near the very centre, where there is no outward
  return normalize(mix(N, r/max(l,1e-3), amount*smoothstep(0.15,0.75,l)*max(0.0,dot(N,r)/max(l,1e-3))));
}
vec3 studio(vec3 d){
  float up = d.y*0.5+0.5;
  vec3 c = mix(vec3(0.004,0.016,0.018), vec3(0.016,0.060,0.062), up*up);
  vec3 k = normalize(vec3(-0.62,0.62,0.48)); vec3 kx=normalize(cross(vec3(0,1,0),k)), ky=cross(k,kx);
  if (dot(d,k)>0.0) c += vec3(1.0,0.86,0.68)*1.25*box(vec2(dot(d,kx),dot(d,ky))/dot(d,k), vec2(0.24,0.12), 0.26);
  vec3 r = normalize(vec3(0.92,0.10,0.10)); vec3 rx=normalize(cross(vec3(0,1,0),r)), ry=cross(r,rx);
  if (dot(d,r)>0.0) c += vec3(0.42,0.80,1.0)*1.0*box(vec2(dot(d,rx),dot(d,ry))/dot(d,r), vec2(0.03,0.62), 0.20);
  c += vec3(0.95,0.28,0.18)*0.30*pow(max(0.0,dot(d,normalize(vec3(0.3,-0.85,0.25)))),5.0);
  return c;
}`;

// Square faces of the cube given by a corner and two axes (used up to 6D).
export const paneVert = /* glsl */`${CORE}
in uvec4 aBits; in vec2 aPair;
out vec3 vView, vA, vB; out vec2 vUv; flat out float vZc;
void main(){
  vZc = modelViewMatrix[3].z;
  int i=int(aPair.x+0.5), j=int(aPair.y+0.5);
  vec4 s = position.x*uG[i] + position.y*uG[j];
  for (int k=0;k<uN;k++) if (k!=i && k!=j) s += sgn(aBits,k)*uG[k];
  vec4 mv = modelViewMatrix*vec4(project4(s),1.0);
  vView = mv.xyz; vA=colorOf(aPair.x); vB=colorOf(aPair.y); vUv=position.xy;
  gl_Position = projectionMatrix*mv;
}`;
export const paneFrag = /* glsl */`
precision highp float;
uniform float uAmount;
in vec3 vView, vA, vB; in vec2 vUv; flat in float vZc; out vec4 o;
${STUDIO}
void main(){
  vec3 N = cross(dFdx(vView), dFdy(vView)); float l=length(N); if (l<1e-12) discard; N/=l;
  vec3 V = normalize(-vView); if (dot(N,V)<0.0) N=-N;
  float f = fresnel(dot(N,V));
  vec3 c = studio(reflect(-V,soften(N,vView,vZc,0.45)))*(f*1.1+0.025) + (vA+vB)*0.006 + (vB*pow(min(1.0,abs(vUv.x)),9.0)+vA*pow(min(1.0,abs(vUv.y)),9.0))*0.10;
  o = vec4(c*uAmount, 0.0);
}`;

// The outline of the shadow, solved exactly: see shellCentres() in ncube.js.
export const shellVert = /* glsl */`${CORE}
in vec3 aFace;            // axis i, axis j, side
in vec3 aCentre;          // face centre before the side is applied
uniform float uSide;      // +1 draws the near half, -1 the far half
out vec3 vView, vA, vB; flat out vec3 vN; flat out float vZc; out vec2 vUv;
vec3 nudge(int k){ return (fract(float(k+1)*vec3(0.7549,0.5698,0.4301))-0.5)*2e-4; }
void main(){
  int i=int(aFace.x+0.5), j=int(aFace.y+0.5);
  vec3 gi=uG[i].xyz, gj=uG[j].xyz, s=aCentre*aFace.z;
  vec3 N = normalize(normalMatrix * (cross(gi+nudge(i), gj+nudge(j))*aFace.z));
  vec4 mc = modelViewMatrix*vec4(s*uScale,1.0);
  if (dot(N, -mc.xyz)*uSide <= 0.0) { gl_Position=vec4(2.0,2.0,2.0,1.0); return; }
  vec4 mv = modelViewMatrix*vec4((s + position.x*gi + position.y*gj)*uScale,1.0);
  vView=mv.xyz; vN=N; vZc=modelViewMatrix[3].z; vA=colorOf(aFace.x); vB=colorOf(aFace.y); vUv=position.xy;
  gl_Position = projectionMatrix*mv;
}`;
export const shellFrag = /* glsl */`
precision highp float;
uniform float uSide, uAmount, uLine, uFacet, uBase, uPipe, uRefl, uRound;
in vec3 vView, vA, vB; flat in vec3 vN; flat in float vZc; in vec2 vUv; out vec4 o;
#ifndef FAR
uniform sampler2D uBehind; uniform vec2 uRes; uniform float uBend;
${COMPRESS}
#endif
${STUDIO}
// Faces too small to resolve blend to their average tint instead of breaking into dots.
float lineAt(float u, float w){
  float fw = max(fwidth(u),1e-5), size = 1.0/fw, d=(1.0-abs(u))*size;
  float line = 1.0-smoothstep(w-0.5,w+0.8,d);
  return mix(min(1.0,(w+0.15)*fw)*0.8, line, smoothstep(1.6,5.0,size));
}
void main(){
  vec3 V = normalize(-vView), N = vN*uSide;
  float nv = clamp(dot(N,V),0.0,1.0), f = fresnel(nv);
  vec3 refl = studio(reflect(-V,soften(vN,vView,vZc,uRound)*uSide))*uRefl;
  // At the rim of a thin sliver the coordinate can overshoot, so hold it to the face.
  vec2 fuv = clamp(vUv,-1.0,1.0);
  vec3 lines = vB*lineAt(fuv.x,uLine) + vA*lineAt(fuv.y,uLine);
  // Light from the edges running a little way into the glass.
  vec2 e = fuv*fuv; e *= e; e *= e; vec3 pipe = (vB*e.x + vA*e.y)*uPipe;
#ifdef FAR
  o = vec4((refl*(f*0.8+uBase*0.5) + pipe*0.6 + lines*uFacet)*uAmount, 0.0);
#else
  vec2 uv = gl_FragCoord.xy/uRes;
  vec2 off = N.xy*uBend*(1.0-0.5*nv)*vec2(uRes.y/uRes.x,1.0);
  vec3 through = squash(texture(uBehind,uv-off).rgb);
  vec3 tint = mix(vec3(1.0), normalize(vA+vB+0.7)*1.45, 0.14);
  vec3 c = through*tint*(1.0-f*uRefl) + refl*(f*1.3+uBase) + (vA+vB)*0.005 + pipe + lines*uFacet;
  c = mix(squash(texture(uBehind,uv).rgb),c,uAmount);
  if (!(dot(c,c) < 1e8)) c = vec3(0.0);
  o = vec4(c,1.0);
#endif
}`;

export const quadVert = /* glsl */`out vec2 vUv; void main(){ vUv=position.xy*0.5+0.5; gl_Position=vec4(position.xy,0.0,1.0); }`;
export const backFrag = /* glsl */`
precision highp float; in vec2 vUv; out vec4 o; uniform vec2 uRes, uCenter;
void main(){
  vec2 p=(vUv-uCenter)*vec2(uRes.x/uRes.y,1.0);
  float r=length(p*vec2(0.85,1.0));
  vec3 c = mix(vec3(0.0030,0.0190,0.0205), vec3(0.0005,0.0030,0.0036), smoothstep(0.0,0.95,r));
  c += vec3(0.007,0.003,0.0015)*exp(-dot(p-vec2(-0.75,0.5),p-vec2(-0.75,0.5))*2.2);
  o=vec4(c,1.0);
}`;
export const copyFrag = /* glsl */`precision highp float; in vec2 vUv; out vec4 o; uniform sampler2D uBehind; ${COMPRESS} void main(){ vec3 c=squash(texture(uBehind,vUv).rgb); if (!(dot(c,c)<1e8)) c=vec3(0.0); o=vec4(c,1.0); }`;
export const finalFrag = /* glsl */`
precision highp float; in vec2 vUv; out vec4 o;
uniform sampler2D tDiffuse; uniform vec2 uRes, uCenter; uniform float uTime, uExposure;
float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
void main(){
  vec2 q = vUv-uCenter;
  vec2 ab = q*dot(q,q)*0.004;
  vec3 c = vec3(texture(tDiffuse,vUv-ab).r, texture(tDiffuse,vUv).g, texture(tDiffuse,vUv+ab).b)*uExposure;
  // Compress by the brightest channel so colours keep their hue, easing to white only when very hot.
  float m = max(c.r,max(c.g,c.b));
  float t = m<=0.5 ? m : 0.5+0.5*(1.0-exp(-(m-0.5)/0.5));
  c *= t/max(m,1e-5);
  c = mix(c, vec3(t), smoothstep(1.2,9.0,m)*0.75);
  c = mix(c*12.92, 1.055*pow(max(c,vec3(0.0)),vec3(1.0/2.4))-0.055, step(0.0031308,c));
  c += (hash(gl_FragCoord.xy+fract(uTime)*61.0)-0.5)*0.014;
  o = vec4(c,1.0);
}`;
