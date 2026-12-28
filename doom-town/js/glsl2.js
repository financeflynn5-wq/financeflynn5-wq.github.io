// Clouds, dust, particles, moving bodies and the final image.
import { HEAD, EVENTS, HEIGHTS, SKY, GOUT, FACADE } from './glsl.js';

// ------------------------------------------------------------------ volumes
// The cloud is the fluid solver's (r, z) field spun round its axis. Fine structure is noise
// carried by the flow itself, so the billows roll the way the ring vortex turns.
export const VOL_FS = HEAD + EVENTS + HEIGHTS + SKY + /* glsl */`
in vec2 uv; layout(location=0) out vec4 o; uniform sampler2D tD; uniform sampler3D uN; uniform mat4 uIVP; uniform vec3 uCam; uniform float uFr,uSteps; 
uniform sampler2D vA0,vA1,vB1,wA0,wA1,wB1; uniform vec4 vP[2],vQ[2],vR[2],vS[2],vU[2]; 
uniform vec4 uFl; uniform vec3 uFlC; uniform float uFlR,uSmoke; uniform vec4 uWl; uniform vec3 uWp;
float ign(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }
const vec2 GN=vec2(128.,208.);
vec4 fieldA(int s,vec2 rz){ vec2 a=rz/vP[s].z/GN,b=rz/vP[s].w/GN; vec4 x,y; if(s==0){ x=textureLod(vA0,a,0.); y=textureLod(vA1,b,0.); } else { x=textureLod(wA0,a,0.); y=textureLod(wA1,b,0.); } if(a.x>1.||a.y>1.) x=vec4(0.); if(b.x>1.||b.y>1.) y=vec4(0.); return mix(x,y,vQ[s].y); }
vec4 fieldB(int s,vec2 rz){ vec2 b=rz/vP[s].w/GN; return s==0?textureLod(vB1,b,0.):textureLod(wB1,b,0.); }
uniform vec4 vW; uniform vec2 uLitC; uniform float uLit[NE]; uniform vec4 uDs; float vR2(int s){ return s==0?vW.x:vW.y; } // share of the second noise set
// density of smoke and dust, and lightness of the gas
vec3 cloud(int s,vec3 p,bool fine){ vec3 l=p-vec3(vP[s].x,0.,vP[s].y); float E=vQ[s].w; float cy=mix(vR[s].x,vU[s].x,1.-1./E); l.y-=cy; l*=E; l.y+=vR[s].x; if(l.y<0.) return vec3(0.);
  float r=length(l.xz); if(r>vS[s].y||l.y>vS[s].x) return vec3(0.); vec2 cs=l.xz/max(r,1e-3); float SC=vU[s].y;
  vec4 lo=textureLod(uN,vec3(cs*.21*min(r/SC*2.,1.),l.y/SC*.16)+vU[s].z,0.); float am=s==0?vW.z:vW.w; vec2 rz=vec2(r*(1.+(lo.a-.5)*.42*am),l.y+(lo.r-.5)*SC*.34*am*smoothstep(0.,SC*.6,l.y)); rz.y=max(rz.y,0.);
  float w=.5; if(fine){ vec4 q=fieldB(s,rz); vec2 c1=q.xy/vS[s].z,c2=q.zw/vS[s].w; float wt=vP[s].x*0.+vR2(s); c1+=(lo.ra-.5)*.5; c2+=(lo.ra-.5)*.5; vec4 n1=textureLod(uN,vec3(cs.x*c1.x,c1.y,cs.y*c1.x)*.55,0.),n2=textureLod(uN,vec3(cs.x*c2.x,c2.y,cs.y*c2.x)*.55+.37,0.); vec4 n=mix(n1,n2,wt); vec2 cc=wt>.5?c2:c1; cc+=(n.ar-.5)*.42; vec4 h=textureLod(uN,vec3(cs.x*cc.x,cc.y,cs.y*cc.x)*2.6,0.); w=n.r*.52+n.g*.26+h.r*.22;
    // push the surface in and out along the billows, which gives the cauliflower outline
    vec2 dv=normalize(rz-vec2(0.,max(vS[s].x*.909-SC*.95,vS[s].x*.3))+1e-3); rz-=dv*(w-.52)*SC*.85*am; rz=abs(rz); }
  vec4 A=fieldA(s,rz); { vec2 ds=s==0?uDs.xz:uDs.yw; A.y*=smoothstep(1.5,1.,E)*mix(1.,ds.x,exp(-rz.y/max(ds.y,1.))); } float sm=vR[s].z; float b=sat(log(max(A.x,1e-6)/(sm*.02))/3.9), dd=sat(log(max(A.y,1e-6)/.0022)/6.)*vU[s].w; if(b+dd<.004) return vec3(0.,0.,A.z);
  if(fine){ float er=sat((1.-w)*1.25-.12); b=sat((b-er*.62)/(1.-er*.62)); dd=sat((dd-er*.8)/(1.-er*.8)); b=b*b*(3.-2.*b); }
  else { b=smoothstep(.36,.8,b); dd=smoothstep(.45,.9,dd); }
  return vec3(b,dd,A.z); }
float sunTau(int s,vec3 p,float k){ float SC=vU[s].y,t=SC*.07,a=0.; for(int i=0;i<5;i++){ vec3 c=cloud(s,p+uSunD*t,false); a+=(c.x+c.y*.7)*t*.75; t*=1.95; } return a*k; }
float hg(float m,float g){ return (1.-g*g)/(4.*PI*pow(1.+g*g-2.*g*m,1.5)); }
void main(){ float dz=texture(tD,uv).r; vec4 q=uIVP*vec4(vec3(uv,dz)*2.-1.,1.); vec3 e=q.xyz/q.w; vec3 rd=normalize(e-uCam); float far=dz>=1.?1e6:length(e-uCam); float j=fract(ign(gl_FragCoord.xy)+uFr*.61803);
  vec3 L=vec3(0.); float T=1.; float mu=dot(rd,uSunD); vec3 zen=skyRad(vec3(0,1,0)),hor=skyRad(normalize(vec3(rd.x,.12,rd.z)));
  // condensation shell: air chilled in the suction behind the shock drops its water
  float wBack=0.,wd1=0.; vec3 wc=(uSunC*.1+zen*1.5)*(1.-uSmoke)+uFlC*.005/max(uWp.x*uWp.x,1.);
  if(uWp.z>0.){ vec3 oc=uCam-uWl.xyz; float b=dot(oc,rd),c=dot(oc,oc),R=uWp.x,h=b*b-c+R*R; if(h>0.){ h=sqrt(h); float t0=-b-h,t1=-b+h; for(int k=0;k<2;k++){ float t=k==0?t0:t1; if(t<0.||t>far) continue; vec3 p=uCam+rd*t; if(p.y<0.) continue; vec3 nn=normalize(p-uWl.xyz); float g=abs(dot(nn,rd)); float n=textureLod(uN,nn*1.7+vec3(0.,uT*.01,0.),0.).r*.6+textureLod(uN,nn*vec3(4.,9.,4.),0.).g*.4; float a=uWp.z*(1.-exp(-(uWp.y/R)*2.2/(g+.12)))*smoothstep(.2,.62,n+.12)*smoothstep(0.,R*.1,p.y); if(k==0&&t0>0.){ L+=T*a*wc; T*=1.-a; } else { wBack=a; wd1=t; } } } }
  // the mushroom clouds and smoke balls
  for(int s=0;s<2;s++){ if(vQ[s].z<.5) continue; float E=vQ[s].w; float Rm=vS[s].y/E*1.05, top=mix(vS[s].x,vU[s].x+vS[s].x/E,step(1.001,E)); vec3 oc=uCam-vec3(vP[s].x,0.,vP[s].y); 
    float a=dot(rd.xz,rd.xz),b=dot(oc.xz,rd.xz),c=dot(oc.xz,oc.xz)-Rm*Rm,h=b*b-a*c; if(h<0.) continue; h=sqrt(h); float t0=max((-b-h)/a,0.),t1=min((-b+h)/a,far); float ya=(0.-oc.y)/rd.y,yb=(top-oc.y)/rd.y; t0=max(t0,min(ya,yb)); t1=min(t1,max(ya,yb)); if(t1<=t0) continue;
    float SC=vU[s].y/E; float N=uSteps; float dt=min((t1-t0)/N,SC*.3); dt=max(dt,(t1-t0)/(N*1.0)); float k=15./SC; float t=t0+dt*j; float Ts=vR[s].y; bool nuc=vR[s].w>.5; float first=-1.;
    for(float i=0.;i<N;i++){ if(t>t1||T<.012) break; vec3 p=uCam+rd*t; vec3 d=cloud(s,p,true); float den=d.x+d.y*.75; if(den>.004){ if(first<0.) first=t; float te=Ts*sat(d.z/.88); vec3 em=te>620.?blackbody(te)*sat(d.x*2.)*(nuc?1.:smoothstep(.1,.75,d.x)):vec3(0.);
        float tau=sunTau(s,p,k); float alt=sat(p.y/4000.); vec3 smoke=nuc?mix(vec3(.5,.33,.24),vec3(.88,.86,.84),sat(alt*1.3+smoothstep(20.,120.,uT-evA[0].w)*.4)):mix(vec3(.1,.095,.09),vec3(.32,.3,.28),sat((uT)*.0)); vec3 al=mix(smoke,vec3(.52,.44,.35),d.y*.75/den);
        float ph=mix(hg(mu,.55),hg(mu,-.2),.35); vec3 sc=vec3(0.); float f=1.; for(int m=0;m<3;m++){ sc+=uSunC*f*exp(-tau*f)*mix(ph,.0796,float(m)*.45); f*=.42; } sc*=3.2*mix(vec3(.36,.33,.29)+vec3(.64,.67,.71)*smoothstep(-.3,.25,(p.y-(s==0?uLitC.x:uLitC.y))/max(SC,1.)),vec3(1.),step((s==0?uLitC.x:uLitC.y),.5));
        float occ=exp(-cloud(s,p+vec3(0.,SC*.3,0.),false).x*1.6); sc+=(zen*(.25+.75*occ)+hor*.35)*.62; sc*=1.-uSmoke*.5;
        // heat glow of the core lighting the smoke around it
        if(uFl.w>0.){ vec3 lf=p-uFl.xyz; float r2=dot(lf,lf)+uFlR*uFlR*1.4; sc+=uFlC/r2*.05; }
        float ex=den*k; float a_=1.-exp(-ex*dt); L+=T*a_*(sc*al+em); T*=1.-a_; }
      t+=den>.004?dt:dt*1.35; }
    if(first>0.){ vec3 hz=haze(L,uCam,rd,first); L=mix(L,hz-haze(vec3(0.),uCam,rd,first)*T,step(1.,first)); } }
  if(wBack>0.){ L+=T*wBack*wc; T*=1.-wBack; }
  // dust the shock tears off the ground, thickest near the front and slow to settle
  for(int i=0;i<NE;i++){ if(evB[i].w<.5) continue; float te=uT-evA[i].w; float c=evC[i].x; bool nk=evB[i].z>.5; float H=nk?clamp(c*.36,2.,260.):clamp(c*.16,1.,40.); float Rk=nk?c*11.:c*5.; if(te<=0.||te>Rk*.12+(nk?260.:60.)) continue; float ha=H*2.6; float t0=0.,t1=min(far,Rk*6.); if(uCam.y>ha){ if(rd.y>=0.) continue; t0=(ha-uCam.y)/rd.y; } if(rd.y<0.) t1=min(t1,-uCam.y/rd.y); else t1=min(t1,(ha-uCam.y)/max(rd.y,1e-4));
    vec2 oc=uCam.xz-evA[i].xz; float a=dot(rd.xz,rd.xz),b=dot(oc,rd.xz),cc=dot(oc,oc)-Rk*Rk,h=b*b-a*cc; if(h<0.) continue; h=sqrt(h); t0=max(t0,(-b-h)/a); t1=min(t1,(-b+h)/a); if(t1<=t0) continue; float dt=(t1-t0)/18.; float t=t0+dt*j;
    for(int n=0;n<18;n++){ vec3 p=uCam+rd*t; float r=length(p.xz-evA[i].xz); vec4 M=evLut(i,r); float g=te-M.y; if(g>0.){ float am=smoothstep(14.,110.,M.x)*smoothstep(Rk,Rk*.6,r)*sat(g*1.5)*exp(-g/(nk?55.+H*.3:9.+H*.4)); float hh=H*(.12+.88*sat(g*.35))*(.6+.8*am); vec4 nz=textureLod(uN,vec3(p.xz/(H*5.)-normalize(p.xz-evA[i].xz+1e-3)*g*.05,p.y/(H*4.)),0.); float den=am*exp(-p.y/hh)*smoothstep(.3,.8,nz.r+.18)*.9; float a_=1.-exp(-den*dt*(1.6/H)*.55); vec3 lc=(uSunC*(nk?.11:.035+.07*uLit[i])+zen*(nk?.75:.35+.4*uLit[i]))*(1.-uSmoke*.6)*vec3(.62,.53,.43); if(uFl.w>0.) lc+=uFlC*.045/(dot(p-uFl.xyz,p-uFl.xyz)+uFlR*uFlR); L+=T*a_*lc; T*=1.-a_; } t+=dt; } }
  o=vec4(min(L,vec3(6e4)),T); if(any(isnan(o))||any(isinf(o))) o=vec4(0.,0.,0.,1.); }`;

