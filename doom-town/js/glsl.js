// Shared shader code. The scene is drawn into a G-buffer first, so scorching, dust, the
// flash and its shadows are worked out once per pixel from the world position, whatever
// the pixel belongs to.
export const NE = 6;                                       // explosions the shaders remember
const HMS = 4096;

export const HEAD = /* glsl */`
precision highp float; precision highp int; precision highp sampler2D; precision highp sampler3D; precision highp sampler2DArray;
#define NE ${NE}
#define PI 3.14159265
#define sat(x) clamp(x,0.,1.)
// Nothing here has mip levels. Saying so spares Direct3D from unrolling every loop that
// reads a texture, which makes shaders slow to compile on Windows.
#define texture(s,p) textureLod(s,p,0.)
float hash1(vec2 p){ uvec2 q=uvec2(ivec2(floor(p)))*uvec2(1597334673u,3812015801u); uint n=(q.x^q.y)*1597334673u; n^=n>>15; n*=2246822519u; n^=n>>13; return float(n)*(1./4294967295.); }
float hash3(vec3 p){ return hash1(p.xy+floor(p.z)*vec2(37.,113.)); }
float vnoise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hash1(i),hash1(i+vec2(1,0)),f.x),mix(hash1(i+vec2(0,1)),hash1(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float s=0.,a=.5; for(int i=0;i<4;i++){ s+=a*vnoise(p); p=p*2.03+17.; a*=.5; } return s; }
// Planck's law at three wavelengths, scaled so the sun's surface matches the scene's sunlight
vec3 blackbody(float T){ vec3 l=vec3(.61,.55,.465); vec3 e=14388./(l*max(T,300.)); vec3 s=14388./(l*5800.);
  return 2.9e5*(exp(s)-1.)/(max(exp(min(e,60.))-1.,1e-3)); }
`;
// the remembered explosions: position and time, plus a table of effect against distance
export const EVENTS = /* glsl */`
uniform float uT;
uniform vec4 evA[NE];   // burst x y z, time
uniform vec4 evB[NE];   // log rmin, 1/log range, nuclear, active
uniform vec4 evC[NE];   // fireball radius, share of heat delivered, crater radius, crater depth
uniform sampler2D evL;  // peak kPa, arrival s, duration s, heat cal/cm2 (against log range)
vec4 evLut(int i,float r){ float u=sat((log(max(r,1e-3))-evB[i].x)*evB[i].y); return texture(evL,vec2((u*255.+.5)/256.,(float(i)+.5)/float(NE))); }
`;
export const HEIGHTS = /* glsl */`
uniform sampler2D uHM;
float hmap(vec2 p){ vec2 u=p/${HMS}.+.5; if(any(greaterThan(abs(u-.5),vec2(.499)))) return 0.; return texture(uHM,u).r; }
// how much of a round light of angular size 1/k is visible from p, marching over the rooftops
float lightVis(vec3 p,vec3 L,float dist,float k,float j,int n){
  float t=1.5+2.*j,res=1.; float tm=min(dist, L.y>1e-3?(360.-p.y)/L.y:dist); if(tm<2.) return 1.;
  float g=pow(tm/2.,1./float(n)); 
  for(int i=0;i<n;i++){ vec3 q=p+L*t; float h=q.y-hmap(q.xz); res=min(res,.5+k*h/t); if(res<=0.) return 0.; t=t*g+.6; if(t>tm) break; }
  res=sat(res); return res*res*(3.-2.*res); }
`;
export const SKY = /* glsl */`
uniform sampler2D uSky; uniform vec3 uSunD, uSunC; uniform float uHaze;
vec3 skyRad(vec3 d){ float y=d.y; float v=.5+.5*sign(y)*sqrt(abs(y)); return textureLod(uSky,vec2(atan(d.z,d.x)/(2.*PI)+.5,v),0.).rgb; }
// distance haze: the air between, lit by the sky and the sun
vec3 haze(vec3 c,vec3 ro,vec3 rd,float d){
  float b=uHaze, H=1500.; float k=abs(rd.y)<1e-4?d:(1.-exp(-rd.y*d/H))*H/rd.y; k*=exp(-max(ro.y,0.)/H);
  vec3 ext=exp(-k*b*vec3(.75,1.,1.45)); float mu=max(dot(rd,uSunD),0.);
  vec3 in_=skyRad(normalize(vec3(rd.x,max(rd.y,.0)+.06,rd.z)))*.92+uSunC*.012*pow(mu,8.);
  return c*ext+in_*(1.-ext); }
`;

