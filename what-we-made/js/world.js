// Sky, ground, water, plants and drifting particles. Everything is a function of
// the timeline's world values, so eras fade and grow into each other.
import * as THREE from 'three';
import { NOISE } from './body.js';

const U = { // shared by every material in the scene
  uTime: { value: 0 }, uScroll: { value: 0 }, uGy: { value: 0 }, uRgh: { value: 0.5 }, uGA: { value: new THREE.Color() }, uGB: { value: new THREE.Color() }, uWater: { value: 10 }, uCaus: { value: 0 }, uSun: { value: new THREE.Vector3(0, 1, 0) }, uSunC: { value: new THREE.Color() },
  uZen: { value: new THREE.Color() }, uHor: { value: new THREE.Color() }, uCloud: { value: 0 }, uStar: { value: 0 }, uUW: { value: 0 }, uFogD: { value: 0.05 }, uTgt: { value: new THREE.Vector3() }, uCam: { value: new THREE.Vector3() }, uMicro: { value: 0 }, uRidge: { value: 1 }, uSpace: { value: 0 }, uPl: { value: new THREE.Vector4(0, -1, 0, 0) }, uPk: { value: new THREE.Vector4(1, 0, 0, 0) }, uSunR: { value: 1 }, uNight: { value: 0 },
};
const HGT = /* glsl */`
uniform float uTime,uScroll,uGy,uRgh,uWater,uCaus,uRidge;
float gh(vec2 q){ vec2 p=vec2(q.x+uScroll,q.y); float r=length(q), m=smoothstep(.75,5.,abs(q.y)+max(0.,abs(q.x)-6.)*.25);
  float a=(vn(vec3(p*.33,1.))-.42)*1.1+(vn(vec3(p*.9,4.))-.5)*.35; float far=smoothstep(11.,48.,r); float rd=1.-abs(vn(vec3(p*.055,9.))*2.-1.); rd+=.35*vn(vec3(p*.21,2.));
  return uGy+a*uRgh*m+far*rd*rd*5.5*uRgh*uRidge+(vn(vec3(p*2.6,7.))-.5)*.05*smoothstep(.55,1.6,abs(q.y)); }`;

