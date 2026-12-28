// Shading models: skin with coloured light wrap, two-lobe hair, velvet, crystals.
import * as THREE from 'three';

export const U = { time: { value: 0 } };

// Small helper around onBeforeCompile: name the chunk to append after, or the whole-line replacements.
export function patch(mat, { uniforms = {}, vPars = '', vBegin = '', vNormal = '', vEnd = '', fPars = '', fColor = '', fRough = '', fNormal = '', fEmissive = '', fEnd = '', direct = '' }) {
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\n' + vPars)
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n' + vNormal)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + vBegin)
      .replace('#include <fog_vertex>', '#include <fog_vertex>\n' + vEnd);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\n' + fPars)
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + fColor)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n' + fRough)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + fNormal)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + fEmissive)
      .replace('#include <opaque_fragment>', fEnd + '\n#include <opaque_fragment>');
    if (direct) s.fragmentShader = s.fragmentShader.replace('#include <lights_physical_pars_fragment>', `#include <lights_physical_pars_fragment>
void RE_Direct_Custom( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {
${direct}
}
#undef RE_Direct
#define RE_Direct RE_Direct_Custom`);
  };
  mat.customProgramCacheKey = () => vPars + vBegin + fPars + fColor + fRough + fNormal + fEmissive + fEnd + direct;
  return mat;
}

export const NOISE = /* glsl */`
float h31(vec3 p){p=fract(p*.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);}
float n3(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),
            mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fbm3(vec3 p){return n3(p)*.5+n3(p*2.03)*.25+n3(p*4.1)*.125+n3(p*8.2)*.0625;}
// bump from a scalar height using screen derivatives
vec3 bumpN(vec3 n,vec3 vp,float h,float s){vec3 dx=dFdx(vp),dy=dFdy(vp);float hx=dFdx(h)*s,hy=dFdy(h)*s;
 vec3 r1=cross(dy,n),r2=cross(n,dx);float det=dot(dx,r1);vec3 g=sign(det)*(hx*r1+hy*r2);return normalize(abs(det)*n-g);}
`;

// Light creeps past the terminator more in red than in blue, which is what makes skin read as skin.
export const SKIN_DIRECT = /* glsl */`
 RE_Direct_Physical(directLight,geometryPosition,geometryNormal,geometryViewDir,geometryClearcoatNormal,material,reflectedLight);
 float nl=dot(geometryNormal,directLight.direction);
 vec3 w=vec3(.42,.17,.09);
 vec3 wrap=clamp((nl+w)/(1.+w),0.,1.);wrap*=mix(vec3(1.),wrap,.35);
 reflectedLight.directDiffuse+=skinW*(wrap-saturate(nl))*directLight.color*BRDF_Lambert(material.diffuseColor);
 vec3 H=normalize(directLight.direction+geometryViewDir);
 float nh=saturate(dot(geometryNormal,H));
 reflectedLight.directSpecular+=saturate(nl)*directLight.color*pow(nh,14.)*.018;`;

export function skinMaterial(extra = {}) {
  const m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.46, specularIntensity: 0.75, sheen: 0.25, sheenRoughness: 0.5, sheenColor: new THREE.Color(0.9, 0.45, 0.32) });
  return patch(m, {
    uniforms: extra.uniforms || {},
    vPars: 'attribute float aoBake;varying float vAO;varying vec3 vB;varying vec3 vBN;' + (extra.vPars || ''),
    vNormal: 'vBN=objectNormal;',
    vBegin: 'vAO=aoBake;vB=position;' + (extra.vBegin || ''),
    fPars: 'varying float vAO;varying vec3 vB;varying vec3 vBN;float skinW=1.;' + NOISE + (extra.fPars || ''),
    fColor: /* glsl */`
      vec3 skin=vec3(.80,.505,.385);
      vec3 q=vB*(${extra.scale || '1.'});
      skin*=.95+.1*fbm3(q*1.3);
      skin=mix(skin,skin*vec3(1.06,.90,.86),smoothstep(.5,.75,n3(q*.55+7.))*.5);
      ${extra.fColor || ''}
      float ao=vAO;
      diffuseColor.rgb=skin*mix(mix(vec3(.45),vec3(.50,.20,.15),skinW),vec3(1.),ao);`,
    fRough: extra.fRough || '',
    fNormal: `{vec3 pq=vB*(${extra.scale || '1.'})*9.;float ph=n3(pq)+.5*n3(pq*2.1);normal=bumpN(normal,-vViewPosition,ph,${extra.pore || '.00006'});}` + (extra.fNormal || ''),
    fEnd: 'outgoingLight*=mix(.55,1.,vAO);' + (extra.fEnd || ''),
    direct: SKIN_DIRECT,
  });
}

// Kajiya-Kay style highlights: a sharp shifted lobe and a coloured secondary lobe.
export const HAIR_DIRECT = /* glsl */`
 float nl=dot(geometryNormal,directLight.direction);
 float diff=clamp((nl+.35)/1.35,0.,1.);
 vec3 T=normalize(hairT);
 vec3 H=normalize(directLight.direction+geometryViewDir);
 float th1=dot(normalize(T+geometryNormal*(.10+hairShift)),H),th2=dot(normalize(T-geometryNormal*(.14-hairShift)),H);
 float s1=pow(sqrt(max(0.,1.-th1*th1)),160.),s2=pow(sqrt(max(0.,1.-th2*th2)),28.);
 float vis=smoothstep(-.25,.35,nl);
 float back=pow(saturate(dot(-directLight.direction,geometryViewDir)),5.);
 reflectedLight.directDiffuse+=diff*directLight.color*BRDF_Lambert(material.diffuseColor);
 reflectedLight.directSpecular+=vis*directLight.color*(s1*(.012+.30*material.diffuseColor)+s2*.42*material.diffuseColor*hairGlint);
 reflectedLight.directSpecular+=back*directLight.color*material.diffuseColor*.35*hairGlint;`;