export const VOLUP_FS = HEAD + /* glsl */`
in vec2 uv; out vec4 o; uniform sampler2D tV,tC,tD,tE; uniform vec2 uPx; 
void main(){ // depth-aware upsampling keeps smoke from bleeding over nearer edges
  // blended after a rough tone curve, or a fireball's rim turns into stair steps
  float ek=clamp(texture(tE,vec2(.5)).r,1e-6,40.); float d=texture(tD,uv).r; vec4 s=vec4(0.); float w=0.; for(int y=0;y<2;y++) for(int x=0;x<2;x++){ vec2 q=(floor(uv/uPx-.5)+vec2(x,y)+.5)*uPx; float dd=texture(tD,q).r; vec2 f=1.-abs(uv-q)/uPx; float k=max(f.x*f.y,.001)/(1e-5+abs(dd-d)*(1./max(1.-d,1e-5))); vec4 v=texture(tV,q); v.rgb*=ek; v.rgb/=1.+max(v.r,max(v.g,v.b)); s+=v*k; w+=k; } s/=w; s.rgb=s.rgb/max(1.-max(s.r,max(s.g,s.b)),1e-3)/ek; o=vec4(texture(tC,uv).rgb*s.a+s.rgb,1.); }`;

// ------------------------------------------------------------------ smoke, dust, fire (billboards)
export const PART_VS = HEAD + /* glsl */`
in vec3 position; in vec4 pA,pB,pC,pD; uniform mat4 viewMatrix,projectionMatrix; uniform vec3 uCam; uniform float uT; uniform vec2 uWind;
out vec2 vq; out vec4 vI; out vec3 vWc; flat out float vTy; out float vR;
void main(){ float t=uT-pA.w,k=t/pB.w; if(k<0.||k>=1.||pB.w<=0.){ gl_Position=vec4(2.,2.,2.,1.); return; }
  float tau=pD.x; float e=tau*(1.-exp(-t/tau)); vec3 c=pA.xyz+pB.xyz*e+vec3(0.,pD.y*(t-e),0.)+vec3(uWind.x,0.,uWind.y)*(t-e)*pD.w; float s=mix(pC.x,pC.y,1.-exp(-k*3.2))*(1.+.25*k); c.y=max(c.y,s*.28);
  vec3 f=normalize(c-uCam),r=normalize(cross(f,vec3(0,1,0))),u=cross(r,f); float a=pC.w*6.283+t*(pC.w-.5)*.25; vec2 q=mat2(cos(a),sin(a),-sin(a),cos(a))*position.xy; if(pC.z>2.5&&pC.z<3.5){ vec3 v=normalize(pB.xyz*exp(-t/tau)+vec3(0.,-9.8*min(t,tau),0.)); c=pA.xyz+pB.xyz*e-vec3(0.,9.8*tau*(t-e),0.); if(c.y<.03) c.y=.03; r=normalize(cross(f,v)); vec3 w=c+r*position.x*s+v*position.y*s*14.; vWc=c; vq=position.xy*2.; vI=vec4(k,pC.w,0.,pD.z); vTy=pC.z; vR=s; gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); return; }
  vec3 w=c+(r*q.x+u*q.y)*s; vq=position.xy*2.; vI=vec4(k,pC.w,t,pD.z); vWc=c; vTy=pC.z; vR=s*.5; gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }`;
