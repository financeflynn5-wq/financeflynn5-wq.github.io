// Final image: antialiased HDR render, bloom, gentle depth of field at the edges, film grade.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';

const VS = 'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}';
export class Post {
  constructor(r) {
    this.r = r; const depth = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType);
    this.rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4, depthTexture: depth });
    this.b = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType });
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.30, 0.65, 1.0);
    this.dof = new FullScreenQuad(new THREE.ShaderMaterial({ uniforms: { s: { value: null }, d: { value: null }, px: { value: new THREE.Vector2() }, foc: { value: 4 }, amt: { value: 1 }, n: { value: 0.05 }, f: { value: 60 } }, vertexShader: VS, fragmentShader: `
      varying vec2 u;uniform sampler2D s,d;uniform vec2 px;uniform float foc,amt,n,f;
      float dist(vec2 p){float z=texture2D(d,p).x*2.-1.;return 2.*n*f/(f+n-z*(f-n));}
      float coc(float z){return clamp((abs(z-foc)-foc*.16)/z,0.,1.)*amt;}
      void main(){float z0=dist(u),c0=coc(z0);vec3 a=texture2D(s,u).rgb;float w=1.;float R=13.*max(c0,.0);
        if(R>.4){vec3 A=min(a,vec3(9.));for(int i=1;i<26;i++){float t=float(i),r=sqrt(t/26.),h=t*2.39996;vec2 o=vec2(cos(h),sin(h))*r*R*px;float z=dist(u+o);float k=z<z0-foc*.06?smoothstep(0.,1.,coc(z)*13./(r*R+.001)):1.;A+=min(texture2D(s,u+o).rgb,vec3(9.))*k;w+=k;}a=A/w;}
        gl_FragColor=vec4(a,1.);}`, depthTest: false, depthWrite: false }));
    this.fin = new FullScreenQuad(new THREE.ShaderMaterial({ uniforms: { s: { value: null }, t: { value: 0 }, asp: { value: 1.6 }, fade: { value: 0 }, exp: { value: 1.0 } }, vertexShader: VS, fragmentShader: `
      varying vec2 u;uniform sampler2D s;uniform float t,asp,fade,exp;
      vec3 rrt(vec3 v){vec3 a=v*(v+.0245786)-.000090537,b=v*(.983729*v+.4329510)+.238081;return a/b;}
      vec3 aces(vec3 c){c=mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777)*(c/.6);c=rrt(c);return clamp(mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602)*c,0.,1.);}
      float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
      void main(){vec2 q=u-.5;vec3 c=texture2D(s,u).rgb;float r2=dot(q,q);
        c.r=mix(c.r,texture2D(s,u+q*r2*.006).r,1.);c.b=mix(c.b,texture2D(s,u-q*r2*.006).b,1.);
        c*=exp*mix(1.,.42,smoothstep(.12,.62,dot(q*vec2(1.,.92),q*vec2(1.,.92))*1.35));
        c=aces(c);float l=dot(c,vec3(.2126,.7152,.0722));
        c=mix(c,c*vec3(.93,1.0,1.06),(1.-smoothstep(0.,.35,l))*.7);c=mix(vec3(l),c,1.06);
        c=pow(max(c,0.),vec3(1./2.2));c+=(h(u*917.+t)-.5)*.014;
        gl_FragColor=vec4(c*(1.-fade),1.);}`, depthTest: false, depthWrite: false }));
    this.dofOn = true;
  }
  size(w, h) { this.rt.setSize(w, h); this.b.setSize(w, h); this.bloom.setSize(w, h); this.w = w; this.h = h; }
  render(scene, cam, focus, t, fade, amt = 1) {
    const r = this.r; r.setRenderTarget(this.rt); r.clear(); r.render(scene, cam);
    const d = this.dof.material.uniforms; d.s.value = this.rt.texture; d.d.value = this.rt.depthTexture; d.px.value.set(1 / this.w, 1 / this.h).multiplyScalar(this.h / 900); d.foc.value = focus; d.n.value = cam.near; d.f.value = cam.far; d.amt.value = this.dofOn ? amt : 0;
    r.setRenderTarget(this.b); this.dof.render(r);
    this.bloom.render(r, null, this.b, 0, false);
    const f = this.fin.material.uniforms; f.s.value = this.b.texture; f.t.value = t % 7; f.fade.value = fade; r.setRenderTarget(null); this.fin.render(r);
  }
}
