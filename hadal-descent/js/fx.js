// Atmosphere: surface, light shafts, marine snow, particles, post-processing
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { U } from './world.js';
import { GLSL_NOISE } from './util.js';

// ---------- water surface seen from below ----------
export function buildSurface(scene) {
  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime: U.time, uFade: { value: 1 }, uCam: { value: new THREE.Vector3() } },
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: `varying vec3 vW; void main(){ vec4 w=modelMatrix*vec4(position,1.0); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `uniform float uTime; uniform float uFade; uniform vec3 uCam; varying vec3 vW; ${GLSL_NOISE}
      void main(){
        vec3 V = normalize(vW-uCam);
        float up = clamp(V.y,0.0,1.0);
        vec2 p = vW.xz*0.05;
        float n = vnoise(p*3.0+uTime*0.15)*0.6 + vnoise(p*7.0-uTime*0.25)*0.4;
        float c = causticF(mod(vW.xz*0.04,6.2831)-250.0, uTime*0.6);
        float window = smoothstep(0.55,0.95,up);               // Snell's window
        vec3 deep = vec3(0.05,0.35,0.42);
        vec3 sky = vec3(0.75,0.95,1.0);
        vec3 col = mix(deep*(0.7+0.6*n), sky*(0.85+0.3*n), window);
        col += c*0.35*window;
        float d = length(vW.xz-uCam.xz);
        float a = mix(0.95, 0.0, smoothstep(120.0,420.0,d));
        gl_FragColor = vec4(col*1.3, a*uFade);
      }`,
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1400, 1400, 1, 1), mat);
  m.rotation.x = -Math.PI / 2; m.position.y = 0; m.renderOrder = -1; m.frustumCulled = false;
  scene.add(m);
  return { mesh: m, mat };
}

// ---------- light shafts ----------
export function buildGodRays(scene) {
  const g = new THREE.CylinderGeometry(2.5, 9, 140, 16, 1, true); g.translate(0, -70, 0);
  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime: U.time, uI: { value: 1 }, uCam: { value: new THREE.Vector3() } },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: `varying vec2 vUv; varying vec3 vN; varying vec3 vW; void main(){ vUv=uv; vec4 w=modelMatrix*vec4(position,1.0); vW=w.xyz; vN=normalize(mat3(modelMatrix)*normal); gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `uniform float uTime; uniform float uI; uniform vec3 uCam; varying vec2 vUv; varying vec3 vN; varying vec3 vW;
      void main(){
        vec3 V=normalize(uCam-vW);
        float f = pow(abs(dot(normalize(vN),V)),1.6);
        float stripes = 0.6+0.4*sin(vUv.x*40.0+uTime*0.7)*sin(vUv.x*17.0-uTime*0.4);
        float a = pow(vUv.y,2.2)*f*stripes;
        float d = length(vW-uCam); a *= smoothstep(4.0,25.0,d)*(1.0-smoothstep(120.0,260.0,d));
        gl_FragColor=vec4(vec3(0.65,0.92,1.0)*a*0.085*uI,1.0);
      }`,
  });
  const group = new THREE.Group(); const rays = [];
  for (let i = 0; i < 26; i++) {
    const m = new THREE.Mesh(g, mat);
    m.userData = { ox: (Math.random() - 0.5) * 300, oz: (Math.random() - 0.5) * 300, s: 0.6 + Math.random() * 1.4, ph: Math.random() * 6 };
    m.frustumCulled = false; group.add(m); rays.push(m);
  }
  scene.add(group);
  return {
    mat, update(cam, t, intensity) {
      mat.uniforms.uI.value = intensity; mat.uniforms.uCam.value.copy(cam.position);
      group.visible = intensity > 0.01;
      for (const m of rays) {
        const u = m.userData; const S = 300;
        const x = cam.position.x + ((((u.ox - cam.position.x) % S) + S * 1.5) % S - S / 2);
        const z = cam.position.z + ((((u.oz - cam.position.z) % S) + S * 1.5) % S - S / 2);
        m.position.set(x, 0, z);
        m.rotation.set(0.28 + Math.sin(t * 0.1 + u.ph) * 0.04, 0, 0.18 + Math.cos(t * 0.13 + u.ph) * 0.04);
        m.scale.set(u.s, 1, u.s);
      }
    },
  };
}

