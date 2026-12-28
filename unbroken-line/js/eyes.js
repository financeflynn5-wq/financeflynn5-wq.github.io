// A wet eyeball: sclera, fibrous iris with parallax, pupil that can be a slit, lid shade.
import * as THREE from 'three';
import { NOISE } from './body.js';

export class Eyes {
  constructor() {
    this.u = { uIris: { value: new THREE.Color(0x4a2f1a) }, uSclera: { value: new THREE.Color(0xe8e2da) }, uI: { value: new THREE.Vector4(0.5, 0.42, 0, 0) }, uEGlow: { value: 0 } }; // iris radius, pupil fraction, slit, -
    const m = new THREE.MeshPhysicalMaterial({ roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 1.2 });
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, this.u);
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vO; varying vec3 vVo;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vO=position; vVo=(inverse(modelMatrix)*vec4(cameraPosition,1.)).xyz-position;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vO; varying vec3 vVo; uniform vec3 uIris,uSclera; uniform vec4 uI; uniform float uEGlow; ${NOISE}`)
        .replace('#include <map_fragment>', `
        vec3 o=normalize(vO), v=normalize(vVo); float R=uI.x;
        vec2 q=o.xy-v.xy*.16*step(0.,o.z)*smoothstep(R*1.15,0.,length(o.xy)); float r=length(q)/R, a=atan(q.y,q.x);
        float fib=vn(vec3(cos(a)*7.,sin(a)*7.,r*1.6))*.6+vn(vec3(cos(a)*22.,sin(a)*22.,r*3.))*.5;
        vec3 ir=uIris*(.45+1.1*fib)*mix(1.35,.75,smoothstep(.45,1.,r)); ir*=1.-smoothstep(.78,1.,r)*.75;
        float pr=mix(length(q)/R, length(q*vec2(3.2,.85))/R, uI.z); ir*=smoothstep(uI.y-.04,uI.y+.05,pr);
        float vein=smoothstep(.62,.8,vn(o*vec3(9.,26.,9.)))*smoothstep(.55,1.,length(o.xy));
        vec3 sc=uSclera*mix(vec3(1.),vec3(.95,.7,.62),vein*.6+.25*smoothstep(.6,1.,length(o.xy)));
        float front=step(0.,o.z); vec3 c=mix(sc,ir,front*(1.-smoothstep(.94,1.04,r)));
        c*=mix(1.,.45,smoothstep(.05,.75,o.y)); c*=mix(1.,.7,smoothstep(.55,.95,abs(o.x)));
        diffuseColor.rgb=c;`)
        .replace('#include <opaque_fragment>', 'outgoingLight+=uIris*uEGlow*(1.-smoothstep(.9,1.05,r))*smoothstep(uI.y-.04,uI.y+.05,pr); \n#include <opaque_fragment>');
    };
    const g = new THREE.SphereGeometry(1, 48, 32);
    this.group = new THREE.Group();
    this.m = [new THREE.Mesh(g, m), new THREE.Mesh(g, m)]; this.m.forEach(x => { x.renderOrder = 5; x.receiveShadow = true; this.group.add(x); });
    this.mx = new THREE.Matrix4();
  }
  update(E) {
    this.group.visible = !!E; if (!E) return;
    [[E.a, E.ga], [E.b, E.gb]].forEach(([p, g], i) => {
      const z = new THREE.Vector3(...g), y = new THREE.Vector3(...E.U), x = new THREE.Vector3().crossVectors(y, z).normalize(); y.crossVectors(z, x);
      const M = this.m[i]; M.matrixAutoUpdate = false; M.matrix.makeBasis(x.multiplyScalar(E.r), y.multiplyScalar(E.r), z.multiplyScalar(E.r)).setPosition(...p); M.matrixWorldNeedsUpdate = true;
    });
  }
}
