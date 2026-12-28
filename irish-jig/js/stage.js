// A round oak stage inside a stone circle at night, with a great moon framed by a gold knotwork ring.
import * as THREE from 'three';
import { mesh, box, smin, smax, clamp, lerp, sstep, rng } from './sdf.js';
import { patch, NOISE, U } from './materials.js';
import { rosette, strokeKnot, place, cord, gem, canvasTex } from './knot.js';

export const RAD = 3.9;

// soft studio lighting for reflections, made from a few glowing panels
export function environment(renderer) {
  const s = new THREE.Scene(), add = (c, i, w, h, p) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(i), side: THREE.DoubleSide })); m.position.set(...p); m.lookAt(0, 1, 0); s.add(m); };
  s.add(new THREE.Mesh(new THREE.SphereGeometry(30, 32, 16), new THREE.ShaderMaterial({ side: THREE.BackSide, vertexShader: 'varying vec3 p;void main(){p=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying vec3 p;void main(){vec3 c=mix(vec3(.040,.034,.030),vec3(.030,.060,.075),smoothstep(-.2,.3,p.y));c=mix(c,vec3(.015,.03,.05),smoothstep(.3,1.,p.y));gl_FragColor=vec4(c,1.);}' })));
  add('#ffe2bd', 7, 5, 3.4, [5, 6, 9]); add('#ffd9a8', 9, 7, 7, [0, 4, -14]); add('#8fd0ff', 5, 2.4, 6, [-11, 4, -3]); add('#ffb478', 5, 2, 6, [11, 3, -4]); add('#ffffff', 5, 6, 1.2, [0, 11, 3]); add('#cfe6ff', 1.4, 5, 5, [-7, 4, 9]);
  const g = new THREE.PMREMGenerator(renderer), t = g.fromScene(s, 0.015).texture; g.dispose(); return t;
}