// ---------- marine snow (lit by headlights) ----------
export function buildSnow(scene) {
  const N = 6000, B = 110;
  const pos = new Float32Array(N * 3), rnd = new Float32Array(N);
  for (let i = 0; i < N; i++) { pos[i * 3] = Math.random() * B; pos[i * 3 + 1] = Math.random() * B; pos[i * 3 + 2] = Math.random() * B; rnd[i] = Math.random(); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('rnd', new THREE.BufferAttribute(rnd, 1));
  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime: U.time, uCam: { value: new THREE.Vector3() }, uSub: { value: new THREE.Vector3() }, uDir: { value: new THREE.Vector3(0, 0, -1) }, uLight: { value: 1 }, uAmb: { value: 1 }, uTint: { value: new THREE.Color(0.7, 0.9, 1) }, uPR: { value: 1 } },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `uniform float uTime; uniform vec3 uCam; uniform vec3 uSub; uniform vec3 uDir; uniform float uLight; uniform float uAmb; uniform float uPR; attribute float rnd; varying float vB;
      void main(){
        float B=${B.toFixed(1)};
        vec3 p = position + vec3(sin(uTime*0.2+rnd*20.0)*2.0, -uTime*(0.25+rnd*0.3), cos(uTime*0.17+rnd*13.0)*2.0);
        p = mod(p - uCam + B*0.5, B) - B*0.5 + uCam;
        vec3 d = p-uSub; float dl=length(d);
        float cone = smoothstep(0.82,0.97,dot(d/max(dl,0.001),uDir)) * (1.0-smoothstep(10.0,60.0,dl)) * smoothstep(3.0,8.0,dl) * uLight;
        vB = 0.06*uAmb + cone*0.55;
        vec4 mv = viewMatrix*vec4(p,1.0);
        float dist=-mv.z; vB *= smoothstep(1.0,4.0,dist)*(1.0-smoothstep(35.0,55.0,dist));
        gl_PointSize = (0.9+rnd*1.6)*uPR*(70.0/max(dist,1.0));
        gl_Position = projectionMatrix*mv;
      }`,
    fragmentShader: `uniform vec3 uTint; varying float vB; void main(){ vec2 c=gl_PointCoord-0.5; float a=1.0-smoothstep(0.1,0.5,length(c)); gl_FragColor=vec4(uTint*vB*a,1.0); }`,
  });
  const pts = new THREE.Points(g, mat); pts.frustumCulled = false; scene.add(pts);
  return { mat };
}

// ---------- particle pools ----------
export class Particles {
  constructor(scene, N, additive, mode = 0) {
    this.N = N; this.i = 0;
    this.pos = new Float32Array(N * 3); this.col = new Float32Array(N * 3); this.size = new Float32Array(N); this.alpha = new Float32Array(N);
    this.vel = new Float32Array(N * 3); this.life = new Float32Array(N); this.max = new Float32Array(N); this.drag = new Float32Array(N); this.buoy = new Float32Array(N); this.grow = new Float32Array(N); this.s0 = new Float32Array(N);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('size', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('alpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    this.geo = g;
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uPR: { value: 1 } },
      transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      vertexShader: `uniform float uPR; attribute vec3 color; attribute float size; attribute float alpha; varying vec3 vC; varying float vA;
        void main(){ vC=color; vA=alpha; vec4 mv=modelViewMatrix*vec4(position,1.0); gl_PointSize=size*uPR*(300.0/max(-mv.z,0.5)); gl_Position=projectionMatrix*mv; }`,
      fragmentShader: mode === 1
        ? `varying vec3 vC; varying float vA; void main(){ vec2 c=gl_PointCoord-0.5; float r=length(c); if(r>0.5) discard; float ring=smoothstep(0.32,0.48,r)*(1.0-smoothstep(0.45,0.5,r)); float hl=1.0-smoothstep(0.0,0.18,length(c-vec2(-0.15,0.15))); gl_FragColor=vec4(vC*(0.7+hl), (ring*0.8+hl*0.9+0.08)*vA); }`
        : `varying vec3 vC; varying float vA; void main(){ vec2 c=gl_PointCoord-0.5; float r=length(c); float a=1.0-smoothstep(0.0,0.5,r); a*=a; gl_FragColor=vec4(vC*a*vA, ${additive ? '1.0' : 'a*vA'}); }`,
    });
    this.points = new THREE.Points(g, this.mat); this.points.frustumCulled = false;
    scene.add(this.points);
  }
  emit(p, v, color, size, life, o = {}) {
    const i = this.i; this.i = (this.i + 1) % this.N;
    this.pos[i * 3] = p.x; this.pos[i * 3 + 1] = p.y; this.pos[i * 3 + 2] = p.z;
    this.vel[i * 3] = v.x; this.vel[i * 3 + 1] = v.y; this.vel[i * 3 + 2] = v.z;
    this.col[i * 3] = color.r; this.col[i * 3 + 1] = color.g; this.col[i * 3 + 2] = color.b;
    this.size[i] = size; this.s0[i] = size; this.life[i] = life; this.max[i] = life; this.alpha[i] = 1;
    this.drag[i] = o.drag ?? 1.5; this.buoy[i] = o.buoy ?? 0; this.grow[i] = o.grow ?? 0;
  }
  update(dt) {
    const { pos, vel, life, max, alpha, size } = this;
    for (let i = 0; i < this.N; i++) {
      if (life[i] <= 0) { if (alpha[i] !== 0) { alpha[i] = 0; size[i] = 0; } continue; }
      life[i] -= dt;
      const k = Math.exp(-this.drag[i] * dt);
      vel[i * 3] *= k; vel[i * 3 + 1] = vel[i * 3 + 1] * k + this.buoy[i] * dt; vel[i * 3 + 2] *= k;
      pos[i * 3] += vel[i * 3] * dt; pos[i * 3 + 1] += vel[i * 3 + 1] * dt; pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
      if (pos[i * 3 + 1] > -0.5) life[i] = 0;
      const t = 1 - life[i] / max[i];
      alpha[i] = t < 0.1 ? t / 0.1 : 1 - (t - 0.1) / 0.9;
      size[i] = this.s0[i] * (1 + this.grow[i] * t);
    }
    for (const k of ['position', 'color', 'size', 'alpha']) this.geo.attributes[k].needsUpdate = true;
  }
}