export const PART_FS = HEAD + SKY + /* glsl */`
in vec2 vq; in vec4 vI; in vec3 vWc; flat in float vTy; in float vR; out vec4 o; uniform sampler3D uN; uniform sampler2D tD; uniform vec2 uRes; uniform float uNear,uFar,uSmoke; uniform vec4 uFl; uniform vec3 uFlC,uCam; uniform float uFlR; uniform mat4 viewMatrix; 
float lin(float d){ return uNear*uFar/(uFar-d*(uFar-uNear)); }
void main(){ float r=length(vq); float zc=lin(texture(tD,gl_FragCoord.xy/uRes).r), z=lin(gl_FragCoord.z); 
  if(vTy>2.5&&vTy<3.5){ if(z>zc) discard; float a=sat(1.-abs(vq.x))*sat(1.-abs(vq.y)); vec3 c=blackbody(mix(2300.,1050.,vI.x))*1.4; o=vec4(c*a*(1.-vI.x),0.); return; }
  if(r>1.) discard; vec3 n=vec3(vq,sqrt(max(1.-r*r,0.))); vec3 p=vec3(vq*.33+vI.y*7.,vI.y*13.+vI.z*.035/(1.+vR*.08)); vec4 a=texture(uN,p),b=texture(uN,p*2.7+.3); float f=a.r*.6+b.g*.4; float edge=1.-r*r; float k=vI.x; float soft=sat((zc-z)/(vR*.7)); if(soft<=0.) discard;
  vec3 zen=skyRad(vec3(0,1,0)); 
  if(vTy>1.5&&vTy<2.5){ float d=sat(edge*1.5-(1.-f)*1.25-k*.55)*2.; float T=mix(1000.,1950.,sat(d*1.2-k*.4)); d=sat(d); o=vec4(min(blackbody(T)*1.3,vec3(60.))*d*soft,d*.35*soft); return; }
  float d=smoothstep(.12,.75,edge*1.05-(1.-f)*.72)*soft; float fade=smoothstep(0.,.04,k)*pow(1.-k,1.35); d*=fade*vI.w*smoothstep(.2,2.5,length(vWc-uCam)/max(vR*.35,.3)); if(d<.003) discard;
  vec3 R=normalize(cross(vec3(0,1,0),uCam-vWc)); vec3 V=normalize(uCam-vWc),U=cross(V,R); vec3 wn=normalize(R*n.x+U*n.y+V*(n.z*.7+.2)+(a.gba-.5)*.9); float lit=1.-fract(vTy+.001)*2.5; vec3 al=vTy<.5?vec3(.47,.41,.34):vTy<1.5?mix(vec3(.05,.047,.045),vec3(.17,.16,.15),k):vec3(.85);
  float ndl=sat(dot(wn,uSunD)*.6+.4); vec3 c=al*(uSunC*(.24*ndl*ndl+.02)*(.3+.7*max(lit,0.))+zen*(.55+.8*max(lit,0.)+.4*wn.y))*(1.-uSmoke*.65); if(uFl.w>0.){ vec3 l=uFl.xyz-vWc; float d2=dot(l,l)+uFlR*uFlR*2.5; c+=al*uFlC/d2*.16*(.35+.65*sat(dot(wn,normalize(l)))); } 
  c+=al*vec3(1.,.42,.12)*(vTy>.5&&vTy<1.5?1.4*smoothstep(.12,0.,k):0.); vec3 rd=normalize(vWc-uCam); c=haze(c,uCam,rd,length(vWc-uCam)); d=sat(d); o=vec4(c*d,d); }`;

