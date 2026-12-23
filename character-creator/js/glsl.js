// Shared GLSL: skinning, lights, soft shadows, environment lighting, BRDF pieces.
export const NL = 3;

export const VERT_COMMON = /* glsl */`
precision highp float; precision highp int; precision highp sampler2D; precision highp sampler3D;
uniform highp sampler2D boneTex;
mat4 boneM(int i){ vec4 a=texelFetch(boneTex,ivec2(0,i),0),b=texelFetch(boneTex,ivec2(1,i),0),c=texelFetch(boneTex,ivec2(2,i),0);
  return mat4(a.x,b.x,c.x,0., a.y,b.y,c.y,0., a.z,b.z,c.z,0., a.w,b.w,c.w,1.); }
mat4 skinM(vec4 ji, vec4 jw){ ivec4 j=ivec4(ji+.5); jw/=dot(jw,vec4(1.)); return boneM(j.x)*jw.x+boneM(j.y)*jw.y+boneM(j.z)*jw.z+boneM(j.w)*jw.w; }
`;

export const FRAG_OUT = /* glsl */`
precision highp float; precision highp int; precision highp sampler2D; precision highp sampler3D;
layout(location=0) out highp vec4 oIrr;   // diffuse irradiance that gets scattered, a = coverage
layout(location=1) out highp vec4 oCol;   // everything that is not scattered
layout(location=2) out highp vec4 oAlb;   // sqrt(albedo), a = scatter mask
`;

export const LIGHTING = /* glsl */`
#define PI 3.14159265
#define NL ${NL}
uniform vec3 camPos; uniform float frame;
uniform vec3 lDir[NL], lCol[NL]; uniform vec4 lPar[NL];           // xyz: toward light. lPar: angular size, world depth range, texel world size, softness(cm per cm)
uniform mat4 lMat[NL]; uniform sampler2D lMap0, lMap1, lMap2; uniform float lOn[NL];
uniform vec3 sh[9]; uniform sampler2D envMap; uniform float envGain, envRot, exposureK;
uniform sampler3D hairVol; uniform vec3 hvMin, hvInv; uniform float hvOn; uniform mat4 headInv;

#ifdef HAIRPASS
#define NBL 5
#define NTP 6
#else
#define NBL NBLOCK
#define NTP NTAP
#endif
float ign(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }
vec2 vogel(int i,int n,float phi){ float r=sqrt((float(i)+.5)/float(n)),t=float(i)*2.39996323+phi; return r*vec2(cos(t),sin(t)); }
vec2 lTap(int k, vec2 uv){ return k==0?textureLod(lMap0,uv,0.).rg : k==1?textureLod(lMap1,uv,0.).rg : textureLod(lMap2,uv,0.).rg; }

// returns soft visibility; hair is treated as an absorbing volume instead of a hard blocker
float shadowK(int k, vec3 p, vec3 n, float bias, float hairK, float hairBias){
  if(lOn[k]<.5) return 0.;
  vec4 q=lMat[k]*vec4(p+n*bias*1.2,1.); vec3 s=q.xyz*.5+.5; if(any(lessThan(s.xy,vec2(0.002)))||any(greaterThan(s.xy,vec2(.998)))) return 1.; s.z=min(s.z,.9995); vec2 eg=abs(s.xy-.5); float edge=smoothstep(.40,.495,max(eg.x,eg.y));
  float R=lPar[k].y, tw=lPar[k].z; float phi=ign(gl_FragCoord.xy+5.588238*mod(frame,64.))*6.2831853; float b=bias/R;
  // receiver plane: how fast this surface's own depth changes across the filter
  mat3 lm=mat3(lMat[k]); vec3 lx=normalize(vec3(lm[0].x,lm[1].x,lm[2].x)),ly=normalize(vec3(lm[0].y,lm[1].y,lm[2].y)); float nz=max(abs(dot(n,lDir[k])),.12); vec2 pl=vec2(dot(n,lx),dot(n,ly))/nz*(SMR*tw)/R;
  float soft=lPar[k].w, zs=0., cnt=0.; float sr=clamp(4.*soft/tw*.6,2.,26.)/SMR;
  for(int i=0;i<NBL;i++){ vec2 o=vogel(i,NBL,phi)*sr; float d=lTap(k,s.xy+o).r, z=s.z+min(dot(pl,o),0.); if(d<z-b){ zs+=d; cnt+=1.; } }
  // loose hair throws a broken, blurry shadow: many thin strands at different heights, never one sharp outline
  float zh=0., ch=0., srH=clamp(2.4*max(soft,.12)/tw,3.,26.)/SMR; for(int i=0;i<NTP/2;i++){ float hz=(s.z-lTap(k,s.xy+vogel(i,NTP/2,phi+.9)*srH).g)*R-hairBias; if(hz>0.){ zh+=hz; ch+=1.; } }
  float pen = cnt>0. ? clamp((s.z-zs/cnt)*R*soft/tw,1.1,30.) : 1.6; pen/=SMR;
  float penH=ch>0.?clamp(zh/ch*max(soft,.12)/tw,3.,30.)/SMR:pen; bool two=penH>pen*1.3; float vis=0.;
  for(int i=0;i<NTP;i++){ vec2 of=vogel(i,NTP,phi+1.7)*pen; vec2 d=lTap(k,s.xy+of); float z=s.z+min(dot(pl,of),0.); float o=(cnt>0.&&d.r<z-b)?0.:1.; float hz=(s.z-(two?lTap(k,s.xy+vogel(i,NTP,phi+1.7)*penH).g:d.g))*R-hairBias; o*=hz>0.?exp(-min(hz*hairK,5.5)):1.; vis+=o; }
  return mix(vis/float(NTP),1.,edge);
}
vec3 envDir(vec3 d){ float c=cos(envRot),s=sin(envRot); return vec3(c*d.x+s*d.z,d.y,-s*d.x+c*d.z); }
vec3 envL(vec3 d, float rough){ d=envDir(d); vec2 uv=vec2(atan(d.x,d.z)/(2.*PI)+.5,acos(clamp(d.y,-1.,1.))/PI); float l=clamp(rough,0.,1.)*5.; return textureLod(envMap,uv,l).rgb*envGain; }
vec3 irrad(vec3 n){ n=envDir(n); float x=n.x,y=n.y,z=n.z;
  return max(vec3(0.),sh[0]*.282095+sh[1]*.488603*y+sh[2]*.488603*z+sh[3]*.488603*x+sh[4]*1.092548*x*y+sh[5]*1.092548*y*z+sh[6]*.315392*(3.*z*z-1.)+sh[7]*1.092548*x*z+sh[8]*.546274*(x*x-y*y))*envGain; }
float hairOcc(vec3 wp){ if(hvOn<.5) return 1.; vec3 q=((headInv*vec4(wp,1.)).xyz-hvMin)*hvInv; if(any(lessThan(q,vec3(0.)))||any(greaterThan(q,vec3(1.)))) return 1.; return texture(hairVol,q).r; }
float pow5(float x){ float y=x*x; return y*y*x; }
float D_GGX(float a,float nh){ float a2=a*a,d=(nh*a2-nh)*nh+1.; return a2/(PI*d*d); }
float V_GGX(float a,float nv,float nl){ float a2=a*a; return .5/(nl*sqrt(nv*nv*(1.-a2)+a2)+nv*sqrt(nl*nl*(1.-a2)+a2)+1e-5); }
vec2 dfg(float r,float nv){ vec4 c0=vec4(-1.,-.0275,-.572,.022),c1=vec4(1.,.0425,1.04,-.04); vec4 q=r*c0+c1; float a=min(q.x*q.x,exp2(-9.28*nv))*q.x+q.y; return vec2(-1.04,1.04)*a+q.zw; }
float specOcc(float ao,float nv,float r){ return clamp(pow(nv+ao,exp2(-16.*r-1.))-1.+ao,0.,1.); }
vec3 aoColor(float ao, vec3 alb){ vec3 a=2.0404*alb-.3324,b=-4.7951*alb+.6417,c=2.7552*alb+.6903; return max(vec3(ao),((ao*a+b)*ao+c)*ao); }
// Mikkelsen surface-gradient bump from height derivatives given in uv space
vec3 bumpUV(vec3 p, vec3 N, vec2 uv, vec2 dh){ vec3 dx=dFdx(p),dy=dFdy(p); vec2 ux=dFdx(uv),uy=dFdy(uv); float hx=dot(dh,ux),hy=dot(dh,uy); vec3 r1=cross(dy,N),r2=cross(N,dx); float det=dot(dx,r1); vec3 g=sign(det)*(hx*r1+hy*r2),q=abs(det)*N-g; float l=dot(q,q); return l>1e-24?q/sqrt(l):N; }
vec3 sq(vec3 x){return x*x;}
`;

