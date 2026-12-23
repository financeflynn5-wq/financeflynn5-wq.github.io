// Clothes: draped garments that follow the body, layer over each other and hide the skin underneath, plus the cloth and shoe materials.
import * as THREE from '../lib/three.module.js';
import { VERT_COMMON, FRAG_OUT, LIGHTING, NOISE } from './glsl.js';
import { loadPack, loadTex } from './assets.js';
import { normalsOf } from './character.js';
import { skinnedShadow } from './pipeline.js';

// s: size of one texture tile in cm, b: weave relief, l: weave colour contrast, r: roughness, sh: fuzz, sp: reflectance, w: loose wrinkles
export const FABRICS = {
  jersey: { label: 'Cotton', tex: 'jersey', s: 7, b: 1.1, l: .16, r: .82, sh: .30, sp: .5, w: .55 },
  melange: { label: 'Heather', tex: 'melange', s: 9, b: 1.3, l: .75, r: .86, sh: .40, sp: .45, w: .5 },
  fleece: { label: 'Fleece', tex: 'fleece', s: 9, b: 1.7, l: .30, r: .92, sh: .85, sp: .3, w: .6 },
  knit: { label: 'Chunky knit', tex: 'knit', s: 6.2, b: 2.3, l: .50, r: .90, sh: .75, sp: .35, w: .3 },
  linen: { label: 'Linen', tex: 'linen', s: 11, b: 1.7, l: .42, r: .80, sh: .25, sp: .5, w: 1.25 },
  wool: { label: 'Wool', tex: 'fleece', s: 6, b: 1.2, l: .45, r: .95, sh: 1.1, sp: .25, w: .25 },
  denim: { label: 'Denim', tex: 'denim', s: 3.75, b: 1.3, l: 1.0, r: .80, sh: .22, sp: .5, w: .75, denim: 1 },
  stretch: { label: 'Stretch', tex: 'jersey', s: 4.5, b: .45, l: .05, r: .66, sh: .40, sp: .65, w: .12 },
  leather: { label: 'Leather', tex: 'leather', s: 11, b: 1.0, l: .16, r: .43, sh: 0, sp: 1.15, w: .9 },
  satin: { label: 'Satin', tex: 'linen', s: 3.4, b: .22, l: .05, r: .47, sh: .2, sp: 1.0, w: .55 },
};
export const PATTERNS = ['Plain', 'Stripes', 'Check', 'Two tone', 'Pinstripe', 'Camo', 'Tie-dye'];
// slot, file, default fabric, fabrics offered
export const WEAR = {
  top: {
    tee: { label: 'T-shirt', fab: 'jersey' }, long: { label: 'Long sleeve', fab: 'jersey' }, tank: { label: 'Tank top', fab: 'jersey' }, crop: { label: 'Sports top', fab: 'stretch', tight: 1 }, turtle: { label: 'Roll neck', fab: 'melange' }, sweater: { label: 'Knit sweater', fab: 'knit' }, hoodie: { label: 'Hoodie', fab: 'fleece' }, dress: { label: 'Dress', fab: 'linen' },
  },
  outer: { jacket: { label: 'Bomber jacket', fab: 'satin' }, coat: { label: 'Long coat', fab: 'wool' } },
  bottom: { jeans: { label: 'Jeans', fab: 'denim' }, joggers: { label: 'Joggers', fab: 'melange' }, leggings: { label: 'Leggings', fab: 'stretch' }, shorts: { label: 'Shorts', fab: 'linen' }, skirt: { label: 'Skirt', fab: 'linen' }, briefs: { label: 'Underwear', fab: 'stretch' } },
  shoes: { sneaker: { label: 'Trainers' }, derby: { label: 'Leather shoes' }, boots: { label: 'Boots' } },
};
export const UNDER_OUTER = ['tee', 'long', 'tank', 'crop', 'turtle'];
const KIND = { tee: 1, long: 1, tank: 1, crop: 1, turtle: 2, sweater: 3, hoodie: 4, dress: 5, jacket: 6, coat: 7, jeans: 8, joggers: 9, leggings: 10, shorts: 11, skirt: 12, briefs: 10 };

const wearVert = VERT_COMMON + /* glsl */`
in vec3 position, normal, pat; in vec2 uv; in vec4 ji, jw, gd, aux;   // gd: cm to neck, cuff, hem, front edge. aux: ao, seam distance, part, height above the sole
uniform mat4 viewMatrix, projectionMatrix; uniform float under;   // layers underneath sit a little further back in the depth test, so they never speckle through the one on top
out vec3 vW, vN, vP, vPN; out vec2 vUv; out vec4 vG, vA;
void main(){ mat4 m=skinM(ji,jw); vec4 w=m*vec4(position,1.); vW=w.xyz; vN=mat3(m)*normal; vP=pat; vPN=normal; vUv=uv; vG=gd*12.75; vA=aux; vec4 v=viewMatrix*w; gl_Position=projectionMatrix*v; v.z-=under>1.5?under*smoothstep(3.2,6.,w.y):under; vec4 q=projectionMatrix*v; gl_Position.z=q.z/q.w*gl_Position.w; }`;

const SHADE = /* glsl */`
vec3 bumpH(vec3 p, vec3 N, float h){ vec3 dx=dFdx(p),dy=dFdy(p); vec3 r1=cross(dy,N),r2=cross(N,dx); float det=dot(dx,r1); vec3 g=sign(det)*(dFdx(h)*r1+dFdy(h)*r2),q=abs(det)*N-g; float l=dot(q,q); return l>1e-24?q/sqrt(l):N; }
float sheenD(float a,float nh){ float s=sqrt(max(0.,1.-nh*nh)); return (2.+1./a)*pow(s,1./a)/(2.*PI); }
// cloth / leather / rubber
vec3 shadeWear(vec3 P, vec3 N, vec3 Ng, vec3 alb, float rough, float f0, float metal, float sheen, vec3 sheenC, float ao){
  vec3 V=normalize(camPos-P); float nv=max(dot(N,V),.02); float a=max(rough*rough,.02); vec3 F0=mix(vec3(.04*f0),alb,metal), D=alb*(1.-metal), o=vec3(0.);
  for(int k=0;k<NL;k++){ if(lOn[k]<.5) continue; vec3 L=lDir[k]; float nl=dot(N,L), ng=dot(Ng,L); if(nl<=0.||ng<-.25) continue; float s=shadowK(k,P,Ng,.13,1.5,.30); if(s<=0.) continue; vec3 H=normalize(L+V); float nh=max(dot(N,H),0.),lh=max(dot(L,H),0.); vec3 E=lCol[k]*s*nl*smoothstep(-.12,.12,ng);
    float g=clamp(a+lPar[k].x*.4,0.,1.); vec3 F=F0+(1.-F0)*pow5(1.-lh)*min(1.,f0); o+=E*(D*(1.-F.g)+D_GGX(g,nh)*V_GGX(a,nv,nl)*F*PI*.32);
    if(sheen>0.) o+=E*sheenC*sheen*sheenD(.42,nh)/(4.*(nl+nv-nl*nv))*1.1; }
  float A=ao*mix(1.,hairOcc(P+Ng*.4),.9); vec3 aoC=mix(vec3(A),aoColor(A,D),.6); vec3 amb=irrad(N)*aoC; o+=amb*D; vec3 R=reflect(-V,N); vec2 ab=dfg(rough,nv); float so=specOcc(A,nv,rough); o+=envL(R,rough)*(F0*ab.x+ab.y*min(1.,f0))*so; o+=irrad(N)*sheenC*sheen*pow(1.-nv,3.)*.35*A; return o; }
`;