// ------------------------------------------------------------------ building walls
export const FACADE = /* glsl */`
uniform float uNight;
struct Surf{ vec3 alb; vec3 nor; float rough; float spec; vec3 emi; float burn; };
float aaBox(vec2 p,vec2 lo,vec2 hi,vec2 w){ vec2 a=smoothstep(lo-w,lo+w,p)*(1.-smoothstep(hi-w,hi+w,p)); return a.x*a.y; }
// chance-based pane strength, the same law as paneBreak() in physics.js
float paneStrength(float h){ // inverse normal, good enough over the range that matters
  float x=clamp(h,.001,.999); float t=sqrt(-2.*log(min(x,1.-x))); float z=t-(2.30753+.27061*t)/(1.+.99229*t+.04481*t*t); if(x<.5) z=-z; return 3.*exp(.6*z); } // kPa
float paneLoadAt(vec3 wp,vec3 n,float T,float baked,out float since){
  float m=baked; since=1e3;
  for(int i=0;i<NE;i++){ if(evB[i].w<.5) continue; vec3 d=evA[i].xyz-wp; float r=length(d.xz); vec4 L=evLut(i,r); float dt=uT-evA[i].w-L.y; if(dt<0.) continue;
    float f=dot(normalize(d),n); float gain=mix(.75,1.9,sat(f*.5+.5)); float q=L.x*gain*min(1.,PI*L.z/T); if(q>m){ m=q; since=dt; } }
  return m; }
vec3 roomColor(vec2 uv,vec2 cell,float fh,vec3 vd,float h,float lit,out vec3 emi){
  // one-ray interior: walls, floor, ceiling and back of a room behind the glass
  float dep=4.2+h*2.; vec3 p=vec3(uv,0.); vec3 b=vec3(cell.x,fh,dep); vec3 iv=1./(vd+vec3(1e-5));
  vec3 t=(step(0.,vd)*b-p)*iv; float k=min(min(t.x,t.y),t.z); bool bz=t.z<=t.x&&t.z<=t.y, by=!bz&&t.y<=t.x; vec3 q=p+vd*k; vec3 c;
  vec3 wall=mix(vec3(.55,.52,.47),vec3(.42,.47,.52),h);
  if(bz){ c=wall*.8; vec2 a=q.xy; if(a.y<1.1&&fract(a.x*.6+h*7.)<.6) c=vec3(.16,.12,.09)*(1.+h); }
  else if(by) c=vd.y>0.?vec3(.7):mix(vec3(.2,.17,.14),vec3(.16,.18,.21),fract(h*13.)); else c=wall*.65;
  float shade=exp(-q.z*.42); emi=c*lit*(by&&vd.y>0.&&abs(fract(q.z*.5)-.5)<.12?6.:1.)*vec3(1.,.82,.58);
  return c*shade*.38; }

Surf facade(vec3 lp,vec3 ln,vec3 psz,float style,float seed,vec3 wp,vec3 wn,vec3 T,vec3 B,vec3 vdir,float baked,float charred){
  Surf s; s.nor=wn; s.emi=vec3(0.); s.burn=0.; s.spec=.04;
  float hs=fract(seed*91.7);
  if(ln.y>.5||style>4.5){ // roofs and plant rooms
    float n=vnoise(wp.xz*1.3)*.5+vnoise(wp.xz*.21)*.5; s.alb=mix(vec3(.17,.165,.16),vec3(.36,.35,.33),fract(seed*17.3))*(.75+.5*n); s.rough=.93;
    if(style>4.5&&ln.y<.5){ float l=step(.35,fract(lp.y*4.)); s.alb=vec3(.33,.34,.35)*(.6+.4*l); s.rough=.6; }
    if(style>3.5&&style<4.5) s.alb=vec3(.2);
    vec2 e=psz.xz*.5-abs(lp.xz); float par=1.-smoothstep(.25,.4,min(e.x,e.y)); s.alb=mix(s.alb,s.alb*1.5+.05,par*step(style,3.5)); return s; }
  float len=abs(ln.x)>.5?psz.z:psz.x; float u=(abs(ln.x)>.5?lp.z*sign(ln.x):-lp.x*sign(ln.z))+len*.5, v=lp.y;
  float bw,fh; vec2 lo,hi; vec3 wall; float gl=0.; // window margins as fractions of the cell
  if(style<.5){ bw=1.55; fh=3.9; lo=vec2(.035,.2); hi=vec2(.965,.985); wall=mix(vec3(.09,.1,.11),vec3(.42,.43,.44),step(.6,hs)); gl=1.; }
  else if(style<1.5){ bw=3.; fh=3.4; lo=vec2(.12,.26); hi=vec2(.88,.88); wall=mix(vec3(.5,.47,.42),vec3(.62,.61,.58),hs); }
  else if(style<2.5){ bw=2.5; fh=3.4; lo=vec2(.26,.24); hi=vec2(.74,.8); wall=mix(vec3(.33,.13,.085),mix(vec3(.42,.27,.17),vec3(.5,.43,.34),step(.75,hs)),step(.45,hs)); }
  else if(style<3.5){ bw=2.7; fh=3.7; lo=vec2(.24,.22); hi=vec2(.76,.93); wall=mix(vec3(.56,.5,.4),vec3(.4,.36,.32),hs); }
  else { bw=3.4; fh=2.8; lo=vec2(.3,.32); hi=vec2(.7,.8); vec3 pal=hs<.25?vec3(.66,.64,.58):hs<.5?vec3(.42,.5,.52):hs<.75?vec3(.6,.5,.35):vec3(.5,.52,.44); wall=pal; }
  bool shop=v<4.4&&style<3.5; float vv=v;
  if(shop){ bw=4.2; fh=4.4; lo=vec2(.05,.12); hi=vec2(.95,.76); } else if(style<3.5) vv=v-4.4;
  float n=max(1.,floor(len/bw)); bw=len/n; vec2 c=vec2(u/bw,vv/fh), id=floor(c), f=fract(c); vec2 w=max(fwidth(c),1e-4);
  vec2 fid=id+vec2(ln.x*31.+ln.z*77.,seed*911.)+(shop?500.:0.); float h=hash1(fid), h2=hash1(fid+71.);
  float far=smoothstep(.3,.9,max(w.x,w.y));
  float win=aaBox(f,lo,hi,w*.5); if(far>0.) win=mix(win,(hi.x-lo.x)*(hi.y-lo.y),far);
  if(style>3.5&&(id.y<0.||h2<.25)) win=0.; if(vv>floor(psz.y/fh)*fh+10.) win=0.;
  // --- wall
  float grime=.82+.3*fbm(vec2(u*.35,v*.12)+seed*50.); s.alb=wall*grime; s.rough=.86;
  if(style>1.5&&style<2.5){ vec2 bk=vec2(u*4.4+.5*step(.5,fract(v*6.5)),v*13.); vec2 bw2=fwidth(bk); float m=1.-smoothstep(.0,.14,min(fract(bk.x),1.-fract(bk.x)))*.6; m=mix(max(m,1.-smoothstep(.0,.2,min(fract(bk.y),1.-fract(bk.y)))),.3,sat(max(bw2.x,bw2.y)*1.6)); s.alb*=mix(.85+.3*hash1(floor(bk)+seed),1.,sat(bw2.y*2.)); s.alb=mix(s.alb,vec3(.42,.39,.35),m*.4);
    if(f.y<lo.y&&f.y>lo.y-.06&&abs(f.x-.5)<.3) s.alb=vec3(.5,.47,.42)*(1.-far)+s.alb*far; }
  if(style>3.5){ float l=fract(v*6.); s.alb*=mix(.78+.22*smoothstep(0.,.25,l),.95,sat(fwidth(v*6.)*1.5)); }
  if(style>2.5&&style<3.5&&!shop){ float pier=1.-smoothstep(.08,.1+w.x,abs(f.x-.0)); pier=max(pier,1.-smoothstep(.08,.1+w.x,abs(f.x-1.))); s.alb*=mix(1.,1.18,pier*(1.-far)); if(f.y<lo.y) s.alb=mix(s.alb,s.alb*.55,(1.-far)*(1.-pier)); }
  // shadow gap at the window reveals
  float rev=aaBox(f,lo-.02,hi+.02,w*.5)-win; s.alb*=1.-.45*sat(rev)*(1.-far);
  if(win<=.001) { s.burn=style>3.5?1.:.12; }
  // --- glass
  if(win>.001){
    float since; float load=paneLoadAt(wp,wn,shop?.07:.035,baked,since); float str=paneStrength(h)*(shop?.7:1.);
    float broken=smoothstep(str*.98,str*1.02,load); if(far>0.) broken=mix(broken,sat(.5+.75*log(max(load,.01)/3.)),far);
    vec3 vd=vec3(dot(vdir,T),dot(vdir,B),dot(vdir,-wn)); vd.z=max(vd.z,.04);
    float night=uNight*step(.62,hash1(fid*1.7+3.)), lit=night*(.35+.9*h2)*(broken>.5?.0:1.);
    vec3 re; vec2 cell=vec2(bw,fh); vec3 room=roomColor(f*cell,cell,fh,vd,h2,lit*1.3,re);
    vec3 avg=mix(vec3(.05,.055,.06),vec3(.09,.08,.07),h2); room=mix(room,avg,far); re=mix(re,vec3(.5,.4,.27)*lit*.8,far);
    // jagged glass left in the frame
    float edge=min(min(f.x-lo.x,hi.x-f.x)*bw,min(f.y-lo.y,hi.y-f.y)*fh); float tooth=vnoise(f*vec2(bw,fh)*5.+h*90.)*.34; float left=step(edge,tooth)*(1.-far)*step(load,str*7.);
    left*=step(.45,fract(h*7.3)); float glass=max(1.-broken,left*broken*.4);
    vec3 tint=hs<.33?vec3(.55,.75,.8):hs<.66?vec3(.62,.72,.66):vec3(.7,.66,.6);
    vec3 galb=room*tint*(gl>.5?.55:.9); vec3 balb=room*.55; 
    s.alb=mix(s.alb,mix(balb,galb,glass),win); s.emi+=re*win; s.spec=mix(s.spec,(gl>.5?.42:.16)*glass+.02,win); s.rough=mix(s.rough,mix(.95,.04+.05*step(.9,h),glass),win);
    // panes are never perfectly flat, so each tilts its reflection a little
    vec3 wob=T*(h-.5)*.016+B*(h2-.5)*.016; s.nor=normalize(mix(wn,wn+wob+T*(vnoise(vec2(u,v)*.6)-.5)*.012,win*glass*(1.-far)));
    s.burn=mix(s.burn,.05,win);
  }
  // cladding torn off where the blast was strong
  float since; float pk=paneLoadAt(wp,wn,.16,baked*.6,since); float strip=smoothstep(26.,75.,pk*(.55+.9*hash1(floor(vec2(u/3.1,v/3.7))+seed*77.)));
  if(strip>0.){ float slab=step(.88,fract(v/fh))+step(.9,fract(u/6.)); vec3 inside=mix(vec3(.05,.047,.045),vec3(.3,.29,.27),sat(slab)); s.alb=mix(s.alb,inside*grime,strip); s.spec=mix(s.spec,.03,strip); s.rough=mix(s.rough,.95,strip); s.emi*=1.-strip; s.nor=normalize(mix(s.nor,wn,strip)); }
  s.alb=mix(s.alb,vec3(.025,.022,.02),charred*.85); s.emi*=1.-charred;
  return s; }
// broken-through faces: floor slabs, beams, dust
Surf cutFace(vec3 lp,vec3 wn,float fh){ Surf s; s.nor=wn; s.emi=vec3(0.); s.burn=0.; s.spec=.03; s.rough=.96;
  float slab=step(.86,fract(lp.y/fh)); float n=vnoise(lp.xz*2.1+lp.y*3.)*.6+.4*vnoise(lp.xy*6.);
  s.alb=mix(vec3(.12,.105,.09),vec3(.42,.4,.37),slab)*(.55+.7*n); s.nor=normalize(wn+(vec3(vnoise(lp.yz*3.),vnoise(lp.xz*3.+9.),vnoise(lp.xy*3.+4.))-.5)*.9); return s; }
`;

