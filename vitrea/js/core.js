// Shared state: uniforms every material reads, the GLSL library, and the
// material patcher that gives everything the same sun, shadows, haze and glow.
import * as THREE from 'three';

export const SUN_DIR = new THREE.Vector3(-0.62, 0.50, -0.60).normalize();
export const MOON_DIR = new THREE.Vector3(0.74, 0.52, -0.42).normalize();
export const GLASS_R = 960;

export const U = {
  uTime: { value: 0 },
  uDay: { value: 1 },                     // 1 lamp on, 0 lamp off
  uGlow: { value: 0 },                    // how strongly living things glow
  uLightDir: { value: SUN_DIR.clone() },
  uLightCol: { value: new THREE.Color(1, 1, 1) },
  uCam: { value: new THREE.Vector3() },
  uWind: { value: new THREE.Vector4(0.8, 0.6, 1, 0) }, // dir.xz, strength, phase
  uPush: { value: [0, 1, 2, 3, 4, 5].map(() => new THREE.Vector4(0, -999, 0, 0)) }, // things that part the grass
  uWave: { value: new THREE.Vector4(0, 0, -1, 0) },    // glow ripple: x, z, radius, strength
  uShadow: { value: null },
  uShadowM: { value: [0, 1, 2, 3].map(() => new THREE.Matrix4()) },
  uShadowTexel: { value: new THREE.Vector4(.01, .04, .15, .6) },
  uMapA: { value: null }, uMapB: { value: null }, uMapC: { value: null }, uNrm: { value: null },
  uFogK: { value: 1 },
  uHaze: { value: 1 },
  uLamp: { value: new THREE.Vector4(0, -999, 0, 0) },   // rover headlight position + on
  uLampDir: { value: new THREE.Vector3(0, 0, -1) },
  uCampLit: { value: 0 },
  uOrb: { value: new THREE.Vector4() },                // light from whatever the lifter is holding
};

export const GLSL = /* glsl */`
#define TAU 6.2831853
uniform float uTime,uDay,uGlow,uFogK,uHaze,uCampLit;
uniform vec3 uLightDir,uLightCol,uCam,uLampDir;
uniform vec4 uWind,uWave,uLamp,uShadowTexel,uOrb;
float sat(float x){return clamp(x,0.,1.);}
float h11(float p){p=fract(p*.1031);p*=p+33.33;p*=p+p;return fract(p);}
float h21(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
vec2 h22(vec2 p){vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));q+=dot(q,q.yzx+33.33);return fract((q.xx+q.yz)*q.zy);}
float h31(vec3 p){p=fract(p*.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
float vn3(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fbm2(vec2 p){float a=.5,r=0.;for(int i=0;i<5;i++){r+=a*vn(p);p=mat2(1.6,1.2,-1.2,1.6)*p;a*=.5;}return r;}
float fbm3(vec3 p){float a=.5,r=0.;for(int i=0;i<4;i++){r+=a*vn3(p);p=p.yzx*2.03+1.7;a*=.5;}return r;}
vec3 hue(float t){return .5+.5*cos(TAU*(t+vec3(0.,.33,.67)));}

// ---- sky without the things in it; haze takes its colour from here too
vec3 skyBase(vec3 d){
  float y=d.y, up=sat(y);
  vec3 sun=normalize(vec3(-.62,.50,-.60));
  float az=dot(normalize(d.xz+1e-5),normalize(sun.xz))*.5+.5;
  float sd=max(dot(d,sun),0.);
  vec3 hor=mix(vec3(.44,.40,.58),vec3(1.0,.52,.43),smoothstep(.05,1.,az));
  vec3 mid=mix(vec3(.17,.37,.50),vec3(.44,.46,.52),az*az);
  vec3 zen=vec3(.030,.130,.200);
  vec3 c=mix(hor,mid,smoothstep(.0,.26,up));
  c=mix(c,zen,smoothstep(.10,.92,pow(up,.8)));
  c+=vec3(1.1,.56,.38)*(pow(sd,6.)*.15+pow(sd,48.)*.40);
  c=mix(c,hor*vec3(.80,.74,.78),smoothstep(0.,-.25,y));
  return c;
}
vec3 nightBase(vec3 d){return mix(vec3(.010,.016,.030),vec3(.0035,.006,.013),sat(d.y*1.6))+vec3(.010,.012,.020)*pow(sat(dot(d,normalize(vec3(.74,.52,-.42)))),4.);}
vec3 skyCol(vec3 d){return mix(nightBase(d),skyBase(d),uDay);}

// ---- aerial perspective
vec3 haze(vec3 c,vec3 wp){
  vec3 v=wp-uCam;float L=length(v);vec3 d=v/max(L,1e-4);
  float b=.018,dy=d.y;float hh=exp(-b*max(uCam.y+4.,0.));
  float od=abs(dy)>1e-3?hh*(1.-exp(-b*L*dy))/(b*dy):hh*L;
  float k=(L*.00050+od*.00090)*uFogK*mix(.55,1.,uDay);
  k*=smoothstep(4.,90.,L);
  float f=1.-exp(-k);
  vec3 fd=normalize(vec3(d.x,max(d.y*.5,.0)+.015,d.z));
  vec3 fc=skyCol(fd);
  // near haze is cooler than far haze, so depth reads as colour and not only as contrast
  fc=mix(fc*vec3(.80,.94,1.10),fc,sat(k*1.3));
  return mix(c,fc,f);
}
`;

