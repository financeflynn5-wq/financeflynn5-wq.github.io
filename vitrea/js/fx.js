// Transparent things, drawn after the opaque scene has been resolved: water,
// the edge of the world, dust, spores, splashes, the beam.
import * as THREE from 'three';
import { U, GLSL, HGLSL, GLASS_R, rng } from './core.js';

export const SOFT = /* glsl */`
uniform sampler2D tSrc,tDepth; uniform vec2 uRes; uniform mat4 uPM,uPI,uVM,uVI;
float sceneZ(vec2 uv){float d=textureLod(tDepth,uv,0.).r;vec4 p=uPI*vec4(vec3(uv,d)*2.-1.,1.);return -p.z/p.w;}
`;
export class FX {
  constructor() {
    this.scene = new THREE.Scene(); this.water = new THREE.Group(); this.fx = new THREE.Group(); this.scene.add(this.water, this.fx);
    this.u = { ...U, tSrc: { value: null }, tDepth: { value: null }, uRes: { value: new THREE.Vector2() }, uPM: { value: new THREE.Matrix4() }, uPI: { value: new THREE.Matrix4() }, uVM: { value: new THREE.Matrix4() }, uVI: { value: new THREE.Matrix4() }, tCube: { value: null }, uCrack: { value: new THREE.Vector4(0, 0, 0, -1) }, uRipple: { value: [0, 1, 2, 3, 4, 5, 6, 7].map(() => new THREE.Vector4(0, 0, -99, 0)) }, uMirror: { value: null }, uMirrorM: { value: new THREE.Matrix4() }, uMirrorOn: { value: 0 } };
    this.rip = 0;
    this.makeWater(); this.makeGlass();
  }
  setSource(src, depth, cam, res) { const u = this.u; u.tSrc.value = src; u.tDepth.value = depth; u.uRes.value.copy(res); u.uPM.value.copy(cam.projectionMatrix); u.uPI.value.copy(cam.projectionMatrixInverse); u.uVM.value.copy(cam.matrixWorldInverse); u.uVI.value.copy(cam.matrixWorld); }
  only(k) { this.water.visible = k === 'water'; this.fx.visible = k === 'fx'; }
  ripple(x, z, s = 1) { this.u.uRipple.value[this.rip++ % 8].set(x, z, U.uTime.value, s); }
  makeWater() {
    const g = new THREE.PlaneGeometry(1, 1, 1, 1); g.rotateX(-Math.PI / 2);
    this.wmat = new THREE.ShaderMaterial({ uniforms: this.u, transparent: true, depthWrite: false, depthTest: false,
      vertexShader: `varying vec3 vW;void main(){vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`,
      fragmentShader: `${GLSL}${HGLSL}${SOFT} varying vec3 vW; uniform samplerCube tCube; uniform vec4 uRipple[8]; uniform sampler2D uMapA;
      float hw(vec2 p){float t=uTime;return vn(p*.33+vec2(t*.22,t*.1))*.6+vn(p*.9+vec2(-t*.3,t*.35))*.28+vn(p*2.3+vec2(t*.7,-t*.5))*.12;}
      void main(){ if(length(vW.xz)>961.) discard; vec2 uv=gl_FragCoord.xy/uRes; vec4 cp=uVM*vec4(vW,1.); float z=-cp.z; float bed=gHeight(vW.xz); float dep=max(-bed,0.); if(bed>.05) discard;
        // the flats are a hand deep; distant terrain triangles wobble by more than that, so allow for it
        float sz=sceneZ(uv); if(sz<z-.02-z*.014*smoothstep(.5,.15,dep)) discard; float dist=length(uCam-vW); vec3 V=normalize(uCam-vW);
        float calm=smoothstep(.02,2.2,dep); float gust=smoothstep(.45,.75,fbm2(vW.xz*.014+uTime*.02)); float amp=mix(.010+.035*gust,.16+.16*gust,calm)*mix(1.,.35,smoothstep(30.,400.,dist));
        vec2 e=vec2(.12,0.)*(1.+dist*.02); float h0=hw(vW.xz); vec2 gr=vec2(hw(vW.xz+e.xy)-h0,hw(vW.xz+e.yx)-h0)/e.x*amp;
        for(int i=0;i<8;i++){ vec4 r=uRipple[i]; float a=uTime-r.z; if(a<4.&&a>0.){ vec2 d=vW.xz-r.xy; float l=length(d); float f=l-a*2.6; gr+=d/max(l,.01)*cos(f*9.)*exp(-f*f*2.2)*exp(-a*1.1)*r.w*.32; } }
        vec3 N=normalize(vec3(-gr.x,1.,-gr.y)); vec3 R=reflect(-V,N); R.y=abs(R.y)+.002; float F=.02+.98*pow(1.-sat(dot(N,V)),5.);
        // refraction
        vec2 ru=uv+N.xz*vec2(1.,-1.)*.06*sat(dep)/(1.+z*.06); if(sceneZ(ru)<z) ru=uv; float th=max(sceneZ(ru)-z,0.)*(1.+.0); vec3 under=texture2D(tSrc,ru).rgb; vec3 ab=exp(-vec3(.62,.115,.135)*th); vec3 deep=mix(vec3(.002,.010,.014),vec3(.008,.135,.145),uDay); vec3 body=under*ab+deep*(1.-ab);
        body+=vec3(.02,.5,.5)*uGlow*(.10*(1.-ab.r)*pow(vn(vW.xz*.7+uTime*.2),4.)+.55*exp(-dep*2.6)*pow(vn(vW.xz*.35+vec2(uTime*.12,-uTime*.09)),2.)+.06*smoothstep(.55,.9,vn(vW.xz*.05+uTime*.05)))+vec3(.05,.9,.8)*uWave.w*exp(-pow((length(vW.xz-uWave.xy)-uWave.z)*.09,2.))*.5;
        // screen-space reflection, then the captured surroundings
        vec3 sky=textureLod(tCube,vec3(R.x,R.y,R.z),dist*.0008).rgb; vec3 ref=sky; { vec3 p=cp.xyz; vec3 r=normalize((uVM*vec4(R,0.)).xyz); float st=.12+z*.028; float jit=h21(gl_FragCoord.xy+fract(uTime)*61.); p+=r*st*jit; float hit=0.; vec2 hu=vec2(0.); float len=0.;
          for(int i=0;i<34;i++){ p+=r*st; len+=st; st*=1.17; if(p.z>-.1) break; vec4 q=uPM*vec4(p,1.); hu=q.xy/q.w*.5+.5; if(hu.x<0.||hu.x>1.||hu.y<0.||hu.y>1.) break; float s=sceneZ(hu); float dz=-p.z-s; if(dz>0.&&dz<st*2.2+.4){ vec3 a=p-r*st,b=p; for(int k=0;k<5;k++){ vec3 m=(a+b)*.5; vec4 qm=uPM*vec4(m,1.); vec2 mu=qm.xy/qm.w*.5+.5; if(-m.z>sceneZ(mu)) b=m; else a=m; hu=mu; } hit=1.; break; } }
          vec2 ed=smoothstep(vec2(0.),vec2(.09),hu)*smoothstep(vec2(1.),vec2(.91),hu); if(hit>.5) ref=mix(sky,texture2D(tSrc,hu).rgb,ed.x*ed.y);
          else { vec4 q=uPM*vec4(r*1000.,1.); if(q.w>0.){ vec2 iu=q.xy/q.w*.5+.5; vec2 e2=smoothstep(vec2(0.),vec2(.07),iu)*smoothstep(vec2(1.),vec2(.93),iu); float k=e2.x*e2.y; if(k>0.&&texture2D(tDepth,iu).r>.99999) ref=mix(ref,texture2D(tSrc,iu).rgb,k); } } }
        ref=min(ref,vec3(9.));
        float sh=smoothstep(0.,1.,mix(texture2D(uMapA,(vW.xz+1024.)/2048.).a,texture2D(uMapA,(vW.xz+1024.)/2048.).b,uDay)*204.<1.5?1.:0.); vec3 H=normalize(V+uLightDir); float sp=pow(sat(dot(N,H)),900.)*18.+pow(sat(dot(N,H)),120.)*.35; vec3 c=mix(body,ref,F)+uLightCol*sp*sh*F*3.;
        // edge foam and mineral bloom
        float fo=smoothstep(.10,.0,dep)*smoothstep(.45,.75,vn(vW.xz*3.1+uTime*.15))*.12; c+=fo*skyCol(vec3(0.,1.,0.)); c=haze(c,vW); float a=smoothstep(.0,.035,dep); gl_FragColor=vec4(c,a); }` });
    const m = new THREE.Mesh(g, this.wmat); m.scale.set(1060, 1, 1400); m.position.set(170, 0, -330); m.frustumCulled = false; this.water.add(m); this.waterMesh = m;
  }
  makeGlass() {
    // the wall, close up. From more than a few hundred metres it is only sky.
    const g = new THREE.SphereGeometry(GLASS_R, 160, 60, 0, Math.PI * 2, 0, Math.PI * .56);
    this.gmat = new THREE.ShaderMaterial({ uniforms: this.u, side: THREE.BackSide, transparent: true, depthWrite: false, depthTest: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: `varying vec3 vW;void main(){vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`,
      fragmentShader: `${GLSL}${HGLSL}${SOFT} varying vec3 vW; uniform samplerCube tCube; uniform vec4 uCrack; uniform sampler2D uMirror; uniform mat4 uMirrorM; uniform float uMirrorOn;
      float drops(vec2 p,out vec2 n){ n=vec2(0.); float r=0.; for(int k=0;k<3;k++){ float s=float(k); vec2 g=p*(1.3+s*1.7); g.y+=s*3.; vec2 c=floor(g),f=fract(g)-.5; vec2 h=h22(c+s*31.); vec2 o=(h-.5)*.55; float rad=.10+.26*h.x*h.y; vec2 d=(f-o)*vec2(1.,.82); float l=length(d); if(l<rad){ float q=sqrt(max(0.,1.-l*l/(rad*rad))); n+=d/rad; r=max(r,q);} } return r; }
      void main(){ vec2 uv=gl_FragCoord.xy/uRes; float z=-(uVM*vec4(vW,1.)).z; if(sceneZ(uv)<z-.1) discard; float dist=length(vW-uCam); float near=smoothstep(230.,26.,dist); float base=smoothstep(60.,0.,vW.y-gHeight(vW.xz)); vec3 N=-normalize(vW); vec3 d=normalize(vW-uCam); vec3 R=reflect(d,N); float F=.04+.96*pow(1.-sat(dot(-d,N)),5.);
        float an=atan(vW.z,vW.x)*${GLASS_R.toFixed(1)}; vec2 q=vec2(an,vW.y); vec2 dn; float close=smoothstep(110.,18.,dist); float wetb=smoothstep(26.,2.,vW.y+8.*fbm2(q*.05)); float dr=close>0.?drops(q*.8,dn)*wetb*close:0.;
        float run=smoothstep(.93,.99,vn(vec2(q.x*2.2,q.y*.06+floor(q.x*2.2)*3.)))*wetb; float mist=smoothstep(.35,.8,fbm2(q*vec2(.05,.09)))*wetb*.55;
        vec3 ref=textureLod(tCube,vec3(R.x,R.y,R.z),1.5).rgb; vec3 c=ref*(F*.9+.10)*near; c=mix(c,skyCol(vec3(d.x,abs(d.y),d.z))*1.1,mist*near*.55); float a=(mist*.45+F*.5)*near;
        if(dr>0.){ vec3 dd=normalize(d+vec3(-dn.x*N.z,dn.y,dn.x*N.x)*.6); vec3 rr=skyCol(normalize(vec3(dd.x,-dd.y*.6+.1,dd.z))); float hl=pow(sat(dot(normalize(vec3(dn.x*-N.z,dn.y,dn.x*N.x)),uLightDir)),12.); c=mix(c,rr*(.75+.5*dr)+hl*uLightCol*.5,.8*close); a=mix(a,.8,close); }
        c+=run*near*vec3(.10,.12,.13)*uDay; float streak=pow(sat(dot(normalize(R+vec3(0.,.0,0.)),uLightDir)),220.); c+=uLightCol*streak*2.2*near;
        if(uMirrorOn>0.){ vec4 m=uMirrorM*vec4(vW,1.); vec2 mu=m.xy/m.w; if(m.w>0.&&all(greaterThan(mu,vec2(0.)))&&all(lessThan(mu,vec2(1.)))){ vec4 t=texture2D(uMirror,vec2(mu.x,mu.y)+dn*.01); c+=t.rgb*(.26+F)*uMirrorOn; a=max(a,t.a*.32*uMirrorOn); } }
        if(uCrack.w>=0.){ float l=length(vW-uCrack.xyz); float t=uCrack.w; float w=l-t*85.; float rg=exp(-w*w*.02)+.6*exp(-pow(l-t*52.,2.)*.03); c+=vec3(.5,.95,1.)*rg*exp(-t*1.3)*.9; }
        // rim: a brass band where the world is seated in its base
        gl_FragColor=vec4(c*mix(1.,.6,mist*0.),a); }` });
    const m = new THREE.Mesh(g, this.gmat); m.frustumCulled = false; m.renderOrder = -5; this.fx.add(m); this.glass = m;
  }
}