export const GOUT = /* glsl */`
layout(location=0) out vec4 g0; layout(location=1) out vec4 g1; layout(location=2) out vec4 g2;
void emit(vec3 alb,vec3 n,float rough,float spec,vec3 emi,float burn){ g0=vec4(alb,burn); g1=vec4(n,rough); g2=vec4(min(emi,vec3(6e4)),spec); }
`;

// ------------------------------------------------------------------ building instances
const BUILD_ATTR = /* glsl */`
in vec3 position; in vec3 normal; in vec4 iA; in vec4 iB; // corner box; x y z building ; size style
uniform mat4 viewMatrix, projectionMatrix; uniform float uT; uniform sampler2D dA,dB,dC;
ivec2 bt(float b){ int i=int(b+.5); return ivec2(i&511,i>>9); }
// sway, topple and collapse, all from times set when the blast was worked out
vec3 building(vec3 w,vec4 a,vec4 b,out float gone){
  gone=0.; if(a.y<0.){ gone=1.; return w; }
  float H=b.x, s=sat(w.y/H), dt=uT-a.x; vec2 L=a.zw;
  if(dt>0.&&dt<b.z*14.) { float om=6.2832/b.z; w.xz+=L*b.y*pow(s,1.4)*sin(om*dt)*exp(-.05*om*dt); }
  float tc=uT-a.y; if(tc>0.){
    if(b.w<0.){ // hit so hard it is swept away
      float k=1.-exp(-tc*3.5); w.xz+=L*k*H*.8*(.3+s); w.y*=max(1.-k*1.05,0.); if(k>.93) gone=1.;
    } else { float d=min(.5*7.2*tc*tc,H*1.05); float tilt=min(tc*tc*.018,.3); w.xz+=L*w.y*tilt; w.y=w.y-d; if(d>=H) gone=1.; } }
  return w; }
`;
export const buildVS = shadow => HEAD + BUILD_ATTR + /* glsl */`
out vec3 vL,vW; flat out vec3 vN,vP; flat out vec4 vS; 
void main(){ ivec2 t=bt(iA.w); vec4 a=texelFetch(dA,t,0),b=texelFetch(dB,t,0),c=texelFetch(dC,t,0);
  vec3 w=iA.xyz+vec3(position.x*iB.x,(position.y+.5)*iB.y,position.z*iB.z); vL=vec3(position.x*iB.x,w.y,position.z*iB.z); vP=iB.xyz; vN=normal; vS=vec4(iB.w,abs(b.w),c.x,c.y);
  float gone; w=building(w,a,b,gone); vW=w; gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); if(gone>.5||w.y<-.0&&position.y>0.) gl_Position=vec4(2.,2.,2.,1.); }`;