function skyMat() {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, uniforms: U,
    vertexShader: 'varying vec3 vD; void main(){ vD=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `${NOISE} varying vec3 vD; uniform vec3 uZen,uHor,uSun,uSunC; uniform float uCloud,uStar,uTime,uUW,uScroll,uMicro,uSpace,uSunR; uniform vec4 uPl,uPk;
    float fb(vec2 p){ float a=.5,s=0.; for(int i=0;i<5;i++){ s+=a*vn(vec3(p,uTime*.012)); p=mat2(1.6,1.2,-1.2,1.6)*p; a*=.5; } return s; }
    // a whole planet: seas, land, weather, city light on the night side, and its thin air
    vec4 planet(vec3 d){ float b=dot(d,uPl.xyz), s=uPl.w, q=b*b-(1.-s*s); float hgt=sqrt(max(1.-b*b,0.))/s-1.; vec3 air=vec3(.25,.55,1.)*mix(1.,.0,uPk.w)+vec3(.9,.5,.3)*uPk.w; air=mix(air,vec3(1.,.72,.45),uPk.y*.8);
      vec3 nn=normalize(d*max(b,0.)-uPl.xyz+uPl.xyz*0.); float day0=clamp(dot(normalize(d-uPl.xyz*b),uSun)*.6+.5,0.,1.); vec4 o=vec4(air*exp(-max(hgt,0.)*26./(.6+s))*.75*day0*step(0.,b),0.); if(b<=0.) return vec4(0.);
      float aa=fwidth(hgt); float cov=1.-smoothstep(-aa,aa*.5,hgt); if(q<=0.||cov<=0.) return o; float t=b-sqrt(q); vec3 n=(d*t-uPl.xyz)/s, V=-d; float w=uTime*.006+5.76; n.yz=mat2(.42,.91,-.91,.42)*n.yz; vec3 p=vec3(n.x*cos(w)-n.z*sin(w),n.y,n.x*sin(w)+n.z*cos(w)); n=(d*t-uPl.xyz)/s;
      float e=fbm(p*1.9+3.1)+.32*(fbm(p*6.3)-.5)+.16*(fbm(p*23.)-.5)+.07*(fbm(p*90.)-.5); float land=smoothstep(.485,.505,e+uPk.y*.35), lat=abs(p.y); vec3 sea=mix(vec3(.008,.035,.09),vec3(.02,.13,.17),smoothstep(.40,.49,e)); float dry=fbm(p*4.1+9.);
      vec3 gr=mix(vec3(.05,.10,.025),vec3(.30,.23,.12),smoothstep(.42,.6,dry+.18*(1.-uPk.x)+.5*(1.-uPk.x))); gr=mix(gr,vec3(.34,.17,.09)*(.6+.8*dry),uPk.y); vec3 g=mix(sea,gr*(.55+.55*fbm(p*17.)+.5*fbm(p*61.)),land); g=mix(g,vec3(.82,.87,.9),smoothstep(.80,.88,lat+.1*(e-.5))*(1.-uPk.y)); g=mix(g,mix(vec3(.38,.15,.06),vec3(.62,.32,.16),smoothstep(.35,.65,e+.2*(dry-.5)))*(.7+.6*fbm(p*13.)),uPk.w);
      vec3 cq=p*3.6; cq+=1.1*vec3(fbm(p*2.2+uTime*.004),fbm(p*2.7+5.),fbm(p*2.4+8.)); float c1=fbm(cq*vec3(1.,1.7,1.)), c2=fbm(cq*5.+c1*3.), c3=fbm(p*46.+c2*4.); float cl=smoothstep(.44,.80,c1*.62+.19+.75*(c2-.5)+.42*(c3-.5))*(.45+.9*c2)*(1.-uPk.w)*mix(1.,.55,uPk.y);
      float nl=dot(n,uSun), day=smoothstep(-.08,.35,nl); g=mix(g,vec3(.88),cl*.92); vec3 c=g*day*uSunC*1.05*max(nl+.1,0.)*1.25; c+=mix(vec3(1.,.45,.2),vec3(0.),smoothstep(.0,.3,abs(nl-.06)))*.10*(1.-uPk.w); vec3 H=normalize(uSun+V); c+=uSunC*pow(max(dot(n,H),0.),90.)*(1.-land)*(1.-cl)*(1.-uPk.w)*1.1*day;
      vec3 cv=voro(p*26.); float city=(1.-smoothstep(.05,.42,cv.x))*step(.45,cv.z)*smoothstep(.46,.6,fbm(p*6.+2.))+.5*(1.-smoothstep(.0,.05,cv.y-cv.x))*step(.5,vn(p*9.)); c+=vec3(1.,.62,.26)*city*land*(1.-cl)*uPk.z*smoothstep(.06,-.12,nl)*1.6*(.6+.8*vn(p*190.));
      float rim=pow(1.-max(dot(n,V),0.),2.6); c=mix(c,air*(.25+1.1*max(nl+.15,0.)),clamp(rim*.85,0.,.9)*smoothstep(-.3,.2,nl)); return vec4(mix(o.rgb,c,cov),cov); }
    void main(){ vec3 d=normalize(vD); float h=max(d.y,0.), mu=max(dot(d,uSun),0.);
      vec3 c=mix(uHor,uZen,pow(h,.52)); float air=1.-uUW;
      c+=uSunC*(pow(mu,6.)*.10+pow(mu,48.)*.28)*mix(1.,.6,uUW)*smoothstep(-.15,.1,d.y+.1);
      c+=air*uSunC*smoothstep(1.-.00055*uSunR*uSunR,1.-.0003*uSunR*uSunR,mu)*14.*(1.-uStar*.75*(1.-uSpace))*max(step(0.,d.y),uSpace); c+=uSpace*uSunC*(pow(mu,900.)*1.2+pow(mu,90.)*.12);
      if(uStar>.01&&(d.y>0.||uSpace>.01)){ h=mix(h,1.,uSpace); vec3 g=d*170.; vec3 v=voro(g); float s=smoothstep(.10,.0,v.x)*step(.62,v.z); c+=uStar*s*vec3(.8,.9,1.)*(.4+1.2*fract(v.z*17.))*smoothstep(0.,.25,h); float mw=fbm(d*3.2+4.); c+=(1.-uSpace*.85)*uStar*vec3(.10,.12,.18)*pow(smoothstep(.45,.8,mw),2.)*smoothstep(.05,.4,h); if(uSpace>.01){ float bd=exp(-pow(dot(d,normalize(vec3(.35,.8,-.45)))*2.3,2.)); float nb=fbm(d*2.4+2.), n3=fbm(d*7.+nb*2.); c+=uSpace*bd*(vec3(.050,.055,.085)*nb*n3*1.6+vec3(.16,.10,.07)*pow(nb,4.)*1.3)*smoothstep(.22,.7,n3); vec3 v2=voro(d*330.); c+=uSpace*smoothstep(.12,.0,v2.x)*step(.5,v2.z)*vec3(1.,.93,.85)*(.12+.5*bd); } h=max(d.y,0.); }
      if(uCloud>.01&&d.y>.0&&air>.01){ vec2 p=d.xz/(h+.12)*1.15+vec2(uTime*.006+uScroll*.004,0.); float n=fb(p), n2=fb(p+uSun.xz*.18); float cov=smoothstep(1.-uCloud*.78,1.12-uCloud*.32,n+.12); float lit=clamp(.55+(n-n2)*3.2,0.,1.); vec3 cc=mix(mix(uZen,uHor,.55)*.75,uHor*.55+uSunC*.55,lit); cc+=uSunC*pow(mu,10.)*.5*(1.-cov*.6); c=mix(c,cc,cov*smoothstep(.0,.16,h)*air*.9); }
      // light coming down from a surface above
      c+=uUW*uSunC*pow(h,2.4)*.42*(.75+.5*vn(vec3(d.xz*5.+uTime*.2,1.)));
      if(uMicro>.01){ float n=fbm(d*2.1+vec3(uTime*.015,0.,1.)), m2=fbm(d*3.7+n*1.5); c+=uMicro*uMicro*(vec3(1.,.42,.13)*pow(clamp(dot(d,normalize(vec3(-.85,-.32,-.75)))*.5+.5,0.,1.),14.)*(.05+.75*n*n)+uZen*1.5*m2*m2+vec3(.02,.16,.17)*pow(clamp(dot(d,normalize(vec3(.6,.5,-.8))),0.,1.),2.)*n*1.6); }
      if(uPl.w>.002){ vec4 P=planet(d); c=c*(1.-P.a)+P.rgb*smoothstep(.0,.35,max(uSpace,P.a*0.)); }
      gl_FragColor=vec4(c,1.); }` });
}

// --- plant kit --------------------------------------------------------------
class Kit {
  constructor(seed) { this.p = []; this.n = []; this.c = []; this.w = []; this.ix = []; this.s = seed; }
  r(a = 0, b = 1) { this.s = (this.s * 16807) % 2147483647; return a + (b - a) * (this.s / 2147483647); }
  v(p, n, c, w) { this.p.push(...p); const l = Math.hypot(...n) || 1; this.n.push(n[0] / l, n[1] / l, n[2] / l); this.c.push(...c); this.w.push(w); return this.p.length / 3 - 1; }
  tube(f, rad, segs, sides, col, w = () => 0) {
    const o = this.p.length / 3;
    for (let i = 0; i <= segs; i++) { const t = i / segs, a = f(t), b = f(Math.min(t + 0.01, 1)), c0 = f(Math.max(t - 0.01, 0)), z = [b[0] - c0[0], b[1] - c0[1], b[2] - c0[2]], l = Math.hypot(...z) || 1; z.forEach((q, k) => z[k] = q / l); let x = [z[1], -z[0], 0.001], m = Math.hypot(...x); if (m < 0.05) { x = [1, 0, 0]; m = 1; } x = x.map(q => q / m); const y = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]]; for (let j = 0; j < sides; j++) { const an = j / sides * 6.2832, n = x.map((q, k) => q * Math.cos(an) + y[k] * Math.sin(an)), R = rad(t, an); this.v(a.map((q, k) => q + n[k] * R), n, col(t), w(t)); } }
    for (let i = 0; i < segs; i++) for (let j = 0; j < sides; j++) { const a = o + i * sides + j, b = o + i * sides + (j + 1) % sides; this.ix.push(a, b, a + sides, b, b + sides, a + sides); }
  }
  // a leaf: a bent blade from p along d, drooping
  leaf(p, d, L, W, droop, c0, c1, w0, w1, segs = 3) {
    const h = Math.hypot(d[0], d[2]) || 1e-3, s = [-d[2] / h, 0, d[0] / h], o = this.p.length / 3; let q = [...p], dd = [...d];
    for (let i = 0; i <= segs; i++) { const t = i / segs, wd = W * Math.sin(Math.PI * Math.min(0.12 + t * 0.88, 1)) + (i === segs ? 0 : 0.002), c = c0.map((v, k) => v + (c1[k] - v) * t), n = [-dd[1] * d[0] / h * 0.8, 1, -dd[1] * d[2] / h * 0.8], wt = w0 + (w1 - w0) * t; this.v(q.map((v, k) => v - s[k] * wd), n, c, wt); this.v(q.map((v, k) => v + s[k] * wd), n, c, wt); q = q.map((v, k) => v + dd[k] * L / segs); dd[1] -= droop / segs; const l = Math.hypot(...dd); dd = dd.map(v => v / l); }
    for (let i = 0; i < segs; i++) { const a = o + i * 2; this.ix.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  }
  geo() { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.setAttribute('aW', new THREE.Float32BufferAttribute(this.w, 1)); g.setIndex(this.ix); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4); return g; }
}
const hex = h => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; }, sc = (c, s) => c.map(v => v * s);
const BUILD = {
  grass(k) { for (let i = 0; i < 13; i++) { const a = k.r(0, 6.28), t = k.r(0.05, 0.4), L = k.r(0.16, 0.42), g = k.r(0.7, 1.15); k.leaf([k.r(-0.13, 0.13), 0, k.r(-0.13, 0.13)], [Math.cos(a) * t, 1, Math.sin(a) * t], L, 0.0062, k.r(0.2, 0.9), sc(hex(0x3a4418), g), sc(hex(0xb8a860), g), 0, 1, 3); } },
  fern(k) { for (let f = 0; f < 9; f++) { const a = f / 9 * 6.28 + k.r(-0.2, 0.2), L = k.r(0.42, 0.7), up = k.r(0.7, 1.2), pt = t => [Math.cos(a) * L * t * 0.95, L * (up * t - 0.85 * t * t), Math.sin(a) * L * t * 0.95], g = k.r(0.75, 1.15), c = hex(0x3c5a20), c2 = hex(0x86a044); k.tube(pt, t => 0.008 * (1.1 - t), 5, 4, () => sc(hex(0x4a4a24), g), t => t * 0.7); for (let i = 2; i < 13; i++) { const t = i / 13, p = pt(t), l = L * 0.32 * Math.sin(Math.PI * Math.pow(t, 0.75)); for (const s of [1, -1]) { const b = a + s * 1.25; k.leaf(p, [Math.cos(b), 0.12, Math.sin(b)], l, l * 0.17, 0.5, sc(c, g), sc(c2, g), t * 0.7, t * 0.7 + 0.2, 2); } } } },
  kelp(k) { for (let s = 0; s < 4; s++) { const x = k.r(-0.25, 0.25), z = k.r(-0.25, 0.25), H = k.r(1.4, 3.2), ph = k.r(0, 6), f = t => [x + 0.16 * Math.sin(t * 5 + ph), H * t, z + 0.16 * Math.cos(t * 4 + ph)], g = k.r(0.7, 1.2); k.tube(f, t => 0.013 * (1.2 - t), 8, 5, t => sc(hex(0x4a4a1c), g), t => t); for (let i = 1; i < 13; i++) { const t = i / 13, a = i * 2.4 + ph; k.leaf(f(t), [Math.cos(a), 0.65, Math.sin(a)], k.r(0.28, 0.5), 0.034, 0.7, sc(hex(0x3f4a16), g), sc(hex(0x9a8a34), g), t, t + 0.25, 4); } } },
  vase(k) { for (let s = 0; s < 4; s++) { const x = k.r(-0.3, 0.3), z = k.r(-0.3, 0.3), H = k.r(0.18, 0.62), R = k.r(0.045, 0.1), lx = k.r(-0.12, 0.12), c = hex([0xc8784a, 0xd8a860, 0xa8566a, 0x8a9a6a][s]); k.tube(t => { const u = t < 0.8 ? t / 0.8 : 1 - (t - 0.8) / 0.2 * 0.45; return [x + lx * u, H * u, z]; }, (t, a) => { const u = t < 0.8 ? t / 0.8 : 1 - (t - 0.8) / 0.2 * 0.45, q = R * (0.45 + 0.75 * Math.pow(u, 0.8)) * (1 + 0.07 * Math.sin(a * 7) + 0.03 * Math.sin(u * 30)); return t < 0.8 ? q : q * 0.8; }, 18, 16, t => sc(c, t > 0.82 ? 0.25 : 0.5 + 0.6 * t), t => t * 0.05); } },
  crin(k) { for (let s = 0; s < 3; s++) { const x = k.r(-0.35, 0.35), z = k.r(-0.35, 0.35), H = k.r(0.5, 1.15), g = k.r(0.8, 1.2), c = hex(s % 2 ? 0xc86a5a : 0xd8b47a); k.tube(t => [x + 0.06 * Math.sin(t * 3), H * t, z], t => 0.012 + 0.003 * Math.sin(t * 90), 24, 6, () => sc(c, 0.6 * g), t => t * 0.5); for (let i = 0; i < 12; i++) { const a = i / 12 * 6.28; k.leaf([x + 0.06 * Math.sin(3), H, z], [Math.cos(a) * 0.75, 1, Math.sin(a) * 0.75], 0.3 * g, 0.02, -0.7, sc(c, 0.6 * g), sc(c, 1.15 * g), 0.5, 1, 5); } } },
  lyco(k) { const H = 9; k.tube(t => [0.15 * Math.sin(t * 2), H * t, 0], (t, a) => 0.3 * (1.15 - 0.6 * t) * (1 + 0.5 * Math.exp(-t * 26)) * (1 + 0.05 * Math.sin(a * 5 + t * 160)), 40, 14, t => sc(hex(0x4a4030), 0.7 + 0.35 * Math.abs(Math.sin(t * 120)))); for (let b = 0; b < 26; b++) { const a = b * 2.4, y = H * k.r(0.8, 1.0), g = k.r(0.7, 1.1), L = k.r(1.4, 2.4), f = t => [Math.cos(a) * L * t, y + L * (0.75 * t - 0.7 * t * t), Math.sin(a) * L * t]; k.tube(f, t => 0.05 * (1.1 - t), 5, 4, () => sc(hex(0x4a4a28), g), t => t * 0.2); for (let i = 2; i < 16; i++) { const t = i / 16, q = f(t), e = a + k.r(-1.6, 1.6); k.leaf(q, [Math.cos(e), k.r(-0.2, 0.5), Math.sin(e)], 0.75, 0.032, 1.1, sc(hex(0x34501c), g), sc(hex(0x7a9440), g), t * 0.3, t * 0.3 + 0.1, 3); } } },
  coni(k) { const H = 7.5; k.tube(t => [0.1 * Math.sin(t * 3), H * t, 0], t => 0.17 * (1.05 - t) * (1 + 0.6 * Math.exp(-t * 30)), 14, 9, t => sc(hex(0x4a3828), 0.8)); for (let w = 0; w < 24; w++) { const y = H * (0.16 + 0.84 * w / 24), R = 1.75 * Math.pow(1 - w / 24, 0.75) + 0.12; for (let b = 0; b < 8; b++) { const a = b / 8 * 6.28 + w * 0.7 + k.r(-0.15, 0.15), L = R * k.r(0.8, 1.1), g = k.r(0.65, 1.1); for (const s of [-0.28, 0, 0.28]) k.leaf([0, y, 0], [Math.cos(a + s), 0.12, Math.sin(a + s)], L * (s ? 0.82 : 1), 0.1 * R + 0.02, 0.62, sc(hex(0x1c3018), g), sc(hex(0x5c7c40), g), 0.02, 0.16, 4); } } },
  leafy(k) { const H = 7; k.tube(t => [0.5 * Math.sin(t * 2.4), H * t, 0.3 * Math.sin(t * 4)], (t, a) => 0.3 * (1.1 - 0.62 * t) * (1 + 1.3 * Math.exp(-t * 18) * (0.6 + 0.4 * Math.cos(a * 5))), 24, 14, t => sc(hex(0x4c3e2c), 0.7 + 0.3 * Math.sin(t * 40) * 0.3)); for (let b = 0; b < 9; b++) { const a = b * 2.4, y0 = k.r(0.5, 0.95), L = k.r(1.6, 3), s = [0.5 * Math.sin(y0 * 2.4), H * y0, 0.3 * Math.sin(y0 * 4)], f = t => [s[0] + Math.cos(a) * L * t, s[1] + L * 0.55 * t, s[2] + Math.sin(a) * L * t]; k.tube(f, t => 0.08 * (1.1 - t), 5, 5, () => sc(hex(0x4c3e2c), 0.75)); for (let i = 0; i < 46; i++) { const t = k.r(0.35, 1.1), q = f(t), e = k.r(0, 6.28), g = k.r(0.6, 1.2); k.leaf(q.map(v => v + k.r(-0.5, 0.5)), [Math.cos(e), k.r(-0.3, 0.4), Math.sin(e)], k.r(0.32, 0.55), 0.13, 0.9, sc(hex(0x2c4a18), g), sc(hex(0x7a9a3c), g), 0.05, 0.16, 3); } } },
  acac(k) { for (let m = 0; m < 3; m++) { const a = m * 2.1, f = t => [Math.cos(a) * 1.5 * t * t, 3.5 * t, Math.sin(a) * 1.5 * t * t]; k.tube(f, t => 0.13 * (1.15 - 0.8 * t), 10, 8, t => sc(hex(0x4a3a2a), 0.8)); } for (let i = 0; i < 560; i++) { const a = k.r(0, 6.28), R = 2.9 * Math.sqrt(k.r()), e = k.r(0, 6.28), g = k.r(0.6, 1.2); k.leaf([Math.cos(a) * R, 3.6 + 0.42 * (1 - (R / 2.9) ** 2) + k.r(-0.16, 0.16), Math.sin(a) * R], [Math.cos(e), k.r(-0.1, 0.4), Math.sin(e)], 0.36, 0.1, 0.5, sc(hex(0x3c4a1c), g), sc(hex(0x8a9444), g), 0.05, 0.14, 2); } },
  rock(k, det = 5) { const g = new THREE.IcosahedronGeometry(0.3, det), P = g.attributes.position; const seen = new Map(); for (let i = 0; i < P.count; i++) { const v = new THREE.Vector3().fromBufferAttribute(P, i), d = v.clone().normalize(), key = d.toArray().map(q => q.toFixed(4)).join(); if (!seen.has(key)) { let r = 1; for (const [f, a] of [[2.1, 0.24], [4.7, 0.12], [11, 0.045]]) r += a * Math.sin(d.x * f + 1.3) * Math.cos(d.y * f * 1.1 + f) * Math.sin(d.z * f * 0.9 + 2.1); r -= 0.16 * Math.max(0, Math.sin(d.x * 3 + d.z * 4)); const q = d.clone().multiplyScalar(0.3 * r); q.y *= 0.68; q.y += 0.04; seen.set(key, k.v(q.toArray(), d.toArray(), sc(hex(0x8a7e6e), 0.75 + 0.35 * d.y), 0)); } k.ix.push(seen.get(key)); } fixN(k); },
  pebble(k) { BUILD.rock(k, 2); },
  spire(k) { const H = 5; k.tube(t => [0.12 * Math.sin(t * 5), H * t - 0.2, 0.1 * Math.cos(t * 4)], (t, a) => (0.62 * Math.pow(1.02 - t, 0.55) + 0.04) * (1 + 0.16 * Math.sin(t * 26) + 0.07 * Math.sin(t * 71 + a * 2) + 0.12 * Math.sin(a * 3 + t * 6)), 90, 26, t => { const b = 0.5 + 0.5 * Math.sin(t * 34); return hex(0x9c7a62).map((v, i) => v * (0.7 + 0.5 * b) + 0.05 * b); }); fixN(k); },
};
// a box with its own shading; blue-heavy colours are treated as glass by the shader
function kbox(k, x, y, z, w, h, d, c, tw = 0) { const cs = Math.cos(tw), sn = Math.sin(tw), P = (a, b, e) => [x + (a * w * cs - e * d * sn) / 2, y + b * h, z + (a * w * sn + e * d * cs) / 2]; for (const [n, q] of [[[0, 0, 1], [[-1, 0, 1], [1, 0, 1], [1, 1, 1], [-1, 1, 1]]], [[0, 0, -1], [[1, 0, -1], [-1, 0, -1], [-1, 1, -1], [1, 1, -1]]], [[1, 0, 0], [[1, 0, 1], [1, 0, -1], [1, 1, -1], [1, 1, 1]]], [[-1, 0, 0], [[-1, 0, -1], [-1, 0, 1], [-1, 1, 1], [-1, 1, -1]]], [[0, 1, 0], [[-1, 1, 1], [1, 1, 1], [1, 1, -1], [-1, 1, -1]]]]) { const N = [n[0] * cs - n[2] * sn, n[1], n[0] * sn + n[2] * cs], i = q.map(v => k.v(P(...v), N, n[1] ? c.map(v => Math.max(v * 0.6, 0.02)).map((v, j, a) => a[0]) : c, 0)); k.ix.push(i[0], i[1], i[2], i[0], i[2], i[3]); } }
BUILD.tower = k => { const gl = hex(0x2c4660), fr = hex(0x9a9690); let y = 0, w = 1.5, d = 1.2; for (let i = 0; i < 4; i++) { const h = [3.4, 2.8, 2.2, 1.2][i]; kbox(k, 0, y, 0, w, h, d, gl); for (const s of [-1, 1]) for (let j = -2; j <= 2; j++) { kbox(k, j * w / 4.2, y, s * d / 2, 0.05, h, 0.06, fr); kbox(k, s * w / 2, y, j * d / 4.2, 0.06, h, 0.05, fr); } kbox(k, 0, y + h, 0, w + 0.1, 0.09, d + 0.1, fr); y += h + 0.09; w *= 0.78; d *= 0.78; } kbox(k, 0, y, 0, 0.05, 1.5, 0.05, fr); };
BUILD.arco = k => { const n = 26, H = 9; for (let i = 0; i < n; i++) { const t = i / n, r = 1.15 * (0.42 + 0.58 * Math.pow(1 - t, 0.7) + 0.16 * Math.sin(t * 7)), y = H * t; k.tube(u => [0.25 * Math.sin(t * 3), y + u * H / n * 0.42, 0], () => r, 1, 26, () => hex(0xd8d4c8)); k.tube(u => [0.25 * Math.sin(t * 3), y + H / n * (0.42 + u * 0.58), 0], () => r * 0.9, 1, 26, () => hex(0x24425c)); for (let j = 0; j < 5; j++) { const a = j * 1.26 + i * 0.5, e = k.r(0, 6.28), g = k.r(0.7, 1.2); k.leaf([0.25 * Math.sin(t * 3) + Math.cos(a) * r * 0.96, y + H / n * 0.4, Math.sin(a) * r * 0.96], [Math.cos(a) * 0.8 + 0.3 * Math.cos(e), 0.5, Math.sin(a) * 0.8 + 0.3 * Math.sin(e)], 0.34, 0.09, 1.5, sc(hex(0x34581e), g), sc(hex(0x86a84a), g), 0, 0, 3); } } k.tube(t => [0.25 * Math.sin(3 + t * 0.3), H + 2.2 * t, 0], t => 0.42 * Math.pow(1.02 - t, 1.6) + 0.015, 10, 14, () => hex(0xd8d4c8)); };
BUILD.house = k => { const w = hex(0xb8a888), rf = hex(0x7a4a34), tb = hex(0x4a3626); kbox(k, 0, 0, 0, 2.2, 1.35, 1.5, w); for (const x of [-1.1, -0.35, 0.35, 1.1]) for (const s of [-1, 1]) kbox(k, x, 0, s * 0.76, 0.09, 1.35, 0.05, tb); for (const s of [-1, 1]) { kbox(k, 0, 0.72, s * 0.77, 2.2, 0.08, 0.05, tb); const a = [[-1.3, 1.25, s * 0.95], [1.3, 1.25, s * 0.95], [1.3, 2.35, 0], [-1.3, 2.35, 0]].map(p => k.v(p, [0, 0.65, s * 0.75], rf, 0)); k.ix.push(a[0], a[1], a[2], a[0], a[2], a[3]); } for (const s of [-1, 1]) { const a = [[s * 1.1, 1.35, 0.75], [s * 1.1, 1.35, -0.75], [s * 1.1, 2.2, 0]].map(p => k.v(p, [s, 0, 0], w, 0)); k.ix.push(...a); } kbox(k, 0.6, 1.7, -0.3, 0.34, 1.05, 0.34, hex(0x8a7a6a)); };
BUILD.dome = k => { k.tube(t => [0, Math.sin(t * Math.PI / 2) * 1.5, 0], t => 1.9 * Math.cos(t * Math.PI / 2) + 0.01, 12, 28, t => hex(Math.floor(t * 12) % 3 === 0 ? 0xd0c8bc : 0x2c5068)); k.tube(t => [0, 0.16 * t, 0], () => 2.05, 1, 28, () => hex(0xb8a894)); kbox(k, 2.5, 0, 0, 1.3, 0.62, 0.7, hex(0xc8bca8)); kbox(k, -2.3, 0, 0.7, 0.05, 3.4, 0.05, hex(0xb8a894)); };
function fixN(k) { const n = new Float32Array(k.p.length), P = k.p; for (let i = 0; i < k.ix.length; i += 3) { const [a, b, c] = [k.ix[i] * 3, k.ix[i + 1] * 3, k.ix[i + 2] * 3], u = [P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]], v = [P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]], x = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; for (const q of [a, b, c]) for (let j = 0; j < 3; j++) n[q + j] += x[j]; } for (let i = 0; i < n.length; i += 3) { const l = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1; k.n[i] = n[i] / l; k.n[i + 1] = n[i + 1] / l; k.n[i + 2] = n[i + 2] / l; } }

// name: [builder, count, z range, scale range, sway, tall]
const FLORA = {
  grass: ['grass', 6500, -15, 5, 0.7, 1.35, 0.12, 0], fern: ['fern', 340, -14, 3.6, 0.6, 1.7, 0.1, 0], kelp: ['kelp', 130, -15, -1.5, 0.7, 1.4, 0.34, 1], reef: ['vase', 150, -13, 3.2, 0.6, 1.6, 0.03, 0], reef2: ['crin', 120, -13, -0.9, 0.7, 1.4, 0.18, 0],
  lyco: ['lyco', 34, -24, -3.4, 0.7, 1.3, 0.1, 1], coni: ['coni', 46, -26, -4.2, 0.6, 1.3, 0.25, 1], leaf: ['leafy', 34, -22, -3.2, 0.7, 1.3, 0.25, 1], acac: ['acac', 15, -26, -6, 0.8, 1.3, 0.2, 1], rock: ['rock', 150, -20, 4.5, 0.35, 2.4, 0, 0], peb: ['pebble', 900, -7, 4.2, 0.03, 0.2, 0, 0], spire: ['spire', 26, -27, -4, 0.5, 1.7, 0, 1], house: ['house', 11, -26, -9, 0.9, 1.35, 0, 1], tower: ['tower', 46, -46, -19, 0.8, 2.3, 0, 1], arco: ['arco', 20, -44, -13, 0.6, 1.9, 0, 1], dome: ['dome', 8, -30, -12, 0.7, 1.7, 0, 1],
};
const FKEY = { reef2: 'reef', peb: 'rock' };

export class World {
  constructor(scene, renderer, q) {
    this.scene = scene; this.r = renderer; this.U = U;
    const dome = new THREE.Mesh(new THREE.SphereGeometry(90, 48, 32), skyMat()); dome.frustumCulled = false; dome.renderOrder = -10; this.dome = dome; scene.add(dome);
    scene.fog = new THREE.FogExp2(0x000000, 0.05);
    this.sun = new THREE.DirectionalLight(0xffffff, 4); this.sun.castShadow = true; this.sun.shadow.mapSize.set(q.shadow, q.shadow);
    Object.assign(this.sun.shadow.camera, { left: -2.6, right: 2.6, top: 2.6, bottom: -2.6, near: 0.5, far: 22 }); this.span = 2.6; this.sun.shadow.normalBias = 0.012; this.sun.shadow.bias = -0.0003; this.sun.shadow.radius = 3.5; scene.add(this.sun, this.sun.target);
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 0.5); scene.add(this.hemi);
    this.ground(q); this.water(); this.motes(q); this.beams(); this.flora(q);
    this.pm = new THREE.PMREMGenerator(renderer); this.envS = new THREE.Scene(); this.envS.add(new THREE.Mesh(new THREE.SphereGeometry(20, 24, 16), dome.material));
    this.envG = new THREE.Mesh(new THREE.CircleGeometry(19, 24).rotateX(-Math.PI / 2).translate(0, -3, 0), new THREE.MeshBasicMaterial({ color: 0x444444 })); this.envS.add(this.envG); this.envT = -9; this.envK = -9;
  }
  ground(q) {
    const N = q.ground, g = new THREE.PlaneGeometry(2, 2, N, N).rotateX(-Math.PI / 2), P = g.attributes.position;
    for (let i = 0; i < P.count; i++) { const f = v => Math.sign(v) * (Math.abs(v) * 7 + Math.pow(Math.abs(v), 4) * 58); P.setX(i, f(P.getX(i))); P.setZ(i, f(P.getZ(i))); }
    const m = new THREE.MeshStandardMaterial({ roughness: 0.95 });
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, U);
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${NOISE}${HGT}\nvarying vec3 vG;`).replace('#include <beginnormal_vertex>', 'float e=.06+length(position.xz)*.01; float h0=gh(position.xz); vec3 objectNormal=normalize(vec3(h0-gh(position.xz+vec2(e,0.)),e,h0-gh(position.xz+vec2(0.,e))));').replace('#include <begin_vertex>', 'vec3 transformed=vec3(position.x,h0,position.z); vG=transformed;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${NOISE}\nvarying vec3 vG; uniform vec3 uGA,uGB,uSunC; uniform float uScroll,uWater,uCaus,uTime,uGy; float gB,gW,gSoft;
        float caus(vec2 p){ float t=uTime*.6, c=0.; mat2 r=mat2(.8,.6,-.6,.8); vec2 q=p*2.2; for(int i=0;i<3;i++){ q=r*q*1.25+vec2(t*.4,-t*.3); c+=abs(sin(q.x+sin(q.y*1.3+t))*sin(q.y+sin(q.x*1.1-t))); } return pow(1.-c/3.,5.)*3.2; }
        vec3 bmp(vec3 vp, vec3 n, float h){ vec3 sx=dFdx(vp), sy=dFdy(vp), r1=cross(sy,n), r2=cross(n,sx); float d=dot(sx,r1); vec3 G=sign(d)*(dFdx(h)*r1+dFdy(h)*r2); return normalize(abs(d)*n-G); }`)
        .replace('#include <map_fragment>', `{
          vec3 p=vec3(vG.x+uScroll,vG.y,vG.z); float px=length(fwidth(p.xz)); float n=fbm(p*vec3(.7,1.,.7)), n2=fbm(p*3.3+5.), n3=vn(p*26.);
          gSoft=smoothstep(.45,.75,dot(uGA,vec3(.3,.5,.2)));
          float peb=0.; vec3 v=voro(vec3(p.x*7.,p.z*7.,2.)); float pf=1.-smoothstep(.03,.12,px); float st=(1.-smoothstep(.16,.42,v.x))*step(.55,v.z)*pf*(1.-gSoft);
          vec3 c=mix(uGA,uGB,smoothstep(.25,.75,n*.6+n2*.4)); float n4=vn(p*90.); c*=.66+.42*n2+.26*n3*(1.-smoothstep(.02,.08,px))+.2*n4*(1.-smoothstep(.004,.02,px)); c=mix(c,mix(uGA,uGB,v.z)*(.85+.45*v.z),st*.7);
          gW=(1.-smoothstep(.0,.16,vG.y-uWater))*(1.-gSoft); c*=mix(1.,.5,gW);
          gB=(n2*.05+n3*.013*(1.-smoothstep(.02,.07,px))+n4*.004*(1.-smoothstep(.004,.02,px))+st*.006*(1.-v.x))*(1.-gW*.4)*(1.-gSoft*.8); diffuseColor.rgb=c; }`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(.95,.22,gW*smoothstep(-.2,.1,vG.y-uWater));')
        .replace('#include <normal_fragment_maps>', 'normal=bmp(-vViewPosition,normal,gB);')
        .replace('#include <aomap_fragment>', `
          #if NUM_DIR_LIGHTS > 0
          reflectedLight.directDiffuse+=directionalLights[0].color*diffuseColor.rgb*caus(vG.xz+vec2(uScroll+13.7,-8.3))*uCaus*.55*step(vG.y,uWater);
          reflectedLight.indirectDiffuse+=gSoft*diffuseColor.rgb*(.45*uSunC+.25);
          #endif`);
    };
    this.gm = new THREE.Mesh(g, m); this.gm.frustumCulled = false; this.gm.receiveShadow = true; this.scene.add(this.gm);
  }
  water() {
    const m = new THREE.ShaderMaterial({ transparent: true, side: THREE.DoubleSide, depthWrite: false, uniforms: U,
      vertexShader: 'varying vec3 vP; uniform float uWater; void main(){ vP=vec3(position.x,uWater,position.z); gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }',
      fragmentShader: `${NOISE} varying vec3 vP; uniform vec3 uZen,uHor,uSun,uSunC,uGA; uniform float uTime,uScroll,uFogD,uUW;
      float wh(vec2 p){ float t=uTime; return vn(vec3(p*.8+vec2(t*.25,t*.1),t*.12))*.5+vn(vec3(p*2.1-vec2(t*.3,t*.2),t*.2))*.22+vn(vec3(p*5.3+vec2(t*.5,-t*.4),t*.4))*.08+vn(vec3(p*13.,t*.9))*.025; }
      void main(){ vec3 V=normalize(cameraPosition-vP); float dist=length(cameraPosition-vP); vec2 p=vec2(vP.x+uScroll,vP.z); float e=.02+dist*.004; float h=wh(p); vec3 N=normalize(vec3(h-wh(p+vec2(e,0.)),e*2.2,h-wh(p+vec2(0.,e))));
        float fog=1.-exp(-uFogD*uFogD*dist*dist); vec3 c; float a;
        if(cameraPosition.y>vP.y){ float f=.03+.97*pow(1.-max(dot(V,N),0.),5.); vec3 R=reflect(-V,N); R.y=abs(R.y); vec3 sky=mix(uHor,uZen,pow(R.y,.52)); sky+=uSunC*(pow(max(dot(R,uSun),0.),420.)*18.+pow(max(dot(R,uSun),0.),24.)*.35); vec3 deep=mix(uGA*.35,vec3(.03,.16,.17),.55)*(.5+uSunC*.4); c=mix(deep,sky,f); a=mix(.26,1.,clamp(f*1.7+max(dist-4.5,0.)*.09,0.,1.)); }
        else { N=-N; float ct=max(dot(V,N),0.); float win=smoothstep(.55,.78,ct); vec3 R=refract(-V,N,1.33); vec3 sky=mix(uHor*1.6,uZen*2.+uSunC*.25,.5)+uSunC*pow(max(dot(-V,uSun),0.),18.)*3.2; c=mix(uHor*.72,sky,win*.85)+uSunC*pow(max(h-.35,0.),2.)*.9; a=.92; }
        c=mix(c,uHor,fog); gl_FragColor=vec4(c,a); }` });
    const g = new THREE.PlaneGeometry(170, 170).rotateX(-Math.PI / 2); this.wm = new THREE.Mesh(g, m); this.wm.frustumCulled = false; this.wm.renderOrder = 9; this.scene.add(this.wm);
  }
  motes(q) {
    const n = q.motes, a = new Float32Array(n * 4); for (let i = 0; i < n * 4; i++) a[i] = Math.random();
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('aR', new THREE.BufferAttribute(a, 4)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4);
    this.mu = { ...U, uPart: { value: 1 }, uPS: { value: 1 }, uPC: { value: new THREE.Color() }, uPx: { value: 500 } };
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: this.mu,
      vertexShader: `${NOISE} attribute vec4 aR; uniform float uTime,uScroll,uPart,uPS,uPx,uMicro,uWater,uUW; uniform vec3 uTgt; varying float vA; varying float vB; varying float vK;
        void main(){ vec3 B=vec3(11.,7.,11.); vec3 d=vec3(uTime*.03-uScroll*.9,-uTime*mix(-.02,.035,uUW),uTime*.02)+.25*vec3(sin(uTime*.4+aR.w*40.),cos(uTime*.31+aR.x*50.),sin(uTime*.27+aR.y*60.)); vec3 p=mod(aR.xyz*B+d,B)-B*.5+uTgt; vec4 mv=viewMatrix*vec4(p,1.); float z=-mv.z; float big=step(.93,aR.w)*uMicro;
        float s=(.006+.012*pow(aR.w,6.))*uPS*(1.+big*9.); gl_Position=projectionMatrix*mv; float ps=s*uPx/max(z,.1); float coc=abs(z-4.)*.9*uPS*uPx/500.*(1.+uMicro); gl_PointSize=min(ps+coc,90.); vA=uPart*step(aR.w,2.)*clamp(ps*ps/((ps+coc)*(ps+coc))*3.5,.02,1.)*smoothstep(.3,1.2,z)*smoothstep(9.,5.,length(p-uTgt)); if(uUW<.5&&p.y<uWater) vA=0.; if(uUW>.5&&p.y>uWater) vA=0.; vB=coc/(ps+coc); vK=aR.z; }`,
      fragmentShader: 'uniform vec3 uPC; uniform float uTime,uStar; varying float vA,vB,vK; void main(){ vec2 q=gl_PointCoord*2.-1.; float r=length(q); if(r>1.) discard; float d=mix(exp(-r*r*3.5),smoothstep(1.,.86,r)*(.65+.35*smoothstep(.4,1.,r)),vB); float tw=mix(1.,.35+1.4*pow(.5+.5*sin(uTime*1.4+vK*90.),6.),uStar); gl_FragColor=vec4(uPC*vA*d*tw*(.55+uStar*1.2),1.); }' });
    this.pts = new THREE.Points(g, m); this.pts.frustumCulled = false; this.pts.renderOrder = 11; this.scene.add(this.pts);
  }
  beams() {
    const n = 16, g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0], 3)); g.setIndex([0, 1, 2, 1, 3, 2]); const a = new Float32Array(n * 4); for (let i = 0; i < n * 4; i++) a[i] = Math.random(); g.setAttribute('aR', new THREE.InstancedBufferAttribute(a, 4)); g.instanceCount = n; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4);
    this.bu = { ...U, uRays: { value: 0 } };
    this.bm = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: this.bu,
      vertexShader: `attribute vec4 aR; uniform vec3 uSun,uTgt; uniform float uTime,uScroll; varying vec2 vQ; varying float vI; void main(){ vec3 c=vec3(mod(aR.x*18.-uScroll,18.)-9.,-3.,-1.2-aR.y*8.)+vec3(uTgt.x,0.,uTgt.z); vec3 L=normalize(uSun+vec3(0.,.35,0.)), s=normalize(cross(L,cameraPosition-c)); float w=.12+.5*aR.z; vec3 p=c+L*position.y*13.+s*position.x*w*(1.+position.y*.4); vQ=vec2(position.x,position.y); vI=(.35+.65*sin(uTime*(.15+.2*aR.w)+aR.z*20.)*.5+.5)*smoothstep(9.,7.,abs(c.x-uTgt.x)); gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`,
      fragmentShader: 'uniform vec3 uSunC; uniform float uRays; varying vec2 vQ; varying float vI; void main(){ float x=1.-abs(vQ.x); gl_FragColor=vec4(uSunC*uRays*vI*x*x*smoothstep(0.,.35,vQ.y)*smoothstep(1.,.75,vQ.y)*.05,1.); }' })); this.bm.frustumCulled = false; this.bm.renderOrder = 10; this.scene.add(this.bm);
  }
  flora(q) {
    this.fl = {}; const L = 46;
    for (const [name, [b, cnt0, z0, z1, s0, s1, sway, tall]] of Object.entries(FLORA)) {
      const k = new Kit(name.length * 977 + 13), cnt = Math.floor(cnt0 * q.flora); BUILD[b](k); const g = k.geo(), a = new Float32Array(cnt * 4), a2 = new Float32Array(cnt * 2);
      for (let i = 0; i < cnt; i++) { let z = z0 + (z1 - z0) * Math.pow(Math.random(), name === 'grass' ? 0.62 : 0.8); const keep = name === 'grass' ? 0.34 : name === 'rock' ? 1.15 : name === 'peb' ? 0.12 : 0.95; if (Math.abs(z) < keep) z = z < 0 ? z - keep : z + keep; a.set([Math.random() * L, z, Math.random() * 6.28, Math.random()], i * 4); a2.set([s0 + (s1 - s0) * Math.pow(Math.random(), 1.6), Math.random()], i * 2); }
      g.setAttribute('aI', new THREE.InstancedBufferAttribute(a, 4)); g.setAttribute('aS', new THREE.InstancedBufferAttribute(a2, 2)); g.instanceCount = cnt;
      const m = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: /rock|spire|peb/.test(name) ? 0.92 : /tower|arco|dome/.test(name) ? 0.38 : 0.7 }), u = { uW: { value: 0 }, uSway: { value: sway }, uTall: { value: tall }, uWet2: { value: /kelp|reef/.test(name) ? 1 : 0 } };
      const built = /tower|arco|house|dome/.test(name), woody = tall && name !== 'kelp' && !built, leafy = !/rock|spire|peb/.test(name);
      m.customProgramCacheKey = () => 'flora-' + name;
      m.onBeforeCompile = s => {
        Object.assign(s.uniforms, U, u);
        s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${NOISE}${HGT}\nattribute vec4 aI; attribute vec2 aS; attribute float aW; uniform float uW,uSway,uTall,uUW,uWet2; uniform vec3 uTgt,uCam; varying float vGo; varying vec3 vLp;
          vec3 place(vec3 p, out float g){ vec2 c=vec2(mod(aI.x-uScroll,${L}.)-${L / 2}.,aI.y); g=smoothstep(aI.w*.8,aI.w*.8+.2,uW)*smoothstep(${L / 2}.,${L / 2 - 3}.,abs(c.x));
            vec2 a=uTgt.xz,b=uCam.xz-uTgt.xz; float t=clamp(dot(c-a,b)/dot(b,b),0.,1.3); float d=length(c-a-b*t); if(t>.02||uTall<.5) g*=mix(1.,smoothstep(uTall>.5?1.6:.5,uTall>.5?3.2:1.1,d),step(.08,t));
            g*=mix(1.,smoothstep(.1,.9,uWater-uGy),uWet2); float cs=cos(aI.z),sn=sin(aI.z); p*=aS.x*g; p.xz=mat2(cs,-sn,sn,cs)*p.xz; float sp=mix(1.6,.8,uUW), w=aW*uSway*aS.x*(1.+uUW*1.4); p.x+=w*(sin(uTime*sp+c.x*.7+p.y*1.4)+.5*sin(uTime*sp*2.3+c.y)); p.z+=w*.6*cos(uTime*sp*.8+c.y*.9+p.y); return p+vec3(c.x,gh(c)-.03,c.y); }`)
          .replace('#include <beginnormal_vertex>', 'float gg; vec3 objectNormal=normal; { float cs=cos(aI.z),sn=sin(aI.z); objectNormal.xz=mat2(cs,-sn,sn,cs)*objectNormal.xz; }').replace('#include <begin_vertex>', 'vec3 transformed=place(position,gg); vGo=aS.y; vLp=position*mix(1.,aS.x,.5);');
        s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', 'outgoingLight+=lit;\n#include <opaque_fragment>\n if(!(dot(gl_FragColor.rgb,vec3(1.))<90.)) gl_FragColor.rgb=vec3(.02);');
        s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${NOISE}\nvarying float vGo; varying vec3 vLp; uniform vec3 uGA,uGB; uniform float uNight; float rH=0.; vec3 lit=vec3(0.);
        vec3 bmp(vec3 vp, vec3 n, float h){ vec3 sx=dFdx(vp), sy=dFdy(vp), r1=cross(sy,n), r2=cross(n,sx); float d=dot(sx,r1); vec3 G=sign(d)*(dFdx(h)*r1+dFdy(h)*r2); return normalize(abs(d)*n-G); }`).replace('#include <color_fragment>', built ? `#include <color_fragment>\n { float n=fbm(vLp*1.7+vGo*9.); float gls=step(vColor.r*1.25,vColor.b); vec2 q=vec2(vLp.x+vLp.z*1.13,vLp.y)*vec2(7.,${name === 'arco' ? '5.8' : '7.5'}); vec2 fw=fwidth(q); vec2 f=abs(fract(q)-.5); float w=(1.-smoothstep(.36,.42,f.x))*(1.-smoothstep(.34,.42,f.y)); w=mix(w,.55,smoothstep(.4,1.,max(fw.x,fw.y))); float id=fract(sin(dot(floor(q),vec2(12.99,78.2))+vGo*91.)*43758.5); id=mix(id,.7,smoothstep(.6,1.4,max(fw.x,fw.y))); diffuseColor.rgb*=.72+.5*n; diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.10,.16,.22)*(.5+w),gls); lit=gls*w*mix(step(.70,id),.22,smoothstep(.6,1.4,max(fw.x,fw.y)))*mix(vec3(1.,.58,.24),vec3(.6,.82,1.),step(.93,id))*(.02+.75*uNight)*(.35+.9*vn(vec3(floor(q)*.23,vGo*9.))); if(gls<.5&&vColor.r>vColor.b*1.9) diffuseColor.rgb*=.8+.35*step(.2,fract(vLp.y*9.))*vn(vLp*vec3(9.,2.,9.)); }` : leafy ? woody ? '#include <color_fragment>\n diffuseColor.rgb*=.75+.5*vGo; if(length(vLp.xz)<.75&&dot(vColor.rgb,vec3(1.))<.35&&vColor.g<vColor.r*1.02){ float b=fbm(vLp*vec3(9.,1.6,9.)+vGo*7.), b2=vn(vLp*vec3(30.,7.,30.)); float g=smoothstep(.32,.62,b); diffuseColor.rgb*=.45+.9*g+.25*b2; rH=(g+.3*b2)*.035; }' : '#include <color_fragment>\n diffuseColor.rgb*=.75+.5*vGo;' : `#include <color_fragment>\n { float n=fbm(vLp*vec3(9.,14.,9.)+vGo*9.), n2=fbm(vLp*31.+n*3.), lay=sin(vLp.y*(${name === 'rock' ? '46.' : '13.'})+n*7.); rH=n*.05+n2*.022+.008*smoothstep(-.3,.3,lay); diffuseColor.rgb*=(.4+.75*n+.45*n2)*(.88+.16*lay)*mix(vec3(1.),(uGA+uGB)*1.7,.55); }`)
          .replace('#include <normal_fragment_maps>', woody || !leafy ? 'normal=bmp(-vViewPosition,normal,rH);' : '#include <normal_fragment_maps>')
          .replace('#include <aomap_fragment>', leafy ? `
          #if NUM_DIR_LIGHTS > 0
          { float b=clamp(-dot(normal,directionalLights[0].direction),0.,1.); reflectedLight.directDiffuse+=directionalLights[0].color*diffuseColor.rgb*vec3(.9,1.05,.45)*b*.32; }
          #endif` : '');
      };
      const me = new THREE.Mesh(g, m); me.frustumCulled = false; me.receiveShadow = !tall; this.scene.add(me); this.fl[name] = { me, u };
    }
  }
  update(w, t, scroll, cam, tgt, dt) {
    const el = w.sun[0] * Math.PI / 180, az = (w.sun[1] + 12) * Math.PI / 180, d = U.uSun.value.set(Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * Math.cos(az));
    const uw = THREE.MathUtils.smoothstep(w.water - cam.position.y, -0.12, 0.2);
    U.uTime.value = t; U.uScroll.value = scroll; U.uGy.value = w.gy - 14 * Math.pow(w.micro, 1.5); this.gm.visible = w.micro < 0.8 && w.gy > -45; U.uSpace.value = w.space; U.uSunR.value = w.sunR; U.uNight.value = Math.max(w.star, THREE.MathUtils.smoothstep(26 - w.sun[0], 0, 14) * 0.6); { const a = w.pl[0] * Math.PI / 180, e = w.pl[1] * Math.PI / 180; U.uPl.value.set(Math.cos(e) * Math.sin(a), Math.sin(e), Math.cos(e) * Math.cos(a), Math.sin(w.pl[2] * Math.PI / 180)); U.uPk.value.set(w.plG, w.plH, w.plC, w.plM); } U.uRgh.value = w.rough; U.uGA.value.copy(w.gA); U.uGB.value.copy(w.gB); U.uWater.value = w.water; U.uCaus.value = w.caus; U.uSunC.value.copy(w.sunC); U.uZen.value.copy(w.zen); U.uHor.value.copy(w.hor); U.uCloud.value = w.cloud; U.uStar.value = w.star; U.uUW.value = uw; U.uFogD.value = w.fog; U.uMicro.value = w.micro; U.uRidge.value = Math.max(0, 1 - w.micro * 1.6) * (1 - 0.75 * uw); U.uTgt.value.copy(tgt); U.uCam.value.copy(cam.position);
    this.dome.position.copy(cam.position); this.scene.fog.color.copy(w.hor); this.scene.fog.density = w.fog;
    { const s = 2.6 + 0.9 * w.space, cm = this.sun.shadow.camera; if (Math.abs(s - this.span) > 0.05) { this.span = s; cm.left = cm.bottom = -s; cm.right = cm.top = s; cm.updateProjectionMatrix(); } }
    this.sun.position.copy(tgt).addScaledVector(d, 10); this.sun.target.position.copy(tgt); this.sun.color.copy(w.sunC); this.sun.intensity = w.sun[2] * (1 + 0.5 * w.star);
    this.hemi.color.copy(w.zen).lerp(w.hor, 0.5).multiplyScalar(1.2); this.hemi.groundColor.copy(w.gB).multiplyScalar(0.5); this.hemi.intensity = w.amb * (0.7 + 1.6 * w.star);
    this.mu.uPart.value = w.part; this.mu.uPS.value = w.pSize; this.mu.uPC.value.copy(w.pCol); this.bu.uRays.value = w.rays;
    this.wm.visible = w.water > w.gy - 1 && w.water > -20; this.bm.visible = w.rays > 0.02;
    for (const k in this.fl) { const v = w[FKEY[k] || k], f = this.fl[k]; f.me.visible = v > 0.01; f.u.uW.value = v; }
    return uw;
  }
  env(key, now) { // refresh reflections when the sky has moved on
    if (Math.abs(key - this.envK) < 0.6 || (now - this.envT < 0.3 && this.rt)) return; this.envK = key; this.envT = now;
    this.envG.material.color.copy(U.uGB.value).multiplyScalar(0.6); this.envG.visible = U.uUW.value < 0.5 && U.uGy.value > -8;
    const rt = this.pm.fromScene(this.envS, 0.02, 0.1, 60); if (this.rt) this.rt.dispose(); this.rt = rt; this.scene.environment = rt.texture;
  }
}