const clothFrag = FRAG_OUT + LIGHTING + NOISE + SHADE + /* glsl */`
in vec3 vW, vN, vP, vPN; in vec2 vUv; in vec4 vG, vA;
uniform sampler2D tFab; uniform vec4 fabA, fabB; uniform vec3 c1, c2, cThread; uniform int kind, pattern; uniform float patS, isDenim, worn, stripeY; uniform vec2 rib;  // fabA: tile, relief, contrast, roughness. fabB: fuzz, reflectance, wrinkles, shine
float dash(float a,float per){ float f=abs(fract(a*per)-.5); float w=fwidth(a*per); return mix(smoothstep(.40+w,.40-w,f),.8,smoothstep(.5,1.4,w)); }
float ln(float d,float w){ float f=fwidth(d); return smoothstep(w+f,max(w-f,0.),abs(d))*min(1.,w*2./max(f,1e-4)); }
// coordinate that runs along the lines of equal s
float along(float s){ vec2 ux=dFdx(vUv),uy=dFdy(vUv); float sx=dFdx(s),sy=dFdy(s); float det=ux.x*uy.y-ux.y*uy.x; vec2 g=vec2(sx*uy.y-sy*ux.y,-sx*uy.x+sy*ux.x)*sign(det); return abs(g.x)>abs(g.y)?vUv.y:vUv.x; }
float sdPoly(vec2 p, vec2 a, vec2 b){ vec2 d=b-a; return dot(p-a,vec2(d.y,-d.x))/length(d); }   // right-hand side positive for ccw
vec3 lin3(float a,float b,float c){return vec3(a,b,c);}
void main(){
  vec3 Ng=normalize(vN); float bk=gl_FrontFacing?1.:-1.; Ng*=bk; int part=int(vA.z*255.+.5); float seam=vA.y*2.55; bool inner=part==1||bk<0.; bool front=vPN.z>0.;
  vec3 P=vP; float ax=abs(P.x); vec2 uv=vUv; float dNeck=vG.x, dCuff=vG.y, dHem=vG.z, dFront=vG.w; float px=fwidth(uv.x)+fwidth(uv.y);
  // ---------------- weave
  vec3 t=texture(tFab,uv/fabA.x).rgb, t2=texture(tFab,uv.yx/fabA.x*.37+.31).rgb; float wv=(t.b-.5)*2., wv2=(t2.b-.5)*2.; vec2 dh=vec2(-(t.x-.502),(t.y-.502))*2.*fabA.y;
  float h=0., crev=0., thread=0., ribK=0., metal=0.; vec3 base=c1; float rough=fabA.w;
  // ---------------- pattern
  float fw=fwidth(uv.y)+fwidth(uv.x);
  if(part!=2){
    if(pattern==1){ float f=abs(fract(uv.y/patS)-.5)*patS; base=mix(c1,c2,smoothstep(patS*.17+fw*.5,patS*.17-fw*.5,f)); }
    else if(pattern==2){ vec2 q=abs(fract(uv/patS)-.5)*patS, q2=abs(fract(uv/patS+.5)-.5)*patS; vec2 b=smoothstep(patS*.24+fw*.5,patS*.24-fw*.5,q), l=smoothstep(patS*.03+fw*.5,patS*.03-fw*.5,q2); base=mix(c1,c2,b.x*.5+b.y*.5); base=mix(base,mix(c2,vec3(.75),.55),max(l.x,l.y)*.65); }
    else if(pattern==3){ float y=P.y-(kind>=8?72.:122.); base=mix(c1,c2,smoothstep(-.1-fw,.1+fw,y)); crev+=ln(y,.05)*.5; }
    else if(pattern==4){ float f=abs(fract(uv.x/(patS*.5))-.5)*patS*.5; base=mix(c1,c2,smoothstep(.07+fw*.4,.0,f)*min(1.,.14/max(fw,.01))); }
    else if(pattern==5){ vec3 q=vec3(uv/(patS*1.4),1.7); float a=fbm(q+1.3*fbm(q*1.7)),b=fbm(q*1.4+7.); vec3 d=c1*.28; base=mix(c1,c2,smoothstep(.49-.01,.49+.01,a)); base=mix(base,d,smoothstep(.56-.01,.56+.01,b)); base=mix(base,mix(c1,c2,.5)*.55,smoothstep(.55,.57,fbm(q*1.9+19.))); }
    else if(pattern==6){ float r=length(P.xy-vec2(2.,118.)), an=atan(P.y-118.,P.x-2.); float s=sin(an*3.+r*.33+2.2*fbm(vec3(uv*.09,2.)))+.9*(fbm(vec3(uv*.35,5.))-.47)*2.; base=mix(c1,c2,smoothstep(-.35,.5,s)); base=mix(base,vec3(.80,.79,.76),smoothstep(.18,.0,abs(s))*.65); }
  }
  // ---------------- loose micro wrinkles
  h+=(vn(vec3(uv*vec2(.42,.30),3.1))+.5*vn(vec3(uv*vec2(.9,.7)+3.,8.1))+.22*vn(vec3(uv*2.1,1.1)))*.10*fabB.z;
  // ---------------- construction seams
  if(!inner&&part!=2&&part!=3){ float w=isDenim>.5?1.:.6; h-=.055*exp(-seam*seam/.012); crev+=.75*exp(-seam*seam/.006); h+=.035*w*smoothstep(.75,.55,seam); if(isDenim>.5&&seam<1.4){ float al=along(seam); thread=max(thread,max(ln(seam-.18,.045),ln(seam-.62,.045))*dash(al,2.6)); } }
  float ang=0.; 
  // ---------------- ribbed knit bands
  if(part!=2&&part!=3){
    vec3 qa=vec3(ax,P.yz)-vec3(17.6,139.,-2.); float rN=0.; 
    if(rib.x>0.&&dNeck<rib.x+.3){ ang=atan(P.x,P.z-.6); rN=sin(ang*66.); ribK=smoothstep(rib.x+.03,rib.x-.03,dNeck); h-=.06*exp(-pow((dNeck-rib.x)/.1,2.)); crev+=.55*exp(-pow((dNeck-rib.x)/.07,2.)); }
    if(rib.y>0.){ float d=dCuff; if(kind==9){ ang=atan(ax-17.2,P.z+4.); } else if(kind!=8){ vec3 a=normalize(vec3(.66,-.74,.06)); vec3 q=vec3(ax,P.yz)-vec3(50.,103.,2.); vec3 e1=normalize(cross(a,vec3(0,0,1))),e2=cross(a,e1); ang=atan(dot(q,e1),dot(q,e2)); }
      float r2=dHem<dCuff?rib.y*1.0:rib.y; if(dHem<dCuff){ d=dHem; ang=atan(P.x,P.z)*3.2; } float k=smoothstep(r2+.05,r2-.05,d); if(k>0.){ rN=sin(floor(ang*0.)+ang*(dHem<dCuff?44.:34.)); ribK=max(ribK,k); } h-=.07*exp(-pow((d-r2)/.13,2.)); crev+=.5*exp(-pow((d-r2)/.08,2.)); }
    if(ribK>0.){ float fr=fwidth(rN); h+=ribK*rN*.055*smoothstep(1.4,.5,fr); crev+=ribK*.35*smoothstep(.1,-1.,rN)*smoothstep(1.4,.5,fr); }
  }
  // ---------------- hems and top stitching
  float dOpen=min(min(dCuff,dHem),dFront); 
  if(ribK<.5&&part!=2&&part!=3&&!inner){
    if(kind==1||kind==5||kind==12||kind==11){ float d=min(dCuff,dHem); float wB=kind==5||kind==12?2.6:2.1; if(d<4.){ float al=along(d); thread=max(thread,max(ln(d-wB,.03),kind==1?ln(d-wB+.45,.03):0.)*dash(al,3.4)*.8); h-=.03*exp(-pow((d-wB)/.10,2.)); h+=.02*smoothstep(wB+.1,wB-.1,d); } if(kind==5&&dNeck<1.6){ h-=.03*exp(-pow((dNeck-.8)/.08,2.)); thread=max(thread,ln(dNeck-.8,.03)*dash(along(dNeck),3.4)*.6); } }
    if(kind==8){ if(dCuff<3.){ float al=along(dCuff); thread=max(thread,ln(dCuff-1.35,.05)*dash(al,2.6)); h+=.045*smoothstep(1.55,1.45,dCuff); crev+=.3*exp(-pow((dCuff-1.5)/.06,2.)); }
      // waistband, loops, button
      float wb=3.9; h+=.06*smoothstep(wb+.05,wb-.05,dHem); crev+=.7*exp(-pow((dHem-wb-.05)/.07,2.)); if(dHem<5.){ float al=along(dHem); thread=max(thread,max(ln(dHem-.35,.05),ln(dHem-wb+.3,.05))*dash(al,2.6)); }
      float lx=front?abs(ax-7.6):min(ax,abs(ax-11.5)); if(dHem<4.6){ float m=smoothstep(.62,.55,lx)*smoothstep(4.5,4.4,dHem); h+=.10*m; crev+=.6*ln(lx-.62,.06)*step(dHem,4.5); thread=max(thread,ln(lx-.36,.04)*dash(P.y,2.6)*step(dHem,4.3)); }
      if(front){ float r=length((P.xy-vec2(.25,98.1))); if(r<1.){ metal=smoothstep(.86,.80,r); h+=metal*(.16*sqrt(max(0.,1.-r*r*1.1))-.06*smoothstep(.55,.45,r)); crev+=ln(r-.86,.05)*.7; } 
        // fly
        float d=P.y>86.?P.x-3.5:(length((P.xy-vec2(0.,86.))/vec2(3.5,4.4))-1.)*3.5; if(P.x>-.2&&P.y>80.&&dHem>wb){ thread=max(thread,max(ln(d,.05),ln(d+.45,.05))*dash(P.y>86.?P.y:P.x,2.6)); h+=.04*smoothstep(.1,-.1,d); } 
        // hand pockets
        float e=(length((vec2(ax,P.y)-vec2(16.4,97.4))/vec2(8.6,8.0))-1.)*8.2; if(dHem>wb){ h+=.07*smoothstep(-.06,.06,e)*smoothstep(3.,.0,e); crev+=.85*exp(-pow((e+.05)/.08,2.)); float a2=atan(P.y-97.4,ax-16.4)*8.; thread=max(thread,max(ln(e-.35,.05),ln(e-.85,.05))*dash(a2,2.6)); float rv=min(length(vec2(ax,P.y)-vec2(8.2,95.9)),length(vec2(ax,P.y)-vec2(14.3,89.8))); float m=smoothstep(.40,.34,rv); metal=max(metal,m); h+=m*.07; } }
      else { vec2 q=vec2(ax-8.4,P.y-86.6); float d=max(max(abs(q.x)-6.3,q.y-6.4),-(q.y+6.9)+abs(q.x)*.30); h+=.075*smoothstep(.05,-.05,d); crev+=.6*exp(-pow((d-.05)/.07,2.)); float al=abs(q.x)>5.4&&q.y<6.?q.y:q.x; thread=max(thread,max(ln(d+.30,.05),q.y<5.?ln(d+.85,.05):0.)*dash(al,2.6)); float ar=q.y-.2-1.7*cos(q.x*.52)*sign(1.); thread=max(thread,max(ln(ar,.05),ln(ar+.6,.05))*dash(q.x,2.6)*step(d,-.9)); // yoke
        float yk=P.y-(92.6+.18*ax)-3.2; h+=.03*smoothstep(-.05,.05,yk); crev+=.6*exp(-pow(yk/.07,2.)); thread=max(thread,max(ln(yk-.35,.05),ln(yk-.85,.05))*dash(P.x,2.6)); } }
    if(kind==9||kind==11){ if(front){ float e=dot(vec2(ax,P.y)-vec2(12.6,92.),normalize(vec2(.90,.42))); float in1=step(84.,P.y)*step(P.y,96.8); h-=.07*exp(-pow(e/.12,2.))*in1; crev+=.8*exp(-pow(e/.08,2.))*in1; thread=max(thread,ln(e+.5,.035)*dash(P.y,3.)*in1*.7); }
      float d=dHem; h+=.05*smoothstep(4.1,3.9,d); crev+=.5*exp(-pow((d-4.)/.09,2.)); if(d<4.){ float gz=vn(vec3(atan(P.x,P.z)*26.,d*.5,2.))+.5*sin(atan(P.x,P.z)*70.); h+=.05*gz*smoothstep(0.,.5,d)*smoothstep(4.,3.4,d); } }
    if(kind==4&&front){ vec2 q=vec2(ax,P.y); float side_=sdPoly(q,vec2(12.6,95.5),vec2(8.0,106.)); float d=max(max(q.x-12.6,-(q.y-92.2)),max(q.y-106.,q.y>95.5?side_:-9.)); h+=.12*smoothstep(.06,-.06,d); crev+=.75*exp(-pow((d-.06)/.10,2.)); float al=q.y>105.||q.y<93.4?q.x:q.y; thread=max(thread,max(ln(d+.4,.035),ln(d+.85,.035))*dash(al,3.)*.8); }
    if(kind==6){ if(front){ float e=dot(vec2(ax,P.y)-vec2(12.2,103.),normalize(vec2(.93,-.36))); float in1=smoothstep(8.2,8.1,abs(P.y-103.)); h+=.09*smoothstep(.75,.65,abs(e))*in1; crev+=.8*ln(e,.05)*in1+.4*ln(abs(e)-.72,.05)*in1; } }
    if(kind==7){ if(dFront<3.){ thread=max(thread,ln(dFront-.7,.035)*dash(along(dFront),2.4)*.7); } if(front){ for(int i=0;i<4;i++){ float y=120.-float(i)*11.5; float r=length(vec2(dFront-2.6,(P.y-y))); if(r<1.6&&P.x>0.){ float m=smoothstep(1.28,1.22,r); h+=m*(.22-.08*smoothstep(.95,.75,r))-.1*smoothstep(.16,.12,min(length(vec2(dFront-2.6-.28,P.y-y-.0)),length(vec2(dFront-2.6+.28,P.y-y)))); base=mix(base,vec3(.022,.016,.012),m); rough=mix(rough,.32,m); crev+=ln(r-1.3,.06)*.8; } } vec2 q=vec2(ax-14.2,P.y-93.); float d=max(abs(q.x)-5.4,abs(q.y)-2.6); h+=.12*smoothstep(.06,-.06,d); crev+=.7*exp(-pow((d-.06)/.1,2.)); } }
  }
  if(kind==6&&dFront<1.0&&!inner){ // zip
    float tz=smoothstep(.95,.85,dFront); base=mix(base,vec3(.015),tz); float al=vUv.y; float tt=smoothstep(.34,.28,abs(dFront-.32)); float f=fwidth(al*3.6); float te=mix(smoothstep(.30,.24,abs(fract(al*3.6)-.5)),.55,smoothstep(.4,1.2,f)); metal=max(metal,tt*te); h+=tt*te*.12; crev+=tt*(1.-te)*.6; crev+=ln(dFront-.92,.05)*.6; }
  // ---------------- colour
  float lumV=dot(base,vec3(.3,.6,.1)); vec3 alb;
  if(isDenim>.5){ float weft=smoothstep(.1,.9,wv*.5+.5); float legF=front?1.:.75; float cx=smoothstep(9.,2.,abs(ax-(P.y>78.?9.:mix(17.5,10.5,(P.y-10.)/68.)))); float fd=worn*(cx*legF*smoothstep(30.,55.,P.y)*smoothstep(96.,82.,P.y)*.75+.45*cx*exp(-pow((P.y-48.)/8.,2.))*legF+.12*(fbm(vec3(uv*.35,2.))-.4)); fd+=worn*.45*exp(-pow((seam-.85)/.25,2.))*(.4+vn(vec3(uv*1.6,4.)))*.7+worn*.35*smoothstep(.35,.0,dOpen);
    fd=clamp(fd+.10*wv2,0.,1.); vec3 light=mix(vec3(.60,.63,.66),base*3.,.25); alb=mix(base*(1.+.35*wv2*.5),light,clamp(fd*.62+weft*.16,0.,1.)); if(inner) alb=mix(alb,vec3(.55,.58,.62),.45); }
  else { alb=base*exp((wv*.75+wv2*.25)*fabA.z*mix(1.,.6,lumV)*1.2); if(fabA.z>.6){ float fl=smoothstep(.15,.75,wv2*.6+wv*.6); alb=mix(alb,mix(base,vec3(.62),.42),fl*.45); } }
  if(rib.x>0.&&pattern==1) alb=mix(alb,c1*exp(wv*fabA.z*.8),ribK);
  if(kind==6) alb=mix(alb,c2*exp(wv*.12),ribK*.999); 
  if(part==2){ alb=c2*(.9+.1*sin(uv.y*14.)); h+=.03*sin(uv.y*16.+uv.x*5.)*smoothstep(.3,.05,px); float tip=smoothstep(.97,.985,vA.y); alb=mix(alb,vec3(.35),tip*0.); }
  alb*=1.-.55*clamp(crev,0.,1.); 
  if(inner&&isDenim<.5) alb*=.82;
  alb=mix(alb,cThread,clamp(thread,0.,1.)*.92); h+=thread*.028; rough=mix(rough,.62,clamp(thread,0.,1.)*.7);
  alb=mix(alb,isDenim>.5?vec3(.50,.30,.17):vec3(.52,.51,.50),metal); rough=mix(rough,.36,metal);
  // ---------------- normal
  vec3 N=bumpH(vW,Ng,h); vec2 dd=dh*(1.-metal)*(part==2?.0:1.)*mix(1.,.35,ribK); N=normalize(mix(N,bumpUV(vW,N,uv,dd*bk),1.)); if(!(dot(N,N)>.5)) N=Ng;
  { vec3 dx=dFdx(N),dy=dFdy(N); float k=min(.2,.25*(dot(dx,dx)+dot(dy,dy))); float a=rough*rough; rough=sqrt(sqrt(clamp(a*a+k,0.,1.))); }
  float ao=clamp(vA.x,0.,1.)*(1.-.5*clamp(crev,0.,1.))*(.86+.14*smoothstep(-.6,.6,wv)); if(bk<0.) ao*=.5;
  vec3 col=shadeWear(vW,N,Ng,alb,rough,fabB.y,metal,fabB.x*(1.-metal),mix(vec3(lumV*.6+.10),alb*1.3+.04,.65),ao);
  if(!(col.x+col.y+col.z<1e4)) col=vec3(0.); oIrr=vec4(0.,0.,0.,1.); oCol=vec4(min(col,vec3(30.)),1.); oAlb=vec4(0.);
}`;

