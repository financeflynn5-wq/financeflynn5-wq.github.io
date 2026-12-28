// What shows through a clear membrane: a loop of DNA, granules, a nucleus, and the
// bacterium that is swallowed on screen and becomes the mitochondria.
import * as THREE from 'three';
import { NOISE } from './body.js';

export class Cell {
  constructor(scene) {
    const g = this.group = new THREE.Group(); scene.add(g); this.u = { uT: { value: 0 }, uG: { value: 0 } };
    const mat = (c, o = {}) => { const { band, ...rest } = o, m = new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.4, clearcoat: 0.5, emissive: c, emissiveIntensity: 0.4, ...rest }); m.onBeforeCompile = s => { Object.assign(s.uniforms, this.u); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vO;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vO=position;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${NOISE}\nvarying vec3 vO;`).replace('#include <map_fragment>', band ? 'float bd=sin(vO.y*34.+3.*vn(vO*9.)); diffuseColor.rgb*=.65+.5*smoothstep(-.2,.5,bd);' : 'diffuseColor.rgb*=.6+.8*fbm(vO*6.);'); }; m.customProgramCacheKey = () => 'cell' + !!band; return m; };
    const pts = []; for (let i = 0; i < 240; i++) { const a = i / 240 * 6.2832, r = 0.32 + 0.12 * Math.sin(a * 7) + 0.07 * Math.sin(a * 17); pts.push(new THREE.Vector3(Math.cos(a) * r + 0.06 * Math.sin(a * 13), 0.22 * Math.sin(a * 5) + 0.1 * Math.sin(a * 19), Math.sin(a) * r + 0.06 * Math.cos(a * 11))); }
    this.dna = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), 700, 0.0135, 8, true), mat(0xffd9a0)); g.add(this.dna);
    this.nuc = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, depthTest: false, uniforms: { c: { value: new THREE.Color(0xa67cf0) } }, vertexShader: 'varying vec3 vN,vV; void main(){ vec4 m=modelViewMatrix*vec4(position,1.); vN=normalMatrix*normal; vV=-m.xyz; gl_Position=projectionMatrix*m; }', fragmentShader: 'uniform vec3 c; varying vec3 vN,vV; void main(){ float f=pow(1.-abs(dot(normalize(vN),normalize(vV))),1.6); gl_FragColor=vec4(c*(.5+f*.9),.22+.65*f); }' })); this.nl = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 24), mat(0xc06a9a)); g.add(this.nuc, this.nl);
    const cap = new THREE.CapsuleGeometry(0.075, 0.19, 10, 24), mm = mat(0xe0703a, { band: 1 }); this.mm = mm;
    this.mito = Array.from({ length: 13 }, (_, i) => { const m = new THREE.Mesh(cap, mm); m.userData = { y: 1 - 2 * (i + 0.5) / 13, a: i * 2.399 + 0.4, s: 0.8 + 0.4 * ((i * 7) % 5) / 5 }; g.add(m); return m; });
    const N = 420, gg = new THREE.SphereGeometry(0.011, 8, 6); this.dots = new THREE.InstancedMesh(gg, mat(0xbfe8c8), N); this.dd = Array.from({ length: N }, () => { const u = Math.random() * 2 - 1, a = Math.random() * 6.28, r = Math.cbrt(Math.random()) * 0.9, q = Math.sqrt(1 - u * u); return [q * Math.cos(a) * r, u * r, q * Math.sin(a) * r, Math.random() * 6.28, 0.5 + Math.random() * 1.3]; }); g.add(this.dots);
    this.kids = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 20, 14), mat(0xb070d8), 32); this.kids.frustumCulled = false; this.kids.renderOrder = 3; scene.add(this.kids);
    this.M = new THREE.Matrix4(); this.dots.frustumCulled = false; g.traverse(o => { o.renderOrder = 3; });
  }
  update(g, K, t) {
    // every daughter cell carries its own copy
    const C = K.cells, grow = C ? THREE.MathUtils.smoothstep(g.div, 0.15, 0.9) * (1 - g.melt) : 0; this.kids.visible = grow > 0.02 && g.alpha < 0.95; if (this.kids.visible) { this.kids.count = C.length; C.forEach((q, i) => { const s = q.r * 0.34 * grow; this.M.makeScale(s, s, s).setPosition(...q.p); this.kids.setMatrixAt(i, this.M); }); this.kids.instanceMatrix.needsUpdate = true; }
    const div = g.div * (1 - g.melt), keep = 1 - THREE.MathUtils.smoothstep(div, 0.02, 0.75), on = g.org > 0.02 || g.nuc > 0.14; this.group.visible = on && g.alpha < 0.97; if (!this.group.visible) return;
    const c = K.at(0.5), R = Math.min(g.w4, g.h4), Lx = g.Lt * 0.5 + R; this.group.position.set(...c.p); this.group.scale.set(Lx, g.h4, g.w4);
    const o = Math.min(1, g.org), inv = 1 - g.nuc * 0.62; this.dna.rotation.set(t * 0.05, t * 0.07, 0.2); this.dna.scale.setScalar(o * keep * inv * (1 + 0.03 * Math.sin(t * 0.8)));
    const nr = 0.36 * g.nuc * keep; this.nuc.visible = this.nl.visible = nr > 0.02; this.nuc.scale.setScalar(nr); this.nl.scale.setScalar(nr * 0.36); const np = [0.08 * Math.sin(t * 0.21), 0.06 * Math.cos(t * 0.17), 0.05 * Math.sin(t * 0.13)]; this.nuc.position.set(...np); this.nl.position.set(np[0] + nr * 0.25, np[1] + nr * 0.2, np[2] + nr * 0.3);
    this.mito.forEach((m, i) => {
      const d = m.userData, r = 0.64 + 0.06 * Math.sin(t * 0.3 + i), q = Math.sqrt(1 - d.y * d.y), a = d.a + t * 0.03; let p = [Math.cos(a) * q * r, d.y * r * 0.92, Math.sin(a) * q * r], s = 0;
      if (i === 0) { const k = g.mito, far = this.late ? 0 : Math.max(0, 1 - k * 1.25); p = [p[0] * (1 - far) + (0.75 + 1.9 * far) * (far > 0 ? 1 : 0) * far + p[0] * far * 0, p[1] * (1 - far) + 0.55 * far, p[2] * (1 - far) + 1.25 * far]; s = THREE.MathUtils.smoothstep(k, 0.02, 0.18); }
      else s = THREE.MathUtils.smoothstep(g.mito, 0.62 + i * 0.02, 0.85 + i * 0.012);
      s *= keep; m.visible = s > 0.01; m.position.set(...p); m.scale.setScalar(s * d.s * (i ? 1 : 1.15)); m.rotation.set(d.a + 0.2 * Math.sin(t * 0.4 + i), a, d.a * 2 + 0.2 * Math.cos(t * 0.3 + i));
    });
    const od = o * keep; this.dots.visible = od > 0.03; if (this.dots.visible) this.dd.forEach((d, i) => { const w = 0.04; this.M.makeScale(d[4] * od, d[4] * od, d[4] * od).setPosition(d[0] + w * Math.sin(t * 0.5 + d[3]), d[1] + w * Math.cos(t * 0.43 + d[3] * 2), d[2] + w * Math.sin(t * 0.37 + d[3] * 3)); this.dots.setMatrixAt(i, this.M); }); this.dots.instanceMatrix.needsUpdate = true;
  }
}