// ---------- post processing ----------
const UnderwaterShader = {
  uniforms: {
    tDiffuse: { value: null }, uTime: { value: 0 }, uDamage: { value: 0 }, uWarn: { value: 0 }, uFade: { value: 0 },
    uTint: { value: new THREE.Color(1, 1, 1) }, uAberr: { value: 1 }, uFlash: { value: 0 }, uRes: { value: new THREE.Vector2(1, 1) }, uDistort: { value: 1 },
  },
  vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
  fragmentShader: `uniform sampler2D tDiffuse; uniform float uTime; uniform float uDamage; uniform float uWarn; uniform float uFade; uniform vec3 uTint; uniform float uAberr; uniform float uFlash; uniform vec2 uRes; uniform float uDistort; varying vec2 vUv;
    float hash(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
    void main(){
      vec2 uv=vUv;
      vec2 w = vec2(sin(uv.y*18.0+uTime*1.3), cos(uv.x*14.0+uTime*1.1))*0.0013*uDistort;
      uv += w;
      vec2 c = uv-0.5; float r2=dot(c,c);
      float ab = (0.0008+r2*0.0055)*uAberr + uDamage*0.01;
      vec3 col;
      col.r = texture2D(tDiffuse, uv + c*ab).r;
      col.g = texture2D(tDiffuse, uv).g;
      col.b = texture2D(tDiffuse, uv - c*ab).b;
      if (any(isnan(col)) || any(isinf(col))) col = vec3(0.0);
      col = clamp(col, 0.0, 30.0);
      col *= uTint;
      // vignette
      float v = 1.0 - smoothstep(0.18,0.85,r2*1.6); col *= mix(0.35,1.0,v);
      // damage / warning red edges
      float edge = smoothstep(0.3,0.95,r2*1.6);
      col = mix(col, vec3(0.85,0.05,0.04), edge*clamp(uDamage,0.0,1.0)*0.55);
      col = mix(col, vec3(0.8,0.1,0.02), edge*uWarn*(0.35+0.25*sin(uTime*9.0)));
      // grain
      col += (hash(uv*uRes+fract(uTime*7.0))-0.5)*0.018;
      col += vec3(uFlash);
      col = mix(col, vec3(0.0), uFade);
      gl_FragColor=vec4(col,1.0);
    }`,
};

export function buildComposer(renderer, scene, camera) {
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  // sanitise HDR before bloom: finite, non-negative, opaque alpha
  composer.addPass(new ShaderPass({
    uniforms: { tDiffuse: { value: null } },
    vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
    fragmentShader: `uniform sampler2D tDiffuse; varying vec2 vUv; void main(){ vec3 c=texture2D(tDiffuse,vUv).rgb; if(any(isnan(c))||any(isinf(c))) c=vec3(0.0); gl_FragColor=vec4(clamp(c,0.0,24.0),1.0); }`,
  }));
  const size = renderer.getSize(new THREE.Vector2());
  const bloom = new UnrealBloomPass(new THREE.Vector2(size.x / 2, size.y / 2), 0.75, 0.55, 0.72);
  composer.addPass(bloom);
  const uw = new ShaderPass(UnderwaterShader);
  composer.addPass(uw);
  composer.addPass(new OutputPass());
  return { composer, bloom, uw };
}