export const buildFS = HEAD + EVENTS + FACADE + GOUT + /* glsl */`
uniform vec3 cameraPosition; in vec3 vL,vW; flat in vec3 vN,vP; flat in vec4 vS;
void main(){ if(vW.y<-.02) discard; vec3 B=vec3(0,1,0), T=normalize(cross(B,abs(vN.y)>.5?vec3(0,0,1):vN)); vec3 v=normalize(vW-cameraPosition);
  Surf s=facade(vL,vN,vP,vS.x,vS.y,vW,vN,T,B,v,vS.z,vS.w); emit(s.alb,s.nor,s.rough,s.spec,s.emi,s.burn); }`;
export const roofVS = HEAD + BUILD_ATTR + /* glsl */`
out vec3 vL,vW,vNo; flat out vec4 vS;
void main(){ ivec2 t=bt(iA.w); vec4 a=texelFetch(dA,t,0),b=texelFetch(dB,t,0),c=texelFetch(dC,t,0);
  vec3 q=position; vec3 w=iA.xyz+vec3(q.x*(iB.x+.9),q.y*iB.y,q.z*(iB.z+.9)); vL=vec3(q.x*iB.x,q.y*iB.y,q.z*iB.z); vNo=normalize(normal/vec3(iB.x,iB.y,iB.z)); vS=vec4(iB.w,abs(b.w),c.x,c.y);
  float gone; w=building(w,a,b,gone); vW=w; gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); if(gone>.5) gl_Position=vec4(2.,2.,2.,1.); }`;
export const roofFS = HEAD + EVENTS + GOUT + /* glsl */`
in vec3 vL,vW,vNo; flat in vec4 vS;
void main(){ if(vW.y<-.02) discard; float h=fract(vS.y*57.3); vec3 c=h<.4?vec3(.13,.12,.12):h<.7?vec3(.24,.13,.09):vec3(.2,.19,.17);
  float r=fract(vL.y*4.+vL.z*2.); c*=mix(.7+.45*r,.95,sat(fwidth(vL.z*2.)*2.))*(.85+.3*hash1(floor(vL.xz*vec2(1.6,3.))+vS.y*99.)); if(abs(vNo.y)<.2) c=vec3(.5,.48,.43);
  emit(mix(c,vec3(.025),vS.w*.85),normalize(vNo),.9,.04,vec3(0.),1.); }`;
export const depthFS = HEAD + `in vec3 vW; out vec4 o; void main(){ if(vW.y<-.02) discard; o=vec4(1.); }`;
export const plainDepthFS = HEAD + `out vec4 o; void main(){ o=vec4(1.); }`;

// ------------------------------------------------------------------ collapse fragments
// Neighbouring pieces share their jittered corners, so an intact building is watertight and
// only shows its cracks once the pieces move apart.
export const CHUNK_VS = HEAD + /* glsl */`
in vec3 position,normal; in vec4 cP,cQ,cR,cS,cG; // pos,seed ; quaternion ; rest centre(part space y=height),building seed ; size,style ; part size,flags
uniform mat4 viewMatrix, projectionMatrix;
out vec3 vL,vW,vNw,vT,vB; flat out vec3 vN,vP; flat out vec4 vS; flat out float vCut;
vec3 rot(vec4 q,vec3 v){ return v+2.*cross(q.xyz,cross(q.xyz,v)+q.w*v); }
void main(){ vec3 c=cR.xyz, h=cS.xyz*.5; vec3 k=c+position*2.*h; vec3 half_=cG.xyz*.5; // position is +-.5
  vec3 g=floor(k*8.+.5); vec3 j=(vec3(hash3(g+cR.w*50.),hash3(g+11.+cR.w*50.),hash3(g+23.))-.5)*.62*cS.xyz;
  // keep the outside faces flat
  if(abs(abs(k.x)-half_.x)<.05) j.x=0.; if(abs(abs(k.z)-half_.z)<.05) j.z=0.; if(k.y-cG.w<.05||abs(k.y-cG.w-cG.y)<.05) j.y=0.;
  vec3 l=k+j; vL=l; vec3 q=l-c; vW=cP.xyz+rot(cQ,q); vNw=rot(cQ,normal); vN=normal; vP=cG.xyz; vS=vec4(cS.w,cR.w,0.,0.);
  vec3 o=c+normal*h; vCut=(abs(normal.x)>.5&&abs(abs(o.x)-half_.x)<.05)||(abs(normal.z)>.5&&abs(abs(o.z)-half_.z)<.05)||(normal.y>.5&&abs(o.y-cG.w-cG.y)<.05)?0.:1.;
  vec3 up=vec3(0,1,0), t=normalize(cross(up,abs(normal.y)>.5?vec3(0,0,1):normal)); vT=rot(cQ,t); vB=rot(cQ,up);
  gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.); if(cS.x<=0.) gl_Position=vec4(2.,2.,2.,1.); }`;
export const CHUNK_FS = HEAD + EVENTS + FACADE + GOUT + /* glsl */`
uniform vec3 cameraPosition; in vec3 vL,vW,vNw,vT,vB; flat in vec3 vN,vP; flat in vec4 vS; flat in float vCut;
void main(){ vec3 v=normalize(vW-cameraPosition), n=normalize(vNw); Surf s;
  if(vCut>.5) s=cutFace(vL,n,vS.x<.5?3.9:3.4); else s=facade(vL,vN,vP,vS.x,vS.y,vW,n,normalize(vT),normalize(vB),v,0.,0.);
  emit(s.alb,s.nor,s.rough,s.spec,s.emi,s.burn); }`;

// ------------------------------------------------------------------ ground
export const GROUND_VS = HEAD + /* glsl */`
in vec3 position; uniform mat4 viewMatrix, projectionMatrix; out vec3 vW; void main(){ vW=position; gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.); }`;
export const CRATER_VS = HEAD + /* glsl */`
in vec3 position; uniform mat4 viewMatrix, projectionMatrix; uniform vec4 uCr; uniform vec2 uCd; uniform float uT; out vec3 vW; // x z radius depth ; time, on
void main(){ float r=position.x,a=position.y; vec2 d=vec2(cos(a),sin(a)); float k=sat((uT-uCd.x)/(.02*sqrt(uCr.z)+.03)); vec2 p=uCr.xy+d*r*uCr.z;
  float n=vnoise(p*3.2/uCr.z)*.6+vnoise(p*9./uCr.z)*.4-.5; float bowl=r<1.?-(1.-r*r)*uCr.w:0.; float lip=.24*uCr.w*exp(-pow((r-1.08)/.22,2.)); float fade=1.-smoothstep(1.5,1.98,r);
  float y=(bowl+(lip+n*uCr.w*.34*exp(-max(r-1.,0.)*3.))*fade)*k; vW=vec3(p.x,y+.012*fade,p.y); gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.); if(uCd.y<.5) gl_Position=vec4(2.,2.,2.,1.); }`;
