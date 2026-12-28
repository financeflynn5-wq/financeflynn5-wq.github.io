// Film finish: depth of field, bloom, sun shafts, grade, vignette, grain.
import * as THREE from 'three';
const VS = 'varying vec2 vUv; void main(){ vUv=position.xy*.5+.5; gl_Position=vec4(position.xy,0.,1.); }';
export class Post {
  constructor(r, q) {
    this.r = r; this.q = q; const o = { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
    this.main = new THREE.WebGLRenderTarget(4, 4, { ...o, samples: q.msaa }); this.main.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType);
    this.half = new THREE.WebGLRenderTarget(4, 4, { ...o, depthBuffer: false }); this.half2 = this.half.clone(); this.mips = Array.from({ length: 6 }, () => new THREE.WebGLRenderTarget(4, 4, { ...o, depthBuffer: false })); this.ups = Array.from({ length: 5 }, () => new THREE.WebGLRenderTarget(4, 4, { ...o, depthBuffer: false }));
    const tri = new THREE.BufferGeometry(); tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)); this.mesh = new THREE.Mesh(tri); this.mesh.frustumCulled = false; this.s = new THREE.Scene(); this.s.add(this.mesh); this.c = new THREE.Camera();
    const M = (u, fs) => new THREE.ShaderMaterial({ uniforms: u, vertexShader: VS, fragmentShader: 'varying vec2 vUv;\n' + fs, depthTest: false, depthWrite: false });
    const Z = 'uniform float uN,uF; float lin(float d){ return uN*uF/(uF-d*(uF-uN)); }';
    this.dofM = M({ tC: { value: null }, tD: { value: null }, uN: { value: 0.1 }, uF: { value: 200 }, uFoc: { value: 4 }, uRng: { value: 1 }, uAp: { value: 0.5 }, uPx: { value: new THREE.Vector2() } }, `uniform sampler2D tC,tD; uniform float uFoc,uAp,uRng; uniform vec2 uPx; ${Z}
      float coc(vec2 u){ float z=lin(textureLod(tD,u,0.).x); float d=max(abs(z-uFoc)-uRng,0.); return clamp(d/z*uAp,0.,1.); }
      void main(){ float c0=coc(vUv), R=17.; vec3 s=texture2D(tC,vUv).rgb; s=min(s,vec3(9.)); if(!(s.r+s.g+s.b<30.)) s=vec3(0.); float w=1., m=c0; for(int i=1;i<30;i++){ float r=sqrt(float(i)/30.), a=float(i)*2.39996; vec2 o=vec2(cos(a),sin(a))*r*R; vec2 u=vUv+o*uPx; float c=coc(u); float k=smoothstep(r*R-2.,r*R+1.,c*R); vec3 x=min(textureLod(tC,u,0.).rgb,vec3(9.)); if(!(x.r+x.g+x.b<30.)) k=0.,x=vec3(0.); s+=x*k; w+=k; m=max(m,c*k*.0); } gl_FragColor=vec4(s/w,c0); }`);
    this.dn = M({ t: { value: null }, uPx: { value: new THREE.Vector2() }, uTh: { value: 0 } }, 'uniform sampler2D t; uniform vec2 uPx; uniform float uTh; vec3 f(vec2 o){ vec3 c=min(texture2D(t,vUv+o*uPx).rgb,vec3(24.)); float l=max(c.r,max(c.g,c.b)); if(!(l<25.&&l>=0.)) return vec3(0.); return uTh>0.?c*smoothstep(uTh*.6,uTh*2.,l):c; } void main(){ vec3 s=f(vec2(0.))*.25; s+=(f(vec2(-1.,-1.))+f(vec2(1.,-1.))+f(vec2(-1.,1.))+f(vec2(1.,1.)))*.125; s+=(f(vec2(-2.,0.))+f(vec2(2.,0.))+f(vec2(0.,2.))+f(vec2(0.,-2.)))*.0625; gl_FragColor=vec4(s,1.); }');
    this.up = M({ t: { value: null }, t2: { value: null }, uPx: { value: new THREE.Vector2() } }, 'uniform sampler2D t,t2; uniform vec2 uPx; void main(){ vec3 s=vec3(0.); for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++){ float w=(i==0?2.:1.)*(j==0?2.:1.); s+=textureLod(t,vUv+vec2(i,j)*uPx,0.).rgb*w; } gl_FragColor=vec4(s/16.*.85+texture2D(t2,vUv).rgb,1.); }');
    this.fin = M({ tC: { value: null }, tH: { value: null }, tB: { value: null }, tD: { value: null }, uN: { value: 0.1 }, uF: { value: 200 }, uSunS: { value: new THREE.Vector3() }, uRay: { value: 0 }, uT: { value: 0 }, uExp: { value: 1 }, uSat: { value: 1.08 }, uTint: { value: new THREE.Color(1, 1, 1) }, uAsp: { value: 1 }, uBloom: { value: 0.09 }, uDof: { value: 1 }, uFoc: { value: 4 }, uRng: { value: 1 }, uAp: { value: 1 }, uPx: { value: new THREE.Vector2() } }, `uniform sampler2D tC,tH,tB,tD; uniform vec3 uSunS,uTint; uniform vec2 uPx; uniform float uFoc,uRng,uAp,uRay,uT,uExp,uSat,uAsp,uBloom,uDof; ${Z}
      vec3 aces(vec3 x){ const mat3 A=mat3(.59719,.076,.0284,.35458,.90834,.13383,.04823,.01566,.83777), B=mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602); x=A*x; x=(x*(x+.0245786)-.000090537)/(x*(.983729*x+.4329510)+.238081); return clamp(B*x,0.,1.); }
      float coc(vec2 u){ float z=lin(textureLod(tD,u,0.).x); return clamp(max(abs(z-uFoc)-uRng,0.)/z*uAp,0.,1.); }
      float h(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
      void main(){ vec2 q=vUv-.5; float r2=dot(q*vec2(uAsp,1.),q*vec2(uAsp,1.)); vec2 ca=q*r2*.0035;
        vec3 c=vec3(texture2D(tC,vUv+ca).r,texture2D(tC,vUv).g,texture2D(tC,vUv-ca).b); if(!(c.r+c.g+c.b<1e4)) c=vec3(.0); vec4 b=texture2D(tH,vUv); if(uDof>.5){ float k=min(coc(vUv),min(min(coc(vUv+vec2(uPx.x,0.)),coc(vUv-vec2(uPx.x,0.))),min(coc(vUv+vec2(0.,uPx.y)),coc(vUv-vec2(0.,uPx.y))))); c=mix(c,b.rgb,smoothstep(.04,.28,k)); }
        c+=texture2D(tB,vUv).rgb*uBloom;
        if(uRay>.01){ vec2 d=(uSunS.xy-vUv)*.9/22.; vec2 u=vUv; float a=0., w=1.; for(int i=0;i<22;i++){ u+=d; float s=step(.99995,textureLod(tD,clamp(u,0.,1.),0.).x)*step(0.,u.x)*step(u.x,1.)*step(0.,u.y)*step(u.y,1.); a+=s*w; w*=.94; } c+=uTint*a/22.*uRay*exp(-dot(uSunS.xy-vUv,uSunS.xy-vUv)*2.2); }
        c*=uExp*(1.-r2*.5); c=aces(c); float l=dot(c,vec3(.2126,.7152,.0722)); c=mix(vec3(l),c,uSat); c=mix(c,c*c*(3.-2.*c),.22); c=mix(c,c+vec3(-.006,.002,.012),1.-l);
        c=mix(c*12.92,1.055*pow(max(c,vec3(0.)),vec3(1./2.4))-.055,step(vec3(.0031308),c)); c+=(h(gl_FragCoord.xy+fract(uT)*61.)-.5)*.018; gl_FragColor=vec4(c,1.); }`);
  }
  size(w, h) { w = Math.max(8, w | 0); h = Math.max(8, h | 0); this.w = w; this.h = h; this.main.setSize(w, h); this.half.setSize(w >> 1, h >> 1); this.mips.forEach((m, i) => m.setSize(Math.max(2, w >> (i + 1)), Math.max(2, h >> (i + 1)))); this.ups.forEach((m, i) => m.setSize(Math.max(2, w >> (i + 1)), Math.max(2, h >> (i + 1)))); }
  pass(m, rt) { this.mesh.material = m; this.r.setRenderTarget(rt); this.r.render(this.s, this.c); }
  render(scene, cam, o) {
    const r = this.r; r.setRenderTarget(this.main); r.clear(); r.render(scene, cam);
    const D = this.dofM.uniforms, F = this.fin.uniforms; D.tC.value = this.main.texture; D.tD.value = F.tD.value = this.main.depthTexture; D.uN.value = F.uN.value = cam.near; D.uF.value = F.uF.value = cam.far; D.uFoc.value = o.focus; D.uAp.value = o.aperture; D.uRng.value = o.range; D.uPx.value.set(1 / this.w, 1 / this.h).multiplyScalar(this.h / 800);
    for (const k of ['uFoc', 'uRng', 'uAp']) F[k].value = D[k].value; F.uPx.value.set(1 / this.w, 1 / this.h); if (this.q.dof) this.pass(this.dofM, this.half); F.uDof.value = this.q.dof ? 1 : 0;
    let src = this.main; this.mips.forEach((m, i) => { this.dn.uniforms.t.value = src.texture; this.dn.uniforms.uPx.value.set(1 / src.width, 1 / src.height); this.dn.uniforms.uTh.value = i === 0 ? 1.0 : 0; this.pass(this.dn, m); src = m; });
    for (let i = 4; i >= 0; i--) { this.up.uniforms.t.value = src.texture; this.up.uniforms.t2.value = this.mips[i].texture; this.up.uniforms.uPx.value.set(1 / src.width, 1 / src.height); this.pass(this.up, this.ups[i]); src = this.ups[i]; }
    F.tC.value = this.main.texture; F.tH.value = this.half.texture; F.tB.value = src.texture; F.uT.value = o.time; F.uExp.value = o.exposure; F.uAsp.value = this.w / this.h; F.uTint.value.copy(o.sunC); F.uRay.value = o.ray; F.uSunS.value.copy(o.sunS); F.uSat.value = o.sat; this.pass(this.fin, null);
  }
}
