// One pool of soft particles: dust, sparks, splashes and confetti.
import * as THREE from 'three';
import { U } from './engine.js';
const N = 900, { random } = Math, r = k => (random() - .5) * 2 * k;
export class Fx {
  constructor(root) {
    const g = this.g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(1, 1); g.index = q.index; g.setAttribute('position', q.attributes.position); g.instanceCount = N;
    this.a = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4); this.c = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4); this.e = new THREE.InstancedBufferAttribute(new Float32Array(N * 2), 2); g.setAttribute('aP', this.a); g.setAttribute('aC', this.c); g.setAttribute('aE', this.e);
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uSunCol: U.uSunCol, uSkyLUT: U.uSkyLUT },
      vertexShader: 'attribute vec4 aP; attribute vec4 aC; attribute vec2 aE; varying vec4 vC; varying vec3 vQ; void main(){ vC=aC; vQ=vec3(position.xy*2.,aE.y); vec4 c=viewMatrix*vec4(aP.xyz,1.); vec2 p=position.xy*aP.w; float s=sin(aE.x),k=cos(aE.x); p=mat2(k,s,-s,k)*p; if(aE.y>.5&&aE.y<1.5) p.y*=.55*cos(aE.x*2.3); c.xy+=p; gl_Position=projectionMatrix*c; }',
      fragmentShader: 'varying vec4 vC; varying vec3 vQ; uniform vec3 uSunCol; uniform sampler2D uSkyLUT; void main(){ float r=length(vQ.xy); float a=vC.a; vec3 L=uSunCol*.16+texture2D(uSkyLUT,vec2(.5,.95)).rgb*1.2; vec3 c=vC.rgb*L; if(vQ.z<.5) a*=pow(max(1.-r,0.),1.5); else if(vQ.z>1.5){ a*=smoothstep(1.,.2,r); c=vC.rgb*6.; } if(a<.004) discard; gl_FragColor=vec4(c,a); }' });
    const M = new THREE.Mesh(g, m); M.frustumCulled = false; M.renderOrder = 2000; root.add(M); this.p = Array.from({ length: N }, () => ({ l: 0 })); this.i = 0;
  }
  add(o) { const p = this.p[this.i = (this.i + 1) % N]; Object.assign(p, { g: 0, d: 1, grow: 0, rot: random() * 6, sp: r(2), k: 0 }, o); p.L = p.l; }
  dust(p, n) { for (let i = 0; i < n; i++) this.add({ x: p.x + r(.3), y: p.y + .1, z: p.z + r(.3), vx: r(1.6), vy: random() * .9, vz: r(1.6), s: .35, grow: 1.1, l: .5 + random() * .6, c: [.72, .62, .48], a: .28, d: 2.5 }); }
  spark(p, n) { for (let i = 0; i < n; i++) this.add({ x: p.x, y: p.y, z: p.z, vx: r(4), vy: r(4), vz: r(4), s: .10, l: .3 + random() * .5, c: [1, .72, .25], a: 1, d: 3, g: 4, k: 2 }); }
  splash(p) { for (let i = 0; i < 26; i++) this.add({ x: p.x + r(.2), y: p.y, z: p.z + r(.2), vx: r(2), vy: 2 + random() * 4, vz: r(2), s: .12, l: .5 + random() * .4, c: [.8, .92, 1], a: .7, d: .4, g: 12 }); }
  confetti(p) { const C = [[.9, .2, .14], [.95, .7, .1], [.1, .45, .6], [.95, .92, .85], [.3, .6, .3]]; for (let i = 0; i < 130; i++) this.add({ x: p.x + r(1), y: p.y + 1.2, z: p.z + r(1), vx: r(5), vy: 3 + random() * 5, vz: r(5), s: .17, l: 2.5 + random() * 1.5, c: C[i % 5], a: 1, d: 1.6, g: 5, k: 1, sp: r(9) }); }
  update(dt) { this.p.forEach((p, i) => { if (p.l <= 0) { this.a.setW(i, 0); return; } p.l -= dt; const e = Math.exp(-p.d * dt); p.vx *= e; p.vz *= e; p.vy = p.vy * e - p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.rot += p.sp * dt; p.s += p.grow * dt; const u = Math.max(0, p.l / p.L); this.a.setXYZW(i, p.x, p.y, p.z, p.s); this.c.setXYZW(i, p.c[0], p.c[1], p.c[2], p.a * Math.min(1, u * 2.5)); this.e.setXY(i, p.rot, p.k); }); this.a.needsUpdate = this.c.needsUpdate = this.e.needsUpdate = true; }
}