export const GROUND_FS = (P) => HEAD + EVENTS + GOUT + /* glsl */`
uniform sampler2D uBlk; uniform float uNight; in vec3 vW; uniform float uCrater;
float line(float d,float w,float f){ return 1.-smoothstep(w-f,w+f,abs(d)); }
void main(){ vec2 p=vW.xz; vec2 fw=max(fwidth(p),1e-4); float px=max(fw.x,fw.y); float r=length(p);
  for(int i=0;i<NE;i++) if(uCrater<.5&&evB[i].w>.5&&uT>evA[i].w&&length(p-evA[i].xz)<evC[i].z*1.95) discard;
  vec2 bl=vec2(${P.PX}.,${P.PZ}.), c=p/bl, id=floor(c), l=(fract(c)-.5)*bl; vec2 rd=bl*.5-vec2(${P.AVE / 2}.,${P.ST / 2}.); // half size of the block
  vec4 bk=texelFetch(uBlk,ivec2(id)+128,0); float use=bk.r*255.; bool city=r<${P.CITY_R}.&&use<3.5;
  float rx=1220.+190.*sin(p.y/1500.)+60.*sin(p.y/430.), rv=abs(p.x-rx)-${P.RIVER_W}.; vec3 n=vec3(0,1,0); vec3 alb; float rough=.92,spec=.04,burn=0.; vec3 emi=vec3(0.);
  float big=fbm(p*.013), fine=mix(vnoise(p*7.),.5,sat(px*5.)), mid=mix(vnoise(p*1.1),.5,sat(px*.8));
  vec2 e=abs(l)-rd; float into=max(e.x,e.y); // <0 inside the block
  float bridge=step(abs(l.y),${P.PZ / 2}.)*step(rd.y-1.,abs(l.y))*step(abs(p.y),2600.)*step(mod(id.y+step(0.,l.y)+400.,5.),.5);
  if(rv<0.&&bridge<.5){ // river
    float t=uT*.6; vec2 q=p*.09; float a=vnoise(q+t*.7)-vnoise(q.yx*1.7-t*.5+9.), b=vnoise(q*3.1-t)-vnoise(q.yx*4.3+t*.8); float k=1./(1.+px*.35);
    n=normalize(vec3((a*.05+b*.05)*k,1.,(b*.06-a*.04)*k)); alb=vec3(.02,.035,.035)*(1.-.3*big); rough=.09+.25*(1.-k); spec=.09; burn=-1.;
    if(rv>-3.){ alb=vec3(.3,.29,.27); rough=.9; n=vec3(0,1,0); spec=.04; }
  } else if(!city){ // farmland, scrub and forest beyond the edge
    vec2 fl=floor(p/vec2(420.,310.)+.4*vec2(vnoise(p*.002),vnoise(p*.0017+4.))); float h=hash1(fl); vec3 g=h<.35?vec3(.13,.16,.06):h<.6?vec3(.24,.21,.1):h<.8?vec3(.08,.12,.05):vec3(.19,.2,.09);
    alb=g*(.7+.6*big)*(.85+.3*mid); burn=1.; }
  else if(into>0.){ // carriageway
    bool cross_=e.x>0.&&e.y>0.; float ac=.075+.03*big+.02*fine; alb=vec3(ac,ac,ac*1.03); alb*=1.-.25*smoothstep(.62,.72,fbm(p*.11)); rough=.88-.12*mid;
    bool ew=e.y>0.&&!cross_; float half_=ew?${P.ST / 2}.:${P.AVE / 2}.; float a=half_-(ew?e.y:e.x); float along=ew?p.x:p.y, stopd=-(ew?e.x:e.y); // a: distance from the centre line
    float m=0.; vec3 mc=vec3(.62); if(!cross_&&r<4500.){ float f=px*.7;
      if(stopd>7.5){ if(!ew){ m=line(a-.22,.07,f); mc=vec3(.6,.42,.06); } float dash=smoothstep(.5-f,.5+f,fract(along/9.)); float ln=ew?line(a,.07,f)*dash:line(a-4.1,.07,f)*dash; if(ln>m){ m=ln; mc=vec3(.6); } m=max(m,line(a-half_+2.4,.06,f)); }
      if(stopd>1.4&&stopd<4.8) { m=max(m,smoothstep(.5-f,.5+f,fract(a/1.1+.5))*step(a,half_-1.)); mc=vec3(.6); } if(stopd>5.8&&stopd<6.3) { m=1.; mc=vec3(.6); }
      m*=sat(.35/px)*(.55+.45*smoothstep(.25,.6,vnoise(p*2.3))); }
    alb=mix(alb,mc,m*.85); vec2 mh=l-vec2(0.); if(length(vec2(a-2.,mod(along+13.,41.)-20.))<.42) { alb=vec3(.06); rough=.85; }
    float gut=1.-smoothstep(.0,.5,half_-a); alb*=1.-.35*gut;
  } else { float d=-into;
    if(d<3.4&&use<2.5||use==2.){ // pavement
      vec2 q=p/1.6; vec2 j=abs(fract(q)-.5); float jt=smoothstep(.47-px,.49+px,max(j.x,j.y))*sat(.5/px); alb=vec3(.4,.39,.365)*(.78+.25*mid+.12*fine)*(1.-.35*jt)*(.9+.16*hash1(floor(q))); if(d<.22) { alb=vec3(.5,.49,.46); n=normalize(vec3(e.x>e.y?sign(l.x)*.6*(1.-d/.22):0.,1.,e.y>=e.x?sign(l.y)*.6*(1.-d/.22):0.)); }
      if(use==2.&&d>3.4){ vec2 s=p/vec2(3.2); alb=mix(vec3(.38,.33,.28),vec3(.46,.44,.4),mod(floor(s.x)+floor(s.y),2.))*(.85+.25*mid); }
    } else if(use==1.||r>2900.){ // grass
      vec2 pth=abs(l-vec2(0.,6.*sin(p.x*.05))); float path=use==1.?smoothstep(1.7,1.4,min(pth.y,abs(l.x+5.*sin(p.y*.07)))):0.; alb=mix(vec3(.085,.13,.04),vec3(.14,.17,.06),big+.25*mid)*(.75+.5*fine); alb=mix(alb,vec3(.42,.37,.28)*(.8+.3*fine),path); burn=1.-path; 
      if(use==0.){ float dr=line(mod(l.x+300.,20.)-10.,1.6,.1+px)*step(abs(l.y),rd.y); alb=mix(alb,vec3(.34,.33,.31),dr*.7*step(20.,abs(l.y)+8.)); } }
    else { alb=vec3(.2,.195,.185)*(.7+.5*mid)*(.9+.2*fine); } }
  if(uCrater>.5){ float s=smoothstep(-.02,-.25,vW.y)+smoothstep(.05,.2,vW.y); vec3 g=normalize(cross(dFdx(vW),dFdy(vW))); if(g.y<0.) g=-g; n=normalize(mix(n,g,sat(s*2.)+.25)); vec3 dirt=mix(vec3(.17,.13,.095),vec3(.3,.25,.19),vnoise(p*1.7)*.5+.5*fine); alb=mix(alb,dirt*(.6+.5*fine),sat(s*1.5)); spec=.03; rough=.97; emi=vec3(0.); }
  emit(alb,n,rough,spec,emi,burn); }`;