// ------------------------------------------------------------------ small solid debris
export const DEB_VS = HEAD + /* glsl */`
in vec3 position,normal; in vec4 iA,iB,iC; uniform mat4 viewMatrix,projectionMatrix; uniform float uT; out vec3 vN,vW; flat out vec2 vK;
// ballistic flight with drag, worked out ahead so nothing has to be stepped
void main(){ float t=uT-iA.w; if(t<0.||iC.x<=0.){ gl_Position=vec4(2.,2.,2.,1.); return; } float tl=iC.z; float ty=iC.y; float tau=ty<.5?.9:ty<2.5?2.6:.35; float T=min(t,tl); float e=tau*(1.-exp(-T/tau)); vec3 p=iA.xyz+iB.xyz*e-vec3(0.,9.81*tau*(T-e),0.); if(t>=tl) p.y=iC.w+.015; else p.y=max(p.y,iC.w+.01);
  float s=iB.w; vec3 ax=normalize(vec3(fract(s*13.1),fract(s*37.7),fract(s*71.3))-.5); float an=min(t,tl)*(6.+18.*fract(s*5.))*(ty>2.5?.5:1.)+s*20.; if(t>=tl&&ty!=1.){ ax=vec3(0,1,0); an=s*30.; } vec3 sc=ty<.5?vec3(1.,.07,.6+.5*fract(s*9.)):ty<1.5?vec3(1.,.75,.8):ty<2.5?vec3(1.,.12,.55):vec3(1.,.02,.7); sc*=iC.x;
  vec3 q=position*sc; float c=cos(an),sn=sin(an); q=q*c+cross(ax,q)*sn+ax*dot(ax,q)*(1.-c); vec3 n=normal/sc; n=n*c+cross(ax,n)*sn+ax*dot(ax,n)*(1.-c); vN=normalize(n); vW=p+q; vK=vec2(ty,s); gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.); }`;