export class Stage {
  constructor(scene, renderer) {
    this.scene = scene; this.r = renderer; this.anim = []; this.mirrorHide = [];
    this.sky(); this.ring(); this.floor(); this.stones(); this.lanterns(); this.mist(); this.shafts(); this.motes(); this.puffs(); this.lights();
  }
  sky() {
    const m = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { t: U.time }, vertexShader: 'varying vec3 p;void main(){p=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: `varying vec3 p;uniform float t;${NOISE}
      void main(){vec3 d=normalize(p);float y=max(d.y,0.);
        vec3 c=mix(vec3(.013,.032,.037),vec3(.0025,.008,.016),smoothstep(0.,.5,y));
        c+=vec3(.030,.019,.008)*exp(-pow(length(vec2(d.x*1.15,(d.y-.27)*1.3)),2.)*5.)*step(d.z,0.);
        float cl=fbm3(vec3(d.xz/(y+.22)*1.5+t*.004,1.3));c+=vec3(.010,.017,.020)*smoothstep(.40,.75,cl)*smoothstep(.02,.25,y);
        vec3 q=d*170.,i=floor(q);float h=h31(i);float s=smoothstep(.9965,1.,h)*smoothstep(.5,.0,length(fract(q)-.5));
        c+=s*vec3(.9,.95,1.)*(.6+.4*sin(t*2.+h*900.))*smoothstep(.08,.35,y)*(1.-smoothstep(.4,.7,cl));
        gl_FragColor=vec4(c,1.);}` });
    const s = new THREE.Mesh(new THREE.SphereGeometry(48, 48, 24), m); s.renderOrder = -10; this.scene.add(s);
    // the moon
    const mm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, vertexShader: 'varying vec2 u;void main(){u=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: `varying vec2 u;${NOISE}
      void main(){float r=length(u);if(r>1.)discard;float z=sqrt(max(0.,1.-r*r));vec3 s=vec3(u,z);
        float m=fbm3(s*2.3+4.),k=fbm3(s*9.);float mar=smoothstep(.40,.60,m);
        vec3 c=mix(vec3(1.,.78,.50),vec3(.80,.54,.32),mar*.75)*(.84+.32*k);c*=.55+.45*pow(z,.45);
        gl_FragColor=vec4(pow(c,vec3(1.25))*vec3(.50,.42,.34),smoothstep(1.,.988,r));}` });
    const moon = (this.moon = new THREE.Mesh(new THREE.CircleGeometry(2.62, 96), mm)); moon.position.set(0, 2.55, -6.3); this.scene.add(moon);
    const halo = new THREE.Mesh(new THREE.PlaneGeometry(17, 17), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: 'varying vec2 u;void main(){u=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying vec2 u;void main(){float r=length(u);gl_FragColor=vec4(vec3(1.,.66,.36)*(.13*exp(-r*r*7.)*smoothstep(1.,.6,r)),1.);}' })); halo.position.set(0, 2.55, -6.5); this.scene.add(halo);
  }
  ring() {
    // the same weave as the embroidery, in cast gold
    const gold = new THREE.MeshPhysicalMaterial({ color: 0xe9a94a, metalness: 1, roughness: 0.30, envMapIntensity: 1.35 }), g = new THREE.Group(), R = 2.92;
    const N = 26;
    for (const ph of [0, Math.PI]) {
      const pts = Array.from({ length: 780 }, (_, i) => { const a = (i / 780) * Math.PI * 2, s = a * (N / 2) + ph, r = R + Math.sin(s) * 0.17; return new THREE.Vector3(Math.sin(a) * r, Math.cos(a) * r, Math.cos(s) * 0.06); });
      g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), 900, 0.046, 10, true), gold));
    }
    for (const [r, w] of [[R - 0.27, 0.036], [R + 0.27, 0.05], [R + 0.36, 0.018]]) g.add(new THREE.Mesh(new THREE.TorusGeometry(r, w, 12, 200), gold));
    const st = new THREE.InstancedMesh(new THREE.SphereGeometry(0.05, 14, 10), new THREE.MeshPhysicalMaterial({ color: 0x0c8a55, emissive: 0x06331f, roughness: 0.08, clearcoat: 1, envMapIntensity: 1.8 }), N), o = new THREE.Object3D();
    for (let i = 0; i < N; i++) { const a = ((i + 0.5) / N) * Math.PI * 2; o.position.set(Math.sin(a) * R, Math.cos(a) * R, 0); o.updateMatrix(); st.setMatrixAt(i, o.matrix); } g.add(st);
    g.position.set(0, 2.55, -5.6); g.traverse((m) => { if (m.isMesh) m.castShadow = false; }); this.scene.add(g); this.ringG = g;
    // plinth that holds it
    const stone = this.stoneMat(), pl = new THREE.Mesh(mesh((x, y, z) => box(x, y, z, 0, -0.1, 0, 1.55, 0.36, 0.42, 0.07) + 0.012 * Math.sin(x * 9) * Math.sin(y * 13 + z * 7), [-1.8, -0.6, -0.6, 1.8, 0.45, 0.6], 0.045, { aoRadius: 0.3 }), stone); pl.position.set(0, -0.12, -5.6); this.scene.add(pl);
  }
  stoneMat() {
    return this._st || (this._st = patch(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92 }), {
      vPars: 'attribute float aoBake;varying float vAO;varying vec3 vB;varying vec3 vWN;', vBegin: 'vAO=aoBake;vB=(modelMatrix*vec4(position,1.)).xyz;vWN=mat3(modelMatrix)*objectNormal;', fPars: 'varying float vAO;varying vec3 vB;varying vec3 vWN;' + NOISE,
      fColor: 'float a=fbm3(vB*3.),b=fbm3(vB*17.);diffuseColor.rgb=mix(vec3(.105,.115,.115),vec3(.24,.235,.215),a)*(.55+.9*b);float ms=smoothstep(.35,.8,normalize(vWN).y+.5*a)*smoothstep(.3,.6,b+.15);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.055,.085,.030),ms*.8);diffuseColor.rgb*=mix(.3,1.,vAO);',
      fNormal: 'normal=bumpN(normal,-vViewPosition,fbm3(vB*13.)+.5*fbm3(vB*41.),.035);',
    }));
  }
  floor() {
    const S = 2048, tex = canvasTex(S, S, (g) => {
      const k = S / (RAD * 2), c = S / 2;
      const ringBraid = (R, amp, n, w) => { const cv = []; for (const ph of [0, Math.PI]) cv.push({ n: 1500, f: (t) => { const s = t * n + ph, r = (R + Math.sin(s) * amp) * k; return [c + Math.sin(t) * r, c - Math.cos(t) * r, Math.cos(s)]; } }); strokeKnot(g, cv, w * k, { gap: 0.8 }); };
      const circ = (r, w) => { const p = []; for (let i = 0; i <= 300; i++) p.push([c + Math.cos((i / 300) * 6.28319) * r * k, c + Math.sin((i / 300) * 6.28319) * r * k]); cord(g, p, w * k); };
      ringBraid(3.18, 0.115, 30, 0.036); circ(2.99, 0.024); circ(3.37, 0.024); circ(3.44, 0.010);
      strokeKnot(g, [{ f: place(rosette(12, 5, 0.42), c, c, 1.02 * k), n: 1600 }], 0.026 * k, { gap: 0.8 }); circ(1.12, 0.018); circ(1.17, 0.008);
    });
    const rt = (this.rt = new THREE.WebGLRenderTarget(512, 512, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter })), tm = (this.tm = new THREE.Matrix4());
    const u = (this.fu = { inlay: { value: tex }, refl: { value: rt.texture }, tm: { value: tm }, rOn: { value: 1 } });
    const mat = patch(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.42, envMapIntensity: 0.35 }), {
      uniforms: u, vPars: 'uniform mat4 tm;varying vec4 vR;varying vec3 vB;', vBegin: 'vB=(modelMatrix*vec4(position,1.)).xyz;vR=tm*vec4(vB,1.);',
      fPars: 'uniform sampler2D inlay,refl;uniform float rOn;varying vec4 vR;varying vec3 vB;vec3 K;float wr;' + NOISE,
      fColor: `
        float w=.118,row=floor(vB.x/w),fx=fract(vB.x/w),off=h31(vec3(row,3.,1.))*2.4,cell=floor((vB.z+off)/1.9),fz=fract((vB.z+off)/1.9);
        float id=h31(vec3(row,cell,7.));vec3 gp=vec3(vB.x*26.+id*40.,vB.z*1.6+id*9.,id*20.);float gr=fbm3(gp+vec3(fbm3(gp*.4)*2.2,0.,0.)),fi=n3(vec3(vB.x*420.,vB.z*9.,id*5.));
        vec3 wd=mix(vec3(.050,.019,.0075),vec3(.150,.064,.025),smoothstep(.25,.75,gr))*mix(.68,1.18,id)*(.86+.24*fi);
        float px=fwidth(vB.x/w),pz=fwidth(vB.z/1.9);float seam=smoothstep(.014+px,.014,min(fx,1.-fx))*clamp(.03/px,0.,1.)+smoothstep(.0012+pz,.0012,min(fz,1.-fz))*clamp(.004/pz,0.,1.);
        wd*=1.-.75*min(seam,1.);
        K=texture2D(inlay,vec2(vB.x,-vB.z)/${(RAD * 2).toFixed(2)}+.5).rgb;float th=smoothstep(.3,.6,K.r);float edge=smoothstep(.02,.2,K.r)*(1.-th);
        diffuseColor.rgb=mix(wd,vec3(.62,.37,.13),th);
        // scuffs where the dancers land
        float sc=smoothstep(.62,.8,fbm3(vB*vec3(9.,1.,9.)))*smoothstep(2.4,.3,length(vB.xz));diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*1.25+.012,sc*(1.-th));wr=gr;`,
      fRough: 'roughnessFactor=mix(.34+.22*gr+.25*sc,.26,th);', direct: `vec3 wl=inverseTransformDirection(directLight.direction,viewMatrix);IncidentLight L=directLight;L.color*=wl.z<0.?.34:1.;
        RE_Direct_Physical(L,geometryPosition,geometryNormal,geometryViewDir,geometryClearcoatNormal,material,reflectedLight);`, fNormal: 'metalnessFactor=th*.95;normal=bumpN(normal,-vViewPosition,K.g*.6+gr*.10*(1.-th)-min(seam,1.)*.35,.0016);',
      fEnd: `{ vec3 v=normalize(vViewPosition);float fr=mix(.045,1.,pow(1.-saturate(dot(v,normal)),4.2));fr=mix(fr,.65,th*.7);
        vec2 uvr=vR.xy/vR.w+normal.xz*0.+vec2((wr-.5)*.010,(fi-.5)*.004);float l=1.2+wr*1.6+sc*1.5;
        vec3 rf=textureLod(refl,uvr,l).rgb*.6+textureLod(refl,uvr+vec2(0.,.006),l+1.).rgb*.25+textureLod(refl,uvr-vec2(0.,.010),l+1.6).rgb*.15;
        outgoingLight+=min(rf,vec3(6.))*fr*rOn*.85*(1.-.6*min(seam,1.))*mix(vec3(1.),vec3(1.,.72,.4),th); }`,
    });
    const top = new THREE.Mesh(new THREE.CircleGeometry(RAD, 128).rotateX(-Math.PI / 2), mat); top.receiveShadow = true; this.scene.add(top); this.top = top;
    const rimM = new THREE.MeshStandardMaterial({ color: 0x2a1208, roughness: 0.5 }), brass = new THREE.MeshStandardMaterial({ color: 0xd9983f, metalness: 1, roughness: 0.3 });
    const side = new THREE.Mesh(new THREE.CylinderGeometry(RAD, RAD + 0.03, 0.34, 128, 1, true), rimM); side.position.y = -0.17; this.scene.add(side);
    for (const y of [-0.004, -0.33]) { const t = new THREE.Mesh(new THREE.TorusGeometry(RAD + 0.01, 0.022, 10, 160).rotateX(Math.PI / 2), brass); t.position.y = y; this.scene.add(t); this.mirrorHide.push(t); }
    this.mirrorHide.push(side, top);
    // grass beyond the stage
    const gm = patch(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, envMapIntensity: 0.3 }), { vPars: 'varying vec3 vB;', vBegin: 'vB=(modelMatrix*vec4(position,1.)).xyz;', fPars: 'varying vec3 vB;' + NOISE, fColor: 'float g=fbm3(vB*vec3(7.,1.,7.)),g2=n3(vB*vec3(60.,1.,60.));diffuseColor.rgb=mix(vec3(.010,.022,.012),vec3(.030,.052,.020),g)*(.5+g2);diffuseColor.rgb*=smoothstep(3.6,5.4,length(vB.xz))*.8+.2;', fEnd: 'float fd=smoothstep(7.,26.,length(vB.xz));outgoingLight=mix(outgoingLight*.8,vec3(.013,.032,.037),fd);' });
    const gr = new THREE.Mesh(new THREE.CircleGeometry(48, 64).rotateX(-Math.PI / 2), gm); gr.position.y = -0.36; gr.receiveShadow = false; this.scene.add(gr); this.mirrorHide.push(gr);
  }
  stones() {
    const R = rng(31), mat = this.stoneMat();
    for (let i = 0; i < 9; i++) {
      const a = lerp(-1.32, 1.32, i / 8) + Math.PI, skip = Math.abs(i - 4) < 1.5; if (skip) continue;
      const h = 1.5 + R() * 0.7, w = 0.42 + R() * 0.16, d = 0.24 + R() * 0.08, lean = (R() - 0.5) * 0.12, s1 = R() * 9, s2 = R() * 9;
      const f = (x, y, z) => { const t = (y + h) / (2 * h), ww = w * (1.06 - 0.28 * t + 0.05 * Math.sin(y * 2.3 + s1)); let q = box(x - lean * y, y, z, 0, 0, 0, ww, h * (1 - 0.06 * Math.sin(x * 3 + s2)), d * (1.05 - 0.2 * t), 0.12); return q + 0.035 * Math.sin(x * 5 + s1 + y * 1.7) * Math.sin(y * 4 + s2) * Math.sin(z * 6 + s1) + 0.014 * Math.sin(x * 15 + y * 9 + s2) * Math.sin(y * 13 - z * 8); };
      const m = new THREE.Mesh(mesh(f, [-1, -h - 0.2, -0.6, 1, h + 0.25, 0.6], 0.055, { aoRadius: 0.35 }), mat), rr = 7.2; m.position.set(Math.sin(a) * rr * 1.05, h - 0.5, Math.cos(a) * rr * 0.86 + 0.6); m.rotation.y = a + (R() - 0.5) * 0.5; this.scene.add(m);
    }
  }
  lanterns() {
    const n = 40, o = new THREE.Object3D(), fl = new THREE.InstancedMesh(new THREE.SphereGeometry(0.034, 14, 12), new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.60, 0.24).multiplyScalar(3.4) }), n), cup = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.052, 0.036, 0.045, 18), new THREE.MeshStandardMaterial({ color: 0xc98a3a, metalness: 1, roughness: 0.35 }), n);
    for (let i = 0; i < n; i++) { const a = ((i + 0.5) / n) * Math.PI * 2; o.position.set(Math.sin(a) * (RAD - 0.12), 0.022, Math.cos(a) * (RAD - 0.12)); o.scale.setScalar(1); o.updateMatrix(); cup.setMatrixAt(i, o.matrix); o.position.y = 0.068; o.scale.set(1, 1.25, 1); o.updateMatrix(); fl.setMatrixAt(i, o.matrix); }
    fl.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3).fill(1), 3); this.scene.add(fl, cup); this.fl = fl; this.beat = 0;
    this.anim.push((t) => { const c = fl.instanceColor.array; for (let i = 0; i < n; i++) { const v = 0.72 + 0.14 * Math.sin(t * 7 + i * 2.4) * Math.sin(t * 3.1 + i) + this.beat * 0.55; c[i * 3] = c[i * 3 + 1] = c[i * 3 + 2] = v; } fl.instanceColor.needsUpdate = true; });
  }
  mist() {
    const mk = (r0, r1, y, a, s) => { const m = new THREE.Mesh(new THREE.RingGeometry(r0, r1, 96, 1).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { t: U.time }, vertexShader: 'varying vec3 p;void main(){p=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}', fragmentShader: `varying vec3 p;uniform float t;${NOISE}void main(){float r=length(p.xz);vec3 q=vec3(p.xz*.55,${s.toFixed(1)})+vec3(t*.05,t*.02,t*.03);float f=smoothstep(.30,.72,fbm3(q)+.25*fbm3(q*2.7));f*=smoothstep(${r0.toFixed(1)},${(r0 + 1.2).toFixed(1)},r)*smoothstep(${r1.toFixed(1)},${(r1 - 5).toFixed(1)},r);f*=smoothstep(.02,.22,abs(normalize(cameraPosition-p).y));
      vec3 c=mix(vec3(.030,.052,.060),vec3(.15,.092,.050),smoothstep(-2.,-6.5,p.z)*smoothstep(5.,1.,abs(p.x)));gl_FragColor=vec4(c,f*${a});}` })); m.position.y = y; m.renderOrder = 5; this.scene.add(m); this.mirrorHide.push(m); };
    mk(3.5, 15, -0.18, 0.5, 1); mk(3.9, 17, -0.02, 0.38, 5); mk(4.6, 18, 0.22, 0.26, 9);
  }
  shafts() {
    const geo = new THREE.CylinderGeometry(0.16, 1.5, 8.4, 48, 1, true); geo.translate(0, -4.2, 0); this.sh = [];
    for (const [x, z, c, i] of [[-3.4, -4.6, [0.50, 0.80, 1], 0.055], [3.4, -4.6, [1, 0.70, 0.42], 0.06], [0.9, 5.6, [1, 0.88, 0.72], 0.020]]) {
      const m = new THREE.Mesh(geo, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { t: U.time, c: { value: new THREE.Vector3(...c).multiplyScalar(i) } }, vertexShader: 'varying vec3 n,v,w;varying float h;void main(){vec4 p=modelViewMatrix*vec4(position,1.);n=normalMatrix*normal;v=-p.xyz;w=(modelMatrix*vec4(position,1.)).xyz;h=uv.y;gl_Position=projectionMatrix*p;}', fragmentShader: `varying vec3 n,v,w;varying float h;uniform vec3 c;uniform float t;${NOISE}void main(){float f=pow(abs(dot(normalize(n),normalize(v))),2.6);f*=smoothstep(0.,.35,h)*mix(.35,1.,h);f*=.55+.75*fbm3(w*1.1+vec3(t*.12,-t*.05,0.));gl_FragColor=vec4(c*f,1.);}` }));
      m.position.set(x, 7.4, z); m.renderOrder = 6; this.scene.add(m); this.sh.push(m); this.mirrorHide.push(m);
    }
  }
  motes() {
    const n = 340, R = rng(8), p = new Float32Array(n * 3), s = new Float32Array(n); for (let i = 0; i < n; i++) { const r = Math.sqrt(R()) * 7, a = R() * 6.28; p.set([Math.sin(a) * r, R() * 4.6, Math.cos(a) * r], i * 3); s[i] = R(); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('s', new THREE.BufferAttribute(s, 1));
    const m = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { t: U.time, px: (this.px = { value: 900 }) }, vertexShader: 'attribute float s;uniform float t,px;varying float a;void main(){vec3 p=position;p.y=mod(p.y+t*(.03+.07*s),4.6);p.x+=sin(t*.3+s*40.)*.35;p.z+=cos(t*.23+s*70.)*.35;vec4 v=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*v;gl_PointSize=clamp(px*.010*(.5+s)/-v.z,1.,14.);a=(.25+.75*pow(.5+.5*sin(t*(1.+s*2.)+s*60.),3.))*smoothstep(0.,.5,p.y)*smoothstep(4.6,3.,p.y)*smoothstep(.6,1.6,-v.z);}', fragmentShader: 'varying float a;void main(){float r=length(gl_PointCoord-.5)*2.;gl_FragColor=vec4(vec3(1.,.72,.38)*a*exp(-r*r*4.)*.55,1.);}' })); m.frustumCulled = false; this.scene.add(m); this.mirrorHide.push(m);
  }
  puffs() { // a breath of dust and a few sparks off the hard shoes
    const n = (this.pn = 420), g = new THREE.BufferGeometry(), a = (this.pa = new Float32Array(n * 3)), b = (this.pb = new Float32Array(n * 4)); g.setAttribute('position', new THREE.BufferAttribute(a, 3)); g.setAttribute('d', new THREE.BufferAttribute(b, 4)); b.fill(-99); this.pi = 0; this.pg = g;
    const mk = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { now: (this.pnow = { value: 0 }), px: this.px }, vertexShader: 'attribute vec4 d;uniform float now,px;varying float a,k;void main(){float t=now-d.w;k=step(.5,fract(d.y*7.));float L=mix(.75,.42,k);vec3 p=position+vec3(d.x,0.,d.z)*(1.-exp(-t*4.))*.28;p.y+=mix(.10*(1.-exp(-t*3.)),d.y*t-2.6*t*t,k)*step(0.,t);p.y=max(p.y,.006);vec4 v=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*v;a=step(0.,t)*step(t,L)*(1.-t/L);gl_PointSize=a>0.?px*mix(.055+.10*t,.006,k)/-v.z:0.;}', fragmentShader: 'varying float a,k;void main(){float r=length(gl_PointCoord-.5)*2.;vec3 c=mix(vec3(.55,.42,.30)*.075*exp(-r*r*3.)*smoothstep(1.,.6,r),vec3(3.,1.7,.7)*exp(-r*r*5.),k);gl_FragColor=vec4(c*a,1.);}' });
    const m = new THREE.Points(g, mk); m.frustumCulled = false; this.scene.add(m); this.mirrorHide.push(m);
  }
  puff(x, z, v, t) { const n = v > 0.9 ? 18 : v > 0.6 ? 7 : 3; for (let i = 0; i < n; i++) { const k = this.pi++ % this.pn, a = Math.random() * 6.28, s = 0.5 + Math.random() * v; this.pa.set([x + Math.cos(a) * 0.03, 0.012, z + Math.sin(a) * 0.03], k * 3); const spark = v > 0.75 && i % 2; this.pb.set([Math.cos(a) * s, (Math.floor(Math.random() * 6 + 3) + (spark ? 0.6 : 0.2)) / 7, Math.sin(a) * s, t], k * 4); } this.pg.attributes.position.needsUpdate = this.pg.attributes.d.needsUpdate = true; }
  lights() {
    const spot = (c, i, p, ang, sh) => { const l = new THREE.SpotLight(c, i, 0, ang, 0.55, 2); l.position.set(...p); l.target.position.set(0, 1, 0); this.scene.add(l, l.target); if (sh) { l.castShadow = true; l.shadow.mapSize.set(sh, sh); l.shadow.camera.near = 2; l.shadow.camera.far = 16; l.shadow.normalBias = 0.012; l.shadow.bias = -0.0004; l.shadow.radius = 3.5; } return l; };
    this.key = spot(0xffe6c6, 265, [2.6, 6.2, 5.8], 0.34, 2048);
    this.fill = spot(0xa9cdf5, 62, [-5.2, 3.2, 5.6], 0.5);
    this.rimL = spot(0x86ccff, 250, [-3.4, 5.6, -4.6], 0.42);
    this.rimR = spot(0xffa860, 270, [3.4, 5.6, -4.6], 0.42, 1024);
    this.scene.add(new THREE.HemisphereLight(0x5f8a94, 0x3a2414, 0.22));
  }
  // each tune has its own colour in the back lights, and the lanterns burn higher as the pace climbs
  mood(i, k) { const c = Stage.MOOD[Math.min(i, Stage.MOOD.length - 1)]; this.rimL.color.lerp(Stage.C.set(c[0]), k); this.rimR.color.lerp(Stage.C.set(c[1]), k); this.rimL.intensity += (c[2] - this.rimL.intensity) * k; this.rimR.intensity += (c[2] * 1.06 - this.rimR.intensity) * k; }
  follow(x, z) { for (const l of [this.key, this.fill, this.rimL, this.rimR]) { l.target.position.set(x, 1.0, z); } }
  update(t, now) { U.time.value = t; this.pnow.value = now; this.beat *= 0.86; for (const f of this.anim) f(t); }
  // planar reflection for the polished boards
  mirror(scene, camera, w, h) {
    const vc = this.vc || (this.vc = new THREE.PerspectiveCamera()), rw = Math.max(64, Math.round(w * 0.5)), rh = Math.max(64, Math.round(h * 0.5)); if (this.rt.width !== rw || this.rt.height !== rh) this.rt.setSize(rw, rh);
    const p = camera.position, d = new THREE.Vector3(); camera.getWorldDirection(d); vc.position.set(p.x, -p.y, p.z); vc.up.set(0, 1, 0).applyQuaternion(camera.quaternion).multiply(new THREE.Vector3(1, -1, 1)); vc.lookAt(p.x + d.x, -(p.y + d.y), p.z + d.z); vc.projectionMatrix.copy(camera.projectionMatrix); vc.projectionMatrixInverse.copy(camera.projectionMatrixInverse); vc.updateMatrixWorld();
    this.tm.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(vc.projectionMatrix).multiply(vc.matrixWorldInverse);
    const vis = this.mirrorHide.map((m) => m.visible), au = this.r.shadowMap.autoUpdate, rt = this.r.getRenderTarget(); this.mirrorHide.forEach((m) => (m.visible = false)); this.r.shadowMap.autoUpdate = false; this.r.setRenderTarget(this.rt); this.r.clear(); this.r.render(scene, vc); this.r.setRenderTarget(rt); this.r.shadowMap.autoUpdate = au; this.mirrorHide.forEach((m, i) => (m.visible = vis[i]));
  }
}

Stage.C = new THREE.Color();
Stage.MOOD = [['#86ccff', '#ffa860', 200], ['#86ccff', '#ffa860', 250], ['#8adcff', '#ff9a78', 260], ['#ffc06a', '#ff9448', 280], ['#ffe2a0', '#ff9a4c', 290], ['#8fb4ff', '#ff8a4a', 350], ['#ffe0b0', '#ffc080', 300]];