const shoeFrag = FRAG_OUT + LIGHTING + NOISE + SHADE + /* glsl */`
in vec3 vW, vN, vP, vPN; in vec2 vUv; in vec4 vG, vA;
uniform sampler2D tFab, tMask, tNor; uniform vec3 c1, c2, c3; uniform float isTex, shine;
void main(){
  vec3 Ng=normalize(vN); float bk=gl_FrontFacing?1.:-1.; Ng*=bk; vec3 N=Ng, alb; float rough, f0=1., sheen=0., ao=clamp(vA.x,0.,1.), h=0.; float hs=vG.x;
  if(isTex>.5){ vec3 m=texture(tMask,vUv).rgb, n=texture(tNor,vUv).rgb; float sole=m.b, acc=m.g, kn=m.r, dark=clamp(1.-sole-acc-kn,0.,1.); alb=c1*(kn+dark*.55)+c2*acc+c3*sole; float det=(n.b-.5)*2.; alb*=exp(det*.5*(1.-sole*.7)); rough=mix(.86,.52,max(sole,acc)); sheen=.35*(kn+dark); f0=mix(.5,1.,max(sole,acc)); N=bumpUV(vW,Ng,vUv,vec2(-(n.r-.5),(n.g-.5))*2.*.02*30.); if(!(dot(N,N)>.5)) N=Ng; float gr=fbm(vP*vec3(2.,2.,2.)); alb*=1.-.10*sole*smoothstep(.4,.7,gr); }
  else { int part=int(vA.z*255.+.5); vec3 t=texture(tFab,vUv/9.).rgb; float sole=smoothstep(.03,-.03,hs); if(part==2){ alb=c1*.35; rough=.6; h=.02*sin(vP.x*22.); } else {
      alb=c1*exp((t.b-.5)*.35); float wear=smoothstep(.45,.75,fbm(vP*.7)); alb*=1.-.22*wear; alb=mix(alb,alb*.45,smoothstep(1.2,.0,hs)*.5); rough=mix(.34,.52,wear)-shine*.12; h=-.05*exp(-pow((hs-.05)/.08,2.)); 
      N=bumpUV(vW,Ng,vUv,vec2(-(t.x-.5),(t.y-.5))*2.*.55*(1.-sole)); 
      vec3 sc=mix(c3,vec3(.02),smoothstep(.05,-1.2,hs)*0.); float st=smoothstep(.06,.03,abs(hs+.16))*step(.3,fract((vP.z+vP.x*.6)*2.2)); alb=mix(alb,sc,sole); alb=mix(alb,vec3(.5,.42,.30),st*sole*.8); rough=mix(rough,.6,sole); h+=.03*sole; if(part==3) alb=vec3(.10,.075,.05); } N=bumpH(vW,N,h); if(!(dot(N,N)>.5)) N=Ng; }
  { vec3 dx=dFdx(N),dy=dFdy(N); float k=min(.2,.25*(dot(dx,dx)+dot(dy,dy))); float a=rough*rough; rough=sqrt(sqrt(clamp(a*a+k,0.,1.))); } if(bk<0.){ alb*=.35; ao*=.35; }
  vec3 col=shadeWear(vW,N,Ng,alb,rough,f0,0.,sheen,alb+.03,ao); if(!(col.x+col.y+col.z<1e4)) col=vec3(0.); oIrr=vec4(0.,0.,0.,1.); oCol=vec4(min(col,vec3(30.)),1.); oAlb=vec4(0.);
}`;