// Tileable scan detail for neck, hands and body, projected from three sides in rest space
export const TILE = /* glsl */`
uniform sampler2D skinTile;
vec3 triW(vec3 n){ vec3 w=pow(abs(n),vec3(4.)); return w/(w.x+w.y+w.z); }
vec3 tile3(vec3 p, vec3 n, float s){ vec3 w=triW(n); return texture(skinTile,p.zy*s).rgb*w.x+texture(skinTile,p.xz*s+.37).rgb*w.y+texture(skinTile,p.xy*s+.71).rgb*w.z-.5; }
vec3 bumpTri(vec3 rp, vec3 rn, vec3 N, vec3 wp, float s, float amp){ // screen-space derivative of the projected height
  float e=.5; vec3 dpx=dFdx(rp),dpy=dFdy(rp); float h0=tile3(rp,rn,s).r; float hx=tile3(rp+dpx*e,rn,s).r-h0, hy=tile3(rp+dpy*e,rn,s).r-h0; hx*=amp/e; hy*=amp/e;
  vec3 dx=dFdx(wp),dy=dFdy(wp),r1=cross(dy,N),r2=cross(N,dx); float det=dot(dx,r1); vec3 g=sign(det)*(hx*r1+hy*r2),q=abs(det)*N-g; float l=dot(q,q); return l>1e-24?q/sqrt(l):N; }
`;

export const NOISE = /* glsl */`
float h31(vec3 p){ p=fract(p*vec3(.1031,.1030,.0973)); p+=dot(p,p.yxz+33.33); return fract((p.x+p.y)*p.z); }
vec3 h33(vec3 p){ p=fract(p*vec3(.1031,.1030,.0973)); p+=dot(p,p.yxz+33.33); return fract((p.xxy+p.yxx)*p.zyx); }
float vn(vec3 p){ vec3 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z); }
float fbm(vec3 p){ return vn(p)*.5+vn(p*2.03+7.1)*.25+vn(p*4.1+3.3)*.125+vn(p*8.2+1.7)*.0625; }
`;