export const DEB_FS = HEAD + GOUT + /* glsl */`
in vec3 vN,vW; flat in vec2 vK; void main(){ float ty=vK.x,s=vK.y; vec3 n=normalize(vN); if(ty<.5) emit(vec3(.1,.14,.13),n,.05,.5,vec3(0.),-1.); else if(ty<1.5) emit(vec3(.3,.28,.25)*(.6+.6*fract(s*17.)),n,.95,.03,vec3(0.),0.); else if(ty<2.5) emit(vec3(.16)*(.5+fract(s*19.)),n,.45,.4,vec3(0.),0.); else emit(vec3(.72,.7,.64),n,.9,.04,vec3(0.),1.); }`;

// ------------------------------------------------------------------ cars
export const CAR_VS = HEAD + /* glsl */`
in vec3 position,normal; in float part; in vec4 iP,iQ,iC,iD; // pos,seed ; quat ; paint rgb,char ; dent, glass broken, siren/lights, crush
uniform mat4 viewMatrix,projectionMatrix; out vec3 vN,vW,vL; flat out vec4 vC,vD; flat out float vPt,vSd; vec3 rot(vec4 q,vec3 v){ return v+2.*cross(q.xyz,cross(q.xyz,v)+q.w*v); }
void main(){ vec3 p=position; float d=iD.x; if(d>0.){ vec3 g=p*1.7+iP.w*40.; vec3 k=vec3(vnoise(g.yz),vnoise(g.xz+7.),vnoise(g.xy+3.))-.5; p+=k*d*vec3(.55,.4,.5); p.y*=1.-.42*iD.w*smoothstep(.6,1.5,position.y); } vL=position; vW=iP.xyz+rot(iQ,p); vN=rot(iQ,normal); vC=iC; vD=iD; vPt=part; vSd=iP.w; gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.); }`;
export const CAR_FS = HEAD + GOUT + /* glsl */`
uniform float uNight,uT; in vec3 vN,vW,vL; flat in vec4 vC,vD; flat in float vPt,vSd;
void main(){ vec3 n=normalize(vN); vec3 a=vC.rgb; float r=.28,s=.09,b=.75; vec3 e=vec3(0.); float ch=vC.a; float bl=step(.5,vD.z)*step(.5,fract(uT*1.4+vSd));
  if(vD.x>.05){ vec3 g=vL*3.1+vSd*9.; n=normalize(n+(vec3(vnoise(g.yz),vnoise(g.zx),vnoise(g.xy))-.5)*vD.x*1.5); }
  if(vPt<.5){ float gap=min(abs(vL.x-.15),abs(vL.x+.95)); a*=1.-.7*(1.-smoothstep(.0,.018,gap))*step(.35,vL.y)*step(abs(vL.x),1.2); if(vL.y<.36) { a=vec3(.03); r=.8; s=.04; } }
  else if(vPt<1.5){ float br=step(.4,vD.y); if(br>.5&&hash1(floor(vL.xz*9.+vL.y*7.))<.86) discard; a=vec3(.012,.015,.017); r=.05; s=.3; b=-1.; }
  else if(vPt<2.5){ float w=length(vec2(fract(0.),0.)); a=vec3(.022); r=.85; s=.03; b=.9; } else if(vPt<3.5){ a=vec3(.5); r=.3; s=.6; b=0.; }
  else if(vPt<4.5){ a=vec3(.8,.8,.75); r=.1; s=.3; e=vec3(1.,.93,.78)*(uNight*9.+bl*7.)*step(vD.x,.5); } else if(vPt<5.5){ a=vec3(.32,.015,.01); r=.15; s=.2; e=vec3(1.,.05,.02)*(uNight*1.6+bl*6.)*step(vD.x,.5); } else { a=vec3(.05,.045,.04); r=.95; s=.03; }
  a=mix(a,mix(vec3(.05,.042,.036),vec3(.16,.09,.055),vnoise(vL.xz*5.+vL.y*4.)),ch*.93); r=mix(r,.95,ch); s=mix(s,.03,ch); emit(a,n,r,s,e*(1.-ch),b); }`;

// ------------------------------------------------------------------ mannequins
export const MAN_VS = HEAD + /* glsl */`
in vec3 position,normal,lpos; in float limb; in vec4 iP,iQ,iC,iD; // pos,seed ; quat (rigid) ; char front xz-ish, flags ; bone row, wounds
uniform mat4 viewMatrix,projectionMatrix; uniform sampler2D uBones; out vec3 vN,vW,vL; flat out vec4 vC; flat out float vLb,vSd; flat out vec3 vBd; vec3 rot(vec4 q,vec3 v){ return v+2.*cross(q.xyz,cross(q.xyz,v)+q.w*v); }
void main(){ vec3 p,n; if(iD.x>=0.){ int l=int(limb+.5)*2; vec4 a=texelFetch(uBones,ivec2(l,int(iD.x+.5)),0),q=texelFetch(uBones,ivec2(l+1,int(iD.x+.5)),0); p=a.xyz+rot(q,position); n=rot(q,normal); } else { p=position; n=normal; }
  p=iD.x>=0.?p:iP.xyz+rot(iQ,p); n=iD.x>=0.?n:rot(iQ,n); vL=lpos; vW=p; vN=n; vC=iC; vLb=limb; vSd=iP.w; vBd=iD.yzw; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); if(iC.w<-.5) gl_Position=vec4(2.,2.,2.,1.); }`;