const SHADOW = /* glsl */`
uniform highp sampler2DShadow uShadow;
uniform mat4 uShadowM[4];
uniform sampler2D uMapA,uMapB;
vec2 mapUV(vec3 p){return (p.xz+1024.)/2048.;}
float casc(vec3 wp,int i,float rad,float rot,int taps){
  vec4 q=uShadowM[i]*vec4(wp,1.);float s=0.;
  vec2 o=vec2(float(i&1),float(i>>1))*.5;
  for(int k=0;k<taps;k++){float r=sqrt((float(k)+.5)/float(taps)),a=float(k)*2.39996+rot;
    vec2 uv=clamp(q.xy+vec2(cos(a),sin(a))*r*rad,vec2(.0006),vec2(.9994));
    s+=texture(uShadow,vec3(o+uv*.5,q.z));}
  return s/float(taps);
}
bool inC(vec3 wp,int i,float m){vec4 q=uShadowM[i]*vec4(wp,1.);vec2 a=abs(q.xy-.5);return max(a.x,a.y)<.5-m;}
// n: geometric normal in world space, g: height of the point above the ground (terrain passes 0 and uses its own soft map)
float sunShadow(vec3 wp,vec3 n,float ground,vec2 frag){
  float rot=fract(52.9829189*fract(dot(frag,vec2(.06711056,.00583715))))*TAU;
  float nl=1.-sat(dot(n,uLightDir));float s=1.; if(ground<-.5) wp+=uLightDir*1.1;
  if(inC(wp,0,.02)) s=casc(wp+n*uShadowTexel.x*(1.+2.5*nl),0,.0016,rot,10);
  else if(inC(wp,1,.02)) s=casc(wp+n*uShadowTexel.y*(1.+2.5*nl),1,.0013,rot,8);
  else if(inC(wp,2,.02)) s=casc(wp+n*uShadowTexel.z*(1.+2.*nl),2,.0011,rot,6);
  else s=casc(wp+n*uShadowTexel.w*(1.+2.*nl),3,.0007,rot,4);
  vec4 A=texture2D(uMapA,mapUV(wp));
  if(ground<.5){float top=mix(A.a,A.b,step(.5,uDay))*204.;s*=smoothstep(-1.5,3.,ground<-.5?99.:wp.y-gHeight(wp.xz)-top);}
  return s;
}
// slow drifting condensation overhead
float cloudShade(vec3 wp){vec2 p=wp.xz-uLightDir.xz/uLightDir.y*wp.y;float n=fbm2(p*.0042+uTime*vec2(.006,.004));return mix(1.,mix(.42,1.,smoothstep(.36,.54,n)),uDay);}
`;

const GH = /* glsl */`
uniform highp sampler2D uNrm;
float gHeight(vec2 p){return texture2D(uNrm,(p+1024.)/2048.).b;}
`;

export const HGLSL = GH;