const ORDER = ['shoes', 'bottom', 'top', 'outer'];
export class Wardrobe {
  constructor(E, base = '') {
    this.E = E; this.base = base; this.on = {}; this.cache = {}; this.tex = {}; this.ref = null; this.styles = {}; this.sh = skinnedShadow(E.U);
    const g = E.ch.bodyGeo; this.bodyAO0 = E.ch.B.ao; this.bodyIdx = new Uint16Array(E.ch.B.faces.length); this.tok = 0;
    const B = E.ch.B, nb = B.base.length / 3, isArm = B.meta.joints.map(n => /uparm|lowarm|wrist|index|middle|ring|pinky|thumb/.test(n) ? 1 : 0); this.arm = new Float32Array(nb); for (let i = 0; i < nb; i++) for (let k = 0; k < 4; k++) this.arm[i] += isArm[B.ji[i * 4 + k]] * B.jw[i * 4 + k] / 255;
    this.headAO = new Float32Array(E.ch.H.rv.length); for (let i = 0; i < this.headAO.length; i++) this.headAO[i] = E.ch.headGeo.attributes.aux.getX(i); void g;
  }
  async fabTex(n) { return this.tex[n] || (this.tex[n] = loadTex(`${this.base}tex/${n}.jpg`, { repeat: true, aniso: 8 })); }
  async load(name) {
    if (this.cache[name]) return this.cache[name];
    return this.cache[name] = (async () => {
      if (!this.ref) this.ref = loadPack(`${this.base}data/wear/ref.png`).then(p => { const b = this.E.ch.B.base, r = p.ref; for (let i = 0; i < r.length; i++) r[i] += b[i]; this.refA = r; return r; });
      const [G] = await Promise.all([loadPack(`${this.base}data/wear/${name}.png`), this.ref]); return WEAR.shoes[name] ? this.buildShoe(name, G) : await this.build(name, G);
    })();
  }
  async build(name, G) {
    const E = this.E, nS = G.P.length / 3, nR = G.rv.length, g = new THREE.BufferGeometry(), it = { name, G, nS, nR, geo: g, meta: G.meta };
    it.P = G.P; it.X = new Float32Array(nS * 3); it.N = new Float32Array(nS * 3); it.D = new Float32Array(nS * 3); it.D2 = new Float32Array(nS * 3); it.push = new Float32Array(nS); it.push2 = new Float32Array(nS);
    it.sidx = new Uint32Array(G.idx.length); for (let i = 0; i < G.idx.length; i++) it.sidx[i] = G.rv[G.idx[i]];
    // neighbours
    const deg = new Uint32Array(nS + 1), pairs = new Set(), A = [], B = []; for (let i = 0; i < it.sidx.length; i += 3) for (let k = 0; k < 3; k++) { const a = it.sidx[i + k], b = it.sidx[i + (k + 1) % 3]; if (a === b) continue; const key = Math.min(a, b) * 65536 + Math.max(a, b); if (!pairs.has(key)) { pairs.add(key); A.push(a); B.push(b); deg[a + 1]++; deg[b + 1]++; } }
    for (let i = 0; i < nS; i++) deg[i + 1] += deg[i]; const nb = new Uint32Array(deg[nS]), p = deg.slice(); for (let i = 0; i < A.length; i++) { nb[p[A[i]]++] = B[i]; nb[p[B[i]]++] = A[i]; } it.np = deg; it.nb = nb;
    // rest distance to the skin
    const ref = await this.ref, rn = this.refN || (this.refN = normalsOf(ref, E.ch.B.allf, new Float32Array(ref.length))); it.d0 = new Float32Array(nS); it.bw = new Float32Array(nS * 3);
    for (let i = 0; i < nS; i++) { const w0 = G.bw[i * 2] / 255, w1 = G.bw[i * 2 + 1] / 255; it.bw[i * 3] = w0; it.bw[i * 3 + 1] = w1; it.bw[i * 3 + 2] = Math.max(0, 1 - w0 - w1); const q = this.at(ref, rn, G.bi, it.bw, i); it.d0[i] = (G.P[i * 3] - q[0]) * q[3] + (G.P[i * 3 + 1] - q[1]) * q[4] + (G.P[i * 3 + 2] - q[2]) * q[5]; }
    const dyn = (n) => { const b = new THREE.BufferAttribute(new Float32Array(nR * n), n); b.setUsage(THREE.DynamicDrawUsage); return b; }; g.setAttribute('position', dyn(3)); g.setAttribute('normal', dyn(3));
    const pat = new Float32Array(nR * 3), ji = new Uint8Array(nR * 4), jw = new Uint8Array(nR * 4), gd = new Uint8Array(nR * 4), aux = new Uint8Array(nR * 4); for (let i = 0; i < nR; i++) { const s = G.rv[i]; for (let k = 0; k < 3; k++) pat[i * 3 + k] = G.P[s * 3 + k]; for (let k = 0; k < 4; k++) { ji[i * 4 + k] = G.ji[s * 4 + k]; jw[i * 4 + k] = G.jw[s * 4 + k]; gd[i * 4 + k] = G.gd[s * 4 + k]; } aux[i * 4] = G.ao[s]; aux[i * 4 + 1] = G.seam[i]; aux[i * 4 + 2] = G.part[s]; }
    g.setAttribute('pat', new THREE.BufferAttribute(pat, 3)); g.setAttribute('uv', new THREE.BufferAttribute(G.uv, 2)); g.setAttribute('ji', new THREE.BufferAttribute(ji, 4)); g.setAttribute('jw', new THREE.BufferAttribute(jw, 4, true)); g.setAttribute('gd', new THREE.BufferAttribute(gd, 4, true)); g.setAttribute('aux', new THREE.BufferAttribute(aux, 4, true));
    it.idx = new Uint16Array(G.idx); g.setIndex(new THREE.BufferAttribute(it.idx, 1)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 90, 0), 400);
    const V = (x, y, z, w) => ({ value: w !== undefined ? new THREE.Vector4(x, y, z, w) : z !== undefined ? new THREE.Vector3(x, y, z) : new THREE.Vector2(x, y) }), K = KIND[name];
    it.u = { ...E.U, under: { value: 0 }, tFab: { value: null }, fabA: V(7, 1, .2, .8), fabB: V(.3, .5, .5, 0), c1: V(.1, .1, .1), c2: V(.5, .5, .5), cThread: V(.4, .4, .4), kind: { value: K }, pattern: { value: 0 }, patS: { value: 5 }, isDenim: { value: 0 }, worn: { value: .6 }, stripeY: { value: 0 }, rib: V(...({ 1: [name === 'tank' || name === 'crop' ? 0 : 1.8, name === 'long' ? 3.6 : 0], 2: [0, 5], 3: [2.6, 5.5], 4: [0, 6], 6: [4.4, 5.5], 9: [0, 5] }[K] || [0, 0])) };
    it.mat = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: wearVert, fragmentShader: clothFrag, uniforms: it.u, side: THREE.DoubleSide }); it.mesh = new THREE.Mesh(g, it.mat); return it;
  }
  buildShoe(name, G) {
    const E = this.E, nS = G.P.length / 3, nR = G.rv.length, g = new THREE.BufferGeometry(), it = { name, G, nS, nR, geo: g, meta: G.meta, shoe: true }, N = new Float32Array(nS * 3), si = new Uint32Array(G.idx.length); for (let i = 0; i < si.length; i++) si[i] = G.rv[G.idx[i]]; normalsOf(G.P, si, N);
    const pos = new Float32Array(nR * 6), nor = new Float32Array(nR * 6), uv = new Float32Array(nR * 4), ji = new Uint8Array(nR * 8), jw = new Uint8Array(nR * 8), gd = new Float32Array(nR * 8), aux = new Uint8Array(nR * 8), idx = new Uint32Array(G.idx.length * 2), J = E.ch.jIdx;
    for (let s = 0; s < 2; s++) for (let i = 0; i < nR; i++) { const a = G.rv[i], o = i + s * nR, m = s ? -1 : 1; pos[o * 3] = G.P[a * 3] * m; pos[o * 3 + 1] = G.P[a * 3 + 1]; pos[o * 3 + 2] = G.P[a * 3 + 2]; nor[o * 3] = N[a * 3] * m; nor[o * 3 + 1] = N[a * 3 + 1]; nor[o * 3 + 2] = N[a * 3 + 2]; uv[o * 2] = G.uv[i * 2]; uv[o * 2 + 1] = G.uv[i * 2 + 1]; const l = G.leg[a]; ji[o * 4] = J[s ? 'r_foot' : 'l_foot']; ji[o * 4 + 1] = J[s ? 'r_lowleg' : 'l_lowleg']; jw[o * 4] = 255 - l; jw[o * 4 + 1] = l; gd[o * 4] = G.h[a] / 12.75; aux[o * 4] = G.ao[a]; aux[o * 4 + 2] = G.part[a]; }
    const n = G.idx.length; for (let i = 0; i < n; i += 3) { idx[i] = G.idx[i]; idx[i + 1] = G.idx[i + 1]; idx[i + 2] = G.idx[i + 2]; idx[n + i] = G.idx[i] + nR; idx[n + i + 1] = G.idx[i + 2] + nR; idx[n + i + 2] = G.idx[i + 1] + nR; }
    const at = (k, a, c, z) => g.setAttribute(k, new THREE.BufferAttribute(a, c, z)); at('position', pos, 3); at('normal', nor, 3); at('pat', pos, 3); at('uv', uv, 2); at('ji', ji, 4); at('jw', jw, 4, true); at('gd', gd, 4); at('aux', aux, 4, true); g.setIndex(new THREE.BufferAttribute(idx, 1)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 90, 0), 400);
    const c = () => ({ value: new THREE.Vector3(.1, .1, .1) }); it.u = { ...E.U, under: { value: 0 }, tFab: { value: null }, tMask: { value: null }, tNor: { value: null }, c1: c(), c2: c(), c3: c(), isTex: { value: G.meta.tex ? 1 : 0 }, shine: { value: .5 } };
    it.mat = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: wearVert, fragmentShader: shoeFrag, uniforms: it.u, side: THREE.DoubleSide }); it.mesh = new THREE.Mesh(g, it.mat); return it;
  }
  at(P, N, bi, bw, i) { const o = this._o || (this._o = [0, 0, 0, 0, 0, 0]); for (let c = 0; c < 6; c++) o[c] = 0; for (let k = 0; k < 3; k++) { const j = bi[i * 3 + k] * 3, w = bw[i * 3 + k]; o[0] += P[j] * w; o[1] += P[j + 1] * w; o[2] += P[j + 2] * w; o[3] += N[j] * w; o[4] += N[j + 1] * w; o[5] += N[j + 2] * w; } const l = 1 / (Math.hypot(o[3], o[4], o[5]) || 1); o[3] *= l; o[4] *= l; o[5] *= l; return o; }

  // set = { top, outer, bottom, shoes } with garment names or null
  async wear(set) {
    const tok = ++this.tok, want = {}; await Promise.all(ORDER.map(async s => { if (set[s]) want[s] = await this.load(set[s]); })); if (tok !== this.tok) return false;
    for (const s of ORDER) { const old = this.on[s], nw = want[s]; if (old === nw) continue; if (old) this.E.pipe.remove(old.mesh); if (nw) this.E.pipe.add(nw.mesh, { shadow: this.sh }); }
    this.on = {}; for (const s of ORDER) if (want[s]) this.on[s] = want[s];
    for (const [s, d] of [['outer', -.95], ['top', -.45], ['bottom', .45]]) if (this.on[s]) this.on[s].u.under.value = d;
    if (this.on.shoes) this.on.shoes.u.under.value = this.on.bottom && ['jeans', 'joggers'].includes(this.on.bottom.name) ? 2.4 : 0; this.E.S.neckU.value = this.on.top && this.on.top.name === 'turtle' ? .9 : 0;
    this.E.ch.state.lift = this.on.shoes ? this.on.shoes.meta.lift : 0; await Promise.all(Object.keys(this.on).map(s => this.applyStyle(s))); this.fit(); this.masks(); return true;
  }
  async style(slot, st) { this.styles[slot] = { ...this.styles[slot], ...st }; if (this.on[slot]) await this.applyStyle(slot); }
  async applyStyle(slot) {
    const it = this.on[slot], s = this.styles[slot] || {}, u = it.u; if (!it) return; const col = (k, d) => u[k].value.fromArray(s[k] || d);
    if (it.shoe) { col('c1', [.05, .05, .055]); col('c2', [.5, .06, .06]); col('c3', it.meta.tex ? [.78, .77, .74] : [.03, .022, .018]); u.shine.value = s.shine ?? .5; if (it.meta.tex) [u.tMask.value, u.tNor.value] = await Promise.all([this.fabTex('sneaker_m'), this.fabTex('sneaker_n')]); else u.tFab.value = await this.fabTex('fab_leather'); return; }
    const fn = s.fabric && FABRICS[s.fabric] ? s.fabric : WEAR[slot][it.name].fab, f = FABRICS[fn]; col('c1', [.12, .13, .15]); col('c2', [.6, .58, .54]); u.fabA.value.set(f.s, f.b, f.l, f.r); u.fabB.value.set(f.sh, f.sp, f.w, 0); u.pattern.value = s.pattern || 0; u.patS.value = s.patS || 5; u.isDenim.value = f.denim ? 1 : 0; u.worn.value = s.worn ?? .6;
    if (f.denim) u.cThread.value.set(.42, .20, .065); else u.cThread.value.copy(u.c1.value).multiplyScalar(1.12).addScalar(.012); u.tFab.value = await this.fabTex('fab_' + f.tex);
  }
  // how far the neck of the head model stands out from the body underneath; collars have to clear it
  neckGap() {
    const ch = this.E.ch, { neckW, neckT, neckB } = ch.H, nb = ch.Bv.length / 3, o = this.neckO || (this.neckO = new Float32Array(nb)), old = this.neckP || (this.neckP = new Float32Array(nb)), T = ch.neckT_, N = ch.neckN, P = ch.Pe; if (!T) return false; o.fill(0);
    for (let i = 0; i < ch.K; i++) { if (neckW[i] < .02) continue; const j = i * 3, l = Math.hypot(N[j], N[j + 1], N[j + 2]) || 1, d = Math.min(2.4, ((P[j] - T[j]) * N[j] + (P[j + 1] - T[j + 1]) * N[j + 1] + (P[j + 2] - T[j + 2]) * N[j + 2]) / l); if (d > 0) for (let k = 0; k < 3; k++) if (neckB[j + k] > .12) { const v = neckT[j + k]; if (d > o[v]) o[v] = d; } }
    let mx = 0; for (let i = 0; i < nb; i++) { const d = Math.abs(o[i] - old[i]); if (d > mx) mx = d; } if (mx < .04) return false; old.set(o); return true;
  }
  // follow the current body
  fit() {
    const ch = this.E.ch, Bv = ch.Bv, Bn = ch.Bn, ref = this.refA; if (!ref) { if (this.ref) this.ref.then(r => { this.refA = r; this.fit(); }); return; }
    this.neckGap(); const nk = this.neckP, nb = Bv.length / 3, off = this.offB || (this.offB = new Float32Array(nb)); off.fill(0); if (this.on.shoes) { const o = this.on.shoes.G.off; for (let i = 0; i < nb; i++) off[i] = o[i] / 60; }
    const L = ['bottom', 'top', 'outer'].filter(s => this.on[s]), lim = this.lim || (this.lim = new Float32Array(nb));
    for (const slot of L) {
      const it = this.on[slot]; lim.fill(99); for (const q of L.slice(L.indexOf(slot) + 1)) { const o = this.on[q].G, m = this.on[q].meta.tight; for (let i = 0; i < nb; i++) { const v = o.off[i] / 60; if (v > .05 && (o.cov[i] & 1) && !m) lim[i] = Math.min(lim[i], v); } } const { G, nS, X, D, D2, push, push2, np, nb: nbr, bw, d0 } = it, bi = G.bi, P = it.P, tight = it.meta.tight; let A = D, C = D2;
      for (let i = 0; i < nS; i++) { let x = 0, y = 0, z = 0; for (let k = 0; k < 3; k++) { const j = bi[i * 3 + k] * 3, w = bw[i * 3 + k]; x += (Bv[j] - ref[j]) * w; y += (Bv[j + 1] - ref[j + 1]) * w; z += (Bv[j + 2] - ref[j + 2]) * w; } A[i * 3] = x; A[i * 3 + 1] = y; A[i * 3 + 2] = z; }
      for (let t = 0; t < it.meta.smooth; t++) { for (let i = 0; i < nS; i++) { const a = np[i], b = np[i + 1], w = .7 / (b - a || 1); let x = 0, y = 0, z = 0; for (let k = a; k < b; k++) { const j = nbr[k] * 3; x += A[j]; y += A[j + 1]; z += A[j + 2]; } const o = i * 3; C[o] = A[o] * .3 + x * w; C[o + 1] = A[o + 1] * .3 + y * w; C[o + 2] = A[o + 2] * .3 + z * w; } [A, C] = [C, A]; }
      for (let i = 0; i < nS * 3; i++) X[i] = P[i] + A[i];
      const gap = tight ? 0 : .28; for (let i = 0; i < nS; i++) { const q = this.at(Bv, Bn, bi, bw, i), o = i * 3; let of = 0; for (let k = 0; k < 3; k++) of += off[bi[o + k]] * bw[o + k] * (slot === 'outer' ? Math.max(0, 1 - 3 * this.arm[bi[o + k]]) : 1); const inn = G.part[i] === 1 ? .18 : 0, d = (X[o] - q[0]) * q[3] + (X[o + 1] - q[1]) * q[4] + (X[o + 2] - q[2]) * q[5], need = Math.max(Math.min(d0[i], .25), of > .02 && !tight ? of + gap - inn : -9); let lm = 0, ng = 0; for (let k = 0; k < 3; k++) { lm = Math.max(lm, lim[bi[o + k]]); if (nk && slot !== 'bottom') ng = Math.max(ng, nk[bi[o + k]]); } push[i] = Math.min(3.5, Math.max(0, need - d, ng > .01 ? ng + (slot === 'outer' ? .5 : .16) - inn * .6 - d : 0)); if (lm < 50) { const mx = Math.max(.14, lm - .38); if (d > mx) push[i] = mx - d; } }
      let a = push, c = push2; for (let t = 0; t < 4; t++) { for (let i = 0; i < nS; i++) { let s = 0; const e0 = np[i], e1 = np[i + 1]; for (let k = e0; k < e1; k++) s += a[nbr[k]]; const v = .4 * a[i] + .6 * s / (e1 - e0 || 1); c[i] = t < 2 && Math.abs(a[i]) > Math.abs(v) ? a[i] : v; } [a, c] = [c, a]; }
      for (let i = 0; i < nS; i++) if (Math.abs(a[i]) > 1e-4) { const q = this.at(Bv, Bn, bi, bw, i), o = i * 3; X[o] += q[3] * a[i]; X[o + 1] += q[4] * a[i]; X[o + 2] += q[5] * a[i]; }
      const par = G.par; for (let i = 0; i < nS; i++) { const j = par[i]; if (j !== 65535) { X[i * 3] = X[j * 3] + P[i * 3] - P[j * 3]; X[i * 3 + 1] = X[j * 3 + 1] + P[i * 3 + 1] - P[j * 3 + 1]; X[i * 3 + 2] = X[j * 3 + 2] + P[i * 3 + 2] - P[j * 3 + 2]; } }
      this.upload(it);
      if (!tight || slot === 'bottom') for (let i = 0; i < nb; i++) { const v = Math.min(G.off[i] / 60, Math.max(.2, lim[i] - .3)); if (v > off[i]) off[i] = v; }
    }
    if (this.on.bottom && this.on.top && !this.on.bottom.meta.tight) this.tuck(this.on.bottom, this.on.top);
  }
  upload(it) { const { X, G } = it; normalsOf(X, it.sidx, it.N); const pa = it.geo.attributes.position, na = it.geo.attributes.normal, pr = pa.array, nr = na.array, rv = G.rv; for (let i = 0; i < it.nR; i++) { const s = rv[i] * 3, o = i * 3; pr[o] = X[s]; pr[o + 1] = X[s + 1]; pr[o + 2] = X[s + 2]; nr[o] = it.N[s]; nr[o + 1] = it.N[s + 1]; nr[o + 2] = it.N[s + 2]; } pa.needsUpdate = na.needsUpdate = true; }
  // a loose skirt or trouser waist stays inside the hem of whatever hangs over it: compare how far both stand out, direction by direction
  tuck(lo, up) {
    const NA = 72, NY = 60, Y0 = 60, sum = new Float32Array(NA * NY), cnt = new Uint16Array(NA * NY), R = new Float32Array(NA * NY).fill(-1), hem = new Float32Array(NA).fill(-1), T = up.X, B = lo.X, bi = up.G.bi, arm = this.arm; let zc = 0, n = 0;
    for (let i = 0; i < B.length; i += 3) { zc += B[i + 2]; n++; } zc /= n || 1; const aOf = (x, z) => { const a = Math.floor((Math.atan2(x, z) / (2 * Math.PI) + .5) * NA); return a >= NA ? NA - 1 : a; };
    for (let i = 0; i < up.nS; i++) { const o = i * 3, y = Math.floor(T[o + 1] - Y0); if (y < 0 || y >= NY || arm[bi[o]] > .2 || up.G.part[i] === 1) continue; const q = y * NA + aOf(T[o], T[o + 2] - zc); sum[q] += Math.hypot(T[o], T[o + 2] - zc); cnt[q]++; }
    for (let a = 0; a < NA; a++) for (let y = 0; y < NY; y++) { let s = 0, c = 0; for (let da = -1; da <= 1; da++) for (let dy = -1; dy <= 1; dy++) { const yy = y + dy, q = yy * NA + (a + da + NA) % NA; if (yy < 0 || yy >= NY || !cnt[q]) continue; s += sum[q]; c += cnt[q]; } if (c) { R[y * NA + a] = s / c; if (hem[a] < 0) hem[a] = y; } }
    let moved = false; for (let i = 0; i < lo.nS; i++) { const o = i * 3, fy = B[o + 1] - Y0; if (fy < 0 || fy >= NY) continue; const x = B[o], z = B[o + 2] - zc, a = aOf(x, z), h = hem[a]; if (h < 0) continue; const y = Math.max(h, Math.floor(fy)), t = R[y * NA + a]; if (t < 0) continue; const m = t - .85 + Math.max(0, h + 1 - fy) * .35, r = Math.hypot(x, z); if (r > m) { const k = m / r; B[o] = x * k; B[o + 2] = zc + z * k; moved = true; } }
    if (moved) this.upload(lo);
  }
  // hide skin and inner layers that can not be seen, and darken what sits next to an opening
  masks() {
    const ch = this.E.ch, B = ch.B, nb = B.base.length / 3, on = this.on, all = ORDER.map(s => on[s]).filter(Boolean), cov = new Uint8Array(nb), ao = ch.bodyGeo.attributes.aux, h = ch.headGeo.attributes.aux, rv = ch.H.rv;
    for (const it of all) for (let i = 0; i < nb; i++) cov[i] |= it.G.cov[i] & 1; if (on.top && on.top.name === 'hoodie') for (let i = 0; i < nb; i++) if (B.base[i * 3 + 2] > 1 && B.base[i * 3 + 1] > 132 && B.base[i * 3 + 1] < 148.5 && Math.abs(B.base[i * 3]) < 11) cov[i] = 1; let n = 0; const f = B.faces, out = this.bodyIdx; for (let i = 0; i < f.length; i += 3) { if (cov[f[i]] && cov[f[i + 1]] && cov[f[i + 2]]) continue; out[n++] = f[i]; out[n++] = f[i + 1]; out[n++] = f[i + 2]; }
    const g = ch.bodyGeo; if (g.index.array !== out) g.setIndex(new THREE.BufferAttribute(out, 1)); g.index.needsUpdate = true; g.setDrawRange(0, n);
    for (let i = 0; i < nb; i++) { let a = this.bodyAO0[i] / 255; for (const it of all) a *= it.G.bao[i] / 255; ao.array[i * 4] = a; } ao.needsUpdate = true;
    const H = all.filter(it => it.G.hao); for (let i = 0; i < rv.length; i++) { let a = this.headAO[i]; for (const it of H) a *= it.G.hao[rv[i]] / 255; h.array[i * 4] = a; } h.needsUpdate = true;
    // inner garments under outer ones
    ['bottom', 'top', 'outer'].forEach((s, k, L) => { const it = on[s]; if (!it) return; const ov = L.slice(k + 1).map(q => on[q]).filter(Boolean), src = it.G.idx, bi = it.G.bi, r = it.G.rv; let m = 0; const hid = i => { const v = r[i] * 3; if (s === 'top' && on.outer && this.arm[bi[v]] > .3 && this.arm[bi[v + 1]] > .3) return true; for (const o of ov) if ((o.G.cov[bi[v]] & 2) && (o.G.cov[bi[v + 1]] & 2) && (o.G.cov[bi[v + 2]] & 2)) return true; return false; }; for (let i = 0; i < src.length; i += 3) { if (ov.length && hid(src[i]) && hid(src[i + 1]) && hid(src[i + 2])) continue; it.idx[m++] = src[i]; it.idx[m++] = src[i + 1]; it.idx[m++] = src[i + 2]; } it.geo.index.needsUpdate = true; it.geo.setDrawRange(0, m); });
    const sh = on.shoes; if (sh) { const long = on.bottom && ['jeans', 'joggers'].includes(on.bottom.name), I = sh.geo.index, src = sh.src || (sh.src = I.array.slice()), y = sh.geo.attributes.pat, top = long ? 9.2 : 99; let m = 0; for (let i = 0; i < src.length; i += 3) { if (Math.min(y.getY(src[i]), y.getY(src[i + 1]), y.getY(src[i + 2])) > top) continue; I.array[m++] = src[i]; I.array[m++] = src[i + 1]; I.array[m++] = src[i + 2]; } I.needsUpdate = true; sh.geo.setDrawRange(0, m); }
    this.E.pipe.shadowDirty = true; this.E.pipe.still = 0;
  }
}