export const MAN_FS = HEAD + GOUT + /* glsl */`
in vec3 vN,vW,vL; flat in vec4 vC; flat in float vLb,vSd; flat in vec3 vBd;
vec3 pal(float h){ return h<.16?vec3(.08,.1,.16):h<.3?vec3(.5,.1,.08):h<.44?vec3(.6,.58,.52):h<.58?vec3(.1,.22,.16):h<.72?vec3(.55,.36,.08):h<.86?vec3(.16,.27,.42):vec3(.05); }
void main(){ vec3 n=normalize(vN); vec3 pl=vec3(.74,.62,.5); vec3 a=pl; float r=.38,s=.05,b=.5; float h1=fract(vSd*7.31),h2=fract(vSd*13.7); int l=int(vLb+.5); // 0 pelvis 1 chest 2 head 3,4 upper arm 5,6 forearm 7,8 thigh 9,10 shin
  if(l==1||(l==3||l==4)&&(h2<.6||vL.y>-.12)||(l==5||l==6)&&h2<.45&&vL.y>-.2){ a=pal(h1); r=.92; s=.03; b=.9; } if(l==0||l==7||l==8||(l==9||l==10)&&vL.y>-.36){ a=h2<.5?vec3(.06,.075,.12):h2<.75?vec3(.2,.17,.12):vec3(.05); r=.92; s=.03; b=.9; } if((l==9||l==10)&&vL.y<-.37){ a=vec3(.04,.03,.025); r=.5; }
  // heat reaches only the side that faced the flash: dark cloth takes up more and chars first
  float f=sat(dot(n,normalize(vec3(vC.x,.35,vC.y)))*1.2+.25); float dose=vC.z*mix(f,1.,smoothstep(40.,90.,vC.z)); float dark=1.-dot(a,vec3(.33)); float tint=smoothstep(2.,6.,dose*(.7+.5*dark)); float ch=smoothstep(5.,17.,dose*(.6+.6*dark)*(.8+.4*vnoise(vL.xy*22.+vSd*50.)));
  if(r<.5) a=mix(a,vec3(.55,.22,.13),tint*.75); a=mix(a,vec3(.022,.019,.017),ch*.97); r=mix(r,.95,ch); float d=vBd.y; a=mix(a,vec3(.36,.33,.29),d*.7*(.6+.4*vnoise(vL.xy*13.))); if(vBd.x>0.){ float k=vnoise(vL.xy*34.+vSd*77.); a=mix(a,vec3(.03),step(1.-vBd.x*.35,k)); }
  vec3 e=vec3(1.,.3,.06)*vBd.z*step(.55,vnoise(vW.xy*9.+vW.z*7.))*2.5; emit(a,n,r,s,e,b); }`;

// ------------------------------------------------------------------ trees and street lamps
export const TREE_VS = HEAD + EVENTS + /* glsl */`
in vec3 position,normal; in float leaf; in vec4 iP; uniform mat4 viewMatrix,projectionMatrix; out vec3 vN,vW,vL; out float vLf; flat out float vSd,vSt,vCh;
void main(){ vec3 p=position*6.2*iP.w; p.xz*=.9+.2*fract(iP.w*17.); float s=fract(iP.w*91.3); float a=s*6.28; p.xz=mat2(cos(a),sin(a),-sin(a),cos(a))*p.xz; vec3 b=vec3(iP.x,0.,iP.z); float strip=0.,ch=0.,lay=0.; vec2 dir=vec2(1,0); float k=position.y; vec2 bend=vec2(sin(uT*1.1+s*9.),cos(uT*.9+s*5.))*.012*k*k*6.;
  for(int i=0;i<NE;i++){ if(evB[i].w<.5) continue; vec2 d=b.xz-evA[i].xz; float r=length(d); d/=max(r,.1); vec4 L=evLut(i,r); float dt=uT-evA[i].w-L.y; ch=max(ch,sat((L.w*evC[i].y-7.)/14.)); if(dt<0.) continue; float push=L.x/7.; float w=dt<L.z?(1.-dt/L.z)*exp(-dt/L.z):-.16*exp(-dt/L.z*.5)*sin(min((dt-L.z)/(3.*L.z),1.)*PI); float q=min(L.z*3.,1.); bend+=d*(w*push*2.6*q+.15*exp(-dt*.7)*sin(dt*5.)*min(push,1.5)*q)*k; strip=max(strip,smoothstep(.55,1.9,L.x/21.*q)*sat(dt*2.)); float bl=smoothstep(26.,48.,L.x*q)*sat(dt*1.7); if(bl>lay){ lay=bl; dir=d; } }
  float bm=length(bend); if(bm>1.2) bend*=1.2/bm; p.xz+=bend*p.y*.7; p.y*=1.-.25*min(bm,1.); if(lay>0.){ float an=lay*1.45; vec2 q=vec2(dot(p.xz,dir),p.y); vec2 z=vec2(q.x*cos(an)+q.y*sin(an),q.y*cos(an)-q.x*sin(an)); p.xz+=dir*(z.x-q.x); p.y=max(z.y,.12); }
  vN=normal; vN.xz=mat2(cos(a),sin(a),-sin(a),cos(a))*vN.xz; vL=position; vLf=leaf; vSd=s; vSt=strip; vCh=ch; vW=b+p; gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.); }`;