let keyN = 0;
/**
 * Patch a built-in material. Options (all GLSL strings unless noted):
 *  vpars, vert (edits `transformed`, `objectNormal` is under vnorm), vnorm, vend
 *  fpars, color (edits diffuseColor.rgb), normal (edits `normal`, view space), rough (edits roughnessFactor),
 *  metal, emissive (adds to totalEmissiveRadiance), trans (vec3 expression: light through the leaf), end
 *  terrain (bool) uses the terrain's own soft shadow map, uniforms (object)
 */
export function W(mat, o = {}) {
  const key = 'v' + (o.key ?? ++keyN);
  mat.customProgramCacheKey = () => key;
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U, o.uniforms || {});
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\n${GLSL}\nuniform vec4 uPush[6];\nvarying vec3 vWPos;\nvarying vec3 vWN;\n${o.vpars || ''}`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n${o.vnorm || ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${o.vert || ''}`)
      .replace('#include <project_vertex>', `
        vec4 wpv=vec4(transformed,1.); vec3 wnv=objectNormal;
        #ifdef USE_INSTANCING
          wpv=instanceMatrix*wpv; wnv=mat3(instanceMatrix)*wnv;
        #endif
        wpv=modelMatrix*wpv; wnv=mat3(modelMatrix)*wnv;
        #ifdef USE_SKINNING
          wnv=mat3(modelMatrix)*objectNormal;
        #endif
        ${o.vworld || ''}
        vWPos=wpv.xyz; vWN=wnv;
        vec4 mvPosition=viewMatrix*wpv; gl_Position=projectionMatrix*mvPosition;
        ${o.vend || ''}`);
    let f = s.fragmentShader
      .replace('#include <common>', `#include <common>\n${GLSL}\n${GH}\n${SHADOW}\nvarying vec3 vWPos;\nvarying vec3 vWN;\nfloat gSh;vec3 gWN;\n${o.fpars || ''}`)
      .replace('#include <map_fragment>', `#include <map_fragment>\n gWN=normalize(vWN)*(gl_FrontFacing?1.:-1.);\n${o.color || ''}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${o.rough || ''}`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>\n${o.metal || ''}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${o.normal || ''}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${o.emissive || ''}`)
      .replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin.replace(
        'getDirectionalLightInfo( directionalLight, directLight );',
        `getDirectionalLightInfo( directionalLight, directLight );
         gSh=sunShadow(vWPos,gWN,${o.terrain ? '1.' : (o.noground ? '-1.' : '0.')},gl_FragCoord.xy)*cloudShade(vWPos);
         ${o.terrain ? 'gSh*=gTerrSun;' : ''}
         directLight.color*=gSh;`))
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        { vec3 Vw=normalize(uCam-vWPos); vec4 B=texture2D(uMapB,mapUV(vWPos));
          float ao=${o.terrain ? 'gTerrAO' : 'mix(B.r,1.,smoothstep(0.,26.,vWPos.y-gHeight(vWPos.xz)))'};
          reflectedLight.indirectDiffuse*=ao*ao; reflectedLight.indirectSpecular*=ao;
          ${o.trans ? `{ vec3 tr=${o.trans}; float bk=pow(sat(dot(-Vw,uLightDir)),3.); float wr=sat(dot(-gWN,uLightDir)*.6+.4);
             reflectedLight.directDiffuse+=uLightCol*gSh*tr*(wr*.30+bk*.85)*RECIPROCAL_PI; }` : ''}
          if(uOrb.w>0.){ vec3 l=uOrb.xyz-vWPos; float r2=dot(l,l); if(r2<64.) reflectedLight.directDiffuse+=diffuseColor.rgb*vec3(.10,1.,.82)*uOrb.w*.9*(.45+.55*sat(dot(gWN,l)/sqrt(r2+.01)))/(.35+r2)*smoothstep(64.,20.,r2)*(.18+.82*smoothstep(.02,.30,r2)); }
          // rover headlights: two cones from one uniform
          if(uLamp.w>0.){ vec3 l=uLamp.xyz-vWPos; float r=length(l); l/=r; float c=dot(-l,uLampDir);
            float a=smoothstep(.80,.97,c)*uLamp.w/(1.+r*r*.012)*smoothstep(130.,60.,r); vec3 nn=inverseTransformDirection(normal,viewMatrix);
            reflectedLight.directDiffuse+=diffuseColor.rgb*vec3(1.,.93,.80)*a*sat(dot(nn,l)*.8+.2); }
          ${o.camp === false ? '' : `if(uCampLit>0.){ vec3 l=vec3(-38.,38.,350.)-vWPos; float r=length(l); reflectedLight.directDiffuse+=diffuseColor.rgb*vec3(1.,.62,.30)*uCampLit*sat(dot(gWN,l/r)*.6+.4)/(1.+r*r*.012); }`}
        }`)
      .replace('#include <fog_fragment>', `${o.end || ''}\n gl_FragColor.rgb=haze(gl_FragColor.rgb,vWPos);`);
    s.fragmentShader = f;
  };
  return mat;
}