export const HILL_FS = HEAD + GOUT + /* glsl */`
in vec3 vW; in vec3 vNo; void main(){ vec3 n=normalize(vNo); float s=1.-n.y; vec3 c=mix(vec3(.09,.12,.05),vec3(.2,.17,.12),smoothstep(.05,.35,s+.2*fbm(vW.xz*.002))); c*=.7+.6*fbm(vW.xz*.004); emit(c,n,.95,.03,vec3(0.),1.); }`;
export const HILL_VS = HEAD + `in vec3 position,normal; uniform mat4 viewMatrix,projectionMatrix; out vec3 vW,vNo; void main(){ vW=position; vNo=normal; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }`;

export const FS_VS = `precision highp float; in vec3 position; out vec2 uv; void main(){ uv=position.xy*.5+.5; gl_Position=vec4(position.xy,0.,1.); }`;

// ------------------------------------------------------------------ sky table (single scattering)
export const SKY_FS = HEAD + /* glsl */`
in vec2 uv; out vec4 o; uniform vec3 uSunD; uniform float uSunI,uTurb;
const float Re=6371e3,Ra=6451e3; const vec3 bR=vec3(5.8e-6,13.5e-6,33.1e-6);
vec2 rs(vec3 p,vec3 d,float r){ float b=dot(p,d),c=dot(p,p)-r*r,h=b*b-c; if(h<0.) return vec2(1e9,-1e9); h=sqrt(h); return vec2(-b-h,-b+h); }
void main(){ float bM=6e-6*uTurb; float v=uv.y*2.-1.; float y=sign(v)*v*v; float a=(uv.x-.5)*2.*PI; float c=sqrt(max(1.-y*y,0.)); vec3 d=vec3(cos(a)*c,max(y,-.02),sin(a)*c);
  vec3 p=vec3(0.,Re+300.,0.); float t1=rs(p,d,Ra).y; vec2 g=rs(p,d,Re); if(g.x>0.) t1=min(t1,g.x); float ds=t1/24.; vec3 R=vec3(0.),M=vec3(0.); float oR=0.,oM=0.,mu=dot(d,uSunD);
  for(int i=0;i<24;i++){ vec3 q=p+d*(float(i)+.5)*ds; float h=length(q)-Re; float hr=exp(-h/8000.)*ds,hm=exp(-h/1200.)*ds; oR+=hr; oM+=hm; float t2=rs(q,uSunD,Ra).y/8.,lR=0.,lM=0.; bool sh=false; for(int j=0;j<8;j++){ vec3 w=q+uSunD*(float(j)+.5)*t2; float hh=length(w)-Re; if(hh<0.){ sh=true; break; } lR+=exp(-hh/8000.)*t2; lM+=exp(-hh/1200.)*t2; }
    if(!sh){ vec3 at=exp(-(bR*(oR+lR)+bM*1.1*(oM+lM)+vec3(.65,1.88,.085)*1e-6*(oR+lR)*.35)); R+=at*hr; M+=at*hm; } }
  float gm=.76, pR=3./(16.*PI)*(1.+mu*mu), pM=3./(8.*PI)*((1.-gm*gm)*(1.+mu*mu))/((2.+gm*gm)*pow(1.+gm*gm-2.*gm*mu,1.5));
  // light scattered more than once fills in the blue near the horizon
  vec3 ms=(1.-exp(-(bR*oR*.55+bM*oM*.5)))*uSunI*(.052*sat(uSunD.y*3.+.12)+.004)*mix(vec3(1.),vec3(1.,.9,.78),sat(1.-uSunD.y*3.)); vec3 col=(R*bR*pR+M*bM*pM)*uSunI*1.5+ms; col+=vec3(.0016,.0024,.0046)*(1.-.5*y); o=vec4(col,1.); }`;

// ------------------------------------------------------------------ ambient occlusion
export const AO_FS = HEAD + /* glsl */`
in vec2 uv; out vec4 o; uniform sampler2D tD,t1; uniform mat4 uIP,uV; uniform vec2 uPx; uniform float uFr,uPS;
vec3 vp(vec2 u){ float d=texture(tD,u).r; vec4 q=uIP*vec4(vec3(u,d)*2.-1.,1.); return q.xyz/q.w; }
void main(){ if(texture(tD,uv).r>=1.){ o=vec4(1.); return; } vec3 p=vp(uv); vec3 n=normalize(mat3(uV)*texture(t1,uv).xyz); float R=clamp(-p.z*.045,.45,9.); float s=0.; float a0=6.283*fract(52.98*fract(dot(gl_FragCoord.xy,vec2(.0671,.00584)))+uFr*.618);
  float rp=min(R*uPS/-p.z,.16); for(int i=0;i<9;i++){ float k=(float(i)+.5)/9.; float a=a0+float(i)*2.4; vec2 u=uv+vec2(cos(a),sin(a)*uPx.y/uPx.x)*rp*sqrt(k); vec3 d=vp(u)-p; float l=length(d); s+=max(dot(d,n)/(l+.001)-.08,0.)*sat(1.-l/(R*1.6)); }
  o=vec4(sat(1.-s/9.*2.3)); }`;