export const TREE_FS = (dep) => HEAD + (dep ? 'out vec4 o;' : GOUT) + /* glsl */`
in vec3 vN,vW,vL; in float vLf; flat in float vSd,vSt,vCh; void main(){ vec3 c; float n=0.; if(vLf>.5){ vec3 q=vL*23.; n=vnoise(q.xy+q.z*1.7)*.6+vnoise(q.zy*2.1+4.)*.4; if(n<.4+.12*fract(vSd*5.)+vSt*.75) discard; }
  ${dep ? 'o=vec4(1.);' : 'c=vLf>.5?mix(vec3(.05,.085,.02),vec3(.12,.15,.04),n*fract(vSd*3.3)+.3*vL.y):vec3(.13,.1,.075); c=mix(c,vec3(.03,.026,.022),vCh); vec3 nn=normalize(vN+(vec3(vnoise(vL.xy*40.),vnoise(vL.yz*40.),vnoise(vL.zx*40.))-.5)*1.4*vLf); emit(c*(vLf>.5?.6+.7*n:1.),nn,.9,.035,vec3(1.,.3,.05)*step(.72,n)*vCh*(1.-vSt)*step(vCh,.98)*1.5,1.);'} }`;
export const LAMP_VS = HEAD + EVENTS + /* glsl */`
in vec3 position,normal; in vec4 iP; uniform mat4 viewMatrix,projectionMatrix; out vec3 vN,vW; out float vH;
void main(){ vec3 p=position; if(p.y>7.&&abs(p.x)>.1) p.x*=-iP.w; else p.x*=1.; vec3 n=normal; vH=position.y; vec2 b=iP.xz; for(int i=0;i<NE;i++){ if(evB[i].w<.5) continue; vec2 d=b-evA[i].xz; float r=length(d); d/=max(r,.1); vec4 L=evLut(i,r); float dt=uT-evA[i].w-L.y; if(dt<0.) continue; float k=smoothstep(24.,60.,L.x*min(L.z*2.5,1.))*sat(dt*2.5)*1.42; if(k>0.){ vec2 q=vec2(dot(p.xz,d),p.y); vec2 z=vec2(q.x*cos(k)+q.y*sin(k),q.y*cos(k)-q.x*sin(k)); p.xz+=d*(z.x-q.x); p.y=max(z.y,.08); } } vN=n; vW=vec3(b.x,0.,b.y)+p; gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.); }`;
export const LAMP_FS = HEAD + GOUT + `uniform float uNight; in vec3 vN,vW; in float vH; void main(){ emit(vec3(.12,.13,.13),normalize(vN),.5,.3,vH>7.35&&vH<7.45&&vW.y>6.?vec3(1.,.75,.45)*uNight*26.:vec3(0.),0.); }`;
export const RUB_VS = HEAD + /* glsl */`
in vec3 position,normal; in vec4 iA,iB; uniform mat4 viewMatrix,projectionMatrix; uniform float uT; out vec3 vN,vW; flat out float vK; // x z birth seed ; sx sz h tint
void main(){ float k=1.-exp(-max(uT-iA.z,0.)*.9); if(uT<iA.z){ gl_Position=vec4(2.,2.,2.,1.); return; } float n=vnoise(position.xz*5.+iA.w*90.)+.6*vnoise(position.xz*13.+iA.w*30.)-.5; vec3 p=vec3(position.x*iB.x,position.y*iB.z*k*(.6+.75*n),position.z*iB.y); vW=vec3(iA.x,0.,iA.y)+p; vN=normal; vK=iB.w; gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.); }`;
export const RUB_FS = HEAD + GOUT + /* glsl */`
in vec3 vN,vW; flat in float vK; void main(){ vec3 g=normalize(cross(dFdx(vW),dFdy(vW))); if(g.y<0.) g=-g; float a=fbm(vW.xz*1.7+vW.y*2.),b=mix(vnoise(vW.xz*6.+vW.y*9.),.5,sat(fwidth(vW.x)*4.)); vec3 c=mix(vec3(.19,.17,.15),vec3(.4,.375,.34),a)*(.45+.95*b); c=mix(c,c*vec3(1.15,.72,.55),vK*step(.5,vnoise(vW.xz*3.1))); if(b>.83) c=vec3(.13,.09,.06); emit(c,normalize(g+(vec3(b,a,vnoise(vW.zx*5.))-.5)*1.1),.96,.03,vec3(0.),.15); }`;

// ------------------------------------------------------------------ the final image
export const TAA_FS = HEAD + /* glsl */`
in vec2 uv; out vec4 o; uniform sampler2D tC,tH,tD,tE; uniform mat4 uIVP,uPVP; uniform vec2 uPx,uJ; uniform float uReset; float ek=1.;
vec3 tm(vec3 c){ c*=ek; return c/(1.+max(c.r,max(c.g,c.b))); } vec3 it(vec3 c){ return c/max(1.-max(c.r,max(c.g,c.b)),1e-4)/ek; }
void main(){ ek=clamp(texture(tE,vec2(.5)).r,1e-6,40.); vec3 c=tm(texture(tC,uv).rgb); vec3 m=vec3(0.),s=vec3(0.); float dm=1.; vec2 bu=uv; for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 q=uv+vec2(x,y)*uPx; vec3 k=tm(texture(tC,q).rgb); m+=k; s+=k*k; float d=texture(tD,q).r; if(d<dm){ dm=d; bu=q; } } m/=9.; s=sqrt(max(s/9.-m*m,0.));
  vec4 w=uIVP*vec4(vec3(bu,dm)*2.-1.,1.); w/=w.w; vec4 p=uPVP*w; vec2 pu=p.xy/p.w*.5+.5+(uv-bu); vec3 h=tm(max(texture(tH,pu).rgb,0.)); h=clamp(h,m-s*1.3,m+s*1.3); float a=.1; if(any(greaterThan(abs(pu-.5),vec2(.5)))||uReset>.5) a=1.; o=vec4(it(mix(h,c,a)),1.); if(any(isnan(o))) o=vec4(texture(tC,uv).rgb,1.); }`;