/** Depth-only twin of a patched material for the shadow passes. Reuses the vertex edits. */
export function depthOf(o = {}, extra = {}) {
  const m = new THREE.MeshBasicMaterial({ colorWrite: false, side: extra.side ?? THREE.DoubleSide });
  const key = 'd' + (o.key ?? ++keyN);
  m.customProgramCacheKey = () => key;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U, o.uniforms || {});
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\n${GLSL}\nuniform vec4 uPush[6];\nvarying vec3 vWPos;varying vec3 vWN;\n${o.vpars || ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n vec3 objectNormal=normal;\n${o.vert || ''}`)
      .replace('#include <project_vertex>', `
        vec4 wpv=vec4(transformed,1.); vec3 wnv=vec3(0.,1.,0.);
        #ifdef USE_INSTANCING
          wpv=instanceMatrix*wpv;
        #endif
        wpv=modelMatrix*wpv;
        ${o.vworld || ''}
        vWPos=wpv.xyz;vWN=wnv;
        vec4 mvPosition=viewMatrix*wpv; gl_Position=projectionMatrix*mvPosition;
        ${o.vend || ''}`);
    if (extra.discard) s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\n${GLSL}\nvarying vec3 vWPos;varying vec3 vWN;\n${o.fpars || ''}`)
      .replace('#include <map_fragment>', extra.discard);
  };
  return m;
}

export const casters = [];
/** Register a mesh as a shadow caster. far: also baked into the static whole-world cascade. */
export function cast(mesh, depthMat, { far = false, nearOnly = false } = {}) {
  mesh.userData.depthMat = depthMat || sharedDepth;
  mesh.userData.far = far; mesh.userData.nearOnly = nearOnly;
  mesh.layers.enable(1);
  casters.push(mesh);
  return mesh;
}
export const sharedDepth = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide });

export const rng = (seed) => { let s = seed >>> 0 || 1; return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
export const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
export const dampAngle = (a, b, k, dt) => { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI; return a + d * (1 - Math.exp(-k * dt)); };

export async function fetchBytes(url, onBytes) {
  const r = await fetch(url); if (!r.ok) throw new Error(url + ' ' + r.status);
  const rd = r.body.getReader(), parts = []; let n = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); n += value.length; onBytes && onBytes(value.length); }
  const out = new Uint8Array(n); let p = 0; for (const c of parts) { out.set(c, p); p += c.length; } return out;
}
const stream = async (u8, kind) => new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(new DecompressionStream(kind))).arrayBuffer());
/** the baked maps travel as greyscale PNGs; read them by hand so no colour management can touch a byte */
async function unpng(u8) {
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength), w = dv.getUint32(16), h = dv.getUint32(20), idat = []; for (let p = 8; p < u8.length;) { const n = dv.getUint32(p), t = String.fromCharCode(...u8.subarray(p + 4, p + 8)); if (t === 'IDAT') idat.push(u8.subarray(p + 8, p + 8 + n)); p += n + 12; }
  const z = await stream(idat.length > 1 ? await new Blob(idat).arrayBuffer() : idat[0], 'deflate'), o = new Uint8Array(w * h); for (let y = 0; y < h; y++) o.set(z.subarray(y * (w + 1) + 1, (y + 1) * (w + 1)), y * w); const len = new DataView(o.buffer).getUint32(0, true); return o.slice(4, 4 + len);
}
export async function gunzip(u8) {
  if (u8[0] === 0x89 && u8[1] === 0x50) return unpng(u8);
  if (u8[0] !== 0x1f || u8[1] !== 0x8b) return u8; // some hosts already unwrap it
  return stream(u8, 'gzip');
}