// ------------------------------------------------------------------ lighting
export const LIGHT_FS = HEAD + EVENTS + HEIGHTS + SKY + /* glsl */`
in vec2 uv; layout(location=0) out vec4 o; uniform sampler2D t0,t1,t2,tD,tAO; uniform mat4 uIVP; uniform vec3 uCam; uniform float uFr,uNight,uHi;
uniform highp sampler2DShadow uS0,uS1,uS2; uniform mat4 uSM[3]; uniform vec4 uSR; 
uniform vec4 uFl; uniform vec3 uFlC; uniform float uFlR; // fireball: position, on ; colour x power/4pi ; radiating radius
uniform vec4 uPL[12]; uniform vec3 uPC[12]; uniform int uNP; uniform sampler2DArray uHO; uniform float uSmoke; uniform vec4 uCS; uniform float uExpo;
float ign(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }
float shadowTap(int c,vec3 q){ return c==0?texture(uS0,q):c==1?texture(uS1,q):texture(uS2,q); }
float sunShadow(vec3 p,vec3 n,float dist,float j){ for(int c=0;c<3;c++){ float tx=uSR[c]; vec4 q=uSM[c]*vec4(p+n*tx*2.2,1.); vec3 s=q.xyz*.5+.5; vec2 m=abs(s.xy-.5); if(max(m.x,m.y)<.485&&s.z<1.){ float r=0.; for(int i=0;i<4;i++){ float a=6.283*(j+float(i)*.25),k=1.1/2048.*(.5+float(i)*.4); r+=shadowTap(c,vec3(s.xy+vec2(cos(a),sin(a))*k,s.z-.00035*(c==2?2.2:1.))); } return r*.25; } } 
  return lightVis(p+n*3.,uSunD,900.,30.,j,16); }
float D_(float h,float a){ float d=h*h*(a*a-1.)+1.; return a*a/(PI*d*d); }
vec3 brdf(vec3 alb,vec3 n,vec3 v,vec3 l,float rough,float sp,float size){ float nl=max(dot(n,l),0.); vec3 h=normalize(v+l); float nh=max(dot(n,h),0.),nv=max(dot(n,v),.05),vh=max(dot(v,h),0.); float a=max(rough*rough,.0025)+size; a=min(a,1.); float F=sp+(1.-sp)*pow(sat(1.-vh),5.); float k=a*.5; float G=1./((nl*(1.-k)+k)*(nv*(1.-k)+k)*4.); float a0=max(rough*rough,.0025); float norm=(a0*a0)/(a*a); return nl*(alb*(1.-F)/PI+min(D_(nh,a)*F*G*(size>0.?norm*0.+1.:1.),80.)); }
float oldVis(int i,vec3 p,vec3 L,float dist){ // rooftops as they stood at the moment of the flash
  float t=3.,res=1.,tm=min(dist,L.y>1e-3?(360.-p.y)/L.y:dist); if(tm<4.) return 1.; float g=pow(tm/3.,1./14.); for(int k=0;k<14;k++){ vec3 q=p+L*t; vec2 u=q.xz/4096.+.5; float h=0.; if(all(lessThan(abs(u-.5),vec2(.499)))) h=texture(uHO,vec3(u,float(i))).r; res=min(res,.5+22.*(q.y-h)/t); if(res<0.) return 0.; t=t*g+1.; if(t>tm) break; } return smoothstep(0.,1.,res); }
void main(){ float d=texture(tD,uv).r; vec4 q=uIVP*vec4(vec3(uv,d)*2.-1.,1.); vec3 p=q.xyz/q.w; vec3 rd=normalize(p-uCam); float j=fract(ign(gl_FragCoord.xy)+uFr*.61803); vec3 col;
  if(d>=1.){ col=skyRad(rd); float mu=dot(rd,uSunD); col+=uSunC*smoothstep(.99994,.99997,mu)*(uNight>.5?6.:260.)*step(0.,rd.y); 
    if(uNight>.4&&rd.y>0.){ vec2 sp=vec2(atan(rd.z,rd.x)*180.,rd.y*220.); vec2 c=floor(sp); float h=hash1(c); vec2 f=fract(sp)-.5; col+=vec3(.5,.55,.65)*step(.985,h)*smoothstep(.12,.0,length(f))*sat(rd.y*4.)*(h-.985)*40.; }
    // high thin cloud
    if(rd.y>.02){ vec2 c=(uCam.xz+rd.xz/rd.y*7000.)*.00011+uT*.0004; float f=fbm(c*vec2(1.,2.3)+fbm(c*3.)*.6); float a=smoothstep(.5,.85,f)*.5*sat(rd.y*5.-.1); 
      for(int i=0;i<NE;i++) if(evB[i].w>.5&&evB[i].z>.5){ vec2 g=uCam.xz+rd.xz/rd.y*7000.-evA[i].xz; float R=(uT-evA[i].w)*340.-6000.; a*=1.-smoothstep(R*1.02,R*.96,length(g))*sat(evC[i].x/500.)*.85; }
      vec3 cl=uSunC*(.05+.25*pow(max(mu,0.),6.))+skyRad(vec3(0,1,0))*1.6; col=mix(col,cl,a); }
    col+=uFlC*.0000; o=vec4(col*(1.-uSmoke),1.); return; }
  vec4 a0=texture(t0,uv),a1=texture(t1,uv),a2=texture(t2,uv); vec3 alb=a0.rgb,n=normalize(a1.xyz),v=-rd; float rough=a1.w,sp=a2.w,burn=a0.a,dist=length(p-uCam); vec3 emi=a2.rgb; float ao=texture(tAO,uv).r;
  // ---- what earlier and present explosions have done to this surface
  bool glassy=sp>.15; float dustTop=0.; 
  for(int i=0;i<NE;i++){ if(evB[i].w<.5) continue; float te=uT-evA[i].w; if(te<0.) continue; vec3 L=evA[i].xyz+vec3(0.,evC[i].x*.35*step(evA[i].y,evC[i].x*.5),0.)-p; float ds=length(L); L/=ds; float gr=length(p.xz-evA[i].xz); vec4 T=evLut(i,gr); float fbz=evC[i].x;
    float cal=T.w*evC[i].y; if(cal>1.5&&burn>=0.){ float nl=sat(dot(n,L)*1.1+.08); cal*=nl; if(cal>1.5&&ds<4200.&&evB[i].z>.5) cal*=.04+.96*oldVis(i,p+n*.6,L,ds-fbz);
      float th=mix(70.,9.,sat(burn*1.4)); float ch=smoothstep(th*.55,th*2.6,cal*(.8+.4*vnoise(p.xz*.9+p.y))); alb=mix(alb,mix(vec3(.028,.025,.023),alb*.35,.25*(1.-burn)),ch*mix(.62,.96,sat(burn*1.5)));
      if(te<evC[i].x*.02+3.&&burn>.4) emi+=vec3(1.,.28,.05)*ch*smoothstep(25.,90.,cal)*3.*(.4+.6*vnoise(p.xz*2.+uT*3.))*exp(-te*.5); }
    if(evB[i].z<.5){ float sc=smoothstep(fbz*1.7,fbz*.5,gr*(.8+.45*fbm(p.xz*3./fbz)))*smoothstep(fbz*2.6,0.,p.y); alb=mix(alb,vec3(.03,.028,.026),sc*.85*sat(te*20./fbz)); sp=mix(sp,.03,sc); }
    float da=te-T.y; if(da>0.) dustTop=max(dustTop,smoothstep(12.,90.,T.x)*sat(da*.25)); }
  if(dustTop>0.){ float k=dustTop*(.35+.65*sat(n.y))*(.55+.6*fbm(p.xz*.35+p.y*.2)); alb=mix(alb,vec3(.3,.275,.245),sat(k)*(burn<0.?.25:.82)); rough=mix(rough,.95,k); sp=mix(sp,.03,sat(k*1.1)); }
  // ---- sunlight, skylight
  float nl=dot(n,uSunD); float sh=nl>0.?sunShadow(p,n,dist,j):0.; 
  if(uCS.w>0.){ vec3 c=vec3(uCS.x,0.,uCS.y); float k=(uCS.z-p.y)/max(uSunD.y,.05); vec2 h=p.xz+uSunD.xz*k-c.xz; sh*=1.-.9*smoothstep(uCS.w,uCS.w*.6,length(h)); }
  sh*=1.-uSmoke*.8; col=uSunC*sh*brdf(alb,n,v,uSunD,rough,sp,0.);
  vec3 up=skyRad(normalize(n+vec3(0,.35,0))), zen=skyRad(vec3(0,1,0)); vec3 amb=mix(zen,up,.6)*PI*.95; amb=mix(amb,vec3(dot(amb,vec3(.3,.5,.2)))*vec3(1.04,1.,.94),.62); float open=1.; { float h=hmap(p.xz+n.xz*7.); open=mix(1.,.45,sat((h-p.y)/22.)*step(n.y,.99)); float avg=(hmap(p.xz+vec2(26,9))+hmap(p.xz+vec2(-19,24))+hmap(p.xz+vec2(-11,-27))+hmap(p.xz+vec2(23,-20)))*.25; open*=1.-.62*sat((avg-p.y)/60.); }
  vec3 bounce=(uSunC*max(uSunD.y,0.)*.1+zen*.35)*vec3(.9,.86,.8)*(1.-.5*n.y); col+=alb*(amb*open*(.5+.5*n.y)+bounce*open)*ao/PI*(1.-uSmoke*.6)*1.15;
  // ---- reflections of the sky, the city and the fireball
  { vec3 r=reflect(rd,n); float nv=max(dot(n,v),0.); float F=sp+(max(1.-rough,sp)-sp)*pow(sat(1.-nv),5.); F*=mix(1.,.3,rough*rough); if(F>.012){ vec3 rr=normalize(vec3(r.x,max(r.y,.015),r.z)); vec3 R=mix(skyRad(rr),zen*.8,rough*rough)*mix(open,1.,.3); 
      if(rough<.35&&uHi>.5&&dist<2200.){ float t=2.+3.*j; float hit=0.; for(int i=0;i<20;i++){ vec3 g=p+r*t; float h=hmap(g.xz); if(g.y<h){ hit=1.; break; } if(g.y>340.||t>1100.) break; t+=max((g.y-h)*.3,2.+t*.09); } if(r.y<0.&&hit<.5) hit=.8; vec3 g=p+r*t; float hh=hash1(floor(g.xz/22.)); vec3 bc=(uSunC*max(-dot(normalize(vec3(r.x,0.,r.z)),uSunD),0.)*.16+zen*.8)*mix(vec3(.2,.2,.22),vec3(.42,.36,.3),hh)*mix(1.,.62,step(.45,fract(g.y/3.7))*step(.35,fract((g.x+g.z)/3.1))*.8); R=mix(R,bc,hit); }
      R*=1.-uSmoke; col+=R*F*mix(ao,1.,.5); } }
  // ---- the flash
  if(uFl.w>0.){ vec3 L=uFl.xyz-p; float ds=length(L); L/=ds; float dd=max(ds,uFlR*1.02); float E=1./(dd*dd); float size=clamp(uFlR/dd,0.,.95); float wrap=size*.6; float ndl=sat((dot(n,L)+wrap)/(1.+wrap));
    if(ndl>0.){ float vis=lightVis(p+n*.5,L,ds-uFlR,clamp(.5/max(size,.01),1.2,60.),j,24); vec3 C=uFlC*E*vis; col+=C*alb/PI*ndl*mix(ao,1.,.4); vec3 H=normalize(v+L); float a=max(rough*rough,.003)+size*.35; float nh=max(dot(n,H),0.); float F=sp+(1.-sp)*pow(sat(1.-dot(v,H)),5.); col+=C*min(D_(nh,min(a,1.))*F*.25,30.)*step(0.,dot(n,L)+.1); } 
    // light coming back off the rest of the lit city
    col+=uFlC*alb*.035/(ds*ds+uFlR*uFlR)*ao*open; }
  for(int i=0;i<uNP;i++){ vec3 L=uPL[i].xyz-p; float d2=dot(L,L); if(d2<uPL[i].w*uPL[i].w*140.){ L/=sqrt(d2); col+=uPC[i]*alb/PI*sat(dot(n,L)*.8+.2)/(d2+uPL[i].w*uPL[i].w)*mix(ao,1.,.3); } }
  if(uNight>0.&&p.y<9.){ vec2 b=vec2(108.,82.); float x=abs(mod(p.x+54.,b.x)-54.); vec2 w=vec2(x-12.9,mod(p.z-24.+17.,41.)-17.); if(length(p.xz)<1900.) { float z=min(length(vec3(w.x,p.y-7.5,w.y)),length(vec3(w.x,p.y-7.5,w.y-34.))); col+=uNight*vec3(1.,.72,.42)*alb*3.4/(z*z*.12+2.5)*sat(n.y*.8+.2)*(1.-dustTop); } }
  col+=emi; o=vec4(haze(col,uCam,rd,dist),1.); if(any(isnan(o))||any(isinf(o))) o=vec4(vec3(.02),1.); }`;