export const DOWN_FS = HEAD + /* glsl */`
in vec2 uv; out vec4 o; uniform sampler2D tC; uniform vec2 uPx; uniform sampler2D tE; uniform float uK; void main(){ vec3 s=vec3(0.); s+=texture(tC,uv).rgb*.25; for(int i=0;i<4;i++){ vec2 d=vec2(i<2?1.:-1.,(i&1)==0?1.:-1.); s+=texture(tC,uv+d*uPx).rgb*.125; s+=texture(tC,uv+vec2(i<2?d.x*2.:0.,i<2?0.:d.x*2.)*uPx*(i==0||i==2?1.:-1.)).rgb*.0625; } s=min(s,vec3(uK/max(texture(tE,vec2(.5)).r,1e-7))); o=vec4(s,1.); }`;
export const UP_FS = HEAD + /* glsl */`
in vec2 uv; out vec4 o; uniform sampler2D tC,tB; uniform vec2 uPx; void main(){ vec3 s=vec3(0.); for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++) s+=texture(tC,uv+vec2(x,y)*uPx).rgb*float((2-abs(x))*(2-abs(y))); o=vec4(texture(tB,uv).rgb+s/16.*.82,1.); }`;
// Exposure adapts like an eye or a camera: fast when it gets bright, slowly in the dark.
export const EXP_FS = HEAD + /* glsl */`
in vec2 uv; out vec4 o; uniform sampler2D tC,tP; uniform float uDt,uBias,uReset; void main(){ float s=0.,w=0.; for(int y=0;y<5;y++) for(int x=0;x<7;x++){ vec2 p=(vec2(x,y)+.5)/vec2(7.,5.); float k=1.-.55*length(p-vec2(.5,.45)); s+=k*log(dot(max(texture(tC,p).rgb,1e-5),vec3(.25,.6,.15))); w+=k; } float L=exp(s/w); float t=uBias*.245*pow(L,-.86); t=clamp(t,1e-7,40.); float e=texture(tP,vec2(.5)).r; if(uReset>.5||!(e>0.)) e=t; float r=t<e?7.:1.5; e=exp(mix(log(e),log(t),1.-exp(-uDt*r))); o=vec4(e,L,0.,1.); }`;
export const FINAL_FS = HEAD + /* glsl */`
in vec2 uv; out vec4 o; uniform sampler2D tC,tB,tD,tE; uniform float uEx,uFr,uGl,uAsp,uAb; uniform mat4 uIVP,uVP; uniform vec3 uCam; uniform vec4 uSh[3]; uniform vec2 uSg[3];
vec3 aces(vec3 v){ v=mat3(.59719,.076,.0284,.35458,.90834,.13383,.04823,.01566,.83777)*v; vec3 a=v*(v+.0245786)-.000090537,b=v*(.983729*v+.4329510)+.238081; return clamp(mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602)*(a/b),0.,1.); }
void main(){ vec2 u=uv; float rim=0.; vec4 q=uIVP*vec4(uv*2.-1.,1.,1.); vec3 rd=normalize(q.xyz/q.w-uCam); float d=texture(tD,uv).r; vec4 e=uIVP*vec4(vec3(uv,d)*2.-1.,1.); float far=d>=1.?1e9:length(e.xyz/e.w-uCam);
  // the shock front is a wall of dense air: it bends light like the edge of a lens
  for(int i=0;i<3;i++){ if(uSh[i].w<=0.||uSg[i].x<=0.) continue; vec3 oc=uSh[i].xyz-uCam; float R=uSh[i].w; float tc=dot(oc,rd); float b=length(oc-rd*tc); if(tc<0.&&length(oc)>R) continue; float w=max(R*.028,.25); float x=(R-b)/w; if(x>-.5&&x<14.){ float tn=tc-sqrt(max(R*R-b*b,0.)); if(tn<far&&(oc-rd*tc).y>-1e9){ vec3 hp=uCam+rd*max(tn,0.); if(hp.y>-.5||tn<0.){ float k=(x<0.?0.:exp(-x*.55))*uSg[i].x; vec4 cc=uVP*vec4(uSh[i].xyz,1.); vec2 cs=cc.xy/cc.w*.5+.5; vec2 dr=normalize((uv-cs)*vec2(uAsp,1.)+1e-5); u+=dr/vec2(uAsp,1.)*k*uSg[i].y; rim+=k*.35; } } }
    // and it also scores a line along the ground
    }
  u=clamp(u,.001,.999); vec2 cd=(uv-.5); float ca=.0012+uAb*.01; vec3 c=vec3(texture(tC,u+cd*ca).r,texture(tC,u).g,texture(tC,u-cd*ca).b); c*=1.+rim; vec3 bl=texture(tB,u).rgb; c=mix(c,bl/5.,.07)+bl*.012*uGl; c*=uEx*texture(tE,vec2(.5)).r; c*=1.-dot(cd,cd)*.38; c*=vec3(1.045,1.,.915); c=aces(c*1.35); c=mix(c,c*c*(3.-2.*c),.28); c=mix(c*12.92,1.055*pow(max(c,0.),vec3(1./2.4))-.055,step(.0031308,c)); float g=hash1(gl_FragCoord.xy+floor(uFr)*17.)-.5; c+=g*.018; o=vec4(c,1.); }`;
